import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP = 9462, sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJson(u){return new Promise((res,rej)=>{http.get(u,r=>{let b="";r.setEncoding("utf8");r.on("data",d=>b+=d);r.on("end",()=>{try{res(JSON.parse(b))}catch(e){rej(e)}})}).on("error",rej)})}
const profile = path.join(os.tmpdir(), "gift-mail-" + Date.now());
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

  // 造几条消息：一封带东西的信、一条字条、一条带礼物的串门消息、一条纯文字
  const seeded = await ev(`(function(){
    var s = JSON.parse(localStorage.getItem('gift.save.v2'));
    var now = Date.now();
    s.messages = [
      { id:'m1', kind:'mail', fromName:'Mn', text:'这封信里夹了一张纸。', prizeId:'crown', timeMs:now-1000, read:false },
      { id:'m2', kind:'visit', fromName:'Mn', text:'Mn 来你家坐了坐，还留了张字条：「今天也想你」', prizeId:'', timeMs:now-2000, read:false },
      { id:'m3', kind:'gift', fromName:'Mn', text:'Mn 送了你一件「毛线球」。', prizeId:'yarn', timeMs:now-3000, read:false },
      { id:'m4', kind:'event', fromName:'', text:'她把整条尾巴搭在你腿上。', prizeId:'', timeMs:now-4000, read:true }
    ];
    localStorage.setItem('gift.save.v2', JSON.stringify(s));
    location.reload();
  })()`);
  await sleep(3000);

  const result = await ev(`(function(){
    document.querySelector('[data-view="mail"]').click();
    return {
      tabs: Array.prototype.map.call(document.querySelectorAll('#mailSeg .seg-btn'), function(b){return b.textContent}),
      msgCount: document.querySelectorAll('#mailBody .mail-item').length
    };
  })()`);
  await sleep(500);
  await shot("mail-1-messages");

  const letters = await ev(`(function(){
    document.querySelector('#mailSeg [data-mode="letters"]').click();
    var rows = document.querySelectorAll('#mailBody .mail-item');
    return {
      count: rows.length,
      texts: Array.prototype.map.call(rows, function(r){ return r.querySelector('.mail-text').textContent; })
    };
  })()`);
  await sleep(500);
  await shot("mail-2-letters");

  // 点开带奖品的那条
  const opened = await ev(`(function(){
    document.querySelector('#mailSeg [data-mode="messages"]').click();
    var rows = document.querySelectorAll('#mailBody .mail-item');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].querySelector('.mail-prize')) {
        rows[i].click();
        return {
          overlay: document.getElementById('itemOverlay').classList.contains('is-open'),
          name: document.getElementById('itemName').textContent,
          useHidden: document.getElementById('itemUse').style.display === 'none'
        };
      }
    }
    return null;
  })()`);
  await sleep(600);
  await shot("mail-3-detail");

  console.log(JSON.stringify({ tabs: result.tabs, msgs: result.msgCount, letters, opened, jsErrors: errs }, null, 2));
  ws.close();
} finally { try{edge.kill()}catch{} }
