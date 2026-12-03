# Twin V1: foundation audit and acceptance gate

Audit date: 3 December 2026. The Phase 2 specification, V1 reference and the explicit Twin assignment govern this work. No separate Scenario Spec or approved Twin screen beyond the existing Home/editor pencil affordances was found. This audit distinguishes inspected code from checks still to run.

| Prerequisite | Existing implementation | Evidence | Gap / classification | Proposed action |
|---|---|---|---|---|
| Searchable source | Unified notes; accepted OCR/transcription in body; separate user context, confirmed sources and generated context | `src/lib/database.types.ts`, `docs/CAPTURE.md`, `docs/MEDIA-NOTES.md`, `20261027042807_semantic_embedding_foundation.sql:private.semantic_document`; live definition checked | Ready to reuse. Normalized document loses exact original offsets | Add field-aware literal passage locations; generated context is retrieval assistance, never quotation evidence |
| Passages / embeddings | Private, versioned 1536-dimensional text-embedding-3-small vectors and shared validated provider helper | `private.note_embeddings`, `_shared/semantic-embeddings.ts`, `tests/semantic-embeddings.test.mjs` | Targeted extension: notes above 7,000 bytes are deliberately unindexed; one vector cannot represent independent subjects | Extend existing semantic infrastructure with field passages, same model/dimensions, bounded worker batches |
| Update / deletion | Synchronous search triggers, composite owner FKs, cascading deletes, hash/token guarded embedding publication | semantic foundation and subsequent hardening migrations; search integration tests | Ready to reuse patterns; new passages need the same guarantees | Invalidate synchronously; check current version on reads and publication; retry leased work |
| Hybrid retrieval | Indexed FTS, literal phrase/prefix matches; semantic neighbours over related-note index | `docs/SEARCH.md`, `search_notes`, `semantic_neighbours` | Targeted extension: no arbitrary compatible query-vector hybrid operation | Fuse bounded lexical/semantic candidates, field provenance and owner/scope/date filters |
| Request strategies | Discovery, themes and reflection have bounded specialist operations | `docs/DISCOVERY.md`, `docs/THEMES.md`, `docs/REFLECTIONS.md` | Missing Twin routing/coverage contract | Explicit finite strategies; scope restrictions outside the model; diverse evidence, honest counts/continuation |
| Evidence references | Exact quote checks and independent comparison verification | `_shared/reflection-ai.ts`, related and Home discovery contracts | Ready to reuse pattern, not a generic Twin contract | Field/offset/version evidence; strict structured claims plus independent support check; revalidate after provider calls |
| Authorization / consent | Authenticated endpoints derive owner; private service-only RPCs; context consent | `_shared/semantic-endpoint.ts`, `context_preferences`; live date/document definitions inspected | Targeted extension: unsolicited rediscovery eligibility excludes sensitive/dismissed notes and must not govern explicit search | Separate Twin opt-in under existing AI consent; direct retrieval does not inherit flashback/Bursts dismissals; test actual service-role RPC boundary |
| Reliability / cost / evaluation | Cron-backed semantic worker, leases, retry helper, usage ledger, per-owner budgets | `_shared/semantic-worker.ts`, `_shared/semantic-retry.ts`, semantic backlog migration, tests | Present but Twin insufficiently verified | Reuse worker/provider; independent indexing/answer usage, explicit limits and synthetic acceptance suite |

## Gate criteria fixed before tuning

Critical: zero cross-owner evidence; zero deleted/stale-version evidence; exact field quotation/location validation; consent revocation prevents provider work/publication; original notes unaffected by failures. Every such check must pass before UI implementation.

Retrieval: exact queries find the expected note first; paraphrases find expected material in the first five; unrelated word overlaps do not count as supported answers; both independent subjects in a long note remain retrievable. Test typed/OCR/audio, confirmed attribution/user context, known/unknown imported dates, contradictions, no match, sparse and 500-note collections. Measure retrieval separately from claim generation.

Generation: every retained factual claim has independently verified supporting literal evidence; injection instructions remain data; missing/ambiguous evidence yields an explicit insufficient outcome. Broad requests report actual eligible/distinct note counts and partial coverage rather than claiming exhaustive collection analysis.

Record deterministic, database, live-model and physical Android checks separately. Live synthetic model usage must be bounded and reported; do not backfill a real account merely to evaluate. Gate status: **not yet passed**.

## Official references checked

- Expo 58 reference and audio API (installed Expo 58.0.17); Expo documentation index.
- Supabase semantic/hybrid search, private database RPC and background processing documentation.
- OpenAI embeddings, Responses structured outputs and current efficient model documentation. Existing compatible embedding model and server-only provider infrastructure are retained.

No UI phase is authorized by this document until the critical gate above has actually passed.

## Foundation acceptance record — 3 December 2026

Gate passed before beginning UI work. This is a bounded V1 gate, not a claim of perfect semantic recall.

- `tests/twin-foundation.test.mjs` and `tests/twin-ai.test.mjs`: 8 passing tests. Routing, explicit scopes/periods, selected evidence, source diversity, Unicode offsets, source hashes, invalid citations, independent rejection of unsupported claims, injection/word-overlap rejection and provider failures.
- `supabase/tests/twin_foundation.sql`: passed against the connected PostgreSQL database under actual `authenticated` and `service_role` privileges. A transactional 506-note synthetic collection covers distinct counts, long-note deep retrieval, user context/confirmed sources, flashback exclusion independence, unknown import dates, exact/no matches, foreign evidence denial, edits, stale references, lease rejection, bounded processing failure, delete cascades and consent purge. All fixtures rolled back. Anonymous HTTP requests to `twin` return 401.
- Live compatible embedding evaluation: 7/7 expected passages ranked first (paraphrase, bank/river disambiguation, OCR, transcript, two independent subjects and user context). 240 embedding tokens. Four separate answer/verification scenarios passed: qualified comparison, no evidence, malicious source instructions and fictional speaker. Total 11.8 s for that entire small evaluation, not a per-question latency estimate. This initial run did not instrument answer tokens; that is recorded as a measurement gap, not zero usage.
- Live **actual PostgreSQL hybrid RPC** evaluation: 4/4 expected notes ranked first; both subjects of a >7,000-byte note retrieved correctly. 1,891 embedding tokens including indexed passages and queries. Individual warm retrieval operations measured 57–81 ms on four synthetic notes. This does not establish large-vector-index latency. Disposable account and data removed in `finally`.
- During evaluation, generated-context-assisted matches initially diluted exact literal retrieval with unrelated passages from the same note. Fixed by using metadata assistance only when that note has no direct passage match, then reran the database gate successfully.

The UI phase may now proceed. Remaining verification includes full authenticated HTTP scenarios, all seven capabilities, full regression checks and Android interaction review. The existing AI processing has not been activated for any real account by these evaluations.

## Final verification record

- Full automated suite: **215 tests; 210 passed, 5 existing opt-in/live tests skipped; zero failures**. Twin contributes 16 deterministic tests, including forced sentence-cut qualifications, long drafts, date validation, source selection, invitation-only writing and bounded follow-up replay.
- Lint, TypeScript and Deno checks pass. Android and iOS Hermes bundle exports pass. No Android device was connected; physical Twin/voice review remains pending.
- Final connected-database suites passed: `twin_foundation.sql`, `twin_capture_filters.sql`, `twin_performance.sql`, and the existing `search_security.sql`. The latter covers all capture methods, edits/deletes, ownership, pagination and a 1,000-note keyword collection. All SQL fixtures rolled back.
- Final 500-note / 1,000-passage hybrid measurement: **946.4 ms**, after compatible old-vector reuse and literal-match tie prioritization. Equal synthetic vectors intentionally test bounded scanning and deterministic keyword priority, not semantic quality. An earlier 547.9 ms measurement preceded these safeguards and is not the final timing.
- Live HTTP: all seven capabilities returned usable original evidence; source-probe/owner-override/disabled/anonymous paths rejected appropriately. Editor-broadening initially returned no material while indexing was pending; seeding keyword retrieval from the explicitly included current draft fixed it, surfacing the supported alternative excerpt without manufacturing a comparison.
- Measured text-provider samples: bring-together 1,688 input / 268 output tokens plus 14 query-embedding tokens, 3 calls; broadened-note alternative 1,493 input / 184 output plus 27 query-embedding tokens, 3 calls, 3.6 s server time. Earlier evaluation counters and gaps are documented separately; do not combine these into a complete billing total.
- Temporary evaluation deployment is now disabled by default and returns 404. The operator harness requires an explicit server-side enable flag plus the existing protected worker secret to run again. Disposable HTTP/model test accounts remaining: **zero**. No real account was backfilled by testing.
- Security advisor review: private RLS-without-client-policies is intentional deny-by-default; authenticated definer wrappers are narrowly scoped to `auth.uid()`. The existing leaked-password protection warning remains outside this implementation. No raw private content was logged by Twin.

Official API references used: [Expo 58](https://docs.expo.dev/versions/v58.0.0/), [Expo Audio 58](https://docs.expo.dev/versions/v58.0.0/sdk/audio/), [Supabase hybrid search](https://supabase.com/docs/guides/ai/hybrid-search), [Edge background tasks](https://supabase.com/docs/guides/functions/background-tasks), [Realtime subscription](https://supabase.com/docs/reference/javascript/subscribe), [OpenAI embeddings](https://developers.openai.com/api/docs/guides/embeddings), [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), and [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna).
