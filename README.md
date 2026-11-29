# gift

给她的一个每天打开一次的小游戏。一只猫、一个礼盒、一堆小东西，都是借口。

线上地址：<https://game.moun23.workers.dev/>
控制端：<https://game.moun23.workers.dev/admin>

---

## 里面有什么

**五个格子**：小屋 / 房间 / 信箱 / 仓库 / 保底。

- **小屋**：点礼盒抽一次（1 枚爱心或 10 颗星星），点猫摸她。猫有饱食、清洁、精力、心情四条属性，会随时间掉，脏了躲你、饿了没力气、没精神打瞌睡、心情低会难过。
- **接星星**：18:00–05:59 开放，一场 35 秒 25 颗星，接住多少得多少，十颗换一次抽奖。
- **房间**：有网时你和她的猫待在同一个屋里，最多 4 只，点别人的猫可以串门：摸、喂、洗澡、陪玩、留字条、送礼物。
- **信箱**：串门记录、收到的礼物、她遇到的小事、你写给她的信。
- **仓库**：36 件奖品分吃 / 用 / 玩三类，四档品质，每件都标着是谁给的。
- **保底**：绿+ 4 抽、蓝+ 8 抽、紫 30 抽，三个计数器独立。

**离线也能玩**：存档在本地，服务器只是中转站。

## 结构

```text
public/            前端（纯 HTML/CSS/JS，无框架无构建）
  index.html       游戏
  admin.html       控制端
  css/style.css
  js/data.js       品质、奖品、文案、事件
  js/logic.js      纯逻辑（属性、撸猫、抽奖、事件、指令）
  js/store.js      本地存档
  js/audio.js      合成音效
  js/net.js        请求层
  js/game.js       接星星
  js/ui.js         渲染
  js/app.js        主逻辑
src/index.js       Worker：静态资源 + /api/* + /admin + Hub Durable Object
wrangler.jsonc     Worker 配置（含两个 DO migration）
scripts/           推送脚本、本地冒烟
```

## 部署

推送到 `main` 就自动部署。详见 [DEPLOYMENT.md](DEPLOYMENT.md)。

本地跑：

```powershell
npm install
npm run dev
```

## APK

同一个前端也打包成了安卓 APK，离线可玩，联网时连同一个 Worker。APK 源码在另一个目录，不在这个仓库里。
