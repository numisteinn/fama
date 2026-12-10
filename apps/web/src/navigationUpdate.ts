import { Option } from "effect"
import { FetchVoices } from "~/command"
import type { NavDestination } from "~/core/commandPalette"
import { hasText } from "~/core/timeline"
import { ensurePronunciations, fetchAllBookmarks, openSettings } from "~/featureHandlers"
import type { AppMessage } from "~/message"
import { type AppModel, Screen, current, episodes } from "~/model"
import { openReview } from "~/screenUpdate"
import { combine, type StepReturn } from "~/transition"

type SmartShelf = Extract<AppMessage, { _tag: "SelectedSmartShelf" }>["shelf"]

export const selectShelf = (model: AppModel, shelf: SmartShelf): StepReturn =>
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

const goSettings = (model: AppModel): StepReturn => openSettings({ ...model, authError: null })

const destinations: { readonly [Destination in NavDestination]: (model: AppModel) => StepReturn } = {
  Home: goHome,
  ReadAlong: goReadAlong,
  Notebook: goNotebook,
  Review: goReview,
  Voices: goVoices,
  Settings: goSettings,
}

export const navigateTo = (model: AppModel, destination: NavDestination): StepReturn => destinations[destination](model)

