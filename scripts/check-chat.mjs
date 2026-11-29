import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = "http://127.0.0.1:8787";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function httpJson(url, body) {
  return new Promise((res, rej) => {
    const d = body === undefined ? null : JSON.stringify(body);
    const u = new URL(url);
    const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: d ? "POST" : "GET",
      headers: d ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(d) } : {} }, (s) => {
      let b = ""; s.setEncoding("utf8"); s.on("data", (x) => b += x);
      s.on("end", () => { try { res(JSON.parse(b)); } catch { res({ raw: b }); } });
    });
    r.on("error", rej); if (d) r.write(d); r.end();
  });
}
function getJson(u){return new Promise((res,rej)=>{http.get(u,r=>{let b="";r.setEncoding("utf8");r.on("data",d=>b+=d);r.on("end",()=>{try{res(JSON.parse(b))}catch(e){rej(e)}})}).on("error",rej)})}
async function openClient(port, name, attrs) {
  const profile = path.join(os.tmpdir(), "gift-ch-" + port + "-" + Date.now());
  const p = spawn(EDGE, ["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${port}`,`--user-data-dir=${profile}`,"--window-size=412,880","about:blank"], { stdio: "ignore" });
  let page=null;
  for (let i=0;i<80;i++){try{const l=await getJson(`http://127.0.0.1:${port}/json/list`);page=l.find(t=>t.type==="page");if(page)break}catch{}await sleep(250)}
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let seq=0; const pending=new Map(); const errs=[];
  ws.onmessage=(ev)=>{const m=JSON.parse(ev.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);return}if(m.method==="Runtime.exceptionThrown")errs.push((m.params.exceptionDetails.exception||{}).description||m.params.exceptionDetails.text)};
  const send=(method,params={})=>new Promise(res=>{const id=++seq;pending.set(id,res);ws.send(JSON.stringify({id,method,params}))});
  const ev=async(expr)=>{const r=await send("Runtime.evaluate",{expression:expr,returnByValue:true});if(r.result&&r.result.exceptionDetails)errs.push("EVAL: "+((r.result.exceptionDetails.exception||{}).description||r.result.exceptionDetails.text));return r.result&&r.result.result?r.result.result.value:undefined};
  const shot=async(n)=>{const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});fs.mkdirSync("D:\\gift-cloud-shots",{recursive:true});fs.writeFileSync("D:\\gift-cloud-shots\\"+n+".png",Buffer.from(r.result.data,"base64"))};
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Emulation.setDeviceMetricsOverride",{width:412,height:880,deviceScaleFactor:2,mobile:true});
  await send("Page.navigate",{url:BASE+"/?t="+Date.now()});
  await sleep(4200);
  await ev(`(function(){
    var s = JSON.parse(localStorage.getItem('gift.save.v2'));
    s.catName = ${JSON.stringify(name)};
    var a = ${JSON.stringify(attrs)};
    s.cat.fullness=a[0]; s.cat.clean=a[1]; s.cat.energy=a[2]; s.cat.mood=a[3];
    localStorage.setItem('gift.save.v2', JSON.stringify(s));
    location.reload();
  })()`);
  await sleep(3600);
  const st = await ev(`JSON.parse(localStorage.getItem('gift.save.v2'))`);
  return { id: st.net.playerId, token: st.net.token, ev, shot, errs, kill:()=>{try{p.kill()}catch{}} };
}
let pass=0, fail=0; const bad=[];
function ok(c,n){ if(c) pass++; else { fail++; bad.push(n); console.log("  FAIL "+n); } }

const A = await openClient(9468, "主人猫", [91,92,93,94]);
const B = await openClient(9469, "访客乙", [11,22,33,44]);
try {
  // 互为好友
  await httpJson(BASE + "/api/friend/request", { token: B.token, toId: A.id });
  await httpJson(BASE + "/api/friend/accept", { token: A.token, fromId: B.id });
  // B 进 A 家
  await httpJson(BASE + "/api/room/enter", { token: B.token, ownerId: A.id });

  // 主人 A 应在 1~2 秒内收到「来串门了」
  await sleep(2500);
  const aChat = await A.ev(`(function(){
    var dot = document.getElementById('chatDot');
    document.getElementById('btnChat').click();
    return {
      dotShown: dot ? dot.classList.contains('is-on') : null,
      rows: document.querySelectorAll('#chatBody .chat-row').length,
      texts: Array.prototype.map.call(document.querySelectorAll('#chatBody .what'), function(x){return x.textContent}),
      head: document.getElementById('chatHead').textContent
    };
  })()`);
  ok(aChat.rows >= 1, "主人聊天区收到消息（" + aChat.rows + " 条）");
  ok(aChat.texts.join('|').indexOf('来串门了') >= 0, "内容是「来串门了」（" + aChat.texts.join(' / ') + "）");
  await A.shot("chat-1-owner");

  // B 是被 API 直接放进房间的，客户端要等下一次轮询才感知
  await sleep(6000);
  const bAttrs1 = await B.ev(`Array.prototype.map.call(document.querySelectorAll('#attrs .attr-num'), function(x){return x.textContent})`);
  await sleep(2200);
  const bAttrs2 = await B.ev(`Array.prototype.map.call(document.querySelectorAll('#attrs .attr-num'), function(x){return x.textContent})`);
  ok(JSON.stringify(bAttrs1) === JSON.stringify(["91","92","93","94"]), "访客属性显示主人的（" + bAttrs1.join('/') + "）");
  ok(JSON.stringify(bAttrs1) === JSON.stringify(bAttrs2), "属性条不再乱跳（" + bAttrs2.join('/') + "）");

  // B 离开 → A 收到「离开了」
  await httpJson(BASE + "/api/room/leave", { token: B.token });
  await sleep(2500);
  const aChat2 = await A.ev(`(function(){
    var rows = document.querySelectorAll('#chatBody .chat-row');
    return { count: rows.length, texts: Array.prototype.map.call(document.querySelectorAll('#chatBody .what'), function(x){return x.textContent}) };
  })()`);
  ok(aChat2.texts.join('|').indexOf('离开了') >= 0, "主人收到「离开了」（" + aChat2.texts.join(' / ') + "）");
  await A.shot("chat-2-left");

  console.log(JSON.stringify({ aChat, bAttrs1, bAttrs2, aChat2, errA: A.errs, errB: B.errs }, null, 2));
} finally {
  A.kill(); B.kill();
  console.log("\n通过 " + pass + " 项，失败 " + fail + " 项");
  bad.forEach((x) => console.log("  - " + x));
  if (fail) process.exitCode = 1;
}
