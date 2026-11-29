# Cloudflare 部署交接

这份文件用于把现有联机项目交给负责部署或接入正式游戏的人。当前基础服务已经上线并通过 6 人同时在线测试。

## 线上信息

| 项目 | 值 |
| --- | --- |
| 线上地址 | <https://game.moun23.workers.dev/> |
| 源码仓库 | <https://github.com/namo23/game> |
| 生产分支 | `main` |
| Cloudflare Worker | `game` |
| Worker 子域 | `game.moun23.workers.dev` |
| 仓库根目录 | `/` |
| Build command | 不填写 |
| Deploy command | `npx wrangler deploy` |

推送到 GitHub 的 `main` 分支后，Cloudflare Workers Builds 会自动构建并部署。

## 游戏文件放置位置

### 前端

把网页游戏入口和静态资源放进 `public/`：

```text
public/
├── index.html
├── styles.css
├── game.js
└── assets/
```

Cloudflare 会通过 `env.ASSETS` 提供这些文件。图片、音频、模型等资源应放在 `public/assets/` 或其他 `public/` 子目录中，并使用相对路径引用。

### 联机后端

当前后端位于 `src/index.js`：

- 普通网页请求交给 `env.ASSETS`
- `/ws` WebSocket 请求进入名为 `GAME_ROOM` 的 Durable Object
- 每个房间码对应一个独立 Durable Object

现有演示协议：

```text
连接：wss://game.moun23.workers.dev/ws?room=房间码&name=玩家名

客户端发送：
{"type":"hello"}
{"type":"move","x":123.4,"y":456.7}

服务端发送：
{"type":"welcome","id":"玩家ID","world":{"width":960,"height":540}}
{"type":"snapshot","players":[],"stars":[],"serverTime":0}
```

正式游戏可以直接复用这个 WebSocket 通道，在 `webSocketMessage()` 中把 `move` 替换为你的游戏操作、状态同步或事件广播。如果游戏继续使用现有移动同步，则无需修改后端。

## Cloudflare 配置

配置文件是 `wrangler.jsonc`。已经配置：

- Durable Object 绑定：`GAME_ROOM` -> `StarRoom`
- SQLite Durable Object migration：`v1`
- 静态资源绑定：`ASSETS`
- 自动生成 `workers.dev` 地址
- 日志观测

生产环境已经使用了 migration `v1`。除非正式游戏新增或重命名 Durable Object 类，否则不要删除或重复使用这个 migration tag。

## 本地验证

需要 Node.js 20 或更高版本：

```powershell
npm install
npm run check
npm run dev
```

打开终端显示的本地地址。再打开一个无痕窗口，输入相同房间码即可测试多人联机。

## 部署流程

在仓库根目录执行：

```powershell
git add .
git commit -m "deploy game update"
git push origin main
```

Cloudflare 会自动执行：

```text
npx wrangler deploy
```

如果由 Cloudflare 控制台操作，进入 `Workers & Pages` -> `game` -> `Deployments`，等待最新构建显示 `Ready`。

## 验收清单

1. 打开 <https://game.moun23.workers.dev/>。
2. 输入昵称和房间码并进入房间。
3. 用第二个浏览器或无痕窗口输入同一个房间码。
4. 确认双方玩家、位置和操作状态同步。
5. 用 6 个窗口同时进入同一房间，确认人数显示为 6。
6. 确认 Cloudflare 最新构建状态是 `Ready`。

也可以运行自动联机测试：

```powershell
npm run smoke -- https://game.moun23.workers.dev
```

## 限制

Cloudflare Workers 不是 Linux VPS：

- 不支持 Docker、SSH 或常驻完整 Node.js 进程。
- 后端运行 JavaScript/TypeScript Worker。
- 需要原生数据库、后台常驻任务或任意系统依赖的游戏应改部署到普通 VPS。
- 大型游戏资源应先确认 Cloudflare 静态资源大小限制。

## 交接文字

可以直接把下面这段发给负责部署的人：

```text
请按 https://github.com/namo23/game/blob/main/DEPLOYMENT.md 接入并部署游戏。
线上基础地址：https://game.moun23.workers.dev/
源码分支：main
Worker 名称：game
推送 main 后由 Cloudflare 自动执行 npx wrangler deploy。
现有 WebSocket 入口：/ws?room=房间码&name=玩家名
部署完成后请用同一房间码测试至少 6 人同时在线。
```
