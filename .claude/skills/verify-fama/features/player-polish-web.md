# Web player shortcuts and scrubber

Use the local web app from [Verify Fama](../SKILL.md). Add `harbour-days.epub` and `harbour.md` through [Add a file](./add-file.md). Wait for both Episodes to be Ready.

## Keyboard shortcuts

1. Before you play an Episode, click an empty part of the Library. Press `?`. The Keyboard shortcuts dialog lists Space, both arrows, both brackets, R, /, ?, and Esc. Press `?` again to close it. Open it again and check Escape from the focused Close button. Check the Close button and the backdrop on separate opens.
2. Focus the `Link or text` field. Press `?` and check that it types in the field. Clear the field. Test a shortcut with Control, Option (Alt), or Command (Meta) held down. The app ignores it.
3. With the Library search input present, click an empty part of the Library and press `/`. Check that `#library-search` has focus and the slash stays out of the input. On a build without the search input, check that the app leaves focus in place.
4. Play `Harbour Days`. Click a blank part of the page to move focus off the button. Press `]` and `[`. Check the playback speed button and the stored value in `localStorage["fama.rate"]`. Repeat at 0.75× and 3× to check both limits. Press `R` twice and check that Read-along opens and closes. Check Space and both arrows.
5. If a legacy Episode with no timing files is available in the local Library, play it and press `R`. Read-along stays closed. The scene test also covers this case.

## Scrubber

1. With `Harbour Days` loaded, find the group `Position`. Check for one `[data-chapter-tick]` between the ends of the track.
2. Hover on each side of the tick. Check that the timestamp increases and the Chapter title changes from `Morning` to `Evening`. Hover near each end and check that the tooltip fits within the track bounds. Move off the track and check that it disappears.
3. Drag the slider through the Chapter boundary. Check that the position moves during the drag and playback seeks on release.
4. Play `Harbour Note`. Check that there are no Chapter ticks and the tooltip shows only the timestamp.

Save screenshots of the open dialog and the tooltip on both sides of the Chapter tick under `$EVIDENCE/player-polish-web/`. Save `fama-verify api GET /api/episodes` with the evidence and close the preview tab.
