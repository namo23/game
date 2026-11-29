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
async function openClient(port, name) {
  const profile = path.join(os.tmpdir(), "gift-bb-" + port + "-" + Date.now());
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
    localStorage.setItem('gift.save.v2', JSON.stringify(s));
    location.reload();
  })()`);
  await sleep(3600);
  const st = await ev(`JSON.parse(localStorage.getItem('gift.save.v2'))`);
  return { id: st.net.playerId, token: st.net.token, ev, shot, errs, kill:()=>{try{p.kill()}catch{}} };
}
let pass=0, fail=0; const bad=[];
function ok(c,n){ if(c) pass++; else { fail++; bad.push(n); console.log("  FAIL "+n); } }

const A = await openClient(9476, "主人猫");
const B = await openClient(9477, "访客乙");
try {
  await httpJson(BASE + "/api/friend/request", { token: B.token, toId: A.id });
  await httpJson(BASE + "/api/friend/accept", { token: A.token, fromId: B.id });
  await httpJson(BASE + "/api/room/enter", { token: B.token, ownerId: A.id });
  await sleep(2600);

  // A 发言 → A 自己冒气泡
  await A.ev(`(function(){
    document.getElementById('btnChat').click();
    document.getElementById('chatInput').value = '大家好呀';
    document.getElementById('chatSend').click();
  })()`);
  await sleep(900);
  const aBubble = await A.ev(`(function(){
    var b = document.querySelector('#bubbleSlot .bubble');
    return b ? b.textContent : '';
  })()`);
  ok(aBubble.indexOf('大家好呀') >= 0, "A 发言后自己看到气泡（" + aBubble + "）");
  await A.shot("bubble-1-self");

  // B 应该也冒气泡
  const bBubble = await (async () => {
    for (let i = 0; i < 20; i++) {
      const t = await B.ev(`(function(){ var b = document.querySelector('#bubbleSlot .bubble'); return b ? b.textContent : ''; })()`);
      if (t && t.indexOf('大家好呀') >= 0) return t;
      await sleep(300);
    }
    return '';
  })();
  ok(bBubble.indexOf('大家好呀') >= 0, "房间里其他人也冒气泡（" + bBubble + "）");
  await B.shot("bubble-2-other");

  // 气泡不能压住聊天按钮
  const overlap = await A.ev(`(function(){
    var b = document.querySelector('#bubbleSlot .bubble');
    var c = document.getElementById('btnChat');
    if (!b || !c) return { ok: false, reason: 'missing' };
    var rb = b.getBoundingClientRect(), rc = c.getBoundingClientRect();
    var hit = !(rb.right < rc.left || rb.left > rc.right || rb.bottom < rc.top || rb.top > rc.bottom);
    return { ok: true, hit, bubble: {x:Math.round(rb.x),y:Math.round(rb.y),w:Math.round(rb.width),h:Math.round(rb.height)}, chat: {x:Math.round(rc.x),y:Math.round(rc.y),w:Math.round(rc.width),h:Math.round(rc.height)} };
  })()`);
  ok(overlap.ok && overlap.hit === false, "气泡没压住聊天按钮（" + JSON.stringify(overlap) + "）");

  console.log(JSON.stringify({ aBubble, bBubble, overlap, errA: A.errs, errB: B.errs }, null, 2));
} finally {
  A.kill(); B.kill();
  console.log("\n通过 " + pass + " 项，失败 " + fail + " 项");
  bad.forEach((x) => console.log("  - " + x));
  if (fail) process.exitCode = 1;
}
