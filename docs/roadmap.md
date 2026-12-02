# Roadmap

## Wave 2

[The Wave 2 plan](../.audit/wave2-plan.md) gives the full scope and verification for all 17 PRs.

```text
Base af970f8
└── W0  Scaffold and roadmap
    ├── U1  Queue API ────────┬── U2  Web Up Next
    │                         └── U3  iPhone Up Next
    ├── B1  Bookmarks API ────┬── B2  Web Bookmarks (also needs R1)
    │                         └── B3  iPhone Bookmarks (also needs R2)
    ├── D1  Pronunciation ────┬── D2  Web Pronunciations
    │                         ├── D3  iPhone Pronunciations
    │                         └── X3  Icelandic LLM pass
    ├── M2  Sign-in API ──────── M3  Web and iPhone sign-in (also needs R3)
    ├── R1  Web Read-along
    ├── R2  iPhone Read-along
    ├── R3  iPhone auto-download
    └── M1  Modal cost benchmark
```

- **Round 0.** Land `W0` first.
- **Round 1.** Branch `U1`, `B1`, `D1`, `M2`, `R1`, `R2`, `R3` and `M1` from `W0`. They can start in parallel. Follow the migration order below when merging and deploying.
- **Round 2.** Start `U2`, `U3`, `B2`, `B3`, `D2`, `D3`, `X3` and `M3` after their dependencies land on `main`.

### Alchemy migration order

Alchemy keeps a linear history in `__alchemy_migrations`. Leave slot `0006` empty. Merge and deploy these migrations in order.

1. `U1` adds `0011_queue.sql`.
2. `B1` adds `0012_bookmarks.sql`.
3. `D1` adds `0013_pronunciations.sql`.
4. `M2` adds `0014_identities.sql`.

Keep each migration in its own PR. Keep the `episodes` table in place.

## Rules for parallel work

1. **Use one branch and one PR per unit.** Name the branch `roadmap/<id>`, for example `roadmap/r1`. Check open PRs and remote branches before you start. An existing branch or PR with that name means the unit is taken.
2. **Branch after your dependencies land on `main`.** The graph gives the dependencies. The migration order also controls when the four migration PRs can merge.
3. **Put new code in the files your unit owns.** In shared files, put connecting lines in alphabetical order among their neighbors. If a change affects a seam another unit uses, update this roadmap in the same PR and say so in the PR title.
4. **Put routes and their tests in their own files.** Use the guards in `apps/api/src/routes/kit.ts` and the test app in `apps/api/src/test-app.ts`. Register new route layers in `apps/api/src/routes/all.ts` and new tables and repository layers in `apps/api/src/services.ts`.
5. **Verify each unit.** Run the checks and local proof in its plan. If the unit changes a feature, update its recipe in `.claude/skills/verify-fama/features/`. Update `CONTEXT.md` for new terms and keep `docs/api.md` and `packages/contracts` in sync for contract changes.
6. **Get operator review before merging units marked in the Files table.** The person who merges a unit updates the roadmap.

## Lanes

### W. Scaffold

- **W0.** Add shared API route and repository modules. Extract web Read-along rendering and feature handlers. Extract iPhone player panels. Record the Wave 2 plan.

### U. Up Next

- **U1.** Add the D1 queue and API for Play Next, Add to Queue, reorder and clear. Keep each User's queue separate and remove deleted Episodes.
- **U2.** Add the web queue and auto-advance after natural Episode completion. Respect the sleep timer and support automatic Archive on finish.
- **U3.** Add the iPhone queue and native auto-advance, including during locked-screen playback. Support automatic Archive on finish.

### B. Bookmarks and Read-along highlights

- **B1.** Add the Bookmark API with Chapter-local offsets, exact Segment quotes, notes and a shared Markdown formatter.
- **B2.** Add web Bookmarks and Read-along highlights with the `B` shortcut, seek on click, note editing and Markdown export.
- **B3.** Add iPhone Bookmarks and Read-along highlights with sentence long-press, seek on tap, note editing and Markdown sharing.

### D. Pronunciation

- **D1.** Add the per-User dictionary and apply rules after segmentation to `Segment.spoken`. Preserve the Document text in Read-along. Use `inputHash` to reuse unaffected Chapters.
- **D2.** Add a Pronunciations dialog in web Settings.
- **D3.** Add a Pronunciations screen in iPhone Settings.

### X. Extraction and text normalization

- **X3.** Add an optional Icelandic LLM pass for numbers, abbreviations and ordinals. Use it after segmentation on `Segment.spoken`. Cache results and keep the rule-based form if the model call fails.

### R. Read-along and offline playback

- **R1.** Add in-document search and saved typography and theme settings to web Read-along.
- **R2.** Add in-document search and saved typography and theme settings to iPhone Read-along.
- **R3.** Add foreground Wi-Fi auto-download on iPhone with a storage cap. Keep the Episode that is playing.

### M. Managed service

- **M1.** Add a benchmark harness for Modal GPU cost per hour of narrated audio. Include warm and cold runs.
- **M2.** Add email magic links and Sign in with Apple to the API. Issue standard client tokens and preserve DIY server access.
- **M3.** Add the managed sign-in and sign-out flows on the web and iPhone. Keep the DIY server and token flow.

## Files

Every PR edits only its owned files below plus single connecting lines in alphabetical order in shared entry files (`packages/contracts/src/index.ts`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/routes/kit.ts`, `apps/web/src/featureHandlers.ts`, `apps/web/src/appDialogs.ts`, `apps/web/src/model.ts`, `apps/web/src/message.ts`, `apps/web/src/core/api.ts`, `apps/web/src/components/SettingsDialog.ts`, `apps/web/src/view/playerBar.ts`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/components/PlayerPanels.tsx`, `apps/mobile/src/app/(tabs)/settings/index.tsx`).

Each PR's Files list in the plan also names its migration, contract updates and any other entry points it needs to edit.

| PR | Owned files | Migration | Review gate |
|---|---|---|---|
| `W0` | `.audit/wave2-plan.md`, `docs/roadmap.md`, `docs/design/two-paths.md`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/http.ts`, `apps/api/src/worker.ts`, `apps/api/src/test-app.ts`, `apps/api/src/http.test.ts`, `apps/web/src/reader/readerView.ts`, `apps/web/src/reader/ReaderScreen.ts`, `apps/web/src/featureHandlers.ts`, `apps/web/src/update.ts`, `apps/mobile/src/components/PlayerPanels.tsx`, `apps/mobile/src/app/player.tsx` | none | no |
| `U1` | `packages/contracts/src/queue.ts`, `packages/contracts/src/queue.test.ts`, `apps/api/src/queue-repo.ts`, `apps/api/src/routes/queue.ts`, `apps/api/src/routes/queue.test.ts`, `.claude/skills/verify-fama/features/up-next.md` | `0011_queue.sql` | no |
| `B1` | `packages/contracts/src/bookmark.ts`, `packages/contracts/src/bookmark.test.ts`, `apps/api/src/bookmark-repo.ts`, `apps/api/src/routes/bookmark.ts`, `apps/api/src/routes/bookmark.test.ts`, `.claude/skills/verify-fama/features/bookmarks.md` | `0012_bookmarks.sql` | no |
| `D1` | `packages/contracts/src/pronunciation.ts`, `packages/contracts/src/pronunciation.test.ts`, `apps/api/src/pronunciation-repo.ts`, `apps/api/src/routes/pronunciation.ts`, `apps/api/src/routes/pronunciation.test.ts`, `worker/src/fama_worker/pronounce.py`, `worker/tests/test_pronounce.py`, `worker/src/fama_worker/api.py`, `worker/src/fama_worker/pipeline.py`, `worker/src/fama_worker/sample.py`, `.claude/skills/verify-fama/features/pronunciations.md` | `0013_pronunciations.sql` | no |
| `M2` | `packages/contracts/src/auth.ts`, `packages/contracts/src/auth.test.ts`, `apps/api/src/identity-repo.ts`, `apps/api/src/apple-jwt.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/auth.test.ts`, `apps/api/wrangler.jsonc`, `infra/src/stack.ts`, `infra/src/worker-config.ts`, `infra/src/worker-config.test.ts`, `.claude/skills/verify-fama/features/auth.md` | `0014_identities.sql` | no |
| `R1` | `apps/web/src/reader/readerSearch.ts`, `apps/web/src/reader/readerSearch.test.ts`, `apps/web/src/reader/readerPrefs.ts`, `apps/web/src/reader/readerView.ts`, `apps/web/src/reader/ReaderScreen.ts`, `apps/web/src/core/flags.ts`, `.claude/skills/verify-fama/features/web-reader.md` | none | yes |
| `R2` | `apps/mobile/src/reader/search.ts`, `apps/mobile/src/reader/search.test.ts`, `apps/mobile/src/reader/prefs.ts`, `apps/mobile/src/reader/ReaderControls.tsx`, `apps/mobile/src/reader/Reader.tsx`, `.claude/skills/verify-fama/features/reader-ios.md` | none | yes |
| `R3` | `apps/mobile/package.json`, `pnpm-lock.yaml`, `apps/mobile/src/lib/autoDownload.ts`, `apps/mobile/src/lib/autoDownload.test.ts`, `apps/mobile/src/lib/downloads.tsx`, `apps/mobile/src/app/(tabs)/settings/index.tsx`, `.claude/skills/verify-fama/features/auto-download-ios.md` | none | yes |
| `M1` | `worker/modal_app.py`, `worker/bakeoff/modal_cost.py`, `worker/bakeoff/COSTS.md`, `worker/tests/test_modal_cost.py` | none | no |
| `U2` | `apps/web/src/core/queueState.ts`, `apps/web/src/core/queueState.test.ts`, `apps/web/src/queueUpdate.ts`, `apps/web/src/queueCommands.ts`, `apps/web/src/view/upNextDrawer.ts`, `apps/web/src/view/playerBar.ts`, `apps/web/src/view/library.ts`, `.claude/skills/verify-fama/features/up-next-web.md` | none | yes |
| `U3` | `apps/mobile/src/lib/queue.tsx`, `apps/mobile/src/player/upNextRuntime.ts`, `apps/mobile/src/player/upNextRuntime.test.ts`, `apps/mobile/src/components/UpNextPanel.tsx`, `apps/mobile/modules/fama-player/ios/EpisodePlayer.swift`, `apps/mobile/modules/fama-player/ios/FamaPlayerModule.swift`, `apps/mobile/src/player/player.ts`, `apps/mobile/src/components/EpisodeRow.tsx`, `.claude/skills/verify-fama/features/up-next-ios.md` | none | yes |
| `B2` | `apps/web/src/bookmarkUpdate.ts`, `apps/web/src/bookmarkCommands.ts`, `apps/web/src/bookmark.test.ts`, `apps/web/src/view/bookmarksPanel.ts`, `apps/web/src/keyboardShortcuts.ts`, `apps/web/src/reader/readerView.ts`, `apps/web/src/reader/ReaderScreen.ts`, `.claude/skills/verify-fama/features/bookmarks-web.md` | none | yes |
| `B3` | `apps/mobile/src/lib/bookmarks.tsx`, `apps/mobile/src/lib/bookmarks.test.ts`, `apps/mobile/src/components/BookmarksPanel.tsx`, `apps/mobile/src/reader/Reader.tsx`, `.claude/skills/verify-fama/features/bookmarks-ios.md` | none | yes |
| `D2` | `apps/web/src/components/PronunciationDialog.ts`, `apps/web/src/pronunciationUpdate.ts`, `apps/web/src/pronunciation.test.ts`, `apps/web/src/components/SettingsDialog.ts`, `.claude/skills/verify-fama/features/pronunciations-web.md` | none | yes |
| `D3` | `apps/mobile/src/app/(tabs)/settings/pronunciations.tsx`, `apps/mobile/src/lib/pronunciations.tsx`, `apps/mobile/src/lib/pronunciations.test.ts`, `apps/mobile/src/app/(tabs)/settings/_layout.tsx`, `apps/mobile/src/app/(tabs)/settings/index.tsx`, `.claude/skills/verify-fama/features/pronunciations-ios.md` | none | yes |
| `X3` | `worker/src/fama_worker/is_llm.py`, `worker/tests/test_is_llm.py`, `worker/src/fama_worker/pipeline.py`, `worker/src/fama_worker/cli.py`, `worker/src/fama_worker/cache.py`, `worker/README.md` | none | no |
| `M3` | `apps/web/src/components/SignInDialog.ts`, `apps/web/src/authUpdate.ts`, `apps/web/src/auth.test.ts`, `apps/mobile/package.json`, `pnpm-lock.yaml`, `apps/mobile/app.config.ts`, `apps/mobile/src/components/SignInSheet.tsx`, `apps/mobile/src/lib/auth.ts`, `apps/mobile/src/lib/pairing.ts`, `.claude/skills/verify-fama/features/auth-clients.md` | none | yes |

## Earlier design decisions

1. **Read-along narrates one sentence for each call.** Decided by measurement on 2026-11-24 (Apple M5 Pro, median of 7 runs, a new process for each run, `worker/BAKEOFF.md`). The limit was 20% slower narration with the same sound.
   - Kokoro (`af_heart`, MPS): 31.0x real time packed and 26.6x by sentence on article prose, 14% slower. On fiction 31.0x and 27.4x, 12% slower. The limiter is a fixed cost of 90 to 120 ms for each call, so text with many short sentences in long paragraphs costs most (about 20%, computed).
   - Piper (`is_IS-steinn-medium`, CPU): 69.7x and 69.5x, no measurable difference. Piper already synthesizes each sentence alone.
   - Both engines use one call for each sentence. No engine needed the other path (sentence times from the engine's own word timestamps), which Kokoro has for English voices only.
   - Sound: the pause between sentences is as before, because a Segment that continues a paragraph drops the silence its call opens with. The owner should still listen: `~/Developer/fama-samples/read-along/`.
2. **Review is for all sources, off by default.** The old roadmap said files only.
3. **Apps show Samples in Review.** The API can make Samples for any Episode with a stored Document.
4. **Unticked chapters are removed at Start.** You cannot tick them again later.
5. **Narrate again also covers a new voice and a new speed.** The old roadmap had only edited text.

## Already in Fama

- M4B book file with chapters, title, author and cover.
- The stored Document (unit `F`). The worker uploads the Document after extraction, and each later attempt narrates from the stored one. The shape and the routes are in `docs/api.md` ("Document"). The rule that no unit may break: audio chapter `i` narrates Document chapter `i`. A new route file builds on `apps/api/src/routes/kit.ts`, and its tests on `apps/api/src/test-app.ts`.
- Chapter 1 plays while the worker narrates the other chapters.
- Read-along on the web and the iPhone: the text of the episode, with the sentence that plays marked. A click or tap on a sentence moves playback to it.
- A WebVTT transcript of each episode in the private feed.
- The time left while an episode is narrated.
- After a stop, a job continues and keeps its finished chapters.
- Each job keeps its own voice and narration speed.
- Chapters come from Markdown headings in text.
- Many files, or a dropped folder on the web, make one episode each.
- Cover, copyright and contents pages are skipped.
- Repeated PDF page headers, footers and page numbers are removed (`extract/pdf.py`, tested in `test_extract.py`). The old roadmap listed this as missing. If a real PDF still reads its header, add that file as a test case in lane `X`.
- Project Gutenberg license text is removed from pasted text and from EPUB files (`extract/plain.py`, `extract/epub.py`, tested). The old roadmap listed this as missing too.
- Review on the web and iPhone. Edit the Document and choose the Chapters before narration. Review is available for all Sources and is off by default.
- Voice Samples in Review. Choose a Voice by hearing it read the start of the stored Document.
- Narrate again after a change to the Document, Voice or speed. The Worker reuses a Chapter when its `inputHash` matches.
- Links fetched by the iPhone app or share sheet. The Worker extracts the page from the bytes the phone sends.
- Offline OCR for scanned PDF pages with Tesseract or Apple Vision on macOS.
- **P. Instant Voice previews.** The web and iPhone Voice pickers play short clips in Add and Narrate again. The Worker makes these clips in advance.
- **O. Library organization, progress and search.** Search, filter and sort the Library on the web and iPhone. Edit the title or author, archive an Episode, or mark it played or unplayed. The Feed omits archived Episodes.
- **T. Sleep timer.** Set 15, 30, 45 or 60 minutes, stop at the end of a Chapter, add five minutes, or turn the timer off on the web and iPhone.
- **Q. Player and Read-along.** The web has keyboard shortcuts and Scrubber marks for Chapter starts. On iPhone, playback switches to downloaded audio at the current position, and Back to now returns to the active sentence in Read-along.

## Not planned

- **Mix Kokoro voices.** Kokoro has no Icelandic voices, and this feature brings little value for a single user.
- **Send to Audiobookshelf.** The private feed already does this job.
- **Export MP3 for each chapter, or WAV, FLAC or Opus.** The apps and the feed play the M4B, and `Download` gives you the file.
- **Narrate subtitle files or text with timestamps.** These are for video voiceovers, not for listening.
- **GPU or CPU choice, offline model download.** The worker manages these by itself.

## Before charging for a managed service

- Measure the GPU cost per hour of audio on Modal. The price depends on it.
- Design: [design/two-paths.md](design/two-paths.md).
