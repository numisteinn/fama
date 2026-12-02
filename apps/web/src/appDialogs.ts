import type { Html } from "@effect/ui/html"
import { PronunciationDialog } from "~/components/PronunciationDialog"
import { SettingsDialog } from "~/components/SettingsDialog"
import { AppMessage } from "~/message"
import type { AppModel } from "~/model"
import { filterPronunciations } from "~/pronunciationUpdate"
import { ShortcutsDialog } from "~/view/shortcutsDialog"

export const settingsDialog = (h: Html.H<AppMessage>, model: AppModel) => {
  const { pronunciations } = model
  const pronunciationsId = "pronunciations"
  return SettingsDialog(h, {
    props: {
      open: model.isSettingsOpen,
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
