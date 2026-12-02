import { playStart, type Episode, type EpisodeProgress } from "@fama/contracts"
import { useSyncExternalStore } from "react"
import type { Api } from "../lib/api"
import { isActive } from "../lib/format"
import { jsonFile } from "../lib/jsonFile"
import { type Core, type PlayerEffect, type PlayerEvent, initialCore, isWaitingForChapter, step } from "./core"
import { FamaPlayer, type NativeStatus, type Track } from "./native"
import { progress } from "./progress"

// One native player per app. `core.ts` decides what it does: this module only gives the core each event, and runs
// the effects the core returns, in their order. It decides nothing itself.

type Prefs = { rate: number; lastEpisodeId: string | null }

const prefsFile = jsonFile<Prefs>("player.json", { rate: 1, lastEpisodeId: null })

let prefs = prefsFile.read()
let core: Core = initialCore(progress.entries())
/** Where chapter audio comes from. The screens and `PlayerSync` give it before a load. */
let source: TrackSource | null = null
/** The server this account talks to. */
let api: Api | null = null

const statusListeners = new Set<() => void>()
const observerListeners = new Set<(kind: "status" | "seek", targetPositionSec?: number) => void>()

export type TrackSource = {
  mediaUrl(path: string): string
  localUri(episodeId: string, index: number, url: string): string | null
}

function tracksOf(episode: Episode, from: TrackSource): Track[] {
  return episode.chapters.map((chapter) => ({
    url: from.localUri(episode.id, chapter.index, chapter.url) ?? from.mediaUrl(chapter.url),
    title: chapter.title,
    durationMs: chapter.durationMs,
  }))
}

function infoOf(episode: Episode, from: TrackSource) {
  return {
    episodeId: episode.id,
    title: episode.title,
    artist: episode.author,
    artworkUrl: episode.coverUrl ? from.mediaUrl(episode.coverUrl) : null,
  }
}

/** Tells the core the resolved URLs of the loaded episode, so a download can hot-swap them in place. */
function resolveLoaded(episodes: ReadonlyArray<Episode>, from: TrackSource) {
  const id = core.told?.episodeId ?? core.episodeId
  if (id === null) return
  const episode = episodes.find((listed) => listed.id === id)
  if (episode === undefined) return
  dispatch({ _tag: "Resolved", episodeId: id, urls: tracksOf(episode, from).map((track) => track.url) })
}

function remember(episodeId: string | null) {
  if (prefs.lastEpisodeId === episodeId) return
  prefs = { ...prefs, lastEpisodeId: episodeId }
  prefsFile.write(prefs)
}

/** Sends the device's entry. The server keeps the newer one and answers with what it stores. */
async function push(episodeId: string, sent: EpisodeProgress) {
  const target = api
  if (!target) return
  try {
    const stored = await target.putProgress(episodeId, sent)
    dispatch({ _tag: "PushAnswered", episodeId, sent, stored })
  } catch {
    // Offline or refused: the entry stays newer than the server's and goes out on the next library load.
  }
}

/** One effect of the core. The native calls of one event reach the native player in the order the core gave. */
function run(effect: PlayerEffect) {
  switch (effect._tag) {
    case "Load": {
      if (!source) return
      const { episode } = effect
      remember(episode.id)
      void FamaPlayer.load({
        ...infoOf(episode, source),
        tracks: tracksOf(episode, source),
        expectsMore: isActive(episode.job),
        position: effect.positionMs / 1000,
        rate: prefs.rate,
        autoplay: effect.autoplay,
      })
      return
    }
    case "UpdateTracks":
      if (source) void FamaPlayer.updateTracks(tracksOf(effect.episode, source), isActive(effect.episode.job))
      return
    case "Seek":
      void FamaPlayer.seek(effect.positionMs / 1000)
      return
    case "Skip":
      void FamaPlayer.skip(effect.deltaMs / 1000)
      return
    case "Play":
      void FamaPlayer.play()
      return
    case "Pause":
      void FamaPlayer.pause()
      return
    case "Unload":
      void FamaPlayer.unload()
      return
    case "Push":
      void push(effect.episodeId, effect.entry)
      return
  }
}

/** Gives the core one event, keeps what it now holds, and runs its effects. */
function dispatch(event: PlayerEvent) {
  const before = core
  const result = step(core, event, new Date().toISOString())
  core = result.core
  if (core.entries !== before.entries) progress.replace(core.entries)
  for (const effect of result.effects) run(effect)
  if (core.status !== before.status) {
    statusListeners.forEach((listener) => listener())
    observerListeners.forEach((listener) => listener("status"))
  }
}

/** Swift already loaded these tracks. Adopt them before passing the status to the core. */
function acceptStatus(status: NativeStatus) {
  const from = status.handoffFrom
  if (from !== null && from !== undefined && core.told?.episodeId === from.episodeId) {
    const episode = core.library.find((item) => item.id === status.episodeId)
    if (episode !== undefined && source !== null) {
      const urls = tracksOf(episode, source).map((track) => track.url)
      core = {
        ...core,
        episodeId: episode.id,
        resolved: { episodeId: episode.id, urls },
        told: {
          episodeId: episode.id,
          urls: episode.chapters.map((chapter) => chapter.url),
          resolvedUrls: urls,
          durations: episode.chapters.map((chapter) => chapter.durationMs),
          expectsMore: false,
        },
        followedAt: core.entries[episode.id]?.updatedAt ?? null,
        tracker: {
          episodeId: episode.id,
          savedMs: Math.round(status.position * 1000),
          playing: false,
          ended: false,
        },
        awaitingPause: false,
        landingMs: null,
        shortOfMs: null,
      }
      remember(episode.id)
      // Up Next owns the handoff. The old Episode is no longer loaded, so marking it sends no Pause.
      dispatch({ _tag: "MarkProgress", episodeId: from.episodeId, positionMs: Math.round(from.duration * 1000) })
    }
  }
  dispatch({ _tag: "Status", status })
}

FamaPlayer.addListener("onStatus", acceptStatus)

let staged = ""

export function subscribePlayer(listener: (kind: "status" | "seek", targetPositionSec?: number) => void): () => void {
  observerListeners.add(listener)
  return () => observerListeners.delete(listener)
}

export function getPlayerState(): { readonly status: NativeStatus; readonly episode: Episode | null } {
  const episode =
    core.status.episodeId === null
      ? null
      : (core.library.find((item) => item.id === core.status.episodeId) ?? null)
  return { status: core.status, episode }
}

export function usePlayerStatus(): NativeStatus {
  return useSyncExternalStore(
    (listener) => {
      statusListeners.add(listener)
      return () => statusListeners.delete(listener)
    },
    () => core.status,
  )
}

export function lastEpisodeId(): string | null {
  return prefs.lastEpisodeId
}

export const player = {
  stageNext(episode: Episode | null, from: TrackSource | null, afterEpisodeId: string | null, deadlineMs: number | null) {
    const options = episode === null || from === null || afterEpisodeId === null ? null : {
      ...infoOf(episode, from),
      afterEpisodeId,
      deadlineMs,
      position: playStart(core.entries[episode.id]?.positionMs ?? 0, episode.chapters, episode.job).positionMs / 1000,
    }
    const tracks = episode === null || from === null ? [] : tracksOf(episode, from)
    const key = JSON.stringify([options, tracks])
    if (key === staged) return
    staged = key
    void FamaPlayer.setNext?.(options, tracks).catch(() => {
      if (staged === key) staged = ""
    })
  },
  /** Reconcile a native handoff even if the JS listener missed its event in the background. */
  syncNativeStatus() {
    const before = core.status
    const loadedId = core.told?.episodeId
    void FamaPlayer.getStatus().then((status) => {
      if (core.status === before && core.told?.episodeId === loadedId) acceptStatus(status)
    }).catch(() => undefined)
  },
  /** The server of the account, for the device's progress. */
  connect(next: Api | null) {
    api = next
  },
  /**
   * Loads an episode. With `autoplay` it is a Play of the listener: pressed while the library loads, it waits, and
   * then starts the episode as the library lists it after the answer. Without it (the restore after launch) the
   * episode loads paused.
   */
  load(episode: Episode, from: TrackSource, autoplay: boolean) {
    source = from
    dispatch({ _tag: "Resolved", episodeId: episode.id, urls: tracksOf(episode, from).map((track) => track.url) })
    dispatch(autoplay ? { _tag: "PlayEpisode", episode } : { _tag: "Restore", episodeId: episode.id })
  },
  /** A library request goes out. Give its number back to `refreshAnswered` with its answer. */
  refreshStarted(): number {
    dispatch({ _tag: "RefreshStarted" })
    return core.requests
  },
  /** Library request `request` answered: with the list the library took, or `null` for a failure. */
  refreshAnswered(request: number, episodes: ReadonlyArray<Episode> | null) {
    dispatch({ _tag: "RefreshAnswered", request, episodes })
  },
  /** The library shows this list now: the cache of an account, or a change made on this phone. */
  listed(episodes: ReadonlyArray<Episode>, from: TrackSource | null = source) {
    source = from
    dispatch({ _tag: "Listed", episodes })
    if (from) resolveLoaded(episodes, from)
  },
  /** Pauses, or plays. A Play pressed while the library loads waits for the answer; a pause takes it back. */
  toggle() {
    dispatch({ _tag: "Toggle" })
  },
  /** Pauses without toggling a paused player back to Play. */
  pause() {
    dispatch({ _tag: "Pause" })
  },
  /** Seconds. */
  skip(delta: number) {
    const targetSec = Math.max(0, Math.min(core.status.duration, core.status.position + delta))
    observerListeners.forEach((listener) => listener("seek", targetSec))
    dispatch({ _tag: "Skip", deltaMs: delta * 1000 })
  },
  /** Episode seconds. */
  seek(position: number, play = false, internal = false) {
    if (!internal) observerListeners.forEach((listener) => listener("seek", position))
    dispatch({ _tag: "Seek", positionMs: position * 1000, play })
  },
  async setRate(rate: number) {
    prefs = { ...prefs, rate }
    prefsFile.write(prefs)
    await FamaPlayer.setRate(rate)
  },
  rate: () => prefs.rate,
  /** The app goes to the background: save where the listener is, if it moved since the last save. */
  saveNow() {
    dispatch({ _tag: "Background" })
  },
  /** Changes the saved position from the Library and sends it through the normal progress sync. */
  markProgress(episodeId: string, positionMs: number) {
    const rounded = Math.round(positionMs)
    if (core.told?.episodeId === episodeId) {
      observerListeners.forEach((listener) => listener("seek", rounded / 1000))
    }
    dispatch({ _tag: "MarkProgress", episodeId, positionMs: rounded })
  },
  /** Stops and forgets an episode, for example after it was deleted. */
  forget(episodeId: string) {
    if (prefs.lastEpisodeId === episodeId) remember(null)
    dispatch({ _tag: "Forget", episodeId })
  },
}

/** Buffering, or a Play that waits at the end of the chapters while the job still renders the next. */
export function isWaiting(status: NativeStatus, episode: Episode): boolean {
  return status.buffering || (status.episodeId === episode.id && isWaitingForChapter(core))
}
