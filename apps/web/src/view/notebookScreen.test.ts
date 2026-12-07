import {
  Bookmark,
  type BookmarkId,
  type Chapter,
  Episode,
  type EpisodeId,
  formatBookmarksMarkdown,
} from "@fama/contracts"
import { Html } from "@effect/ui/html"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { NotebookFilter } from "~/core/notebookExport"
import {
  NotebookScreen,
  NotebookScreenEvents,
  type NotebookScreenProps,
} from "~/view/notebookScreen"

const createdAt = "2026-11-20T12:00:00.000Z"

const chapter = (index: number, title: string, durationMs: number): Chapter => ({
  index,
  title,
  durationMs,
  url: `/media/${index}.m4a`,
  timingUrl: null,
})

const makeEpisode = (id: string, fields: Partial<Episode> = {}): Episode => ({
  id: id as EpisodeId,
  createdAt,
  source: { _tag: "Text", title: null, text: "Text" },
  title: "Harbour Days",
  author: "Jón Sigurðsson",
  language: "en-US",
  voice: null,
  speed: 1,
  durationMs: 90_000,
  chapters: [chapter(0, "Morning", 60_000), chapter(1, "Evening", 30_000)],
  bookUrl: null,
  coverUrl: null,
  archivedAt: null,
  job: { _tag: "Ready", finishedAt: createdAt },
  progress: null,
  ...fields,
})

const makeBookmark = (id: string, fields: Partial<Bookmark> = {}): Bookmark => ({
  id: id as BookmarkId,
  episodeId: "ep-1" as EpisodeId,
  chapterIndex: 0,
  offsetMs: 0,
  endOffsetMs: null,
  quote: "",
  note: null,
  createdAt,
  updatedAt: createdAt,
  ...fields,
})

const harbour = makeEpisode("ep-1", { title: "Harbour Days" })
const fjord = makeEpisode("ep-2", {
  title: "Fjörður",
  author: null,
  language: "is-IS",
  chapters: [chapter(0, "Kafli", 20_000)],
})

const harbourBookmark = makeBookmark("bm-harbour", {
  episodeId: harbour.id,
  chapterIndex: 1,
  offsetMs: 5_000,
  quote: "The sea remembers.",
  note: "Return to this.",
})
const fjordBookmark = makeBookmark("bm-fjord", {
  episodeId: fjord.id,
  offsetMs: 12_000,
  quote: "Still water.",
})

/** The props Schema the test host renders, so `HtmlScene` can mount the pure screen. */
const NotebookHostProps = Schema.Struct({
  bookmarks: Schema.Array(Bookmark),
  episodes: Schema.Array(Episode),
  filter: NotebookFilter,
  search: Schema.String,
  isLoading: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  copiedMarkdown: Schema.optionalKey(Schema.Boolean),
})

const NotebookHost = Html.component({
  name: "NotebookHost",
  props: NotebookHostProps,
  model: Schema.Null,
  message: NotebookScreenEvents,
  events: NotebookScreenEvents,
}).make({
  init: () => null,
  update: {
    ChangedFilter: ($, { filter }) => $.emit(NotebookScreenEvents.ChangedFilter({ filter })),
    ChangedSearch: ($, { value }) => $.emit(NotebookScreenEvents.ChangedSearch({ value })),
    ClickedJump: ($, { episodeId, bookmarkId, positionMs }) =>
      $.emit(NotebookScreenEvents.ClickedJump({ episodeId, bookmarkId, positionMs })),
    ClickedDelete: ($, { episodeId, bookmarkId }) =>
      $.emit(NotebookScreenEvents.ClickedDelete({ episodeId, bookmarkId })),
    ClickedCopyMarkdown: ($, { markdown }) => $.emit(NotebookScreenEvents.ClickedCopyMarkdown({ markdown })),
    ClickedDownloadMarkdown: ($, { markdown }) => $.emit(NotebookScreenEvents.ClickedDownloadMarkdown({ markdown })),
    ClickedRetry: ($) => $.emit(NotebookScreenEvents.ClickedRetry()),
  },
  view: (h) =>
    NotebookScreen({
      bookmarks: h.props.bookmarks,
      episodes: h.props.episodes,
      filter: h.props.filter,
      search: h.props.search,
      isLoading: h.props.isLoading,
      error: h.props.error,
      copiedMarkdown: h.props.copiedMarkdown ?? false,
    }, h, (event) => event),
})

const props = (fields: Partial<NotebookScreenProps> = {}): typeof NotebookHostProps.Type => ({
  bookmarks: [harbourBookmark, fjordBookmark],
  episodes: [harbour, fjord],
  filter: "all",
  search: "",
  isLoading: false,
  error: null,
  copiedMarkdown: false,
  ...fields,
})

const onlyHarbour = props({ episodes: [harbour], bookmarks: [harbourBookmark] })

describe("NotebookScreen", () => {
  it.effect("groups bookmarks under their episode with full-episode clock timestamps", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(NotebookHost, props())
      scene
        .expect(HtmlLocator.role("heading", { name: "What you kept." })).toExist()
        .expect(HtmlLocator.role("heading", { name: "Harbour Days" })).toExist()
        .expect(HtmlLocator.role("heading", { name: "Fjörður" })).toExist()
        .expect(Locator.text("Jón Sigurðsson", { exact: true })).toExist()
        .expect(Locator.text("EN", { exact: true })).toExist()
        .expect(Locator.text("IS", { exact: true })).toExist()
        .expect(Locator.text("Evening", { exact: true })).toExist()
        .expect(Locator.text("Kafli", { exact: true })).toExist()
        .expect(Locator.text("The sea remembers.", { exact: true })).toExist()
        .expect(Locator.text("Return to this.", { exact: true })).toExist()
        .expect(Locator.text("1:05", { exact: true })).toExist()
        .expect(Locator.text("0:12", { exact: true })).toExist()
        .expect(HtmlLocator.role("button", { name: "Play from here" })).toHaveCount(2)
    }))

  it.effect("previews the Markdown export as the filter and search change", () =>
    Effect.gen(function* () {
      const twoGroups = yield* HtmlScene.make(NotebookHost, props())
      twoGroups
        .expect(HtmlLocator.role("heading", { name: "Markdown Export Preview" })).toExist()
        .expect(Locator.text(".md", { exact: true })).toExist()
        .expect(Locator.tag("pre")).toHaveText(/## Evening/)
        .expect(Locator.tag("pre")).toHaveText(/\*\*01:05\*\*/)
        .expect(Locator.tag("pre")).toHaveText(/---/)

      const filtered = yield* HtmlScene.make(NotebookHost, {
        ...props(),
        episodes: [harbour],
        bookmarks: [harbourBookmark],
      })
      filtered
        .expect(Locator.tag("pre")).toHaveText(/^# Harbour Days/)
        .expect(Locator.tag("pre")).toHaveText(/Return to this\./)
        .expect(Locator.tag("pre")).toHaveText(/## Evening/)
    }))

  it.effect("shows a loading state, then no bookmarks yet with disabled exports", () =>
    Effect.gen(function* () {
      const loading = yield* HtmlScene.make(NotebookHost, {
        ...props(),
        bookmarks: [],
        isLoading: true,
      })
      loading
        .expect(HtmlLocator.role("status")).toHaveText("Loading bookmarks…")
        .expect(HtmlLocator.role("button", { name: "Copy Markdown" })).toBeDisabled()
        .expect(Locator.tag("pre")).toBeAbsent()

      const empty = yield* HtmlScene.make(NotebookHost, { ...props(), bookmarks: [] })
      empty
        .expect(HtmlLocator.role("status")).toHaveText("No bookmarks yet.")
        .expect(Locator.tag("pre")).toHaveText("Nothing to export yet.")
        .expect(HtmlLocator.role("button", { name: "Copy Markdown" })).toBeDisabled()
        .expect(HtmlLocator.role("button", { name: "Download .md" })).toBeDisabled()
        .expect(HtmlLocator.role("button", { name: "Copy Markdown export" })).toBeDisabled()
    }))

  it.effect("reports a load error with Retry, and Retry asks the App to fetch again", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(NotebookHost, {
        ...props(),
        bookmarks: [],
        error: "Could not load bookmarks",
      })
      scene
        .expect(HtmlLocator.role("alert")).toHaveText("Could not load bookmarks")
        .click(HtmlLocator.role("button", { name: "Retry" }))
        .emitted(NotebookScreenEvents.ClickedRetry())
    }))

  it.effect("shows which filter is on and emits ChangedFilter on the other buttons", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(NotebookHost, { ...props(), filter: "all" })
      scene
        .expect(HtmlLocator.role("button", { name: "All" })).toHaveAttribute("aria-pressed", "true")
        .expect(HtmlLocator.role("button", { name: "With notes" })).toHaveAttribute("aria-pressed", "false")
        .expect(HtmlLocator.role("button", { name: "English" })).toHaveAttribute("aria-pressed", "false")
        .expect(HtmlLocator.role("button", { name: "Íslenska" })).toHaveAttribute("aria-pressed", "false")
        .click(HtmlLocator.role("button", { name: "With notes" }))
        .emitted(NotebookScreenEvents.ChangedFilter({ filter: "notes" }))
        .click(HtmlLocator.role("button", { name: "Íslenska" }))
        .emitted(NotebookScreenEvents.ChangedFilter({ filter: "is" }))

      const icelandic = yield* HtmlScene.make(NotebookHost, { ...props(), filter: "is" })
      icelandic.expect(HtmlLocator.role("button", { name: "Íslenska" })).toHaveAttribute("aria-pressed", "true")
    }))

  it.effect("the search box shows the query and emits ChangedSearch as the user types", () =>
    Effect.gen(function* () {
      const search = HtmlLocator.role("searchbox", { name: "Search bookmarks" })
      const scene = yield* HtmlScene.make(NotebookHost, { ...props(), search: "sea" })
      scene
        .expect(search).toHaveValue("sea")
        .type(search, "  sea ")
        .emitted(NotebookScreenEvents.ChangedSearch({ value: "  sea " }))
    }))

  it.effect("Play from here jumps to the bookmark on the full episode clock", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(NotebookHost, onlyHarbour)
      scene
        .click(HtmlLocator.role("button", { name: "Play from here" }))
        .emitted(NotebookScreenEvents.ClickedJump({
          episodeId: harbour.id,
          bookmarkId: harbourBookmark.id,
          positionMs: 65_000,
        }))
    }))

  it.effect("Delete asks the App to remove the bookmark", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(NotebookHost, onlyHarbour)
      scene
        .click(HtmlLocator.role("button", { name: "Delete bookmark at 1:05" }))
        .emitted(NotebookScreenEvents.ClickedDelete({
          episodeId: harbour.id,
          bookmarkId: harbourBookmark.id,
        }))
    }))

  it.effect("Copy and Download send the current export, from the filter bar and the preview card", () =>
    Effect.gen(function* () {
      const markdown = formatBookmarksMarkdown(harbour, [harbourBookmark])
      const scene = yield* HtmlScene.make(NotebookHost, onlyHarbour)
      scene
        .expect(HtmlLocator.role("button", { name: "Copy Markdown" })).toBeDisabled(false)
        .click(HtmlLocator.role("button", { name: "Copy Markdown" }))
        .emitted(NotebookScreenEvents.ClickedCopyMarkdown({ markdown }))
        .click(HtmlLocator.role("button", { name: "Download .md" }))
        .emitted(NotebookScreenEvents.ClickedDownloadMarkdown({ markdown }))
        .click(HtmlLocator.role("button", { name: "Copy Markdown export" }))
        .emitted(NotebookScreenEvents.ClickedCopyMarkdown({ markdown }))
        .click(HtmlLocator.role("button", { name: "Download Markdown export" }))
        .emitted(NotebookScreenEvents.ClickedDownloadMarkdown({ markdown }))
    }))

  it.effect("a copied export shows Copied instead of Copy Markdown", () =>
    Effect.gen(function* () {
      const copied = yield* HtmlScene.make(NotebookHost, { ...onlyHarbour, copiedMarkdown: true })
      copied
        .expect(HtmlLocator.role("button", { name: "Copied" })).toExist()
        .expect(HtmlLocator.role("button", { name: "Copy Markdown" })).toBeAbsent()
        .expect(Locator.text("Copied", { exact: true })).toHaveCount(2)
    }))
})
