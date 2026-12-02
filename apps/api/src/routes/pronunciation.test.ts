import { ClaimResponse, Episode, MAX_PRONUNCIATION_RULES, PronunciationList, PronunciationRule } from "@fama/contracts"
import { beforeAll, beforeEach, expect, it } from "vitest"
import { readJson, startApp, users } from "../test-app.ts"

let app: Awaited<ReturnType<typeof startApp>>

beforeAll(async () => {
  app = await startApp()
  return () => app.dispose()
})
beforeEach(() => app.reset())

const path = "/api/pronunciations"
const put = async (json: unknown, request = app.alice) => {
  const response = await request("PUT", path, { json })
  expect(response.status).toBe(200)
  return readJson(PronunciationRule, response)
}
const list = async (request = app.alice) => {
  const response = await request("GET", path)
  expect(response.status).toBe(200)
  return (await readJson(PronunciationList, response)).rules
}

it("upserts and sorts owner rules, and deletes only an owned rule", async () => {
  const first = await put({ term: " Zed ", spoken: "Zee" })
  expect(first).toMatchObject({ term: "Zed", language: null, caseSensitive: false })
  expect(await put({ term: "Zed", spoken: "Zee", language: null })).toEqual(first)
  const updated = await put({ term: "Zed", spoken: "zeed", caseSensitive: true })
  expect(updated).toMatchObject({ id: first.id, createdAt: first.createdAt, spoken: "zeed", caseSensitive: true })
  const regional = await put({ term: "Zed", spoken: "Z", language: " EN-US " })
  expect(regional.language).toBe("en-us")
  expect(regional.id).not.toBe(first.id)
  const lower = await put({ term: "apple", spoken: "a-pull" })
  expect(await list()).toEqual([lower, ...[updated, regional].toSorted((a, b) => a.id.localeCompare(b.id))])
  expect(await list(app.bob)).toEqual([])

  const rulePath = `${path}/${first.id}`
  expect((await app.bob("DELETE", rulePath)).status).toBe(404)
  expect((await app.alice("DELETE", rulePath)).status).toBe(204)
  expect((await app.alice("DELETE", rulePath)).status).toBe(404)
  expect((await list()).map((rule) => rule.id)).toEqual([lower.id, regional.id])
})

it("checks credentials and rejects invalid input", async () => {
  expect((await app.request(null, "GET", path)).status).toBe(401)
  expect((await app.asWorker("PUT", path, { json: { term: "Fama", spoken: "Fah-mah" } })).status).toBe(401)
  expect((await app.alice("PUT", path, { json: { term: " ", spoken: "Fah-mah" } })).status).toBe(400)
})

it("allows only one concurrent insert at the cap and still permits updates", async () => {
  await app.env.DB.prepare(
    `WITH RECURSIVE seed(i) AS (VALUES (1) UNION ALL SELECT i + 1 FROM seed WHERE i < ?)
     INSERT INTO pronunciations (id, user_id, term, spoken, created_at, updated_at)
     SELECT 'id-' || i, ?, 'Term-' || i, 'Old', '2026-01-01', '2026-01-01' FROM seed`,
  ).bind(MAX_PRONUNCIATION_RULES - 1, users.alice.id).run()
  const responses = await Promise.all(["First", "Second"].map((term) =>
    app.alice("PUT", path, { json: { term, spoken: term } }),
  ))
  expect(responses.map((response) => response.status).toSorted((a, b) => a - b)).toEqual([200, 400])
  const updated = await put({ term: "Term-1", spoken: "New" })
  expect(updated).toMatchObject({ id: "id-1", spoken: "New", createdAt: "2026-01-01" })
  expect(updated.updatedAt).not.toBe(updated.createdAt)
  expect(await list()).toHaveLength(MAX_PRONUNCIATION_RULES)
  expect(await put({ term: "Term-1", spoken: "Bob" }, app.bob)).toMatchObject({ spoken: "Bob" })
})

it("attaches only the Episode owner's rules to Narrate and Sample claims", async () => {
  const rule = { term: "Fama", spoken: "Fah-mah", language: "en", caseSensitive: true }
  await put(rule)
  await put({ ...rule, spoken: "Bob" }, app.bob)
  const text = "Fama turns text into audio."
  const create = await app.alice("POST", "/api/episodes", {
    json: { source: { _tag: "Text", title: "Fama", text }, voice: null, speed: 1 },
  })
  expect(create.status).toBe(201)
  const { id } = await readJson(Episode, create)
  const voice = { id: "kokoro:af_heart", name: "Heart", engine: "kokoro", language: "en", gender: "female" }
  const claim = async () => {
    const response = await app.asWorker("POST", "/api/worker/claim", { json: { workerId: "w1", voices: [voice] } })
    expect(response.status).toBe(200)
    return (await readJson(ClaimResponse, response)).work
  }
  const narrate = await claim()
  expect(narrate).toMatchObject({ _tag: "Narrate", episodeId: id, pronunciations: [rule] })
  const params = new URLSearchParams({ workerId: "w1", leaseToken: narrate.leaseToken })
  expect((await app.asWorker("PUT", `/api/worker/jobs/${id}/document?${params.toString()}`, {
    json: { title: "Fama", author: null, language: "en", chapters: [{ title: "Fama", text }] },
  })).status).toBe(200)
  expect((await app.alice("POST", `/api/episodes/${id}/samples`, { json: { voices: [voice.id] } })).status).toBe(200)
  const newRule = { ...rule, spoken: "Fah muh" }
  await put(newRule)
  expect(await claim()).toMatchObject({ _tag: "Sample", episodeId: id, pronunciations: [newRule] })
})
