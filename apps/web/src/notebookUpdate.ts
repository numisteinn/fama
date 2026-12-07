import type { EpisodeId } from "@fama/contracts"
import { Option } from "effect"
import {
  CopyNotebookMarkdown,
  DeleteBookmark,
  DownloadNotebookMarkdown,
  FetchAllBookmarks,
  WaitBeforeResetNotebookCopied,
} from "~/bookmarkCommands"
import { hasText } from "~/core/timeline"
import type { AppMessage } from "~/message"
import { type AppModel, Screen, episodes } from "~/model"
import { playEpisodeAt } from "~/playerGlue"
import type { StepReturn } from "~/transition"

export const notebookDefaults: Pick<AppModel, "notebook"> = {
  notebook: {
    items: null,
    fetchRequest: null,
    error: null,
    filter: "all",
    search: "",
    copiedMarkdown: false,
    pendingDeletes: [],
  },
}

/** Fetches every Bookmark of the User: the Notebook lists the whole library, not one Episode. */
export const fetchAllBookmarks = (model: AppModel): StepReturn => {
  const request = model.bookmarkFetches + 1
  return {
    model: {
      ...model,
      bookmarkFetches: request,
      notebook: { ...model.notebook, fetchRequest: request, error: null },
    },
    commands: [
      FetchAllBookmarks.make({ connection: model.connection, generation: model.connectionGeneration, request }),
    ],
  }
}

const withNotebook = (model: AppModel, patch: Partial<AppModel["notebook"]>): AppModel => ({
  ...model,
  notebook: { ...model.notebook, ...patch },
})

/** The Reader opens over the Notebook, or over the Library when Narrate again no longer has the screen. */
const withReader = (model: AppModel, episodeId: EpisodeId): AppModel => ({
  ...model,
  maybeReaderEpisodeId: Option.some(episodeId),
  ...(model.screen._tag === "NarrateAgain" ? { screen: Screen.Library() } : {}),
})

type NotebookEvent = Extract<AppMessage, { _tag:
  | "RequestedAllBookmarks" | "SucceededFetchAllBookmarks" | "FailedFetchAllBookmarks"
  | "ChangedNotebookFilter" | "ChangedNotebookSearch" | "ClickedPlayFromBookmark"
  | "ClickedDeleteNotebookBookmark" | "ClickedCopyNotebookMarkdown" | "SucceededCopyNotebookMarkdown"
  | "FailedCopyNotebookMarkdown" | "CompletedResetNotebookCopied" | "ClickedDownloadNotebookMarkdown"
}>
type NotebookHandlers = {
  [Tag in NotebookEvent["_tag"]]: (event: Extract<NotebookEvent, { _tag: Tag }>) => StepReturn
}

export const notebookHandlers = (model: AppModel): NotebookHandlers => ({
  RequestedAllBookmarks: () => fetchAllBookmarks(model),
  SucceededFetchAllBookmarks: ({ generation, request, items }) => {
    if (generation !== model.connectionGeneration || request !== model.notebook.fetchRequest) return { model }
    return { model: withNotebook(model, { items, fetchRequest: null, error: null }) }
  },
  FailedFetchAllBookmarks: ({ generation, request, failure }) => {
    if (generation !== model.connectionGeneration || request !== model.notebook.fetchRequest) return { model }
    return { model: withNotebook(model, { fetchRequest: null, error: failure.message }) }
  },
  ChangedNotebookFilter: ({ filter }) => ({ model: withNotebook(model, { filter }) }),
  ChangedNotebookSearch: ({ value }) => ({ model: withNotebook(model, { search: value }) }),
  ClickedPlayFromBookmark: ({ episodeId, positionMs }) => {
    const episode = episodes(model).find((item) => item.id === episodeId)
    if (episode === undefined) return { model }
    const placed = playEpisodeAt(model, episode, positionMs)
    const next = hasText(episode) ? withReader(placed.model, episodeId) : placed.model
    return { ...placed, model: { ...next, bookmarkPanelEpisodeId: null } }
  },
  ClickedDeleteNotebookBookmark: ({ episodeId, id }) => {
    const { pendingDeletes, items } = model.notebook
    if (pendingDeletes.includes(id) || items?.some((item) => item.id === id) !== true) return { model }
    return {
      model: withNotebook(model, { pendingDeletes: [...pendingDeletes, id], error: null }),
      commands: [
        DeleteBookmark.make({
          connection: model.connection,
          generation: model.connectionGeneration,
          episodeId,
          id,
        }),
      ],
    }
  },
  ClickedCopyNotebookMarkdown: ({ markdown }) =>
    markdown === "" ? { model } : { model, commands: [CopyNotebookMarkdown.make({ markdown })] },
  SucceededCopyNotebookMarkdown: () => ({
    model: withNotebook(model, { copiedMarkdown: true }),
    commands: [WaitBeforeResetNotebookCopied.make({})],
  }),
  FailedCopyNotebookMarkdown: () => ({ model }),
  CompletedResetNotebookCopied: () => ({ model: withNotebook(model, { copiedMarkdown: false }) }),
  ClickedDownloadNotebookMarkdown: ({ markdown }) =>
    markdown === "" ? { model } : { model, commands: [DownloadNotebookMarkdown.make({ markdown })] },
})
