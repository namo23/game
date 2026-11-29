import { spawn } from "node:child_process";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP = 9454, sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJson(u){return new Promise((res,rej)=>{http.get(u,r=>{let b="";r.setEncoding("utf8");r.on("data",d=>b+=d);r.on("end",()=>{try{res(JSON.parse(b))}catch(e){rej(e)}})}).on("error",rej)})}
const profile = path.join(os.tmpdir(), "gift-dbg-" + Date.now());
const edge = spawn(EDGE, ["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${CDP}`,`--user-data-dir=${profile}`,"--window-size=412,880","about:blank"], { stdio: "ignore" });
try {
  let page=null;
  for (let i=0;i<80;i++){try{const l=await getJson(`http://127.0.0.1:${CDP}/json/list`);page=l.find(t=>t.type==="page");if(page)break}catch{}await sleep(250)}
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let seq=0; const pending=new Map(); const errs=[];
  ws.onmessage=(ev)=>{const m=JSON.parse(ev.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);return}if(m.method==="Runtime.exceptionThrown")errs.push((m.params.exceptionDetails.exception||{}).description||m.params.exceptionDetails.text)};
  const send=(method,params={})=>new Promise(res=>{const id=++seq;pending.set(id,res);ws.send(JSON.stringify({id,method,params}))});
  const ev=async(expr)=>{const r=await send("Runtime.evaluate",{expression:expr,returnByValue:true});if(r.result&&r.result.exceptionDetails)errs.push("EVAL: "+(r.result.exceptionDetails.exception||{}).description);return r.result&&r.result.result?r.result.result.value:undefined};
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Page.navigate",{url:"http://127.0.0.1:8787/?t="+Date.now()});
  await sleep(4000);

  const diag = await ev(`(function(){
    var s = null;
    try { s = JSON.parse(localStorage.getItem('gift.save.v2')); } catch(e) {}
    return {
      hasFriendRequestsEl: !!document.getElementById('friendRequests'),
      hasBtnAddFriend: !!document.getElementById('btnAddFriend'),
      hasFriendInput: !!document.getElementById('friendInput'),
      hasFriendOk: !!document.getElementById('friendOk'),
      hasFriendOverlay: !!document.getElementById('friendOverlay'),
      tokenLen: s && s.net ? (s.net.token||'').length : -1,
      playerId: s && s.net ? s.net.playerId : null,
      friends: s ? (s.friends||[]).length : -1,
      friendRequests: s ? (s.friendRequests||[]).length : -1,
      netBadge: (document.getElementById('netBadge')||{}).textContent
    };
  })()`);

  // 打开设置 → 加好友
  const step1 = await ev(`(function(){
    document.getElementById('btnSettings').click();
    var opened = document.getElementById('settingsOverlay').classList.contains('is-open');
    document.getElementById('btnAddFriend').click();
    var fr = document.getElementById('friendOverlay').classList.contains('is-open');
    return {settingsOpened: opened, friendOverlayOpened: fr};
  })()`);
  await sleep(300);

  const step2 = await ev(`(function(){
    document.getElementById('friendInput').value = 'ABCD1234';
    document.getElementById('friendOk').click();
    return {overlayStillOpen: document.getElementById('friendOverlay').classList.contains('is-open'), toast: document.getElementById('toast').textContent};
  })()`);
  await sleep(2500);

  const after = await ev(`(function(){
    var s = null; try { s = JSON.parse(localStorage.getItem('gift.save.v2')); } catch(e) {}
    return {
      overlayOpen: document.getElementById('friendOverlay').classList.contains('is-open'),
      toast: document.getElementById('toast').textContent,
      friends: s ? (s.friends||[]) : null,
      lastError: s && s.net ? s.net.lastError : null
    };
  })()`);

  console.log(JSON.stringify({diag, step1, step2, after, jsErrors: errs}, null, 2));
  ws.close();
} finally { try{edge.kill()}catch{} }
