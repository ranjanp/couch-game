// 1280x720 Canvas 2D diorama renderer for Bento Blades

import {
  WORLD_W, WORLD_H, TABLE, PLAYER_R, BLADE_R, POWERUP_MAP,
} from "../shared/constants.js";
import { drawCenterBanner } from "/shared/fx.js";

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function renderBento(ctx, engine) {
  const arena = engine.arena;
  const th = arena.theme;
  const t = engine.worldTime;

  ctx.save();

  // Outer kitchen tabletop background
  ctx.fillStyle = th.outerBg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Subtle camera shake transform
  if (engine.fx.camShake > 0.2) {
    const sx = (Math.random() - 0.5) * engine.fx.camShake * 1.4;
    const sy = (Math.random() - 0.5) * engine.fx.camShake * 1.4;
    ctx.translate(sx, sy);
  }

  // Decorative outer tabletop props (outside playable border — pure cozy diorama charm)
  drawOuterProps(ctx, th, t);

  // Beveled Wooden Table Frame
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.58)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  roundRect(ctx, TABLE.left - 18, TABLE.top - 18, TABLE.w + 36, TABLE.h + 36, 24);
  ctx.fillStyle = th.frameWood;
  ctx.fill();
  ctx.restore();

  roundRect(ctx, TABLE.left - 18, TABLE.top - 18, TABLE.w + 36, TABLE.h + 36, 24);
  ctx.lineWidth = 4;
  ctx.strokeStyle = th.frameTrim;
  ctx.stroke();

  // Playable Tabletop Surface (clipped cleanly)
  ctx.save();
  roundRect(ctx, TABLE.left, TABLE.top, TABLE.w, TABLE.h, 12);
  ctx.clip();

  drawTableSurface(ctx, th);
  drawArenaFloorFeatures(ctx, engine, t);
  drawSplatters(ctx, engine.splatters);
  drawFirePatches(ctx, engine.firePatches, t);
  drawTelegraphs(ctx, engine.telegraphs, t);

  // Sudden Death sizzling shrink border
  if (engine.suddenDeathInset > 0.5) {
    drawSuddenDeathBorder(ctx, engine.suddenDeathInset, t);
  }

  // Sliced halves & rolling avocado pits (on tabletop beneath living snacks)
  drawSlicedHalves(ctx, engine);
  drawAvocadoPits(ctx, engine.avocadoPits);

  // Co-Op revive beacons for downed teammates
  if (engine.mode === "coop") {
    drawReviveRings(ctx, engine, t);
  }

  // Solid 2.5D walls, pocket gates & bamboo bumpers
  drawWallsAndGates(ctx, engine);
  drawBumpers(ctx, engine);

  // Steamer power-up crates
  drawCrates(ctx, engine.crates, t);

  // Explosive decoys
  drawDecoys(ctx, engine.decoys, t);

  // Dash afterimages
  drawAfterimages(ctx, engine.afterimages);

  // Golden Dumpling (if loose on the table)
  if (engine.dumpling && !engine.dumpling.holderId) {
    drawGoldenDumpling(ctx, engine.dumpling.x, engine.dumpling.y, t, false);
  }

  // Charge trajectory previews (underneath fighters for crisp sightlines)
  for (const p of engine.players.values()) {
    if (p.alive && p.charging && p.chargeTime > 0.08) {
      drawThrowPreview(ctx, p);
    }
  }

  // Co-Op enemies & boss
  for (const e of engine.enemies) {
    drawEnemy(ctx, e, t);
  }

  // Living food fighters sorted by Y for natural 2.5D overlap
  const sortedPlayers = [...engine.players.values()]
    .filter((p) => p.alive)
    .sort((a, b) => a.y - b.y);
  for (const p of sortedPlayers) {
    drawFighter(ctx, p, engine, t);
  }

  // Sweeping cleave arcs
  drawSlashArcs(ctx, engine.slashArcs);

  // Boomerangs, trails & telekinetic recall ribbons
  drawBlades(ctx, engine, t);

  // Enemy projectiles
  drawEnemyShots(ctx, engine.enemyShots);

  // World-space particles & shockwaves
  engine.fx.drawWorldFx(ctx);

  ctx.restore(); // end tabletop clip

  // Screen-space flashes, floating callouts & spectator emoji reactions
  engine.fx.drawScreenFx(ctx);

  // Countdown overlay (`3`, `2`, `1`)
  if (engine.phase === "countdown") {
    const num = Math.max(1, Math.ceil(engine.phaseTimer / 0.65));
    const frac = (engine.phaseTimer % 0.65) / 0.65;
    const scale = 0.85 + frac * 0.45;
    ctx.save();
    ctx.translate(WORLD_W / 2, WORLD_H / 2 + 12);
    ctx.scale(scale, scale);
    ctx.textAlign = "center";
    ctx.font = "900 112px 'Trebuchet MS', system-ui, sans-serif";
    ctx.lineWidth = 14;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1d1316";
    ctx.strokeText(String(num), 0, 28);
    ctx.fillStyle = "#ffc83d";
    ctx.fillText(String(num), 0, 28);
    ctx.restore();
  } else if (engine.phase === "round_end") {
    drawCenterBanner(ctx, WORLD_W, WORLD_H, engine.roundBanner, engine.roundBannerColor);
  }

  ctx.restore();
}

function drawOuterProps(ctx, th, t) {
  // Subtle chopsticks on left margin & soy bowl on right margin
  ctx.save();
  ctx.globalAlpha = 0.48;
  // Wooden chopsticks (left side)
  ctx.strokeStyle = "#c99763";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(18, 220); ctx.lineTo(24, 470);
  ctx.moveTo(31, 220); ctx.lineTo(35, 470);
  ctx.stroke();
  // Ceramic chopstick rest
  ctx.fillStyle = th.accent;
  roundRect(ctx, 11, 396, 32, 12, 5);
  ctx.fill();

  // Small teacup & steam (right side)
  ctx.fillStyle = "#f2e7d5";
  ctx.beginPath();
  ctx.arc(1253, 355, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#62b56e";
  ctx.beginPath();
  ctx.arc(1253, 355, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(1253 + Math.sin(t * 2) * 3, 344 - ((t * 10) % 12), 5, 0, Math.PI);
  ctx.stroke();
  ctx.restore();
}

function drawTableSurface(ctx, th) {
  ctx.fillStyle = th.surfaceA;
  ctx.fillRect(TABLE.left, TABLE.top, TABLE.w, TABLE.h);

  if (th.pattern === "wood") {
    const plankH = 68;
    for (let y = TABLE.top, i = 0; y < TABLE.bottom; y += plankH, i++) {
      if (i % 2 === 1) {
        ctx.fillStyle = th.surfaceB;
        ctx.fillRect(TABLE.left, y, TABLE.w, plankH);
      }
      ctx.fillStyle = "rgba(62, 34, 16, 0.08)";
      ctx.fillRect(TABLE.left, y, TABLE.w, 2);
    }
  } else if (th.pattern === "tatami") {
    const w = 192;
    const h = 102;
    ctx.strokeStyle = "rgba(56, 86, 68, 0.14)";
    ctx.lineWidth = 3;
    for (let y = TABLE.top, r = 0; y < TABLE.bottom; y += h, r++) {
      for (let x = TABLE.left, c = 0; x < TABLE.right; x += w, c++) {
        if ((r + c) % 2 === 1) {
          ctx.fillStyle = th.surfaceB;
          ctx.fillRect(x, y, w, h);
        }
        ctx.strokeRect(x, y, w, h);
      }
    }
  } else if (th.pattern === "checker" || th.pattern === "butcher") {
    const s = th.pattern === "butcher" ? 64 : 72;
    for (let y = TABLE.top, r = 0; y < TABLE.bottom; y += s, r++) {
      for (let x = TABLE.left, c = 0; x < TABLE.right; x += s, c++) {
        if ((r + c) % 2 === 1) {
          ctx.fillStyle = th.surfaceB;
          ctx.fillRect(x, y, s, s);
        }
      }
    }
  } else {
    // Courtyard stone tiles
    const s = 96;
    ctx.strokeStyle = "rgba(110, 62, 42, 0.11)";
    ctx.lineWidth = 2;
    for (let y = TABLE.top; y < TABLE.bottom; y += s) {
      for (let x = TABLE.left; x < TABLE.right; x += s) {
        ctx.strokeRect(x + 4, y + 4, s - 8, s - 8);
      }
    }
  }

  // Soft warm vignette along inner table edge
  const grad = ctx.createRadialGradient(TABLE.cx, TABLE.cy, 220, TABLE.cx, TABLE.cy, 680);
  grad.addColorStop(0, "rgba(255, 252, 240, 0.08)");
  grad.addColorStop(1, "rgba(28, 16, 12, 0.16)");
  ctx.fillStyle = grad;
  ctx.fillRect(TABLE.left, TABLE.top, TABLE.w, TABLE.h);
}

function drawArenaFloorFeatures(ctx, engine, t) {
  const arena = engine.arena;

  // 1. Hibachi Cast-Iron Teppan Grill
  if (arena.hibachi) {
    const h = arena.hibachi;
    ctx.save();
    roundRect(ctx, h.x - 8, h.y - 8, h.w + 16, h.h + 16, 16);
    ctx.fillStyle = "#8a8d96";
    ctx.fill();
    ctx.strokeStyle = "#484b54";
    ctx.lineWidth = 3;
    ctx.stroke();

    roundRect(ctx, h.x, h.y, h.w, h.h, 10);
    ctx.fillStyle = engine.hibachiState === "hot"
      ? "#4d1d14"
      : engine.hibachiState === "warn"
        ? "#3d261f"
        : "#2a2c32";
    ctx.fill();

    // Grill sear lines
    ctx.strokeStyle = engine.hibachiState === "hot"
      ? "rgba(255, 118, 46, 0.65)"
      : engine.hibachiState === "warn"
        ? `rgba(255, 175, 56, ${0.3 + 0.3 * Math.sin(t * 14)})`
        : "rgba(255,255,255,0.06)";
    ctx.lineWidth = 4;
    for (let y = h.y + 22; y < h.y + h.h - 14; y += 22) {
      ctx.beginPath();
      ctx.moveTo(h.x + 14, y);
      ctx.lineTo(h.x + h.w - 14, y);
      ctx.stroke();
    }

    if (engine.hibachiState === "hot") {
      const glow = ctx.createRadialGradient(h.x + h.w / 2, h.y + h.h / 2, 10, h.x + h.w / 2, h.y + h.h / 2, h.w * 0.62);
      glow.addColorStop(0, `rgba(255, 108, 36, ${0.36 + 0.1 * Math.sin(t * 16)})`);
      glow.addColorStop(1, "rgba(255, 70, 20, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(h.x, h.y, h.w, h.h);
    } else if (engine.hibachiState === "warn") {
      ctx.font = "900 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = `rgba(255, 206, 86, ${0.55 + 0.45 * Math.sin(t * 16)})`;
      ctx.fillText("🔥 HEATING UP 🔥", h.x + h.w / 2, h.y + h.h / 2 + 6);
    }
    ctx.restore();
  }

  // 2. Kaiten Sushi Conveyor Belt Loop
  for (const c of arena.conveyors) {
    ctx.save();
    ctx.fillStyle = "#363c42";
    ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.strokeStyle = "#8a949e";
    ctx.lineWidth = 3;
    ctx.strokeRect(c.x + 1, c.y + 1, c.w - 2, c.h - 2);

    ctx.beginPath();
    ctx.rect(c.x + 3, c.y + 3, c.w - 6, c.h - 6);
    ctx.clip();

    const horiz = Math.abs(c.vx) > Math.abs(c.vy);
    const dir = horiz ? Math.sign(c.vx) : Math.sign(c.vy);
    const spacing = 36;
    const offset = ((t * 132 * dir) % spacing + spacing) % spacing;

    ctx.fillStyle = "#4d555e";
    ctx.strokeStyle = "rgba(155, 247, 191, 0.35)";
    ctx.lineWidth = 2.5;
    if (horiz) {
      for (let x = c.x - spacing + offset; x < c.x + c.w + spacing; x += spacing) {
        ctx.fillRect(x, c.y + 5, 24, c.h - 10);
        // Directional chevron
        const cx = x + 12;
        const cy = c.y + c.h / 2;
        ctx.beginPath();
        ctx.moveTo(cx - dir * 5, cy - 8);
        ctx.lineTo(cx + dir * 5, cy);
        ctx.lineTo(cx - dir * 5, cy + 8);
        ctx.stroke();
      }
    } else {
      for (let y = c.y - spacing + offset; y < c.y + c.h + spacing; y += spacing) {
        ctx.fillRect(c.x + 5, y, c.w - 10, 24);
        const cx = c.x + c.w / 2;
        const cy = y + 12;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy - dir * 5);
        ctx.lineTo(cx, cy + dir * 5);
        ctx.lineTo(cx + 8, cy - dir * 5);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3. Dim Sum Steam Vent Grates
  for (const v of arena.vents) {
    ctx.save();
    ctx.fillStyle = "#4f3a2c";
    ctx.beginPath();
    ctx.arc(v.x, v.y, v.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = engine.ventActive ? "#ffffff" : "#c89643";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    for (let s = -18; s <= 18; s += 12) {
      ctx.beginPath();
      ctx.moveTo(v.x - 24, v.y + s);
      ctx.lineTo(v.x + 24, v.y + s);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Sorbet Parlor Glossy Frozen Ice Zones
  for (const z of arena.iceZones) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(z.x, z.y, z.rx, z.ry, 0, 0, Math.PI * 2);
    const grad = ctx.createRadialGradient(z.x - z.rx * 0.2, z.y - z.ry * 0.2, 12, z.x, z.y, Math.max(z.rx, z.ry));
    grad.addColorStop(0, "rgba(210, 248, 255, 0.78)");
    grad.addColorStop(1, "rgba(128, 218, 245, 0.56)");
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Crisp diagonal specular glints
    ctx.strokeStyle = "rgba(255, 255, 255, 0.52)";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(z.x - z.rx * 0.45, z.y - z.ry * 0.25);
    ctx.lineTo(z.x - z.rx * 0.15, z.y - z.ry * 0.52);
    ctx.moveTo(z.x + z.rx * 0.1, z.y + z.ry * 0.45);
    ctx.lineTo(z.x + z.rx * 0.36, z.y + z.ry * 0.2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Linked Portal Freezers
  for (const port of arena.portals) {
    ctx.save();
    ctx.translate(port.x, port.y);
    ctx.fillStyle = "#181d33";
    ctx.beginPath();
    ctx.arc(0, 0, port.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(t * 2.8);
    ctx.strokeStyle = port.color;
    ctx.lineWidth = 5;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, port.r - 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.rotate(-t * 5.2);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(0, 0, port.r * 0.52, 0, Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Butcher Block Floor Switches
  for (const sw of arena.switches) {
    ctx.save();
    ctx.fillStyle = "#4d3826";
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.r + 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = engine.gatesOpen ? "#4ef5a3" : "#ff6b4a";
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.r - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#201518";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#1b1414";
    ctx.font = "900 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(engine.gatesOpen ? "OPEN" : "SHUT", sw.x, sw.y + 4);
    ctx.restore();
  }
}

function drawSplatters(ctx, splatters) {
  for (const s of splatters) {
    ctx.save();
    ctx.globalAlpha = 0.56;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 5; k++) {
      const a = s.seed + k * 1.28;
      const d = s.r * (0.7 + ((k * 37) % 10) * 0.06);
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, s.r * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawFirePatches(ctx, patches, t) {
  for (const f of patches) {
    const a = Math.min(1, f.life / 0.5);
    ctx.save();
    ctx.globalAlpha = a * 0.85;
    const rad = f.r * (0.9 + 0.14 * Math.sin(t * 22 + f.x));
    const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, rad);
    g.addColorStop(0, "#fff294");
    g.addColorStop(0.55, "#ff6832");
    g.addColorStop(1, "rgba(255, 60, 20, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawTelegraphs(ctx, telegraphs, t) {
  for (const lane of telegraphs) {
    const prog = 1 - lane.timer / lane.maxTimer;
    ctx.save();
    ctx.fillStyle = `rgba(255, 64, 88, ${0.14 + prog * 0.35})`;
    ctx.fillRect(lane.cx - lane.w / 2, lane.cy - lane.h / 2, lane.w, lane.h);

    ctx.strokeStyle = `rgba(255, 224, 96, ${0.65 + 0.35 * Math.sin(t * 30)})`;
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(lane.cx - lane.w / 2 + 2, lane.cy - lane.h / 2 + 2, lane.w - 4, lane.h - 4);
    ctx.setLineDash([]);

    // Tightening inner danger bar
    const innerScale = 1 - prog;
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    if (lane.w > lane.h) {
      ctx.fillRect(lane.cx - lane.w / 2, lane.cy - (lane.h * innerScale) / 2, lane.w, lane.h * innerScale);
    } else {
      ctx.fillRect(lane.cx - (lane.w * innerScale) / 2, lane.cy - lane.h / 2, lane.w * innerScale, lane.h);
    }
    ctx.restore();
  }
}

function drawSuddenDeathBorder(ctx, inset, t) {
  ctx.save();
  const pulse = 0.36 + 0.14 * Math.sin(t * 14);
  ctx.fillStyle = `rgba(255, 58, 42, ${pulse})`;
  ctx.fillRect(TABLE.left, TABLE.top, TABLE.w, inset);
  ctx.fillRect(TABLE.left, TABLE.bottom - inset, TABLE.w, inset);
  ctx.fillRect(TABLE.left, TABLE.top + inset, inset, TABLE.h - inset * 2);
  ctx.fillRect(TABLE.right - inset, TABLE.top + inset, inset, TABLE.h - inset * 2);

  ctx.strokeStyle = "#ffe066";
  ctx.lineWidth = 3.5;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(TABLE.left + inset, TABLE.top + inset, TABLE.w - inset * 2, TABLE.h - inset * 2);
  ctx.setLineDash([]);
  ctx.restore();
}

function drawWallsAndGates(ctx, engine) {
  const th = engine.arena.theme;

  // Sliding gates first (so they tuck smoothly beneath static walls!)
  for (const g of engine.arena.gates) {
    const r = engine.getGateRect(g);
    drawBevelWall(ctx, r, "#9b6b3c", "#54371c", "#d9a973", true);
  }

  for (const r of engine.arena.walls) {
    drawBevelWall(ctx, r, th.wallTop, th.wallSide, th.wallHi, false);
  }
}

function drawBevelWall(ctx, r, topCol, sideCol, hiCol, isGate) {
  ctx.save();
  // Grounded drop shadow
  ctx.fillStyle = "rgba(18, 10, 8, 0.28)";
  roundRect(ctx, r.x + 6, r.y + 10, r.w, r.h, 8);
  ctx.fill();

  // 2.5D dark front lip
  roundRect(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = sideCol;
  ctx.fill();

  // Top face raised cleanly
  roundRect(ctx, r.x, r.y, r.w, Math.max(10, r.h - 9), 8);
  ctx.fillStyle = topCol;
  ctx.fill();

  // Crisp top highlight rim
  ctx.strokeStyle = hiCol;
  ctx.lineWidth = 2.5;
  roundRect(ctx, r.x + 2, r.y + 2, r.w - 4, Math.max(6, r.h - 12), 6);
  ctx.stroke();

  if (isGate) {
    // Brass rivets on sliding chopping gate
    ctx.fillStyle = "#ffc83d";
    ctx.beginPath();
    ctx.arc(r.x + r.w / 2, r.y + 16, 4, 0, Math.PI * 2);
    ctx.arc(r.x + r.w / 2, r.y + r.h - 24, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBumpers(ctx, engine) {
  for (let i = 0; i < engine.arena.bumpers.length; i++) {
    const bm = engine.arena.bumpers[i];
    const bounce = 1 + (engine.bumperHits[i] || 0) * 0.22;
    ctx.save();
    ctx.translate(bm.x, bm.y);
    ctx.scale(bounce, bounce);

    ctx.fillStyle = "rgba(0,0,0,0.26)";
    ctx.beginPath();
    ctx.arc(4, 7, bm.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#2d6b38";
    ctx.beginPath();
    ctx.arc(0, 0, bm.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = bm.color;
    ctx.beginPath();
    ctx.arc(0, -2, bm.r - 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#ffc83d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -2, bm.r - 12, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#e8ffda";
    ctx.beginPath();
    ctx.arc(-8, -10, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCrates(ctx, crates, t) {
  for (const c of crates) {
    const info = POWERUP_MAP[c.powerId];
    const bob = Math.sin(c.bob) * 3;
    ctx.save();
    ctx.translate(c.x, c.y + bob);

    // Warm golden aura ring
    ctx.strokeStyle = info.color;
    ctx.globalAlpha = 0.45 + 0.25 * Math.sin(t * 7 + c.x);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, c.r + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.26)";
    ctx.beginPath();
    ctx.ellipse(0, c.r - 2 - bob * 0.5, c.r * 0.9, c.r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bamboo steamer basket
    ctx.fillStyle = "#c99658";
    ctx.strokeStyle = "#2b1b14";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, c.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#edd09d";
    ctx.beginPath();
    ctx.arc(0, -2, c.r - 5, 0, Math.PI * 2);
    ctx.fill();

    // Colored ribbon badge + icon
    ctx.fillStyle = info.color;
    ctx.beginPath();
    ctx.arc(0, -2, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = "15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(info.icon, 0, -1);
    ctx.restore();
  }
}

function drawDecoys(ctx, decoys, t) {
  for (const dc of decoys) {
    ctx.save();
    ctx.translate(dc.x, dc.y);
    ctx.globalAlpha = 0.85;
    drawFoodBody(ctx, dc.charIdx, dc.colorIdx, 0, false, false, false);
    // Little cheeky bomb wick sparkle!
    ctx.fillStyle = t % 0.25 < 0.12 ? "#ffc83d" : "#ff4757";
    ctx.beginPath();
    ctx.arc(0, -PLAYER_R - 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawAfterimages(ctx, images) {
  for (const a of images) {
    ctx.save();
    ctx.globalAlpha = (a.life / a.maxLife) * 0.42;
    ctx.fillStyle = a.color;
    ctx.beginPath();
    ctx.arc(a.x, a.y, PLAYER_R * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawSlicedHalves(ctx, engine) {
  for (const h of engine.slicedHalves) {
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.angle);
    ctx.globalAlpha = Math.min(1, h.life / 1.5);

    // Clip to top or bottom half along the clean blade cut line!
    ctx.beginPath();
    if (h.side < 0) ctx.rect(-30, -30, 60, 30);
    else ctx.rect(-30, 0, 60, 30);
    ctx.clip();

    drawFoodBody(ctx, h.charIdx, h.colorIdx, 0, true, false, false);

    // Crisp bright cross-section cut edge!
    ctx.strokeStyle = "#fff8ec";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-PLAYER_R, 0);
    ctx.lineTo(PLAYER_R, 0);
    ctx.stroke();
    ctx.restore();
  }
}

function drawAvocadoPits(ctx, pits) {
  for (const pit of pits) {
    ctx.save();
    ctx.translate(pit.x, pit.y);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.arc(2, 4, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#7d4522";
    ctx.strokeStyle = "#2b160b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#b87a4e";
    ctx.beginPath();
    ctx.arc(-2.5, -2.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawReviveRings(ctx, engine, t) {
  for (const p of engine.players.values()) {
    if (p.alive || !p.needsRevive) continue;
    const pulse = 1 + 0.08 * Math.sin(t * 9);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = "rgba(78, 245, 163, 0.16)";
    ctx.beginPath();
    ctx.arc(0, 0, 44 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#4ef5a3";
    ctx.lineWidth = 3.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 44 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (p.reviveProg > 0.02) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.reviveProg));
      ctx.stroke();
    }

    ctx.font = "900 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#121814";
    ctx.strokeText("RE-PLATE!", 0, -48);
    ctx.fillStyle = "#4ef5a3";
    ctx.fillText("RE-PLATE!", 0, -48);
    ctx.restore();
  }
}

function drawThrowPreview(ctx, p) {
  const charge = Math.min(1, Math.max(0, (p.chargeTime - 0.15) / 0.37));
  const len = 140 + charge * 220;
  const side = Math.sin(p.facing) * (TABLE.cx - p.x) - Math.cos(p.facing) * (TABLE.cy - p.y);
  const curveSign = Math.abs(side) > 90 ? Math.sign(side) : p.curveSign;
  const curveBend = curveSign * (44 - charge * 12);

  const fx = Math.cos(p.facing);
  const fy = Math.sin(p.facing);
  const px = -fy;
  const py = fx;

  ctx.save();
  ctx.strokeStyle = charge >= 0.95 ? "#ffc83d" : p.palette.light;
  ctx.lineWidth = 3.5 + charge * 2;
  ctx.globalAlpha = 0.78;
  ctx.setLineDash([9, 8]);
  ctx.beginPath();
  ctx.moveTo(p.x + fx * 26, p.y + fy * 26);
  ctx.quadraticCurveTo(
    p.x + fx * (len * 0.56) + px * curveBend,
    p.y + fy * (len * 0.56) + py * curveBend,
    p.x + fx * len + px * curveBend * 0.35,
    p.y + fy * len + py * curveBend * 0.35
  );
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawFighter(ctx, p, engine, t) {
  const pal = p.palette;
  const bob = Math.sin(p.walkPhase) * 2.2;
  const blink = p.blinkTimer < 0;

  ctx.save();
  ctx.translate(p.x, p.y);

  // Blink gently during spawn invulnerability
  if (p.invuln > 0 && Math.floor(t * 20) % 2 === 0) {
    ctx.globalAlpha = 0.62;
  }

  // Ground shadow
  ctx.fillStyle = "rgba(18, 10, 8, 0.30)";
  ctx.beginPath();
  ctx.ellipse(0, PLAYER_R - 1, PLAYER_R * 0.92, PLAYER_R * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  // Player Accent Aura Ring + Directional Pointer
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 2, PLAYER_R + 6, 0, Math.PI * 2);
  ctx.stroke();

  // Directional aiming chevron on ring
  const ax = Math.cos(p.facing) * (PLAYER_R + 11);
  const ay = Math.sin(p.facing) * (PLAYER_R + 11);
  ctx.fillStyle = pal.light;
  ctx.beginPath();
  ctx.arc(ax, ay + 2, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Golden Tempura Shield crust ring
  if (p.powers.includes("shield")) {
    ctx.strokeStyle = "#ffd84d";
    ctx.lineWidth = 4;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_R + 11, t * 2, t * 2 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Charge radial gauge around fighter
  if (p.charging) {
    const prog = Math.min(1, p.chargeTime / 0.52);
    ctx.strokeStyle = prog >= 0.95 ? "#ffc83d" : "#ffffff";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 2, PLAYER_R + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
    ctx.stroke();
  }

  // Draw Food Character with Squash & Stretch!
  ctx.save();
  ctx.translate(0, -Math.abs(bob));
  const sx = p.squash;
  const sy = 2 - p.squash;
  ctx.scale(sx, sy);
  drawFoodBody(ctx, p.charIdx, p.colorIdx, p.facing, false, blink, p.sweat || p.frozenTimer > 0);
  ctx.restore();

  // Held gleaming boomerang blade(s) orbiting right side!
  for (let bi = 0; bi < p.bladesHeld; bi++) {
    const sideAng = p.facing + (bi === 0 ? 0.85 : -0.85);
    const bx = Math.cos(sideAng) * (PLAYER_R + 5);
    const by = Math.sin(sideAng) * (PLAYER_R + 5) - Math.abs(bob);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(p.facing + (p.charging ? -0.6 : 0.4));
    drawCrescentBlade(ctx, 11, pal.primary, p.powers.includes("fire"), p.powers.includes("ice"), p.powers.includes("bomb"));
    ctx.restore();
  }

  // Frozen crystalline ice cube overlay!
  if (p.frozenTimer > 0) {
    ctx.fillStyle = "rgba(120, 232, 255, 0.52)";
    ctx.strokeStyle = "#e0fbff";
    ctx.lineWidth = 3;
    roundRect(ctx, -PLAYER_R - 4, -PLAYER_R - 4, (PLAYER_R + 4) * 2, (PLAYER_R + 4) * 2, 8);
    ctx.fill();
    ctx.stroke();
  }

  // Golden Dumpling perched right on carrier's head!
  if (engine.dumpling && engine.dumpling.holderId === p.id) {
    drawGoldenDumpling(ctx, 0, -PLAYER_R - 17, t, engine.dumpling.holdTime >= 5);
  }

  // Crisp Nameplate + stacked Power-Up icons
  ctx.globalAlpha = 1;
  ctx.font = "900 12px 'Trebuchet MS', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(18, 12, 16, 0.92)";
  ctx.strokeText(p.name, 0, PLAYER_R + 21);
  ctx.fillStyle = pal.light;
  ctx.fillText(p.name, 0, PLAYER_R + 21);

  if (p.powers.length > 0) {
    const startX = -((p.powers.length - 1) * 16) / 2;
    ctx.font = "12px system-ui, sans-serif";
    p.powers.forEach((pid, idx) => {
      const info = POWERUP_MAP[pid];
      if (!info) return;
      const px = startX + idx * 16;
      const py = -PLAYER_R - 14 - (engine.dumpling?.holderId === p.id ? 20 : 0);
      ctx.fillStyle = "rgba(18, 12, 16, 0.78)";
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.textBaseline = "middle";
      ctx.fillText(info.icon, px, py + 0.5);
    });
    ctx.textBaseline = "alphabetic";
  }

  ctx.restore();
}

function drawFoodBody(ctx, charIdx, colorIdx, facing, isHalf, blink, wideEyes) {
  const foods = ["maki", "avo", "donut", "boba", "bao", "melon", "taco", "mochi"];
  const palColors = ["#ff4757", "#ffc42e", "#34d878", "#1ed4f5", "#f048b8", "#ff7b2e", "#9b6bff", "#ff6b98"];
  const kind = foods[charIdx % foods.length];
  const accent = palColors[colorIdx % palColors.length];
  const R = PLAYER_R;

  ctx.lineWidth = 3;
  ctx.strokeStyle = "#201518";

  if (kind === "maki") {
    ctx.fillStyle = "#1e2a28";
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fcf8f0";
    ctx.beginPath(); ctx.arc(0, 0, R - 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff6b52";
    ctx.beginPath(); ctx.arc(-2, -1, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#56cf6c";
    ctx.beginPath(); ctx.arc(6, 5, 4, 0, Math.PI * 2); ctx.fill();
  } else if (kind === "avo") {
    ctx.fillStyle = "#2f6b36";
    ctx.beginPath(); ctx.ellipse(0, 1, R * 0.92, R * 1.05, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#c6e96f";
    ctx.beginPath(); ctx.ellipse(0, 1, R * 0.72, R * 0.85, 0, 0, Math.PI * 2); ctx.fill();
    if (!isHalf) {
      ctx.fillStyle = "#8c502b";
      ctx.beginPath(); ctx.arc(0, 6, 7, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === "donut") {
    ctx.fillStyle = "#d9944e";
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ff7db4";
    ctx.beginPath(); ctx.arc(0, -1, R - 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2c1d24";
    ctx.beginPath(); ctx.arc(0, 2, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Sprinkles
    ctx.fillStyle = "#ffe159"; ctx.fillRect(-10, -10, 5, 2.2);
    ctx.fillStyle = "#5be3ff"; ctx.fillRect(6, -11, 5, 2.2);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(8, 2, 4.5, 2.2);
  } else if (kind === "boba") {
    // Straw
    ctx.fillStyle = accent;
    ctx.fillRect(3, -R - 7, 5, 12);
    ctx.strokeRect(3, -R - 7, 5, 12);
    ctx.fillStyle = "#f3d4aa";
    roundRect(ctx, -R + 3, -R + 3, (R - 3) * 2, (R - 2) * 2, 8);
    ctx.fill(); ctx.stroke();
    // Pearls
    ctx.fillStyle = "#34221d";
    for (const px of [-7, 0, 7]) {
      ctx.beginPath(); ctx.arc(px, R - 7, 3, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === "bao") {
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath(); ctx.arc(0, 1, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#dfd0b6";
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, -11, 6, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.fillStyle = "rgba(255, 148, 174, 0.55)";
    ctx.beginPath(); ctx.arc(-9, 5, 3.2, 0, Math.PI * 2); ctx.arc(9, 5, 3.2, 0, Math.PI * 2); ctx.fill();
  } else if (kind === "melon") {
    ctx.fillStyle = "#238a46";
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#b8f09c";
    ctx.beginPath(); ctx.arc(0, 0, R - 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff475a";
    ctx.beginPath(); ctx.arc(0, 0, R - 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#201518";
    for (const [sx, sy] of [[-5, 6], [0, 8], [5, 6]]) {
      ctx.beginPath(); ctx.arc(sx, sy, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === "taco") {
    ctx.fillStyle = "#4ad664";
    ctx.beginPath(); ctx.arc(0, -5, R * 0.85, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e6403a";
    ctx.beginPath(); ctx.arc(-6, -12, 4, 0, Math.PI * 2); ctx.arc(6, -12, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffe074";
    ctx.beginPath(); ctx.ellipse(0, 3, R + 1, R * 0.82, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else {
    // Matcha Mochi
    ctx.fillStyle = "#3bb559";
    ctx.beginPath(); ctx.ellipse(5, -R - 2, 6, 3.5, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#aef097";
    roundRect(ctx, -R + 1, -R + 2, (R - 1) * 2, (R - 2) * 2, 11);
    ctx.fill(); ctx.stroke();
  }

  // Colored warrior headband
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-R * 0.72, -R * 0.45);
  ctx.quadraticCurveTo(0, -R * 0.72, R * 0.72, -R * 0.45);
  ctx.stroke();

  if (isHalf) return;

  // Expressive eyes shifted subtly toward facing!
  const ex = Math.cos(facing) * 3;
  const ey = Math.sin(facing) * 2;
  ctx.fillStyle = "#181014";
  if (blink) {
    ctx.strokeStyle = "#181014";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-8 + ex, -2 + ey); ctx.lineTo(-3 + ex, -2 + ey);
    ctx.moveTo(3 + ex, -2 + ey); ctx.lineTo(8 + ex, -2 + ey);
    ctx.stroke();
  } else {
    const er = wideEyes ? 3.5 : 2.9;
    ctx.beginPath();
    ctx.arc(-5.5 + ex, -2 + ey, er, 0, Math.PI * 2);
    ctx.arc(5.5 + ex, -2 + ey, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-6.3 + ex, -3 + ey, 1.1, 0, Math.PI * 2);
    ctx.arc(4.7 + ex, -3 + ey, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cute sweat drop when unarmed!
  if (wideEyes) {
    ctx.fillStyle = "#6ce4ff";
    ctx.beginPath();
    ctx.arc(R * 0.78, -R * 0.4, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGoldenDumpling(ctx, x, y, t, superGolden) {
  const bob = Math.sin(t * 6) * 3;
  ctx.save();
  ctx.translate(x, y + bob);

  // Shimmering aura
  ctx.fillStyle = superGolden ? "rgba(255, 224, 68, 0.36)" : "rgba(255, 204, 68, 0.24)";
  ctx.beginPath();
  ctx.arc(0, 0, superGolden ? 26 : 20, 0, Math.PI * 2);
  ctx.fill();

  // Golden pleated dumpling body
  ctx.fillStyle = superGolden ? "#fff275" : "#ffd247";
  ctx.strokeStyle = "#7a4708";
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 2, 13, Math.PI, 0);
  ctx.quadraticCurveTo(14, 12, 0, 12);
  ctx.quadraticCurveTo(-14, 12, -13, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pleat crimp highlights
  ctx.strokeStyle = "#fff9cc";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, -7); ctx.lineTo(-4, -2);
  ctx.moveTo(0, -9); ctx.lineTo(0, -3);
  ctx.moveTo(6, -7); ctx.lineTo(4, -2);
  ctx.stroke();
  ctx.restore();
}

function drawSlashArcs(ctx, arcs) {
  for (const s of arcs) {
    const prog = 1 - s.life / s.maxLife;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.globalAlpha = (1 - prog) * 0.92;

    // Sweeping crescent slash wave
    ctx.strokeStyle = s.accent;
    ctx.lineWidth = 18 * (1 - prog * 0.5);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, 44 + prog * 14, -1.25, 1.25);
    ctx.stroke();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 7 * (1 - prog * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, 47 + prog * 14, -1.12, 1.12);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBlades(ctx, engine, t) {
  for (const b of engine.blades) {
    const owner = engine.players.get(b.ownerId);

    // Electric Telekinetic Recall tether ribbon!
    if (b.state === "recall" && owner && owner.alive) {
      ctx.save();
      ctx.strokeStyle = b.palette.light;
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.72;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -t * 140;
      ctx.beginPath();
      ctx.moveTo(owner.x, owner.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Tapered motion ribbon trail
    if (b.trail.length > 1) {
      ctx.save();
      for (let i = 1; i < b.trail.length; i++) {
        const frac = i / b.trail.length;
        ctx.strokeStyle = b.fire ? "#ff6832" : b.ice ? "#4de2ff" : b.state === "recall" ? "#ffc83d" : b.palette.primary;
        ctx.globalAlpha = frac * 0.55;
        ctx.lineWidth = frac * 14;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(b.trail[i - 1].x, b.trail[i - 1].y);
        ctx.lineTo(b.trail[i].x, b.trail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(b.x, b.y);

    // Grounded pulsing pickup ring if stuck
    if (b.state === "stuck") {
      ctx.strokeStyle = b.palette.primary;
      ctx.globalAlpha = 0.45 + 0.3 * Math.sin(t * 9);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, BLADE_R + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.rotate(b.spin);
    drawCrescentBlade(ctx, BLADE_R + 4, b.palette.primary, b.fire, b.ice, b.bomb && !b.bombUsed);
    ctx.restore();
  }
}

function drawCrescentBlade(ctx, size, accentColor, isFire, isIce, isBomb) {
  ctx.save();
  // Soft glow if enchanted
  if (isFire || isIce || isBomb) {
    ctx.fillStyle = isFire ? "rgba(255, 104, 50, 0.35)" : isIce ? "rgba(77, 226, 255, 0.35)" : "rgba(255, 184, 48, 0.35)";
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // Boomerang V-crescent steel blade
  ctx.fillStyle = "#f4f9ff";
  ctx.strokeStyle = "#1c1921";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-size, -size * 0.25);
  ctx.quadraticCurveTo(0, -size * 0.95, size, -size * 0.15);
  ctx.quadraticCurveTo(size * 0.15, -size * 0.28, -size * 0.15, size * 0.72);
  ctx.quadraticCurveTo(-size * 0.55, size * 0.15, -size, -size * 0.25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Player accent stripe along blade spine
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-size * 0.65, -size * 0.2);
  ctx.quadraticCurveTo(0, -size * 0.55, size * 0.65, -size * 0.15);
  ctx.stroke();
  ctx.restore();
}

function drawEnemy(ctx, e, t) {
  ctx.save();
  ctx.translate(e.x, e.y);

  // Ground shadow
  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.beginPath();
  ctx.ellipse(0, e.r - 2, e.r * 0.92, e.r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  const flash = e.flash > 0;
  if (e.type === "boss") {
    // Towering Iron Skillet / Grand Master Cleaver Boss!
    ctx.save();
    ctx.rotate(e.state === "charge" ? e.spin : Math.sin(t * 4) * 0.08);
    // Cast-iron handle
    ctx.fillStyle = "#2b2f38";
    ctx.strokeStyle = "#11131a";
    ctx.lineWidth = 4;
    roundRect(ctx, -12, e.r - 8, 24, 34, 8);
    ctx.fill(); ctx.stroke();

    // Giant skillet / cleaver body
    ctx.fillStyle = flash ? "#ffffff" : e.state === "stunned" ? "#6d7488" : "#383e4a";
    ctx.beginPath();
    ctx.arc(0, 0, e.r, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    ctx.strokeStyle = e.state === "stunned" ? "#ffc83d" : "#ff4757";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, e.r - 8, 0, Math.PI * 2);
    ctx.stroke();

    // Angry glowing eyes
    ctx.fillStyle = e.state === "stunned" ? "#ffe066" : "#ff4757";
    ctx.beginPath();
    ctx.arc(-14, -6, 7, 0, Math.PI * 2);
    ctx.arc(14, -6, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Boss HP bar right above boss
    const bw = 96;
    const pct = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = "rgba(12, 10, 16, 0.85)";
    roundRect(ctx, -bw / 2, -e.r - 22, bw, 11, 5);
    ctx.fill();
    ctx.fillStyle = "#ff4757";
    roundRect(ctx, -bw / 2 + 2, -e.r - 20, (bw - 4) * pct, 7, 3);
    ctx.fill();
  } else if (e.type === "chopper") {
    ctx.save();
    ctx.rotate(e.facing);
    ctx.fillStyle = flash ? "#ffffff" : e.state === "windup" ? "#ff6832" : "#cfd9e6";
    ctx.strokeStyle = "#1d1a22";
    ctx.lineWidth = 3;
    roundRect(ctx, -18, -14, 36, 28, 6);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ff4757";
    ctx.fillRect(-4, -5, 14, 4);
    ctx.fillRect(-4, 2, 14, 4);
    ctx.restore();
  } else if (e.type === "pepper") {
    ctx.fillStyle = flash ? "#ffffff" : "#5e3d2c";
    ctx.strokeStyle = "#1d1514";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffc83d";
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
  } else {
    // Whisk Spinner
    ctx.save();
    ctx.rotate(e.spin);
    ctx.strokeStyle = flash ? "#ffffff" : "#ffd247";
    ctx.lineWidth = 3;
    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, e.r, e.r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "#2b2f38";
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  if (e.frozenTimer > 0) {
    ctx.fillStyle = "rgba(120, 232, 255, 0.5)";
    roundRect(ctx, -e.r - 3, -e.r - 3, (e.r + 3) * 2, (e.r + 3) * 2, 8);
    ctx.fill();
  }
  ctx.restore();
}

function drawEnemyShots(ctx, shots) {
  for (const s of shots) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle = s.friendly ? s.color : "#291c18";
    ctx.strokeStyle = s.friendly ? "#ffffff" : s.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
