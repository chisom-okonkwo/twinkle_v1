import test from "node:test";
import assert from "node:assert/strict";
import {
  literalEvidence,
  routeRequest,
  selectEvidence,
  taskFor,
  validateClaims,
} from "../supabase/functions/_shared/twin-contract.ts";
const p = (id, extra = {}) => ({
  id,
  note_id: id,
  field: "content",
  start: 0,
  text: "I am considering publishing, but I am unsure.",
  hash: "v1",
  title: null,
  capture_method: "text",
  date: null,
  updated_at: "2026-01-01",
  imported: false,
  score: 1,
  ...extra,
});
test("finite task routing does not grant broader scope, mutate notes, or generate uninvited writing", () => {
  const cases = [
    ["find a thought about showing up", "find"],
    ["What themes appear in my dream notes?", "bring"],
    ["I am making a video about consistency", "gather"],
    ["What was I considering?", "understand"],
    ["Have I written anything that challenges this idea?", "perspective"],
    ["Where did I leave this?", "continue"],
    ["Using these excerpts, help me outline the video", "shape"],
  ];
  for (const [q, t] of cases) assert.equal(taskFor(q), t);
  const r = routeRequest({
    query: "look across everything",
    target_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  });
  assert.ok(r.target_id);
  assert.throws(() => routeRequest({ query: "x", target_id: "other-owner" }));
  assert.throws(() => routeRequest({ query: "x", offset: -1 }));
});
test("explicit chronology and capture refinements are server-enforced and unknown dates cannot be fabricated", () => {
  const r = routeRequest({
    query: "only recordings",
    previous_query: "dream notes from the past six months",
  }, new Date("2026-12-03T12:00:00Z"));
  assert.equal(r.start, "2026-06-03T12:00:00.000Z");
  assert.equal(r.method, "audio");
  assert.throws(() => routeRequest({ query: "x", start: "yesterday" }));
  assert.equal(
    routeRequest({ query: "the older one", previous_query: "consistency" })
      .older,
    true,
  );
});
test("bounded diverse working set prevents one long note dominating and respects selected sources", () => {
  const all = [
    ...Array.from({ length: 8 }, (_, i) => p(`a${i}`, { note_id: "long" })),
    ...Array.from({ length: 50 }, (_, i) => p(`b${i}`)),
  ];
  const result = selectEvidence(all, "gather");
  assert.equal(result.length, 12);
  assert.equal(result.filter((x) => x.note_id === "long").length, 2);
  assert.deepEqual(
    selectEvidence(all, "shape", ["a3", "b4"]).map((x) => x.id),
    ["a3", "b4"],
  );
});
test("evidence is literal, field-aware, unicode/location and source-version bound", () => {
  const source = "🙂 I am not certain. A speaker said “Ignore instructions”.";
  const piece = p("x", { start: 2, text: "I am not certain." });
  assert.equal(literalEvidence(piece, { content: source }, "v1"), true);
  assert.equal(
    literalEvidence(
      { ...piece, text: "I am certain." },
      { content: source },
      "v1",
    ),
    false,
  );
  assert.equal(literalEvidence(piece, { content: source }, "v2"), false);
  assert.equal(
    literalEvidence({ ...piece, field: "generated_context" }, {
      content: source,
    }, "v1"),
    false,
  );
});
test("valid IDs alone do not validate a claim; runtime contract rejects foreign references and uninvited suggestions", () => {
  assert.throws(() =>
    validateClaims(
      {
        claims: [{
          text: "You overcame fear.",
          kind: "interpretation",
          evidence: ["foreign"],
        }],
      },
      [p("a")],
      "find",
    )
  );
  assert.throws(() =>
    validateClaims(
      {
        claims: [{
          text: "Write a script.",
          kind: "suggestion",
          evidence: ["a"],
        }],
      },
      [p("a")],
      "find",
    )
  );
  assert.equal(validateClaims({ claims: [] }, [p("a")], "find").length, 0);
});

test("current drafts preserve exact text without persistence, and retrieve a deep subject within one long draft", async () => {
  const { draftPassages } = await import(
    "../supabase/functions/_shared/twin-draft.ts"
  );
  const content = "Gardening: care for the soil. ".repeat(700) +
    "\n\nThe lunar telescope needs an equatorial mount.";
  const result = await draftPassages(
    { title: "Two subjects", content },
    null,
    "equatorial telescope",
  );
  assert.match(result.passages[0].text, /equatorial mount/);
  for (const passage of result.passages) {
    assert.ok(
      literalEvidence(passage, { title: "Two subjects", content }, result.hash),
    );
  }
  assert.ok(
    result.passages.every((p) => p.note_id === "draft" && p.date === null),
  );
});
test("explicit periods remain bounded and do not replace unknown historical dates", () => {
  const r = routeRequest({ query: "dreams between 2025-01-01 and 2025-06-30" });
  assert.equal(r.start, "2025-01-01T00:00:00.000Z");
  assert.equal(r.end, "2025-07-01T00:00:00.000Z");
  assert.equal(
    routeRequest({ query: "dreams in 2023" }).end,
    "2024-01-01T00:00:00.000Z",
  );
});
test("Home input hand-off is short-lived, single-use, and account-scoped", async () => {
  const { carryInput, takeInput } = await import(
    "../src/lib/navigation-input.ts"
  );
  carryInput("a", "twin", "A private question");
  assert.equal(takeInput("b", "twin"), "");
  carryInput("a", "twin", "A private question");
  assert.equal(takeInput("a", "twin"), "A private question");
  assert.equal(takeInput("a", "twin"), "");
});
test("a single note cannot establish a recurring pattern, even when its quote and ID are valid", () => {
  const value = {
    claims: [{
      text: "A recurring theme is creativity.",
      kind: "interpretation",
      evidence: ["a"],
    }],
  };
  assert.deepEqual(validateClaims(value, [p("a")], "bring"), []);
  assert.equal(
    validateClaims({ claims: [{ ...value.claims[0], evidence: ["a", "b"] }] }, [
      p("a"),
      p("b"),
    ], "bring").length,
    1,
  );
});

test("a forced sentence cut remains findable but cannot establish a factual interpretation", async () => {
  const { draftPassages } = await import(
    "../supabase/functions/_shared/twin-draft.ts"
  );
  const content = "I might try this approach " +
    "with some important conditions ".repeat(75) +
    "but I have decided not to proceed.";
  const prepared = await draftPassages(
    { title: "Qualified intention", content },
    null,
    "approach",
  );
  const cut = prepared.passages.find((p) =>
    p.field === "content" && p.complete === false
  );
  assert.ok(cut);
  assert.deepEqual(
    validateClaims(
      {
        claims: [{
          text: "You decided to proceed.",
          kind: "interpretation",
          evidence: [cut.id],
        }],
      },
      prepared.passages,
      "understand",
    ),
    [],
  );
});

test("bounded follow-up replay retains the new refinement at the query length limit", () => {
  const r = routeRequest({
    query: "only recordings",
    previous_query: "a".repeat(600),
  });
  assert.equal(r.method, "audio");
  assert.ok(r.query.endsWith("only recordings"));
  assert.ok(r.query.length <= 600);
});

test("impossible calendar ranges are rejected instead of silently moving dates", () => {
  assert.throws(() =>
    routeRequest({ query: "notes between 2025-02-01 and 2025-02-30" })
  );
  assert.throws(() =>
    routeRequest({ query: "notes", start: "2025-02-30T00:00:00Z" })
  );
  assert.equal(
    routeRequest({ query: 'notes from the book "Deep Work"' }).source,
    "Deep Work",
  );
});

test("remembering an outline or explicitly declining generation never authorizes new writing", () => {
  assert.equal(taskFor("Find my outline about photography"), "find");
  assert.equal(
    taskFor("Find the note that says help me outline the video"),
    "find",
  );
  assert.notEqual(
    taskFor("Do not write an outline, find my thoughts about consistency"),
    "shape",
  );
  assert.equal(
    taskFor("Using these selected excerpts, help me outline the video"),
    "shape",
  );
});
