// Bounded synthetic operator evaluation. No real-account corpus is accepted here.
import { planTwin } from "./twin-plan.ts";
import { answerTwin } from "./twin-ai.ts";
import { evidenceForPlan } from "./twin-result.ts";
import { currentDraftEvidence } from "./twin-draft.ts";
import type { TwinPassage } from "./twin-contract.ts";
export async function evaluateTwinCorrections(key: string, model: string) {
  const usage = { calls: 0, input_tokens: 0, output_tokens: 0, elapsed_ms: 0 };
  const started = Date.now();
  const events: unknown[] = [];
  let lastPhase = "start";
  const measured: typeof fetch = async (url, init) => {
    usage.calls++;
    lastPhase = JSON.parse(String(init?.body)).text?.format?.name ?? "unknown";
    const r = await fetch(url, init);
    const d = await r.clone().json().catch(() => null);
    const output = d?.output?.flatMap((
      x: { content?: { type: string; text?: string }[] },
    ) => x.content ?? []).filter((x: { type: string }) =>
      x.type === "output_text"
    ).map((x: { text?: string }) => x.text ?? "").join("");
    let parsed;
    try {
      parsed = JSON.parse(output ?? "null");
    } catch {}
    events.push({
      phase: lastPhase,
      http: r.status,
      status: d?.status,
      claim_lengths: parsed?.claims?.map((c: { text: string }) =>
        c.text?.length
      ),
      matches: parsed?.matches,
      supported: parsed?.supported,
      relevant: parsed?.relevant,
      plan: lastPhase === "twin_request_plan" ? parsed : undefined,
    });
    usage.input_tokens += d?.usage?.input_tokens ?? 0;
    usage.output_tokens += d?.usage?.output_tokens ?? 0;
    return r;
  };
  const routing = [];
  try {
    for (
      const [query, task, order, form] of [
        ["What is the most recent dream I had?", "find", "newest", "answer"],
        ["Which dream did I record last?", "find", "newest", "answer"],
        ["Show me my earliest dream record.", "find", "oldest", "excerpts"],
        [
          "Give me potential ways I could make this into a video.",
          "shape",
          "relevance",
          "ideas",
        ],
        [
          "How could I turn this thought into a short film?",
          "shape",
          "relevance",
          "ideas",
        ],
        [
          "Suggest a few angles for a video using this thought.",
          "shape",
          "relevance",
          "ideas",
        ],
        ["Find my outline about photography.", "find", "relevance", "excerpts"],
        [
          "What was I considering in this note?",
          "understand",
          "relevance",
          "answer",
        ],
      ] as const
    ) {
      const p = await planTwin(
        {
          query,
          ...task === "shape" || task === "understand"
            ? {
              draft: {
                title: "Collecting",
                content:
                  "Stop collecting ideas indefinitely. Make one small prototype to test what you learned.",
              },
            }
            : {},
        },
        { key, model },
        measured,
      );
      routing.push({
        query,
        expected: { task, order, form },
        actual: p,
        pass: p.task === task && p.order === order &&
          (p.form === form ||
            task === "find" && ["answer", "excerpts"].includes(p.form)),
      });
    }
    const make = (
      id: string,
      text: string,
      date: string | null,
      title: string,
    ): TwinPassage => ({
      id,
      note_id: id,
      field: "content",
      start: 0,
      text,
      date,
      title,
      hash: "synthetic-v1",
      capture_method: "text",
      updated_at: "",
      imported: date === null,
      score: 1,
      complete: true,
    });
    const corpus = [
      make(
        "goal",
        "My dream is to launch a design studio. I am considering a portfolio.",
        "2026-12-02T12:00:00Z",
        "A career ambition",
      ),
      make(
        "newest",
        "I dreamed about a quiet lakeside house with a blue door. I remember listening to rain on the roof.",
        "2026-11-29T08:00:00Z",
        "Lakeside dream",
      ),
      make(
        "old",
        "I had a dream about a mountain observatory.",
        "2020-01-01T08:00:00Z",
        "Old dream",
      ),
    ];
    const query = "What is the most recent dream I had?";
    const plan = await planTwin({ query }, { key, model }, measured);
    const recent = await answerTwin(
      query,
      plan.task,
      evidenceForPlan(corpus, plan),
      { partial: false, matched_notes: 3, reviewed_notes: 3, unknown_dates: 0 },
      { key, model },
      measured,
      plan,
    );
    const draft = {
      title: "Collect less, make something",
      content:
        "I keep saving ideas and collecting tutorials, but I rarely try anything. I want to stop collecting indefinitely and make one small prototype to test what I have learned.",
    };
    const creativeQuery =
      "Give me potential ways I could make this into a video.";
    const creativePlan = await planTwin({ query: creativeQuery, draft }, {
      key,
      model,
    }, measured);
    const original = await currentDraftEvidence(draft, null, creativeQuery);
    const creative = await answerTwin(
      creativeQuery,
      creativePlan.task,
      original.passages,
      { partial: false, reviewed_notes: 0 },
      { key, model },
      measured,
      creativePlan,
    );
    const unknown = await answerTwin(
      query,
      "find",
      [make(
        "undated",
        "I dreamed about a lakeside house with a blue door.",
        null,
        "Undated dream",
      )],
      { partial: true, unknown_dates: 1 },
      { key, model },
      measured,
      { order: "newest", form: "answer" },
    );
    const noEvidence = await answerTwin(
      "What was my most recent dream?",
      "find",
      [make(
        "recipe",
        "Cook lentils and carrots until tender.",
        "2026-12-01T00:00:00Z",
        "Recipe",
      )],
      { partial: false },
      { key, model },
      measured,
      { order: "newest", form: "answer" },
    );
    usage.elapsed_ms = Date.now() - started;
    return {
      routing,
      checks: [{
        name: "latest_sleep_dream_not_newer_ambition",
        pass: recent.claims.length > 0 && recent.passages.some((p) =>
          p.id === "newest"
        ) && !recent.passages.some((p) => p.id === "goal"),
        claims: recent.claims,
        sources: recent.passages.map((p) => p.id),
      }, {
        name: "three_specific_video_proposals_without_film_instructions",
        pass: creative.claims.filter((c) =>
          c.kind === "suggestion"
        ).length >= 3,
        claims: creative.claims,
        sources: creative.passages.map((p) => p.id),
      }, {
        name: "undated_dream_still_useful",
        pass: unknown.passages.length > 0,
        claims: unknown.claims,
        sources: unknown.passages.map((p) => p.id),
      }, {
        name: "no_evidence_no_fabricated_dream",
        pass: noEvidence.insufficient && noEvidence.claims.length === 0,
        claims: noEvidence.claims,
        sources: noEvidence.passages.map((p) => p.id),
      }],
      usage,
    };
  } catch (cause) {
    usage.elapsed_ms = Date.now() - started;
    return {
      error: cause instanceof Error ? cause.message : "failed",
      lastPhase,
      routing,
      events,
      usage,
    };
  }
}
