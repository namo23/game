# Cloudflare 部署交接

这份文件说明 `game` 这个 Worker 现在跑的是什么、怎么改、怎么验。

## 线上信息

| 项目 | 值 |
| --- | --- |
| 线上地址 | <https://game.moun23.workers.dev/> |
| 控制端 | <https://game.moun23.workers.dev/admin> |
| 源码仓库 | <https://github.com/namo23/game> |
| 生产分支 | `main` |
| Cloudflare Worker | `game` |
| Build command | 不填写 |
| Deploy command | `npx wrangler deploy` |

推送到 `main` 后，Cloudflare Workers Builds 会自动构建并部署。

---

## 现在部署的是什么

**gift**——一个给女朋友做的养猫小游戏。前端在 `public/`，后端在 `src/index.js`。

```text
public/
├── index.html          游戏入口
├── admin.html          控制端（只有你知道口令）
├── css/style.css
└── js/
    ├── data.js         品质、36 件奖品、台词、事件
    ├── logic.js        纯逻辑：属性、撸猫、抽奖、事件、指令
    ├── store.js        本地存档（localStorage）
    ├── audio.js        合成音效
    ├── net.js          请求层（同源 XHR / APK 走原生桥）
    ├── game.js         接星星小游戏
    ├── ui.js           渲染
    └── app.js          主逻辑
```

**存档在玩家手机/浏览器的 localStorage 里，服务器只当中转站**：存一份快照给好友看、存收件箱消息、存控制端指令。断网也能完整玩。

## 路由

| 路径 | 作用 |
| --- | --- |
| `/` | 游戏（静态资源，`env.ASSETS`） |
| `/admin` | 控制端页面（口令保护，数据走 `/api/admin/*`） |
| `/health` | 健康检查，返回 `{"ok":true}` |
| `/api/*` | 玩家接口，全部进 `Hub` 这个 Durable Object |
| `/ws?room=&name=` | 原来那个星星房间 demo，`StarRoom`，保留没动 |

### 玩家接口（都走 `Hub`）

`register` / `sync` / `friend/request` / `friend/accept` / `friend/list` / `room` / `visit` / `gift` / `mail/send` / `inbox/ack`

### 控制端接口（要 `sid`）

`admin/login` / `admin/players` / `admin/player` / `admin/grant` / `admin/rebind` / `admin/prizes`

## 数据在哪

`Hub` 这个 Durable Object 里，用它的 SQLite storage：

```text
players     每个玩家：id / token / 昵称 / 猫名 / 快照 / 最近在线
friends     好友关系（pending / friend）
inbox       收件箱事件（串门、赠礼、信件、控制端给的东西）
commands    控制端下的抽奖指令（提前 / 延后）
transferred 已经转手过的礼物 uid（一件只能送一次）
quota       每日配额（串门 6 / 送礼 5 / 带附件信 3）
meta        控制端口令
```

`Hub` 是单实例（`idFromName("hub")`），几个人玩完全够。要扩到很多人，再按玩家分片。

## 控制端口令

两种方式，选一个：

1. **第一次打开 `/admin`** 时输入一个口令，它就被设成正式口令（只在 Hub 创建后 10 分钟内允许）。
2. 在 Cloudflare 控制台给 Worker 加环境变量 `ADMIN_PASSWORD`（推荐，永久生效，换机器也不丢）。

忘了口令：在控制台的 Durable Objects 里清掉 `meta` 表里的 `admin_password`，或者直接加 `ADMIN_PASSWORD`。

## 本地验证

```powershell
npm install
npm run check          # 语法检查
npm run dev            # 本地起一个 Worker（默认 8787）
```

然后：

- 打开 <http://127.0.0.1:8787/> —— 应该看到白猫和礼盒，第一次会让你起名字
- 打开 <http://127.0.0.1:8787/admin> —— 第一次进去就是设置口令
- 再开一个无痕窗口，用第二个身份注册，互相加好友（设置里填对方 8 位 ID），然后去「房间」页串门

也可以跑冒烟脚本：

```powershell
node scripts/smoke-ui.mjs      # 打开页面、等自动注册、看有没有 JS 报错、截图
```

## 部署

```powershell
git add .
git commit -m "deploy gift update"
git push origin main
```

Cloudflare 自动执行 `npx wrangler deploy`。或者在控制台 `Workers & Pages` → `game` → `Deployments` 等最新构建变 `Ready`。

**如果你的网络连不上 github.com**（这台机器就连不上），可以用 GitHub API 推：

```powershell
$env:GITHUB_TOKEN = 'ghp_...'   # 有 repo 写权限的 token
node scripts/push.mjs           # 只提交变更的文件
```

## 验收清单

1. 打开 <https://game.moun23.workers.dev/>，看到白猫和礼盒。
2. 起个名字，点礼盒能抽出一件东西（白 / 绿 / 蓝 / 紫）。
3. 点猫能摸，四条属性条（饱食 / 清洁 / 精力 / 心情）会动。
4. 18 点以后右上角「接星星」能进去玩。
5. 打开 `/admin`，设一个口令，能看到刚才那个玩家的猫和仓库。
6. 在控制端点「发爱心」，回到游戏点设置里的「立即同步」，爱心到账。
7. 用两个浏览器（或手机 + 电脑）各自注册，互相加好友，进「房间」看到两只猫，串门后对方下次同步能看到消息。
8. `/health` 返回 `{"ok":true}`。

> 原来的「6 人同时进同一个房间」是那个星星 demo 的验收标准。gift 的房间是**最多 4 只猫**（设计如此），所以那条不适用。`/ws` 仍然可以拿来做 6 人测试，但前端不再连它。

## 限制

Cloudflare Workers 不是 Linux VPS：

- 不支持 Docker、SSH、常驻完整 Node.js 进程。
- 后端只能跑 JS/TS Worker；数据只能用 Durable Object / D1 / KV / R2。
- 需要原生数据库或者后台定时任务的东西要另想办法（gift 目前用不到，它全部是请求驱动的）。
- Durable Objects 有单实例吞吐上限，几个人玩没问题。
- `workers.dev` 域名在国内部分网络下不稳定，如果她那边打不开，可以绑自定义域名。

## 交接文字

```text
请按 https://github.com/namo23/game/blob/main/DEPLOYMENT.md 接入并部署游戏。
线上基础地址：https://game.moun23.workers.dev/
源码分支：main
Worker 名称：game
推送 main 后由 Cloudflare 自动执行 npx wrangler deploy。
部署完成后打开 / 看到白猫、/admin 能进控制端，就算通过。
```
