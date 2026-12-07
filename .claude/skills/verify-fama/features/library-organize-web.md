# Organize the web Library

Inbox shows Episodes that still need work or listening. Search finds an Episode by title, author or Chapter title. Use the row actions to put an Episode in Archive, set its listening progress, or edit its title and author.

## Sub-features

- Inbox includes Listening and Episodes still in production. Finished shows playable Episodes whose listening position is at the end. Archived Episodes appear only in Archived.
- Search updates the rows and counts as you type. Clear search restores the selected filter. Sort by Recently played, Newest or Shortest.
- A played Episode shows Played. A partially played Episode shows a progress bar and time left.
- Archive keeps the audio and current playback. Mark played and Mark unplayed set the stored position to the end and to zero. If that Episode is loaded, the player closes.
- Edit title and author opens a form with the current values. It trims both values and allows an empty author. An empty title or a failed write keeps the form open with an error.

## How to get to it (user POV)

- Open the web Library. Search and the four filters are below the Add bar.
- Open **Actions for &lt;title&gt;** in a row. Choose **Archive**, **Unarchive**, **Mark played**, **Mark unplayed** or **Edit title and author**, as applicable.
- Press Enter to save an edit or Escape to close the form.

## Driving it with preview tools and agent-device

- Start the local verifier. Add `harbour-days.epub` and paste the link to `article.html` from the fixture server. Wait for both Episodes to be Ready. Save the Inbox screenshot and the result of `fama-verify api GET /api/episodes`.
- Search for `EVENING` to show Harbour Days. Search for `Fama Fixtures` to show both Episodes. Search for a missing word and check **No matching episodes**. Use **Clear search**. Select **Shortest** and check the order against the duration in the API response.
- Play Harbour Days and pause after a few seconds. Its row shows time left. It now appears in **Listening**. Open the row actions and mark it played. Check **Finished** for its Played label, then mark it unplayed and check **Inbox**.
- After each mark, save the Episode from the API and read the browser's `fama.progress.<id>` entry. The positions and timestamps match. Reload and check that the result holds.
- Play Harbour Days, then archive it. The row leaves Inbox and the playback position continues to advance. Check that **Archived** shows the row and the API returns an `archivedAt` stamp. Unarchive it and check that the row returns and the stamp is `null`.
- Edit the title and author. Try spaces as the title and press Enter. Check **Enter a title**. Use Escape, reopen the form, enter a title with spaces at both ends and clear the author. Press Enter. Check the new row title, and save the API response with the trimmed title and `author: null`.
- Save before and after screenshots and the API reads under `$EVIDENCE/library-organize-web/`.

## Gotchas

- Search filters the selected status. A title can be in Archived even when Inbox shows no matches.
- Mark actions are available once the job has ended and has audio. Reaching the end of the available Chapters of a Running Episode keeps it in Inbox.
- The end margin is three seconds. Position zero stays unplayed, even for a very short Episode.

## Home Shelf and List

Home starts in Shelf view. Files use standing book covers; links and text use square covers. Switch to List and back. Check search, all four status filters, sort, Episode actions, delete confirmation and Up Next in both views. With an unfinished Episode and a Queued, Running, Review or Failed Job, check Continue and Making now above the shelf. Search and smart shelves hide this band.
