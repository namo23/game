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
async function openClient(port, label) {
  const profile = path.join(os.tmpdir(), "gift-hm-" + label + "-" + Date.now());
  const p = spawn(EDGE, ["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${port}`,`--user-data-dir=${profile}`,"--window-size=412,880","about:blank"], { stdio: "ignore" });
  let page=null;
  for (let i=0;i<80;i++){try{const l=await getJson(`http://127.0.0.1:${port}/json/list`);page=l.find(t=>t.type==="page");if(page)break}catch{}await sleep(250)}
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let seq=0; const pending=new Map(); const errs=[];
  ws.onmessage=(ev)=>{const m=JSON.parse(ev.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);return}if(m.method==="Runtime.exceptionThrown")errs.push((m.params.exceptionDetails.exception||{}).description||m.params.exceptionDetails.text)};
  const send=(method,params={})=>new Promise(res=>{const id=++seq;pending.set(id,res);ws.send(JSON.stringify({id,method,params}))});
  const ev=async(expr)=>{const r=await send("Runtime.evaluate",{expression:expr,returnByValue:true});if(r.result&&r.result.exceptionDetails)errs.push("EVAL: "+((r.result.exceptionDetails.exception||{}).description||r.result.exceptionDetails.text));return r.result&&r.result.result?r.result.result.value:undefined};
  const shot=async(name)=>{const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});fs.mkdirSync("D:\\gift-cloud-shots",{recursive:true});fs.writeFileSync("D:\\gift-cloud-shots\\"+name+".png",Buffer.from(r.result.data,"base64"))};
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Emulation.setDeviceMetricsOverride",{width:412,height:880,deviceScaleFactor:2,mobile:true});
  await send("Page.navigate",{url:BASE+"/?t="+Date.now()});
  await sleep(4200);
  return {ev, shot, errs, kill:()=>{try{p.kill()}catch{}}};
}
let pass=0, fail=0; const bad=[];
function ok(c,n){ if(c) pass++; else { fail++; bad.push(n); console.log("  FAIL "+n); } }

const A = await openClient(9463, "a");
const B = await openClient(9464, "b");
const C = await openClient(9465, "c");
try {
  const sa = await A.ev(`JSON.parse(localStorage.getItem('gift.save.v2'))`);
  const sb = await B.ev(`JSON.parse(localStorage.getItem('gift.save.v2'))`);
  const sc = await C.ev(`JSON.parse(localStorage.getItem('gift.save.v2'))`);
  ok(!!sa.net.playerId && !!sb.net.playerId && !!sc.net.playerId, "三台客户端都注册了");

  async function seed(client, name, attrs) {
    await client.ev(`(function(){
      var s = JSON.parse(localStorage.getItem('gift.save.v2'));
      s.catName = ${JSON.stringify("__NAME__")};
      var a = ${JSON.stringify(attrs)};
      s.cat.fullness = a[0]; s.cat.clean = a[1]; s.cat.energy = a[2]; s.cat.mood = a[3];
      localStorage.setItem('gift.save.v2', JSON.stringify(s));
      location.reload();
      return true;
    })()`.replace("__NAME__", name));
    await sleep(3600);
  }
  await seed(A, "主人猫", [91, 92, 93, 94]);
  await seed(B, "访客乙", [11, 22, 33, 44]);
  await seed(C, "访客丙", [55, 66, 77, 88]);
  // 互加好友：B、C 加 A
  for (const other of [sb, sc]) {
    await httpJson(BASE + "/api/friend/request", { token: other.net.token, toId: sa.net.playerId });
    await httpJson(BASE + "/api/friend/accept", { token: sa.net.token, fromId: other.net.playerId });
  }
  // B、C 进 A 的家
  await httpJson(BASE + "/api/room/enter", { token: sb.net.token, ownerId: sa.net.playerId });
  await httpJson(BASE + "/api/room/enter", { token: sc.net.token, ownerId: sa.net.playerId });

  // A 应该在自己小屋看到两个访客
  await sleep(6500);
  const aSeen = await A.ev(`(function(){
    var slots = document.querySelectorAll('#visitSlots .vs-item:not(.is-empty)');
    return { count: slots.length, names: Array.prototype.map.call(slots, function(s){ return (s.querySelector('.vs-name')||{}).textContent; }) };
  })()`);
  ok(aSeen.count === 2, "主人 A 在自己小屋看见 2 个访客（" + aSeen.count + "）");
  await A.shot("home-1-owner-sees-visitors");

  // B 应该仍在自己的小屋界面（有底部导航），但属性是 A 的、猫名是 A 的
  const bView = await B.ev(`(function(){
    var tabbar = document.getElementById('tabbar');
    var attrs = document.querySelectorAll('#attrs .attr-num');
    return {
      tabbarVisible: tabbar ? getComputedStyle(tabbar).display !== 'none' : false,
      attrs: Array.prototype.map.call(attrs, function(x){ return x.textContent; }),
      visitingTag: (document.getElementById('visitingTag')||{}).textContent || '',
      doorOpen: document.getElementById('btnDoor').classList.contains('is-open')
    };
  })()`);
  ok(bView.tabbarVisible, "访客 B 的底部导航还在");
  ok(bView.doorOpen, "访客 B 的门变成打开状态");
  ok(bView.visitingTag.indexOf("主人猫") >= 0, "访客 B 看到「在 主人猫 家」（" + bView.visitingTag + "）");
  ok(JSON.stringify(bView.attrs) === JSON.stringify(["91","92","93","94"]),
    "访客 B 的属性条显示的是主人的（" + bView.attrs.join("/") + "）");
  await B.shot("home-2-visitor-view");

  // 点中间的猫 → 弹互动面板
  const tap = await B.ev(`(function(){
    document.getElementById('catWrap').click();
    return document.getElementById('visitOverlay').classList.contains('is-open');
  })()`);
  ok(tap, "访客点猫弹出了互动面板");
  await B.shot("home-3-visit-panel");

  console.log(JSON.stringify({ ownerSees: aSeen, visitorView: bView, aErr: A.errs, bErr: B.errs }, null, 2));
} finally {
  A.kill(); B.kill(); C.kill();
  console.log("\n通过 " + pass + " 项，失败 " + fail + " 项");
  bad.forEach((x) => console.log("  - " + x));
  if (fail) process.exitCode = 1;
}
