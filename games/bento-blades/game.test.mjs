import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    const path = specifier.startsWith("/shared/")
      ? new URL(`../..${specifier}`, import.meta.url).href
      : specifier;
    const resolved = next(path, context);
    return resolved.url.endsWith(".js") ? { ...resolved, format: "module" } : resolved;
  },
});

const { BentoEngine, STEP, KB_PLAYER_ID } = await import("./public/host/engine.js");
const noopAudio = {
  unlock() {}, setIntensity() {}, uiClick() {}, playerJoin() {},
  slash() {}, throwBlade() {}, recall() {}, catchBlade() {}, parry() {},
  slice() {}, dash() {}, wallStick() {}, bumper() {}, portal() {},
  switchClick() {}, powerup() {}, shieldBreak() {}, freeze() {}, sizzle() {},
  dumplingTick() {}, revive() {}, countdown() {}, roundWin() {}, bossAlarm() {},
  explosion() {},
};

function makeMatch(mode = "brawl", arenaIdx = 0) {
  const eng = new BentoEngine({ audio: noopAudio });
  eng.setMode(mode);
  eng.setArena(arenaIdx);
  eng.addPlayer(1, { name: "MAKI" });
  eng.addPlayer(2, { name: "AVO" });
  // Manually start without auto-filling bots so tests have exact control
  eng.roundNum = 1;
  eng._startRound(arenaIdx);
  // Advance past 2.1s countdown into active "playing"
  for (let i = 0; i < 270; i++) eng.step(STEP);
  assert.equal(eng.phase, "playing");
  return eng;
}

function fastTap(eng, id, field) {
  eng.handlePlayerMessage(id, { t: "in", [field]: true });
  eng.handlePlayerMessage(id, { t: "in", [field]: false });
}

test("fast tap entirely between simulation frames executes a Quick Cleave & slices rival", () => {
  const eng = makeMatch("brawl", 0);
  const p1 = eng.players.get(1);
  const p2 = eng.players.get(2);
  p1.x = 400; p1.y = 376; p1.facing = 0; p1.invuln = 0;
  p2.x = 455; p2.y = 376; p2.invuln = 0; p2.charIdx = 1; p2.food = { ...p2.food, hasPit: true };

  fastTap(eng, 1, "act");
  eng.step(STEP);

  assert.equal(p2.alive, false);
  assert.equal(p1.stats.slices, 1);
  assert.equal(eng.slicedHalves.length, 2);
  assert.equal(eng.avocadoPits.length, 1);
  assert.equal(eng.splatters.length, 1);
});

test("simultaneous cleaves trigger a CLASH instead of killing either snack", () => {
  const eng = makeMatch("brawl", 0);
  const p1 = eng.players.get(1);
  const p2 = eng.players.get(2);
  p1.x = 400; p1.y = 376; p1.facing = 0; p1.invuln = 0;
  p2.x = 452; p2.y = 376; p2.facing = Math.PI; p2.invuln = 0;

  // Both snacks cleave on the exact same tick!
  fastTap(eng, 1, "act");
  fastTap(eng, 2, "act");
  eng.step(STEP);

  assert.equal(p1.alive, true);
  assert.equal(p2.alive, true);
  assert.ok(p1.stats.parries >= 1);
  assert.ok(p2.stats.parries >= 1);
});

test("holding Action throws a curved boomerang, sticks in wall, and Telekinetic Recall slices rival on return", () => {
  const eng = makeMatch("brawl", 0);
  eng.addPlayer(3, { name: "BAO" });
  eng._startRound(0);
  for (let i = 0; i < 270; i++) eng.step(STEP);

  const p1 = eng.players.get(1);
  const p2 = eng.players.get(2);
  const p3 = eng.players.get(3);
  p1.x = 200; p1.y = 376; p1.facing = 0; p1.invuln = 0;
  p2.x = 640; p2.y = 200; p2.invuln = 0;
  p3.x = 1120; p3.y = 140; p3.invuln = 0;

  // Hold action for 0.45s to charge curved throw
  eng.handlePlayerMessage(1, { t: "in", sx: 1, sy: 0, act: true });
  for (let i = 0; i < 55; i++) eng.step(STEP);
  assert.equal(p1.charging, true);
  eng.handlePlayerMessage(1, { t: "in", sx: 1, sy: 0, act: false });
  eng.step(STEP);

  assert.equal(p1.bladesHeld, 0);
  assert.equal(eng.blades.length, 1);

  // Place stuck blade on far right and put p2 directly between p1 and blade
  const blade = eng.blades[0];
  blade.state = "stuck";
  blade.x = 900; blade.y = 376; blade.vx = 0; blade.vy = 0;
  p1.x = 300; p1.y = 376;
  p2.x = 600; p2.y = 376; p2.invuln = 0;

  fastTap(eng, 1, "act");
  for (let i = 0; i < 160; i++) eng.step(STEP);

  assert.equal(p2.alive, false);
  assert.equal(p1.stats.recallSlices, 1);
  assert.equal(p1.bladesHeld, 1);
});

test("Quick Cleave parries incoming enemy boomerang and reverses ownership", () => {
  const eng = makeMatch("brawl", 0);
  const p1 = eng.players.get(1);
  const p2 = eng.players.get(2);
  p1.x = 300; p1.y = 376; p1.facing = 0; p1.invuln = 0;
  p2.x = 700; p2.y = 376; p2.facing = Math.PI; p2.invuln = 0;

  // Spawn an incoming blade from p2 headed straight at p1
  eng.blades.push({
    id: 99, ownerId: 2, originalOwnerId: 2, palette: p2.palette,
    x: 346, y: 376, vx: -650, vy: 0, spin: 0, state: "fly", age: 0.2,
    recallTime: 0, curveRate: 0, fire: false, ice: false, bomb: false, bombUsed: false,
    tele: false, parried: false, portalCd: 0, fireDropTimer: 0, trail: [], hitSet: new Set(), hitsInThrow: 0,
  });

  fastTap(eng, 1, "act");
  eng.step(STEP);

  assert.equal(p1.alive, true);
  assert.equal(eng.blades[0].ownerId, 1);
  assert.ok(eng.blades[0].vx > 800);
  assert.equal(p1.stats.parries, 1);
});

test("stackable power-ups: Tempura Shield blocks 1 slice & Popcorn Bomb detonates remotely", () => {
  const eng = makeMatch("brawl", 0);
  const p1 = eng.players.get(1);
  const p2 = eng.players.get(2);
  p1.x = 300; p1.y = 376; p1.invuln = 0; p1.powers = ["bomb"];
  p2.x = 640; p2.y = 376; p2.invuln = 0; p2.powers = ["shield"];

  // First slice breaks p2's Tempura Shield instead of killing!
  eng._slicePlayer(p2, p1, 0);
  assert.equal(p2.alive, true);
  assert.equal(p2.powers.includes("shield"), false);

  // Now clear invuln & detonate p1's flying Popcorn Bomb near p2!
  p2.invuln = 0;
  p1.bladesHeld = 0;
  eng.blades.push({
    id: 101, ownerId: 1, originalOwnerId: 1, palette: p1.palette,
    x: 610, y: 376, vx: 300, vy: 0, spin: 0, state: "fly", age: 0.2,
    recallTime: 0, curveRate: 0, fire: false, ice: false, bomb: true, bombUsed: false,
    tele: false, parried: false, portalCd: 0, fireDropTimer: 0, trail: [], hitSet: new Set(), hitsInThrow: 0,
  });
  fastTap(eng, 1, "act");
  eng.step(STEP);

  assert.equal(p2.alive, false);
});

test("arena gimmicks: Kaiten conveyor moves player, Parlor portal warps, Butcher switch toggles gates", () => {
  // Kaiten Sushi (arena 1) conveyor push
  const kaiten = makeMatch("brawl", 1);
  const k1 = kaiten.players.get(1);
  k1.x = 500; k1.y = 185; k1.vx = 0; k1.vy = 0; // On top right-moving belt
  for (let i = 0; i < 60; i++) kaiten.step(STEP);
  assert.ok(k1.x > 540, `Expected conveyor to move player right, got x=${k1.x}`);

  // Sorbet Parlor (arena 3) portal teleport
  const parlor = makeMatch("brawl", 3);
  const s1 = parlor.players.get(1);
  s1.x = 158; s1.y = 154; s1.portalCd = 0; // Portal 0 -> Portal 1 (1122, 598)
  parlor.step(STEP);
  assert.ok(s1.x > 1000 && s1.y > 500, `Expected portal warp, got (${s1.x}, ${s1.y})`);

  // Butcher Block (arena 4) switch toggles gates
  const butcher = makeMatch("brawl", 4);
  assert.equal(butcher.gatesOpen, true);
  const b1 = butcher.players.get(1);
  b1.x = 292; b1.y = 376; // On left switch
  butcher.step(STEP);
  assert.equal(butcher.gatesOpen, false);
});

test("Golden Dumpling mode scores points while carried and pops loose when sliced", () => {
  const eng = makeMatch("dumpling", 0);
  const p1 = eng.players.get(1);
  const p2 = eng.players.get(2);
  p1.x = eng.dumpling.x; p1.y = eng.dumpling.y; p1.invuln = 0;
  p2.x = 150; p2.y = 150;

  // Step 1.2s so p1 grabs dumpling and earns at least 1 point
  for (let i = 0; i < 150; i++) eng.step(STEP);
  assert.equal(eng.dumpling.holderId, 1);
  assert.ok(p1.score >= 1);

  // Slice p1 -> dumpling pops loose!
  eng._slicePlayer(p1, p2, 0);
  assert.equal(eng.dumpling.holderId, null);
});

test("Co-Op Chef's Rush: dashing over downed friend Re-Plates them & clearing wave 5 boss wins", () => {
  const eng = makeMatch("coop", 0);
  const p1 = eng.players.get(1);
  const p2 = eng.players.get(2);
  p1.x = 400; p1.y = 376; p1.invuln = 0;
  p2.x = 430; p2.y = 376; p2.invuln = 0;

  // Slice p2 down
  eng._slicePlayer(p2, null, 0, { reason: "CHOPPED!" });
  assert.equal(p2.alive, false);
  assert.equal(p2.needsRevive, true);

  // p1 dashes through p2 to instantly Re-Plate!
  eng.handlePlayerMessage(1, { t: "in", sx: 1, sy: 0, dash: true });
  for (let i = 0; i < 10; i++) eng.step(STEP);
  assert.equal(p2.alive, true);
  assert.equal(p1.stats.revives, 1);

  // Jump to Wave 5 Boss and defeat all enemies -> Co-Op Victory!
  eng.enemies = [];
  eng._spawnCoopWave(5);
  assert.ok(eng.boss && eng.boss.bossName === "GRAND MASTER CLEAVER");
  for (const e of [...eng.enemies]) {
    eng._damageEnemy(e, p1, e.hp, 0);
  }
  // Advance past the 0.08s boss-KO hitstop freeze frame
  for (let i = 0; i < 20; i++) eng.step(STEP);
  assert.equal(eng.phase, "match_end");
  assert.equal(eng.coopVictory, true);
});

test("solo start auto-fills keyboard player + bots & VIP transfers cleanly on disconnect", () => {
  const eng = new BentoEngine({ audio: noopAudio });
  eng.startMatch();
  assert.ok(eng.players.has(KB_PLAYER_ID));
  assert.equal(eng.players.size, 4);

  const eng2 = new BentoEngine({ audio: noopAudio });
  eng2.addPlayer(1);
  eng2.addPlayer(2);
  assert.equal(eng2.getVipId(), 1);
  eng2.setPlayerConnected(1, false);
  assert.equal(eng2.getVipId(), 2);
  eng2.handlePlayerMessage(2, { t: "vip", cmd: "mode" });
  assert.equal(eng2.mode, "dumpling");
});
