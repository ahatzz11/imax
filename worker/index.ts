const MARKDOWN_ASSET_PATH = "/llms-full.txt";
const SIGNATURES_API_PATH = "/api/signatures";
const PETITION_URL = "https://www.change.org/p/bring-true-70mm-imax-film-back-to-minnesota";
const SIGNATURE_CACHE_SECONDS = 300;
const MAX_PETITION_BYTES = 1_000_000;

type SignatureCount = {
  count: number;
  goal: number;
};

const jsonResponse = (body: unknown, init: ResponseInit = {}): Response => {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");

  return new Response(JSON.stringify(body), { ...init, headers });
};

const signatureClientResponse = (response: Response, method: string): Response => {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");

  return new Response(method === "HEAD" ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

const parseSignatureCount = (source: string): SignatureCount | null => {
  const match = source.match(
    /"signatureCount"\s*:\s*\{[^}]*"displayed"\s*:\s*(\d+)[^}]*"total"\s*:\s*\d+[^}]*"goal"\s*:\s*(\d+)/,
  );
  if (!match) return null;

  const count = Number(match[1]);
  const goal = Number(match[2]);
  if (!Number.isSafeInteger(count) || !Number.isSafeInteger(goal) || count < 0 || goal < 1) return null;

  return { count, goal };
};

const signatureCacheKey = (request: Request): Request =>
  new Request(new URL(SIGNATURES_API_PATH, request.url), { method: "GET" });

const getCachedSignatures = async (request: Request): Promise<Response | undefined> => {
  const cache = await caches.open("petition-signatures");
  return (await cache.match(signatureCacheKey(request))) ?? undefined;
};

const readSignatureCount = async (response: Response): Promise<SignatureCount | null> => {
  if (!response.body) return null;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let source = "";
  let bytesRead = 0;

  try {
    while (bytesRead < MAX_PETITION_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;

      bytesRead += value.byteLength;
      if (bytesRead > MAX_PETITION_BYTES) break;

      source += decoder.decode(value, { stream: true });
      const signatureCount = parseSignatureCount(source);
      if (signatureCount) return signatureCount;
    }
  } finally {
    await reader.cancel();
  }

  return parseSignatureCount(source + decoder.decode());
};

const getSignatures = async (request: Request, ctx: ExecutionContext): Promise<Response> => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse(
      { error: "Method not allowed" },
      { status: 405, headers: { Allow: "GET, HEAD" } },
    );
  }

  const cache = await caches.open("petition-signatures");
  const cacheKey = signatureCacheKey(request);
  const cachedResponse = await cache.match(cacheKey);
  if (cachedResponse) return signatureClientResponse(cachedResponse, request.method);

  try {
    const petitionResponse = await fetch(PETITION_URL, {
      headers: {
        Accept: "text/html",
        "User-Agent": "15/70 MN petition counter (+https://imaxmn.com)",
      },
    });
    if (!petitionResponse.ok) throw new Error(`Change.org returned ${petitionResponse.status}`);

    const signatureCount = await readSignatureCount(petitionResponse);
    if (!signatureCount) throw new Error("Signature count was not present in the petition page");

    const response = jsonResponse(signatureCount, {
      headers: { "Cache-Control": `public, max-age=60, s-maxage=${SIGNATURE_CACHE_SECONDS}` },
    });
    ctx.waitUntil(cache.put(cacheKey, response.clone()));

    return signatureClientResponse(response, request.method);
  } catch (error) {
    console.error(JSON.stringify({
      event: "petition_signature_fetch_failed",
      message: error instanceof Error ? error.message : String(error),
    }));
    return jsonResponse(
      { error: "Signature count unavailable" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
};

const withSignatureCount = async (
  response: Response,
  request: Request,
): Promise<Response> => {
  if (request.method !== "GET") return response;

  const signatureResponse = await getCachedSignatures(request);
  if (!signatureResponse) return response;

  const result: unknown = await signatureResponse.json();
  if (
    typeof result !== "object" ||
    result === null ||
    !("count" in result) ||
    !("goal" in result) ||
    typeof result.count !== "number" ||
    typeof result.goal !== "number"
  ) return response;

  const count = result.count.toLocaleString("en-US");
  const goal = result.goal.toLocaleString("en-US");

  return new HTMLRewriter()
    .on("[data-signature-count]", {
      element(element) {
        element.setAttribute("data-visible", "true");
      },
    })
    .on("[data-signature-total]", {
      element(element) {
        element.setInnerContent(count);
      },
    })
    .on("[data-signature-goal]", {
      element(element) {
        element.setInnerContent(goal);
      },
    })
    .transform(response);
};

const acceptsMarkdown = (request: Request): boolean => {
  if (request.method !== "GET" && request.method !== "HEAD") return false;

  const header = request.headers.get("Accept");
  if (!header) return false;

  let markdownQuality = -1;
  let htmlQuality = -1;

  for (const rawRange of header.split(",")) {
    const [rawType, ...rawParams] = rawRange.trim().toLowerCase().split(";");
    const mediaType = rawType?.trim();
    if (!mediaType) continue;

    let quality = 1;
    for (const rawParam of rawParams) {
      const [rawKey, rawValue] = rawParam.trim().split("=", 2);
      if (rawKey?.trim() !== "q") continue;

      const parsed = Number(rawValue);
      if (Number.isFinite(parsed)) quality = parsed;
    }

    if (mediaType === "text/markdown") markdownQuality = Math.max(markdownQuality, quality);
    if (mediaType === "text/html") htmlQuality = Math.max(htmlQuality, quality);
  }

  return markdownQuality > 0 && markdownQuality >= htmlQuality;
};

const appendVary = (headers: Headers, value: string): void => {
  const values = new Set(
    (headers.get("Vary") ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
  );

  if (values.has("*") || values.has(value)) return;
  values.add(value);
  headers.set("Vary", Array.from(values).join(", "));
};

const withVaryAccept = (response: Response): Response => {
  const headers = new Headers(response.headers);
  appendVary(headers, "Accept");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

const withImmutableCache = (response: Response): Response => {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

const withMarkdownHeaders = (response: Response, request: Request): Response => {
  const headers = new Headers(response.headers);
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("Content-Location", `${new URL(request.url).origin}${MARKDOWN_ASSET_PATH}`);
  appendVary(headers, "Accept");

  return new Response(request.method === "HEAD" ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const pathname = new URL(request.url).pathname;

    if (pathname === SIGNATURES_API_PATH) return getSignatures(request, ctx);

    if (pathname === "/robots.txt") {
      return new Response(null, { status: 404, statusText: "Not Found" });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get("Content-Type")?.toLowerCase() ?? "";
    const isHtml = contentType.startsWith("text/html");

    if (!isHtml) {
      if (pathname.startsWith("/images/")) return withImmutableCache(assetResponse);
      return assetResponse;
    }
    if (!acceptsMarkdown(request)) {
      return withSignatureCount(withVaryAccept(assetResponse), request);
    }

    const markdownRequest = new Request(new URL(MARKDOWN_ASSET_PATH, request.url), {
      method: request.method,
      headers: request.headers,
    });
    const markdownResponse = await env.ASSETS.fetch(markdownRequest);

    if (!markdownResponse.ok) return withVaryAccept(assetResponse);
    return withMarkdownHeaders(markdownResponse, request);
  },
};
