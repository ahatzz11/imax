import { Effect, Layer, Logger, Option } from "effect";
import { Hono } from "hono";
import type { Context } from "hono";
import {
  acceptsMarkdown,
  MARKDOWN_ASSET_PATH,
  withImmutableCache,
  withMarkdownHeaders,
  withNoStore,
  withVaryAccept,
} from "./http.ts";
import { Petition, SIGNATURES_API_PATH, SignatureCache } from "./petition.ts";
import { isProbe } from "./probe.ts";
import { decodeCachedSignatureCount } from "./signature-count.ts";

const SIGNATURE_CACHE_SECONDS = 300;

const jsonResponse = (body: unknown, init: ResponseInit = {}): Response => {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");

  return new Response(JSON.stringify(body), { ...init, headers });
};

/** `/api/signatures`: the cached count, or a fresh one from Change.org. */
const signatures = Effect.fnUntraced(function* (request: Request) {
  const cache = yield* SignatureCache;
  const origin = new URL(request.url).origin;
  const cached = yield* cache.get(origin);
  if (Option.isSome(cached)) {
    return withNoStore(cached.value, request);
  }

  const petition = yield* Petition;
  return yield* petition.signatureCount.pipe(
    Effect.flatMap((signatureCount) => {
      const response = jsonResponse(signatureCount, {
        headers: { "Cache-Control": `public, max-age=60, s-maxage=${SIGNATURE_CACHE_SECONDS}` },
      });
      return cache.put(origin, response.clone()).pipe(Effect.as(withNoStore(response, request)));
    }),
    Effect.catch((error) =>
      Effect.logError("Petition signature fetch failed").pipe(
        Effect.annotateLogs({
          event: "petition_signature_fetch_failed",
          error: error._tag,
          message: error.message,
        }),
        Effect.as(
          jsonResponse(
            { error: "Signature count unavailable" },
            { status: 502, headers: { "Cache-Control": "no-store" } },
          ),
        ),
      ),
    ),
  );
});

/** Fills the page's signature count from the cache, so most visitors see it without a fetch. */
const withSignatureCount = Effect.fnUntraced(function* (response: Response, request: Request) {
  if (request.method !== "GET") {
    return response;
  }

  const cached = yield* (yield* SignatureCache).get(new URL(request.url).origin);
  if (Option.isNone(cached)) {
    return response;
  }

  const body = yield* Effect.tryPromise(() => cached.value.json()).pipe(Effect.option);
  const signatureCount = Option.flatMap(body, decodeCachedSignatureCount);
  if (Option.isNone(signatureCount)) {
    return response;
  }

  const count = signatureCount.value.count.toLocaleString("en-US");
  const goal = signatureCount.value.goal.toLocaleString("en-US");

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
});

/** The page and its files: Markdown for agents that ask for it, HTML with the signature count. */
const siteFile = Effect.fnUntraced(function* (request: Request, env: Env) {
  const assetResponse = yield* Effect.promise(() => env.ASSETS.fetch(request));
  const contentType = assetResponse.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.startsWith("text/html")) {
    const { pathname } = new URL(request.url);
    return pathname.startsWith("/images/") ? withImmutableCache(assetResponse) : assetResponse;
  }
  if (!acceptsMarkdown(request)) {
    return yield* withSignatureCount(withVaryAccept(assetResponse), request);
  }

  const markdownRequest = new Request(new URL(MARKDOWN_ASSET_PATH, request.url), {
    method: request.method,
    headers: request.headers,
  });
  const markdownResponse = yield* Effect.promise(() => env.ASSETS.fetch(markdownRequest));

  if (!markdownResponse.ok && markdownResponse.status !== 304) {
    return withVaryAccept(assetResponse);
  }
  return withMarkdownHeaders(markdownResponse, request);
});

interface AppEnv {
  Bindings: Env;
}

const run = (
  c: Context<AppEnv>,
  program: Effect.Effect<Response, never, Petition | SignatureCache>,
): Promise<Response> =>
  program.pipe(
    Effect.provide(
      Layer.mergeAll(
        Petition.layer,
        SignatureCache.layer(c.executionCtx),
        // One JSON line per log on stderr, so Workers Logs indexes the fields.
        Logger.layer([Logger.withConsoleError(Logger.formatJson)]),
      ),
    ),
    Effect.runPromise,
  );

// Match paths as sent: Hono would decode /api/%73ignatures before it picks a route.
const app = new Hono<AppEnv>({ getPath: (request) => new URL(request.url).pathname });

app.get(SIGNATURES_API_PATH, (c) => run(c, signatures(c.req.raw)));
app.all(SIGNATURES_API_PATH, () =>
  jsonResponse({ error: "Method not allowed" }, { status: 405, headers: { Allow: "GET, HEAD" } }),
);
// Cloudflare manages robots.txt at the edge; the origin has no copy of its own.
app.all("/robots.txt", () => new Response(null, { status: 404, statusText: "Not Found" }));
app.all("*", (c, next) =>
  isProbe(new URL(c.req.url).pathname)
    ? new Response("Not found\n", {
        status: 404,
        headers: {
          "Cache-Control": "no-cache",
          "Content-Type": "text/plain; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
        },
      })
    : next(),
);
app.all("*", (c) => run(c, siteFile(c.req.raw, c.env)));

// Let crashes reach the runtime, which reports them, instead of Hono's own 500.
app.onError((error) => {
  throw error;
});

export default app;
