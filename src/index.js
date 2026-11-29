import { DurableObject } from "cloudflare:workers";

const WORLD = Object.freeze({ width: 960, height: 540 });
const PLAYER_RADIUS = 18;
const STAR_RADIUS = 13;
const NAME_LIMIT = 18;

const COLORS = [
  "#ff6b48",
  "#f2d45c",
  "#67d6a4",
  "#65b9ff",
  "#e58cff",
  "#ff9f43",
  "#75e6da",
  "#ff7ca8"
];

const STAR_POINTS = [
  { x: 110, y: 120 },
  { x: 300, y: 82 },
  { x: 510, y: 150 },
  { x: 760, y: 92 },
  { x: 850, y: 265 },
  { x: 650, y: 390 },
  { x: 410, y: 450 },
  { x: 210, y: 365 },
  { x: 75, y: 470 },
  { x: 875, y: 470 }
];

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function cleanText(value, length) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, length);
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createStars() {
  return STAR_POINTS.map((point, index) => ({
    id: index,
    x: point.x,
    y: point.y,
    respawnAt: 0
  }));
}

function moveStar(star, now) {
  const step = Math.floor(now / 1500);
  const hash = hashString(`${star.id}:${step}`);
  star.x = 55 + (hash % Math.floor(WORLD.width - 110));
  star.y = 55 + (Math.floor(hash / 97) % Math.floor(WORLD.height - 110));
}

function spawnPoint(playerId) {
  const hash = hashString(playerId);
  const column = hash % 4;
  const row = Math.floor(hash / 4) % 3;
  return {
    x: 180 + column * 200,
    y: 150 + row * 120
  };
}

function publicPlayers(sockets) {
  const players = [];

  for (const socket of sockets) {
    const player = socket.deserializeAttachment();
    if (player) {
      players.push({
        id: player.id,
        name: player.name,
        color: player.color,
        x: player.x,
        y: player.y,
        score: player.score
      });
    }
  }

  return players.sort((left, right) => right.score - left.score);
}

export class StarRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.stars = createStars();
  }

  async fetch(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }

    const url = new URL(request.url);
    const playerId = crypto.randomUUID().slice(0, 8);
    const requestedName = cleanText(url.searchParams.get("name"), NAME_LIMIT);
    const name = requestedName || `玩家-${playerId.slice(0, 4)}`;
    const color = COLORS[hashString(playerId + name) % COLORS.length];
    const start = spawnPoint(playerId);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      id: playerId,
      name,
      color,
      x: start.x,
      y: start.y,
      score: 0
    });

    return new Response(null, {
      status: 101,
      webSocket: client
    });
  }

  async webSocketMessage(socket, message) {
    let payload;

    try {
      payload = JSON.parse(String(message));
    } catch {
      return;
    }

    const player = socket.deserializeAttachment();
    if (!player) {
      return;
    }

    if (payload.type === "hello") {
      socket.send(
        JSON.stringify({
          type: "welcome",
          id: player.id,
          world: WORLD
        })
      );
      this.broadcast();
      return;
    }

    if (payload.type !== "move") {
      return;
    }

    const x = Number(payload.x);
    const y = Number(payload.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return;
    }

    player.x = clamp(x, PLAYER_RADIUS, WORLD.width - PLAYER_RADIUS);
    player.y = clamp(y, PLAYER_RADIUS, WORLD.height - PLAYER_RADIUS);
    socket.serializeAttachment(player);

    this.collectStar(player);
    this.broadcast();
  }

  webSocketClose() {
    this.broadcast();
  }

  webSocketError() {
    this.broadcast();
  }

  collectStar(player) {
    const now = Date.now();
    const pickupDistance = PLAYER_RADIUS + STAR_RADIUS + 4;

    for (const star of this.stars) {
      if (star.respawnAt > now) {
        continue;
      }

      const dx = player.x - star.x;
      const dy = player.y - star.y;
      if (dx * dx + dy * dy > pickupDistance * pickupDistance) {
        continue;
      }

      player.score += 1;
      star.respawnAt = now + 1200;
      moveStar(star, now);
      break;
    }
  }

  broadcast() {
    const sockets = this.ctx.getWebSockets();
    const now = Date.now();
    const message = JSON.stringify({
      type: "snapshot",
      players: publicPlayers(sockets),
      stars: this.stars.map((star) => ({
        id: star.id,
        x: star.x,
        y: star.y,
        active: star.respawnAt <= now
      })),
      serverTime: now
    });

    for (const socket of sockets) {
      try {
        socket.send(message);
      } catch {
        // Closed sockets are removed from getWebSockets on the next event.
      }
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (
      url.pathname === "/ws" &&
      request.headers.get("Upgrade")?.toLowerCase() === "websocket"
    ) {
      const room = cleanText(url.searchParams.get("room"), 32) || "lobby";
      return env.GAME_ROOM.getByName(room).fetch(request);
    }

    return env.ASSETS.fetch(request);
  }
};
