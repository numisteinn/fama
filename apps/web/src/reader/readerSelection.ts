import type { CreateBookmark } from "@fama/contracts"
import { bookmarkQuote } from "~/core/bookmarks"

const boundarySegment = (node: Node) =>
  (node instanceof Element ? node : node.parentElement)?.closest("#reader [data-segment-start]") ?? null

/** A Bookmark stays in one Chapter. Use DOM range order so a backward selection keeps the same offsets. */
export const readHighlightSelection = (selection: Selection | null): CreateBookmark | null => {
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const start = boundarySegment(range.startContainer)
  const end = boundarySegment(range.endContainer)
  const chapter = start?.getAttribute("data-segment-chapter") ?? null
  if (chapter === null || chapter !== end?.getAttribute("data-segment-chapter")) return null
  const quote = bookmarkQuote(range.toString())
  if (quote.length === 0) return null
  return {
    chapterIndex: Number(chapter),
    offsetMs: Number(start?.getAttribute("data-segment-start")),
    endOffsetMs: Number(end.getAttribute("data-segment-end")),
    quote,
  }
}
