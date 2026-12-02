# Auto-download on iPhone

Fama can download Ready Inbox Episodes while the app is in the foreground. Settings controls Wi-Fi use and the storage cap, and shows the current size of the account's downloads.

## Sub-features

- Auto-download starts off. Wi-Fi only starts on. The initial storage cap is 1 GB.
- The storage cap picker offers 500 MB, 1 GB, 2 GB, 5 GB, and Unlimited.
- When the cache exceeds the cap, Fama removes Finished downloads first, then other downloads. It starts with the least recently used in each group and keeps the Episode loaded in the player.

## How to get to it (user POV)

1. Open Settings and go to Offline downloads.
2. Turn on Auto-download new episodes and leave Wi-Fi only on.
3. Connect to Wi-Fi, then open the Library. Pull to refresh after an Inbox Episode reaches Ready.
4. Check that the Episode shows as Downloaded. Return to Settings to check Storage used or change Storage cap.

## Driving it with preview tools and agent-device

Rebuild the iOS dev client with `expo-network`. Use the local services and iPhone setup in [Verify Fama](../SKILL.md). Open the app through `device_open` and `agent-device`.

1. On a clean install, capture the defaults in Settings. Tap Storage cap and capture the choices. Select a cap and confirm that it survives a relaunch.
2. With auto-download off, add the `article.html` fixture from Add. Wait for Ready. Open the player, confirm the Download action is available, and close the player.
3. On Wi-Fi, turn on Auto-download new episodes. Return to the Library and pull to refresh. Confirm the Downloaded state without tapping Download.
4. Check that Storage used increased. Pull to refresh again and check that it stays at the same size. Save the Library and Settings evidence with the read-only Episode list.
5. On a device with cellular, repeat on cellular with Wi-Fi only on. Check that the Episode stays undownloaded. Switch Wi-Fi only off and refresh to confirm it downloads.
6. On a test account with over 500 MB of downloaded audio, load an Episode, then lower the cap to 500 MB. Verify the loaded Episode still plays locally and Finished downloads go first. Check Storage used again and refresh twice to check that removed files stay removed.

Restore the original settings and server URL, close the Device panel, and run `fama-verify down`.

## Gotchas

- Some iOS simulators report wired Ethernet. If the Wi-Fi gate blocks the download, turn off Wi-Fi only to check automatic downloads on the simulator. Check Wi-Fi and cellular on an iPhone.
- Cache size includes Chapter audio and timing files for the current account. A single in-use Episode can keep the total above the cap.
- A download that the cap removes can be downloaded manually. Fama considers it for auto-download again when the cap rises above the limit that removed it.
