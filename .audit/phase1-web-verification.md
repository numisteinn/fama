# Phase 1 web verification — 2026-12-08

The web redesign and cleanup passed the local checks below. This is local proof, not a deployment or iPhone device check.

## Cleanup

- `navigationUpdate.ts` owns destination and smart-shelf transitions.
- `paletteItems.ts` selects palette data. `appShell.ts` no longer imports update handlers.
- `browser/theme.ts` owns browser storage, system preference, DOM updates, and the theme Command. `core/theme.ts` holds the schema, parser, and toggle.
- Architecture rules reject core-to-browser imports, view-to-command/update imports, shell-view-to-update imports, and Narrate-again-to-Review imports. Theme-domain lint rejects browser globals.
- Five forbidden-import fixtures and one forbidden-global fixture prove the new checks fail on regressions. The 14 architecture tool tests now run in `pnpm test`.

## Checks

All commands used the pinned mise tools.

- `pnpm lint`, `pnpm check:arch`, `pnpm check:ui`, `pnpm typecheck`: pass. Architecture reports 15 rules and zero violations.
- `pnpm test`: 864 workspace tests (406 web, 178 API, 189 mobile, 80 contracts, 11 infrastructure), plus 14 architecture tool tests, pass.
- `pnpm --filter @fama/web build`: pass. The main JavaScript chunk is 578.66 kB before gzip; the existing size warning remains.
- `uv run --project worker pytest worker/tests -q`: 170 pass. The first parallel run failed the 50 ms Pronunciation timing limit at 109 ms; the isolated Pronunciation suite and subsequent complete Worker suite pass. The optional PySocks dependency warning remains.

## Browser and media proof

The verify-fama helper ran disposable local D1/R2, fixtures, and a real Mac Worker. Doctor confirmed local process ownership, token route separation, fixtures, and registered Voices. No deployed resources were used.

- Submitted the article URL and EPUB through the UI. Checked Ready and Review states through read-only API calls.
- Checked empty Home, Shelf/List, Chapter-title search, Books & PDFs, palette filtering, empty results, Escape, Command+K/Control+K, and Enter navigation. Native Chrome independently confirmed palette typing and navigation.
- Saved and started an edited Review. The resulting Episode is Ready with two Chapters.
- Played real Chapter audio. The Position slider moved from 611 ms to 14930.589 ms over 14.357 seconds.
- Opened Read-along, saved a Bookmark, opened Notebook, downloaded Markdown, and jumped from the Bookmark back to Read-along. Checked the API Bookmark list.
- Opened Voice Lab and its Pronunciation dictionary, Feed & Settings, and the mobile drawer. Changed themes and confirmed Light persisted across reload.
- Edited Evening with Narrate again. Morning kept its audio URL; Evening received new audio and timing URLs. The Timing file contains the new text. Both Chapters and the Book file return 206 for range requests; ffprobe reads valid audio durations. The local RSS contains the Episode and transcript link.
- Inspected desktop and 390 px screenshots across Home, Read-along, Review, Narrate again, Notebook, Voice Lab, and Settings. Checked horizontal overflow on narrow views.

Verification found and fixed three defects: the desktop player covered the sidebar Settings button; narrow theme choices wrapped beyond their fixed height; and hiding the Home hero replaced the search input after its first character. The last case has a TestHost element-identity regression that fails before the fix and passes after it. The final browser check confirms the entire EVENING query, retained input identity, and retained focus.

## Evidence and limits

Primary evidence: `/Users/numisteinn/Developer/fama-shots/verify/20261208-074110/web-shell/`. Initial before-fix run and logs: `/Users/numisteinn/Developer/fama-shots/verify/20261208-073755/`. Evidence includes screenshots, Episode and Bookmark JSON, Timing files, audio, RSS, `media-proof.json`, `playback-proof.json`, and `search-focus-proof.json`.

The last layout and search fixes were rebuilt and reloaded on the disposable server before their final browser checks. Physical touch input, native iPhone UI, managed-provider sign-in, and every Voice preview were not exercised. Mobile automated tests passed. The app was not deployed.
