# Bookmarks on the web

Save a Bookmark while an Episode plays or select a quote in Read-along. Open Bookmarks to jump to a position, edit a note, delete a Bookmark, or export the list as Markdown.

## Sub-features

- Press B or click Bookmark to save the current Segment. With no Timing, save the Chapter position and leave the quote empty.
- Select text in Read-along and click Save highlight. Read-along marks the saved Segments.
- Open Bookmarks to see the current Episode's Bookmarks in playback order. Click a timestamp to jump to it.
- Type or clear a note and click Save note. Click Export Markdown to download the Bookmarks and notes.

## How to get to it (user POV)

Attach `harbour-days.epub` in the web Add bar. Click Add and let the Worker narrate it. Play Harbour Days. The player shows Bookmark, Bookmarks and Text.

## Driving it with preview tools and agent-device

1. Run the local verification stack. Open its web app in a fresh preview tab and add the fixture from the Add bar. Wait for the Episode to become Ready.
2. Play the Episode, pause during a Segment, and save a screenshot. Record the player position. Press B. Open Bookmarks and check the timestamp and quote against the Chapter's Timing file and `GET /api/bookmarks?episodeId=<id>`.
3. Type a note and click Save note. Read the same API list to confirm the note. Close Bookmarks, seek to another time, then open the list and click the saved timestamp. Check the Position slider.
4. Open Text. Select part of a different Segment and click Save highlight. Check the marked Segment and the API list. Save an after screenshot.
5. Open Bookmarks. Click Export Markdown. Check the downloaded `.md` file for the Episode title, Chapter, full Episode timestamp, quote, and note.
6. Delete the new highlight from Bookmarks. Read the API list and check that its Read-along mark is gone. Close the preview tab and stop the stack.

## Gotchas

- A Bookmark uses offsets from one Chapter. Make each Read-along selection within one Chapter. The panel and Markdown use the full Episode timeline.
- Save note writes the note to the API. Clear the text and save to remove the note.
- B has no effect while typing in a text field. Open the keyboard shortcuts help while an Episode is loaded to see B.

## Notebook

Open Notebook in the sidebar. It loads `GET /api/bookmarks` across all Episodes. Search quotes and notes, choose All, With notes, English or Íslenska, then use Copy Markdown or Download .md. Click a saved position to play it in Read-along. Delete a Bookmark and confirm it is absent from the refreshed API list. A failed fetch shows Retry.
