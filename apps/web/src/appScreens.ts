import { connectUrl } from "@fama/contracts"
import type { Html } from "@effect/ui/html"
import { Option, Redacted } from "effect"
import { ConnectionForm } from "~/components/ConnectionForm"
import { PronunciationBody } from "~/components/PronunciationDialog"
import { SignInDialog } from "~/components/SignInDialog"
import { VoiceLab } from "~/components/VoiceLab"
import { AppMessage } from "~/message"
import { type AppModel, episodes } from "~/model"
import { filterPronunciations } from "~/pronunciationUpdate"
import { NotebookScreen, NotebookScreenEvents } from "~/view/notebookScreen"
import { SettingsScreen, SettingsScreenEvents } from "~/view/settingsScreen"

export { voiceLabCommandsLayer } from "~/components/VoiceLab"

export const notebookScreen = (h: Html.H<AppMessage>, model: AppModel) =>
  NotebookScreen({
    bookmarks: model.notebook.items ?? [],
    episodes: episodes(model),
    filter: model.notebook.filter,
    search: model.notebook.search,
    isLoading: model.notebook.fetchRequest !== null,
    error: model.notebook.error,
    copiedMarkdown: model.notebook.copiedMarkdown,
  }, h, (event) => NotebookScreenEvents.match(event, {
    ChangedFilter: ({ filter }) => AppMessage.ChangedNotebookFilter({ filter }),
    ChangedSearch: ({ value }) => AppMessage.ChangedNotebookSearch({ value }),
    ClickedJump: ({ episodeId, positionMs }) => AppMessage.ClickedPlayFromBookmark({ episodeId, positionMs }),
    ClickedDelete: ({ episodeId, bookmarkId }) => AppMessage.ClickedDeleteNotebookBookmark({ episodeId, id: bookmarkId }),
    ClickedCopyMarkdown: ({ markdown }) => AppMessage.ClickedCopyNotebookMarkdown({ markdown }),
    ClickedDownloadMarkdown: ({ markdown }) => AppMessage.ClickedDownloadNotebookMarkdown({ markdown }),
    ClickedRetry: () => AppMessage.RequestedAllBookmarks(),
  }))

export const voicesScreen = (h: Html.H<AppMessage>, model: AppModel) =>
  VoiceLab(h, {
    props: {
      voices: model.voices,
      selectedVoiceId: Option.getOrElse(model.maybeVoice, () => ""),
      origin: model.connection.origin,
      isMainPlaying: model.playback._tag === "Loaded" && model.playback.isPlaying,
    },
    onEmit: {
      PickedDefaultVoice: ({ voiceId }) => AppMessage.PickedVoice({ value: voiceId }),
      RequestedPauseMainPlayback: () => AppMessage.RequestedPauseMainPlayback(),
    },
    slots: {
      pronunciations: PronunciationBody(h, {
        ...model.pronunciations,
        rules: model.pronunciations.rules === null ? null
          : filterPronunciations(model.pronunciations.rules, model.pronunciations.search),
      }, {
        retry: AppMessage.RequestedFetchPronunciations(),
        save: AppMessage.SubmittedPronunciation(),
        cancel: AppMessage.CancelledEditPronunciation(),
        search: (value) => AppMessage.ChangedPronunciationSearch({ value }),
        term: (value) => AppMessage.ChangedPronunciationTerm({ value }),
        spoken: (value) => AppMessage.ChangedPronunciationSpoken({ value }),
        language: (value) => AppMessage.ChangedPronunciationLanguage({ value }),
        caseSensitive: (value) => AppMessage.ChangedPronunciationCase({ value }),
        edit: (id) => AppMessage.RequestedEditPronunciation({ id }),
        remove: (id) => AppMessage.RequestedDeletePronunciation({ id }),
      }),
    },
  })

export const settingsScreen = (h: Html.H<AppMessage>, model: AppModel) => {
  const token = Redacted.value(model.connection.token)
  const origin = model.connection.origin || (typeof location === "undefined" ? "" : location.origin)
  return SettingsScreen({
    feedUrl: model.feed.url === null ? null : Redacted.value(model.feed.url),
    feedLoading: model.feed.isLoading,
    feedError: model.feed.error,
    feedCopied: model.feed.feedCopied,
    rotatingFeed: model.feed.isRotating,
    serverOrigin: origin,
    tokenConfigured: token !== "",
    connectLink: token === "" || origin === "" ? null : connectUrl(origin, token),
    connectCopied: model.feed.connectCopied,
    theme: model.theme,
    autoArchiveOnFinish: model.autoArchiveOnFinish,
    signInSlot: h.div.class("flex flex-col gap-3").children(
      SignInDialog(h, {
        key: "settings-sign-in",
        props: {
          config: model.authConfig,
          signedIn: token !== "" && !Option.exists(model.maybeLibraryFailure, (failure) => failure.status === 401),
          busy: model.authAction !== null,
          emailSent: model.emailSent,
          error: model.authError,
        },
        onEmit: {
          RequestLink: ({ email }) => AppMessage.RequestedEmailLink({ email }),
          SignOut: () => AppMessage.RequestedSignOut(),
        },
      }),
      ConnectionForm(h, {
        key: `connection-${model.connectionGeneration}`,
        props: { initialConnection: model.connection },
        onEmit: { Saved: ({ connection }) => AppMessage.SavedSettings({ connection }) },
      }),
    ),
  }, h, (event) => SettingsScreenEvents.match(event, {
    ClickedCopyFeedUrl: () => AppMessage.ClickedCopySettingsFeedUrl(),
    ClickedRotateFeedToken: () => AppMessage.ClickedRotateFeedToken(),
    ClickedCopyConnectLink: () => AppMessage.ClickedCopyConnectLink(),
    PickedTheme: ({ theme }) => AppMessage.SelectedTheme({ theme }),
    ToggledAutoArchive: ({ checked }) => AppMessage.ToggledAutoArchiveOnFinish({ checked }),
  }))
}
