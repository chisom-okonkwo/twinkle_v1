import { selectEvidence, type TwinPassage } from "./twin-contract.ts";
import type { TwinPlan } from "./twin-plan.ts";
export function evidenceForPlan(
  passages: TwinPassage[],
  plan: Pick<TwinPlan, "order" | "task">,
  currentNote = false,
) {
  if (currentNote) return selectEvidence(passages, "understand");
  if (plan.order === "relevance") return selectEvidence(passages, plan.task);
  const ordered = [...passages].sort((a, b) =>
    a.date && b.date
      ? (plan.order === "newest"
        ? b.date.localeCompare(a.date)
        : a.date.localeCompare(b.date))
      : a.date
      ? -1
      : b.date
      ? 1
      : 0
  );
  const seen = new Set<string>();
  const bodies = new Set(
    ordered.filter((p) => p.field === "content").map((p) => p.note_id),
  );
  return selectEvidence(
    ordered.filter((p) => {
      if (
        bodies.has(p.note_id) && p.field !== "content" || seen.has(p.note_id)
      ) return false;
      seen.add(p.note_id);
      return true;
    }),
    "understand",
  );
}
export function responseState(
  answer: { claims: unknown[]; passages: TwinPassage[] },
  candidateCount: number,
  plan: Pick<TwinPlan, "order">,
  pending: number,
) {
  if (answer.passages.length) {
    const unknown = plan.order !== "relevance" &&
      answer.passages.some((p) => !p.date);
    const first = answer.passages[0];
    const excerpt = Array.from(first.text).slice(0, 280).join("");
    const quote = `“${excerpt}${
      Array.from(first.text).length > 280 ? "…" : ""
    }”`;
    const title = first.title ? `“${first.title}”` : "an untitled note";
    const dated = first.date
      ? new Date(first.date).toLocaleDateString("en", {
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
      : null;
    const identification = plan.order !== "relevance" && dated
      ? `The ${
        plan.order === "newest" ? "most recent" : "earliest"
      } dated matching note I found is ${title}, dated ${dated}. It begins: ${quote}`
      : `I found ${title}: ${quote}`;
    return {
      status: unknown ? "partial" : "answered",
      message: answer.claims.length
        ? null
        : unknown
        ? `Some matching thoughts have unknown original dates, so I can’t reliably order all of them. ${identification}`
        : identification,
      insufficient: false,
    };
  }
  return {
    status: candidateCount ? "needs_clarification" : "no_matches",
    message: candidateCount
      ? "Some notes matched parts of your question, but I couldn’t identify a reliable answer. Try a name or a phrase you remember."
      : pending
      ? "I couldn’t find a matching thought yet. Some notes are still being prepared for search."
      : "I couldn’t find a note about that. Try a detail you remember.",
    insufficient: true,
  };
}
