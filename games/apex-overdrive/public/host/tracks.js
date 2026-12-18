// 4 Handcrafted Top-Down Racing Circuits (Catmull-Rom Splines) + Skyline Sumo Arena
// Provides fast nearest-point track queries, surface detection, boost pads, jump ramps,
// item spawn positions, and pre-rendered diorama track canvases.

import { WORLD_W, WORLD_H } from "../shared/constants.js";

const SAMPLES = 240;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function buildSpline(controlPoints, defaultHalfWidth = 64) {
  const n = controlPoints.length;
  // Dense oversampling first so we can re-sample uniformly by arc length
  const denseCount = n * 40;
  const dense = [];
  for (let i = 0; i < denseCount; i++) {
    const u = (i / denseCount) * n;
    const idx = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p0 = controlPoints[(idx - 1 + n) % n];
    const p1 = controlPoints[idx];
    const p2 = controlPoints[(idx + 1) % n];
    const p3 = controlPoints[(idx + 2) % n];
    const x = catmullRom(p0[0], p1[0], p2[0], p3[0], t);
    const y = catmullRom(p0[1], p1[1], p2[1], p3[1], t);
    const w = catmullRom(
      p0[2] ?? defaultHalfWidth,
      p1[2] ?? defaultHalfWidth,
      p2[2] ?? defaultHalfWidth,
      p3[2] ?? defaultHalfWidth,
      t
    );
    dense.push({ x, y, w });
  }

  // Cumulative arc lengths
  const cum = [0];
  let totalLen = 0;
  for (let i = 1; i <= denseCount; i++) {
    const a = dense[i - 1];
    const b = dense[i % denseCount];
    totalLen += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(totalLen);
  }

  // Uniform arc-length resampling
  const samples = [];
  let cursor = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const target = (i / SAMPLES) * totalLen;
    while (cursor < denseCount - 1 && cum[cursor + 1] < target) cursor++;
    const segLen = cum[cursor + 1] - cum[cursor] || 1;
    const f = (target - cum[cursor]) / segLen;
    const a = dense[cursor];
    const b = dense[(cursor + 1) % denseCount];
    samples.push({
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      halfWidth: a.w + (b.w - a.w) * f,
      s: i / SAMPLES,
      distAlong: target,
    });
  }

  // Compute smooth unit tangents, right-hand normals, and curvature
  for (let i = 0; i < SAMPLES; i++) {
    const prev = samples[(i - 1 + SAMPLES) % SAMPLES];
    const next = samples[(i + 1) % SAMPLES];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    samples[i].tx = dx / len;
    samples[i].ty = dy / len;
    samples[i].nx = -samples[i].ty;
    samples[i].ny = samples[i].tx;
  }

  for (let i = 0; i < SAMPLES; i++) {
    const prev = samples[(i - 3 + SAMPLES) % SAMPLES];
    const next = samples[(i + 3) % SAMPLES];
    // Signed curvature proxy (cross product of tangents)
    samples[i].curvature = prev.tx * next.ty - prev.ty * next.tx;
  }

  return { samples, totalLen };
}

const RAW_TRACKS = [
  {
    id: "neon",
    name: "Neon Speedway",
    subtitle: "Tokyo midnight circuit · wide sweeping apexes & cyber chicane",
    surface: "asphalt",
    night: true,
    theme: {
      bgTop: "#090b1a",
      bgBot: "#121730",
      gridColor: "rgba(0, 229, 255, 0.06)",
      roadMain: "#24283b",
      roadEdge: "#181b29",
      curbA: "#ff2e55",
      curbB: "#eef4ff",
      stripe: "rgba(0, 229, 255, 0.32)",
      shoulder: "#161a2c",
      accent: "#00e5ff",
      ambient: "neon",
    },
    // Counter-clockwise / clockwise smooth GP loop starting along bottom straight heading right
    points: [
      [480, 610, 62],
      [790, 610, 62],
      [1080, 585, 62],
      [1155, 430, 60],
      [1095, 225, 60],
      [885, 145, 58],
      [685, 235, 58],
      [485, 145, 58],
      [215, 175, 60],
      [125, 365, 62],
      [195, 575, 62],
    ],
    boosts: [
      { s: 0.08, offset: 0 },
      { s: 0.36, offset: -14 },
      { s: 0.67, offset: 14 },
    ],
    ramps: [
      { s: 0.50, offset: 0 },
      { s: 0.87, offset: 0 },
    ],
    iceZones: [],
    itemRows: [0.22, 0.57, 0.82],
    props: [
      { type: "stand", x: 640, y: 692, ang: 0, len: 240 },
      { type: "stand", x: 685, y: 82, ang: 0, len: 180 },
      { type: "tower", x: 485, y: 385, color: "#00e5ff" },
      { type: "tower", x: 875, y: 390, color: "#ff2e55" },
      { type: "tower", x: 325, y: 380, color: "#b84dff" },
    ],
  },
  {
    id: "canyon",
    name: "Canyon Dustbowl",
    subtitle: "Red-rock desert rally · loose dusty slides & twin canyon jumps",
    surface: "dirt",
    night: false,
    theme: {
      bgTop: "#7a3b22",
      bgBot: "#4f2114",
      gridColor: "rgba(255, 195, 120, 0.06)",
      roadMain: "#b56c3b",
      roadEdge: "#7d4522",
      curbA: "#ffbe0b",
      curbB: "#592814",
      stripe: "rgba(255, 235, 190, 0.25)",
      shoulder: "#69301a",
      accent: "#ffbe0b",
      ambient: "dust",
    },
    points: [
      [440, 610, 62],
      [810, 610, 62],
      [1120, 565, 60],
      [1155, 360, 60],
      [1015, 160, 58],
      [775, 155, 58],
      [635, 285, 58],
      [485, 160, 58],
      [215, 175, 60],
      [125, 395, 62],
      [205, 585, 62],
    ],
    boosts: [
      { s: 0.12, offset: 0 },
      { s: 0.43, offset: 12 },
      { s: 0.78, offset: -12 },
    ],
    ramps: [
      { s: 0.28, offset: 0 },
      { s: 0.63, offset: 0 },
    ],
    iceZones: [],
    itemRows: [0.20, 0.52, 0.86],
    props: [
      { type: "mesa", x: 350, y: 405, r: 58 },
      { type: "mesa", x: 915, y: 395, r: 64 },
      { type: "cactus", x: 635, y: 120 },
      { type: "cactus", x: 640, y: 490 },
      { type: "cactus", x: 1225, y: 150 },
      { type: "cactus", x: 55, y: 145 },
      { type: "stand", x: 625, y: 692, ang: 0, len: 220 },
    ],
  },
  {
    id: "glacier",
    name: "Glacier Pass",
    subtitle: "Aurora arctic circuit · glassy ice hairpins & snowy drifts",
    surface: "asphalt",
    night: true,
    theme: {
      bgTop: "#0a1c33",
      bgBot: "#122e4f",
      gridColor: "rgba(130, 230, 255, 0.06)",
      roadMain: "#2b4263",
      roadEdge: "#1a2b45",
      curbA: "#00e5ff",
      curbB: "#ffffff",
      stripe: "rgba(180, 245, 255, 0.32)",
      shoulder: "#183354",
      accent: "#6ef3ff",
      ambient: "snow",
    },
    points: [
      [500, 610, 60],
      [870, 610, 60],
      [1135, 535, 58],
      [1015, 375, 56],
      [1135, 200, 58],
      [880, 145, 58],
      [530, 155, 58],
      [210, 175, 58],
      [130, 375, 58],
      [230, 585, 60],
    ],
    boosts: [
      { s: 0.06, offset: 0 },
      { s: 0.48, offset: 0 },
      { s: 0.76, offset: 0 },
    ],
    ramps: [
      { s: 0.30, offset: 0 },
      { s: 0.62, offset: 0 },
    ],
    // Ranges of s ∈ [0,1] that are glassy low-grip ice!
    iceZones: [
      [0.18, 0.36],
      [0.54, 0.72],
    ],
    itemRows: [0.15, 0.45, 0.84],
    props: [
      { type: "pine", x: 540, y: 320 },
      { type: "pine", x: 640, y: 365 },
      { type: "pine", x: 755, y: 315 },
      { type: "pine", x: 890, y: 370 },
      { type: "pine", x: 820, y: 425 },
      { type: "pine", x: 580, y: 430 },
      { type: "stand", x: 670, y: 692, ang: 0, len: 220 },
    ],
  },
  {
    id: "starlight",
    name: "Starlight Ring",
    subtitle: "Orbital hyper-viaduct · ultra-fast drift curves & triple boosts",
    surface: "asphalt",
    night: true,
    theme: {
      bgTop: "#080417",
      bgBot: "#14092e",
      gridColor: "rgba(195, 115, 255, 0.08)",
      roadMain: "#241b42",
      roadEdge: "#140e29",
      curbA: "#ff4db8",
      curbB: "#00e5ff",
      stripe: "rgba(255, 77, 184, 0.38)",
      shoulder: "#181033",
      accent: "#ff4db8",
      ambient: "stars",
    },
    points: [
      [480, 605, 66],
      [820, 605, 66],
      [1110, 520, 64],
      [1155, 345, 64],
      [1055, 165, 64],
      [760, 145, 64],
      [500, 145, 64],
      [215, 175, 64],
      [125, 360, 64],
      [210, 545, 66],
    ],
    boosts: [
      { s: 0.05, offset: -16 },
      { s: 0.25, offset: 16 },
      { s: 0.52, offset: 0 },
      { s: 0.78, offset: -16 },
    ],
    ramps: [
      { s: 0.16, offset: 0 },
      { s: 0.65, offset: 0 },
    ],
    iceZones: [],
    itemRows: [0.22, 0.48, 0.74, 0.92],
    props: [
      { type: "planet", x: 640, y: 375, r: 92 },
      { type: "tower", x: 350, y: 375, color: "#00e5ff" },
      { type: "tower", x: 930, y: 375, color: "#ff4db8" },
    ],
  },
];

export const TRACKS = RAW_TRACKS.map((raw) => {
  const { samples, totalLen } = buildSpline(raw.points);

  const sampleAtS = (s) => {
    const ns = ((s % 1) + 1) % 1;
    const fIdx = ns * SAMPLES;
    const i0 = Math.floor(fIdx) % SAMPLES;
    const i1 = (i0 + 1) % SAMPLES;
    const f = fIdx - Math.floor(fIdx);
    const a = samples[i0];
    const b = samples[i1];
    const tx = a.tx + (b.tx - a.tx) * f;
    const ty = a.ty + (b.ty - a.ty) * f;
    const tl = Math.hypot(tx, ty) || 1;
    const utx = tx / tl;
    const uty = ty / tl;
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      tx: utx,
      ty: uty,
      nx: -uty,
      ny: utx,
      halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * f,
      s: ns,
      curvature: a.curvature + (b.curvature - a.curvature) * f,
    };
  };

  // Pre-compute boost pad, jump ramp, and item orb world transforms
  const boostPads = raw.boosts.map((b) => {
    const pt = sampleAtS(b.s);
    return {
      x: pt.x + pt.nx * b.offset,
      y: pt.y + pt.ny * b.offset,
      angle: Math.atan2(pt.ty, pt.tx),
      tx: pt.tx,
      ty: pt.ty,
      s: b.s,
      radius: 28,
    };
  });

  const jumpRamps = raw.ramps.map((r) => {
    const pt = sampleAtS(r.s);
    return {
      x: pt.x + pt.nx * r.offset,
      y: pt.y + pt.ny * r.offset,
      angle: Math.atan2(pt.ty, pt.tx),
      tx: pt.tx,
      ty: pt.ty,
      s: r.s,
      radius: 26,
    };
  });

  const itemSpawns = [];
  for (const s of raw.itemRows) {
    const pt = sampleAtS(s);
    for (const off of [-28, 0, 28]) {
      itemSpawns.push({
        x: pt.x + pt.nx * off,
        y: pt.y + pt.ny * off,
        s,
      });
    }
  }

  return {
    ...raw,
    samples,
    totalLen,
    sampleAtS,
    boostPads,
    jumpRamps,
    itemSpawns,
  };
});

export const SUMO_ARENA = {
  id: "skyline_sumo",
  name: "Skyline Sumo",
  subtitle: "Floating neon sky-deck · ram rivals off the crumbling ring!",
  cx: WORLD_W / 2,
  cy: WORLD_H / 2 + 16,
  startRadius: 292,
  minRadius: 118,
  theme: {
    bgTop: "#081029",
    bgBot: "#1b1442",
    accent: "#00e5ff",
    ambient: "clouds",
  },
  boostPads: [
    { x: WORLD_W / 2, y: WORLD_H / 2 + 16 - 145, angle: 0, tx: 1, ty: 0, radius: 26 },
    { x: WORLD_W / 2 + 145, y: WORLD_H / 2 + 16, angle: Math.PI / 2, tx: 0, ty: 1, radius: 26 },
    { x: WORLD_W / 2, y: WORLD_H / 2 + 16 + 145, angle: Math.PI, tx: -1, ty: 0, radius: 26 },
    { x: WORLD_W / 2 - 145, y: WORLD_H / 2 + 16, angle: -Math.PI / 2, tx: 0, ty: -1, radius: 26 },
  ],
  itemSpawns: [
    { x: WORLD_W / 2, y: WORLD_H / 2 + 16 },
    { x: WORLD_W / 2 - 110, y: WORLD_H / 2 + 16 - 110 },
    { x: WORLD_W / 2 + 110, y: WORLD_H / 2 + 16 - 110 },
    { x: WORLD_W / 2 - 110, y: WORLD_H / 2 + 16 + 110 },
    { x: WORLD_W / 2 + 110, y: WORLD_H / 2 + 16 + 110 },
  ],
};

// Fast nearest-sample lookup on a racing circuit
export function queryTrack(track, x, y, hintIdx = -1) {
  const samples = track.samples;
  const N = samples.length;
  let bestIdx = 0;
  let bestD2 = Infinity;

  if (hintIdx >= 0 && hintIdx < N) {
    // Check local neighborhood first for O(1) fast path
    for (let d = -12; d <= 12; d++) {
      const i = (hintIdx + d + N) % N;
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
  }

  // Fallback global coarse-to-fine scan if far from hint (e.g. spawn or teleport)
  if (bestD2 > 140 * 140) {
    bestD2 = Infinity;
    for (let i = 0; i < N; i += 6) {
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    const base = bestIdx;
    for (let d = -6; d <= 6; d++) {
      const i = (base + d + N) % N;
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
  }

  const sp = samples[bestIdx];
  const dx = x - sp.x;
  const dy = y - sp.y;
  // Project along tangent to refine continuous s smoothly
  const segArc = track.totalLen / N;
  const along = dx * sp.tx + dy * sp.ty;
  const fracS = ((bestIdx + along / segArc) / N + 1) % 1;
  const signedDist = dx * sp.nx + dy * sp.ny;
  const dist = Math.abs(signedDist);

  let surface = track.surface;
  if (track.iceZones && track.iceZones.length > 0) {
    for (const [a, b] of track.iceZones) {
      if (fracS >= a && fracS <= b) {
        surface = "ice";
        break;
      }
    }
  }
  if (dist > sp.halfWidth) {
    surface = "shoulder";
  }

  return {
    sampleIdx: bestIdx,
    s: fracS,
    dist,
    signedDist,
    halfWidth: sp.halfWidth,
    barrierDist: sp.halfWidth + 22,
    cx: sp.x + sp.tx * along,
    cy: sp.y + sp.ty * along,
    tx: sp.tx,
    ty: sp.ty,
    nx: sp.nx,
    ny: sp.ny,
    onRoad: dist <= sp.halfWidth,
    surface,
    curvature: sp.curvature,
  };
}

// Pre-render the static diorama canvas for a racing track (blazing 60fps performance!)
export function bakeTrackCanvas(track) {
  const canvas = document.createElement("canvas");
  canvas.width = WORLD_W;
  canvas.height = WORLD_H;
  const ctx = canvas.getContext("2d");
  const th = track.theme;

  // 1. Background terrain gradient
  const bg = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  bg.addColorStop(0, th.bgTop);
  bg.addColorStop(1, th.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Subtle decorative ground grid / contour lines
  ctx.strokeStyle = th.gridColor;
  ctx.lineWidth = 1;
  for (let x = 0; x < WORLD_W; x += 48) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_H); ctx.stroke();
  }
  for (let y = 0; y < WORLD_H; y += 48) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); ctx.stroke();
  }

  // Stars for Starlight Ring
  if (track.id === "starlight") {
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 90; i++) {
      const sx = (i * 173 + 29) % WORLD_W;
      const sy = (i * 97 + 53) % WORLD_H;
      ctx.globalAlpha = 0.25 + (i % 5) * 0.14;
      ctx.fillRect(sx, sy, i % 7 === 0 ? 2.5 : 1.5, i % 7 === 0 ? 2.5 : 1.5);
    }
    ctx.globalAlpha = 1;
  }

  // 2. Scenery Props (grandstands, mesas, pine trees, neon towers, planet)
  for (const prop of track.props || []) {
    drawTrackProp(ctx, prop);
  }

  // Build closed centerline path helper
  const traceCenter = () => {
    ctx.beginPath();
    track.samples.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
  };

  const avgHalf = track.samples[0].halfWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // 3. Road Drop Shadow (elevated viaduct effect for Starlight Ring, subtle depth for others)
  ctx.save();
  ctx.translate(0, track.id === "starlight" ? 18 : 8);
  traceCenter();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = (avgHalf + 26) * 2;
  ctx.stroke();
  ctx.restore();

  // 4. Outer Guardrail / Barrier Rim
  traceCenter();
  ctx.strokeStyle = th.accent;
  ctx.lineWidth = (avgHalf + 25) * 2;
  ctx.stroke();

  // 5. Shoulder / Runoff apron
  traceCenter();
  ctx.strokeStyle = th.shoulder;
  ctx.lineWidth = (avgHalf + 21) * 2;
  ctx.stroke();

  // 6. Alternating Painted Apex Curbs (drawn segment-by-segment along inner & outer edges!)
  const N = track.samples.length;
  for (let i = 0; i < N; i++) {
    const a = track.samples[i];
    const b = track.samples[(i + 1) % N];
    ctx.strokeStyle = (Math.floor(i / 2) & 1) ? th.curbA : th.curbB;
    ctx.lineWidth = 7;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * (a.halfWidth + 2) * side, a.y + a.ny * (a.halfWidth + 2) * side);
      ctx.lineTo(b.x + b.nx * (b.halfWidth + 2) * side, b.y + b.ny * (b.halfWidth + 2) * side);
      ctx.stroke();
    }
  }

  // 7. Main Road Surface
  traceCenter();
  ctx.strokeStyle = th.roadEdge;
  ctx.lineWidth = avgHalf * 2;
  ctx.stroke();

  traceCenter();
  ctx.strokeStyle = th.roadMain;
  ctx.lineWidth = (avgHalf - 4) * 2;
  ctx.stroke();

  // 8. Ice Drift Zones (Glacier Pass)
  for (const [sa, sb] of track.iceZones || []) {
    const iStart = Math.floor(sa * N);
    const iEnd = Math.floor(sb * N);
    ctx.save();
    ctx.beginPath();
    for (let i = iStart; i <= iEnd; i++) {
      const p = track.samples[i % N];
      if (i === iStart) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = "rgba(130, 235, 255, 0.42)";
    ctx.lineWidth = (avgHalf - 6) * 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(225, 252, 255, 0.25)";
    ctx.lineWidth = (avgHalf - 22) * 2;
    ctx.stroke();
    ctx.restore();
  }

  // 9. Dashed Racing Centerline
  ctx.save();
  traceCenter();
  ctx.strokeStyle = th.stripe;
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 22]);
  ctx.stroke();
  ctx.restore();

  // 10. Checkered Start / Finish Line & Overhead Gantry Pillars
  const start = track.sampleAtS(0);
  const startAng = Math.atan2(start.ty, start.tx);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(startAng);
  const cols = 2;
  const rows = 10;
  const sq = (start.halfWidth * 2) / rows;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = ((r + c) & 1) === 0 ? "#ffffff" : "#11131f";
      ctx.fillRect((c - 1) * sq, -start.halfWidth + r * sq, sq, sq);
    }
  }
  // Subtle glow edge on start line
  ctx.strokeStyle = th.accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(-sq, -start.halfWidth, sq * 2, start.halfWidth * 2);

  // Starting grid boxes just behind start line
  ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
  ctx.lineWidth = 2;
  for (let slot = 0; slot < 8; slot++) {
    const gx = -38 - Math.floor(slot / 2) * 34 - (slot % 2) * 14;
    const gy = (slot % 2 === 0 ? -1 : 1) * 22;
    ctx.beginPath();
    ctx.moveTo(gx + 10, gy - 11);
    ctx.lineTo(gx + 16, gy - 11);
    ctx.lineTo(gx + 16, gy + 11);
    ctx.lineTo(gx + 10, gy + 11);
    ctx.stroke();
  }
  ctx.restore();

  return canvas;
}

function drawTrackProp(ctx, prop) {
  ctx.save();
  ctx.translate(prop.x, prop.y);
  if (prop.type === "stand") {
    ctx.rotate(prop.ang || 0);
    const w = prop.len || 200;
    ctx.fillStyle = "rgba(15, 20, 38, 0.9)";
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -16, w, 32, 6);
    ctx.fill();
    ctx.stroke();
    // Colorful spectator crowd dots!
    const colors = ["#ff2e55", "#00e5ff", "#ffbe0b", "#2ee578", "#ff4db8", "#ffffff"];
    for (let x = -w / 2 + 12; x < w / 2 - 10; x += 11) {
      for (let r = -8; r <= 8; r += 8) {
        ctx.fillStyle = colors[Math.abs(Math.floor(x * 7 + r * 3)) % colors.length];
        ctx.beginPath();
        ctx.arc(x, r, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (prop.type === "tower") {
    const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 62);
    g.addColorStop(0, prop.color + "55");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#14182b";
    ctx.strokeStyle = prop.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(-22, -22, 44, 44, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = prop.color;
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
  } else if (prop.type === "mesa") {
    const r = prop.r || 50;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.arc(7, 9, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#944626";
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#b85f37";
    ctx.beginPath(); ctx.arc(-4, -4, r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#d1784b";
    ctx.beginPath(); ctx.arc(-6, -6, r * 0.44, 0, Math.PI * 2); ctx.fill();
  } else if (prop.type === "cactus") {
    ctx.fillStyle = "#2d7a46";
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#48ab65";
    ctx.beginPath(); ctx.arc(-2, -2, 5, 0, Math.PI * 2); ctx.fill();
  } else if (prop.type === "pine") {
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.arc(5, 6, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#194a4f";
    ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2a7375";
    ctx.beginPath(); ctx.arc(-2, -2, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#d8f6ff";
    ctx.beginPath(); ctx.arc(-3, -3, 6.5, 0, Math.PI * 2); ctx.fill();
  } else if (prop.type === "planet") {
    const r = prop.r || 85;
    const g = ctx.createRadialGradient(-24, -24, 12, 0, 0, r);
    g.addColorStop(0, "#7f3dff");
    g.addColorStop(0.65, "#2b125e");
    g.addColorStop(1, "#0b051c");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(0, 229, 255, 0.45)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.48, r * 0.38, -0.32, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
