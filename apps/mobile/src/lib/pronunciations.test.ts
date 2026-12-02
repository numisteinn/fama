import type { PronunciationRule } from "@fama/contracts"
import { describe, expect, it } from "vitest"
import { filterRules, hasEditConflict, sortRules, upsertRule, validatePronunciation } from "./pronunciations"

function rule(id: string, term: string, patch: Partial<PronunciationRule> = {}): PronunciationRule {
  return {
    id, term, spoken: term, language: null, caseSensitive: false,
    createdAt: "2026-01-01", updatedAt: "2026-01-01", ...patch,
  }
}

describe("Pronunciation rules", () => {
  it("keeps the saved rule once and keeps rules for other languages and exact terms", () => {
    const previous = rule("old", "Fama")
    const english = rule("en", "Fama", { language: "en" })
    const lowercase = rule("lower", "fama")
    const saved = rule("current", "Fama", { spoken: "Fah-mah" })
    expect(upsertRule([previous, saved, english, lowercase], saved)).toEqual([english, lowercase, saved])
  })

  it("filters by Term and Spoken as without regard to case, then sorts without changing the input", () => {
    const last = rule("a", "Zinc", { spoken: "Zing" })
    const first = rule("b", "Zine")
    const middle = rule("c", "zinc")
    const input = [middle, first, last, rule("d", "Fama")]
    expect(sortRules(filterRules(input, "  ZIN "))).toEqual([last, middle, first])
    expect(filterRules(input, "zing")).toEqual([last])
    expect(filterRules(input, " ")).toBe(input)
    expect(input[0]).toBe(middle)
  })

  it("validates trimmed field lengths and normalizes the Language", () => {
    const input = { term: " Fama ", spoken: " Fah-mah ", language: " IS ", caseSensitive: true }
    expect(validatePronunciation(input)).toEqual({ term: "Fama", spoken: "Fah-mah", language: "is", caseSensitive: true })
    expect(validatePronunciation({ ...input, term: " " })).toBeNull()
    expect(validatePronunciation({ ...input, spoken: "" })).toBeNull()
    expect(validatePronunciation({ ...input, term: "x".repeat(121) })).toBeNull()
    expect(validatePronunciation({ ...input, spoken: "x".repeat(201) })).toBeNull()
    expect(validatePronunciation({ ...input, language: "Icelandic" })).toBeNull()
    expect(validatePronunciation({ ...input, term: "x".repeat(120), spoken: "x".repeat(200), language: null })).not.toBeNull()
  })

  it("detects when an edit would overwrite a different rule", () => {
    const original = rule("a", "Fama")
    const english = rule("b", "Fama", { language: "en" })
    const rules = [original, english]
    expect(hasEditConflict(rules, { ...original, language: "en" }, original)).toBe(true)
    expect(hasEditConflict(rules, { ...original, language: "is" }, original)).toBe(false)
    expect(hasEditConflict(rules, { ...original, spoken: "Fah-mah" }, original)).toBe(false)
  })

  it("upserts, sorts, and filters 500 rules in under 10 ms", () => {
    const rules = Array.from({ length: 500 }, (_, index) => rule(String(index), `Term ${(index * 173) % 500}`))
    const saved = rule("0", "Term 0", { spoken: "Updated" })
    const start = performance.now()
    const result = filterRules(sortRules(upsertRule(rules, saved)), "tErM")
    const elapsed = performance.now() - start
    expect(result).toHaveLength(500)
    expect(result[0]).toBe(saved)
    expect(elapsed).toBeLessThan(10)
  })
})
