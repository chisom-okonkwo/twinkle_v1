import { evaluateTwinCorrections } from "../_shared/twin-correction-evaluation.ts";
import { semanticAdmin, semanticRpc } from "../_shared/semantic-db.ts";
import {
  evaluateTwin,
  evaluateTwinDatabase,
  evaluateTwinHttp,
} from "../_shared/twin-evaluation.ts";
const admin = semanticAdmin();
Deno.serve(async (req) => {
  if (Deno.env.get("TWIN_EVALUATION_ENABLED") !== "true") {
    return new Response(null, { status: 404 });
  }
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const secret = req.headers.get("x-semantic-secret");
  if (
    !secret ||
    !await semanticRpc(admin, "authorize_semantic_worker", { secret }).catch(
      () => false,
    )
  ) return new Response(null, { status: 401 });
  try {
    const body = await req.json();
    return Response.json(
      body.corrections
        ? await evaluateTwinCorrections(
          Deno.env.get("OPENAI_API_KEY")!,
          Deno.env.get("OPENAI_TWIN_MODEL") ?? "gpt-6-luna",
        )
        : body.http
        ? await evaluateTwinHttp(
          admin,
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_ANON_KEY")!,
          body.only,
        )
        : body.database
        ? await evaluateTwinDatabase(admin, Deno.env.get("OPENAI_API_KEY")!)
        : await evaluateTwin(
          Deno.env.get("OPENAI_API_KEY")!,
          Deno.env.get("OPENAI_TWIN_MODEL") ?? "gpt-6-luna",
        ),
    );
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "failed" }, {
      status: 503,
    });
  }
});
