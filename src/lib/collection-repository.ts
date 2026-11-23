import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  MAX_SEARCH_LENGTH,
  MAX_SEARCH_RESULTS,
  normalizeSearch,
} from "./search-repository.ts";
export type MediaFilter = "all" | "text" | "image" | "audio";
export type NoteSummary = {
  id: string;
  title: string;
  content: string;
  preview: string;
  matched_context: boolean;
  capture_method: string;
  created_at: string;
  updated_at: string;
  imported: boolean;
  has_photo: boolean;
  has_audio: boolean;
  photo_capture_id: string | null;
};
export const COLLECTION_PAGE_SIZE = 30;
export function createCollectionRepository(client: SupabaseClient<Database>) {
  return {
    async read(
      filter: MediaFilter,
      text = "",
      offset = 0,
      signal?: AbortSignal,
    ) {
      const query = normalizeSearch(text);
      if (
        !["all", "text", "image", "audio"].includes(filter) ||
        !Number.isInteger(offset) || offset < 0 || offset > 100000
      ) throw new Error("Choose a valid notes view.");
      if (Array.from(query).length > MAX_SEARCH_LENGTH) {
        throw new Error("Keep searches under 200 characters.");
      }
      if (query && offset >= MAX_SEARCH_RESULTS) {
        throw new Error("Add another word to narrow these matches.");
      }
      let request = client.rpc("read_note_collection", {
        media_filter: filter,
        search_text: query,
        page_offset: offset,
      });
      if (signal) request = request.abortSignal(signal);
      const { data, error } = await request;
      if (error) throw error;
      if (
        !data || typeof data !== "object" || Array.isArray(data) ||
        !Array.isArray(data.items) || typeof data.total !== "number"
      ) throw new Error("Your notes could not be read.");
      const items = data.items as unknown as NoteSummary[];
      const size = query
        ? Math.min(COLLECTION_PAGE_SIZE, MAX_SEARCH_RESULTS - offset)
        : COLLECTION_PAGE_SIZE;
      return {
        items: items.slice(0, size),
        total: data.total,
        hasMore: items.length > size &&
          (!query || offset + size < MAX_SEARCH_RESULTS),
        nextOffset: offset + Math.min(items.length, size),
      };
    },
  };
}
// Imported Markdown remains ordinary text. A compact, read-only checklist preview
// reflects its exact order/completion; no labels or tasks are invented.
export function cardText(content: string) {
  const checks: { text: string; done: boolean }[] = [];
  const prose: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (match) {
      checks.push({ text: match[2], done: match[1].toLowerCase() === "x" });
    } else prose.push(line);
  }
  return { prose: prose.join("\n").trim(), checks: checks.slice(0, 3) };
}
