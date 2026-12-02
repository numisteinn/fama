import { Schema } from "effect"
import { expect, it } from "vitest"
import { AddQueueItem, Queue, ReplaceQueue } from "./queue.ts"

it("decodes ordered Episode IDs and an explicit queue timestamp", () => {
  const decode = Schema.decodeUnknownSync(Queue)
  const empty = { episodeIds: [], updatedAt: null }
  const ordered = { episodeIds: ["two", "one"], updatedAt: "2026-12-02T10:00:00.000Z" }
  expect(decode(empty)).toEqual(empty)
  expect(decode(ordered)).toEqual(ordered)
  expect(() => decode({ episodeIds: [] })).toThrow(/updatedAt/)
})

it("keeps replacement order and duplicates for the server to resolve", () => {
  const decode = Schema.decodeUnknownSync(ReplaceQueue)
  expect(decode({ episodeIds: ["two", "one", "two"] })).toEqual({ episodeIds: ["two", "one", "two"] })
  expect(() => decode({ episodeIds: ["two", 1] })).toThrow(/episodeIds/)
})

it("accepts next and last as the only placements", () => {
  const decode = Schema.decodeUnknownSync(AddQueueItem)
  expect(decode({ episodeId: "one", placement: "next" }).placement).toBe("next")
  expect(decode({ episodeId: "one", placement: "last" }).placement).toBe("last")
  expect(() => decode({ episodeId: "one", placement: "first" })).toThrow(/placement/)
  expect(() => decode({ episodeId: "one" })).toThrow(/placement/)
})
