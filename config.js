/*
 * 只音 · 前端部署配置（唯一需要改的地方）
 * ------------------------------------------------------------------
 * apiBase：
 *   ""                     → 与本页同源的 /api（node server.mjs 本地预览）
 *   "https://api.yourdomain.cn" → 绑定到只音 Worker 的国内可访问自定义域名
 *   （不要带末尾斜线；*.workers.dev 在中国大陆不可用，Cloudflare 没有内置国内域名）
 *
 * 未填写也不会白屏：页面自动切到「离线试听」，4 首内置原创试听曲目照常可用。
 */
window.ZHIYIN_CONFIG = {
  // 本地 `node server.mjs` 预览时留空：自动使用同源 /api（真实 Worker 同源挂载）。
  // 已部署的只音 Worker · 国内自定义域名（账号内 ziruicloud.de5.net 区域）
  // 本地 node server.mjs 也会直接走该域名；若不可达会自动降级离线试听。
  apiBase: 'https://zhiyin.ziruicloud.de5.net',
};
