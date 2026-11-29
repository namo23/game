/* 好友 UI 全流程：A 发请求 → B 的设置页里出现「同意」→ B 点同意 → 双方成为好友。
 * 用法：先起 wrangler dev（8787），再 node scripts/check-friend-ui.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = "http://127.0.0.1:8787";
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

async function waitFor(fn, ms = 8000, step = 300) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await fn();
    if (v) return v;
    await sleep(step);
  }
  return null;
}

async function openClient(cdpPort, label) {
  const profile = path.join(os.tmpdir(), "gift-fr-" + label + "-" + Date.now());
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

  return { send, evaluate, shot, errors, kill: () => { try { p.kill(); } catch { /* ignore */ } } };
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

const A = await openClient(9452, "a");
const B = await openClient(9453, "b");

try {
  const sa = await getState(A);
  const sb = await getState(B);
  ok(!!(sa && sa.net.playerId), "A 注册成功");
  ok(!!(sb && sb.net.playerId), "B 注册成功");
  ok(sa.net.playerId !== sb.net.playerId, "两个 ID 不同");
  const idB = sb.net.playerId;
  const stripped = idB.replace("-", "");
  console.log("A=" + sa.net.playerId + "  B=" + idB + "（去横线=" + stripped + "）");

  // ---- A 发请求（用不带横线的写法，模拟客户端）----
  await A.evaluate(`(function(){
    document.getElementById('btnSettings').click();
    document.getElementById('btnAddFriend').click();
    document.getElementById('friendInput').value = ${JSON.stringify(stripped)};
    document.getElementById('toast').textContent = '';
    document.getElementById('friendOk').click();
  })()`);

  const aToast = await waitFor(async () => {
    const txt = await A.evaluate(`document.getElementById('toast').textContent`);
    return (txt && txt.length) ? txt : null;
  }, 6000);
  console.log("A 的提示：" + JSON.stringify(aToast));
  ok(!!aToast && aToast.indexOf("没找到") < 0 && aToast.indexOf("没发出去") < 0,
    "A 的请求发出去了（" + aToast + "）");

  // ---- B 同步，应该拿到 pending ----
  await B.evaluate(`document.getElementById('btnSync').click()`);
  const gotReq = await waitFor(async () => {
    const s = await getState(B);
    return (s && s.friendRequests && s.friendRequests.length) ? s : null;
  }, 9000);
  ok(!!gotReq, "B 的状态里存下了这条请求");

  // ---- B 打开设置，应该看到同意按钮 ----
  await B.evaluate(`document.getElementById('btnSettings').click()`);
  await sleep(700);
  const reqHtml = await B.evaluate(`document.getElementById('friendRequests').innerHTML`);
  ok(!!reqHtml && reqHtml.indexOf("data-accept") >= 0, "设置页里出现了「同意」按钮");
  await B.shot("friend-1-request");

  const clicked = await B.evaluate(`(function(){
    var b = document.querySelector('#friendRequests [data-accept]');
    if (!b) return false;
    b.click();
    return true;
  })()`);
  ok(clicked, "同意按钮点得动");

  const bFriends = await waitFor(async () => {
    const s = await getState(B);
    return (s && (s.friends || []).length) ? s : null;
  }, 9000);
  ok(!!bFriends, "B 那边立刻变成好友了");
  ok(!!bFriends && (bFriends.friendRequests || []).length === 0, "B 的待同意清空了");

  // ---- A 同步，应该看到 B ----
  await A.evaluate(`document.getElementById('btnSync').click()`);
  const aFriends = await waitFor(async () => {
    const s = await getState(A);
    const list = (s && s.friends) || [];
    return list.some((f) => f.id === idB && f.status === 'friend') ? s : null;
  }, 10000);
  ok(!!aFriends, "A 的好友列表里出现了 B（friend 状态）");

  // ---- 房间页应该两只猫 ----
  await A.evaluate(`document.querySelector('[data-view="room"]').click()`);
  await sleep(2600);
  const cells = await A.evaluate(`document.querySelectorAll('#roomGrid .room-cell').length`);
  ok(cells >= 2, "A 的房间页里至少有 2 个格子（实际 " + cells + "）");
  await A.shot("friend-2-room");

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
