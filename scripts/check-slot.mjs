/* 验证 ?slot=2 用的是另一份存档（同一个浏览器里模拟两个玩家）。
 * 用法：先起 wrangler dev（8787），再 node scripts/check-slot.mjs
 */
import { spawn } from "node:child_process";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP = 9450;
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

const profile = path.join(os.tmpdir(), "gift-slot-" + Date.now());
const edge = spawn(EDGE, [
  "--headless=new", "--disable-gpu", "--no-first-run",
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`,
  "--window-size=412,880",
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
      errors.push(((m.params.exceptionDetails.exception || {}).description) || m.params.exceptionDetails.text);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      errors.push("EVAL " + (r.result.exceptionDetails.text || ""));
      return undefined;
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });

  const BASE = "http://127.0.0.1:8787";

  // 1) 默认入口
  await send("Page.navigate", { url: BASE + "/?t=" + Date.now() });
  await sleep(3500);
  const first = await evaluate(`(function(){
    var out = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      var v = null;
      try { v = JSON.parse(localStorage.getItem(k)); } catch (e) {}
      out[k] = v && v.net ? v.net.playerId : null;
    }
    return out;
  })()`);

  // 2) ?slot=2
  await send("Page.navigate", { url: BASE + "/?slot=2&t=" + Date.now() });
  await sleep(3500);
  const second = await evaluate(`(function(){
    var out = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      var v = null;
      try { v = JSON.parse(localStorage.getItem(k)); } catch (e) {}
      out[k] = v && v.net ? v.net.playerId : null;
    }
    return out;
  })()`);

  console.log(JSON.stringify({ firstVisit: first, slotTwo: second, jsErrors: errors }, null, 2));
  ws.close();
} finally {
  try { edge.kill(); } catch { /* ignore */ }
}
