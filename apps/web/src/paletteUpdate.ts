import type { EpisodeId } from "@fama/contracts"
import { Option } from "effect"
import { PersistTheme, readTheme } from "~/browser/theme"
import { type PaletteItem, nextPaletteIndex } from "~/core/commandPalette"
import { type Theme, toggleTheme } from "~/core/theme"
import { bookmarkHandlers, queueHandlers } from "~/featureHandlers"
import type { AppMessage } from "~/message"
import { type AppModel, current, episodes } from "~/model"
import { navigateTo, selectShelf } from "~/navigationUpdate"
import { visiblePaletteItems } from "~/paletteItems"
import { Player } from "~/playback/player"
import { runPlayer } from "~/playerGlue"
import { openReview } from "~/screenUpdate"
import type { StepReturn } from "~/transition"

export const shellDefaults = () => ({
  theme: readTheme(),
  isSidebarOpen: false,
  isCommandPaletteOpen: false,
  commandPaletteQuery: "",
  commandPaletteIndex: 0,
})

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
