import type { Episode, EpisodeId } from "@fama/contracts"
import type { NativeStatus } from "./native"
import { isExpired, type SleepTimerMode } from "./sleepTimer"

type QueueState = {
  readonly episodeIds: readonly EpisodeId[]
  readonly episodes: readonly Episode[]
  readonly autoArchiveOnFinish: boolean
}

type Actions = {
  stage(episode: Episode | null, afterEpisodeId: string | null, deadlineMs: number | null): void
  consume(episodeId: EpisodeId): void
  play(episode: Episode): void
  archiveEpisode(episodeId: string, archived: boolean): void
}

type Sleep = { readonly mode: SleepTimerMode; readonly stopped: boolean; readonly nowMs: number }

function head(queue: QueueState, currentId: string | null): Episode | null {
  for (const id of queue.episodeIds) {
    if (id === currentId) continue
    const episode = queue.episodes.find((item) => item.id === id)
    if (episode?.job._tag === "Ready" && episode.chapters.length > 0) return episode
  }
  return null
}

function naturalEnd(previous: NativeStatus, status: NativeStatus, tookHandoff: boolean): boolean {
  if (status.error !== null) return false
  if (status.episodeId !== previous.episodeId) return tookHandoff && status.finished === true
  // Older native builds report only that the chapter queue ran out.
  return status.finished ?? (status.ended && !previous.ended && previous.playing)
}

function timerStopped(sleep: Sleep): boolean {
  return sleep.stopped || sleep.mode._tag === "EndOfChapter" || isExpired(sleep.mode, sleep.nowMs)
}

export function createUpNextRuntime(actions: Actions) {
  let previous: NativeStatus | null = null
  let handledEnd = false

  function takeHandoff(before: NativeStatus, status: NativeStatus, queue: QueueState): boolean {
    const from = status.handoffFrom?.episodeId
    if (from === undefined || from !== before.episodeId || from === status.episodeId) return false
    const consumed = queue.episodeIds.find((id) => id === status.episodeId)
    if (consumed !== undefined) actions.consume(consumed)
    if (queue.autoArchiveOnFinish) actions.archiveEpisode(from, true)
    return true
  }

  return {
    sync(status: NativeStatus, queue: QueueState, sleep: Sleep) {
      const current = queue.episodes.find((episode) => episode.id === status.episodeId)
      const canStage = current?.job._tag === "Ready" && !status.ended && sleep.mode._tag !== "EndOfChapter"
      actions.stage(
        canStage ? head(queue, status.episodeId) : null,
        status.episodeId,
        sleep.mode._tag === "Countdown" ? sleep.mode.endsAtMs : null,
      )
    },

    observe(status: NativeStatus, queue: QueueState, sleep: Sleep): boolean {
      const before = previous
      previous = status
      const changedEpisode = before?.episodeId !== status.episodeId
      if (changedEpisode || !status.ended) handledEnd = false
      if (before === null) return true
      const tookHandoff = takeHandoff(before, status, queue)
      const changedBoundary = changedEpisode || before.ended !== status.ended
      if (handledEnd || !naturalEnd(before, status, tookHandoff)) return changedBoundary
      const finished = queue.episodes.find((episode) => episode.id === status.episodeId)
      if (finished?.job._tag !== "Ready") return changedBoundary
      handledEnd = true
      if (queue.autoArchiveOnFinish) actions.archiveEpisode(finished.id, true)
      if (timerStopped(sleep)) return true
      const next = head(queue, finished.id)
      if (next !== null) {
        actions.consume(next.id)
        actions.play(next)
      }
      return true
    },
  }
}
