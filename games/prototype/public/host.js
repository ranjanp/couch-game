const W = 960, H = 540, TILE = 30, COLS = 32, ROWS = 18;
// Gaps in the outer walls wrap around to the opposite side of the screen.
const MAP = [
  "###########..........###########",
  "#..............................#",
  "#..............................#",
  "#..............................#",
  "#.....#####..........#####.....#",
  "#..............................#",
  "#..............................#",
  "...........##########...........",
  "................................",
  "................................",
  "######....................######",
  "#..............................#",
  "#..............................#",
  "#.......####........####.......#",
  "#..............................#",
  "#..............................#",
  "#..............................#",
  "###########..........###########",
];
const SPAWNS = [[3, 16], [28, 16], [9, 12], [22, 12], [2, 9], [29, 9], [8, 3], [23, 3]];
const COLORS = ["#ff6b6b", "#4dabf7", "#69db7c", "#ffd43b", "#da77f2", "#ff922b", "#3bc9db", "#f783ac"];

const PW = 18, PH = 26, ARROW_SIZE = 6;
const STEP = 1 / 120;
const GRAVITY = 1800, MAX_FALL = 720, RUN = 260, JUMP = 700, STOMP_BOUNCE = 420;
const ARROW_SPEED = 800, ARROW_GRAVITY = 500, START_ARROWS = 3;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const urlEl = document.getElementById("url");

const players = new Map(); // id -> player
let arrows = [];
let roundTimer = 0; // counts down to the next round once this one is decided
let winner = null;

// --- Network ---

const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?game=prototype`);
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.t === "room") urlEl.textContent = m.url;
  else if (m.t === "join") addPlayer(m.id);
  else if (m.t === "leave") { players.delete(m.id); renderScores(); }
  else if (m.t === "in") setInput(m.id, m.d);
};
ws.onclose = () => { urlEl.textContent = "disconnected, reload to start a new room"; };

function tell(p) {
  ws.send(JSON.stringify({ to: p.id, t: "st", alive: p.alive, arrows: p.arrows }));
}

// --- Players ---

function addPlayer(id) {
  const used = new Set([...players.values()].map((p) => p.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  const p = { id, slot, color: COLORS[slot], score: 0, w: PW, h: PH, in: { x: 0, y: 0, j: false, s: false } };
  players.set(id, p);
  ws.send(JSON.stringify({ to: id, t: "you", color: p.color, n: slot + 1 }));
  spawn(p, SPAWNS[Math.floor(Math.random() * SPAWNS.length)]);
  renderScores();
}

function spawn(p, [tx, ty]) {
  Object.assign(p, {
    x: tx * TILE + (TILE - PW) / 2, y: (ty + 1) * TILE - PH, vx: 0, vy: 0,
    facing: tx < COLS / 2 ? 1 : -1, grounded: false, coyote: 0, jumpBuf: 0, wantShot: false,
    alive: true, arrows: START_ARROWS,
  });
  tell(p);
}

function setInput(id, d) {
  const p = players.get(id);
  if (!p) return;
  const j = !!d.j, s = !!d.s;
  if (j && !p.in.j) p.jumpBuf = 0.12;
  if (s && !p.in.s) p.wantShot = true;
  p.in = { x: clamp(+d.x || 0, -1, 1), y: clamp(+d.y || 0, -1, 1), j, s };
}

function kill(p) {
  p.alive = false;
  tell(p);
}

// --- Physics ---

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mod = (n, m) => ((n % m) + m) % m;
const approach = (v, target, d) => (v < target ? Math.min(v + d, target) : Math.max(v - d, target));
const wrapDelta = (d, size) => mod(d + size / 2, size) - size / 2;
const solid = (tx, ty) => MAP[mod(ty, ROWS)][mod(tx, COLS)] === "#";

function blocked(x, y, w, h) {
  for (let ty = Math.floor(y / TILE); ty <= Math.floor((y + h - 0.01) / TILE); ty++) {
    for (let tx = Math.floor(x / TILE); tx <= Math.floor((x + w - 0.01) / TILE); tx++) {
      if (solid(tx, ty)) return true;
    }
  }
  return false;
}

// Moves along one axis, snapping to the tile edge on contact. Returns true on a hit.
function move(e, axis, d) {
  const size = axis === "x" ? e.w : e.h;
  e[axis] += d;
  const hit = blocked(e.x, e.y, e.w, e.h);
  if (hit) {
    e[axis] = d > 0
      ? Math.floor((e[axis] + size - 0.01) / TILE) * TILE - size
      : (Math.floor(e[axis] / TILE) + 1) * TILE;
  }
  e[axis] = mod(e[axis], axis === "x" ? W : H);
  return hit;
}

function overlap(a, b) {
  const dx = wrapDelta(a.x + a.w / 2 - b.x - b.w / 2, W);
  const dy = wrapDelta(a.y + a.h / 2 - b.y - b.h / 2, H);
  return Math.abs(dx) < (a.w + b.w) / 2 && Math.abs(dy) < (a.h + b.h) / 2;
}

function updatePlayer(p, dt) {
  const dir = Math.abs(p.in.x) > 0.3 ? Math.sign(p.in.x) : 0;
  if (dir) p.facing = dir;
  p.vx = approach(p.vx, dir * RUN, (p.grounded ? 3000 : 1800) * dt);
  p.vy = Math.min(p.vy + GRAVITY * dt, MAX_FALL);

  p.coyote = p.grounded ? 0.08 : p.coyote - dt;
  p.jumpBuf -= dt;
  if (p.jumpBuf > 0 && p.coyote > 0) {
    p.vy = -JUMP;
    p.jumpBuf = p.coyote = 0;
  }
  if (!p.in.j && p.vy < -250) p.vy = -250; // releasing jump early gives a short hop

  if (move(p, "x", p.vx * dt)) p.vx = 0;
  const hitY = move(p, "y", p.vy * dt);
  p.grounded = hitY && p.vy > 0;
  if (hitY) p.vy = 0;

  if (p.wantShot) {
    p.wantShot = false;
    if (p.arrows > 0) shoot(p);
  }
}

function shoot(p) {
  // Aim with the stick, snapped to 8 directions; with no stick input, shoot the way we're facing.
  let angle = p.facing > 0 ? 0 : Math.PI;
  if (Math.hypot(p.in.x, p.in.y) > 0.3) {
    angle = Math.round(Math.atan2(p.in.y, p.in.x) / (Math.PI / 4)) * (Math.PI / 4);
  }
  arrows.push({
    x: p.x + (PW - ARROW_SIZE) / 2, y: p.y + (PH - ARROW_SIZE) / 2, w: ARROW_SIZE, h: ARROW_SIZE,
    vx: Math.cos(angle) * ARROW_SPEED, vy: Math.sin(angle) * ARROW_SPEED,
    angle, owner: p.id, age: 0, live: true, stuck: false, taken: false,
  });
  p.arrows--;
  tell(p);
}

function updateArrow(a, dt) {
  if (a.stuck) return;
  a.age += dt;
  a.vy += ARROW_GRAVITY * dt;
  if (move(a, "x", a.vx * dt) || move(a, "y", a.vy * dt)) {
    a.stuck = true;
    a.live = false;
  } else {
    a.angle = Math.atan2(a.vy, a.vx);
  }
}

function resolveHits() {
  for (const a of arrows) {
    for (const p of players.values()) {
      if (a.taken || !p.alive || !overlap(a, p)) continue;
      if (!a.live) {
        a.taken = true;
        p.arrows++;
        tell(p);
      } else if (a.owner !== p.id || a.age > 0.25) {
        kill(p);
        a.live = false;
        a.vx *= 0.2;
      }
    }
  }
  arrows = arrows.filter((a) => !a.taken);

  for (const a of players.values()) {
    for (const b of players.values()) {
      if (a === b || !a.alive || !b.alive || !overlap(a, b)) continue;
      if (a.vy > 0 && wrapDelta(a.y - b.y, H) < -PH / 2) {
        kill(b);
        a.vy = -STOMP_BOUNCE;
      }
    }
  }
}

// --- Rounds ---

function updateRound(dt) {
  if (roundTimer > 0) {
    roundTimer -= dt;
    if (roundTimer <= 0) startRound();
    return;
  }
  const alive = [...players.values()].filter((p) => p.alive);
  // With one player it's practice mode: the round only ends when they die.
  if (players.size === 0 || alive.length > (players.size > 1 ? 1 : 0)) return;
  winner = alive[0] ?? null;
  if (winner) {
    winner.score++;
    renderScores();
  }
  roundTimer = 2;
}

function startRound() {
  arrows = [];
  winner = null;
  const spots = [...SPAWNS].sort(() => Math.random() - 0.5);
  let i = 0;
  for (const p of players.values()) spawn(p, spots[i++]);
}

// --- Rendering ---

function renderScores() {
  const sorted = [...players.values()].sort((a, b) => a.slot - b.slot);
  document.getElementById("scores").replaceChildren(...sorted.map((p) => {
    const span = document.createElement("span");
    span.textContent = `P${p.slot + 1}: ${p.score}`;
    span.style.color = p.color;
    return span;
  }));
}

function drawPlayer(p, ox, oy) {
  const x = p.x + ox, y = p.y + oy;
  ctx.fillStyle = p.color;
  ctx.fillRect(x, y, PW, PH);
  ctx.fillStyle = "#141824";
  ctx.fillRect(x + (p.facing > 0 ? PW - 7 : 3), y + 6, 4, 5);
  ctx.fillStyle = "#fff";
  for (let i = 0; i < p.arrows; i++) ctx.fillRect(x + i * 5, y - 8, 3, 5);
}

function drawArrow(a, ox, oy) {
  ctx.save();
  ctx.translate(a.x + a.w / 2 + ox, a.y + a.h / 2 + oy);
  ctx.rotate(a.angle);
  ctx.fillStyle = a.live ? "#fff" : "#adb5bd";
  ctx.fillRect(-16, -1.5, 20, 3);
  ctx.fillRect(2, -3.5, 5, 7);
  ctx.restore();
}

function draw() {
  ctx.fillStyle = "#141824";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#3a4466";
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      if (MAP[ty][tx] === "#") ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
    }
  }

  // Draw everything again one screen over so things crossing an edge show on both sides.
  for (const ox of [0, -W]) {
    for (const oy of [0, -H]) {
      for (const a of arrows) drawArrow(a, ox, oy);
      for (const p of players.values()) if (p.alive) drawPlayer(p, ox, oy);
    }
  }

  ctx.font = "bold 32px system-ui, sans-serif";
  ctx.textAlign = "center";
  if (players.size === 0) {
    ctx.fillStyle = "#e8e8f0";
    ctx.fillText("Open the link on your phone to join", W / 2, H / 2 + 70);
  } else if (roundTimer > 0 && winner) {
    ctx.fillStyle = winner.color;
    ctx.fillText(`P${winner.slot + 1} wins the round`, W / 2, H / 2 + 70);
  }
}

// --- Main loop ---

let last = performance.now(), acc = 0;
function frame(now) {
  acc += Math.min((now - last) / 1000, 0.1);
  last = now;
  for (; acc >= STEP; acc -= STEP) {
    for (const p of players.values()) if (p.alive) updatePlayer(p, STEP);
    for (const a of arrows) updateArrow(a, STEP);
    resolveHits();
    updateRound(STEP);
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
