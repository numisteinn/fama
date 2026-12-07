import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Dialog } from "@effect/ui-kit"
import type { PaletteCategory, PaletteItem } from "~/core/commandPalette"
import { cx } from "~/ui/button"
import * as NavIcon from "~/ui/navIcons"

export const COMMAND_PALETTE_DIALOG_ID = "command-palette"

export interface CommandPaletteProps {
  readonly open: boolean
  readonly query: string
  readonly selectedIndex: number
  readonly items: ReadonlyArray<PaletteItem>
}

export interface CommandPaletteActions<M> {
  readonly close: M
  readonly query: (value: string) => M
  readonly move: (delta: -1 | 1) => M
  readonly select: (index: number) => M
  readonly submit: M
  readonly execute: (index: number) => M
}

interface PaletteRowOptions<M> {
  readonly item: PaletteItem
  readonly index: number
  readonly active: boolean
  readonly actions: CommandPaletteActions<M>
}

const paletteRow = <M>(h: Html.H<M>, options: PaletteRowOptions<M>) =>
  h.button
    .key(options.item.id)
    .attrs({
      type: "button",
      role: "option",
      "aria-selected": options.active ? "true" : "false",
    })
    .on("click", options.actions.execute(options.index))
    .on("mouseenter", options.actions.select(options.index))
    .class(cx(
      "flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] px-2.5 py-2 text-left text-[13px] transition-colors",
      options.active ? "bg-surface-2 text-foreground" : "text-foreground/90 hover:bg-surface-2",
    ))
    .children(
      h.div.class("flex min-w-0 flex-col").children(
        h.span.class("truncate").children(options.item.label),
        options.item.subtitle !== undefined &&
          h.span.class("truncate text-xs text-muted-foreground").children(options.item.subtitle),
      ),
      options.item.hint !== undefined &&
        h.kbd
          .class("shrink-0 rounded-[5px] border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground")
          .children(options.item.hint),
    )

const groupHeading = <M>(h: Html.H<M>, category: PaletteCategory) =>
  h.div
    .class("px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/75")
    .children(category)

const clampedIndex = (selectedIndex: number, length: number): number => {
  if (length === 0) return -1
  return ((selectedIndex % length) + length) % length
}

const paletteList = <M>(
  h: Html.H<M>,
  props: CommandPaletteProps,
  actions: CommandPaletteActions<M>,
): View.Input<M> => {
  const container = h.div
    .attrs({ id: "command-palette-list", role: "listbox" })
    .class("mt-1.5 flex max-h-[min(22rem,55dvh)] flex-col gap-0.5 overflow-y-auto overscroll-contain")

  if (props.items.length === 0) {
    return container.children(
      h.p.attr("role", "status").class("px-3 py-6 text-center text-sm text-muted-foreground")
        .children("No matching commands or episodes"),
    )
  }

  const activeIndex = clampedIndex(props.selectedIndex, props.items.length)
  const rows: Array<View.Input<M>> = []
  let category: PaletteCategory | null = null
  props.items.forEach((item, index) => {
    if (item.category !== category) {
      rows.push(groupHeading(h, item.category))
      category = item.category
    }
    rows.push(paletteRow(h, { item, index, active: index === activeIndex, actions }))
  })
  return container.children(...rows)
}

/** The ⌘K palette: one search field over navigation rows, actions and episodes. */
export const CommandPalette = <M>(
  h: Html.H<M>,
  props: CommandPaletteProps,
  actions: CommandPaletteActions<M>,
) =>
  Dialog(h, {
    key: COMMAND_PALETTE_DIALOG_ID,
    props: { id: COMMAND_PALETTE_DIALOG_ID, open: props.open },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => actions.close,
      Settled: () => undefined,
    },
    view: (dialog) =>
      dialog.portal(h.dialog)?.children(
        dialog.backdrop(h.div.class("fixed inset-0 z-50 bg-black/60 backdrop-blur-xs")),
        dialog.popup(
          h.div.class(
            "fixed top-[12dvh] left-1/2 z-50 w-[min(35rem,calc(100vw-2rem))] -translate-x-1/2 rounded-[18px] border border-transparent bg-surface p-2 text-foreground shadow-[var(--shadow-float)] outline-none",
          ),
        ).children(
          dialog.title(h.h2.class("sr-only")).children("Command palette"),
          h.div.class("flex items-center gap-2.5 border-b border-border px-3 py-2").children(
            NavIcon.search(h, "size-4 shrink-0 text-brand"),
            dialog.initialFocus(
              h.input
                .attrs({
                  type: "search",
                  role: "combobox",
                  "aria-label": "Search episodes, screens, or commands",
                  "aria-expanded": "true",
                  "aria-controls": "command-palette-list",
                  "aria-autocomplete": "list",
                  placeholder: "Search episodes, screens, or commands…",
                })
                .value(props.query)
                .on("input", ({ value }) => actions.query(value))
                .on("keydown", ({ key, composing }) => {
                  if (composing) return undefined
                  if (key === "ArrowDown") return actions.move(1)
                  if (key === "ArrowUp") return actions.move(-1)
                  return key === "Enter" ? actions.submit : undefined
                }, { preventDefault: true })
                .class(
                  "min-w-0 flex-1 border-0 bg-transparent text-[14.5px] text-foreground placeholder:text-muted-foreground outline-none [&::-webkit-search-cancel-button]:hidden",
                ),
            ),
            h.kbd
              .class("rounded-[5px] border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground")
              .children("Esc"),
          ),
          paletteList(h, props, actions),
        ),
      ) ?? h.span,
  })
