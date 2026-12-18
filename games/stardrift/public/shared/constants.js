// Stardrift shared constants

export const WORLD_W = 1280;
export const WORLD_H = 720;

export const SQUAD_PALETTES = [
  { id: "nova",    name: "Nova Cyan",    primary: "#2ee8ff", light: "#c7fbff", dark: "#0a5f78", glow: "rgba(46,232,255,0.55)" },
  { id: "crimson", name: "Crimson Sun",  primary: "#ff4268", light: "#ffc2cf", dark: "#87112c", glow: "rgba(255,66,104,0.55)" },
  { id: "solar",   name: "Solar Flare",  primary: "#ffbe2e", light: "#fff0b3", dark: "#8c5c08", glow: "rgba(255,190,46,0.55)" },
  { id: "plasma",  name: "Plasma Violet",primary: "#c77dff", light: "#efd6ff", dark: "#5c1f94", glow: "rgba(199,125,255,0.55)" },
  { id: "emerald", name: "Ion Mint",     primary: "#32f096", light: "#c2ffe2", dark: "#0d6e41", glow: "rgba(50,240,150,0.55)" },
  { id: "ember",   name: "Comet Orange", primary: "#ff782b", light: "#ffd5bd", dark: "#8f3406", glow: "rgba(255,120,43,0.55)" },
  { id: "sakura",  name: "Nebula Pink",  primary: "#ff5ec9", light: "#ffd1f0", dark: "#8a1665", glow: "rgba(255,94,201,0.55)" },
  { id: "cobalt",  name: "Pulsar Blue",  primary: "#5c8dff", light: "#cfe0ff", dark: "#1c3c94", glow: "rgba(92,141,255,0.55)" },
];

export const SHIP_MODELS = [
  { id: "viper",   name: "Viper Mk-IV",    desc: "Classic agile starfighter" },
  { id: "wing",    name: "Starwing",       desc: "Swept X-blade interceptor" },
  { id: "delta",   name: "Phantom Delta",  desc: "Stealth orbital dart" },
  { id: "cruiser", name: "Aegis Gunship",  desc: "Twin-prong heavy hull" },
  { id: "saucer",  name: "Nova Ring",      desc: "Graviton disc craft" },
  { id: "mantis",  name: "Mantis Twin",    desc: "Split-hull plasma ace" },
];

export const DEFAULT_NAMES = ["ORION", "LYRA", "VEGA", "NOVA", "KAI", "ZARA", "SOL", "JAX"];
export const BOT_NAMES = ["WING·ECHO", "WING·ATLAS", "WING·IRIS", "WING·DRACO", "WING·CYGNUS", "WING·NIX", "WING·HALO"];

export const WEAPONS = {
  scatter: { id: "scatter", name: "Tri-Scatter",  short: "SCATTER", color: "#32f096", icon: "🔱", ammo: 3 },
  seeker:  { id: "seeker",  name: "Seeker Swarm", short: "SWARM",   color: "#ff5ec9", icon: "🚀", ammo: 2 },
  beam:    { id: "beam",    name: "Hyper Beam",   short: "BEAM",    color: "#38f3ff", icon: "⚡", ammo: 2 },
  mine:    { id: "mine",    name: "Gravity Mine", short: "MINE",    color: "#c77dff", icon: "🌀", ammo: 2 },
  shield:  { id: "shield",  name: "Nova Shield",  short: "SHIELD",  color: "#ffbe2e", icon: "🛡️", ammo: 1 },
};

export const GAME_MODES = [
  {
    id: "dogfight",
    name: "Dogfight",
    desc: "Blow up ships, then splat ejected pilots before they warp back in! First to 5 rounds wins.",
    targetScore: 5,
  },
  {
    id: "heist",
    name: "Star Heist",
    desc: "60s orbital mining & bounty rush! Shatter crystal asteroids & rivals to hoard Star Cores.",
    duration: 60,
  },
  {
    id: "boss",
    name: "Titan Raid (Co-Op)",
    desc: "All pilots team up to destroy the 3-phase Dreadnought Titan! Fly over ejected allies to rescue them.",
  },
];

export const REACTIONS = ["🚀", "💥", "🌌", "⚡", "😱", "👑"];
