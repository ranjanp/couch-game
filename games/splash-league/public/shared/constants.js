export const GAME_ID = "splash-league";
export const MODES = [
  { id: "ball", name: "Pool Ball", goal: "First to 5 goals", time: 90, target: 5 },
  { id: "keep", name: "Keep Away", goal: "Hold the ball for 20s", time: 75, target: 20 },
  { id: "rescue", name: "Duck Rescue", goal: "Co-op rescue in 60s", time: 60 },
];
export const POOLS = [
  { name: "Palm Springs", feature: "Open water", water: ["#21c6cc", "#50e7cd"], tile: "#079fac" },
  { name: "Bumper Bay", feature: "Bouncing buoys", water: ["#3a9add", "#65def1"], tile: "#146caf" },
  { name: "Lazy River", feature: "Fast currents", water: ["#13bda9", "#88ebba"], tile: "#179479" },
  { name: "Moon Lagoon", feature: "Whirlpools", water: ["#4056ac", "#438fce"], tile: "#263981" },
];
export const LOOKS = ["Sunny", "Pip", "Mochi", "Sprout", "Otto", "Boba", "Mango", "Pearl"];
export const COLORS = [
  { name: "Poppy", primary: "#ff585d" }, { name: "Sky", primary: "#338cff" },
  { name: "Lemon", primary: "#ffce29" }, { name: "Mint", primary: "#28dc98" },
  { name: "Berry", primary: "#f966b0" }, { name: "Lilac", primary: "#ab82ff" },
  { name: "Tangerine", primary: "#ff8d35" }, { name: "Ice", primary: "#70efff" },
];
export const TEAMS = [
  { name: "Coral", color: "#ff5351", ink: "#c22538" },
  { name: "Surf", color: "#3887ff", ink: "#1451be" },
];
export const CHEERS = ["\ud83c\udf0a", "\ud83d\udd25", "\ud83d\ude0e", "\ud83d\udc4f", "\ud83e\udd86", "\ud83c\udfc6"];
export const DASH_TIME = 1.65;
export const SHIELD_TIME = 3;
export const CHARGE_TIME = 0.72;

export function keyInput(keys) {
  const has = (...codes) => Number(codes.some(code => keys.has(code)));
  return {
    x: has("KeyD", "ArrowRight") - has("KeyA", "ArrowLeft"),
    y: has("KeyS", "ArrowDown") - has("KeyW", "ArrowUp"),
    dash: !!has("ShiftLeft", "ShiftRight", "KeyX"),
    action: !!has("Space", "KeyZ"),
  };
}