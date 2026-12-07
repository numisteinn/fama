import type { Bookmark, Chapter, Episode, PronunciationRule } from "@fama/contracts"
import type { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { inPlaybackOrder } from "~/core/bookmarks"
import { type PronunciationSpan, matchPronunciations } from "~/core/pronunciationMatch"
import { chapterStartMs } from "~/core/timeline"
import { formatClock } from "~/lib/format"
import { type ReaderPrefs, isFocusDim } from "~/reader/readerPrefs"
import { type MatchRange, nextMatchIndex, prevMatchIndex, searchMarkId } from "~/reader/readerSearch"
import { bookmark } from "~/ui/bookmarkIcons"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"

export const ReaderSearchInput = Html.ref("ReaderSearch", "input")
export const ReaderSearchToggle = Html.ref("ReaderSearchToggle", "button")
export const READER_TOOLBAR_ID = "reader-toolbar"

/** The segment identity a rendered paragraph and its action bar share. */
export interface SegmentMark {
  readonly chapter: number
  readonly segment: number
}

// ---------------------------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------------------------
export interface ToolbarActions<M> {
  readonly toggledSearch: () => M
  readonly changedSearch: (query: string) => M
  readonly clearedSearch: () => M
  readonly pickedSearchMatch: (id: string) => M
  readonly toggledSettings: () => M
  readonly changedPrefs: (changes: Partial<ReaderPrefs>) => M
  readonly keepHighlightSelection: () => M
  readonly saveHighlight: () => M
}

export interface ReaderToolbarInput<M> {
  readonly isSearchOpen: boolean
  readonly searchQuery: string
  readonly searchIds: ReadonlyArray<string>
  readonly activeSearchIndex: number
  readonly hasSelection: boolean
  readonly isSettingsOpen: boolean
  readonly prefs: ReaderPrefs
  readonly isSavingHighlight: boolean
  readonly actions: ToolbarActions<M>
}

const sizeOptions: ReadonlyArray<readonly [ReaderPrefs["size"], string]> = [["sm", "S"], ["md", "M"], ["lg", "L"], ["xl", "XL"]]
const fontOptions: ReadonlyArray<readonly [ReaderPrefs["font"], string]> = [["sans", "Sans"], ["serif", "Serif"]]
const themeOptions: ReadonlyArray<readonly [ReaderPrefs["theme"], string]> = [["system", "System"], ["paper", "Paper"], ["sepia", "Sepia"], ["dark", "Dark"]]
const focusOptions: ReadonlyArray<readonly ["off" | "on", string]> = [["off", "Off"], ["on", "Dim"]]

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

const readerSettings = <M>(h: Html.H<M>, prefs: ReaderPrefs, changed: ToolbarActions<M>["changedPrefs"]) =>
  h.div.id("reader-settings")
    .class("absolute right-0 top-full z-10 mt-1.5 grid w-[min(100%,21rem)] gap-2 rounded-xl border border-border bg-popover p-3 shadow-lg")
    .children(
    settingsRow(h, "Font size", sizeOptions, prefs.size, (size) => changed({ size })),
    settingsRow(h, "Typeface", fontOptions, prefs.font, (font) => changed({ font })),
    settingsRow(h, "Theme", themeOptions, prefs.theme, (theme) => changed({ theme })),
    settingsRow(h, "Focus", focusOptions, isFocusDim(prefs) ? "on" : "off", (value) => changed({ focusDim: value === "on" })),
  )

const searchField = <M>(
  h: Html.H<M>, query: string, ids: ReadonlyArray<string>, activeIndex: number, actions: ToolbarActions<M>,
) => {
  const previous = ids[prevMatchIndex(activeIndex, ids.length)]
  const next = ids[nextMatchIndex(activeIndex, ids.length)]
  const pick = (id: string | undefined) => (id === undefined ? undefined : actions.pickedSearchMatch(id))
  return h.div.id("reader-search").class("flex min-w-0 flex-1 items-center gap-1").children(
    h.div.class("relative flex min-w-0 flex-1 items-center").children(
      h.input.ref(ReaderSearchInput)
        .attrs({ type: "search", "aria-label": "Search transcript", placeholder: "Search transcript" })
        .value(query)
        .class(cx("h-9 w-full min-w-0 rounded-lg border border-input bg-background pl-2.5 text-base focus:border-ring sm:text-sm [&::-webkit-search-cancel-button]:hidden", query.length > 0 ? "pr-9" : "pr-2.5"))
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
}).children(h.el("circle").attrs({ cx: "11", cy: "11", r: "7" }), h.el("path").attr("d", "m20 20-4-4"))

export const readerToolbar = <M>(h: Html.H<M>, input: ReaderToolbarInput<M>) => {
  const { actions, prefs } = input
  return h.div.id(READER_TOOLBAR_ID).class("sticky top-0 z-20 flex min-w-0 items-center gap-1 border-b border-border bg-background py-1.5")
    .children(
      h.button.ref(ReaderSearchToggle)
        .attrs({
          type: "button", "aria-label": "Search transcript", title: "Search transcript",
          "aria-expanded": String(input.isSearchOpen), "aria-controls": "reader-search",
        })
        .class(buttonClass({ size: "icon" }, "aria-expanded:bg-accent aria-expanded:text-foreground"))
        .on("click", actions.toggledSearch()).children(searchIcon(h)),
      input.isSearchOpen && searchField(h, input.searchQuery, input.searchIds, input.activeSearchIndex, actions),
      input.hasSelection && h.button
        .attrs({ type: "button", "aria-label": "Save highlight", title: "Save highlight" })
        .class(buttonClass({ size: input.isSearchOpen ? "icon" : "sm", variant: "outline" }, "shrink-0"))
        .disabled(input.isSavingHighlight)
        .on("pointerdown", actions.keepHighlightSelection(), { preventDefault: true })
        .on("click", actions.saveHighlight())
        .children(input.isSearchOpen ? bookmark(h) : "Save highlight"),
      h.button.attrs({
        type: "button", "aria-label": "Focus dim", title: "Focus dim",
        "aria-pressed": String(isFocusDim(prefs)), "aria-controls": "reader",
      })
        .class(buttonClass({ size: "icon" }, "ml-auto aria-pressed:bg-accent aria-pressed:text-foreground"))
        .on("click", actions.changedPrefs({ focusDim: !isFocusDim(prefs) })).children(Icon.moon(h)),
      h.button.attrs({
        type: "button", "aria-label": "Reading settings", title: "Reading settings",
        "aria-expanded": String(input.isSettingsOpen), "aria-controls": "reader-settings",
      })
        .class(buttonClass({ size: "icon" }, "aria-expanded:bg-accent aria-expanded:text-foreground"))
        .on("click", actions.toggledSettings()).children("Aa"),
      input.isSettingsOpen && readerSettings(h, prefs, actions.changedPrefs),
    )
}

// ---------------------------------------------------------------------------------------------
// Segments
// ---------------------------------------------------------------------------------------------

export interface SegmentChildrenInput {
  readonly text: string
  readonly mark: SegmentMark
  readonly searchRanges: ReadonlyArray<MatchRange> | undefined
  readonly activeSearchId: string | undefined
  readonly episodeLanguage: string | null
  readonly pronunciationRules: ReadonlyArray<PronunciationRule> | undefined
}

const searchChildren = <M>(
  h: Html.H<M>, text: string, mark: SegmentMark, ranges: ReadonlyArray<MatchRange>, activeId: string | undefined,
) => {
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

interface LocatedSpan {
  readonly start: number
  readonly end: number
  readonly rule: PronunciationRule | null
}

interface Piece {
  readonly start: number
  readonly end: number
  readonly rule: PronunciationRule | null
  readonly searchStart: number | null
}

const locatedSpans = (spans: ReadonlyArray<PronunciationSpan>): ReadonlyArray<LocatedSpan> => {
  let offset = 0
  return spans.map((span) => {
    const start = offset
    offset += span.text.length
    return { start, end: offset, rule: span._tag === "Match" ? span.rule : null }
  })
}

const clamp = (value: number, max: number): number => Math.min(Math.max(0, value), max)

const piecesOf = (length: number, spans: ReadonlyArray<LocatedSpan>, ranges: ReadonlyArray<MatchRange>) => {
  const bounds = new Set<number>([0, length])
  for (const span of spans) { bounds.add(span.start); bounds.add(span.end) }
  for (const range of ranges) { bounds.add(clamp(range.start, length)); bounds.add(clamp(range.end, length)) }
  const sorted = [...bounds].toSorted((a, b) => a - b)
  const pieces: Array<Piece> = []
  for (let index = 0; index + 1 < sorted.length; index++) {
    const start = sorted[index] ?? 0
    const end = sorted[index + 1] ?? start
    if (end <= start) continue
    const span = spans.find((item) => item.start <= start && start < item.end)
    const range = ranges.find((item) => item.start <= start && start < item.end)
    const rule = span?.rule ?? null
    const searchStart = range?.start ?? null
    const previous = pieces[pieces.length - 1]
    if (previous !== undefined && previous.rule === rule && previous.searchStart === searchStart) {
      pieces[pieces.length - 1] = { ...previous, end }
      continue
    }
    pieces.push({ start, end, rule, searchStart })
  }
  return pieces
}

const renderPieces = <M>(
  h: Html.H<M>, text: string, pieces: ReadonlyArray<Piece>, mark: SegmentMark, activeId: string | undefined,
) => {
  const runs: Array<{ rule: PronunciationRule | null; pieces: Array<Piece> }> = []
  for (const piece of pieces) {
    const last = runs[runs.length - 1]
    if (last !== undefined && last.rule === piece.rule) last.pieces.push(piece)
    else runs.push({ rule: piece.rule, pieces: [piece] })
  }
  const seen = new Set<number>()
  return runs.map((run) => {
    const inner: Array<View.Input<M>> = []
    for (const piece of run.pieces) {
      const slice = text.slice(piece.start, piece.end)
      if (piece.searchStart === null) {
        inner.push(slice)
        continue
      }
      const id = searchMarkId(mark.chapter, mark.segment, piece.searchStart)
      const isFirst = !seen.has(piece.searchStart)
      seen.add(piece.searchStart)
      inner.push(h.mark
        .attrs({ ...(isFirst ? { id } : {}), "data-active": String(id === activeId) })
        .children(slice))
    }
    const rule = run.rule
    return rule === null ? inner : [
      h.span
        .attrs({
          "data-pronunciation-term": rule.term,
          title: rule.language !== null
            ? `Pronunciation (${rule.language}): ${rule.term} → ${rule.spoken}`
            : `Pronunciation: ${rule.term} → ${rule.spoken}`,
        })
        .class("cursor-help underline decoration-dotted decoration-[light-dark(#935841,#EABB9F)] underline-offset-4")
        .children(...inner),
    ]
  })
}

/** A Segment's children: plain text, or search marks, or dotted pronunciation spans with search marks overlaid. */
export const renderSegmentChildren = <M>(h: Html.H<M>, input: SegmentChildrenInput): ReadonlyArray<View.Input<M>> => {
  const ranges = input.searchRanges
  const rules = input.pronunciationRules
  if (rules === undefined || rules.length === 0) {
    return ranges === undefined ? [input.text] : searchChildren(h, input.text, input.mark, ranges, input.activeSearchId)
  }
  const spans = matchPronunciations(input.text, input.episodeLanguage, rules)
  const pieces = piecesOf(input.text.length, locatedSpans(spans), ranges ?? [])
  return renderPieces(h, input.text, pieces, input.mark, input.activeSearchId).flat()
}

export interface SegmentActionBarInput<M> {
  readonly mark: SegmentMark
  readonly segmentText: string
  readonly isSavingHighlight: boolean
  readonly isCopied: boolean
  readonly onBookmark: M
  readonly onCopy: M
}

/** The compact actions for the active segment, a sibling right after its paragraph or heading. */
export const segmentActionBar = <M>(h: Html.H<M>, input: SegmentActionBarInput<M>) =>
  h.div
    .attrs({ "data-segment-actions": "", "data-segment": `${input.mark.chapter}-${input.mark.segment}` })
    .class("mb-[1.1em] flex flex-wrap items-center gap-1 text-[13px]")
    .children(
      h.button.attrs({ type: "button", "aria-label": "Bookmark" })
        .class(buttonClass({ size: "sm", variant: "outline" }, "gap-1.5 bg-surface"))
        .disabled(input.isSavingHighlight)
        .on("click", input.onBookmark)
        .children(bookmark(h), "Bookmark"),
      h.button.attrs({ type: "button", "aria-label": input.isCopied ? "Copied" : "Copy quote" })
        .class(buttonClass({ size: "sm", variant: "ghost" }, "gap-1.5"))
        .on("click", input.onCopy)
        .children(Icon.copy(h), input.isCopied ? "Copied" : "Copy quote"),
    )

// ---------------------------------------------------------------------------------------------
// Rails
// ---------------------------------------------------------------------------------------------

export const transcriptUrlOf = (episode: Episode): string | null => {
  if (episode.job._tag !== "Ready") return null
  if (episode.chapters.length === 0) return null
  if (!episode.chapters.every((chapter) => chapter.timingUrl !== null)) return null
  const bookUrl = episode.bookUrl
  if (bookUrl !== null && /\/book\.m4b(?:\?.*)?$/.test(bookUrl)) return bookUrl.replace(/\/book\.m4b(?:\?.*)?$/, "/transcript.vtt")
  const first = episode.chapters[0]?.timingUrl ?? null
  const match = first === null ? null : /^(\/media\/[^/]+\/episodes\/[^/]+)\//.exec(first)
  const base = match?.[1]
  return base === undefined ? null : `${base}/transcript.vtt`
}

const chapterCountLabel = (episode: Episode): string =>
  episode.chapters.length === 1 ? "1 chapter" : `${episode.chapters.length} chapters`

const chapterButton = <M>(
  h: Html.H<M>, chapter: Chapter, isActive: boolean, onSelectChapter: (chapter: number) => M,
) => {
  const label = String(chapter.index + 1).padStart(2, "0")
  return h.button.key(String(chapter.index))
    .attrs({ type: "button", "aria-label": `Chapter ${label}: ${chapter.title}`, ...(isActive ? { "data-active": "true" } : {}) })
    .class(cx(
      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors",
      isActive ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
    ))
    .on("click", onSelectChapter(chapter.index))
    .children(
      h.span.class("w-5 shrink-0 text-xs tabular-nums text-muted-foreground").children(label),
      h.span.class("min-w-0 flex-1 truncate").children(chapter.title),
      h.span.class("shrink-0 text-xs tabular-nums text-muted-foreground").children(formatClock(chapter.durationMs)),
    )
}

const downloadLink = <M>(h: Html.H<M>, href: string, fileName: string, label: string) =>
  h.a.attrs({ href, download: fileName }).class(buttonClass({ size: "sm", variant: "ghost" }, "justify-start")).children(label)

export interface LeftRailInput<M> {
  readonly episode: Episode
  readonly origin: string
  readonly activeChapter: number
  readonly onSelectChapter: (chapter: number) => M
}

export const readerLeftRail = <M>(h: Html.H<M>, input: LeftRailInput<M>) => {
  const { episode, origin } = input
  const transcriptUrl = transcriptUrlOf(episode)
  return h.aside
    .class("hidden lg:flex lg:sticky lg:top-14 flex-col gap-3 self-start rounded-2xl border border-border bg-surface p-3.5")
    .children(
      h.div.class("flex items-center gap-3").children(
        episode.coverUrl !== null && h.img
          .attrs({ src: origin + episode.coverUrl, alt: "" })
          .class("h-[74px] w-[52px] shrink-0 rounded-md object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"),
        h.div.class("min-w-0").children(
          h.div.class("text-[13.5px] font-semibold leading-tight text-foreground").children(episode.title),
          h.div.class("mt-1 text-xs text-muted-foreground").children(
            episode.author === null ? chapterCountLabel(episode) : `${episode.author} · ${chapterCountLabel(episode)}`,
          ),
        ),
      ),
      h.div.class("mt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground").children("Chapters"),
      h.div.class("flex max-h-[26rem] flex-col gap-1 overflow-y-auto overscroll-contain").children(
        ...episode.chapters.map((chapter) => chapterButton(h, chapter, chapter.index === input.activeChapter, input.onSelectChapter)),
      ),
      (episode.bookUrl !== null || transcriptUrl !== null) && h.div.class("flex flex-col gap-1.5 border-t border-border pt-3").children(
        episode.bookUrl !== null && downloadLink(h, origin + episode.bookUrl, `${episode.title}.m4b`, "Download Book (.m4b)"),
        transcriptUrl !== null && downloadLink(h, origin + transcriptUrl, `${episode.title}.vtt`, "WebVTT Transcript"),
      ),
    )
}

const bookmarkRow = <M>(
  h: Html.H<M>, episode: Episode, item: Bookmark, onJumpBookmark: (positionMs: number) => M,
) => {
  const positionMs = chapterStartMs(episode.chapters, item.chapterIndex) + item.offsetMs
  const time = formatClock(positionMs)
  return h.li.key(item.id).class("rounded-lg border border-border/60 p-2").children(
    h.button.attrs({ type: "button", "aria-label": `Jump to ${time}` })
      .class(buttonClass({ size: "sm", variant: "outline" }, "tabular-nums"))
      .on("click", onJumpBookmark(positionMs))
      .children(time),
    item.quote.length > 0 && h.blockquote
      .class("mt-1.5 border-l-2 border-border pl-2 text-[12.5px] leading-snug wrap-break-word text-foreground/85")
      .children(item.quote),
    item.note !== null && item.note.length > 0 && h.p.class("mt-1 text-[12px] text-muted-foreground").children(item.note),
  )
}

export interface RightRailInput<M> {
  readonly episode: Episode
  readonly bookmarks: ReadonlyArray<Bookmark>
  readonly activeRules: ReadonlyArray<PronunciationRule>
  readonly onJumpBookmark: (positionMs: number) => M
}

export const readerRightRail = <M>(h: Html.H<M>, input: RightRailInput<M>) => {
  const ordered = inPlaybackOrder(input.bookmarks)
  return h.aside
    .class("hidden xl:flex xl:sticky xl:top-14 flex-col gap-3 self-start rounded-2xl border border-border bg-surface p-3.5")
    .children(
      h.div.class("flex items-center justify-between gap-2").children(
        h.div.class("text-xs font-medium uppercase tracking-wide text-muted-foreground").children("Episode Bookmarks"),
        h.span.class("text-[11px] tabular-nums text-muted-foreground").children(`${ordered.length} saved`),
      ),
      ordered.length === 0
        ? h.p.class("text-xs leading-relaxed text-muted-foreground").children("No Bookmarks yet.")
        : h.ol.class("flex flex-col gap-2").children(
          ...ordered.map((item) => bookmarkRow(h, input.episode, item, input.onJumpBookmark)),
        ),
      input.activeRules.length > 0 && h.div.class("border-t border-border pt-3").children(
        h.div.class("mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground")
          .children("Pronunciation rules active"),
        h.div.class("flex flex-wrap gap-1.5").children(...input.activeRules.map((rule) =>
          h.span.key(rule.id)
            .class("rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground")
            .children(`${rule.term} → ${rule.spoken}`))),
        h.p.class("mt-2 text-[11.5px] leading-relaxed text-muted-foreground").children(
          "Dotted terms use your Pronunciation Dictionary for speech while keeping the original text in Read-Along.",
        ),
      ),
    )
}
