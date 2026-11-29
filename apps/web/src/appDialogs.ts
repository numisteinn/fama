import type { Html } from "@effect/ui/html"
import { SettingsDialog } from "~/components/SettingsDialog"
import { AppMessage } from "~/message"
import type { AppModel } from "~/model"
import { ShortcutsDialog } from "~/view/shortcutsDialog"

export const settingsDialog = (h: Html.H<AppMessage>, model: AppModel) =>
  SettingsDialog(h, {
    props: {
      open: model.isSettingsOpen,
      openId: model.settingsOpens,
      connection: model.connection,
      connectionGeneration: model.connectionGeneration,
    },
    onEmit: {
      RequestedOpen: () => AppMessage.RequestedOpenSettings(),
      RequestedClose: () => AppMessage.RequestedCloseSettings(),
      Saved: ({ connection }) => AppMessage.SavedSettings({ connection }),
    },
  })

export const shortcutsDialog = (h: Html.H<AppMessage>, model: AppModel) =>
  ShortcutsDialog(h, model.isShortcutsOpen, AppMessage.ClosedShortcuts())
