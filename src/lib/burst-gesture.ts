export function isHorizontalDrag(dx: number, dy: number, touches = 1) {
  return touches === 1 && Math.abs(dx) > 12 &&
    Math.abs(dx) > Math.abs(dy) * 1.3;
}
export function burstSwipe(
  dx: number,
  dy: number,
  vx: number,
  width: number,
): "pass" | "save" | null {
  if (
    ![dx, dy, vx, width].every(Number.isFinite) || width < 1 ||
    Math.abs(dx) <= Math.abs(dy) * 1.3
  ) return null;
  const distance = Math.abs(dx) >= Math.max(72, width * .26);
  const flick = Math.abs(dx) >= 48 && Math.abs(vx) >= .65 &&
    Math.sign(vx) === Math.sign(dx);
  return distance || flick ? (dx < 0 ? "pass" : "save") : null;
}
// Stable across excerpts; layout follows the viewport and text settings, never
// shrinks the font. Larger text can scroll inside the fixed paper card.
export function burstLayout(width: number, height: number, fontScale = 1) {
  const cardHeight = Math.max(
    300,
    Math.min(470, height - 360),
    Math.min(720, 200 + 150 * Math.max(1, fontScale)),
  );
  const lines = Math.max(
    2,
    Math.floor((cardHeight - 146) / (32 * Math.max(fontScale, 1))),
  );
  const characters = Math.floor(
    Math.max(180, width - 100) / (22 * .53 * Math.max(fontScale, 1)),
  ) * lines;
  return { cardHeight, characters: Math.max(40, characters) };
}
