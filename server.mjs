#!/usr/bin/env node
/**
 * 只音 · 本地预览服务器（仅依赖 Node ≥ 20 内置模块）
 * 静态文件 + 把 /healthz、/api/* 原样交给 worker/worker.js 的同一份 fetch 处理。
 * 因此本地看到的行为，与 Cloudflare Worker 线上解析一致。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './worker/worker.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const HOST = '127.0.0.1';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/icn', '.wav': 'audio/wav', '.mp3': 'audio/mp3', '.m4a': 'audio/mp4', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
};

function safeFile(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  const target = path.resolve(ROOT, '.' + decoded);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) return null;
  if (target.includes(path.sep + '.' + path.sep) || /[\/\\]\.(?:git|github|vscode)(?:[\/\\]|$)/i.test(target)) return null;
  return target;
}

function sendFile(req, res, filename) {
  fs.stat(filename, (error, stat) => {
    if (error || !stat.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('404 · 没有这个文件'); return; }
    const ext = path.extname(filename).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const head = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': ext === '.wav' || ext === '.svg' ? 'public, max-age=604800' : 'no-cache', 'x-content-type-options': 'nosnif' };
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m) { res.writeHead(416, { ...head, 'content-range': `bytes */${stat.size}` }); res.end(); return; }
      let start = m[1] === '' ? stat.size - Number(m[2]) : Number(m[1]);
      let end = m[1] === '' || m[2] === '' ? stat.size - 1 : Math.min(Number(m[2]), stat.size - 1);
      if (start < 0) start = 0;
      if (start > end || start >= stat.size) { res.writeHead(416, { ...head, 'content-range': `bytes */${stat.size}` }); res.end(); return; }
      res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${stat.size}`, 'content-length': String(end - start + 1) });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(filename, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { ...head, 'content-length': String(stat.size) });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(filename).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, `http://${req.headers.host || HOST + ':' + PORT}`); } catch { res.writeHead(400); res.end('Bad request'); return; }
  const pathname = url.pathname;
  try {
    if (pathname === '/healthz' || pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS' }); res.end(); return; }
      const request = new Request(url.href, { method: req.method, headers: req.headers });
      const answer = await worker.fetch(request, process.env, {});
      const headers = {};
      answer.headers.forEach((value, key) => { headers[key] = value; });
      res.writeHead(answer.status, headers);
      res.end(await answer.text());
      return;
    }
    if (pathname.startsWith('/worker/') || pathname.startsWith('/tests/') || pathname.startsWith('/.git') || pathname.startsWith('/.github')) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not served in preview'); return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('Method not allowed'); return; }
    const filename = safeFile(pathname === '/' ? '/index.html' : pathname);
    if (!filename) { res.writeHead(400); res.end('Bad path'); return; }
    sendFile(req, res, filename);
  } catch (error) {
    if (!res.writeHeadSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Server error: ' + error.message);
  }
});
server.listen(PORT, HOST, () => {
  console.log(`只音网页版 · http://${HOST}:${PORT}/`);
  console.log(`Worker 解析服务同源挂载于 /api/*，健康检查 /healthz`);
});
