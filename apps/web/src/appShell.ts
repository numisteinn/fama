import type { Html } from "@effect/ui/html"
import { Option } from "effect"
import { playbackDialogs, queuedIds, settingsDialog, upNextDialog } from "~/appDialogs"
import { shelfCounts } from "~/core/libraryFilter"
import { chapterStartMs, hasText } from "~/core/timeline"
import { languageName, sortedVoices } from "~/core/voices"
import { formatClock } from "~/lib/format"
import { AppMessage } from "~/message"
import { type AppModel, Screen, current, episodes } from "~/model"
import { visiblePaletteItems } from "~/paletteUpdate"
import { buttonClass, cardClass } from "~/ui/button"
import * as NavIcon from "~/ui/navIcons"
import { CommandPalette } from "~/view/commandPalette"
import { UpNextButton } from "~/view/playerBar"
import { Sidebar } from "~/view/sidebar"

export { queuedIds }

const bookmarkTotal = (model: AppModel): number =>
  Object.values(model.bookmarkEpisodes).reduce((sum, entry) => sum + entry.items.length, 0)

/** What the add bar and the voice menus show for the chosen voice, as the model holds it. */
export const voiceMenuData = (model: AppModel) => {
  const selectedVoice = Option.flatMap(model.maybeVoice, (id) =>
    Option.fromNullishOr(model.voices.find((voice) => voice.id === id)),
  )
  return {
    voiceName: Option.match(selectedVoice, { onNone: () => "Auto", onSome: (voice) => voice.name }),
    selectedVoiceId: Option.getOrElse(Option.map(selectedVoice, (voice) => voice.id), () => ""),
    voiceOptions: [
      { value: "", name: "Auto" },
      ...sortedVoices(model.voices).map((voice) => ({
        value: voice.id,
        name: voice.name,
        group: languageName(voice.language),
        previewUrl: voice.previewUrl,
      })),
    ],
  }
}

/** The desktop rail and mobile drawer, driven by the model the shell shows. */
export const appSidebar = (h: Html.H<AppMessage>, model: AppModel) => {
  const loaded = current(model)
  const list = episodes(model)
  return Sidebar(
    h,
    {
      activeScreen: model.screen._tag,
      isReaderOpen: Option.isSome(model.maybeReaderEpisodeId),
      canReadAlong: Option.exists(loaded, ({ episode }) => hasText(episode)),
      currentClock: Option.match(loaded, {
        onNone: () => null,
        onSome: ({ playback, episode }) =>
          formatClock(chapterStartMs(episode.chapters, playback.chapter) + playback.offsetMs),
      }),
      activeFilter: model.libraryQuery.filter,
      activeShelf: model.libraryQuery.shelf ?? "All",
      counts: shelfCounts(list),
      reviewCount: list.filter((episode) => episode.job._tag === "Review").length,
      voiceCount: model.voices.length,
      bookmarkCount: bookmarkTotal(model),
      theme: model.theme,
      isMobileOpen: model.isSidebarOpen,
    },
    {
      navigate: (destination) => AppMessage.ClickedNavigate({ destination }),
      selectShelf: (shelf) => AppMessage.SelectedSmartShelf({ shelf }),
      toggleTheme: AppMessage.ToggledTheme(),
      openPalette: AppMessage.ToggledCommandPalette(),
      closeMobile: AppMessage.ClosedMobileSidebar(),
    },
  )
}

const shelfLabel = (shelf: string): string | null => {
  if (shelf === "Icelandic") return "Á íslensku"
  if (shelf === "Short") return "Under 20 min"
  return shelf === "Books" ? "Books & PDFs" : null
}

/** The Library crumb: the Archive view, the chosen shelf, or Home. */
const libraryLabel = (model: AppModel): string => {
  if (model.libraryQuery.filter === "Archived") return "Archive"
  return shelfLabel(model.libraryQuery.shelf ?? "All") ?? "Home"
}

/** What the top bar says the reader is looking at, Read-Along first because it covers the screen. */
const crumbLabel = (model: AppModel): string => {
  if (Option.isSome(model.maybeReaderEpisodeId)) return "Read-Along"
  return Screen.match(model.screen, {
    Library: () => libraryLabel(model),
    Review: () => "Review Studio",
    NarrateAgain: () => "Narrate Again",
    Notebook: () => "Notebook",
    Voices: () => "Voice Lab",
    Settings: () => "Feed & Settings",
  })
}

/** The bar above the screen: the mobile drawer trigger, the crumb, Up Next and the settings dialog. */
export const appTopBar = (
  h: Html.H<AppMessage>,
  model: AppModel,
  queueCount: number,
  hasActiveLoaded: boolean,
) =>
  h.header
    .class(
      "flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 pt-[env(safe-area-inset-top)] sm:px-6",
    )
    .children(
      h.div.class("flex min-w-0 items-center gap-3").children(
        h.button
          .attrs({ type: "button", "aria-label": "Open navigation" })
          .on("click", AppMessage.ToggledMobileSidebar())
          .class(buttonClass({ size: "icon-sm" }, "lg:hidden"))
          .children(NavIcon.menu(h)),
        h.nav.attrs({ "aria-label": "Breadcrumb" }).class("flex min-w-0 items-center gap-2 text-[13px]").children(
          h.span.class("shrink-0 text-muted-foreground").children("Fama"),
          h.span.attrs({ "aria-hidden": "true" }).class("shrink-0 text-muted-foreground/60").children("/"),
          h.strong.class("truncate font-semibold text-foreground").children(crumbLabel(model)),
        ),
      ),
      h.div.class("flex items-center gap-1").children(
        !hasActiveLoaded && UpNextButton(h, queueCount, model.queue.isOpen, AppMessage.OpenedQueue()),
        settingsDialog(h, model),
      ),
    )

const quantity = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

const heading = (h: Html.H<AppMessage>, text: string) =>
  h.h1.class("font-serif text-2xl font-medium tracking-[-0.015em] text-foreground").children(text)

const backHome = (h: Html.H<AppMessage>) =>
  h.button
    .attrs({ type: "button" })
    .on("click", AppMessage.ClickedNavigate({ destination: "Home" }))
    .class(buttonClass({ variant: "outline", size: "sm" }, "self-start"))
    .children("Back to Home")

const notebookView = (h: Html.H<AppMessage>, model: AppModel) =>
  h.section.class(cardClass("p-6 flex flex-col gap-4")).children(
    heading(h, "Notebook"),
    h.p.class("text-sm text-muted-foreground").children(quantity(bookmarkTotal(model), "bookmark", "bookmarks")),
    Option.isSome(current(model)) &&
      h.button
        .attrs({ type: "button" })
        .on("click", AppMessage.ToggledBookmarks())
        .class(buttonClass({ variant: "outline", size: "sm" }, "self-start"))
        .children("Open episode bookmarks"),
    backHome(h),
  )

const voicesView = (h: Html.H<AppMessage>, model: AppModel) =>
  h.section.class(cardClass("p-6 flex flex-col gap-4")).children(
    heading(h, "Voice Lab"),
    h.p.class("text-sm text-muted-foreground").children(
      quantity(model.voices.length, "registered voice", "registered voices"),
    ),
    h.button
      .attrs({ type: "button" })
      .on("click", AppMessage.RequestedOpenPronunciations())
      .class(buttonClass({ variant: "outline", size: "sm" }, "self-start"))
      .children("Pronunciation dictionary"),
    backHome(h),
  )

const themeChoice = (h: Html.H<AppMessage>, model: AppModel, theme: "dark" | "light", label: string) =>
  h.button
    .attrs({ type: "button", "aria-pressed": String(model.theme === theme) })
    .on("click", AppMessage.SelectedTheme({ theme }))
    .class(buttonClass({ variant: model.theme === theme ? "outline" : "ghost", size: "sm" }))
    .children(label)

const settingsView = (h: Html.H<AppMessage>, model: AppModel) =>
  h.section.class(cardClass("p-6 flex flex-col gap-4")).children(
    heading(h, "Feed, Devices & Settings"),
    h.div.class("flex flex-wrap items-center gap-2").children(
      themeChoice(h, model, "dark", "Dark Obsidian"),
      themeChoice(h, model, "light", "Cream Light"),
    ),
    h.div.class("flex flex-col gap-2").children(
      h.button
        .attrs({ type: "button" })
        .on("click", AppMessage.RequestedOpenSettings())
        .class(buttonClass({ variant: "outline", size: "sm" }, "self-start"))
        .children("Open connection & feed settings"),
      h.button
        .attrs({ type: "button" })
        .on("click", AppMessage.RequestedOpenPronunciations())
        .class(buttonClass({ variant: "outline", size: "sm" }, "self-start"))
        .children("Pronunciation dictionary"),
    ),
    backHome(h),
  )

/** The screens that hold no child component yet: Notebook, Voice Lab and Feed & Settings. */
export const placeholderScreen = (
  h: Html.H<AppMessage>,
  model: AppModel,
  kind: "Notebook" | "Voices" | "Settings",
) => {
  if (kind === "Notebook") return notebookView(h, model)
  return kind === "Voices" ? voicesView(h, model) : settingsView(h, model)
}

/** The dialogs over the shell: the player's, Up Next, and the ⌘K palette. */
export const appOverlays = (h: Html.H<AppMessage>, model: AppModel, queueIds: ReturnType<typeof queuedIds>) => [
  ...playbackDialogs(h, model),
  upNextDialog(h, model, queueIds),
  CommandPalette(
    h,
    {
      open: model.isCommandPaletteOpen,
      query: model.commandPaletteQuery,
      selectedIndex: model.commandPaletteIndex,
      items: visiblePaletteItems(model),
    },
    {
      close: AppMessage.ClosedCommandPalette(),
      query: (value) => AppMessage.ChangedCommandPaletteQuery({ value }),
      move: (delta) => AppMessage.MovedCommandPaletteSelection({ delta }),
      select: (index) => AppMessage.SelectedCommandPaletteIndex({ index }),
      submit: AppMessage.SubmittedCommandPalette(),
      execute: (index) => AppMessage.ExecutedCommandPaletteItem({ index }),
    },
  ),
]
