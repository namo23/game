import http from "node:http";
const BASE = "http://127.0.0.1:8787";
let pass = 0, fail = 0; const bad = [];
function ok(c, n) { if (c) pass++; else { fail++; bad.push(n); console.log("  FAIL  " + n); } }
function eq(a, b, n) { ok(JSON.stringify(a) === JSON.stringify(b), n + " got=" + JSON.stringify(a)); }
function post(p, body) {
  return new Promise((res, rej) => {
    const d = JSON.stringify(body || {});
    const r = http.request({ hostname: "127.0.0.1", port: 8787, path: p, method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(d) } }, (s) => {
      let b = ""; s.setEncoding("utf8"); s.on("data", (x) => b += x);
      s.on("end", () => { try { res(JSON.parse(b)); } catch { res({ raw: b }); } });
    });
    r.on("error", rej); r.write(d); r.end();
  });
}

const A = await post("/api/register", { nick: "a", catName: "cat-a" });
const B = await post("/api/register", { nick: "b", catName: "cat-b" });
const C = await post("/api/register", { nick: "c", catName: "cat-c" });

await post("/api/friend/request", { token: A.token, toId: B.id });
await post("/api/friend/accept", { token: B.token, fromId: A.id });
await post("/api/friend/request", { token: C.token, toId: B.id });
await post("/api/friend/accept", { token: B.token, fromId: C.id });

// 进 B 的家
let r = await post("/api/room/enter", { token: A.token, ownerId: B.id });
eq(r.ok, true, "A 进入 B 的家");
r = await post("/api/room/enter", { token: C.token, ownerId: B.id });
eq(r.ok, true, "C 也进入 B 的家");

// B 自己（主人）
let st = await post("/api/room/state", { token: B.token });
eq(st.owner.id, B.id, "B 在自己家里");
eq(st.me.isOwner, true, "B 是主人");
eq(st.visitors.length, 2, "B 家里有 2 个访客");
eq(st.visitors[0].id, A.id, "先来的 A 排在第 1 个");
eq(st.visitors[1].id, C.id, "后来的 C 排在第 2 个");

// A 看同一个房间
let ast = await post("/api/room/state", { token: A.token });
eq(ast.owner.id, B.id, "A 看到的主人是 B");
eq(ast.me.isOwner, false, "A 是访客");

// 在别人家抽到东西 → 进主人仓库
r = await post("/api/room/drop", { token: A.token, ownerId: B.id, prizeId: "crown" });
eq(r.ok, true, "A 把抽到的东西留在 B 家");

const bSync = await post("/api/sync", { token: B.token, snapshot: { catName: "cat-b" }, dailyDate: "2026-11-29", cursor: 0 });
const drop = (bSync.inbox || []).find((i) => i.kind === "item");
ok(!!drop, "B 收到了这件东西");
eq(drop && drop.payload.prizeId, "crown", "是那件皇冠");
eq(drop && drop.payload.fromVisit, true, "标记为串门时抽到的");
eq(drop && drop.fromId, A.id, "来源是 A");

// 不在房间里不能丢
r = await post("/api/room/drop", { token: C.token, ownerId: A.id, prizeId: "crown" });
eq(r.error, "not-in-room", "不在人家家里不能丢东西");

// 回家
await post("/api/room/leave", { token: A.token });
ast = await post("/api/room/state", { token: A.token });
eq(ast.owner.id, A.id, "A 回家后主人变成自己");
eq(ast.me.isOwner, true, "A 在自己家里是主人");

// 非好友不能进
const D = await post("/api/register", { nick: "d", catName: "cat-d" });
r = await post("/api/room/enter", { token: D.token, ownerId: B.id });
eq(r.error, "not-friend", "非好友进不去");

// 满员（4 个访客）后第 5 个被拒
const E = await post("/api/register", { nick: "e", catName: "cat-e" });
const F = await post("/api/register", { nick: "f", catName: "cat-f" });
const G = await post("/api/register", { nick: "g", catName: "cat-g" });
for (const P of [E, F, G]) {
  await post("/api/friend/request", { token: P.token, toId: B.id });
  await post("/api/friend/accept", { token: B.token, fromId: P.id });
  await post("/api/room/enter", { token: P.token, ownerId: B.id });
}
st = await post("/api/room/state", { token: B.token });
eq(st.visitors.length, 4, "满员了（4 个访客）");
const H1 = await post("/api/register", { nick: "h", catName: "cat-h" });
await post("/api/friend/request", { token: H1.token, toId: B.id });
await post("/api/friend/accept", { token: B.token, fromId: H1.id });
r = await post("/api/room/enter", { token: H1.token, ownerId: B.id });
eq(r.error, "room-full", "第 5 个进不来");

console.log("\n通过 " + pass + " 项，失败 " + fail + " 项");
if (fail) { bad.forEach((x) => console.log("  - " + x)); process.exitCode = 1; }
