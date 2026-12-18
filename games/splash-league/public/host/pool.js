import { POOLS, TEAMS } from "../shared/constants.js";
import { BUMPERS, FIELD, LANES, VORTICES } from "./levels.js";

const turn = Math.PI * 2;
const ink = "#0b3449";

export function oval(ctx, x, y, width, height, fill, stroke, weight = 2) {
  ctx.beginPath();
  ctx.ellipse(x, y, width, height, 0, 0, turn);
  paint(ctx, fill, stroke, weight);
}

export function box(ctx, x, y, width, height, radius, fill, stroke, weight = 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  paint(ctx, fill, stroke, weight);
}

function paint(ctx, fill, stroke, weight) {
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }
}

function frond(ctx, angle, length, light, dark) {
  ctx.save();
  ctx.rotate(angle);
  ctx.scale(length / 215, length / 215);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(58, -45, 173, -19, 215, 42);
  ctx.quadraticCurveTo(106, 12, 0, 0);
  paint(ctx, dark, "#085856", 2);
  for (let index = 1; index < 10; index++) {
    const ratio = index / 10;
    const x = ratio * 218;
    const y = ratio * ratio * 66 - ratio * 25;
    const spread = 46 * Math.sin(ratio * Math.PI) + 10;
    ctx.beginPath();
    ctx.moveTo(x - 26, y - 6);
    ctx.quadraticCurveTo(x + 4, y - 6, x + 25, y + spread);
    ctx.quadraticCurveTo(x - 5, y + spread * 0.55, x - 26, y - 6);
    paint(ctx, dark, "#085856", 1.2);
    ctx.beginPath();
    ctx.moveTo(x - 28, y - 5);
    ctx.quadraticCurveTo(x, y - spread * 0.76, x + 32, y - spread * 0.48);
    ctx.lineTo(x, y);
    paint(ctx, light);
  }
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(96, -14, 210, 40);
  paint(ctx, null, "#c1ed74", 3);
  ctx.restore();
}

function palms(ctx, x, y, angle, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.shadowOffsetY = 11 * scale;
  ctx.shadowColor = "#003a5429";
  frond(ctx, 1.39, 234, "#1abd85", "#057d65");
  frond(ctx, 0.03, 281, "#45d57c", "#05876b");
  frond(ctx, 0.85, 201, "#71d95c", "#039b62");
  frond(ctx, 0.38, 168, "#a4e658", "#36b24d");
  ctx.restore();
}

export function lifeRing(ctx, x, y, radius, color, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(radius / 60, radius / 60);
  oval(ctx, 0, 0, 47, 47, null, ink, 32);
  oval(ctx, 0, 0, 47, 47, null, color, 25);
  ctx.lineCap = "butt";
  for (let index = 0; index < 4; index++) {
    ctx.rotate(turn / 4);
    ctx.beginPath();
    ctx.arc(0, 0, 47, -0.32, 0.32);
    paint(ctx, null, "#fffbee", 25);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, 53, 0.38, 0.92);
    paint(ctx, null, "#ffffffab", 4);
    ctx.lineCap = "butt";
  }
  oval(ctx, 0, 0, 38, 38, null, "#062e4e33", 6);
  ctx.restore();
}

function water(ctx, x, y, width, height, pool, lobby) {
  const gradient = ctx.createLinearGradient(x, y, x + width * 0.38, y + height);
  gradient.addColorStop(0, pool.water[1]);
  gradient.addColorStop(0.67, pool.water[0]);
  gradient.addColorStop(1, pool.tile);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);
  const size = lobby ? 79 : 47;
  for (let row = 0; row < height / size; row++) {
    for (let column = 0; column < width / size; column++) {
      const level = Math.sin(column * 73 + row * 137) * 0.027;
      ctx.fillStyle = level > 0 ? `rgba(255,255,234,${level})` : `rgba(0,52,95,${-level})`;
      ctx.fillRect(x + column * size, y + row * size, size, size);
    }
  }
  ctx.beginPath();
  for (let column = x; column < x + width; column += size) {
    ctx.moveTo(column, y);
    ctx.lineTo(column, y + height);
  }
  for (let row = y; row < y + height; row += size) {
    ctx.moveTo(x, row);
    ctx.lineTo(x + width, row);
  }
  paint(ctx, null, "#07517016", 1.6);
  const step = lobby ? 113 : 86;
  const point = (column, row) => ({
    x: x + step * (column + Math.sin(column * 44 + row * 7) * 0.3),
    y: y + step * (row * 0.73 + Math.cos(row * 18 + column * 82) * 0.21),
  });
  ctx.beginPath();
  for (let row = -1; row < height / (step * 0.73) + 1; row++) {
    for (let column = -1; column < width / step + 1; column++) {
      const corners = [point(column, row), point(column + 1, row), point(column + 1, row + 1), point(column, row + 1)];
      for (let index = 0; index < 4; index++) {
        const start = corners[index], end = corners[(index + 1) % 4];
        const midX = (start.x + end.x) / 2, midY = (start.y + end.y) / 2;
        if (!index) ctx.moveTo(midX, midY);
        const next = corners[(index + 2) % 4];
        ctx.bezierCurveTo(end.x, end.y, end.x, end.y, (end.x + next.x) / 2, (end.y + next.y) / 2);
      }
    }
  }
  paint(ctx, null, lobby ? "#ebffff21" : "#edffff17", lobby ? 4 : 2.5);
  for (const [offset, beam] of [[0.41, 92], [0.48, 23], [0.94, 128], [1, 36]]) {
    const source = x + width * offset;
    ctx.beginPath();
    ctx.moveTo(source, y);
    ctx.lineTo(source + beam, y);
    ctx.lineTo(source - height * 0.68 + beam, y + height);
    ctx.lineTo(source - height * 0.68, y + height);
    paint(ctx, "#ffffea10");
  }
}

function court(ctx, mode) {
  const { left, top, right, bottom, cx, cy } = FIELD;
  const width = right - left, height = bottom - top;
  box(ctx, left + 4, top + 5, width - 8, height - 10, 36, null, "#07567355", 13);
  box(ctx, left, top, width, height, 36, null, "#ffffffb0", 5);
  if (mode === 2) return;
  ctx.setLineDash([14, 13]);
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.lineTo(cx, bottom);
  paint(ctx, null, "#ffffff85", 4);
  ctx.setLineDash([]);
  oval(ctx, cx, cy, 110, 110, "#ddffff21", "#ffffffb3", 5);
  oval(ctx, cx, cy, 10, 10, "#ffffff9c");
  if (mode !== 0) return;
  for (let side = 0; side < 2; side++) {
    ctx.save();
    ctx.translate(side ? right : left, cy);
    ctx.scale(side ? -1 : 1, 1);
    ctx.beginPath();
    ctx.arc(0, 0, 165, -Math.PI / 2, Math.PI / 2);
    paint(ctx, `${TEAMS[side].color}40`, "#ffffffc7", 5);
    oval(ctx, 115, 0, 7, 7, "#ffffffb5");
    ctx.restore();
  }
}

export function goals(ctx, field, lobby = false) {
  const { left, right, cy, goal } = field;
  for (let side = 0; side < 2; side++) {
    ctx.save();
    ctx.translate(side ? right : left, cy);
    ctx.scale(side ? -1 : 1, 1);
    const team = TEAMS[side];
    const depth = lobby ? 24 : 43;
    box(ctx, -depth, -goal, depth, goal * 2, 6, team.ink, ink, 5);
    ctx.beginPath();
    for (let row = -goal; row < goal; row += 15) {
      ctx.moveTo(-depth, row);
      ctx.lineTo(0, row);
    }
    for (let column = 0; column < depth; column += 14) {
      ctx.moveTo(-column, -goal);
      ctx.lineTo(-column, goal);
    }
    paint(ctx, null, "#ffffff8f", 2);
    box(ctx, -8, -goal, 14, goal * 2, 6, team.color, ink, 4);
    for (const end of [-1, 1]) {
      box(ctx, -depth - 5, end * goal - 9, depth + 16, 18, 8, team.color, ink, 4);
      oval(ctx, 0, end * goal, 11, 11, "white", ink, 4);
    }
    ctx.beginPath();
    ctx.moveTo(36, -23);
    ctx.lineTo(17, 0);
    ctx.lineTo(36, 23);
    paint(ctx, null, "#ffffffbe", 7);
    ctx.restore();
  }
}

export function backdrop(canvas, game, origin) {
  const ctx = canvas.getContext("2d");
  const { x, y, scale } = origin;
  const width = canvas.width / scale, height = canvas.height / scale;
  const left = -x / scale, top = -y / scale;
  const lobby = game.phase === "lobby";
  ctx.setTransform(scale, 0, 0, scale, x, y);
  ctx.lineJoin = ctx.lineCap = "round";
  const pool = POOLS[game.pool];
  if (lobby) {
    water(ctx, left, top, width, height, pool, true);
    const size = Math.min(1, width / 1250);
    lifeRing(ctx, left + 14, top + height * 0.73, 89 * size, "#ff604f", -0.46);
    palms(ctx, left - 40, top - 45, -0.14, size);
    palms(ctx, left + width + 30, top - 50, 1.32, size * 0.95);
    palms(ctx, left - 44, top + height + 47, -1.52, size * 1.14);
    palms(ctx, left + width + 21, top + height + 53, 3.03, size * 1.14);
    return;
  }
  const { right, bottom, cy } = FIELD;
  const poolWidth = right - FIELD.left, poolHeight = bottom - FIELD.top;
  const night = game.pool === 3;
  ctx.fillStyle = night ? "#2d4879" : "#ffda9a";
  ctx.fillRect(left, top, width, height);
  for (let row = top; row < top + height; row += 54) {
    ctx.fillStyle = night ? "#182653" : "#df9f69";
    ctx.fillRect(left, row, width, 2);
    ctx.fillStyle = "#ffffff36";
    ctx.fillRect(left, row + 2, width, 3);
    for (let column = left + ((row - top) / 54 % 2) * 150; column < left + width; column += 300) {
      ctx.fillRect(column, row, 2, 54);
    }
  }
  box(ctx, 39, 77, poolWidth + 50, poolHeight + 50, 56, "#fffeee", ink, 5);
  box(ctx, 51, 89, poolWidth + 26, poolHeight + 26, 45, pool.tile, "#78dfdc", 5);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(FIELD.left, FIELD.top, poolWidth, poolHeight, 35);
  ctx.clip();
  water(ctx, FIELD.left, FIELD.top, poolWidth, poolHeight, pool, false);
  ctx.restore();
  court(ctx, game.mode);
  if (!game.mode) goals(ctx, FIELD);
  for (const side of [0, 1]) {
    const sign = side ? -1 : 1;
    const edge = side ? right : FIELD.left;
    for (const offset of [-211, 211]) {
      ctx.save();
      ctx.translate(edge - sign * 6, cy + offset);
      for (const bar of [-19, 19]) box(ctx, -26, bar - 4, 52, 8, 4, "#fff", ink, 2.5);
      for (const bar of [-8, 8]) box(ctx, bar - 3, -19, 6, 38, 3, "#c0dbdf", ink, 2);
      ctx.restore();
    }
  }
  palms(ctx, left - 12, top - 26, -0.1, 0.64);
  palms(ctx, left + width + 15, top - 30, 1.58, 0.64);
  palms(ctx, left - 22, top + height + 24, -1.52, 0.68);
  palms(ctx, left + width + 14, top + height + 18, 3.18, 0.63);
}

export function glints(ctx, time, lobby, extent) {
  ctx.save();
  const { left, top, right, bottom } = lobby ? extent : FIELD;
  for (let index = 0; index < (lobby ? 79 : 49); index++) {
    const wave = time * 1.38 + index * 1.4;
    const x = left + 18 + (right - left - 36) * ((index * 0.71828) % 1) + Math.sin(wave) * 6;
    const y = top + 15 + (bottom - top - 30) * ((index * 0.41421) % 1) + Math.sin(wave * 1.2) * 4;
    const amount = 0.5 + Math.cos(wave * 1.4) * 0.5;
    ctx.globalAlpha = amount * (lobby ? 0.8 : 0.5);
    if (index % 4 === 0) {
      const length = 3 + amount * 6;
      ctx.beginPath();
      ctx.moveTo(x - length, y);
      ctx.quadraticCurveTo(x, y, x, y - length * 1.5);
      ctx.quadraticCurveTo(x, y, x + length, y);
      ctx.quadraticCurveTo(x, y, x, y + length * 1.5);
      ctx.quadraticCurveTo(x, y, x - length, y);
      paint(ctx, "white", "white", 1);
    } else {
      oval(ctx, x, y, 5 + amount * 11, 1.9, "#d9fffe");
      oval(ctx, x + 11, y + 6, 5, 1.5, "#cffff3");
    }
  }
  ctx.restore();
}

export function drawFeatures(ctx, game) {
  const time = game.clock;
  if (game.activePool === 1) {
    for (const bumper of BUMPERS) {
      oval(ctx, bumper.x, bumper.y + 8, 48, 47, "#0d447979");
      oval(ctx, bumper.x, bumper.y, 32, 32, "#ffda43");
      lifeRing(ctx, bumper.x, bumper.y, bumper.radius, "#ff5887", time * 0.5);
    }
  } else if (game.activePool === 2) {
    for (const { y, direction } of LANES) {
      box(ctx, 70, y - 67, 1140, 134, 13, "#ecff7045");
      ctx.beginPath();
      for (let index = 0; index < 12; index++) {
        const x = 98 + ((index * 90 + time * 150 * direction + 1080) % 1080 + 1080) % 1080;
        for (const offset of [0, 20]) {
          ctx.moveTo(x + offset, y - 19);
          ctx.lineTo(x + offset + direction * 16, y);
          ctx.lineTo(x + offset, y + 19);
        }
      }
      paint(ctx, null, "#f5fff993", 7);
    }
  } else if (game.activePool === 3) {
    for (const vortex of VORTICES) {
      ctx.save();
      ctx.translate(vortex.x, vortex.y);
      ctx.rotate(vortex.direction * time * 1.3);
      ctx.scale(vortex.direction, 1);
      oval(ctx, 0, 0, 154, 154, "#18327647");
      for (let arm = 0; arm < 4; arm++) {
        ctx.rotate(turn / 4);
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.bezierCurveTo(-23, -72, 79, -140, 159, -16);
        ctx.bezierCurveTo(69, -167, -61, -85, -4, 0);
        paint(ctx, "#b0f6ff9e");
      }
      ctx.restore();
    }
  }
}