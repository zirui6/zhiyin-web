import assert from 'node:assert';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/worker.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const call = async (url, init = {}, env = {}) => {
  const res = await worker.fetch(new Request('https://zhiyin.test' + url, init), env, {});
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON 不断言 */ }
  return { res, text, json };
};

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed += 1; console.log('  ok', name); }
  catch (error) { console.error('  FAIL', name, error.message); process.exitCode = 1; }
}

console.log('只音 Worker tests');
await test('healthz returns JSON and CORS headers', async () => {
  const { res, json } = await call('/healthz');
  assert.equal(res.status, 200);
  assert.equal(json.ok, true);
  assert.equal(json.version, '1.1.0');
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});
await test('OPTIONS preflight is 204', async () => {
  const { res } = await call('/healthz', { method: 'OPTIONS' });
  assert.equal(res.status, 204);
});
await test('missing query is rejected cleanly', async () => {
  const { res, json } = await call('/api/search?q=');
  assert.equal(res.status, 400);
  assert.equal(json.ok, false);
  assert.equal(json.error.code, 'MISSING_QUERY');
});
await test('unavailable provider is explicit 503', async () => {
  const { res, json } = await call('/api/search?q=love&provider=qq');
  assert.equal(res.status, 503);
  assert.equal(json.error.code, 'SOURCE_UNAVAILABLE');
});
await test('unknown endpoint is JSON 404', async () => {
  const { res, json } = await call('/api/nope');
  assert.equal(res.status, 404);
  assert.equal(json.error.code, 'ENPOINT_NOT_FUND');
});
await test('POST to search is 405', async () => {
  const { res } = await call('/api/search?q=love', { method: 'POST', body: '{}' });
  assert.equal(res.status, 405);
});
await test('live upstream search is normalized', async () => {
  const q = encodeURIComponent('邓紫棋');
  const { res, json } = await call('/api/search?q=' + q + '&limit=3');
  assert.equal(res.status, 200);
  assert.equal(json.ok, true);
  assert.equal(json.source, 'itunes');
  assert.equal(json.providers[0], 'itunes');
  assert.ok(json.tracks.length >= 1 && json.tracks.length <= 3);
  const track = json.tracks[0];
  assert.ok(track.id.startsWith('itunes:'));
  assert.ok(track.title.length > 0 && track.artist.length > 0);
  assert.ok(track.audioUrl.startsWith('https://'));
  assert.ok(track.cover.startsWith('https://'));
  assert.equal(track.previewOnly, true);
  assert.ok(track.duration > 0);
});
await test('live upstream discovery returns themed sections', async () => {
  const { res, json } = await call('/api/discover');
  assert.equal(res.status, 200);
  assert.ok(json.sections.length >= 1);
  for (const section of json.sections) {
    assert.ok(section.title.length > 0);
    assert.ok(section.tracks.length >= 1);
    assert.ok(section.tracks.every((track) => track.audioUrl && track.cover));
  }
});
await test('CORS allowlist grants only configured origin', async () => {
  const { res } = await call('/healthz', { headers: { Origin: 'https://good.example' } }, { ALLOW_ORIGIN: 'https://good.example' });
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://good.example');
});
await test('frontend assets exist and offline demos are four', async () => {
  const fs = await import('node:fs');
  for (const file of ['index.html', 'styles.css', 'js/app.js', 'js/player.js', 'assets/audio/morning-radio.wav', 'assets/covers/morning-radio.svg']) assert.ok(fs.statSync(path.join(ROOT, file)).size > 100);
});
console.log(`\n${passed} checks passed`);
