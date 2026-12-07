import {
  Bookmark, BookmarkId, CreateBookmark as CreateBookmarkInput, Episode, EpisodeId, UpdateBookmark,
  formatBookmarksMarkdown,
} from "@fama/contracts"
import { Command, Component, UiSchema } from "@effect/ui"
import { Duration, Effect, Redacted, Schema } from "effect"
import { HttpClient } from "effect/http"
import { Connection } from "~/core/api"
import { createBookmark, deleteBookmark, fetchBookmarks, fetchTiming, updateBookmarkNote } from "~/core/featureApi"
import { AudioPlayer } from "~/core/audio"
import { bookmarkAt } from "~/core/bookmarks"
import { AppMessage } from "~/message"

const RESET_COPIED_MS = 1500

const target = { connection: Connection, generation: Schema.Number, episodeId: EpisodeId }
const BookmarkCapture = UiSchema.TaggedEnum({
  Moment: {
    chapterIndex: Schema.Number,
    offsetMs: Schema.Number,
    audioUrl: Schema.Redacted(Schema.String),
    timingUrl: Schema.NullOr(Schema.Redacted(Schema.String)),
  },
  Highlight: { input: CreateBookmarkInput },
})
export const { Moment, Highlight } = BookmarkCapture

export class FetchBookmarks extends Command.Service<FetchBookmarks>()("app/FetchBookmarks", {
  args: { ...target, request: Schema.Number },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, episodeId, request }) =>
      fetchBookmarks(connection, episodeId).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: ({ bookmarks }) => AppMessage.SucceededFetchBookmarks({ generation, episodeId, request, items: bookmarks }),
          onFailure: (failure) => AppMessage.FailedFetchBookmarks({ generation, episodeId, request, failure }),
        }),
      )
  }))
}

export class FetchAllBookmarks extends Command.Service<FetchAllBookmarks>()("app/FetchAllBookmarks", {
  args: { connection: Connection, generation: Schema.Number, request: Schema.Number },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, request }) =>
      fetchBookmarks(connection).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: ({ bookmarks }) => AppMessage.SucceededFetchAllBookmarks({ generation, request, items: bookmarks }),
          onFailure: (failure) => AppMessage.FailedFetchAllBookmarks({ generation, request, failure }),
        }),
      )
  }))
}

export class CreateBookmark extends Command.Service<CreateBookmark>()("app/CreateBookmark", {
  args: { ...target, capture: BookmarkCapture },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    const audio = yield* AudioPlayer
    return ({ connection, generation, episodeId, capture }) =>
      Effect.gen(function* () {
        if (capture._tag === "Highlight") return yield* createBookmark(connection, episodeId, capture.input)
        // Sample before fetching Timing. If the element has moved to another Chapter, use the recorded position.
        const src = connection.origin + Redacted.value(capture.audioUrl)
        const offsetMs = audio.getAttribute("src") === src && Number.isFinite(audio.currentTime)
          ? audio.currentTime * 1000
          : capture.offsetMs
        const timing = capture.timingUrl === null
          ? undefined
          : yield* fetchTiming(connection.origin, Redacted.value(capture.timingUrl)).pipe(
            Effect.orElseSucceed(() => undefined),
          )
        return yield* createBookmark(connection, episodeId, bookmarkAt(capture.chapterIndex, offsetMs, timing?.segments ?? []))
      }).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: (bookmark) => AppMessage.SucceededSaveBookmark({ generation, episodeId, bookmark, isCapture: true }),
          onFailure: (failure) => AppMessage.FailedWriteBookmark({ generation, episodeId, id: null, failure }),
        }),
      )
  }))
}

export class UpdateBookmarkNote extends Command.Service<UpdateBookmarkNote>()("app/UpdateBookmarkNote", {
  args: { ...target, id: BookmarkId, input: UpdateBookmark },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, episodeId, id, input }) =>
      updateBookmarkNote(connection, id, input).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: (bookmark) => AppMessage.SucceededSaveBookmark({ generation, episodeId, bookmark, isCapture: false }),
          onFailure: (failure) => AppMessage.FailedWriteBookmark({ generation, episodeId, id, failure }),
        }),
      )
  }))
}

export class DeleteBookmark extends Command.Service<DeleteBookmark>()("app/DeleteBookmark", {
  args: { ...target, id: BookmarkId },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, episodeId, id }) =>
      deleteBookmark(connection, id).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: () => AppMessage.SucceededDeleteBookmark({ generation, episodeId, id }),
          onFailure: (failure) => AppMessage.FailedWriteBookmark({ generation, episodeId, id, failure }),
        }),
      )
  }))
}

/** Saves `markdown` as `filename` from a Blob: one click on a temporary anchor, then the object URL goes. */
const downloadMarkdown = (filename: string, markdown: string) =>
  Effect.sync(() => {
    const file = new Blob([markdown], { type: "text/markdown;charset=utf-8" })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = filename
    document.body.append(anchor)
    try {
      anchor.click()
    } finally {
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    return Component.noop
  })

export const DownloadBookmarksMarkdown = Command.make(
  "app/DownloadBookmarksMarkdown",
  { args: { episode: Episode, bookmarks: Schema.Array(Bookmark) } },
  ({ episode, bookmarks }) => {
    const title = episode.title.replaceAll(/[/\\:*?"<>|]/g, "-").trim()
    return downloadMarkdown(`${title || "episode"}-bookmarks.md`, formatBookmarksMarkdown(episode, bookmarks))
  },
)

/** Copies the Notebook's Markdown to the clipboard. */
export const CopyNotebookMarkdown = Command.make(
  "notebook/CopyMarkdown",
  { args: { markdown: Schema.String } },
  ({ markdown }) =>
    Effect.tryPromise(() => navigator.clipboard.writeText(markdown)).pipe(
      Effect.as(AppMessage.SucceededCopyNotebookMarkdown()),
      Effect.catch(() => Effect.succeed(AppMessage.FailedCopyNotebookMarkdown())),
    ),
)

export const WaitBeforeResetNotebookCopied = Command.make(
  "notebook/WaitBeforeResetCopied",
  { args: {}, mode: "switch" },
  () =>
    Effect.sleep(Duration.millis(RESET_COPIED_MS)).pipe(
      Effect.as(AppMessage.CompletedResetNotebookCopied()),
    ),
)

/** Saves the Notebook's Markdown as `fama-notebook.md`. */
export const DownloadNotebookMarkdown = Command.make(
  "notebook/DownloadMarkdown",
  { args: { markdown: Schema.String } },
  ({ markdown }) => downloadMarkdown("fama-notebook.md", markdown),
)
