const http = require("node:http");
const os = require("node:os");
const fs = require("node:fs");
const { randomInt, randomBytes } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { extname, resolve, sep, join } = require("node:path");
const { WebSocketServer } = require("ws");

const port = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 500;
const DEFAULT_MAX_PLAYERS = 8;
const DEFAULT_RECONNECT_GRACE_MS = 90_000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // omit I and O to prevent misreads

const ROOT_DIR = __dirname;
const SHARED_DIR = resolve(ROOT_DIR, "shared");
const GAMES_DIR = resolve(ROOT_DIR, "games");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
};

// Discover all games in games/*/game.json
function loadGames() {
  const map = new Map();
  if (!fs.existsSync(GAMES_DIR)) return map;
  for (const entry of fs.readdirSync(GAMES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = join(GAMES_DIR, entry.name, "game.json");
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const id = manifest.id || entry.name;
      map.set(id, {
        ...manifest,
        id,
        dir: resolve(GAMES_DIR, entry.name),
        publicDir: resolve(GAMES_DIR, entry.name, "public"),
        maxPlayers: Number(manifest.maxPlayers) || DEFAULT_MAX_PLAYERS,
        reconnectGraceMs: manifest.reconnectGraceMs !== undefined
          ? Number(manifest.reconnectGraceMs)
          : DEFAULT_RECONNECT_GRACE_MS,
      });
    } catch (err) {
      console.error(`Failed to load ${manifestPath}:`, err.message);
    }
  }
  return map;
}

const GAMES = loadGames();
const forcedGameId = process.argv[2] || process.env.GAME || null;

if (forcedGameId && !GAMES.has(forcedGameId)) {
  const available = [...GAMES.keys()].join(", ") || "(none)";
  console.error(`Unknown game "${forcedGameId}". Available games: ${available}`);
  process.exit(1);
}

const forcedGame = forcedGameId ? GAMES.get(forcedGameId) : null;

// Active rooms: code -> { gameId, game, host, players: Map<id, ws>, tokens: Map<token, { id, timer }>, nextId }
const rooms = new Map();

function lanAddress() {
  const nets = os.networkInterfaces();
  let fallback = null;
  for (const addrs of Object.values(nets)) {
    if (!addrs) continue;
    for (const a of addrs) {
      if (a.family !== "IPv4" || a.internal) continue;
      if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) {
        return a.address;
      }
      if (!fallback) fallback = a.address;
    }
  }
  return fallback || "localhost";
}

function send(ws, msg) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function parse(data) {
  try {
    const msg = JSON.parse(data);
    return msg && typeof msg === "object" ? msg : null;
  } catch {
    return null;
  }
}

async function serveFile(res, baseDir, relPath, headOnly = false) {
  const fullPath = resolve(baseDir, relPath);
  if (!fullPath.startsWith(baseDir + sep) && fullPath !== baseDir) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const body = await readFile(fullPath);
    const type = MIME_TYPES[extname(fullPath)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
    res.end(headOnly ? undefined : body);
  } catch (err) {
    if (err && err.code === "ENOENT") res.writeHead(404).end("Not found");
    else res.writeHead(400).end("Bad request");
  }
}

function sendJson(res, payload) {
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end("Method not allowed");
      return;
    }
    const headOnly = req.method === "HEAD";
    const { pathname } = new URL(req.url, "http://localhost");

    // 1. API endpoints for the Hub & universal /join page
    if (pathname === "/api/games") {
      const games = [...GAMES.values()]
        .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name))
        .map(({ dir, publicDir, ...meta }) => meta);
      sendJson(res, { games, forcedGameId });
      return;
    }

    const roomApi = pathname.match(/^\/api\/room\/([a-z]{4})\/?$/i);
    if (roomApi) {
      const code = roomApi[1].toUpperCase();
      const room = rooms.get(code);
      sendJson(res, room
        ? { exists: true, gameId: room.gameId, gameName: room.game.name, players: room.players.size, maxPlayers: room.game.maxPlayers }
        : { exists: false });
      return;
    }

    // 2. Shared platform assets: /shared/*
    if (pathname.startsWith("/shared/")) {
      await serveFile(res, SHARED_DIR, pathname.slice("/shared/".length), headOnly);
      return;
    }

    // 3. Per-game static assets: /games/:gameId/*
    const gameAsset = pathname.match(/^\/games\/([a-z0-9-]+)\/(.+)$/i);
    if (gameAsset) {
      const game = GAMES.get(gameAsset[1]);
      if (!game) { res.writeHead(404).end("Not found"); return; }
      await serveFile(res, game.publicDir, gameAsset[2], headOnly);
      return;
    }

    // 4. Direct host page for any game in Hub mode: /play/:gameId
    const playMatch = pathname.match(/^\/play\/([a-z0-9-]+)\/?$/i);
    if (playMatch) {
      const game = GAMES.get(playMatch[1]);
      if (!game) { res.writeHead(404).end("Game not found"); return; }
      await serveFile(res, game.publicDir, "host.html", headOnly);
      return;
    }

    // 5. Root host entry: forced game directly, or Multi-Game Hub
    if (pathname === "/" || pathname === "/host") {
      if (forcedGame) await serveFile(res, forcedGame.publicDir, "host.html", headOnly);
      else await serveFile(res, SHARED_DIR, "hub.html", headOnly);
      return;
    }

    // 6. Phone join page: /join or /:code (4-letter room code)
    if (pathname === "/join") {
      if (forcedGame) await serveFile(res, forcedGame.publicDir, "controller.html", headOnly);
      else await serveFile(res, SHARED_DIR, "join.html", headOnly);
      return;
    }

    const codeMatch = pathname.match(/^\/([a-z]{4})\/?$/i);
    if (codeMatch) {
      const code = codeMatch[1].toUpperCase();
      const room = rooms.get(code);
      if (room) {
        await serveFile(res, room.game.publicDir, "controller.html", headOnly);
      } else if (forcedGame) {
        await serveFile(res, forcedGame.publicDir, "controller.html", headOnly);
      } else {
        await serveFile(res, SHARED_DIR, "join.html", headOnly);
      }
      return;
    }

    res.writeHead(404).end("Not found");
  } catch {
    res.writeHead(400).end("Bad request");
  }
});

// --- WebSocket Relay ---

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 4096 });

wss.on("connection", (ws, req) => {
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });
  ws.on("error", () => {});

  const url = new URL(req.url, "http://localhost");
  const code = url.searchParams.get("room");
  const token = url.searchParams.get("token");
  const requestedGame = url.searchParams.get("game");

  if (code === null) {
    openRoom(ws, req, requestedGame || forcedGameId);
  } else {
    joinRoom(ws, code.toUpperCase(), token);
  }
});

function openRoom(host, req, gameId) {
  const game = GAMES.get(gameId);
  if (!game) {
    send(host, { t: "error", msg: `Unknown game "${gameId}"` });
    host.close(1008, "Unknown game");
    return;
  }
  if (rooms.size >= MAX_ROOMS) {
    host.close(1013, "Server full");
    return;
  }

  let code;
  do {
    code = Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
  } while (rooms.has(code));

  const room = {
    gameId: game.id,
    game,
    host,
    players: new Map(),
    tokens: new Map(),
    nextId: 1,
  };
  rooms.set(code, room);

  const protoHeader = (req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const isHttps = protoHeader === "https" || Boolean(req.socket.encrypted);
  const proto = isHttps ? "https" : "http";

  let origin = req.headers.host || `localhost:${port}`;
  if (/^(localhost|127\.0\.0\.1)(:|$)/.test(origin)) {
    origin = `${lanAddress()}:${port}`;
  }

  send(host, {
    t: "room",
    code,
    url: `${origin}/${code}`,
    fullUrl: `${proto}://${origin}/${code}`,
    gameId: game.id,
    hubMode: !forcedGame,
  });

  host.on("message", (data) => {
    const msg = parse(data);
    if (!msg) return;
    if (msg.to === "all") {
      for (const playerWs of room.players.values()) send(playerWs, msg);
    } else if (msg.to != null) {
      const playerWs = room.players.get(msg.to);
      if (playerWs) send(playerWs, msg);
    }
  });

  host.on("close", () => {
    rooms.delete(code);
    for (const entry of room.tokens.values()) {
      if (entry.timer) clearTimeout(entry.timer);
    }
    for (const playerWs of room.players.values()) {
      playerWs.close(1000, "Host left");
    }
  });
}

function joinRoom(ws, code, providedToken) {
  const room = rooms.get(code);
  if (!room) {
    send(ws, { t: "error", msg: `Room "${code}" not found` });
    ws.close();
    return;
  }

  let id = null;
  let token = null;
  let isRejoin = false;

  if (providedToken && room.tokens.has(providedToken)) {
    const entry = room.tokens.get(providedToken);
    id = entry.id;
    token = providedToken;
    isRejoin = true;
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    const existingWs = room.players.get(id);
    if (existingWs && existingWs !== ws) {
      try { existingWs.close(1000, "Replaced by reconnection"); } catch {}
    }
  } else {
    if (room.tokens.size >= room.game.maxPlayers) {
      send(ws, { t: "error", msg: `Room is full (max ${room.game.maxPlayers} players)` });
      ws.close();
      return;
    }
    id = room.nextId++;
    token = randomBytes(8).toString("hex");
    room.tokens.set(token, { id, timer: null });
  }

  room.players.set(id, ws);
  send(ws, { t: "session", id, token, code, gameId: room.gameId });
  send(room.host, { t: isRejoin ? "rejoin" : "join", id });

  ws.on("message", (data) => {
    const d = parse(data);
    if (d) send(room.host, { t: "in", id, d });
  });

  ws.on("close", () => {
    if (room.players.get(id) !== ws) return;
    room.players.delete(id);

    const grace = room.game.reconnectGraceMs;
    if (grace <= 0) {
      room.tokens.delete(token);
      send(room.host, { t: "leave", id });
      return;
    }

    send(room.host, { t: "disconnect", id });
    const entry = room.tokens.get(token);
    if (entry && rooms.has(code)) {
      entry.timer = setTimeout(() => {
        if (!rooms.has(code)) return;
        if (!room.players.has(id)) {
          room.tokens.delete(token);
          send(room.host, { t: "leave", id });
        }
      }, grace);
    }
  });
}

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 20_000);

wss.on("close", () => clearInterval(heartbeat));

server.listen(port, () => {
  const lan = lanAddress();
  const title = forcedGame ? forcedGame.name.toUpperCase() : "COUCH PHONE ARCADE · HUB";
  const padTitle = title.padStart(Math.floor((50 + title.length) / 2)).padEnd(50);
  console.log("");
  console.log("  ╔══════════════════════════════════════════════════╗");
  console.log(`  ║${padTitle}║`);
  console.log("  ╠══════════════════════════════════════════════════╣");
  console.log(`  ║  Host screen :  http://localhost:${String(port).padEnd(15)} ║`);
  console.log(`  ║  From phones :  http://${(lan + ":" + port).padEnd(25)} ║`);
  if (!forcedGame) {
    const list = [...GAMES.keys()].join(", ");
    console.log(`  ║  Games ready :  ${list.slice(0, 32).padEnd(32)} ║`);
  }
  console.log("  ║  (Make sure phones are on the same Wi-Fi!)       ║");
  console.log("  ╚══════════════════════════════════════════════════╝");
  console.log("");
});
