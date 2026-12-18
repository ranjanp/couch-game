// Shared constants for Bento Blades (used by host & phone controller)

export const GAME_ID = "bento-blades";
export const WORLD_W = 1280;
export const WORLD_H = 720;

// Playable tabletop bounds inside the 1280x720 diorama
export const TABLE = {
  left: 64,
  right: 1216,
  top: 70,
  bottom: 682,
  w: 1152,
  h: 612,
  cx: 640,
  cy: 376,
};

export const PLAYER_R = 20;
export const BLADE_R = 13;
export const MAX_POWERS = 3;

export const PALETTES = [
  { name: "Chili",     primary: "#ff4757", light: "#ff9aa5", glow: "rgba(255, 71, 87, 0.50)" },
  { name: "Yuzu",      primary: "#ffc42e", light: "#ffe69a", glow: "rgba(255, 196, 46, 0.50)" },
  { name: "Matcha",    primary: "#34d878", light: "#9bf7bf", glow: "rgba(52, 216, 120, 0.48)" },
  { name: "Ramune",    primary: "#1ed4f5", light: "#9df0ff", glow: "rgba(30, 212, 245, 0.50)" },
  { name: "Berry",     primary: "#f048b8", light: "#ffa1e0", glow: "rgba(240, 72, 184, 0.48)" },
  { name: "Tangerine", primary: "#ff7b2e", light: "#ffc099", glow: "rgba(255, 123, 46, 0.48)" },
  { name: "Ube",       primary: "#9b6bff", light: "#d2bdff", glow: "rgba(155, 107, 255, 0.50)" },
  { name: "Sakura",    primary: "#ff6b98", light: "#ffc2d5", glow: "rgba(255, 107, 152, 0.48)" },
];

export const FOOD_CHARS = [
  {
    id: "maki",
    name: "Maki Roll",
    short: "MAKI",
    shell: "#1e2a28",
    body: "#fcf8f0",
    inner: "#ff6b52",
    inner2: "#56cf6c",
    splat: "#ff745c",
    crumb: "#fff6e6",
  },
  {
    id: "avo",
    name: "Avocado",
    short: "AVO",
    shell: "#2f6b36",
    body: "#c6e96f",
    inner: "#8c502b",
    inner2: "#e8f7a6",
    splat: "#9ed64b",
    crumb: "#d7f28a",
    hasPit: true,
  },
  {
    id: "donut",
    name: "Glaze Donut",
    short: "DONUT",
    shell: "#d9944e",
    body: "#ff7db4",
    inner: "#fff3d6",
    inner2: "#5be3ff",
    splat: "#ff74b0",
    crumb: "#ffdf78",
  },
  {
    id: "boba",
    name: "Boba Tea",
    short: "BOBA",
    shell: "#d49a6a",
    body: "#f3d4aa",
    inner: "#34221d",
    inner2: "#ff6b8b",
    splat: "#d9a473",
    crumb: "#422b23",
  },
  {
    id: "bao",
    name: "Steamed Bao",
    short: "BAO",
    shell: "#e6d7be",
    body: "#fffaf0",
    inner: "#d97a41",
    inner2: "#ff9eb5",
    splat: "#e8a468",
    crumb: "#fff8eb",
  },
  {
    id: "melon",
    name: "Watermelon",
    short: "MELON",
    shell: "#238a46",
    body: "#ff475a",
    inner: "#b8f09c",
    inner2: "#1f1c20",
    splat: "#ff3e55",
    crumb: "#ff8896",
  },
  {
    id: "taco",
    name: "Crunchy Taco",
    short: "TACO",
    shell: "#f0b43c",
    body: "#ffe074",
    inner: "#e6403a",
    inner2: "#4ad664",
    splat: "#eb4c3b",
    crumb: "#ffd352",
  },
  {
    id: "mochi",
    name: "Matcha Mochi",
    short: "MOCHI",
    shell: "#69b860",
    body: "#aef097",
    inner: "#5a3245",
    inner2: "#f7ffd9",
    splat: "#7ad66d",
    crumb: "#dcfcc7",
  },
];

export const POWERUPS = [
  { id: "fire",   name: "Chili Blaze",  short: "FIRE",   icon: "🔥", color: "#ff6832", desc: "Blazing trail & ignites foes" },
  { id: "ice",    name: "Frost Glaze",  short: "FROST",  icon: "❄️", color: "#4de2ff", desc: "Chills & freezes rivals solid" },
  { id: "bomb",   name: "Popcorn Bomb", short: "BOMB",   icon: "💥", color: "#ffb830", desc: "Tap Action mid-flight to detonate" },
  { id: "multi",  name: "Twin Blades",  short: "TWIN",   icon: "✂️", color: "#ff62b8", desc: "Hold & throw two curved blades" },
  { id: "tele",   name: "Tele-Curve",   short: "CURVE",  icon: "🌀", color: "#a57aff", desc: "Steer flying blades with stick" },
  { id: "ghost",  name: "Ghost Dash",   short: "GHOST",  icon: "⚡", color: "#4ef5a3", desc: "Dash slices foes & faster recharge" },
  { id: "shield", name: "Tempura Coat", short: "ARMOR",  icon: "🛡️", color: "#ffd84d", desc: "Crispy armor blocks 1 fatal slice" },
  { id: "decoy",  name: "Decoy Puff",   short: "DECOY",  icon: "🎭", color: "#ff8866", desc: "Dash drops an explosive decoy" },
];

export const POWERUP_MAP = Object.fromEntries(POWERUPS.map((p) => [p.id, p]));

export const GAME_MODES = [
  {
    id: "brawl",
    name: "Bento Brawl",
    short: "BRAWL",
    icon: "⚔️",
    desc: "Last Snack Standing! Earn points for every slice & round win. First to target wins!",
  },
  {
    id: "dumpling",
    name: "Golden Dumpling",
    short: "CROWN",
    icon: "🥟",
    desc: "Hold the steaming Golden Dumpling to rack up points! Instant respawns & wild scrambles.",
  },
  {
    id: "coop",
    name: "Chef's Rush",
    short: "CO-OP",
    icon: "👨‍🍳",
    desc: "Team up against 5 waves of rogue kitchen bots & the Iron Cleaver Boss! Dash friends to Re-Plate.",
  },
];

export const ARENA_META = [
  { id: "hibachi", name: "Hibachi Grill",   icon: "🔥", gimmick: "Sizzling teppan center ignites blades & scorches campers" },
  { id: "kaiten",  name: "Kaiten Sushi",    icon: "🍣", gimmick: "Moving conveyor belt carries snacks, crates & stuck blades" },
  { id: "dimsum",  name: "Dim Sum Court",   icon: "🎋", gimmick: "Springy bamboo bumpers ricochet blades + pulsing steam vents" },
  { id: "parlor",  name: "Sorbet Parlor",   icon: "🍨", gimmick: "Slippery sorbet ice patches & linked Portal Freezers" },
  { id: "butcher", name: "Butcher Block",   icon: "🪵", gimmick: "Floor switches slide heavy chopping gates open & shut" },
];

export const BOT_NAMES = ["WASABI", "GINGER", "PONZU", "SESAME", "YUZU", "PANKO", "MIRIN", "MISO"];

export const REACTIONS = ["🔥", "😱", "🔪", "😂", "👏", "🍣"];
