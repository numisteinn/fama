import type { Episode, EpisodeId, Queue, QueuePlacement } from "@fama/contracts"
import { createContext, use, useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { AppState } from "react-native"
import { getPlayerState, player, subscribePlayer } from "../player/player"
import { sleepTimer, sleepTimerStopped } from "../player/sleepTimerRuntime"
import { createUpNextRuntime } from "../player/upNextRuntime"
import { useTrackSource } from "../player/usePlayback"
import { ApiError, type Api } from "./api"
import { jsonFile } from "./jsonFile"
import { useLibrary } from "./library"
import { useSettings } from "./settings"

const prefsFile = jsonFile<unknown>("up-next.json", false)
const EMPTY = { episodeIds: [], error: null } satisfies QueueView

type QueueView = { readonly episodeIds: readonly EpisodeId[]; readonly error: string | null }
type QueueRequest = (api: Api) => Promise<Queue | null>

class QueueSession {
  private snapshot: QueueView = EMPTY
  private serverIds: readonly EpisodeId[] = []
  private readonly pendingRemovals = new Set<EpisodeId>()
  private readonly listeners = new Set<() => void>()
  private tail = Promise.resolve()

  constructor(private readonly api: Api | null) {}

  getSnapshot = () => this.snapshot
  subscribe = (listen: () => void) => {
    this.listeners.add(listen)
    return () => this.listeners.delete(listen)
  }

  private publish(error: string | null) {
    this.snapshot = { episodeIds: this.serverIds.filter((id) => !this.pendingRemovals.has(id)), error }
    this.listeners.forEach((listen) => listen())
  }

  // Use each answer before sending the next operation. A slow read cannot roll back a later edit.
  private run(request: QueueRequest): Promise<boolean> {
    const api = this.api
    if (api === null) return Promise.resolve(false)
    const result = this.tail.then(async () => {
      try {
        const queue = await request(api)
        if (queue !== null) {
          this.serverIds = queue.episodeIds
          this.publish(null)
        }
        return true
      } catch (error) {
        this.publish(error instanceof ApiError ? error.message : "Could not sync Up Next.")
        return false
      }
    })
    this.tail = result.then(() => undefined)
    return result
  }

  refresh = async () => {
    for (const id of this.pendingRemovals) void this.retryRemoval(id)
    await this.run((api) => api.getQueue())
  }

  add = (id: EpisodeId, placement: QueuePlacement) => this.run(async (api) => {
    const queue = await api.addQueueItem(id, placement)
    this.pendingRemovals.delete(id)
    return queue
  })

  remove = (id: EpisodeId) => this.delete(id, false)

  private retryRemoval(id: EpisodeId) {
    return this.delete(id, true)
  }

  private delete(id: EpisodeId, pendingOnly: boolean) {
    return this.run(async (api) => {
    if (pendingOnly && !this.pendingRemovals.has(id)) return null
    const queue = await api.removeQueueItem(id)
    this.pendingRemovals.delete(id)
    return queue
    })
  }

  consume = (id: EpisodeId) => {
    if (this.pendingRemovals.has(id)) return
    this.pendingRemovals.add(id)
    this.publish(this.snapshot.error)
    void this.retryRemoval(id)
  }

  move = (id: EpisodeId, by: -1 | 1) => this.run((api) => {
    const ids = [...this.snapshot.episodeIds]
    const index = ids.indexOf(id)
    const other = ids[index + by]
    if (index < 0 || other === undefined) return Promise.resolve(null)
    ids[index + by] = id
    ids[index] = other
    return api.replaceQueue(ids)
  })

  clear = () => this.run(async (api) => {
    const queue = await api.replaceQueue([])
    this.pendingRemovals.clear()
    return queue
  })
}

type QueueContextValue = QueueView & Pick<QueueSession, "refresh" | "add" | "remove" | "move" | "clear"> & {
  readonly autoArchiveOnFinish: boolean
  setAutoArchiveOnFinish: (enabled: boolean) => void
  play: (episode: Episode) => void
}

const QueueContext = createContext<QueueContextValue | null>(null)

export function QueueProvider({ children }: { children: ReactNode }) {
  const { api, account } = useSettings()
  const library = useLibrary()
  const source = useTrackSource()
  const session = useMemo(() => new QueueSession(account === null ? null : api), [api, account])
  const view = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const [autoArchiveOnFinish, setAutoArchive] = useState(() => prefsFile.read() === true)
  const inputs = useRef({ library, source, autoArchiveOnFinish })
  const syncRuntime = useRef<() => void>(() => undefined)

  useLayoutEffect(() => {
    inputs.current = { library, source, autoArchiveOnFinish }
    syncRuntime.current()
  }, [library, source, autoArchiveOnFinish])

  useLayoutEffect(() => {
    const runtime = createUpNextRuntime({
      stage: (episode, after, deadlineMs) => player.stageNext(episode, inputs.current.source, after, deadlineMs),
      consume: session.consume,
      play: (episode) => {
        const from = inputs.current.source
        if (from !== null) player.load(episode, from, true)
      },
      archiveEpisode: (id, archived) => {
        void inputs.current.library.archiveEpisode(id, archived).catch(() => undefined)
      },
    })
    const update = (observe: boolean) => {
      const { status } = getPlayerState()
      const { mode } = sleepTimer.getSnapshot()
      const sleep = { mode, stopped: sleepTimerStopped(status), nowMs: Date.now() }
      const queue = {
        ...session.getSnapshot(),
        episodes: inputs.current.library.episodes,
        autoArchiveOnFinish: inputs.current.autoArchiveOnFinish,
      }
      if (!observe || runtime.observe(status, queue, sleep)) {
        runtime.sync(status, { ...queue, ...session.getSnapshot() }, sleep)
      }
    }
    syncRuntime.current = () => update(false)
    const stopPlayer = subscribePlayer((kind) => {
      if (kind === "status") update(true)
    })
    const stopSleep = sleepTimer.subscribe(syncRuntime.current)
    const stopQueue = session.subscribe(syncRuntime.current)
    update(true)
    void session.refresh()
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        player.syncNativeStatus()
        void session.refresh()
      }
    })
    return () => {
      stopPlayer()
      stopSleep()
      stopQueue()
      appState.remove()
      syncRuntime.current = () => undefined
      player.stageNext(null, null, null, null)
    }
  }, [session])

  const refresh = useCallback(async () => {
    await session.refresh()
    const current = inputs.current.library
    // Another device can queue an Episode created since the phone's last Library refresh.
    if (!current.refreshing && session.getSnapshot().episodeIds.some((id) => !current.episodes.some((episode) => episode.id === id))) {
      await current.refresh()
    }
  }, [session])

  const value: QueueContextValue = {
    ...view,
    refresh,
    add: session.add,
    remove: session.remove,
    move: session.move,
    clear: session.clear,
    autoArchiveOnFinish,
    setAutoArchiveOnFinish(enabled) {
      prefsFile.write(enabled)
      setAutoArchive(enabled)
    },
    play(episode) {
      if (source === null) return
      session.consume(episode.id)
      player.load(episode, source, true)
    },
  }

  return <QueueContext value={value}>{children}</QueueContext>
}

export function useQueue(): QueueContextValue {
  const queue = use(QueueContext)
  if (queue === null) throw new Error("useQueue needs QueueProvider")
  return queue
}
