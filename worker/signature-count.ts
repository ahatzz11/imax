import { Effect, Schema } from "effect";

export const SignatureCount = Schema.Struct({
  count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  goal: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});
export type SignatureCount = typeof SignatureCount.Type;

export class SignatureCountMissing extends Schema.TaggedError<SignatureCountMissing>()(
  "SignatureCountMissing",
  {},
) {
  override get message(): string {
    return "Signature count was not present in the petition page";
  }
}

export class SignatureCountInvalid extends Schema.TaggedError<SignatureCountInvalid>()(
  "SignatureCountInvalid",
  { reason: Schema.String },
) {
  override get message(): string {
    return `Signature count was invalid: ${this.reason}`;
  }
}

// Change.org embeds the petition as JSON in the page:
// "signatureCount":{"displayed":348,"total":348,"goal":500}
const SIGNATURE_COUNT_PATTERN =
  /"signatureCount"\s*:\s*\{[^}]*"displayed"\s*:\s*(\d+)[^}]*"total"\s*:\s*\d+[^}]*"goal"\s*:\s*(\d+)/;

const decodeSignatureCount = Schema.decodeUnknownEffect(SignatureCount);

/** Finds the displayed signature count and goal in petition page HTML. */
export const parseSignatureCount = Effect.fnUntraced(function* (
  source: string,
): Effect.fn.Return<SignatureCount, SignatureCountMissing | SignatureCountInvalid> {
  const match = SIGNATURE_COUNT_PATTERN.exec(source);
  if (!match) {
    return yield* new SignatureCountMissing();
  }

  return yield* decodeSignatureCount({ count: Number(match[1]), goal: Number(match[2]) }).pipe(
    Effect.mapError((error) => new SignatureCountInvalid({ reason: error.message })),
  );
});

/** Decodes a count read back from the cache, or from any other untrusted JSON. */
export const decodeCachedSignatureCount = Schema.decodeUnknownOption(SignatureCount);
