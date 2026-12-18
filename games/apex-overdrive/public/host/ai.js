// Smart Racing & Bumper Royale AI brain for Apex Overdrive

import { normAngle } from "/shared/math.js";
import { SUMO_ARENA } from "./tracks.js";

export function updateBotInput(bot, engine, dt) {
  if (!bot.ai) {
    bot.ai = {
      laneOffset: (Math.random() - 0.5) * 44,
      laneTimer: 2 + Math.random() * 2.5,
      itemDelay: 0.4 + Math.random() * 0.8,
    };
  }
  const ai = bot.ai;
  ai.laneTimer -= dt;
  if (ai.laneTimer <= 0) {
    ai.laneTimer = 1.8 + Math.random() * 2.4;
    ai.laneOffset = (Math.random() - 0.5) * 52;
  }

  return engine.mode === "bumper" ? updateSumoBot(bot, engine, dt, ai) : updateRaceBot(bot, engine, dt, ai);
}

function updateRaceBot(bot, engine, dt, ai) {
  const track = engine.track;
  const q = bot.trackInfo;
  if (!q) return { mode: "arcade", steer: 0, sx: 0, sy: 0, drift: false, item: false, brake: false };

  const speed = Math.hypot(bot.vx, bot.vy);
  const targetPt = track.sampleAtS(q.s + 0.042 + (speed / 650) * 0.028);
  const cornerPt = track.sampleAtS(q.s + 0.065);

  let aimX = targetPt.x + targetPt.nx * ai.laneOffset;
  let aimY = targetPt.y + targetPt.ny * ai.laneOffset;

  if (!bot.item) {
    for (const orb of engine.itemOrbs) {
      if (orb.respawn > 0) continue;
      const dx = orb.x - bot.x, dy = orb.y - bot.y;
      if (Math.hypot(dx, dy) < 150 && dx * Math.cos(bot.angle) + dy * Math.sin(bot.angle) > 35) {
        aimX = orb.x; aimY = orb.y; break;
      }
    }
  }

  const diff = normAngle(Math.atan2(aimY - bot.y, aimX - bot.x) - bot.angle);
  const steer = Math.abs(diff) > 0.06 ? Math.max(-1, Math.min(1, diff * 2.4)) : 0;

  const sharpTurn = Math.abs(cornerPt.curvature) > 0.24 || Math.abs(diff) > 0.42;
  let drift = false;
  if (bot.drifting) drift = (sharpTurn || bot.driftTime < 0.5) && bot.driftTime < 1.35 && Math.abs(diff) > 0.14;
  else if (sharpTurn && speed > 240 && Math.abs(diff) > 0.28) drift = true;

  let useItem = false;
  if (bot.item && engine.phase === "playing") {
    ai.itemDelay -= dt;
    if (ai.itemDelay <= 0) {
      if (bot.item === "shield") useItem = true;
      else if (bot.item === "nitro") useItem = Math.abs(diff) < 0.22 && !bot.drifting;
      else if (bot.item === "missile") {
        useItem = [...engine.players.values()].some((p) => p.id !== bot.id && p.alive && Math.hypot(p.x - bot.x, p.y - bot.y) < 420 && p.totalProgress > bot.totalProgress);
      } else if (bot.item === "emp") {
        useItem = [...engine.players.values()].some((p) => p.id !== bot.id && p.alive && Math.hypot(p.x - bot.x, p.y - bot.y) < 130);
      } else if (bot.item === "oil") {
        useItem = [...engine.players.values()].some((p) => p.id !== bot.id && p.alive && Math.hypot(p.x - bot.x, p.y - bot.y) < 170 && p.totalProgress < bot.totalProgress);
      }
      if (useItem) ai.itemDelay = 0.5 + Math.random() * 0.7;
    }
  } else {
    ai.itemDelay = 0.45 + Math.random() * 0.5;
  }

  return { mode: "arcade", steer, sx: 0, sy: 0, drift, item: useItem, brake: false };
}

function updateSumoBot(bot, engine, _dt, _ai) {
  const cx = SUMO_ARENA.cx, cy = SUMO_ARENA.cy;
  const safeR = engine.sumoRadius - 52;
  const distC = Math.hypot(bot.x - cx, bot.y - cy);
  const emergencyCenter = distC > safeR;

  let targetX = cx, targetY = cy;
  if (!emergencyCenter) {
    let bestTarget = null, bestScore = Infinity;
    for (const p of engine.players.values()) {
      if (p.id === bot.id || !p.alive || p.falling) continue;
      const score = Math.hypot(p.x - bot.x, p.y - bot.y) - Math.hypot(p.x - cx, p.y - cy) * 0.35;
      if (score < bestScore) { bestScore = score; bestTarget = p; }
    }
    if (bestTarget) { targetX = bestTarget.x + bestTarget.vx * 0.2; targetY = bestTarget.y + bestTarget.vy * 0.2; }
    if (!bot.item) {
      for (const orb of engine.itemOrbs) {
        if (orb.respawn > 0) continue;
        if (Math.hypot(orb.x - bot.x, orb.y - bot.y) < 130 && Math.hypot(orb.x - cx, orb.y - cy) < safeR) {
          targetX = orb.x; targetY = orb.y; break;
        }
      }
    }
  }

  const diff = normAngle(Math.atan2(targetY - bot.y, targetX - bot.x) - bot.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.6));

  let drift = false;
  if (bot.drifting) drift = Math.abs(diff) > 0.25 && bot.driftTime < 0.9 && !emergencyCenter;
  else if (!emergencyCenter && Math.abs(diff) > 0.7 && Math.hypot(bot.vx, bot.vy) > 190) drift = true;

  let useItem = false;
  if (bot.item && engine.phase === "playing") {
    if (bot.item === "shield" || bot.item === "missile" || bot.item === "oil") useItem = true;
    else if (bot.item === "nitro") useItem = Math.abs(diff) < 0.25 && distC < safeR - 20;
    else if (bot.item === "emp") {
      useItem = [...engine.players.values()].some((p) => p.id !== bot.id && p.alive && Math.hypot(p.x - bot.x, p.y - bot.y) < 140);
    }
  }

  return { mode: "arcade", steer, sx: 0, sy: 0, drift, item: useItem, brake: false };
}
