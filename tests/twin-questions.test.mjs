import test from "node:test";
import assert from "node:assert/strict";
import {
  fallbackPlan,
  planTwin,
  validatePlan,
} from "../supabase/functions/_shared/twin-plan.ts";
import { answerTwin } from "../supabase/functions/_shared/twin-ai.ts";
import { currentDraftEvidence } from "../supabase/functions/_shared/twin-draft.ts";
import {
  evidenceForPlan,
  responseState,
} from "../supabase/functions/_shared/twin-result.ts";
const p = (id, extra = {}) => ({
  id,
  note_id: id,
  field: "content",
  text:
    "Stop collecting ideas indefinitely. Make a small thing to test what you learned.",
  start: 0,
  hash: "v",
  date: null,
  title: "Collecting",
  updated_at: "",
  capture_method: "text",
  imported: false,
  complete: true,
  score: 1,
  ...extra,
});
const modelResponse = (value) =>
  Response.json({
    status: "completed",
    output: [{
      content: [{ type: "output_text", text: JSON.stringify(value) }],
    }],
  });
test("reported questions and natural variants have useful fallback operations", () => {
  for (
    const query of [
      "What is the most recent dream I had?",
      "Show my latest dream",
      "What was my last dream?",
    ]
  ) assert.equal(fallbackPlan({ query }).order, "newest");
  for (
    const query of [
      "Give me potential ways I could make this into a video.",
      "How can I turn this into a video?",
      "Suggest some video ideas from this thought",
    ]
  ) assert.equal(fallbackPlan({ query }).task, "shape");
  assert.notEqual(
    fallbackPlan({ query: "Find my outline about photography" }).task,
    "shape",
  );
});
test("structured plan accepts varied creative requests without owning scope or changing explicit filters", async () => {
  const input = {
    query: "Give me potential ways I could make this into a video.",
    target_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    start: "2025-01-01T00:00:00Z",
    method: "audio",
  };
  const result = await planTwin(
    input,
    { key: "test", model: "gpt-6-luna" },
    async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.store, false);
      assert.equal("tools" in body, false);
      return modelResponse({
        task: "shape",
        search_query: "creative practice",
        order: "relevance",
        form: "ideas",
        start: null,
        end: null,
        method: null,
        source: null,
      });
    },
  );
  assert.equal(result.task, "shape");
  assert.equal(result.form, "ideas");
  assert.equal(result.start, input.start);
  assert.equal(result.method, "audio");
  assert.equal("target_id" in result, false);
  assert.throws(() =>
    validatePlan({ ...result, order: "random" }, { query: "x" })
  );
});
test("chronological evidence favors reliable dates over higher semantic scores, and unknown dates do not crowd out dated notes", () => {
  const passages = [
    p("old", { date: "2020-01-01", score: 1 }),
    p("new", { date: "2026-11-01", score: 0.4 }),
    p("unknown", { score: 2 }),
    p("new-title", {
      note_id: "new",
      field: "title",
      date: "2026-11-01",
      score: 3,
    }),
  ];
  const result = evidenceForPlan(passages, { order: "newest", task: "find" });
  assert.equal(result[0].id, "new");
  assert.equal(result.at(-1).id, "unknown");
  assert.equal(result.filter((p) => p.note_id === "new").length, 1);
});
test("short current notes are provided intact, including a qualification beyond an old passage boundary", async () => {
  const content = "I have collected ideas. ".repeat(80) +
    "I want to try one small prototype, not launch a business.";
  const result = await currentDraftEvidence(
    { title: "Prototype", content },
    null,
    "make this into a video",
  );
  assert.equal(result.passages[0].text, content);
  assert.equal(result.passages[0].complete, true);
  assert.equal(result.passages[0].date, null);
});
test("invited creative proposals are retained without demanding production instructions in the source", async () => {
  let calls = 0;
  const proposal = {
    text:
      "Try a split-screen experiment: an endless stack of saved ideas on one side, one tiny finished prototype on the other. Open with “What if collecting is delaying the test?” Use the contrast to explore your thought.",
    kind: "suggestion",
    evidence: ["a"],
  };
  const result = await answerTwin(
    "Give me potential ways I could make this into a video.",
    "shape",
    [p("a")],
    {},
    { key: "k", model: "m" },
    async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.match(body.instructions, /need NOT|does NOT|do not demand/i);
      return ++calls === 1
        ? modelResponse({ claims: [proposal], matches: ["a"] })
        : modelResponse({ supported: [true], relevant: ["a"] });
    },
    { order: "relevance", form: "ideas" },
  );
  assert.equal(result.claims.length, 1);
  assert.equal(result.claims[0].kind, "suggestion");
});
test("useful factual support is not removed merely because the verifier returns a narrower match list", async () => {
  let calls = 0;
  const result = await answerTwin(
    "What did I leave undecided?",
    "understand",
    [p("a", { text: "I have not decided whether to collaborate." })],
    {},
    { key: "k", model: "m" },
    async () =>
      ++calls === 1
        ? modelResponse({
          claims: [{
            text: "You had not decided whether to collaborate.",
            kind: "interpretation",
            evidence: ["a"],
          }],
          matches: ["a"],
        })
        : modelResponse({ supported: [true], relevant: [] }),
  );
  assert.equal(result.claims.length, 1);
  assert.equal(result.passages.length, 1);
});
test("answer, missing matches and ambiguity have distinct states; unrelated unknown dates do not suppress an answer", () => {
  const plan = { order: "newest" };
  assert.equal(
    responseState(
      { claims: ["x"], passages: [p("a", { date: "2026-01-01" })] },
      1,
      plan,
      0,
    ).status,
    "answered",
  );
  assert.equal(
    responseState({ claims: [], passages: [p("a")] }, 1, plan, 0).status,
    "partial",
  );
  assert.equal(
    responseState({ claims: [], passages: [] }, 0, plan, 0).status,
    "no_matches",
  );
  assert.equal(
    responseState({ claims: [], passages: [] }, 4, plan, 0).status,
    "needs_clarification",
  );
});

test("a verified dated match yields a direct recorded-note answer even if model wording is removed", () => {
  const result = responseState(
    {
      claims: [],
      passages: [
        p("new", {
          title: "Lakeside dream",
          date: "2026-11-29T08:00:00Z",
          text: "I dreamed about a quiet lakeside house.",
        }),
      ],
    },
    3,
    { order: "newest" },
    0,
  );
  assert.equal(result.status, "answered");
  assert.match(result.message, /November 29, 2026/);
  assert.match(result.message, /quiet lakeside house/);
  assert.doesNotMatch(result.message, /you dreamed.*November/i);
});
test("empty generations do not invoke a verifier with no claims or matches to check", async () => {
  let calls = 0;
  const result = await answerTwin("Did I go to Japan?", "find", [p("a")], {}, {
    key: "k",
    model: "m",
  }, async () => {
    calls++;
    return modelResponse({ claims: [], matches: [] });
  });
  assert.equal(result.insufficient, true);
  assert.equal(calls, 1);
});

test("model citations are constrained to passage IDs and internal citation strings do not enter the displayed prose", async () => {
  let calls = 0;
  const result = await answerTwin(
    "Suggest an outline.",
    "shape",
    [p("passage", { note_id: "note" })],
    {},
    { key: "k", model: "m" },
    async (_url, init) => {
      const schema = JSON.parse(init.body).text.format.schema;
      calls++;
      if (calls === 1) {
        assert.deepEqual(schema.properties.matches.items.enum, ["passage"]);
        assert.deepEqual(
          schema.properties.claims.items.properties.evidence.items.enum,
          ["passage"],
        );
        return modelResponse({
          claims: [{
            text: "Propose a small prototype experiment. [passage]",
            kind: "suggestion",
            evidence: ["passage"],
          }],
          matches: ["passage"],
        });
      }
      assert.equal(schema.properties.supported.minItems, 1);
      assert.equal(schema.properties.supported.maxItems, 1);
      return modelResponse({ supported: [true], relevant: ["passage"] });
    },
  );
  assert.equal(result.claims[0].text, "Propose a small prototype experiment.");
  assert.deepEqual(result.claims[0].evidence, ["passage"]);
});
