/* 本地 Worker 的界面冒烟：打开页面、等自动注册、看有没有 JS 错误、截图。
 * 用法：先起 wrangler dev（8787），再 node scripts/smoke-ui.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = "http://127.0.0.1:8787/";
const CDP = 9448;
const SHOTS = "D:\\gift-cloud-shots";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let b = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { b += d; });
      res.on("end", () => {
        try { resolve(JSON.parse(b)); } catch (e) { reject(e); }
      });
    }).on("error", reject);
  });
}

const profile = path.join(os.tmpdir(), "gift-worker-ui-" + Date.now());
const edge = spawn(EDGE, [
  "--headless=new", "--disable-gpu", "--no-first-run",
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`,
  "--window-size=412,880",
  "about:blank"
], { stdio: "ignore" });

let browser = null;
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
  if (!page) throw new Error("浏览器没起来");

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      errors.push((d.exception && d.exception.description) || d.text);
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
      errors.push("EVAL " + JSON.stringify(r.result.exceptionDetails.text || ""));
      return undefined;
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 880, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: BASE + "?t=" + Date.now() });
  await sleep(3500);   // 页面启动 + 1.2s 后自动同步

  const state = await evaluate(`(function(){try{return JSON.parse(localStorage.getItem('gift.save.v2'))}catch(e){return null}})()`);
  const html = await evaluate("document.body.innerText");

  const shot = await send("Page.captureScreenshot", { format: "png" });
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, "worker-home.png"), Buffer.from(shot.result.data, "base64"));

  console.log(JSON.stringify({
    jsErrors: errors,
    registered: !!(state && state.net && state.net.playerId),
    playerId: state && state.net ? state.net.playerId : null,
    serverUrl: state && state.net ? state.net.serverUrl : null,
    netBadge: /已连接|离线/.test(html || "") ? (html.match(/已连接|离线/) || [])[0] : null,
    tabs: (html || "").includes("小屋") && (html || "").includes("房间") && (html || "").includes("信箱")
  }, null, 2));
  ws.close();
} finally {
  try { edge.kill(); } catch { /* ignore */ }
}
