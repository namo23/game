import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP = 9460, sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJson(u){return new Promise((res,rej)=>{http.get(u,r=>{let b="";r.setEncoding("utf8");r.on("data",d=>b+=d);r.on("end",()=>{try{res(JSON.parse(b))}catch(e){rej(e)}})}).on("error",rej)})}
const profile = path.join(os.tmpdir(), "gift-vr-" + Date.now());
const edge = spawn(EDGE, ["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${CDP}`,`--user-data-dir=${profile}`,"--window-size=412,880","about:blank"], { stdio: "ignore" });
try {
  let page=null;
  for (let i=0;i<80;i++){try{const l=await getJson(`http://127.0.0.1:${CDP}/json/list`);page=l.find(t=>t.type==="page");if(page)break}catch{}await sleep(250)}
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let seq=0; const pending=new Map(); const errs=[];
  ws.onmessage=(ev)=>{const m=JSON.parse(ev.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);return}if(m.method==="Runtime.exceptionThrown")errs.push((m.params.exceptionDetails.exception||{}).description||m.params.exceptionDetails.text)};
  const send=(method,params={})=>new Promise(res=>{const id=++seq;pending.set(id,res);ws.send(JSON.stringify({id,method,params}))});
  const ev=async(expr)=>{const r=await send("Runtime.evaluate",{expression:expr,returnByValue:true});if(r.result&&r.result.exceptionDetails)errs.push("EVAL: "+((r.result.exceptionDetails.exception||{}).description||r.result.exceptionDetails.text));return r.result&&r.result.result?r.result.result.value:undefined};
  const shot=async(name)=>{const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});fs.mkdirSync("D:\\gift-cloud-shots",{recursive:true});fs.writeFileSync("D:\\gift-cloud-shots\\"+name+".png",Buffer.from(r.result.data,"base64"))};
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Emulation.setDeviceMetricsOverride",{width:412,height:880,deviceScaleFactor:2,mobile:true});
  await send("Page.navigate",{url:"http://127.0.0.1:8787/?t="+Date.now()});
  await sleep(4200);

  const diag = await ev(`(function(){
    var w = document.getElementById('welcomeOverlay'); if (w) w.classList.remove('is-open');
    return {
      door: !!document.getElementById('btnDoor'),
      roomList: !!document.getElementById('roomList'),
      visitRoom: !!document.getElementById('visitRoom'),
      slots: document.querySelectorAll('#vrStage .vr-slot').length,
      actions: document.querySelectorAll('#vrActions .vr-act').length
    };
  })()`);
  await shot("visit-3-door");

  // 点门看房间列表
  const list = await ev(`(function(){
    document.getElementById('btnDoor').click();
    return {
      open: document.getElementById('roomListOverlay').classList.contains('is-open'),
      items: document.querySelectorAll('#roomList .room-item').length,
      firstIsMine: document.querySelector('#roomList .room-item') ? document.querySelector('#roomList .room-item').classList.contains('is-mine') : false
    };
  })()`);
  await sleep(600);
  await shot("visit-4-roomlist");

  // 渲染一个满员房间看布局
  const rendered = await ev(`(function(){
    document.getElementById('roomListOverlay').classList.remove('is-open');
    GiftUI.renderVisitRoom({ ownerName: 'zzr', visitors: [{name:'a'},{name:'b'},{name:'c'},{name:'d'}] });
    document.getElementById('vrTitle').textContent = '在 zzr 家';
    document.getElementById('visitRoom').classList.add('is-open');
    return {
      filledSlots: document.querySelectorAll('#vrStage .vr-slot:not(.is-empty)').length,
      ownerSvg: !!document.querySelector('#vrOwner svg'),
      boxSvg: !!document.querySelector('#vrBox svg')
    };
  })()`);
  await sleep(500);
  await shot("visit-5-room-full");

  console.log(JSON.stringify({ diag, list, rendered, jsErrors: errs }, null, 2));
  ws.close();
} finally { try{edge.kill()}catch{} }
