import { describe, expect, it } from "vitest"
import {
  applicablePronunciationRules,
  type MatchablePronunciationRule,
  type PronunciationSpan,
  isWordChar,
  matchedPronunciationRules,
  matchPronunciations,
  primaryLanguage,
} from "~/core/pronunciationMatch"

const rule = (
  term: string,
  spoken: string,
  language: string | null = null,
  caseSensitive = false,
): MatchablePronunciationRule => ({ term, spoken, language, caseSensitive })

const plain = (text: string): PronunciationSpan<MatchablePronunciationRule> => ({ _tag: "Plain", text })
const match = (
  text: string,
  matched: MatchablePronunciationRule,
): PronunciationSpan<MatchablePronunciationRule> => ({ _tag: "Match", text, rule: matched })

describe("primaryLanguage", () => {
  it("keeps the primary subtag and drops case, spaces and region", () => {
    expect(primaryLanguage("en-US")).toBe("en")
    expect(primaryLanguage("en_GB")).toBe("en")
    expect(primaryLanguage("IS-is")).toBe("is")
    expect(primaryLanguage("  is  ")).toBe("is")
  })

  it("gives an empty string for an empty tag", () => {
    expect(primaryLanguage("")).toBe("")
    expect(primaryLanguage("   ")).toBe("")
    expect(primaryLanguage("-IS")).toBe("")
  })
})

describe("isWordChar", () => {
  it("sees letters and digits in every script, plus marks and underscore", () => {
    expect(isWordChar("a")).toBe(true)
    expect(isWordChar("Þ")).toBe(true)
    expect(isWordChar("ö")).toBe(true)
    expect(isWordChar("\u0301")).toBe(true)
    expect(isWordChar("7")).toBe(true)
    expect(isWordChar("_")).toBe(true)
  })

  it("rejects space and punctuation", () => {
    expect(isWordChar(" ")).toBe(false)
    expect(isWordChar("+")).toBe(false)
    expect(isWordChar("-")).toBe(false)
    expect(isWordChar(".")).toBe(false)
  })
})

describe("applicablePronunciationRules", () => {
  it("keeps global rules and the rules of the Episode's primary language", () => {
    const global = rule("SQL", "sequel")
    const english = rule("Nginx", "engine x", "en", false)
    const icelandic = rule("Þór", "Thor", "is", false)
    expect(applicablePronunciationRules([global, english, icelandic], "en-US")).toEqual([english, global])
    expect(applicablePronunciationRules([global, english, icelandic], "en_GB")).toEqual([english, global])
    expect(applicablePronunciationRules([global, english, icelandic], "is-IS")).toEqual([icelandic, global])
  })

  it("keeps only global rules when the Episode has no language", () => {
    const global = rule("SQL", "sequel")
    expect(applicablePronunciationRules([global, rule("Nginx", "engine x", "en")], null)).toEqual([global])
    expect(applicablePronunciationRules([global, rule("Nginx", "engine x", "en")], "")).toEqual([global])
  })

  it("drops rules with an empty term", () => {
    expect(applicablePronunciationRules([rule("", "nothing")], null)).toEqual([])
  })

  it("orders by length, then case, then language scope", () => {
    const globalShort = rule("SQL", "sequel")
    const languageShort = rule("SQL", "ess cue ell", "en")
    const globalLong = rule("SQLite", "sequel lite")
    expect(applicablePronunciationRules([globalShort, languageShort, globalLong], "en")).toEqual([
      globalLong,
      languageShort,
      globalShort,
    ])
  })

  it("puts case-sensitive rules before case-insensitive rules of the same length", () => {
    const insensitive = rule("Effect", "eh fect", null, false)
    const sensitive = rule("Effect", "effect", null, true)
    expect(applicablePronunciationRules([insensitive, sensitive], null)).toEqual([sensitive, insensitive])
  })
})

describe("matchPronunciations", () => {
  it("returns no spans for empty text", () => {
    expect(matchPronunciations("", null, [rule("SQL", "sequel")])).toEqual([])
  })

  it("returns one plain span when there are no rules", () => {
    expect(matchPronunciations("SQL is here", null, [])).toEqual([plain("SQL is here")])
  })

  it("returns one plain span when no rule matches", () => {
    expect(matchPronunciations("Nothing to say", null, [rule("SQL", "sequel")])).toEqual([
      plain("Nothing to say"),
    ])
  })

  it("returns one plain span when no rule applies to the Episode language", () => {
    expect(matchPronunciations("Nginx is fast", null, [rule("Nginx", "engine x", "en")])).toEqual([
      plain("Nginx is fast"),
    ])
    expect(matchPronunciations("Nginx is fast", "is", [rule("Nginx", "engine x", "en")])).toEqual([
      plain("Nginx is fast"),
    ])
  })

  it("matches a global rule in an Episode of any language", () => {
    const matched = rule("SQL", "sequel")
    expect(matchPronunciations("SQL", null, [matched])).toEqual([match("SQL", matched)])
    expect(matchPronunciations("SQL", "is-IS", [matched])).toEqual([match("SQL", matched)])
  })

  it("matches a language rule only in an Episode of that primary language", () => {
    const english = rule("Nginx", "engine x", "en")
    expect(matchPronunciations("Nginx", "en-US", [english])).toEqual([match("Nginx", english)])
    expect(matchPronunciations("Nginx", "en", [english])).toEqual([match("Nginx", english)])
    expect(matchPronunciations("Nginx", "en_GB", [english])).toEqual([match("Nginx", english)])
    expect(matchPronunciations("Nginx", "is", [english])).toEqual([plain("Nginx")])

    const icelandic = rule("Þór", "Thor", "is")
    expect(matchPronunciations("Þór", "is-IS", [icelandic])).toEqual([match("Þór", icelandic)])
  })

  it("matches at Unicode word boundaries, not ASCII ones", () => {
    const thor = rule("Þór", "Thor")
    expect(matchPronunciations("Þór er sterkt", null, [thor])).toEqual([
      match("Þór", thor),
      plain(" er sterkt"),
    ])
    expect(matchPronunciations("Þórður er sterkur", null, [thor])).toEqual([plain("Þórður er sterkur")])

    const volcano = rule("Eyjafjallajökull", "Ay a fyat la yo kootl")
    expect(matchPronunciations("Eyjafjallajökull gaus", null, [volcano])).toEqual([
      match("Eyjafjallajökull", volcano),
      plain(" gaus"),
    ])
    expect(matchPronunciations("Eyjafjallajökullinn", null, [volcano])).toEqual([
      plain("Eyjafjallajökullinn"),
    ])
  })

  it("treats a combining mark as part of the word after a term", () => {
    const cafe = rule("cafe", "café")
    expect(matchPronunciations("cafe\u0301 au lait", null, [cafe])).toEqual([plain("cafe\u0301 au lait")])
    expect(matchPronunciations("cafe au lait", null, [cafe])).toEqual([
      match("cafe", cafe),
      plain(" au lait"),
    ])
  })

  it("matches a term with punctuation", () => {
    const cpp = rule("C++", "see plus plus")
    expect(matchPronunciations("Use C++ now", null, [cpp])).toEqual([
      plain("Use "),
      match("C++", cpp),
      plain(" now"),
    ])
    expect(matchPronunciations("A C++", null, [cpp])).toEqual([plain("A "), match("C++", cpp)])
  })

  it("does not match a term inside a longer word or number run", () => {
    const cpp = rule("C++", "see plus plus")
    expect(matchPronunciations("C++20", null, [cpp])).toEqual([plain("C++20")])
    const sql = rule("SQL", "sequel")
    expect(matchPronunciations("MySQL", null, [sql])).toEqual([plain("MySQL")])
    expect(matchPronunciations("SQLite", null, [sql])).toEqual([plain("SQLite")])
  })

  it("takes the longest term that matches", () => {
    const sql = rule("SQL", "sequel")
    const sqlite = rule("SQLite", "sequel lite")
    expect(matchPronunciations("SQLite is fun", null, [sql, sqlite])).toEqual([
      match("SQLite", sqlite),
      plain(" is fun"),
    ])
    expect(matchPronunciations("SQL is fun", null, [sql, sqlite])).toEqual([
      match("SQL", sql),
      plain(" is fun"),
    ])
  })

  it("prefers a case-sensitive rule and falls back to a case-insensitive one", () => {
    const sensitive = rule("Effect", "Effect", null, true)
    const insensitive = rule("effect", "effect", null, false)
    expect(matchPronunciations("Effect wins", null, [insensitive, sensitive])).toEqual([
      match("Effect", sensitive),
      plain(" wins"),
    ])
    expect(matchPronunciations("effect wins", null, [insensitive, sensitive])).toEqual([
      match("effect", insensitive),
      plain(" wins"),
    ])
    expect(matchPronunciations("EFFECT wins", null, [insensitive, sensitive])).toEqual([
      match("EFFECT", insensitive),
      plain(" wins"),
    ])
  })

  it("prefers a rule of the Episode language over a global rule of the same length", () => {
    const globalSql = rule("SQL", "sequel")
    const englishSql = rule("SQL", "ess cue ell", "en")
    expect(matchPronunciations("SQL", "en-US", [globalSql, englishSql])).toEqual([
      match("SQL", englishSql),
    ])
    expect(matchPronunciations("SQL", null, [globalSql, englishSql])).toEqual([match("SQL", globalSql)])
  })

  it("keeps every match in one text and the original spelling", () => {
    const sql = rule("SQL", "sequel")
    const cpp = rule("C++", "see plus plus")
    expect(matchPronunciations("sql and C++ rock", null, [sql, cpp])).toEqual([
      match("sql", sql),
      plain(" and "),
      match("C++", cpp),
      plain(" rock"),
    ])
    expect(matchPronunciations("SQL SQL", null, [sql])).toEqual([
      match("SQL", sql),
      plain(" "),
      match("SQL", sql),
    ])
  })

  it("caches the index per rules array but not across languages", () => {
    const nginx = rule("Nginx", "engine x", "en")
    const rules = [nginx]
    expect(matchPronunciations("Nginx", "en", rules)).toEqual([match("Nginx", nginx)])
    expect(matchPronunciations("Nginx", "is", rules)).toEqual([plain("Nginx")])
    expect(matchPronunciations("Nginx", "en", rules)).toEqual([match("Nginx", nginx)])
    expect(matchPronunciations("Nginx", "en-IE", rules)).toEqual([match("Nginx", nginx)])
  })
})

describe("matchedPronunciationRules", () => {
  it("lists each matched rule once, in first-seen order", () => {
    const sql = rule("SQL", "sequel")
    const cpp = rule("C++", "see plus plus")
    const unused = rule("Nginx", "engine x")
    expect(
      matchedPronunciationRules(["SQL and C++", "SQL again", "C++ and SQL"], null, [sql, cpp, unused]),
    ).toEqual([sql, cpp])
  })

  it("returns nothing when no rule applies", () => {
    expect(matchedPronunciationRules(["Nginx"], null, [rule("Nginx", "engine x", "en")])).toEqual([])
    expect(matchedPronunciationRules([], null, [rule("SQL", "sequel")])).toEqual([])
  })
})
