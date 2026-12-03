// Private transient input hand-off: no question text in route URLs, logs, or disk.
const inputs = new Map<string, { owner: string; text: string; at: number }>();
export function carryInput(
  owner: string,
  destination: "search" | "twin",
  text: string,
) {
  inputs.set(destination, { owner, text: text.slice(0, 600), at: Date.now() });
}
export function takeInput(owner: string, destination: "search" | "twin") {
  const item = inputs.get(destination);
  inputs.delete(destination);
  return item && item.owner === owner && Date.now() - item.at < 120000
    ? item.text
    : "";
}
