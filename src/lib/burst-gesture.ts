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
export function burstLayout(width: number, height: number, fontScale = 1, availableHeight = height - 120) {
  // Header, navigation and transient feedback keep their own space. Large text
  // scrolls inside this card instead of expanding the whole deck offscreen.
  const cardHeight = Math.max(80, Math.min(470, availableHeight - Math.max(160,51*Math.max(1,fontScale)+110)));
  const lines = Math.max(1, Math.floor((cardHeight - 110) / (26 * Math.max(fontScale, 1))));
  const characters = Math.floor(Math.max(160,width-80)/(18*.53*Math.max(fontScale,1)))*lines;
  return {cardHeight,characters:Math.max(40,characters)};
}

// Window dimensions can briefly be zero during native/web layout changes.
export const positiveBurstWidth=(width:number)=>Number.isFinite(width)?Math.max(1,width):1;
