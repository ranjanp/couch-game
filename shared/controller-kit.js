// Shared Mobile Controller primitives: WebSocket + session reconnect, wake lock, haptics,
// adaptive floating thumbstick, multi-touch hold buttons, swatches, reactions & keyboard fallback.

export function extractRoomCode() {
  const m = location.pathname.match(/^\/([a-z]{4})\/?$/i);
  return m ? m[1].toUpperCase() : "";
}

export function vibrate(pattern) {
  try { navigator.vibrate?.(pattern); } catch {}
}

let wakeLock = null;
export async function requestWakeLock() {
  if (wakeLock || !("wakeLock" in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => { wakeLock = null; });
  } catch {}
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && wakeLock === null) {
    // Only re-acquire if previously activated via user gesture
    if (wakeLockArmed) requestWakeLock();
  }
});
let wakeLockArmed = false;
export function armWakeLock() {
  wakeLockArmed = true;
  requestWakeLock();
}

export function toggleFullscreen() {
  armWakeLock();
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

export function createControllerClient({
  storagePrefix,
  onOpen,
  onYou,
  onMeta,
  onStatus,
  onError,
  onReconnecting,
}) {
  let ws = null;
  let roomCode = "";
  let retryTimer = null;
  let lastInputStr = "";

  function connect(code) {
    clearTimeout(retryTimer);
    roomCode = code.toUpperCase();
    onReconnecting?.(roomCode, false);

    const storageKey = `${storagePrefix}_token_${roomCode}`;
    const savedToken = sessionStorage.getItem(storageKey) || "";
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const qs = new URLSearchParams({ room: roomCode });
    if (savedToken) qs.set("token", savedToken);

    let retry = true;
    ws = new WebSocket(`${proto}://${location.host}/ws?${qs.toString()}`);

    ws.onopen = () => {
      lastInputStr = "";
      onOpen?.();
    };

    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === "error") {
        retry = false;
        onError?.(m.msg, roomCode);
      } else if (m.t === "session") {
        sessionStorage.setItem(storageKey, m.token);
        if (location.pathname.toUpperCase() !== `/${roomCode}`) {
          history.replaceState(null, "", `/${roomCode}`);
        }
      } else if (m.t === "you") {
        onYou?.(m);
      } else if (m.t === "meta") {
        onMeta?.(m);
      } else if (m.t === "st") {
        onStatus?.(m);
      }
    };

    ws.onclose = () => {
      if (!retry) return;
      onReconnecting?.(roomCode, true);
      retryTimer = setTimeout(() => connect(roomCode), 1000);
    };
  }

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function pushInput(inputObj, force = false) {
    const payload = JSON.stringify({ t: "in", ...inputObj });
    if (force || payload !== lastInputStr) {
      lastInputStr = payload;
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }

  return {
    connect,
    send,
    pushInput,
    getRoomCode: () => roomCode,
  };
}

export function bindVirtualStick({ zoneEl, baseEl, knobEl, radius = 56, onChange }) {
  let origin = null;

  function update(e) {
    const rect = zoneEl.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    let dx = (lx - origin.x) / radius;
    let dy = (ly - origin.y) / radius;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      // Gently drag origin so instant direction reversals feel razor-sharp
      origin.x += (dx - dx / len) * radius;
      origin.y += (dy - dy / len) * radius;
      dx /= len;
      dy /= len;
    }
    const sx = Math.round(dx * 20) / 20;
    const sy = Math.round(dy * 20) / 20;

    baseEl.style.display = "block";
    baseEl.style.left = `${origin.x}px`;
    baseEl.style.top = `${origin.y}px`;
    knobEl.style.display = "block";
    knobEl.style.left = `${origin.x + dx * radius}px`;
    knobEl.style.top = `${origin.y + dy * radius}px`;
    onChange(sx, sy);
  }

  function release(e) {
    if (!origin || origin.id !== e.pointerId) return;
    origin = null;
    baseEl.style.display = "none";
    knobEl.style.display = "none";
    onChange(0, 0);
  }

  zoneEl.addEventListener("pointerdown", (e) => {
    if (origin) return;
    armWakeLock();
    zoneEl.setPointerCapture(e.pointerId);
    const rect = zoneEl.getBoundingClientRect();
    origin = { id: e.pointerId, x: e.clientX - rect.left, y: e.clientY - rect.top };
    update(e);
  });
  zoneEl.addEventListener("pointermove", (e) => { if (origin?.id === e.pointerId) update(e); });
  zoneEl.addEventListener("pointerup", release);
  zoneEl.addEventListener("pointercancel", release);

  return {
    reset() {
      origin = null;
      baseEl.style.display = "none";
      knobEl.style.display = "none";
    },
  };
}

export function bindHoldButton(el, onChange, { hapticMs = 10 } = {}) {
  let pid = null;
  let isDown = false;

  const setDown = (down) => {
    if (isDown === down) return;
    isDown = down;
    el.classList.toggle("down", down);
    if (down && hapticMs) vibrate(hapticMs);
    onChange(down);
  };

  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    armWakeLock();
    pid = e.pointerId;
    el.setPointerCapture(e.pointerId);
    setDown(true);
  });
  const end = (e) => {
    if (pid !== null && e.pointerId !== pid) return;
    pid = null;
    setDown(false);
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

export function renderColorSwatches(container, palettes, onSelect) {
  container.replaceChildren(...palettes.map((pal, idx) => {
    const btn = document.createElement("button");
    btn.className = "swatch-btn";
    btn.style.background = pal.primary;
    btn.setAttribute("aria-label", pal.name);
    btn.onclick = () => {
      vibrate(12);
      onSelect(idx);
    };
    return btn;
  }));
}

export function renderReactionBar(container, emojis, onReact) {
  container.replaceChildren(...emojis.map((emoji) => {
    const btn = document.createElement("button");
    btn.className = "react-btn";
    btn.textContent = emoji;
    btn.onclick = () => {
      vibrate(15);
      onReact(emoji);
    };
    return btn;
  }));
}

export function bindJoinForm({ codeInput, joinBtn, errorEl, onSubmit }) {
  const submit = () => {
    const code = codeInput.value.trim().toUpperCase().replace(/[^A-Z]/g, "");
    if (code.length !== 4) {
      errorEl.textContent = "Please enter a 4-letter room code.";
      errorEl.classList.remove("hidden");
      return;
    }
    errorEl.classList.add("hidden");
    onSubmit(code);
  };
  joinBtn.onclick = submit;
  codeInput.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
}

export function bindDebouncedNameInput(inputEl, onChange, delayMs = 180) {
  let timer = null;
  inputEl.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const val = inputEl.value.trim().toUpperCase();
      if (val) onChange(val);
    }, delayMs);
  });
}

export function bindKeyboardFallback(ignoreEls, onSync) {
  const down = new Set();
  const isIgnored = () => ignoreEls.includes(document.activeElement);
  const preventCodes = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"]);

  window.addEventListener("keydown", (e) => {
    if (isIgnored()) return;
    if (preventCodes.has(e.code)) e.preventDefault();
    if (!down.has(e.code)) {
      down.add(e.code);
      onSync(down);
    }
  });
  window.addEventListener("keyup", (e) => {
    if (down.delete(e.code) && !isIgnored()) onSync(down);
  });
  window.addEventListener("contextmenu", (e) => e.preventDefault());
}
