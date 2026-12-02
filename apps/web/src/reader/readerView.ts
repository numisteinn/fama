import { type Bookmark, type Chapter, type CreateBookmark, type Episode, type Segment, segmentIndexAt } from "@fama/contracts"
import type { Component } from "@effect/ui"
import { Button } from "@effect/ui-kit"
import { Html } from "@effect/ui/html"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { bookmarkHighlightIndex } from "~/core/bookmarks"
import { type TimingQuery, publicMediaPath } from "~/core/queries"
import { type ReaderFont, type ReaderPrefs, type ReaderSize, type ReaderTheme, readerTypography } from "~/reader/readerPrefs"
import { type MatchRange, type SegmentMatch, nextMatchIndex, prevMatchIndex, searchMarkId, searchMatches } from "~/reader/readerSearch"
import { bookmark } from "~/ui/bookmarkIcons"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"

export const Mark = Schema.Struct({ chapter: Schema.Number, segment: Schema.Number })
export type Mark = typeof Mark.Type

export const isSameMark = (a: Mark, b: Mark): boolean => a.chapter === b.chapter && a.segment === b.segment
export const segmentId = (mark: Mark): string => `segment-${mark.chapter}-${mark.segment}`

export const timingUrlsOf = (episode: Episode): ReadonlyArray<string> =>
  episode.chapters.flatMap((chapter) => (chapter.timingUrl !== null ? [chapter.timingUrl] : []))

const segmentsByPath = (
  results: Component.KeyedResults<typeof TimingQuery>,
): Map<string, ReadonlyArray<Segment>> => {
  const map = new Map<string, ReadonlyArray<Segment>>()
  for (const entry of results) {
    if (AsyncResult.isSuccess(entry.result)) {
      map.set(entry.args.path, entry.result.value.segments)
    }
  }
  return map
}

type ReaderPosition = { episode: Episode; chapter: number; offsetMs: number }

type Timings = Component.KeyedResults<typeof TimingQuery>

const segmentsOf = (chapter: Chapter, byPath: ReadonlyMap<string, ReadonlyArray<Segment>>) =>
  chapter.timingUrl === null ? undefined : byPath.get(publicMediaPath(chapter.timingUrl))

export const segmentsForChapter = (episode: Episode, chapterIndex: number, timings: Timings) => {
  const chapter = episode.chapters[chapterIndex]
  return chapter === undefined ? undefined : segmentsOf(chapter, segmentsByPath(timings))
}

export const currentMarkOf = (props: ReaderPosition, timings: Timings): Option.Option<Mark> => {
  const segments = segmentsForChapter(props.episode, props.chapter, timings)
  if (!segments) return Option.none()
  return Option.map(Option.fromNullishOr(segmentIndexAt(segments, props.offsetMs)), (segment) => ({
    chapter: props.chapter,
    segment,
  }))
}

export const segmentStartsKey = (props: ReaderPosition, timings: Timings): string =>
  segmentsForChapter(props.episode, props.chapter, timings)?.map((segment) => segment.startMs).join(",") ?? ""

const keyOf = (text: string): string => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")

interface Paragraph {
  readonly key: string
  readonly segments: ReadonlyArray<{ readonly index: number; readonly segment: Segment }>
}

const paragraphs = (segments: ReadonlyArray<Segment>): ReadonlyArray<Paragraph> => {
  const result: Array<Paragraph> = []
  let open: Array<{ index: number; segment: Segment }> = []
  segments.forEach((segment, index) => {
    open.push({ index, segment })
    if (segment.endsParagraph || index === segments.length - 1) {
      result.push({ key: keyOf(open.map((item) => item.segment.text).join(" ")), segments: open })
      open = []
    }
  })
  return result
}

type Role = "Title" | "Author" | "Heading" | "Text"

const rolesOf = (episode: Episode, chapter: Chapter, list: ReadonlyArray<Paragraph>): ReadonlyArray<Role> => {
  const result: Array<Role> = []
  const found = new Set<Role>()
  const expected: ReadonlyArray<readonly [Role, string | null]> = [
    ["Title", chapter.index === 0 ? episode.title : null],
    ["Author", chapter.index === 0 ? episode.author : null],
    ["Heading", chapter.title],
  ]
  for (const paragraph of list) {
    const match = found.has("Text")
      ? undefined
      : expected.find(([role, text]) => !found.has(role) && text !== null && keyOf(text) === paragraph.key)
    const role = match ? match[0] : "Text"
    found.add(role)
    result.push(role)
  }
  return result
}

export const ReaderSearchInput = Html.ref("ReaderSearch", "input")
export const ReaderSearchToggle = Html.ref("ReaderSearchToggle", "button")
export const READER_TOOLBAR_ID = "reader-toolbar"

type ReaderPresentation = {
  isFollowing: boolean
  isSearchOpen: boolean
  searchQuery: string
  activeSearchId: string | null
  isSettingsOpen: boolean
  prefs: ReaderPrefs
  selection: CreateBookmark | null
}

type ReaderActions<M> = {
  clickedSegment: (mark: Mark) => M
  keyboardSegment: (mark: Mark) => M
  clickedFollow: () => M
  toggledSearch: () => M
  changedSearch: (query: string) => M
  clearedSearch: () => M
  pickedSearchMatch: (id: string) => M
  toggledSettings: () => M
  changedPrefs: (changes: Partial<ReaderPrefs>) => M
  keepHighlightSelection: () => M
  saveHighlight: () => M
}

// The same loaded Chapter is rendered again as the audio mark moves.
const chapterMatches = new WeakMap<ReadonlyArray<Segment>, {
  query: string
  chapter: number
  matches: ReadonlyArray<SegmentMatch>
}>()

const matchesOf = (episode: Episode, byPath: ReadonlyMap<string, ReadonlyArray<Segment>>, query: string) => {
  if (query.trim().length === 0) return []
  return episode.chapters.flatMap((chapter) => {
    const segments = segmentsOf(chapter, byPath)
    if (segments === undefined) return []
    const cached = chapterMatches.get(segments)
    if (cached?.query === query && cached.chapter === chapter.index) return cached.matches
    const matches = searchMatches(new Map([[chapter.index, segments]]), query)
    chapterMatches.set(segments, { query, chapter: chapter.index, matches })
    return matches
  })
}

export const firstSearchMarkId = (episode: Episode, timings: Timings, query: string): string | undefined => {
  const match = matchesOf(episode, segmentsByPath(timings), query)[0]
  const range = match?.ranges[0]
  return match && range ? searchMarkId(match.chapter, match.segment, range.start) : undefined
}

const searchMatchIds = (matches: ReadonlyArray<SegmentMatch>) => matches.flatMap(({ chapter, segment, ranges }) =>
  ranges.map(({ start }) => searchMarkId(chapter, segment, start)))

const highlightedText = <M>(
  h: Html.H<M>, text: string, mark: Mark, ranges: ReadonlyArray<MatchRange> | undefined, activeId: string | undefined,
) => {
  if (ranges === undefined) return [text]
  let offset = 0
  const children = ranges.flatMap(({ start, end }) => {
    const id = searchMarkId(mark.chapter, mark.segment, start)
    const markText = h.el("mark").attrs({ id, "data-active": String(id === activeId) }).children(text.slice(start, end))
    const prefix = text.slice(offset, start)
    offset = end
    return [prefix, markText]
  })
  return [...children, text.slice(offset)]
}

const sizeOptions: ReadonlyArray<readonly [ReaderSize, string]> = [
  ["sm", "S"], ["md", "M"], ["lg", "L"], ["xl", "XL"],
]
const fontOptions: ReadonlyArray<readonly [ReaderFont, string]> = [["sans", "Sans"], ["serif", "Serif"]]
const themeOptions: ReadonlyArray<readonly [ReaderTheme, string]> = [
  ["system", "System"], ["paper", "Paper"], ["sepia", "Sepia"], ["dark", "Dark"],
]

const settingsRow = <M, Value extends string>(
  h: Html.H<M>, label: string, options: ReadonlyArray<readonly [Value, string]>, selected: Value, pick: (value: Value) => M,
) =>
  h.div.attrs({ role: "group", "aria-label": label }).class("flex flex-wrap items-center justify-between gap-1.5").children(
    h.span.class("text-sm text-muted-foreground").children(label),
    h.div.class("flex gap-0.5 rounded-lg bg-background p-0.5").children(...options.map(([value, text]) =>
      h.button.key(value)
        .attrs({ type: "button", "aria-pressed": String(value === selected) })
        .class(buttonClass({ size: "sm" }, "px-2 aria-pressed:bg-accent aria-pressed:text-foreground"))
        .on("click", pick(value))
        .children(text),
    )),
  )

const readerSettings = <M>(h: Html.H<M>, prefs: ReaderPrefs, changed: ReaderActions<M>["changedPrefs"]) =>
  h.div.id("reader-settings").class(
    "absolute right-0 top-full z-10 mt-1.5 grid w-[min(100%,21rem)] gap-2 rounded-xl border border-border bg-popover p-3 shadow-lg",
  ).children(
    settingsRow(h, "Font size", sizeOptions, prefs.size, (size) => changed({ size })),
    settingsRow(h, "Typeface", fontOptions, prefs.font, (font) => changed({ font })),
    settingsRow(h, "Theme", themeOptions, prefs.theme, (theme) => changed({ theme })),
  )

const searchField = <M>(
  h: Html.H<M>, query: string, ids: ReadonlyArray<string>, activeIndex: number, actions: ReaderActions<M>,
) => {
  const previous = ids[prevMatchIndex(activeIndex, ids.length)]
  const next = ids[nextMatchIndex(activeIndex, ids.length)]
  const pick = (id: string | undefined) => (id === undefined ? undefined : actions.pickedSearchMatch(id))
  return h.div.id("reader-search").class("flex min-w-0 flex-1 items-center gap-1").children(
    h.div.class("relative flex min-w-0 flex-1 items-center").children(
      h.input.ref(ReaderSearchInput)
        .attrs({ type: "search", "aria-label": "Search transcript", placeholder: "Search transcript" })
        .value(query)
        .class(cx(
          "h-9 w-full min-w-0 rounded-lg border border-input bg-background pl-2.5 text-base focus:border-ring sm:text-sm [&::-webkit-search-cancel-button]:hidden",
          query.length > 0 ? "pr-9" : "pr-2.5",
        ))
        .on("input", ({ value }) => actions.changedSearch(value))
        .on("keydown", ({ key, composing, shift }) => {
          if (composing) return undefined
          if (key === "Escape") return actions.toggledSearch()
          return key === "Enter" ? pick(shift ? previous : next) : undefined
        }, { preventDefault: true }),
      query.length > 0 && h.div.class("absolute inset-y-0 right-0.5 flex items-center").children(
        h.button.attrs({ type: "button", "aria-label": "Clear search", title: "Clear search" })
          .class(buttonClass({ size: "icon-sm" }))
          .on("click", actions.clearedSearch())
          .children(Icon.x(h)),
      ),
    ),
    h.span.attrs({ role: "status", "aria-atomic": "true" })
      .class("shrink-0 whitespace-nowrap px-0.5 text-xs tabular-nums text-muted-foreground")
      .children(ids.length === 0 ? "0 matches" : `${activeIndex + 1} / ${ids.length}`),
    h.button.attrs({ type: "button", "aria-label": "Previous match", title: "Previous match" })
      .disabled(previous === undefined)
      .class(buttonClass({ size: "icon" }))
      .on("click", () => pick(previous))
      .children(Icon.chevronDown(h, "rotate-180")),
    h.button.attrs({ type: "button", "aria-label": "Next match", title: "Next match" })
      .disabled(next === undefined)
      .class(buttonClass({ size: "icon" }))
      .on("click", () => pick(next))
      .children(Icon.chevronDown(h)),
  )
}

const searchIcon = <M>(h: Html.H<M>) => h.el("svg").attrs({
  xmlns: "http://www.w3.org/2000/svg", width: "16", height: "16", viewBox: "0 0 24 24",
  fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true",
}).children(
  h.el("circle").attrs({ cx: "11", cy: "11", r: "7" }),
  h.el("path").attr("d", "m20 20-4-4"),
)

const readerToolbar = <M>(
  h: Html.H<M>, model: ReaderPresentation, search: { ids: ReadonlyArray<string>; activeIndex: number },
  isSavingHighlight: boolean, actions: ReaderActions<M>,
) =>
  h.div.id(READER_TOOLBAR_ID).class("sticky top-0 z-20 flex min-w-0 items-center gap-1 border-b border-border bg-background py-1.5")
    .children(
      h.button.ref(ReaderSearchToggle)
        .attrs({
          type: "button", "aria-label": "Search transcript", title: "Search transcript",
          "aria-expanded": String(model.isSearchOpen), "aria-controls": "reader-search",
        })
        .class(buttonClass({ size: "icon" }, "aria-expanded:bg-accent aria-expanded:text-foreground"))
        .on("click", actions.toggledSearch())
        .children(searchIcon(h)),
      model.isSearchOpen && searchField(h, model.searchQuery, search.ids, search.activeIndex, actions),
      model.selection !== null && h.button
        .attrs({ type: "button", "aria-label": "Save highlight", title: "Save highlight" })
        .class(buttonClass({ size: model.isSearchOpen ? "icon" : "sm", variant: "outline" }, "shrink-0"))
        .disabled(isSavingHighlight)
        .on("pointerdown", actions.keepHighlightSelection(), { preventDefault: true })
        .on("click", actions.saveHighlight())
        .children(model.isSearchOpen ? bookmark(h) : "Save highlight"),
      h.button.attrs({
        type: "button", "aria-label": "Reading settings", title: "Reading settings",
        "aria-expanded": String(model.isSettingsOpen), "aria-controls": "reader-settings",
      })
        .class(buttonClass({ size: "icon" }, "ml-auto aria-expanded:bg-accent aria-expanded:text-foreground"))
        .on("click", actions.toggledSettings())
        .children("Aa"),
      model.isSettingsOpen && readerSettings(h, model.prefs, actions.changedPrefs),
    )

export const readerView = <M>(
  h: Html.H<M>,
  props: ReaderPosition & { bookmarks?: ReadonlyArray<Bookmark>; isSavingHighlight?: boolean },
  timings: Timings,
  model: ReaderPresentation,
  actions: ReaderActions<M>,
) => {
  const { episode } = props
  const byPath = segmentsByPath(timings)
  const maybeMark = currentMarkOf(props, timings)
  const matches = matchesOf(episode, byPath, model.searchQuery)
  const ids = searchMatchIds(matches)
  const activeIndex = Math.max(0, ids.findIndex((id) => id === model.activeSearchId))
  const activeId = ids[activeIndex]
  const rangesBySegment = new Map(matches.map((match) => [segmentId(match), match.ranges]))
  const typography = readerTypography(model.prefs)
  const highlightsForChapter = bookmarkHighlightIndex(props.bookmarks ?? [])

  const segmentSpans = (paragraph: Paragraph, chapterIndex: number, isHighlighted: (offsetMs: number) => boolean) =>
    paragraph.segments.flatMap(({ index, segment }, position) => {
      const mark = { chapter: chapterIndex, segment: index }
      const id = segmentId(mark)
      const isCurrent = Option.exists(maybeMark, (current) => isSameMark(current, mark))
      const isBookmarked = isHighlighted(segment.startMs)
      const element = h.span
        .id(id)
        .attrs({
          role: "button",
          tabindex: "0",
          "data-segment-chapter": String(chapterIndex),
          "data-segment-start": String(segment.startMs),
          "data-segment-end": String(segment.endMs),
          ...(isBookmarked ? { "data-bookmarked": "true" } : {}),
          ...(isCurrent ? { "aria-current": "true" } : {}),
        })
        .class(
          cx(
            "cursor-pointer rounded-[0.3em] px-[0.12em] -mx-[0.12em] py-[0.08em] [box-decoration-break:clone] transition-colors duration-200",
            isCurrent
              ? "bg-[light-dark(rgb(147_88_65/0.14),rgb(234_187_159/0.16))] text-foreground"
              : "hover:bg-accent",
            isBookmarked && "underline decoration-2 decoration-[light-dark(rgb(147_88_65/0.42),rgb(234_187_159/0.52))] underline-offset-4",
          ),
        )
        .on("click", actions.clickedSegment(mark))
        .on(
          "keydown",
          ({ key }) =>
            key === "Enter" || key === " "
              ? actions.keyboardSegment(mark)
              : undefined,
          { preventDefault: true },
        )
        .children(...highlightedText(h, segment.text, mark, rangesBySegment.get(id), activeId))
      return position === 0 ? [element] : [" ", element]
    })

  const chapterContent = (chapter: Chapter) => {
    const segments = segmentsOf(chapter, byPath)
    if (!segments) return []
    const list = paragraphs(segments)
    const listRoles = rolesOf(episode, chapter, list)
    const headingClass = "mt-14 mb-5 text-[1.2em] font-semibold leading-snug text-foreground first:mt-0"
    const titleClass = "mb-1 text-[1.45em] font-semibold leading-tight text-foreground"
    const isHighlighted = highlightsForChapter(chapter.index)
    const blocks = list.map((paragraph, index) => {
      const spans = segmentSpans(paragraph, chapter.index, isHighlighted)
      switch (listRoles[index]) {
        case "Title":
          return h.h1.class(titleClass).children(...spans)
        case "Author":
          return h.p.class("text-muted-foreground").children(...spans)
        case "Heading":
          return h.h2.class(headingClass).children(...spans)
        case "Text":
        case undefined: return h.p.class("mb-[1.1em]").children(...spans)
      }
    })
    const hasTitle = listRoles.includes("Title")
    const hasHeading = listRoles.includes("Heading")
    const firstBody = listRoles.findIndex((role) => role !== "Title" && role !== "Author")
    const prefixCount = firstBody === -1 ? blocks.length : firstBody
    const isFirst = chapter.index === 0
    return [
      isFirst && !hasTitle && h.h1.class(titleClass).children(episode.title),
      isFirst && !hasTitle && episode.author && h.p.class("text-muted-foreground").children(episode.author),
      ...blocks.slice(0, prefixCount),
      !hasHeading && episode.chapters.length > 1 && h.h2.class(headingClass).children(chapter.title),
      ...blocks.slice(prefixCount),
    ]
  }

  return h.div.children(
    readerToolbar(h, model, { ids, activeIndex }, props.isSavingHighlight === true, actions),
    h.article
      .id("reader")
      .attr("lang", episode.language ?? "")
      .attrs(typography.attrs)
      .class(cx("reader-article mt-3 rounded-xl px-3 py-4 leading-[1.7] text-foreground/85 sm:px-5", typography.className))
      .children(
        ...episode.chapters.map((chapter) =>
          h.section.key(`${episode.id}-${chapter.index}`).children(...chapterContent(chapter)),
        ),
      ),
    !model.isFollowing &&
      Option.isSome(maybeMark) &&
      h.div.class("pointer-events-none fixed inset-x-0 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-40 flex justify-center sm:bottom-[calc(6rem+env(safe-area-inset-bottom))]").children(
        Button(h, { onPress: actions.clickedFollow() })
          .class(
            buttonClass(
              { variant: "outline", size: "sm" },
              "pointer-events-auto rounded-full bg-popover! shadow-[0_8px_24px_rgb(0_0_0/0.35)] hover:bg-popover!",
            ),
          )
          .children("Current sentence"),
      ),
  )
}
