import type { SupabaseClient } from "npm:@supabase/supabase-js@2.118.0";
import { semanticRpc } from "./semantic-db.ts";
import { retrySemanticWrite } from "./semantic-retry.ts";
import { homeCandidates } from "./home-discovery-candidates.ts";
import { analyzeHomeDiscovery } from "./home-discovery-ai.ts";
import type {
  HomeCandidate,
  HomeKnown,
  HomeNote,
} from "./home-discovery-contract.ts";
import type { SimilarityEdge } from "./semantic-candidates.ts";

export async function processHomeDiscoveryWork(
  admin: SupabaseClient,
  userId: string,
  runToken: string,
  deadline: number,
) {
  const summary = {
    anchors: 0,
    enqueued: 0,
    requests: 0,
    input_tokens: 0,
    output_tokens: 0,
    outcome: "idle",
    failure_detail: null as string | null,
  };
  // Daily reassessment is database-only and does not itself plan paid work.
  await semanticRpc(admin, "reassess_home_discovery", { caller_id: userId });
  if (
    Date.now() > deadline - 60000 ||
    !(await semanticRpc(admin, "home_discovery_budget", { caller_id: userId }))
  ) return summary;
  let job = await semanticRpc(admin, "claim_home_discovery", {
    caller_id: userId,
    run_token: runToken,
  });
  if (!job) {
    for (let i = 0; i < 4 && Date.now() < deadline - 60000; i++) {
      const graph = await semanticRpc(admin, "home_discovery_anchor", {
        caller_id: userId,
      }) as {
        anchor_id: string;
        hash: string;
        bucket: string;
        nodes: HomeNote[];
        edges: SimilarityEdge[];
      } | null;
      if (!graph) break;
      summary.anchors++;
      const origin = graph.nodes.find((n) => n.id === graph.anchor_id);
      if (origin) {
        for (
          const c of homeCandidates(
            origin,
            graph.nodes,
            graph.edges,
            Date.now(),
          )
        ) {
          const id = await semanticRpc(admin, "enqueue_home_discovery", {
            caller_id: userId,
            anchor_id: c.anchor_id,
            strategy: c.strategy,
            source_ids: c.notes.map((n) => n.id),
            fingerprints: Object.fromEntries(
              c.notes.map((n) => [n.id, n.hash]),
            ),
          });
          if (id) summary.enqueued++;
        }
      }
      await semanticRpc(admin, "mark_home_discovery_anchor", {
        caller_id: userId,
        target_id: graph.anchor_id,
        expected_hash: graph.hash,
        bucket: graph.bucket,
      });
      if (summary.enqueued) break;
    }
    if (Date.now() > deadline - 60000) return summary;
    job = await semanticRpc(admin, "claim_home_discovery", {
      caller_id: userId,
      run_token: runToken,
    });
  }
  if (!job) return summary;
  const callId = crypto.randomUUID(), started = Date.now();
  const model = Deno.env.get("OPENAI_HOME_DISCOVERY_MODEL") ??
    Deno.env.get("OPENAI_THEME_MODEL") ??
    Deno.env.get("OPENAI_RELATED_MODEL") ??
    Deno.env.get("OPENAI_CONTEXT_MODEL") ?? "gpt-6-luna";
  try {
    const candidate: HomeCandidate = {
      strategy: job.strategy,
      anchor_id: job.anchor_id,
      notes: job.notes,
    };
    const result = await analyzeHomeDiscovery(
      candidate,
      job.known as HomeKnown[],
      { key: Deno.env.get("OPENAI_API_KEY")!, model },
      (u) => {
        summary.requests++;
        summary.input_tokens += u.input_tokens;
        summary.output_tokens += u.output_tokens;
      },
      fetch,
      job.existing,
    );
    await retrySemanticWrite(() =>
      semanticRpc(admin, "finish_home_discovery", {
        caller_id: userId,
        target_id: job.id,
        claim_token: job.token,
        result,
        diagnostics: {
          ...summary,
          outcome: result.status,
          rejection_checks: result.status === "rejected" ? result.checks : null,
          model,
          elapsed_ms: Date.now() - started,
        },
      })
    );
    summary.outcome = result.status;
  } catch (cause) {
    summary.failure_detail = cause instanceof Error &&
        /^(home_provider:[0-9]{3}:[a-zA-Z0-9_]{1,60}|invalid_home:[a-z_]{1,60}|invalid_result|persistence)$/
          .test(cause.message)
      ? cause.message
      : "unavailable";
    const failure = cause instanceof Error &&
        (cause.message.startsWith("invalid_home:") ||
          cause.message === "invalid_result")
      ? "invalid_output"
      : cause instanceof Error && cause.message === "persistence"
      ? "persistence"
      : "provider";
    await semanticRpc(admin, "fail_home_discovery", {
      caller_id: userId,
      target_id: job.id,
      claim_token: job.token,
      failure,
    }).catch(() => {});
    summary.outcome = failure;
  } finally {
    await retrySemanticWrite(() =>
      semanticRpc(admin, "record_semantic_usage", {
        caller_id: userId,
        call_id: callId,
        kind: "validation",
        model,
        request_count: summary.requests,
        input_tokens: summary.input_tokens,
        output_tokens: summary.output_tokens,
        elapsed_ms: Date.now() - started,
      })
    ).catch(() => {});
  }
  await semanticRpc(admin, "reassess_home_discovery", { caller_id: userId });
  return summary;
}
