# Home discovery evaluation — November 24, 2026

The rubric was created before output tuning in `tests/fixtures/home-discovery-evaluation.json`. It covers different vocabulary, lexical false friends, recent/older links, documented change, hypothetical statements, repeated questions, unrelated notes, unknown imported dates, sensitive/excluded material and source edits/deletions. The UI was subsequently shortened in response to Android feedback; evidence thresholds were not lowered.

## Automated checks

- Node tests cover exact evidence, word boundaries, multiline/Unicode preservation, duplicates, foreign IDs, unknown chronology, independent rejection, short-card truth/length, history equivalence, bounded strategies, strict provider requests, cancellation, failure/empty distinction and repository reads/feedback.
- Hosted security/lifecycle checks verify ownership, private service gates, source CAS, duplicate inputs, consent, exclusion restoration, deletion, paraphrase suppression and different facets with shared sources. Cadence tests preserve an unseen card, retain it at 23 hours after viewing, and permit a sufficiently better candidate after 49 hours.
- Twenty-one existing hosted security/regression suites passed, covering notes, context, titles, collection, attachments/capture, import/Keep, search, sources/related notes, discovery, semantic processing/scopes/groups, reflection and recall. The three new suites passed separately.
- 500-note rollback test: eight distinct bounded investigations across at least four date buckets took **1,132 ms**; selection with 200 mocked verified candidates took **96 ms**. Scheduler Home owners stayed ≤4 and time passing did not recreate model work. **Zero provider calls.** Placeholder vectors mean this is not a retrieval-precision benchmark.
- Lint, TypeScript, Deno function checks and Android JS export were run. **150 tests: 145 passed, 5 environment-gated live integration tests skipped**; hosted SQL checks cover the database ownership/lifecycle paths separately. No automated native UI runner or iOS device was available.

## Baseline comparison

The former selector was `themes.find(theme => theme.note_count >= 2)`. A deterministic fixture with a broad ten-note “Writing” group followed by a specific two-note connection shows the baseline returning the broad first group. The new eligibility gate rejects `topic_only`; group size adds no ranking points. SQL fixtures separately demonstrate that a stronger candidate does not replace an unseen card, then can replace it after the view/cadence limits and meaningful-improvement gate.

This is a mechanical selector comparison, not a blinded model A/B study or evidence of a quantified usefulness improvement.

## Small live observation evaluation

Eight synthetic pairs, using `gpt-6-luna` with two-pass verification. Initial results: two verified, four independently rejected, two empty. Two deliberate diagnostic reruns were made without changing thresholds: the recent/older pair then verified; the different-vocabulary pair remained rejected. Ordinary processing never automatically reruns a completed rejection.

| Case | Observed result | Interpretation |
| --- | --- | --- |
| Different vocabulary: uninterrupted painting time / short sketches | Rejected twice | Useful relation may have been possible; verifier rejected chronology/present-relevance claims. Conservative miss. |
| Confidence in paintings / confidence interval | Empty | Correctly declined a lexical false friend. |
| Wanting essay observations from walks / market-walk examples | Rejected, then verified on diagnostic rerun | Verified wording linked intention with a recorded example without claiming the essay was completed or used the material. Shows output variability. |
| Free-afternoon writing / explicit switch to breakfast sessions | Verified | Directly documented change, exact excerpts; no invented growth narrative. |
| Considering short writing sessions / maybe a free afternoon | Rejected | No hypothetical action presented as accomplished. A cautiously phrased connection could still have been useful. |
| Whether to pitch an essay / which magazine might suit it | Verified | Preserved the two questions and explicitly left their present status unknown. |
| Unknown-date imported drawing thought | Rejected | No invented timeline published; lower recall remains a limitation. |
| Milk reminder / bicycle tyres | Empty | Correctly declined an unrelated pair. |

Those ten bounded analyses used **18 provider requests**, **15,423 input tokens**, **1,910 output tokens**. Initial per-analysis wall time was roughly **0.97–3.92 seconds**, excluding scheduler wait. Three final unique observations were manually audited against their synthetic exact excerpts and appeared supported; this is a small qualitative judgment, not a statistical accuracy claim. Sensitivity/exclusion and edited/deleted cases were exercised without paid model processing.

Nine earlier synthetic attempts were rejected by OpenAI with `credit_balance_exhausted`; provider-reported tokens were zero. After the user restored credits, live calls succeeded. Failure did not block existing note operations.

## Short personal card review

The user confirmed the original connection, excerpts, links and controls worked and felt useful, but the card was too large and analytical. The revised card has a fixed height and one independently verified personal line, ≤100 characters/18 words. The explanation and uncertainty stay in the evidence view; the short line must retain any essential qualification itself.

Four additional synthetic short-card cases were evaluated: a repeated essay question and hypothetical writing options verified; a lexical false friend returned empty; a documented-change proposal was conservatively rejected. Accepted examples included:

- “You raised pitching the photography essay and wondered which magazine might suit it.”
- “You considered short writing sessions and a free afternoon as different ways to make time to write.”

The latter preserves consideration rather than claiming action. The four short-card analyses used **7 requests**, **6,903 input tokens**, **747 output tokens**, taking **1.22–4.16 seconds** each. The synthetic accounts were removed afterward. The committed JSON fixture records both live phases. A wording-only refresh also has a regression test proving that it preserves the already-verified observation and evidence rather than regenerating an interpretation. This additional gate can suppress otherwise useful observations; the implementation prioritizes faithful wording over filling Home.

## Limits and follow-up evidence

- Some plausible positives were rejected; repeated runs can differ. No threshold was relaxed to make output appear plentiful.
- The second call is a separate verification pass using the same efficient model, not formal proof or an independent human reviewer. Source checks prove excerpt membership/freshness, not complete semantic truth.
- Exact evidence has a 400-character limit; long qualified passages may be conservatively rejected. Existing English sensitivity guards and small neighbour windows can miss eligible connections.
- Novelty history is bounded at 20 observations; publication freshness checks at 24 candidates. Larger-history paraphrase detection and heavy stale pools remain imperfect.
- Unindexed or non-consented historical notes remain unprocessed. No live 500-note generative run, exhaustive embedding-quality study, iOS device test or real multi-day retention study was performed.
- One real observation was initially prepared for user review, not twenty. No private source text is committed here. Its positive control/usefulness feedback is subjective; short-card refinement still needs the final Android confirmation before commit/push.

## Connected collection and operational usage

At 20:04 UTC, six bounded candidate sets involving fourteen already-consented indexed notes had been investigated; one current short-card discovery qualified. This stayed below the twenty-candidate ceiling. Only the selected observation was offered for user review; neither its source text nor its generated personal wording is committed here.

Connected-collection semantic-worker usage during this task was **18 attempted requests**, **17,129 input tokens**, **1,651 output tokens** (including four earlier credit-rejected attempts). One-time guarded billing-recovery and requested-format QA retries were operator actions; the normal four-attempt/hour limit remains unchanged. Across the two synthetic live phases plus connected-collection work and the nine earlier synthetic credit failures, observed totals were **52 attempted requests**, **39,455 input tokens**, **4,308 output tokens**. No new paid embedding request or 500-note generative batch was needed. These are observed counts at the checkpoint, not a bound on future eligible background work.

All synthetic live accounts were cleaned up, and every development gate was disabled. Security advisor changes were limited to the three intentionally closed private tables; existing warning categories were unchanged. New Home foreign keys have covering indexes.

A historical candidate-window defect was corrected during review: a supported two-note subset may omit an unused retrieval anchor. Recent/new-evidence strategies still require their originating note. Both the model verifier and all ownership/version/evidence checks remain mandatory; the change does not lower the grounding threshold. SQL and unit checks cover pruning unused sources and retaining a valid evidence anchor.
