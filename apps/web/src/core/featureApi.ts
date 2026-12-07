import {
  AddQueueItem, AuthConfig, AuthSession, Bookmark, type BookmarkId, BookmarkList, CreateBookmark, EmailAuthStart,
  EmailAuthVerify, type EpisodeId, FeedInfo, PronunciationList, PronunciationRule, Queue, ReplaceQueue, Timing,
  UpdateBookmark, UpsertPronunciation,
} from "@fama/contracts"
import { Effect, Redacted, Schema } from "effect"
import { HttpClientRequest } from "effect/http"
import { type ApiToken, type Connection, apiToken, episodePath, send, sendJson } from "~/core/api"

const bookmarkPath = (id: BookmarkId) => `/api/bookmarks/${encodeURIComponent(id)}`
const encodeCreateBookmark = Schema.encodeSync(CreateBookmark)
const encodeUpdateBookmark = Schema.encodeSync(UpdateBookmark)

export const fetchBookmarks = (connection: Connection, episodeId?: EpisodeId) =>
  episodeId === undefined
    ? sendJson(BookmarkList, connection, "GET", "/api/bookmarks")
    : sendJson(BookmarkList, connection, "GET", `/api/bookmarks?episodeId=${encodeURIComponent(episodeId)}`)

export const createBookmark = (connection: Connection, episodeId: EpisodeId, input: CreateBookmark) =>
  sendJson(Bookmark, connection, "POST", `${episodePath(episodeId)}/bookmarks`, {
    withBody: (request) => HttpClientRequest.bodyJsonUnsafe(request, encodeCreateBookmark(input)),
  })

export const updateBookmarkNote = (connection: Connection, id: BookmarkId, input: UpdateBookmark) =>
  sendJson(Bookmark, connection, "PATCH", bookmarkPath(id), {
    withBody: (request) => HttpClientRequest.bodyJsonUnsafe(request, encodeUpdateBookmark(input)),
  })

export const deleteBookmark = (connection: Connection, id: BookmarkId) =>
  send(connection, "DELETE", bookmarkPath(id))

export const fetchFeed = (connection: Connection) => sendJson(FeedInfo, connection, "GET", "/api/feed")

export const rotateFeed = (connection: Connection) => sendJson(FeedInfo, connection, "POST", "/api/feed/rotate")

export const fetchTiming = (origin: string, timingUrl: string) =>
  sendJson(Timing, { origin, token: apiToken("") }, "GET", timingUrl)

const pronunciationsPath = "/api/pronunciations"
const encodePronunciation = Schema.encodeSync(UpsertPronunciation)

export const fetchPronunciations = (connection: Connection) =>
  sendJson(PronunciationList, connection, "GET", pronunciationsPath)

export const upsertPronunciation = (connection: Connection, input: UpsertPronunciation) =>
  sendJson(PronunciationRule, connection, "PUT", pronunciationsPath, {
    withBody: (request) => HttpClientRequest.bodyJsonUnsafe(request, encodePronunciation(input)),
  })

export const deletePronunciation = (connection: Connection, id: string) =>
  send(connection, "DELETE", `${pronunciationsPath}/${encodeURIComponent(id)}`).pipe(Effect.asVoid)

const queuePath = "/api/queue"
const encodeAddQueueItem = Schema.encodeSync(AddQueueItem)
const encodeReplaceQueue = Schema.encodeSync(ReplaceQueue)

export const fetchQueue = (connection: Connection) => sendJson(Queue, connection, "GET", queuePath)

export const replaceQueue = (connection: Connection, input: ReplaceQueue) =>
  sendJson(Queue, connection, "PUT", queuePath, {
    withBody: (request) => HttpClientRequest.bodyJsonUnsafe(request, encodeReplaceQueue(input)),
  })

export const addQueueItem = (connection: Connection, input: AddQueueItem) =>
  sendJson(Queue, connection, "POST", `${queuePath}/items`, {
    withBody: (request) => HttpClientRequest.bodyJsonUnsafe(request, encodeAddQueueItem(input)),
  })

export const removeQueueItem = (connection: Connection, episodeId: EpisodeId) =>
  sendJson(Queue, connection, "DELETE", `${queuePath}/items/${encodeURIComponent(episodeId)}`)

const publicConnection = (origin: string): Connection => ({ origin, token: apiToken("") })
const encodeEmailStart = Schema.encodeSync(EmailAuthStart)
const encodeEmailVerify = Schema.encodeSync(EmailAuthVerify)

export const fetchAuthConfig = (origin: string) =>
  sendJson(AuthConfig, publicConnection(origin), "GET", "/api/auth/config")

export const startEmailAuth = (origin: string, email: string) =>
  send(publicConnection(origin), "POST", "/api/auth/email/start", (request) =>
    HttpClientRequest.bodyJsonUnsafe(request, encodeEmailStart({ email })),
  ).pipe(Effect.asVoid)

export const verifyEmailAuth = (token: ApiToken) =>
  sendJson(AuthSession, publicConnection(""), "POST", "/api/auth/email/verify", {
    withBody: (request) => HttpClientRequest.bodyJsonUnsafe(request, encodeEmailVerify({ token: Redacted.value(token) })),
  }).pipe(Effect.map((session) => apiToken(session.token)))

export const logoutClientToken = (connection: Connection) =>
  send(connection, "POST", "/api/auth/logout").pipe(Effect.asVoid)
