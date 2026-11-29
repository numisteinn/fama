import type { Chapter } from "@fama/contracts"
import { locate, scrubMaxMs, totalMs } from "~/core/timeline"

export const chapterTickPercents = (chapters: ReadonlyArray<Chapter>): ReadonlyArray<number> => {
  const max = scrubMaxMs(chapters)
  let startMs = 0
  const percents: Array<number> = []
  for (const chapter of chapters) {
    if (startMs > 0 && startMs < max) percents.push((startMs / max) * 100)
    startMs += chapter.durationMs
  }
  return percents
}

export const scrubberFraction = (clientX: number, left: number, width: number): number =>
  width > 0 ? Math.max(0, Math.min(1, (clientX - left) / width)) : 0

export const scrubberHover = (chapters: ReadonlyArray<Chapter>, fraction: number) => {
  const durationMs = totalMs(chapters)
  // Match the slider scale, including its rounded-up final stop.
  const timeMs = Math.max(0, Math.min(durationMs, Math.round(fraction * scrubMaxMs(chapters))))
  const title = chapters.length > 1 ? chapters[locate(chapters, timeMs).index]?.title : undefined
  return { timeMs, title }
}
