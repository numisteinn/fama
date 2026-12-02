import { Schema } from "effect"
import { expect, it } from "vitest"
import { ClaimResponse, UpsertPronunciation } from "./index.ts"

const input = { term: "Fama", spoken: "Fah-mah" }

it("trims the speech fields and normalizes language tags", () => {
  const decode = Schema.decodeUnknownSync(UpsertPronunciation)
  expect(decode({ term: " Fama ", spoken: " Fah-mah ", language: " EN-us ", caseSensitive: true })).toEqual({
    ...input, language: "en-us", caseSensitive: true,
  })
  expect(decode(input)).toEqual(input)
  expect(decode({ ...input, language: null })).toEqual({ ...input, language: null })
  const longest = { term: "x".repeat(120), spoken: "x".repeat(200) }
  expect(decode(longest)).toEqual(longest)
})

it("refuses blank, oversized or invalid fields", () => {
  const decode = Schema.decodeUnknownResult(UpsertPronunciation)
  for (const patch of [
    { term: " " }, { term: "x".repeat(121) }, { spoken: "\t" }, { spoken: "x".repeat(201) },
    { language: "eng" }, { language: "en--US" }, { language: "en_US" }, { caseSensitive: "true" },
  ]) {
    expect(decode({ ...input, ...patch })._tag).toBe("Failure")
  }
})

it("defaults old Narrate and Sample claims to an empty list and preserves new rules", () => {
  const decode = Schema.decodeUnknownSync(ClaimResponse)
  const rule = { ...input, language: null, caseSensitive: false }
  const base = { episodeId: "e1", leaseToken: "lease", speed: 1 }
  for (const work of [
    { ...base, _tag: "Narrate", source: { _tag: "Text", title: null, text: "Fama" }, sourcePath: null,
      documentPath: null, coverPath: null, voice: null, chapters: [] },
    { ...base, _tag: "Sample", voice: "kokoro:af_heart", documentPath: "/api/worker/samples/e1/document" },
  ]) {
    expect(decode({ work }).work.pronunciations).toEqual([])
    expect(decode({ work: { ...work, pronunciations: [rule] } }).work.pronunciations).toEqual([rule])
  }
})
