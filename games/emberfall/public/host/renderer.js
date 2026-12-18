// High-craft 2D Canvas Renderer for Emberfall (1280x720)

import { mod } from "/shared/math.js";
import { drawCenterBanner } from "/shared/fx.js";
import { WORLD_W, WORLD_H, TILE, COLS, ROWS, ARROW_TYPES } from "../shared/constants.js";

export function renderGame(ctx, engine) {
  const t = engine.worldTime;
  const theme = engine.arena.theme;

  ctx.save();

  const shakeX = (Math.random() - 0.5) * 2 * engine.fx.camShake;
  const shakeY = (Math.random() - 0.5) * 2 * engine.fx.camShake;
  if (engine.camZoom > 1.001 || engine.fx.camShake > 0.1) {
    ctx.translate(WORLD_W / 2 + shakeX, WORLD_H / 2 + shakeY);
    ctx.scale(engine.camZoom, engine.camZoom);
    const fx = Math.max(WORLD_W * 0.25, Math.min(WORLD_W * 0.75, engine.camFocusX));
    const fy = Math.max(WORLD_H * 0.25, Math.min(WORLD_H * 0.75, engine.camFocusY));
    ctx.translate(-fx, -fy);
  }

  drawBackdrop(ctx, engine, theme, t);
  drawAmbient(ctx, engine, theme, t);
  drawSpecialZones(ctx, engine, theme, t);
  drawWrapPortals(ctx, engine, theme, t);
  drawTorches(ctx, engine, theme, t);
  drawTerrain(ctx, engine, theme, t);
  drawMeteorTelegraphs(ctx, engine, t);

  for (const c of engine.chests) drawChest(ctx, c, t);
  for (const g of engine.afterimages) drawAfterimage(ctx, g);

  for (const lb of engine.laserBeams) {
    const a = lb.life / lb.maxLife;
    ctx.save();
    ctx.strokeStyle = lb.color;
    ctx.globalAlpha = a * 0.85;
    ctx.lineWidth = 6 * a;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5 * a;
    ctx.stroke();
    ctx.restore();
  }

  let leaderId = null, maxScore = 0;
  for (const p of engine.players.values()) if (p.score > maxScore) { maxScore = p.score; leaderId = p.id; }

  for (const a of engine.arrows) {
    const nearX = a.x < 40 || a.x > WORLD_W - 40;
    const nearY = a.y < 40 || a.y > WORLD_H - 40;
    drawArrow(ctx, a, 0, 0, t);
    if (nearX) drawArrow(ctx, a, a.x < 40 ? WORLD_W : -WORLD_W, 0, t);
    if (nearY) drawArrow(ctx, a, 0, a.y < 40 ? WORLD_H : -WORLD_H, t);
  }

  for (const p of engine.players.values()) {
    if (!p.alive) continue;
    const isLeader = engine.mode !== "crown" && leaderId === p.id && maxScore > 0;
    const hasKeepCrown = engine.mode === "crown" && engine.crown?.holder === p.id;
    drawPlayer(ctx, p, 0, 0, t, isLeader, hasKeepCrown, engine);
    if (p.x < 45) drawPlayer(ctx, p, WORLD_W, 0, t, isLeader, hasKeepCrown, engine);
    else if (p.x > WORLD_W - 70) drawPlayer(ctx, p, -WORLD_W, 0, t, isLeader, hasKeepCrown, engine);
    if (p.y < 45) drawPlayer(ctx, p, 0, WORLD_H, t, isLeader, hasKeepCrown, engine);
    else if (p.y > WORLD_H - 70) drawPlayer(ctx, p, 0, -WORLD_H, t, isLeader, hasKeepCrown, engine);
  }

  if (engine.crown && !engine.crown.holder) drawLooseCrown(ctx, engine.crown, t);
  for (const m of engine.meteors) if (m.falling) drawMeteor(ctx, m);

  engine.fx.drawWorldFx(ctx);

  ctx.restore();

  if (engine.suddenDeath && engine.phase === "playing") {
    const pulse = 0.14 + 0.08 * Math.sin(t * 7);
    const vig = ctx.createRadialGradient(WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.3, WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.65);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, `rgba(255,40,40,${pulse})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }

  if (engine.slowMoTimer > 0) {
    const barH = Math.min(34, engine.slowMoTimer * 90);
    ctx.fillStyle = "rgba(5, 7, 14, 0.78)";
    ctx.fillRect(0, 0, WORLD_W, barH);
    ctx.fillRect(0, WORLD_H - barH, WORLD_W, barH);
  }

  engine.fx.drawScreenFx(ctx);

  if (engine.phase === "countdown") {
    drawCountdownBanner(ctx, engine);
  } else if (engine.phase === "round_end") {
    drawCenterBanner(ctx, WORLD_W, WORLD_H, engine.roundBanner, engine.roundWinner ? engine.roundWinner.palette.light : "#ffd43b");
  }
}

function drawBackdrop(ctx, engine, theme, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  grad.addColorStop(0, theme.skyTop);
  grad.addColorStop(0.55, theme.skyMid);
  grad.addColorStop(1, theme.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  if (theme.bgStyle === "castle" || theme.bgStyle === "aurora" || theme.bgStyle === "cosmos") {
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 42; i++) {
      const sx = (i * 197 + 43) % WORLD_W;
      const sy = (i * 113 + 29) % (WORLD_H * 0.65);
      ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.7));
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2.5 : 1.6, i % 5 === 0 ? 2.5 : 1.6);
    }
    ctx.globalAlpha = 1;
  }

  if (theme.bgStyle === "castle") {
    const mx = WORLD_W * 0.78, my = 128;
    const mg = ctx.createRadialGradient(mx, my, 18, mx, my, 140);
    mg.addColorStop(0, "rgba(255, 240, 200, 0.28)");
    mg.addColorStop(1, "rgba(255, 240, 200, 0)");
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(mx, my, 140, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff3d1";
    ctx.beginPath(); ctx.arc(mx, my, 36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.skyTop;
    ctx.beginPath(); ctx.arc(mx + 14, my - 8, 32, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = "rgba(13, 15, 32, 0.55)";
    ctx.fillRect(140, 420, 120, 300); ctx.fillRect(128, 400, 34, 40); ctx.fillRect(238, 400, 34, 40);
    ctx.fillRect(960, 380, 150, 340);
    ctx.beginPath(); ctx.moveTo(960, 380); ctx.lineTo(1035, 285); ctx.lineTo(1110, 380); ctx.fill();
    ctx.fillStyle = "rgba(255, 190, 95, 0.35)";
    ctx.fillRect(188, 465, 12, 22); ctx.fillRect(212, 465, 12, 22); ctx.fillRect(1028, 420, 14, 28);
  } else if (theme.bgStyle === "ruins") {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const bx = 200 + i * 280 + Math.sin(t * 0.4 + i) * 20;
      const sg = ctx.createLinearGradient(bx, 0, bx + 90, WORLD_H);
      sg.addColorStop(0, "rgba(85, 245, 185, 0.08)"); sg.addColorStop(1, "rgba(85, 245, 185, 0)");
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.moveTo(bx - 40, 0); ctx.lineTo(bx + 40, 0); ctx.lineTo(bx + 150, WORLD_H); ctx.lineTo(bx + 20, WORLD_H); ctx.fill();
    }
    ctx.fillStyle = "rgba(6, 24, 24, 0.45)";
    for (let x = 150; x < WORLD_W; x += 240) { ctx.fillRect(x, 120, 38, WORLD_H); ctx.fillRect(x - 10, 110, 58, 18); }
    ctx.restore();
  } else if (theme.bgStyle === "forge") {
    const lg = ctx.createLinearGradient(0, WORLD_H - 220, 0, WORLD_H);
    lg.addColorStop(0, "rgba(255, 70, 20, 0)");
    lg.addColorStop(1, `rgba(255, 95, 25, ${0.28 + 0.07 * Math.sin(t * 3)})`);
    ctx.fillStyle = lg;
    ctx.fillRect(0, WORLD_H - 220, WORLD_W, 220);
    ctx.strokeStyle = "rgba(18, 8, 10, 0.55)"; ctx.lineWidth = 4;
    for (const cx of [180, 440, 840, 1100]) { ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, WORLD_H); ctx.stroke(); }
  } else if (theme.bgStyle === "aurora") {
    ctx.save();
    for (let band = 0; band < 3; band++) {
      const ag = ctx.createLinearGradient(0, 50 + band * 55, 0, 240 + band * 55);
      ag.addColorStop(0, "rgba(50, 245, 195, 0)");
      ag.addColorStop(0.5, band === 1 ? "rgba(130, 115, 255, 0.16)" : "rgba(50, 245, 195, 0.16)");
      ag.addColorStop(1, "rgba(50, 245, 195, 0)");
      ctx.fillStyle = ag;
      ctx.beginPath(); ctx.moveTo(0, 320);
      for (let x = 0; x <= WORLD_W; x += 40) ctx.lineTo(x, 110 + band * 45 + Math.sin(x * 0.0055 + t * (0.7 + band * 0.25) + band) * 34);
      ctx.lineTo(WORLD_W, 340); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = "rgba(9, 24, 44, 0.65)";
    ctx.beginPath(); ctx.moveTo(0, WORLD_H);
    ctx.lineTo(180, 430); ctx.lineTo(360, 540); ctx.lineTo(620, 360); ctx.lineTo(870, 520); ctx.lineTo(1090, 390); ctx.lineTo(WORLD_W, 510);
    ctx.lineTo(WORLD_W, WORLD_H); ctx.closePath(); ctx.fill();
    ctx.restore();
  } else if (theme.bgStyle === "cosmos") {
    ctx.save();
    ctx.translate(WORLD_W / 2, WORLD_H / 2);
    const cg = ctx.createRadialGradient(0, 0, 20, 0, 0, 340);
    cg.addColorStop(0, "rgba(175, 95, 255, 0.2)"); cg.addColorStop(1, "rgba(175, 95, 255, 0)");
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, 340, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(210, 155, 255, 0.16)"; ctx.lineWidth = 2;
    ctx.rotate(t * 0.12);
    ctx.beginPath(); ctx.arc(0, 0, 245, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([12, 16]);
    ctx.beginPath(); ctx.arc(0, 0, 185, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.rotate(-t * 0.26);
    ctx.beginPath(); ctx.ellipse(0, 0, 260, 110, 0.4, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

function drawAmbient(ctx, engine, theme, t) {
  const kind = theme.ambientType;
  ctx.save();
  for (const a of engine.ambientParticles) {
    ctx.globalAlpha = a.alpha * (0.65 + 0.35 * Math.sin(t * 3 + a.phase));
    ctx.fillStyle = (kind === "embers" || kind === "sparks") ? "#ff9d42" : kind === "spores" ? "#62ffbe" : kind === "snow" ? "#e6f7ff" : "#dfc2ff";
    ctx.beginPath(); ctx.arc(a.x, a.y, a.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawSpecialZones(ctx, engine, _theme, t) {
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      if (engine.arena.grid[ty][tx] !== "G") continue;
      const x = tx * TILE, y = ty * TILE;
      ctx.fillStyle = `rgba(182, 108, 255, ${0.09 + 0.03 * Math.sin(t * 2.5 + tx * 0.4 + ty * 0.4)})`;
      ctx.fillRect(x, y, TILE, TILE);
      const dy = (t * 28 + tx * 19 + ty * 31) % TILE;
      ctx.fillStyle = "rgba(232, 196, 255, 0.25)";
      ctx.fillRect(x + ((tx * 17 + ty * 7) % (TILE - 4)), y + TILE - dy, 2, 5);
    }
  }
}

function drawWrapPortals(ctx, engine, theme, t) {
  const pulse = 0.24 + 0.14 * Math.sin(t * 4);
  ctx.save();
  ctx.globalAlpha = pulse;
  for (let tx = 0; tx < COLS; tx++) {
    if (!engine.isSolidTile(tx, 0) && !engine.isSolidTile(tx, ROWS - 1)) {
      const gTop = ctx.createLinearGradient(0, 0, 0, 18);
      gTop.addColorStop(0, theme.portalGlow); gTop.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gTop; ctx.fillRect(tx * TILE, 0, TILE, 18);

      const gBot = ctx.createLinearGradient(0, WORLD_H, 0, WORLD_H - 18);
      gBot.addColorStop(0, theme.portalGlow); gBot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gBot; ctx.fillRect(tx * TILE, WORLD_H - 18, TILE, 18);
    }
  }
  for (let ty = 0; ty < ROWS; ty++) {
    if (!engine.isSolidTile(0, ty) && !engine.isSolidTile(COLS - 1, ty)) {
      const gL = ctx.createLinearGradient(0, 0, 18, 0);
      gL.addColorStop(0, theme.portalGlow); gL.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gL; ctx.fillRect(0, ty * TILE, 18, TILE);

      const gR = ctx.createLinearGradient(WORLD_W, 0, WORLD_W - 18, 0);
      gR.addColorStop(0, theme.portalGlow); gR.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gR; ctx.fillRect(WORLD_W - 18, ty * TILE, 18, TILE);
    }
  }
  ctx.restore();
}

function drawTorches(ctx, engine, theme, t) {
  for (let i = 0; i < engine.arena.torches.length; i++) {
    const [tx, ty] = engine.arena.torches[i];
    const x = tx * TILE + TILE / 2, y = ty * TILE + TILE / 2;
    const flicker = 0.88 + 0.14 * Math.sin(t * 14 + i * 2.3) + 0.06 * Math.cos(t * 23 + i);
    const r = 115 * flicker;
    const g = ctx.createRadialGradient(x, y - 4, 4, x, y - 4, r);
    g.addColorStop(0, theme.torchColor + "55"); g.addColorStop(0.45, theme.torchColor + "1d"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - 4, r, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = "#2b2a38"; ctx.fillRect(x - 3, y - 2, 6, 14);
    ctx.fillStyle = "#524d63"; ctx.fillRect(x - 6, y - 4, 12, 4);
    ctx.fillStyle = theme.torchColor; ctx.beginPath(); ctx.ellipse(x, y - 9, 5 * flicker, 8 * flicker, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff7cc"; ctx.beginPath(); ctx.ellipse(x, y - 8, 2.5 * flicker, 4.5 * flicker, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTerrain(ctx, engine, theme, t) {
  const grid = engine.arena.grid;
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      if (grid[ty][tx] === "#" || grid[ty][tx] === "I") ctx.fillRect(tx * TILE + 6, ty * TILE + 7, TILE, TILE);
    }
  }

  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const ch = grid[ty][tx], x = tx * TILE, y = ty * TILE;
      if (ch === "#") {
        const up = engine.isSolidTile(tx, ty - 1), down = engine.isSolidTile(tx, ty + 1);
        const left = engine.isSolidTile(tx - 1, ty), right = engine.isSolidTile(tx + 1, ty);
        ctx.fillStyle = theme.blockMain; ctx.fillRect(x, y, TILE, TILE);

        ctx.fillStyle = theme.blockDark; ctx.globalAlpha = 0.35;
        ctx.fillRect(x + 2, y + TILE / 2, TILE - 4, 2);
        const seamX = ((tx + ty) & 1) ? x + TILE * 0.35 : x + TILE * 0.65;
        ctx.fillRect(seamX, y + 2, 2, TILE / 2 - 2);
        ctx.fillRect(x + TILE - (seamX - x), y + TILE / 2 + 2, 2, TILE / 2 - 4);
        ctx.globalAlpha = 1;

        if (!down) { ctx.fillStyle = theme.blockDark; ctx.fillRect(x, y + TILE - 6, TILE, 6); }
        if (!right) { ctx.fillStyle = theme.blockDark; ctx.fillRect(x + TILE - 4, y, 4, TILE); }
        if (!left) { ctx.fillStyle = theme.blockLight; ctx.fillRect(x, y, 3, TILE); }
        if (!up) {
          ctx.fillStyle = theme.blockLight; ctx.fillRect(x, y, TILE, 5);
          ctx.fillStyle = theme.blockTrim; ctx.fillRect(x, y, TILE, 2.5);
        }
      } else if (ch === "I") {
        const up = engine.isSolidTile(tx, ty - 1), down = engine.isSolidTile(tx, ty + 1);
        const g = ctx.createLinearGradient(x, y, x, y + TILE);
        g.addColorStop(0, "#7ce2ff"); g.addColorStop(1, "#3389ba");
        ctx.fillStyle = g; ctx.fillRect(x, y, TILE, TILE);
        ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
        ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 18, y); ctx.lineTo(x + 4, y + 22); ctx.lineTo(x, y + 14); ctx.closePath(); ctx.fill();
        if (!up) { ctx.fillStyle = "#e8fbff"; ctx.fillRect(x, y, TILE, 4); }
        if (!down) {
          ctx.fillStyle = "#95e8ff";
          for (let k = 0; k < 3; k++) {
            const ix = x + 6 + k * 12;
            ctx.beginPath(); ctx.moveTo(ix, y + TILE); ctx.lineTo(ix + 6, y + TILE); ctx.lineTo(ix + 3, y + TILE + 6 + ((tx + k) % 3) * 2); ctx.closePath(); ctx.fill();
          }
        }
      } else if (ch === "=") {
        ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(x, y + 8, TILE, 5);
        ctx.fillStyle = theme.platColor; ctx.fillRect(x, y, TILE, 10);
        ctx.fillStyle = theme.platLight; ctx.fillRect(x, y, TILE, 3);
        ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(x + 5, y + 5, 3, 3); ctx.fillRect(x + TILE - 8, y + 5, 3, 3);
      } else if (ch === "^") {
        const pulse = 0.5 + 0.5 * Math.sin(t * 9 + tx);
        const ug = ctx.createLinearGradient(x, y + TILE, x, y - 24);
        ug.addColorStop(0, theme.portalGlow + "88"); ug.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = ug; ctx.fillRect(x + 4, y - 16, TILE - 8, TILE + 16);
        ctx.fillStyle = "#2b2536"; ctx.fillRect(x + 3, y + TILE - 11, TILE - 6, 11);
        ctx.fillStyle = theme.portalGlow; ctx.fillRect(x + 6, y + TILE - 13 - pulse * 2, TILE - 12, 4);
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.2; ctx.globalAlpha = 0.45 + 0.45 * pulse;
        const cy = y + TILE - 18 - ((t * 36) % 20);
        ctx.beginPath(); ctx.moveTo(x + 11, cy + 5); ctx.lineTo(x + TILE / 2, cy); ctx.lineTo(x + TILE - 11, cy + 5); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }
}

function drawAfterimage(ctx, g) {
  ctx.save();
  ctx.globalAlpha = g.alpha * 0.55;
  ctx.fillStyle = g.color;
  ctx.beginPath(); ctx.roundRect(g.x + 2, g.y + 8, g.w - 4, g.h - 10, 6); ctx.fill();
  ctx.fillStyle = g.light;
  ctx.beginPath(); ctx.arc(g.x + g.w / 2, g.y + 8, 9, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, p, ox, oy, t, isLeader, hasKeepCrown, engine) {
  const cx = p.x + p.w / 2 + ox, bottomY = p.y + p.h + oy;
  ctx.save();
  if (p.invuln > 0 && Math.floor(t * 20) % 2 === 0 && p.dashTimer <= 0) ctx.globalAlpha = 0.55;

  if (p.cape && p.cape.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(p.cape[0].x + ox, p.cape[0].y + oy - 2);
    for (let i = 1; i < p.cape.length; i++) ctx.lineTo(p.cape[i].x + ox, p.cape[i].y + oy - (2 - i * 0.25));
    for (let i = p.cape.length - 1; i >= 0; i--) ctx.lineTo(p.cape[i].x + ox, p.cape[i].y + oy + (5 + i * 0.7));
    ctx.closePath();
    ctx.fillStyle = p.palette.dark; ctx.fill();
    ctx.strokeStyle = p.palette.primary; ctx.lineWidth = 1.5; ctx.stroke();
  }

  if (p.wings) {
    const flap = Math.sin(t * (p.grounded ? 6 : 20)) * (p.grounded ? 0.15 : 0.45);
    ctx.save();
    ctx.translate(cx - p.facing * 7, bottomY - 19); ctx.scale(p.facing, 1); ctx.rotate(-0.35 + flap);
    ctx.fillStyle = "rgba(180, 245, 255, 0.9)";
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-18, -14, -22, -2); ctx.quadraticCurveTo(-12, 4, -18, 9); ctx.quadraticCurveTo(-7, 9, 0, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(p.squashX, p.squashY);

  if (p.dashTimer > 0 || hasKeepCrown) {
    const aura = ctx.createRadialGradient(0, -17, 4, 0, -17, 34);
    aura.addColorStop(0, hasKeepCrown ? "rgba(255, 212, 59, 0.55)" : p.palette.glow);
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(0, -17, 34, 0, Math.PI * 2); ctx.fill();
  }

  const stride = p.grounded && Math.abs(p.vx) > 25 ? Math.sin(p.runCycle) * 5 : (p.grounded ? 0 : 3);
  ctx.fillStyle = "#191c2b";
  ctx.beginPath(); ctx.roundRect(-7 + stride, -7, 6, 7, 2); ctx.roundRect(1 - stride, -7, 6, 7, 2); ctx.fill();

  ctx.fillStyle = p.palette.primary;
  ctx.beginPath(); ctx.roundRect(-10, -24, 20, 19, 6); ctx.fill();
  ctx.fillStyle = p.palette.dark; ctx.fillRect(p.facing > 0 ? -10 : 5, -22, 5, 16);
  ctx.fillStyle = "#262230"; ctx.fillRect(-10, -12, 20, 3.5);
  ctx.fillStyle = "#ffd43b"; ctx.fillRect(p.facing > 0 ? 1 : -4, -12.5, 3.5, 4.5);

  ctx.fillStyle = "#1c1f2e"; ctx.beginPath(); ctx.arc(0, -26, 9.5, 0, Math.PI * 2); ctx.fill();

  const eyeOx = p.drawing ? Math.cos(p.aimAngle) * 3.5 : p.facing * 3.2;
  const eyeOy = p.drawing ? Math.sin(p.aimAngle) * 2.2 : 0;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(eyeOx - 3.5, -28 + eyeOy, 3, p.drawing ? 2.8 : 4);
  ctx.fillRect(eyeOx + 1.5, -28 + eyeOy, 3, p.drawing ? 2.8 : 4);

  drawHat(ctx, p.hatIdx, p.palette, p.facing, t);
  ctx.restore();

  if (p.drawing && p.quiver.length > 0) {
    const nextType = p.quiver[p.quiver.length - 1];
    const arrowInfo = ARROW_TYPES[nextType] || ARROW_TYPES.normal;
    const charge = Math.min(1, p.drawTime / 0.5);
    const bx = cx, by = bottomY - 19;

    drawAimTrajectory(ctx, bx, by, p.aimAngle, nextType, charge, arrowInfo.color, engine);

    ctx.save();
    ctx.translate(bx, by); ctx.rotate(p.aimAngle);
    const pull = 4 + charge * 7;
    ctx.strokeStyle = "#e0b070"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(6, 0, 14, -Math.PI * 0.42, Math.PI * 0.42); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(9, -13.5); ctx.lineTo(5 - pull, 0); ctx.lineTo(9, 13.5); ctx.stroke();
    ctx.strokeStyle = arrowInfo.color; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(5 - pull, 0); ctx.lineTo(24 - pull * 0.4, 0); ctx.stroke();
    ctx.fillStyle = charge >= 0.95 ? "#ffffff" : arrowInfo.accent;
    ctx.beginPath(); ctx.arc(25 - pull * 0.4, 0, 3 + charge * 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  if (p.shield) {
    ctx.strokeStyle = `rgba(255, 220, 90, ${0.55 + 0.25 * Math.sin(t * 7)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(cx, bottomY - 17, 25, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(255, 215, 70, 0.12)"; ctx.fill();
  }

  if (hasKeepCrown || isLeader) {
    drawCrownIcon(ctx, cx, bottomY - 46 + Math.sin(t * 5) * 2.5, hasKeepCrown ? 1.15 : 0.72);
  }

  if (ox === 0 && oy === 0) {
    const hudY = bottomY - (hasKeepCrown || isLeader ? 58 : 46);
    const n = p.quiver.length;
    if (n > 0) {
      const startX = cx - ((n - 1) * 8) / 2;
      for (let i = 0; i < n; i++) {
        const info = ARROW_TYPES[p.quiver[i]] || ARROW_TYPES.normal;
        const ax = startX + i * 8;
        ctx.fillStyle = info.color;
        ctx.beginPath(); ctx.moveTo(ax, hudY - 6); ctx.lineTo(ax + 3, hudY + 1); ctx.lineTo(ax - 3, hudY + 1); ctx.closePath(); ctx.fill();
      }
    }
    ctx.font = "800 10px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(8, 10, 18, 0.9)";
    ctx.strokeText(p.name, cx, hudY - 10);
    ctx.fillStyle = p.palette.light; ctx.fillText(p.name, cx, hudY - 10);
  }
  ctx.restore();
}

function drawAimTrajectory(ctx, sx, sy, angle, type, charge, color, engine) {
  const speed = type === "laser" ? 1680 : 970 * (1 + charge * 0.28);
  const grav = type === "laser" ? 0 : (type === "ghost" ? 150 : 600);
  let x = sx + Math.cos(angle) * 18, y = sy + Math.sin(angle) * 18;
  let vx = Math.cos(angle) * speed, vy = Math.sin(angle) * speed;

  ctx.save();
  for (let i = 1; i <= 11; i++) {
    const dt = 0.022;
    x += vx * dt; y += vy * dt; vy += grav * dt;
    if (type !== "ghost" && engine.isSolidTile(Math.floor(mod(x, WORLD_W) / TILE), Math.floor(mod(y, WORLD_H) / TILE))) break;
    ctx.globalAlpha = (1 - i / 12) * (0.45 + charge * 0.45);
    ctx.fillStyle = i % 2 === 0 ? "#ffffff" : color;
    ctx.beginPath(); ctx.arc(x, y, 2.8 - i * 0.14, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawHat(ctx, hatIdx, pal, facing, t) {
  ctx.save();
  ctx.scale(facing, 1);
  switch (hatIdx) {
    case 0:
      ctx.fillStyle = pal.primary; ctx.beginPath(); ctx.arc(0, -28, 10.5, Math.PI * 0.95, Math.PI * 2.1); ctx.lineTo(-14, -27); ctx.closePath(); ctx.fill();
      ctx.fillStyle = pal.light; ctx.fillRect(-2, -37, 10, 2.5); break;
    case 1:
      ctx.fillStyle = "#8a96b3"; ctx.beginPath(); ctx.arc(0, -29, 10.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = "#f2ede1";
      ctx.beginPath(); ctx.moveTo(-8, -32); ctx.quadraticCurveTo(-17, -38, -12, -45); ctx.lineTo(-6, -36); ctx.fill();
      ctx.beginPath(); ctx.moveTo(8, -32); ctx.quadraticCurveTo(17, -38, 12, -45); ctx.lineTo(6, -36); ctx.fill(); break;
    case 2:
      ctx.fillStyle = pal.dark; ctx.beginPath(); ctx.ellipse(0, -33, 15, 3.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.primary; ctx.beginPath(); ctx.moveTo(-10, -33); ctx.lineTo(10, -33); ctx.lineTo(-4, -50); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffd43b"; ctx.fillRect(-9, -35.5, 18, 2.5); break;
    case 3:
      ctx.fillStyle = "#adb8d1"; ctx.beginPath(); ctx.roundRect(-10, -36, 20, 12, 5); ctx.fill();
      ctx.fillStyle = pal.primary; ctx.beginPath(); ctx.ellipse(-2, -40, 10, 4.5, -0.25, 0, Math.PI * 2); ctx.fill(); break;
    case 4:
      ctx.fillStyle = pal.primary;
      ctx.beginPath(); ctx.moveTo(-9, -32); ctx.lineTo(-10, -44); ctx.lineTo(-2, -36); ctx.fill();
      ctx.beginPath(); ctx.moveTo(9, -32); ctx.lineTo(10, -44); ctx.lineTo(2, -36); ctx.fill();
      ctx.fillStyle = pal.light;
      ctx.beginPath(); ctx.moveTo(-8, -34); ctx.lineTo(-8.5, -40); ctx.lineTo(-4, -36); ctx.fill();
      ctx.beginPath(); ctx.moveTo(8, -34); ctx.lineTo(8.5, -40); ctx.lineTo(4, -36); ctx.fill(); break;
    case 5:
      ctx.fillStyle = "#2b3042"; ctx.beginPath(); ctx.arc(0, -30, 11, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
      ctx.fillStyle = "#ffd43b"; ctx.beginPath(); ctx.moveTo(2, -36); ctx.lineTo(-6, -45); ctx.lineTo(2, -40); ctx.lineTo(10, -45); ctx.closePath(); ctx.fill(); break;
    case 6:
      ctx.fillStyle = pal.primary; ctx.beginPath(); ctx.moveTo(-9, -33); ctx.quadraticCurveTo(-16, -44, -10, -46); ctx.lineTo(0, -35); ctx.fill();
      ctx.fillStyle = pal.light; ctx.beginPath(); ctx.moveTo(9, -33); ctx.quadraticCurveTo(16, -44, 10, -46); ctx.lineTo(0, -35); ctx.fill();
      ctx.fillStyle = "#ffd43b"; ctx.beginPath(); ctx.arc(-10, -46, 2.5, 0, Math.PI * 2); ctx.arc(10, -46, 2.5, 0, Math.PI * 2); ctx.fill(); break;
    case 7:
      ctx.strokeStyle = pal.light; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(0, -41 + Math.sin(t * 6) * 1.2, 10, 3, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = pal.primary; ctx.fillRect(-9, -30, 18, 4.5); break;
  }
  ctx.restore();
}

function drawCrownIcon(ctx, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.fillStyle = "#ffd43b"; ctx.strokeStyle = "#8a5a00"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-11, 5); ctx.lineTo(-12, -6); ctx.lineTo(-5, 0); ctx.lineTo(0, -9); ctx.lineTo(5, 0); ctx.lineTo(12, -6); ctx.lineTo(11, 5); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ff4d5a"; ctx.beginPath(); ctx.arc(0, 1, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawLooseCrown(ctx, crown, t) {
  const bob = Math.sin(t * 5) * 4;
  const g = ctx.createRadialGradient(crown.x, crown.y + bob, 4, crown.x, crown.y + bob, 44);
  g.addColorStop(0, "rgba(255, 212, 59, 0.55)"); g.addColorStop(1, "rgba(255, 212, 59, 0)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(crown.x, crown.y + bob, 44, 0, Math.PI * 2); ctx.fill();
  drawCrownIcon(ctx, crown.x, crown.y + bob, 1.35);
}

function drawArrow(ctx, a, ox, oy, t) {
  const info = ARROW_TYPES[a.type] || ARROW_TYPES.normal;
  if (a.live && a.trail.length > 1 && ox === 0 && oy === 0) {
    ctx.save();
    for (let i = 1; i < a.trail.length; i++) {
      const p0 = a.trail[i - 1], p1 = a.trail[i];
      if (Math.abs(p1.x - p0.x) > 120 || Math.abs(p1.y - p0.y) > 120) continue;
      const frac = i / a.trail.length;
      ctx.strokeStyle = info.color; ctx.globalAlpha = frac * 0.5; ctx.lineWidth = 3.2 * frac;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(a.x + a.w / 2 + ox, a.y + a.h / 2 + oy); ctx.rotate(a.angle);
  if (a.type === "ghost") ctx.globalAlpha = 0.78 + 0.18 * Math.sin(t * 20);

  ctx.fillStyle = a.live ? (a.ownerPalette?.primary || info.accent) : "#8e96ad";
  ctx.beginPath(); ctx.moveTo(-18, -4.5); ctx.lineTo(-10, -1.5); ctx.lineTo(-15, 0); ctx.lineTo(-10, 1.5); ctx.lineTo(-18, 4.5); ctx.lineTo(-14, 0); ctx.closePath(); ctx.fill();

  ctx.fillStyle = a.live ? info.color : "#b8c0d4"; ctx.fillRect(-15, -1.6, 22, 3.2);

  if (a.type === "bomb") {
    const blink = a.armed && Math.floor(t * 24) % 2 === 0;
    ctx.fillStyle = blink ? "#ffffff" : "#ff4433"; ctx.beginPath(); ctx.arc(9, 0, a.armed ? 6.5 : 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffdd55"; ctx.beginPath(); ctx.arc(10, -1.5, 2, 0, Math.PI * 2); ctx.fill();
  } else if (a.type === "laser") {
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(4, -5); ctx.lineTo(4, 5); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = a.live ? info.accent : "#dce2f0";
    ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(4, -4.5); ctx.lineTo(6, 0); ctx.lineTo(4, 4.5); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawChest(ctx, c, t) {
  const bob = c.opened ? 0 : Math.sin(t * 4.5 + c.x) * 2.5;
  const x = c.x, y = c.y + bob;
  ctx.save();
  if (c.opened) ctx.globalAlpha = Math.max(0, 1 - c.openAnim / 0.7);
  else {
    const g = ctx.createRadialGradient(x, y, 4, x, y, 40);
    g.addColorStop(0, "rgba(255, 212, 59, 0.42)"); g.addColorStop(1, "rgba(255, 212, 59, 0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 40, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#6e3f1d"; ctx.strokeStyle = "#ffd43b"; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.roundRect(x - 14, y - 10, 28, 20, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ffd43b"; ctx.fillRect(x - 14, y - 2, 28, 3); ctx.fillRect(x - 3, y - 4, 6, 8);
  ctx.restore();
}

function drawMeteorTelegraphs(ctx, engine, t) {
  for (const m of engine.meteors) {
    if (!m.telegraph || m.telegraph <= 0) continue;
    const pulse = 0.25 + 0.35 * Math.sin(t * 32);
    ctx.save();
    ctx.fillStyle = `rgba(255, 65, 45, ${pulse * 0.5})`; ctx.fillRect(m.x - 18, 0, 36, WORLD_H);
    ctx.strokeStyle = `rgba(255, 190, 90, ${pulse})`; ctx.lineWidth = 2; ctx.setLineDash([10, 10]);
    ctx.beginPath(); ctx.moveTo(m.x, 0); ctx.lineTo(m.x, WORLD_H); ctx.stroke();
    ctx.restore();
  }
}

function drawMeteor(ctx, m) {
  ctx.save();
  const g = ctx.createRadialGradient(m.x, m.y, 4, m.x, m.y, 34);
  g.addColorStop(0, "#fff5b8"); g.addColorStop(0.4, "#ff6b35"); g.addColorStop(1, "rgba(255, 50, 20, 0)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#3a1b1b"; ctx.beginPath(); ctx.arc(m.x, m.y, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffdd55"; ctx.beginPath(); ctx.arc(m.x - 3, m.y + 3, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawCountdownBanner(ctx, engine) {
  ctx.save();
  ctx.fillStyle = "rgba(7, 9, 18, 0.45)";
  ctx.fillRect(0, WORLD_H / 2 - 96, WORLD_W, 192);
  ctx.textAlign = "center";
  ctx.font = "800 18px system-ui, sans-serif";
  ctx.fillStyle = "#ffd43b";
  ctx.fillText(`ROUND ${engine.roundNumber}  ·  ${engine.arena.name.toUpperCase()}`, WORLD_W / 2, WORLD_H / 2 - 46);
  ctx.font = "900 84px 'Trebuchet MS', system-ui, sans-serif";
  ctx.lineWidth = 10; ctx.strokeStyle = "#090b14";
  const label = String(Math.max(1, engine.countdownVal));
  ctx.strokeText(label, WORLD_W / 2, WORLD_H / 2 + 46);
  ctx.fillStyle = "#ffffff"; ctx.fillText(label, WORLD_W / 2, WORLD_H / 2 + 46);
  ctx.restore();
}
