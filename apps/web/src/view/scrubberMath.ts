import type { Chapter } from "@fama/contracts"
import { SCRUB_STEP_MS, locate, scrubMaxMs, totalMs } from "~/core/timeline"

export const chapterTickPercents = (chapters: ReadonlyArray<Chapter>): ReadonlyArray<number> => {
  const max = scrubMaxMs(chapters)
  let startMs = 0
  const percents: Array<number> = []
  for (const chapter of chapters) {
    if (startMs > 0 && startMs < max) {
      const percent = (startMs / max) * 100
      if (percents[percents.length - 1] !== percent) percents.push(percent)
    }
    startMs += chapter.durationMs
  }
  return percents
}

export const scrubberFraction = (clientX: number, left: number, width: number): number =>
  width > 0 ? Math.max(0, Math.min(1, (clientX - left) / width)) : 0

export const scrubberHover = (chapters: ReadonlyArray<Chapter>, fraction: number) => {
  const durationMs = totalMs(chapters)
  // Match the slider scale and its 1 s snap steps, capping the rounded-up final stop at the duration.
  const snapped = Math.round((fraction * scrubMaxMs(chapters)) / SCRUB_STEP_MS) * SCRUB_STEP_MS
  const timeMs = Math.max(0, Math.min(durationMs, snapped))
  const title = chapters.length > 1 ? chapters[locate(chapters, timeMs).index]?.title : undefined
  return { timeMs, title }
}
