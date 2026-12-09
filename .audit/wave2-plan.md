# Fama Wave 2 multi-PR plan

> **Status: Completed and merged on `main`.** All 17 Wave 2 units (`W0` through `M3`) plus cross-PR integration fixes (`27a6847`) merged into `main`, followed by the Contour web redesign (`d3d9f7e`). See [phase1-web-verification.md](./phase1-web-verification.md) for the post-merge web verification log and [roadmap.md](../docs/roadmap.md) for remaining external-access follow-ups.

## What changes

Wave 2 adds five capabilities on top of Wave 1 (`main` at `af970f8`):

1. **Up Next queue (`U`).** Synced playback queue in D1 with Play Next, Add to Queue, reorder, auto-advance across episodes (including locked-screen iPhone playback), and optional auto-archive on finish.
2. **Bookmarks and Read-along highlights (`B`).** Synced chapter-local bookmarks in D1 that capture the exact Timing segment text, support user notes and Read-along highlights, and export as Markdown.
3. **Pronunciation dictionary (`D`) and Icelandic LLM text fix (`X3`).** Per-user replacement rules in D1 plus an opt-in Icelandic LLM pass, both running post-segmentation on `Segment.spoken` so Read-along text stays verbatim and `inputHash` invalidates only affected chapters.
4. **Reader and offline polish (`R`).** In-document search and typography controls in the web and iPhone readers, plus foreground Wi-Fi auto-download with a storage cap on iPhone.
5. **Managed-service readiness (`M`).** Modal GPU cost-per-audio-hour benchmark harness plus email magic-link and Sign in with Apple authentication that mints standard `tokens` rows without breaking DIY servers.

PyMuPDF replacement is not in this plan. `worker/pyproject.toml` already uses `pypdfium2>=5`, `worker/src/fama_worker/extract/pdf.py` imports no `fitz`, and `W0` deletes the stale note in `docs/design/two-paths.md`.

## Landing order

Total PRs: 17 across three rounds.

1. `W0` (Round 0, scaffold and roadmap lock-in)
2. `U1` (Round 1, migration `0011_queue.sql`)
3. `B1` (Round 1, migration `0012_bookmarks.sql`, must merge after `U1`)
4. `D1` (Round 1, migration `0013_pronunciations.sql`, must merge after `B1`)
5. `M2` (Round 1, migration `0014_identities.sql`, must merge after `D1`)
6. `R1` (Round 1, independent after `W0`)
7. `R2` (Round 1, independent after `W0`)
8. `R3` (Round 1, independent after `W0`)
9. `M1` (Round 1, independent after `W0`)
10. `U2` (Round 2, after `U1`, operator review gate)
11. `U3` (Round 2, after `U1`, operator review gate)
12. `B2` (Round 2, after `B1` and `R1`, operator review gate)
13. `B3` (Round 2, after `B1` and `R2`, operator review gate)
14. `D2` (Round 2, after `D1`, operator review gate)
15. `D3` (Round 2, after `D1`, operator review gate)
16. `X3` (Round 2, after `D1`)
17. `M3` (Round 2, after `M2` and `R3`, operator review gate)

## Dependency graph and migration rule

Alchemy enforces a strictly linear migration history in `__alchemy_migrations`. Slot `0006` stays permanently empty. All four migration-bearing PRs (`U1`, `B1`, `D1`, `M2`) can be authored in parallel on disjoint files, then merged and deployed in numeric order `0011`, `0012`, `0013`, `0014`. Never rebuild the `episodes` table.

```
main (af970f8)
  └── W0 (Scaffold, headroom, roadmap cleanup)
        ├── U1 (0011_queue.sql, API) ────────────────────────┬── U2 (Web Up Next) [review gate]
        │                                                    └── U3 (iPhone Up Next + Swift setNext) [review gate]
        ├── B1 (0012_bookmarks.sql, API, merge after U1) ────┬── B2 (Web Bookmarks, also waits on R1) [review gate]
        │                                                    └── B3 (iPhone Bookmarks, also waits on R2) [review gate]
        ├── D1 (0013_pronunciations.sql, API + worker,       ├── D2 (Web Pronunciations) [review gate]
        │       merge after B1)                              ├── D3 (iPhone Pronunciations) [review gate]
        │                                                    └── X3 (Icelandic LLM pass)
        ├── M2 (0014_identities.sql, Auth API,               └── M3 (Web + iPhone Sign-in, also waits on R3) [review gate]
        │       merge after D1)
        ├── R1 (Web Reader search + typography) [review gate] ──> feeds B2
        ├── R2 (iPhone Reader search + typography) [review gate] ──> feeds B3
        ├── R3 (iPhone Wi-Fi auto-download + cap) [review gate] ──> feeds M3
        └── M1 (Modal GPU cost benchmark)
```

### Independent trunk branches after `W0`

- Branch from `W0` in parallel: `U1`, `B1`, `D1`, `M2`, `R1`, `R2`, `R3`, `M1`.
- Wait on Round 1:
  - `U2` and `U3` wait on `U1`.
  - `B2` waits on `B1` and `R1`.
  - `B3` waits on `B1` and `R2`.
  - `D2`, `D3`, and `X3` wait on `D1`.
  - `M3` waits on `M2` and `R3`.

### File ownership table

Every PR edits only its owned files below plus single connecting lines in alphabetical order in shared entry files (`packages/contracts/src/index.ts`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/routes/kit.ts`, `apps/web/src/featureHandlers.ts`, `apps/web/src/appDialogs.ts`, `apps/web/src/model.ts`, `apps/web/src/message.ts`, `apps/web/src/core/api.ts`, `apps/web/src/components/SettingsDialog.ts`, `apps/web/src/view/playerBar.ts`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/components/PlayerPanels.tsx`, `apps/mobile/src/app/(tabs)/settings/index.tsx`).

| PR | Owned files | Migration | Review gate |
|---|---|---|---|
| `W0` | `docs/roadmap.md`, `docs/design/two-paths.md`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/http.ts`, `apps/api/src/worker.ts`, `apps/api/src/test-app.ts`, `apps/api/src/http.test.ts`, `apps/web/src/reader/readerView.ts`, `apps/web/src/reader/ReaderScreen.ts`, `apps/web/src/featureHandlers.ts`, `apps/web/src/update.ts`, `apps/mobile/src/components/PlayerPanels.tsx`, `apps/mobile/src/app/player.tsx` | none | no |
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

---

## PR `W0`: Wave 2 scaffold, headroom extraction, and roadmap lock-in

- [ ] **Depends on:** `main` (`af970f8`).
- [ ] **Files:** `docs/roadmap.md`, `docs/design/two-paths.md`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/http.ts`, `apps/api/src/worker.ts`, `apps/api/src/test-app.ts`, `apps/api/src/http.test.ts`, `apps/web/src/reader/readerView.ts`, `apps/web/src/reader/ReaderScreen.ts`, `apps/web/src/featureHandlers.ts`, `apps/web/src/update.ts`, `apps/mobile/src/components/PlayerPanels.tsx`, `apps/mobile/src/app/player.tsx`.
- [ ] **One change:** Retire shipped Wave 1 entries in `docs/roadmap.md`, delete the stale PyMuPDF line in `docs/design/two-paths.md`, and extract the five headroom barrels (`routes/all.ts`, `services.ts`, `readerView.ts`, `featureHandlers.ts`, `PlayerPanels.tsx`) so Round 1 and Round 2 PRs stay below `.oxlintrc.json` `max-lines` and `import/max-dependencies` caps with zero behavior change.
- [ ] **Result you see:** `http.ts`, `update.ts`, and `app/player.tsx` drop to 15 or fewer imports; `ReaderScreen.ts` drops below 260 counted lines; `TABLES` and repo layers live in one file (`apps/api/src/services.ts`); `docs/roadmap.md` reflects Wave 2.
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, and `pnpm test` all pass.
- [ ] **Live verification:** Start `fama-verify up`, open web at `:8788` via `preview_open`, load an existing narrated fixture episode in Read-along, click a sentence, confirm audio seeks and `GET /api/episodes` returns 200; close the preview tab.
- [ ] **Perf verification:** Metric: `pnpm typecheck` and `pnpm test` wall time plus web bundle size (`apps/web/dist/assets/*.js` gzipped). Probe: measure on `main` (`af970f8`) first, then on `W0`. Fail if gzipped web JS grows by more than 1 KB or `pnpm check:arch` reports any new tangle or export-count violation.

---

## PR `U1`: Up Next queue contract, migration `0011_queue.sql`, and API

- [ ] **Depends on:** `W0`.
- [ ] **Files:** `packages/contracts/src/queue.ts`, `packages/contracts/src/queue.test.ts`, `packages/contracts/src/index.ts`, `docs/api.md`, `CONTEXT.md`, `apps/api/migrations/0011_queue.sql`, `apps/api/src/queue-repo.ts`, `apps/api/src/routes/queue.ts`, `apps/api/src/routes/queue.test.ts`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/routes/kit.ts`, `.claude/skills/verify-fama/features/up-next.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add `queue_items (user_id, episode_id, position, added_at)` in `0011_queue.sql`, `Queue` and `QueuePlacement` schemas in `@fama/contracts`, and client routes `GET /api/queue`, `PUT /api/queue`, `POST /api/queue/items`, and `DELETE /api/queue/items/:episodeId` with idempotent deduplication, owner scoping, and `ON DELETE CASCADE` cleanup.
- [ ] **Result you see:** A client token can inspect, prepend ("next"), append ("last"), reorder, and clear its ordered queue; another user's episode IDs return 404; deleting an episode removes it from the queue automatically.
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `queue.test.ts` covering idempotent re-adds, reorder, cross-user 404, cascade delete, and max queue cap (200 items).
- [ ] **Live verification:** Run `fama-verify up`, create two episodes, call `fama-verify api POST /api/queue/items` for both, reorder with `PUT /api/queue`, read `GET /api/queue` and save JSON proving exact order, delete the first episode and confirm `GET /api/queue` drops it.
- [ ] **Perf verification:** Metric: `GET /api/queue` and `PUT /api/queue` p95 latency on 200 queued episodes against local D1. Probe: 50 sequential requests in `queue.test.ts` or local `:8788` benchmark script, baseline measured against `GET /api/episodes` on `W0`. Fail if `PUT /api/queue` with 200 IDs exceeds 50 ms p95 or uses more than one D1 batch round-trip.

---

## PR `B1`: Bookmarks contract, migration `0012_bookmarks.sql`, and API

- [ ] **Depends on:** `W0`. Merge and deploy strictly after `U1` (`0011`).
- [ ] **Files:** `packages/contracts/src/bookmark.ts`, `packages/contracts/src/bookmark.test.ts`, `packages/contracts/src/index.ts`, `docs/api.md`, `CONTEXT.md`, `apps/api/migrations/0012_bookmarks.sql`, `apps/api/src/bookmark-repo.ts`, `apps/api/src/routes/bookmark.ts`, `apps/api/src/routes/bookmark.test.ts`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/routes/kit.ts`, `.claude/skills/verify-fama/features/bookmarks.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add `bookmarks (id, user_id, episode_id, chapter_index, offset_ms, end_offset_ms, quote, note, created_at, updated_at)` in `0012_bookmarks.sql`, `Bookmark`, `CreateBookmark`, `UpdateBookmark`, and pure `formatBookmarksMarkdown` in `@fama/contracts`, plus routes `GET /api/bookmarks` (optional `?episodeId=`), `POST /api/episodes/:id/bookmarks`, `PATCH /api/bookmarks/:id`, and `DELETE /api/bookmarks/:id`.
- [ ] **Result you see:** Clients can create timestamp or sentence highlights keyed by chapter-local offsets (immune to duration changes in earlier chapters), edit notes, list bookmarks per episode or across the library, and format clean Markdown exports from the shared contract helper.
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `bookmark.test.ts` (validation, note edits, cross-user 404, cascade delete, Markdown formatting edge cases).
- [ ] **Live verification:** Run `fama-verify up`, narrate a fixture episode, `POST /api/episodes/:id/bookmarks` with quote and note, `PATCH` the note, read `GET /api/bookmarks?episodeId=:id` saved as JSON proving persisted order and fields, then `DELETE` and confirm empty list.
- [ ] **Perf verification:** Metric: `GET /api/bookmarks?episodeId=:id` p95 latency with 500 bookmarks across 50 episodes in D1. Probe: benchmark loop in local `:8788` script, baseline compared to `GET /api/episodes` on `U1`. Fail if indexed query exceeds 25 ms p95 or runs a full table scan (`EXPLAIN QUERY PLAN` must hit the `(user_id, episode_id, chapter_index, offset_ms)` index).

---

## PR `D1`: Pronunciation dictionary contract, migration `0013_pronunciations.sql`, API, and worker pass

- [ ] **Depends on:** `W0`. Merge and deploy strictly after `B1` (`0012`).
- [ ] **Files:** `packages/contracts/src/pronunciation.ts`, `packages/contracts/src/pronunciation.test.ts`, `packages/contracts/src/index.ts`, `docs/api.md`, `CONTEXT.md`, `apps/api/migrations/0013_pronunciations.sql`, `apps/api/src/pronunciation-repo.ts`, `apps/api/src/routes/pronunciation.ts`, `apps/api/src/routes/pronunciation.test.ts`, `apps/api/src/http.ts` (one call to `PronunciationRepo.forEpisode(work.episodeId)` in `/api/worker/claim`, zero edits to `episode-repo.ts`), `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/routes/kit.ts`, `worker/src/fama_worker/pronounce.py`, `worker/tests/test_pronounce.py`, `worker/src/fama_worker/api.py`, `worker/src/fama_worker/pipeline.py`, `worker/src/fama_worker/sample.py`, `.claude/skills/verify-fama/features/pronunciations.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add `pronunciations (id, user_id, term, spoken, language, case_sensitive, created_at, updated_at)` in `0013_pronunciations.sql`, CRUD routes `GET /api/pronunciations`, `PUT /api/pronunciations`, `DELETE /api/pronunciations/:id`, attach applicable rules to `ClaimedJob` and `ClaimedSample` inside `/api/worker/claim` without editing `episode-repo.ts` (which sits at its 692-line cap), apply them post-segmentation to `Segment.spoken` only in `worker/src/fama_worker/pronounce.py`, and emit a `"chapter-v2"` `inputHash` including the canonical rule digest whenever rules are non-empty (keeping `"chapter-v1"` unchanged when rules are empty).
- [ ] **Result you see:** A rule mapping `"Fama"` to `"Fah-mah"` changes synthesized audio and triggers Narrate Again only on affected chapters, while Read-along `Timing` segments still display `"Fama"` verbatim.
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test`, and `(cd worker && uv run pytest)` covering word boundaries, Icelandic diacritics, multi-word longest-match precedence, `Segment.text` preservation, `"chapter-v1"` backward compatibility, and `"chapter-v2"` hash invalidation.
- [ ] **Live verification:** Run `fama-verify up`, add a pronunciation rule via `PUT /api/pronunciations`, submit a text episode containing the term, verify `GET /api/episodes/:id` reaches `Ready`, confirm the timing file keeps the original spelling, confirm audio plays (`206` + `ffprobe` duration), update the rule and trigger Narrate Again, confirm the chapter URL revision changes.
- [ ] **Perf verification:** Metric: worker post-segmentation rewrite overhead on a 10,000-word chapter with 500 rules. Probe: Python `time.perf_counter` microbenchmark in `worker/tests/test_pronounce.py`, baseline measured with 0 rules on `W0`. Fail if 500 rules add more than 50 ms per 10,000-word chapter (single compiled alternation regex, not 500 linear scans per segment).

---

## PR `M2`: Managed sign-in contract, migration `0014_identities.sql`, and API

- [ ] **Depends on:** `W0`. Merge and deploy strictly after `D1` (`0013`).
- [ ] **Files:** `packages/contracts/src/auth.ts`, `packages/contracts/src/auth.test.ts`, `packages/contracts/src/index.ts`, `docs/api.md`, `CONTEXT.md`, `docs/design/two-paths.md`, `apps/api/migrations/0014_identities.sql`, `apps/api/src/identity-repo.ts`, `apps/api/src/apple-jwt.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/auth.test.ts`, `apps/api/src/routes/all.ts`, `apps/api/src/services.ts`, `apps/api/src/routes/kit.ts`, `apps/api/wrangler.jsonc`, `infra/src/stack.ts`, `infra/src/worker-config.ts`, `infra/src/worker-config.test.ts`, `.claude/skills/verify-fama/features/auth.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add `identities` and `login_links` tables in `0014_identities.sql`, public auth routes `GET /api/auth/config`, `POST /api/auth/email/start`, `POST /api/auth/email/verify`, `POST /api/auth/apple`, and authenticated `POST /api/auth/logout`, issuing standard `tokens` rows for both new and returning users while keeping DIY servers unaffected (disabled routes return 404 when auth secrets are unset).
- [ ] **Result you see:** A server configured with email or Apple auth secrets can mint per-device client tokens and revoke them on logout; a DIY server with no auth secrets behaves identically to today and returns `{ email: false, apple: false }` on `/api/auth/config`.
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `auth.test.ts` (expired/reused magic link rejection, RS256 Apple JWT verification against test JWKS with aud/iss/exp checks, DIY disabled-mode 404, logout revoking only the calling token) and `infra` `worker-config.test.ts`.
- [ ] **Live verification:** Run `fama-verify up` with dev email sink enabled, call `POST /api/auth/email/start`, read the issued link token from dev sink, call `POST /api/auth/email/verify`, verify `GET /api/me` succeeds with the returned bearer token, call `POST /api/auth/logout`, and confirm `GET /api/me` returns 401.
- [ ] **Perf verification:** Metric: `POST /api/auth/apple` JWKS verification latency with cached keys and `POST /api/auth/email/verify` latency. Probe: 50 requests against local test app with in-memory JWKS cache, baseline measured against `GET /api/me` on `D1`. Fail if cached Apple verify exceeds 20 ms p95 or fetches JWKS more than once per cache TTL.

---

## PR `R1`: Web Read-along in-document search and typography controls

- [ ] **Depends on:** `W0`.
- [ ] **Files:** `apps/web/src/reader/readerSearch.ts`, `apps/web/src/reader/readerSearch.test.ts`, `apps/web/src/reader/readerPrefs.ts`, `apps/web/src/reader/readerView.ts`, `apps/web/src/reader/ReaderScreen.ts`, `apps/web/src/core/flags.ts`, `.claude/skills/verify-fama/features/web-reader.md`.
- [ ] **One change:** Add in-reader search across loaded chapter segments (query highlight, match counter, next and previous scroll via `ScrollToMark`, click to seek) and persisted reader typography controls (font size, sans or serif family, and reader theme: system, paper, sepia, dark).
- [ ] **Result you see:** Inside Web Read-along, you can search a multi-chapter document, step through hits, jump playback to any hit, and adjust text size, typeface, and theme across reloads.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `readerSearch.test.ts` (case-insensitive and diacritic-aware Icelandic matching, cross-chapter navigation wrap, empty query reset).
- [ ] **Live verification:** Run `fama-verify up`, open a multi-chapter episode in Read-along via `preview_open`, capture before PNG, open reader search, type a word from chapter 2, advance to the match, click the sentence and verify playback seeks, change font size to `XL` and theme to `sepia`, reload page and confirm preferences persist, capture after PNG, close preview tab.
- [ ] **Perf verification:** Metric: search query filter + DOM render time on a 2,500-segment document. Probe: timed benchmark in `readerSearch.test.ts` + browser Performance mark on `:8788`, baseline measured against opening Read-along on `W0`. Fail if query update takes more than 16 ms (one 60 fps frame).

---

## PR `R2`: iPhone Read-along in-document search and typography controls

- [ ] **Depends on:** `W0`.
- [ ] **Files:** `apps/mobile/src/reader/search.ts`, `apps/mobile/src/reader/search.test.ts`, `apps/mobile/src/reader/prefs.ts`, `apps/mobile/src/reader/ReaderControls.tsx`, `apps/mobile/src/reader/Reader.tsx`, `.claude/skills/verify-fama/features/reader-ios.md`.
- [ ] **One change:** Add in-reader search bar with match count and `FlatList.scrollToIndex` navigation via `rowOf(rows, mark)` plus a typography sheet (font size, serif or sans family, dark, sepia, or light reader palette) persisted via `jsonFile`.
- [ ] **Result you see:** Inside iPhone Read-along, you can search a chaptered document, jump to matching sentences, tap to seek audio, and keep custom font size and reader theme across app relaunches.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `search.test.ts` (row mapping, wrap-around, Icelandic diacritics).
- [ ] **Live verification:** Run `fama-verify up` and `fama-verify metro`, open `dev.fama.app` via `device_open` + `agent-device`, open Read-along on a narrated episode, take before screenshot, search for a term in a later paragraph, tap next hit and tap sentence to seek, change font size and reader theme, relaunch app and confirm preferences persist, take after screenshot, restore server URL and close device.
- [ ] **Perf verification:** Metric: `searchMatches` pure compute time on 2,500 segments and `FlatList` scroll jump jank. Probe: `search.test.ts` timing probe + simulator jump on 50-paragraph fixture, baseline measured on `W0`. Fail if pure match scan exceeds 10 ms or `scrollToIndex` throws out-of-range warnings.

---

## PR `R3`: iPhone auto-download on Wi-Fi with storage cap

- [ ] **Depends on:** `W0`.
- [ ] **Files:** `apps/mobile/package.json`, `pnpm-lock.yaml`, `apps/mobile/src/lib/autoDownload.ts`, `apps/mobile/src/lib/autoDownload.test.ts`, `apps/mobile/src/lib/downloads.tsx`, `apps/mobile/src/app/(tabs)/settings/index.tsx`, `.claude/skills/verify-fama/features/auto-download-ios.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add `expo-network`, foreground auto-download policy in `autoDownload.ts` (auto-download new Ready Inbox episodes, Wi-Fi-only toggle, configurable storage cap with LRU eviction of finished then oldest non-playing downloads using `expo-file-system` `Directory.size`), and Settings controls.
- [ ] **Result you see:** Enabling auto-download in iPhone Settings automatically caches new Ready Inbox episodes when on Wi-Fi and evicts older finished downloads when total cache exceeds the chosen cap without ever deleting the currently playing episode.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `autoDownload.test.ts` (cellular skip when Wi-Fi-only is on, cap eviction order, active-episode protection, idempotent queue selection).
- [ ] **Live verification:** Build iOS dev client with `expo-network`, run `fama-verify up` and `fama-verify metro`, open `dev.fama.app` via `device_open`, enable Auto-download in Settings, add and wait for a fixture episode to reach Ready, pull to refresh Library and confirm the downloaded indicator appears automatically without tapping Download; verify storage usage displays in Settings; restore URL and close device.
- [ ] **Perf verification:** Metric: foreground cache-size scan time across 100 downloaded episode directories and JS thread stall during library refresh. Probe: unit benchmark in `autoDownload.test.ts` with mocked/temp directory tree + simulator refresh check, baseline measured against library refresh on `W0`. Fail if directory scan blocks for more than 100 ms or triggers duplicate concurrent downloads for the same episode.

---

## PR `M1`: Modal GPU cost-per-audio-hour benchmark harness

- [ ] **Depends on:** `W0`.
- [ ] **Files:** `worker/modal_app.py`, `worker/bakeoff/modal_cost.py`, `worker/bakeoff/COSTS.md`, `worker/tests/test_modal_cost.py`.
- [ ] **One change:** Parameterize `worker/modal_app.py` GPU selection via `FAMA_MODAL_GPU`, add `worker/bakeoff/modal_cost.py` to benchmark a fixed English (Kokoro) and Icelandic (Piper) corpus across GPU tiers (`T4`, `L4`, `A10G`, and CPU for Piper), and compute USD per audio hour (both warm steady-state and cold-start amortized) written to `worker/bakeoff/COSTS.md`.
- [ ] **Result you see:** Running the cost calculator locally on captured run JSONs produces a reproducible pricing table in `worker/bakeoff/COSTS.md`; with explicit operator approval, invoking the Modal run measures real cloud timings and updates `COSTS.md`.
- [ ] **Unit verification:** `(cd worker && uv run pytest tests/test_modal_cost.py)` verifies cost math, cold-start amortization, RTF aggregation, and `modal_app.py` env-driven GPU config parsing.
- [ ] **Live verification:** Operator-approval gated (Modal cloud deploy/run requires explicit approval per `AGENTS.md`). Run `uv run --group modal python bakeoff/modal_cost.py --gpus T4,L4,A10G` on the fixed 10-minute English + 10-minute Icelandic fixture corpus and verify non-empty audio duration, wall seconds, and computed USD per audio hour are recorded in `COSTS.md`.
- [ ] **Perf verification:** Metric: USD per audio hour and real-time factor (RTF) per GPU tier for Kokoro EN and Piper IS. Probe: `worker/bakeoff/modal_cost.py`, baseline measured on current default `GPU = "L4"`. Fail if benchmark run omits cold-start time, fails to log both engines separately, or produces audio duration outside 5% of reference `ffprobe` duration.

---

## PR `U2`: Web Up Next queue, auto-advance, and auto-archive

- [ ] **Depends on:** `U1`.
- [ ] **Files:** `apps/web/src/core/queueState.ts`, `apps/web/src/core/queueState.test.ts`, `apps/web/src/queueUpdate.ts`, `apps/web/src/queueCommands.ts`, `apps/web/src/view/upNextDrawer.ts`, `apps/web/src/view/playerBar.ts`, `apps/web/src/view/library.ts`, plus alphabetical connecting lines in `model.ts`, `message.ts`, `featureHandlers.ts`, `command.ts`, `core/api.ts`, `core/flags.ts`, `appDialogs.ts`, `.claude/skills/verify-fama/features/up-next-web.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add synced Up Next drawer, Play Next and Add to Queue row actions, drag or button reorder and clear, post-`reconcileWithSleep` auto-advance on natural episode completion (respecting `EndOfChapter` sleep timer stop), and an optional Auto-archive finished episodes toggle in Settings.
- [ ] **Result you see:** Queueing episode B after episode A and letting A finish starts B automatically, removes B from Up Next, syncs the updated queue to the API, and archives A when Auto-archive is enabled.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `queueState.test.ts` (natural end advances, `EndOfChapter` sleep timer blocks advance, manual pause does not advance, auto-archive fires once).
- [ ] **Live verification:** Run `fama-verify up`, narrate two short fixture episodes (A and B), open `:8788` in `preview_open`, queue B via Play Next, start A and seek near its end, wait for playback to cross end of A, confirm player switches to B with two advancing position reads, confirm `GET /api/queue` is empty, capture before and after PNGs, close preview tab.
- [ ] **Perf verification:** Metric: transition gap from episode A `ended` event to episode B `playing` event on local `:8788`. Probe: browser Performance mark in live run, baseline measured against manual click-to-play on `U1`. Fail if auto-advance transition exceeds 1,000 ms or issues more than one `PUT /api/queue` write per finish.

---

## PR `U3`: iPhone Up Next queue, native background auto-advance, and auto-archive

- [ ] **Depends on:** `U1`.
- [ ] **Files:** `apps/mobile/src/lib/queue.tsx`, `apps/mobile/src/player/upNextRuntime.ts`, `apps/mobile/src/player/upNextRuntime.test.ts`, `apps/mobile/src/components/UpNextPanel.tsx`, `apps/mobile/modules/fama-player/ios/EpisodePlayer.swift`, `apps/mobile/modules/fama-player/ios/FamaPlayerModule.swift`, `apps/mobile/src/player/player.ts`, `apps/mobile/src/components/PlayerPanels.tsx`, `apps/mobile/src/components/EpisodeRow.tsx`, `apps/mobile/src/app/(tabs)/settings/index.tsx`, `.claude/skills/verify-fama/features/up-next-ios.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add synced Up Next provider, Play Next and Add to Queue row actions, Up Next panel inside `PlayerPanels.tsx`, `upNextRuntime.ts` observing `subscribePlayer("status")` without touching `core.ts` (400/400 cap), native `setNext` in `EpisodePlayer.swift` so `AVQueuePlayer` transitions cleanly even in background, and optional Auto-archive on finish in Settings.
- [ ] **Result you see:** Queueing episode B after A on iPhone (or on Web, synced via API) shows B in Up Next, transitions natively when A finishes (including while backgrounded), updates Now Playing metadata, and optionally archives A.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `upNextRuntime.test.ts` (end detection, sleep timer veto, queue pop idempotency, auto-archive dispatch).
- [ ] **Live verification:** Run `fama-verify up` and `fama-verify metro`, rebuild iOS simulator app with Swift changes, open via `device_open`, queue episode B behind episode A, seek A near end, verify playback transitions into B and advances, verify `GET /api/queue` reflects removal, capture before and after screenshots, restore server URL and close device.
- [ ] **Perf verification:** Metric: native transition latency between episode A final chapter end and episode B first chapter playback start, plus JS memory/bridge chatter. Probe: Swift timestamp log in `EpisodePlayer.swift` on simulator, baseline measured against `player.load` cold switch on `U1`. Fail if native gap exceeds 500 ms or drops the `AVAudioSession`.

---

## PR `B2`: Web Bookmarks, Read-along highlights, and Markdown export

- [ ] **Depends on:** `B1` and `R1`.
- [ ] **Files:** `apps/web/src/bookmarkUpdate.ts`, `apps/web/src/bookmarkCommands.ts`, `apps/web/src/bookmark.test.ts`, `apps/web/src/view/bookmarksPanel.ts`, `apps/web/src/keyboardShortcuts.ts`, `apps/web/src/view/playerBar.ts`, `apps/web/src/reader/readerView.ts`, `apps/web/src/reader/ReaderScreen.ts`, plus alphabetical connecting lines in `model.ts`, `message.ts`, `featureHandlers.ts`, `command.ts`, `core/api.ts`, `appDialogs.ts`, `.claude/skills/verify-fama/features/bookmarks-web.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add player-bar Bookmark button and `B` keyboard shortcut capturing the active segment quote, Read-along text-selection "Save highlight" action with inline highlight markers, Bookmarks panel with timestamp jump and note editing, and Markdown `.md` file export using `formatBookmarksMarkdown`.
- [ ] **Result you see:** Pressing `B` while listening or selecting text in Read-along saves a synced bookmark with exact quote text, highlights it in the reader, jumps playback when clicked, and downloads clean Markdown notes.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `bookmark.test.ts` (segment quote lookup, fallback when timing is absent, `B` shortcut ignored inside inputs, note edit and delete).
- [ ] **Live verification:** Run `fama-verify up`, play a fixture episode at `:8788` in `preview_open`, press `B` to save a bookmark, open Bookmarks panel and edit its note, confirm `GET /api/bookmarks` returns the exact segment quote and edited note, seek elsewhere and click the bookmark to verify playback jumps back, trigger Markdown export, capture before and after PNGs, close preview tab.
- [ ] **Perf verification:** Metric: Read-along render time with 100 bookmarks highlighted in a 2,500-segment chapter. Probe: indexed lookup benchmark in `bookmark.test.ts` (`Set`/map by `(chapter, offset)` rather than O(N*M) scan), baseline measured against `R1`. Fail if highlight matching adds more than 5 ms per render.

---

## PR `B3`: iPhone Bookmarks, sentence long-press highlights, and Markdown share

- [ ] **Depends on:** `B1` and `R2`.
- [ ] **Files:** `apps/mobile/src/lib/bookmarks.tsx`, `apps/mobile/src/lib/bookmarks.test.ts`, `apps/mobile/src/components/BookmarksPanel.tsx`, `apps/mobile/src/reader/Reader.tsx`, plus connecting lines in `apps/mobile/src/components/PlayerPanels.tsx`, `apps/mobile/src/lib/api.ts`, `.claude/skills/verify-fama/features/bookmarks-ios.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add Bookmark action in the player screen, long-press on any Read-along sentence in `Reader.tsx` to save a highlight with optional note, tinted highlight rendering, Bookmarks panel with jump, edit, and delete actions, and native Share Markdown via `expo-sharing`.
- [ ] **Result you see:** Tapping Bookmark in the player or long-pressing a sentence in Read-along saves a synced bookmark visible on both iPhone and Web, jumps playback on tap, and shares a formatted `.md` file through the iOS share sheet.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `bookmarks.test.ts` (long-press segment capture, chapter-local offset seek calculation, optimistic update rollback on error).
- [ ] **Live verification:** Run `fama-verify up` and `fama-verify metro`, open `dev.fama.app` via `device_open`, open a narrated episode, tap Bookmark in Player and long-press a sentence in Read-along, verify `GET /api/bookmarks` shows both entries, open Bookmarks panel and tap one to verify seek, tap Share Markdown to verify the iOS share sheet opens, capture screenshots, restore server URL and close device.
- [ ] **Perf verification:** Metric: `Reader.tsx` row render allocation with 100 bookmarks on a 50-paragraph episode. Probe: pure index-build benchmark in `bookmarks.test.ts` + simulator scroll check, baseline measured on `R2`. Fail if highlight lookup exceeds 3 ms or causes visible scroll frame drops.

---

## PR `D2`: Web Pronunciation dictionary settings dialog

- [ ] **Depends on:** `D1`.
- [ ] **Files:** `apps/web/src/components/PronunciationDialog.ts`, `apps/web/src/pronunciationUpdate.ts`, `apps/web/src/pronunciation.test.ts`, `apps/web/src/components/SettingsDialog.ts`, plus alphabetical connecting lines in `appDialogs.ts`, `core/api.ts`, `model.ts`, `message.ts`, `featureHandlers.ts`, `command.ts`, `.claude/skills/verify-fama/features/pronunciations-web.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add a dedicated Pronunciations dialog opened from Settings to list, filter, add, edit, and delete per-user pronunciation rules (term, spoken form, language scope, case sensitivity).
- [ ] **Result you see:** You can open Settings, then Pronunciations on the web, add a rule, reload the page, and see it persisted and immediately returned by `GET /api/pronunciations`.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `pronunciation.test.ts` (validation errors, upsert dedupe, delete, search filter).
- [ ] **Live verification:** Run `fama-verify up`, open `:8788` in `preview_open`, open Settings, then Pronunciations, add a rule, reload and reopen dialog to verify persistence, verify `GET /api/pronunciations` JSON matches, delete the rule, capture before and after PNGs, close preview tab.
- [ ] **Perf verification:** Metric: dialog list filter and render time with 500 rules. Probe: unit render/filter benchmark in `pronunciation.test.ts`, baseline measured against Settings dialog open on `D1`. Fail if filtering 500 rules exceeds 16 ms.

---

## PR `D3`: iPhone Pronunciation dictionary settings screen

- [ ] **Depends on:** `D1`.
- [ ] **Files:** `apps/mobile/src/app/(tabs)/settings/pronunciations.tsx`, `apps/mobile/src/lib/pronunciations.tsx`, `apps/mobile/src/lib/pronunciations.test.ts`, `apps/mobile/src/app/(tabs)/settings/_layout.tsx`, `apps/mobile/src/app/(tabs)/settings/index.tsx`, plus connecting line in `apps/mobile/src/lib/api.ts`, `.claude/skills/verify-fama/features/pronunciations-ios.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Add a Pronunciations row in iPhone Settings pushing a native list and editor screen to add, edit, and swipe-delete per-user pronunciation rules synced with `D1`.
- [ ] **Result you see:** Opening Settings, then Pronunciations on iPhone shows synced rules from Web and API and lets you add or delete entries immediately.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `pronunciations.test.ts`.
- [ ] **Live verification:** Run `fama-verify up` and `fama-verify metro`, open `dev.fama.app` via `device_open`, navigate to Settings, then Pronunciations, add a rule, verify `GET /api/pronunciations` returns it, delete it, capture screenshots, restore server URL and close device.
- [ ] **Perf verification:** Metric: list render time with 500 rules in `FlatList`. Probe: unit state transform timing in `pronunciations.test.ts` + simulator open check, baseline measured against Settings tab open on `D1`. Fail if state mapping exceeds 10 ms.

---

## PR `X3`: Optional Icelandic LLM text normalization pass

- [ ] **Depends on:** `D1`.
- [ ] **Files:** `worker/src/fama_worker/is_llm.py`, `worker/tests/test_is_llm.py`, `worker/src/fama_worker/pipeline.py`, `worker/src/fama_worker/cli.py`, `worker/src/fama_worker/cache.py`, `worker/README.md`.
- [ ] **One change:** Add an opt-in post-segmentation Icelandic LLM pass (`--icelandic-llm <model>` / `FAMA_IS_LLM_MODEL` + OpenAI-compatible base URL for local Ollama/MLX or API models) that rewrites only Icelandic `Segment.spoken` strings matching a numeric/abbreviation/ordinal pre-filter, caches outputs on disk by `(spoken, model, prompt_version)`, folds `model:prompt_version` into `"chapter-v2"` `inputHash`, keeps `Segment.text` verbatim, and falls back to rule-based `spoken` on timeout or refusal.
- [ ] **Result you see:** An Icelandic text like `"Hún á 3 bækur og 2. sæti."` is narrated with inflected Icelandic words (`"þrjár bækur"`, `"annað sæti"`) while Read-along text stays `"Hún á 3 bækur og 2. sæti."`; when the flag is off, behavior and `"chapter-v1"` hashes stay identical.
- [ ] **Unit verification:** `(cd worker && uv run pytest)` including `test_is_llm.py` (pre-filter skips plain prose, disk cache prevents duplicate calls on retry, timeout falls back cleanly without failing job, `Segment.text` untouched, `inputHash` changes when prompt version bumps).
- [ ] **Live verification:** Run `fama-verify up` with a local Icelandic LLM endpoint (or recorded fixture HTTP server if no local model is running, noting which), submit an Icelandic fixture with inflected numbers ("3 bækur", "1. maí", "45 kr."), verify episode reaches `Ready`, confirm timing JSON keeps original digits, and verify `ffprobe` audio plays cleanly.
- [ ] **Perf verification:** Metric: added wall seconds per 1,000 Icelandic words and pre-filter skip ratio on Icelandic news prose. Probe: `worker/tests/test_is_llm.py` benchmark on a 1,000-word Icelandic fixture, baseline measured against `D1` Piper synthesis time (currently ~69.5x RTF on M5 Pro). Fail if pre-filter sends more than 40% of plain prose segments to the LLM, or if a cached rerun makes more than 0 LLM HTTP calls.

---

## PR `M3`: Web and iPhone managed sign-in UI

- [ ] **Depends on:** `M2` and `R3`.
- [ ] **Files:** `apps/web/src/components/SignInDialog.ts`, `apps/web/src/authUpdate.ts`, `apps/web/src/auth.test.ts`, `apps/web/src/components/SettingsDialog.ts`, `apps/mobile/package.json`, `pnpm-lock.yaml`, `apps/mobile/app.config.ts`, `apps/mobile/src/components/SignInSheet.tsx`, `apps/mobile/src/lib/auth.ts`, `apps/mobile/src/lib/pairing.ts`, `apps/mobile/src/app/(tabs)/settings/index.tsx`, plus alphabetical connecting lines in `apps/web/src/appDialogs.ts`, `apps/web/src/core/api.ts`, `apps/web/src/model.ts`, `apps/web/src/message.ts`, `apps/web/src/featureHandlers.ts`, `apps/web/src/command.ts`, `.claude/skills/verify-fama/features/auth-clients.md`, `.claude/skills/verify-fama/features/README.md`.
- [ ] **One change:** Query `GET /api/auth/config` from Web and iPhone sign-in flows; show Email magic-link sign-in (and Sign in with Apple on iPhone when enabled) alongside the existing "Use your own server" QR or manual token entry, handle `fama://auth?token=...` callbacks through `pairing.ts`, and wire Sign Out to `POST /api/auth/logout`.
- [ ] **Result you see:** On a managed-configured server, Web and iPhone users can sign in with an email magic link (and Apple button on iPhone) without copying API tokens, while DIY users see the existing server and token flow unchanged.
- [ ] **Operator review gate:** Required before merge (interaction change).
- [ ] **Unit verification:** `pnpm lint`, `pnpm check:arch`, `pnpm typecheck`, `pnpm test` including `auth.test.ts` and `pairing.test.ts` (`fama://auth` parsing, config-driven visibility, logout clears local token).
- [ ] **Live verification:** Run `fama-verify up` with dev email sink enabled, open `:8788` in `preview_open` with cleared localStorage, request magic link in UI, open the verification URL, confirm Library loads authenticated (`GET /api/me` 200), click Sign Out and confirm token is revoked; repeat deep-link callback test on iPhone simulator via `device_open` and `agent-device`, capture before and after screenshots, restore server URL and close device.
- [ ] **Perf verification:** Metric: cold-start auth check latency (`GET /api/auth/config` + `GET /api/me`). Probe: network timing trace on `:8788`, baseline measured against cold-start `GET /api/me` on `M2`. Fail if DIY clients (with saved token) make any blocking `/api/auth/config` call before loading episodes.

---

## What stays unproven until external access is ready

1. **Real Sign in with Apple on iOS devices (`M2` / `M3`).** Apple requires a paid Apple Developer account, bundle entitlement `com.apple.developer.applesignin`, and real Apple-signed identity tokens. Local verification proves the RS256 JWKS verification path with test keys and proves email magic link end-to-end.
2. **Real Modal GPU billing run (`M1`).** Deploying and invoking the benchmark app on Modal incurs cloud spend and requires explicit operator approval per `AGENTS.md`.
3. **iPhone locked-screen background audio transition (`U3`).** The iOS Simulator does not model iOS background JS suspension identically to a physical iPhone with the screen locked. `U3` moves next-episode handoff into `EpisodePlayer.swift` to avoid JS suspension, and a 2-minute physical-device smoke test should confirm it before release.
4. **Live Icelandic LLM quality (`X3`).** Unit tests prove caching, pre-filtering, `Segment.text` preservation, and fallback. Listening evaluation of inflected Icelandic numbers against a chosen local or API model stays an operator ear-check.
