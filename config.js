/*
 * 只音 · 前端部署配置（唯一需要改的地方）
 * ------------------------------------------------------------------
 * apiBase：
 *   ""                     → 与本页同源的 /api（node server.mjs 本地预览）
 *   "https://xxx.workers.dev" → 已部署的只音 Worker 地址（不要带末尾斜线）
 *
 * 未填写也不会白屏：页面自动切到「离线试听」，4 首内置原创试听曲目照常可用。
 */
window.ZHIYIN_CONFIG = {
  // 本地 `node server.mjs` 预览时留空：自动使用同源 /api（真实 Worker 同源挂载）。
  // 部署到 GitHub Pages 后，把下面替换为你的 Worker 地址，例如：
  // apiBase: 'https://zhiyin-web.ruijmsgdcn.workers.dev',
  apiBase: '',
};
