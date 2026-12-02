import { Effect, Schema, SchemaTransformation } from "effect"

export const MAX_PRONUNCIATION_RULES = 500

export const ClaimPronunciation = Schema.Struct({
  term: Schema.String,
  spoken: Schema.String,
  language: Schema.NullOr(Schema.String),
  caseSensitive: Schema.Boolean,
})
export interface ClaimPronunciation extends Schema.Schema.Type<typeof ClaimPronunciation> {}

export const PronunciationRule = Schema.Struct({
  id: Schema.String,
  ...ClaimPronunciation.fields,
  createdAt: Schema.String,
  updatedAt: Schema.String,
})
export interface PronunciationRule extends Schema.Schema.Type<typeof PronunciationRule> {}

const Language = Schema.String.pipe(
  Schema.decodeTo(
    Schema.String.pipe(Schema.check(Schema.isPattern(/^[a-z]{2}(?:-[a-z0-9]{1,8})*$/))),
    SchemaTransformation.transform({ decode: (tag) => tag.trim().toLowerCase(), encode: (tag) => tag }),
  ),
)

export const UpsertPronunciation = Schema.Struct({
  term: Schema.Trim.pipe(Schema.check(Schema.isMinLength(1), Schema.isMaxLength(120))),
  spoken: Schema.Trim.pipe(Schema.check(Schema.isMinLength(1), Schema.isMaxLength(200))),
  language: Schema.optionalKey(Schema.NullOr(Language)),
  caseSensitive: Schema.optionalKey(Schema.Boolean),
})
export interface UpsertPronunciation extends Schema.Schema.Type<typeof UpsertPronunciation> {}

export const PronunciationList = Schema.Struct({ rules: Schema.Array(PronunciationRule) })

export const ClaimPronunciations = Schema.Array(ClaimPronunciation).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed([])),
)
