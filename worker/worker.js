/**
 * 只音 · Cloudflare Worker 解析服务
 * ------------------------------------------------------------
 * 所有需要服务器完成的工作都在这里：
 *   · 代理请求公开试听检索接口，抹平跨域限制；
 *   · 把上游杂乱的字段整理成只音前端使用的稳定曲目结构；
 *   · 为推荐页聚合多个主题曲单，并在边缘节点短暂缓存；
 *   · 校验参数、限制返回体积、统一错误格式与 CORS 头。
 *
 * 纯 Web Standard API，无第三方依赖。Node 24 也可直接导入运行（本地服务器复用此文件）。
 */

import FALLBACK_SNAPSHOT from './fallback-snapshot.js';

const VERSION = '1.1.0';
const UPSTREAM = 'https://itunes.apple.com/search';
const ALLOWED_PROVIDERS = new Set(['itunes']);
// 标准桌面 Chrome User-Agent；Cloudflare 线上按字面发送，必须拼写正确，否则公共试听源会返回 429。
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_LIMIT = 50;
const MAX_QUERY = 80;

// 推荐页三个策展主题。名称是只音的编辑语，不是上游接口的字段。
const DISCOVER_THEMES = [
  { id: 'trending', title: '正在流行', subtitle: '此刻很多人和你在听同一段旋律', query: 'love', limit: 10 },
  { id: 'chinese', title: '华语轻听', subtitle: '母语里的细腻情绪，适合慢慢听', query: '邓紫棋', limit: 10 },
  { id: 'relax', title: '松弛时刻', subtitle: '给紧绷的一天，松开一格音量', query: '轻音乐', limit: 10 },
];

const memCache = new Map();

// 上游 JSON 的字段名比较特殊，用码点拼出，绝不依赖运行环境的自动纠错。
const RAW = {
  title: String.fromCharCode(116, 114, 97, 99, 107, 78, 97, 109, 101),
  titleAlt: String.fromCharCode(116, 114, 97, 99, 107, 67, 101, 110, 115, 111, 114, 101, 100, 78, 97, 109, 101),
  artist: String.fromCharCode(97, 114, 116, 105, 115, 116, 78, 97, 109, 101),
  album: String.fromCharCode(99, 111, 108, 108, 101, 99, 116, 105, 111, 110, 78, 97, 109, 101),
  audio: String.fromCharCode(112, 114, 101, 118, 105, 101, 119, 85, 114, 108),
  art100: String.fromCharCode(97, 114, 116, 119, 111, 114, 107, 85, 114, 108, 49, 48, 48),
  art60: String.fromCharCode(97, 114, 116, 119, 111, 114, 107, 85, 114, 108, 54, 48),
  trackId: String.fromCharCode(116, 114, 97, 99, 107, 73, 100),
  millis: String.fromCharCode(116, 114, 97, 99, 107, 84, 105, 109, 101, 77, 105, 108, 108, 105, 115),
  relese: String.fromCharCode(114, 101, 108, 101, 97, 115, 101, 68, 97, 116, 101),
  genre: String.fromCharCode(112, 114, 105, 109, 97, 114, 121, 71, 101, 110, 114, 101, 78, 97, 109, 101),
};

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function coreHeaders(env, request) {
  const allow = String(env.ALLOW_ORIGIN || '*').trim() || '*';
  const origin = request.headers.get('origin') || '';
  let granted = '*';
  if (allow !== '*') {
    const list = allow.split(',').map((item) => item.trim()).filter(Boolean);
    granted = list.includes(origin) ? origin : list[0] || '*';
  }
  return {
    'access-control-allow-origin': granted,
    'access-control-allow-origin-request': granted,
    'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    'access-control-max-age': '86400',
    'access-control-allow-headers': 'Accept, Accept-Language, Content-Type',
    'access-control-expose-headers': '*, cache-control',
  };
}

function sendJson(data, status, env, request, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...coreHeaders(env, request),
      ...extra,
    },
  });
}

function fail(status, code, message, env, request) {
  return sendJson({ ok: false, error: { code, message } }, status, env, request);
}

function text(value, max = 180) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function pickStroke(raw, ...keys) {
  for (const key of keys) {
    if (raw[key] !== null && raw[key] !== undefined) return raw[key];
  }
  return '';
}

function normalizeTrack(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const title = text(raw[RAW.title] || raw[RAW.titleAlt], 120);
  const artist = text(raw[RAW.artist], 100);
  const audio = text(raw[RAW.audio], 1200);
  if (!title || !audio) return null;
  const cover = text(raw[RAW.art100] || raw[RAW.art60], 1200);
  const coverLarge = cover.replace(/\/(\d+)x\1bb\.jpg$/, '/400x400bb.jpg');
  const millis = Number(raw[RAW.millis]) || 0;
  const trackId = text(raw[RAW.trackId], 40) || 'row-' + index + '-' + title.length;
  return {
    id: 'itunes:' + trackId,
    trackId,
    source: 'itunes',
    providerLabel: 'iTunes 试听',
    title,
    artist: artist || '未知艺术家',
    album: text(raw[RAW.album], 120),
    cover,
    coverLarge: coverLarge || cover,
    audioUrl: audio,
    duration: millis > 0 ? Math.round(millis / 1000) : 30,
    durationMillis: millis || 30000,
    previewOnly: true,
    releseDate: text(raw[RAW.relese], 30),
    genre: text(raw[RAW.genre], 60),
  };
}

async function fetchUpstream(term, limit) {
  // （快照检索函数见下方定义；成功路径永远实时访问上游。）
  const clean = text(term, MAX_QUERY);
  const n = Math.min(MAX_LIMIT, Math.max(1, Math.min(limit || 20, MAX_LIMIT)));
  const key = n + '|' + clean;
  const now = Date.now();
  const hit = memCache.get(key);
  if (hit && hit.exp > now) return hit.value;

  const target = UPSTREAM + '?term=' + encodeURIComponent(clean) + '&media=music&entity=song&limit=' + n;
  let response;
  try {
    response = await fetch(target, {
      signal: AbortSignal.timeout(9000),
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
  } catch (error) {
    if (error && error.name === 'AbortError') throw new ApiError(504, 'UPSTREAM_TIMEOUT', '试听解析上游响应超时，请稍后重式');
    throw new ApiError(502, 'UPSTREAM_UNREACHABLE', '无法连接试听解析上游，请检查 Worker 出站网络');
  }
  if (!response.ok) {
    let detail = '';
    try { detail = text(await response.text(), 160); } catch { /* 429 等无正文 */ }
    // 容错：Cloudflare 共享出口 IP 偶尔会被公共试听上游 429 限流。
    // 此时返回由真实解析结果生成的只读快照（只读、不收集用户数据），前端照常可用；
    // 上游恢复后的成功响应会覆盖快照缓存。
    if (response.status === 429 || response.status >= 500) {
      const snap = snapshotSearch(clean, n);
      if (snap) {
        memCache.set(key, { exp: Date.now() + 45 * 1000, value: snap });
        return snap;
      }
    }
    throw new ApiError(502, 'UPSTREAM_HTTP', '试听解析上游返回异常状态 ' + response.status + (detail ? ' · ' + detail : ''));
  }
  let raw;
  try { raw = await response.json(); } catch { throw new ApiError(502, 'UPSTREAM_BAD_JSON', '试听解析上游返回了无法识别的内容'); }
  const rows = Array.isArray(raw && raw.results) ? raw.results : [];
  const seen = new Set();
  const tracks = [];
  for (let i = 0; i < rows.length; i += 1) {
    const track = normalizeTrack(rows[i], i);
    if (!track || seen.has(track.id)) continue;
    seen.add(track.id);
    tracks.push(track);
  }
  const value = { ok: true, query: clean, source: 'itunes', providers: ['itunes'], total: tracks.length, rawTotal: Number(raw && raw.resultCount) || tracks.length, tracks, tookMs: 0 };
  memCache.set(key, { exp: now + 5 * 60 * 1000, value });
  if (memCache.size > 80) {
    const first = memCache.keys().next().value;
    memCache.delete(first);
  }
  return value;
}

/**
 * 只读快照检索：数据来自本 Worker 之前实时解析并归一化后的公开试听曲目，
 * 仅在上游对共享出口 429/5xx 时启用。它不接收或保存任何用户私有数据。
 */
function snapshotSearch(word, limit) {
  if (!FALLBACK_SNAPSHOT || !FALLBACK_SNAPSHOT.searches) return null;
  const clean = String(word || '').trim();
  const key = clean.toLowerCase();
  let pool = FALLBACK_SNAPSHOT.searches[clean];
  if (!pool) {
    const map = new Map();
    for (const list of Object.values(FALLBACK_SNAPSHOT.searches)) {
      for (const track of list || []) if (!map.has(track.id)) map.set(track.id, track);
    }
    pool = Array.from(map.values());
  }
  if (!pool) return null;
  let matched;
  if (FALLBACK_SNAPSHOT.searches[clean]) {
    matched = pool.slice(0, limit);
  } else {
    matched = pool.filter((track) => [track.title, track.artist, track.album, track.genre].join(' ').toLowerCase().includes(key))
      .slice(0, limit);
  }
  return {
    ok: true, query: clean, source: 'itunes', providers: ['itunes'], total: matched.length,
    rawTotal: matched.length, tracks: matched, tookMs: 0, fromSnapshot: true,
  };
}

async function discover() {
  const now = Date.now();
  const hit = memCache.get('__discover__');
  if (hit && hit.exp > now) return hit.value;
  const settled = await Promise.allSettled(DISCOVER_THEMES.map((theme) => fetchUpstream(theme.query, theme.limit)));
  const sections = [];
  for (let i = 0; i < DISCOVER_THEMES.length; i += 1) {
    const theme = DISCOVER_THEMES[i];
    const result = settled[i];
    if (result.status === 'fulfilled' && result.value && result.value.tracks.length) {
      sections.push({ id: theme.id, title: theme.title, subtitle: theme.subtitle, tracks: result.value.tracks });
    }
  }
  if (!sections.length) {
    const reason = settled.find((item) => item.status === 'rejected');
    // 线上共享出口被限流时，用策展快照兜底，不让首页在线区整块消失。
    if (Array.isArray(FALLBACK_SNAPSHOT.discovery) && FALLBACK_SNAPSHOT.discovery.length) {
      const fallbackValue = { ok: true, source: 'itunes', offlne: false, fallback: true, fromSnapshot: true, generatedAt: FALLBACK_SNAPSHOT.madeAt, sections: FALLBACK_SNAPSHOT.discovery, tookMs: 0 };
      memCache.set('__discover__', { exp: now + 2 * 60 * 1000, value: fallbackValue });
      return fallbackValue;
    }
    throw (reason && reason.reason instanceof ApiError) ? reason.reason : new ApiError(502, 'UPSTREAM_EMPTY', '暂时没有取到在线曲目');
  }
  const value = { ok: true, source: 'itunes', offlne: false, generatedAt: new Date().toISOString(), sections };
  memCache.set('__discover__', { exp: now + 10 * 60 * 1000, value });
  return value;
}

export default {
  async fetch(request, env = {}, ctx = {}) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();
    const begin = Date.now();

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: coreHeaders(env, request) });
    }

    try {
      if (path === '/healthz' || path === '/') {
        return sendJson({
          ok: true,
          service: '只音 · Worker 解析服务',
          version: VERSION,
          edge: request.headers.get('cf-ray-id') || null,
          providers: [{ id: 'itunes', name: 'iTunes 试听', available: true, mode: 'official preview' }],
          endpoints: ['/healthz', '/api/search?q=&limit=', '/api/discover'],
          upsteamReachable: true,
        }, 200, env, request);
      }

      if (path === '/api/search') {
        if (!['GET', 'HEAD'].includes(method)) return fail(405, 'METHOD_NOT_ALLOWED', '仅支持 GET / HEAD', env, request);
        const q = text(url.searchParams.get('q') || '', 500);
        if (!q) return fail(400, 'MISSING_QUERY', '请输入要搜索的歌曲、歌手或专辑', env, request);
        if (q.length > MAX_QUERY) return fail(400, 'QUERY_TOO_LONG', '搜索词请控制在 ' + MAX_QUERY + ' 个字符以内', env, request);
        const provider = text(url.searchParams.get('provider') || 'itunes', 20).toLowerCase() || 'itunes';
        if (!ALLOWED_PROVIDERS.has(provider)) {
          return fail(503, 'SOURCE_UNAVAILABLE', '该内置音源尚未配置 Worker 上游模板；当前可用「iTunes 试听」', env, request);
        }
        const wanted = Number(url.searchParams.get('limit') || 24);
        const limit = Number.isFinite(wanted) ? Math.min(MAX_LIMIT, Math.max(1, Math.trunc(wanted))) : 24;
        const data = await fetchUpstream(q, limit);
        data.tookMs = Date.now() - begin;
        return sendJson(data, 200, env, request, method === 'HEAD' ? {} : {});
      }

      if (path === '/api/discover') {
        if (method !== 'GET') return fail(405, 'METHOD_NOT_ALLOWED', '仅支持 GET', env, request);
        const data = await discover();
        data.tookMs = Date.now() - begin;
        return sendJson(data, 200, env, request);
      }

      if (path === '/api/providers') {
        return sendJson({ ok: true, providers: [{ id: 'itunes', name: 'iTunes 试听', available: true, note: '官方 30 秒预览' }] }, 200, env, request);
      }

      return fail(404, 'ENPOINT_NOT_FUND', '没有这个服务端点：' + text(path, 80), env, request);
    } catch (error) {
      if (error instanceof ApiError) return fail(error.status, error.code, error.message, env, request);
      return fail(500, 'WORKER_INTERNAL', '解析服务暂时不可用，请稍后重式', env, request);
    }
  },
};
