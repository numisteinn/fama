# Roadmap

Wave 1, Wave 2, and the Contour web redesign are merged on `main`. No new feature wave is locked in yet.

## Open follow-ups from Wave 2

- Run the iPhone simulator check for managed sign-in (`M3`).
- Test locked-screen iPhone Up Next handoff on a physical device (`U3`).
- Run `worker/bakeoff/modal_cost.py` on Modal with operator approval to fill in [COSTS.md](../worker/bakeoff/COSTS.md) (`M1`).
- Ear-check the optional Icelandic LLM text pass (`X3`) against a chosen local or API model.
- Verify live Sign in with Apple once a paid Apple Developer account and bundle entitlement are configured (`M2` and `M3`).

## Alchemy migration ceiling

Alchemy keeps a linear migration history in `__alchemy_migrations`. Migrations `0001` through `0005` and `0007` through `0014` are applied. Slot `0006` stays empty. The next D1 migration must start at `0015_*.sql`. Never rebuild the `episodes` table.

## Rules for parallel work

1. **Use one branch and one PR per unit.** Name the branch `roadmap/<id>`, for example `roadmap/w3-a1`. Check open PRs and remote branches before you start.
2. **Branch after your dependencies land on `main`.** Merge and deploy migration-bearing PRs in strict numeric order.
3. **Put new code in the files your unit owns.** Add connecting lines in alphabetical order in shared entry files (`packages/contracts/src/index.ts`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/routes/kit.ts`, `apps/web/src/featureHandlers.ts`, `apps/web/src/appDialogs.ts`, `apps/web/src/appScreens.ts`, `apps/web/src/appShell.ts`, `apps/web/src/model.ts`, `apps/web/src/message.ts`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/components/PlayerPanels.tsx`).
4. **Put API routes and tests in their own files.** Use the guards in `apps/api/src/routes/kit.ts` and the test app in `apps/api/src/test-app.ts`. Register route layers in `apps/api/src/routes/all.ts` and tables and repository layers in `apps/api/src/services.ts`.
5. **Respect architecture and UI guardrails.** Run `pnpm lint`, `pnpm check:arch` (15 rules), `pnpm check:ui`, `pnpm typecheck`, `pnpm test`, and `(cd worker && uv run pytest)`.
6. **Verify each unit and keep docs in sync.** Update `.claude/skills/verify-fama/features/` for user-facing changes, `CONTEXT.md` for new domain terms, and `docs/api.md` alongside `packages/contracts`.

## Earlier design decisions

1. **Read-along narrates one sentence for each call.** Decided by measurement on 2026-11-24 (Apple M5 Pro, median of 7 runs, a new process for each run, `worker/BAKEOFF.md`). Kokoro (`af_heart`, MPS) was 12% to 14% slower than packed calls; Piper (`is_IS-steinn-medium`, CPU) had no measurable difference.
2. **Review is for all sources, off by default.**
3. **Apps show Samples in Review.** The API can make Samples for any Episode with a stored Document.
4. **Unticked chapters are removed at Start.** You cannot tick them again later.
5. **Narrate again covers edited text, voice changes, and speed changes.**
6. **Pronunciation rules and the Icelandic LLM pass run after segmentation on `Segment.spoken` only.** `Segment.text` stays verbatim so Read-along text never changes and sentence boundaries never shift.

## Already in Fama

- M4B book file with chapters, title, author, and cover.
- Stored Document (`F`): the Worker extracts a Source once and narrates retries from the stored Document. Audio chapter `i` narrates Document chapter `i`.
- Streaming playback of Chapter 0 while the Worker narrates later Chapters.
- Read-along on the web and iPhone with sentence tracking, click or tap to seek, in-document search, and persisted typography and theme controls (`R`, `R1`, `R2`).
- WebVTT transcript per Episode in the private podcast RSS feed.
- Time-remaining estimate while an Episode narrates, and chapter-level resume after stops.
- Review before narration on web and iPhone with Chapter selection, text edits, and per-Document Voice Samples (`V`, `S`).
- Narrate again after text, Voice, or speed edits with `inputHash` Chapter reuse (`N`).
- iPhone-fetched links for challenged or logged-in web pages (`L1`), plus offline OCR for scanned PDFs via Tesseract or Apple Vision (`X2`).
- Markdown heading chapters, multi-file and folder drops, boilerplate/header/Gutenberg stripping, and `pypdfium2` PDF extraction.
- **Wave 1 (`P`, `O`, `T`, `Q`).** Instant pre-generated Voice previews, library search/filters/sort/archive/rename, web and iPhone sleep timers, web keyboard shortcuts and scrubber chapter marks, and iPhone seamless offline audio hot-swap with Read-along "Back to now".
- **Wave 2 (`U`, `B`, `D`, `X3`, `R`, `M`).**
  - Synced Up Next queue in D1 (`0011_queue.sql`) with Play Next, reorder, web auto-advance, native Swift `setNext` background handoff on iPhone, and optional Auto-archive on finish.
  - Synced Bookmarks and Read-along highlights in D1 (`0012_bookmarks.sql`) with chapter-local offsets, exact Segment quotes, notes, and shared Markdown export/share.
  - Per-user Pronunciation dictionary in D1 (`0013_pronunciations.sql`) applied post-segmentation to `Segment.spoken` with `"chapter-v2"` `inputHash` invalidation, plus web and iPhone editors.
  - Optional post-segmentation Icelandic LLM normalization pass (`X3`) with pre-filter, disk cache, and safe rule-based fallback.
  - iPhone foreground Wi-Fi auto-download with LRU storage cap (`R3`).
  - Parameterized Modal GPU cost benchmark harness (`M1`) and managed email magic-link + Sign in with Apple authentication (`M2`, `0014_identities.sql`, `M3`), disabled by default on DIY servers.
- **Contour web redesign.** Brand tokens, desktop sidebar and mobile drawer shell, command palette, floating player dock, standalone Home shelf, Notebook, Voice Lab, Review Studio, Narrate Again Studio, and Feed & Settings screens, plus expanded `check:arch` and `check:ui` guardrails.

## Not planned

- **Mix Kokoro voices.** Kokoro has no Icelandic voices, and this brings little value for one listener.
- **Send to Audiobookshelf.** The private feed already covers podcast and audiobook apps.
- **Export MP3 per chapter, or WAV, FLAC, or Opus.** The apps and feed play the M4B, and Download gives the file.
- **Narrate subtitle files or text with timestamps.** Those serve video voiceovers, not listening.
- **Manual GPU/CPU or offline model download pickers.** The Worker manages hardware and models itself.

## Before charging for a managed service

- Run the Modal GPU cost benchmark (`worker/bakeoff/modal_cost.py`) and record pricing data in [COSTS.md](../worker/bakeoff/COSTS.md).
- Complete deferred managed-only items (billing, quotas, per-user queue fairness, signed media URLs, Apple Developer account for live Sign in with Apple, legal review) in [design/two-paths.md](design/two-paths.md).
