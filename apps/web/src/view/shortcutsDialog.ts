import { Dialog } from "@effect/ui-kit"
import type { Html } from "@effect/ui/html"
import { buttonClass } from "~/ui/button"
import * as Icon from "~/ui/icon"

const baseShortcuts = [
  ["Play or pause", "Space"],
  ["Back 15 seconds", "←"],
  ["Forward 30 seconds", "→"],
  ["Decrease playback speed", "["],
  ["Increase playback speed", "]"],
  ["Toggle Read-along", "R"],
] as const

const tailShortcuts = [
  ["Toggle keyboard shortcuts", "?"],
  ["Close dialog", "Esc"],
] as const

const hasLibrarySearch = (): boolean =>
  typeof document !== "undefined" && document.getElementById("library-search") instanceof HTMLInputElement

const visibleShortcuts = (canBookmark: boolean): ReadonlyArray<readonly [string, string]> => [
  ...baseShortcuts,
  ...(canBookmark ? ([["Bookmark current moment", "B"]] as const) : []),
  ...(hasLibrarySearch() ? ([["Search Library", "/"]] as const) : []),
  ...tailShortcuts,
]

export const ShortcutsDialog = <M>(h: Html.H<M>, open: boolean, close: M, canBookmark: boolean) =>
  Dialog(h, {
    props: { id: "keyboard-shortcuts", open },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => close,
      Settled: () => undefined,
    },
    view: (dialog) =>
      dialog.portal(h.dialog)?.children(
        dialog.backdrop(h.div.class("fixed inset-0 z-50 bg-black/60")),
        dialog
          .popup(
            h.div.class(
              "fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover p-5 text-foreground shadow-xl outline-none",
            ),
          )
          .children(
            h.div.class("mb-3 flex items-center justify-between gap-3").children(
              dialog
                .initialFocus(dialog.title(h.h2).attr("tabindex", "-1"))
                .class("text-base font-semibold outline-none")
                .children("Keyboard shortcuts"),
              dialog
                .close(h.button.attr("aria-label", "Close").class(buttonClass({ size: "icon-sm" })))
                .children(Icon.x(h)),
            ),
            h.dl.class("divide-y divide-border text-sm").children(
              ...visibleShortcuts(canBookmark).map(([label, key]) =>
                h.div.class("flex items-center justify-between gap-3 py-1.5").children(
                  h.dt.children(label),
                  h.dd.children(
                    h.kbd.class("block min-w-7 rounded border border-border bg-accent px-1.5 py-0.5 text-center text-xs")
                      .children(key),
                  ),
                ),
              ),
            ),
          ),
      ) ?? h.span,
  })
