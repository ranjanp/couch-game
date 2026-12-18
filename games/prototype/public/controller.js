const code = location.pathname.slice(1).toUpperCase();
const statusEl = document.getElementById("status");
const state = { x: 0, y: 0, j: false, s: false };
let ws, sent = "", label = "";

function connect() {
  let retry = true;
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?room=${code}`);
  ws.onopen = () => { sent = ""; push(); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "error") {
      retry = false;
      statusEl.textContent = m.msg;
    } else if (m.t === "you") {
      label = `P${m.n}`;
      if (/^#[0-9a-f]{6}$/i.test(m.color)) document.body.style.background = m.color;
    } else if (m.t === "st") {
      statusEl.textContent = `${label} · ${m.alive ? `arrows: ${m.arrows}` : "dead"}`;
      if (!m.alive) navigator.vibrate?.(200);
    }
  };
  ws.onclose = () => {
    if (!retry) return;
    statusEl.textContent = "Reconnecting…";
    setTimeout(connect, 1000);
  };
}

// Only sends when the input actually changed.
function push() {
  const msg = JSON.stringify(state);
  if (msg !== sent && ws.readyState === WebSocket.OPEN) ws.send(sent = msg);
}

// --- Stick: appears wherever the thumb lands on the left half ---

const stick = document.getElementById("stick");
const knob = document.getElementById("knob");
const RADIUS = 50;
let origin = null;

function moveStick(e) {
  let dx = (e.clientX - origin.x) / RADIUS, dy = (e.clientY - origin.y) / RADIUS;
  const len = Math.hypot(dx, dy);
  if (len > 1) {
    // Drag the origin along so reversing direction doesn't need a long swipe back.
    origin.x += (dx - dx / len) * RADIUS;
    origin.y += (dy - dy / len) * RADIUS;
    dx /= len;
    dy /= len;
  }
  state.x = Math.round(dx * 10) / 10;
  state.y = Math.round(dy * 10) / 10;
  knob.style.display = "block";
  knob.style.left = `${origin.x + dx * RADIUS}px`;
  knob.style.top = `${origin.y + dy * RADIUS}px`;
  push();
}

function releaseStick(e) {
  if (origin?.id !== e.pointerId) return;
  origin = null;
  state.x = state.y = 0;
  knob.style.display = "none";
  push();
}

stick.addEventListener("pointerdown", (e) => {
  if (origin) return;
  stick.setPointerCapture(e.pointerId);
  origin = { id: e.pointerId, x: e.clientX, y: e.clientY };
  moveStick(e);
});
stick.addEventListener("pointermove", (e) => { if (origin?.id === e.pointerId) moveStick(e); });
stick.addEventListener("pointerup", releaseStick);
stick.addEventListener("pointercancel", releaseStick);

// --- Buttons ---

function bindButton(id, key) {
  const el = document.getElementById(id);
  const set = (down) => {
    state[key] = down;
    el.classList.toggle("down", down);
    push();
  };
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); set(true); });
  el.addEventListener("pointerup", () => set(false));
  el.addEventListener("pointercancel", () => set(false));
}
bindButton("jump", "j");
bindButton("shoot", "s");

// Keyboard fallback for trying it out on a desktop: arrows to move/aim, Z jump, X shoot.
const KEYS = { ArrowLeft: ["x", -1], ArrowRight: ["x", 1], ArrowUp: ["y", -1], ArrowDown: ["y", 1], z: ["j", true], x: ["s", true] };
addEventListener("keydown", (e) => {
  const k = KEYS[e.key];
  if (k) { state[k[0]] = k[1]; push(); }
});
addEventListener("keyup", (e) => {
  const k = KEYS[e.key];
  if (k) { state[k[0]] = typeof k[1] === "number" ? 0 : false; push(); }
});

addEventListener("contextmenu", (e) => e.preventDefault());
connect();
