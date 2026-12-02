import type { Mark, ReaderText, Row } from "./text"

export type MatchRange = { readonly start: number; readonly end: number }
export type SearchMatch = {
  readonly rowIndex: number
  readonly mark: Mark
  readonly segmentIndex: number
  readonly ranges: ReadonlyArray<MatchRange>
}

/** One match per matching Segment, with all its ranges in display order. */
export function searchMatches(rows: ReadonlyArray<Row>, text: ReaderText, query: string): ReadonlyArray<SearchMatch> {
  const literal = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  if (literal === "") return []
  // Match the displayed string directly so offsets still refer to the original UTF-16 text.
  const pattern = new RegExp(literal, "giu")
  const matches: SearchMatch[] = []
  rows.forEach((row, rowIndex) => {
    const add = (segmentIndex: number, value: string) => {
      let hit = pattern.exec(value)
      if (hit === null) return
      const ranges: MatchRange[] = []
      do {
        ranges.push({ start: hit.index, end: hit.index + hit[0].length })
        hit = pattern.exec(value)
      } while (hit !== null)
      matches.push({ rowIndex, mark: { chapter: row.chapter, segment: segmentIndex }, segmentIndex, ranges })
    }
    if (row._tag === "Heading" && row.segment !== null) add(row.segment, row.title)
    if (row._tag !== "Paragraph") return
    const chapter = text.chapters[row.chapter]
    if (chapter?._tag !== "Loaded") return
    for (let index = row.first; index <= row.last; index++) {
      const segment = chapter.segments[index]
      if (segment !== undefined) add(index, segment.text)
    }
  })
  return matches
}

export const nextMatch = (index: number, count: number): number =>
  count === 0 ? -1 : (index + 1) % count

export const previousMatch = (index: number, count: number): number =>
  count === 0 || index <= 0 ? count - 1 : index - 1
