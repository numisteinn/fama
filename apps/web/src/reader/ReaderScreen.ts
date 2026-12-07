import { Bookmark, CreateBookmark, Episode, PronunciationRule, segmentIndexAt } from "@fama/contracts"
import { Command, Component, Subscription, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import { Effect, Option, Queue, Redacted, Schema, Stream } from "effect"
import { AudioPlayer } from "~/core/audio"
import { TimingQuery, publicMediaPath } from "~/core/queries"
import { chapterStartMs } from "~/core/timeline"
import {
  ReaderFont, ReaderPrefs, ReaderSize, ReaderTheme, loadReaderPrefs, normalizeReaderPrefs, saveReaderPrefs,
} from "~/reader/readerPrefs"
import { READER_TOOLBAR_ID, ReaderSearchInput, ReaderSearchToggle } from "~/reader/readerRails"
import { readHighlightSelection } from "~/reader/readerSelection"
import {
  Mark, currentMarkOf, firstSearchMarkId, isSameMark, readerView, segmentId, segmentStartsKey, segmentsForChapter, timingUrlsOf,
} from "~/reader/readerView"

export { Mark, isSameMark, segmentId }

export const MARK_SELECTOR = '#reader [aria-current="true"]'
const INTERACTIVE = "input, textarea, select, [contenteditable], button, a, [role=slider], [role^=menuitem], [role=menu]"
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"])
const SETTLE_MS = 150

const sightBottom = (): number => window.innerHeight - (document.querySelector("footer")?.offsetHeight ?? 0)
const sightTop = (): number => Math.max(0, document.getElementById(READER_TOOLBAR_ID)?.getBoundingClientRect().bottom ?? 0)

export const isInSight = (element: Element): boolean => {
  const rect = element.getBoundingClientRect()
  return rect.bottom > sightTop() && rect.top < sightBottom()
}

export const ReaderScreenProps = Schema.Struct({
  episode: Episode,
  origin: Schema.String,
  chapter: Schema.Number,
  offsetMs: Schema.Number,
  isPlaying: Schema.Boolean,
  bookmarks: Schema.optionalKey(Schema.Array(Bookmark)),
  isSavingHighlight: Schema.optionalKey(Schema.Boolean),
  pronunciationRules: Schema.optionalKey(Schema.Array(PronunciationRule)),
})
export type ReaderScreenProps = typeof ReaderScreenProps.Type

export const ReaderScreenModel = Schema.Struct({
  isFollowing: Schema.Boolean,
  maybeShownMark: Schema.Option(Mark),
  isSearchOpen: Schema.Boolean,
  searchQuery: Schema.String,
  activeSearchId: Schema.NullOr(Schema.String),
  isSettingsOpen: Schema.Boolean,
  prefs: ReaderPrefs,
  selection: Schema.NullOr(CreateBookmark),
  copiedSegmentId: Schema.NullOr(Schema.String),
})
export type ReaderScreenModel = typeof ReaderScreenModel.Type

export const ReaderScreenMessage = UiSchema.TaggedEnum({
  ClickedSegment: { chapter: Schema.Number, segment: Schema.Number },
  GotSelectionOnClick: { chapter: Schema.Number, segment: Schema.Number, isSelecting: Schema.Boolean },
  ClickedFollow: {},
  SettledScrollByHand: { isMarkInView: Schema.Boolean },
  TickedAudioTime: { offsetMs: Schema.Number, atMs: Schema.Number },
  RequestedScrollToMark: { mark: Mark, isInstant: Schema.Boolean },
  ToggledSearch: {},
  ChangedSearch: { query: Schema.String },
  ClearedSearch: {},
  PickedSearchMatch: { id: Schema.String, query: Schema.String },
  ToggledSettings: {},
  ChangedHighlightSelection: { selection: Schema.NullOr(CreateBookmark) },
  KeptHighlightSelection: {},
  ClickedSaveHighlight: {},
  ClickedChapter: { chapter: Schema.Number },
  ClickedBookmarkSegment: { input: CreateBookmark },
  ClickedCopySegment: { id: Schema.String, text: Schema.String },
  CopiedSegment: { id: Schema.String },
  ClickedJumpBookmark: { positionMs: Schema.Number },
  ChangedReaderPrefs: {
    changes: Schema.Struct({
      size: Schema.optional(ReaderSize),
      font: Schema.optional(ReaderFont),
      theme: Schema.optional(ReaderTheme),
      focusDim: Schema.optional(Schema.Boolean),
    }),
  },
})
export type ReaderScreenMessage = typeof ReaderScreenMessage.Type

export const ReaderScreenEvents = UiSchema.TaggedEnum({
  PlayFrom: { positionMs: Schema.Number },
  SaveHighlight: { input: CreateBookmark },
  UpdatedAudioTime: { offsetMs: Schema.Number, atMs: Schema.Number },
})
export type ReaderScreenEvents = typeof ReaderScreenEvents.Type

export const ReadSelection = Command.make(
  "reader/ReadSelection",
  { args: { chapter: Schema.Number, segment: Schema.Number } },
  ({ chapter, segment }) =>
    Effect.sync(() =>
      ReaderScreenMessage.GotSelectionOnClick({
        chapter,
        segment,
        isSelecting: !(window.getSelection()?.isCollapsed ?? true),
      }),
    ),
)

export const ScrollToMark = Command.make(
  "reader/ScrollToMark",
  { args: { id: Schema.String, isInstant: Schema.Boolean } },
  ({ id, isInstant }) =>
    Effect.sync(() => {
      const element = document.getElementById(id)
      if (element) {
        const ceiling = sightTop()
        const space = Math.max(0, sightBottom() - ceiling)
        const { top, bottom } = element.getBoundingClientRect()
        if (top < ceiling + space * 0.15 || bottom > ceiling + space * 0.7) {
          const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
          window.scrollTo({
            top: window.scrollY + top - ceiling - space * 0.3,
            behavior: isInstant || isReduced ? "instant" : "smooth",
          })
        }
      }
      return Component.noop
    }),
)

export const SaveReaderPrefs = Command.make(
  "reader/SaveReaderPrefs",
  { args: { prefs: ReaderPrefs } },
  ({ prefs }) => Effect.sync(() => {
    saveReaderPrefs(prefs)
    return Component.noop
  }),
)

/** The clipboard, typed as possibly missing: a hardened browser or a test host may not expose it. */
const clipboardOf = (): Clipboard | undefined => navigator.clipboard

export const CopySegmentQuote = Command.make(
  "reader/CopySegmentQuote",
  { args: { id: Schema.String, text: Schema.String } },
  ({ id, text }) =>
    Effect.promise(async () => {
      const clipboard = clipboardOf()
      if (clipboard !== undefined) await clipboard.writeText(text).catch(() => undefined)
    }).pipe(Effect.as(ReaderScreenMessage.CopiedSegment({ id }))),
)

export const ReaderScreenNoDeps = Html.component({
  name: "ReaderScreen",
  props: ReaderScreenProps,
  model: ReaderScreenModel,
  message: ReaderScreenMessage,
  events: ReaderScreenEvents,
  queries: {
    timings: {
      queryMany: TimingQuery,
      args: ({ props }) =>
        timingUrlsOf(props.episode).map((rawUrl) => ({
          origin: props.origin,
          path: publicMediaPath(rawUrl),
          url: Redacted.make(rawUrl),
        })),
    },
  },
}).make({
  init: () => ({
    isFollowing: true,
    maybeShownMark: Option.none(),
    isSearchOpen: false,
    searchQuery: "",
    activeSearchId: null,
    isSettingsOpen: false,
    prefs: loadReaderPrefs(),
    selection: null,
    copiedSegmentId: null,
  }),
  update: {
    ClickedSegment: ($, { chapter, segment }) =>
      $.run(ReadSelection.make({ chapter, segment })),
    GotSelectionOnClick: ($, { chapter, segment, isSelecting }) => {
      if (isSelecting) return $.model
      const seg = segmentsForChapter($.props.episode, chapter, $.queries.timings)?.[segment]
      if (!seg) return $.model
      const mark = { chapter, segment }
      return $.evolve({ isFollowing: true, maybeShownMark: Option.some(mark) }).emit(
        ReaderScreenEvents.PlayFrom({
          positionMs: chapterStartMs($.props.episode.chapters, chapter) + seg.startMs,
        }),
      )
    },
    ClickedFollow: ($) => {
      const maybeMark = currentMarkOf($.props, $.queries.timings)
      if (Option.isNone(maybeMark)) {
        return $.evolve({ isFollowing: true, maybeShownMark: Option.none() })
      }
      const mark = maybeMark.value
      return $.evolve({ isFollowing: true, maybeShownMark: Option.some(mark) }).run(
        ScrollToMark.make({ id: segmentId(mark), isInstant: true }),
      )
    },
    SettledScrollByHand: ($, { isMarkInView }) =>
      $.evolve({
        isFollowing: isMarkInView,
        maybeShownMark: isMarkInView ? currentMarkOf($.props, $.queries.timings) : Option.none(),
      }),
    TickedAudioTime: ($, { offsetMs, atMs }) =>
      $.emit(ReaderScreenEvents.UpdatedAudioTime({ offsetMs, atMs })),
    RequestedScrollToMark: ($, { mark, isInstant }) =>
      $.evolve({ maybeShownMark: Option.some(mark) }).run(
        ScrollToMark.make({ id: segmentId(mark), isInstant }),
      ),
    ToggledSearch: ($) => {
      if ($.model.isSearchOpen) {
        return $.evolve({ isSearchOpen: false, searchQuery: "", activeSearchId: null })
          .run(HtmlCommand.focus(ReaderSearchToggle, () => Component.noop))
      }
      return $.evolve({ isSearchOpen: true }).run(HtmlCommand.focus(ReaderSearchInput, () => Component.noop))
    },
    ChangedSearch: ($, { query }) => $.model.searchQuery === query
      ? $.model
      : $.evolve({ searchQuery: query, activeSearchId: null }),
    ClearedSearch: ($) => $.evolve({ searchQuery: "", activeSearchId: null })
      .run(HtmlCommand.focus(ReaderSearchInput, () => Component.noop)),
    PickedSearchMatch: ($, { id, query }) => query !== $.model.searchQuery
      ? $.model
      : $.evolve({ activeSearchId: id, isFollowing: false, maybeShownMark: Option.none() })
        .run(ScrollToMark.make({ id, isInstant: true })),
    ToggledSettings: ($) => $.evolve({ isSettingsOpen: !$.model.isSettingsOpen }),
    ChangedHighlightSelection: ($, { selection }) => $.evolve({ selection }),
    KeptHighlightSelection: ($) => $.model,
    ClickedSaveHighlight: ($) =>
      $.model.selection === null || $.props.isSavingHighlight === true
        ? $.model
        : $.emit(ReaderScreenEvents.SaveHighlight({ input: $.model.selection })),
    ClickedChapter: ($, { chapter }) =>
      $.evolve({ isFollowing: true, copiedSegmentId: null }).emit(
        ReaderScreenEvents.PlayFrom({ positionMs: chapterStartMs($.props.episode.chapters, chapter) }),
      ),
    ClickedJumpBookmark: ($, { positionMs }) =>
      $.evolve({ isFollowing: true, copiedSegmentId: null }).emit(ReaderScreenEvents.PlayFrom({ positionMs })),
    ClickedBookmarkSegment: ($, { input }) =>
      $.props.isSavingHighlight === true ? $.model : $.emit(ReaderScreenEvents.SaveHighlight({ input })),
    ClickedCopySegment: ($, { id, text }) => $.run(CopySegmentQuote.make({ id, text })),
    CopiedSegment: ($, { id }) => $.evolve({ copiedSegmentId: id }),
    ChangedReaderPrefs: ($, { changes }) => {
      const current = $.model.prefs
      const focusDim = changes.focusDim ?? current.focusDim
      const prefs = normalizeReaderPrefs({
        size: changes.size ?? current.size,
        font: changes.font ?? current.font,
        theme: changes.theme ?? current.theme,
        ...(focusDim === undefined ? {} : { focusDim }),
      })
      return $.evolve({ prefs }).run(SaveReaderPrefs.make({ prefs }))
    },
  },
  subscriptions: ({ model, props, queries }) => {
    const maybeMark = currentMarkOf(props, queries.timings)
    const shouldScroll =
      model.isFollowing &&
      Option.isSome(maybeMark) &&
      !Option.exists(model.maybeShownMark, (shown) => isSameMark(shown, maybeMark.value))
    const startsKey = props.isPlaying ? segmentStartsKey(props, queries.timings) : ""
    const firstSearchId = model.isSearchOpen && model.activeSearchId === null && model.searchQuery.trim().length > 0
      ? firstSearchMarkId(props.episode, queries.timings, model.searchQuery)
      : undefined

    return [
      typeof document !== "undefined" && Subscription.make(
        "highlight-selection",
        Stream.fromEventListener(document, "selectionchange").pipe(
          Stream.map(() => ReaderScreenMessage.ChangedHighlightSelection({
            selection: readHighlightSelection(document.getSelection()),
          })),
        ),
      ),
      firstSearchId !== undefined &&
        Subscription.make("first-search-match", [firstSearchId, model.searchQuery], ([id, query]) =>
          Stream.make(ReaderScreenMessage.PickedSearchMatch({ id, query })),
        ),
      shouldScroll &&
        Option.isSome(maybeMark) &&
        Subscription.make(
          "scroll-to-mark",
          [maybeMark.value.chapter, maybeMark.value.segment, Option.isNone(model.maybeShownMark)],
          ([chapter, segment, isInstant]) =>
            Stream.make(
              ReaderScreenMessage.RequestedScrollToMark({
                mark: { chapter, segment },
                isInstant,
              }),
            ),
        ),
      startsKey.length > 0 &&
        Subscription.make("read-along", startsKey, (key) =>
          Stream.unwrap(
            Effect.gen(function* () {
              const audio = yield* AudioPlayer
              const segments = key.split(",").map((raw) => ({ startMs: Number(raw) }))
              return Stream.callback<ReaderScreenMessage>((queue) =>
                Effect.acquireRelease(
                  Effect.sync(() => {
                    let shown: number | null | undefined
                    let frame = 0
                    const read = () => {
                      const offsetMs = audio.currentTime * 1000
                      const index = segmentIndexAt(segments, offsetMs)
                      if (index !== shown) {
                        shown = index
                        Queue.offerUnsafe(
                          queue,
                          ReaderScreenMessage.TickedAudioTime({ offsetMs, atMs: Date.now() }),
                        )
                      }
                      frame = requestAnimationFrame(read)
                    }
                    frame = requestAnimationFrame(read)
                    return () => cancelAnimationFrame(frame)
                  }),
                  (stop) => Effect.sync(stop),
                ).pipe(Effect.flatMap(() => Effect.never)),
              )
            }),
          ),
        ),
      Subscription.make(
        "scroll-by-hand",
        Stream.callback<ReaderScreenMessage>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              let isByHand = false
              let timer: ReturnType<typeof setTimeout> | undefined
              const byHand = () => {
                isByHand = true
              }
              const onKey = (event: KeyboardEvent) => {
                const target = event.target instanceof Element ? event.target : null
                if (SCROLL_KEYS.has(event.key) && !target?.closest(INTERACTIVE)) byHand()
              }
              const onPointer = (event: PointerEvent) => {
                if (event.target === document.documentElement) byHand()
              }
              let suspended = false
              const onScroll = () => {
                if (!isByHand) return
                const current = document.querySelector(MARK_SELECTOR)
                if (!suspended && (!current || !isInSight(current))) {
                  suspended = true
                  Queue.offerUnsafe(queue, ReaderScreenMessage.SettledScrollByHand({ isMarkInView: false }))
                }
                clearTimeout(timer)
                timer = setTimeout(() => {
                  suspended = false
                  isByHand = false
                  const mark = document.querySelector(MARK_SELECTOR)
                  Queue.offerUnsafe(
                    queue,
                    ReaderScreenMessage.SettledScrollByHand({ isMarkInView: mark !== null && isInSight(mark) }),
                  )
                }, SETTLE_MS)
              }
              const listeners = [
                ["wheel", byHand],
                ["touchmove", byHand],
                ["keydown", onKey],
                ["pointerdown", onPointer],
                ["scroll", onScroll],
              ] as const
              for (const [type, listener] of listeners) {
                window.addEventListener(type, listener as EventListener, { passive: true })
              }
              return () => {
                clearTimeout(timer)
                for (const [type, listener] of listeners) {
                  window.removeEventListener(type, listener as EventListener)
                }
              }
            }),
            (stop) => Effect.sync(stop),
          ).pipe(Effect.flatMap(() => Effect.never)),
        ),
      ),
    ]
  },
  view: (h, model) =>
    readerView(h, h.props, h.queries.timings, model, {
      clickedSegment: ReaderScreenMessage.ClickedSegment,
      keyboardSegment: (mark) => ReaderScreenMessage.GotSelectionOnClick({ ...mark, isSelecting: false }),
      clickedFollow: ReaderScreenMessage.ClickedFollow,
      toggledSearch: ReaderScreenMessage.ToggledSearch,
      changedSearch: (query) => ReaderScreenMessage.ChangedSearch({ query }),
      clearedSearch: ReaderScreenMessage.ClearedSearch,
      pickedSearchMatch: (id) => ReaderScreenMessage.PickedSearchMatch({ id, query: model.searchQuery }),
      toggledSettings: ReaderScreenMessage.ToggledSettings,
      keepHighlightSelection: ReaderScreenMessage.KeptHighlightSelection,
      saveHighlight: ReaderScreenMessage.ClickedSaveHighlight,
      selectChapter: (chapter) => ReaderScreenMessage.ClickedChapter({ chapter }),
      bookmarkSegment: (input) => ReaderScreenMessage.ClickedBookmarkSegment({ input }),
      copySegment: ({ id, text }) => ReaderScreenMessage.ClickedCopySegment({ id, text }),
      jumpBookmark: (positionMs) => ReaderScreenMessage.ClickedJumpBookmark({ positionMs }),
      changedPrefs: (changes) => ReaderScreenMessage.ChangedReaderPrefs({ changes }),
    }),
})

export const ReaderScreen = ReaderScreenNoDeps.pipe(Component.provide(TimingQuery.layer))
