import { expect, it } from "@effect/vitest"
import { RATES } from "~/playback/model"
import { stepPlaybackRate } from "~/playback/rate"

it("steps through the available rates in both directions and clamps at the ends", () => {
  expect(RATES.map((rate) => stepPlaybackRate(rate, "Down"))).toEqual([0.75, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5])
  expect(RATES.map((rate) => stepPlaybackRate(rate, "Up"))).toEqual([1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3])
})

it("steps to the next available rate from an arbitrary stored rate", () => {
  expect(stepPlaybackRate(1.6, "Down")).toBe(1.5)
  expect(stepPlaybackRate(1.6, "Up")).toBe(1.75)
  expect(stepPlaybackRate(0.5, "Down")).toBe(0.75)
  expect(stepPlaybackRate(4, "Up")).toBe(3)
})
