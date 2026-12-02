# Bursts

Current visual presentation is documented in [Sketch UI implementation](SKETCH-UI-IMPLEMENTATION.md). The original functional behavior below remains the reference except where that makeover explicitly consolidates presentation.

Implemented November 24, 2026, using the finalized Bursts decisions. Those decisions replace the earlier FR-17 Surprise me/topic interaction. The Phase 2 specification and V1 technical reference remain the architectural references. No `PROGRESS.md` or Scenario Spec was present.

## Experience

The existing protected `/vibe` route and `/discover` alias now show **Bursts**. Opening it loads the first eligible thought directly. Ordinary search remains in Notes; Home connections retain their separate selection, storage and interface. Themes and existing flashbacks remain available from Settings.

Bursts permanently unlocks when an account first reaches 50 distinct eligible readable notes. This includes imported text and photo/audio notes with text, independent of AI analysis or embeddings. Empty/media-only notes do not count. Existing shared discovery exclusions and conservative sensitivity rules apply; the progress number can therefore be lower than the full Notes count. Temporary tray holds and cooldowns do not reduce this count. An earned unlock survives deletion, exclusions, sign-out, restarts and device changes.

Cards have a fixed height for a given viewport/text setting, regardless of passage length. They display a reliable date (or “Original date unknown”), optional recorded source, literal passage, secondary title and accurate media indicator. Shorter coherent display variants retain the same excerpt identity. Enlarged text can scroll inside the fixed card; font size is never reduced. The original note always contains the complete content.

- Swipe left: pass this excerpt for seven days.
- Swipe right: save this excerpt in the reading tray.
- Tap: open the complete original without advancing. Returning preserves the current card and passage scroll position.
- Forget: hide the entire source from Bursts only; the note stays in Notes. Settings → Hidden from Bursts restores it.

Forget is the only persistent action beneath an active card. Directional text appears during drags. Screen-reader actions expose Pass, Revisit and Open original without a visible button row. Incomplete/cancelled drags return; reduced motion skips completion/spring animation and rotation. A transient 12-second Undo reverses the latest eligible action if no later device action superseded it.

The reading tray does not expire, clear on opening, or schedule notifications. Swipe a tray tile away to remove it, never its original note. A source is held out of the deck while **any** active entry from it remains. Clearing applies a 30-day cooldown to that exact excerpt; other distinct thoughts can qualify in future rounds. Changed sources retain a clearly marked tray placeholder with access to the current original, never an invalid old quotation.

## Preparation and selection

No new model or provider request is introduced. Deterministic preparation selects up to three disjoint literal passages from the first 64 paragraphs of an eligible source. Short thoughts remain complete. Long unqualified paragraphs can supply a complete first sentence; conditional, negative, reported or hypothetical passages are not shortened that way. Adjacent attribution headers stay attached. Ambiguous pronoun-only starts, markup blocks and near-duplicate fragments are suppressed. Every displayed passage is checked against the current source and raw content hash. No generated summary is presented as the user's writing.

This intentionally conservative English-language heuristic is not a semantic understanding guarantee. A readable long run-on or heavily qualified note may count toward unlock yet have no safe card-sized passage. Quotation/context detection can miss subtle qualifications across distant paragraphs. Original-note access, exact spans, conservative suppression and no invented wording limit that risk. Non-English content is preserved literally but lacks equivalent language-specific qualification guards.

New or meaningfully edited notes, user context, confirmed sources and shared exclusions mark work pending. The existing minute semantic Cron calls a bounded **non-AI** preparation function: at most four owners and 16 notes per owner. Opening Bursts can prepare 12 pending notes so available cards need not wait for Cron. Unchanged work is reused; imports do not trigger provider calls. Preparation failures are isolated from existing Home/theme scheduling. There is no daily deck-generation job, per-swipe AI call, new worker or notification campaign.

Ordering uses a small deterministic ranking, not a probability:

1. Fresh/unseen excerpts before previously seen excerpts.
2. A source recently shown in another round receives a repetition penalty.
3. Alternate priorities: valid cached semantic links to recent writing, older reliably dated notes, and stable varied ordering.
4. Choose at most one excerpt per source across the entire browsing round, including continuation.

Existing semantic relations can improve ordering when AI consent is on and their embedding hashes/models are current. Missing analyses, unrelated topics, AI disabled and provider failures do not block the deterministic deck. This does not guarantee uniform topical diversity or that every excerpt is strongly relevant to recent writing.

Only three upcoming reservations are prefetched. A segment stops at ten presented sources, or sooner when supply runs out. Keep wandering extends the same round without recycling its sources. Finish explicitly closes it; the next visit starts a new round, still respecting all saved decisions and cooldowns. Exhaustion never overrides cooldowns to fill the deck.

## Resume, consistency and privacy

Within 24 hours a valid current card is retained. New/edited notes can change unseen upcoming reservations. After a longer absence, eligibility/order are reassessed; a valid current thought may give way to fresh material, but unchanged excerpts are reused. The 24-hour boundary does not cause a provider request. Cooldowns use stored action timestamps and wall-clock elapsed time, so time away counts.

Source content hashes and exact-span checks prevent stale preparation from being returned. Source writes mark work pending; subsequent bounded preparation scrubs invalid cached text, with no revision archive. Read paths reject stale text immediately even before preparation. Deletion cascades through excerpts, tray entries, reservations and source-specific actions. Permanent unlock and the presented count survive source deletion.

Owner-derived RPCs serialize decisions per account. Action UUIDs make retries idempotent; current-card/revision checks reject stale competing swipes. Source locks use NOWAIT to let a concurrent deletion finish rather than deadlocking capture/deletion against a deck action. Retry checks the same action identity after uncertain network results. Metadata-only owner-RLS Realtime signals invalidate a changed active card; a 30-second focused-screen poll is a fallback. A disconnected device cannot learn about another device's changes immediately; foreground/focus reads revalidate before use.

All quote/history tables are private, with RLS deny-all and no client table privileges. Authenticated wrappers derive `auth.uid()`; callers cannot supply an owner. Only the owner can read the public invalidation signal, which contains no text. Bursts-only Forget does not write shared discovery/notification exclusions. Existing explicitly shared exclusions and sensitivity controls remain respected. No keys, private text logs or new environment variables are required.

## Database deployment

Applied to Twinkle V1 (`lvrmixdkkdrtssdtggnw`), with matching local migrations:

- `20261125002502_bursts_excerpt_deck.sql`: private account unlock/round state, work cache, versioned excerpt identities/cooldowns, hidden sources, tray, cards and idempotent actions; public owner-only invalidation signals; authenticated state/tray/hidden RPCs; service-only bounded preparation; source/context/exclusion triggers; existing Cron function extension.
- `20261125002530_bursts_source_signal_table_guard.sql`: safe table-specific deferred signal trigger handling.
- `20261125002623_bursts_source_cascade_indexes.sql`: covering source-owner foreign key indexes.
- `20261125003027_bursts_concurrent_source_guards.sql`: nonblocking source locks for mutations/reservations and one-time unlock writes, avoiding concurrent deletion lock cycles.
- `20261125003359_bursts_unlock_final_save_state.sql`: evaluate permanent unlock against the complete save transaction, including user context/source privacy.
- `20261125003602_bursts_preserve_independent_scheduling.sql`: preserve the separate Home scheduler check when installed, while allowing Bursts deployment without that feature.

No new Edge Function, secret, dependency, permission, native module, APK or Cron schedule is needed. The existing minute `twinkle-semantic-backlog` job is reused. Public generated database types are updated. For another environment, apply all repository migrations in order and retain the existing semantic scheduler configuration; clients alone cannot call preparation.

## Verification

All fixtures are synthetic. No real account was filled with notes or bulk-processed through AI. Bursts introduced **zero live-model requests and zero provider tokens**.

- `npm run typecheck`, `npm run lint`, `npm test`; the suite has 155 tests, 150 pass and five existing opt-in/live checks skipped.
- `supabase/tests/bursts_security.sql`: 49 locked / exactly 50 unlock, permanent unlock after falling to two, owner/anonymous denial, retry/CAS, Undo, tray holds, restoration and exact seven-/30-day boundaries.
- `bursts_lifecycle.sql`: ten-card pause/continuation, short/long return, new material, changed and deleted sources, stable saved-excerpt identity, legacy multiple-entry holds, attribution/conditional preservation and long-source fallback.
- `bursts_capture_eligibility.sql`: full Supabase import/media save paths, transcribed photo/audio count, raw media exclusion, uncertain import dates, consent off and shared/sensitive exclusions.
- `bursts_unlock_privacy.sql`: complete-save privacy eligibility and owner-only/read-only Realtime signals.
- `bursts_exhaustion.sql`: fifty distinct sources across continuation, true exhaustion, no forced repeats, elapsed cooldown while away and fresh-before-repeat preference.
- `bursts_performance.sql`: 500 notes including 100 undated imports and an 80 KB source beyond the semantic-input cap. Hosted synthetic run: first card 146 ms, mean repeated read 124 ms, bounded remaining preparation 939 ms, ten actions 1,328 ms. Database-only timings exclude mobile/network latency and are not a production SLA.
- Five Node Bursts tests check swipe thresholds/tap/vertical rejection, fixed layouts/enlarged text, response validation, source/revision/idempotent retry arguments, and changed-source tray placeholders.
- Twenty existing hosted SQL security/lifecycle suites passed: notes, context, capture, attachments/raw attachments, recall, search, imports/Keep, source/related, discovery, semantic storage/groups/background/recent view, reflections and titles, plus Home discovery security/lifecycle.
- `python3 supabase/tests/bursts_concurrency.py` overlaps current-source deletion with a locked/in-flight action; both complete and the original fixture is cleaned up. It uses only the dedicated local Docker fixture database named in the script; load the schema/migrations there first. It cannot target the hosted account.
- The Android production bundle exported successfully to a temporary directory. No native dependency changed.

Database security advisor: no new warning-level finding. Seven new private deny-all RLS tables produce expected informational “RLS enabled, no policy” notices. Existing Auth leaked-password protection and three recall-function warnings remain. The new source FK indexes address Bursts-specific missing-index notices; unused-index notices on fresh cascade indexes are expected.

The user confirmed the main Android emulator flows on November 27 after the focused usability corrections. TalkBack, reduced-motion settings, large-font fit and two-device Realtime delivery still need dedicated review. Pure gesture decisions and backend cross-device conflicts are tested; they do not replace physical-device interaction testing.

## Android review

1. Save a draft and reload the installed development app through the working development connection. No new APK is needed. Open Bursts in the bottom navigation.
2. Below 50 eligible notes, check the explanation and accurate progress. At 50, it opens automatically and remains unlocked even after deleting a note. No AI setup is needed.
3. Swipe left/right, try a short cancelled drag, tap to read the original and return. Verify the current thought stays in place. Try rapid gestures and Undo.
4. Open Reading tray, read/return, then swipe a tile away. Check that the original remains in Notes. Forget another thought and restore it in Settings → Hidden from Bursts.
5. Browse ten cards, Keep wandering, then Finish. Edited/deleted sources must not remain quoted. An invalid saved passage should become a source-changed placeholder.
6. Try Android large text, TalkBack actions and Remove animations. Confirm the card stays fixed and the passage remains readable through scrolling/original-note access.
7. Check capture, search, imports, Home connections, Themes and Flashbacks normally. Use the rollback SQL fixtures for exact cooldown boundaries instead of altering real user timestamps.

The user confirmed the usability corrections on November 27 and the relevant checks passed. The separate microphone correction is documented in the usability guide.

### Preloaded paper stack

The snapshot RPC additionally returns `upcoming` (zero to two complete, owner-validated cards within the current ten-card segment). These are existing server reservations, not separately generated or client-selected excerpts. Reading previews never changes `presented_at`, `last_seen_at` or the round counter. Two valid exposed reservations stay stable during an active short-return session; source changes always invalidate them, and a return after 24 hours retains the existing reassessment policy. Later unexposed reservations can adapt to new material.

The app renders those actual passages beneath the active card, makes the next one visible at swipe completion, and prevents further actions until the existing idempotent RPC confirms its promotion. A failed or conflicting request is reconciled against the server instead of queuing independent speculative swipes. Background reads cannot overwrite an in-flight action. Focus/foreground and source-change signals discard previews before revalidation. This adds no model calls or change to selection eligibility, privacy, cooldowns, exclusions, tray holds or Home discovery.
