import { bookmarkDefaults, bookmarkHandlers } from "~/bookmarkUpdate"
import { libraryOrganizeDefaults, libraryOrganizeHandlers } from "~/libraryOrganize"
import type { AppModel } from "~/model"
import { SleepTimer } from "~/playback/sleepTimer"
import { pronunciationDefaults, pronunciationHandlers } from "~/pronunciationUpdate"
import { queueDefaults, queueHandlers } from "~/queueUpdate"
import { screenHandlers } from "~/screenUpdate"

export { queueDefaults, reconcileQueueAutoAdvance, requestQueue } from "~/queueUpdate"
export { reconcileScreen } from "~/screenUpdate"
export { endedChapterWithSleep, pickedSleep, reconcileWithSleep, tickedSleep } from "~/sleepUpdate"

export { bookmarkDefaults, bookmarkHandlers }

export const featureDefaults = { ...bookmarkDefaults, ...libraryOrganizeDefaults, ...pronunciationDefaults, ...queueDefaults }

export const sleepDefaults = () => ({ sleep: SleepTimer.Off(), sleepAtMs: 0 })

export const featureHandlers = (model: AppModel) => ({
  ...bookmarkHandlers(model),
  ...screenHandlers(model),
  ...libraryOrganizeHandlers(model),
  ...pronunciationHandlers(model),
  ...queueHandlers(model),
})
