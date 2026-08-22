const MARKDOWN_ASSET_PATH = "/llms-full.txt";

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
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname === "/robots.txt") {
      return new Response(null, { status: 404, statusText: "Not Found" });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get("Content-Type")?.toLowerCase() ?? "";
    const isHtml = contentType.startsWith("text/html");

    if (!isHtml) return assetResponse;
    if (!acceptsMarkdown(request)) return withVaryAccept(assetResponse);

    const markdownRequest = new Request(new URL(MARKDOWN_ASSET_PATH, request.url), {
      method: request.method,
      headers: request.headers,
    });
    const markdownResponse = await env.ASSETS.fetch(markdownRequest);

    if (!markdownResponse.ok) return withVaryAccept(assetResponse);
    return withMarkdownHeaders(markdownResponse, request);
  },
};
