/* 只验一件事：访客发言，气泡冒在访客那只猫旁边。
 * 用法：先起 wrangler dev，再 node scripts/check-guest-bubble.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = "http://127.0.0.1:8787";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function httpJson(url, body) {
  return new Promise((resolve, reject) => {
    const d = body === undefined ? null : JSON.stringify(body);
    const u = new URL(url);
    const r = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname,
      method: d ? "POST" : "GET",
      headers: d ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(d) } : {}
    }, (res) => {
      let b = "";
      res.setEncoding("utf8");
      res.on("data", (x) => { b += x; });
      res.on("end", () => { try { resolve(JSON.parse(b)); } catch { resolve({ raw: b }); } });
    });
    r.on("error", reject);
    if (d) r.write(d);
    r.end();
  });
}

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

async function client(port, name) {
  const profile = path.join(os.tmpdir(), "gb-" + port + "-" + Date.now());
  const p = spawn(EDGE, [
    "--headless=new", "--disable-gpu", "--no-first-run",
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    "--window-size=412,880", "about:blank"
  ], { stdio: "ignore" });

  let page = null;
  for (let i = 0; i < 80; i++) {
    try {
      const list = await getJson(`http://127.0.0.1:${port}/json/list`);
      page = list.find((t) => t.type === "page");
      if (page) break;
    } catch { /* 等 */ }
    await sleep(250);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 0;
  const pending = new Map();
  const errs = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") {
      errs.push(((m.params.exceptionDetails.exception || {}).description) || m.params.exceptionDetails.text);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      errs.push("EVAL " + (r.result.exceptionDetails.text || ""));
      return undefined;
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const shot = async (n) => {
    const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    fs.mkdirSync("D:\\gift-cloud-shots", { recursive: true });
    fs.writeFileSync("D:\\gift-cloud-shots\\" + n + ".png", Buffer.from(r.result.data, "base64"));
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 880, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: BASE + "/?t=" + Date.now() });
  await sleep(4200);
  await ev(`(function(){
    var s = JSON.parse(localStorage.getItem('gift.save.v2'));
    s.catName = ${JSON.stringify(name)};
    localStorage.setItem('gift.save.v2', JSON.stringify(s));
    location.reload();
  })()`);
  await sleep(3600);
  const st = await ev(`JSON.parse(localStorage.getItem('gift.save.v2'))`);
  return { id: st.net.playerId, token: st.net.token, ev, shot, errs, kill: () => { try { p.kill(); } catch { /* ignore */ } } };
}

const A = await client(9480, "主人猫");
const B = await client(9481, "访客乙");
try {
  await httpJson(BASE + "/api/friend/request", { token: B.token, toId: A.id });
  await httpJson(BASE + "/api/friend/accept", { token: A.token, fromId: B.id });
  await httpJson(BASE + "/api/room/enter", { token: B.token, ownerId: A.id });
  await sleep(3000);

  const before = await A.ev(`(function(){
    return {
      slots: document.querySelectorAll('#visitSlots .vs-item:not(.is-empty)').length,
      slot0name: (document.querySelector('#visitSlots .vs-item[data-slot="0"] .vs-name') || {}).textContent || ''
    };
  })()`);
  console.log("A 看到访客:", JSON.stringify(before));

  // B 发言（走服务端，排除客户端发送的干扰）
  const sent = await httpJson(BASE + "/api/room/chat", { token: B.token, text: "我也来了" });
  console.log("B 发送:", !!sent.ok);

  let found = null;
  for (let i = 0; i < 25; i++) {
    await sleep(400);
    const v = await A.ev(`(function(){
      var s = document.querySelector('#visitSlots .vs-item[data-slot="0"] .vs-bubble');
      return { text: s ? s.textContent : '', call: window.__lastBubble || null };
    })()`);
    if (v && v.text) { found = v; break; }
    if (i === 24) found = v;
  }
  console.log("A 那边的访客气泡:", JSON.stringify(found));
  console.log("bubbleFor 最后一次调用:", JSON.stringify(found && found.call));
  console.log("A 的错误:", JSON.stringify(A.errs));

  await A.shot("bubble-guest");

  console.log(found && found.text.indexOf("我也来了") >= 0 ? "结果: 通过" : "结果: 失败");
} finally {
  A.kill();
  B.kill();
}
