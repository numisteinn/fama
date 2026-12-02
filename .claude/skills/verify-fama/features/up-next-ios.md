# Up Next on iPhone

Use the Library to add Ready Episodes to Up Next. Edit the order in the Player. When an Episode finishes, the iPhone plays the next Ready Episode and removes it from Up Next. Settings can also send the finished Episode to Archive.

## Sub-features

- Play next, Add to queue, Move up, Move down, Remove, Clear, and Play.
- Shared Up Next order across devices signed in as the same User.
- Native playback handoff in the background, with new Now Playing details.
- End of Chapter Sleep Timer holds Up Next. Auto-archive starts off and stays set on this iPhone after relaunch.

## How to get to it (user POV)

In Library, tap **Actions for** a Ready Episode. Tap **Play next** to put it first or **Add to queue** to put it last. Open the Player and tap **Up Next**. Tap a title to play it, or use the controls on its row to move or remove it. **Clear** removes all Episodes from Up Next. To change Archive behavior, open Settings and tap **Auto-archive finished episodes**.

## Driving it with preview tools and agent-device

1. Follow the iPhone launch steps in the skill. Build and install the dev client from this checkout to include the Swift module.
2. In Add, create three short Episodes named A, B and C. Wait for each to reach Ready. Use the Library actions to add C to the queue and put B first. Open A and tap **Up Next**. Capture the panel. Move C up and then down, and compare the order with `fama-verify api GET /api/queue`.
3. Turn on Auto-archive in Settings. Open A again and seek near its end. Send the app to the background while audio plays. Check Now Playing changes to B, then return to Fama and capture two advancing positions on B. Read `GET /api/queue` and `GET /api/episodes/<A-id>`. B leaves the queue, C stays, and A has an Archive date.
4. With C still queued, arm **End of chapter** on B and let its last Chapter end. Check that playback stops on B and C remains queued. Turn Auto-archive off and relaunch to check that the setting stays off.
5. Add an Episode again. Play C from Up Next, remove the remaining Episode, and check the queue. Add two Episodes, then tap **Clear** and check that `GET /api/queue` is empty.

## Gotchas

- A Ready Episode needs at least one Chapter to play from Up Next.
- The iPhone stages one successor in Swift. The app can stage another after it processes the handoff.
- If the Expo tools button covers a control, hide it for the test run.
- Give the app time to sync after coming to the foreground before reading the API. Lock-screen timing on a physical iPhone and foreground Simulator playback provide different evidence.
