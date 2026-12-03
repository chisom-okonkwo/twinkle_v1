import { indexTwinPassages, runTwinIndex } from "../_shared/twin-index.ts";
import {
  processSemanticRun,
  semanticAdmin,
  semanticRpc,
} from "../_shared/semantic-worker.ts";
declare const EdgeRuntime: { waitUntil: (work: Promise<unknown>) => void };
const admin = semanticAdmin();
Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  try {
    const secret = req.headers.get("x-semantic-secret");
    if (
      !secret ||
      secret.length !== 64 ||
      !(await semanticRpc(admin, "authorize_semantic_worker", { secret }))
    ) {
      return new Response(null, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    if (body.development_owner !== undefined) {
      if (
        typeof body.development_owner !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(body.development_owner)
      ) return new Response(null, { status: 400 });
      // The scheduler secret alone is insufficient for development work: this
      // owner must also have been explicitly enabled by a database operator.
      await semanticRpc(admin, "home_discovery_debug", {
        caller_id: body.development_owner,
      });
      const claim = await semanticRpc(admin, "claim_semantic_run", {
        caller_id: body.development_owner,
      });
      if (claim.status !== "claimed") {
        return Response.json({ status: "busy" }, { status: 202 });
      }
      EdgeRuntime.waitUntil(
        processSemanticRun(
          admin,
          body.development_owner,
          claim.token,
          "all",
          true,
        ).catch(() => {}),
      );
      return Response.json({ status: "accepted" }, {
        status: 202,
        headers: { "Cache-Control": "no-store" },
      });
    }
    const twin = await semanticRpc(admin, "twin_backlog", {}).catch(() => []) as string[];
    const regular = (await semanticRpc(admin, "semantic_backlog", {})) as {
      user_id: string;
      scope: string;
    }[];
    const home = (await semanticRpc(admin, "home_discovery_backlog", {}).catch(
      () => [],
    )) as { user_id: string; scope: string; home_only: boolean }[];
    // Preserve all four regular backlog slots. Up to four additional Home owners
    // avoid starving quiet collections; a shared owner still receives one lease.
    const tasks = [
      ...regular.map((t) => ({ ...t, home_only: false })),
      ...home.filter((h) => !regular.some((t) => t.user_id === h.user_id)),
    ].slice(0, 8);
    EdgeRuntime.waitUntil(
      Promise.all(
        [...tasks.map(async (task) => {
          const claim = await semanticRpc(admin, "claim_semantic_run", {
            caller_id: task.user_id,
          });
          if (claim.status === "claimed") {
            await indexTwinPassages(admin,task.user_id,claim.token).catch(()=>{});
            await processSemanticRun(
              admin,
              task.user_id,
              claim.token,
              task.scope,
              task.home_only,
            );
          }
        }), ...twin.filter(id=>!tasks.some(t=>t.user_id===id)).map(id=>runTwinIndex(admin,id))],
      ).catch(() => {}),
    );
    return Response.json(
      { accepted: tasks.length },
      { status: 202, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "Processing is unavailable." },
      { status: 503 },
    );
  }
});
