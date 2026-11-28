import {
  coherentCandidateSets,
  type SimilarityEdge,
} from "./semantic-candidates.ts";
import type { HomeCandidate, HomeNote } from "./home-discovery-contract.ts";
// Similarity generates candidates only. It never supplies final confidence or rank.
export function homeCandidates(
  anchor: HomeNote,
  notes: HomeNote[],
  edges: SimilarityEdge[],
  now: number,
): HomeCandidate[] {
  const available = notes.filter((n) => n.id !== anchor.id).slice(0, 12);
  const coherent =
    coherentCandidateSets([anchor.id, ...available.map((n) => n.id)], edges, [
      anchor.id,
    ])[0] ?? [];
  const neighbours = coherent.filter((id) => id !== anchor.id).map((id) =>
    available.find((n) => n.id === id)!
  );
  const result: HomeCandidate[] = [];
  const add = (strategy: HomeCandidate["strategy"], list: HomeNote[]) => {
    const chosen = [anchor, ...list.filter((n) => n.id !== anchor.id)].slice(
      0,
      5,
    );
    if (chosen.length < 2) return;
    const key = chosen.map((n) => n.id).sort().join(":");
    if (
      !result.some((c) => c.notes.map((n) => n.id).sort().join(":") === key)
    ) result.push({ strategy, anchor_id: anchor.id, notes: chosen });
  };
  if (anchor.recent_activity) {
    const older = neighbours.filter((n) =>
      n.captured_at &&
      Math.max(
              Date.parse(anchor.captured_at ?? "1970-01-01"),
              Date.parse(anchor.updated_at),
            ) - Date.parse(n.captured_at) >=
        14 * 86400000
    );
    if (older.length) add("recent_older", older.slice(0, 2));
    const established = neighbours.filter((n) =>
      n.theme_ids.some((id) =>
        neighbours.filter((x) => x.theme_ids.includes(id)).length >= 2
      )
    );
    if (established.length >= 2) {
      add("group_extension", established.slice(0, 3));
    }
    const recent = neighbours.filter((n) =>
      n.captured_at && now - Date.parse(n.captured_at) <= 30 * 86400000 &&
      Date.parse(n.captured_at) <= now
    );
    if (anchor.captured_at && recent.length >= 2) {
      add("recent_recurring", recent.slice(0, 3));
    }
  }
  if (!result.length && neighbours.length) {
    add("older_collection", neighbours.slice(0, 2));
  }
  // Two small alternatives per anchor, never all combinations or a whole library.
  return result.slice(0, 2);
}
