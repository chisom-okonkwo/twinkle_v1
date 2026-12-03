import { fallbackPlan, planTwin } from "../_shared/twin-plan.ts";
import { evidenceForPlan, responseState } from "../_shared/twin-result.ts";
import { semanticAdmin, semanticRpc } from "../_shared/semantic-db.ts";
import { embedNotes } from "../_shared/semantic-embeddings.ts";
import { answerTwin } from "../_shared/twin-ai.ts";
import {
  routeRequest,
  TWIN_LIMITS,
  type TwinPassage,
  type TwinRequest,
} from "../_shared/twin-contract.ts";
import { currentDraftEvidence as draftPassages } from "../_shared/twin-draft.ts";
import { runTwinIndex } from "../_shared/twin-index.ts";
declare const EdgeRuntime: { waitUntil: (work: Promise<unknown>) => void };
const admin = semanticAdmin();
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Cache-Control": "no-store",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") {
    return new Response(null, { status: 405, headers: cors });
  }
  const started = Date.now();
  let owner: string | undefined,
    id: string | undefined,
    errorCode: string | undefined;
  let claimed = false;
  const metrics = {
    embedding_tokens: 0,
    input_tokens: 0,
    output_tokens: 0,
    calls: 0,
    elapsed_ms: 0,
    diagnostics: {} as Record<string, string | number | boolean>,
  };
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: cors });
  try {
    const bearer = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)
      ?.[1];
    if (!bearer) return json({ error: "Sign in to use Twin." }, 401);
    const { data: auth, error } = await admin.auth.getUser(bearer);
    if (error || !auth.user) {
      return json({ error: "Sign in to use Twin." }, 401);
    }
    owner = auth.user.id;
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > 410000) {
      return json({ error: "This request is too large." }, 413);
    }
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("invalid_request");
    }
    if (
      Object.keys(body).some((k) =>
        ![
          "query",
          "target_id",
          "start",
          "end",
          "method",
          "source",
          "offset",
          "selected",
          "exclude",
          "previous_query",
          "draft",
          "anchor_draft",
          "anchor_id",
          "request_id",
        ].includes(k)
      )
    ) throw new Error("invalid_request");
    const input = body as TwinRequest;
    let route = routeRequest(input);
    if (input.draft && !route.target_id && body.target_id !== undefined) {
      throw new Error("invalid_request");
    }
    id = typeof body.request_id === "string" &&
        /^[0-9a-f-]{36}$/i.test(body.request_id)
      ? body.request_id
      : crypto.randomUUID();
    if (
      !await semanticRpc(admin, "claim_twin_request", {
        caller_id: owner,
        request_id: id,
      })
    ) {
      return json({
        error:
          "This request has already started. Submit again if you need a new result.",
      }, 409);
    }
    claimed = true;
    // A client-supplied draft never authorizes access to its claimed saved note.
    if (route.target_id || input.anchor_id) {
      const owned = await admin.from("notes").select("id").eq(
        "id",
        (route.target_id ?? input.anchor_id)!,
      ).eq("user_id", owner).maybeSingle();
      if (owned.error || !owned.data) throw new Error("inaccessible_source");
    }
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) throw new Error("configuration");
    const deadline = AbortSignal.timeout(TWIN_LIMITS.timeoutMs);
    let providerEvidence: TwinPassage[] = [];
    const observedFetch: typeof fetch = async (url, init) => {
      if (
        !await semanticRpc(admin, "twin_validate", {
          caller_id: owner,
          references_json: providerEvidence.filter((p) =>
            !p.id.startsWith("d_")
          ),
        })
      ) throw new Error("source_changed");
      if (metrics.calls >= TWIN_LIMITS.calls) throw new Error("request_limit");
      metrics.calls++;
      try {
        const phase = JSON.parse(String(init?.body)).text?.format?.name;
        metrics.diagnostics.phase =
          ["twin_request_plan", "twin_answer", "twin_grounding"].includes(phase)
            ? phase
            : "query_embedding";
      } catch {
        metrics.diagnostics.phase = "query_embedding";
      }
      const r = await fetch(url, {
        ...init,
        signal: AbortSignal.any([
          deadline,
          req.signal,
          ...(init?.signal ? [init.signal] : []),
        ]),
      });
      const j = await r.clone().json().catch(() => null);
      metrics.input_tokens += j?.usage?.input_tokens ?? 0;
      metrics.output_tokens += j?.usage?.output_tokens ?? 0;
      return r;
    };
    let plan = fallbackPlan(input);
    try {
      plan = await planTwin(input, {
        key,
        model: Deno.env.get("OPENAI_TWIN_MODEL") ?? "gpt-6-luna",
      }, observedFetch);
    } catch {
      metrics.diagnostics.planner_fallback = true;
    }
    route = {
      ...route,
      task: plan.task,
      start: plan.start,
      end: plan.end,
      method: plan.method,
      source: plan.source,
    };
    metrics.diagnostics.task = plan.task;
    metrics.diagnostics.form = plan.form;
    metrics.diagnostics.order = plan.order;
    let result: {
      passages: TwinPassage[];
      eligible_notes: number;
      matched_notes: number;
      pending_passages: number;
      unknown_dates: number;
      has_more: boolean;
      unprepared_notes?: number;
    };
    let draftHash: string | undefined;
    if (input.draft) {
      const prepared = await draftPassages(
        input.draft,
        route.target_id,
        route.query,
      );
      draftHash = prepared.hash;
      result = {
        passages: route.start || route.end
          ? []
          : prepared.passages.slice(0, 24),
        eligible_notes: prepared.passages.length ? 1 : 0,
        matched_notes: prepared.passages.length ? 1 : 0,
        pending_passages: 0,
        unknown_dates: 1,
        has_more: prepared.passages.length > 24,
      };
    } else {
      const retrievalQuery = input.anchor_draft
        ? `${plan.search_query.slice(0, 200)} ${
          input.anchor_draft.title?.slice(0, 100)
        } ${input.anchor_draft.content?.slice(0, 250)}`.slice(0, 600)
        : plan.search_query;
      let vector: string | null = null;
      try {
        const embedded = await embedNotes(
          [{
            id: "query",
            token: "query",
            hash: "query",
            input: retrievalQuery,
          }],
          key,
          observedFetch,
        );
        metrics.embedding_tokens = embedded.tokens;
        vector = JSON.stringify(embedded.vectors[0].embedding);
      } catch {
        /* Current keyword passages remain usable while semantic processing/provider catches up. */
      }
      result = await semanticRpc(admin, "twin_retrieve", {
        caller_id: owner,
        query_text: retrievalQuery,
        query_vector: vector,
        target_id: route.target_id,
        range_start: route.start,
        range_end: route.end,
        method: route.method,
        source_name: route.source,
        page_offset: route.offset,
        selection_order: plan.order,
      });
      const alternate = fallbackPlan(input).search_query;
      if (
        result.passages.length < 3 && !input.selected?.length &&
        alternate.toLowerCase() !== retrievalQuery.toLowerCase()
      ) {
        const expanded = await semanticRpc(admin, "twin_retrieve", {
          caller_id: owner,
          query_text: alternate,
          query_vector: vector,
          target_id: route.target_id,
          range_start: route.start,
          range_end: route.end,
          method: route.method,
          source_name: route.source,
          page_offset: route.offset,
          selection_order: plan.order,
        });
        const seen = new Set(result.passages.map((p) => p.id));
        result.passages = [
          ...result.passages,
          ...expanded.passages.filter((p: TwinPassage) => !seen.has(p.id)),
        ].slice(0, 24);
        result.matched_notes = Math.max(
          result.matched_notes,
          expanded.matched_notes,
          new Set(result.passages.map((p) => p.note_id)).size,
        );
        result.has_more = result.has_more || expanded.has_more;
        metrics.diagnostics.retrieval_expanded = true;
      }
      if (input.selected?.length) {
        if (route.start || route.end || route.method || route.source) {
          throw new Error("invalid_request");
        }
        const selected = await semanticRpc(admin, "twin_selected", {
          caller_id: owner,
          passage_ids: input.selected,
        });
        if (
          selected.length !== input.selected.length ||
          route.target_id &&
            selected.some((p: TwinPassage) => p.note_id !== route.target_id)
        ) {
          throw new Error("source_changed");
        }
        result.passages = [
          ...selected,
          ...result.passages.filter((p: TwinPassage) =>
            !selected.some((s: TwinPassage) => s.id === p.id)
          ),
        ];
      }
      if (route.task === "continue" && !route.source) {
        const origins = [
          ...new Set([
            ...(input.anchor_id ? [input.anchor_id] : []),
            ...result.passages.map((p) => p.note_id),
          ]),
        ].slice(0, 8);
        const linked = await semanticRpc(admin, "twin_linked_reflections", {
          caller_id: owner,
          origin_ids: origins,
          range_start: route.start,
          range_end: route.end,
          method: route.method,
        }) as TwinPassage[];
        result.passages = [
          ...linked,
          ...result.passages.filter((p) => !linked.some((l) => l.id === p.id)),
        ];
      }
      if (input.anchor_draft) {
        const anchor = await draftPassages(
          input.anchor_draft,
          input.anchor_id ?? null,
          route.query,
        );
        draftHash = anchor.hash;
        if (!route.start && !route.end) {
          result.passages = [
            ...anchor.passages.slice(0, 2),
            ...result.passages,
          ];
        }
      }
      EdgeRuntime.waitUntil(runTwinIndex(admin, owner).catch(() => {}));
    }
    if (input.exclude?.length) {
      result.passages = result.passages.filter((p) =>
        !input.exclude!.includes(p.id)
      );
    }
    const evidence = evidenceForPlan(
      result.passages,
      plan,
      Boolean(input.draft || route.target_id),
    );
    const coverage = {
      eligible_notes: result.eligible_notes,
      matched_notes: result.matched_notes,
      reviewed_notes: new Set(
        evidence.filter((p) => !p.id.startsWith("d_")).map((p) => p.note_id),
      ).size,
      pending_passages: result.pending_passages,
      unknown_dates: result.unknown_dates,
      partial: result.has_more || result.pending_passages > 0 ||
        (result.unprepared_notes ?? 0) > 0 || new Set(evidence.map((p) =>
            p.note_id
          )).size < result.matched_notes,
      has_more: result.has_more,
      next_offset: result.has_more ? route.offset + 24 : null,
    };
    metrics.diagnostics.candidate_notes = result.matched_notes;
    metrics.diagnostics.evidence_notes = coverage.reviewed_notes;
    providerEvidence = evidence;
    const answer = evidence.length
      ? await answerTwin(
        route.query,
        route.task,
        evidence,
        coverage,
        {
          key,
          model: Deno.env.get("OPENAI_TWIN_MODEL") ?? "gpt-6-luna",
        },
        observedFetch,
        plan,
      )
      : {
        claims: [],
        passages: [],
        insufficient: true,
        undated_relevant_notes: 0,
        diagnostics: {
          rejection_stage: "retrieval",
          proposed_claims: 0,
          validated_claims: 0,
          verified_claims: 0,
          proposed_sources: 0,
          accepted_sources: 0,
        },
      };
    metrics.diagnostics = {
      ...metrics.diagnostics,
      ...answer.diagnostics,
      candidate_notes: result.matched_notes,
      evidence_notes: coverage.reviewed_notes,
    };
    const outcome = responseState(
      answer,
      result.matched_notes,
      plan,
      result.pending_passages,
    );
    metrics.diagnostics.outcome = outcome.status;
    if (
      !input.draft &&
      !(await semanticRpc(admin, "twin_validate", {
        caller_id: owner,
        references_json: evidence.filter((p) => !p.id.startsWith("d_")),
      }))
    ) throw new Error("source_changed");
    // Consent can change during generation, including when using an ephemeral draft.
    const allowed = await admin.from("twin_preferences").select("enabled").eq(
      "user_id",
      owner,
    ).single();
    const context = await admin.from("context_preferences").select("enabled")
      .eq("user_id", owner).single();
    if (!allowed.data?.enabled || !context.data?.enabled) {
      throw new Error("TWIN_DISABLED");
    }
    return json({
      request: input.query,
      effective_scope: input.draft
        ? "Current draft · not saved by Twin"
        : input.anchor_draft
        ? "Across your notes · current draft included"
        : route.target_id
        ? "This saved note only"
        : "Across your notes",
      filters: {
        start: route.start,
        end: route.end,
        method: route.method,
        source: route.source,
      },
      task: route.task,
      claims: answer.claims,
      passages: answer.passages,
      ...outcome,
      operation: { order: plan.order, form: plan.form },
      coverage,
      draft_hash: draftHash ?? null,
      limitations:
        plan.order !== "relevance" && answer.undated_relevant_notes > 0
          ? [
            "Some matching candidates have unknown original dates, so chronology covers the dated records I found.",
          ]
          : [],
      elapsed_ms: Date.now() - started,
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unavailable";
    errorCode = [
        "TWIN_DISABLED",
        "TWIN_BUDGET",
        "source_changed",
        "inaccessible_source",
        "invalid_request",
        "invalid_draft",
      ].includes(message)
      ? message
      : message === "persistence"
      ? (cause as { code?: string }).code === "P0001"
        ? "settings_or_budget"
        : "persistence"
      : "provider";
    const userMessage = errorCode === "source_changed"
      ? "A source changed or was removed. Ask again for current evidence."
      : errorCode === "inaccessible_source"
      ? "This note is no longer available."
      : errorCode === "TWIN_DISABLED"
      ? "Enable AI context and Twin to ask about your notes."
      : errorCode === "TWIN_BUDGET" || errorCode === "settings_or_budget"
      ? "Twin is disabled or its hourly limit has been reached. Check settings or try later."
      : errorCode === "invalid_request" || errorCode === "invalid_draft"
      ? "Check the question and scope, then try again."
      : "Twin could not finish this time. Your notes are safe; please try again.";
    return json(
      { error: userMessage, code: errorCode },
      errorCode === "invalid_request"
        ? 400
        : errorCode === "inaccessible_source"
        ? 404
        : 503,
    );
  } finally {
    if (owner && id && claimed) {
      metrics.elapsed_ms = Date.now() - started;
      await semanticRpc(admin, "finish_twin_request", {
        caller_id: owner,
        request_id: id,
        metrics: { ...metrics, error: errorCode ?? null },
      }).catch(() => {});
    }
  }
});
