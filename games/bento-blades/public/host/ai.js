// Smart AI bots for Bento Blades — supports Bento Brawl, Golden Dumpling & Co-Op Chef's Rush

import { TABLE, PLAYER_R } from "../shared/constants.js";
import { clamp, normAngle } from "/shared/math.js";

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function segmentBlocked(ax, ay, bx, by, rects) {
  const steps = 8;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    for (const r of rects) {
      if (x >= r.x - 6 && x <= r.x + r.w + 6 && y >= r.y - 6 && y <= r.y + r.h + 6) return true;
    }
  }
  return false;
}

export function computeBotInput(bot, engine, dt) {
  const mem = bot.ai || (bot.ai = {
    thinkTimer: 0,
    wanderAng: Math.random() * Math.PI * 2,
    chargeGoal: 0,
    charging: false,
    strafeDir: Math.random() < 0.5 ? 1 : -1,
    skill: 0.72 + (bot.slot % 4) * 0.08,
  });

  mem.thinkTimer -= dt;
  if (mem.thinkTimer <= 0) {
    mem.thinkTimer = 0.25 + Math.random() * 0.35;
    if (Math.random() < 0.3) mem.strafeDir *= -1;
    mem.wanderAng += (Math.random() - 0.5) * 1.4;
  }

  let mx = 0;
  let my = 0;
  let act = false;
  let dash = false;

  const solidRects = engine.getSolidWalls();
  const arena = engine.arena;
  const inset = engine.suddenDeathInset || 0;

  // 1. Incoming projectile / blade threat detection (parry or dash dodge!)
  let closestThreat = null;
  let closestThreatDist = 175;
  for (const b of engine.blades) {
    if (b.ownerId === bot.id) continue;
    if (b.state !== "fly" && b.state !== "return" && b.state !== "recall") continue;
    const d = dist(bot.x, bot.y, b.x, b.y);
    if (d < closestThreatDist) {
      const toBotX = bot.x - b.x;
      const toBotY = bot.y - b.y;
      const dot = toBotX * b.vx + toBotY * b.vy;
      if (dot > 0) {
        closestThreatDist = d;
        closestThreat = b;
      }
    }
  }
  for (const proj of engine.enemyShots) {
    const d = dist(bot.x, bot.y, proj.x, proj.y);
    if (d < closestThreatDist) {
      const dot = (bot.x - proj.x) * proj.vx + (bot.y - proj.y) * proj.vy;
      if (dot > 0) {
        closestThreatDist = d;
        closestThreat = proj;
      }
    }
  }

  if (closestThreat) {
    const angToThreat = Math.atan2(closestThreat.y - bot.y, closestThreat.x - bot.x);
    if (closestThreatDist < 76 && bot.bladesHeld > 0 && bot.slashCooldown <= 0 && !bot.charging && Math.random() < mem.skill) {
      // Face incoming blade and quick-cleave parry!
      mx = Math.cos(angToThreat);
      my = Math.sin(angToThreat);
      return { sx: mx, sy: my, act: true, dash: false };
    }
    if (closestThreatDist < 110 && bot.dashCooldown <= 0) {
      // Sideways dodge dash!
      const perp = angToThreat + (Math.PI / 2) * mem.strafeDir;
      return { sx: Math.cos(perp), sy: Math.sin(perp), act: false, dash: true };
    }
    // Sidestep
    const perp = angToThreat + (Math.PI / 2) * mem.strafeDir;
    mx += Math.cos(perp) * 1.4;
    my += Math.sin(perp) * 1.4;
  }

  // 2. Avoid Sudden Death border & active Hibachi heat & Boss Chop Lanes
  const margin = 58 + inset;
  if (bot.x < TABLE.left + margin) mx += 1.6;
  if (bot.x > TABLE.right - margin) mx -= 1.6;
  if (bot.y < TABLE.top + margin) my += 1.6;
  if (bot.y > TABLE.bottom - margin) my -= 1.6;

  if (arena.hibachi && engine.hibachiState !== "cool") {
    const h = arena.hibachi;
    const hcx = h.x + h.w / 2;
    const hcy = h.y + h.h / 2;
    if (bot.x > h.x - 30 && bot.x < h.x + h.w + 30 && bot.y > h.y - 30 && bot.y < h.y + h.h + 30) {
      const away = Math.atan2(bot.y - hcy, bot.x - hcx);
      mx += Math.cos(away) * 2.2;
      my += Math.sin(away) * 2.2;
      if (engine.hibachiState === "hot" && bot.dashCooldown <= 0) dash = true;
    }
  }

  for (const lane of engine.telegraphs) {
    const dx = Math.abs(bot.x - lane.cx);
    const dy = Math.abs(bot.y - lane.cy);
    if (dx < lane.w / 2 + 28 && dy < lane.h / 2 + 28) {
      if (lane.w > lane.h) my += bot.y < lane.cy ? -2.4 : 2.4;
      else mx += bot.x < lane.cx ? -2.4 : 2.4;
      if (bot.dashCooldown <= 0 && lane.timer < 0.35) dash = true;
    }
  }

  // 3. Pick primary objective target based on mode
  let target = null;
  let targetKind = "none";

  // Co-Op priority 1: Re-Plate downed human or bot teammates!
  if (engine.mode === "coop") {
    let bestDown = null;
    let bestDownD = Infinity;
    for (const p of engine.players.values()) {
      if (p.id === bot.id || p.alive || !p.needsRevive) continue;
      const d = dist(bot.x, bot.y, p.x, p.y);
      if (d < bestDownD) {
        bestDownD = d;
        bestDown = p;
      }
    }
    if (bestDown) {
      target = bestDown;
      targetKind = "revive";
    }
  }

  // Golden Dumpling priority: grab dropped dumpling or hunt carrier!
  if (!target && engine.mode === "dumpling" && engine.dumpling) {
    const dp = engine.dumpling;
    if (!dp.holderId) {
      target = dp;
      targetKind = "dumpling";
    } else if (dp.holderId === bot.id) {
      targetKind = "keepaway";
    } else {
      const holder = engine.players.get(dp.holderId);
      if (holder && holder.alive) {
        target = holder;
        targetKind = "foe";
      }
    }
  }

  // If unarmed, consider recalling blade (especially if enemy is between bot & blade!)
  const myBlades = engine.blades.filter((b) => b.ownerId === bot.id);
  if (bot.bladesHeld === 0 && myBlades.length > 0) {
    const b = myBlades[0];
    // Detonate popcorn bomb near enemies!
    if (bot.powers.includes("bomb") && b.state === "fly" && !b.bombUsed) {
      const enemies = engine.mode === "coop" ? engine.enemies : [...engine.players.values()].filter((p) => p.id !== bot.id && p.alive);
      if (enemies.some((e) => dist(b.x, b.y, e.x, e.y) < 110)) {
        return { sx: mx, sy: my, act: true, dash: false };
      }
    }
    if (b.state === "stuck" || (b.state === "return" && dist(bot.x, bot.y, b.x, b.y) > 130)) {
      // Recall immediately!
      act = true;
    }
  }

  // Look for nearby unopened steamer crates if we have room for power-ups
  if (!target && targetKind !== "keepaway" && bot.powers.length < 3) {
    let bestCrate = null;
    let bestCD = 260;
    for (const c of engine.crates) {
      const d = dist(bot.x, bot.y, c.x, c.y);
      if (d < bestCD) {
        bestCD = d;
        bestCrate = c;
      }
    }
    if (bestCrate) {
      target = bestCrate;
      targetKind = "crate";
    }
  }

  // Otherwise pick nearest foe (players in PvP, enemies/boss in Co-Op)
  if (!target && targetKind !== "keepaway") {
    const foes = engine.mode === "coop"
      ? engine.enemies
      : [...engine.players.values()].filter((p) => p.id !== bot.id && p.alive);
    let bestD = Infinity;
    for (const f of foes) {
      const d = dist(bot.x, bot.y, f.x, f.y);
      if (d < bestD) {
        bestD = d;
        target = f;
        targetKind = "foe";
      }
    }
  }

  // 4. Execute movement & attacks toward objective
  if (targetKind === "keepaway") {
    // Run away from nearest pursuer while weaving
    let nearestFoe = null;
    let bestD = Infinity;
    for (const p of engine.players.values()) {
      if (p.id === bot.id || !p.alive) continue;
      const d = dist(bot.x, bot.y, p.x, p.y);
      if (d < bestD) { bestD = d; nearestFoe = p; }
    }
    if (nearestFoe) {
      const away = Math.atan2(bot.y - nearestFoe.y, bot.x - nearestFoe.x);
      mx += Math.cos(away + mem.strafeDir * 0.45);
      my += Math.sin(away + mem.strafeDir * 0.45);
      if (bestD < 75 && bot.bladesHeld > 0 && bot.slashCooldown <= 0) {
        // Quick defensive cleave toward pursuer!
        const toFoe = Math.atan2(nearestFoe.y - bot.y, nearestFoe.x - bot.x);
        return { sx: Math.cos(toFoe), sy: Math.sin(toFoe), act: true, dash: false };
      }
      if (bestD < 130 && bot.dashCooldown <= 0) dash = true;
    } else {
      mx += Math.cos(mem.wanderAng);
      my += Math.sin(mem.wanderAng);
    }
  } else if (target) {
    const d = dist(bot.x, bot.y, target.x, target.y);
    const leadT = targetKind === "foe" ? clamp(d / 820, 0, 0.35) : 0;
    const tx = target.x + (target.vx || 0) * leadT;
    const ty = target.y + (target.vy || 0) * leadT;
    const ang = Math.atan2(ty - bot.y, tx - bot.x);

    if (targetKind === "revive" || targetKind === "dumpling") {
      mx += Math.cos(ang) * 1.4;
      my += Math.sin(ang) * 1.4;
      if (d < 130 && d > 36 && bot.dashCooldown <= 0) dash = true;
    } else if (targetKind === "crate") {
      mx += Math.cos(ang);
      my += Math.sin(ang);
      if (d < 56 && bot.bladesHeld > 0 && bot.slashCooldown <= 0) {
        return { sx: Math.cos(ang), sy: Math.sin(ang), act: true, dash: false };
      }
    } else if (targetKind === "foe") {
      const blocked = segmentBlocked(bot.x, bot.y, target.x, target.y, solidRects);

      // Continue an active throw charge
      if (mem.charging && bot.charging) {
        mx = Math.cos(ang);
        my = Math.sin(ang);
        if (bot.chargeTime >= mem.chargeGoal || d < 85) {
          mem.charging = false;
          act = false; // release to throw!
        } else {
          act = true; // keep holding
        }
      } else {
        mem.charging = false;
        // Close range: quick cleave or ghost-dash slice!
        const reach = (target.r || PLAYER_R) + 46;
        if (d < reach && bot.bladesHeld > 0 && bot.slashCooldown <= 0) {
          return { sx: Math.cos(ang), sy: Math.sin(ang), act: true, dash: false };
        }
        if (bot.powers.includes("ghost") && d < 145 && d > 55 && bot.dashCooldown <= 0 && !blocked) {
          return { sx: Math.cos(ang), sy: Math.sin(ang), act: false, dash: true };
        }
        // Mid/long range: start charging a curved throw if line of sight is decent
        if (!blocked && d > 115 && d < 520 && bot.bladesHeld > 0 && bot.slashCooldown <= 0 && Math.random() < 0.055) {
          mem.charging = true;
          mem.chargeGoal = clamp(0.2 + (d / 750) * 0.36, 0.22, 0.56);
          return { sx: Math.cos(ang), sy: Math.sin(ang), act: true, dash: false };
        }

        // Approach or strafe nicely
        const desireDist = bot.bladesHeld > 0 ? 150 : 210;
        if (d > desireDist) {
          mx += Math.cos(ang) + Math.cos(ang + mem.strafeDir * 1.1) * 0.35;
          my += Math.sin(ang) + Math.sin(ang + mem.strafeDir * 1.1) * 0.35;
        } else {
          mx += Math.cos(ang + mem.strafeDir * 1.45);
          my += Math.sin(ang + mem.strafeDir * 1.45);
        }
      }
    }
  } else {
    mx += Math.cos(mem.wanderAng);
    my += Math.sin(mem.wanderAng);
  }

  // 5. Gentle wall obstacle steering repulsion so bots glide cleanly around corners
  for (const r of solidRects) {
    const nearX = clamp(bot.x, r.x, r.x + r.w);
    const nearY = clamp(bot.y, r.y, r.y + r.h);
    const dx = bot.x - nearX;
    const dy = bot.y - nearY;
    const d = Math.hypot(dx, dy);
    if (d > 0.01 && d < PLAYER_R + 22) {
      const push = ((PLAYER_R + 22 - d) / 22) * 1.35;
      mx += (dx / d) * push;
      my += (dy / d) * push;
    }
  }

  // Normalize stick vector cleanly
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }

  // If currently charging, keep facing target cleanly
  if (bot.charging && target) {
    const ang = Math.atan2(target.y - bot.y, target.x - bot.x);
    const diff = normAngle(ang - Math.atan2(my, mx));
    if (Math.abs(diff) > 0.1) {
      mx = Math.cos(ang);
      my = Math.sin(ang);
    }
  }

  return { sx: mx, sy: my, act, dash };
}
