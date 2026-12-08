import { UiSchema } from "@effect/ui"
import { Menu } from "@effect/ui-kit"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import {
  libraryFilters,
  librarySorts,
  type LibraryQuery,
  type LibraryViewMode,
} from "~/core/libraryFilter"
import { LibraryAction, type LibraryEdit } from "~/core/libraryOrganizeState"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"
import * as NavIcon from "~/ui/navIcons"
import { LibraryTitleRef } from "~/ui/refs"

const INPUT_CLASS = "h-9 min-w-0 rounded-lg border border-input bg-background px-3 text-base outline-none focus:border-ring sm:text-sm"

/** The shelf/list switch, drawn only when the App listens for the change. */
const viewToggle = <M>(change: (viewMode: LibraryViewMode) => M, selected: LibraryViewMode, h: Html.H<M>) => {
  const modeButton = (mode: LibraryViewMode, label: string, glyph: "grid" | "list") =>
    h.button
      .attrs({ type: "button", "aria-pressed": String(selected === mode) })
      .on("click", change(mode))
      .class(
        buttonClass(
          { size: "sm" },
          cx("rounded-[8px] px-2.5", selected === mode ? "bg-accent text-foreground" : "text-muted-foreground"),
        ),
      )
      .children(glyph === "grid" ? NavIcon.layoutGrid(h, "size-3.5") : NavIcon.list(h, "size-3.5"), label)
  return h.div
    .attrs({ role: "group", "aria-label": "Library view" })
    .class("inline-flex items-center gap-0.5 rounded-[11px] border border-border bg-surface p-[3px]")
    .children(modeButton("shelf", "Shelf", "grid"), modeButton("list", "List", "list"))
}

export const LibraryControls = <M>(
  query: LibraryQuery,
  counts: Readonly<Record<LibraryQuery["filter"], number>>,
  h: Html.H<M>,
  emit: (action: LibraryAction) => M,
  onViewMode?: (viewMode: LibraryViewMode) => M,
) => {
  const viewMode = query.viewMode ?? "shelf"

  return h.div.key("library-controls").class("mb-4 flex flex-col gap-2.5").children(
    h.div.class("relative flex items-center").children(
      h.input
        .attrs({ type: "search", id: "library-search", "aria-label": "Search library", placeholder: "Search library" })
        .value(query.search)
        .on("input", ({ value }) => emit(LibraryAction.Search({ value })))
        .class(cx(INPUT_CLASS, "w-full pr-10 [&::-webkit-search-cancel-button]:hidden")),
      query.search !== "" && h.button
        .attrs({ type: "button", "aria-label": "Clear search" })
        .on("click", emit(LibraryAction.Search({ value: "" })))
        .class(buttonClass({ size: "icon-sm" }, "absolute right-1"))
        .children(Icon.x(h)),
    ),
    h.div.class("flex flex-wrap items-center justify-between gap-2").children(
      h.div.attrs({ role: "group", "aria-label": "Listening status" }).class("flex flex-wrap items-center gap-1").children(
        ...libraryFilters.map((value) => {
          const selected = query.filter === value
          return h.button
            .key(value)
            .attrs({ type: "button", "aria-pressed": String(selected), "aria-label": value })
            .on("click", emit(LibraryAction.Filter({ value })))
            .class(buttonClass({ size: "sm" }, cx("rounded-full", selected && "bg-accent text-foreground")))
            .children(value, counts[value] > 0 && h.span
              .attr("aria-hidden", "true").class("text-xs text-muted-foreground tabular-nums")
              .children(String(counts[value])))
        }),
      ),
      h.div.class("flex items-center gap-2").children(
        h.select
          .attr("aria-label", "Sort library")
          .value(query.sort)
          .on("change", ({ value }) => {
            const sort = librarySorts.find((item) => item === value)
            return sort === undefined ? undefined : emit(LibraryAction.Sort({ value: sort }))
          })
          .class(cx(INPUT_CLASS, "h-8 px-2"))
          .children(...librarySorts.map((sort) => h.option.key(sort).attr("value", sort).children(sort))),
        onViewMode !== undefined && viewToggle(onViewMode, viewMode, h),
      ),
    ),
  )
}

export const editEpisodeForm = <M>(
  edit: typeof LibraryEdit.Type,
  error: string | undefined,
  busy: boolean,
  h: Html.H<M>,
  emit: (action: LibraryAction) => M,
) =>
  h.form
    .attr("aria-label", "Edit episode")
    .on("submit", emit(LibraryAction.SaveEdit()))
    .on("keydown", ({ key, composing }) => key === "Escape" && !composing ? emit(LibraryAction.CancelEdit()) : undefined)
    .class("flex w-full flex-col gap-2 rounded-xl border border-border bg-surface p-3")
    .children(
      h.div.class("grid gap-2 sm:grid-cols-2").children(
        h.label.class("flex flex-col gap-1 text-sm").children(
          "Title",
          h.input.ref(LibraryTitleRef).attr("type", "text").value(edit.title).disabled(busy)
            .on("input", ({ value }) => emit(LibraryAction.EditTitle({ value }))).class(INPUT_CLASS),
        ),
        h.label.class("flex flex-col gap-1 text-sm").children(
          "Author",
          h.input.attr("type", "text").value(edit.author).disabled(busy)
            .on("input", ({ value }) => emit(LibraryAction.EditAuthor({ value }))).class(INPUT_CLASS),
        ),
      ),
      error && h.span.attr("role", "alert").class("text-sm text-destructive").children(error),
      h.div.class("flex justify-end gap-1").children(
        h.button.attr("type", "button").disabled(busy).on("click", emit(LibraryAction.CancelEdit()))
          .class(buttonClass({ size: "sm" })).children("Cancel"),
        h.button.attr("type", "submit").disabled(busy)
          .class(buttonClass({ variant: "primary", size: "sm" })).children("Save"),
      ),
    )

const MenuMessage = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Picked: { value: Schema.String },
})

export const EpisodeActions = Html.component({
  name: "EpisodeActions",
  props: Schema.Struct({
    title: Schema.String,
    busy: Schema.Boolean,
    items: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String, disabled: Schema.Boolean })),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: MenuMessage,
  events: UiSchema.TaggedEnum({ Picked: { value: Schema.String } }),
}).make({
  init: () => ({ open: false }),
  update: {
    Opened: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false }),
    Picked: ($, { value }) => $.evolve({ open: false }).emit({ _tag: "Picked", value }),
  },
  view: (h, model) => Menu(h, {
    props: {
      open: model.open,
      items: h.props.items,
      side: "bottom",
      align: "end",
      sideOffset: 6,
      collisionPadding: 8,
      collisionAvoidance: { side: "flip" },
    },
    onEmit: {
      RequestedOpen: () => MenuMessage.Opened(),
      RequestedClose: () => MenuMessage.Closed(),
      Picked: ({ value }) => MenuMessage.Picked({ value }),
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
      Settled: () => undefined,
    },
    view: (menu) => h.span.class("contents").children(
      menu.trigger({
        element: h.button
          .attr("aria-label", `Actions for ${h.props.title}`)
          .disabled(h.props.busy)
          .class(buttonClass({ size: "icon-sm" })),
      }).children(h.span.attr("aria-hidden", "true").class("text-lg leading-none").children("⋯")),
      menu.mounted && menu.backdrop(h.div.class("fixed inset-0 z-40 m-0 border-0 bg-transparent p-0")),
      menu.mounted && menu.positioner(h.div.class("z-50 m-0 overflow-visible border-0 bg-transparent p-0")).children(
        menu.popup(h.div.class("min-w-40 rounded-xl border border-border bg-popover p-1 text-sm shadow-lg outline-none"))
          .children(...h.props.items.map(({ value, label }) =>
            menu.item({
              element: h.div.class("flex min-h-8 cursor-default items-center rounded-lg px-2.5 outline-none data-[highlighted]:bg-accent data-[disabled]:opacity-40"),
              value,
              closeOnClick: true,
            }).key(value).children(label),
          )),
      ),
    ),
  }),
})
