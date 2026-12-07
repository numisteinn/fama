import type { Bookmark, BookmarkId, Episode } from "@fama/contracts"
import { Dialog } from "@effect/ui-kit"
import type { Html } from "@effect/ui/html"
import type { EpisodeBookmarks } from "~/core/bookmarks"
import { chapterStartMs } from "~/core/timeline"
import { formatClock } from "~/lib/format"
import { buttonClass } from "~/ui/button"
import * as Icon from "~/ui/icon"

interface Actions<M> {
  close: M
  refresh: M
  export: M
  jump: (id: BookmarkId) => M
  delete: (id: BookmarkId) => M
  changeNote: (id: BookmarkId, draft: string) => M
  saveNote: (id: BookmarkId) => M
}

const bookmarkRow = <M>(
  h: Html.H<M>, episode: Episode, state: EpisodeBookmarks, bookmark: Bookmark, actions: Actions<M>,
) => {
  const time = formatClock(chapterStartMs(episode.chapters, bookmark.chapterIndex) + bookmark.offsetMs)
  const saved = bookmark.note ?? ""
  const draft = state.noteDrafts[bookmark.id] ?? saved
  const isPending = state.pendingEdits.includes(bookmark.id)
  return h.li.key(bookmark.id).class("grid gap-2 border-b border-border py-4 last:border-b-0").children(
    h.div.class("flex justify-between gap-2").children(
      h.button.attrs({ type: "button", "aria-label": `Jump to ${time}` })
        .class(buttonClass({ size: "sm", variant: "outline" }, "tabular-nums"))
        .on("click", actions.jump(bookmark.id))
        .children(time),
      h.button.attrs({ type: "button", "aria-label": `Delete Bookmark at ${time}` })
        .class(buttonClass({ size: "icon-sm" }, "hover:text-destructive"))
        .disabled(isPending)
        .on("click", actions.delete(bookmark.id))
        .children(Icon.trash(h)),
    ),
    bookmark.quote.length > 0 &&
      h.el("blockquote").attr("class", "border-l-2 border-border pl-3 text-sm leading-relaxed wrap-break-word").children(bookmark.quote),
    h.form.on("submit", actions.saveNote(bookmark.id)).class("flex items-end gap-2").children(
      h.textarea.attrs({ "aria-label": `Note at ${time}`, placeholder: "Note", maxlength: "4000", rows: "2" })
        .class("min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 py-1.5 text-base focus:border-ring sm:text-sm")
        .disabled(isPending)
        .value(draft)
        .on("input", ({ value }) => actions.changeNote(bookmark.id, value)),
      h.button.attr("type", "submit")
        .class(buttonClass({ size: "sm", variant: "outline" }))
        .disabled(isPending || draft.trim() === saved)
        .children("Save note"),
    ),
  )
}

export const BookmarksPanel = <M>(
  h: Html.H<M>, episode: Episode, open: boolean, state: EpisodeBookmarks, actions: Actions<M>,
) =>
  Dialog(h, {
    key: "bookmarks",
    props: { id: "bookmarks", open },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => actions.close,
      Settled: () => undefined,
    },
    view: (dialog) =>
      dialog.portal(h.dialog)?.children(
        dialog.backdrop(h.div.class("fixed inset-0 z-50 bg-black/60")),
        dialog.popup(h.div.class(
          "fixed inset-y-0 right-0 z-50 flex w-[min(100vw,28rem)] flex-col border-l border-border bg-popover text-foreground shadow-xl outline-none",
        )).children(
          h.header.class("flex items-center justify-between gap-2 border-b border-border px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]").children(
            dialog.initialFocus(dialog.title(h.h2).attr("tabindex", "-1"))
              .class("mr-auto text-base font-semibold outline-none").children("Bookmarks"),
            h.button.attr("type", "button")
              .class(buttonClass({ size: "sm", variant: "outline" }))
              .disabled(state.items.length === 0 || state.pendingEdits.length > 0)
              .on("click", actions.export)
              .children("Export Markdown"),
            dialog.close(h.button.attr("aria-label", "Close").class(buttonClass({ size: "icon-sm" }))).children(Icon.x(h)),
          ),
          h.div.class("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[env(safe-area-inset-bottom)]").children(
            state.loadError !== null && h.div.class("flex items-center justify-between gap-2 py-3").children(
              h.p.attr("role", "alert").class("text-sm text-destructive").children(state.loadError),
              h.button.attr("type", "button").class(buttonClass({ size: "sm", variant: "outline" }))
                .on("click", actions.refresh).children("Retry"),
            ),
            state.writeError !== null &&
              h.p.attr("role", "alert").class("py-3 text-sm text-destructive").children(state.writeError),
            state.items.length === 0 && state.loadError === null
              ? h.p.attr("role", "status").class("py-4 text-sm text-muted-foreground")
                .children(state.hasLoaded ? "No Bookmarks" : "Loading Bookmarks…")
              : h.ol.children(...state.items.map((item) => bookmarkRow(h, episode, state, item, actions))),
          ),
        ),
      ) ?? h.span,
  })
