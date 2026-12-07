import { type Episode, type EpisodeId, connectUrl } from "@fama/contracts"
import { Option, Redacted } from "effect"
import { FetchAuthConfig } from "~/authCommands"
import { effectiveProgress } from "~/core/libraryFilter"
import { hasText } from "~/core/timeline"
import {
  CopyFeedText,
  FetchFeed,
  InvalidateFeedQuery,
  OpenFilePicker,
  RotateFeed,
  WaitBeforeResetFeedCopied,
} from "~/feedCommands"
import { fetchEpisodes } from "~/libraryState"
import type { AppMessage } from "~/message"
import { type AppModel, Screen, current, episodes } from "~/model"
import { loadEpisodePausedAt } from "~/playerGlue"
import { type StepReturn, combine } from "~/transition"

export const feedDefaults: Pick<AppModel, "feed"> = {
  feed: { url: null, isLoading: false, isRotating: false, error: null, feedCopied: false, connectCopied: false },
}

const withFeed = (model: AppModel, patch: Partial<AppModel["feed"]>): AppModel => ({
  ...model,
  feed: { ...model.feed, ...patch },
})

/** The Feed of the current connection. The URL holds the Feed token, so it lives in `Redacted`. */
export const loadFeed = (model: AppModel): StepReturn => ({
  model: withFeed(model, { isLoading: true, error: null }),
  commands: [FetchFeed.make({ connection: model.connection, generation: model.connectionGeneration })],
})

/** The Settings screen owns the Feed and the sign-in state: each open asks both again. */
export const openSettingsScreen = (model: AppModel): StepReturn => {
  const openId = model.settingsOpens + 1
  const opened: AppModel = {
    ...model,
    settingsOpens: openId,
    screen: Screen.Settings(),
    maybeReaderEpisodeId: Option.none(),
    authConfig: null,
    emailSent: false,
    authError: null,
  }
  return combine(opened, [
    loadFeed,
    (state) => ({
      model: state,
      commands: [FetchAuthConfig.make({ origin: state.connection.origin, openId })],
    }),
  ])
}

/** The client token comes from settings, or from the same origin the page serves. */
const connectLinkOf = (model: AppModel): string | null => {
  const origin = model.connection.origin || (typeof location !== "undefined" ? location.origin : "")
  const token = Redacted.value(model.connection.token)
  return origin === "" || token === "" ? null : connectUrl(origin, token)
}

/** Where an Episode starts: the device's position, or its start. */
const resumePositionMs = (model: AppModel, episode: Episode) =>
  effectiveProgress(episode, model.localProgress[episode.id])?.positionMs ?? 0

const withReader = (model: AppModel, episodeId: EpisodeId): AppModel => ({
  ...model,
  maybeReaderEpisodeId: Option.some(episodeId),
  ...(model.screen._tag === "NarrateAgain" ? { screen: Screen.Library() } : {}),
})

type FeedEvent = Extract<AppMessage, { _tag:
  | "SucceededFetchFeed" | "FailedFetchFeed" | "ClickedRotateFeedToken" | "SucceededRotateFeed" | "FailedRotateFeed"
  | "ClickedCopySettingsFeedUrl" | "ClickedCopyConnectLink" | "SucceededCopyFeedText" | "FailedCopyFeedText"
  | "CompletedResetFeedCopied" | "ClickedEmptyUploadFile" | "ClickedOpenReaderForEpisode"
}>
type FeedHandlers = { [Tag in FeedEvent["_tag"]]: (event: Extract<FeedEvent, { _tag: Tag }>) => StepReturn }

export const feedHandlers = (model: AppModel): FeedHandlers => ({
  SucceededFetchFeed: ({ generation, url }) =>
    generation === model.connectionGeneration
      ? { model: withFeed(model, { url, isLoading: false, error: null }) }
      : { model },
  FailedFetchFeed: ({ generation, failure }) =>
    generation === model.connectionGeneration
      ? { model: withFeed(model, { isLoading: false, error: failure.status === 401 ? null : failure.message }) }
      : { model },
  ClickedRotateFeedToken: () =>
    model.feed.isRotating || model.feed.isLoading
      ? { model }
      : {
          model: withFeed(model, { isRotating: true, error: null }),
          commands: [
            RotateFeed.make({ connection: model.connection, generation: model.connectionGeneration }),
          ],
        },
  SucceededRotateFeed: ({ generation, url }) => {
    if (generation !== model.connectionGeneration) return { model }
    return combine(withFeed(model, { url, isRotating: false, error: null }), [
      fetchEpisodes,
      (state) => ({ model: state, commands: [InvalidateFeedQuery.make({})] }),
    ])
  },
  FailedRotateFeed: ({ generation, failure }) =>
    generation === model.connectionGeneration
      ? { model: withFeed(model, { isRotating: false, error: failure.message }) }
      : { model },
  ClickedCopySettingsFeedUrl: () => {
    const { url } = model.feed
    return url === null ? { model } : { model, commands: [CopyFeedText.make({ target: "feed", text: url })] }
  },
  ClickedCopyConnectLink: () => {
    const link = connectLinkOf(model)
    return link === null
      ? { model }
      : { model, commands: [CopyFeedText.make({ target: "connect", text: Redacted.make(link) })] }
  },
  SucceededCopyFeedText: ({ target }) => ({
    model: withFeed(model, {
      feedCopied: target === "feed" ? true : model.feed.feedCopied,
      connectCopied: target === "connect" ? true : model.feed.connectCopied,
    }),
    commands: [WaitBeforeResetFeedCopied.make({ target })],
  }),
  FailedCopyFeedText: () => ({ model }),
  CompletedResetFeedCopied: ({ target }) => ({
    model: withFeed(model, {
      feedCopied: target === "feed" ? false : model.feed.feedCopied,
      connectCopied: target === "connect" ? false : model.feed.connectCopied,
    }),
  }),
  ClickedEmptyUploadFile: () => ({ model, commands: [OpenFilePicker.make({})] }),
  ClickedOpenReaderForEpisode: ({ episodeId }) => {
    const episode = episodes(model).find((item) => item.id === episodeId)
    if (episode === undefined || !hasText(episode) || episode.chapters.length === 0) return { model }
    const isLoaded = Option.exists(current(model), ({ episode: playing }) => playing.id === episodeId)
    const placed = isLoaded ? { model } : loadEpisodePausedAt(model, episode, resumePositionMs(model, episode))
    return { ...placed, model: withReader(placed.model, episodeId) }
  },
})
