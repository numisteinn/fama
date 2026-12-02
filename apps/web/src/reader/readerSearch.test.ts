import type { Segment } from "@fama/contracts"
import { describe, expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { READER_PREFS_KEY } from "~/core/flags"
import { defaultReaderPrefs, loadReaderPrefs, saveReaderPrefs } from "~/reader/readerPrefs"
import { nextMatchIndex, prevMatchIndex, searchMatches } from "~/reader/readerSearch"

const segment = (text: string): Segment => ({ text, startMs: 0, endMs: 500, endsParagraph: true })

describe("Read-along search", () => {
  it("matches Icelandic letters in reading order and returns offsets into the original text", () => {
    const word = "áéíóúýþæöð"
    const decomposed = word.toUpperCase().normalize("NFD")
    const first = segment(`🚢 ${decomposed} ${word}`)
    const last = segment(word.toUpperCase())
    const chapters = new Map([[4, [last]], [1, [segment("Other words"), first]]])

    const matches = searchMatches(chapters, `  ${word}  `)
    expect(matches).toEqual([
      { chapter: 1, segment: 1, ranges: [{ start: 3, end: 3 + decomposed.length }, {
        start: 4 + decomposed.length, end: first.text.length,
      }] },
      { chapter: 4, segment: 0, ranges: [{ start: 0, end: last.text.length }] },
    ])
  })

  it("treats punctuation as text, preserves accents and ignores a blank query", () => {
    const chapters = new Map([[0, [segment("Á. (a.)")]]])
    expect(searchMatches(chapters, "a.")).toEqual([{ chapter: 0, segment: 0, ranges: [{ start: 4, end: 6 }] }])
    expect(searchMatches(chapters, "   ")).toEqual([])
  })

  it("wraps in both directions and returns no index when there are no matches", () => {
    expect(nextMatchIndex(0, 3)).toBe(1)
    expect(nextMatchIndex(2, 3)).toBe(0)
    expect(prevMatchIndex(2, 3)).toBe(1)
    expect(prevMatchIndex(0, 3)).toBe(2)
    expect(nextMatchIndex(0, 0)).toBe(-1)
    expect(prevMatchIndex(0, 0)).toBe(-1)
  })

  it("scans 2,500 Segments in under 16 ms", () => {
    const chapters = new Map(Array.from({ length: 5 }, (_chapter, chapter) => [chapter,
      Array.from({ length: 500 }, (_, index) => segment(index % 10 === 0
        ? "Báturinn fór yfir fjörðinn og lagðist svo að bryggju."
        : "Gatan var hljóð þegar fólkið kom heim úr vinnu.")),
    ]))

    const started = performance.now()
    const matches = searchMatches(chapters, "FJÖRÐINN")
    expect(performance.now() - started).toBeLessThan(16)
    expect(matches).toHaveLength(250)
  })
})

describe("Reading settings storage", () => {
  it("uses default settings when storage has broken JSON or unknown values", () => {
    try {
      localStorage.setItem(READER_PREFS_KEY, "{")
      expect(loadReaderPrefs()).toEqual(defaultReaderPrefs)
      localStorage.setItem(READER_PREFS_KEY, JSON.stringify({ size: "xxl", font: "serif", theme: "sepia" }))
      expect(loadReaderPrefs()).toEqual(defaultReaderPrefs)
    } finally {
      localStorage.removeItem(READER_PREFS_KEY)
    }
  })

  it("uses default settings and allows changes when storage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined)
    try {
      expect(loadReaderPrefs()).toEqual(defaultReaderPrefs)
      expect(() => saveReaderPrefs({ size: "xl", font: "serif", theme: "dark" })).not.toThrow()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
