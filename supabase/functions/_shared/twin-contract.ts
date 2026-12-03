export const TWIN_LIMITS = {
  candidates: 24,
  evidence: 12,
  evidenceCharacters: 14000,
  queryCharacters: 600,
  answerCharacters: 2200,
  selected: 8,
  calls: 4,
  timeoutMs: 65000,
} as const;
export type TwinTask =
  | "find"
  | "bring"
  | "gather"
  | "understand"
  | "perspective"
  | "continue"
  | "shape";
export type TwinPassage = {
  id: string;
  note_id: string;
  field: string;
  start: number;
  text: string;
  hash: string;
  title: string | null;
  capture_method: string;
  date: string | null;
  updated_at: string;
  imported: boolean;
  score: number;
  complete?: boolean;
  reflection?: {
    original_note_id: string;
    question: string;
    created_at: string;
  };
};
export type TwinClaim = {
  text: string;
  kind: "interpretation" | "suggestion";
  evidence: string[];
};
export type TwinRequest = {
  query: string;
  target_id?: string;
  start?: string;
  end?: string;
  method?: string;
  source?: string;
  offset?: number;
  selected?: string[];
  exclude?: string[];
  previous_query?: string;
  draft?: { title: string; content: string };
  anchor_draft?: { title: string; content: string };
  anchor_id?: string;
};
export function taskFor(query: string): TwinTask {
  const finding =
    /^\s*(find|retrieve|locate|search|where (?:is|are)|show me (?:the|my) (?:note|outline)|i wrote)\b/i
      .test(query);
  const declined =
    /\b(don't|do not|without)\s+(?:please\s+)?(?:write|generate|suggest|create|make|outline)\b/i
      .test(query);
  const invited =
    /\b(help me (?:outline|structure|arrange|shape)|(?:suggest|create|draft|make|build|write|propose)\s+(?:(?:a|an|short|concise|possible|proposed)\s+){0,3}(?:outline|structure|arrangement)|(?:outline|structure|arrange) (?:this|these|the selected)|(?:can|could|would) you (?:please )?(?:outline|structure|arrange))\b/i
      .test(query);
  if (invited && !finding && !declined) return "shape";
  if (
    /\b(challenges?|contradicts?|another perspective|alternative|disagree|different perspective)\b/i
      .test(query)
  ) return "perspective";
  if (
    /\b(leave this|left off|later update|unfinished|add anything else|pick up|continue this)\b/i
      .test(query)
  ) return "continue";
  if (
    /\b(gather|making a|material for|could help|working set|create a video)\b/i
      .test(query)
  ) return "gather";
  if (
    /\b(themes|patterns|over time|bring together|what have i|what i.ve said)\b/i
      .test(query)
  ) return "bring";
  if (/\b(considering|undecided|understand|mean in this)\b/i.test(query)) {
    return "understand";
  }
  return "find";
}
const months: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  six: 6,
  twelve: 12,
};
export function routeRequest(input: TwinRequest, now = new Date()) {
  if (
    typeof input.query !== "string" || !input.query.trim() ||
    Array.from(input.query).length > TWIN_LIMITS.queryCharacters
  ) throw new Error("invalid_request");
  if (input.anchor_id && !/^[0-9a-f-]{36}$/i.test(input.anchor_id)) {
    throw new Error("invalid_request");
  }
  if (input.target_id && !/^[0-9a-f-]{36}$/i.test(input.target_id)) {
    throw new Error("invalid_request");
  }
  if (input.method && !["text", "image", "audio"].includes(input.method)) {
    throw new Error("invalid_request");
  }
  if (
    input.selected &&
    (!Array.isArray(input.selected) || input.selected.length > 8 ||
      input.selected.some((x) => typeof x !== "string" || x.length > 80))
  ) throw new Error("invalid_request");
  if (
    input.exclude &&
    (!Array.isArray(input.exclude) || input.exclude.length > 8 ||
      input.exclude.some((x) =>
        typeof x !== "string" || !/^[0-9a-f-]{36}$/i.test(x)
      ))
  ) throw new Error("invalid_request");
  if (
    input.source &&
    (typeof input.source !== "string" || input.source.length > 160)
  ) throw new Error("invalid_request");
  if (
    input.offset !== undefined &&
    (!Number.isInteger(input.offset) || input.offset < 0 || input.offset > 480)
  ) throw new Error("invalid_request");
  let query = input.query.trim();
  if (input.previous_query) {
    if (
      typeof input.previous_query !== "string" ||
      input.previous_query.length > 600
    ) throw new Error("invalid_request");
    query = `${
      input.previous_query.slice(0, Math.max(0, 599 - query.length))
    } ${query}`.trim();
  }

  for (
    const value of [input.start, input.end, input.target_id, input.anchor_id]
  ) {
    if (value !== undefined && typeof value !== "string") {
      throw new Error("invalid_request");
    }
  }
  let start = input.start ?? null, end = input.end ?? null;
  const recent = query.match(
    /(?:past|last)\s+(\d{1,2}|one|two|three|six|twelve)\s+(months?|years?|days?|weeks?)/i,
  );
  if (recent && !start) {
    const amount = months[recent[1].toLowerCase()] ?? Number(recent[1]);
    if (amount > 0 && amount <= 99) {
      const d = new Date(now);
      if (/year/i.test(recent[2])) {
        d.setUTCFullYear(d.getUTCFullYear() - amount);
      } else if (/month/i.test(recent[2])) {
        d.setUTCMonth(d.getUTCMonth() - amount);
      } else {d.setUTCDate(
          d.getUTCDate() - amount * (/week/i.test(recent[2]) ? 7 : 1),
        );}
      start = d.toISOString();
      end = now.toISOString();
    }
  }
  const explicit = query.match(
    /(?:between|from)\s+(\d{4}-\d{2}-\d{2})\s+(?:and|to|through)\s+(\d{4}-\d{2}-\d{2})/i,
  );
  if (explicit && !start) {
    start = explicit[1] + "T00:00:00.000Z";
    const d = new Date(explicit[2] + "T00:00:00.000Z");
    if (
      !Number.isFinite(d.getTime()) ||
      d.toISOString().slice(0, 10) !== explicit[2]
    ) throw new Error("invalid_request");
    d.setUTCDate(d.getUTCDate() + 1);
    end = d.toISOString();
  }
  const year = query.match(/\bin (20\d{2}|19\d{2})\b/i);
  if (year && !start) {
    start = year[1] + "-01-01T00:00:00.000Z";
    end = (Number(year[1]) + 1) + "-01-01T00:00:00.000Z";
  }
  for (const date of [start, end]) {
    if (
      date &&
      (!/^\d{4}-\d{2}-\d{2}T/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date.slice(0, 10) + "T00:00:00.000Z").toISOString().slice(
            0,
            10,
          ) !== date.slice(0, 10))
    ) throw new Error("invalid_request");
  }
  if (start && end && Date.parse(start) >= Date.parse(end)) {
    throw new Error("invalid_request");
  }
  const source = input.source ??
    query.match(
      /\bfrom (?:the )?(?:book|article|website|project|conversation)\s+["“]([^"”]{1,160})["”]/i,
    )?.[1] ?? null;
  const method = input.method ??
    (/\bonly (recordings|audio)\b/i.test(query)
      ? "audio"
      : /\bonly (photos|images)\b/i.test(query)
      ? "image"
      : null);
  // Refinement words guide selection, not a separate unrestricted agent/tool loop.
  return {
    query,
    task: taskFor(query),
    target_id: input.target_id ?? null,
    start,
    end,
    method,
    source,
    offset: input.offset ?? 0,
    older: /\bolder (one|ones|note)\b/i.test(input.query),
  };
}
export function selectEvidence(
  passages: TwinPassage[],
  task: TwinTask,
  selected: string[] = [],
) {
  const unique = new Set<string>(), perNote = new Map<string, number>();
  let length = 0;
  return passages.filter((p) => !selected.length || selected.includes(p.id))
    .filter((p) => {
      if (
        unique.has(p.id) ||
        length + p.text.length > TWIN_LIMITS.evidenceCharacters ||
        (perNote.get(p.note_id) ?? 0) >= (task === "understand" ? 12 : 2)
      ) return false;
      unique.add(p.id);
      perNote.set(p.note_id, (perNote.get(p.note_id) ?? 0) + 1);
      length += p.text.length;
      return true;
    }).slice(0, TWIN_LIMITS.evidence);
}
export function validateClaims(
  value: unknown,
  passages: TwinPassage[],
  task: TwinTask,
): TwinClaim[] {
  if (
    !value || typeof value !== "object" ||
    !Array.isArray((value as { claims?: unknown }).claims)
  ) throw new Error("invalid_result");
  const items = (value as { claims: unknown[] }).claims;
  if (items.length > 6) throw new Error("invalid_result");
  const allowed = new Set(passages.map((p) => p.id));
  let length = 0;
  return items.flatMap((item) => {
    const c = item as TwinClaim;
    if (
      !c || typeof c.text !== "string" || !c.text.trim() ||
      c.text.length > 500 ||
      !["interpretation", "suggestion"].includes(c.kind) ||
      !Array.isArray(c.evidence) || !c.evidence.length ||
      c.evidence.length > 6 || c.evidence.some((id) => !allowed.has(id)) ||
      c.kind === "suggestion" && task !== "shape"
    ) throw new Error("invalid_result");
    if (
      task === "bring" &&
      /\b(recurring|repeatedly|pattern|keep returning|often|multiple notes|several notes)\b/i
        .test(c.text) &&
      new Set(
          passages.filter((p) => c.evidence.includes(p.id)).map((p) =>
            p.note_id
          ),
        ).size < 2
    ) return [];
    if (
      c.evidence.some((id) =>
        passages.find((p) => p.id === id)?.complete === false
      )
    ) return [];
    length += c.text.length;
    if (length > TWIN_LIMITS.answerCharacters) {
      throw new Error("invalid_result");
    }
    return [{ text: c.text, kind: c.kind, evidence: [...new Set(c.evidence)] }];
  });
}
export function literalEvidence(
  p: TwinPassage,
  fields: Record<string, string>,
  hash: string,
) {
  return p.hash === hash && typeof fields[p.field] === "string" &&
    Array.from(fields[p.field]).slice(
        p.start,
        p.start + Array.from(p.text).length,
      ).join("") === p.text;
}
