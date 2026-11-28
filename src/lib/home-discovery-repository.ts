import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type HomeDiscovery = {
  id: string;
  kind: "connection" | "change" | "continuity" | "question";
  card_text: string;
  observation: string;
  explanation: string;
  why_now: string | null;
  uncertainty: string | null;
  created_at: string;
  validated_at: string;
  sources: {
    note_id: string;
    title: string;
    input_hash: string;
    source_version: string;
    captured_at: string | null;
    field: string;
    quote: string;
  }[];
};
export type HomeDiscoverySnapshot = {
  status: "ready" | "empty" | "pending" | "disabled" | "unavailable";
  discovery: HomeDiscovery | null;
};
const uuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function parseHomeDiscovery(value: unknown): HomeDiscoverySnapshot {
  const fail = () => {
    throw new Error("The saved connection could not be loaded. Please retry.");
  };
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fail();
  }
  const v = value as HomeDiscoverySnapshot;
  if (
    !["ready", "empty", "pending", "disabled", "unavailable"].includes(v.status)
  ) return fail();
  if (v.status !== "ready") {
    if (v.discovery !== null) return fail();
    return v;
  }
  const d = v.discovery;
  if (
    !d || !uuid(d.id) ||
    !["connection", "change", "continuity", "question"].includes(d.kind) ||
    typeof d.card_text !== "string" || !d.card_text ||
    d.card_text.length > 100 ||
    typeof d.observation !== "string" || !d.observation ||
    d.observation.length > 320 ||
    typeof d.explanation !== "string" || !d.explanation ||
    d.explanation.length > 420 ||
    ![d.why_now, d.uncertainty].every((s) =>
      s === null || typeof s === "string"
    ) ||
    !Array.isArray(d.sources) || d.sources.length < 2 || d.sources.length > 5 ||
    new Set(d.sources.map((s) => s?.note_id)).size !== d.sources.length ||
    d.sources.some((s) =>
      !s || !uuid(s.note_id) || typeof s.title !== "string" ||
      typeof s.quote !== "string" || !s.quote || s.quote.length > 400 ||
      typeof s.input_hash !== "string" ||
      typeof s.source_version !== "string" ||
      (s.captured_at !== null &&
        (typeof s.captured_at !== "string" ||
          !Number.isFinite(Date.parse(s.captured_at))))
    )
  ) return fail();
  return v;
}
export function createHomeDiscoveryRepository(
  client: SupabaseClient<Database>,
) {
  return {
    async read(id?: string, signal?: AbortSignal) {
      if (id !== undefined && !uuid(id)) {
        throw new Error("This connection is no longer available.");
      }
      let query = client.rpc(
        "read_home_discovery",
        id ? { target_id: id } : {},
      );
      if (signal) query = query.abortSignal(signal);
      const { data, error } = await query;
      if (error) {
        throw new Error(
          "The saved connection could not be loaded. Please retry.",
        );
      }
      return parseHomeDiscovery(data);
    },
    async respond(
      id: string,
      action: "shown" | "viewed" | "dismissed" | "not_useful",
      signal?: AbortSignal,
    ) {
      if (!uuid(id)) throw new Error("This connection is no longer available.");
      let query = client.rpc("respond_home_discovery", {
        target_id: id,
        action,
      });
      if (signal) query = query.abortSignal(signal);
      const { error } = await query;
      if (error) {
        throw new Error("That action could not be saved. Please retry.");
      }
    },
  };
}
