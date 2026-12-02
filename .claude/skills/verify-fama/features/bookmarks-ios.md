# Bookmarks on iPhone

Save a Bookmark from the Player or press and hold a sentence in Read-along to save a highlight. The Bookmarks panel opens the saved position, edits notes, removes Bookmarks, and shares a Markdown file.

## Sub-features

- Save a Bookmark at the current Segment in the Player.
- Save and tint the exact Segment pressed in Read-along.
- Seek, edit or clear a note, and delete from the Bookmarks panel.
- Share the Episode's Bookmarks as Markdown.

## How to get to it (user POV)

Open a playable Episode. Tap **Bookmark** at the bottom of the Player. Tap **Read along**, then press and hold a sentence. Tap **Bookmarks** in the top bar to see both saves.

## Driving it with preview tools and agent-device

Use the local run, the iPhone setup and the cleanup in the [verification skill](../SKILL.md). Put evidence in the `bookmarks-ios` folder.

1. Add `harbour-days.epub` from the fixture server in the Add screen. Wait for the Episode to be Ready. Open the Player and pause in the first Chapter.
2. Tap **Bookmark**. Open **Chapters** and pick the second Chapter. Open **Read along** and press and hold a different sentence. Check for **Bookmark saved**. Tap a different sentence and check that the saved tint remains.
3. Save the response from `fama-verify api GET /api/bookmarks?episodeId=<id>`. Compare both quotes and both offsets with the corresponding Timing files. Check that the highlight did not move playback.
4. Open **Bookmarks**. Tap the second row and check that the Player seeks to the first Chapter's duration plus that Bookmark's offset. Use **Edit note at <time>**, enter a note, and tap **Save**. Read the Bookmark list again to check the note.
5. Tap **Share Markdown**. Check that the iOS share sheet shows the exported text document and **Save to Files**. Dismiss the sheet. Use **Delete Bookmark at <time>** and check that the row, API entry and Read-along tint are gone.

## Gotchas

- Bookmark offsets are in milliseconds from the start of the Chapter. Player and Markdown timestamps use the whole Episode.
- A short tap seeks. A long press saves the Segment at the touch point.
- Swipe down on the Bookmarks list to refresh it. Opening the panel and returning to the app also refresh it.
