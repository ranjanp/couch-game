// Reactive AI Bot brain for Emberfall archers

import { mod, wrapDelta } from "/shared/math.js";
import { WORLD_W, WORLD_H, TILE, COLS, ROWS } from "../shared/constants.js";

export function updateBotInput(bot, engine, dt) {
  if (!bot.ai) {
    bot.ai = {
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1 + Math.random() * 1.5,
      aimHold: 0,
      shootCooldown: 0.35 + Math.random() * 0.4,
      jumpHold: 0,
      stuckTimer: 0,
      lastX: bot.x,
      catchSkill: 0.38 + Math.random() * 0.35,
    };
  }
  const ai = bot.ai;
  ai.strafeTimer -= dt;
  ai.shootCooldown -= dt;
  if (ai.jumpHold > 0) ai.jumpHold -= dt;

  const input = { x: 0, y: 0, j: false, s: false, d: false };

  // 1. Incoming live arrow threat -> dodge or DASH-CATCH!
  if (bot.dashCd <= 0 && bot.dashTimer <= 0) {
    for (const a of engine.arrows) {
      if (!a.live || (a.owner === bot.id && a.age < 0.25)) continue;
      const dx = wrapDelta(bot.x + bot.w / 2 - (a.x + a.w / 2), WORLD_W);
      const dy = wrapDelta(bot.y + bot.h / 2 - (a.y + a.h / 2), WORLD_H);
      const dist = Math.hypot(dx, dy);
      if (dist < 130) {
        const speed = Math.hypot(a.vx, a.vy) || 1;
        const approachDot = (dx * a.vx + dy * a.vy) / (dist * speed);
        if (approachDot > 0.72 && Math.random() < ai.catchSkill) {
          const catchIt = Math.random() < 0.65 && bot.quiver.length < 5;
          if (catchIt) {
            input.x = Math.sign(-dx) || bot.facing;
            input.y = Math.sign(-dy) * 0.5;
          } else {
            input.x = -Math.sign(a.vy) || (Math.random() < 0.5 ? -1 : 1);
            input.y = -0.8;
          }
          input.d = true;
          return input;
        }
      }
    }
  }

  for (const m of engine.meteors) {
    const dx = wrapDelta(bot.x + bot.w / 2 - m.x, WORLD_W);
    if (Math.abs(dx) < 75) {
      input.x = dx >= 0 ? 1 : -1;
      if (bot.dashCd <= 0 && Math.abs(dx) < 48) input.d = true;
      input.j = bot.grounded && Math.random() < 0.2;
      return input;
    }
  }

  // 2. Nearest enemy archer
  let nearestEnemy = null;
  let enemyDist = Infinity;
  let enemyDx = 0, enemyDy = 0;

  for (const p of engine.players.values()) {
    if (p.id === bot.id || !p.alive) continue;
    const dx = wrapDelta(p.x + p.w / 2 - (bot.x + bot.w / 2), WORLD_W);
    const dy = wrapDelta(p.y + p.h / 2 - (bot.y + bot.h / 2), WORLD_H);
    const d = Math.hypot(dx, dy);
    const weight = (engine.mode === "crown" && engine.crown?.holder === p.id) ? d * 0.45 : d;
    if (weight < enemyDist) {
      enemyDist = weight;
      nearestEnemy = p;
      enemyDx = dx;
      enemyDy = dy;
    }
  }

  // 3. Navigation goal
  let targetX = null, targetY = null, goalType = "wander";
  if (engine.mode === "crown" && engine.crown && !engine.crown.holder) {
    targetX = engine.crown.x;
    targetY = engine.crown.y;
    goalType = "crown";
  }

  const holdingCrown = engine.mode === "crown" && engine.crown?.holder === bot.id;

  if (goalType === "wander") {
    let bestChest = null, bestCd = 420;
    for (const c of engine.chests) {
      if (c.opened) continue;
      const d = Math.hypot(wrapDelta(c.x - bot.x, WORLD_W), wrapDelta(c.y - bot.y, WORLD_H));
      if (d < bestCd) { bestCd = d; bestChest = c; }
    }
    if (bestChest) { targetX = bestChest.x; targetY = bestChest.y; goalType = "chest"; }
  }

  if (goalType === "wander" && bot.quiver.length === 0) {
    let bestArrow = null, bestAd = Infinity;
    for (const a of engine.arrows) {
      if (a.live || a.taken || a.type === "bomb") continue;
      const d = Math.hypot(wrapDelta(a.x - bot.x, WORLD_W), wrapDelta(a.y - bot.y, WORLD_H));
      if (d < bestAd) { bestAd = d; bestArrow = a; }
    }
    if (bestArrow) { targetX = bestArrow.x; targetY = bestArrow.y; goalType = "arrow"; }
  }

  if (goalType === "wander" && nearestEnemy) {
    targetX = nearestEnemy.x + nearestEnemy.w / 2;
    targetY = nearestEnemy.y + nearestEnemy.h / 2;
    goalType = holdingCrown ? "flee" : "enemy";
  }

  // 4. Platforming navigation
  if (ai.strafeTimer <= 0) {
    ai.strafeDir = -ai.strafeDir;
    ai.strafeTimer = 0.8 + Math.random() * 1.4;
  }

  if (Math.abs(wrapDelta(bot.x - ai.lastX, WORLD_W)) < 2 && bot.grounded) ai.stuckTimer += dt;
  else ai.stuckTimer = 0;
  ai.lastX = bot.x;

  let moveX = ai.strafeDir;
  let wantJump = false;
  let wantDrop = false;

  if (targetX !== null) {
    const dx = wrapDelta(targetX - (bot.x + bot.w / 2), WORLD_W);
    const dy = wrapDelta(targetY - (bot.y + bot.h / 2), WORLD_H);
    const dist = Math.hypot(dx, dy);

    if (goalType === "flee") {
      moveX = dx >= 0 ? -1 : 1;
      if (dist < 180 && bot.grounded) wantJump = true;
    } else if (goalType === "enemy") {
      if (bot.quiver.length === 0) {
        if (Math.abs(dx) < 120 && dy > 10) moveX = Math.sign(dx);
        else {
          moveX = dist < 160 ? -Math.sign(dx) : Math.sign(dx);
          if (dy > -30 && bot.grounded && Math.random() < 0.04) wantJump = true;
        }
      } else {
        if (dist > 340) moveX = Math.sign(dx);
        else if (dist < 110) moveX = -Math.sign(dx);
        else moveX = ai.strafeDir;
      }
      if (dy < -55 && bot.grounded && Math.random() < 0.08) wantJump = true;
      if (dy > 95 && bot.onOneWay && Math.random() < 0.06) wantDrop = true;
    } else {
      moveX = Math.abs(dx) > 16 ? Math.sign(dx) : 0;
      if (dy < -40 && (bot.grounded || bot.wallDir !== 0 || (bot.wings && bot.airJumps > 0))) wantJump = true;
      if (dy > 70 && bot.onOneWay) wantDrop = true;
    }
  }

  const aheadTx = mod(Math.floor((bot.x + bot.w / 2 + moveX * 26) / TILE), COLS);
  const bodyTy = mod(Math.floor((bot.y + bot.h * 0.5) / TILE), ROWS);
  const footTy = mod(Math.floor((bot.y + bot.h + 8) / TILE), ROWS);
  if (engine.isSolidTile(aheadTx, bodyTy)) {
    if (bot.grounded || bot.wallDir !== 0) wantJump = true;
    else if (ai.stuckTimer > 0.35) { ai.strafeDir = -moveX || 1; moveX = ai.strafeDir; ai.stuckTimer = 0; }
  }

  if (bot.grounded && !engine.isSolidOrPlatform(aheadTx, footTy) && targetY !== null) {
    if (wrapDelta(targetY - bot.y, WORLD_H) <= 40) wantJump = true;
  }
  if (bot.wallDir !== 0 && bot.vy > 60 && Math.random() < 0.14) { wantJump = true; moveX = -bot.wallDir; }
  if (!bot.grounded && bot.wings && bot.airJumps > 0 && bot.vy > 120 && targetY !== null) {
    if (wrapDelta(targetY - bot.y, WORLD_H) < -30) wantJump = true;
  }

  if (wantJump) ai.jumpHold = 0.14 + Math.random() * 0.12;
  input.x = moveX;
  input.y = wantDrop ? 1 : 0;
  input.j = ai.jumpHold > 0 || wantDrop;

  // 5. Aiming & Shooting
  if (nearestEnemy && bot.quiver.length > 0 && engine.phase === "playing") {
    const realDist = Math.hypot(enemyDx, enemyDy);
    const nextArrow = bot.quiver[bot.quiver.length - 1];
    const hasLOS = nextArrow === "ghost" || nextArrow === "seeker" ||
      engine.hasLineOfSight(bot.x + bot.w / 2, bot.y + bot.h / 2, nearestEnemy.x + nearestEnemy.w / 2, nearestEnemy.y + nearestEnemy.h / 2);

    if (ai.aimHold > 0) {
      const flightTime = Math.min(0.65, realDist / 1080);
      const leadX = enemyDx + nearestEnemy.vx * flightTime * 0.55;
      const gravComp = (nextArrow === "laser" || nextArrow === "ghost") ? 0 : 0.5 * 560 * flightTime * flightTime;
      const leadY = enemyDy + nearestEnemy.vy * flightTime * 0.35 - gravComp;
      const ang = Math.atan2(leadY, leadX);
      input.x = Math.cos(ang);
      input.y = Math.sin(ang);
      ai.aimHold -= dt;
      input.s = ai.aimHold > 0;
      if (!input.s) ai.shootCooldown = 0.45 + Math.random() * 0.55;
    } else if (ai.shootCooldown <= 0 && realDist < 580 && hasLOS) {
      ai.aimHold = 0.16 + Math.random() * 0.22;
      input.s = true;
      const ang = Math.atan2(enemyDy, enemyDx);
      input.x = Math.cos(ang);
      input.y = Math.sin(ang);
    }
  } else if (ai.aimHold > 0) {
    ai.aimHold = 0;
    input.s = false;
  }

  return input;
}
