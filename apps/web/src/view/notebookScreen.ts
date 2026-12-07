import { type Bookmark, BookmarkId, type Episode, EpisodeId } from "@fama/contracts"
import { UiSchema } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Schema } from "effect"
import {
  bookmarkEpisodeTimeMs,
  filterNotebookBookmarks,
  formatNotebookMarkdown,
  groupBookmarksByEpisode,
  NotebookFilter,
  type NotebookEpisodeGroup,
} from "~/core/notebookExport"
import { languageOf } from "~/core/voices"
import { formatClock } from "~/lib/format"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"

/** What the Notebook screen needs, computed by the App. */
export interface NotebookScreenProps {
  readonly bookmarks: ReadonlyArray<Bookmark>
  readonly episodes: ReadonlyArray<Episode>
  readonly filter: NotebookFilter
  readonly search: string
  readonly isLoading: boolean
  readonly error: string | null
  readonly copiedMarkdown?: boolean
}

export const NotebookScreenEvents = UiSchema.TaggedEnum({
  ChangedFilter: { filter: NotebookFilter },
  ChangedSearch: { value: Schema.String },
  ClickedJump: { episodeId: EpisodeId, bookmarkId: BookmarkId, positionMs: Schema.Number },
  ClickedDelete: { episodeId: EpisodeId, bookmarkId: BookmarkId },
  ClickedCopyMarkdown: { markdown: Schema.String },
  ClickedDownloadMarkdown: { markdown: Schema.String },
  ClickedRetry: {},
})
export type NotebookScreenEvents = typeof NotebookScreenEvents.Type

const SERIF = "font-[var(--font-serif,'Fraunces_Variable',Georgia,serif)] tracking-[-0.015em]"
const SEARCH_CLASS =
  "h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-base outline-none placeholder:text-muted-foreground/60 focus:border-ring sm:text-sm"

const filters = [
  { value: "all", label: "All" },
  { value: "notes", label: "With notes" },
  { value: "en", label: "English" },
  { value: "is", label: "Íslenska" },
] as const satisfies ReadonlyArray<{ readonly value: NotebookFilter; readonly label: string }>

const header = <M>(h: Html.H<M>) =>
  h.header.class("flex flex-col gap-1").children(
    h.h1.class(cx(SERIF, "text-[28px] leading-tight")).children("What you ", h.em.children("kept.")),
    h.p.class("text-[13px] text-muted-foreground")
      .children("Synced across web and iPhone. Click any quote to jump straight to that moment."),
  )

const markdownActions = <M>(
  markdown: string,
  copiedMarkdown: boolean,
  h: Html.H<M>,
  emit: (e: NotebookScreenEvents) => M,
) =>
  h.div.class("flex flex-wrap items-center gap-2").children(
    h.button
      .attrs({ type: "button" })
      .disabled(markdown === "")
      .on("click", emit(NotebookScreenEvents.ClickedCopyMarkdown({ markdown })))
      .class(buttonClass({ variant: "primary", size: "sm" }, "pl-2.5"))
      .children(copiedMarkdown ? Icon.check(h, "size-3.5") : Icon.copy(h, "size-3.5"), copiedMarkdown ? "Copied" : "Copy Markdown"),
    h.button
      .attrs({ type: "button" })
      .disabled(markdown === "")
      .on("click", emit(NotebookScreenEvents.ClickedDownloadMarkdown({ markdown })))
      .class(buttonClass({ variant: "outline", size: "sm" }, "pl-2.5"))
      .children(Icon.download(h, "size-3.5"), "Download .md"),
  )

const controls = <M>(
  props: NotebookScreenProps,
  markdown: string,
  h: Html.H<M>,
  emit: (e: NotebookScreenEvents) => M,
) =>
  h.div.class("flex flex-col gap-2.5").children(
    h.input
      .attrs({ type: "search", "aria-label": "Search bookmarks", placeholder: "Search bookmarks" })
      .value(props.search)
      .on("input", ({ value }) => emit(NotebookScreenEvents.ChangedSearch({ value })))
      .class(cx(SEARCH_CLASS, "w-full [&::-webkit-search-cancel-button]:hidden")),
    h.div.class("flex flex-wrap items-center justify-between gap-2").children(
      h.div
        .attrs({ role: "group", "aria-label": "Filter bookmarks" })
        .class("inline-flex flex-wrap items-center gap-0.5 rounded-[11px] border border-border bg-surface p-[3px]")
        .children(
          ...filters.map(({ value, label }) => {
            const selected = props.filter === value
            return h.button
              .key(value)
              .attrs({ type: "button", "aria-pressed": String(selected) })
              .on("click", emit(NotebookScreenEvents.ChangedFilter({ filter: value })))
              .class(cx(
                "h-7 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors",
                selected ? "bg-accent text-foreground" : "text-muted-foreground",
              ))
              .children(label)
          }),
        ),
      markdownActions(markdown, props.copiedMarkdown === true, h, emit),
    ),
  )

const episodeHeading = <M>(group: NotebookEpisodeGroup, h: Html.H<M>) => {
  const { title, author, language } = group.episode
  return h.div.class("flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-1").children(
    h.h2.class(cx(SERIF, "text-lg leading-snug")).children(title),
    author !== null && h.span.class("text-[13px] text-muted-foreground").children(author),
    language !== null && h.span
      .class("ml-auto rounded-full border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground")
      .children(languageOf(language).toUpperCase()),
  )
}

const bookmarkCard = <M>(
  group: NotebookEpisodeGroup,
  bookmark: Bookmark,
  h: Html.H<M>,
  emit: (e: NotebookScreenEvents) => M,
) => {
  const timeMs = bookmarkEpisodeTimeMs(group.episode, bookmark)
  const time = formatClock(timeMs)
  const chapter = group.episode.chapters.find(({ index }) => index === bookmark.chapterIndex)
  return h.article
    .key(bookmark.id)
    .class(
      "flex flex-col gap-2.5 rounded-[14px] border border-transparent bg-surface p-4 shadow-[var(--shadow-border,0_0_0_1px_oklch(1_0_0/0.08))]",
    )
    .children(
      h.div.class("flex items-start justify-between gap-2").children(
        h.p.class("min-w-0 truncate text-[13px] font-medium")
          .children(chapter?.title ?? `Chapter ${bookmark.chapterIndex + 1}`),
        h.span
          .class(
            "shrink-0 rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground",
          )
          .children(time),
      ),
      bookmark.quote !== "" && h.blockquote
        .class(cx(SERIF, "border-l-2 border-ring pl-3 text-[15.5px] leading-relaxed wrap-break-word"))
        .children(bookmark.quote),
      bookmark.note !== null &&
        bookmark.note.trim() !== "" &&
        h.p.class("text-[13px] text-muted-foreground").children(bookmark.note),
      h.div.class("flex flex-wrap items-center justify-between gap-2").children(
        h.button
          .attrs({ type: "button" })
          .on(
            "click",
            emit(NotebookScreenEvents.ClickedJump({
              episodeId: group.episode.id,
              bookmarkId: bookmark.id,
              positionMs: timeMs,
            })),
          )
          .class(buttonClass({ size: "sm" }, "pl-2 pr-2.5"))
          .children(Icon.play(h, "size-3.5 fill-current translate-x-[1.5px]"), "Play from here"),
        h.button
          .attrs({ type: "button", "aria-label": `Delete bookmark at ${time}` })
          .on(
            "click",
            emit(NotebookScreenEvents.ClickedDelete({
              episodeId: group.episode.id,
              bookmarkId: bookmark.id,
            })),
          )
          .class(buttonClass({ size: "icon-sm" }, "hover:text-destructive"))
          .children(Icon.trash(h)),
      ),
    )
}

const episodeGroup = <M>(
  group: NotebookEpisodeGroup,
  h: Html.H<M>,
  emit: (e: NotebookScreenEvents) => M,
) =>
  h.section.key(group.episode.id).class("flex flex-col gap-2.5").children(
    episodeHeading(group, h),
    h.div.class("flex flex-col gap-2.5").children(...group.bookmarks.map((item) => bookmarkCard(group, item, h, emit))),
  )

const previewCard = <M>(
  markdown: string,
  copiedMarkdown: boolean,
  h: Html.H<M>,
  emit: (e: NotebookScreenEvents) => M,
) =>
  h.aside
    .class(
      "flex flex-col gap-2.5 rounded-[18px] border border-transparent bg-surface p-4 shadow-[var(--shadow-border,0_0_0_1px_oklch(1_0_0/0.08))]",
    )
    .children(
      h.div.class("flex items-center justify-between gap-2").children(
        h.h2.class("text-[13px] font-medium text-muted-foreground").children("Markdown Export Preview"),
        h.span.class("rounded-full border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground")
          .children(".md"),
      ),
      h.div.class("flex items-center gap-1.5").children(
        h.button
          .attrs({ type: "button", "aria-label": "Copy Markdown export" })
          .disabled(markdown === "")
          .on("click", emit(NotebookScreenEvents.ClickedCopyMarkdown({ markdown })))
          .class(buttonClass({ variant: "outline", size: "icon-sm" }))
          .children(copiedMarkdown ? Icon.check(h) : Icon.copy(h)),
        h.button
          .attrs({ type: "button", "aria-label": "Download Markdown export" })
          .disabled(markdown === "")
          .on("click", emit(NotebookScreenEvents.ClickedDownloadMarkdown({ markdown })))
          .class(buttonClass({ variant: "outline", size: "icon-sm" }))
          .children(Icon.download(h)),
        copiedMarkdown && h.span.class("text-[13px] text-muted-foreground").children("Copied"),
      ),
      h.pre
        .class(
          "max-h-96 overflow-auto overscroll-contain rounded-xl border border-border bg-accent/50 p-3.5 font-mono text-xs whitespace-pre-wrap",
        )
        .children(markdown === "" ? "Nothing to export yet." : markdown),
    )

const emptyState = <M>(props: NotebookScreenProps, h: Html.H<M>) =>
  h.div.class("flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border px-4 py-10 text-center")
    .children(
      h.p.attr("role", "status").class("text-sm text-muted-foreground")
        .children(props.bookmarks.length === 0 ? "No bookmarks yet." : "No bookmarks match."),
    )

const errorRow = <M>(error: string, h: Html.H<M>, emit: (e: NotebookScreenEvents) => M) =>
  h.div.class("flex items-center justify-between gap-2 rounded-xl border border-border px-4 py-3").children(
    h.p.attr("role", "alert").class("text-sm text-destructive").children(error),
    h.button
      .attrs({ type: "button" })
      .on("click", emit(NotebookScreenEvents.ClickedRetry()))
      .class(buttonClass({ variant: "outline", size: "sm" }))
      .children("Retry"),
  )

const loadingRow = <M>(h: Html.H<M>) =>
  h.p.attr("role", "status").class("py-10 text-center text-sm text-muted-foreground").children("Loading bookmarks…")

/** The Notebook: every kept quote across the library, filtered, grouped by Episode, with a live Markdown export. */
export const NotebookScreen = <M>(
  props: NotebookScreenProps,
  h: Html.H<M>,
  emit: (e: NotebookScreenEvents) => M,
) => {
  const groups = groupBookmarksByEpisode(
    filterNotebookBookmarks(props.bookmarks, props.episodes, props.filter, props.search),
    props.episodes,
  )
  const markdown = formatNotebookMarkdown(groups)
  const copiedMarkdown = props.copiedMarkdown === true
  const leftColumn = groups.length === 0
    ? [emptyState(props, h)]
    : groups.map((group) => episodeGroup(group, h, emit))
  return h.section.attr("aria-label", "Notebook").class("flex flex-col gap-5").children(
    header(h),
    controls(props, markdown, h, emit),
    props.error !== null && errorRow(props.error, h, emit),
    props.isLoading && props.bookmarks.length === 0
      ? loadingRow(h)
      : h.div
        .class(
          "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,1fr)] lg:items-start",
        )
        .children(
          h.div.class("flex min-w-0 flex-col gap-4").children(...leftColumn),
          previewCard(markdown, copiedMarkdown, h, emit),
        ),
  )
}
