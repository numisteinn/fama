import type { Html } from "@effect/ui/html"
import { PronunciationDialog } from "~/components/PronunciationDialog"
import { SettingsDialog } from "~/components/SettingsDialog"
import { queuedIds } from "~/core/queueState"
import { AppMessage } from "~/message"
import { type AppModel, episodes } from "~/model"
import { filterPronunciations } from "~/pronunciationUpdate"
import { UpNextDrawer } from "~/view/upNextDrawer"
import { ShortcutsDialog } from "~/view/shortcutsDialog"

export const settingsDialog = (h: Html.H<AppMessage>, model: AppModel) => {
  const { pronunciations } = model
  const pronunciationsId = "pronunciations"
  return SettingsDialog(h, {
    props: {
      open: model.isSettingsOpen,
      autoArchiveOnFinish: model.autoArchiveOnFinish,
      openId: model.settingsOpens,
      connection: model.connection,
      connectionGeneration: model.connectionGeneration,
      pronunciationsOpen: pronunciations.open,
      pronunciationsId,
    },
    onEmit: {
      RequestedOpen: () => AppMessage.RequestedOpenSettings(),
      RequestedClose: () => AppMessage.RequestedCloseSettings(),
      RequestedPronunciations: () => AppMessage.RequestedOpenPronunciations(),
      Saved: ({ connection }) => AppMessage.SavedSettings({ connection }),
      ToggledAutoArchive: ({ checked }) => AppMessage.ToggledAutoArchiveOnFinish({ checked }),
    },
    slots: {
      pronunciations: PronunciationDialog(h, pronunciationsId, {
        ...pronunciations,
        rules: pronunciations.rules === null ? null : filterPronunciations(pronunciations.rules, pronunciations.search),
      }, {
        close: AppMessage.RequestedClosePronunciations(),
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
}

export const shortcutsDialog = (h: Html.H<AppMessage>, model: AppModel) =>
  ShortcutsDialog(h, model.isShortcutsOpen, AppMessage.ClosedShortcuts())

export { queuedIds }

export const upNextDialog = (h: Html.H<AppMessage>, model: AppModel, ids: ReturnType<typeof queuedIds>) =>
  UpNextDrawer(h, {
    open: model.queue.isOpen,
    isLoading: model.queue.pending.some((operation) => operation._tag === "Fetch"),
    failure: model.queue.failure,
    episodes: episodes(model),
    writes: model.libraryWrites,
    ids,
  }, {
    close: AppMessage.ClosedQueue(),
    retry: AppMessage.RetriedQueue(),
    change: (operation) => AppMessage.ChangedQueue({ operation }),
    play: (episodeId) => AppMessage.PlayedFromQueue({ episodeId }),
  })
