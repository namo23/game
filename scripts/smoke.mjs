const baseUrl = process.argv[2] || "http://127.0.0.1:8787";
const expectedPlayers = 6;
const room = `SMOKE-${Date.now().toString(36).toUpperCase()}`;
const endpoint = new URL("/ws", baseUrl);
endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
endpoint.searchParams.set("room", room);

const sockets = [];
let settled = false;

function cleanup() {
  for (const socket of sockets) {
    socket.close();
  }
}

function finish(error) {
  if (settled) {
    return;
  }
  settled = true;
  cleanup();
  if (error) {
    console.error(`FAIL: ${error.message}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: ${expectedPlayers} players joined room ${room}`);
  }
  setTimeout(() => process.exit(process.exitCode || 0), 100);
}

const timeout = setTimeout(() => finish(new Error("Timed out waiting for six players")), 15000);
timeout.unref();

for (let index = 1; index <= expectedPlayers; index += 1) {
  const socketUrl = new URL(endpoint);
  socketUrl.searchParams.set("name", `smoke-${index}`);
  const socket = new WebSocket(socketUrl);
  sockets.push(socket);

  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({ type: "hello" }));
  });

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "snapshot" && message.players?.length === expectedPlayers) {
      clearTimeout(timeout);
      finish();
    }
  });

  socket.addEventListener("error", () => {
    finish(new Error("WebSocket connection failed"));
  });
}
