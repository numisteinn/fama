import { RATES } from "~/playback/model"

export const stepPlaybackRate = (rate: number, direction: "Down" | "Up"): number =>
  direction === "Down"
    ? RATES.findLast((candidate) => candidate < rate) ?? RATES[0]
    : RATES.find((candidate) => candidate > rate) ?? Math.max(...RATES)
