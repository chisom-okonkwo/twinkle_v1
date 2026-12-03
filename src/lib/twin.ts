import { randomUUID } from "expo-crypto";
import { getSupabase } from "./supabase";
import { withDeadline } from "./capture-network";
import type { Json } from "./database.types";
import type {
  TwinClaim,
  TwinPassage,
  TwinRequest,
  TwinTask,
} from "../../supabase/functions/_shared/twin-contract";
export type { TwinPassage };
export type TwinStatus = {
  ai_enabled: boolean;
  enabled: boolean;
  history_enabled: boolean;
  readable_notes: number;
  prepared_notes: number;
  pending_passages: number;
  failed_passages: number;
};
export type TwinResult = {
  request: string;
  effective_scope: string;
  task: TwinTask;
  claims: TwinClaim[];
  passages: TwinPassage[];
  insufficient: boolean;
  status?: "answered" | "partial" | "no_matches" | "needs_clarification";
  message?: string | null;
  operation?: {
    order: "relevance" | "newest" | "oldest";
    form: "answer" | "excerpts" | "ideas" | "outline";
  };
  limitations?: string[];
  draft_hash: string | null;
  filters: {
    start: string | null;
    end: string | null;
    method: string | null;
    source: string | null;
  };
  coverage: {
    eligible_notes: number;
    matched_notes: number;
    reviewed_notes: number;
    pending_passages: number;
    unknown_dates: number;
    partial: boolean;
    has_more: boolean;
    next_offset: number | null;
  };
  elapsed_ms: number;
};
export async function twinStatus(signal?: AbortSignal) {
  const { data, error } = await withDeadline(
    async (s) => await getSupabase().rpc("twin_status").abortSignal(s),
    10000,
    signal,
  );
  if (error) throw error;
  return data as unknown as TwinStatus;
}
export async function setTwinConsent(enabled: boolean, history: boolean) {
  const { error } = await getSupabase().rpc("set_twin_consent", {
    allow_twin: enabled,
    include_history: history,
  });
  if (error) {
    throw new Error(
      "Twin settings could not be saved. Enable AI context first, then try again.",
    );
  }
}
export async function askTwin(
  request: TwinRequest,
  signal?: AbortSignal,
): Promise<TwinResult> {
  const { data, error } = await withDeadline(
    (s) =>
      getSupabase().functions.invoke("twin", {
        body: { ...request, request_id: randomUUID() },
        signal: s,
      }),
    70000,
    signal,
  );
  if (error) {
    let message = "Twin could not finish. Your notes still work; try again.";
    try {
      const body = await error.context?.json();
      if (typeof body?.error === "string") message = body.error;
    } catch {}
    throw new Error(message);
  }
  if (
    !data || !Array.isArray(data.claims) || !Array.isArray(data.passages) ||
    !data.coverage
  ) throw new Error("Twin returned an incomplete response. Please try again.");
  return data;
}
export async function validateTwinSources(
  passages: TwinPassage[],
  signal?: AbortSignal,
) {
  const { data, error } = await withDeadline(
    async (s) =>
      await getSupabase().rpc("validate_twin_evidence", {
        references_json: passages.filter((p) =>
          !p.id.startsWith("d_")
        ) as unknown as Json,
      }).abortSignal(s),
    10000,
    signal,
  );
  if (error) throw error;
  return data === true;
}

export async function retryTwinIndex() {
  const { error } = await getSupabase().rpc("retry_twin_index");
  if (error) throw error;
}
