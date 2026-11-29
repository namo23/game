import { DurableObject } from "cloudflare:workers";

/* ==========================================================================
   game worker
   - /            静态资源（gift 前端）
   - /admin       控制端页面
   - /api/*       gift 的存档 / 好友 / 串门 / 赠礼 / 信箱 / 控制端（Hub）
   - /ws          原来的房间 demo（StarRoom），原样保留
   ========================================================================== */

/* ---------------------------------------------------------------- 演示房间 */

const WORLD = Object.freeze({ width: 960, height: 540 });
const PLAYER_RADIUS = 18;
const STAR_RADIUS = 13;
const NAME_LIMIT = 18;

const COLORS = [
  "#ff6b48", "#f2d45c", "#67d6a4", "#65b9ff",
  "#e58cff", "#ff9f43", "#75e6da", "#ff7ca8"
];

const STAR_POINTS = [
  { x: 110, y: 120 }, { x: 300, y: 82 }, { x: 510, y: 150 }, { x: 760, y: 92 },
  { x: 850, y: 265 }, { x: 650, y: 390 }, { x: 410, y: 450 }, { x: 210, y: 365 },
  { x: 75, y: 470 }, { x: 875, y: 470 }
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
    id: index, x: point.x, y: point.y, respawnAt: 0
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
  return { x: 180 + column * 200, y: 150 + row * 120 };
}

function publicPlayers(sockets) {
  const players = [];
  for (const socket of sockets) {
    const player = socket.deserializeAttachment();
    if (player) {
      players.push({
        id: player.id, name: player.name, color: player.color,
        x: player.x, y: player.y, score: player.score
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
      id: playerId, name, color, x: start.x, y: start.y, score: 0
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, message) {
    let payload;
    try {
      payload = JSON.parse(String(message));
    } catch {
      return;
    }

    const player = socket.deserializeAttachment();
    if (!player) return;

    if (payload.type === "hello") {
      socket.send(JSON.stringify({ type: "welcome", id: player.id, world: WORLD }));
      this.broadcast();
      return;
    }

    if (payload.type !== "move") return;

    const x = Number(payload.x);
    const y = Number(payload.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    player.x = clamp(x, PLAYER_RADIUS, WORLD.width - PLAYER_RADIUS);
    player.y = clamp(y, PLAYER_RADIUS, WORLD.height - PLAYER_RADIUS);
    socket.serializeAttachment(player);

    this.collectStar(player);
    this.broadcast();
  }

  webSocketClose() { this.broadcast(); }
  webSocketError() { this.broadcast(); }

  collectStar(player) {
    const now = Date.now();
    const pickupDistance = PLAYER_RADIUS + STAR_RADIUS + 4;
    for (const star of this.stars) {
      if (star.respawnAt > now) continue;
      const dx = player.x - star.x;
      const dy = player.y - star.y;
      if (dx * dx + dy * dy > pickupDistance * pickupDistance) continue;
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
        id: star.id, x: star.x, y: star.y, active: star.respawnAt <= now
      })),
      serverTime: now
    });
    for (const socket of sockets) {
      try { socket.send(message); } catch { /* 下一轮会被清掉 */ }
    }
  }
}

/* ---------------------------------------------------------------- gift 数据 */

const RARITY_NAME = { white: "白", green: "绿", blue: "蓝", purple: "紫" };
const CAT_NAME = { food: "吃的", care: "用的", toy: "玩的" };

const PRIZES = [
  ["dry_fish", "小鱼干", "white", "food"],
  ["catnip", "猫薄荷", "white", "food"],
  ["warm_milk", "一小碟温牛奶", "white", "food"],
  ["cotton_candy", "棉花糖", "green", "food"],
  ["fish_cake", "烤小鱼饼", "green", "food"],
  ["cream_cube", "奶油小方", "green", "food"],
  ["moon_jar", "月光糖罐", "blue", "food"],
  ["honey_fish", "蜜渍小鱼", "blue", "food"],
  ["warm_chicken", "热乎乎的鸡胸肉", "blue", "food"],
  ["last_candy", "最后一颗糖", "purple", "food"],
  ["whole_river", "一整条河的鱼", "purple", "food"],
  ["warm_porridge", "永远温着的粥", "purple", "food"],
  ["coaster", "猫爪杯垫", "white", "care"],
  ["small_comb", "软毛小梳子", "white", "care"],
  ["soft_towel", "小方巾", "white", "care"],
  ["bell_collar", "铃铛项圈", "green", "care"],
  ["bow", "蝴蝶结", "green", "care"],
  ["nightlight", "星星小夜灯", "green", "care"],
  ["silk_mat", "丝绸睡垫", "blue", "care"],
  ["moon_collar", "星月项圈", "blue", "care"],
  ["warm_paw", "暖手猫爪", "blue", "care"],
  ["snow", "永不融化的雪", "purple", "care"],
  ["crown", "猫之皇冠", "purple", "care"],
  ["home", "她的小屋", "purple", "care"],
  ["yarn", "毛线球", "white", "toy"],
  ["wand", "逗猫棒", "white", "toy"],
  ["box", "纸箱城堡", "white", "toy"],
  ["bird", "会唱歌的布偶鸟", "green", "toy"],
  ["feather", "羽毛棒", "green", "toy"],
  ["small_ball", "会滚的小球", "green", "toy"],
  ["galaxy_yarn", "银河毛线球", "blue", "toy"],
  ["moon_bell", "月光铃", "blue", "toy"],
  ["paper_crane", "会跳舞的纸鹤", "blue", "toy"],
  ["fly_moon", "会飞的月亮", "purple", "toy"],
  ["summer_wind", "整个夏天的风", "purple", "toy"],
  ["star_bottle", "装满星星的瓶子", "purple", "toy"]
];

const PRIZE_MAP = Object.create(null);
for (const [id, name, rarity, category] of PRIZES) {
  PRIZE_MAP[id] = { id, name, rarity, category };
}

const CAPS = { visit: 6, gift: 5, mail: 3 };
// 控制端默认口令：Cloudflare 上设了 ADMIN_PASSWORD 环境变量就优先用那个
const DEFAULT_ADMIN_PASSWORD = '20051121';
const ID_SAFE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/* ---------------------------------------------------------------- 小工具 */

function nowMs() {
  return Date.now();
}

// 玩家 ID 统一成 XXXX-XXXX：客户端输入框可能把横线剥掉，两种都收
function normalizeId(raw) {
  const s = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length === 8 ? s.slice(0, 4) + "-" + s.slice(4) : s;
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": "no-store"
    }
  });
}

function newSid() {
  let raw = "";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  for (const b of bytes) raw += ID_SAFE[b % ID_SAFE.length];
  return raw.slice(0, 4) + "-" + raw.slice(4);
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function newMsgId(prefix = "i") {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return prefix + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function publicSnapshot(snap) {
  if (!snap || typeof snap !== "object") return null;
  const cat = snap.cat || {};
  const items = Array.isArray(snap.items) ? snap.items : [];
  return {
    catName: cleanText(snap.catName, 24),
    nick: cleanText(snap.nick, 24),
    cat: {
      fullness: Number(cat.fullness) || 0,
      clean: Number(cat.clean) || 0,
      energy: Number(cat.energy) || 0,
      mood: Number(cat.mood) || 0
    },
    itemCount: items.length,
    updatedMs: Number(snap.updatedMs) || 0
  };
}

/* ---------------------------------------------------------------- Hub */

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.createdAt = nowMs();
    this.migrate();
  }

  migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY, token TEXT NOT NULL, nick TEXT, cat_name TEXT,
      created_ms INTEGER, snapshot_json TEXT, snapshot_ms INTEGER,
      seen_ms INTEGER, merged_into TEXT, last_error TEXT, last_error_ms INTEGER,
      room_owner TEXT, room_joined_ms INTEGER
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS friends (
      a TEXT, b TEXT, status TEXT, created_ms INTEGER, PRIMARY KEY (a, b)
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS inbox (
      seq INTEGER PRIMARY KEY, id TEXT UNIQUE, to_id TEXT NOT NULL, from_id TEXT,
      kind TEXT, payload_json TEXT, created_ms INTEGER, delivered_ms INTEGER
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS commands (
      seq INTEGER PRIMARY KEY, id TEXT UNIQUE, to_id TEXT NOT NULL, kind TEXT,
      payload_json TEXT, created_ms INTEGER, consumed_ms INTEGER
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS transferred (
      uid TEXT PRIMARY KEY, prize_id TEXT, from_id TEXT, to_id TEXT, created_ms INTEGER
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS quota (
      player_id TEXT, date_key TEXT, visits INTEGER DEFAULT 0,
      gifts INTEGER DEFAULT 0, mail_attachments INTEGER DEFAULT 0,
      PRIMARY KEY (player_id, date_key)
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS chat (
      seq INTEGER PRIMARY KEY, room_owner TEXT NOT NULL, from_id TEXT, from_name TEXT,
      text TEXT, kind TEXT, created_ms INTEGER
    )`);
    // 老库补列（列已存在时会抛错，忽略）
    try { this.sql.exec(`ALTER TABLE players ADD COLUMN room_owner TEXT`); } catch { /* 已存在 */ }
    try { this.sql.exec(`ALTER TABLE players ADD COLUMN room_joined_ms INTEGER`); } catch { /* 已存在 */ }
  }

  /* ---------------- 查询辅助 ---------------- */

  one(sql, ...args) {
    const rows = this.sql.exec(sql, ...args).toArray();
    return rows.length ? rows[0] : null;
  }

  playerByToken(token) {
    if (!token) return null;
    return this.one("SELECT * FROM players WHERE token = ?", String(token));
  }

  playerById(id) {
    if (!id) return null;
    return this.one(
      "SELECT * FROM players WHERE id = ? AND (merged_into IS NULL OR merged_into = '')",
      String(id)
    );
  }

  touch(id) {
    this.sql.exec("UPDATE players SET seen_ms = ? WHERE id = ?", nowMs(), id);
  }

  quota(playerId, dateKey) {
    let row = this.one("SELECT * FROM quota WHERE player_id = ? AND date_key = ?", playerId, dateKey);
    if (!row) {
      this.sql.exec(
        "INSERT INTO quota (player_id, date_key, visits, gifts, mail_attachments) VALUES (?,?,0,0,0)",
        playerId, dateKey
      );
      row = { visits: 0, gifts: 0, mail_attachments: 0 };
    }
    return row;
  }

  pushInbox(toId, fromId, kind, payload) {
    const id = newMsgId();
    this.sql.exec(
      "INSERT INTO inbox (id, to_id, from_id, kind, payload_json, created_ms) VALUES (?,?,?,?,?,?)",
      id, toId, fromId || "", kind, JSON.stringify(payload || {}), nowMs()
    );
    return id;
  }

  isFriend(a, b) {
    const row = this.one("SELECT status FROM friends WHERE a = ? AND b = ?", a, b);
    return !!(row && row.status === "friend");
  }

  adminPassword() {
    const row = this.one("SELECT v FROM meta WHERE k = 'admin_password'");
    if (row && row.v) return row.v;
    return String(this.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD);
  }

  /* ---------------- 入口 ---------------- */

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    let body = {};
    if (request.method === "POST") {
      try { body = await request.json(); } catch { body = {}; }
    }

    try {
      if (path === "/api/admin/login") return json(this.adminLogin(body));
      if (path.startsWith("/api/admin/")) {
        if (!this.checkSid(body.sid)) return json({ error: "bad-sid" }, 401);
        if (path === "/api/admin/players") return json(this.adminPlayers());
        if (path === "/api/admin/player") return json(this.adminPlayer(body));
        if (path === "/api/admin/grant") return json(this.adminGrant(body));
        if (path === "/api/admin/rebind") return json(this.adminRebind(body));
        if (path === "/api/admin/prizes") {
          return json({
            prizes: PRIZES.map(([id, name, rarity, category]) => ({ id, name, rarity, category }))
          });
        }
        return json({ error: "not-found" }, 404);
      }

      if (path === "/api/register") return json(this.register(body));

      const me = this.playerByToken(body.token || request.headers.get("x-token"));
      if (!me) return json({ error: "bad-token" }, 401);
      this.touch(me.id);

      if (path === "/api/sync") return json(this.sync(body, me));
      if (path === "/api/friend/request") return json(this.friendRequest(body, me));
      if (path === "/api/friend/accept") return json(this.friendAccept(body, me));
      if (path === "/api/friend/list") return json(this.friendList(me));
      if (path === "/api/room") return json(this.room(body, me));
      if (path === "/api/visit") return json(this.visit(body, me));
      if (path === "/api/gift") return json(this.gift(body, me));
      if (path === "/api/mail/send") return json(this.mailSend(body, me));
      if (path === "/api/inbox/ack") return json(this.inboxAck(body, me));
      if (path === "/api/room/enter") return json(this.roomEnter(body, me));
      if (path === "/api/room/leave") return json(this.roomLeave(body, me));
      if (path === "/api/room/state") return json(this.roomState(body, me));
      if (path === "/api/room/drop") return json(this.roomDrop(body, me));
      if (path === "/api/room/chat") return json(this.roomChat(body, me));

      return json({ error: "not-found" }, 404);
    } catch (error) {
      return json({ error: "server", detail: String(error && error.message ? error.message : error) }, 500);
    }
  }

  /* ---------------- 玩家接口 ---------------- */

  register(body) {
    let id = newSid();
    while (this.playerById(id)) id = newSid();
    const token = newToken();
    this.sql.exec(
      "INSERT INTO players (id, token, nick, cat_name, created_ms, seen_ms) VALUES (?,?,?,?,?,?)",
      id, token, cleanText(body.nick, 24), cleanText(body.catName, 24), nowMs(), nowMs()
    );
    return { id, token };
  }

  sync(body, me) {
    const snap = body.snapshot;
    if (snap && typeof snap === "object") {
      this.sql.exec(
        "UPDATE players SET snapshot_json = ?, snapshot_ms = ?, nick = ?, cat_name = ?, seen_ms = ? WHERE id = ?",
        JSON.stringify(snap), nowMs(),
        cleanText(snap.nick, 24), cleanText(snap.catName, 24), nowMs(), me.id
      );
    }

    const friends = [];
    for (const row of this.sql.exec("SELECT b FROM friends WHERE a = ? AND status = 'friend'", me.id).toArray()) {
      const p = this.playerById(row.b);
      if (!p) continue;
      let snapObj = null;
      if (p.snapshot_json) {
        try { snapObj = publicSnapshot(JSON.parse(p.snapshot_json)); } catch { snapObj = null; }
      }
      friends.push({
        id: p.id, nick: p.nick || "", catName: p.cat_name || "",
        status: "friend", seenMs: p.seen_ms || 0, snapshot: snapObj
      });
    }

    const pending = [];
    for (const row of this.sql.exec("SELECT a, created_ms FROM friends WHERE b = ? AND status = 'pending'", me.id).toArray()) {
      const p = this.playerById(row.a);
      if (p) pending.push({ id: p.id, nick: p.nick || "", createdMs: row.created_ms });
    }

    const inbox = [];
    for (const row of this.sql.exec(
      "SELECT * FROM inbox WHERE to_id = ? AND delivered_ms IS NULL ORDER BY seq ASC LIMIT 200", me.id
    ).toArray()) {
      let payload = {};
      try { payload = JSON.parse(row.payload_json || "{}"); } catch { payload = {}; }
      let fromName = "";
      if (row.from_id) {
        const p = this.playerById(row.from_id);
        if (p) fromName = p.nick || p.cat_name || "";
      }
      inbox.push({
        id: row.id, kind: row.kind, fromId: row.from_id || "",
        fromName, payload, createdMs: row.created_ms, cursor: row.seq
      });
    }

    const commands = [];
    for (const row of this.sql.exec(
      "SELECT * FROM commands WHERE to_id = ? AND (consumed_ms IS NULL OR consumed_ms = 0) ORDER BY seq ASC LIMIT 20",
      me.id
    ).toArray()) {
      let payload = {};
      try { payload = JSON.parse(row.payload_json || "{}"); } catch { payload = {}; }
      commands.push({
        id: row.id,
        kind: payload.kind || "force",
        rarity: payload.rarity || "purple",
        left: Number(payload.left) || 1
      });
    }

    return {
      ok: true, friends, pending, inbox, commands,
      cursor: Number(body.cursor) || 0, serverMs: nowMs()
    };
  }

  friendRequest(body, me) {
    const toId = normalizeId(body.toId);
    if (!toId || toId === me.id) return { error: "self" };
    const target = this.playerById(toId);
    if (!target) return { error: "no-player" };

    const mine = this.one("SELECT * FROM friends WHERE a = ? AND b = ?", me.id, toId);
    if (mine && mine.status === "friend") return { ok: true, accepted: true };

    const theirs = this.one("SELECT * FROM friends WHERE a = ? AND b = ?", toId, me.id);
    if (theirs && theirs.status === "pending") {
      this.sql.exec("UPDATE friends SET status = 'friend' WHERE a = ? AND b = ?", toId, me.id);
      this.sql.exec("INSERT OR REPLACE INTO friends (a, b, status, created_ms) VALUES (?,?,?,?)",
        me.id, toId, "friend", nowMs());
      return { ok: true, accepted: true };
    }

    this.sql.exec("INSERT OR IGNORE INTO friends (a, b, status, created_ms) VALUES (?,?,?,?)",
      me.id, toId, "pending", nowMs());
    return { ok: true, accepted: false };
  }

  friendAccept(body, me) {
    const fromId = normalizeId(body.fromId);
    if (!this.playerById(fromId)) return { error: "no-player" };
    this.sql.exec("UPDATE friends SET status = 'friend' WHERE a = ? AND b = ?", fromId, me.id);
    this.sql.exec("INSERT OR REPLACE INTO friends (a, b, status, created_ms) VALUES (?,?,?,?)",
      me.id, fromId, "friend", nowMs());
    return { ok: true };
  }

  friendList(me) {
    const out = [];
    for (const row of this.sql.exec("SELECT b, status FROM friends WHERE a = ?", me.id).toArray()) {
      const p = this.playerById(row.b);
      if (!p) continue;
      out.push({
        id: p.id, nick: p.nick || "", catName: p.cat_name || "",
        status: row.status, seenMs: p.seen_ms || 0
      });
    }
    return { friends: out };
  }

  room(body, me) {
    let ids = Array.isArray(body.ids) ? body.ids : [];
    ids = ids.map(normalizeId).filter(Boolean);
    if (!ids.includes(me.id)) ids.unshift(me.id);
    ids = ids.slice(0, 4);

    const players = [];
    for (const id of ids) {
      const p = this.playerById(id);
      if (!p) continue;
      let snapObj = null;
      if (p.snapshot_json) {
        try { snapObj = publicSnapshot(JSON.parse(p.snapshot_json)); } catch { snapObj = null; }
      }
      players.push({
        id: p.id, nick: p.nick || "", catName: p.cat_name || "",
        seenMs: p.seen_ms || 0, snapshot: snapObj
      });
    }
    return { players, serverMs: nowMs() };
  }

  visit(body, me) {
    const toId = normalizeId(body.toId);
    if (!this.playerById(toId)) return { error: "no-player" };
    if (!this.isFriend(me.id, toId)) return { error: "not-friend" };

    const action = String(body.action || "pet");
    const dateKey = String(body.dailyDate || "").slice(0, 10) || "unknown";

    if (action !== "note") {
      const q = this.quota(me.id, dateKey);
      if (Number(q.visits) >= CAPS.visit) return { error: "quota" };
      this.sql.exec("UPDATE quota SET visits = visits + 1 WHERE player_id = ? AND date_key = ?", me.id, dateKey);
    }

    this.pushInbox(toId, me.id, "visit", {
      action,
      effects: body.effects && typeof body.effects === "object" ? body.effects : {},
      text: cleanText(body.text, 40)
    });
    return { ok: true };
  }

  gift(body, me) {
    const toId = normalizeId(body.toId);
    const uid = String(body.uid || "");
    const prizeId = String(body.prizeId || "");
    if (!this.playerById(toId) || !this.isFriend(me.id, toId)) return { error: "not-friend" };
    if (!uid || !PRIZE_MAP[prizeId]) return { error: "bad-item" };
    if (this.one("SELECT 1 AS x FROM transferred WHERE uid = ?", uid)) return { error: "already-transferred" };

    const dateKey = String(body.dailyDate || "").slice(0, 10) || "unknown";
    const q = this.quota(me.id, dateKey);
    if (Number(q.gifts) >= CAPS.gift) return { error: "quota" };

    this.sql.exec("INSERT INTO transferred (uid, prize_id, from_id, to_id, created_ms) VALUES (?,?,?,?,?)",
      uid, prizeId, me.id, toId, nowMs());
    this.sql.exec("UPDATE quota SET gifts = gifts + 1 WHERE player_id = ? AND date_key = ?", me.id, dateKey);
    this.pushInbox(toId, me.id, "gift", { uid, prizeId });
    return { ok: true };
  }

  mailSend(body, me) {
    const toId = normalizeId(body.toId);
    if (!this.playerById(toId) || !this.isFriend(me.id, toId)) return { error: "not-friend" };

    let attach = null;
    if (body.attach && body.attach.prizeId) {
      const uid = String(body.attach.uid || "");
      const prizeId = String(body.attach.prizeId || "");
      if (!uid || !PRIZE_MAP[prizeId]) return { error: "bad-item" };
      if (this.one("SELECT 1 AS x FROM transferred WHERE uid = ?", uid)) return { error: "already-transferred" };

      const dateKey = String(body.dailyDate || "").slice(0, 10) || "unknown";
      const q = this.quota(me.id, dateKey);
      if (Number(q.mail_attachments) >= CAPS.mail) return { error: "quota" };

      this.sql.exec("INSERT INTO transferred (uid, prize_id, from_id, to_id, created_ms) VALUES (?,?,?,?,?)",
        uid, prizeId, me.id, toId, nowMs());
      this.sql.exec("UPDATE quota SET mail_attachments = mail_attachments + 1 WHERE player_id = ? AND date_key = ?",
        me.id, dateKey);
      attach = { uid, prizeId };
    }

    this.pushInbox(toId, me.id, "mail", {
      text: cleanText(body.text, 200),
      attachPrizeId: attach ? attach.prizeId : "",
      attachUid: attach ? attach.uid : ""
    });
    return { ok: true };
  }

  inboxAck(body, me) {
    const cursor = Number(body.cursor) || 0;
    this.sql.exec(
      "UPDATE inbox SET delivered_ms = ? WHERE to_id = ? AND delivered_ms IS NULL AND seq <= ?",
      nowMs(), me.id, cursor
    );
    return { ok: true };
  }

  /* ---------------- 房间聊天 ---------------- */

  pushChat(roomOwner, fromId, fromName, text, kind) {
    this.sql.exec(
      "INSERT INTO chat (room_owner, from_id, from_name, text, kind, created_ms) VALUES (?,?,?,?,?,?)",
      roomOwner, fromId || "", fromName || "", text || "", kind || "talk", nowMs()
    );
    // 一个房间最多留 200 条
    const row = this.one("SELECT COUNT(*) AS c FROM chat WHERE room_owner = ?", roomOwner);
    if (row && Number(row.c) > 200) {
      this.sql.exec(
        "DELETE FROM chat WHERE room_owner = ? AND seq <= (SELECT seq FROM chat WHERE room_owner = ? ORDER BY seq DESC LIMIT 1 OFFSET 199)",
        roomOwner, roomOwner
      );
    }
  }

  chatOf(roomOwner, limit) {
    const out = [];
    const rows = this.sql.exec(
      "SELECT * FROM chat WHERE room_owner = ? ORDER BY seq DESC LIMIT ?",
      roomOwner, Math.max(1, Math.min(50, limit || 15))
    ).toArray();
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      out.push({
        id: "c" + r.seq,
        kind: r.kind || "talk",
        fromId: r.from_id || "",
        name: r.from_name || "",
        text: r.text || "",
        timeMs: r.created_ms || 0
      });
    }
    return out;
  }
  /* ---------------- 房间（串门） ---------------- */

  roomEnter(body, me) {
    const ownerId = normalizeId(body.ownerId);
    if (!ownerId || ownerId === me.id) {
      this.sql.exec("UPDATE players SET room_owner = NULL, room_joined_ms = 0 WHERE id = ?", me.id);
      return { ok: true, ownerId: me.id };
    }
    const owner = this.playerById(ownerId);
    if (!owner) return { error: "no-player" };
    if (!this.isFriend(me.id, ownerId) && !body.viaSign) return { error: "not-friend" };

    const mine = this.one("SELECT room_owner FROM players WHERE id = ?", me.id);
    const already = mine && mine.room_owner === ownerId;

    if (!already) {
      const row = this.one(
        "SELECT COUNT(*) AS c FROM players WHERE room_owner = ? AND id != ? AND seen_ms > ?",
        ownerId, ownerId, nowMs() - 5 * 60 * 1000
      );
      if (row && Number(row.c) >= 4) return { error: "room-full" };
    }

    this.sql.exec("UPDATE players SET room_owner = ?, room_joined_ms = ? WHERE id = ?",
      ownerId, nowMs(), me.id);
    if (!already) {
      const who = me.nick || me.cat_name || "有人";
      this.pushChat(ownerId, me.id, who, who + " 来串门了", "join");
    }
    return { ok: true, ownerId: ownerId };
  }

  roomLeave(body, me) {
    const mine = this.one("SELECT room_owner FROM players WHERE id = ?", me.id);
    if (mine && mine.room_owner) {
      const who = me.nick || me.cat_name || "有人";
      this.pushChat(mine.room_owner, me.id, who, who + " 离开了", "leave");
    }
    this.sql.exec("UPDATE players SET room_owner = NULL, room_joined_ms = 0 WHERE id = ?", me.id);
    return { ok: true };
  }

  roomState(body, me) {
    const mine = this.one("SELECT room_owner FROM players WHERE id = ?", me.id);
    const ownerId = (mine && mine.room_owner) ? mine.room_owner : me.id;
    const owner = this.playerById(ownerId) || me;
    const isOwner = owner.id === me.id;

    let ownerSnap = null;
    if (owner.snapshot_json) {
      try { ownerSnap = publicSnapshot(JSON.parse(owner.snapshot_json)); } catch { ownerSnap = null; }
    }

    const visitors = [];
    const cutoff = nowMs() - 5 * 60 * 1000;
    for (const row of this.sql.exec(
      "SELECT id, nick, cat_name, room_joined_ms, snapshot_json FROM players WHERE room_owner = ? AND id != ? AND seen_ms > ? ORDER BY room_joined_ms ASC LIMIT 4",
      ownerId, ownerId, cutoff
    ).toArray()) {
      let snap = null;
      if (row.snapshot_json) {
        try { snap = publicSnapshot(JSON.parse(row.snapshot_json)); } catch { snap = null; }
      }
      visitors.push({
        id: row.id,
        nick: row.nick || "",
        catName: row.cat_name || "",
        joinedMs: row.room_joined_ms || 0,
        snapshot: snap
      });
    }

    // 主人自己是不是在别人家串门（他家的猫会显示成木牌）
    let outAt = null;
    if (owner.room_owner && owner.room_owner !== owner.id) {
      const outOwner = this.playerById(owner.room_owner);
      if (outOwner) {
        outAt = { id: outOwner.id, name: outOwner.cat_name || outOwner.nick || "它" };
      }
    }

    return {
      ok: true,
      owner: {
        id: owner.id,
        nick: owner.nick || "",
        catName: owner.cat_name || "",
        snapshot: ownerSnap,
        outAt: outAt
      },
      visitors: visitors,
      chat: this.chatOf(ownerId, Number(body.chatLimit) || 15),
      me: { id: me.id, isOwner: isOwner },
      serverMs: nowMs()
    };
  }

  // 在房间里说一句话
  roomChat(body, me) {
    const text = String(body.text || "").replace(/^\s+|\s+$/g, "").slice(0, 80);
    if (!text) return { error: "empty" };
    const mine = this.one("SELECT room_owner FROM players WHERE id = ?", me.id);
    const roomOwner = (mine && mine.room_owner) ? mine.room_owner : me.id;
    const who = me.nick || me.cat_name || "有人";
    this.pushChat(roomOwner, me.id, who, text, "talk");
    return { ok: true, chat: this.chatOf(roomOwner, 15) };
  }
  // 在别人家抽到的东西，塞进主人的仓库
  roomDrop(body, me) {
    const ownerId = normalizeId(body.ownerId);
    const prizeId = String(body.prizeId || "");
    if (!PRIZE_MAP[prizeId]) return { error: "bad-prize" };
    if (!ownerId || ownerId === me.id) return { error: "self" };
    const mine = this.one("SELECT room_owner FROM players WHERE id = ?", me.id);
    if (!mine || mine.room_owner !== ownerId) return { error: "not-in-room" };
    if (!this.playerById(ownerId)) return { error: "no-player" };
    this.pushInbox(ownerId, me.id, "item", {
      prizeId: prizeId,
      uid: newMsgId("v"),
      fromVisit: true
    });
    return { ok: true };
  }
  /* ---------------- 控制端 ---------------- */

  // 口令来源：环境变量 > 代码里的默认值。数据库里存的旧口令不再参与，
  // 避免「登录用新口令、校验用旧口令」导致 bad-sid。
  checkSid(sid) {
    const pw = String(this.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD);
    return String(sid || "") === pw;
  }

  adminLogin(body) {
    const submitted = String(body.password || "");
    const envPassword = String(this.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD);
    const stored = this.adminPassword();

    if (envPassword) {
      if (submitted !== envPassword) return { error: "bad-password" };
      return { ok: true, sid: envPassword };
    }

    if (!stored) {
      // 首次：Hub 创建 10 分钟内允许设置口令
      if (nowMs() - this.createdAt > 10 * 60 * 1000) {
        return {
          error: "no-password",
          hint: "首次设置窗口已过，请在 Cloudflare 控制台给 Worker 加 ADMIN_PASSWORD 环境变量"
        };
      }
      if (submitted.length < 4) return { error: "bad-password" };
      this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('admin_password', ?)", submitted);
      return { ok: true, sid: submitted, first: true };
    }

    if (submitted !== stored) return { error: "bad-password" };
    return { ok: true, sid: stored };
  }

  adminPlayers() {
    const players = [];
    // 不要过滤「还没数据」的玩家：刚注册、还没起名字的也会出现在列表里
    for (const row of this.sql.exec(
      "SELECT id, nick, cat_name, seen_ms, snapshot_ms, snapshot_json FROM players WHERE (merged_into IS NULL OR merged_into = '') ORDER BY seen_ms DESC LIMIT 100"
    ).toArray()) {
      players.push({
        id: row.id, nick: row.nick || "", catName: row.cat_name || "",
        seenMs: row.seen_ms || 0, hasSnapshot: !!row.snapshot_json
      });
    }
    return { players };
  }

  adminPlayer(body) {
    const p = this.playerById(normalizeId(body.id));
    if (!p) return { error: "no-player" };
    let snap = null;
    if (p.snapshot_json) {
      try { snap = JSON.parse(p.snapshot_json); } catch { snap = null; }
    }
    if (snap && Array.isArray(snap.items)) {
      snap.items = snap.items.map((it) => {
        const meta = PRIZE_MAP[it.prizeId] || {};
        return Object.assign({}, it, {
          name: meta.name || it.prizeId,
          rarity: meta.rarity || "",
          category: meta.category || ""
        });
      });
    }
    return {
      player: {
        id: p.id, nick: p.nick || "", catName: p.cat_name || "",
        seenMs: p.seen_ms || 0, snapshotMs: p.snapshot_ms || 0,
        lastError: p.last_error || "", lastErrorMs: p.last_error_ms || 0
      },
      snapshot: snap
    };
  }

  adminGrant(body) {
    const id = normalizeId(body.id);
    if (!this.playerById(id)) return { error: "no-player" };
    const kind = body.kind;
    const payload = body.payload && typeof body.payload === "object" ? body.payload : {};

    if (kind === "hearts") {
      const amount = Math.max(1, Math.min(99, Number(payload.amount) || 1));
      this.pushInbox(id, "", "hearts", { amount });
    } else if (kind === "stars") {
      const amount = Math.max(1, Math.min(999, Number(payload.amount) || 10));
      this.pushInbox(id, "", "stars", { amount });
    } else if (kind === "item") {
      const prizeId = String(payload.prizeId || "");
      if (!PRIZE_MAP[prizeId]) return { error: "bad-prize" };
      this.pushInbox(id, "", "item", { prizeId, uid: newMsgId("a") });
    } else if (kind === "event") {
      const ev = payload.event || {};
      const effects = ev.effects && typeof ev.effects === "object" ? ev.effects : {};
      const eventObj = {
        id: ev.id || newMsgId("ev"),
        kind: ev.kind === "bad" ? "bad" : "good",
        text: cleanText(ev.text, 120) || "她今天有点不一样。",
        effects,
        nightOk: true
      };
      // 事件也可以顺手给一件东西（只有正面的才会给）
      const itemRarity = String(ev.itemRarity || "");
      if (["white", "green", "blue", "purple"].includes(itemRarity)) {
        eventObj.item = { rarity: itemRarity };
      }
      this.pushInbox(id, "", "event", { event: eventObj });
    } else if (kind === "mail") {
      const attachPrizeId = String(payload.attachPrizeId || "");
      const ok = PRIZE_MAP[attachPrizeId];
      this.pushInbox(id, "", "mail", {
        text: cleanText(payload.text, 200),
        attachPrizeId: ok ? attachPrizeId : "",
        attachUid: ok ? newMsgId("m") : ""
      });
    } else if (kind === "command") {
      const cmd = payload.command || {};
      const rarity = RARITY_NAME[cmd.rarity] ? cmd.rarity : "purple";
      const left = Math.max(1, Math.min(200, Number(cmd.left) || 1));
      const kindName = cmd.kind === "delay" ? "delay" : "force";
      this.sql.exec(
        "INSERT INTO commands (id, to_id, kind, payload_json, created_ms) VALUES (?,?,?,?,?)",
        newMsgId("c"), id, kindName, JSON.stringify({ kind: kindName, rarity, left }), nowMs()
      );
    } else {
      return { error: "bad-kind" };
    }

    return { ok: true };
  }

  adminRebind(body) {
    const fromId = normalizeId(body.fromId);
    const toId = normalizeId(body.toId);
    if (!this.playerById(fromId) || !this.playerById(toId)) return { error: "no-player" };
    this.sql.exec("UPDATE OR IGNORE friends SET a = ? WHERE a = ?", toId, fromId);
    this.sql.exec("UPDATE OR IGNORE friends SET b = ? WHERE b = ?", toId, fromId);
    this.sql.exec("UPDATE inbox SET to_id = ? WHERE to_id = ?", toId, fromId);
    this.sql.exec("UPDATE commands SET to_id = ? WHERE to_id = ?", toId, fromId);
    this.sql.exec("UPDATE players SET merged_into = ? WHERE id = ?", toId, fromId);
    return { ok: true };
  }
}

/* ---------------------------------------------------------------- 入口 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const upgrade = (request.headers.get("Upgrade") || "").toLowerCase();

    if (url.pathname === "/ws" && upgrade === "websocket") {
      const room = cleanText(url.searchParams.get("room"), 32) || "lobby";
      return env.GAME_ROOM.getByName(room).fetch(request);
    }

    if (url.pathname.startsWith("/api/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "content-type, x-token",
            "access-control-allow-methods": "POST, GET, OPTIONS"
          }
        });
      }
      return env.HUB.get(env.HUB.idFromName("hub")).fetch(request);
    }

    if (url.pathname === "/admin" || url.pathname === "/admin/") {
      const target = new URL("/admin.html", url);
      return env.ASSETS.fetch(new Request(target, request));
    }

    if (url.pathname === "/health") {
      return json({ ok: true, service: "gift", time: nowMs() });
    }

    return env.ASSETS.fetch(request);
  }
};
