import { Episode, EpisodeId, EpisodeProgress, UpdateEpisode } from "@fama/contracts"
import { UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { ApiFailure } from "~/core/api"
import { LibraryFilter, LibrarySort } from "~/core/libraryFilter"

export const LibraryEdit = Schema.Struct({
  episodeId: EpisodeId,
  title: Schema.String,
  author: Schema.String,
})
export const LibraryAction = UiSchema.TaggedEnum({
  Search: { value: Schema.String },
  Filter: { value: LibraryFilter },
  Sort: { value: LibrarySort },
  Archive: { episodeId: EpisodeId },
  Mark: { episodeId: EpisodeId },
  Edit: { episodeId: EpisodeId },
  EditTitle: { value: Schema.String },
  EditAuthor: { value: Schema.String },
  SaveEdit: {},
  CancelEdit: {},
})
export type LibraryAction = typeof LibraryAction.Type

export const LibraryWrite = UiSchema.TaggedEnum({
  Updated: { episode: Episode, input: UpdateEpisode },
  Marked: { episodeId: EpisodeId, progress: EpisodeProgress, positionMs: Schema.Number },
  Failed: { episodeId: EpisodeId, failure: ApiFailure },
})
export type LibraryWrite = typeof LibraryWrite.Type
