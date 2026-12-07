import { authDefaults, authHandlers } from "~/authUpdate"
import { bookmarkDefaults, bookmarkHandlers } from "~/bookmarkUpdate"
import { feedDefaults, feedHandlers } from "~/feedUpdate"
import { libraryOrganizeDefaults, libraryOrganizeHandlers } from "~/libraryOrganize"
import type { AppModel } from "~/model"
import { notebookDefaults, notebookHandlers } from "~/notebookUpdate"
import { SleepTimer } from "~/playback/sleepTimer"
import { pronunciationDefaults, pronunciationHandlers } from "~/pronunciationUpdate"
import { queueDefaults, queueHandlers } from "~/queueUpdate"
import { screenHandlers } from "~/screenUpdate"

export { followStoredConnection, initAuth, openSettings } from "~/authUpdate"
export { openSettingsScreen } from "~/feedUpdate"
export { fetchAllBookmarks } from "~/notebookUpdate"
export { ensurePronunciations } from "~/pronunciationUpdate"
export { queueDefaults, queueHandlers, reconcileQueueAutoAdvance, requestQueue } from "~/queueUpdate"
export { reconcileScreen } from "~/screenUpdate"
export { endedChapterWithSleep, pickedSleep, reconcileWithSleep, tickedSleep } from "~/sleepUpdate"

export { bookmarkDefaults, bookmarkHandlers }

export const featureDefaults = {
  ...authDefaults,
  ...bookmarkDefaults,
  ...notebookDefaults,
  ...feedDefaults,
  ...libraryOrganizeDefaults,
  ...pronunciationDefaults,
  ...queueDefaults,
}

export const sleepDefaults = () => ({ sleep: SleepTimer.Off(), sleepAtMs: 0 })

export const featureHandlers = (model: AppModel) => ({
  ...authHandlers(model),
  ...bookmarkHandlers(model),
  ...notebookHandlers(model),
  ...feedHandlers(model),
  ...screenHandlers(model),
  ...libraryOrganizeHandlers(model),
  ...pronunciationHandlers(model),
  ...queueHandlers(model),
})
