import type { Document, VoiceRef } from "@fama/contracts"
import { describe, expect, it } from "vitest"
import { diffNarrateAgain } from "~/core/narrateAgainDiff"
import type { NarrateAgainInput } from "~/core/narrateAgainDiff"

const voiceA = "piper:is_IS-salka-medium" as VoiceRef
const voiceB = "kokoro:af_heart" as VoiceRef

const document = (overrides: Partial<Document> = {}): Document => ({
  title: "Harbour Days",
  author: "Ana Reyes",
  language: "en",
  chapters: [
    { title: "One", text: "First chapter." },
    { title: "Two", text: "Second chapter." },
    { title: "Three", text: "Third chapter." },
  ],
  ...overrides,
})

const input = (overrides: Partial<NarrateAgainInput> = {}): NarrateAgainInput => ({
  document: document(),
  voice: voiceA,
  speed: 1,
  ...overrides,
})

const statuses = (original: NarrateAgainInput, edited: NarrateAgainInput) =>
  diffNarrateAgain(original, edited).chapters.map((chapter) => chapter.status)

describe("diffNarrateAgain", () => {
  it("reuses every chapter when the document, voice and speed are unchanged", () => {
    const diff = diffNarrateAgain(input(), input())

    expect(diff.chapters).toEqual([
      { index: 0, title: "One", status: "reused" },
      { index: 1, title: "Two", status: "reused" },
      { index: 2, title: "Three", status: "reused" },
    ])
    expect(diff.reusedCount).toBe(diff.totalCount)
    expect(diff.reusedCount).toBe(3)
    expect(diff.willNarrateCount).toBe(0)
    expect(diff.voiceOrSpeedChanged).toBe(false)
    expect(diff.metadataChanged).toBe(false)
  })

  it("marks only the chapter whose text changed", () => {
    const revised = input({
      document: document({
        chapters: [
          { title: "One", text: "First chapter." },
          { title: "Two", text: "Second chapter, revised." },
          { title: "Three", text: "Third chapter." },
        ],
      }),
    })

    expect(statuses(input(), revised)).toEqual(["reused", "will-narrate", "reused"])
    const diff = diffNarrateAgain(input(), revised)
    expect(diff.reusedCount).toBe(2)
    expect(diff.willNarrateCount).toBe(1)
    expect(diff.voiceOrSpeedChanged).toBe(false)
    expect(diff.metadataChanged).toBe(false)
  })

  it("reuses the chapter again when its text reverts to the original", () => {
    const revised = input({
      document: document({
        chapters: [
          { title: "One", text: "First chapter." },
          { title: "Two", text: "Second chapter, revised." },
          { title: "Three", text: "Third chapter." },
        ],
      }),
    })
    const reverted = input()

    expect(statuses(input(), revised)).toEqual(["reused", "will-narrate", "reused"])
    expect(statuses(input(), reverted)).toEqual(["reused", "reused", "reused"])
  })

  it("marks only the chapter whose title changed", () => {
    const retitled = input({
      document: document({
        chapters: [
          { title: "One", text: "First chapter." },
          { title: "Two", text: "Second chapter." },
          { title: "Three: The End", text: "Third chapter." },
        ],
      }),
    })

    expect(statuses(input(), retitled)).toEqual(["reused", "reused", "will-narrate"])
    expect(diffNarrateAgain(input(), retitled).willNarrateCount).toBe(1)
  })

  it("narrates every chapter when the voice changes", () => {
    const fromNull = diffNarrateAgain(input({ voice: null }), input({ voice: voiceA }))
    expect(fromNull.voiceOrSpeedChanged).toBe(true)
    expect(fromNull.chapters.every((chapter) => chapter.status === "will-narrate")).toBe(true)
    expect(fromNull.reusedCount).toBe(0)
    expect(fromNull.willNarrateCount).toBe(3)

    const betweenVoices = diffNarrateAgain(input({ voice: voiceA }), input({ voice: voiceB }))
    expect(betweenVoices.voiceOrSpeedChanged).toBe(true)
    expect(statuses(input({ voice: voiceA }), input({ voice: voiceB }))).toEqual([
      "will-narrate",
      "will-narrate",
      "will-narrate",
    ])
    expect(betweenVoices.metadataChanged).toBe(false)
  })

  it("narrates every chapter when the speed changes", () => {
    const diff = diffNarrateAgain(input({ speed: 1 }), input({ speed: 1.25 }))

    expect(diff.voiceOrSpeedChanged).toBe(true)
    expect(diff.metadataChanged).toBe(false)
    expect(diff.chapters.every((chapter) => chapter.status === "will-narrate")).toBe(true)
    expect(diff.reusedCount).toBe(0)
    expect(diff.willNarrateCount).toBe(diff.totalCount)
  })

  it("narrates every chapter when document metadata changes", () => {
    const edits: ReadonlyArray<Document> = [
      document({ title: "Harbour Days, Revised" }),
      document({ author: "Ana Reyes-Lund" }),
      document({ author: null }),
      document({ language: "is" }),
    ]

    for (const edited of edits) {
      const diff = diffNarrateAgain(input(), input({ document: edited }))
      expect(diff.metadataChanged).toBe(true)
      expect(diff.voiceOrSpeedChanged).toBe(false)
      expect(diff.chapters.every((chapter) => chapter.status === "will-narrate")).toBe(true)
      expect(diff.reusedCount).toBe(0)
    }
  })

  it("narrates an added chapter and reuses the chapters before it", () => {
    const extended = input({
      document: document({
        chapters: [
          { title: "One", text: "First chapter." },
          { title: "Two", text: "Second chapter." },
          { title: "Three", text: "Third chapter." },
          { title: "Four", text: "Fourth chapter." },
        ],
      }),
    })

    const diff = diffNarrateAgain(input(), extended)
    expect(statuses(input(), extended)).toEqual(["reused", "reused", "reused", "will-narrate"])
    expect(diff.totalCount).toBe(4)
    expect(diff.reusedCount).toBe(3)
    expect(diff.willNarrateCount).toBe(1)
    expect(diff.voiceOrSpeedChanged).toBe(false)
    expect(diff.metadataChanged).toBe(false)
  })
})
