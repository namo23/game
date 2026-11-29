/* 留字条全流程：好友 → 房间 → 点对方的猫 → 留张字条 → 输入 → 发送 → 对方收到。
 * 用法：先起 wrangler dev（8787），再 node scripts/check-note.mjs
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
    const data = body === undefined ? null : JSON.stringify(body);
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname,
      method: data ? "POST" : "GET",
      headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}
    }, (res) => {
      let b = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { b += d; });
      res.on("end", () => { try { resolve(JSON.parse(b)); } catch { resolve({ raw: b }); } });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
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

async function waitFor(fn, ms = 9000, step = 300) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await fn();
    if (v) return v;
    await sleep(step);
  }
  return null;
}

async function openClient(cdpPort, label) {
  const profile = path.join(os.tmpdir(), "gift-note-" + label + "-" + Date.now());
  const p = spawn(EDGE, [
    "--headless=new", "--disable-gpu", "--no-first-run",
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profile}`,
    "--window-size=412,880",
    "about:blank"
  ], { stdio: "ignore" });

  let page = null;
  for (let i = 0; i < 80; i++) {
    try {
      const list = await getJson(`http://127.0.0.1:${cdpPort}/json/list`);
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
  const shot = async (name) => {
    const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    fs.mkdirSync("D:\\gift-cloud-shots", { recursive: true });
    fs.writeFileSync("D:\\gift-cloud-shots\\" + name + ".png", Buffer.from(r.result.data, "base64"));
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 880, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: BASE + "/?t=" + Date.now() });
  await sleep(4200);

  return { evaluate, shot, errors, kill: () => { try { p.kill(); } catch { /* ignore */ } } };
}

function getState(c) {
  return c.evaluate(`(function(){try{return JSON.parse(localStorage.getItem('gift.save.v2'))}catch(e){return null}})()`);
}

let pass = 0, fail = 0;
const failures = [];
function ok(cond, name) {
  if (cond) pass++;
  else { fail++; failures.push(name); console.log("  FAIL  " + name); }
}

const A = await openClient(9458, "a");
const B = await openClient(9459, "b");

try {
  const sa = await getState(A);
  const sb = await getState(B);
  ok(!!(sa && sa.net.playerId), "A 注册成功");
  ok(!!(sb && sb.net.playerId), "B 注册成功");

  // 后端直接建好友（好友流程另外有测试覆盖）
  await httpJson(BASE + "/api/friend/request", { token: sa.net.token, toId: sb.net.playerId });
  await httpJson(BASE + "/api/friend/accept", { token: sb.net.token, fromId: sa.net.playerId });

  // 两边同步一次：B 上传快照，A 拿到好友
  await B.evaluate(`document.getElementById('btnSync').click()`);
  await sleep(1500);
  await A.evaluate(`document.getElementById('btnSync').click()`);
  await sleep(1500);

  // A 进房间，点 B 的猫
  await A.evaluate(`document.querySelector('[data-view="room"]').click()`);
  await sleep(3000);
  const cells = await A.evaluate(`document.querySelectorAll('#roomGrid .room-cell').length`);
  ok(cells >= 2, "房间里有两只猫（" + cells + " 格）");

  const opened = await A.evaluate(`(function(){
    var cells2 = document.querySelectorAll('#roomGrid .room-cell');
    for (var i = 0; i < cells2.length; i++) {
      if (!cells2[i].classList.contains('is-me') && !cells2[i].classList.contains('is-empty')) {
        cells2[i].click();
        return document.getElementById('visitOverlay').classList.contains('is-open');
      }
    }
    return false;
  })()`);
  ok(opened, "点对方的猫弹出了串门面板");

  // 点「留张字条」
  const noteOpened = await A.evaluate(`(function(){
    var b = document.querySelector('#visitGrid [data-act="note"]');
    if (!b) return false;
    b.click();
    return document.getElementById('noteOverlay').classList.contains('is-open');
  })()`);
  ok(noteOpened, "点「留张字条」弹出了输入框");
  await A.shot("note-1-input");

  // 输入并发送
  const typed = await A.evaluate(`(function(){
    var t = document.getElementById('noteInput');
    t.value = '今天也想你';
    t.dispatchEvent(new Event('input'));
    return { count: document.getElementById('noteCount').textContent };
  })()`);
  ok(typed.count === "5", "字数统计跟着走（" + typed.count + "）");

  await A.evaluate(`document.getElementById('noteOk').click()`);
  const sent = await waitFor(async () => {
    const open = await A.evaluate(`document.getElementById('noteOverlay').classList.contains('is-open')`);
    return open === false ? true : null;
  }, 6000);
  ok(!!sent, "发送后输入框关掉了");
  await sleep(800);

  // B 同步，看消息
  await B.evaluate(`document.getElementById('btnSync').click()`);
  const got = await waitFor(async () => {
    const s = await getState(B);
    return (s && (s.messages || []).some((m) => m.kind === "visit" && m.text.indexOf("今天也想你") >= 0)) ? s : null;
  }, 10000);
  ok(!!got, "B 收到了这张字条");

  const msg = got ? got.messages.find((m) => m.text.indexOf("今天也想你") >= 0) : null;
  console.log("B 收到的消息：" + (msg ? msg.text : "(没有)"));
  ok(!!msg && msg.text.indexOf("字条") >= 0, "消息里写的是「字条」");
  ok(msg && msg.fromName === "Mn", "署名是 Mn（实际 " + (msg && msg.fromName) + "）");

  await B.evaluate(`document.querySelector('[data-view="mail"]').click()`);
  await sleep(700);
  await B.shot("note-2-received");

  ok(A.errors.length === 0, "A 没有 JS 报错 " + A.errors.join(" | "));
  ok(B.errors.length === 0, "B 没有 JS 报错 " + B.errors.join(" | "));
} finally {
  A.kill();
  B.kill();
  console.log("\n----------------------------------------");
  console.log(`通过 ${pass} 项，失败 ${fail} 项`);
  if (fail) {
    failures.forEach((f) => console.log("  - " + f));
    process.exitCode = 1;
  }
}
