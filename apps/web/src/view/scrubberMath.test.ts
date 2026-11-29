import { expect, it } from "@effect/vitest"
import { chapterTickPercents, scrubberFraction, scrubberHover } from "~/view/scrubberMath"

const timedChapters = (...durations: ReadonlyArray<number>) => durations.map((durationMs, index) => ({
  index,
  title: index === 0 ? "Morning" : "Evening",
  durationMs,
  url: "/chapter.m4a",
  timingUrl: null,
}))
const chapters = timedChapters(26_825, 19_700)
const singleChapter = chapters.slice(0, 1)

it("marks each interior Chapter boundary on the range input scale", () => {
  expect(chapterTickPercents(chapters)).toEqual([(26_825 / 47_000) * 100])
  expect(chapterTickPercents(singleChapter)).toEqual([])
  expect(chapterTickPercents(timedChapters(1000, 1000, 1000))).toEqual([(1 / 3) * 100, (2 / 3) * 100])
  expect(chapterTickPercents(timedChapters(0, 1000, 0))).toEqual([])
  expect(chapterTickPercents(timedChapters(1000, 0, 1000))).toEqual([50])
})

it("maps viewport coordinates to the track and clamps at both ends", () => {
  expect(scrubberFraction(50, 100, 200)).toBe(0)
  expect(scrubberFraction(150, 100, 200)).toBe(0.25)
  expect(scrubberFraction(350, 100, 200)).toBe(1)
  expect(scrubberFraction(150, 100, 0)).toBe(0)
})

it("shows the Chapter at the snapped hovered time and caps the rounded final stop at the duration", () => {
  expect(scrubberHover(chapters, -0.1)).toEqual({ timeMs: 0, title: "Morning" })
  expect(scrubberHover(chapters, 0.5)).toEqual({ timeMs: 24_000, title: "Morning" })
  expect(scrubberHover(chapters, 26_825 / 47_000)).toEqual({ timeMs: 27_000, title: "Evening" })
  expect(scrubberHover(chapters, 1.1)).toEqual({ timeMs: 46_525, title: "Evening" })
  expect(scrubberHover(singleChapter, 1)).toEqual({ timeMs: 26_825, title: undefined })
})
