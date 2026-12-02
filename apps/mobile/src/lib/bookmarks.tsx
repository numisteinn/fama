import { BookmarkId, type Bookmark, type CreateBookmark, type Episode, type UpdateBookmark } from "@fama/contracts"
import { createContext, use, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react"
import { AppState } from "react-native"
import type { Api } from "./api"
import { optimisticBookmark, replaceBookmark } from "./bookmarkState"
import { useSettings } from "./settings"

export { bookmarkEpisodeOffsetMs, bookmarkKey, buildBookmarkIndex, segmentBookmark } from "./bookmarkState"

type Snapshot = {
  readonly bookmarks: ReadonlyArray<Bookmark>
  readonly pending: ReadonlySet<Bookmark["id"]>
  readonly loading: boolean
  readonly error: string | null
}

function bookmarkSession(api: Api | null) {
  let snapshot: Snapshot = { bookmarks: [], pending: new Set(), loading: api !== null, error: null }
  const listeners = new Set<() => void>()
  let refreshVersion = 0
  let refreshRequested = false
  let nextId = 0

  const publish = (next: Partial<Snapshot>) => {
    snapshot = { ...snapshot, ...next }
    for (const listener of listeners) listener()
  }

  const refresh = async () => {
    if (api === null) return
    refreshRequested = true
    if (snapshot.pending.size > 0) return
    const version = ++refreshVersion
    publish({ loading: true, error: null })
    try {
      const bookmarks = await api.listBookmarks()
      if (version === refreshVersion) publish({ bookmarks })
    } catch (error) {
      if (version === refreshVersion) publish({ error: error instanceof Error ? error.message : "Could not load Bookmarks." })
    } finally {
      if (version === refreshVersion) {
        refreshRequested = false
        publish({ loading: false })
      }
    }
  }

  const requireApi = () => {
    if (api === null) throw new Error("Connect a server in Settings.")
    return api
  }

  const write = async (
    id: Bookmark["id"],
    next: Bookmark | undefined,
    request: () => Promise<Bookmark | undefined>,
  ) => {
    if (snapshot.pending.has(id)) return
    // A list that started before a write can still hold the old data.
    refreshVersion++
    const change = optimisticBookmark(snapshot.bookmarks, id, next)
    publish({ bookmarks: change.bookmarks, pending: new Set([...snapshot.pending, id]) })
    try {
      const saved = await request()
      publish({ bookmarks: replaceBookmark(snapshot.bookmarks, id, saved) })
    } catch (error) {
      publish({ bookmarks: change.rollback(snapshot.bookmarks) })
      throw error
    } finally {
      const pending = new Set(snapshot.pending)
      pending.delete(id)
      publish({ pending })
      if (pending.size === 0 && refreshRequested) void refresh()
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh,
    create: async (episodeId: Episode["id"], input: CreateBookmark) => {
      const current = requireApi()
      const id = BookmarkId.make(`local-bookmark-${++nextId}`)
      const now = new Date().toISOString()
      await write(id, { ...input, id, episodeId, endOffsetMs: input.endOffsetMs ?? null, note: input.note ?? null,
        createdAt: now, updatedAt: now }, () => current.createBookmark(episodeId, input))
    },
    update: async (bookmark: Bookmark, input: UpdateBookmark) => {
      const current = requireApi()
      const before = snapshot.bookmarks.find(({ id }) => id === bookmark.id)
      if (before === undefined) return
      await write(before.id, { ...before, note: input.note }, () => current.updateBookmark(before.id, input))
    },
    remove: async (bookmark: Bookmark) => {
      const current = requireApi()
      await write(bookmark.id, undefined, async () => {
        await current.deleteBookmark(bookmark.id)
        return undefined
      })
    },
  }
}

const BookmarksContext = createContext<ReturnType<typeof bookmarkSession> | null>(null)

export function BookmarksProvider({ children }: { children: ReactNode }) {
  const { api } = useSettings()
  const session = useMemo(() => bookmarkSession(api), [api])
  useEffect(() => {
    void session.refresh()
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void session.refresh()
    })
    return () => subscription.remove()
  }, [session])
  return <BookmarksContext value={session}>{children}</BookmarksContext>
}

export function useBookmarks(episodeId: Episode["id"]) {
  const session = use(BookmarksContext)
  if (session === null) throw new Error("useBookmarks needs BookmarksProvider")
  const { bookmarks, pending, loading, error } = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const episodeBookmarks = useMemo(() => bookmarks.filter((bookmark) => bookmark.episodeId === episodeId), [bookmarks, episodeId])
  return { bookmarks: episodeBookmarks, pending, loading, error, refresh: session.refresh,
    create: session.create, update: session.update, remove: session.remove }
}
