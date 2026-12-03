import { type SupabaseClient } from "npm:@supabase/supabase-js@2.118.0";
import { semanticRpc } from "./semantic-db.ts";
import {
  EMBEDDING_MODEL,
  type EmbeddingClaim,
  embedNotes,
} from "./semantic-embeddings.ts";
import { retrySemanticWrite } from "./semantic-retry.ts";

/** One bounded batch, under the existing owner lease and 512-input hourly budget. */
export async function indexTwinPassages(
  admin: SupabaseClient,
  owner: string,
  token: string,
) {
  const claims = await semanticRpc(admin, "claim_twin_passages", {
    caller_id: owner,
    run_token: token,
  }) as EmbeddingClaim[];
  if (!claims.length) return;
  const callId = crypto.randomUUID(), started = Date.now();
  let tokens = 0;
  try {
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) throw new Error("configuration");
    const result = await embedNotes(claims, key);
    tokens = result.tokens;
    await retrySemanticWrite(() =>
      semanticRpc(admin, "finish_twin_passages", {
        caller_id: owner,
        results: result.vectors,
      })
    );
  } catch {
    await semanticRpc(admin, "finish_twin_passages", {
      caller_id: owner,
      results: claims.map(({ input: _input, ...c }) => c),
      failure: true,
    }).catch(() => {});
  } finally {
    await semanticRpc(admin, "record_semantic_usage", {
      caller_id: owner,
      call_id: callId,
      kind: "embedding",
      model: EMBEDDING_MODEL,
      input_tokens: tokens,
      elapsed_ms: Date.now() - started,
    }).catch(() => {});
  }
}
export async function runTwinIndex(admin: SupabaseClient, owner: string) {
  const claim = await semanticRpc(admin, "claim_semantic_run", {
    caller_id: owner,
  });
  if (claim.status !== "claimed") return;
  try {
    await indexTwinPassages(admin, owner, claim.token);
  } finally {
    await semanticRpc(admin, "end_semantic_run", {
      caller_id: owner,
      run_token: claim.token,
      diagnostics: { twin_index: true },
    }).catch(() => {});
  }
}
