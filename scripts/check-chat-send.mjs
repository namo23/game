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
  const profile = path.join(os.tmpdir(), "gift-cs-" + port + "-" + Date.now());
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

const A = await openClient(9470, "主人猫", [91,92,93,94]);
const B = await openClient(9471, "访客乙", [11,22,33,44]);
try {
  await httpJson(BASE + "/api/friend/request", { token: B.token, toId: A.id });
  await httpJson(BASE + "/api/friend/accept", { token: A.token, fromId: B.id });

  // 初始：木牌应该是隐藏的
  const signHidden = await A.ev(`document.getElementById('catSign').classList.contains('is-hidden')`);
  ok(signHidden === true, "刚打开时木牌是隐藏的");

  // 聊天按钮位置：不能压住属性条
  const pos = await A.ev(`(function(){
    var b = document.getElementById('btnChat').getBoundingClientRect();
    var t = document.querySelector('#attrs .attr').getBoundingClientRect();
    return { chatBottom: Math.round(b.bottom), attrTop: Math.round(t.top), overlap: b.bottom > t.top };
  })()`);
  ok(pos.overlap === false, "聊天按钮不遮挡属性条（按钮底 " + pos.chatBottom + " vs 属性条顶 " + pos.attrTop + "）");

  // B 进 A 家
  await httpJson(BASE + "/api/room/enter", { token: B.token, ownerId: A.id });
  await sleep(2600);

  // A 打开聊天，应该看到 join 消息，并且能发
  const aChat = await A.ev(`(function(){
    document.getElementById('btnChat').click();
    var rows = document.querySelectorAll('#chatBody .chat-row').length;
    var texts = Array.prototype.map.call(document.querySelectorAll('#chatBody .what'), function(x){return x.textContent});
    return { opened: document.getElementById('chatOverlay').classList.contains('is-open'), rows, texts };
  })()`);
  ok(aChat.opened, "聊天面板打开");
  ok(aChat.texts.join('|').indexOf('来串门了') >= 0, "看到「来串门了」（" + aChat.texts.join('/') + "）");

  const sent = await A.ev(`(function(){
    document.getElementById('chatInput').value = '欢迎来我家';
    document.getElementById('toast').textContent = '';
    document.getElementById('chatSend').click();
    return { toast: document.getElementById('toast').textContent };
  })()`);
  await sleep(1500);
  const after = await A.ev(`(function(){
    return {
      toast: document.getElementById('toast').textContent,
      texts: Array.prototype.map.call(document.querySelectorAll('#chatBody .what'), function(x){return x.textContent}),
      input: document.getElementById('chatInput').value
    };
  })()`);
  ok(after.texts.join('|').indexOf('欢迎来我家') >= 0, "自己发的消息出现在聊天区（" + after.texts.join('/') + "）");
  ok(after.input === '', "发送后输入框清空");
  await A.shot("chat-3-send");

  // B 那边（房间里的另一个人）也应该能看到
  await httpJson(BASE + "/api/room/enter", { token: B.token, ownerId: A.id });  // 确保在房间里
  await sleep(2200);
  const bChat = await B.ev(`(function(){
    document.getElementById('btnChat').click();
    return Array.prototype.map.call(document.querySelectorAll('#chatBody .what'), function(x){return x.textContent});
  })()`);
  ok(bChat.join('|').indexOf('欢迎来我家') >= 0, "房间里其他人也看到这条（" + bChat.join('/') + "）");

  console.log(JSON.stringify({ signHidden, pos, aChat, after, bChat, errA: A.errs, errB: B.errs }, null, 2));
} finally {
  A.kill(); B.kill();
  console.log("\n通过 " + pass + " 项，失败 " + fail + " 项");
  bad.forEach((x) => console.log("  - " + x));
  if (fail) process.exitCode = 1;
}
