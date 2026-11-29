const canvas = document.querySelector("#gameCanvas");
const context = canvas.getContext("2d");
const joinModal = document.querySelector("#joinModal");
const joinForm = document.querySelector("#joinForm");
const nameInput = document.querySelector("#nameInput");
const roomInput = document.querySelector("#roomInput");
const formError = document.querySelector("#formError");
const roomDisplay = document.querySelector("#roomDisplay");
const playerCount = document.querySelector("#playerCount");
const leaderboard = document.querySelector("#leaderboard");
const statusDot = document.querySelector("#statusDot");
const statusText = document.querySelector("#statusText");
const waitingHint = document.querySelector("#waitingHint");
const inviteButton = document.querySelector("#inviteButton");
const toast = document.querySelector("#toast");

const fallbackWorld = { width: 960, height: 540 };
const playerRadius = 18;
const playerSpeed = 250;

const state = {
  world: fallbackWorld,
  socket: null,
  selfId: null,
  room: "",
  name: "",
  joined: false,
  retryTimer: null,
  retryDelay: 700,
  local: { x: 480, y: 270 },
  remote: new Map(),
  players: [],
  stars: [],
  lastSendAt: 0,
  score: 0
};

const pressedKeys = new Set();
let lastFrame = performance.now();
let canvasMetrics = { width: 1, height: 1, scale: 1, offsetX: 0, offsetY: 0, dpr: 1 };
let toastTimer = null;

function randomRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let value = "";
  const random = crypto.getRandomValues(new Uint8Array(6));
  for (const number of random) {
    value += alphabet[number % alphabet.length];
  }
  return value;
}

function normalizeRoom(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 32)
    .toUpperCase();
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function setConnection(mode, text) {
  statusDot.classList.toggle("online", mode === "online");
  statusDot.classList.toggle("error", mode === "error");
  statusText.textContent = text;
}

function showToast(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add("visible");
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2200);
}

function updateRoomUrl(room) {
  const url = new URL(window.location.href);
  url.searchParams.set("room", room);
  window.history.replaceState(null, "", url);
}

function joinRoom(name, room) {
  state.name = name;
  state.room = room;
  state.joined = true;
  state.selfId = null;
  state.remote.clear();
  state.players = [];
  state.stars = [];
  state.score = 0;
  roomDisplay.value = room;
  joinModal.classList.add("hidden");
  updateRoomUrl(room);
  localStorage.setItem("star-room-name", name);
  connect();
}

function connect() {
  clearTimeout(state.retryTimer);
  if (!state.joined) {
    return;
  }

  if (state.socket) {
    state.socket.close();
  }

  setConnection("connecting", "连接中");
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const url = new URL(`${protocol}//${window.location.host}/ws`);
  url.searchParams.set("room", state.room);
  url.searchParams.set("name", state.name);

  const socket = new WebSocket(url);
  state.socket = socket;

  socket.addEventListener("open", () => {
    state.retryDelay = 700;
    setConnection("online", "已连接");
    socket.send(JSON.stringify({ type: "hello" }));
  });

  socket.addEventListener("message", (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }

    if (message.type === "welcome") {
      state.selfId = message.id;
      state.world = message.world || fallbackWorld;
      return;
    }

    if (message.type === "snapshot") {
      applySnapshot(message);
    }
  });

  socket.addEventListener("close", () => {
    if (state.socket !== socket) {
      return;
    }

    setConnection("error", "连接断开");
    scheduleReconnect();
  });

  socket.addEventListener("error", () => {
    socket.close();
  });
}

function scheduleReconnect() {
  clearTimeout(state.retryTimer);
  if (!state.joined) {
    return;
  }

  state.retryTimer = setTimeout(connect, state.retryDelay);
  state.retryDelay = Math.min(5000, Math.round(state.retryDelay * 1.7));
}

function applySnapshot(message) {
  state.players = Array.isArray(message.players) ? message.players : [];
  state.stars = Array.isArray(message.stars) ? message.stars : [];

  const seen = new Set();
  for (const player of state.players) {
    seen.add(player.id);

    if (player.id === state.selfId) {
      state.score = player.score;
      const distance = Math.hypot(state.local.x - player.x, state.local.y - player.y);
      if (distance > 72) {
        state.local.x = player.x;
        state.local.y = player.y;
      }
      continue;
    }

    const visual = state.remote.get(player.id) || {
      renderX: player.x,
      renderY: player.y
    };
    visual.targetX = player.x;
    visual.targetY = player.y;
    visual.player = player;
    state.remote.set(player.id, visual);
  }

  for (const id of state.remote.keys()) {
    if (!seen.has(id)) {
      state.remote.delete(id);
    }
  }

  renderLeaderboard();
}

function renderLeaderboard() {
  playerCount.textContent = `${state.players.length} 人在线`;
  waitingHint.classList.toggle("hidden", state.players.length > 1);
  leaderboard.replaceChildren();

  if (state.players.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-score";
    empty.textContent = "等待玩家加入";
    leaderboard.append(empty);
    return;
  }

  state.players.forEach((player, index) => {
    const item = document.createElement("li");
    item.style.setProperty("--player-color", player.color);

    const rank = document.createElement("span");
    rank.className = "rank";
    rank.textContent = String(index + 1).padStart(2, "0");

    const name = document.createElement("span");
    name.className = `name${player.id === state.selfId ? " self" : ""}`;
    name.textContent = player.name;

    const score = document.createElement("span");
    score.className = "score";
    score.textContent = String(player.score);

    item.append(rank, name, score);
    leaderboard.append(item);
  });
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));

  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  const scale = Math.min(width / state.world.width, height / state.world.height);
  canvasMetrics = {
    width,
    height,
    scale,
    offsetX: (width - state.world.width * scale) / 2,
    offsetY: (height - state.world.height * scale) / 2,
    dpr
  };
}

function drawArena(time) {
  resizeCanvas();
  const { width, height, dpr, scale, offsetX, offsetY } = canvasMetrics;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#0b100a";
  context.fillRect(0, 0, width, height);

  context.save();
  context.translate(offsetX, offsetY);
  context.scale(scale, scale);

  context.fillStyle = "#151d12";
  context.fillRect(0, 0, state.world.width, state.world.height);

  context.strokeStyle = "rgba(158, 178, 130, 0.09)";
  context.lineWidth = 1;
  for (let x = 0; x <= state.world.width; x += 40) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, state.world.height);
    context.stroke();
  }
  for (let y = 0; y <= state.world.height; y += 40) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(state.world.width, y);
    context.stroke();
  }

  for (const star of state.stars) {
    if (!star.active) {
      continue;
    }
    drawStar(star, time);
  }

  const allPlayers = [];
  if (state.selfId) {
    const self = state.players.find((player) => player.id === state.selfId);
    if (self) {
      allPlayers.push({
        ...self,
        x: state.local.x,
        y: state.local.y,
        isSelf: true
      });
    }
  }

  for (const visual of state.remote.values()) {
    if (!visual.player) {
      continue;
    }
    visual.renderX += (visual.targetX - visual.renderX) * 0.24;
    visual.renderY += (visual.targetY - visual.renderY) * 0.24;
    allPlayers.push({
      ...visual.player,
      x: visual.renderX,
      y: visual.renderY,
      isSelf: false
    });
  }

  for (const player of allPlayers) {
    drawPlayer(player);
  }

  context.restore();
}

function drawStar(star, time) {
  const pulse = 1 + Math.sin(time / 260 + star.id) * 0.1;
  context.save();
  context.translate(star.x, star.y);
  context.rotate(time / 1800 + star.id);
  context.scale(pulse, pulse);

  context.shadowColor = "rgba(242, 212, 92, 0.8)";
  context.shadowBlur = 18;
  context.fillStyle = "#f2d45c";
  context.beginPath();
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? 12 : 5;
    const angle = -Math.PI / 2 + (Math.PI * index) / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.closePath();
  context.fill();
  context.restore();
}

function drawPlayer(player) {
  context.save();
  context.translate(player.x, player.y);

  if (player.isSelf) {
    context.strokeStyle = "rgba(217, 241, 91, 0.75)";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, playerRadius + 7, 0, Math.PI * 2);
    context.stroke();
  }

  context.shadowColor = player.color;
  context.shadowBlur = 15;
  context.fillStyle = player.color;
  context.beginPath();
  context.arc(0, 0, playerRadius, 0, Math.PI * 2);
  context.fill();
  context.shadowBlur = 0;

  context.fillStyle = "#10150e";
  context.font = '700 12px "Microsoft YaHei", sans-serif';
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(player.score), 0, 1);

  context.fillStyle = "#f0f5e5";
  context.font = '600 13px "Microsoft YaHei", sans-serif';
  context.textBaseline = "top";
  context.fillText(player.name, 0, playerRadius + 10);
  context.restore();
}

function sendMove(force = false) {
  if (!state.socket || state.socket.readyState !== WebSocket.OPEN) {
    return;
  }

  const now = performance.now();
  if (!force && now - state.lastSendAt < 40) {
    return;
  }

  state.lastSendAt = now;
  state.socket.send(
    JSON.stringify({
      type: "move",
      x: Math.round(state.local.x * 10) / 10,
      y: Math.round(state.local.y * 10) / 10
    })
  );
}

function gameLoop(time) {
  const delta = Math.min(0.05, (time - lastFrame) / 1000);
  lastFrame = time;

  if (state.joined && state.selfId) {
    let horizontal = 0;
    let vertical = 0;

    if (pressedKeys.has("ArrowLeft") || pressedKeys.has("KeyA")) horizontal -= 1;
    if (pressedKeys.has("ArrowRight") || pressedKeys.has("KeyD")) horizontal += 1;
    if (pressedKeys.has("ArrowUp") || pressedKeys.has("KeyW")) vertical -= 1;
    if (pressedKeys.has("ArrowDown") || pressedKeys.has("KeyS")) vertical += 1;

    if (horizontal !== 0 || vertical !== 0) {
      const length = Math.hypot(horizontal, vertical);
      state.local.x = clamp(
        state.local.x + (horizontal / length) * playerSpeed * delta,
        playerRadius,
        state.world.width - playerRadius
      );
      state.local.y = clamp(
        state.local.y + (vertical / length) * playerSpeed * delta,
        playerRadius,
        state.world.height - playerRadius
      );
      sendMove();
    }
  }

  drawArena(time);
  requestAnimationFrame(gameLoop);
}

window.addEventListener("keydown", (event) => {
  if (joinModal.classList.contains("hidden")) {
    pressedKeys.add(event.code);
    if (event.code.startsWith("Arrow") || event.code === "Space") {
      event.preventDefault();
    }
  }
});

window.addEventListener("keyup", (event) => {
  pressedKeys.delete(event.code);
});

window.addEventListener("blur", () => {
  pressedKeys.clear();
});

for (const key of ["KeyW", "KeyA", "KeyS", "KeyD"]) {
  window.addEventListener("keydown", (event) => {
    if (event.code === key) {
      pressedKeys.add(`${event.code}`);
    }
  });
  window.addEventListener("keyup", (event) => {
    if (event.code === key) {
      pressedKeys.delete(`${event.code}`);
    }
  });
}

document.querySelectorAll(".dpad-button").forEach((button) => {
  const code = button.dataset.key;
  const start = (event) => {
    event.preventDefault();
    pressedKeys.add(code);
  };
  const stop = (event) => {
    event.preventDefault();
    pressedKeys.delete(code);
  };

  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("pointerleave", stop);
});

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameInput.value.trim().slice(0, 18);
  const room = normalizeRoom(roomInput.value);

  if (!name) {
    formError.textContent = "请输入名字";
    nameInput.focus();
    return;
  }
  if (!room) {
    formError.textContent = "请输入房间码";
    roomInput.focus();
    return;
  }

  formError.textContent = "";
  joinRoom(name, room);
});

inviteButton.addEventListener("click", async () => {
  const inviteUrl = new URL(window.location.href);
  inviteUrl.search = "";
  inviteUrl.searchParams.set("room", state.room);

  try {
    await navigator.clipboard.writeText(inviteUrl.toString());
    showToast("邀请链接已复制");
  } catch {
    showToast(`房间码：${state.room}`);
  }
});

const roomFromUrl = normalizeRoom(new URL(window.location.href).searchParams.get("room"));
const savedName = localStorage.getItem("star-room-name") || "";
nameInput.value = savedName;
roomInput.value = roomFromUrl || randomRoomCode();
roomDisplay.value = roomInput.value;

setConnection("idle", "未连接");
renderLeaderboard();
requestAnimationFrame(gameLoop);

if (savedName) {
  roomInput.focus();
  roomInput.select();
} else {
  nameInput.focus();
}
