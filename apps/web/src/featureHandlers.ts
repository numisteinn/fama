import { libraryOrganizeDefaults, libraryOrganizeHandlers } from "~/libraryOrganize"
import type { AppModel } from "~/model"
import { SleepTimer } from "~/playback/sleepTimer"
import { pronunciationDefaults, pronunciationHandlers } from "~/pronunciationUpdate"
import { screenHandlers } from "~/screenUpdate"

export { reconcileScreen } from "~/screenUpdate"
export { endedChapterWithSleep, pickedSleep, reconcileWithSleep, tickedSleep } from "~/sleepUpdate"

export const featureDefaults = { ...libraryOrganizeDefaults, ...pronunciationDefaults }

export const sleepDefaults = () => ({ sleep: SleepTimer.Off(), sleepAtMs: 0 })

export const featureHandlers = (model: AppModel) => ({
  ...screenHandlers(model),
  ...libraryOrganizeHandlers(model),
  ...pronunciationHandlers(model),
})
