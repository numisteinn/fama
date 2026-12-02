import {
  AddQueueItem,
  Bookmark,
  BookmarkList,
  ChangeVoice,
  CreateBookmark,
  CreateEpisode,
  Document,
  Episode,
  EpisodeList,
  EpisodeProgress,
  FeedInfo,
  Me,
  PronunciationList,
  PronunciationRule,
  Queue,
  ReplaceQueue,
  SampleList,
  SamplesRequest,
  UpdateBookmark,
  UpdateEpisode,
  VoiceList,
  type Sample,
  type EpisodeId,
  type QueuePlacement,
  type SourceInput,
  UpsertPronunciation,
  type Voice,
  type VoiceRef,
} from "@fama/contracts"
import { Schema } from "effect"
import { File } from "expo-file-system"
import { ApiError, apiTransport, type Connection } from "./apiTransport"
import { submitLink } from "./fetchPage"

export { ApiError, normalizeServerUrl, type Connection } from "./apiTransport"

export type PickedFile = { readonly uri: string; readonly name: string; readonly mimeType: string | null }

export type Api = ReturnType<typeof createApi>

export function createApi(connection: Connection) {
  const { base, send, json, jsonBody } = apiTransport(connection.serverUrl, connection.token)

  const upload = (form: FormData, voice: VoiceRef | null, speed: number, review: boolean): Promise<Episode> => {
    if (voice !== null) form.append("voice", voice)
    form.append("review", String(review))
    form.append("speed", String(speed))
    return json(Episode, "/api/episodes/upload", { method: "POST", body: form })
  }

  return {
    mediaUrl: (path: string) => `${base}${path}`,
    me: (): Promise<Me> => json(Me, "/api/me"),
    listEpisodes: async (): Promise<ReadonlyArray<Episode>> => (await json(EpisodeList, "/api/episodes")).episodes,
    listBookmarks: async (): Promise<ReadonlyArray<Bookmark>> => (await json(BookmarkList, "/api/bookmarks")).bookmarks,
    createBookmark: (episodeId: string, input: CreateBookmark): Promise<Bookmark> =>
      json(Bookmark, `/api/episodes/${encodeURIComponent(episodeId)}/bookmarks`, jsonBody(Schema.encodeSync(CreateBookmark)(input))),
    updateBookmark: (id: string, input: UpdateBookmark): Promise<Bookmark> =>
      json(Bookmark, `/api/bookmarks/${encodeURIComponent(id)}`, {
        ...jsonBody(Schema.encodeSync(UpdateBookmark)(input)),
        method: "PATCH",
      }),
    deleteBookmark: async (id: string): Promise<void> => {
      await send(`/api/bookmarks/${encodeURIComponent(id)}`, { method: "DELETE" })
    },
    getQueue: () => json(Queue, "/api/queue"),
    replaceQueue: (episodeIds: readonly EpisodeId[]) =>
      json(Queue, "/api/queue", { ...jsonBody(Schema.encodeSync(ReplaceQueue)({ episodeIds })), method: "PUT" }),
    addQueueItem: (episodeId: EpisodeId, placement: QueuePlacement) =>
      json(Queue, "/api/queue/items", jsonBody(Schema.encodeSync(AddQueueItem)({ episodeId, placement }))),
    removeQueueItem: (episodeId: EpisodeId) =>
      json(Queue, `/api/queue/items/${encodeURIComponent(episodeId)}`, { method: "DELETE" }),
    changeVoice: async (id: string, voice: VoiceRef, speed: number): Promise<void> => {
      await send(`/api/episodes/${encodeURIComponent(id)}/voice`, {
        ...jsonBody(Schema.encodeSync(ChangeVoice)({ voice, speed })),
        method: "PUT",
      })
    },
    createEpisode: (source: SourceInput, voice: VoiceRef | null, speed: number, review = false): Promise<Episode> => {
      const create = () => json(Episode, "/api/episodes", jsonBody(Schema.encodeSync(CreateEpisode)({ source, voice, speed, review })))
      if (source._tag !== "Url") return create()
      return submitLink(source.url, create, ({ url, part }) => {
        const form = new FormData()
        form.append("url", url)
        form.append("file", part as never)
        return upload(form, voice, speed, review)
      })
    },
    uploadEpisode: (file: PickedFile, voice: VoiceRef | null, speed: number, review = false): Promise<Episode> => {
      const form = new FormData()
      // Expo's fetch sends a file part that has `bytes()`. It refuses React Native's `{ uri }` part.
      const part = { name: file.name, type: file.mimeType ?? "application/octet-stream", bytes: () => new File(file.uri).bytes() }
      form.append("file", part as never)
      return upload(form, voice, speed, review)
    },
    document: (id: string): Promise<Document> => json(Document, `/api/episodes/${encodeURIComponent(id)}/document`),
    saveDocument: async (id: string, document: Document): Promise<void> => {
      await send(`/api/episodes/${encodeURIComponent(id)}/document`, { ...jsonBody(document), method: "PUT" })
    },
    requestSamples: (id: string, voices: ReadonlyArray<Sample["voice"]> | null): Promise<ReadonlyArray<Sample>> =>
      json(SampleList, `/api/episodes/${encodeURIComponent(id)}/samples`, jsonBody(Schema.encodeSync(SamplesRequest)({ voices }))).then((list) => list.samples),
    samples: async (id: string): Promise<ReadonlyArray<Sample>> => (await json(SampleList, `/api/episodes/${encodeURIComponent(id)}/samples`)).samples,
    start: (id: string, document: Document, voice: VoiceRef | null = null): Promise<Episode> =>
      json(Episode, `/api/episodes/${encodeURIComponent(id)}/start`, jsonBody(voice === null ? { document } : { document, voice })),
    deleteEpisode: async (id: string): Promise<void> => {
      await send(`/api/episodes/${encodeURIComponent(id)}`, { method: "DELETE" })
    },
    retryEpisode: (id: string): Promise<Episode> =>
      json(Episode, `/api/episodes/${encodeURIComponent(id)}/retry`, { method: "POST" }),
    updateEpisode: (id: string, patch: UpdateEpisode): Promise<Episode> =>
      json(Episode, `/api/episodes/${encodeURIComponent(id)}`, {
        ...jsonBody(Schema.encodeSync(UpdateEpisode)(patch)),
        method: "PATCH",
      }),
    putProgress: (id: string, progress: EpisodeProgress): Promise<EpisodeProgress> =>
      json(EpisodeProgress, `/api/episodes/${encodeURIComponent(id)}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Schema.encodeSync(EpisodeProgress)(progress)),
      }),
    listVoices: async (): Promise<ReadonlyArray<Voice>> => (await json(VoiceList, "/api/voices")).voices,
    fetchPronunciations: async (): Promise<ReadonlyArray<PronunciationRule>> =>
      (await json(PronunciationList, "/api/pronunciations")).rules,
    upsertPronunciation: (rule: UpsertPronunciation): Promise<PronunciationRule> =>
      json(PronunciationRule, "/api/pronunciations", {
        ...jsonBody(Schema.encodeSync(UpsertPronunciation)(rule)),
        method: "PUT",
      }),
    deletePronunciation: async (id: string): Promise<void> => {
      await send(`/api/pronunciations/${encodeURIComponent(id)}`, { method: "DELETE" }).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return
        throw error
      })
    },
    feedUrl: async (): Promise<string> => (await json(FeedInfo, "/api/feed")).url,
  }
}
