// Common math & formatting utilities shared across all games

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const mod = (n, m) => ((n % m) + m) % m;
export const wrapDelta = (d, size) => mod(d + size / 2, size) - size / 2;
export const normAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const approach = (v, target, delta) =>
  v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);

export function ordinal(n) {
  if (n === 1) return "1ST";
  if (n === 2) return "2ND";
  if (n === 3) return "3RD";
  return `${n}TH`;
}
