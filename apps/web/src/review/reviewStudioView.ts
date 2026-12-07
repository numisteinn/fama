import type { Document } from "@fama/contracts"
import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Button, Checkbox } from "@effect/ui-kit"
import { Option } from "effect"
import type { FamaApi } from "~/core/services"
import { languageName } from "~/core/voices"
import { type ReviewChapter, startButtonLabel } from "~/review/model"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"

/** The draft the Review editor holds, read by the studio view. */
export interface ReviewStudioModel {
  readonly loaded: Document
  readonly title: string
  readonly chapters: ReadonlyArray<ReviewChapter>
  readonly maybeExpandedIndex: Option.Option<number>
  readonly repeatedLines: ReadonlyArray<string>
}

/** Everything the studio draws, plus the messages its controls dispatch. */
export interface ReviewStudioParams<M> {
  readonly model: ReviewStudioModel
  /** The rendered `VoiceSamples` element, which needs `FamaApi`: the studio never imports it. */
  readonly voicePanel: View.Input<M, FamaApi>
  readonly speed: number
  readonly isSaving: boolean
  readonly isStarting: boolean
  readonly isDirty: boolean
  readonly isSaved: boolean
  readonly maybeError: Option.Option<string>
  readonly onBack: M
  readonly onSave: M
  readonly onStart: M
  readonly onToggleChapter: (index: number, kept: boolean) => M
  readonly onTogglePanel: (index: number, open: boolean) => M
  readonly onUpdateTitle: (value: string) => M
  readonly onUpdateChapterTitle: (index: number, value: string) => M
  readonly onUpdateChapterText: (index: number, value: string) => M
  readonly onRemoveRepeatedLine: (line: string) => M
}

/** Words an English Voice reads in a minute, before the speed multiplier. */
const WORDS_PER_MINUTE = 150

const wordCount = (text: string): number => text.split(/\s+/).filter((word) => word.length > 0).length

const keptCount = (chapters: ReadonlyArray<ReviewChapter>): number =>
  chapters.reduce((count, chapter) => (chapter.isKept ? count + 1 : count), 0)

const keptWords = (chapters: ReadonlyArray<ReviewChapter>): number =>
  chapters.reduce((total, chapter) => (chapter.isKept ? total + wordCount(chapter.text) : total), 0)

const estimatedMinutes = (words: number, speed: number): number =>
  words === 0 ? 0 : Math.max(1, Math.round(words / (WORDS_PER_MINUTE * speed)))

const isBusy = <M>(params: ReviewStudioParams<M>): boolean => params.isSaving || params.isStarting

/** The 3-column Review Studio: chapter rail, document editor, and voice rail. */
export const reviewStudioView = <M>(h: Html.H<M>, params: ReviewStudioParams<M>): View.Content<M, FamaApi> => {
  const kept = keptCount(params.model.chapters)
  const total = params.model.chapters.length
  return h.section.class("mt-2 flex flex-col gap-4").children(
    topBar(h, params, kept, total),
    errorAlert(h, params.maybeError),
    repeatedLineStrip(h, params),
    h.div
      .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)_280px]")
      .children(chapterRail(h, params, kept, total), documentColumn(h, params), statsRail(h, params, kept, total)),
  )
}

const topBar = <M>(h: Html.H<M>, params: ReviewStudioParams<M>, kept: number, total: number) => {
  const saveLabel = params.isSaving ? "Saving…" : params.isSaved ? "Saved" : "Save"
  return h.div.class("flex flex-wrap items-center justify-between gap-3").children(
    h.div.class("flex min-w-0 items-center gap-3").children(
      Button(h, { onPress: params.onBack })
        .class(buttonClass({ size: "sm" }, "-ml-2"))
        .children(Icon.arrowLeft(h), "Back"),
      h.h1.class("truncate text-2xl font-semibold leading-tight tracking-tight").children("Review Studio"),
      h.span
        .class(
          "shrink-0 rounded-full border border-border px-2 py-0.5 font-mono text-[11.5px] text-muted-foreground tabular-nums",
        )
        .children(`${kept} of ${total} kept`),
    ),
    h.div.class("flex items-center gap-2").children(
      Button(h, { props: { disabled: !params.isDirty || isBusy(params) }, onPress: params.onSave })
        .class(buttonClass({ variant: "outline", size: "sm" }))
        .children(saveLabel),
      Button(h, { props: { disabled: kept === 0 || isBusy(params) }, onPress: params.onStart })
        .class(buttonClass({ variant: "primary", size: "sm" }, "tabular-nums"))
        .children(params.isStarting && Icon.loaderCircle(h, "animate-spin"), startButtonLabel(kept, total, params.isStarting)),
    ),
  )
}

const errorAlert = <M>(h: Html.H<M>, maybeError: Option.Option<string>): View.Input<M, FamaApi> =>
  Option.match(maybeError, {
    onNone: () => null,
    onSome: (message) => h.p.attr("role", "alert").class("text-[13px] text-destructive").children(message),
  })

const repeatedLineStrip = <M>(h: Html.H<M>, params: ReviewStudioParams<M>): View.Input<M, FamaApi> =>
  params.model.repeatedLines.length > 0 &&
  h.div.class("flex flex-wrap items-center gap-2").children(
    ...params.model.repeatedLines.map((line) =>
      Button(h, { props: { disabled: isBusy(params) }, onPress: params.onRemoveRepeatedLine(line) })
        .key(line)
        .attrs({ "aria-label": `Remove "${line}"`, title: `Remove "${line}"` })
        .class(buttonClass({ variant: "outline", size: "sm" }, "max-w-full"))
        .children(Icon.x(h, "size-3.5"), h.span.class("truncate").children(`Remove "${line}"`)),
    ),
  )

const chapterRail = <M>(h: Html.H<M>, params: ReviewStudioParams<M>, kept: number, total: number) =>
  h.div.class("flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3").children(
    h.div.class("flex items-baseline justify-between gap-2 px-1").children(
      h.h2.class("text-sm font-medium text-foreground").children("Chapters"),
      h.span.class("font-mono text-[11.5px] text-muted-foreground tabular-nums").children(`${kept} / ${total} kept`),
    ),
    h.div.class("flex max-h-[34rem] flex-col gap-1 overflow-y-auto overscroll-contain").children(
      ...params.model.chapters.map((chapter) => chapterRow(h, params, chapter)),
    ),
  )

const chapterRow = <M>(h: Html.H<M>, params: ReviewStudioParams<M>, chapter: ReviewChapter) => {
  const isExpanded = Option.contains(params.model.maybeExpandedIndex, chapter.index)
  return h.div
    .key(String(chapter.index))
    .class(
      cx(
        "flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors",
        isExpanded ? "border-ring bg-accent/50" : "border-transparent",
        !chapter.isKept && "opacity-50",
      ),
    )
    .children(
      keepCheckbox(h, params, chapter),
      h.button
        .attr("type", "button")
        .attr("aria-label", `${chapter.index + 1} ${chapter.title}`)
        .attr("aria-expanded", String(isExpanded))
        .on("click", params.onTogglePanel(chapter.index, !isExpanded))
        .class(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )
        .children(
          h.span
            .class("w-5 shrink-0 text-right font-mono text-[11.5px] text-muted-foreground tabular-nums")
            .children(String(chapter.index + 1)),
          h.span
            .class(
              cx(
                "min-w-0 flex-1 truncate text-[14.5px] leading-snug",
                chapter.isKept ? "text-foreground" : "text-muted-foreground line-through",
              ),
            )
            .children(chapter.title),
          h.span
            .class("shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
            .children(`${wordCount(chapter.text)}w`),
        ),
    )
}

const keepCheckbox = <M>(h: Html.H<M>, params: ReviewStudioParams<M>, chapter: ReviewChapter) =>
  Checkbox(h, {
    key: `keep-${chapter.index}`,
    props: { checked: chapter.isKept, disabled: isBusy(params) },
    onEmit: {
      Toggled: ({ checked }) => params.onToggleChapter(chapter.index, checked),
    },
    view: (checkbox) =>
      checkbox
        .root(
          h.button.attr("aria-label", `Keep ${chapter.title}`).class(
            cx(
              "relative grid size-5 shrink-0 cursor-pointer place-items-center rounded-md border transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11",
              chapter.isKept
                ? "border-transparent bg-foreground text-background"
                : "border-input bg-transparent text-transparent hover:border-foreground/40",
            ),
          ),
        )
        .children(checkbox.indicator(h.span).children(Icon.check(h, "size-3.5 stroke-[2.5]"))),
  })

const documentColumn = <M>(h: Html.H<M>, params: ReviewStudioParams<M>) =>
  h.div.class("flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5").children(
    documentHeader(h, params),
    activeChapterEditor(h, params),
  )

const documentHeader = <M>(h: Html.H<M>, params: ReviewStudioParams<M>) =>
  h.div.class("flex flex-col gap-2.5").children(
    h.div.class("flex flex-col gap-1").children(
      h.span
        .class("px-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase")
        .children("Document title"),
      h.input
        .attrs({ type: "text", "aria-label": "Title" })
        .value(params.model.title)
        .disabled(isBusy(params))
        .on("input", ({ value }) => params.onUpdateTitle(value))
        .class(
          "-mx-1 w-[calc(100%+0.5rem)] rounded-lg border border-transparent bg-transparent px-1 py-1 text-2xl font-semibold leading-tight tracking-tight text-foreground outline-none hover:border-input focus:border-ring disabled:opacity-40",
        ),
    ),
    h.div.class("flex flex-wrap items-center gap-1.5").children(
      params.model.loaded.author !== null &&
        params.model.loaded.author.length > 0 &&
        metaPill(h, params.model.loaded.author),
      metaPill(h, languageName(params.model.loaded.language)),
    ),
  )

const metaPill = <M>(h: Html.H<M>, value: string) =>
  h.span
    .class("rounded-full border border-border bg-background/40 px-2.5 py-0.5 text-[12px] text-muted-foreground")
    .children(value)

const activeChapterEditor = <M>(h: Html.H<M>, params: ReviewStudioParams<M>): View.Input<M, FamaApi> =>
  Option.match(params.model.maybeExpandedIndex, {
    onNone: () => emptySelection(h),
    onSome: (index) => {
      const chapter = params.model.chapters.find((item) => item.index === index)
      return chapter === undefined ? emptySelection(h) : chapterEditor(h, params, chapter)
    },
  })

const chapterEditor = <M>(h: Html.H<M>, params: ReviewStudioParams<M>, chapter: ReviewChapter) => {
  const words = wordCount(chapter.text)
  return h.div.class("flex flex-col gap-3 border-t border-border pt-4").children(
    h.div.class("flex items-baseline justify-between gap-2").children(
      h.h3.class("text-sm font-medium text-foreground").children(`Chapter ${chapter.index + 1}`),
      h.span.class("font-mono text-[11.5px] text-muted-foreground tabular-nums").children(`${words} words`),
    ),
    h.input
      .attrs({ type: "text", "aria-label": "Chapter title" })
      .value(chapter.title)
      .disabled(isBusy(params))
      .on("input", ({ value }) => params.onUpdateChapterTitle(chapter.index, value))
      .class(
        "h-9 w-full rounded-lg border border-input bg-background/40 px-3 text-sm font-medium outline-none focus:border-ring disabled:opacity-40",
      ),
    h.textarea
      .attrs({ "aria-label": `Text of ${chapter.title}`, rows: "10" })
      .value(chapter.text)
      .disabled(isBusy(params))
      .on("input", ({ value }) => params.onUpdateChapterText(chapter.index, value))
      .class(
        "font-serif min-h-64 max-h-[55vh] w-full resize-y rounded-xl border border-input bg-background/50 px-3.5 py-3 text-[15.5px] leading-relaxed outline-none focus:border-ring disabled:opacity-40",
      ),
    h.div
      .class("flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground")
      .children(
        h.span.children(
          "Audio chapter ",
          h.span.class("font-mono").children("i"),
          " always narrates Document chapter ",
          h.span.class("font-mono").children("i"),
          ".",
        ),
        h.span.class("font-mono tabular-nums").children(`${words} words`),
      ),
  )
}

const emptySelection = <M>(h: Html.H<M>) =>
  h.div
    .class(
      "flex flex-col gap-1 rounded-xl border border-dashed border-border bg-background/30 px-4 py-10 text-center",
    )
    .children(
      h.p.class("text-sm font-medium text-foreground").children("Select a chapter"),
      h.p.class("text-[13px] text-muted-foreground").children("Pick a chapter on the left to read or edit its prose."),
    )

const statsRail = <M>(h: Html.H<M>, params: ReviewStudioParams<M>, kept: number, total: number) => {
  const words = keptWords(params.model.chapters)
  return h.div.class("flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4").children(
    params.voicePanel,
    h.div.class("grid grid-cols-2 gap-2 border-t border-border pt-4").children(
      statTile(h, `${kept} / ${total}`, "Kept chapters"),
      statTile(h, `~${estimatedMinutes(words, params.speed)} min`, "Estimated audio", `${words} words`),
    ),
  )
}

const statTile = <M>(h: Html.H<M>, value: string, label: string, detail?: string) =>
  h.div.class("rounded-xl bg-accent/40 px-3 py-2").children(
    h.div.class("font-mono text-base font-semibold text-foreground tabular-nums").children(value),
    h.div.class("text-[11px] text-muted-foreground").children(label),
    detail !== undefined && h.div.class("text-[11px] text-muted-foreground tabular-nums").children(detail),
  )
