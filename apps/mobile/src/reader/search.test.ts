import type { Chapter, Segment } from "@fama/contracts"
import { describe, expect, test } from "vitest"
import { nextMatch, previousMatch, searchMatches } from "./search"
import { type ReaderText, rowsOf } from "./text"

const segment = (text: string, endsParagraph = true): Segment => ({ text, startMs: 0, endMs: 1, endsParagraph })

const chapter = (index: number, title: string): Chapter => ({
  index,
  title,
  durationMs: 1000,
  url: `${index}.m4a`,
  timingUrl: `${index}.json`,
})

const loaded = (segments: ReadonlyArray<Segment>): ReaderText["chapters"][number] => ({ _tag: "Loaded", key: "", segments })

describe("Read-along search", () => {
  test("returns the visible row and all ranges for each matching Segment, across chapters", () => {
    const chapters = [chapter(0, "Start"), chapter(1, "Waiting"), chapter(2, "HÖFN")]
    const text: ReaderText = {
      episodeId: "episode",
      chapters: [
        loaded([segment("Höfn, HÖFN.", false), segment("Við höfn.")]),
        { _tag: "Loading", key: "" },
        loaded([segment("höfn"), segment("höfnin")]),
      ],
    }
    expect(searchMatches(rowsOf(chapters, text), text, " höfn ")).toEqual([
      { rowIndex: 1, mark: { chapter: 0, segment: 0 }, segmentIndex: 0, ranges: [{ start: 0, end: 4 }, { start: 6, end: 10 }] },
      { rowIndex: 1, mark: { chapter: 0, segment: 1 }, segmentIndex: 1, ranges: [{ start: 4, end: 8 }] },
      { rowIndex: 4, mark: { chapter: 2, segment: 0 }, segmentIndex: 0, ranges: [{ start: 0, end: 4 }] },
      { rowIndex: 5, mark: { chapter: 2, segment: 1 }, segmentIndex: 1, ranges: [{ start: 0, end: 4 }] },
    ])
  })

  test("matches Icelandic case and literal punctuation at offsets in the original text", () => {
    const value = "😀İ (ÁÉÍÓÚÝÞÆÖÐ)."
    const text: ReaderText = { episodeId: "episode", chapters: [loaded([segment(value)])] }
    const rows = rowsOf([chapter(0, "Start")], text)
    expect(searchMatches(rows, text, "(áéíóúýþæöð).")[0]?.ranges).toEqual([{ start: 4, end: value.length }])
    expect(searchMatches(rows, text, "ae")).toEqual([])
    expect(searchMatches(rows, text, "  ")).toEqual([])
  })

  test("steps in both directions and wraps at each end", () => {
    expect(nextMatch(-1, 3)).toBe(0)
    expect(nextMatch(0, 3)).toBe(1)
    expect(nextMatch(2, 3)).toBe(0)
    expect(previousMatch(2, 3)).toBe(1)
    expect(previousMatch(0, 3)).toBe(2)
    expect(nextMatch(-1, 0)).toBe(-1)
    expect(previousMatch(-1, 0)).toBe(-1)
  })

  test("scans 2,500 Segments in under 10 ms", () => {
    const segments = Array.from({ length: 2500 }, (_, index) =>
      segment(`Segment ${index}. The boats float out past the harbour, where gulls circle over the harbour.`, index % 50 === 49),
    )
    const text: ReaderText = { episodeId: "episode", chapters: [loaded(segments)] }
    const rows = rowsOf([chapter(0, "Start")], text)
    searchMatches(rows, text, "harbour")
    const times = Array.from({ length: 5 }, () => {
      const start = performance.now()
      const matches = searchMatches(rows, text, "harbour")
      const elapsed = performance.now() - start
      expect(matches).toHaveLength(2500)
      return elapsed
    }).toSorted((a, b) => a - b)
    expect(times[2]).toBeLessThan(10)
  })
})
