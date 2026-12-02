import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
export type BurstCard = {
  id: string;
  note_id: string;
  excerpt_id: string;
  quote: string;
  short_quote: string | null;
  title: string;
  captured_at: string | null;
  source: string | null;
  media: "photo" | "audio" | null;
};
export type BurstsSnapshot = {
  status: "locked" | "ready" | "paused" | "preparing" | "empty";
  eligible_count: number;
  threshold: number;
  round_id: string;
  revision: number;
  position: number;
  tray_count: number;
  card: BurstCard | null;
  upcoming?: BurstCard[];
  pending?: number;
  action_id?: string;
  undo_until?: string | null;
  conflict?: boolean;
  undo_expired?: boolean;
};
export type BurstSaved = {
  id: string;
  note_id: string;
  excerpt_id?: string;
  title: string;
  quote?: string | null;
  source_changed?: boolean;
  captured_at?: string | null;
  saved_at?: string;
  hidden_at?: string;
};
export type BurstCommand =
  | "read"
  | "pass"
  | "save"
  | "forget"
  | "clear"
  | "restore"
  | "continue"
  | "finish"
  | "undo";
export type BurstRequest = {
  command: BurstCommand;
  actionId?: string;
  targetId?: string;
  revision?: number;
};
const uuid = (s: unknown): s is string =>
  typeof s === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const fail = (): never => {
  throw new Error(
    "Bursts could not be loaded. Your notes are safe; please retry.",
  );
};
export function parseBursts(value: unknown): BurstsSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fail();
  }
  const v = value as BurstsSnapshot;
  if (
    !["locked", "ready", "paused", "preparing", "empty"].includes(v.status) ||
    !uuid(v.round_id) || !Number.isSafeInteger(v.revision) ||
    !Number.isInteger(v.eligible_count) || v.eligible_count < 0 ||
    v.threshold !== 50 || !Number.isInteger(v.position) || v.position < 0 ||
    v.position > 10 || !Number.isInteger(v.tray_count)
  ) return fail();
  const validCard = (c: BurstCard | null | undefined) => !!c &&
    uuid(c.id) && uuid(c.note_id) && uuid(c.excerpt_id) &&
    typeof c.quote === "string" && !!c.quote.trim() && c.quote.length <= 1200 &&
    typeof c.title === "string" && ["photo", "audio", null].includes(c.media) &&
    (c.source === null || typeof c.source === "string") &&
    (c.short_quote === null || typeof c.short_quote === "string" && !!c.short_quote.trim() && c.quote.includes(c.short_quote)) &&
    (c.captured_at === null || typeof c.captured_at === "string" && Number.isFinite(Date.parse(c.captured_at)));
  if (v.status === "ready" ? !validCard(v.card) : v.card !== null) return fail();
  if (v.upcoming !== undefined) {
    if (!Array.isArray(v.upcoming) || v.upcoming.length > Math.min(2,10-v.position) ||
      (v.status !== "ready" && v.upcoming.length) || v.upcoming.some(c=>!validCard(c))) return fail();
    const cards=[...(v.card?[v.card]:[]),...v.upcoming];
    if (new Set(cards.map(c=>c.id)).size!==cards.length || new Set(cards.map(c=>c.note_id)).size!==cards.length) return fail();
  }
  return v;
}
export function createBurstsRepository(client: SupabaseClient<Database>) {
  return {
    async state(
      request: BurstRequest = { command: "read" },
      signal?: AbortSignal,
    ): Promise<
      BurstsSnapshot | { finished: true } | {
        updated: true;
        action_id?: string;
        undo_until?: string | null;
      }
    > {
      if (request.command !== "read" && !uuid(request.actionId)) return fail();
      if (request.targetId !== undefined && !uuid(request.targetId)) {
        return fail();
      }
      let query = client.rpc("bursts_state", {
        command: request.command,
        ...(request.actionId ? { action_id: request.actionId } : {}),
        ...(request.targetId ? { target_id: request.targetId } : {}),
        ...(request.revision !== undefined
          ? { expected_revision: request.revision }
          : {}),
      });
      if (signal) query = query.abortSignal(signal);
      const { data, error } = await query;
      if (error) return fail();
      if (
        request.command === "finish" && data && typeof data === "object" &&
        !Array.isArray(data) && data.finished === true
      ) return { finished: true };
      if (
        data && typeof data === "object" && !Array.isArray(data) &&
        data.updated === true
      ) {
        return data as {
          updated: true;
          action_id?: string;
          undo_until?: string | null;
        };
      }
      return parseBursts(data);
    },
    async saved(
      hidden = false,
      offset = 0,
      signal?: AbortSignal,
    ): Promise<{ items: BurstSaved[]; total: number }> {
      let query = client.rpc(
        hidden ? "read_bursts_hidden" : "read_bursts_tray",
        { page_offset: offset },
      );
      if (signal) query = query.abortSignal(signal);
      const { data, error } = await query;
      if (
        error || !data || typeof data !== "object" || Array.isArray(data) ||
        !Array.isArray(data.items) || typeof data.total !== "number"
      ) return fail();
      const items = data.items as BurstSaved[];
      if (
        items.length > 20 ||
        items.some((i) =>
          !uuid(i.id) || !uuid(i.note_id) || typeof i.title !== "string" ||
          (!hidden &&
            (typeof i.source_changed !== "boolean" ||
              (i.source_changed
                ? i.quote !== null
                : typeof i.quote !== "string")))
        )
      ) return fail();
      return { items, total: data.total };
    },
  };
}
