import type { Segment } from "@fama/contracts"

export interface MatchRange {
  readonly start: number
  readonly end: number
}

export interface SegmentMatch {
  readonly chapter: number
  readonly segment: number
  readonly ranges: ReadonlyArray<MatchRange>
}

const graphemes = new Intl.Segmenter()

// Keep UTF-16 offsets into the original text when NFC composes a grapheme.
const originalRanges = (text: string, ranges: ReadonlyArray<MatchRange>): ReadonlyArray<MatchRange> => {
  const changed: Array<{ start: number; end: number; original: MatchRange }> = []
  let normalizedOffset = 0
  for (const { segment, index } of graphemes.segment(text)) {
    const normalized = segment.normalize()
    const end = normalizedOffset + normalized.length
    if (segment !== normalized) {
      changed.push({ start: normalizedOffset, end, original: { start: index, end: index + segment.length } })
    }
    normalizedOffset = end
  }
  const restore = (offset: number, edge: "start" | "end"): number => {
    let delta = 0
    for (const { start, end, original } of changed) {
      if (offset <= start) break
      if (offset < end) return original[edge]
      delta = original.end - end
    }
    return offset + delta
  }
  const result: Array<MatchRange> = []
  let previousEnd = 0
  for (const { start, end } of ranges) {
    const restored = { start: restore(start, "start"), end: restore(end, "end") }
    if (restored.start < previousEnd) continue
    result.push(restored)
    previousEnd = restored.end
  }
  return result
}

export const searchMatches = (
  chapters: ReadonlyMap<number, ReadonlyArray<Segment>>,
  query: string,
): ReadonlyArray<SegmentMatch> => {
  const term = query.trim().normalize()
  if (term.length === 0) return []
  const literal = term.replace(/[.*+?^$()[\]{}|\\]/g, "\\$&")
  const pattern = new RegExp(literal, "giu")
  const matches: Array<SegmentMatch> = []
  for (const [chapter, segments] of Array.from(chapters).toSorted(([a], [b]) => a - b)) {
    segments.forEach(({ text }, segment) => {
      const normalized = text.normalize()
      const ranges: Array<MatchRange> = []
      for (const match of normalized.matchAll(pattern)) {
        ranges.push({ start: match.index, end: match.index + match[0].length })
      }
      if (ranges.length === 0) return
      matches.push({ chapter, segment, ranges: normalized === text ? ranges : originalRanges(text, ranges) })
    })
  }
  return matches
}

export const nextMatchIndex = (index: number, count: number): number =>
  count === 0 ? -1 : (index + 1) % count

export const prevMatchIndex = (index: number, count: number): number =>
  count === 0 ? -1 : index <= 0 ? count - 1 : index - 1

export const searchMarkId = (chapter: number, segment: number, start: number): string =>
  `reader-match-${chapter}-${segment}-${start}`
