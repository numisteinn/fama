import { Layer } from "effect"
import * as AccountRepo from "./account-repo.ts"
import * as BookmarkRepo from "./bookmark-repo.ts"
import * as EpisodeOrganize from "./episode-organize.ts"
import * as EpisodeRepo from "./episode-repo.ts"
import * as IdentityRepo from "./identity-repo.ts"
import * as MediaStore from "./media-store.ts"
import * as PronunciationRepo from "./pronunciation-repo.ts"
import * as QueueRepo from "./queue-repo.ts"
import * as SampleRepo from "./sample-repo.ts"
import * as VoicePreviewRepo from "./voice-preview-repo.ts"

export const TABLES = [
  "timings",
  "samples",
  "progress",
  "chapters",
  "bookmarks",
  "queue_items",
  "pronunciations",
  "episodes",
  "tokens",
  "login_links",
  "identities",
  "users",
  "voices",
] as const

export const repoLayers = Layer.mergeAll(
  AccountRepo.layer,
  BookmarkRepo.layer,
  EpisodeOrganize.layer,
  EpisodeRepo.layer,
  IdentityRepo.layer,
  MediaStore.layer,
  PronunciationRepo.layer,
  QueueRepo.layer,
  SampleRepo.layer,
  VoicePreviewRepo.layer,
)
