# 星野争夺

一个使用 Cloudflare Workers、Durable Objects 和 WebSocket 构建的多人房间小游戏，适合 2 至 12 人同时游玩。

- 线上地址：<https://game.moun23.workers.dev/>
- 源码仓库：<https://github.com/namo23/game>
- 部署交接说明：[DEPLOYMENT.md](./DEPLOYMENT.md)

## 本地运行

```powershell
npm install
npm run dev
```

打开终端输出的本地地址，再开第二个无痕窗口即可测试联机。

## 部署

Cloudflare 的 `game` Worker 已连接此仓库。推送 `main` 分支后会自动执行：

```text
npx wrangler deploy
```

部署成功后，访问：

```text
https://game.<你的 workers.dev 子域>.workers.dev
```

朋友打开同一个网址并输入相同房间码即可加入。

## 联机测试

测试公网服务端是否支持 6 个玩家同时连接：

```powershell
npm run smoke -- https://game.moun23.workers.dev
```
