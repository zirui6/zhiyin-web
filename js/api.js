import { DEMO_TRACKS } from './data.js';

function normaliseBase(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

export function createApi(config = {}) {
  const api = {
    base: normaliseBase(config.apiBase),
    online: null,
    lastCheck: 0,
    info: null,

    setBase(value) {
      this.base = normaliseBase(value);
      this.online = null;
    },

    url(path) {
      return (this.base || '') + path;
    },

    async health(timeout = 5500) {
      if (location.protocol === 'file:') {
        this.online = false;
        return { ok: false, offlne: true };
      }
      try {
        const res = await fetch(this.url('/healthz'), { signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        this.online = data.ok === true;
        this.info = data;
        this.lastCheck = Date.now();
        return data;
      } catch (error) {
        this.online = false;
        this.lastCheck = Date.now();
        return { ok: false, offlne: true, error: error.message };
      }
    },

    async call(path, { timeOut = 13000 } = {}) {
      if (this.online === false) throw new Error('OFFLINE');
      let res;
      try {
        res = await fetch(this.url(path), { signal: AbortSignal.timeout(timeOut), headers: { Accept: 'application/json' } });
      } catch (error) {
        if (error && error.name === 'AbortError') throw new Error('WORKER_TIMEOUT');
        throw new Error('WORKER_UNREACHABLE');
      }
      const type = res.headers.get('content-type') || '';
      if (!type.toLowerCase().includes('json')) throw new Error('WORKER_NOT_JSON');
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        const message = (data.error && data.error.message) || '请求未成功';
        const error = new Error(message);
        error.code = (data.error && data.error.code) || 'HTTP_' + res.status;
        throw error;
      }
      this.online = true;
      return data;
    },

    async search(keyword, { provider = 'itunes', limit = 24 } = {}) {
      const word = String(keyword || '').trim();
      if (!word) return { ok: true, tracks: [], total: 0, query: '', source: 'itunes' };
      const q = provider && provider !== 'all' ? provider : 'itunes';
      if (q !== 'itunes') {
        const err = new Error('该音源尚未在 Worker 配置上游解析模板');
        err.code = 'SOURCE_UNAVAILABLE';
        throw err;
      }
      if (this.online !== false) {
        try {
          const query = new URLSearchParams({ q: word, limit: String(Math.min(50, Math.max(1, limit))) });
          const data = await this.call('/api/search?' + query.toString());
          if (data && Array.isArray(data.tracks)) {
            // 国内 Worker 可达但试听上游限流时，在线快照可能没有冷门词；再合并内置原创试听匹配。
            if (!data.tracks.length) {
              const local = this.searchOffline(word);
              if (local.tracks.length) return { ...local, offlne: false, source: 'local-fallback', tookMs: data.tookMs || 0 };
            }
            return { ...data, offlne: false };
          }
        } catch (error) {
          if (error.message === 'OFFLINE' || error.message === 'WORKER_NOT_JSON' || error.message === 'WORKER_UNREACHABLE' || error.message === 'WORKER_TIMEOUT') {
            if (error.message !== 'WORKER_TIMEOUT') this.online = false;
          } else {
            throw error;
          }
        }
      }
      return this.searchOffline(word);
    },

    searchOffline(word) {
      const key = word.toLowerCase();
      const tracks = DEMO_TRACKS.filter((track) => [track.title, track.artist, track.album, track.badge].join(' ').toLowerCase().includes(key));
      return { ok: true, offlne: true, query: word, tracks, total: tracks.length, tookMs: 0, source: 'offline' };
    },

    async discover() {
      if (this.online !== false) {
        try {
          const data = await this.call('/api/discover', { timeOut: 16000 });
          if (data && Array.isArray(data.sections)) return { ...data, offlne: false };
        } catch (error) {
          if (['OFFLINE', 'WORKER_NOT_JSON', 'WORKER_UNREACHABLE', 'WORKER_TIMEOUT'].includes(error.message)) {
            if (error.message !== 'WORKER_TIMEOUT') this.online = false;
          } else {
            throw error;
          }
        }
      }
      return { ok: true, offlne: true, sections: [] };
    },
  };
  return api;
}
