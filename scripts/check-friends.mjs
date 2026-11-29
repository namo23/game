/* 好友流程回归：ID 带不带横线都要能加上，pending → accept → 双方成为好友。
 * 用法：先起 wrangler dev（8787），再 node scripts/check-friends.mjs
 */
import http from "node:http";

const BASE = "http://127.0.0.1:8787";
let pass = 0, fail = 0;
const failures = [];

function ok(cond, name) {
  if (cond) pass++;
  else { fail++; failures.push(name); console.log("  FAIL  " + name); }
}
function eq(a, b, name) {
  ok(JSON.stringify(a) === JSON.stringify(b), name + "  got=" + JSON.stringify(a) + " want=" + JSON.stringify(b));
}

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: "127.0.0.1", port: 8787, path, method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) }
    }, (res) => {
      let b = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { b += d; });
      res.on("end", () => { try { resolve(JSON.parse(b)); } catch { resolve({ raw: b }); } });
    });
    req.on("error", reject);
    req.write(data);
    req.end();
  });
}

const A = await post("/api/register", { nick: "alice", catName: "cat-a" });
const B = await post("/api/register", { nick: "bob", catName: "cat-b" });
ok(!!A.id && !!B.id, "两个玩家注册成功");
ok(A.id.length === 9 && A.id[4] === "-", "ID 形如 XXXX-XXXX");

// 关键：客户端会把横线剥掉，服务器必须能认
const stripped = B.id.replace("-", "");
ok(stripped.length === 8, "剥掉横线后是 8 位");

const r1 = await post("/api/friend/request", { token: A.token, toId: stripped });
eq(r1.error, undefined, "不带横线的 ID 也能找到人");
eq(r1.accepted, false, "第一次是 pending");

const syncB = await post("/api/sync", { token: B.token, snapshot: { catName: "cat-b", nick: "bob" }, dailyDate: "2026-11-29", cursor: 0 });
eq((syncB.pending || []).length, 1, "B 看到 1 条待同意");
eq(syncB.pending[0].id, A.id, "请求来自 A");

const acc = await post("/api/friend/accept", { token: B.token, fromId: A.id.replace("-", "") });
eq(acc.ok, true, "B 同意（B 也传了不带横线的 ID）");

const syncA = await post("/api/sync", { token: A.token, snapshot: { catName: "cat-a", nick: "alice" }, dailyDate: "2026-11-29", cursor: 0 });
eq((syncA.friends || []).length, 1, "A 的好友列表有了 B");
eq(syncA.friends[0].id, B.id, "好友 ID 是 B");

const syncB2 = await post("/api/sync", { token: B.token, snapshot: { catName: "cat-b", nick: "bob" }, dailyDate: "2026-11-29", cursor: 0 });
eq((syncB2.friends || []).length, 1, "B 的好友列表有了 A");
eq((syncB2.pending || []).length, 0, "B 的待同意清空了");

// 重复请求直接当成已通过
const r2 = await post("/api/friend/request", { token: A.token, toId: B.id });
eq(r2.accepted, true, "重复请求返回已通过");

// 反向请求也能自动成交
const C = await post("/api/register", { nick: "carol", catName: "cat-c" });
const D = await post("/api/register", { nick: "dave", catName: "cat-d" });
await post("/api/friend/request", { token: C.token, toId: D.id });
const r3 = await post("/api/friend/request", { token: D.token, toId: C.id });
eq(r3.accepted, true, "互相请求直接成交，不用点同意");

// 串门、赠礼要求是好友
const v = await post("/api/visit", { token: A.token, toId: B.id, action: "pet", effects: { mood: 4 }, dailyDate: "2026-11-29" });
eq(v.ok, true, "好友之间能串门");
const v2 = await post("/api/visit", { token: A.token, toId: C.id, action: "pet", effects: { mood: 4 }, dailyDate: "2026-11-29" });
eq(v2.error, "not-friend", "非好友不能串门");

console.log("\n----------------------------------------");
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
if (fail) {
  failures.forEach((f) => console.log("  - " + f));
  process.exitCode = 1;
}
