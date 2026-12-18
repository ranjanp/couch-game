// High-Craft 2D Top-Down Diorama & Racing Renderer for Apex Overdrive (1280x720)

import { drawCenterBanner } from "/shared/fx.js";
import { WORLD_W, WORLD_H, ITEMS } from "../shared/constants.js";
import { SUMO_ARENA, bakeTrackCanvas } from "./tracks.js";

export class RaceRenderer {
  constructor() {
    this.trackCache = new Map();
    this.skidCanvas = document.createElement("canvas");
    this.skidCanvas.width = WORLD_W;
    this.skidCanvas.height = WORLD_H;
    this.skidCtx = this.skidCanvas.getContext("2d");
  }

  clearSkids() { this.skidCtx.clearRect(0, 0, WORLD_W, WORLD_H); }

  _getTrackCanvas(track) {
    let c = this.trackCache.get(track.id);
    if (!c) { c = bakeTrackCanvas(track); this.trackCache.set(track.id, c); }
    return c;
  }

  _flushSkids(engine) {
    if (engine.pendingSkids.length === 0) return;
    const sctx = this.skidCtx;
    sctx.save();
    sctx.lineCap = "round";
    for (const sk of engine.pendingSkids) {
      if (sk.scorch) {
        const g = sctx.createRadialGradient(sk.x, sk.y, 2, sk.x, sk.y, sk.r);
        g.addColorStop(0, "rgba(10, 8, 12, 0.72)");
        g.addColorStop(0.55, "rgba(45, 22, 14, 0.35)");
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        sctx.fillStyle = g; sctx.beginPath(); sctx.arc(sk.x, sk.y, sk.r, 0, Math.PI * 2); sctx.fill();
      } else {
        sctx.strokeStyle = sk.color; sctx.lineWidth = sk.width;
        sctx.beginPath(); sctx.moveTo(sk.x1, sk.y1); sctx.lineTo(sk.x2, sk.y2); sctx.stroke();
      }
    }
    sctx.restore();
    engine.pendingSkids.length = 0;
  }

  render(ctx, engine) {
    const t = engine.worldTime;
    this._flushSkids(engine);

    ctx.save();
    if (engine.fx.camShake > 0.1) {
      ctx.translate((Math.random() - 0.5) * 2 * engine.fx.camShake, (Math.random() - 0.5) * 2 * engine.fx.camShake);
    }

    const isSumo = engine.mode === "bumper";
    if (isSumo) drawSumoArena(ctx, engine, t);
    else ctx.drawImage(this._getTrackCanvas(engine.track), 0, 0);

    if (isSumo) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(SUMO_ARENA.cx, SUMO_ARENA.cy, Math.max(10, engine.sumoRadius - 2), 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(this.skidCanvas, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(this.skidCanvas, 0, 0);
    }

    const pads = isSumo ? SUMO_ARENA.boostPads : engine.track.boostPads;
    for (const pad of pads) drawBoostPad(ctx, pad, t);
    if (!isSumo) for (const ramp of engine.track.jumpRamps) drawJumpRamp(ctx, ramp, t);
    for (const oil of engine.oils) drawOilSlick(ctx, oil, t);

    for (const orb of engine.itemOrbs) {
      if (orb.respawn > 0) continue;
      if (isSumo && Math.hypot(orb.x - SUMO_ARENA.cx, orb.y - SUMO_ARENA.cy) > engine.sumoRadius - 22) continue;
      drawItemOrb(ctx, orb, t);
    }

    let knockoutTargetId = null;
    if (engine.mode === "knockout" && engine.phase === "playing") {
      const living = [...engine.players.values()].filter((p) => p.alive).sort((a, b) => b.totalProgress - a.totalProgress);
      if (living.length > 1) knockoutTargetId = living[living.length - 1].id;
    }

    const night = isSumo || engine.track.night;
    const cars = [...engine.players.values()].filter((p) => p.alive).sort((a, b) => a.z - b.z);
    for (const car of cars) drawCar(ctx, car, t, night, car.id === knockoutTargetId);
    for (const m of engine.missiles) drawMissile(ctx, m, engine, t);

    engine.fx.drawWorldFx(ctx);
    drawAmbient(ctx, engine, t);

    ctx.restore();

    engine.fx.drawScreenFx(ctx);

    if (engine.phase === "countdown") drawRaceLights(ctx, engine);
    else if (engine.phase === "round_end") {
      drawCenterBanner(ctx, WORLD_W, WORLD_H, engine.roundBanner, engine.roundWinner ? engine.roundWinner.livery.stripe : "#ffd43b");
    }
  }
}

function drawSumoArena(ctx, engine, t) {
  const cx = SUMO_ARENA.cx, cy = SUMO_ARENA.cy, r = engine.sumoRadius;
  const bg = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  bg.addColorStop(0, "#070c22"); bg.addColorStop(0.5, "#111942"); bg.addColorStop(1, "#1f143b");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  ctx.fillStyle = "rgba(130, 175, 255, 0.08)";
  for (let i = 0; i < 12; i++) {
    const clx = ((i * 190 + t * (12 + (i % 4) * 5)) % (WORLD_W + 240)) - 120;
    const cly = 90 + ((i * 97) % (WORLD_H - 160));
    ctx.beginPath(); ctx.ellipse(clx, cly, 95 + (i % 3) * 35, 28 + (i % 2) * 14, 0, 0, Math.PI * 2); ctx.fill();
  }

  ctx.save();
  ctx.strokeStyle = "rgba(255, 77, 90, 0.22)"; ctx.lineWidth = 2; ctx.setLineDash([10, 12]);
  ctx.beginPath(); ctx.arc(cx, cy, SUMO_ARENA.startRadius, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "rgba(0, 0, 0, 0.55)"; ctx.beginPath(); ctx.arc(cx, cy + 26, r + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#161d3a"; ctx.beginPath(); ctx.arc(cx, cy + 12, r, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const deckGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, r);
  deckGrad.addColorStop(0, "#232a4d"); deckGrad.addColorStop(0.76, "#1b203d"); deckGrad.addColorStop(1, "#2b1630");
  ctx.fillStyle = deckGrad; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  ctx.strokeStyle = "rgba(0, 229, 255, 0.11)"; ctx.lineWidth = 1.5;
  for (let x = cx - 320; x <= cx + 320; x += 40) { ctx.beginPath(); ctx.moveTo(x, cy - r); ctx.lineTo(x, cy + r); ctx.stroke(); }
  for (let y = cy - 320; y <= cy + 320; y += 40) { ctx.beginPath(); ctx.moveTo(cx - r, y); ctx.lineTo(cx + r, y); ctx.stroke(); }

  ctx.strokeStyle = "rgba(0, 229, 255, 0.25)"; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, 70, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 145, 0, Math.PI * 2); ctx.stroke();

  ctx.strokeStyle = `rgba(255, 46, 85, ${0.22 + 0.16 * Math.sin(t * 9)})`; ctx.lineWidth = 24;
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(10, r - 12), 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = engine.sumoShrinkDelay <= 0 ? "#ff2e55" : "#00e5ff"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

function drawBoostPad(ctx, pad, t) {
  ctx.save(); ctx.translate(pad.x, pad.y); ctx.rotate(pad.angle);
  ctx.fillStyle = "rgba(0, 229, 255, 0.16)"; ctx.strokeStyle = "rgba(0, 229, 255, 0.55)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(-24, -17, 48, 34, 6); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const phase = ((t * 4.5 - i * 0.33) % 1 + 1) % 1, x = -14 + i * 12;
    ctx.strokeStyle = phase > 0.6 ? "#ffffff" : "#00f0ff"; ctx.lineWidth = 3.2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(x - 5, -10); ctx.lineTo(x + 4, 0); ctx.lineTo(x - 5, 10); ctx.stroke();
  }
  ctx.restore();
}

function drawJumpRamp(ctx, ramp, t) {
  ctx.save(); ctx.translate(ramp.x, ramp.y); ctx.rotate(ramp.angle);
  const g = ctx.createLinearGradient(-22, 0, 22, 0);
  g.addColorStop(0, "rgba(255, 190, 11, 0.25)"); g.addColorStop(1, "rgba(255, 190, 11, 0.92)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-22, -18, 44, 36, 4); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.fillRect(18, -18, 4, 36);
  ctx.strokeStyle = `rgba(18, 14, 8, ${0.55 + (0.5 + 0.5 * Math.sin(t * 8)) * 0.4})`; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(-6, -9); ctx.lineTo(6, 0); ctx.lineTo(-6, 9); ctx.moveTo(4, -9); ctx.lineTo(14, 0); ctx.lineTo(4, 9); ctx.stroke();
  ctx.restore();
}

function drawItemOrb(ctx, orb, t) {
  const pulse = 1 + 0.12 * Math.sin(t * 5 + orb.phase), hue = (t * 95 + orb.phase * 70) % 360;
  ctx.save(); ctx.translate(orb.x, orb.y); ctx.scale(pulse, pulse);
  const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 26);
  glow.addColorStop(0, `hsla(${hue}, 100%, 65%, 0.65)`); glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.rotate(t * 2.2 + orb.phase);
  ctx.fillStyle = `hsla(${hue}, 95%, 58%, 0.88)`; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(12, 0); ctx.lineTo(0, 12); ctx.lineTo(-12, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.font = "900 13px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff"; ctx.fillText("?", 0, 1);
  ctx.restore();
}

function drawOilSlick(ctx, oil, t) {
  ctx.save(); ctx.globalAlpha = Math.min(1, oil.life / 1.5) * 0.9; ctx.translate(oil.x, oil.y);
  ctx.fillStyle = "#0b0c14"; ctx.beginPath(); ctx.ellipse(0, 0, oil.r, oil.r * 0.78, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `hsla(${(t * 80) % 360}, 90%, 60%, 0.55)`; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(-4, -3, oil.r * 0.45, 0, Math.PI * 1.4); ctx.stroke();
  ctx.restore();
}

function drawMissile(ctx, m, engine, t) {
  if (m.target != null) {
    const tgt = engine.players.get(m.target);
    if (tgt && tgt.alive && !tgt.falling) {
      ctx.save(); ctx.translate(tgt.x, tgt.y); ctx.rotate(t * 5);
      ctx.strokeStyle = "#ff2e55"; ctx.lineWidth = 2.2; ctx.setLineDash([7, 7]);
      ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
  ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.angle);
  ctx.fillStyle = "#ffbe0b"; ctx.beginPath(); ctx.moveTo(-16 - Math.random() * 6, 0); ctx.lineTo(-8, -4.5); ctx.lineTo(-8, 4.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.roundRect(-9, -4, 16, 8, 3); ctx.fill();
  ctx.fillStyle = "#ff2e55"; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(5, -4.5); ctx.lineTo(5, 4.5); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawCar(ctx, p, t, night, isKnockoutTarget) {
  const drawAngle = p.angle + p.visualSlip + p.spinAngle;
  const elev = Math.max(0, p.z);
  const scale = p.falling ? Math.max(0.18, 1 + p.z / 210) : 1 + elev / 155;

  if (!p.falling) {
    ctx.save(); ctx.translate(p.x + 5 + elev * 0.25, p.y + 6 + elev * 0.35); ctx.rotate(drawAngle);
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(0.18, 0.45 - elev * 0.002)})`;
    ctx.beginPath(); ctx.roundRect(-18, -11, 36, 22, 7); ctx.fill();
    ctx.restore();
  }

  if (isKnockoutTarget) {
    const pulse = 0.55 + 0.45 * Math.sin(t * 14);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * 2.5);
    ctx.strokeStyle = `rgba(255, 46, 85, ${pulse})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 29 + pulse * 4, 0, Math.PI * 2); ctx.stroke();
    for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(35, 0); ctx.stroke(); }
    ctx.restore();
  }

  if (p.drafting && !p.falling) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.42)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(20, -10); ctx.lineTo(-16, -15); ctx.moveTo(20, 10); ctx.lineTo(-16, 15); ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(p.x, p.y - elev * 0.35);
  ctx.scale(scale, scale);

  if (night && !p.falling) {
    ctx.save(); ctx.rotate(drawAngle);
    const beam = ctx.createLinearGradient(14, 0, 118, 0);
    beam.addColorStop(0, "rgba(255, 252, 225, 0.24)"); beam.addColorStop(1, "rgba(255, 252, 225, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.moveTo(14, -7); ctx.lineTo(118, -34); ctx.lineTo(118, 34); ctx.lineTo(14, 7); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.rotate(drawAngle);

  if (p.driftTier > 0 || p.boostTimer > 0) {
    const glowCol = p.boostTimer > 0 ? p.boostColor : p.driftTier === 3 ? "#ff4db8" : p.driftTier === 2 ? "#ffbe0b" : "#00e5ff";
    const g = ctx.createRadialGradient(-12, 0, 2, -12, 0, 28);
    g.addColorStop(0, glowCol + "aa"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(-12, 0, 28, 0, Math.PI * 2); ctx.fill();
  }

  if (p.boostTimer > 0) {
    const fl = 14 + Math.random() * 14;
    ctx.fillStyle = p.boostColor;
    ctx.beginPath(); ctx.moveTo(-16, -6); ctx.lineTo(-16 - fl, -3); ctx.lineTo(-16, 0); ctx.moveTo(-16, 0); ctx.lineTo(-16 - fl, 3); ctx.lineTo(-16, 6); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(-16, -4); ctx.lineTo(-16 - fl * 0.55, 0); ctx.lineTo(-16, 4); ctx.fill();
  }

  drawCarChassis(ctx, p.modelIdx, p.livery, p.drifting);
  ctx.restore();

  if (p.shieldTimer > 0) {
    ctx.strokeStyle = `rgba(46, 229, 141, ${0.5 + 0.3 * Math.sin(t * 10)})`; ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(46, 229, 141, 0.14)"; ctx.fill();
  }
  ctx.restore();

  if (!p.falling) {
    const labelY = p.y - elev * 0.35 - 24;
    ctx.save(); ctx.font = "800 10px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(8, 10, 18, 0.92)";
    const tag = p.item ? `${p.name} ${ITEMS[p.item].icon}` : p.name;
    ctx.strokeText(tag, p.x, labelY); ctx.fillStyle = p.livery.stripe; ctx.fillText(tag, p.x, labelY);
    ctx.restore();
  }
}

export function drawCarChassis(ctx, modelIdx, liv, drifting) {
  ctx.fillStyle = "#11131d";
  if (modelIdx === 1) {
    ctx.fillRect(6, -12, 8, 4.5); ctx.fillRect(6, 7.5, 8, 4.5); ctx.fillRect(-14, -12.5, 9, 5); ctx.fillRect(-14, 7.5, 9, 5);
  } else if (modelIdx === 5) {
    ctx.fillRect(9, -4, 7, 8); ctx.fillRect(-16, -4.5, 8, 9);
  } else {
    ctx.fillRect(6, -11, 7, 3.5); ctx.fillRect(6, 7.5, 7, 3.5); ctx.fillRect(-13, -11, 7, 3.5); ctx.fillRect(-13, 7.5, 7, 3.5);
  }

  switch (modelIdx) {
    case 0:
      ctx.fillStyle = liv.primary; ctx.beginPath(); ctx.roundRect(-16, -9.5, 32, 19, 6); ctx.fill();
      ctx.fillStyle = liv.stripe; ctx.fillRect(-16, -2.2, 32, 4.4);
      ctx.fillStyle = "#12182b"; ctx.beginPath(); ctx.roundRect(-6, -6.5, 13, 13, 3.5); ctx.fill();
      ctx.fillStyle = liv.dark; ctx.fillRect(-17, -10.5, 4, 21); break;
    case 1:
      ctx.fillStyle = liv.primary; ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(8, -6); ctx.lineTo(-14, -7.5); ctx.lineTo(-14, 7.5); ctx.lineTo(8, 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = liv.stripe; ctx.fillRect(14, -10.5, 3.5, 21);
      ctx.fillStyle = liv.dark; ctx.fillRect(-18, -11, 4.5, 22);
      ctx.fillStyle = "#111524"; ctx.beginPath(); ctx.ellipse(-1, 0, 6.5, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill(); break;
    case 2:
      ctx.fillStyle = liv.primary; ctx.beginPath(); ctx.roundRect(-17, -10.5, 34, 21, 4); ctx.fill();
      ctx.fillStyle = liv.stripe; ctx.fillRect(-17, -4.5, 34, 2.6); ctx.fillRect(-17, 1.9, 34, 2.6);
      ctx.fillStyle = "#12182b"; ctx.beginPath(); ctx.roundRect(-9, -7, 13, 14, 2.5); ctx.fill();
      ctx.fillStyle = "#cfd8e8"; ctx.fillRect(7, -3.5, 6, 7); break;
    case 3:
      ctx.fillStyle = liv.primary; ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(4, -10.5); ctx.lineTo(-16, -9.5); ctx.lineTo(-13, 0); ctx.lineTo(-16, 9.5); ctx.lineTo(4, 10.5); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = liv.stripe; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = "#0e1529"; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-5, -5.5); ctx.lineTo(-5, 5.5); ctx.closePath(); ctx.fill(); break;
    case 4:
      ctx.fillStyle = liv.primary; ctx.beginPath(); ctx.roundRect(-17, -11, 34, 22, 5); ctx.fill();
      ctx.fillStyle = liv.dark; ctx.fillRect(-15, -8, 12, 16);
      ctx.fillStyle = "#141724"; ctx.beginPath(); ctx.arc(-9, 0, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = liv.stripe; ctx.beginPath(); ctx.roundRect(-2, -8, 10, 16, 3); ctx.fill();
      ctx.fillStyle = "#141828"; ctx.fillRect(7, -7.5, 5, 15); break;
    case 5:
      ctx.fillStyle = liv.primary; ctx.beginPath(); ctx.moveTo(17, 0); ctx.quadraticCurveTo(6, -8.5, -15, -6.5); ctx.lineTo(-15, 6.5); ctx.quadraticCurveTo(6, 8.5, 17, 0); ctx.fill();
      ctx.fillStyle = liv.stripe; ctx.fillRect(-12, -1.8, 25, 3.6);
      ctx.fillStyle = "#101424"; ctx.beginPath(); ctx.arc(-2, 0, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = liv.stripe; ctx.beginPath(); ctx.arc(0, 0, 2.5, -0.9, 0.9); ctx.fill(); break;
  }

  ctx.fillStyle = "#fffde0"; ctx.fillRect(14, -7, 2.5, 3.5); ctx.fillRect(14, 3.5, 2.5, 3.5);
  ctx.fillStyle = drifting ? "#ff1f44" : "rgba(255, 45, 70, 0.7)";
  ctx.fillRect(-16.5, -7.5, 2.5, 4); ctx.fillRect(-16.5, 3.5, 2.5, 4);
}

function drawAmbient(ctx, engine, t) {
  const kind = engine.mode === "bumper" ? "clouds" : engine.track.theme.ambient;
  if (kind === "clouds") return;
  ctx.save();
  for (const a of engine.ambient) {
    ctx.globalAlpha = a.alpha * (0.6 + 0.4 * Math.sin(t * 3 + a.phase));
    ctx.fillStyle = kind === "snow" ? "#e6f9ff" : kind === "dust" ? "#ffd29d" : "#70f0ff";
    ctx.beginPath(); ctx.arc(a.x, a.y, a.size * 0.75, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawRaceLights(ctx, engine) {
  const cx = WORLD_W / 2, cy = WORLD_H / 2 - 20;
  const lit = 4 - Math.max(1, Math.min(3, engine.countdownVal));

  ctx.save();
  ctx.fillStyle = "rgba(8, 10, 22, 0.88)"; ctx.strokeStyle = "rgba(255, 255, 255, 0.22)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(cx - 175, cy - 68, 350, 136, 20); ctx.fill(); ctx.stroke();

  ctx.font = "900 15px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#00e5ff";
  const label = engine.mode === "bumper"
    ? `ROUND ${engine.roundNumber} · SKYLINE SUMO`
    : `${engine.track.name.toUpperCase()} · ${engine.mode === "knockout" ? "KNOCKOUT" : `${engine.totalLaps} LAPS`}`;
  ctx.fillText(label, cx, cy - 36);

  for (let i = 0; i < 3; i++) {
    const lx = cx - 80 + i * 80, ly = cy + 12, isOn = i < lit;
    if (isOn) {
      const g = ctx.createRadialGradient(lx, ly, 4, lx, ly, 42);
      g.addColorStop(0, "rgba(255, 46, 85, 0.75)"); g.addColorStop(1, "rgba(255, 46, 85, 0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, 42, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = isOn ? "#ff2e55" : "#22263b";
    ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(lx, ly, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.font = "700 12px system-ui, sans-serif"; ctx.fillStyle = "rgba(235, 242, 255, 0.75)";
  ctx.fillText("HOLD DRIFT ON GREEN FOR A BOOST START!", cx, cy + 56);
  ctx.restore();
}
