# Bookmarks

A Bookmark saves a position or text highlight in a Chapter. The API stores it with the User's Episode so each client can read it.

## Sub-features

- Save a Chapter position, quote and optional note.
- Edit or clear a note.
- List Bookmarks for one Episode in playback order or across the library newest first.
- Remove a Bookmark. Deleting an Episode removes its Bookmarks.

## How to get to it (user POV)

Use the client API for Bookmark creation, note edits, lists and deletion. The shared `formatBookmarksMarkdown` helper formats Bookmarks for one Episode.

## Driving it with preview tools and agent-device

Use the local API. Run `fama-verify up` and `fama-verify doctor`. Use the fixture server and evidence paths printed by `up`.

1. Create an Episode from `harbour-days.epub` on the fixture server with `POST /api/episodes`. Run `fama-verify wait <episodeId>` and save the Ready Episode JSON.
2. Read the Timing files from the private media URLs in the Episode. For Chapter 1, then Chapter 0, use `fama-verify api POST /api/episodes/<episodeId>/bookmarks -H 'Content-Type: application/json' --data '<json>'`. Send `chapterIndex`, `offsetMs` from a Segment's `startMs`, `endOffsetMs` from its `endMs`, `quote` from its `text`, and a `note`. Expect `201` and save both responses.
3. Send `{"note":"Follow up"}` with `PATCH /api/bookmarks/<id>` for the Chapter 0 Bookmark. Expect `200` and the new note. Read `GET /api/bookmarks?episodeId=<episodeId>` and save the JSON. Check that Chapter 0 precedes Chapter 1 and that the positions, quotes and note match the writes.
4. Delete both Bookmarks with `DELETE /api/bookmarks/<id>`. Expect `204` for each. Save the final Episode Bookmark list and check it contains `{"bookmarks":[]}`.
5. Run `fama-verify down` to stop the local instance and save its logs.

## Gotchas

- Send offsets from the start of each Chapter. The Markdown helper adds the durations of earlier Chapters to show the full Episode time.
- Omit a note on creation or send `null`. Send `null` in a note edit to clear it. Blank text notes get `400`.
- Use `pnpm --filter @fama/api test src/routes/bookmark.test.ts` for cross-User access, cascading deletes and the D1 query plan. Use `pnpm --filter @fama/contracts test bookmark.test.ts` for validation and Markdown output.
