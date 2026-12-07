import type { Document, DocumentChapter, VoiceRef } from "@fama/contracts"

/**
 * Whether narrating again reuses a Chapter's audio or makes it again.
 *
 * The Worker's `inputHash` covers index, Chapter title, Chapter text, Document title, author, language, voice and
 * speed (`docs/api.md`). A change to a shared input makes every Chapter stale, so only the Chapter inputs can keep
 * audio that the stored Document already has.
 */
export type ChapterNarrationStatus = "reused" | "will-narrate"

export interface NarrateAgainInput {
  readonly document: Document
  readonly voice: VoiceRef | null
  readonly speed: number
}

export interface ChapterNarrationDiff {
  readonly index: number
  readonly title: string
  readonly status: ChapterNarrationStatus
}

export interface NarrateAgainDiff {
  readonly chapters: ReadonlyArray<ChapterNarrationDiff>
  readonly reusedCount: number
  readonly willNarrateCount: number
  readonly totalCount: number
  readonly voiceOrSpeedChanged: boolean
  readonly metadataChanged: boolean
}

const chapterStatus = (
  chapter: DocumentChapter,
  originalChapter: DocumentChapter | undefined,
  sharedInputsMatch: boolean,
): ChapterNarrationStatus =>
  sharedInputsMatch && originalChapter !== undefined && originalChapter.title === chapter.title &&
    originalChapter.text === chapter.text
    ? "reused"
    : "will-narrate"

export const diffNarrateAgain = (
  original: NarrateAgainInput,
  edited: NarrateAgainInput,
): NarrateAgainDiff => {
  const voiceOrSpeedChanged = edited.voice !== original.voice || edited.speed !== original.speed
  const metadataChanged = edited.document.title !== original.document.title ||
    edited.document.author !== original.document.author ||
    edited.document.language !== original.document.language
  const sharedInputsMatch = !voiceOrSpeedChanged && !metadataChanged
  const chapters = edited.document.chapters.map((chapter, index) => ({
    index,
    title: chapter.title,
    status: chapterStatus(chapter, original.document.chapters[index], sharedInputsMatch),
  }))
  const reusedCount = chapters.filter((chapter) => chapter.status === "reused").length
  const totalCount = chapters.length
  return {
    chapters,
    reusedCount,
    willNarrateCount: totalCount - reusedCount,
    totalCount,
    voiceOrSpeedChanged,
    metadataChanged,
  }
}
