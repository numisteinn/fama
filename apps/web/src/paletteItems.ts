import { Option } from "effect"
import { type PaletteContext, buildPaletteItems, filterPaletteItems } from "~/core/commandPalette"
import { queuedIds } from "~/core/queueState"
import { hasText } from "~/core/timeline"
import { type AppModel, current, episodes } from "~/model"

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

