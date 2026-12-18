// Smart AI Starfighter & Co-Op Wingman Brain for Stardrift

import { wrapDelta } from "/shared/math.js";
import { WORLD_W, WORLD_H } from "../shared/constants.js";

export function updateBotInput(bot, engine, dt) {
  if (!bot.ai) {
    bot.ai = {
      orbitDir: Math.random() < 0.5 ? -1 : 1,
      orbitTimer: 1.5 + Math.random() * 2,
      fireCd: 0.25 + Math.random() * 0.35,
      deflectSkill: 0.35 + Math.random() * 0.35,
    };
  }
  const ai = bot.ai;
  ai.orbitTimer -= dt;
  ai.fireCd -= dt;
  if (ai.orbitTimer <= 0) {
    ai.orbitDir = -ai.orbitDir;
    ai.orbitTimer = 1.6 + Math.random() * 2.2;
  }

  const input = { x: 0, y: 0, fire: false, dash: false };
  const isCoop = engine.mode === "boss";

  // 1. Ejected Spacesuit Pilot AI: dodge threats & seek allies in Co-Op!
  if (bot.state === "pilot") {
    let avoidX = 0, avoidY = 0;
    for (const p of engine.players.values()) {
      if (p.id === bot.id || p.state !== "ship") continue;
      const dx = wrapDelta(bot.x - p.x, WORLD_W);
      const dy = wrapDelta(bot.y - p.y, WORLD_H);
      const d = Math.hypot(dx, dy) || 1;
      if (isCoop) {
        // Fly TOWARD allied ship for an instant rescue!
        avoidX -= (dx / d) * 1.4;
        avoidY -= (dy / d) * 1.4;
      } else if (d < 280) {
        avoidX += (dx / d) * (280 - d) / 100;
        avoidY += (dy / d) * (280 - d) / 100;
      }
    }
    for (const b of engine.bullets) {
      if (b.owner === bot.id) continue;
      const dx = wrapDelta(bot.x - b.x, WORLD_W);
      const dy = wrapDelta(bot.y - b.y, WORLD_H);
      const d = Math.hypot(dx, dy);
      if (d < 130) {
        // Dodge perpendicular to bullet velocity
        avoidX += -b.vy / 250;
        avoidY += b.vx / 250;
      }
    }
    const well = engine.sector.gravityWell || engine.sector.solarCore;
    if (well) {
      const dx = bot.x - well.x, dy = bot.y - well.y, d = Math.hypot(dx, dy) || 1;
      if (d < 190) { avoidX += (dx / d) * 3; avoidY += (dy / d) * 3; }
    }
    const len = Math.hypot(avoidX, avoidY);
    if (len > 0.05) { input.x = avoidX / len; input.y = avoidY / len; }
    else { input.x = Math.cos(engine.worldTime * 2 + bot.slot); input.y = Math.sin(engine.worldTime * 2 + bot.slot); }
    return input;
  }

  // 2. Immediate threat avoidance (Black Hole / Solar Core / Incoming Bolts)
  const well = engine.sector.gravityWell || engine.sector.solarCore;
  if (well) {
    const dx = bot.x - well.x, dy = bot.y - well.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < 175) {
      const tx = -dy / d * ai.orbitDir;
      const ty = dx / d * ai.orbitDir;
      input.x = (dx / d) * 0.8 + tx * 0.6;
      input.y = (dy / d) * 0.8 + ty * 0.6;
      if (d < 105 && bot.dashCd <= 0) input.dash = true;
      return input;
    }
  }

  // Dash-Deflect incoming lethal bolts!
  if (bot.dashCd <= 0 && bot.dashTimer <= 0) {
    for (const b of engine.bullets) {
      if (b.owner === bot.id || (isCoop && !b.fromBoss)) continue;
      const dx = wrapDelta(bot.x - b.x, WORLD_W);
      const dy = wrapDelta(bot.y - b.y, WORLD_H);
      const d = Math.hypot(dx, dy);
      if (d < 86) {
        const spd = Math.hypot(b.vx, b.vy) || 1;
        if ((dx * b.vx + dy * b.vy) / (d * spd) > 0.72 && Math.random() < ai.deflectSkill) {
          input.x = -dx / d;
          input.y = -dy / d;
          input.dash = true;
          return input;
        }
      }
    }
  }

  // 3. Pick Target (Co-Op: rescue ejected teammate > attack boss/drones; Heist: cores/asteroids; Dogfight: ejected pilots > rival ships)
  let targetX = null, targetY = null, shootTarget = false, preferredDist = 220;

  if (isCoop) {
    // Priority 1: Rescue an ejected ally!
    for (const p of engine.players.values()) {
      if (p.id !== bot.id && p.state === "pilot") {
        targetX = p.x; targetY = p.y; preferredDist = 0; shootTarget = false; break;
      }
    }
    // Priority 2: Weapon pickup if empty
    if (targetX === null && !bot.weapon) {
      for (const pk of engine.pickups) {
        if (pk.kind === "weapon" && Math.hypot(pk.x - bot.x, pk.y - bot.y) < 240) {
          targetX = pk.x; targetY = pk.y; preferredDist = 0; break;
        }
      }
    }
    // Priority 3: Nearest boss drone or Dreadnought Titan!
    if (targetX === null) {
      let bestDrone = null, bestD = 260;
      for (const dr of engine.drones) {
        const d = Math.hypot(dr.x - bot.x, dr.y - bot.y);
        if (d < bestD) { bestD = d; bestDrone = dr; }
      }
      if (bestDrone) {
        targetX = bestDrone.x; targetY = bestDrone.y; shootTarget = true; preferredDist = 180;
      } else if (engine.boss && engine.boss.hp > 0) {
        targetX = engine.boss.x; targetY = engine.boss.y; shootTarget = true; preferredDist = 265;
      }
    }
  } else {
    // Competitive modes (Dogfight & Star Heist)
    if (engine.mode === "heist") {
      // Grab nearby Star Cores first!
      let bestCore = null, bestCd = 290;
      for (const pk of engine.pickups) {
        const d = Math.hypot(wrapDelta(pk.x - bot.x, WORLD_W), wrapDelta(pk.y - bot.y, WORLD_H));
        if (d < bestCd) { bestCd = d; bestCore = pk; }
      }
      if (bestCore) { targetX = bestCore.x; targetY = bestCore.y; preferredDist = 0; }
    }

    // Grab nearby special weapon pickup
    if (targetX === null && !bot.weapon) {
      for (const pk of engine.pickups) {
        if (pk.kind === "weapon" && Math.hypot(wrapDelta(pk.x - bot.x, WORLD_W), wrapDelta(pk.y - bot.y, WORLD_H)) < 210) {
          targetX = pk.x; targetY = pk.y; preferredDist = 0; break;
        }
      }
    }

    // Hunt ejected rival pilots (top priority in Dogfight!) or rival ships
    if (targetX === null) {
      let bestP = null, bestScore = Infinity;
      for (const p of engine.players.values()) {
        if (p.id === bot.id || p.state === "dead") continue;
        const d = Math.hypot(wrapDelta(p.x - bot.x, WORLD_W), wrapDelta(p.y - bot.y, WORLD_H));
        const weight = p.state === "pilot" ? d * 0.45 : d;
        if (weight < bestScore) { bestScore = weight; bestP = p; }
      }
      if (bestP) {
        targetX = bestP.x + bestP.vx * 0.16;
        targetY = bestP.y + bestP.vy * 0.16;
        shootTarget = true;
        preferredDist = bestP.state === "pilot" ? 0 : 210;
      } else if (engine.asteroids.length > 0) {
        const ast = engine.asteroids[0];
        targetX = ast.x; targetY = ast.y; shootTarget = true; preferredDist = 175;
      }
    }
  }

  if (targetX !== null) {
    const dx = isCoop ? (targetX - bot.x) : wrapDelta(targetX - bot.x, WORLD_W);
    const dy = isCoop ? (targetY - bot.y) : wrapDelta(targetY - bot.y, WORLD_H);
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist, uy = dy / dist;

    if (preferredDist === 0 || dist > preferredDist + 40) {
      input.x = ux; input.y = uy;
    } else if (dist < preferredDist - 45) {
      input.x = -ux * 0.65 - uy * ai.orbitDir * 0.75;
      input.y = -uy * 0.65 + ux * ai.orbitDir * 0.75;
    } else {
      // Strafe-orbit target while keeping nose roughly aimed at target!
      input.x = ux * 0.45 - uy * ai.orbitDir * 0.85;
      input.y = uy * 0.45 + ux * ai.orbitDir * 0.85;
    }

    // Fire when nose is lined up with target
    if (shootTarget && ai.fireCd <= 0 && dist < 560) {
      const aimDot = ux * Math.cos(bot.angle) + uy * Math.sin(bot.angle);
      if (aimDot > 0.86) {
        input.fire = true;
        ai.fireCd = 0.24 + Math.random() * 0.22;
      } else if (dist < 420 && Math.random() < 0.08) {
        // Turn directly toward target to line up shot
        input.x = ux; input.y = uy;
      }
    }
  }

  // Normalize stick vector
  const len = Math.hypot(input.x, input.y);
  if (len > 1) { input.x /= len; input.y /= len; }
  return input;
}
