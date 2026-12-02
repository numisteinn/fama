import { Schema } from "effect"
import { VoiceRef } from "./ids.ts"

/** The Worker's SHA-256 of Chapter inputs, including Pronunciation rules and Icelandic LLM settings when used.
 * The API stores and returns it unchanged. */
export const InputHash = Schema.String.pipe(Schema.check(Schema.isPattern(/^[0-9a-f]{64}$/)))

export const NarratedChapter = Schema.Struct({
  index: Schema.Number.pipe(Schema.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
  inputHash: InputHash,
})

export const ChangeVoice = Schema.Struct({
  voice: VoiceRef.pipe(Schema.check(Schema.isPattern(/^[^:]+:.+$/))),
  speed: Schema.Finite.pipe(Schema.check(Schema.isGreaterThan(0))),
})
