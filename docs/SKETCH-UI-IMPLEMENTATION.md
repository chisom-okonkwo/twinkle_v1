# Sketch UI implementation

Implemented from the Excalidraw board linked in `TWINKLE-SKETCH-UI-PLAN.md`, with the V1/Phase 2 references and feature guides. No Scenario Spec or `PROGRESS.md` was found. This document records implementation and verification; the plan is the visual reference, not proof that native review has happened.

## Stages and route mapping

| Stage | Live implementation | Verification |
| --- | --- | --- |
| 0 — baseline | AGENTS, plan, V1/Phase 2 and capture/media/search/Home/Bursts/UX guides inspected; all relevant board states zoomed and read; supplied raster/SVG artwork inspected | Pre-change lint/typecheck passed. A pre-change native screenshot was unavailable; no emulator was driven or APK installed. |
| 1 — shared theme/navigation | `design/tokens`, `sketch`, `icons`, `still-fonts`, `primitives`, app chrome and existing Router tab layout | Bundled Virgil, neutral palette, static texture, nine-slice pencil borders, 48-unit controls, icon-only Home/Notes/Bursts and active underline. Stage lint/typecheck passed; live web composition compared with board. |
| 2 — Home | `home-overview`, `home-thought-card`, bounded `home-snippet` helper | Empty and real-snippet states observed on a disposable authenticated account; capture/search/Settings remain available. Qualified connection still uses existing verified card data and original explorer route; no paid connection was fabricated for a screenshot. |
| 3 — Notes | `notes-home`, `saved-note-card`, `note-card-layout`, anchored capture menu | Tiles/list, checklist and untitled previews, Photos filter, menu navigation and remembered list choice observed. Original automatic pagination, selection, bulk-delete safeguards, cancellation and owner-scoped APIs remain. |
| 4 — shared search | `/search` renders the same `NotesHome` collection/search component | Home and Notes converge here. No duplicate search engine. Observed real keyword matches, clear, first-tap original opening and return with query intact. Empty queries do not read the collection. Existing query normalization, 350 ms debounce, request generations, limits, matching previews and ranked paging remain. |
| 5 — editor/media | Existing note editor, `note-attachments-panel`, `attachment-presentation`, actual `AudioPreview`/`SourcePreview` | Autosave and original body preservation observed. Real private synthetic uploads tested with 1/2/3 photos, two-column geometry, odd last cell, full original, Photos filter and save/reopen. Grouping/ordering and ID deduplication have focused tests. No automatic OCR/transcription added. |
| 6 — Bursts | Existing `/vibe`, `bursts-screen`, `burst-swipe`, responsive `burstLayout` | 8/50 locked state, real synthetic 50-note unlock, paper stack and tap/return observed. Existing eligibility, decisions, resume, feedback, exclusions, Undo and subscriptions remain authoritative. Deck page does not scroll; enlarged text can scroll inside the card. |
| 7 — Reading Tray | Existing `view=tray` in `/vibe` | Same saved-excerpt data and swipe-clearing behavior; paper list rows and separators, no second saved-note model. Backend fixtures verify holds, clearing, cooldowns and original-note preservation. |
| 8 — Settings/support | Existing Settings, AI-context panel, shared UI/note primitives, existing import/theme/reflection/flashback/connection/sign-in routes | Three sketch groups; existing actions retained. Shared fonts/paper/neutral controls apply to supporting screens. Consent, errors, conflicts, recovery and destructive confirmations remain. No new integrations or roadmap features. |

## Behavior and deliberate choices

Home and the primary deck are fixed to the available viewport. The tab bar reserves only its actual height plus safe area; no old search/add dock overlays the page. Home has Scan/Speak/Write and its own Find a thought field. Notes alone owns the plus menu. Tabs keep their routes, mounted state and existing reduced-motion-aware transitions.

Home fallback reads one bounded collection page and checks at most six complete literal paragraph candidates with the existing owner-scoped `rediscovery_eligible` RPC. Existing shared exclusions, source/context sensitivity and discovery cooldowns apply. The existing recall guard additionally covers titles. A potentially truncated final collection paragraph is rejected. Results retain a valid selected identity between reads and revalidate source version/eligibility before opening. History is bounded, ordered newest-first and fails closed if saturated. Reads have deadlines/cancellation and make no provider request. A qualified Home connection takes priority and skips snippet checks. If notes exist but no safe short paragraph qualifies, Home links to Notes without inventing an excerpt. This is a small presentation fallback, not a second connection-selection system.

The canonical search uses the existing `read_note_collection` path previously used by inline Notes search. Its SQL ranking/indexing was not changed. Saved titles stay editable, and untitled cards still omit a heading. Notes' grid/list preference uses existing account-scoped secure/session storage, with no new content cache. Tile previews have a whole-line budget around 260 logical units; list rows are compact. Rendering stays virtualized in six-note blocks, retaining the existing bounded staggered layout rather than a new masonry dependency.

Attachments combine saved entries and draft insertion order, deduplicate save acknowledgments, then group recordings before photos. Each image is exactly `(innerWidth - 12) / 2`, including a single/odd image. The existing original source is already an attachment, so it is not rendered twice. Full thumbnail downloads are limited to two at a time and queued work is cancelled when its source unmounts. Only the selected audio row mounts its real player; other rows show a load/play control. Audio progress/durations come from the actual player; no fake sample waveform is used. Private source retries and temporary-download cleanup remain. Existing optional extraction and review-before-append are unchanged.

At enlarged text sizes the Bursts card's available space accounts for larger chrome; the complete card can scroll internally while horizontal gestures remain the existing PanResponder. Default text keeps passage scrolling. Unlock/progress/end-state text also remains internally scrollable where needed. Gesture hints are decorative; screen-reader actions remain on the real card. Reduced motion retains immediate decisions/minimal movement, and swipes use a quick 210 ms release.

## Storage/deployment

Applied migration **`20261129023101_preserve_attachment_display_order.sql`** adds only `note_attachments.display_order`. Backfill preserves each note's previous read order, identities and content. New links retain input add order even when several are saved in one transaction; existing links are not reordered. The read RPC's return shape and save signature remain compatible. Existing source locks, version checks, idempotency, grants, RLS and owner checks are retained. No new index is needed for sorting at most ten attachments under the existing note/owner index. No note timestamps, source files or AI jobs are changed by backfill.

No dependency, native module, environment variable, Edge Function, scheduler or secret was added. No new APK is required: reload the existing SDK 58 development app. Font/icon files are bundled locally. Credentials and fixture-account details are excluded from the repository.

## Unavailable integrations and retained access

- Home hamburger has no agreed destination and remains inactive.
- Twin is a distinct, inactive Home action; it does not open ordinary search or imply a chatbot.
- Favorites and date filtering remain visible but inactive. Tile/list has its own control.
- Appearance/dark mode, integrations, subscription, Privacy & Data, feedback, review, sharing, onboarding and social destinations remain inactive where absent. No fake subscription value or legal links are shown.
- Account → General retains Reading Tray, Hidden from Bursts restoration, Themes and saved Flashbacks, plus the signed-in account identity. This compact expansion preserves existing access without a new settings architecture. AI consent is under Personalize → Twin (AI) Context; it remains the existing context control, not a Twin conversation feature.
- Notifications and Flashbacks both open existing flashback notification preferences. The footer uses the configured app version.
- The obsolete sign-in link advertising the old prototype is removed. Historical `/preview` routes remain compatible but are not presented as the new live app.

## Validation and remaining device checks

`npm run lint` and `npm run typecheck` pass without warnings. `npm test`: **175 tests, 170 passed, five existing opt-in/live suites skipped, zero failures**. Seven focused presentation tests cover media ordering/deduplication, exact cell widths, whole-line tile budgets, literal/private Home snippets, bounded thumbnail downloads and transient zero/negative animation-width regression. Android/iOS Hermes exports include Virgil and bundled artwork. Hosted rollback suites passed: attachment display order, raw attachments, attachments, autosave/bulk lifecycle, collection filters/paging/titles/ownership, search and Bursts security. Security advisors show the existing three recall-definer and leaked-password warnings; no new warning was introduced. Performance advisors retain the two existing unindexed-FK and unused-index informational categories.

Browser review used the real app, real authenticated APIs and an isolated synthetic account with AI disabled, at 390×844 and 320×568. Home controls fit without page scrolling. Real keyword search, query restoration, clear, photo filtering, 1/2/3-photo save/reopen/full-original access, the compact add menu, Settings/AI-consent access and actual sign-out were observed. Bursts stayed locked at eight notes, unlocked at fifty, preserved tap/read/return, saved a right-swiped excerpt, and cleared the tray while retaining all fifty original notes. The tray review caught and fixed a transient negative-width Animated interpolation error; a regression test now guards it. It is not a native emulator or keyboard test. No real account was populated or processed, no live model evaluation was run, and no provider calls were needed. All fifty synthetic notes, three private source files, and the disposable account were removed after review. Capture AI attempts remained zero.

Still requiring on-device review: Android/iOS native keyboard/safe-area behavior, actual recording/playback and interruptions, TalkBack/VoiceOver, enlarged system text, reduced-motion settings, swipe cancellation/rapid input on real touch hardware, cross-device rendering and a live qualified connection. Exports/pure gesture/security tests do not establish these physical behaviors. No APK was installed or emulator restarted.

### Android review

1. Save any draft and reload the installed development app. Check Home, Notes, Bursts and profile → Settings; no new APK is needed.
2. On Home, use Write/Scan/Speak and Find a thought. Open a real available connection or snippet. Capture/search should remain visible on a compact display.
3. Switch tile/list, restart/reopen, scroll past 30 notes, filter Photos/Audio, search and open the first result. Hold disposable cards for selection; check bulk-delete confirmation.
4. In an existing note, retain the body while adding 1/2/3 photos and multiple recordings in interleaved order. Reopen: recordings should be above the two-column image grid; odd images stay one-cell wide. Play audio, open a full photo, remove/undo, and check autosave/recovery.
5. In Bursts, swipe left/right, cancel a short drag, tap/read/return, visit the tray, clear one tile and try Undo/Forget/restoration. No action should delete the original note. Existing lock and cooldown rules remain.
6. Check AI consent/flashback preferences, importer, Themes/reflections and sign-out. Disabled destinations should do nothing.
7. Repeat on compact and tall devices, enlarged text, reduced motion and TalkBack; check iOS safe areas/keyboard when available.

Official API checks used the installed Expo SDK 58 reference and LLM index, SDK 58 Font/SecureStore docs, Expo Router tabs, React Native Image/Animated docs and the Supabase JavaScript RPC reference/changelog. Existing package versions were retained; the CLI’s available-upgrade notice was not treated as a reason to update unrelated dependencies.
