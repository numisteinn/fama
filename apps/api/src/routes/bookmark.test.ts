import { Bookmark, BookmarkList, Episode, type EpisodeId } from "@fama/contracts"
import { beforeAll, beforeEach, expect, it } from "vitest"
import { listEpisodeBookmarksSql } from "../bookmark-repo.ts"
import { readJson, startApp, users } from "../test-app.ts"

let app: Awaited<ReturnType<typeof startApp>>

beforeAll(async () => {
  app = await startApp()
  return () => app.dispose()
})
beforeEach(() => app.reset())

const input = { chapterIndex: 0, offsetMs: 1200, quote: "The tide is in." }
const episodePath = (id: EpisodeId) => `/api/episodes/${id}/bookmarks`
const listPath = (id: EpisodeId) => `/api/bookmarks?episodeId=${encodeURIComponent(id)}`
const addEpisode = async (request = app.alice) => {
  const response = await request("POST", "/api/episodes", {
    json: { source: { _tag: "Text", title: "Harbour", text: input.quote }, voice: null, speed: 1 },
  })
  expect(response.status).toBe(201)
  return readJson(Episode, response)
}
const addBookmark = async (id: EpisodeId, json: unknown = input, request = app.alice) => {
  const response = await request("POST", episodePath(id), { json })
  expect(response.status).toBe(201)
  return readJson(Bookmark, response)
}
const getList = async (path: string, request = app.alice) => {
  const response = await request("GET", path)
  expect(response.status).toBe(200)
  return (await readJson(BookmarkList, response)).bookmarks
}

it("creates a Bookmark, edits and clears its note, then deletes it", async () => {
  const episode = await addEpisode()
  const bookmark = await addBookmark(episode.id, { ...input, quote: " The tide is in. ", endOffsetMs: 3500, note: "  High tide " })
  expect(bookmark).toMatchObject({ ...input, episodeId: episode.id, endOffsetMs: 3500, note: "High tide" })
  expect(bookmark.id).toMatch(/^[0-9a-f-]{36}$/)
  expect(new Date(bookmark.createdAt).toISOString()).toBe(bookmark.createdAt)
  expect(bookmark.updatedAt).toBe(bookmark.createdAt)
  const path = `/api/bookmarks/${bookmark.id}`

  const olderTimestamp = "2025-01-01T00:00:00.000Z"
  await app.env.DB.prepare("UPDATE bookmarks SET updated_at = ? WHERE id = ?").bind(olderTimestamp, bookmark.id).run()
  const patched = await app.alice("PATCH", path, { json: { note: "  Next high tide  ", offsetMs: 50 } })
  expect(patched.status).toBe(200)
  const updated = await readJson(Bookmark, patched)
  expect(updated).toEqual({ ...bookmark, note: "Next high tide", updatedAt: updated.updatedAt })
  expect(updated.updatedAt > olderTimestamp).toBe(true)
  expect(await getList(listPath(episode.id))).toEqual([updated])

  const cleared = await app.alice("PATCH", path, { json: { note: null } })
  expect(cleared.status).toBe(200)
  expect((await readJson(Bookmark, cleared)).note).toBeNull()
  const deleted = await app.alice("DELETE", path)
  expect(deleted.status).toBe(204)
  expect(await deleted.text()).toBe("")
  expect(await getList(listPath(episode.id))).toEqual([])
  expect((await app.alice("DELETE", path)).status).toBe(404)
})

it("orders Episode bookmarks by playback position and creation time, and library bookmarks newest first", async () => {
  const episode = await addEpisode()
  const otherEpisode = await addEpisode()
  const last = await addBookmark(episode.id, { ...input, chapterIndex: 1, offsetMs: 0 })
  const tiedNew = await addBookmark(episode.id, input)
  const tiedOld = await addBookmark(episode.id, input)
  const first = await addBookmark(episode.id, { ...input, offsetMs: 0 })
  const other = await addBookmark(otherEpisode.id)
  expect(first).toMatchObject({ note: null, endOffsetMs: null })

  const orderedByAge = [tiedOld, first, tiedNew, other, last]
  await app.env.DB.batch(orderedByAge.map(({ id }, index) =>
    app.env.DB.prepare("UPDATE bookmarks SET created_at = ? WHERE id = ?").bind(`2026-01-0${index + 1}T00:00:00.000Z`, id),
  ))
  expect((await getList(listPath(episode.id))).map(({ id }) => id)).toEqual([first.id, tiedOld.id, tiedNew.id, last.id])
  expect((await getList("/api/bookmarks")).map(({ id }) => id)).toEqual([last.id, other.id, tiedNew.id, first.id, tiedOld.id])
})

it("uses the position index for the Episode list query", async () => {
  const episode = await addEpisode()
  await addBookmark(episode.id)
  const { results } = await app.env.DB.prepare(`EXPLAIN QUERY PLAN ${listEpisodeBookmarksSql}`)
    .bind(users.alice.id, episode.id).all<{ detail: string }>()
  expect(results.map(({ detail }) => detail)).toContainEqual(expect.stringMatching(
    /SEARCH bookmarks USING INDEX bookmarks_user_episode_pos \(user_id=\? AND episode_id=\?\)/,
  ))
})

it("keeps bookmarks private and returns 404 for writes to another User's rows", async () => {
  const episode = await addEpisode()
  const bookmark = await addBookmark(episode.id)
  const bobEpisode = await addEpisode(app.bob)
  const bobBookmark = await addBookmark(bobEpisode.id, input, app.bob)
  const path = `/api/bookmarks/${bookmark.id}`
  expect((await app.bob("POST", episodePath(episode.id), { json: input })).status).toBe(404)
  expect((await app.bob("POST", "/api/episodes/missing/bookmarks", { json: input })).status).toBe(404)
  expect((await app.bob("PATCH", path, { json: { note: "Bob's note" } })).status).toBe(404)
  expect((await app.bob("DELETE", path)).status).toBe(404)
  expect(await getList(listPath(episode.id), app.bob)).toEqual([])
  expect(await getList("/api/bookmarks", app.bob)).toEqual([bobBookmark])
  expect(await getList("/api/bookmarks")).toEqual([bookmark])
  expect((await app.request(null, "GET", "/api/bookmarks")).status).toBe(401)
})

it("rejects invalid positions and invalid notes without storing them", async () => {
  const episode = await addEpisode()
  for (const fields of [{ chapterIndex: -1 }, { offsetMs: -1 }, { endOffsetMs: 1199 }]) {
    expect((await app.alice("POST", episodePath(episode.id), { json: { ...input, ...fields } })).status).toBe(400)
  }
  expect(await getList(listPath(episode.id))).toEqual([])

  const bookmark = await addBookmark(episode.id)
  const path = `/api/bookmarks/${bookmark.id}`
  expect((await app.alice("PATCH", path, { json: { note: "  " } })).status).toBe(400)
  expect(await getList(listPath(episode.id))).toEqual([bookmark])
})

it("deletes bookmarks with their Episode or User", async () => {
  const episode = await addEpisode()
  const bookmark = await addBookmark(episode.id)
  const kept = await addBookmark((await addEpisode()).id)
  const bobEpisode = await addEpisode(app.bob)
  const bobBookmark = await addBookmark(bobEpisode.id, input, app.bob)

  expect((await app.alice("DELETE", `/api/episodes/${episode.id}`)).status).toBe(204)
  expect(await getList(listPath(episode.id))).toEqual([])
  expect((await app.alice("PATCH", `/api/bookmarks/${bookmark.id}`, { json: { note: null } })).status).toBe(404)
  expect(await getList("/api/bookmarks")).toEqual([kept])

  await app.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(users.bob.id).run()
  expect(await app.env.DB.prepare("SELECT id FROM bookmarks WHERE id = ?").bind(bobBookmark.id).first()).toBeNull()
})
