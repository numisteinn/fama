import type { Bookmark, BookmarkId, EpisodeId } from "@fama/contracts"
import { Option, Record, Redacted } from "effect"
import {
  CreateBookmark, DeleteBookmark, DownloadBookmarksMarkdown, FetchBookmarks, Highlight, Moment, UpdateBookmarkNote,
} from "~/bookmarkCommands"
import { type EpisodeBookmarks, emptyBookmarks, inPlaybackOrder } from "~/core/bookmarks"
import { chapterStartMs } from "~/core/timeline"
import type { AppMessage } from "~/message"
import { type AppModel, current } from "~/model"
import { fetchAllBookmarks } from "~/notebookUpdate"
import { runPlayer } from "~/playerGlue"
import { Player } from "~/playback/player"
import type { AppCommand, StepReturn } from "~/transition"

export const bookmarkDefaults = { bookmarkEpisodes: {}, bookmarkFetches: 0, bookmarkPanelEpisodeId: null }

const stateOf = (model: AppModel, episodeId: EpisodeId): EpisodeBookmarks =>
  model.bookmarkEpisodes[episodeId] ?? emptyBookmarks

const withState = (model: AppModel, episodeId: EpisodeId, state: EpisodeBookmarks): AppModel =>
  ({ ...model, bookmarkEpisodes: Record.set(model.bookmarkEpisodes, episodeId, state) })

const target = (model: AppModel, episodeId: EpisodeId) =>
  ({ connection: model.connection, generation: model.connectionGeneration, episodeId })

const fetchList = (model: AppModel, episodeId: EpisodeId): StepReturn => {
  const request = model.bookmarkFetches + 1
  const state = stateOf(model, episodeId)
  return {
    model: withState({ ...model, bookmarkFetches: request }, episodeId, { ...state, fetchRequest: request, loadError: null }),
    commands: [FetchBookmarks.make({ ...target(model, episodeId), request })],
  }
}

/** A list already in flight could have read before the write committed. Replace that request. */
const writeCompleted = (model: AppModel, episodeId: EpisodeId, state: EpisodeBookmarks): StepReturn => {
  const next = withState(model, episodeId, state)
  return state.fetchRequest === null ? { model: next } : fetchList(next, episodeId)
}

const beginCapture = (
  model: AppModel, episodeId: EpisodeId, capture: ReturnType<typeof Moment> | ReturnType<typeof Highlight>,
): StepReturn => {
  const state = stateOf(model, episodeId)
  if (state.capture === "saving") return { model }
  return {
    model: withState(model, episodeId, { ...state, capture: "saving", writeError: null }),
    commands: [CreateBookmark.make({ ...target(model, episodeId), capture })],
  }
}

const canEdit = (state: EpisodeBookmarks, id: BookmarkId) =>
  !state.pendingEdits.includes(id) && state.items.some((item) => item.id === id)

const beginEdit = (model: AppModel, episodeId: EpisodeId, id: BookmarkId, command: AppCommand): StepReturn => {
  const state = stateOf(model, episodeId)
  if (!canEdit(state, id)) return { model }
  return {
    model: withState(model, episodeId, { ...state, pendingEdits: [...state.pendingEdits, id], writeError: null }),
    commands: [command],
  }
}

const endEdit = (state: EpisodeBookmarks, id: BookmarkId, clearDraft: boolean): EpisodeBookmarks => ({
  ...state,
  pendingEdits: state.pendingEdits.filter((pending) => pending !== id),
  noteDrafts: clearDraft ? Record.remove(state.noteDrafts, id) : state.noteDrafts,
})

/** The Notebook lists every Bookmark of the User: a confirmed write shows there at once. */
const notebookWritten = (model: AppModel, bookmark: Bookmark): AppModel =>
  model.notebook.items === null
    ? model
    : {
        ...model,
        notebook: {
          ...model.notebook,
          items: [bookmark, ...model.notebook.items.filter((item) => item.id !== bookmark.id)],
        },
      }

/** A confirmed delete leaves the Notebook's pending set and its list. */
const notebookDeleted = (model: AppModel, id: BookmarkId): AppModel => ({
  ...model,
  notebook: {
    ...model.notebook,
    pendingDeletes: model.notebook.pendingDeletes.filter((pending) => pending !== id),
    items: model.notebook.items === null ? null : model.notebook.items.filter((item) => item.id !== id),
  },
})

/** A refused delete leaves the Notebook's pending set with the reason it shows. */
const notebookFailed = (model: AppModel, id: BookmarkId, message: string): AppModel => ({
  ...model,
  notebook: {
    ...model.notebook,
    pendingDeletes: model.notebook.pendingDeletes.filter((pending) => pending !== id),
    error: message,
  },
})

type BookmarkEvent = Extract<AppMessage, { _tag:
  | "RequestedBookmarks" | "SucceededFetchBookmarks" | "FailedFetchBookmarks"
  | "ClickedBookmark" | "ToggledBookmarks" | "ClosedBookmarks" | "RequestedSaveHighlight"
  | "ChangedBookmarkNote" | "SubmittedBookmarkNote" | "ClickedDeleteBookmark"
  | "ClickedJumpToBookmark" | "ClickedExportBookmarks"
  | "SucceededSaveBookmark" | "SucceededDeleteBookmark" | "FailedWriteBookmark"
}>
type BookmarkHandlers = {
  [Tag in BookmarkEvent["_tag"]]: (event: Extract<BookmarkEvent, { _tag: Tag }>) => StepReturn
}

export const bookmarkHandlers = (model: AppModel) => ({
  RequestedBookmarks: ({ episodeId }) => fetchList(model, episodeId),
  SucceededFetchBookmarks: ({ generation, episodeId, request, items }) => {
    const state = stateOf(model, episodeId)
    if (generation !== model.connectionGeneration || request !== state.fetchRequest) return { model }
    return {
      model: withState(model, episodeId, { ...state, items: inPlaybackOrder(items), fetchRequest: null, hasLoaded: true }),
    }
  },
  FailedFetchBookmarks: ({ generation, episodeId, request, failure }) => {
    const state = stateOf(model, episodeId)
    if (generation !== model.connectionGeneration || request !== state.fetchRequest) return { model }
    return { model: withState(model, episodeId, { ...state, fetchRequest: null, loadError: failure.message }) }
  },
  ClickedBookmark: () => {
    const loaded = current(model)
    if (Option.isNone(loaded)) return { model }
    const { playback, episode } = loaded.value
    const chapter = episode.chapters[playback.chapter]
    if (chapter === undefined) return { model }
    return beginCapture(model, episode.id, Moment({
      chapterIndex: playback.chapter,
      offsetMs: playback.offsetMs,
      audioUrl: Redacted.make(playback.url),
      timingUrl: chapter.timingUrl === null ? null : Redacted.make(chapter.timingUrl),
    }))
  },
  ToggledBookmarks: () => {
    const loaded = current(model)
    if (Option.isNone(loaded)) return { model }
    const episodeId = loaded.value.episode.id
    return { model: { ...model, bookmarkPanelEpisodeId: model.bookmarkPanelEpisodeId === episodeId ? null : episodeId } }
  },
  ClosedBookmarks: () => ({ model: { ...model, bookmarkPanelEpisodeId: null } }),
  RequestedSaveHighlight: ({ episodeId, input }) =>
    Option.contains(model.maybeReaderEpisodeId, episodeId)
      ? beginCapture(model, episodeId, Highlight({ input }))
      : { model },
  ChangedBookmarkNote: ({ episodeId, id, draft }) => {
    const state = stateOf(model, episodeId)
    if (!canEdit(state, id)) return { model }
    return { model: withState(model, episodeId, { ...state, noteDrafts: Record.set(state.noteDrafts, id, draft) }) }
  },
  SubmittedBookmarkNote: ({ episodeId, id }) => {
    const draft = stateOf(model, episodeId).noteDrafts[id]
    if (draft === undefined) return { model }
    const note = draft.trim()
    if (note.length > 4000) return { model }
    return beginEdit(model, episodeId, id, UpdateBookmarkNote.make({
      ...target(model, episodeId), id, input: { note: note.length === 0 ? null : note },
    }))
  },
  ClickedDeleteBookmark: ({ episodeId, id }) =>
    beginEdit(model, episodeId, id, DeleteBookmark.make({ ...target(model, episodeId), id })),
  ClickedJumpToBookmark: ({ episodeId, id }) => {
    const loaded = current(model)
    if (Option.isNone(loaded) || loaded.value.episode.id !== episodeId) return { model }
    const bookmark = stateOf(model, episodeId).items.find((item) => item.id === id)
    if (bookmark === undefined) return { model }
    const { chapters } = loaded.value.episode
    const chapter = chapters[bookmark.chapterIndex]
    if (chapter === undefined) return { model }
    const offset = Math.min(chapter.durationMs, bookmark.offsetMs)
    return runPlayer(
      { ...model, bookmarkPanelEpisodeId: null, maybeScrubMs: Option.none() },
      Player.seek(chapterStartMs(chapters, bookmark.chapterIndex) + offset),
    )
  },
  ClickedExportBookmarks: ({ episodeId }) => {
    const loaded = current(model)
    const { items } = stateOf(model, episodeId)
    return Option.isSome(loaded) && loaded.value.episode.id === episodeId && items.length > 0
      ? { model, commands: [DownloadBookmarksMarkdown.make({ episode: loaded.value.episode, bookmarks: items })] }
      : { model }
  },
  SucceededSaveBookmark: ({ generation, episodeId, bookmark, isCapture }) => {
    if (generation !== model.connectionGeneration) return { model }
    const state = stateOf(model, episodeId)
    const edited = isCapture ? { ...state, capture: "saved" as const } : endEdit(state, bookmark.id, true)
    const items = inPlaybackOrder([...state.items.filter((item) => item.id !== bookmark.id), bookmark])
    const result = writeCompleted(model, episodeId, { ...edited, items })
    return { ...result, model: notebookWritten(result.model, bookmark) }
  },
  SucceededDeleteBookmark: ({ generation, episodeId, id }) => {
    if (generation !== model.connectionGeneration) return { model }
    const state = endEdit(stateOf(model, episodeId), id, true)
    const result = writeCompleted(model, episodeId, { ...state, items: state.items.filter((item) => item.id !== id) })
    const next = { ...result, model: notebookDeleted(result.model, id) }
    if (next.model.screen._tag !== "Notebook") return next
    const refreshed = fetchAllBookmarks(next.model)
    return { model: refreshed.model, commands: [...(next.commands ?? []), ...(refreshed.commands ?? [])] }
  },
  FailedWriteBookmark: ({ generation, episodeId, id, failure }) => {
    if (generation !== model.connectionGeneration) return { model }
    const state = stateOf(model, episodeId)
    const edited = id === null ? { ...state, capture: "idle" as const } : endEdit(state, id, false)
    const next = withState(model, episodeId, { ...edited, writeError: failure.message })
    return {
      model: id !== null && next.notebook.pendingDeletes.includes(id)
        ? notebookFailed(next, id, failure.message)
        : next,
    }
  },
} satisfies BookmarkHandlers)
