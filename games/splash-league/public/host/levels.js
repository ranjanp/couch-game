import { clamp } from "/shared/math.js";

export const FIELD = { left: 64, right: 1216, top: 102, bottom: 664, cx: 640, cy: 383, goal: 111 };
export const WARMUP = { left: 80, right: 728, top: 340, bottom: 568, cx: 404, cy: 454, goal: 80 };
export const RADIUS = 29;
export const BALL_RADIUS = 19;
export const BUMPERS = [390, 890].flatMap(x => [226, 540].map(y => ({ x, y, radius: 45 })));
export const LANES = [{ y: 224, direction: 1 }, { y: 542, direction: -1 }];
export const VORTICES = [{ x: 410, y: 296, direction: 1 }, { x: 870, y: 470, direction: -1 }];

export function applyWater(body, pool, dt, loose) {
  if (pool === 2) {
    for (const lane of LANES) {
      const force = clamp((80 - Math.abs(body.y - lane.y)) / 32, 0, 1);
      body.vx += force * lane.direction * (loose ? 650 : 1230) * dt;
    }
  } else if (pool === 3) {
    for (const vortex of VORTICES) {
      const dx = body.x - vortex.x, dy = body.y - vortex.y;
      const distance = Math.hypot(dx, dy);
      const force = Math.max(0, 1 - distance / 180) * (loose ? 16 : 28) * dt;
      body.vx -= (dy * vortex.direction + dx * 0.22) * force;
      body.vy += (dx * vortex.direction - dy * 0.22) * force;
    }
  }
}

export function bounceBuoy(body, radius) {
  for (const bumper of BUMPERS) {
    const dx = body.x - bumper.x, dy = body.y - bumper.y;
    const distance = Math.hypot(dx, dy);
    const reach = radius + bumper.radius;
    if (distance >= reach) continue;
    const nx = distance ? dx / distance : 1, ny = distance ? dy / distance : 0;
    body.x = bumper.x + nx * reach;
    body.y = bumper.y + ny * reach;
    const dot = body.vx * nx + body.vy * ny;
    if (dot >= 0) continue;
    const kick = Math.max(340, -dot * 1.07) - dot;
    body.vx += nx * kick;
    body.vy += ny * kick;
    return bumper;
  }
}