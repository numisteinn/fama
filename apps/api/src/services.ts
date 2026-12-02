import { Layer } from "effect"
import * as AccountRepo from "./account-repo.ts"
import * as EpisodeOrganize from "./episode-organize.ts"
import * as EpisodeRepo from "./episode-repo.ts"
import * as MediaStore from "./media-store.ts"
import * as SampleRepo from "./sample-repo.ts"
import * as VoicePreviewRepo from "./voice-preview-repo.ts"

export const TABLES = ["timings", "samples", "progress", "chapters", "episodes", "tokens", "users", "voices"] as const

export const repoLayers = Layer.mergeAll(
  AccountRepo.layer,
  EpisodeOrganize.layer,
  EpisodeRepo.layer,
  MediaStore.layer,
  SampleRepo.layer,
  VoicePreviewRepo.layer,
)
