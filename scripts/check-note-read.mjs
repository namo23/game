import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP = 9467, sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJson(u){return new Promise((res,rej)=>{http.get(u,r=>{let b="";r.setEncoding("utf8");r.on("data",d=>b+=d);r.on("end",()=>{try{res(JSON.parse(b))}catch(e){rej(e)}})}).on("error",rej)})}
const profile = path.join(os.tmpdir(), "gift-nr-" + Date.now());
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

  await ev(`(function(){
    var s = JSON.parse(localStorage.getItem('gift.save.v2'));
    var now = Date.now();
    s.catName = '雪球';
    s.messages = [
      { id:'n1', kind:'visit', fromName:'Mn', text:'Mn 来你家坐了坐，还留了张字条：「今天也想你，早点睡。明天早上记得喝那杯牛奶，我放在冰箱第二层了。」', prizeId:'', timeMs:now-1000, read:false },
      { id:'n2', kind:'mail', fromName:'Mn', text:'这封信里夹了一张纸。', prizeId:'crown', timeMs:now-2000, read:false }
    ];
    localStorage.setItem('gift.save.v2', JSON.stringify(s));
    location.reload();
  })()`);
  await sleep(3000);

  const before = await ev(`(function(){
    document.querySelector('[data-view="mail"]').click();
    document.querySelector('#mailSeg [data-mode="letters"]').click();
    var rows = document.querySelectorAll('#mailBody .mail-item');
    return {
      count: rows.length,
      hints: Array.prototype.map.call(rows, function(r){ var h=r.querySelector('.mail-prize'); return h ? h.textContent.trim() : ''; })
    };
  })()`);
  await sleep(400);
  await shot("note-3-mail-tab");

  const opened = await ev(`(function(){
    var rows = document.querySelectorAll('#mailBody .mail-item');
    for (var i=0;i<rows.length;i++){
      var h = rows[i].querySelector('.mail-prize');
      if (h && h.textContent.indexOf('看字条') >= 0) {
        rows[i].click();
        return {
          open: document.getElementById('noteReadOverlay').classList.contains('is-open'),
          from: document.getElementById('noteReadFrom').textContent,
          text: document.getElementById('noteReadText').textContent,
          time: document.getElementById('noteReadTime').textContent
        };
      }
    }
    return null;
  })()`);
  await sleep(500);
  await shot("note-4-reading");

  console.log(JSON.stringify({ before, opened, jsErrors: errs }, null, 2));
  ws.close();
} finally { try{edge.kill()}catch{} }
