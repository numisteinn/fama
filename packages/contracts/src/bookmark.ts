import { Array as Arr, Order, Schema } from "effect"
import { EpisodeId } from "./ids.ts"

export const BookmarkId = Schema.String.pipe(Schema.brand("BookmarkId"))
export type BookmarkId = typeof BookmarkId.Type

export const Bookmark = Schema.Struct({
  id: BookmarkId,
  episodeId: EpisodeId,
  chapterIndex: Schema.Int,
  offsetMs: Schema.Int,
  endOffsetMs: Schema.NullOr(Schema.Int),
  quote: Schema.String,
  note: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
})
export interface Bookmark extends Schema.Schema.Type<typeof Bookmark> {}

export const BookmarkList = Schema.Struct({ bookmarks: Schema.Array(Bookmark) })
export interface BookmarkList extends Schema.Schema.Type<typeof BookmarkList> {}

const NonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const Quote = Schema.Trim.check(Schema.isMaxLength(2000))
const Note = Schema.NullOr(Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(4000)))

export const CreateBookmark = Schema.Struct({
  chapterIndex: NonNegativeInt,
  offsetMs: NonNegativeInt,
  endOffsetMs: Schema.optionalKey(Bookmark.fields.endOffsetMs),
  quote: Quote,
  note: Schema.optionalKey(Note),
}).check(Schema.makeFilter(
  ({ offsetMs, endOffsetMs }) => endOffsetMs === undefined || endOffsetMs === null || endOffsetMs >= offsetMs,
  { expected: "endOffsetMs to be absent, null or at least offsetMs" },
))
export interface CreateBookmark extends Schema.Schema.Type<typeof CreateBookmark> {}

export const UpdateBookmark = Schema.Struct({ note: Note })
export interface UpdateBookmark extends Schema.Schema.Type<typeof UpdateBookmark> {}

const timestamp = (ms: number): string => {
  const seconds = Math.floor(ms / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = String(Math.floor(seconds / 60) % 60).padStart(2, "0")
  const remainder = String(seconds % 60).padStart(2, "0")
  return hours === 0 ? `${minutes}:${remainder}` : `${hours}:${minutes}:${remainder}`
}

const sortBookmarks = Arr.sortBy<ReadonlyArray<Bookmark>>(
  Order.mapInput(Order.Number, ({ chapterIndex }) => chapterIndex),
  Order.mapInput(Order.Number, ({ offsetMs }) => offsetMs),
  Order.mapInput(Order.String, ({ createdAt }) => createdAt),
)

/** Formats bookmarks for one Episode. Add prior Chapter durations to show timestamps on its full timeline. */
export const formatBookmarksMarkdown = (
  episode: { title: string; author: string | null; chapters: ReadonlyArray<{ index: number; title: string; durationMs: number }> },
  bookmarks: ReadonlyArray<Bookmark>,
): string => {
  const sections = [`# ${episode.title}`]
  if (episode.author !== null && episode.author !== "") sections.push(`By ${episode.author}`)

  const chapters = Arr.sortWith(episode.chapters, ({ index }) => index, Order.Number)
  let chapterStartMs = 0
  let chapterCursor = 0
  let lastIndex: number | undefined
  for (const bookmark of sortBookmarks(bookmarks)) {
    if (bookmark.chapterIndex !== lastIndex) {
      let chapter = chapters[chapterCursor]
      while (chapter !== undefined && chapter.index < bookmark.chapterIndex) {
        chapterStartMs += chapter.durationMs
        chapterCursor += 1
        chapter = chapters[chapterCursor]
      }
      const title = chapter?.index === bookmark.chapterIndex ? chapter.title : `Chapter ${bookmark.chapterIndex + 1}`
      sections.push(`## ${title}`)
      lastIndex = bookmark.chapterIndex
    }
    sections.push(`**${timestamp(chapterStartMs + bookmark.offsetMs)}**`)
    if (bookmark.quote !== "") {
      sections.push(bookmark.quote.split(/\r\n?|\n/).map((line) => line === "" ? ">" : `> ${line}`).join("\n"))
    }
    if (bookmark.note !== null) sections.push(bookmark.note)
  }
  return `${sections.join("\n\n")}\n`
}
