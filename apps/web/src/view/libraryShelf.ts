import { type Episode, type EpisodeId, type EpisodeProgress, type JobState } from "@fama/contracts"
import type { Html } from "@effect/ui/html"
import { Option } from "effect"
import { effectiveProgress, libraryProgress, type LibraryQuery } from "~/core/libraryFilter"
import { LibraryAction, type LibraryEdit } from "~/core/libraryOrganizeState"
import { hasText, totalMs } from "~/core/timeline"
import { formatDuration } from "~/lib/format"
import { buttonClass, cx } from "~/ui/button"
import { coverArt, coverKind } from "~/ui/coverArt"
import * as Icon from "~/ui/icon"
import { DeleteConfirmRef } from "~/ui/refs"
import { ContinueHero, MakingNowPanel } from "~/view/homeHero"
import type { ContinueHeroEvents, MakingNowEvents } from "~/view/homeHero"
import { EpisodeActions, editEpisodeForm } from "~/view/libraryControls"

type LibraryProgress = ReturnType<typeof libraryProgress>

/** One filtered episode, as `filterLibrary` stacks it. */
export interface LibraryRow {
  readonly episode: Episode
  readonly entry: EpisodeProgress | null
  readonly progress: LibraryProgress
}

/** What a shelf card and a list row read from the App. */
export interface ShelfProps {
  readonly currentEpisodeId: Option.Option<EpisodeId>
  readonly isCurrentPlaying: boolean
  readonly rowErrors: Readonly<Record<string, string>>
  readonly armedDeletes: ReadonlyArray<EpisodeId>
  readonly origin: string
  readonly edit: typeof LibraryEdit.Type | null
  readonly writes: Readonly<Record<string, "metadata" | "progress">>
  readonly stamping: Readonly<Record<string, number>>
}

/** Everything a shelf card and a list row ask the App to do. */
export interface ShelfCallbacks<M> {
  readonly onPlay: (episodeId: EpisodeId) => M
  readonly onOpenReader: (episodeId: EpisodeId) => M
  readonly onEdit: (episodeId: EpisodeId) => M
  readonly onOpenReview: (episodeId: EpisodeId) => M
  readonly onRetry: (episodeId: EpisodeId) => M
  readonly onNarrateAgain: (episodeId: EpisodeId) => M
  readonly onArmDelete: (episodeId: EpisodeId) => M
  readonly onConfirmDelete: (episodeId: EpisodeId) => M
  readonly onOrganize: (action: LibraryAction) => M
  readonly onQueue: (episodeId: EpisodeId, placement: "next" | "last") => M
  readonly onToggleReader: () => M
}

/** What the Home hero asks the App to do. */
export type HeroCallbacks<M> = Pick<
  ShelfCallbacks<M>,
  "onPlay" | "onOpenReader" | "onEdit" | "onOpenReview" | "onRetry"
>

const SHADOW = "shadow-[var(--shadow-border,0_0_0_1px_oklch(1_0_0/0.08))]"

const entryOf = (episode: Episode, localProgress: Readonly<Record<string, EpisodeProgress>>) =>
  effectiveProgress(episode, localProgress[episode.id])

const newestFirst = (a: Episode, b: Episode) => Date.parse(b.createdAt) - Date.parse(a.createdAt)

/** The episode to continue: the loaded one, else the newest one already started, else the newest. */
export const pickContinueEpisode = (
  episodes: ReadonlyArray<Episode>,
  currentEpisodeId: Option.Option<EpisodeId>,
  localProgress: Readonly<Record<string, EpisodeProgress>>,
): Episode | undefined => {
  const candidates = episodes.filter((episode) =>
    episode.archivedAt === null && episode.chapters.length > 0 &&
    !libraryProgress(episode, entryOf(episode, localProgress)).played
  )
  const current = candidates.find((episode) => Option.contains(currentEpisodeId, episode.id))
  if (current !== undefined) return current
  const started = candidates.filter((episode) => {
    const entry = entryOf(episode, localProgress)
    return entry !== null && entry.positionMs > 0
  })
  const resumed = started.toSorted((a, b) =>
    Date.parse(entryOf(b, localProgress)?.updatedAt ?? b.createdAt) -
    Date.parse(entryOf(a, localProgress)?.updatedAt ?? a.createdAt) || newestFirst(a, b)
  )[0]
  return resumed ?? candidates.toSorted(newestFirst)[0]
}

const heroEvent = <M>(event: ContinueHeroEvents, c: HeroCallbacks<M>): M => {
  switch (event._tag) {
    case "ClickedResume": return c.onPlay(event.episodeId)
    case "ClickedReadAlong": return c.onOpenReader(event.episodeId)
    case "ClickedEdit": return c.onEdit(event.episodeId)
  }
}

const makingNowEvent = <M>(event: MakingNowEvents, c: HeroCallbacks<M>): M => {
  switch (event._tag) {
    case "ClickedPlayReady": return c.onPlay(event.episodeId)
    case "ClickedReview": return c.onOpenReview(event.episodeId)
    case "ClickedRetry": return c.onRetry(event.episodeId)
  }
}

/** The episode the listener last touched, with the jobs in the works beside it. */
export const HomeHeroBand = <M>(
  props: Readonly<{
    episodes: ReadonlyArray<Episode>
    currentEpisodeId: Option.Option<EpisodeId>
    currentPositionMs: number | undefined
    isCurrentPlaying: boolean
    localProgress: Readonly<Record<string, EpisodeProgress>>
    origin: string
  }>,
  h: Html.H<M>,
  callbacks: HeroCallbacks<M>,
) => {
  const heroEpisode = pickContinueEpisode(props.episodes, props.currentEpisodeId, props.localProgress)
  const activeEpisodes = props.episodes.filter((episode) => episode.archivedAt === null && episode.job._tag !== "Ready")
  const isLoaded = heroEpisode !== undefined && Option.contains(props.currentEpisodeId, heroEpisode.id)
  const heroNode = heroEpisode === undefined ? null : ContinueHero(
    {
      episode: heroEpisode,
      positionMs: isLoaded
        ? (props.currentPositionMs ?? 0)
        : (entryOf(heroEpisode, props.localProgress)?.positionMs ?? 0),
      isPlaying: isLoaded && props.isCurrentPlaying,
      origin: props.origin,
      coverSlot: coverArt(h, {
        id: heroEpisode.id,
        title: heroEpisode.title,
        author: heroEpisode.author,
        kind: coverKind(heroEpisode.source),
        coverUrl: heroEpisode.coverUrl,
        origin: props.origin,
        className: "size-full",
      }),
    },
    h,
    (event) => heroEvent(event, callbacks),
  )
  const makingNode = activeEpisodes.length === 0
    ? null
    : MakingNowPanel({ episodes: activeEpisodes }, h, (event) => makingNowEvent(event, callbacks))
  if (heroNode === null && makingNode === null) return null
  const band = heroNode !== null && makingNode !== null
    ? h.div
      .class("mb-6 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,1fr)] xl:items-start")
      .children(heroNode, makingNode)
    : h.div.class("mb-6").children(heroNode, makingNode)
  return band
}

/** The progress line under a title, with its bar while the episode is unfinished. */
export const listeningProgress = <M>({ label, fraction, played }: LibraryProgress, h: Html.H<M>) =>
  label === null ? null : h.span.class("mt-1 flex max-w-52 items-center gap-2 text-xs text-muted-foreground").children(
    !played && h.span.attr("aria-hidden", "true").class("h-0.5 w-12 shrink-0 rounded-full bg-faint sm:w-20").children(
      h.span.class("block h-full origin-left rounded-full bg-muted-foreground").style({ transform: `scaleX(${fraction})` }),
    ),
    h.span.class("whitespace-nowrap").children(label),
  )

/** Status badge on a row whose job waits in Review. */
const reviewBadge = <M>(h: Html.H<M>) =>
  h.span
    .class(
      "inline-flex shrink-0 items-center gap-1 rounded-full border border-input bg-accent px-2.5 py-0.5 text-[13px] font-medium text-foreground",
    )
    .children("Review", Icon.chevronRight(h, "size-3.5 text-muted-foreground"))

const STAGE: Record<Extract<JobState, { _tag: "Running" }>["stage"], string> = {
  extracting: "Reading",
  synthesizing: "Narrating",
  encoding: "Encoding",
  uploading: "Uploading",
}

const progressBar = <M>(fraction: number, h: Html.H<M>) =>
  h.span.attr("aria-hidden", "true").class("h-0.5 w-full overflow-hidden rounded-full bg-faint").children(
    h.span
      .class("block h-full origin-left rounded-full bg-foreground transition-transform duration-700 ease-out")
      .style({ transform: `scaleX(${fraction})` }),
  )

/** The job of one episode: its length, its stage, or the badge of a review. */
export const jobStatus = <M>(episode: Episode, h: Html.H<M>) => {
  const { job } = episode
  switch (job._tag) {
    case "Ready":
      return h.span.class("shrink-0 text-[13px] text-muted-foreground tabular-nums")
        .children(formatDuration(episode.durationMs ?? totalMs(episode.chapters)))
    case "Queued":
      return h.span.class("shrink-0 animate-pulse text-[13px] text-muted-foreground").children("Queued")
    case "Review":
      return reviewBadge(h)
    case "Running": {
      const detail = job.remainingMs !== null
        ? ` · ${formatDuration(job.remainingMs)} left`
        : job.stage === "synthesizing" && job.total > 0 ? ` ${job.done}/${job.total}` : ""
      const fraction = job.total > 0 ? Math.min(1, job.done / job.total) : 0
      return h.span
        .class("flex w-full min-w-24 shrink-0 flex-col items-start gap-1.5 text-[13px] text-muted-foreground tabular-nums")
        .children(h.span.class("whitespace-nowrap").children(STAGE[job.stage] + detail), progressBar(fraction, h))
    }
    case "Failed":
      return null
  }
}

/** Narrate again for a Ready or Failed job, and Retry for a Failed one. */
export const narrationActions = <M>(episode: Episode, h: Html.H<M>, callbacks: ShelfCallbacks<M>) => [
  (episode.job._tag === "Ready" || episode.job._tag === "Failed") &&
    h.button.attrs({ type: "button", "aria-label": `Narrate again ${episode.title}`, title: "Narrate again" })
      .on("click", callbacks.onNarrateAgain(episode.id))
      .class(buttonClass({ size: "icon-sm" })).children(Icon.pencil(h)),
  episode.job._tag === "Failed" && h.button.attr("type", "button")
    .on("click", callbacks.onRetry(episode.id))
    .class(buttonClass({ variant: "outline", size: "sm" })).children(Icon.rotateCw(h), "Retry"),
]

/** The delete control: an armed confirm, or an icon that arms it. */
export const deleteControl = <M>(props: ShelfProps, episode: Episode, h: Html.H<M>, callbacks: ShelfCallbacks<M>) =>
  props.armedDeletes.includes(episode.id)
    ? h.button.ref(DeleteConfirmRef.at(episode.id)).attr("type", "button")
      .disabled(props.writes[episode.id] !== undefined)
      .on("click", callbacks.onConfirmDelete(episode.id))
      .class(buttonClass({ variant: "destructive", size: "sm" })).children("Delete")
    : h.button.attrs({ type: "button", "aria-label": `Delete ${episode.title}` })
      .on("click", callbacks.onArmDelete(episode.id))
      .class(buttonClass({ size: "icon-sm" })).children(Icon.trash(h))

/** The actions menu of one episode. */
export const rowActions = <M>(props: ShelfProps, item: LibraryRow, h: Html.H<M>, callbacks: ShelfCallbacks<M>) => {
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
  return EpisodeActions(h, {
    key: id,
    props: { title, busy: props.writes[id] !== undefined, items: actions },
    onEmit: {
      Picked: ({ value }) => {
        switch (value) {
          case "play-next": return callbacks.onQueue(id, "next")
          case "queue-last": return callbacks.onQueue(id, "last")
          case "edit": return callbacks.onOrganize(LibraryAction.Edit({ episodeId: id }))
          case "archive": return callbacks.onOrganize(LibraryAction.Archive({ episodeId: id }))
          case "mark": return callbacks.onOrganize(LibraryAction.Mark({ episodeId: id }))
          case "reader": return callbacks.onToggleReader()
          default: return undefined
        }
      },
    },
  })
}

const EMPTY_COPY = {
  Inbox: "Inbox is empty",
  Listening: "Nothing in progress",
  Finished: "Nothing finished",
  Archived: "Nothing archived",
}

/** No row matches the query: a hint, or the sleeping pan on a shelf with nothing in it. */
export const emptyLibrary = <M>(query: LibraryQuery, size: number, h: Html.H<M>) =>
  h.div.class("flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground").children(
    size === 0 && query.filter === "Inbox" && query.search.trim() === "" &&
      h.img.attrs({ src: "/pan-sleeping.png", alt: "", draggable: "false" }).class("size-40 select-none"),
    h.p.attr("role", "status").children(query.search.trim() ? "No matching episodes" : EMPTY_COPY[query.filter]),
  )

/** The 2:3 stage a shelf card rests its cover on, with the play or listening pill. */
const shelfStage = <M>(
  props: ShelfProps,
  episode: Episode,
  state: Readonly<{ isCurrent: boolean; isPlaying: boolean }>,
  h: Html.H<M>,
) =>
  h.div
    .class("relative flex aspect-[2/3] w-full items-end justify-center overflow-hidden rounded-xl bg-accent/40 p-2")
    .children(
      coverArt(h, {
        id: episode.id,
        title: episode.title,
        author: episode.author,
        kind: coverKind(episode.source),
        coverUrl: episode.coverUrl,
        origin: props.origin,
        className: cx("rounded-[8px] shadow-md", episode.source._tag === "File" ? "h-full" : "w-full"),
      }),
      (state.isPlaying || state.isCurrent) && h.span
        .class("absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-background/85 text-foreground")
        .children(state.isPlaying ? Icon.audioLines(h, "size-3.5") : Icon.play(h, "size-3 fill-current translate-x-[1px]")),
    )

const shelfCard = <M>(props: ShelfProps, item: LibraryRow, h: Html.H<M>, callbacks: ShelfCallbacks<M>) => {
  const { episode, progress } = item
  const rowError = props.rowErrors[episode.id]
  const isCurrent = Option.contains(props.currentEpisodeId, episode.id)
  const isPlaying = isCurrent && props.isCurrentPlaying
  const isReview = episode.job._tag === "Review"
  const isActionable = episode.chapters.length > 0 || isReview
  const label = isReview
    ? `Review ${episode.title}`
    : isPlaying ? `Pause ${episode.title}` : `Play ${episode.title}`
  return h.li.key(episode.id).attr("role", "listitem")
    .class(cx("group relative flex flex-col gap-2.5 rounded-2xl border border-transparent bg-surface p-3", SHADOW,
      isCurrent && "ring-1 ring-ring"))
    .children(
      h.button.attrs({ type: "button", "aria-label": label })
        .disabled(!isActionable || props.writes[episode.id] === "progress")
        .on("click", isReview ? callbacks.onOpenReview(episode.id) : callbacks.onPlay(episode.id))
        .class("flex w-full cursor-pointer flex-col text-left outline-none disabled:cursor-default")
        .children(
          shelfStage(props, episode, { isCurrent, isPlaying }, h),
          h.span.class("mt-2 block line-clamp-2 text-[14px] leading-snug font-medium text-foreground")
            .children(episode.title),
          episode.author !== null &&
            h.span.class("block truncate text-[13px] text-muted-foreground").children(episode.author),
          listeningProgress(progress, h),
          (episode.job._tag !== "Ready" || progress.label === null) && jobStatus(episode, h),
          episode.job._tag === "Failed" &&
            h.span.class("block truncate text-[13px] text-destructive").children(episode.job.reason),
        ),
      h.div.class("flex flex-wrap items-center justify-end gap-1").children(
        ...narrationActions(episode, h, callbacks),
        rowActions(props, item, h, callbacks),
        deleteControl(props, episode, h, callbacks),
      ),
      rowError !== undefined && h.span.attrs({ role: "alert", title: rowError })
        .class("text-[13px] text-destructive").children(rowError),
    )
}

const shelfItem = <M>(props: ShelfProps, item: LibraryRow, h: Html.H<M>, callbacks: ShelfCallbacks<M>) => {
  const edit = props.edit
  const { episode } = item
  return edit !== null && edit.episodeId === episode.id
    ? h.li.key(episode.id).class("col-span-full").children(
      editEpisodeForm(edit, props.rowErrors[episode.id], props.writes[episode.id] !== undefined, h, callbacks.onOrganize),
    )
    : shelfCard(props, item, h, callbacks)
}

/** The shelf: a grid of cover cards, with the edit form in place of its card. */
export const ShelfGrid = <M>(
  props: ShelfProps,
  rows: ReadonlyArray<LibraryRow>,
  h: Html.H<M>,
  callbacks: ShelfCallbacks<M>,
) => h.ul.class("grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4")
  .children(...rows.map((item) => shelfItem(props, item, h, callbacks)))
