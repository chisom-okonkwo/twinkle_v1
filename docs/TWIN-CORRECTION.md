# Twin usefulness correction — 3 December 2026

Approved scope: correct the reported latest-dream and video-development failures, question-aware retrieval, useful grounded responses and a quieter result display. Preserve existing indexing/storage, consent, note ownership/freshness, current-draft scope, capture and search. No unrelated roadmap features.

## Acceptance criteria fixed before live evaluation

- Natural variants of latest/oldest requests produce chronological operations, not ordinary similarity-only searches. SQL orders qualifying dated records before limiting results, including when there are more than 96 keyword matches. Unknown unrelated dates must not cause refusal.
- A question about a dream during sleep must not be answered with an ambition merely because it uses the word dream. A recording date is not falsely presented as the dream's event date.
- Requests for potential video approaches, hooks, angles or developing the open thought count as invitations. An existing-outline search does not. Creative responses should offer three specific, distinct approaches where the note supports an idea, with clear proposed wording and no invented biography. The note need not contain filmmaking directions.
- Current short notes are supplied intact within an explicit reading budget. Scope never broadens without the user's action. No save or note mutation is initiated by Twin.
- Factual assertions retain literal, owned, version-checked support. Creative formats are judged as proposals grounded in the core thought, not rejected because the format isn't quoted in the source. No relevant evidence still produces an honest no-match/clarification state.
- Main view leads with the answer/proposals and original links; full excerpts and retrieval diagnostics are optional. Unrelated date counts/media caveats are not repeated in every answer.
- Measure routing, retrieval and generation separately. Use both reported phrases, natural variants, negative/injection cases and synthetic chronological collections. Live provider calls and actual-account checks are separately identified; private account content must not be committed or logged.

## Baseline findings

Both exact reported phrases routed to `find`. There was no latest-first retrieval operation. The creative validator only permitted new suggestions for a narrowly triggered outline/shape task. A second verifier could remove useful sources even when they supported a claim, and the UI collapsed missing candidates, unsuccessful generation and verification rejection into the same message. At audit time all 73 readable notes / 133 passages in the one Twin-enabled account were ready; zero pending/failed, 21 unknown original dates. These aggregate checks did not copy note text.

## Implementation

A small strict request planner reuses the existing server-only Responses helper. It can select only a finite task, output form, topical search text, chronological order and requested filters. It has no ownership or scope controls and no tools. Existing explicit filters take precedence; a deterministic fallback remains if planning fails. Normal limits remain four provider calls and a 65-second deadline.

The same hybrid SQL engine now accepts chronological order through a service-only overload; the old signature delegates to relevance ordering for compatibility. Date ordering occurs before candidate limits, with one body passage per source for chronological views. Unknown-date counts concern matching candidates, not the entire collection. One bounded retrieval expansion is permitted before generation when initial coverage is sparse.

Current drafts up to 10,000 characters are read intact rather than requiring isolated fragments. Longer drafts retain bounded passage selection. Creative answer and verification rules separate proposed formats/hooks/structures from factual claims about the author. Sources and source versions remain validated before provider calls, after generation and on opening.

Metadata-only diagnostics distinguish planned task/form/order, fallback/expansion, candidate/evidence counts, generation/verification rejection and final outcome. They contain no note text, query, provider response or source IDs. Results distinguish answered, partial, no matches and needs clarification. Full source excerpts and technical details are collapsible.

## Verification

Final results are recorded below. Earlier exploratory failures are distinguished from passing reruns.

## Recorded results

- New deterministic question/evidence tests pass, including both reported phrases and variants, preserved scope/explicit filters, chronological evidence ordering, whole short-draft input, invited creative proposals, claim support independent of a narrower match list, no-match versus ambiguity states, deterministic dated-record answers, empty-answer handling and constrained citation IDs.
- Live synthetic request planning: **8/8** natural/negative variants passed. Live generation checks: **4/4** passed (sleep dream versus newer career ambition; three specific video proposals from an idea without film directions; useful undated material; no invented dream from unrelated notes). Final bounded evaluation: 17 calls, 10,926 input / 1,007 output tokens over 17.1 seconds total, not a per-question time.
- Full authenticated HTTP evaluation: **9/9 responses answered** (all seven original capabilities plus the exact latest-dream and creative-development questions). The final planner selected the intended tasks, including bring/gather/perspective/continue rather than treating everything as find. Sources were inspected for relevance and proposals reviewed for specific use of the synthetic note. Foreign source 404, client owner override 400, disabled consent 503; temporary accounts deleted.
- Final HTTP run: 34 provider calls across nine questions, 27,180 input / 2,914 output tokens plus 21 query-embedding tokens. Slowest server response 5.145 s in that run. This is a measured sample, not a latency/billing guarantee. Earlier exploratory attempts incurred additional usage and are not silently counted as zero.
- One **explicitly approved real-account question** (“What is the most recent dream I had?”) was run under existing consent. It returned answered, one dated source, a direct response, and zero matching-date limitations. Four provider calls, 2,814 input / 259 output tokens plus one query embedding token, 5.14 s. Only aggregate metadata was retained, not its note/answer contents, source IDs or dates. No actual-account indexing/backfill was triggered. The temporary real-account diagnostic code was removed after this check.
- Connected database suites passed: `twin_chronological.sql` (over 120 matches; newest outside lexical top-96; oldest; date window; unrelated unknown dates; authenticated access denial), existing Twin foundation/capture/security suites, the existing 1,000-note search security suite, and 500-note hybrid performance (943.7 ms). SQL fixtures rolled back. Existing nine-argument service RPC delegates to the new chronological implementation; there is no second retrieval engine.
- Broad exploratory testing exposed additional contract issues: no-output generation was being sent to a verifier which could emit an extra false boolean, and unbounded citation strings could invalidate responses. Empty outputs now bypass unnecessary verification, verification cardinality matches the actual claim count, and response/reference schemas use a closed set of passage IDs. Internal citation identifiers are kept out of user-facing prose. One earlier broad HTTP run had a response-contract failure; the final full run passed all nine cases.
- Metadata-only `private.twin_usage.diagnostics` distinguishes planning fallback, intent/form/order, retrieval expansion, candidate/evidence counts, generation/verification outcome and response status. It contains no raw request, source/answer text or source identifiers. This makes a future no-answer report diagnosable instead of conflating all failures.
- Security-advisor results are unchanged from the audited baseline: intended private-table deny-by-default information and narrow authenticated wrappers, plus the existing Auth password-protection configuration warning. No privilege was granted to authenticated users for ordered retrieval.

The migration is `20261203194002_twin_question_aware_retrieval.sql`. It extends the shared service RPC with a required ordering argument through a compatible overload and adds the private diagnostics field; it does not change original notes or their dates. The `twin` function is deployed. The operator evaluation endpoint has been returned to its disabled-by-default state after testing.

## Android review

No new APK or environment variable is needed. Reload the development app and repeat the two reported questions exactly. The dream answer should identify the latest supported **recorded** dream with its source, not confuse a career ambition or imply the record date is the event date. The video answer should offer concrete approaches tied to the note, without demanding production instructions. Check View sources, direct original-note links and optional Details. A current-draft request must leave writing untouched and remain note-only unless explicitly widened.

Physical Android layout/interaction and subjective usefulness remain for user confirmation. Automated/model checks do not establish usefulness for every possible question. The date fallback cannot prove the most recent event in an unrecorded life history, and semantic-only chronological coverage remains bounded. Unknown relevant dates are acknowledged locally; unrelated undated notes no longer block an answer or generate a collection-wide warning.

## Confirmation and final checks

The user tested the corrected experience on Android and confirmed it works fairly well, approving moving on. This is confirmation of the requested correction flows, not a claim that every voice/network/device combination was physically exercised. Final automated suite: **225 tests; 220 passed, five existing opt-in/live skips, zero failures**. Lint, TypeScript, Deno and Android/iOS Hermes exports passed; the five connected SQL suites passed. The operator evaluation endpoint is closed by default (404), and zero disposable Twin accounts remain. Commit/push is authorized by the established workflow and this user confirmation.
