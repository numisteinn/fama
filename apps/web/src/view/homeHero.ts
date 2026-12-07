import { EpisodeId, type Episode, type JobState, type Source } from "@fama/contracts"
import { UiSchema, type View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { chapterStartMs, hasText, locate, totalMs } from "~/core/timeline"
import { formatClock, formatDuration } from "~/lib/format"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"

const SERIF = "font-[var(--font-serif,'Fraunces_Variable',Georgia,serif)]"
const SHADOW = "shadow-[var(--shadow-border,0_0_0_1px_oklch(1_0_0/0.08))]"
const CARD = `rounded-[22px] border border-transparent bg-surface ${SHADOW}`

const badgeClass = (tone: "accent" | "quiet" | "alert") =>
  cx(
    "inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-[12px] leading-5 font-medium",
    tone === "accent" && "border-input bg-accent text-foreground",
    tone === "quiet" && "border-border text-muted-foreground",
    tone === "alert" && "border-destructive/40 text-destructive",
  )

const Badge = <M>(h: Html.H<M>, text: string, tone: "accent" | "quiet" | "alert" = "quiet") =>
  h.span.class(badgeClass(tone)).children(text)

const sourceLabel = (source: Source): string => {
  switch (source._tag) {
    case "Url":
      return "URL"
    case "Text":
      return "Text"
    case "File":
      return source.fileName.split(".").pop()?.toUpperCase() ?? "File"
  }
}

const STAGE: Record<Extract<JobState, { _tag: "Running" }>["stage"], string> = {
  extracting: "Reading",
  synthesizing: "Narrating",
  encoding: "Encoding",
  uploading: "Uploading",
}

/** How much of one chapter the position covers, as 0 to 1. */
const chapterFraction = (chapters: ReadonlyArray<Episode["chapters"][number]>, positionMs: number, index: number) => {
  const chapter = chapters[index]
  if (chapter === undefined) return 0
  if (chapter.durationMs <= 0) return positionMs > chapterStartMs(chapters, index) ? 1 : 0
  const covered = (positionMs - chapterStartMs(chapters, index)) / chapter.durationMs
  return Math.min(1, Math.max(0, covered))
}

export const ContinueHeroEvents = UiSchema.TaggedEnum({
  ClickedResume: { episodeId: EpisodeId },
  ClickedReadAlong: { episodeId: EpisodeId },
  ClickedEdit: { episodeId: EpisodeId },
})
export type ContinueHeroEvents = typeof ContinueHeroEvents.Type

export interface ContinueHeroProps<M, R = never> {
  readonly episode: Episode
  readonly positionMs: number
  readonly isPlaying: boolean
  readonly origin: string
  readonly coverSlot?: View.Input<M, R> | undefined
  readonly subtitle?: string | null | undefined
}

/** The concentric cover: the caller's slot, the episode's cover, or a quiet placeholder. */
const HeroCover = <M, R>(props: ContinueHeroProps<M, R>, h: Html.H<M>) => {
  const { episode } = props
  const initial = episode.title.trim().charAt(0).toUpperCase() || "F"
  return h.div
    .class(
      "w-[124px] aspect-[2/3] overflow-hidden rounded-[10px] outline-1 -outline-offset-1 outline-[var(--image-outline,oklch(1_0_0/0.1))]",
    )
    .children(
      props.coverSlot !== undefined && props.coverSlot !== null && props.coverSlot !== false
        ? props.coverSlot
        : episode.coverUrl !== null
          ? h.img.attrs({ src: props.origin + episode.coverUrl, alt: "" }).class("h-full w-full object-cover")
          : h.div.class("grid h-full w-full place-items-center bg-accent text-muted-foreground").children(
              h.span.attr("aria-hidden", "true").class(`${SERIF} text-3xl`).children(initial),
            ),
    )
}

const ChapterProgress = <M>(episode: Episode, positionMs: number, h: Html.H<M>) => {
  const chapters = episode.chapters
  if (chapters.length === 0) return null
  return h.div
    .attrs({ role: "group", "aria-label": "Chapter progress" })
    .class("mt-3 flex h-[5px] gap-[3px]")
    .children(
      ...chapters.map((chapter, index) => {
        const fraction = chapterFraction(chapters, positionMs, index)
        return h.span
          .key(String(chapter.index))
          .attr("aria-hidden", "true")
          .class("flex-1 overflow-hidden rounded-full bg-faint")
          .children(
            h.span
              .class("block h-full rounded-full bg-foreground")
              .style({ width: `${fraction * 100}%` }),
          )
      }),
    )
}

const HeroActions = <M, R>(
  props: ContinueHeroProps<M, R>,
  h: Html.H<M>,
  emit: (e: ContinueHeroEvents) => M,
) => {
  const { episode, isPlaying, positionMs } = props
  return h.div.class("mt-3.5 flex flex-wrap items-center gap-2").children(
    h.button
      .attrs({ type: "button" })
      .on("click", emit(ContinueHeroEvents.ClickedResume({ episodeId: episode.id })))
      .class(buttonClass({ variant: "primary" }, "pl-3 pr-3.5"))
      .children(
        isPlaying
          ? Icon.pause(h, "fill-current")
          : Icon.play(h, "size-3.5 fill-current translate-x-[1.5px]"),
        isPlaying ? "Pause" : positionMs > 0 ? `Resume ${formatClock(positionMs)}` : "Play",
      ),
    hasText(episode) &&
      h.button
        .attrs({ type: "button" })
        .on("click", emit(ContinueHeroEvents.ClickedReadAlong({ episodeId: episode.id })))
        .class(buttonClass({}))
        .children(Icon.bookOpenText(h), "Read-Along"),
    h.button
      .attrs({ type: "button", "aria-label": "Edit episode" })
      .on("click", emit(ContinueHeroEvents.ClickedEdit({ episodeId: episode.id })))
      .class(buttonClass({}, "text-muted-foreground"))
      .children("Rename / Archive"),
  )
}

/** The episode the listener last touched, at the top of Home. */
export const ContinueHero = <M, R = never>(
  props: ContinueHeroProps<M, R>,
  h: Html.H<M>,
  emit: (e: ContinueHeroEvents) => M,
) => {
  const { episode, positionMs, subtitle } = props
  const chapters = episode.chapters
  const total = episode.durationMs ?? totalMs(chapters)
  const currentIdx = chapters.length === 0 ? 0 : locate(chapters, positionMs).index
  const meta = [
    episode.author,
    sourceLabel(episode.source),
    total > 0 ? `${formatDuration(Math.max(0, total - positionMs))} remaining` : null,
  ].filter((part): part is string => part !== null)

  return h.article
    .class(`grid grid-cols-1 items-center gap-5 p-4.5 sm:grid-cols-[124px_minmax(0,1fr)] ${CARD}`)
    .children(
      HeroCover(props, h),
      h.div.class("min-w-0").children(
        h.div.class("mb-2 flex flex-wrap items-center gap-1.5").children(
          Badge(h, "Continue Listening", "accent"),
          chapters.length > 0 && Badge(h, `Chapter ${currentIdx + 1} of ${chapters.length}`),
          episode.voice !== null && h.span
            .class(cx(badgeClass("quiet"), "font-mono text-[11.5px]"))
            .children(episode.voice),
        ),
        h.h1.class(`${SERIF} text-2xl leading-tight tracking-[-0.015em]`).children(episode.title),
        meta.length > 0 && h.p
          .class("mt-1 text-[13px] text-muted-foreground")
          .children(meta.join(" · ")),
        subtitle !== null && subtitle !== undefined &&
          h.p
            .class(
              `mt-3 border-l-2 border-border pl-3 ${SERIF} text-[13.5px] leading-snug text-muted-foreground italic`,
            )
            .children(subtitle),
        ChapterProgress(episode, positionMs, h),
        HeroActions(props, h, emit),
      ),
    )
}

export interface MakingNowProps {
  readonly episodes: ReadonlyArray<Episode>
}

export const MakingNowEvents = UiSchema.TaggedEnum({
  ClickedPlayReady: { episodeId: EpisodeId },
  ClickedReview: { episodeId: EpisodeId },
  ClickedRetry: { episodeId: EpisodeId },
})
export type MakingNowEvents = typeof MakingNowEvents.Type

/** The chapter grid of a running job: ready, the block in hand, and the rest. */
const chapterBlocks = <M>(job: Extract<JobState, { _tag: "Running" }>, h: Html.H<M>) => {
  const count = Math.min(24, Math.max(job.total, 0))
  if (count === 0) return null
  const readyCount = Math.floor((Math.min(job.done, job.total) * count) / job.total)
  const workingIndex = job.done < job.total ? readyCount : -1
  return h.div
    .attrs({ role: "img", "aria-label": `${job.done} of ${job.total} chapters ready` })
    .class("grid grid-cols-12 gap-[3px]")
    .children(
      ...Array.from({ length: count }, (_, index) => {
        const state = index < readyCount ? "ready" : index === workingIndex ? "working" : "pending"
        return h.span
          .key(String(index))
          .attrs({ "aria-hidden": "true", "data-state": state })
          .class(
            cx(
              "h-2 rounded-[2.5px]",
              state === "ready" && "bg-foreground",
              state === "working" && "bg-foreground/50",
              state === "pending" && "bg-faint",
            ),
          )
      }),
    )
}

const JobHeader = <M>(episode: Episode, subline: string, badge: View.Input<M>, h: Html.H<M>) =>
  h.div.class("flex items-start justify-between gap-2").children(
    h.div.class("min-w-0").children(
      h.h3.class("truncate text-[13.5px] leading-tight font-semibold").children(episode.title),
      h.p.class("mt-0.5 truncate text-[11.5px] text-muted-foreground").children(subline),
    ),
    badge,
  )

const RunningBody = <M>(episode: Episode, job: Extract<JobState, { _tag: "Running" }>, h: Html.H<M>, emit: (e: MakingNowEvents) => M) =>
  h.div.class("flex flex-col gap-2").children(
    chapterBlocks(job, h),
    h.div.class("flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground").children(
      h.span.class("tabular-nums").children(
        `${job.done} / ${job.total} chapters` + (job.remainingMs !== null ? ` · ${formatDuration(job.remainingMs)} left` : ""),
      ),
      episode.chapters.length > 0 &&
        h.button
          .attrs({ type: "button" })
          .on("click", emit(MakingNowEvents.ClickedPlayReady({ episodeId: episode.id })))
          .class(buttonClass({ size: "sm" }, "pl-2 pr-3"))
          .children(Icon.play(h, "size-3.5 translate-x-[1.5px] fill-current"), "Play ready chapters"),
    ),
  )

const jobBody = <M>(episode: Episode, h: Html.H<M>, emit: (e: MakingNowEvents) => M) => {
  const { job } = episode
  switch (job._tag) {
    case "Ready":
      return null
    case "Running":
      return h.div.class("flex flex-col gap-2").children(
        JobHeader(episode, `${episode.voice ?? "Auto voice"} · ${STAGE[job.stage]}`, Badge(h, "Running", "accent"), h),
        RunningBody(episode, job, h, emit),
      )
    case "Queued":
      return h.div.class("flex flex-col gap-2").children(
        JobHeader(episode, "Waiting for a worker", Badge(h, "Queued"), h),
        h.p.class("text-[11.5px] text-muted-foreground").children("Narration starts when a worker picks it up."),
      )
    case "Review":
      return h.div.class("flex flex-col gap-2").children(
        JobHeader(episode, "Extracted, paused for review", Badge(h, "Review", "accent"), h),
        h.div.class("flex items-center justify-between gap-2 text-[11.5px] text-muted-foreground").children(
          h.span.children("Choose chapters & audition voice"),
          h.button
            .attrs({ type: "button" })
            .on("click", emit(MakingNowEvents.ClickedReview({ episodeId: episode.id })))
            .class(buttonClass({ variant: "primary", size: "sm" }))
            .children("Review →"),
        ),
      )
    case "Failed":
      return h.div.class("flex flex-col gap-2").children(
        JobHeader(episode, "Narration stopped", Badge(h, "Failed", "alert"), h),
        h.p.attr("role", "alert").class("text-[11.5px] text-destructive").children(job.reason),
        h.button
          .attrs({ type: "button" })
          .on("click", emit(MakingNowEvents.ClickedRetry({ episodeId: episode.id })))
          .class(buttonClass({ variant: "outline", size: "sm" }, "w-fit"))
          .children(Icon.rotateCw(h), "Retry"),
      )
  }
}

/** The panel of jobs that are not Ready yet: running, queued, in review, or failed. */
export const MakingNowPanel = <M>(
  props: MakingNowProps,
  h: Html.H<M>,
  emit: (e: MakingNowEvents) => M,
) => {
  const active = props.episodes.filter((episode) => episode.job._tag !== "Ready")
  if (active.length === 0) return null
  return h.aside.attr("aria-label", "Active jobs").class(`flex flex-col gap-3 p-4 ${CARD}`).children(
    h.div.class("flex items-center justify-between gap-2").children(
      h.h2.class("text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase").children("Making now"),
      h.span.class("rounded-full border border-border px-2 py-0.5 text-[12px] tabular-nums text-muted-foreground")
        .children(String(active.length)),
    ),
    ...active.map((episode) =>
      h.div
        .key(episode.id)
        .class("flex flex-col gap-2 rounded-xl border border-border bg-accent/50 p-3")
        .children(jobBody(episode, h, emit)),
    ),
  )
}

export interface FirstRunEmptyProps {
  readonly englishPresetUrl?: string | undefined
  readonly icelandicPresetUrl?: string | undefined
}

export const FirstRunEmptyEvents = UiSchema.TaggedEnum({
  ClickedPresetUrl: { url: Schema.String, language: Schema.Literals(["en", "is"]) },
  ClickedUploadFile: {},
})
export type FirstRunEmptyEvents = typeof FirstRunEmptyEvents.Type

const EAR_PATHS = [
  "M57.69 417.49 A300 300 0 1 1 604.41 508.98 A560 560 0 0 1 409.51 697.2 A190 190 0 0 1 213.82 693.78 A88 88 0 0 1 195.06 560.27",
  "M166.82 392.29 A188 188 0 1 1 509.43 449.62 A448 448 0 0 1 353.51 600.2 A78 78 0 0 1 313.15 610.64",
  "M275.95 367.1 A76 76 0 1 1 391.39 413.74",
]

/** The Fama ear, in the accent color of the page. */
const EarMark = <M>(h: Html.H<M>) =>
  h
    .el("svg")
    .attrs({
      viewBox: "0 0 700 773",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "58",
      "stroke-linecap": "round",
      "aria-hidden": "true",
      class: "mx-auto mb-3.5 h-[46px] w-[42px] text-foreground/70",
    })
    .children(...EAR_PATHS.map((d) => h.el("path").attr("d", d)))

const Preset = <M>(
  label: string,
  kicker: string,
  h: Html.H<M>,
  emit: () => M,
) =>
  h.button
    .attrs({ type: "button", "aria-label": label })
    .on("click", emit())
    .class(
      "flex flex-col gap-1.5 rounded-[14px] border border-border bg-accent/50 p-3 text-left transition-colors duration-150 hover:bg-accent",
    )
    .children(
      h.span.class("w-fit rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground").children(kicker),
      h.strong.class("text-[13px] font-semibold").children(label),
    )

/** Home when the shelf has no episode yet: a sample essay per language, or a file. */
export const FirstRunEmpty = <M>(
  props: FirstRunEmptyProps,
  h: Html.H<M>,
  emit: (e: FirstRunEmptyEvents) => M,
) => {
  const englishUrl = props.englishPresetUrl ?? "https://craigmod.com/essays/quiet_software/"
  const icelandicUrl = props.icelandicPresetUrl ?? "https://heimildin.is/grein/islensk-tunga-gervigreind/"
  return h.section
    .attr("aria-label", "First run")
    .class(`mx-auto mt-3 flex max-w-[680px] flex-col items-center px-7 py-10 text-center ${CARD}`)
    .children(
      EarMark(h),
      h.h2.class(`${SERIF} text-[26px] tracking-[-0.015em]`).children("Your listening shelf is quiet."),
      h.p.class("mt-2 max-w-[460px] text-[14px] leading-relaxed text-muted-foreground").children(
        "Paste any URL, drop a PDF or EPUB into the bar above, or start with a sample below. Chapters begin playing as soon as Chapter 1 finishes synthesizing.",
      ),
      h.div.class("mt-5.5 grid w-full gap-2.5 text-left sm:grid-cols-3").children(
        Preset("Try English essay", "URL · English", h, () =>
          emit(FirstRunEmptyEvents.ClickedPresetUrl({ url: englishUrl, language: "en" })),
        ),
        Preset("Prófa íslenska grein", "URL · Íslenska", h, () =>
          emit(FirstRunEmptyEvents.ClickedPresetUrl({ url: icelandicUrl, language: "is" })),
        ),
        Preset("Upload PDF / EPUB", "EPUB / PDF", h, () => emit(FirstRunEmptyEvents.ClickedUploadFile())),
      ),
    )
}
