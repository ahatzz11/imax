import { Context, Effect, Layer, Option, Predicate, Schema } from "effect";
import { parseSignatureCount } from "./signature-count.ts";
import type {
  SignatureCount,
  SignatureCountInvalid,
  SignatureCountMissing,
} from "./signature-count.ts";

export const SIGNATURES_API_PATH = "/api/signatures";
export const PETITION_URL = "https://www.change.org/p/bring-true-70mm-imax-film-back-to-minnesota";
export const MAX_PETITION_BYTES = 1_000_000;

export class PetitionRequestFailed extends Schema.TaggedError<PetitionRequestFailed>()(
  "PetitionRequestFailed",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return this.cause instanceof Error ? this.cause.message : String(this.cause);
  }
}

export class PetitionUpstreamError extends Schema.TaggedError<PetitionUpstreamError>()(
  "PetitionUpstreamError",
  { status: Schema.Number },
) {
  override get message(): string {
    return `Change.org returned ${this.status}`;
  }
}

export class PetitionTooLarge extends Schema.TaggedError<PetitionTooLarge>()("PetitionTooLarge", {
  limit: Schema.Number,
}) {
  override get message(): string {
    return `Petition page was larger than ${this.limit} bytes before the signature count`;
  }
}

export type PetitionError =
  | PetitionRequestFailed
  | PetitionUpstreamError
  | PetitionTooLarge
  | SignatureCountMissing
  | SignatureCountInvalid;

/**
 * Reads a petition page until the signature count appears, without holding more
 * than `maxBytes` of it.
 */
export const readSignatureCount = Effect.fnUntraced(function* (
  body: ReadableStream<unknown>,
  maxBytes: number = MAX_PETITION_BYTES,
): Effect.fn.Return<SignatureCount, PetitionError> {
  return yield* Effect.acquireUseRelease(
    Effect.sync(() => body.getReader()),
    (reader) =>
      Effect.gen(function* () {
        const decoder = new TextDecoder();
        let source = "";
        let bytesRead = 0;

        while (true) {
          const chunk = yield* Effect.tryPromise({
            try: () => reader.read(),
            catch: (cause) => new PetitionRequestFailed({ cause }),
          });
          if (chunk.done) {
            break;
          }
          if (!Predicate.isUint8Array(chunk.value)) {
            return yield* new PetitionRequestFailed({
              cause: new TypeError("Petition response body was not bytes"),
            });
          }

          bytesRead += chunk.value.byteLength;
          if (bytesRead > maxBytes) {
            return yield* new PetitionTooLarge({ limit: maxBytes });
          }

          source += decoder.decode(chunk.value, { stream: true });
          const found = yield* parseSignatureCount(source).pipe(
            Effect.map(Option.some),
            Effect.catchTag("SignatureCountMissing", () => Effect.succeed(Option.none())),
          );
          if (Option.isSome(found)) {
            return found.value;
          }
        }

        return yield* parseSignatureCount(source + decoder.decode());
      }),
    (reader) => Effect.promise(() => reader.cancel().catch(() => undefined)),
  );
});

/** Fetches the live petition page from Change.org and reads its signature count. */
export class Petition extends Context.Service<
  Petition,
  { readonly signatureCount: Effect.Effect<SignatureCount, PetitionError> }
>()("imax/worker/Petition") {
  static readonly layer = Layer.succeed(
    Petition,
    Petition.of({
      signatureCount: Effect.gen(function* () {
        const response = yield* Effect.tryPromise({
          try: (signal) =>
            fetch(PETITION_URL, {
              headers: {
                Accept: "text/html",
                "User-Agent": "15/70 MN petition counter (+https://imaxmn.com)",
              },
              signal,
            }),
          catch: (cause) => new PetitionRequestFailed({ cause }),
        });
        if (!response.ok) {
          return yield* new PetitionUpstreamError({ status: response.status });
        }
        if (!response.body) {
          return yield* parseSignatureCount("");
        }

        return yield* readSignatureCount(response.body);
      }),
    }),
  );
}

const signatureCacheKey = (origin: string): Request =>
  new Request(new URL(SIGNATURES_API_PATH, origin), { method: "GET" });

/**
 * Keeps the last good `/api/signatures` response in the Workers Cache API, keyed by
 * the request's origin so previews and production don't share entries.
 */
export class SignatureCache extends Context.Service<
  SignatureCache,
  {
    readonly get: (origin: string) => Effect.Effect<Option.Option<Response>>;
    readonly put: (origin: string, response: Response) => Effect.Effect<void>;
  }
>()("imax/worker/SignatureCache") {
  static readonly cacheName = "petition-signatures";

  static readonly layer = (ctx: Pick<ExecutionContext, "waitUntil">) =>
    Layer.effect(
      SignatureCache,
      Effect.gen(function* () {
        const cache = yield* Effect.promise(() => caches.open(SignatureCache.cacheName));
        return SignatureCache.of({
          get: (origin) =>
            Effect.promise(() => cache.match(signatureCacheKey(origin))).pipe(
              Effect.map(Option.fromNullishOr),
            ),
          put: (origin, response) =>
            Effect.sync(() => ctx.waitUntil(cache.put(signatureCacheKey(origin), response))),
        });
      }),
    );
}
