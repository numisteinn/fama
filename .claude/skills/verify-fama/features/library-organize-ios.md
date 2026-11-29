# Organize the iPhone Library

Search the Library by Episode title, author, or Chapter title. Filter and sort the results. Use each Episode's actions to change its title, author, Archive status, or listening progress.

## Sub-features

- Inbox shows unplayed and in-progress Episodes, plus Jobs that are queued, running, in Review, or failed. Listening shows started Episodes. Finished shows Episodes that count as played. Archived shows Episodes in the Archive.
- The row shows the author, a progress bar, and time left or `Played` when there is saved listening progress.
- Search works within the selected filter. Sort by `Recently played`, `Newest`, or `Shortest`.
- The actions menu also gives access to `Narrate again` for a Ready or Failed Episode. The Delete swipe stays on the row.

## How to get to it (user POV)

Open `Library`. Enter text in `Search Library`, tap a filter, or open `Sort`. Tap `Actions for <title>` to change an Episode.

## Driving it with preview tools and agent-device

1. Start the local verification instance and connect the iPhone dev client. In `Add`, submit `article.html` and `harbour-days.epub` from the fixture server. Wait for both Episodes to be Ready. Save the initial list with `fama-verify api GET /api/episodes`.
2. In `Inbox`, check that `Harbour Days` shows `Fama Fixtures` below the title. Search for `fAmA fIxTuReS`, then `Evening`. Both searches find `Harbour Days`. Search for an absent term, check `No matches in Inbox`, and tap `Clear search`.
3. Tap `Sort` and select `Shortest`. Check that the shorter Episode comes first. Select `Newest`, then `Recently played`. Play part of an Episode, pause, and return to `Library`. Find it in `Listening` with progress and time left. Confirm its progress with `GET /api/episodes/<id>`.
4. Open the Episode's actions and choose `Mark Played`. Find it in `Finished` with `Played`. Check that the API's saved progress equals the total duration. Pull to refresh. Open its actions again and choose `Mark Unplayed`. Find it in `Inbox`, with position 0 in the API.
5. Choose `Archive`. Open `Archived` and confirm the Episode moved there. Save the API response with a non-null `archivedAt`. Choose `Unarchive` and confirm it returns to `Inbox`. Read the API response again and check that `archivedAt` is null.
6. Open `Edit Title & Author`. Clear the title and check that Save is disabled. Enter a new title with spaces before and after it. Clear the author and tap `Save`. Check the new title on the row and in the API, with no outer spaces and a null author. Open the sheet again, make a change, tap `Cancel`, and confirm the saved title stays the same.
7. Save before and after snapshots for each action. For a save error, disconnect the simulator from the local server while the sheet is open and tap `Save`. Check that the sheet stays open, shows the error, and keeps the edits. Restore the connection.

## Gotchas

- To verify a saved mark, wait for the API to return the new position before refreshing. The phone keeps a pending mark when the server cannot be reached and sends it on the next Library load.
- Marking a loaded Episode pauses playback and moves the Player to the marked position.
- The end of the audio available during narration does not count as Played. Mark Played is available once the Episode is Ready.
- Unarchiving a finished Episode puts it back in `Finished`.
