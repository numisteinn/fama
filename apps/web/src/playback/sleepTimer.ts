import { UiSchema } from "@effect/ui"
import { Option, Schema } from "effect"
import { formatClock } from "~/lib/format"

/**
 * What the listener set before falling asleep: a countdown the tab pauses at, the end of the current
 * chapter, or nothing. All of the timer's math lives here, pure: the update layer only carries the
 * state and sends what these helpers return.
 */
export const SleepTimer = UiSchema.TaggedEnum({
  Off: {},
  Countdown: { endsAtMs: Schema.Number },
  PausedCountdown: { remainingMs: Schema.Number },
  EndOfChapter: {},
})
export type SleepTimer = typeof SleepTimer.Type

/** The last stretch of a countdown, where the volume ramps down to 0. */
export const FADE_MS = 3000
/** The minutes the menu offers. */
export const SLEEP_PRESET_MINUTES = [15, 30, 45, 60] as const
/** What `+5 min` adds to an active countdown. */
export const EXTEND_MINUTES = 5
/** The countdown ticks; the fade ticks faster, so the ramp stays smooth. */
export const SLEEP_TICK_MS = 500
export const SLEEP_FADE_TICK_MS = 250

/** What a tick of a countdown says: the state after it, the volume to hold, and the pause it asks for. */
export interface SleepTick {
  readonly sleep: SleepTimer
  readonly remainingMs: number
  readonly volume: number
  readonly isPauseDue: boolean
}

/** A countdown of `minutes` from `nowMs`, or paused with that duration while playback is paused. */
export const setSleepPreset = (minutes: number, nowMs: number, isRunning = true): SleepTimer =>
  isRunning
    ? SleepTimer.Countdown({ endsAtMs: nowMs + minutes * 60_000 })
    : SleepTimer.PausedCountdown({ remainingMs: minutes * 60_000 })

/** `+5 min`: five more minutes after the later of `nowMs` and the countdown's end. */
export const extendSleep = (sleep: SleepTimer, nowMs: number): SleepTimer =>
  sleep._tag === "Countdown"
    ? SleepTimer.Countdown({ endsAtMs: Math.max(nowMs, sleep.endsAtMs) + EXTEND_MINUTES * 60_000 })
    : sleep._tag === "PausedCountdown"
      ? SleepTimer.PausedCountdown({ remainingMs: Math.max(0, sleep.remainingMs) + EXTEND_MINUTES * 60_000 })
      : sleep

/** Freezes a running countdown at `atMs` when playback pauses, so the badge stays truthful and no ticks run. */
export const pauseSleep = (sleep: SleepTimer, atMs: number): SleepTimer => {
  if (sleep._tag !== "Countdown") return sleep
  const remainingMs = sleepRemainingMs(sleep, atMs)
  return remainingMs > 0 ? SleepTimer.PausedCountdown({ remainingMs }) : SleepTimer.Off()
}

/** What a menu pick means. `None` when `value` names no choice. */
export const applySleepChoice = (
  sleep: SleepTimer,
  value: string,
  nowMs: number,
  isRunning = true,
): Option.Option<SleepTimer> => {
  if (value === "off") return Option.some(SleepTimer.Off())
  if (value === "end") return Option.some(SleepTimer.EndOfChapter())
  if (value === "+5") return Option.some(extendSleep(sleep, nowMs))
  const minutes = Number(value)
  return (SLEEP_PRESET_MINUTES as ReadonlyArray<number>).includes(minutes)
    ? Option.some(setSleepPreset(minutes, nowMs, isRunning))
    : Option.none()
}

/** How long a countdown still has; 0 with no countdown. */
export const sleepRemainingMs = (sleep: SleepTimer, nowMs: number): number =>
  sleep._tag === "Countdown"
    ? Math.max(0, sleep.endsAtMs - nowMs)
    : sleep._tag === "PausedCountdown"
      ? Math.max(0, sleep.remainingMs)
      : 0

/** The volume the fade holds: 1 until the last `FADE_MS` of a running countdown, then a ramp down to 0. */
export const sleepVolume = (sleep: SleepTimer, nowMs: number): number =>
  sleep._tag === "Countdown" ? Math.min(1, Math.max(0, (sleep.endsAtMs - nowMs) / FADE_MS)) : 1

/** True while the fade holds the volume below 1. */
export const isSleepFaded = (sleep: SleepTimer, nowMs: number): boolean => sleepVolume(sleep, nowMs) < 1

const remainingSeconds = (sleep: SleepTimer, nowMs: number) => Math.ceil(sleepRemainingMs(sleep, nowMs) / 1000)

/** `14:32` while a countdown is armed, `Ch. end` at the end of a chapter, nothing when off. */
export const sleepBadge = (sleep: SleepTimer, nowMs: number): string | null =>
  sleep._tag === "Countdown" || sleep._tag === "PausedCountdown"
    ? formatClock(remainingSeconds(sleep, nowMs) * 1000)
    : sleep._tag === "EndOfChapter"
      ? "Ch. end"
      : null

/**
 * A tick of the timer while playback is active (playing or waiting for the next chapter). A paused
 * countdown resumes from `nowMs`; a running countdown that reaches 0 asks to pause and goes off.
 */
export const tickSleep = (sleep: SleepTimer, nowMs: number): SleepTick => {
  if (sleep._tag === "PausedCountdown") {
    const remainingMs = Math.max(0, sleep.remainingMs)
    if (remainingMs === 0) return { sleep: SleepTimer.Off(), remainingMs: 0, volume: 1, isPauseDue: true }
    const running = SleepTimer.Countdown({ endsAtMs: nowMs + remainingMs })
    return { sleep: running, remainingMs, volume: sleepVolume(running, nowMs), isPauseDue: false }
  }
  const remainingMs = sleepRemainingMs(sleep, nowMs)
  if (sleep._tag === "Countdown" && remainingMs === 0) {
    return { sleep: SleepTimer.Off(), remainingMs: 0, volume: 1, isPauseDue: true }
  }
  return { sleep, remainingMs, volume: sleepVolume(sleep, nowMs), isPauseDue: false }
}

export const sleepLabel = (sleep: SleepTimer, nowMs: number): string => {
  if (sleep._tag === "Off") return "Sleep timer, off"
  if (sleep._tag === "EndOfChapter") return "Sleep timer, end of chapter"
  const seconds = remainingSeconds(sleep, nowMs)
  const minutes = Math.floor(seconds / 60)
  const parts = [
    minutes > 0 ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "",
    seconds % 60 > 0 || minutes === 0 ? `${seconds % 60} ${seconds % 60 === 1 ? "second" : "seconds"}` : "",
  ].filter(Boolean)
  return `Sleep timer, ${parts.join(" ")} left`
}

/** The end of a chapter: an End-of-chapter timer pauses at the boundary and goes off. */
export const endedChapterSleep = (sleep: SleepTimer): { readonly sleep: SleepTimer; readonly isPauseDue: boolean } =>
  sleep._tag === "EndOfChapter" ? { sleep: SleepTimer.Off(), isPauseDue: true } : { sleep, isPauseDue: false }

/**
 * The choice the menu marks as current. `Off` and End of chapter name their state; a countdown marks
 * nothing, because `+5 min` extends whatever is left rather than selecting a length.
 */
export const sleepChoiceValue = (sleep: SleepTimer): string | null =>
  sleep._tag === "Off" ? "off" : sleep._tag === "EndOfChapter" ? "end" : null
