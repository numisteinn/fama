import type { Episode, EpisodeId } from "@fama/contracts"
import { Dialog } from "@effect/ui-kit"
import type { Html } from "@effect/ui/html"
import { QueueOperation } from "~/core/queueState"
import { buttonClass } from "~/ui/button"
import * as Icon from "~/ui/icon"

export const UP_NEXT_DIALOG_ID = "up-next"
export const UP_NEXT_TRIGGER_ID = "up-next-trigger"

interface QueueRow {
  readonly id: EpisodeId
  readonly episode: Episode | undefined
  readonly isFirst: boolean
  readonly isLast: boolean
  readonly canPlay: boolean
}

interface UpNextDrawerProps {
  readonly open: boolean
  readonly isLoading: boolean
  readonly failure: string | null
  readonly ids: ReadonlyArray<EpisodeId>
  readonly episodes: ReadonlyArray<Episode>
  readonly writes: Readonly<Record<string, "metadata" | "progress">>
}

interface QueueActions<M> {
  readonly close: M
  readonly retry: M
  readonly change: (operation: QueueOperation) => M
  readonly play: (episodeId: EpisodeId) => M
}

const queueRow = <M>(h: Html.H<M>, row: QueueRow, actions: QueueActions<M>) => {
  const { id, episode } = row
  const title = episode?.title ?? "Unavailable episode"
  return h.li.key(id).class("flex min-h-14 items-center gap-2 py-2").children(
    h.button
      .attrs({ type: "button", "aria-label": `Play now ${title}`, title: "Play now" })
      .disabled(!row.canPlay)
      .on("click", actions.play(id))
      .class(buttonClass({ size: "icon" }))
      .children(Icon.play(h, "fill-current")),
    h.span.class("min-w-0 flex-1 break-words text-sm font-medium").children(title),
    h.div.class("flex shrink-0 items-center").children(
      h.button
        .attrs({ type: "button", "aria-label": `Move up ${title}`, title: "Move up" })
        .disabled(row.isFirst)
        .on("click", actions.change(QueueOperation.Move({ episodeId: id, direction: -1 })))
        .class(buttonClass({ size: "icon" }))
        .children(Icon.arrowUp(h)),
      h.button
        .attrs({ type: "button", "aria-label": `Move down ${title}`, title: "Move down" })
        .disabled(row.isLast)
        .on("click", actions.change(QueueOperation.Move({ episodeId: id, direction: 1 })))
        .class(buttonClass({ size: "icon" }))
        .children(Icon.arrowUp(h, "rotate-180")),
      h.button
        .attrs({ type: "button", "aria-label": `Remove ${title}`, title: "Remove" })
        .on("click", actions.change(QueueOperation.Remove({ episodeId: id })))
        .class(buttonClass({ size: "icon" }))
        .children(Icon.x(h)),
    ),
  )
}

const queueList = <M>(h: Html.H<M>, props: UpNextDrawerProps, actions: QueueActions<M>) => {
  const { ids, episodes, isLoading, failure, writes } = props
  const byId = new Map(episodes.map((episode) => [episode.id, episode]))
  return h.div.class("min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-5").children(
    failure !== null && h.div.class("flex items-center justify-between gap-3 py-3").children(
      h.p.attr("role", "alert").class("text-sm text-destructive").children(failure),
      h.button.attr("type", "button").on("click", actions.retry)
        .class(buttonClass({ variant: "outline", size: "sm" }, "shrink-0")).children("Reload queue"),
    ),
    ids.length > 0
      ? h.ol.class("divide-y divide-border").children(...ids.map((id, index) => {
          const episode = byId.get(id)
          return queueRow(h, {
            id,
            episode,
            isFirst: index === 0,
            isLast: index === ids.length - 1,
            canPlay: episode !== undefined && episode.chapters.length > 0 && writes[id] !== "progress",
          }, actions)
        }))
      : failure === null && h.p.attr("role", "status").class("py-6 text-sm text-muted-foreground")
        .children(isLoading ? "Loading Up Next…" : "Up Next is empty"),
  )
}

export const UpNextDrawer = <M>(h: Html.H<M>, props: UpNextDrawerProps, actions: QueueActions<M>) =>
  Dialog(h, {
    key: UP_NEXT_DIALOG_ID,
    props: { id: UP_NEXT_DIALOG_ID, triggerId: UP_NEXT_TRIGGER_ID, open: props.open },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => actions.close,
      Settled: () => undefined,
    },
    view: (dialog) =>
      dialog.portal(h.dialog)?.children(
        dialog.backdrop(h.div.class("fixed inset-0 z-50 bg-black/60")),
        dialog.popup(h.div.class(
          "fixed inset-y-0 right-0 z-50 grid h-dvh w-full max-w-md grid-rows-[auto_minmax(0,1fr)] border-l border-border bg-popover pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-foreground outline-none",
        )).children(
          h.div.class("flex items-center gap-2 border-b border-border px-4 py-3 sm:px-5").children(
            dialog.initialFocus(dialog.title(h.h2).attr("tabindex", "-1"))
              .class("mr-auto text-base font-semibold outline-none").children("Up Next"),
            props.ids.length > 0 && h.button.attr("type", "button")
              .on("click", actions.change(QueueOperation.Clear()))
              .class(buttonClass({ size: "sm" })).children("Clear queue"),
            dialog.close(h.button.attr("aria-label", "Close Up Next").class(buttonClass({ size: "icon" })))
              .children(Icon.x(h)),
          ),
          queueList(h, props, actions),
        ),
      ) ?? h.span,
  })
