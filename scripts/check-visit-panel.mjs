import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP = 9457, sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJson(u){return new Promise((res,rej)=>{http.get(u,r=>{let b="";r.setEncoding("utf8");r.on("data",d=>b+=d);r.on("end",()=>{try{res(JSON.parse(b))}catch(e){rej(e)}})}).on("error",rej)})}
const profile = path.join(os.tmpdir(), "gift-vp-" + Date.now());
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
  await sleep(4000);

  // 串门面板（不应有筛选条）
  const visit = await ev(`(function(){
    var w = document.getElementById('welcomeOverlay'); if (w) w.classList.remove('is-open');
    GiftUI.showVisit({name:'zzr', remain:{visit:6, gift:5}});
    var f = document.getElementById('visitFilters');
    return {
      actions: document.querySelectorAll('#visitGrid .visit-btn').length,
      filtersDisplay: f ? (f.style.display || 'block') : 'missing',
      filtersHtmlLen: f ? f.innerHTML.length : -1
    };
  })()`);
  await sleep(400);
  await shot("visit-1-actions");

  // 点送礼物 → 应该出现筛选条
  const pick = await ev(`(function(){
    document.querySelector('#visitGrid [data-act="gift"]').click();
    var f = document.getElementById('visitFilters');
    var items = GiftData.PRIZES.map(function(p,i){ return {uid:'u'+i, prizeId:p.id, used:false}; });
    GiftUI.showGiftPicker(items);
    return {
      filtersDisplay: f.style.display || 'block',
      filterRows: f.querySelectorAll('.vf-row').length,
      cards: document.querySelectorAll('#visitGrid .visit-btn').length
    };
  })()`);
  await sleep(400);
  await shot("visit-2-gifts");

  // 关掉后再开串门面板，筛选条应该又消失
  const again = await ev(`(function(){
    GiftUI.hideGiftPicker();
    GiftUI.showVisit({name:'zzr', remain:{visit:6, gift:5}});
    var f = document.getElementById('visitFilters');
    return {filtersDisplay: f.style.display || 'block', filtersHtmlLen: f.innerHTML.length};
  })()`);

  console.log(JSON.stringify({ visit, pick, again, jsErrors: errs }, null, 2));
  ws.close();
} finally { try{edge.kill()}catch{} }
