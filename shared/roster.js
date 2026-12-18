// Pure player roster & customization helpers shared across all games

export function nextFreeSlot(players) {
  const used = new Set([...players.values()].map((p) => p.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  return slot;
}

export function nextFreeIndex(players, field, count, preferred) {
  const used = new Set([...players.values()].map((p) => p[field]));
  if (preferred !== undefined && !used.has(preferred)) return preferred;
  for (let i = 0; i < count; i++) {
    if (!used.has(i)) return i;
  }
  return 0;
}

export function findVipId(players) {
  for (const p of players.values()) {
    if (!p.isBot && !p.isKeyboard && p.connected) return p.id;
  }
  return null;
}

export function sanitizeName(raw, maxLen = 10) {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase().replace(/[^A-Z0-9·\- ]/g, "").slice(0, maxLen);
}
