// Shared visual juice & particle/callout/reaction manager for 2D canvas games

import { clamp, mod } from "./math.js";

export class FxManager {
  constructor(worldW = 1280, worldH = 720, { wrapX = false } = {}) {
    this.worldW = worldW;
    this.worldH = worldH;
    this.wrapX = wrapX;

    this.particles = [];
    this.shockwaves = [];
    this.callouts = [];
    this.reactions = [];

    this.hitStop = 0;
    this.camShake = 0;
    this.flashAlpha = 0;
    this.flashColor = "#ffffff";
  }

  clearRoundFx() {
    this.callouts.length = 0;
  }

  clearAll() {
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.callouts.length = 0;
  }

  shake(amount) {
    this.camShake = Math.max(this.camShake, amount);
  }

  flash(color, alpha = 0.25) {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  freeze(seconds) {
    this.hitStop = Math.max(this.hitStop, seconds);
  }

  addParticle(pt) {
    this.particles.push(pt);
  }

  burst(x, y, color, count, speed, life, { grav = 0, drag = 0, upBias = 0, rectChance = 0.42 } = {}) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.85);
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - upBias,
        size: 2.5 + Math.random() * 4.5,
        color,
        life: life * (0.6 + Math.random() * 0.6),
        maxLife: life,
        grav,
        drag,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 10,
        shape: Math.random() < rectChance ? "rect" : "circle",
      });
    }
  }

  confetti(colors, rate, dt) {
    if (Math.random() < dt * rate) {
      const color = colors[Math.floor(Math.random() * colors.length)];
      this.particles.push({
        x: Math.random() * this.worldW,
        y: -10,
        vx: (Math.random() - 0.5) * 100,
        vy: 90 + Math.random() * 145,
        size: 5 + Math.random() * 5,
        color,
        life: 3.5,
        maxLife: 3.5,
        grav: 50,
        drag: 0,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 9,
        shape: "rect",
      });
    }
  }

  shockwave(x, y, color, maxR, dur) {
    this.shockwaves.push({ x, y, color, maxR, life: dur, maxLife: dur });
  }

  callout(x, y, text, color = "#ffffff", scale = 1, dur = 1.08) {
    this.callouts.push({
      x: clamp(x, 130, this.worldW - 130),
      y: clamp(y, 75, this.worldH - 65),
      text, color, scale, life: dur, maxLife: dur,
    });
  }

  reaction(name, color, emoji) {
    this.reactions.push({
      x: 160 + Math.random() * (this.worldW - 320),
      y: this.worldH - 38,
      vx: (Math.random() - 0.5) * 40,
      vy: -95 - Math.random() * 45,
      emoji, name, color, life: 2.4, maxLife: 2.4,
    });
  }

  // Call before hit-stop check; returns true if simulation is frozen this tick.
  tickHitStop(realDt) {
    if (this.hitStop > 0) {
      this.hitStop -= realDt;
      this.camShake = Math.max(0, this.camShake - realDt * 24);
      return true;
    }
    return false;
  }

  updateCamera(realDt) {
    this.camShake = Math.max(0, this.camShake - realDt * 42);
    this.flashAlpha = Math.max(0, this.flashAlpha - realDt * 2.8);
  }

  update(dt) {
    for (const pt of this.particles) {
      pt.x = this.wrapX ? mod(pt.x + pt.vx * dt, this.worldW) : pt.x + pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.grav) pt.vy += pt.grav * dt;
      if (pt.drag) {
        const k = Math.pow(pt.drag, dt);
        pt.vx *= k;
        pt.vy *= k;
      }
      if (pt.rot !== undefined) pt.rot += (pt.vrot || 0) * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);

    for (const sw of this.shockwaves) sw.life -= dt;
    this.shockwaves = this.shockwaves.filter((sw) => sw.life > 0);

    for (const c of this.callouts) {
      c.y -= 35 * dt;
      c.life -= dt;
    }
    this.callouts = this.callouts.filter((c) => c.life > 0);
  }

  updateReactions(realDt, worldTime) {
    for (const r of this.reactions) {
      r.x += (r.vx + Math.sin(worldTime * 4 + r.y * 0.03) * 26) * realDt;
      r.y += r.vy * realDt;
      r.life -= realDt;
    }
    this.reactions = this.reactions.filter((r) => r.life > 0);
  }

  // --- Shared Canvas Renderers ---

  drawWorldFx(ctx) {
    for (const pt of this.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.translate(pt.x, pt.y);
      if (pt.shape === "rect") {
        ctx.rotate(pt.rot || 0);
        ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size * 0.7);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, pt.size * (0.42 + 0.58 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const sw of this.shockwaves) {
      const prog = 1 - sw.life / sw.maxLife;
      const r = sw.maxR * (0.16 + 0.84 * Math.sin(prog * Math.PI * 0.5));
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = (1 - prog) * 0.85;
      ctx.lineWidth = Math.max(1.5, 6.5 * (1 - prog));
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawScreenFx(ctx) {
    if (this.flashAlpha > 0.005) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillRect(0, 0, this.worldW, this.worldH);
      ctx.globalAlpha = 1;
    }

    for (const c of this.callouts) {
      const prog = 1 - c.life / c.maxLife;
      const pop = prog < 0.14 ? 0.62 + (prog / 0.14) * 0.52 : 1.0;
      const alpha = prog > 0.7 ? (1 - prog) / 0.3 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale * pop, c.scale * pop);
      ctx.font = "900 25px 'Trebuchet MS', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 6;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(8, 10, 20, 0.92)";
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);
      ctx.restore();
    }

    for (const r of this.reactions) {
      const alpha = Math.min(1, r.life / 0.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "34px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(r.emoji, r.x, r.y);
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillStyle = r.color;
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.lineWidth = 3;
      ctx.strokeText(r.name, r.x, r.y + 15);
      ctx.fillText(r.name, r.x, r.y + 15);
      ctx.restore();
    }
  }
}

export function drawCenterBanner(ctx, worldW, worldH, text, color = "#ffd43b") {
  ctx.save();
  ctx.fillStyle = "rgba(7, 9, 20, 0.62)";
  ctx.fillRect(0, worldH / 2 - 60, worldW, 120);
  ctx.textAlign = "center";
  ctx.font = "900 42px 'Trebuchet MS', system-ui, sans-serif";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#090b14";
  ctx.strokeText(text, worldW / 2, worldH / 2 + 13);
  ctx.fillStyle = color;
  ctx.fillText(text, worldW / 2, worldH / 2 + 13);
  ctx.restore();
}
