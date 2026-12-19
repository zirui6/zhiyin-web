# 只音网页版 · 部署速查

## 方案 A：本地 / 任意 Node 主机（全部功能）

```powershell
cd 只音网页版
node server.mjs
```

默认 `http://127.0.0.1:4173/`。换端口：`$env:PORT=9000; node server.mjs`。同源 `/api/*` 直接由 `worker/worker.js` 处理，不必另外部署 Worker。

## 方案 B：GitHub Pages 前端 + Cloudflare Worker 后端（生产推荐）

1. 在 `只音网页版/` 执行 Wrangler 部署（`wrangler.toml` 已写好）。
2. 记下 Worker 地址，放进 `config.js` 的 `apiBase`。
3. 把仓库推到 GitHub，在仓库 Settings → Pages 选择从 `main` 分支根目录发布；只提供静态文件即可，`worker/`、`tests/`、`server.mjs` 不会被浏览器引用。
4. 打开 `https://<用户名>.github.io/zhiyin-web/`，左下角应显示「Worker 已连接」。
5. 生产环境收紧：`wrangler.toml` 的 `ALLOW_ORIGIN` 改成实际 Pages 来源，重新部署。

## 方案 C：纯静态（离线试听）

只上传 `index.html styles.css config.js assets/ js/` 即可。没有 Worker 时 4 首原创试听照常播放；搜索只检索内置曲目；歌单用内置试听代替；页面不会白屏。

## 常见问题

- **显示离线试听**：检查 `apiBase` 是否带末尾斜线（不要带），在浏览器打开 `<apiBase>/healthz` 应返回 JSON；确认已把 Pages 域名加入 Worker 允许来源或保持 `*`。
- **在线能搜不能播**：试听 CDN 在当前网络被阻断或预览链接过期；再搜一次，或检查 Worker 出站是否正常。内置试听不受影响。
- **本地音乐添加失败**：个别隐私模式禁用 IndexedDB；正常窗口可用，文件从不离开本机。
- **有人问 QQ/网易云等源**：它们是闭源，当前没有配置上游，返回 503 是刻意的诚实行为，去 `worker/worker.js` 添加适配器即可扩展。
- **车载蓝牙歌词**：设置默认开启，播放时尝试把当前句作为 Media Session 标题；浏览器/车机是否读取该元数据由外部系统决定。内置试听曲目有完整手作聆听手记可验证桌面滚动歌词。
