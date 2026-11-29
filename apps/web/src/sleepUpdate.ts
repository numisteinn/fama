import { Option } from "effect"
import { LoadChapter, SetAudioVolume } from "~/core/audio"
import { chapterStartMs } from "~/core/timeline"
import { type AppModel, current } from "~/model"
import { Player } from "~/playback/player"
import {
  SleepTimer,
  applySleepChoice,
  endedChapterSleep,
  isSleepFaded,
  pauseSleep,
  sleepVolume,
  tickSleep,
} from "~/playback/sleepTimer"
import { runPlayer } from "~/playerGlue"
import { type Step, type StepReturn } from "~/transition"

const isPlaying = (model: AppModel) => model.playback._tag === "Loaded" && model.playback.isPlaying
const isActive = (model: AppModel) =>
  model.playback._tag === "Loaded" && (model.playback.isPlaying || model.playback.isWaiting)

const isAtEpisodeEnd = (model: AppModel): boolean =>
  Option.exists(current(model), ({ playback, episode }) => {
    const last = episode.chapters.length - 1
    const chapter = episode.chapters[last]
    return chapter !== undefined && playback.chapter === last && playback.offsetMs >= chapter.durationMs
  })

export const pickedSleep = (model: AppModel, value: string, nowMs: number): StepReturn => {
  const next = applySleepChoice(model.sleep, value, nowMs, isActive(model))
  if (Option.isNone(next) || model.playback._tag !== "Loaded") return { model }
  return {
    model: { ...model, sleep: next.value, sleepAtMs: nowMs },
    commands: isSleepFaded(model.sleep, model.sleepAtMs) ? [SetAudioVolume.make({ volume: 1 })] : [],
  }
}

export const tickedSleep = (model: AppModel, nowMs: number): StepReturn => {
  if (!isActive(model)) return { model }
  if (model.sleep._tag !== "Countdown" && model.sleep._tag !== "PausedCountdown") return { model }
  if (nowMs < model.sleepAtMs) return { model }
  const tick = tickSleep(model.sleep, nowMs)
  const next = { ...model, sleep: tick.sleep, sleepAtMs: nowMs }
  if (tick.isPauseDue) return runPlayer(next, Player.askPause)
  return tick.volume < 1 && isPlaying(next)
    ? { model: next, commands: [SetAudioVolume.make({ volume: tick.volume })] }
    : { model: next }
}

export const endedChapterWithSleep = (model: AppModel): StepReturn => {
  const ended = endedChapterSleep(model.sleep)
  const after = runPlayer(model, Player.endChapter)
  if (!ended.isPauseDue) return after
  const loaded = current(after.model)
  if (Option.isNone(loaded)) return after
  const { playback, episode } = loaded.value
  const paused = runPlayer({ ...after.model, sleep: ended.sleep }, Player.askPause)
  const boundaryMs = chapterStartMs(episode.chapters, playback.chapter) + playback.offsetMs
  return runPlayer(paused.model, Player.seek(boundaryMs))
}

const sleepAfterDeactivate = (model: AppModel): SleepTimer =>
  model.sleep._tag !== "Countdown"
    ? model.sleep
    : isAtEpisodeEnd(model)
      ? SleepTimer.Off()
      : pauseSleep(model.sleep, model.sleepAtMs)

const isFadedChapterLoad = (model: AppModel, commands: ReadonlyArray<{ readonly name: string }>): boolean =>
  isPlaying(model) &&
  isSleepFaded(model.sleep, model.sleepAtMs) &&
  commands.some((command) => command.name === LoadChapter.key)

export const reconcileWithSleep = (before: AppModel): Step => (state) => {
  const reconciled = runPlayer(state, Player.reconcile)
  const { model } = reconciled
  const commands = reconciled.commands ?? []
  if (model.playback._tag === "Stopped") {
    if (state.playback._tag === "Stopped" && Option.isNone(state.maybeListening)) return reconciled
    return {
      ...reconciled,
      model: { ...model, maybeScrubMs: Option.none(), sleep: SleepTimer.Off() },
    }
  }
  if (before.playback._tag === "Loaded" && before.playback.episodeId !== model.playback.episodeId) {
    return { ...reconciled, model: { ...model, sleep: SleepTimer.Off() } }
  }
  if (isActive(before) && !isActive(model)) {
    const nextSleep = sleepAfterDeactivate(model)
    const needsRestore =
      isPlaying(before) && !isPlaying(state) && !isPlaying(model) && isSleepFaded(before.sleep, before.sleepAtMs)
    return {
      model: nextSleep === model.sleep ? model : { ...model, sleep: nextSleep },
      commands: needsRestore ? [...commands, SetAudioVolume.make({ volume: 1 })] : commands,
    }
  }
  if (isFadedChapterLoad(model, commands)) {
    return {
      model,
      commands: [...commands, SetAudioVolume.make({ volume: sleepVolume(model.sleep, model.sleepAtMs) })],
    }
  }
  return reconciled
}
