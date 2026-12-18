// Emberfall-specific constants

export const WORLD_W = 1280;
export const WORLD_H = 720;
export const TILE = 40;
export const COLS = 32;
export const ROWS = 18;

export const ARCHER_PALETTES = [
  { id: "crimson", name: "Crimson",  primary: "#ff4d5a", light: "#ff9aa2", dark: "#991b2e", glow: "rgba(255,77,90,0.55)" },
  { id: "cobalt",  name: "Cobalt",   primary: "#38a3ff", light: "#96d4ff", dark: "#134a8a", glow: "rgba(56,163,255,0.55)" },
  { id: "emerald", name: "Emerald",  primary: "#2ee58d", light: "#9cf7c8", dark: "#0f6e45", glow: "rgba(46,229,141,0.55)" },
  { id: "amber",   name: "Solar",    primary: "#ffbe2e", light: "#ffe28a", dark: "#99650b", glow: "rgba(255,190,46,0.55)" },
  { id: "violet",  name: "Amethyst", primary: "#c76dff", light: "#e5b8ff", dark: "#632294", glow: "rgba(199,109,255,0.55)" },
  { id: "ember",   name: "Blaze",    primary: "#ff7a29", light: "#ffba8a", dark: "#9c3b0a", glow: "rgba(255,122,41,0.55)" },
  { id: "aqua",    name: "Glacier",  primary: "#1fe4e8", light: "#9ff7fa", dark: "#0b6e78", glow: "rgba(31,228,232,0.55)" },
  { id: "rose",    name: "Sakura",   primary: "#ff66b5", light: "#ffb3dc", dark: "#8f1d59", glow: "rgba(255,102,181,0.55)" },
];

export const HATS = [
  { id: "hood",    name: "Ranger Hood" },
  { id: "viking",  name: "Horned Helm" },
  { id: "wizard",  name: "Arcane Hat" },
  { id: "knight",  name: "Plumed Helm" },
  { id: "cat",     name: "Shadow Ears" },
  { id: "samurai", name: "Kabuto" },
  { id: "crown",   name: "Jester Cap" },
  { id: "phantom", name: "Halo Visor" },
];

export const DEFAULT_NAMES = ["EMBER", "NOVA", "VEX", "LYRA", "KAI", "ORIN", "ASH", "ZED"];
export const BOT_NAMES = ["BOT·ROOK", "BOT·SABLE", "BOT·FLINT", "BOT·ECHO", "BOT·VALE", "BOT·KESTREL", "BOT·NYX"];

export const ARROW_TYPES = {
  normal: { id: "normal", name: "Iron Arrow",   short: "IRON",  color: "#f5f7ff", accent: "#ffb86c", icon: "➤" },
  bomb:   { id: "bomb",   name: "Bomb Arrow",   short: "BOMB",  color: "#ff5544", accent: "#ffdd55", icon: "💥" },
  laser:  { id: "laser",  name: "Prism Bolt",   short: "PRISM", color: "#38f3ff", accent: "#ffffff", icon: "⚡" },
  triple: { id: "triple", name: "Tri-Volley",   short: "TRI",   color: "#4bff9e", accent: "#d8ffe8", icon: "🔱" },
  seeker: { id: "seeker", name: "Seeker Arrow", short: "SEEK",  color: "#f05dff", accent: "#ffd4ff", icon: "✦" },
  ghost:  { id: "ghost",  name: "Phase Arrow",  short: "PHASE", color: "#a58bff", accent: "#e8ddff", icon: "👻" },
};

export const GAME_MODES = [
  {
    id: "last_archer",
    name: "Last Archer",
    desc: "Classic TowerFall duel. Last archer standing scores. First to target wins!",
    targetScore: 5,
  },
  {
    id: "headhunters",
    name: "Headhunters",
    desc: "60s frantic deathmatch! Fast respawns, kills +1, stomps +2, catches +1!",
    duration: 60,
  },
  {
    id: "crown",
    name: "Crown Keep",
    desc: "Grab the Golden Crown and hold it to reach 25 points. Hunt the bearer!",
    targetScore: 25,
  },
];

export const REACTIONS = ["🔥", "😱", "🎯", "💀", "👏", "👑"];
