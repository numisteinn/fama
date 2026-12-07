import { type Bookmark, type Chapter, type CreateBookmark, type Episode, type PronunciationRule, type Segment, segmentIndexAt } from "@fama/contracts"
import type { Component, View } from "@effect/ui"
import { Button } from "@effect/ui-kit"
import type { Html } from "@effect/ui/html"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { bookmarkHighlightIndex, bookmarkQuote } from "~/core/bookmarks"
import { matchedPronunciationRules } from "~/core/pronunciationMatch"
import { type TimingQuery, publicMediaPath } from "~/core/queries"
import { type ReaderPrefs, isFocusDim, readerTypography } from "~/reader/readerPrefs"
import {
  type ToolbarActions, readerLeftRail, readerRightRail, readerToolbar, renderSegmentChildren, segmentActionBar,
} from "~/reader/readerRails"
import { type SegmentMatch, searchMarkId, searchMatches } from "~/reader/readerSearch"
import { buttonClass, cx } from "~/ui/button"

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

/** Every Segment text the timings hold, for the rules the right rail lists as active. */
const loadedTexts = (byPath: ReadonlyMap<string, ReadonlyArray<Segment>>): ReadonlyArray<string> =>
  Array.from(byPath.values()).flatMap((segments) => segments.map((segment) => segment.text))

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

const TITLE_CLASS = "mb-1 text-[1.45em] font-semibold leading-tight text-foreground"
const HEADING_CLASS = "mt-14 mb-5 text-[1.2em] font-semibold leading-snug text-foreground first:mt-0"
const DIM_CLASS = "opacity-35 transition-opacity duration-200 hover:opacity-80"

const blockStyle = (role: Role | undefined): { readonly tag: string; readonly className: string } => {
  switch (role) {
    case "Title": return { tag: "h1", className: TITLE_CLASS }
    case "Heading": return { tag: "h2", className: HEADING_CLASS }
    case "Author": return { tag: "p", className: "text-muted-foreground" }
    case "Text":
    case undefined: return { tag: "p", className: "mb-[1.1em]" }
  }
}

type ReaderPresentation = {
  isFollowing: boolean
  isSearchOpen: boolean
  searchQuery: string
  activeSearchId: string | null
  isSettingsOpen: boolean
  prefs: ReaderPrefs
  selection: CreateBookmark | null
  copiedSegmentId: string | null
}

type ReaderActions<M> = ToolbarActions<M> & {
  readonly clickedSegment: (mark: Mark) => M
  readonly keyboardSegment: (mark: Mark) => M
  readonly clickedFollow: () => M
  readonly selectChapter: (chapter: number) => M
  readonly bookmarkSegment: (input: CreateBookmark) => M
  readonly copySegment: (args: { readonly id: string; readonly text: string }) => M
  readonly jumpBookmark: (positionMs: number) => M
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

export const readerView = <M>(
  h: Html.H<M>,
  props: ReaderPosition & {
    origin: string
    bookmarks?: ReadonlyArray<Bookmark>
    isSavingHighlight?: boolean
    pronunciationRules?: ReadonlyArray<PronunciationRule>
  },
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
  const isFocus = isFocusDim(model.prefs)
  const hasMark = Option.isSome(maybeMark)
  const rules = props.pronunciationRules
  const activeRules = rules !== undefined && rules.length > 0
    ? matchedPronunciationRules(loadedTexts(byPath), episode.language, rules)
    : []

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
        .children(...renderSegmentChildren(h, {
          text: segment.text,
          mark,
          searchRanges: rangesBySegment.get(id),
          activeSearchId: activeId,
          episodeLanguage: episode.language,
          pronunciationRules: rules,
        }))
      return position === 0 ? [element] : [" ", element]
    })

  const actionBarOf = (chapter: Chapter, paragraph: Paragraph) => {
    if (Option.isNone(maybeMark) || maybeMark.value.chapter !== chapter.index) return undefined
    const activeEntry = paragraph.segments.find(({ index }) => index === maybeMark.value.segment)
    if (activeEntry === undefined) return undefined
    const mark = { chapter: chapter.index, segment: activeEntry.index }
    const text = activeEntry.segment.text
    return segmentActionBar(h, {
      mark,
      segmentText: text,
      isSavingHighlight: props.isSavingHighlight === true,
      isCopied: model.copiedSegmentId === segmentId(mark),
      onBookmark: actions.bookmarkSegment({
        chapterIndex: chapter.index,
        offsetMs: activeEntry.segment.startMs,
        endOffsetMs: activeEntry.segment.endMs,
        quote: bookmarkQuote(text),
      }),
      onCopy: actions.copySegment({ id: segmentId(mark), text }),
    })
  }

  const chapterContent = (chapter: Chapter) => {
    const segments = segmentsOf(chapter, byPath)
    if (!segments) return []
    const list = paragraphs(segments)
    const listRoles = rolesOf(episode, chapter, list)
    const isHighlighted = highlightsForChapter(chapter.index)
    const isActiveBlock = (paragraph: Paragraph) =>
      Option.exists(maybeMark, (current) =>
        paragraph.segments.some(({ index }) => isSameMark({ chapter: chapter.index, segment: index }, current)))
    const activeBlock = list.findIndex(isActiveBlock)
    const blocks = list.map((paragraph, index) => {
      const style = blockStyle(listRoles[index])
      const blockIsActive = index === activeBlock
      const isDimmed = isFocus && hasMark && !blockIsActive
      return h.el(style.tag)
        .attrs({
          class: cx(style.className, isDimmed && DIM_CLASS),
          ...(isFocus && blockIsActive ? { "data-focus-active": "true" } : {}),
          ...(isDimmed ? { "data-focus-dimmed": "true" } : {}),
        })
        .children(...segmentSpans(paragraph, chapter.index, isHighlighted))
    })
    const withAction = (index: number, block: View.Input<M>) => {
      const paragraph = index === activeBlock ? list[index] : undefined
      const bar = paragraph === undefined ? undefined : actionBarOf(chapter, paragraph)
      return bar === undefined ? [block] : [block, bar]
    }
    const hasTitle = listRoles.includes("Title")
    const hasHeading = listRoles.includes("Heading")
    const firstBody = listRoles.findIndex((role) => role !== "Title" && role !== "Author")
    const prefixCount = firstBody === -1 ? blocks.length : firstBody
    const isFirst = chapter.index === 0
    return [
      isFirst && !hasTitle && h.h1.class(TITLE_CLASS).children(episode.title),
      isFirst && !hasTitle && episode.author && h.p.class("text-muted-foreground").children(episode.author),
      ...blocks.slice(0, prefixCount).flatMap((block, index) => withAction(index, block)),
      !hasHeading && episode.chapters.length > 1 && h.h2.class(HEADING_CLASS).children(chapter.title),
      ...blocks.slice(prefixCount).flatMap((block, offset) => withAction(prefixCount + offset, block)),
    ]
  }

  return h.div
    .class("grid grid-cols-1 items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_248px]")
    .children(
      readerLeftRail(h, {
        episode,
        origin: props.origin,
        activeChapter: props.chapter,
        onSelectChapter: actions.selectChapter,
      }),
      h.div.class("flex min-w-0 flex-col").children(
        readerToolbar(h, {
          isSearchOpen: model.isSearchOpen,
          searchQuery: model.searchQuery,
          searchIds: ids,
          activeSearchIndex: activeIndex,
          hasSelection: model.selection !== null,
          isSettingsOpen: model.isSettingsOpen,
          prefs: model.prefs,
          isSavingHighlight: props.isSavingHighlight === true,
          actions,
        }),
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
      ),
      readerRightRail(h, {
        episode,
        bookmarks: props.bookmarks ?? [],
        activeRules,
        onJumpBookmark: actions.jumpBookmark,
      }),
    )
}
