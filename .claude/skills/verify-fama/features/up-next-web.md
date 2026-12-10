# Up Next on the web

Up Next sets the order in which Episodes play. Fama starts the first playable Episode in Up Next when the current Episode finishes. The list syncs with the API. A setting can also send finished Episodes to Archive.

## Sub-features

- **Play next** puts an Episode first. **Add to queue** puts it last. Each Episode appears once.
- **Play now** plays and removes the selected Episode. The drawer also has controls to move, remove, and clear entries.
- The player advances after a natural finish. **End of chapter**, Pause, and a seek to the end leave Up Next in place.
- **Auto-archive finished episodes** defaults to off. Turn it on to send an Episode to Archive when playback finishes.

## How to get to it (user POV)

Open **Actions for <title>** in the Library for **Play next** and **Add to queue**. Open **Up Next** in the player bar to see or change the list. Before playback loads, **Up Next** is in the header. The archive switch is in **Feed & Settings**.

## Driving it with preview tools and agent-device

Use the web baseline in [the feature map](./README.md). Add two short Sources through the Add bar. Wait until their Episodes are Ready. Call them A and B.

1. Add A to the queue, then choose **Play next** for B. Open **Up Next** and check that B precedes A. Move B down, then up. Check the order with `fama-verify api GET /api/queue`. Reload the page and check the order again.
2. Select **Play now B** in the drawer. Confirm that B plays and only A stays in Up Next. Remove A. Add both Episodes again, then use **Clear queue**. Confirm the empty state and check the API after each action.
3. Queue B and play A. Set **End of chapter** and move the **Position** close to the end of A. Let playback reach the end. A stays loaded and pauses, and B stays in Up Next.
4. Replay A. Pause close to the end and confirm that B stays in Up Next. Seek to the exact end. Check that A stays loaded and B stays queued.
5. Enable **Auto-archive finished episodes** in **Feed & Settings** and reload. Check that the switch is still on. Replay A, seek close to the end, and let it finish. Check that B plays, take two increasing **Position** readings, and confirm that the API queue is empty and A has an `archivedAt` value. Check that only one archive PATCH ran.
6. Save the before and after PNGs, the queue and Episode reads, and the playback positions under `$EVIDENCE/up-next-web/`. Record the time from A's `ended` event to B's `playing` event. The local target is at most 1,000 ms. Compare with a manual Play on B and confirm that each automatic advance makes one queue removal request.

## Gotchas

- The scrubber's last stop seeks to the end. Use an earlier stop to test a natural finish.
- An Episode without playable Chapters stays in Up Next until it has audio. Playback can advance to a later Episode with audio.
- The audio element is detached from the DOM. Use the player bar to confirm the loaded Episode and its playing state.
