import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP = 9455, sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJson(u){return new Promise((res,rej)=>{http.get(u,r=>{let b="";r.setEncoding("utf8");r.on("data",d=>b+=d);r.on("end",()=>{try{res(JSON.parse(b))}catch(e){rej(e)}})}).on("error",rej)})}
const profile = path.join(os.tmpdir(), "gift-q-" + Date.now());
const edge = spawn(EDGE, ["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${CDP}`,`--user-data-dir=${profile}`,"--window-size=900,1300","about:blank"], { stdio: "ignore" });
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
  await send("Emulation.setDeviceMetricsOverride",{width:900,height:1500,deviceScaleFactor:1.5,mobile:false});
  await send("Page.navigate",{url:"http://127.0.0.1:8787/admin?t="+Date.now()});
  await sleep(1500);
  await ev(`document.getElementById('pw').value='gift2026';login();`);
  await sleep(1800);
  await ev(`var b=document.querySelector('#players button'); if(b) b.click();`);
  await sleep(1200);

  const count = (id) => ev(`document.getElementById('${id}').options.length`);
  const groups = (id) => ev(`(function(){var s=document.getElementById('${id}');var o=[];for(var i=0;i<s.children.length;i++){var c=s.children[i];if(c.tagName==='OPTGROUP')o.push(c.label)}return o})()`);

  const before = { mail: await count('mailAttach'), prize: await count('prizeSel'), mailGroups: await groups('mailAttach') };

  // 点写信区的「紫」
  await ev(`document.querySelector('#mailQtabs [data-q="purple"]').click()`);
  await sleep(400);
  const afterMailPurple = { mail: await count('mailAttach'), prize: await count('prizeSel'), mailGroups: await groups('mailAttach') };

  // 点发放区的「白」
  await ev(`document.querySelector('#prizeQtabs [data-q="white"]').click()`);
  await sleep(400);
  const afterPrizeWhite = { mail: await count('mailAttach'), prize: await count('prizeSel'), prizeGroups: await groups('prizeSel') };

  // 回到全部
  await ev(`document.querySelector('#prizeQtabs [data-q="all"]').click(); document.querySelector('#mailQtabs [data-q="all"]').click();`);
  await sleep(400);
  const back = { mail: await count('mailAttach'), prize: await count('prizeSel') };

  const shot = await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});
  fs.mkdirSync("D:\\gift-cloud-shots",{recursive:true});
  fs.writeFileSync("D:\\gift-cloud-shots\\admin-quality.png", Buffer.from(shot.result.data,"base64"));

  console.log(JSON.stringify({ before, afterMailPurple, afterPrizeWhite, back, jsErrors: errs }, null, 2));
  ws.close();
} finally { try{edge.kill()}catch{} }
