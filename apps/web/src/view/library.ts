import { EpisodeId, type Episode, type EpisodeProgress, type JobState } from "@fama/contracts"
import { UiSchema } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Option } from "effect"
import { type ApiFailure } from "~/core/api"
import { filterLibrary, type LibraryQuery } from "~/core/libraryFilter"
import { QueueOperation } from "~/core/queueState"
import { LibraryAction, type LibraryEdit } from "~/core/libraryOrganizeState"
import { hasText, totalMs } from "~/core/timeline"
import { formatDuration } from "~/lib/format"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"
import { DeleteConfirmRef } from "~/ui/refs"
import { EpisodeActions, LibraryControls, editEpisodeForm } from "~/view/libraryControls"

/** What the library list needs, computed by the App. */
export interface LibraryProps {
  readonly episodes: Option.Option<ReadonlyArray<Episode>>
  readonly maybeLibraryFailure: Option.Option<ApiFailure>
  readonly currentEpisodeId: Option.Option<EpisodeId>
  readonly isCurrentPlaying: boolean
  readonly rowErrors: Record<string, string>
  readonly armedDeletes: ReadonlyArray<EpisodeId>
  readonly origin: string
  readonly query: LibraryQuery
  readonly localProgress: Readonly<Record<string, EpisodeProgress>>
  readonly edit: typeof LibraryEdit.Type | null
  readonly writes: Readonly<Record<string, "metadata" | "progress">>
  readonly stamping: Readonly<Record<string, number>>
}

export const LibraryEvents = UiSchema.TaggedEnum({
  ClickedTryAgain: {},
  Played: { episodeId: EpisodeId },
  OpenedReview: { episodeId: EpisodeId },
  OpenedNarrateAgain: { episodeId: EpisodeId },
  Retried: { episodeId: EpisodeId },
  ArmedDelete: { episodeId: EpisodeId },
  ConfirmedDelete: { episodeId: EpisodeId },
  ToggledReader: {},
  Organize: { action: LibraryAction },
  ChangedQueue: { operation: QueueOperation },
})
export type LibraryEvents = typeof LibraryEvents.Type

/** Status badge on a Library row whose job waits in Review. */
const reviewBadge = <M>(h: Html.H<M>) =>
  h.span
    .class(
      "inline-flex shrink-0 items-center gap-1 rounded-full border border-input bg-accent px-2.5 py-0.5 text-[13px] font-medium text-foreground",
    )
    .children("Review", Icon.chevronRight(h, "size-3.5 text-muted-foreground"))

/** The episode list, or the error of the first load with a way to try again. */
export const Library = <M>(props: LibraryProps, h: Html.H<M>, emit: (e: LibraryEvents) => M) =>
  Option.match(props.episodes, {
    onNone: () =>
      Option.match(props.maybeLibraryFailure, {
        onNone: () => null,
        onSome: (failure) =>
          h.div
            .class("flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3 text-sm")
            .children(
              h.span.class("text-destructive").children(failure.message),
              h.button
                .attr("type", "button")
                .on("click", emit(LibraryEvents.ClickedTryAgain()))
                .class(buttonClass({ variant: "outline", size: "sm" }))
                .children("Try again"),
            ),
      }),
    onSome: (list) => {
      const { rows, counts } = filterLibrary(list, props.localProgress, props.query)
      return h.section.attr("aria-label", "Library").children(
        LibraryControls(props.query, counts, h, (action) => emit(LibraryEvents.Organize({ action }))),
        rows.length === 0 ? emptyLibrary(props.query, list.length, h)
          : h.ul.class("-mx-2 flex flex-col").children(...rows.map((item) => row(props, item, h, emit))),
      )
    },
  })

const emptyCopy = {
  Inbox: "Inbox is empty",
  Listening: "Nothing in progress",
  Finished: "Nothing finished",
  Archived: "Nothing archived",
}

const emptyLibrary = <M>(query: LibraryQuery, size: number, h: Html.H<M>) =>
  h.div.class("flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground").children(
    size === 0 && query.filter === "Inbox" && query.search.trim() === "" &&
      h.img.attrs({ src: "/pan-sleeping.png", alt: "", draggable: "false" }).class("size-40 select-none"),
    h.p.attr("role", "status").children(query.search.trim() ? "No matching episodes" : emptyCopy[query.filter]),
  )

type LibraryRow = ReturnType<typeof filterLibrary>["rows"][number]

const rowActions = <M>(props: LibraryProps, item: LibraryRow, h: Html.H<M>, emit: (e: LibraryEvents) => M) => {
  const { episode, progress } = item
  const { id, title } = episode
  const actions = [
    { value: "play-next", label: "Play next", disabled: false },
    { value: "queue-last", label: "Add to queue", disabled: false },
    { value: "edit", label: "Edit title and author", disabled: false },
    { value: "archive", label: episode.archivedAt === null ? "Archive" : "Unarchive", disabled: false },
  ]
  if (progress.canMark) actions.push({
    value: "mark",
    label: progress.played ? "Mark unplayed" : "Mark played",
    disabled: props.stamping[id] !== undefined,
  })
  if (Option.contains(props.currentEpisodeId, id) && hasText(episode)) {
    actions.push({ value: "reader", label: "Read-along", disabled: false })
  }
  const organize = (action: LibraryAction) => emit(LibraryEvents.Organize({ action }))
  return EpisodeActions(h, {
    key: id,
    props: { title, busy: props.writes[id] !== undefined, items: actions },
    onEmit: {
      Picked: ({ value }) => {
        switch (value) {
          case "play-next":
            return emit(LibraryEvents.ChangedQueue({ operation: QueueOperation.Add({ episodeId: id, placement: "next" }) }))
          case "queue-last":
            return emit(LibraryEvents.ChangedQueue({ operation: QueueOperation.Add({ episodeId: id, placement: "last" }) }))
          case "edit": return organize(LibraryAction.Edit({ episodeId: id }))
          case "archive": return organize(LibraryAction.Archive({ episodeId: id }))
          case "mark": return organize(LibraryAction.Mark({ episodeId: id }))
          case "reader": return emit(LibraryEvents.ToggledReader())
          default: return undefined
        }
      },
    },
  })
}

const listeningProgress = <M>({ label, fraction, played }: LibraryRow["progress"], h: Html.H<M>) =>
  label === null ? null : h.span.class("mt-1 flex max-w-52 items-center gap-2 text-xs text-muted-foreground").children(
    !played && h.span.attr("aria-hidden", "true").class("h-0.5 w-12 shrink-0 rounded-full bg-faint sm:w-20").children(
      h.span.class("block h-full origin-left rounded-full bg-muted-foreground").style({ transform: `scaleX(${fraction})` }),
    ),
    h.span.class("whitespace-nowrap").children(label),
  )

const narrationActions = <M>(episode: Episode, h: Html.H<M>, emit: (e: LibraryEvents) => M) => [
  (episode.job._tag === "Ready" || episode.job._tag === "Failed") &&
    h.button
      .attrs({
        type: "button",
        "aria-label": `Narrate again ${episode.title}`,
        title: "Narrate again",
      })
      .on("click", emit(LibraryEvents.OpenedNarrateAgain({ episodeId: episode.id })))
      .class(
        buttonClass(
          { size: "icon-sm" },
          "relative opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100",
        ),
      )
      .children(Icon.pencil(h)),
  episode.job._tag === "Failed" &&
    h.button
      .attr("type", "button")
      .on("click", emit(LibraryEvents.Retried({ episodeId: episode.id })))
      .class(buttonClass({ variant: "outline", size: "sm" }, "relative"))
      .children(Icon.rotateCw(h), "Retry"),
]

const rowTitle = <M>(item: LibraryRow, h: Html.H<M>) => {
  const { episode, progress } = item
  return h.span.class("min-w-0 flex-1").children(
    h.span.class("block truncate text-[15px] leading-snug").children(episode.title),
    episode.author !== null && h.span.class("block truncate text-[13px] text-muted-foreground").children(episode.author),
    listeningProgress(progress, h),
    episode.job._tag === "Failed" && h.span.class("block truncate text-[13px] text-destructive").children(episode.job.reason),
  )
}

const row = <M>(props: LibraryProps, item: LibraryRow, h: Html.H<M>, emit: (e: LibraryEvents) => M) => {
  const { episode } = item
  const rowError = props.rowErrors[episode.id]
  if (props.edit?.episodeId === episode.id) {
    return h.li.key(episode.id).class("px-2 py-1").children(
      editEpisodeForm(props.edit, rowError, props.writes[episode.id] !== undefined, h,
        (action) => emit(LibraryEvents.Organize({ action }))),
    )
  }
  const isCurrent = Option.contains(props.currentEpisodeId, episode.id)
  const isPlaying = isCurrent && props.isCurrentPlaying
  const isPlayable = episode.chapters.length > 0
  const isReview = episode.job._tag === "Review"
  const isActionable = isPlayable || isReview
  const isArmed = props.armedDeletes.includes(episode.id)

  return h.li
    .key(episode.id)
    .class(
      cx(
        "group relative flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl sm:gap-x-3 px-2 py-2 transition-colors duration-150",
        isActionable && "hover:bg-accent",
        isCurrent && "bg-accent",
      ),
    )
    .children(
      h.button
        .attrs({
          type: "button",
          "aria-label": isReview
            ? `Review ${episode.title}`
            : isPlaying
              ? `Pause ${episode.title}`
              : `Play ${episode.title}`,
        })
        .disabled(!isActionable || props.writes[episode.id] === "progress")
        .on(
          "click",
          isReview
            ? emit(LibraryEvents.OpenedReview({ episodeId: episode.id }))
            : emit(LibraryEvents.Played({ episodeId: episode.id })),
        )
        .class(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left outline-none disabled:cursor-default before:absolute before:inset-0 before:rounded-xl focus-visible:before:ring-2 focus-visible:before:ring-ring",
        )
        .children(
          artwork(props, episode, isCurrent, isPlaying, h),
          rowTitle(item, h),
        ),
      (episode.job._tag !== "Ready" || item.progress.label === null) && jobStatus(episode, h),
      ...narrationActions(episode, h, emit),
      rowActions(props, item, h, emit),
      isArmed
        ? h.button
            .ref(DeleteConfirmRef.at(episode.id))
            .attr("type", "button")
            .disabled(props.writes[episode.id] !== undefined)
            .on("click", emit(LibraryEvents.ConfirmedDelete({ episodeId: episode.id })))
            .class(buttonClass({ variant: "destructive", size: "sm" }, "relative"))
            .children("Delete")
        : h.button
            .attrs({ type: "button", "aria-label": `Delete ${episode.title}` })
            .on("click", emit(LibraryEvents.ArmedDelete({ episodeId: episode.id })))
            .class(
              buttonClass(
                { size: "icon-sm" },
                "relative opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100",
              ),
            )
            .children(Icon.trash(h)),
      rowError !== undefined && h.span.attrs({ role: "alert", title: rowError })
        .class("w-full pl-[3.25rem] text-[13px] text-destructive").children(rowError),
    )
}

const SOURCE_ICON = { Url: Icon.link, Text: Icon.alignLeft, File: Icon.fileText } as const

const artwork = <M>(
  props: LibraryProps,
  episode: Episode,
  isCurrent: boolean,
  isPlaying: boolean,
  h: Html.H<M>,
) => {
  const isHoverPlay = episode.chapters.length > 0 && !isPlaying
  const sourceIcon = SOURCE_ICON[episode.source._tag]
  return h.span
    .class(
      "relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-accent text-muted-foreground",
    )
    .children(
      episode.coverUrl
        ? h.img
            .attrs({ src: props.origin + episode.coverUrl, alt: "" })
            .class("absolute inset-0 size-full object-cover")
        : !isPlaying &&
            sourceIcon(
              h,
              cx(
                "absolute size-4 transition-opacity duration-150",
                isHoverPlay && "group-hover:opacity-0",
                isCurrent && "opacity-0",
              ),
            ),
      isPlaying
        ? Icon.audioLines(h, "relative size-4.5 text-foreground")
        : isHoverPlay &&
            Icon.play(
              h,
              cx(
                "relative size-4 fill-current text-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100",
                isCurrent && "opacity-100",
              ),
            ),
    )
}

const STAGE: Record<Extract<JobState, { _tag: "Running" }>["stage"], string> = {
  extracting: "Reading",
  synthesizing: "Narrating",
  encoding: "Encoding",
  uploading: "Uploading",
}

const jobStatus = <M>(episode: Episode, h: Html.H<M>) => {
  const { job } = episode
  switch (job._tag) {
    case "Ready":
      return h.span
        .class("shrink-0 text-[13px] text-muted-foreground tabular-nums")
        .children(formatDuration(episode.durationMs ?? totalMs(episode.chapters)))
    case "Queued":
      return h.span.class("shrink-0 animate-pulse text-[13px] text-muted-foreground").children("Queued")
    case "Review":
      return reviewBadge(h)
    case "Running": {
      const fraction = job.total > 0 ? Math.min(1, job.done / job.total) : 0
      const detail =
        job.remainingMs !== null
          ? ` · ${formatDuration(job.remainingMs)} left`
          : job.stage === "synthesizing" && job.total > 0
            ? ` ${job.done}/${job.total}`
            : ""
      return h.span
        .class("flex min-w-28 shrink-0 flex-col items-end gap-1.5 text-[13px] text-muted-foreground tabular-nums")
        .children(
          h.span.class("whitespace-nowrap").children(STAGE[job.stage] + detail),
          h.span
            .attr("aria-hidden", "true")
            .class("h-0.5 w-full overflow-hidden rounded-full bg-faint")
            .children(
              h.span
                .class(
                  "block h-full origin-left rounded-full bg-foreground transition-transform duration-700 ease-out",
                )
                .style({ transform: `scaleX(${fraction})` }),
            ),
        )
    }
    case "Failed":
      return null
  }
}
