/* 控制端截图：登录 → 列表 → 点一个玩家 → 截图。只为看界面。
 * 用法：先起 wrangler dev（8787），再 node scripts/smoke-admin.mjs [口令]
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = "http://127.0.0.1:8787/admin";
const CDP = 9449;
const SHOTS = "D:\\gift-cloud-shots";
const PASSWORD = process.argv[2] || "test1234";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let b = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { b += d; });
      res.on("end", () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    }).on("error", reject);
  });
}

const profile = path.join(os.tmpdir(), "gift-admin-" + Date.now());
const edge = spawn(EDGE, [
  "--headless=new", "--disable-gpu", "--no-first-run",
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`,
  "--window-size=900,1100",
  "about:blank"
], { stdio: "ignore" });

try {
  let page = null;
  for (let i = 0; i < 80; i++) {
    try {
      const list = await getJson(`http://127.0.0.1:${CDP}/json/list`);
      page = list.find((t) => t.type === "page");
      if (page) break;
    } catch { /* 等 */ }
    await sleep(250);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") {
      errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const shot = async (name) => {
    const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    fs.mkdirSync(SHOTS, { recursive: true });
    fs.writeFileSync(path.join(SHOTS, name + ".png"), Buffer.from(r.result.data, "base64"));
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width: 900, height: 1200, deviceScaleFactor: 1.5, mobile: false });
  await send("Page.navigate", { url: BASE + "?t=" + Date.now() });
  await sleep(1500);

  await evaluate(`document.getElementById('pw').value = ${JSON.stringify(PASSWORD)}; login();`);
  await sleep(1600);
  await shot("admin-1-list");

  const hasPlayer = await evaluate(`(function(){
    var b = document.querySelector('#players button');
    if (!b) return false;
    b.click();
    return true;
  })()`);
  await sleep(1200);
  await shot("admin-2-detail");

  console.log(JSON.stringify({ jsErrors: errors, clickedPlayer: hasPlayer }, null, 2));
  ws.close();
} finally {
  try { edge.kill(); } catch { /* ignore */ }
}
