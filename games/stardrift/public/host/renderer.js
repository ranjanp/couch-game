// High-Craft Deep-Space 2D Canvas Renderer for Stardrift (1280x720)

import { drawCenterBanner } from "/shared/fx.js";
import { WORLD_W, WORLD_H, WEAPONS } from "../shared/constants.js";

export function renderSpace(ctx, engine) {
  const t = engine.worldTime;
  const theme = engine.sector.theme;

  ctx.save();
  if (engine.fx.camShake > 0.1) {
    ctx.translate((Math.random() - 0.5) * 2 * engine.fx.camShake, (Math.random() - 0.5) * 2 * engine.fx.camShake);
  }

  // 1. Deep-Space Gradient, Procedural Nebulae & Twinkling Starfield
  drawCosmosBackdrop(ctx, engine, theme, t);

  // 2. Wrap-Around Warp Border Shimmer (competitive) or Containment Field (boss)
  drawSectorBorder(ctx, engine, theme, t);

  // 3. Sector Celestial Hazards (Black Hole / Linked Wormholes / Solar Core + Flares)
  if (engine.sector.gravityWell) drawBlackHole(ctx, engine.sector.gravityWell, t);
  for (const wh of engine.sector.wormholes) drawWormhole(ctx, wh, t);
  if (engine.sector.solarCore) drawSolarCore(ctx, engine, engine.sector.solarCore, t);

  // 4. Gravity Mines
  for (const m of engine.mines) drawGravityMine(ctx, m, t);

  // 5. Crystal & Rock Asteroids
  for (const ast of engine.asteroids) drawAsteroid(ctx, ast, t);

  // 6. Pickups (Golden Star Cores & Special Weapon Pods)
  for (const pk of engine.pickups) drawPickup(ctx, pk, t);

  // 7. Co-Op Dreadnought Titan Boss & Hunter Drones
  if (engine.boss && engine.boss.hp > 0) drawBoss(ctx, engine.boss, t);
  for (const dr of engine.drones) drawDrone(ctx, dr, t);

  // 8. Dash Afterimages
  for (const g of engine.afterimages) {
    ctx.save();
    ctx.globalAlpha = g.alpha * 0.5;
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);
    drawShipHull(ctx, g.shipIdx, g.palette, false, true);
    ctx.restore();
  }

  // 9. Hyper Beams
  for (const bm of engine.beams) {
    const a = bm.life / bm.maxLife;
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = bm.color;
    ctx.globalAlpha = a * 0.85;
    ctx.lineWidth = 20 * a;
    ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8 * a;
    ctx.stroke();
    ctx.restore();
  }

  // 10. Plasma Bolts & Homing Swarms
  for (const b of engine.bullets) drawBullet(ctx, b);

  // 11. Starfighters & Ejected Spacesuit Pilots (with wrap-edge clones in competitive!)
  const wrap = engine.mode !== "boss";
  for (const p of engine.players.values()) {
    if (p.state === "dead") continue;
    drawPilotEntity(ctx, p, 0, 0, t);
    if (wrap) {
      if (p.x < 40) drawPilotEntity(ctx, p, WORLD_W, 0, t);
      else if (p.x > WORLD_W - 40) drawPilotEntity(ctx, p, -WORLD_W, 0, t);
      if (p.y < 40) drawPilotEntity(ctx, p, 0, WORLD_H, t);
      else if (p.y > WORLD_H - 40) drawPilotEntity(ctx, p, 0, -WORLD_H, t);
    }
  }

  // 12. Shared Particle Bursts & Shockwaves
  engine.fx.drawWorldFx(ctx);

  ctx.restore();

  // 13. Screen-Space Flash, Callouts, Reactions & Banners
  engine.fx.drawScreenFx(ctx);

  if (engine.phase === "countdown") {
    drawCountdown(ctx, engine);
  } else if (engine.phase === "round_end") {
    drawCenterBanner(ctx, WORLD_W, WORLD_H, engine.roundBanner, engine.roundWinner ? engine.roundWinner.palette.light : "#ffbe2e");
  }
}

// --- Backdrop & Nebulae ---

function drawCosmosBackdrop(ctx, engine, theme, t) {
  const bg = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  bg.addColorStop(0, theme.bgTop);
  bg.addColorStop(1, theme.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Soft swirling nebula clouds
  const clouds = [
    [WORLD_W * 0.24, WORLD_H * 0.3, 340, theme.nebulaA],
    [WORLD_W * 0.78, WORLD_H * 0.68, 360, theme.nebulaB],
    [WORLD_W * 0.52, WORLD_H * 0.45, 290, theme.nebulaC],
  ];
  for (const [cx, cy, r, col] of clouds) {
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
    g.addColorStop(0, col);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }

  // Twinkling starfield
  ctx.fillStyle = "#ffffff";
  for (const s of engine.stars) {
    const tw = 0.28 + 0.62 * (0.5 + 0.5 * Math.sin(t * (1.8 + s.layer * 0.7) + s.phase));
    ctx.globalAlpha = tw;
    const x = (s.x + t * (2 + s.layer * 2.5)) % WORLD_W;
    ctx.fillRect(x, s.y, s.size, s.size);
  }
  ctx.globalAlpha = 1;
}

function drawSectorBorder(ctx, engine, theme, t) {
  const pulse = 0.16 + 0.08 * Math.sin(t * 3.5);
  ctx.save();
  ctx.strokeStyle = theme.edgeGlow;
  ctx.globalAlpha = engine.mode === "boss" ? 0.45 : pulse;
  ctx.lineWidth = engine.mode === "boss" ? 4 : 3;
  if (engine.mode !== "boss") ctx.setLineDash([14, 14]);
  ctx.strokeRect(4, 4, WORLD_W - 8, WORLD_H - 8);
  ctx.restore();
}

// --- Celestial Hazards ---

function drawBlackHole(ctx, well, t) {
  ctx.save();
  ctx.translate(well.x, well.y);

  // Faint gravity influence rings pulling inward
  for (let i = 0; i < 3; i++) {
    const prog = ((t * 0.45 + i / 3) % 1);
    const r = well.influenceR * (1 - prog * 0.85);
    ctx.strokeStyle = `rgba(199, 125, 255, ${(1 - prog) * 0.16})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  }

  // Swirling accretion disk
  ctx.save();
  ctx.rotate(t * 1.4);
  const acc = ctx.createRadialGradient(0, 0, well.eventHorizon * 0.85, 0, 0, well.eventHorizon * 2.6);
  acc.addColorStop(0, "rgba(255, 255, 255, 0.95)");
  acc.addColorStop(0.28, "rgba(255, 110, 195, 0.75)");
  acc.addColorStop(0.65, "rgba(130, 60, 255, 0.25)");
  acc.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = acc;
  ctx.beginPath(); ctx.arc(0, 0, well.eventHorizon * 2.6, 0, Math.PI * 2); ctx.fill();

  // Spiral plasma arms
  ctx.strokeStyle = "rgba(255, 210, 245, 0.45)";
  ctx.lineWidth = 3;
  for (let k = 0; k < 3; k++) {
    ctx.rotate((Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.arc(12, 0, well.eventHorizon * 1.3, 0, Math.PI * 1.1);
    ctx.stroke();
  }
  ctx.restore();

  // Pitch-black singularity event horizon
  ctx.fillStyle = "#020108";
  ctx.beginPath(); ctx.arc(0, 0, well.eventHorizon, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

function drawWormhole(ctx, wh, t) {
  ctx.save();
  ctx.translate(wh.x, wh.y);
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, wh.r * 1.7);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.35, wh.color + "bb");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, wh.r * 1.7, 0, Math.PI * 2); ctx.fill();

  ctx.rotate(t * 2.6);
  ctx.strokeStyle = wh.color;
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 10]);
  ctx.beginPath(); ctx.arc(0, 0, wh.r, 0, Math.PI * 2); ctx.stroke();
  ctx.rotate(-t * 5.2);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, wh.r * 0.55, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawSolarCore(ctx, engine, sun, t) {
  ctx.save();
  ctx.translate(sun.x, sun.y);

  // Twin sweeping Solar Flare beams!
  if (engine.solarState === "telegraph" || engine.solarState === "firing") {
    ctx.save();
    ctx.rotate(engine.solarAngle);
    if (engine.solarState === "telegraph") {
      const pulse = 0.3 + 0.4 * Math.sin(t * 28);
      ctx.strokeStyle = `rgba(255, 190, 46, ${pulse})`;
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 12]);
      ctx.beginPath(); ctx.moveTo(-900, 0); ctx.lineTo(900, 0); ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(255, 120, 43, 0.72)";
      ctx.lineWidth = 34;
      ctx.beginPath(); ctx.moveTo(-900, 0); ctx.lineTo(900, 0); ctx.stroke();
      ctx.strokeStyle = "#fff4bd";
      ctx.lineWidth = 14;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Pulsing sun corona
  const pulse = 1 + 0.08 * Math.sin(t * 6);
  const g = ctx.createRadialGradient(0, 0, sun.r * 0.5, 0, 0, sun.r * 2.4 * pulse);
  g.addColorStop(0, "#fff8d1");
  g.addColorStop(0.35, "rgba(255, 160, 40, 0.85)");
  g.addColorStop(1, "rgba(255, 66, 40, 0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, sun.r * 2.4 * pulse, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = "#ffbe2e";
  ctx.beginPath(); ctx.arc(0, 0, sun.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff6c7";
  ctx.beginPath(); ctx.arc(-6, -6, sun.r * 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// --- Entities: Asteroids, Mines, Pickups, Bullets ---

function drawAsteroid(ctx, ast, t) {
  ctx.save();
  ctx.translate(ast.x, ast.y);
  ctx.rotate(ast.rot);

  ctx.beginPath();
  ast.verts.forEach(([vx, vy], i) => (i === 0 ? ctx.moveTo(vx, vy) : ctx.lineTo(vx, vy)));
  ctx.closePath();

  if (ast.crystal) {
    ctx.fillStyle = "#3a2b59";
    ctx.strokeStyle = "#ffbe2e";
    ctx.lineWidth = 2.4;
    ctx.fill();
    ctx.stroke();
    // Glowing mineral core glint
    ctx.fillStyle = `rgba(255, 210, 75, ${0.55 + 0.35 * Math.sin(t * 6 + ast.x)})`;
    ctx.beginPath(); ctx.arc(0, 0, ast.r * 0.32, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = "#2b314a";
    ctx.strokeStyle = "#5c6891";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawGravityMine(ctx, m, t) {
  ctx.save();
  ctx.translate(m.x, m.y);
  const pulse = 0.5 + 0.5 * Math.sin(t * 9);
  ctx.strokeStyle = `rgba(199, 125, 255, ${0.15 + pulse * 0.14})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 10]);
  ctx.beginPath(); ctx.arc(0, 0, m.radius, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#1f1238";
  ctx.strokeStyle = "#c77dff";
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = pulse > 0.5 ? "#ffffff" : "#ff5ec9";
  ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPickup(ctx, pk, t) {
  ctx.save();
  ctx.translate(pk.x, pk.y);
  const bob = 1 + 0.14 * Math.sin(t * 7 + pk.x);
  ctx.scale(bob, bob);

  if (pk.kind === "core") {
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
    g.addColorStop(0, "rgba(255, 210, 60, 0.75)"); g.addColorStop(1, "rgba(255, 210, 60, 0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffbe2e"; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, 0); ctx.lineTo(0, 8); ctx.lineTo(-7, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else {
    const info = WEAPONS[pk.weapon] || WEAPONS.scatter;
    const g = ctx.createRadialGradient(0, 0, 3, 0, 0, 24);
    g.addColorStop(0, info.color + "88"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#12152b"; ctx.strokeStyle = info.color; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = "14px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(info.icon, 0, 1);
  }
  ctx.restore();
}

function drawBullet(ctx, b) {
  if (b.trail.length > 1) {
    ctx.save();
    for (let i = 1; i < b.trail.length; i++) {
      const p0 = b.trail[i - 1], p1 = b.trail[i];
      if (Math.abs(p1.x - p0.x) > 120 || Math.abs(p1.y - p0.y) > 120) continue;
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = (i / b.trail.length) * 0.65;
      ctx.lineWidth = b.r * 0.9 * (i / b.trail.length);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  ctx.fillStyle = b.color;
  ctx.beginPath(); ctx.ellipse(0, 0, b.r * 1.7, b.r * 0.85, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.ellipse(1.5, 0, b.r * 0.9, b.r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// --- Co-Op Dreadnought Titan Boss & Hunter Drones ---

function drawBoss(ctx, boss, t) {
  ctx.save();
  ctx.translate(boss.x, boss.y);

  // Sweeping Dreadnought Death Beam!
  if (boss.laserTelegraph > 0 || boss.laserFiring > 0) {
    ctx.save();
    ctx.rotate(boss.laserAngle);
    if (boss.laserTelegraph > 0) {
      ctx.strokeStyle = `rgba(255, 66, 104, ${0.35 + 0.45 * Math.sin(t * 30)})`;
      ctx.lineWidth = 4; ctx.setLineDash([16, 12]);
      ctx.beginPath(); ctx.moveTo(-900, 0); ctx.lineTo(900, 0); ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(255, 46, 85, 0.78)";
      ctx.lineWidth = 36;
      ctx.beginPath(); ctx.moveTo(-900, 0); ctx.lineTo(900, 0); ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 14;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Threatening crimson reactor aura
  const aura = ctx.createRadialGradient(0, 0, boss.radius * 0.5, 0, 0, boss.radius * 1.9);
  aura.addColorStop(0, "rgba(255, 46, 85, 0.45)"); aura.addColorStop(1, "rgba(255, 46, 85, 0)");
  ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(0, 0, boss.radius * 1.9, 0, Math.PI * 2); ctx.fill();

  // Rotating octagonal battleship armor hull
  ctx.save();
  ctx.rotate(boss.angle);
  ctx.fillStyle = boss.hitFlash > 0 ? "#ffffff" : "#221633";
  ctx.strokeStyle = boss.phase === 3 ? "#ffbe2e" : "#ff4268";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 === 0 ? boss.radius : boss.radius * 0.82;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 4 glowing plasma gun turrets
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "#3a224f";
    ctx.fillRect(boss.radius * 0.58, -8, 22, 16);
    ctx.fillStyle = "#ff4268";
    ctx.fillRect(boss.radius * 0.85, -4, 8, 8);
  }
  ctx.restore();

  // Glowing Dreadnought Reactor Eye
  const pulse = 1 + 0.14 * Math.sin(t * (5 + boss.phase * 3));
  ctx.fillStyle = boss.hitFlash > 0 ? "#ffffff" : "#ff2e55";
  ctx.beginPath(); ctx.arc(0, 0, 22 * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff2c2";
  ctx.beginPath(); ctx.arc(0, 0, 10 * pulse, 0, Math.PI * 2); ctx.fill();

  ctx.restore();
}

function drawDrone(ctx, dr, t) {
  ctx.save();
  ctx.translate(dr.x, dr.y);
  ctx.rotate(dr.angle);
  ctx.fillStyle = "#ff4268";
  ctx.strokeStyle = "#ffd6df";
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-9, -9); ctx.lineTo(-4, 0); ctx.lineTo(-9, 9); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = Math.floor(t * 14) % 2 ? "#ffbe2e" : "#ffffff";
  ctx.beginPath(); ctx.arc(2, 0, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// --- 6 Starfighters & Ejected Spacesuit Pilots ---

function drawPilotEntity(ctx, p, ox, oy, t) {
  const x = p.x + ox, y = p.y + oy;
  ctx.save();
  if (p.invuln > 0 && Math.floor(t * 20) % 2 === 0 && p.dashTimer <= 0) ctx.globalAlpha = 0.55;

  if (p.state === "pilot") {
    // Ejected Spacesuit Pilot + Filling Ship-Warp Countdown Ring!
    const pct = Math.max(0, Math.min(1, 1 - p.ejectTimer / 4.5));
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 20, 0, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = "#32f096";
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); ctx.stroke();

    // Cute spacesuit astronaut!
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.palette.primary;
    ctx.beginPath(); ctx.roundRect(-8, -6, 12, 12, 4); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(3, 0, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#162038";
    ctx.beginPath(); ctx.arc(5.5, 0, 4, -1.1, 1.1); ctx.fill();
    ctx.restore();

    if (ox === 0 && oy === 0) {
      ctx.font = "900 10px system-ui, sans-serif"; ctx.textAlign = "center";
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(6,5,18,0.92)";
      ctx.strokeText(`⚠️ ${p.name}`, x, y - 26);
      ctx.fillStyle = "#ffbe2e"; ctx.fillText(`⚠️ ${p.name}`, x, y - 26);
    }
    ctx.restore();
    return;
  }

  // Starfighter
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.angle);

  if (p.dashTimer > 0) {
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
    aura.addColorStop(0, "rgba(255, 255, 255, 0.7)"); aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
  }

  drawShipHull(ctx, p.shipIdx, p.palette, p.thrusting || p.dashTimer > 0, false);
  ctx.restore();

  if (p.shield) {
    ctx.strokeStyle = `rgba(255, 190, 46, ${0.55 + 0.3 * Math.sin(t * 9)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(255, 190, 46, 0.12)"; ctx.fill();
  }

  if (ox === 0 && oy === 0) {
    ctx.font = "800 10px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(6, 5, 18, 0.92)";
    const tag = p.weapon ? `${p.name} ${WEAPONS[p.weapon].icon}` : p.name;
    ctx.strokeText(tag, x, y - 24);
    ctx.fillStyle = p.palette.light; ctx.fillText(tag, x, y - 24);
  }
  ctx.restore();
}

function drawShipHull(ctx, shipIdx, pal, thrusting, isGhost) {
  if (thrusting && !isGhost) {
    const fl = 11 + Math.random() * 10;
    ctx.fillStyle = pal.primary;
    ctx.beginPath(); ctx.moveTo(-13, -5); ctx.lineTo(-13 - fl, 0); ctx.lineTo(-13, 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(-13, -2.5); ctx.lineTo(-13 - fl * 0.55, 0); ctx.lineTo(-13, 2.5); ctx.closePath(); ctx.fill();
  }

  ctx.fillStyle = pal.primary;
  ctx.strokeStyle = pal.light;
  ctx.lineWidth = 1.6;

  switch (shipIdx) {
    case 0: // Viper Mk-IV
      ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-12, -13); ctx.lineTo(-7, 0); ctx.lineTo(-12, 13); ctx.closePath();
      ctx.fill(); ctx.stroke(); break;
    case 1: // Starwing
      ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(4, -5); ctx.lineTo(-8, -16); ctx.lineTo(-14, -12);
      ctx.lineTo(-8, 0); ctx.lineTo(-14, 12); ctx.lineTo(-8, 16); ctx.lineTo(4, 5); ctx.closePath();
      ctx.fill(); ctx.stroke(); break;
    case 2: // Phantom Delta
      ctx.beginPath(); ctx.moveTo(21, 0); ctx.lineTo(-14, -12); ctx.lineTo(-10, -4); ctx.lineTo(-16, 0); ctx.lineTo(-10, 4); ctx.lineTo(-14, 12); ctx.closePath();
      ctx.fill(); ctx.stroke(); break;
    case 3: // Aegis Gunship
      ctx.beginPath(); ctx.moveTo(18, -6); ctx.lineTo(18, -2); ctx.lineTo(10, -2); ctx.lineTo(10, 2); ctx.lineTo(18, 2); ctx.lineTo(18, 6);
      ctx.lineTo(2, 13); ctx.lineTo(-14, 10); ctx.lineTo(-14, -10); ctx.lineTo(2, -13); ctx.closePath();
      ctx.fill(); ctx.stroke(); break;
    case 4: // Nova Ring Saucer
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = pal.dark; ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.light; ctx.fillRect(8, -2.5, 9, 5); break;
    case 5: // Mantis Twin
      ctx.beginPath(); ctx.moveTo(19, -9); ctx.lineTo(-13, -12); ctx.lineTo(-13, -4); ctx.lineTo(4, -4);
      ctx.lineTo(4, 4); ctx.lineTo(-13, 4); ctx.lineTo(-13, 12); ctx.lineTo(19, 9); ctx.lineTo(9, 0); ctx.closePath();
      ctx.fill(); ctx.stroke(); break;
  }

  // Cockpit glass visor
  if (!isGhost) {
    ctx.fillStyle = "#101936";
    ctx.beginPath(); ctx.ellipse(4, 0, 5.5, 3.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(5.5, -1, 1.4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawCountdown(ctx, engine) {
  ctx.save();
  ctx.fillStyle = "rgba(6, 5, 18, 0.55)";
  ctx.fillRect(0, WORLD_H / 2 - 94, WORLD_W, 188);
  ctx.textAlign = "center";
  ctx.font = "800 17px system-ui, sans-serif";
  ctx.fillStyle = "#c77dff";
  const sub = engine.mode === "boss"
    ? "CO-OP BOSS RAID · DREADNOUGHT TITAN"
    : `ROUND ${engine.roundNumber} · ${engine.sector.name.toUpperCase()}`;
  ctx.fillText(sub, WORLD_W / 2, WORLD_H / 2 - 44);

  ctx.font = "900 84px 'Trebuchet MS', system-ui, sans-serif";
  ctx.lineWidth = 10; ctx.strokeStyle = "#080614";
  const label = String(Math.max(1, engine.countdownVal));
  ctx.strokeText(label, WORLD_W / 2, WORLD_H / 2 + 46);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, WORLD_W / 2, WORLD_H / 2 + 46);
  ctx.restore();
}
