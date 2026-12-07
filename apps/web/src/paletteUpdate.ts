import type { EpisodeId } from "@fama/contracts"
import { Command, Component } from "@effect/ui"
import { Effect, Option } from "effect"
import { FetchVoices } from "~/command"
import {
  type NavDestination,
  type PaletteContext,
  type PaletteItem,
  buildPaletteItems,
  filterPaletteItems,
  nextPaletteIndex,
} from "~/core/commandPalette"
import { queuedIds } from "~/core/queueState"
import { Theme, persistTheme, readTheme, toggleTheme } from "~/core/theme"
import { hasText } from "~/core/timeline"
import {
  bookmarkHandlers,
  ensurePronunciations,
  fetchAllBookmarks,
  openSettingsScreen,
  queueHandlers,
} from "~/featureHandlers"
import type { AppMessage } from "~/message"
import { type AppModel, Screen, current, episodes } from "~/model"
import { Player } from "~/playback/player"
import { runPlayer } from "~/playerGlue"
import { openReview } from "~/screenUpdate"
import { combine, type StepReturn } from "~/transition"

/** Remembers the chosen theme for the next load and paints it now. */
export const PersistTheme = Command.make(
  "app/PersistTheme",
  { args: { theme: Theme } },
  ({ theme }) =>
    Effect.sync(() => {
      persistTheme(theme)
      return Component.noop
    }),
)

export const shellDefaults = () => ({
  theme: readTheme(),
  isSidebarOpen: false,
  isCommandPaletteOpen: false,
  commandPaletteQuery: "",
  commandPaletteIndex: 0,
})

export const paletteContext = (model: AppModel): PaletteContext => {
  const loaded = current(model)
  return {
    episodes: episodes(model),
    hasLoadedPlayback: Option.isSome(loaded),
    isPlaying: model.playback._tag === "Loaded" && model.playback.isPlaying,
    canReadAlong: Option.exists(loaded, ({ episode }) => hasText(episode)),
    reviewCount: episodes(model).filter((episode) => episode.job._tag === "Review").length,
    queueCount: queuedIds(model.queue).length,
    theme: model.theme,
  }
}

export const visiblePaletteItems = (model: AppModel) =>
  filterPaletteItems(buildPaletteItems(paletteContext(model)), model.commandPaletteQuery)

const resetPalette = (model: AppModel): AppModel => ({
  ...model,
  isCommandPaletteOpen: false,
  commandPaletteQuery: "",
  commandPaletteIndex: 0,
})

const closePaletteAndSidebar = (model: AppModel): AppModel => ({
  ...resetPalette(model),
  isSidebarOpen: false,
})

type SmartShelf = Extract<AppMessage, { _tag: "SelectedSmartShelf" }>["shelf"]

const selectShelf = (model: AppModel, shelf: SmartShelf): StepReturn =>
  shelf === "Archive"
    ? {
        model: {
          ...model,
          screen: Screen.Library(),
          maybeReaderEpisodeId: Option.none(),
          libraryQuery: { ...model.libraryQuery, filter: "Archived", shelf: "All" },
        },
      }
    : {
        model: {
          ...model,
          screen: Screen.Library(),
          maybeReaderEpisodeId: Option.none(),
          libraryQuery: { ...model.libraryQuery, filter: "Inbox", shelf },
        },
      }

const goHome = (model: AppModel): StepReturn => ({
  model: {
    ...model,
    screen: Screen.Library(),
    maybeReaderEpisodeId: Option.none(),
    libraryQuery: { ...model.libraryQuery, filter: "Inbox", shelf: "All" },
  },
})

/** Read-along keeps `Review` mounted behind it, so unsaved edits survive. */
const goReadAlong = (model: AppModel): StepReturn =>
  Option.match(current(model), {
    onNone: () => ({ model }),
    onSome: ({ episode }) =>
      hasText(episode)
        ? {
            model: {
              ...model,
              maybeReaderEpisodeId: Option.some(episode.id),
              screen: model.screen._tag === "NarrateAgain" ? Screen.Library() : model.screen,
            },
          }
        : { model },
  })

const goNotebook = (model: AppModel): StepReturn =>
  fetchAllBookmarks({ ...model, screen: Screen.Notebook(), maybeReaderEpisodeId: Option.none() })

const goReview = (model: AppModel): StepReturn => {
  if (model.screen._tag === "Review") return { model: { ...model, maybeReaderEpisodeId: Option.none() } }
  const episode = episodes(model).find((item) => item.job._tag === "Review")
  return episode === undefined
    ? { model: { ...model, screen: Screen.Library(), maybeReaderEpisodeId: Option.none() } }
    : openReview(episode.id)(model)
}

const goVoices = (model: AppModel): StepReturn =>
  combine({ ...model, screen: Screen.Voices(), maybeReaderEpisodeId: Option.none() }, [
    ensurePronunciations,
    (stepModel) => ({
      model: stepModel,
      commands:
        stepModel.voices.length === 0
          ? [FetchVoices.make({ connection: stepModel.connection, generation: stepModel.connectionGeneration })]
          : [],
    }),
  ])

const goSettings = (model: AppModel): StepReturn => openSettingsScreen(model)

const destinations: { readonly [Destination in NavDestination]: (model: AppModel) => StepReturn } = {
  Home: goHome,
  ReadAlong: goReadAlong,
  Notebook: goNotebook,
  Review: goReview,
  Voices: goVoices,
  Settings: goSettings,
}

const navigateTo = (model: AppModel, destination: NavDestination): StepReturn => destinations[destination](model)

const applyThemeChoice = (model: AppModel, theme: Theme): StepReturn =>
  theme === model.theme ? { model } : { model: { ...model, theme }, commands: [PersistTheme.make({ theme })] }

const startFirstPlayable = (model: AppModel): StepReturn => {
  const episode = episodes(model).find(
    (item) => item.chapters.length > 0 && item.archivedAt === null && model.libraryWrites[item.id] !== "progress",
  )
  return episode === undefined ? { model } : runPlayer(model, Player.start(episode))
}

const playEpisode = (model: AppModel, episodeId: EpisodeId): StepReturn => {
  const episode = episodes(model).find((item) => item.id === episodeId)
  if (episode === undefined || model.libraryWrites[episode.id] === "progress") return { model }
  return runPlayer(model, Player.start(episode))
}

const executeTarget = (model: AppModel, item: PaletteItem): StepReturn => {
  const { target } = item
  switch (target._tag) {
    case "Navigate":
      return navigateTo(model, target.destination)
    case "TogglePlayPause":
      return Option.isSome(current(model)) ? runPlayer(model, Player.toggle) : startFirstPlayable(model)
    case "OpenUpNext":
      return queueHandlers(model).OpenedQueue()
    case "CaptureBookmark":
      return bookmarkHandlers(model).ClickedBookmark()
    case "ToggleTheme":
      return applyThemeChoice(model, toggleTheme(model.theme))
    case "PlayEpisode":
      return playEpisode(model, target.episodeId)
    case "ReviewEpisode":
      return openReview(target.episodeId)(model)
  }
}

const executePaletteIndex = (model: AppModel, index: number): StepReturn => {
  const item = visiblePaletteItems(model)[index]
  const closed = closePaletteAndSidebar(model)
  return item === undefined ? { model: closed } : executeTarget(closed, item)
}

const togglePalette = (model: AppModel): StepReturn =>
  model.isCommandPaletteOpen
    ? { model: resetPalette(model) }
    : {
        model: {
          ...resetPalette(model),
          isCommandPaletteOpen: true,
          isShortcutsOpen: false,
          isSidebarOpen: false,
        },
      }

type ShellTag =
  | "ClickedNavigate"
  | "SelectedSmartShelf"
  | "ChangedLibraryViewMode"
  | "ToggledTheme"
  | "SelectedTheme"
  | "ToggledMobileSidebar"
  | "ClosedMobileSidebar"
  | "ToggledCommandPalette"
  | "ClosedCommandPalette"
  | "ChangedCommandPaletteQuery"
  | "MovedCommandPaletteSelection"
  | "SelectedCommandPaletteIndex"
  | "SubmittedCommandPalette"
  | "ExecutedCommandPaletteItem"

type ShellHandlers = {
  [Tag in ShellTag]: (message: Extract<AppMessage, { _tag: Tag }>) => StepReturn
}

export const shellHandlers = (model: AppModel) => ({
  ClickedNavigate: ({ destination }) => navigateTo(closePaletteAndSidebar(model), destination),
  SelectedSmartShelf: ({ shelf }) => selectShelf(closePaletteAndSidebar(model), shelf),
  ChangedLibraryViewMode: ({ viewMode }) => ({
    model: { ...model, libraryQuery: { ...model.libraryQuery, viewMode } },
  }),
  ToggledTheme: () => applyThemeChoice(model, toggleTheme(model.theme)),
  SelectedTheme: ({ theme }) => applyThemeChoice(model, theme),
  ToggledMobileSidebar: () => ({ model: { ...model, isSidebarOpen: !model.isSidebarOpen } }),
  ClosedMobileSidebar: () => ({ model: { ...model, isSidebarOpen: false } }),
  ToggledCommandPalette: () => togglePalette(model),
  ClosedCommandPalette: () => ({ model: resetPalette(model) }),
  ChangedCommandPaletteQuery: ({ value }) => ({
    model: { ...model, commandPaletteQuery: value, commandPaletteIndex: 0 },
  }),
  MovedCommandPaletteSelection: ({ delta }) => ({
    model: {
      ...model,
      commandPaletteIndex: nextPaletteIndex(model.commandPaletteIndex, delta, visiblePaletteItems(model).length),
    },
  }),
  SelectedCommandPaletteIndex: ({ index }) => ({
    model: { ...model, commandPaletteIndex: Math.max(0, index) },
  }),
  SubmittedCommandPalette: () => executePaletteIndex(model, model.commandPaletteIndex),
  ExecutedCommandPaletteItem: ({ index }) => executePaletteIndex(model, index),
}) satisfies ShellHandlers
