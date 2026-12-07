import type { Document, DocumentChapter, VoiceRef } from "@fama/contracts"
import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Button } from "@effect/ui-kit"
import { Option } from "effect"
import { type ChapterNarrationStatus, type NarrateAgainDiff, diffNarrateAgain } from "~/core/narrateAgainDiff"
import { SPEEDS } from "~/core/voices"
import { formatRate } from "~/lib/format"
import { toEditedDocument } from "~/narrate-again/model"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"

/** The draft the Narrate again editor holds, as the studio view reads it. */
export interface NarrateAgainStudioModel {
  readonly loaded: Option.Option<Document>
  readonly texts: ReadonlyArray<string>
  readonly maybeExpandedIndex: Option.Option<number>
  readonly initialVoice: VoiceRef | null
  readonly initialSpeed: number
  readonly voice: VoiceRef | null
  readonly speed: number
}

/** The submit error the editor shows under the matching control. */
export interface NarrateAgainSubmitErrorView {
  readonly target: "text" | "voice"
  readonly message: string
}

/** Everything the studio draws, plus the messages its controls dispatch. */
export interface NarrateAgainStudioParams<M> {
  readonly model: NarrateAgainStudioModel
  readonly episodeTitle: string
  readonly submittingTarget: Option.Option<"text" | "voice">
  readonly maybeSubmitError: Option.Option<NarrateAgainSubmitErrorView>
  /** The rendered `VoicePicker` element: this view never imports it. */
  readonly voicePanel: View.Input<M>
  /** Whether Voice picking is unavailable, as when no Voice is registered. */
  readonly isVoiceUnavailable: boolean
  readonly onBack: M
  readonly onToggleChapterPanel: (index: number, open: boolean) => M
  readonly onUpdateChapterText: (index: number, value: string) => M
  readonly onChangeSpeed: (value: string) => M
  readonly onNarrateText: M
  readonly onChangeVoice: M
}

const wordCount = (text: string): number => text.split(/\s+/).filter((word) => word.length > 0).length

const isBusy = (params: NarrateAgainStudioParams<unknown>): boolean =>
  Option.contains(params.submittingTarget, "text") || Option.contains(params.submittingTarget, "voice")

const isTextDirty = (model: NarrateAgainStudioModel): boolean =>
  Option.exists(model.loaded, (document) =>
    document.chapters.some((chapter, index) => chapter.text !== model.texts[index]),
  )

const isVoiceDirty = (model: NarrateAgainStudioModel): boolean =>
  model.voice !== model.initialVoice || model.speed !== model.initialSpeed

/** Compares the stored Document and the starting Voice against the current draft. */
const diffOf = (model: NarrateAgainStudioModel, loaded: Document): NarrateAgainDiff =>
  diffNarrateAgain(
    { document: loaded, voice: model.initialVoice, speed: model.initialSpeed },
    {
      document: Option.getOrElse(toEditedDocument(model.loaded, model.texts), () => loaded),
      voice: model.voice,
      speed: model.speed,
    },
  )

const SPEED_CLASS =
  "h-10 rounded-lg border border-input bg-background px-3 text-base tabular-nums outline-none focus:border-ring disabled:opacity-40"
const TEXT_CLASS =
  "font-serif min-h-64 max-h-[55vh] w-full resize-y rounded-xl border border-input bg-background/50 px-3.5 py-3 text-[15.5px] leading-relaxed outline-none focus:border-ring disabled:opacity-40"
const NOTE_CLASS = "text-[13px] text-muted-foreground"

const statusPillClass = (status: ChapterNarrationStatus): string =>
  status === "reused"
    ? "rounded-full bg-[light-dark(rgb(40_76_68/0.11),rgb(123_196_174/0.14))] px-2 py-0.5 text-[11px] font-medium text-[light-dark(#284C44,#7BC4AE)]"
    : "rounded-full bg-[light-dark(rgb(147_88_65/0.12),rgb(234_187_159/0.15))] px-2 py-0.5 text-[11px] font-medium text-[light-dark(#935841,#EABB9F)]"

const statusLabel = (status: ChapterNarrationStatus): string =>
  status === "reused" ? "Reused" : "Will re-narrate"

const statusBadge = <M>(h: Html.H<M>, status: ChapterNarrationStatus, extra?: string) =>
  h.span
    .attr("data-chapter-status", status)
    .class(cx(statusPillClass(status), extra))
    .children(statusLabel(status))

const errorAlert = <M>(
  h: Html.H<M>,
  maybeSubmitError: Option.Option<NarrateAgainSubmitErrorView>,
  target: "text" | "voice",
) =>
  Option.match(maybeSubmitError, {
    onNone: () => null,
    onSome: (error) =>
      error.target === target
        ? h.p.attr("role", "alert").class("text-[13px] text-destructive").children(error.message)
        : null,
  })

const reuseSummaryPill = <M>(h: Html.H<M>, diff: NarrateAgainDiff) =>
  h.span
    .class(
      "rounded-full border border-border px-2.5 py-0.5 font-mono text-[11.5px] text-muted-foreground tabular-nums",
    )
    .children(`${diff.reusedCount} reused · ${diff.willNarrateCount} will re-narrate`)

const header = <M>(h: Html.H<M>, params: NarrateAgainStudioParams<M>, diff: NarrateAgainDiff | null) =>
  h.div.class("flex flex-col gap-3").children(
    h.div.class("flex items-center").children(
      Button(h, { onPress: params.onBack })
        .class(buttonClass({ size: "sm" }, "-ml-2"))
        .children(Icon.arrowLeft(h), "Back"),
    ),
    h.header.class("flex flex-wrap items-center gap-x-3 gap-y-1.5").children(
      h.h1.class("text-2xl font-semibold leading-tight").children("Narrate again"),
      h.p.class("text-muted-foreground").children(params.episodeTitle),
      diff !== null && reuseSummaryPill(h, diff),
    ),
  )

const chapterRow = <M>(
  h: Html.H<M>,
  params: NarrateAgainStudioParams<M>,
  chapter: DocumentChapter,
  diff: NarrateAgainDiff,
  index: number,
) => {
  const expanded = Option.contains(params.model.maybeExpandedIndex, index)
  const status = diff.chapters[index]?.status ?? "will-narrate"
  return h.li.key(String(index)).class("py-0.5").children(
    h.button
      .attr("type", "button")
      .attr("aria-label", `${index + 1} ${chapter.title}`)
      .attr("aria-expanded", String(expanded))
      .on("click", params.onToggleChapterPanel(index, !expanded))
      .class(
        cx(
          "flex min-h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
          expanded ? "bg-accent/60" : "hover:bg-accent/40",
        ),
      )
      .children(
        h.span
          .class("w-5 shrink-0 text-right font-mono text-[11.5px] text-muted-foreground tabular-nums")
          .children(String(index + 1)),
        h.span.class("min-w-0 flex-1 truncate text-[14.5px] leading-snug").children(chapter.title),
        h.span
          .class("shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
          .children(`${wordCount(params.model.texts[index] ?? chapter.text)}w`),
        statusBadge(h, status, "shrink-0"),
      ),
  )
}

const chapterRail = <M>(
  h: Html.H<M>,
  params: NarrateAgainStudioParams<M>,
  document: Document,
  diff: NarrateAgainDiff,
) =>
  h.div.class("flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3").children(
    h.div.class("flex items-baseline justify-between gap-2 px-1").children(
      h.h2.class("text-sm font-medium text-foreground").children("Chapter text"),
      h.span
        .class("font-mono text-[11.5px] text-muted-foreground tabular-nums")
        .children(`${document.chapters.length} chapters`),
    ),
    h.ul
      .class("flex max-h-[34rem] flex-col divide-y divide-border overflow-y-auto overscroll-contain")
      .children(...document.chapters.map((chapter, index) => chapterRow(h, params, chapter, diff, index))),
  )

const chapterEditor = <M>(
  h: Html.H<M>,
  params: NarrateAgainStudioParams<M>,
  chapter: DocumentChapter,
  index: number,
  diff: NarrateAgainDiff,
) => {
  const status = diff.chapters[index]?.status ?? "will-narrate"
  return h.div.class("flex flex-col gap-3").children(
    h.div.class("flex flex-wrap items-baseline justify-between gap-2").children(
      h.h3
        .class("text-sm font-medium text-foreground")
        .children(`Chapter ${index + 1} · ${chapter.title}`),
      statusBadge(h, status),
    ),
    h.textarea
      .attr("aria-label", `Text of ${chapter.title}`)
      .attr("rows", "10")
      .value(params.model.texts[index] ?? chapter.text)
      .disabled(isBusy(params))
      .on("input", ({ value }) => params.onUpdateChapterText(index, value))
      .class(TEXT_CLASS),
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
        h.span
          .class("font-mono tabular-nums")
          .children(`${wordCount(params.model.texts[index] ?? chapter.text)} words`),
      ),
  )
}

const emptySelection = <M>(h: Html.H<M>) =>
  h.div
    .class("flex flex-col gap-1 rounded-xl border border-dashed border-border bg-background/30 px-4 py-10 text-center")
    .children(
      h.p.class("text-sm font-medium text-foreground").children("Select a chapter on the left to edit its text."),
      h.p.class("text-[13px] text-muted-foreground").children(
        "Unchanged chapters reuse their cached audio.",
      ),
    )

const editorColumn = <M>(h: Html.H<M>, params: NarrateAgainStudioParams<M>, document: Document, diff: NarrateAgainDiff) => {
  const busy = isBusy(params)
  const textDirty = isTextDirty(params.model)
  const isSubmittingText = Option.contains(params.submittingTarget, "text")
  return h.div.class("flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5").children(
    Option.match(params.model.maybeExpandedIndex, {
      onNone: () => emptySelection(h),
      onSome: (index) => {
        const chapter = document.chapters[index]
        return chapter === undefined
          ? emptySelection(h)
          : chapterEditor(h, params, chapter, index, diff)
      },
    }),
    errorAlert(h, params.maybeSubmitError, "text"),
    textDirty &&
      isVoiceDirty(params.model) &&
      h.p
        .class(NOTE_CLASS)
        .children(
          "Queuing chapter edits starts narration now; apply voice and speed changes after it finishes.",
        ),
    Button(h, { props: { disabled: !textDirty || busy }, onPress: params.onNarrateText })
      .class(buttonClass({ variant: "primary", size: "sm" }, "self-start"))
      .children(
        isSubmittingText && Icon.loaderCircle(h, "animate-spin"),
        isSubmittingText ? "Queueing…" : "Narrate chapter edits",
      ),
  )
}

const speedsOf = (speed: number): ReadonlyArray<number> =>
  SPEEDS.includes(speed as (typeof SPEEDS)[number])
    ? SPEEDS
    : [...SPEEDS, speed].toSorted((a, b) => a - b)

const speedField = <M>(h: Html.H<M>, params: NarrateAgainStudioParams<M>) =>
  h.label.class("flex flex-col gap-1.5 text-sm").children(
    "Speed",
    h.select
      .attr("aria-label", "Speed")
      .value(String(params.model.speed))
      .disabled(isBusy(params))
      .on("change", ({ value }) => params.onChangeSpeed(value))
      .class(SPEED_CLASS)
      .children(
        ...speedsOf(params.model.speed).map((speed) =>
          h.option.key(String(speed)).attr("value", String(speed)).children(formatRate(speed)),
        ),
      ),
  )

const statTile = <M>(h: Html.H<M>, value: string, label: string) =>
  h.div.class("rounded-xl bg-accent/40 px-3 py-2").children(
    h.div.class("font-mono text-base font-semibold text-foreground tabular-nums").children(value),
    h.div.class("text-[11px] text-muted-foreground").children(label),
  )

const reuseSummary = <M>(h: Html.H<M>, diff: NarrateAgainDiff) =>
  h.div.class("flex flex-col gap-2 border-t border-border pt-4").children(
    h.div.class("grid grid-cols-2 gap-2").children(
      statTile(h, `${diff.reusedCount} / ${diff.totalCount}`, "Reused"),
      statTile(h, String(diff.willNarrateCount), "Will re-narrate"),
    ),
    diff.voiceOrSpeedChanged &&
      h.p.class(NOTE_CLASS).children("Changing voice or speed re-narrates all chapters."),
  )

const voiceRail = <M>(h: Html.H<M>, params: NarrateAgainStudioParams<M>, diff: NarrateAgainDiff | null) => {
  const busy = isBusy(params)
  const voiceDirty = isVoiceDirty(params.model)
  const isSubmittingVoice = Option.contains(params.submittingTarget, "voice")
  return h.div.class("flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4").children(
    h.h2.class("text-sm font-medium text-foreground").children("Voice and speed"),
    h.div.class("flex flex-col gap-1.5 text-sm").children(h.span.children("Voice"), params.voicePanel),
    speedField(h, params),
    errorAlert(h, params.maybeSubmitError, "voice"),
    isTextDirty(params.model) &&
      voiceDirty &&
      h.p
        .class(NOTE_CLASS)
        .children("Changing voice and speed starts narration now and discards unsaved chapter edits."),
    Button(h, {
      props: {
        disabled: !voiceDirty || params.model.voice === null || params.isVoiceUnavailable || busy,
      },
      onPress: params.onChangeVoice,
    })
      .class(buttonClass({ variant: "primary", size: "sm" }, "self-start"))
      .children(
        isSubmittingVoice && Icon.loaderCircle(h, "animate-spin"),
        isSubmittingVoice ? "Queueing…" : "Change voice & speed",
      ),
    diff !== null && reuseSummary(h, diff),
  )
}

const legacyContent = <M>(h: Html.H<M>, params: NarrateAgainStudioParams<M>) =>
  h.div.class("flex flex-col gap-5").children(
    header(h, params, null),
    h.p
      .attr("role", "status")
      .class("rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground")
      .children("Chapter text is not stored for this episode. You can still change the voice and speed."),
    voiceRail(h, params, null),
  )

const loadedContent = <M>(h: Html.H<M>, params: NarrateAgainStudioParams<M>, document: Document) => {
  const diff = diffOf(params.model, document)
  return h.div.class("flex flex-col gap-5").children(
    header(h, params, diff),
    h.div
      .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)_280px]")
      .children(
        chapterRail(h, params, document, diff),
        editorColumn(h, params, document, diff),
        voiceRail(h, params, diff),
      ),
  )
}

/** The Narrate again studio: a chapter rail, the prose editor, and the Voice and reuse rail. */
export const narrateAgainView = <M>(
  h: Html.H<M>,
  params: NarrateAgainStudioParams<M>,
): View.Content<M> =>
  h.section.class("mt-2 flex flex-col gap-5").children(
    Option.match(params.model.loaded, {
      onNone: () => legacyContent(h, params),
      onSome: (document) => loadedContent(h, params, document),
    }),
  )
