import type { TwinPassage } from "./twin-contract.ts";
/** Ephemeral current-draft evidence. No write, embedding, or historical date is invented. */
export async function draftPassages(
  draft: { title: string; content: string },
  noteId: string | null,
  query: string,
) {
  if (
    !draft || typeof draft.title !== "string" ||
    typeof draft.content !== "string" || draft.title.length > 500 ||
    draft.content.length > 200000 || Array.from(draft.content).length > 100000
  ) throw new Error("invalid_draft");
  const bytes = new TextEncoder().encode(JSON.stringify(draft));
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
  const passages: TwinPassage[] = [];
  const terms = query.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  for (const [field, value] of Object.entries(draft)) {
    const chars = Array.from(value);
    let pos = 0;
    while (pos < chars.length) {
      let cut = Math.min(1400, chars.length - pos);
      if (pos + cut < chars.length) {
        const part = chars.slice(pos, pos + cut).join("");
        const matches = [...part.matchAll(/[.!?]\s|\n\n/gu)];
        const last = matches.at(-1);
        if (last && Array.from(part.slice(0, last.index)).length >= 700) {
          cut = Array.from(part.slice(0, last.index! + 1)).length;
        }
      }
      const text = chars.slice(pos, pos + cut).join("");
      if (/[\p{L}\p{N}]/u.test(text)) {
        passages.push({
          id: `d_${hash.slice(0, 16)}_${field}_${pos}`,
          note_id: noteId ?? "draft",
          field,
          start: pos,
          text,
          hash,
          title: draft.title || null,
          capture_method: "text",
          date: null,
          updated_at: "",
          imported: false,
          complete:
            (pos === 0 || /[.!?]\s*$|\n$/.test(chars.slice(0, pos).join(""))) &&
            (pos + cut >= chars.length || /[.!?]\s*$|\n$/.test(text)),
          score: terms.filter((t) =>
            text.toLocaleLowerCase().includes(t)
          ).length,
        });
      }
      pos += cut;
    }
  }
  return {
    passages: passages.sort((a, b) => b.score - a.score || a.start - b.start),
    hash,
  };
}

export async function currentDraftEvidence(
  draft: { title: string; content: string },
  noteId: string | null,
  query: string,
) {
  const prepared = await draftPassages(draft, noteId, query);
  if (Array.from(draft.content).length <= 10000) {
    const body = prepared.passages.find((p) => p.field === "content");
    if (body) {
      prepared.passages = [{
        ...body,
        start: 0,
        text: draft.content,
        complete: true,
      }, ...prepared.passages.filter((p) => p.field !== "content")];
    }
  }
  return prepared;
}
