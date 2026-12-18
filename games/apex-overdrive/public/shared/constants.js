// Apex Overdrive constants

export const WORLD_W = 1280;
export const WORLD_H = 720;

export const CAR_LIVERIES = [
  { id: "crimson", name: "Nitro Red",   primary: "#ff2e55", stripe: "#ffd4e0", dark: "#8c0f2b", glow: "rgba(255,46,85,0.55)" },
  { id: "cyan",    name: "Hyper Cyan",  primary: "#00e5ff", stripe: "#d6fbff", dark: "#006980", glow: "rgba(0,229,255,0.55)" },
  { id: "gold",    name: "Solar Gold",  primary: "#ffbe0b", stripe: "#fff3c4", dark: "#946500", glow: "rgba(255,190,11,0.55)" },
  { id: "lime",    name: "Volt Green",  primary: "#2ee578", stripe: "#d4ffe5", dark: "#0e6b35", glow: "rgba(46,229,120,0.55)" },
  { id: "violet",  name: "Synth Violet",primary: "#b84dff", stripe: "#eed1ff", dark: "#58178c", glow: "rgba(184,77,255,0.55)" },
  { id: "orange",  name: "Apex Orange", primary: "#ff6b1a", stripe: "#ffe0cc", dark: "#963400", glow: "rgba(255,107,26,0.55)" },
  { id: "pink",    name: "Turbo Pink",  primary: "#ff4db8", stripe: "#ffd6f0", dark: "#8f145e", glow: "rgba(255,77,184,0.55)" },
  { id: "ice",     name: "Glacier Ice", primary: "#6ea8ff", stripe: "#e6f0ff", dark: "#224c8c", glow: "rgba(110,168,255,0.55)" },
];

export const CAR_MODELS = [
  { id: "gt",      name: "GT Coupe",     desc: "Balanced apex drifter" },
  { id: "formula", name: "Formula X",    desc: "Open-wheel track weapon" },
  { id: "muscle",  name: "Interceptor",  desc: "Widebody drift muscle" },
  { id: "wedge",   name: "Cyber Wedge",  desc: "Futuristic synth racer" },
  { id: "rally",   name: "Baja Truck",   desc: "Heavy off-road brawler" },
  { id: "pod",     name: "Plasma Bike",  desc: "Razor-slim neon pod" },
];

export const DEFAULT_NAMES = ["APEX", "DRIFT", "NITRO", "TURBO", "JET", "REV", "VORTEX", "BLITZ"];
export const BOT_NAMES = ["AI·SENNA", "AI·TAKUMI", "AI·NOVA", "AI·KAZ", "AI·MIRA", "AI·REX", "AI·VOLT"];

export const ITEMS = {
  nitro:   { id: "nitro",   name: "Nitro Surge",   short: "NITRO",  color: "#00f0ff", icon: "⚡" },
  missile: { id: "missile", name: "Homing Rocket", short: "ROCKET", color: "#ff4d5a", icon: "🚀" },
  emp:     { id: "emp",     name: "Shockwave EMP", short: "EMP",    color: "#c76dff", icon: "💠" },
  oil:     { id: "oil",     name: "Oil Slick",     short: "OIL",    color: "#ffbe0b", icon: "🛢️" },
  shield:  { id: "shield",  name: "Aegis Shield",  short: "SHIELD", color: "#2ee58d", icon: "🛡️" },
};

export const GAME_MODES = [
  {
    id: "grand_prix",
    name: "Grand Prix",
    desc: "4-lap arcade drift race! Chain 3-tier powerslides, hit jump ramps & unleash power-ups.",
    laps: 4,
  },
  {
    id: "knockout",
    name: "Knockout",
    desc: "Every 10s the car in LAST PLACE explodes! Stay ahead of the red target to survive.",
    elimInterval: 10,
  },
  {
    id: "bumper",
    name: "Bumper Royale",
    desc: "Sky-deck Demolition Sumo! Drift-boost to smash rivals off the crumbling neon ring!",
    targetScore: 3,
  },
];

export const REACTIONS = ["🔥", "💨", "🚀", "💥", "😱", "🏆"];
