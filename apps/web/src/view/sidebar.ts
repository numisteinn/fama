import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import type { NavDestination } from "~/core/commandPalette"
import type { LibraryShelf, ShelfCounts } from "~/core/libraryFilter"
import type { Theme } from "~/core/theme"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"
import * as NavIcon from "~/ui/navIcons"

/** The shelf keys the sidebar offers: the library shelves plus the Archive view. */
export type SmartShelfKey = "All" | "Icelandic" | "Short" | "Books" | "Archive"

export interface SidebarProps {
  readonly activeScreen: "Library" | "Review" | "NarrateAgain" | "Notebook" | "Voices" | "Settings"
  readonly isReaderOpen: boolean
  readonly canReadAlong: boolean
  readonly currentClock: string | null
  readonly activeFilter: "Inbox" | "Listening" | "Finished" | "Archived"
  readonly activeShelf: LibraryShelf
  readonly counts: ShelfCounts
  readonly reviewCount: number
  readonly voiceCount: number
  readonly bookmarkCount: number
  readonly theme: Theme
  readonly isMobileOpen: boolean
}

export interface SidebarActions<M> {
  readonly navigate: (destination: NavDestination) => M
  readonly selectShelf: (shelf: SmartShelfKey) => M
  readonly toggleTheme: M
  readonly openPalette: M
  readonly closeMobile: M
}

interface NavRowOptions<M> {
  readonly label: string
  readonly active: boolean
  readonly disabled?: boolean
  readonly message: M
  readonly icon: (className: string, filled: boolean) => View.Input<M>
  readonly trailing: View.Input<M>
}

const navRow = <M>(h: Html.H<M>, options: NavRowOptions<M>) =>
  h.button
    .attrs({
      type: "button",
      "aria-label": options.label,
      ...(options.active ? { "aria-current": "page" } : {}),
    })
    .disabled(options.disabled === true)
    .on("click", options.message)
    .class(cx(
      "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-[9px] border px-2.5 text-left text-[13.5px] font-medium transition-colors",
      options.active
        ? "border-border bg-surface-2 text-foreground"
        : "border-transparent text-muted-foreground hover:bg-surface hover:text-foreground",
      "disabled:pointer-events-none disabled:opacity-45",
    ))
    .children(
      options.icon(
        cx("size-4 shrink-0", options.active ? "text-brand" : "text-muted-foreground"),
        options.active,
      ),
      h.span.class("truncate").children(options.label),
      options.trailing,
    )

const sectionLabel = <M>(h: Html.H<M>, label: string) =>
  h.div
    .class("px-2.5 pb-1 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/75")
    .children(label)

const countLabel = <M>(h: Html.H<M>, value: number) =>
  h.span.class("ml-auto font-mono text-[11px] text-muted-foreground tabular-nums").children(String(value))

const reviewPill = <M>(h: Html.H<M>, value: number) =>
  h.span
    .class("ml-auto rounded-full bg-brand px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-brand-ink")
    .children(String(value))

const brandRow = <M>(
  h: Html.H<M>,
  props: SidebarProps,
  actions: SidebarActions<M>,
  showClose: boolean,
) =>
  h.div.class("flex items-center justify-between gap-2 px-2 pt-0.5").children(
    h.button
      .attrs({ type: "button" })
      .on("click", actions.navigate("Home"))
      .class(
        "flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )
      .children(
        NavIcon.brandEar(h, "h-6 w-[22px] text-brand"),
        h.span.class("font-serif text-[21px] font-medium leading-none tracking-[-0.02em] text-foreground")
          .children("fama"),
      ),
    h.div.class("flex items-center gap-1").children(
      h.button
        .attrs({ type: "button", "aria-label": "Toggle theme" })
        .on("click", actions.toggleTheme)
        .class(buttonClass({ size: "icon-sm" }))
        .children(props.theme === "dark" ? NavIcon.sun(h) : NavIcon.moon(h)),
      showClose &&
        h.button
          .attrs({ type: "button", "aria-label": "Close navigation" })
          .on("click", actions.closeMobile)
          .class(buttonClass({ size: "icon-sm" }))
          .children(Icon.x(h)),
    ),
  )

const paletteTrigger = <M>(h: Html.H<M>, actions: SidebarActions<M>) =>
  h.button
    .attrs({ type: "button", "aria-label": "Open command palette" })
    .on("click", actions.openPalette)
    .class(
      "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-input bg-surface pl-2.5 pr-2 text-[13px] text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground",
    )
    .children(
      h.span.class("flex items-center gap-2").children(
        NavIcon.search(h, "size-3.5 shrink-0", { strokeWidth: 1.5 }),
        h.span.children("Jump or run…"),
      ),
      h.kbd
        .class("rounded-[5px] border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] leading-tight text-muted-foreground")
        .children("⌘K"),
    )

const homeActive = (props: SidebarProps): boolean =>
  !props.isReaderOpen &&
  props.activeScreen === "Library" &&
  props.activeFilter === "Inbox" &&
  props.activeShelf === "All"

const listenNav = <M>(h: Html.H<M>, props: SidebarProps, actions: SidebarActions<M>) =>
  h.nav.attrs({ "aria-label": "Listen" }).class("flex flex-col gap-0.5").children(
    sectionLabel(h, "Listen"),
    navRow(h, {
      label: "Home",
      active: homeActive(props),
      message: actions.navigate("Home"),
      icon: (className, filled) => NavIcon.home(h, className, { filled }),
      trailing: countLabel(h, props.counts.All),
    }),
    navRow(h, {
      label: "Read-Along",
      active: props.isReaderOpen,
      disabled: !props.canReadAlong,
      message: actions.navigate("ReadAlong"),
      icon: (className, filled) => NavIcon.bookOpen(h, className, { filled }),
      trailing: props.currentClock !== null
        ? h.span.class("ml-auto font-mono text-[11px] text-muted-foreground tabular-nums")
          .children(props.currentClock)
        : false,
    }),
    navRow(h, {
      label: "Notebook",
      active: !props.isReaderOpen && props.activeScreen === "Notebook",
      message: actions.navigate("Notebook"),
      icon: (className, filled) => NavIcon.bookmark(h, className, { filled }),
      trailing: props.bookmarkCount > 0 ? countLabel(h, props.bookmarkCount) : false,
    }),
  )

const makeNav = <M>(h: Html.H<M>, props: SidebarProps, actions: SidebarActions<M>) =>
  h.nav.attrs({ "aria-label": "Make" }).class("flex flex-col gap-0.5").children(
    sectionLabel(h, "Make"),
    navRow(h, {
      label: "Review Studio",
      active: !props.isReaderOpen && props.activeScreen === "Review",
      message: actions.navigate("Review"),
      icon: (className, filled) => NavIcon.listChecks(h, className, { filled }),
      trailing: props.reviewCount > 0 ? reviewPill(h, props.reviewCount) : false,
    }),
    navRow(h, {
      label: "Voice Lab",
      active: !props.isReaderOpen && props.activeScreen === "Voices",
      message: actions.navigate("Voices"),
      icon: (className, filled) => NavIcon.audioWaveform(h, className, { filled }),
      trailing: props.voiceCount > 0 ? countLabel(h, props.voiceCount) : false,
    }),
  )

const shelfActive = (props: SidebarProps, shelf: SmartShelfKey): boolean =>
  !props.isReaderOpen &&
  props.activeScreen === "Library" &&
  (shelf === "Archive"
    ? props.activeFilter === "Archived"
    : props.activeFilter !== "Archived" && props.activeShelf === shelf)

const shelfEntries = (counts: ShelfCounts) => [
  { label: "Á íslensku", shelf: "Icelandic", dot: "bg-ice", count: counts.Icelandic },
  { label: "Under 20 min", shelf: "Short", dot: "bg-brand", count: counts.Short },
  { label: "Books & PDFs", shelf: "Books", dot: "bg-spruce", count: counts.Books },
  { label: "Archive", shelf: "Archive", dot: "bg-muted-foreground/60", count: counts.Archived },
] as const

const shelfNav = <M>(h: Html.H<M>, props: SidebarProps, actions: SidebarActions<M>) =>
  h.nav.attrs({ "aria-label": "Smart Shelves" }).class("flex flex-col gap-0.5").children(
    sectionLabel(h, "Smart Shelves"),
    ...shelfEntries(props.counts).map((entry) =>
      navRow(h, {
        label: entry.label,
        active: shelfActive(props, entry.shelf),
        message: actions.selectShelf(entry.shelf),
        icon: () => h.span.attrs({ "aria-hidden": "true" }).class(cx("mx-1 size-[7px] shrink-0 rounded-full", entry.dot)),
        trailing: countLabel(h, entry.count),
      }),
    ),
  )

const footerNav = <M>(h: Html.H<M>, props: SidebarProps, actions: SidebarActions<M>) =>
  h.div.class("mt-auto flex flex-col gap-0.5 border-t border-border pt-3").children(
    navRow(h, {
      label: "Feed & Settings",
      active: !props.isReaderOpen && props.activeScreen === "Settings",
      message: actions.navigate("Settings"),
      icon: (className, filled) => NavIcon.rss(h, className, { filled }),
      trailing: false,
    }),
  )

const sidebarContent = <M>(
  h: Html.H<M>,
  props: SidebarProps,
  actions: SidebarActions<M>,
  showClose: boolean,
): ReadonlyArray<View.Input<M>> => [
  brandRow(h, props, actions, showClose),
  paletteTrigger(h, actions),
  listenNav(h, props, actions),
  makeNav(h, props, actions),
  shelfNav(h, props, actions),
  footerNav(h, props, actions),
]

/** The desktop rail and, when it is open, the mobile drawer, around the same navigation. */
export const Sidebar = <M>(h: Html.H<M>, props: SidebarProps, actions: SidebarActions<M>) => [
  h.aside
    .attrs({ "aria-label": "Primary navigation" })
    .class(
      "hidden lg:flex lg:sticky lg:top-0 lg:h-dvh lg:w-[244px] lg:shrink-0 lg:flex-col gap-4 overflow-y-auto overscroll-contain border-r border-border bg-rail px-3 py-4",
    )
    .children(...sidebarContent(h, props, actions, false)),
  props.isMobileOpen &&
    h.div.class("fixed inset-0 z-50 flex lg:hidden").children(
      h.button
        .attrs({ type: "button", "aria-label": "Close navigation" })
        .on("click", actions.closeMobile)
        .class("fixed inset-0 bg-black/60"),
      h.aside
        .attrs({ "aria-label": "Mobile navigation" })
        .class(
          "relative z-10 flex h-full w-[260px] max-w-[85vw] flex-col gap-4 overflow-y-auto overscroll-contain border-r border-border bg-rail px-3 py-4 shadow-[var(--shadow-float)]",
        )
        .children(...sidebarContent(h, props, actions, true)),
    ),
]
