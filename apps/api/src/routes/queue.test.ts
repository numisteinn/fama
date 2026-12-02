import { Episode, MAX_QUEUE_ITEMS, Queue, type QueuePlacement } from "@fama/contracts"
import { beforeAll, beforeEach, expect, it } from "vitest"
import { required } from "../../../../test/required.ts"
import { readJson, startApp, users, WORKER_TOKEN } from "../test-app.ts"

let app: Awaited<ReturnType<typeof startApp>>
const batchDurations: number[] = []

beforeAll(async () => {
  app = await startApp((results) => {
    batchDurations.push(results.reduce((ms, result) => ms + result.meta.duration, 0))
  })
  return () => app.dispose()
})
beforeEach(() => app.reset())

const emptyQueue = { episodeIds: [], updatedAt: null }
const addEpisode = async (as = app.alice) => {
  const response = await as("POST", "/api/episodes", {
    json: { source: { _tag: "Text", title: "Harbour", text: "The harbour is quiet." }, voice: null, speed: 1 },
  })
  expect(response.status).toBe(201)
  return (await readJson(Episode, response)).id
}

const readQueue = async (pending: Response | Promise<Response>) => {
  const response = await pending
  expect(response.status).toBe(200)
  return readJson(Queue, response)
}

const getQueue = (as = app.alice) => readQueue(as("GET", "/api/queue"))
const replace = (episodeIds: readonly string[]) => app.alice("PUT", "/api/queue", { json: { episodeIds } })
const add = (episodeId: string, placement: QueuePlacement, as = app.alice) =>
  as("POST", "/api/queue/items", { json: { episodeId, placement } })
const remove = (episodeId: string, as = app.alice) => as("DELETE", `/api/queue/items/${episodeId}`)

// Seed the same D1 table the episode route writes. This keeps fixture setup out of the cap and latency checks.
const seedEpisodes = async (count: number) => {
  const ids = Array.from({ length: count }, (_, index) => `episode-${index}`)
  await app.env.DB.prepare(`
    INSERT INTO episodes (id, user_id, created_at, source, title, speed, job_state, queued_at)
    SELECT value, ?2, ?3, ?4, 'Harbour', 1, 'Queued', ?3 FROM json_each(?1)
  `).bind(
    JSON.stringify(ids),
    users.alice.id,
    "2026-12-02T10:00:00.000Z",
    JSON.stringify({ _tag: "Text", title: "Harbour", text: "The harbour is quiet." }),
  ).run()
  return ids
}

it("starts empty and requires a client token", async () => {
  expect(await getQueue()).toEqual(emptyQueue)
  for (const token of [null, users.alice.feed, WORKER_TOKEN]) {
    expect((await app.request(token, "GET", "/api/queue")).status).toBe(401)
    expect((await app.request(token, "PUT", "/api/queue", { json: { episodeIds: [] } })).status).toBe(401)
    expect((await app.request(token, "POST", "/api/queue/items", { json: { episodeId: "one", placement: "next" } })).status)
      .toBe(401)
    expect((await app.request(token, "DELETE", "/api/queue/items/one")).status).toBe(401)
  }
})

it("replaces the queue in first occurrence order and can clear it", async () => {
  const one = await addEpisode()
  const two = await addEpisode()
  const first = await readQueue(replace([one, two]))
  expect(first.episodeIds).toEqual([one, two])
  const reordered = await readQueue(replace([two, one, two]))
  expect(reordered.episodeIds).toEqual([two, one])
  const stamp = required(reordered.updatedAt)
  expect(new Date(stamp).toISOString()).toBe(stamp)
  const stored = await app.env.DB.prepare("SELECT position, added_at FROM queue_items ORDER BY position").all()
  expect(stored.results).toEqual([{ position: 0, added_at: stamp }, { position: 1, added_at: stamp }])
  expect(await getQueue()).toEqual(reordered)
  expect(await readQueue(replace([]))).toEqual(emptyQueue)
  expect(await getQueue()).toEqual(emptyQueue)
})

it("inserts and moves Episodes at either edge without duplicating them", async () => {
  const one = await addEpisode()
  const two = await addEpisode()
  const three = await addEpisode()
  expect((await readQueue(add(one, "next"))).episodeIds).toEqual([one])
  expect((await readQueue(add(two, "last"))).episodeIds).toEqual([one, two])
  expect((await readQueue(add(three, "next"))).episodeIds).toEqual([three, one, two])

  const first = await readQueue(add(two, "next"))
  expect(first.episodeIds).toEqual([two, three, one])
  await app.env.DB.prepare("UPDATE queue_items SET added_at = ?").bind("2021-01-01T00:00:00.000Z").run()
  expect(await readQueue(add(two, "next"))).toEqual({ ...first, updatedAt: "2021-01-01T00:00:00.000Z" })
  const last = await readQueue(add(two, "last"))
  expect(last.episodeIds).toEqual([three, one, two])
  expect(Date.parse(required(last.updatedAt))).toBeGreaterThan(Date.parse("2021-01-01T00:00:00.000Z"))
  expect(await readQueue(add(two, "last"))).toEqual(last)
  expect(await getQueue()).toEqual(last)
})

it("isolates each user's queue and rejects unowned or missing Episodes without a partial write", async () => {
  const aliceEpisode = await addEpisode()
  const otherAliceEpisode = await addEpisode()
  const bobEpisode = await addEpisode(app.bob)
  const aliceQueue = await readQueue(add(aliceEpisode, "last"))
  const bobQueue = await readQueue(add(bobEpisode, "last", app.bob))

  for (const id of [bobEpisode, "missing"]) {
    expect((await add(id, "next")).status).toBe(404)
    expect((await replace([otherAliceEpisode, id])).status).toBe(404)
  }
  expect(await readQueue(remove(aliceEpisode, app.bob))).toEqual(bobQueue)
  expect(await getQueue(app.bob)).toEqual(bobQueue)
  expect(await getQueue()).toEqual(aliceQueue)
})

it("preserves surviving order and returns the newest remaining stamp on removal", async () => {
  const one = await addEpisode()
  const two = await addEpisode()
  const three = await addEpisode()
  await readQueue(replace([one, two, three]))
  const earlier = "2021-01-01T00:00:00.000Z"
  const later = "2022-01-01T00:00:00.000Z"
  await app.env.DB.prepare("UPDATE queue_items SET added_at = CASE WHEN episode_id = ? THEN ? ELSE ? END")
    .bind(two, later, earlier).run()
  expect((await getQueue()).updatedAt).toBe(later)
  const survivors = { episodeIds: [one, three], updatedAt: earlier }
  expect(await readQueue(remove(two))).toEqual(survivors)
  expect(await readQueue(remove(two))).toEqual(survivors)
  expect(await getQueue()).toEqual(survivors)
})

it("drops an Episode from the queue when the owner deletes it", async () => {
  const one = await addEpisode()
  const two = await addEpisode()
  const queue = await readQueue(replace([one, two]))
  expect((await app.alice("DELETE", `/api/episodes/${one}`)).status).toBe(204)
  expect(await getQueue()).toEqual({ ...queue, episodeIds: [two] })
  expect((await app.alice("DELETE", `/api/episodes/${two}`)).status).toBe(204)
  expect(await getQueue()).toEqual(emptyQueue)
})

it("rejects malformed JSON bodies and unknown placements", async () => {
  expect((await app.alice("PUT", "/api/queue", { body: "{" })).status).toBe(400)
  expect((await app.alice("PUT", "/api/queue", { json: { episodeIds: [1] } })).status).toBe(400)
  expect((await app.alice("POST", "/api/queue/items", { json: { episodeId: "one", placement: "middle" } })).status).toBe(400)
  expect(await getQueue()).toEqual(emptyQueue)
})

it("caps the distinct IDs at 200 and allows moving an existing item at capacity", async () => {
  const ids = await seedEpisodes(MAX_QUEUE_ITEMS + 1)
  const atCapacity = ids.slice(0, MAX_QUEUE_ITEMS)
  const extra = required(ids[MAX_QUEUE_ITEMS])
  const last = required(atCapacity.at(-1))
  const full = await readQueue(replace([...atCapacity, last]))
  expect(full.episodeIds).toEqual(atCapacity)

  for (const response of [await replace(ids), await add(extra, "next"), await add(extra, "last")]) {
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: "BadRequest" })
  }
  expect(await getQueue()).toEqual(full)
  expect((await readQueue(add(last, "next"))).episodeIds).toEqual([last, ...atCapacity.slice(0, -1)])
})

it("applies concurrent adds to the current queue and keeps the cap", async () => {
  const ids = await seedEpisodes(MAX_QUEUE_ITEMS + 1)
  const almostFull = ids.slice(0, MAX_QUEUE_ITEMS - 1)
  const one = required(ids.at(-2))
  const two = required(ids.at(-1))
  await readQueue(replace(almostFull))
  const results = await Promise.all([add(one, "last"), add(two, "last")])
  expect(results.map((result) => result.status).toSorted((a, b) => a - b)).toEqual([200, 400])
  const added = results[0].status === 200 ? one : two
  expect((await getQueue()).episodeIds).toEqual([...almostFull, added])
})

it("replaces 200 items in one D1 batch with less than 50 ms of SQL time", async () => {
  const ids = await seedEpisodes(MAX_QUEUE_ITEMS)
  await readQueue(replace(ids))

  batchDurations.length = 0
  const order = ids.toReversed()
  expect((await readQueue(replace(order))).episodeIds).toEqual(order)
  expect(batchDurations).toHaveLength(1)
  expect(batchDurations[0]).toBeLessThan(50)
  expect((await getQueue()).episodeIds).toEqual(order)
})
