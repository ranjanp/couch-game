// Shared Host networking, QR room display, HUD/Lobby shell bindings & fixed-step loop

import { qrToSvg } from "./qr.js";

export function connectHostRoom({ gameId, onRoom, onJoin, onRejoin, onDisconnect, onLeave, onInput, onClose }) {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const qs = gameId ? `?game=${encodeURIComponent(gameId)}` : "";
  const ws = new WebSocket(`${proto}://${location.host}/ws${qs}`);

  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "room") onRoom?.(m);
    else if (m.t === "join") onJoin?.(m.id);
    else if (m.t === "rejoin") onRejoin?.(m.id);
    else if (m.t === "disconnect") onDisconnect?.(m.id);
    else if (m.t === "leave") onLeave?.(m.id);
    else if (m.t === "in") onInput?.(m.id, m.d);
  };

  ws.onclose = () => onClose?.();

  return {
    ws,
    send(msg) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
  };
}

export function bindHostShell({
  gameId,
  engine,
  audio,
  kbPlayerId = "host-kb",
  kbAddLabel = "⌨️ Add Keyboard Player",
  kbRemoveLabel = "⌨️ Remove Keyboard Player",
  onRoom,
}) {
  const hudUrlEl = document.getElementById("hud-url");
  const roomCodeEl = document.getElementById("room-code");
  const roomUrlEl = document.getElementById("room-url");
  const qrBox = document.getElementById("qr-box");
  const modalQr = document.getElementById("modal-qr");
  const modalUrl = document.getElementById("modal-url");
  const qrModal = document.getElementById("qr-modal");
  const hudJoinPill = document.getElementById("hud-join-pill");
  const btnCloseQr = document.getElementById("btn-close-qr");

  const btnStart = document.getElementById("btn-start");
  const btnRematch = document.getElementById("btn-rematch");
  const btnPodiumLobby = document.getElementById("btn-podium-lobby");
  const btnLobby = document.getElementById("btn-lobby");
  const btnAddBot = document.getElementById("btn-add-bot");
  const btnRemBot = document.getElementById("btn-rem-bot");
  const btnKbPlayer = document.getElementById("btn-kb-player");
  const kbHintEl = document.getElementById("kb-hint");
  const btnMute = document.getElementById("btn-mute");
  const btnMusic = document.getElementById("btn-music");
  const btnFullscreen = document.getElementById("btn-fullscreen");

  // Auto-inject a "Games" hub back-link button if running in multi-game Hub mode
  const hudLeft = document.querySelector(".hud-left");
  let hubBackBtn = null;

  const conn = connectHostRoom({
    gameId,
    onRoom: (m) => {
      if (hudUrlEl) hudUrlEl.textContent = m.url;
      if (roomCodeEl) roomCodeEl.textContent = m.code;
      if (roomUrlEl) roomUrlEl.textContent = m.url;
      if (modalUrl) modalUrl.textContent = m.url;
      try {
        const svg = qrToSvg(m.fullUrl || `http://${m.url}`);
        if (qrBox) qrBox.innerHTML = svg;
        if (modalQr) modalQr.innerHTML = svg;
      } catch (err) {
        console.warn("QR render fallback:", err);
      }
      if (m.hubMode && hudLeft && !hubBackBtn) {
        hubBackBtn = document.createElement("a");
        hubBackBtn.href = "/";
        hubBackBtn.className = "pill-btn hub-back-btn";
        hubBackBtn.textContent = "← Games";
        hubBackBtn.title = "Switch to another game";
        hudLeft.prepend(hubBackBtn);
      }
      onRoom?.(m);
    },
    onJoin: (id) => engine.addPlayer(id),
    onRejoin: (id) => {
      if (engine.players.has(id)) engine.setPlayerConnected(id, true);
      else engine.addPlayer(id);
    },
    onDisconnect: (id) => engine.setPlayerConnected(id, false),
    onLeave: (id) => engine.removePlayer(id),
    onInput: (id, d) => engine.handlePlayerMessage(id, d),
    onClose: () => {
      if (hudUrlEl) hudUrlEl.textContent = "disconnected · reload page";
      if (roomUrlEl) roomUrlEl.textContent = "Disconnected — reload page for a new room";
    },
  });

  if (btnStart) btnStart.onclick = () => { audio.unlock(); audio.uiClick(1.25); engine.startMatch(); };
  if (btnRematch) btnRematch.onclick = () => { audio.unlock(); audio.uiClick(1.25); engine.startMatch(); };
  if (btnPodiumLobby) btnPodiumLobby.onclick = () => { audio.unlock(); audio.uiClick(0.95); engine.returnToLobby(); };
  if (btnLobby) btnLobby.onclick = () => { audio.unlock(); audio.uiClick(0.9); engine.returnToLobby(); };
  if (btnAddBot) btnAddBot.onclick = () => { audio.unlock(); engine.addBot(); };
  if (btnRemBot) btnRemBot.onclick = () => { audio.unlock(); audio.uiClick(0.85); engine.removeBot(); };

  if (btnKbPlayer) {
    btnKbPlayer.onclick = () => {
      audio.unlock();
      if (engine.players.has(kbPlayerId)) engine.removePlayer(kbPlayerId);
      else engine.addPlayer(kbPlayerId, { isKeyboard: true });
    };
  }

  if (hudJoinPill && qrModal) hudJoinPill.onclick = () => { audio.unlock(); qrModal.classList.remove("hidden"); };
  if (btnCloseQr && qrModal) btnCloseQr.onclick = () => qrModal.classList.add("hidden");
  if (qrModal) qrModal.onclick = (e) => { if (e.target === qrModal) qrModal.classList.add("hidden"); };

  if (btnMute) {
    btnMute.onclick = () => {
      audio.unlock();
      audio.setMuted(!audio.muted);
      btnMute.textContent = audio.muted ? "🔇" : "🔊";
      btnMute.classList.toggle("off", audio.muted);
    };
  }
  if (btnMusic) {
    btnMusic.onclick = () => {
      audio.unlock();
      audio.setMusicEnabled(!audio.musicEnabled);
      btnMusic.classList.toggle("off", !audio.musicEnabled);
    };
  }
  if (btnFullscreen) {
    btnFullscreen.onclick = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    };
  }

  window.addEventListener("pointerdown", () => audio.unlock(), { once: true });
  window.addEventListener("keydown", (e) => {
    audio.unlock();
    if (e.code === "Escape" && qrModal) qrModal.classList.add("hidden");
  });

  function syncKbToggle() {
    const hasKb = engine.players.has(kbPlayerId);
    if (btnKbPlayer) {
      btnKbPlayer.classList.toggle("active", hasKb);
      btnKbPlayer.textContent = hasKb ? kbRemoveLabel : kbAddLabel;
    }
    if (kbHintEl) kbHintEl.classList.toggle("hidden", !hasKb);
  }

  return { send: conn.send, syncKbToggle };
}

export function renderRosterChips(container, countEl, players, { vipId, getColor, emptyText }) {
  const list = [...players.values()].sort((a, b) => a.slot - b.slot);
  if (countEl) countEl.textContent = String(list.length);

  if (list.length === 0) {
    container.innerHTML = `<div class="roster-empty">${emptyText}</div>`;
    return;
  }

  container.replaceChildren(...list.map((p) => {
    const color = getColor(p);
    const chip = document.createElement("div");
    chip.className = "roster-chip";
    chip.style.borderColor = color;

    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = color;

    const name = document.createElement("span");
    name.textContent = p.name;

    chip.append(swatch, name);
    if (p.isBot) {
      const b = document.createElement("span");
      b.className = "badge";
      b.textContent = "AI";
      chip.append(b);
    } else if (p.isKeyboard) {
      const b = document.createElement("span");
      b.className = "badge ready";
      b.textContent = "KB";
      chip.append(b);
    } else {
      if (p.id === vipId) {
        const v = document.createElement("span");
        v.className = "badge";
        v.textContent = "VIP";
        chip.append(v);
      }
      if (p.ready) {
        const r = document.createElement("span");
        r.className = "badge ready";
        r.textContent = "READY";
        chip.append(r);
      }
    }
    return chip;
  }));
}

export function renderAwardCards(container, awards, { getNameColor, emptyText }) {
  if (!awards || awards.length === 0) {
    container.innerHTML = `<div class="roster-empty">${emptyText}</div>`;
    return;
  }
  container.replaceChildren(...awards.map((aw) => {
    const card = document.createElement("div");
    card.className = "award-card";
    card.innerHTML = `
      <div class="award-icon">${aw.icon}</div>
      <div>
        <div class="award-title"></div>
        <div class="award-who"></div>
        <div class="award-detail"></div>
      </div>
    `;
    card.querySelector(".award-title").textContent = aw.title.toUpperCase();
    const who = card.querySelector(".award-who");
    who.textContent = aw.player.name;
    who.style.color = getNameColor(aw.player);
    card.querySelector(".award-detail").textContent = aw.detail;
    return card;
  }));
}

export function bindHostKeyboard({ isActive, onKeysChange }) {
  const down = new Set();
  const preventCodes = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"]);

  window.addEventListener("keydown", (e) => {
    if (!isActive()) return;
    if (preventCodes.has(e.code)) e.preventDefault();
    if (!down.has(e.code)) {
      down.add(e.code);
      onKeysChange(down);
    }
  });
  window.addEventListener("keyup", (e) => {
    if (down.delete(e.code) && isActive()) {
      onKeysChange(down);
    }
  });
}

export function startGameLoop({ stepDt = 1 / 120, onStep, onRender, onHudTick, hudInterval = 0.15 }) {
  let last = performance.now();
  let acc = 0;
  let hudTick = 0;

  function frame(now) {
    const realDt = Math.min((now - last) / 1000, 0.1);
    last = now;
    acc += realDt;

    while (acc >= stepDt) {
      onStep(stepDt);
      acc -= stepDt;
    }

    onRender();

    if (onHudTick) {
      hudTick += realDt;
      if (hudTick >= hudInterval) {
        hudTick = 0;
        onHudTick();
      }
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
