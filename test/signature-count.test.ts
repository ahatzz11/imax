import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { PetitionTooLarge, readSignatureCount } from "../worker/petition.ts";
import { parseSignatureCount, SignatureCountMissing } from "../worker/signature-count.ts";
import changedPage from "./fixtures/petition/changed.html?raw";
import currentPage from "./fixtures/petition/current.html?raw";

const streamOf = (source: string, chunkSize: number) => {
  const bytes = new TextEncoder().encode(source);
  let offset = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.byteLength) {
        return controller.close();
      }
      controller.enqueue(bytes.slice(offset, offset + chunkSize));
      offset += chunkSize;
    },
    cancel() {
      cancelled = true;
    },
  });
  return {
    stream,
    bytesRead: () => Math.min(offset, bytes.byteLength),
    cancelled: () => cancelled,
  };
};

describe("parseSignatureCount", () => {
  it.effect("reads the displayed count and goal from the petition page", () =>
    Effect.gen(function* () {
      const result = yield* parseSignatureCount(currentPage);
      assert.deepStrictEqual(result, { count: 348, goal: 500 });
    }),
  );

  it.effect("fails with SignatureCountMissing when the page no longer matches", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(parseSignatureCount(changedPage));
      assert.instanceOf(error, SignatureCountMissing);
    }),
  );

  it.effect("fails with SignatureCountInvalid when the goal is zero", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        parseSignatureCount('"signatureCount":{"displayed":12,"total":12,"goal":0}'),
      );
      assert.strictEqual(error._tag, "SignatureCountInvalid");
    }),
  );

  it.effect("fails with SignatureCountInvalid when the count is not a safe integer", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        parseSignatureCount(
          '"signatureCount":{"displayed":99999999999999999999,"total":1,"goal":500}',
        ),
      );
      assert.strictEqual(error._tag, "SignatureCountInvalid");
    }),
  );
});

describe("readSignatureCount", () => {
  it.effect("finds a count split across chunks and stops reading", () =>
    Effect.gen(function* () {
      const page = currentPage + "x".repeat(50_000);
      const body = streamOf(page, 7);
      const result = yield* readSignatureCount(body.stream);
      assert.deepStrictEqual(result, { count: 348, goal: 500 });
      assert.isBelow(body.bytesRead(), currentPage.length);
      assert.isTrue(body.cancelled());
    }),
  );

  it.effect("fails with PetitionTooLarge past the size limit", () =>
    Effect.gen(function* () {
      const body = streamOf("x".repeat(5000) + currentPage, 1000);
      const error = yield* Effect.flip(readSignatureCount(body.stream, 4096));
      assert.instanceOf(error, PetitionTooLarge);
      assert.isAtMost(body.bytesRead(), 5000);
    }),
  );

  it.effect("fails with SignatureCountMissing when the whole page has no count", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(readSignatureCount(streamOf(changedPage, 64).stream));
      assert.isTrue(Exit.isFailure(exit));
      const error = yield* Effect.flip(readSignatureCount(streamOf(changedPage, 64).stream));
      assert.instanceOf(error, SignatureCountMissing);
    }),
  );
});
