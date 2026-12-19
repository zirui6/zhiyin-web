# 只音 · 网页版

把只音 v4.4.2 的音乐内容、界面气质与主要交互，重新做成一套**桌面优先、零框架、可直接部署**的网页。

![推荐页预览](assets/preview-home.png)

## 这是什么

原工程是一份 Android 版只音 v4.4.2 的 smali/资源分析，核心是集合并发、试听、歌单、收藏、本地音乐、滚动歌词与播放控制。网页版保留并重新设计了这些用户真正会用的部分：

- **推荐 / 在线速递**：每日心动主视觉、今日试听、歌单灵感、由 Worker 实时解析的三组在线曲目。
- **搜索**：输入歌名、歌手、专辑，Worker 代理调用公共试听检索，返回整理后的曲目；封面、歌手、专辑、时长、预览标记完整展示。
- **歌单广场**：八张编辑策展歌单，按心情筛选；点开后可「播放全部 / 随机播放」，在线时拉取真实曲目，离线时自动降级为原创试听曲目。
- **歌手广场**：八位编辑精选歌手卡片，一键发起相关曲目搜索。
- **收藏**：本机持久化；任意曲目、当前播放或歌单内可收藏，支持播放全部收藏。
- **本地音乐**：选择或拖入浏览器可播的音频文件，自动识别「歌手 - 歌名」，保存在本机 IndexedDB，不上传 Worker。
- **右侧正在播放**：封面、曲名、音质显示标签、逐句滚动歌词、进度拖动、上一首/下一首、随机、列表循环/单曲循环、喜欢、静音、音量。
- **设置**：自动续播、出错跳过、默认音源、首选音质、歌词开关、歌词玻璃底、歌词字号、减少动态效果、恢复默认；Worker 地址在线修改、状态与版本检测。
- **快捷操作**：`Ctrl/⌘ K` 聚焦搜索，空格播放/暂停，`←/→` 前后 5 秒，`↑/↓` 音量，`N/P` 切歌；全部控件可 Tab 聚焦。
- **响应式桌面**：≥ 1200px 为侧栏 + 内容 + 正在播放三栏；中等宽度右侧收成底部迷你播放条；窄屏自动折叠侧栏与卡片列数。

### 关于「原样复刻」的边界

这是按原软件 v4.4.2 的内容、流程与视觉语言做的**桌面网页重建**，不是将 APK 用 WebView 套壳，也不是逐像素照搬 Android 布局。原 APK 的私有三方广告、解锁提醒、更新弹窗与百宝箱按 v4.4.1/v4.4.2 修改说明的方向没有移植；原来的安卓原生独占能力（如 Android 13 播控中心、车载蓝牙系统通道）在 Web 上只能用渐进增强的 Media Session 元数据与默认开启的车载蓝牙歌词设置表达，不能保证所有浏览器/车机消费。

### 在线音源的边界（重要）

- 所有需要服务器的工作都交给 **Cloudflare Worker**（`worker/worker.js`）：校验参数、出站请求、清理字段、去重、策展聚合、内存短缓存、统一 CORS 与错误格式。浏览器不直连上游数据接口。
- 当前开放的是 **iTunes 公共试听源**：可以真实搜索、真实播放，但只返回约 **30 秒 AAC 预览片段**，不是整首歌；预览源不提供滚动歌词，所以在线曲目右侧显示说明，滚动歌词只在四首内置原创试听曲目上完整演示。
- 原 APK 的 QQ / 网易云 / 酷狗 / 酷我 / 5sing / 汽水属于需要各自凭据与持续维护的闭源解析，本项目**没有搬运或破解**它们。界面保留了音源位置；点击这些源会明确得到 `SOURCE_UNAVAILABLE`，不会把其它源结果伪装成这些平台的结果。若要接入，请在 Worker 里新增适配器并在 `ALLOWED_PROVIDERS` 注册。
- 四首「今日试听」是为本项目原创合成的离线音乐（`assets/audio/*.wav`），页面断网、静态托管、未部署 Worker 时仍可完整播放、歌词高亮、拖动、循环与收藏。内置专辑封面也是原创 SVG。

## 立即运行

需要 Node.js ≥ 20（无需安装任何依赖）。

```powershell
cd 只音网页版
node server.mjs
# 打开 http://127.0.0.1:4173/
```

`server.mjs` 同时做两件事：安全托管静态文件（支持音频 Range 206），并把 `/healthz` 与 `/api/*` 原样交给 `worker/worker.js`。所以本地预览的解析路径与线上 Worker 是同一份代码。

```powershell
node tests/worker.test.mjs
```

测试覆盖健康检查、CORS、预检、参数校验、未开放音源、未知端点、真实上游搜索归一化、推荐聚合与离线资产完整性。需联网执行在线用例。

## 目录

```
只音网页版/
├─ index.html              单页入口、启动动效、无障碍语义
├─ config.js               唯一部署配置：apiBase
├─ styles.css              晨雾蓝灰 / 温白 / 橘光点缀的桌面视觉系统
├─ js/
│  ├─ app.js               路由、渲染、事件委托、设置、搜索、本地导入
│  ├─ player.js            Audio 播放引擎、队列、循环、Media Session 元数据
│  ├─ api.js               Worker 客户端；断网优雅降级离线试听
│  ├─ store.js             localStrage 偏好 + IndexedDB 本地音频
│  ├─ data.js              4 首原创试听、8 张歌单、8 位歌手、7 音源状态
│  └─ icons.js             手绘 SVG 图标、均衡器、只音标记
├─ assets/
│  ├─ audio/*.wav          4 首原创合成试听（22.05kHz 单声道，共约 5MB）
│  ├─ covers/*.svg         4 张原创专辑 / 歌单封面
│  ├─ favicon.svg          站点图标
│  └─ preview-home.png     本机 1440×900 实机渲染截图
├─ worker/worker.js        Cloudflare Worker 解析服务（Node 24 可同源运行）
├─ wrangler.toml           Worker 部署配置
├─ server.mjs              本地静态 + Worker 同源预览
├─ package.json            脚本入口
└─ tests/worker.test.mjs   10 项自动验证
```

## 部署到 Cloudflare Worker

1. 安装 / 登录 Wrangler（项目已有 `wrangler.toml`）。
2. 在 `只音网页版/` 执行 `wrangler deploy`（或你环境里的 `pnpm dlx wrangler deploy`）。
3. **已绑定并部署到国内自定义域名**：本项目的 Worker 已用 Wrangler 部署在账号内的 `ziruicloud.de5.net` 区域，线上地址为 **`https://zhiyin.ziruicloud.de5.net`**（`wrangler.toml` 中 `workers_dev = false`，仅走 `zhiyin.ziruicloud.de5.net` Custom Domain）。重新部署只需在该目录执行 `wrangler deploy`。
4. `config.js` 已指向该国内域名：

```js
window.ZHIYIN_CONFIG = { apiBase: "https://zhiyin.ziruicloud.de5.net" };
```

5. 将 `index.html styles.css config.js assets/ js/` 发布到 GitHub Pages，或直接放到任何 HTTPS 静态托管。Worker 默认 `ALLOW_ORIGIN = "*"` 方便先跑通；生产可在 `wrangler.toml` 改为实际 Pages 来源，并用 `wrangler deploy` 重部署。

前端也可以不配置 `apiBase`：此时请求同源 `/api`，只有通过 `node server.mjs` 或同源反向代理时才在线；在纯静态托管上会自动进入离线试听模式，不会白屏。

## Worker API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/healthz` | 服务版本、已开放音源、端点清单，带 CORS |
| GET | `/api/search?q=关键词&limit=30&provider=itunes` | 校验词长 ≤ 80、limit 1–50；代理并归一化曲目；错误 JSON 统一 `{ok:false,error:{code,message}}` |
| GET | `/api/discover` | 并发拉取 3 组策展主题；单组失败不影响其他组；整组失败才 502/504；缓存 10 分钟 |
| GET | `/api/providers` | 可用音源清单 |
| OPTIONS | 任意 `/api/*` | CORS 预检 204 |

上游字段名较特殊（如 `previewUrl` / `artworkUrl100`），Worker 用码点常量为准，不依赖任何运行环境自动纠错；输出给前端的契约是清晰稳定的 `cover / coverLarge / audioUrl / previewOnly / durationMillis`。搜索缓存 5 分钟，内存 LRU 风格上限约 80 条。

## 验证记录

- `node --check`：全部 8 个 JS/MJS 模块语法通过。
- `node tests/worker.test.mjs`：10/10 通过，包含真实上游搜索与三组推荐。
- 实测 Chromium 159 无头渲染 `http://127.0.0.1:4173/`：首屏完成，Worker 已连接，三组在线曲目出现，无页面错误；`#/search?q=邓紫棋&provider=itunes` 实际返回 30 首并展示，Worker 解析约 0.6 秒。
- 国内 Worker 实测：`GET https://zhiyin.ziruicloud.de5.net/healthz` 返回 `ok: true, version: 1.1.0`；搜索与推荐均能返回真实试听曲目。Cloudflare 共享出口 IP 偶尔被公共试听上游 `429` 限流时，Worker 自动使用由真实解析结果生成的只读快照（响应 `fromSnapshot: true`）兜底，不会让页面整块失效；上游恢复即实时解析。

## 隐私与版权

- 收藏、最近搜索、偏好、自建歌单仅保存在本机 `localStorage`；本地音频只在本机 IndexedDB。
- Worker 不落盘音频、不保存搜索词；只做一次请求的解析、去重与短时内存缓存。
- 内置试听曲目、封面与界面设计代码为本项目原创；在线封面与试听音频来自公共试听接口，版权归原权利人。请支持正版音乐平台。
