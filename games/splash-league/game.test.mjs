import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    const path = specifier.startsWith("/shared/") ? new URL(`../..${specifier}`, import.meta.url).href : specifier;
    const resolved = next(path, context);
    return resolved.url.endsWith(".js") ? { ...resolved, format: "module" } : resolved;
  },
});

const { SplashGame, KEYBOARD } = await import("./public/host/engine.js");
const step = 1 / 120;

function room() {
  return new SplashGame({ play() {}, uiClick() {}, playerJoin() {} });
}

function match(mode) {
  const game = room();
  game.addPlayer(1);
  game.addPlayer(2);
  game.select("mode", mode);
  game.startMatch();
  for (let tick = 0; tick < 361; tick++) game.step(step);
  assert.equal(game.phase, "playing");
  return game;
}

function tap(game, id, button) {
  game.handlePlayerMessage(id, { t: "in", [button]: true });
  game.handlePlayerMessage(id, { t: "in", [button]: false });
}

test("a tap entirely between simulation ticks can win golden goal", () => {
  const game = match(0);
  const [shooter, defender] = game.swimmers;
  shooter.x = game.field.right - 240;
  defender.y = game.field.top + 60;
  game.items[0].x = shooter.x - 82;
  game.seconds = step;
  tap(game, shooter.id, "action");
  game.step(step);
  assert.equal(game.overtime, true);
  assert.equal(shooter.item, game.items[0]);
  tap(game, shooter.id, "action");
  for (let tick = 0; tick < 360; tick++) game.step(step);
  assert.deepEqual(game.score, [1, 0]);
  assert.equal(game.phase, "match_end");
  assert.equal(game.ranking[0], shooter);
});

test("a dash steals possession unless the carrier times a bubble", () => {
  for (const protectedBall of [true, false]) {
    const game = match(1);
    const [owner, rival] = game.swimmers;
    owner.x = game.field.cx;
    rival.x = owner.x + 116;
    for (let tick = 0; tick < 40; tick++) game.step(step);
    const packets = new Map();
    game.send = packet => packets.set(packet.to, packet);
    game.sendStatus();
    assert.ok(packets.get(owner.id).pressure && packets.get(rival.id).steal);
    if (protectedBall) tap(game, owner.id, "action");
    tap(game, rival.id, "dash");
    for (let tick = 0; tick < 25; tick++) game.step(step);
    assert.equal(game.items[0].owner, protectedBall ? owner : rival);
    assert.equal(owner.blocks, Number(protectedBall));
    assert.equal(rival.steals, Number(!protectedBall));
  }
});

test("simultaneous deliveries cannot exceed the rescue target", () => {
  const game = match(2);
  game.saved = game.target - 1;
  for (const [index, player] of game.swimmers.entries()) {
    const duck = game.items[index];
    Object.assign(duck, game.nest, { owner: null, last: player, vx: 0, vy: 0 });
    player.item = null;
  }
  game.step(step);
  assert.equal(game.saved, game.target);
  assert.equal(game.phase, "match_end");
  assert.equal(game.result, "All rescued!");
});

test("late phones take over bots, transfer VIP on disconnect and have priority on rematch", () => {
  const game = room();
  game.startMatch();
  assert.equal(game.bots.length, 3);
  assert.ok(game.players.has(KEYBOARD));
  for (let id = 1; id <= 8; id++) game.addPlayer(id);
  assert.equal(game.players.get(1).active, true);
  assert.equal(game.players.get(8).active, false);
  game.handlePlayerMessage(2, { t: "vip", cmd: "pause" });
  assert.equal(game.paused, false);
  game.setPlayerConnected(1, false);
  game.handlePlayerMessage(2, { t: "vip", cmd: "pause" });
  assert.equal(game.paused, true);
  game.setPlayerConnected(1, true);
  assert.equal(game.vip, 1);
  game.finish();
  game.startMatch();
  assert.equal(game.swimmers.length, 8);
  assert.ok(game.swimmers.every(player => !player.isKeyboard && !player.isBot));
});