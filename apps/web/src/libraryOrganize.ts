import { type Episode, type EpisodeId, type UpdateEpisode as UpdateEpisodeInput } from "@fama/contracts"
import { Option, Record } from "effect"
import { StoreProgress } from "~/command"
import { defaultLibraryQuery, effectiveProgress, libraryProgress } from "~/core/libraryFilter"
import { LibraryAction, LibraryWrite } from "~/core/libraryOrganizeState"
import { totalMs } from "~/core/timeline"
import { focusLibraryTitle, SetEpisodeProgress, UpdateEpisode } from "~/libraryOrganizeCommands"
import { setServerProgress, withEpisodes } from "~/libraryState"
import { type AppModel, episodes } from "~/model"
import type { AppMessage } from "~/message"
import type { StepReturn } from "~/transition"

export const libraryOrganizeDefaults = {
  libraryQuery: defaultLibraryQuery,
  libraryEdit: null,
  libraryWrites: {},
  libraryRequestsBeforeWrite: 0,
  pendingFinishedArchives: [],
}

const target = (model: AppModel, episodeId: EpisodeId) => ({
  connection: model.connection,
  generation: model.connectionGeneration,
  episodeId,
})

const rowError = (model: AppModel, id: EpisodeId, message: string): AppModel => ({
  ...model,
  rowErrors: Record.set(model.rowErrors, id, message),
})

const writing = (model: AppModel, id: EpisodeId, kind: "metadata" | "progress"): AppModel => ({
  ...model,
  rowErrors: Record.remove(model.rowErrors, id),
  libraryWrites: Record.set(model.libraryWrites, id, kind),
})

const updateEpisode = (model: AppModel, episodeId: EpisodeId, input: UpdateEpisodeInput): StepReturn => ({
  model: writing(model, episodeId, "metadata"),
  commands: [UpdateEpisode.make({ ...target(model, episodeId), input })],
})

export const archiveFinishedEpisode = (model: AppModel, episodeId: EpisodeId): StepReturn => {
  const episode = episodes(model).find((item) => item.id === episodeId)
  if (episode?.archivedAt !== null) return { model }
  if (model.libraryWrites[episodeId] === undefined) return updateEpisode(model, episodeId, { archived: true })
  if (model.pendingFinishedArchives.includes(episodeId)) return { model }
  return { model: { ...model, pendingFinishedArchives: [...model.pendingFinishedArchives, episodeId] } }
}

const markEpisode = (model: AppModel, episode: Episode): StepReturn => {
  const { id, chapters } = episode
  const entry = effectiveProgress(episode, model.localProgress[id])
  const progress = libraryProgress(episode, entry)
  if (!progress.canMark || model.stamping[id] !== undefined) return { model }

  const isCurrent = Option.exists(model.maybeListening, (listening) => listening.episodeId === id)
  const isPending = Option.exists(model.maybePendingPlay, (pending) => pending.episodeId === id)
  const base = writing(model, id, "progress")
  return {
    model: {
      ...base,
      // Stop the old playback position from being saved over this explicit action.
      maybeListening: isCurrent ? Option.none() : base.maybeListening,
      maybeScrubMs: isCurrent ? Option.none() : base.maybeScrubMs,
      maybePendingPlay: isPending ? Option.none() : base.maybePendingPlay,
    },
    commands: [SetEpisodeProgress.make({
      ...target(model, id),
      positionMs: progress.played ? 0 : totalMs(chapters),
      afterMs: entry === null ? 0 : Date.parse(entry.updatedAt),
    })],
  }
}

const saveEdit = (model: AppModel): StepReturn => {
  const edit = model.libraryEdit
  if (edit === null || model.libraryWrites[edit.episodeId] !== undefined) return { model }
  if (!episodes(model).some((episode) => episode.id === edit.episodeId)) return { model: { ...model, libraryEdit: null } }
  const title = edit.title.trim()
  const author = edit.author.trim()
  if (!title) return { model: rowError(model, edit.episodeId, "Enter a title") }
  if (title.length > 300 || author.length > 300) {
    return { model: rowError(model, edit.episodeId, "Use 300 characters or fewer for title and author") }
  }
  return updateEpisode(model, edit.episodeId, { title, author: author || null })
}

const withRow = (model: AppModel, id: EpisodeId, f: (episode: Episode) => StepReturn): StepReturn => {
  const episode = episodes(model).find((item) => item.id === id)
  return episode && model.libraryWrites[id] === undefined ? f(episode) : { model }
}

const editDraft = (model: AppModel, fields: { title: string } | { author: string }): StepReturn => {
  const edit = model.libraryEdit
  if (edit === null || model.libraryWrites[edit.episodeId] !== undefined) return { model }
  return { model: { ...model, libraryEdit: { ...edit, ...fields }, rowErrors: Record.remove(model.rowErrors, edit.episodeId) } }
}

const cancelEdit = (model: AppModel): StepReturn => {
  const edit = model.libraryEdit
  return edit === null || model.libraryWrites[edit.episodeId] !== undefined
    ? { model }
    : { model: { ...model, libraryEdit: null, rowErrors: Record.remove(model.rowErrors, edit.episodeId) } }
}

const applyAction = (model: AppModel, action: LibraryAction): StepReturn =>
  LibraryAction.match(action, {
    Search: ({ value }) => ({ model: { ...model, libraryQuery: { ...model.libraryQuery, search: value } } }),
    Filter: ({ value }) => ({ model: { ...model, libraryQuery: { ...model.libraryQuery, filter: value } } }),
    Sort: ({ value }) => ({ model: { ...model, libraryQuery: { ...model.libraryQuery, sort: value } } }),
    Archive: ({ episodeId }) => withRow(model, episodeId, (episode) =>
      updateEpisode(model, episodeId, { archived: episode.archivedAt === null })),
    Mark: ({ episodeId }) => withRow(model, episodeId, (episode) => markEpisode(model, episode)),
    Edit: ({ episodeId }) => withRow(model, episodeId, (episode) => ({
      model: {
        ...model,
        rowErrors: Record.remove(model.rowErrors, episodeId),
        libraryEdit: { episodeId, title: episode.title, author: episode.author ?? "" },
      },
      commands: [focusLibraryTitle()],
    })),
    EditTitle: ({ value }) => editDraft(model, { title: value }),
    EditAuthor: ({ value }) => editDraft(model, { author: value }),
    SaveEdit: () => saveEdit(model),
    CancelEdit: () => cancelEdit(model),
  })

const settleWrite = (model: AppModel, id: EpisodeId): AppModel => ({
  ...model,
  libraryWrites: Record.remove(model.libraryWrites, id),
  // List requests already in flight may contain the row from before this write.
  libraryRequestsBeforeWrite: model.libraryRequests,
})

const applyWrite = (model: AppModel, result: LibraryWrite): StepReturn =>
  LibraryWrite.match(result, {
    Updated: ({ episode, input }) => {
      const next = settleWrite(model, episode.id)
      return withEpisodes((list) => list.map((item) => item.id !== episode.id ? item : {
        ...item,
        ...(input.title !== undefined ? { title: episode.title } : {}),
        ...(input.author !== undefined ? { author: episode.author } : {}),
        ...(input.archived !== undefined ? { archivedAt: episode.archivedAt } : {}),
      }))({
        ...next,
        libraryEdit: next.libraryEdit?.episodeId === episode.id && input.title !== undefined ? null : next.libraryEdit,
      })
    },
    Marked: ({ episodeId, progress, positionMs }) => {
      const settled = setServerProgress(episodeId, progress)(settleWrite(model, episodeId)).model
      const episode = episodes(settled).find((item) => item.id === episodeId)
      if (episode === undefined) return { model: settled }
      const latest = episode.progress ?? progress
      const next = latest.positionMs === positionMs ? settled
        : rowError(settled, episodeId, "Progress changed on another device. Try again.")
      return {
        model: { ...next, localProgress: Record.set(next.localProgress, episodeId, latest) },
        commands: [StoreProgress.make({ episodeId, progress: latest })],
      }
    },
    Failed: ({ episodeId, failure }) => ({
      model: rowError({
        ...model,
        libraryWrites: Record.remove(model.libraryWrites, episodeId),
      }, episodeId, failure.message),
    }),
  })

const finishWrite = (model: AppModel, result: LibraryWrite): StepReturn => {
  const settled = applyWrite(model, result)
  const id = result._tag === "Updated" ? result.episode.id : result.episodeId
  if (!settled.model.pendingFinishedArchives.includes(id)) return settled
  const next = archiveFinishedEpisode({
    ...settled.model,
    pendingFinishedArchives: settled.model.pendingFinishedArchives.filter((episodeId) => episodeId !== id),
  }, id)
  return { model: next.model, commands: [...(settled.commands ?? []), ...(next.commands ?? [])] }
}

type OrganizeTag = "LibraryAction" | "LibraryWriteCompleted"

export const libraryOrganizeHandlers = (model: AppModel) => ({
  LibraryAction: ({ action }) => applyAction(model, action),
  LibraryWriteCompleted: ({ generation, result }) =>
    generation === model.connectionGeneration ? finishWrite(model, result) : { model },
}) satisfies { [K in OrganizeTag]: (message: Extract<AppMessage, { _tag: K }>) => StepReturn }
