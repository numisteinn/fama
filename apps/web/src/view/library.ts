import { EpisodeId, type Episode, type EpisodeProgress } from "@fama/contracts"
import { UiSchema } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Option, Schema } from "effect"
import { type ApiFailure } from "~/core/api"
import { LibraryViewMode, filterLibrary, type LibraryQuery } from "~/core/libraryFilter"
import { QueueOperation } from "~/core/queueState"
import { LibraryAction } from "~/core/libraryOrganizeState"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"
import { FirstRunEmpty } from "~/view/homeHero"
import { LibraryControls, editEpisodeForm } from "~/view/libraryControls"
import {
  HomeHeroBand,
  ShelfGrid,
  deleteControl,
  emptyLibrary,
  jobStatus,
  listeningProgress,
  narrationActions,
  rowActions,
  type LibraryRow,
  type ShelfCallbacks,
  type ShelfProps,
} from "~/view/libraryShelf"

/** What the library view needs, computed by the App. */
export interface LibraryProps extends ShelfProps {
  readonly episodes: Option.Option<ReadonlyArray<Episode>>
  readonly maybeLibraryFailure: Option.Option<ApiFailure>
  readonly currentPositionMs?: number
  readonly query: LibraryQuery
  readonly localProgress: Readonly<Record<string, EpisodeProgress>>
}

export const LibraryEvents = UiSchema.TaggedEnum({
  ClickedTryAgain: {},
  Played: { episodeId: EpisodeId },
  OpenedReview: { episodeId: EpisodeId },
  OpenedNarrateAgain: { episodeId: EpisodeId },
  OpenedReader: { episodeId: EpisodeId },
  Retried: { episodeId: EpisodeId },
  ArmedDelete: { episodeId: EpisodeId },
  ConfirmedDelete: { episodeId: EpisodeId },
  ToggledReader: {},
  ChangedViewMode: { viewMode: LibraryViewMode },
  PickedPresetUrl: { url: Schema.String },
  ClickedUploadFile: {},
  Organize: { action: LibraryAction },
  ChangedQueue: { operation: QueueOperation },
})
export type LibraryEvents = typeof LibraryEvents.Type

/** What each Library control asks the App to do. */
const libraryCallbacks = <M>(emit: (e: LibraryEvents) => M): ShelfCallbacks<M> => ({
  onPlay: (episodeId) => emit(LibraryEvents.Played({ episodeId })),
  onOpenReader: (episodeId) => emit(LibraryEvents.OpenedReader({ episodeId })),
  onEdit: (episodeId) => emit(LibraryEvents.Organize({ action: LibraryAction.Edit({ episodeId }) })),
  onOpenReview: (episodeId) => emit(LibraryEvents.OpenedReview({ episodeId })),
  onRetry: (episodeId) => emit(LibraryEvents.Retried({ episodeId })),
  onNarrateAgain: (episodeId) => emit(LibraryEvents.OpenedNarrateAgain({ episodeId })),
  onArmDelete: (episodeId) => emit(LibraryEvents.ArmedDelete({ episodeId })),
  onConfirmDelete: (episodeId) => emit(LibraryEvents.ConfirmedDelete({ episodeId })),
  onOrganize: (action) => emit(LibraryEvents.Organize({ action })),
  onQueue: (episodeId, placement) =>
    emit(LibraryEvents.ChangedQueue({ operation: QueueOperation.Add({ episodeId, placement }) })),
  onToggleReader: () => emit(LibraryEvents.ToggledReader()),
})

/** Home with nothing on the shelf yet: a sample essay per language, or a file. */
const firstRun = <M>(h: Html.H<M>, emit: (e: LibraryEvents) => M) =>
  h.section.attr("aria-label", "Library").children(
    FirstRunEmpty({}, h, (event) =>
      event._tag === "ClickedPresetUrl"
        ? emit(LibraryEvents.PickedPresetUrl({ url: event.url }))
        : emit(LibraryEvents.ClickedUploadFile())),
  )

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
      const isDefaultInbox = props.query.filter === "Inbox" && props.query.search.trim() === "" &&
        (props.query.shelf ?? "All") === "All"
      if (list.length === 0 && isDefaultInbox) return firstRun(h, emit)
      const { rows, counts } = filterLibrary(list, props.localProgress, props.query)
      const callbacks = libraryCallbacks(emit)
      return h.section.attr("aria-label", "Library").children(
        isDefaultInbox && HomeHeroBand(
          {
            episodes: list,
            currentEpisodeId: props.currentEpisodeId,
            currentPositionMs: props.currentPositionMs,
            isCurrentPlaying: props.isCurrentPlaying,
            localProgress: props.localProgress,
            origin: props.origin,
          },
          h,
          callbacks,
        ),
        LibraryControls(
          props.query,
          counts,
          h,
          (action) => emit(LibraryEvents.Organize({ action })),
          (viewMode) => emit(LibraryEvents.ChangedViewMode({ viewMode })),
        ),
        rows.length === 0 ? emptyLibrary(props.query, list.length, h)
          : (props.query.viewMode ?? "shelf") === "shelf"
            ? ShelfGrid(props, rows, h, callbacks)
            : h.ul.class("-mx-2 flex flex-col").children(...rows.map((item) => row(props, item, h, callbacks))),
      )
    },
  })

const rowTitle = <M>(item: LibraryRow, h: Html.H<M>) => {
  const { episode, progress } = item
  return h.span.class("min-w-0 flex-1").children(
    h.span.class("block truncate text-[15px] leading-snug").children(episode.title),
    episode.author !== null && h.span.class("block truncate text-[13px] text-muted-foreground").children(episode.author),
    listeningProgress(progress, h),
    episode.job._tag === "Failed" && h.span.class("block truncate text-[13px] text-destructive").children(episode.job.reason),
  )
}

const row = <M>(props: LibraryProps, item: LibraryRow, h: Html.H<M>, callbacks: ShelfCallbacks<M>) => {
  const { episode } = item
  const rowError = props.rowErrors[episode.id]
  const edit = props.edit
  if (edit !== null && edit.episodeId === episode.id) {
    return h.li.key(episode.id).attr("role", "listitem").class("px-2 py-1").children(
      editEpisodeForm(edit, rowError, props.writes[episode.id] !== undefined, h, callbacks.onOrganize),
    )
  }
  const isCurrent = Option.contains(props.currentEpisodeId, episode.id)
  const isPlaying = isCurrent && props.isCurrentPlaying
  const isPlayable = episode.chapters.length > 0
  const isReview = episode.job._tag === "Review"
  const isActionable = isPlayable || isReview

  return h.li
    .key(episode.id)
    .attr("role", "listitem")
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
          isReview ? callbacks.onOpenReview(episode.id) : callbacks.onPlay(episode.id),
        )
        .class(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left outline-none disabled:cursor-default before:absolute before:inset-0 before:rounded-xl focus-visible:before:ring-2 focus-visible:before:ring-ring",
        )
        .children(
          artwork(props, episode, isCurrent, isPlaying, h),
          rowTitle(item, h),
        ),
      (episode.job._tag !== "Ready" || item.progress.label === null) && jobStatus(episode, h),
      ...narrationActions(episode, h, callbacks),
      rowActions(props, item, h, callbacks),
      deleteControl(props, episode, h, callbacks),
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
