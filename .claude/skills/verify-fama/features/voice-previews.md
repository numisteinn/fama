# Voice previews

The Voice catalog gives clients a URL for each ready preview. The clip plays from public storage without an Episode, a token, or a running narration Worker.

## Sub-features

- Register Voices and list those that need a preview.
- Generate missing previews, regenerate one Voice, or regenerate the local catalog.
- Serve AAC clips with byte ranges, `HEAD`, and a cache revision.
- Play or stop a preview in the web Add bar and Narrate Again Voice pickers.
- Play or stop a preview in the iPhone Voice picker on Add and Narrate Again.

## How to get to it (user POV)

On the web, open the Voice picker in the Add bar or in Narrate Again and activate the play control next to a Voice. On iPhone, tap **Voice** on Add or Narrate Again and tap the play button on a Voice row. In both apps, previewing keeps the menu open and the selected Voice unchanged; selecting a Voice row or closing the picker stops the clip.

To check the catalog directly, read `GET /api/voices` with the client token and open the returned `previewUrl` at the server origin. A Voice with no preview has a `null` URL.

## Driving it with preview tools and agent-device

### CLI and HTTP

Use the commands below to test the routes on the disposable API.

1. Run `fama-verify up --no-worker` and use the evidence directory it prints.
2. From `worker/`, run `uv run fama previews --api http://localhost:8788 --token dev-worker-token --voice piper:is_IS-salka-medium`. Save the output.
3. Save `fama-verify api GET /api/voices` as JSON. Read Salka's `previewUrl`. Check that the other Voices have `null` URLs.
4. With no token, fetch the clip to a `.m4a` file and run `ffprobe` on it. Check the codec and duration. Save response headers for `GET`, `HEAD`, and `GET` with `Range: bytes=0-15`. The range must return `206`. The versioned URL must have a one-year immutable cache header. The URL without the query must have a 300-second cache header.
5. Run the same CLI command again. Check the catalog for a new revision. Run `fama-verify down`.

### Web Voice pickers

1. Run `fama-verify up`. Generate two Voice previews with `fama previews` as shown above. Use Salka and Steinn. Leave other Voices without previews. Open the local web app after the uploads finish.
2. Open `Voice: Auto` in the Add bar. Look for `Preview Salka` and `Preview Steinn`. These are menu items with checked states. Check that Auto and Voices with a null `previewUrl` have no preview control.
3. Activate `Preview Salka`. Check that the menu stays open, Auto stays selected, and `Stop preview of Salka` is checked. Activate `Preview Steinn` before Salka finishes. Check that only Steinn has a stop control. Stop Steinn. Check that both controls show Play. Use the arrow keys to move to a preview control and Enter or Space to activate it.
4. Start a preview and close the menu with Escape or an outside click. Repeat and select a Voice row while a preview plays. Check that the menu closes, the clip stops, and only selecting a row changes the selected Voice. Open the menu again, let a preview end, and check that its play control returns.
5. Add the Icelandic fixture through the Add bar and wait for the Episode to be Ready. Start Episode playback. Open the Voice picker and play a preview. Check that the Episode pauses at its current position. Close the menu and play the Episode again. Check that it resumes from this position.
6. Open Narrate Again for the Episode. Repeat the preview, stop, and selection checks in its Voice picker. Check that previewing leaves the current Voice and speed in place. Capture the menu before and during a preview. Save the clip request status and the Episode playback position.
7. Close the preview tab and run `fama-verify down`.

### iPhone Voice picker

1. Run `fama-verify up --no-worker`. Generate previews for Salka and Steinn with `fama previews --voice` as above. Check that both URLs are present and leave at least one other Voice without a preview. Start Metro and connect the simulator to the verification server as described in the skill.
2. On Add, open **Voice**. Check that **Auto** and Voices with a `null` URL have no play button. Tap **Preview Salka**. Check that the sheet stays open, the selected row stays checked, and the button becomes **Stop preview of Salka**.
3. Tap **Preview Steinn** while Salka plays. Check that only Steinn shows a stop button. Tap **Stop preview of Steinn** and check that it returns to play. Play again and let the clip finish. Check that the play button returns.
4. While a preview plays, tap **Done**. Open the picker again and check that playback has stopped and the Voice stayed the same. Repeat by swiping the sheet down. Play a preview and tap a Voice name. Check that the sheet closes, playback stops, and the Voice field shows the selected Voice.
5. Run `fama-verify worker`. Create an Episode from the Add screen and wait until it is Ready. Start the Episode, close the player, and open the Add Voice picker. Start a preview and check that the Episode pauses. Close the sheet and check that the Episode stays paused.
6. Open **Narrate again** for the Ready Episode. Repeat the preview and selection steps. Check that previewing keeps the current Voice and that selecting a different Voice closes the sheet and enables **Apply voice & speed**.
7. Save snapshots or screenshots under `$EVIDENCE/voice-previews/`. Restore the simulator connection and run `fama-verify down`.

## Gotchas

- Use the encoded path from the catalog. Prefix the server origin.
- Use a Voice for which the local engine can load its model.
- An Episode Sample uses the Episode's Document. A Voice preview uses a fixed introduction.
