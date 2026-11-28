# Evidence-grounded Home discovery

Home now selects a verified observation instead of the first saved theme containing two notes. It opens a small evidence view, not the theme list. The fixed 345-point card shows one personal line (at most 100 characters/18 words); the explanation, necessary uncertainty, exact excerpts and original-note links are behind **Explore the connection**. A short line must be honest on its own; hidden detail cannot repair an unsupported claim.

This foundation follows the Phase 2 functional reference, V1 technical reference and Still interface. No Scenario Spec or `PROGRESS.md` was present. Notes, capture, import, search, topic exploration, Surprise me and Serendipity's initial loading were not redesigned. No notifications are sent by this feature.

## Processing flow

1. Reuse `private.note_embeddings`: the existing `text-embedding-3-small`/1536-dimensional, input-version-1 index. Original title/body, user context/answer and confirmed source information already form that representation. Generated interpretations are not promoted to facts. Unchanged representations are reused. Existing 7 KB normalized embedding limits remain; Home additionally caps the original evidence payload at 12 KB per note to preserve exact formatting.
2. Investigate at most four anchors in a worker pass. Three turns favor recent activity; every fourth gives older material priority. Existing theme identity plus reliable capture month forms rotating historical buckets. Ungrouped/unknown-date notes have fallback buckets. No new tagging or subject classifier is introduced.
3. Reuse compatible vectors, cosine distance, verified FR-15 edges and pair dismissals. Home's thin bounded retrieval ranks at most 60 potential neighbours before full eligibility/payload checks and returns at most 12. This avoids running the deep payload query for every collection member. Existing retrieval used by other features remains unchanged.
4. Build at most two alternatives per anchor, each containing 2–5 notes. Recent-to-older comes first (14-day separation relative to capture/edit activity), then new evidence among established group members, then recent recurring ideas (30-day capture period), with an older-collection fallback. Reuse existing coherent-core thresholds: candidate similarity .42, pair floor .30 and average .42, or an existing verified relationship. These only generate candidates; they are not confidence or usefulness scores. Historical windows may yield a supported subset that omits the retrieval anchor; unused sources are removed and the anchor is reassigned to an actual supporting note. Recent/new-evidence strategies still require their anchor, and all substantive claims still require independent grounding.
5. Generate one structured observation with a short personal `card_text`, longer observation/explanation, optional present relevance/uncertainty, stable facet and one exact excerpt per used note. A separate model call checks every substantive claim, including the stand-alone card line, referents, dates, intentions, reported speech, conditional language and novelty. The default model remains `gpt-6-luna`, using Responses JSON Schema, `store:false`, no tools, and untrusted-data instructions. Code and PostgreSQL validate IDs, exact excerpts, source freshness and ownership before persistence. Topic-only or unsupported output is rejected.
6. Rank already-verified candidates; recheck current eligibility/fingerprints before publication. Home reads never start paid analysis. Daily reassessment is database-only.

Original notes are never rewritten. No vector database, embedding pipeline, separate server, queue platform or new Cron job was added. The existing minute semantic worker and owner lease perform bounded continuation. Home failures are isolated from ordinary notes and the theme worker.

## Ranking and cadence

Initial heuristic points, **not calibrated probabilities**:

| Signal | Points |
| --- | ---: |
| Explicit / qualified supporting relation | 40 / 25 |
| Documented difference / complementary detail / specific continuity or question | 20 / 18 / 12 |
| Reliable capture or genuine edit within seven days | 12 |
| Observation family not previously shown | 10 |

Similarity, group size and AI self-rated confidence add no points. Dismissal/not-useful excludes the observation family. Different useful facets may share source notes. Historical input dates marked unknown never become recent captures merely because they were imported. Browsing interests are not newly tracked.

Keep an unopened card until it becomes invalid/inappropriate or is dismissed. After opening, require both a 24-hour publication cooldown and the initial 24-hour view cooldown, a new daily assessment, and at least an eight-point improvement for ordinary replacement. A good card can remain indefinitely. Feedback or invalidation can replace it immediately. Recently replaced families have a seven-day cooldown. Stored IANA time zone determines assessment days; absolute 24-hour intervals protect cooldowns across DST/time-zone changes. Why-now wording expires seven days after the actual supporting activity, not seven days after AI processing.

Selection rechecks at most the top 24 cached candidates for expensive source eligibility. A heavily stale pool can conservatively produce no card even when a lower-ranked valid candidate exists; normal edit/delete/exclusion triggers remove stale rows before selection. This is an initial bounded foundation, not exhaustive optimization.

## Storage, consent and security

Three private tables with RLS and no client table privileges:

- `home_discoveries`: durable candidate/cache, claim token, prompt version, validated observation/card text, verification, facet/family, safe diagnostics and presentation/feedback history.
- `home_discovery_sources`: composite owner/note references, semantic-plus-date fingerprint, source version, reliable original date, exact field/excerpt. Deleting a source removes its link and invalidates the discovery.
- `home_discovery_state`: selected card, assessment/replacement times, rotating investigation cursor, hourly attempts and default-off development gate.

Two bookkeeping columns on the existing index track examined input hashes. Owner/FK/due/ready/family indexes support bounded work. Database source checks include current consent, eligibility, compatible ready representations, exact excerpts, source hashes and pair dismissals. Processing-token compare-and-set prevents delayed responses overwriting newer sources. Exclusion restoration may reuse still-current verified evidence, without clearing negative feedback. Stale/deleted/excluded observations are not sent back as novelty history.

Clients can only call authenticated, owner-derived `read_home_discovery` and `respond_home_discovery`. Server processing RPCs are revoked from anonymous/authenticated roles. The two private authenticated wrappers derive `auth.uid()` and check ownership. Supporting note links are revalidated on each read; unknown dates are labelled honestly.

Existing AI opt-in, historical-import activation, sensitive-content guards and exclusions remain authoritative. Importing does not activate the collection. No new device data is collected. Existing sensitivity rules are conservative English heuristics, not a complete multilingual safety classifier.

Novelty uses at most 20 relevant/current prior observations, prioritizing shared sources and negative feedback. An independent equivalence check and deterministic same-facet/shared-source guard preserve dismissal families. This cannot guarantee detection of every paraphrase over an arbitrarily large history.

## Deployment and configuration

Applied migrations (do not rerun on the connected project):

- `20261124191058_evidence_grounded_home_discovery.sql`
- `20261124191648_home_discovery_processing_safeguards.sql`
- `20261124192250_home_discovery_result_validation.sql`
- `20261124192308_home_discovery_source_alias.sql`
- `20261124193039_home_discovery_scheduler_and_development.sql`
- `20261124193721_home_discovery_history_privacy.sql`
- `20261124194515_home_discovery_selection_bounds.sql`
- `20261124195013_concise_personal_home_cards.sql`
- `20261124195742_home_card_preserve_verified_connection.sql`
- `20261124200234_home_discovery_historical_subset.sql`

The existing `semantic-worker`, `semantic-notes` and `note-themes` functions were redeployed with their shared dependencies. Their existing request authentication remains: worker Vault secret, or verified user identity in the authenticated endpoints. The scheduler now also wakes for quiet Home work when no theme scope needs work.

No new client environment variables, packages, native modules or APK are required. Reuse server-only `OPENAI_API_KEY`. Optional Supabase secret `OPENAI_HOME_DISCOVERY_MODEL` overrides the existing theme → related → context model fallback. Never put these credentials in Expo public variables or Git. See current [model compatibility](https://developers.openai.com/api/docs/models/gpt-6-luna) and [structured-output documentation](https://developers.openai.com/api/docs/guides/structured-outputs).

Ordinary Home processing permits four candidate attempts per owner/hour, at most two provider requests per attempt, within the existing shared 24-validation-request budget. Output limits are 2200/900 tokens; provider timeouts are 25 seconds/pass. Reserve two validation slots conservatively even when generation returns empty. Record actual attempted requests/tokens separately. Failed jobs retry with bounded exponential delay, at most three attempts. Unchanged successful/empty/rejected input sets are cached. Lost persistence responses are retried without repeating the model call; process death before persistence can still result in a bounded repeated request. The shared worker deadline is 90 seconds and the owner lease two minutes. Four additional Home owners may be considered per scheduled wake without removing the four existing theme slots.

Prompt version 2 introduces the short personal card. Previously qualified, non-dismissed cards need one format refresh; their feedback/history is retained. A wording-only formatter preserves an existing verified observation and its evidence/classification, generates only the short personal line and separately verifies that line against the originals. This is a one-time format change, not a reason to regenerate unchanged cards daily.

## Development inspection and repeatable evaluation

`node scripts/home-discovery-dev.mjs inspect <development-user-id>` emits SQL for a database operator. It enables that account's development gate, calls the service-only safe inspector, then disables it. Diagnostics include categories, IDs, budget/call counts and rationale, not private note text.

For an on-demand run, use `trigger <development-user-id>`, execute its first two SQL statements, wait for acceptance, then run the SQL emitted by `disable <development-user-id>`. The trigger uses the existing Vault-protected worker. It cannot be called by a mobile client and requires both service access and an explicitly enabled development account; it is default-off in production. It respects consent, source eligibility and budgets. No public test endpoint or notification is introduced.

Run the rollback-only `supabase/tests/home_discovery_{security,lifecycle,performance}.sql` through an authorized database session. The performance fixture has 500 notes, placeholder compatible vectors and 200 mocked verified candidates. It tests query/scheduler bounds, **not semantic accuracy**; the transaction never exposes fixture work to Cron and makes zero paid calls.

For bounded live testing, `prepare-live` emits SQL for eight isolated synthetic pairs (or `prepare-live compact` for four short-card cases). Execute only in an authorized development database session, then use `inspect-live` and `cleanup-live`. These accounts have explicit synthetic-only consent and placeholder vectors; this isolates generation/verification rather than testing embedding quality. Cleanup deletes only the marked synthetic accounts. Do not put private collection text in committed reports. The [evaluation record](HOME-DISCOVERY-EVALUATION.md) separates model behavior, automated guarantees and user judgments.

## Android checks

1. Save a draft and reload the installed development app through the running development connection. No reinstall is necessary.
2. Open Home's connection. Confirm its fixed card contains one short personal line; the evidence view has excerpts, truthful dates/unknown-date labels and original-note links.
3. Return to Home without opening other discoveries: the card should remain stable. Pull-to-refresh must not trigger a new paid analysis.
4. Try Dismiss or **This wasn’t useful**. A different qualified candidate may appear; an empty state is valid. Equivalent wording must not revive the dismissed observation.
5. Edit a supporting note or exclude/delete it. Reopen the evidence view: stale evidence should be unavailable. New eligible work runs in the background; capture/search remain usable meanwhile.
6. Disable AI context in Settings. Home must stop returning generated discoveries. Do not activate historical notes unless you want their existing processing to run.

The tests enforce 24-hour/daily rules with synthetic clocks; real multi-day retention and usefulness require continued use. There is no forced weekly output and no claim that every note or collection will yield a discovery.

The security advisor reports the three new private deny-all tables as informational RLS-without-policy findings; client table access is intentionally revoked ([advisor explanation](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)). Existing recall-function and leaked-password-protection advisories are unchanged ([function advisory](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [Auth advisory](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)). New foreign keys have covering indexes; unrelated pre-existing reflection index advisories remain.
