import { spawn } from "node:child_process";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP = 9473, sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJson(u){return new Promise((res,rej)=>{http.get(u,r=>{let b="";r.setEncoding("utf8");r.on("data",d=>b+=d);r.on("end",()=>{try{res(JSON.parse(b))}catch(e){rej(e)}})}).on("error",rej)})}
const profile = path.join(os.tmpdir(), "gift-cb-" + Date.now());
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
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Network.setCacheDisabled",{cacheDisabled:true});
  await send("Emulation.setDeviceMetricsOverride",{width:412,height:880,deviceScaleFactor:2,mobile:true});
  await send("Page.navigate",{url:"http://127.0.0.1:8787/?t="+Date.now()});
  await sleep(4500);
  const r = await ev(`(function(){
    document.getElementById('welcomeOverlay').classList.remove('is-open');
    var btn = document.getElementById('btnChat');
    var hidden = btn.classList.contains('is-hidden');
    var visible = btn.getBoundingClientRect().width > 0;
    return { hiddenClass: hidden, renderedWidth: Math.round(btn.getBoundingClientRect().width), visible, signHidden: document.getElementById('catSign').classList.contains('is-hidden') };
  })()`);
  await sleep(300);
  const opened = await ev(`(function(){
    document.getElementById('btnChat').click();
    return document.getElementById('chatOverlay').classList.contains('is-open');
  })()`);
  console.log(JSON.stringify({ r, chatOpenedWithoutRoom: opened, jsErrors: errs }, null, 2));
  ws.close();
} finally { try{edge.kill()}catch{} }
