import { icon, equalizer, logoMark } from './icons.js';
import {
  DEMO_TRACKS, PLAYLISTS, ARTISTS, HOT_QUERIES, PROVIDERS, DISCOVER_SECTIONS, moodFilters, demoPlaylist, localDemoTracks,
} from './data.js';
import { createStore, readLocalTracks, putLocalTrack, readLocalTrack, deleteLocalTrack } from './store.js';
import { createApi } from './api.js';
import { createPlayer } from './player.js';

const app = document.querySelector('#app');
const audio = document.querySelector('#audio');
const view = () => document.querySelector('#view');
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const $ = (selector, root = document) => root.querySelector(selector);

let store;
let api;
let player;
let backgroundTimer = null;
let errorStreak = 0;

const state = {
  route: 'discover',
  mood: '全部',
  trackCache: new Map(DEMO_TRACKS.map((track) => [track.id, track])),
  discovery: [],
  discoveryTracks: [],
  discoveryLoading: true,
  discoveryError: null,
  search: { query: '', provider: 'itunes', loading: false, tracks: [], error: null, offlne: false, tookMs: 0, total: 0, active: false },
  playlistView: { id: '', loading: false, tracks: [], offlne: false, warning: '', active: false },
  loculs: [],
  connected: null,
  localLoading: false,
};

const CONFIG = window.ZHIYIN_CONFIG || {};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

const ACENTS = ['#4f9ded', '#e99a6e', '#66b5aa', '#8b80e8', '#d97f9c', '#d8a44e'];
function toneFor(track) {
  if (track.accent) return track.accent;
  let sum = 0;
  for (const c of String(track.title || '')) sum += c.charCodeAt(0);
  return ACENTS[sum % ACENTS.length];
}

function isLiked(id) { return store.isLiked(id); }

function qualityName(key) {
  return ({ standard: '标准音质', high: '较高音质', lossless: '无损音质', master: '母带音质' }[key] || '较高音质');
}

function sourceName(track) {
  if (track.source === 'demo') return '内置试听';
  if (track.source === 'local') return '本地文件';
  return 'iTunes 试听';
}

function rememberTracks(tracks) {
  for (const track of tracks || []) state.trackCache.set(track.id, track);
}

function coverMarkup(track, extra = '') {
  const primary = track.coverLarge || track.artwork || track.art || track.cover;
  const fallback = track.cover && track.cover !== primary ? track.cover : '';
  if (primary) {
    return `<span class="cover ${extra}" style="--accent:${toneFor(track)}">
      <img src="${esc(primary)}" ${fallback ? `data-fallback-src="${esc(fallback)}"` : ''} alt="" loading="lazy" draggable="false">
      <span class="cover-fallback"><b>${esc(String(track.title || '?').slice(0, 1))}</b></span>
    </span>`;
  }
  return `<span class="cover cover--type ${extra}" style="--accent:${toneFor(track)}">
    <span class="cover-fallback"><b>${esc(String(track.title || '?').slice(0, 1))}</b><small>只音</small></span>
  </span>`;
}

function heartButton(track, action = 'like-track') {
  const liked = isLiked(track.id);
  return `<button type="button" class="icon-button like-button ${liked ? 'is-liked' : ''}" data-action="${action}" data-id="${esc(track.id)}" aria-label="${liked ? '取消收藏' : '收藏到我喜欢'}" title="${liked ? '取消收藏' : '收藏到我喜欢'}">${icon(liked ? 'heartFill' : 'heart')}</button>`;
}

function trackRow(track, index, opts = {}) {
  const current = player && player.current && player.current.id === track.id;
  const liked = isLiked(track.id);
  const listAttr = opts.listKey ? `data-list="${opts.listKey}"` : '';
  const rowBadge = opts.isSmall
    ? `<span class="source-pill source-pill--${track.source || 'itunes'}">${sourceName(track)}</span>`
    : `<span class="source-pill source-pill--${track.source || 'itunes'}">${sourceName(track)}</span>${track.previewOnly ? '<span class="mini-tag">30s</span>' : ''}`;
  return `<div class="track-row ${current ? 'is-current' : ''} ${opts.isSmall ? 'track-row--compact' : ''}" data-track-row="${esc(track.id)}" style="--accent:${toneFor(track)}">
    <button type="button" class="row-play" data-action="play-track" data-id="${esc(track.id)}" ${listAttr} aria-label="播放 ${esc(track.title)}">${icon(current && player.playing ? 'pause' : 'play')}</button>
    <span class="row-index">${String((index || 0) + 1).padStart(2, '0')}</span>
    ${coverMarkup(track, 'row-cover')}
    <div class="row-main">
      <h4 class="row-title">${esc(track.title)} ${current ? '<span class="now-dot"><i></i><i></i><i></i></span>' : ''}</h4>
      <p class="row-sub">${esc(track.artist)}${opts.isSmall ? ` <i>·</i> ${esc(track.album)}` : ''}</p>
    </div>
    ${opts.isSmall ? `<div class="row-badge">${rowBadge}</div>` : `<div class="row-album">${opts.hideAlbum ? '' : esc(track.album || (track.source === 'demo' ? '只音原创试听' : '—'))}</div><div class="row-badge">${rowBadge}</div>`}
    <button type="button" class="icon-button like-button ${liked ? 'is-liked' : ''}" data-action="like-track" data-id="${esc(track.id)}" aria-label="${liked ? '取消收藏' : '收藏'}" title="${liked ? '取消收藏' : '收藏'}">${icon(liked ? 'heartFill' : 'heart')}</button>
    <span class="row-dur">${track.source === 'local' ? '本地' : formatTime(track.duration || 0)}</span>
  </div>`;
}

function sectionHead(kicker, title, sub, action = '') {
  return `<div class="section-head"><div><span class="section-kicker">${kicker}</span><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${action || ''}</div>`;
}

// ------------------------------------------------------------------
// 骨架：侧栏 / 顶栏 / 内容区 / 右侧播放器
// ------------------------------------------------------------------
function mountShell() {
  app.innerHTML = `
  <div class="shell">
    <aside class="sidebar" aria-label="主导航">
      <a class="brand" href="#/discover" aria-label="只音首页">
        ${logoMark(44)}
        <span class="brand-copy"><strong>只音</strong><small>ZHIYIN MUSIC</small></span>
      </a>
      <div class="side-scroll">
        <p class="nav-caption">发现</p>
        <nav class="nav-group" aria-label="发现">
          <a class="nav-item" data-nav="discover" href="#/discover">${icon('home')}<span>推荐</span></a>
          <a class="nav-item" data-nav="playlists" href="#/playlists">${icon('list')}<span>歌单广场</span></a>
          <a class="nav-item" data-nav="artists" href="#/artists">${icon('mic')}<span>歌手广场</span></a>
        </nav>
        <p class="nav-caption">我的音乐</p>
        <nav class="nav-group" aria-label="我的音乐">
          <a class="nav-item" data-nav="favorites" href="#/favorites">${icon('heart')}<span>收藏</span><em class="nav-count" id="favCount">0</em></a>
          <a class="nav-item" data-nav="local" href="#/local">${icon('folder')}<span>本地音乐</span><em class="nav-count game" id="localCount">0</em></a>
        </nav>
        <div id="myPlaylists"></div>
      </div>
      <div class="side-bottom">
        <div class="side-tonight">
          <div class="side-tonight-top"><span class="side-mini-art"><img src="assets/covers/morning-radio.svg" alt="" draggable="false"></span><span>${equalizer('eq--soft')}</span></div>
          <strong>今日试听 · 离线可播</strong>
          <small>4 首原创合成曲目，随时开始一段安静。</small>
          <button type="button" class="side-demo-btn" data-action="play-demo">${icon('play')} 播放试听</button>
        </div>
        <nav class="nav-group" aria-label="偏好">
          <a class="nav-item" data-nav="settings" href="#/settings">${icon('settings')}<span>设置</span></a>
        </nav>
        <div class="con-status" id="conStatus"><i></i><span>正在检测 Worker…</span></div>
      </div>
    </aside>

    <div class="center">
      <header class="topbar">
        <div class="page-heading"><span id="pageKicker">只音 · 今日</span><h1 id="pageTitle">推荐</h1></div>
        <form class="searchbox" id="searchForm" role="search" autocomplate="off">
          ${icon('search')}
          <input id="searchInput" name="q" type="search" autocomplate="off" spellcheck="false" placeholder="搜索歌曲、歌手、专辑或歌单…" aria-label="搜索歌曲、歌手、专辑或歌单">
          <kbd>Ctrl K</kbd>
        </form>
        <div class="top-actions">
          <button type="button" class="round-button" data-action="toast-note" aria-label="消息" title="消息">${icon('bell')}<i class="noti-dot"></i></button>
          <button type="button" class="avatar-button" data-action="go-settings" aria-label="打开设置" title="只音 · 设置">只</button>
        </div>
      </header>
      <main class="view" id="view" tabindex="-1"></main>
    </div>

    <aside class="player-pane" id="playerPane" aria-label="正在播放"></aside>
  </div>`;
  $$('.nav-item', app).forEach((a) => a.addEventListener('click', () => closeSmallOverlay()));
}

function closeSmallOverlay() { /* 哈希路由会自动切换内容区 */ }

function updateChrome(meta = {}) {
  const titles = {
    discover: ['只音 · 今日', '推荐'], playlists: ['发现', '歌单广场'], artists: ['发现', '歌手广场'],
    favorites: ['我的音乐', '收藏'], local: ['我的音乐', '本地音乐'], settings: ['偏好', '设置'],
    search: ['搜索', '搜索结果'], playlist: ['歌单', meta.title || '歌单'],
  };
  const pair = titles[state.route] || titles.discover;
  $('#pageKicker').textContent = meta.kicker || pair[0];
  $('#pageTitle').textContent = meta.title || pair[1];
  $$('[data-nav]', app).forEach((a) => {
    const on = a.getAttribute('data-nav') === state.route || (state.route === 'playlist' && a.getAttribute('data-nav') === 'playlists');
    a.className = 'nav-item' + (on ? ' is-acteve' : '');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('#favCount').textContent = String(store.state.favorites.length);
  $('#localCount').textContent = String(state.loculs.length);
  $('#localCount').classList.toggle('is-visible', state.loculs.length > 0);
  $('#favCount').classList.toggle('is-visible', store.state.favorites.length > 0);
  renderMyPlaylists();
}

function renderMyPlaylists() {
  const box = $('#myPlaylists');
  if (!box) return;
  const lists = store.state.playlists || [];
  if (!lists.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<p class="nav-caption">我的自建歌单</p><nav class="nav-group" aria-label="我的自建歌单">${lists.map((item) => `<a class="nav-item nav-item--mine" href="#/me?tlp=${esc(item.id)}">${icon('disc')}<span>${esc(item.title)}</span><em class="nav-count">${item.tracks.length}</em></a>`).join('')}</nav>`;
}

function updateConnectionUi() {
  const el = $('#conStatus');
  if (!el) return;
  const on = api.online === true;
  el.className = 'con-status ' + (on ? 'is-on' : (api.online === false ? 'is-off' : 'is-wait'));
  el.innerHTML = `<i></i><span>${on ? 'Worker 已连接 · 在线试听可用' : (state.connected === null ? '正在检测 Worker…' : '离线试听模式 · 可正常播放')}</span>`;
  const set = $('.settings-con', view());
  if (set) renderSettingsView();
}

// ------------------------------------------------------------------
// 推荐页
// ------------------------------------------------------------------
function homeHero() {
  return `<section class="hero">
    <span class="hero-blob hero-blob--one"></span><span class="hero-blob hero-blob--two"></span><span class="hero-blob hero-blob--three"></span>
    <div class="hero-copy">
      <span class="hero-eyebrow">${icon('spark')} 只音 · 每日心动</span>
      <h2>让世界安静下来，<br><em>只听喜欢的声音。</em></h2>
      <p>从清晨的第一束光，到深夜的最后一班车。这里没有喧闹的推送，只有刚好合你心意的旋律。</p>
      <div class="hero-cactions">
        <button type="button" class="btn btn--primary" data-action="play-demo">${icon('play')} 播放今日试听</button>
        <button type="button" class="btn btn--glass" data-action="discover-playlists">探索歌单 ${icon('arrow')}</button>
      </div>
      <div class="hero-meta"><span><i class="dot dot--blue"></i>4 首原创试听 · 离线可播</span><span><i class="dot dot--warm"></i>在线曲库 30 秒试听</span></div>
    </div>
    <div class="hero-art" aria-hidden="true">
      <span class="hero-orbit hero-orbit--one"></span><span class="hero-orbit hero-orbit--two"></span>
      <div class="hero-card hero-card--back"><img src="assets/covers/ocean-wind.svg" alt="" draggable="false"></div>
      <div class="hero-card hero-card--mid"><img src="assets/covers/nite-train.svg" alt="" draggable="false"></div>
      <div class="hero-card hero-card--front"><img src="assets/covers/morning-radio.svg" alt="" draggable="false"><span class="hero-label"><i>${equalizer('eq--blue')}</i>只音精选</span></div>
      <span class="hero-note hero-note--one">♪</span><span class="hero-note hero-note--two">♫</span>
    </div>
    <div class="hero-wave" aria-hidden="true">${Array.from({ length: 58 }, (_, i) => `<i style="--h:${18 + Math.abs(Math.sin(i * 0.61)) * 65 + Math.sin(i * 0.21) * 12}%;--d:${(i % 9) * 0.12}s"></i>`).join('')}</div>
  </section>`;
}

function homeDemoPanel() {
  return `<section class="panel demo-panel">
    ${sectionHead('ORIGINEL SYSTEM', '今日试听', '只音试音室原创合成 · 不依赖网络', `<button type="button" class="text-link" data-action="play-demo">${icon('play')} 播放全部</button>`)}
    <div class="demo-list">${DEMO_TRACKS.map((track, i) => trackRow(track, i, {listKey: 'demo', isSmall: true})).join('')}</div>
    <div class="demo-foot">${icon('spark')}<span>四段可循环的原创试听音乐，支持拖动进度、循环、歌单连播与系统媒体控制。</span></div>
  </section>`;
}

function homePortals() {
  return `<div class="portals">
    <button type="button" class="portal portal--lists" data-action="discover-playlists">
      <span class="portal-copy"><small>PLYLISTS</small><strong>歌单广场</strong><span>按心情，找到对的旋律</span><em>进入歌单 ${icon('arrowUpRight')}</em></span>
      <span class="portal-art portal-art--stack" aria-hidden="true"><i></i><i></i><i></i></span>
    </button>
    <button type="button" class="portal portal--artists" data-action="discover-artists">
      <span class="portal-copy"><small>ARTISTS</small><strong>歌手广场</strong><span>认识声音背后的名字</span><em>发现歌手 ${icon('arrowUpRight')}</em></span>
      <span class="portal-art portal-art--faces" aria-hidden="true"><i>G</i><i>T</i><i>J</i></span>
    </button>
  </div>`;
}

function moodCard(pl, index = 0) {
  return `<button type="button" class="mood-card" data-action="open-playlist" data-id="${pl.id}" style="--stagger:${index}">
    <span class="mood-art ${pl.art}">
      <span class="mood-stamp"><i></i>只音歌单</span>
      <span class="mood-glyph">${pl.glyph}</span>
      <span class="mood-volume">VOL. ${String(index + 1).padStart(2, '0')}</span>
      <span class="mood-ring"></span>
      <span class="mood-play">${icon('play')}</span>
    </span>
    <span class="mood-info"><span class="mood-top"><strong>${pl.title}</strong><em>${pl.tag}</em></span><small>${pl.sub}</small><span class="mood-meta">${icon('headphone')} ${pl.plays} 次聆听</span></span>
  </button>`;
}

function homePlaylistRail() {
  return `<section class="home-section">
    ${sectionHead('PLYLIST EDIT', '歌单灵感', '八张编辑歌单，从夜晚到晴天', `<a class="text-link" href="#/playlists">查看全部 ${icon('arrow')}</a>`)}
    <div class="mood-grid mood-grid--four">${PLAYLISTS.slice(0, 4).map(moodCard).join('')}</div>
  </section>`;
}

function renderOnlineArea() {
  const box = $('#onlineArea');
  if (!box) return;
  if (state.discoveryLoading) {
    box.innerHTML = `<section class="home-section online-section">
      ${sectionHead('ONLINE FEED', '在线速递', '正在通过只音 Worker 调入公共试听曲库…')}
      <div class="online-rail">${Array.from({length: 5}, () => `<div class="song-card song-card--sceleton"><span class="sk sk--art"></span><span class="sk sk--title"></span><span class="sk sk--sub"></span></div>`).join('')}</div>
    </section>`;
    return;
  }
  if (state.discoveryError) {
    box.innerHTML = `<section class="home-section online-section">
      ${sectionHead('ONLINE FEED', '在线速递', '公共试听曲库暂时没有回答')}
      <div class="offline-card offline-card--warm">${icon('cloud')}<div><strong>在线曲库这次没有响应</strong><p>${esc(state.discoveryError)}。内置试听曲目不受影响，稍后可以再式。</p></div><button type="button" class="btn btn--soft" data-action="retry-discovery">重新连接</button></div>
    </section>`;
    return;
  }
  if (!state.discovery.length) {
    const connText = state.connected === null ? '正在连接 Worker…' : '未检测到 Worker 服务，已为你开启离线试听模式';
    box.innerHTML = `<section class="home-section online-section">
      ${sectionHead('ONLINE FEED', '在线速递', '接入 Worker 后，这里会实时出现公共试听曲库')}
      <div class="offline-card">${icon('cloud')}<div><strong>${connText}</strong><p>播放内置试听不需要服务器；在线搜索、歌单拉取等解析工作由 Cloudflare Worker 完成。运行 <code>node server.mjs</code> 或到设置填写 Worker 地址即可打开在线曲库。</p></div><a class="btn btn--soft" href="#/settings">${icon('settings')} 查看 Worker 设置</a></div>
    </section>`;
    return;
  }
  box.innerHTML = state.discovery.map((section, si) => `<section class="home-section online-section">
    ${sectionHead(si === 0 ? 'ONLINE FEED' : 'CURETED ONLIINE', esc(section.title), esc(section.subtitle), `<span class="worker-pill">${icon('cloud')} Worker 解析 · iTunes 试听</span>`)}
    <div class="online-rail">${section.tracks.slice(0, 7).map((track, i) => songCard(track, si === 0 ? i : 0)).join('')}</div>
  </section>`).join('');
}

function songCard(track, index = 0) {
  const current = player.current && player.current.id === track.id;
  return `<button type="button" class="song-card ${current ? 'is-current' : ''}" data-action="play-track" data-id="${esc(track.id)}" data-list="discover">
    <span class="song-art">${coverMarkup(track, 'song-cover')}<span class="song-play">${icon(current && player.playing ? 'pause' : 'play')}</span><span class="song-rank">${String(index + 1).padStart(2, '0')}</span></span>
    <span class="song-copy"><strong title="${esc(track.title)}">${esc(track.title)}</strong><small>${esc(track.artist)}</small></span>
    <span class="song-foot"><span>${esc(track.genre || 'iTunes')}</span><em>${formatTime(track.duration)}</em></span>
  </button>`;
}

function renderDisoverView() {
  view().innerHTML = `${homeHero()}
    <div class="home-grid">${homeDemoPanel()}${homePortals()}</div>
    ${homePlaylistRail()}
    <div id="onlineArea"></div>
    <footer class="page-foot"><span>${logoMark(22)} 只音网页版 · v4.4.2 Web Recreation</span><span>音乐来自公开试听接口与内置原创合成 · 版权归原权利人所有</span></footer>`;
  renderOnlineArea();
}

// ------------------------------------------------------------------
// 歌单广场 / 歌单详情
// ------------------------------------------------------------------
function renderPlaylistsView() {
  const shown = state.mood === '全部' ? PLAYLISTS : PLAYLISTS.filter((p) => p.tag === state.mood);
  view().innerHTML = `<div class="view-intro">
      <span class="intro-eyebrow">${icon('spark')} 只音编辑部 · 按心情策展</span>
      <h2>每一种情绪，都有一张歌单接着。</h2>
      <p>从夜色到晴空，从爵士午后到专注时的一段轻电子。选一种此刻的心情，让音乐替你往下说。</p>
    </div>
    <div class="filter-bar">${moodFilters.map((mood) => `<button type="button" class="filter-chip ${state.mood === mood ? 'is-acteve' : ''}" data-action="set-mood" data-mood="${mood}">${mood}</button>`).join('')}</div>
    <div class="mood-grid">${shown.map(moodCard).join('')}</div>`;
}

function playlistsArtLarge(pl) {
  return `<div class="mood-art ${pl.art} detail-art"><span class="mood-stamp"><i></i>只音歌单</span><span class="mood-glyph">${pl.glyph}</span><span class="mood-volume">EDITOR'S PLYLIST</span><span class="mood-ring"></span></div>`;
}

async function openPlaylist(pl) {
  state.route = 'playlist';
  state.playlistView = { id: pl.id, loading: true, tracks: [], offlne: false, warning: '', active: true };
  updateChrome({ kicker: '歌单 · ' + pl.tag, title: pl.title });
  renderPlaylistView(pl);
  let results = [];
  let offlne = false;
  let warning = '';
  try {
    const res = await api.search(pl.query, { provider: 'itunes', limit: pl.limit || 16 });
    results = res.tracks || [];
    offlne = Boolean(res.offlne);
    if (offlne) warning = 'Worker 未连接，当前以内置原创试听曲目组成这张歌单。';
  } catch (error) {
    warning = '在线曲库暂时未响应（' + esc(error.message) + '），先以内置试听曲目代替。';
  }
  if (!results.length) {
    results = localDemoTracks(pl.demoIds);
    offlne = true;
    if (!warning) warning = '该主题暂时没有返回在线曲目，已以内置试听曲目代替。';
  }
  rememberTracks(results);
  if (!state.playlistView.active || state.playlistView.id !== pl.id) return;
  state.playlistView = { id: pl.id, loading: false, tracks: results, offlne, warning, active: true };
  renderPlaylistView(pl);
}

function renderPlaylistView(pl) {
  const info = state.playlistView.id === pl.id ? state.playlistView : { loading: true, tracks: [], offlne: false, warning: '' };
  const tracks = info.tracks;
  let listMarkup;
  if (info.loading) {
    listMarkup = Array.from({ length: 6 }, () => `<div class="row-sceleton"><span class="sk sk--round"></span><span class="sk sk--row"></span><span class="sk sk--short"></span></div>`).join('');
  } else {
    listMarkup = tracks.map((track, i) => trackRow(track, i, { listKey: 'playlist' })).join('');
  }
  view().innerHTML = `<a class="back-link" href="#/playlists">${icon('prev')} 返回歌单广场</a>
    <section class="playlist-hero">
      ${playlistsArtLarge(pl)}
      <div class="playlist-copy">
        <span class="intro-eyebrow">${icon('spark')} 只音策展歌单 · ${pl.tag}</span>
        <h2>${pl.title}</h2>
        <p class="playlist-sub">${pl.sub}</p>
        <p class="playlist-desc">${pl.desc}</p>
        <div class="playlist-tags"><span>${icon('list')} ${info.loading ? '调入曲目…' : tracks.length + ' 首'}</span><span>${icon('headphone')} ${pl.plays} 次聆听</span><span>${info.offlne ? '离线试听' : '在线试听 · 30s 预览'}</span></div>
        <div class="playlist-actions">
          <button type="button" class="btn btn--primary" data-action="play-playlist" ${info.loading || !tracks.length ? 'disabled' : ''}>${icon('play')} 播放全部</button>
          <button type="button" class="btn btn--ghost" data-action="shuffle-playlist" ${info.loading || !tracks.length ? 'disabled' : ''}>${icon('shuffle')} 随机播放</button>
        </div>
      </div>
    </section>
    ${info.warning ? `<div class="notice-line">${icon('info')} ${info.warning}</div>` : ''}
    <section class="panel track-panel">
      <div class="track-panel-head"><span>#</span><span>标题 / 歌手</span><span>专辑</span><span>来源</span><span></span><span>时长</span></div>
      <div class="track-list">${listMarkup}</div>
    </section>
    <p class="page-note">${icon('info')} 在线曲目为公共试听接口返回的 30 秒预览片段，并非完整歌曲；入库与全曲播放请支持正版音乐平台。</p>`;
  updateRowPlayStates();
}

// ------------------------------------------------------------------
// 歌手广场 / 收藏 / 本地
// ------------------------------------------------------------------
function renderArtistsView() {
  view().innerHTML = `<div class="view-intro">
      <span class="intro-eyebrow">${icon('mic')} 只音人物志 · 声音背后</span>
      <h2>记住那些，让耳朵停下来的声音。</h2>
      <p>点一位歌手，看看公共试听曲库中与 TA 相关的曲目。</p>
    </div>
    <div class="artist-grid">${ARTISTS.map((artist, i) => `<button type="button" class="artist-card" data-action="artist-search" data-q="${esc(artist.query)}">
      <span class="artist-number">${String(i + 1).padStart(2, '0')}</span>
      <span class="artist-avatar ${artist.tone}"><i>${artist.initial}</i><span class="artist-ring"></span></span>
      <span class="artist-copy"><strong>${esc(artist.name)}</strong><small>${esc(artist.subtitle)}</small><em>${icon('headphone')} ${artist.listeners} 人在听</em></span>
      <span class="artist-go">${icon('arrowUpRight')}</span>
    </button>`).join('')}</div>
    <p class="page-note">${icon('info')} 歌手卡片为编辑精选入口；在线曲目来自公共试听目录，名称与可用性以接口返回为准。</p>`;
}

function favoritesList() { return store.state.favorites; }

function renderFavoritesView() {
  const lists = favoritesList();
  if (!lists.length) {
    view().innerHTML = `<div class="empty-state"><span class="empty-orbit"><i></i><i></i>${icon('heart')}</span>
      <span class="intro-eyebrow">${icon('heart')} 我的收藏</span><h2>把心动的旋律，留在这里。</h2>
      <p>在歌曲旁点一下心形图标，喜欢的声音就会出现在这里。收藏保存在本机浏览器，不会上传到任何服务器。</p>
      <div class="empty-actions"><a class="btn btn--primary" href="#/discover">${icon('home')} 去发现好音乐</a><a class="btn btn--soft" href="#/playlists">逛逛歌单广场</a></div></div>`;
    return;
  }
  view().innerHTML = `<div class="collection-head"><div><span class="intro-eyebrow">${icon('heartFill')} 我的收藏</span><h2>喜欢的声音 <small>${lists.length} 首</small></h2><p>收藏保存在本机浏览器；点播放可以从第一首开始连播。</p></div>
    <button type="button" class="btn btn--primary" data-action="play-favorites">${icon('play')} 播放全部收藏</button></div>
    <section class="panel track-panel"><div class="track-panel-head"><span>#</span><span>标题 / 歌手</span><span>专辑</span><span>来源</span><span></span><span>时长</span></div><div class="track-list">${lists.map((track, i) => trackRow(track, i, { listKey: 'favorites' })).join('')}</div></section>`;
  updateRowPlayStates();
}

function localTrackFromRow(row) {
  return { id: 'local:' + row.id, localKey: row.id, source: 'local', title: row.title, artist: row.artist, album: '本地导入', duration: row.duration || 0, fileSize: row.size || 0, accent: '#5aa6ed', badge: '本地文件' };
}

function renderLocalsView() {
  const rows = state.loculs;
  view().innerHTML = `<div class="collection-head"><div><span class="intro-eyebrow">${icon('folder')} 本地音乐</span><h2>放自己的声音进来 <small>${rows.length} 个文件</small></h2><p>支持 MP3、M4A、WAV、FLAC、OGG 等浏览器可播格式。音频只保存在本机 IndexedDB，不会上传 Worker。</p></div></div>
    <input type="file" id="localInput" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg" multiple hidden>
    <div class="local-drop" id="localDrop" data-action="local-pick">
      <span class="local-drop-art">${icon('upload')}</span>
      <div><strong>把音频文件拖到这里，或点击选择</strong><p>可一次选择多个文件；文件名写作「歌手 - 歌名」会自动拆开显示。</p></div>
      <button type="button" class="btn btn--primary" data-action="local-pick">${icon('plus')} 选择音频文件</button>
    </div>
    ${state.localLoading ? '<div class="notice-line">正在写入本机曲库…</div>' : ''}
    ${rows.length ? `<section class="panel track-panel"><div class="track-panel-head"><span>#</span><span>标题 / 歌手</span><span>来源</span><span></span><span>大小</span></div><div class="track-list">${rows.map((row, i) => localRowMarkup(localTrackFromRow(row), i)).join('')}</div></section>` : `<div class="empty-state empty-state--small"><span class="empty-orbit empty-orbit--folder">${icon('folder')}</span><h2>本地曲库还是空的</h2><p>添加几首自己常听的音乐，断网时也能在只音里接着播。</p></div>`}
    <p class="page-note">${icon('info')} 为保护隐私，本地文件只留在当前浏览器；清理站点数据会同时移除它们。</p>`;
  state.loculs.forEach((row) => state.trackCache.set('local:' + row.id, localTrackFromRow(row)));
  updateRowPlayStates();
}

function localRowMarkup(track, index) {
  const current = player.current && player.current.id === track.id;
  return `<div class="track-row ${current ? 'is-current' : ''}" data-track-row="${esc(track.id)}" style="--accent:${toneFor(track)}">
    <button type="button" class="row-play" data-action="play-track" data-id="${esc(track.id)}" data-list="loculs" aria-label="播放 ${esc(track.title)}">${icon(current && player.playing ? 'pause' : 'play')}</button>
    <span class="row-index">${String(index + 1).padStart(2, '0')}</span>
    ${coverMarkup(track, 'row-cover')}
    <div class="row-main"><h4 class="row-title">${esc(track.title)} ${current ? '<span class="now-dot"><i></i><i></i><i></i></span>' : ''}</h4><p class="row-sub">${esc(track.artist)} <i>·</i> 仅保存在本机</p></div>
    <span class="source-pill source-pill--local">本地文件</span>
    <button type="button" class="icon-button like-button ${isLiked(track.id) ? 'is-liked' : ''}" data-action="like-track" data-id="${esc(track.id)}" aria-label="收藏">${icon(isLiked(track.id) ? 'heartFill' : 'heart')}</button>
    <span class="row-dur">${track.fileSize ? formatSize(track.fileSize) : '本地'}</span>
    <button type="button" class="icon-button remove-local" data-action="remove-local" data-id="${esc(track.id)}" aria-label="从本地曲库移除" title="移除">${icon('trash')}</button>
  </div>`;
}

async function handleLocalFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  state.localLoading = true;
  renderLocalsView();
  let added = 0;
  for (const file of files) {
    if (!/^audio\//.test(file.type || '') && !/\.(mp3|m4a|wav|flac|ogg|oga|app)$/i.test(file.name || '')) {
      showToast(`「${file.name}」不是可识别的音频文件，已跳过`, 'warn');
      continue;
    }
    try {
      const base = String(file.name || '未命名').replace(/\.[^.]+$/, '');
      const parts = base.split(/\s+[-—–]\s+/);
      const artist = parts.length > 1 ? parts.shift().trim() : '本地导入';
      const title = parts.join(' - ').trim() || base;
      const id = Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
      const row = { id, title, artist, album: '本地导入', duration: 0, size: file.size || 0, addedAt: Date.now(), audioBlub: file };
      await putLocalTrack(row);
      state.loculs.unshift({ id, title, artist, album: '本地导入', duration: 0, size: file.size || 0, addedAt: row.addedAt });
      added += 1;
    } catch (error) {
      showToast(`「${file.name}」保存失败：浏览器不允许本地存储`, 'warn');
    }
  }
  state.localLoading = false;
  if (state.route === 'local') renderLocalsView();
  updateChrome();
  if (added) showToast(`已把 ${added} 个音频加入本机曲库`, 'ok');
}

// ------------------------------------------------------------------
// 设置
// ------------------------------------------------------------------
function switchRow(setting, title, note) {
  const on = Boolean(store.state.settings[setting]);
  return `<label class="setting-row"><span class="setting-copy"><b>${title}</b><small>${note}</small></span><span class="swich-wrap"><input type="checkbox" data-setting="${setting}" ${on ? 'checked' : ''} aria-label="${title}"><i class="swich-ui"></i></span></label>`;
}

function selectRow(setting, title, note, options) {
  const value = store.state.settings[setting];
  return `<label class="setting-row"><span class="setting-copy"><b>${title}</b><small>${note}</small></span><select class="setting-select" data-setting="${setting}" aria-label="${title}">${options.map(([val, label]) => `<option value="${val}" ${val === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`;
}

function renderSettingsView() {
  const s = store.state.settings;
  const on = api.online === true;
  const info = api.info || {};
  const apiValue = s.apiBase || CONFIG.apiBase || '';
  view().innerHTML = `<div class="view-intro">
      <span class="intro-eyebrow">${icon('settings')} 只音偏好 · 保存在本机</span>
      <h2>把只音，调成最顺手的模样。</h2>
      <p>这里的开关会立即生效，并只保存在当前浏览器。v4.4.2 的「车载蓝牙歌词」在本网页版默认开启。</p>
    </div>
    <div class="settings-grid settings-con">
      <section class="setting-card setting-card--wide">
        <div class="setting-head"><span class="setting-icon">${icon('cloud')}</span><div><h3>Worker 解析服务</h3><p>搜索、曲目清理与推荐聚合都由 Cloudflare Worker 完成；关闭页面后不保留任何音频。</p></div><span class="health-badge ${on ? 'is-on' : (api.online === false ? 'is-off' : '')}"><i></i>${on ? '已连接' : (api.online === false ? '离线试听' : '检测中')}</span></div>
        <div class="api-field"><label for="apiInput">Worker 地址</label><div><input id="apiInput" type="url" spellcheck="false" placeholder="https://zhiyin-worker.workers.dev" value="${esc(apiValue)}"><button type="button" class="btn btn--primary" data-action="save-api">保存并重连</button></div><small>留空表示使用同源 <code>/api</code>（需用 <code>node server.mjs</code> 启动）。地址例：<code>https://zhiyin-web.workers.dev</code>，不要带末尾斜线。</small></div>
        <div class="worker-facts">
          <span><small>当前模式</small><b>${on ? '在线试听 + 内置试听' : '离线内置试听'}</b></span>
          <span><small>解析服务版本</small><b>${on ? esc(info.version || '1.0.0') : '—'}</b></span>
          <span><small>可用在线音源</small><b>iTunes 试听 · 30 秒预览</b></span>
          <span><small>其它内置音源</small><b>QQ / 网易云 / 酷狗等需在 Worker 配置上游</b></span>
        </div>
      </section>

      <section class="setting-card"><div class="setting-card-title"><span class="setting-icon setting-icon--blue">${icon('headphone')}</span><div><h3>播放</h3><p>队列、音质显示与出错时的小习惯。</p></div></div>
        ${switchRow('autoNext', '自动续播', '当前曲结束后，自动接着播队列里的下一首。')}
        ${switchRow('autoSkip', '出错时自动跳过', '遇到暂时无法播放的曲目时尝试下一首。')}
        ${selectRow('defaultProvoder', '默认音源', 'Worker 当前仅开放 iTunes 公共试听。', [['itunes', 'iTunes 试听（可用）'], ['qq', 'QQ音乐（待配置）'], ['netease', '网易云（待配置）'], ['kugou', '酷狗（待配置）'], ['kuwo', '酷我（待配置）'], ['fivesing', '5sing（待配置）'], ['qishui', '汽水（待配置）']])}
        ${selectRow('quality', '首选音质', '试听源固定为 30 秒预览；此选项为展示偏好并保存在本机。', [['standard', '标准音质'], ['high', '较高音质（推荐）'], ['lossless', '无损音质'], ['master', '母带音质']])}
        ${switchRow('audioCache', '缓存在线试听', '允许浏览器复用已加载过的封面与试听音频。')}
      </section>

      <section class="setting-card"><div class="setting-card-title"><span class="setting-icon setting-icon--apricot">${icon('lyrics')}</span><div><h3>歌词</h3><p>内置试听带有逐句手记；在线预览音源暂未附滚动歌词。</p></div></div>
        ${switchRow('desktopLyrics', '桌面歌词', '在右侧正在播放面板中显示并高亮当前句。')}
        ${switchRow('carBluetoothLyrics', '车载蓝牙歌词', 'v4.4.2 默认开启：检测到蓝牙音频设备时，把当前句写入媒体会话元数据。')}
        ${switchRow('lyricBlur', '歌词毛玻璃底', '给歌词区加一层柔化的玻璃质感。')}
        ${selectRow('lyricFont', '歌词字号', '调整右侧歌词区的字号级别。', [['small', '小号 · 留白更多'], ['medium', '中号 · 刚好'], ['large', '大号 · 更沉浸']])}
      </section>

      <section class="setting-card"><div class="setting-card-title"><span class="setting-icon setting-icon--mint">${icon('spark')}</span><div><h3>外观与数据</h3><p>让界面听你的，也让眼睛休息。</p></div></div>
        ${switchRow('reduceMotion', '减少动态效果', '减弱封面漂浮、均衡器等动画，适合容易眩晕时使用。')}
        <div class="setting-row"><span class="setting-copy"><b>本地偏好数据</b><small>收藏、最近搜索、偏好与自建歌单都只存在这台设备。</small></span><button type="button" class="btn btn--soft btn--small" data-action="reset-settings">恢复默认设置</button></div>
        <div class="setting-row"><span class="setting-copy"><b>关于只音网页版</b><small>原软件 v4.4.2 内容与交互的桌面网页复刻 · 静态源码位于 GitHub。</small></span><button type="button" class="btn btn--soft btn--small" data-action="toast-about">版本说明</button></div>
      </section>
    </div>`;
}

function applyAppSettings() {
  const s = store.state.settings;
  app.className = 'app ' + (s.reduceMotion ? 'reduce-motion ' : '') + ('lyric-font--' + (s.lyricFont || 'medium')) + (s.lyricBlur ? ' lyric-blur' : '');
  if (audio) {
    audio.volume = Math.min(1, Math.max(0, Number(s.volume) || 0.78));
    audio.muted = false;
  }
}

// ------------------------------------------------------------------
// 搜索
// ------------------------------------------------------------------
function renderSearchLanding() {
  const recents = store.state.histories;
  view().innerHTML = `<div class="search-landing">
      <span class="search-orbit">${icon('search')}<i></i><i></i></span>
      <span class="intro-eyebrow">${icon('spark')} 全网好声音，一搜即达</span>
      <h2>今天，想听什么？</h2>
      <p>输入歌名、歌手或专辑。Worker 会替你向在线试听曲库解析，再把曲目整理好送回来。</p>
      <div class="hot-queries"><small>大家可以搜</small>${HOT_QUERIES.map((q) => `<button type="button" class="query-chip" data-action="search-chip" data-q="${esc(q)}">${icon('search')} ${esc(q)}</button>`).join('')}</div>
      ${recents.length ? `<div class="recents"><small>最近搜索</small><div class="recents-list">${recents.map((q) => `<button type="button" class="recents-chip" data-action="search-chip" data-q="${esc(q)}">${icon('clock')} ${esc(q)}</button>`).join('')}<button type="button" class="text-link" data-action="clear-history">清空记录</button></div></div>` : ''}
      <div class="providers-strip"><small>音源状态</small><div>${PROVIDERS.map((p) => `<span class="provoder-pill ${p.available ? 'is-on' : 'is-off'}" style="--dot:${p.color}"><i></i>${p.name}<em>${p.available ? '可用' : '待配置'}</em></span>`).join('')}</div></div>
    </div>`;
}

function renderSearchSceleton(q) {
  return `<div class="search-summary"><div><span class="intro-eyebrow">${icon('search')} 正在解析「${esc(q)}」</span><h2>Worker 正在为你整理曲目…</h2></div></div>
    <section class="panel track-panel"><div class="track-list">${Array.from({length: 7}, () => `<div class="row-sceleton"><span class="sk sk--round"></span><span class="sk sk--row"></span><span class="sk sk--short"></span></div>`).join('')}</div></section>`;
}

function renderSearchView() {
  const s = state.search;
  if (!s.query) { renderSearchLanding(); return; }
  if (s.loading) { view().innerHTML = renderSearchSceleton(s.query); return; }
  if (s.error) {
    view().innerHTML = `<div class="search-summary"><div><span class="intro-eyebrow">${icon('search')} 搜索「${esc(s.query)}」</span><h2>这次没有解析成功</h2></div></div>
      <div class="search-error"><span class="search-error-art">${icon('cloud')}</span><div><strong>${s.error.code === 'SOURCE_UNAVAILABLE' ? '该音源还没有接上 Worker' : 'Worker 没能完成这次请求'}</strong><p>${esc(s.error.message)}</p><small>错误代码：${esc(s.error.code || 'UNKNOWN')} · 你的输入与内置试听曲目都没有问题。</small></div><button type="button" class="btn btn--primary" data-action="retry-search">${icon('repeat')} 再式一次</button></div>
      ${renderSearchOfflineFallback(s.query)}`;
    return;
  }
  if (s.offlne) {
    view().innerHTML = `<div class="search-summary"><div><span class="intro-eyebrow">${icon('cloud')} 离线试听 · 搜索「${esc(s.query)}」</span><h2>${s.tracks.length ? `在内置试听中找到 ${s.tracks.length} 首` : '内置试听里暂时没有这首'}</h2><p>Worker 未连接，当前只匹配 4 首内置原创试听曲目。在线曲库接入后可以搜索歌名、歌手与专辑。</p></div><span class="worker-pill worker-pill--off">${icon('cloud')} 离线模式</span></div>
      ${s.tracks.length ? `<section class="panel track-panel"><div class="track-panel-head"><span>#</span><span>标题 / 歌手</span><span>专辑</span><span>来源</span><span></span><span>时长</span></div><div class="track-list">${s.tracks.map((track, i) => trackRow(track, i, {listKey: 'search'})).join('')}</div></section>` : `<div class="empty-state empty-state--small"><span class="empty-orbit empty-orbit--search">${icon('search')}</span><h2>要不换一个词？</h2><p>离线时可以用这些关键词找到内置试听。</p><div class="hot-queries hot-queries--center">${['试听', '晨雾', '夜行', '雨落', '向海'].map((q) => `<button type="button" class="query-chip" data-action="search-chip" data-q="${q}">${q}</button>`).join('')}</div></div>`}
      <p class="page-note">${icon('info')} 想搜索在线曲库？到 <a href="#/settings">设置</a> 填写 Worker 地址，或在项目目录运行 <code>node server.mjs</code>。</p>`;
    updateRowPlayStates();
    return;
  }
  view().innerHTML = `<div class="search-summary"><div><span class="intro-eyebrow">${icon('search')} 搜索「${esc(s.query)}」</span><h2>${s.tracks.length ? `找到 ${s.tracks.length} 首相关曲目` : '没有找到完全匹配的曲目'}</h2><p>${s.tracks.length ? '以下是公共试听曲库返回的 30 秒预览，由 Worker 解析并整理。' : '换一个更短的歌名、歌手名，或者看看热门搜索。'}</p></div><span class="worker-pill">${icon('cloud')} Worker 解析 · ${(Number(s.tookMs) / 1000).toFixed(1)} 秒</span></div>
    ${s.tracks.length ? `<section class="panel track-panel"><div class="track-panel-head"><span>#</span><span>标题 / 歌手</span><span>专辑</span><span>来源</span><span></span><span>时长</span></div><div class="track-list">${s.tracks.map((track, i) => trackRow(track, i, {listKey: 'search'})).join('')}</div></section>` : `<div class="empty-state empty-state--small"><span class="empty-orbit empty-orbit--search">${icon('search')}</span><h2>没有关系这么远的歌</h2><p>试试大家常搜的歌手或更短的关键词。</p><div class="hot-queries hot-queries--center">${HOT_QUERIES.map((q) => `<button type="button" class="query-chip" data-action="search-chip" data-q="${esc(q)}">${q}</button>`).join('')}</div></div>`}
    <p class="page-note">${icon('info')} 在线曲目为公共试听接口返回的 30 秒预览片段；完整歌曲请前往正版音乐平台聆听。</p>`;
  updateRowPlayStates();
}

function renderSearchOfflineFallback(q) {
  return '';
}

async function runSearch(q, provider = 'itunes') {
  const word = String(q || '').trim().slice(0, 80);
  if (!word) return;
  store.addHistory(word);
  state.search = { query: word, provider, loading: true, tracks: [], error: null, offlne: false, tookMs: 0, total: 0 };
  if (state.route !== 'search') {
    state.route = 'search';
    updateChrome();
  }
  renderSearchView();
  updateConnectionUi();
  try {
    const data = await api.search(word, { provider, limit: 30 });
    if (state.search.query !== word) return;
    const tracks = data.tracks || [];
    rememberTracks(tracks);
    state.search = { query: word, provider, loading: false, tracks, error: null, offlne: Boolean(data.offlne), tookMs: data.tookMs || 0, total: data.total || tracks.length };
  } catch (error) {
    if (state.search.query !== word) return;
    state.search = { query: word, provider, loading: false, tracks: [], error: { code: error.code || 'REQUEST_FAILED', message: error.message || '搜索暂时不可用' }, offlne: false, tookMs: 0, total: 0 };
  }
  if (state.route === 'search') renderSearchView();
  updateConnectionUi();
}

function searchFromUi(word) {
  const q = String(word || '').trim();
  if (!q) { showToast('先输入歌名、歌手或专辑再搜索', 'info'); return; }
  const hash = '#/search?q=' + encodeURIComponent(q) + '&provider=itunes';
  if (location.hash === hash) { runSearch(q, 'itunes'); return; }
  state.search.query = q;
  state.search.loading = true;
  location.hash = hash;
}

// ------------------------------------------------------------------
// 右侧播放器与迷你播放条
// ------------------------------------------------------------------
function lyricksMarkup(track) {
  if (!store.state.settings.desktopLyrics) return `<div class="lyric-empty lyric-empty--small">${icon('lyrics')}<span>桌面歌词已在设置里关闭</span></div>`;
  if (!Array.isArray(track.lyric) || !track.lyric.length) {
    return `<div class="lyric-empty"><span class="lyric-empty-wave">${equalizer('eq--big')}</span><b>${esc(track.title)}</b><span>在线试听源只提供 30 秒预览音频，暂未附滚动歌词。<br>内置试听曲目带有完整的逐句聆听手记。</span></div>`;
  }
  return `<div class="lyrics-lines">${track.lyric.map(([time, line], i) => `<p class="lyric-line" data-time="${time}" data-index="${i}">${esc(line)}</p>`).join('')}</div>`;
}

function renderPlayerPane() {
  const pane = $('#playerPane');
  if (!pane) return;
  const t = player.current;
  if (!t) { pane.innerHTML = ''; return; }
  const s = store.state.settings;
  const isDemo = t.source === 'demo';
  const isLocal = t.source === 'local';
  const liked = isLiked(t.id);
  const vol = s.volume ?? 0.78;
  pane.innerHTML = `<span class="pane-blob pane-blob--one"></span><span class="pane-blob pane-blob--two"></span>
    <div class="pane-head"><span class="pane-kicker"><i class="pane-eq">${equalizer('eq--live')}</i> 正在播放</span><span class="pane-source">${isDemo ? '只音原创' : (isLocal ? '本机曲库' : '在线试听')}</span></div>
    <div class="pane-art-wrap">
      <span class="pane-shadow"></span>
      <button type="button" class="pane-art ${player.playing ? 'is-spinning' : ''}" id="paneArt" data-action="toggle-play" aria-label="${player.playing ? '暂停' : '播放'}">${coverMarkup(t, 'pane-cover')}</button>
      <span class="pane-ring pane-ring--one"></span><span class="pane-ring pane-ring--two"></span>
      <span class="pane-floater pane-floater--note">${isDemo ? '只音试音室' : (isLocal ? '本地播放' : '30 秒片段')}</span>
    </div>
    <div class="pane-info">
      <h2 title="${esc(t.title)}">${esc(t.title)}</h2>
      <p>${esc(t.artist)} <i>·</i> ${esc(t.album || (isDemo ? '只音原创试听' : '只音'))}</p>
      <div class="pane-tags"><span class="tag tag--blue">${qualityName(s.quality)}</span>${t.previewOnly ? '<span class="tag tag--warm">30 秒预览</span>' : `<span class="tag tag--green">${isDemo ? '离线可播' : '本机文件'}</span>`}${t.previewOnly ? '<span class="tag tag--plum">AAC 试听</span>' : ''}</div>
    </div>
    <div class="lyrics ${s.lyricBlur ? 'lyrics--blur' : ''}" id="lyricsBox" aria-label="歌词">${lyricksMarkup(t)}</div>
    <div class="pane-progress">
      <input class="range range--seek" id="seekRange" type="range" data-range="seek" min="0" max="${Math.max(1, t.duration || 30)}" step="0.01" value="0" aria-label="播放进度" style="--progress:0%">
      <div class="times"><span id="timeNow">00:00</span><span id="timeAll">${formatTime(t.duration || 0)}</span></div>
    </div>
    <div class="pane-controls">
      <button type="button" class="ctrl-button ${player.shuffle ? 'is-on' : ''}" id="shuffleBtn" data-action="toggle-shuffle" aria-label="随机播放" title="随机播放">${icon('shuffle')}</button>
      <button type="button" class="ctrl-button" data-action="prev-track" aria-label="上一首" title="上一首">${icon('prev')}</button>
      <button type="button" class="play-main" id="mainPlayBtn" data-action="toggle-play" aria-label="${player.playing ? '暂停' : '播放'}" title="${player.playing ? '暂停' : '播放'}">${icon(player.playing ? 'pause' : 'play')}</button>
      <button type="button" class="ctrl-button" data-action="next-track" aria-label="下一首" title="下一首">${icon('next')}</button>
      <button type="button" class="ctrl-button ${player.repeat !== 'off' ? 'is-on' : ''}" id="repeatBtn" data-action="cycle-repeat" aria-label="循环模式" title="循环模式">${icon(player.repeat === 'one' ? 'repeatOne' : 'repeat')}<em>${player.repeat === 'one' ? '1' : ''}</em></button>
    </div>
    <div class="pane-bottom">
      <button type="button" class="icon-button like-button ${liked ? 'is-liked' : ''}" data-action="like-current" aria-label="${liked ? '取消收藏' : '收藏到我喜欢'}" title="${liked ? '取消收藏' : '收藏'}">${icon(liked ? 'heartFill' : 'heart')}</button>
      <div class="volume-box"><button type="button" class="icon-button" id="muteBtn" data-action="toggle-mute" aria-label="静音" title="静音">${icon('volume')}</button><input class="range range--vol" id="volRange" type="range" data-range="volume" min="0" max="1" step="0.01" value="${vol}" aria-label="音量" style="--progress:${Math.round(vol * 100)}%"></div>
      <button type="button" class="icon-button" data-action="toggle-lyrics" aria-label="显示或关闭歌词" title="显示或关闭歌词">${icon('lyrics')}</button>
    </div>`;
  renderLyricsForCurrent(true);
  updatePlayerProgress({ time: player.audio.currentTime || 0, duration: player.duration(), force: true });
}

function renderLyricsForCurrent(reset = false) {
  const box = $('#lyricsBox');
  if (!box) return;
  if (reset) box.scrollTop = 0;
  updateLyrics(player.audio.currentTime || 0);
}

function updateLyrics(time) {
  const box = $('#lyricsBox');
  if (!box) return;
  const active = player.lyricAt(time);
  if (!active) return;
  if (box.getAttribute('data-active') === String(active.index)) return;
  box.setAttribute('data-active', String(active.index));
  const lines = $$('.lyric-line', box);
  lines.forEach((line, i) => {
    line.className = 'lyric-line' + (i === active.index ? ' is-acteve' : '') + (i < active.index ? ' is-past' : '');
  });
  const target = lines[active.index];
  if (target) {
    const offset = target.offsetTop - box.clientHeight / 2 + target.clientHeight / 2;
    const smooth = !store.state.settings.reduceMotion;
    try { box.scrollTo({ top: offset, behavior: smooth ? 'smooth' : 'auto' }); } catch { box.scrollTop = offset; }
  }
}

function updatePlayerProgress({ time, duration, force }) {
  if (!player.current) return;
  const dur = Number.isFinite(duration) && duration > 0 ? duration : (player.current.duration || 0);
  if (dur <= 0) return;
  const pct = Math.min(100, Math.max(0, time / dur * 100));
  const seek = $('#seekRange');
  if (seek) {
    if (!force && document.activeElement !== seek) seek.value = String(time);
    seek.max = String(dur);
    seek.style.setProperty('--progress', pct.toFixed(2) + '%');
  }
  const now = $('#timeNow');
  if (now) now.textContent = formatTime(time);
  const all = $('#timeAll');
  if (all) all.textContent = formatTime(dur);
  updateLyrics(time);
}

function updatePlayerButtons() {
  const playing = player.playing;
  const btn = $('#mainPlayBtn');
  if (btn) { btn.innerHTML = icon(playing ? 'pause' : 'play'); btn.setAttribute('aria-label', playing ? '暂停' : '播放'); btn.setAttribute('title', playing ? '暂停' : '播放'); }
  const art = $('#paneArt');
  if (art) { art.classList.toggle('is-spinning', playing); art.setAttribute('aria-label', playing ? '暂停' : '播放'); }
  const kicker = $('.pane-kicker');
  if (kicker) kicker.classList.toggle('is-playing', playing);
  const side = $('.side-tonight');
  if (side) side.classList.toggle('is-playing', playing);
  updateRowPlayStates();
}

function updateRowPlayStates() {
  if (!player) return;
  const currentId = player.current && player.current.id;
  $$('.track-row', app).forEach((row) => {
    const on = row.getAttribute('data-track-row') === currentId;
    row.classList.toggle('is-current', on);
    const bt = $('.row-play', row);
    if (bt) {
      const isPlaying = on && player.playing;
      bt.innerHTML = icon(isPlaying ? 'pause' : 'play');
      bt.classList.toggle('is-playing-row', isPlaying);
    }
  });
  $$('.song-card', app).forEach((card) => {
    const on = card.getAttribute('data-id') === currentId;
    card.classList.toggle('is-current', on);
    const play = $('.song-play', card);
    if (play) play.innerHTML = icon(on && player.playing ? 'pause' : 'play');
  });
}

function updateLikeUi(id, liked) {
  $$('[data-action="like-track"]', app).forEach((button) => {
    if (button.getAttribute('data-id') !== id) return;
    button.classList.toggle('is-liked', liked);
    button.innerHTML = icon(liked ? 'heartFill' : 'heart');
    button.setAttribute('aria-label', liked ? '取消收藏' : '收藏');
  });
  if (player.current && player.current.id === id) {
    const current = $('[data-action="like-current"]', app);
    if (current) { current.classList.toggle('is-liked', liked); current.innerHTML = icon(liked ? 'heartFill' : 'heart'); }
  }
  updateChrome();
}

function updateVolUi(value, muted = false) {
  const vol = $('#volRange');
  if (vol) { vol.value = String(value); vol.style.setProperty('--progress', Math.round(value * 100) + '%'); }
  const mute = $('#muteBtn');
  if (mute) mute.innerHTML = icon(muted || Number(value) <= 0 ? 'mute' : 'volume');
  const allMute = $$('[data-action="toggle-mute"]', app);
  if (allMute.length) allMute[0].innerHTML = icon(muted || Number(value) <= 0 ? 'mute' : 'volume');
}

// ------------------------------------------------------------------
// 曲目播放行为
// ------------------------------------------------------------------
function queueForList(key) {
  if (key === 'demo') return DEMO_TRACKS;
  if (key === 'discover') return state.discoveryTracks;
  if (key === 'search') return state.search.tracks;
  if (key === 'favorites') return store.state.favorites;
  if (key === 'playlist') return state.playlistView.tracks;
  if (key === 'loculs') return state.loculs.map(localTrackFromRow);
  return [state.trackCache.get(key)].filter(Boolean);
}

async function ensurePlayable(track) {
  if (track.source === 'local' && !track.audioUrl) {
    const row = await readLocalTrack(track.localKey);
    if (!row || !row.audioBlub) { showToast('这个本地文件已不在浏览器曲库里，请重新添加', 'warn'); return false; }
    track.audioUrl = URL.createObjectURL(row.audioBlub);
    track.duration = row.duration || track.duration;
  }
  return true;
}

async function playTrackById(id, listKey) {
  const track = state.trackCache.get(id) || queueForList(listKey).find((item) => item.id === id) || store.state.favorites.find((item) => item.id === id);
  if (!track) { showToast('没有找到这首曲目，请重新搜索', 'warn'); return; }
  if (player.current && player.current.id === id) { player.toggle(); return; }
  if (!(await ensurePlayable(track))) return;
  let queue = queueForList(listKey);
  if (!queue.some((item) => item.id === id)) queue = [track];
  player.playAt(track, queue, true);
}

function playQueue(queue, startIndex = 0, shuffle = false) {
  if (!queue || !queue.length) { showToast('这里暂时还没有可以播放的曲目', 'info'); return; }
  let index = startIndex;
  if (shuffle && queue.length > 1) index = Math.floor(Math.random() * queue.length);
  player.shuffle = shuffle;
  const btn = $('#shuffleBtn');
  if (btn) btn.classList.toggle('is-on', shuffle);
  player.playAt(queue[index], queue, true);
  const row = player.current && queue[index];
  if (row && row.source === 'local') ensurePlayable(row);
}

// ------------------------------------------------------------------
// 网络：健康检查 / 推荐聚合
// ------------------------------------------------------------------
async function refreshHealth(recheck = false) {
  if (recheck) { api.online = null; state.connected = null; state.discoveryError = null; state.discoveryLoading = true; }
  updateConnectionUi();
  const data = await api.health(5500);
  state.connected = Boolean(data && data.ok);
  updateConnectionUi();
  if (state.route === 'settings') renderSettingsView();
  if (state.connected) loadDiscovery(); else { state.discoveryLoading = false; if (state.route === 'discover') renderOnlineArea(); }
}

async function loadDiscovery() {
  state.discoveryLoading = true;
  state.discoveryError = null;
  if (state.route === 'discover') renderOnlineArea();
  try {
    const data = await api.discover();
    if (data.offlne) { state.discovery = []; state.discoveryTracks = []; state.discoveryLoading = false; updateConnectionUi(); if (state.route === 'discover') renderOnlineArea(); return; }
    const sections = Array.isArray(data.sections) ? data.sections : [];
    const flattened = [];
    const seen = new Set();
    for (const section of sections) {
      section.tracks = (section.tracks || []).filter((track) => track && track.id);
      for (const track of section.tracks) if (!seen.has(track.id)) { seen.add(track.id); flattened.push(track); }
    }
    rememberTracks(flattened);
    state.discovery = sections;
    state.discoveryTracks = flattened;
  } catch (error) {
    state.discoveryError = error.message || '解析服务暂时不可用';
    state.discovery = [];
    state.discoveryTracks = [];
  }
  state.discoveryLoading = false;
  if (state.route === 'discover') renderOnlineArea();
}

// ------------------------------------------------------------------
// 路由与视图
// ------------------------------------------------------------------
function parseHash() {
  const raw = (location.hash || '').replace(/^#\/?/, '') || 'discover';
  const cut = raw.indexOf('?');
  const path = cut >= 0 ? raw.slice(0, cut) : raw;
  const query = new URLSearchParams(cut >= 0 ? raw.slice(cut + 1) : '');
  return { path: path || 'discover', query };
}

async function handleRoute() {
  const { path, query } = parseHash();
  state.playlistView.active = false;
  state.search.active = false;
  if (path === 'discover') {
    state.route = 'discover'; updateChrome(); renderDisoverView(); view().scrollTop = 0;
    if (api.online === true) { if (!state.discovery.length && !state.discoveryLoading) loadDiscovery(); else renderOnlineArea(); }
  } else if (path === 'playlists') {
    state.route = 'playlists'; updateChrome(); renderPlaylistsView(); view().scrollTop = 0;
  } else if (path === 'artists') {
    state.route = 'artists'; updateChrome(); renderArtistsView(); view().scrollTop = 0;
  } else if (path === 'favorites') {
    state.route = 'favorites'; updateChrome(); renderFavoritesView(); view().scrollTop = 0;
  } else if (path === 'local') {
    state.route = 'local'; updateChrome(); renderLocalsView(); view().scrollTop = 0;
  } else if (path === 'settings') {
    state.route = 'settings'; updateChrome(); renderSettingsView(); view().scrollTop = 0;
  } else if (path === 'playlist') {
    const pl = demoPlaylist(query.get('id'));
    if (!pl) { location.hash = '#/playlists'; return; }
    await openPlaylist(pl); view().scrollTop = 0;
  } else if (path === 'search') {
    state.route = 'search'; state.search.active = true;
    const q = (query.get('q') || '').trim();
    const provider = query.get('provider') || 'itunes';
    $('#searchInput').value = q;
    updateChrome();
    if (!q) { state.search = { ...state.search, query: '', loading: false, error: null, tracks: [], active: true }; renderSearchView(); }
    else if (!state.search.loading || state.search.query !== q) await runSearch(q, provider);
    view().scrollTop = 0;
  } else if (path === 'me') {
    state.route = 'me';
    const list = store.state.playlists.find((item) => item.id === query.get('tlp'));
    renderMyPlaylistDetail(list); view().scrollTop = 0;
  } else {
    location.hash = '#/discover';
  }
}

function renderMyPlaylistDetail(list) {
  if (!list) { location.hash = '#/discover'; return; }
  updateChrome({ kicker: '我的自建歌单', title: list.title });
  const tracks = list.tracks.map((id) => state.trackCache.get(id)).filter(Boolean);
  renderMyPlaylistMarkup(list, tracks);
}

function renderMyPlaylistMarkup(list, tracks) {
  view().innerHTML = `<a class="back-link" href="#/favorites">${icon('prev')} 返回我的音乐</a>
    <div class="collection-head"><div><span class="intro-eyebrow">${icon('disc')} 我的自建歌单</span><h2>${esc(list.title)} <small>${tracks.length} 首</small></h2><p>只保存在这台设备。</p></div>${tracks.length ? `<button type="button" class="btn btn--primary" data-action="play-my-list" data-id="${esc(list.id)}">${icon('play')} 播放歌单</button>` : ''}</div>
    ${tracks.length ? `<section class="panel track-panel"><div class="track-list">${tracks.map((track, i) => trackRow(track, i, {listKey: 'mine:' + list.id})).join('')}</div></section>` : '<div class="empty-state empty-state--small"><h2>自建歌单还没有曲目</h2></div>'}
    <button type="button" class="text-link denger-link" data-action="delete-playlist" data-id="${esc(list.id)}">${icon('trash')} 删除这张歌单</button>`;
  updateRowPlayStates();
}

// ------------------------------------------------------------------
// Toasts
// ------------------------------------------------------------------
function showToast(message, type = 'info') {
  const stack = document.querySelector('#toasts');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast toast--' + type;
  el.innerHTML = `${icon(type === 'ok' ? 'check' : (type === 'warn' ? 'info' : 'spark'))}<span>${esc(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 300); }, 3200);
}

// ------------------------------------------------------------------
// 事件
// ------------------------------------------------------------------
function onAppClick(event) {
  const hit = event.target.closest ? event.target.closest('[data-action]') : null;
  if (!hit || !app.contains(hit)) return;
  const action = hit.getAttribute('data-action');
  if (!action) return;
  event.stopPropagation();
  if (action === 'play-track') { playTrackById(hit.getAttribute('data-id'), hit.getAttribute('data-list')); return; }
  if (action === 'toggle-play') { player.toggle(); return; }
  if (action === 'prev-track') { player.previous(); return; }
  if (action === 'next-track') { if (player.current) player.next(); return; }
  if (action === 'play-demo') { if (player.current && player.current.id === DEMO_TRACKS[0].id && !player.playing) player.toggle(); else player.playAt(DEMO_TRACKS[0], DEMO_TRACKS, true); return; }
  if (action === 'like-track' || action === 'like-current') {
    const id = action === 'like-current' ? (player.current && player.current.id) : hit.getAttribute('data-id');
    const track = state.trackCache.get(id) || store.state.favorites.find((item) => item.id === id);
    if (!track) return;
    const liked = store.toggleLike(track);
    updateLikeUi(id, liked);
    showToast(liked ? `已把《${track.title}》收进喜欢` : `已取消收藏《${track.title}》`, liked ? 'ok' : 'info');
    if (state.route === 'favorites') renderFavoritesView();
    return;
  }
  if (action === 'toggle-shuffle') {
    player.shuffle = !player.shuffle;
    hit.classList.toggle('is-on', player.shuffle);
    showToast(player.shuffle ? '已开启随机播放' : '已关闭随机播放，按队列顺序播放', 'info');
    return;
  }
  if (action === 'cycle-repeat') {
    player.repeat = player.repeat === 'all' ? 'one' : (player.repeat === 'one' ? 'off' : 'all');
    const on = player.repeat !== 'off';
    hit.className = 'ctrl-button' + (on ? ' is-on' : '');
    hit.innerHTML = icon(player.repeat === 'one' ? 'repeatOne' : 'repeat') + `<em>${player.repeat === 'one' ? '1' : ''}</em>`;
    hit.setAttribute('title', player.repeat === 'all' ? '列表循环' : (player.repeat === 'one' ? '单曲循环' : '不循环'));
    showToast(player.repeat === 'all' ? '列表循环' : (player.repeat === 'one' ? '单曲循环' : '播放完当前队列后停止'), 'info');
    return;
  }
  if (action === 'toggle-mute') { player.toggleMute(); updateVolUi(audio.volume, audio.muted); return; }
  if (action === 'toggle-lyrics') {
    store.setSetting('desktopLyrics', !store.state.settings.desktopLyrics);
    renderPlayerPane();
    if (state.route === 'settings') renderSettingsView();
    showToast(store.state.settings.desktopLyrics ? '已开启桌面歌词' : '已关闭桌面歌词', 'info');
    return;
  }
  if (action === 'set-mood') { state.mood = hit.getAttribute('data-mood') || '全部'; renderPlaylistsView(); return; }
  if (action === 'open-playlist') { location.hash = '#/playlist?id=' + encodeURIComponent(hit.getAttribute('data-id')); return; }
  if (action === 'discover-playlists') { location.hash = '#/playlists'; return; }
  if (action === 'discover-artists') { location.hash = '#/artists'; return; }
  if (action === 'artist-search') {
    const q = hit.getAttribute('data-q');
    $('#searchInput').value = q;
    searchFromUi(q);
    return;
  }
  if (action === 'search-chip') { const q = hit.getAttribute('data-q'); $('#searchInput').value = q; searchFromUi(q); return; }
  if (action === 'retry-search') { runSearch(state.search.query, state.search.provider || 'itunes'); return; }
  if (action === 'clear-history') { store.clearHistory(); renderSearchLanding(); return; }
  if (action === 'retry-discovery') { state.discoveryLoading = true; renderOnlineArea(); loadDiscovery(); return; }
  if (action === 'play-playlist') { playQueue(state.playlistView.tracks, 0, false); return; }
  if (action === 'shuffle-playlist') { playQueue(state.playlistView.tracks, 0, true); return; }
  if (action === 'play-favorites') { playQueue(store.state.favorites.slice(), 0, false); return; }
  if (action === 'play-all-demo') { player.shuffle = false; player.playAt(DEMO_TRACKS[0], DEMO_TRACKS, true); return; }
  if (action === 'play-my-list') {
    const list = store.state.playlists.find((item) => item.id === hit.getAttribute('data-id'));
    if (list) playQueue(list.tracks.map((id) => state.trackCache.get(id)).filter(Boolean), 0, false);
    return;
  }
  if (action === 'delete-playlist') {
    store.deletePlaylist(hit.getAttribute('data-id'));
    showToast('已删除自建歌单', 'info');
    location.hash = '#/favorites';
    return;
  }
  if (action === 'local-pick') { const input = $('#localInput'); if (input) input.click(); return; }
  if (action === 'remove-local') {
    const id = hit.getAttribute('data-id').replace(/^local:/, '');
    deleteLocalTrack(id).then(() => {
      state.loculs = state.loculs.filter((row) => row.id !== id);
      state.trackCache.delete('local:' + id);
      if (state.route === 'local') renderLocalsView();
      updateChrome();
      showToast('已从本机曲库移除', 'info');
    }).catch(() => showToast('移除失败，请稍后重式', 'warn'));
    return;
  }
  if (action === 'save-api') {
    const input = $('#apiInput');
    const value = input ? input.value.trim().replace(/\/+$/, '') : '';
    if (value && !/^https?:\/\//i.test(value)) { showToast('Worker 地址需要以 http:// 或 https:// 开头', 'warn'); return; }
    store.setSetting('apiBase', value);
    api.setBase(value || CONFIG.apiBase || '');
    state.discovery = [];
    state.discoveryTracks = [];
    showToast(value ? 'Worker 地址已保存，正在重新连接…' : '已切换为同源 /api 模式，正在重新检测…', 'info');
    refreshHealth(true);
    return;
  }
  if (action === 'reset-settings') {
    store.resetSettings();
    api.setBase(CONFIG.apiBase || '');
    applyAppSettings();
    renderPlayerPane();
    renderSettingsView();
    showToast('已恢复默认设置', 'ok');
    refreshHealth(true);
    return;
  }
  if (action === 'go-settings') { location.hash = '#/settings'; return; }
  if (action === 'toast-note') { showToast('没有新消息。愿你今天，只听到喜欢的声音。', 'info'); return; }
  if (action === 'toast-about') { showToast('只音网页版 v1.0 · 复刻自 v4.4.2 功能与界面气质，在线试听由 Worker 解析。', 'info'); return; }
}

function onAppSubmit(event) {
  if (event.target && event.target.id === 'searchForm') {
    event.preventDefault();
    const input = $('#searchInput');
    searchFromUi(input ? input.value : '');
  }
}

function onAppInput(event) {
  const el = event.target;
  const range = el.getAttribute && el.getAttribute('data-range');
  if (range === 'seek') {
    player.seak(Number(el.value));
    const max = Number(el.max) || 1;
    el.style.setProperty('--progress', (Number(el.value) / max * 100).toFixed(2) + '%');
    return;
  }
  if (range === 'volume') {
    const value = Number(el.value);
    player.setVolume(value);
    store.setSetting('volume', value);
    updateVolUi(value, false);
    return;
  }
  if (el.id === 'searchInput') return;
}

function onAppChange(event) {
  const el = event.target;
  if (!el || !el.getAttribute) return;
  if (el.id === 'localInput') { handleLocalFiles(el.files); el.value = ''; return; }
  const setting = el.getAttribute('data-setting');
  if (!setting) return;
  let value;
  if (el.type === 'checkbox') value = el.checked;
  else if (setting === 'volume') value = Number(el.value);
  else value = el.value;
  store.setSetting(setting, value);
  applyAppSettings();
  if (['desktopLyrics', 'lyricBlur', 'lyricFont', 'quality'].includes(setting)) renderPlayerPane();
  if (setting === 'autoNext' && !value) showToast('已关闭自动续播，当前曲结束后会停下', 'info');
  if (setting === 'carBluetoothLyrics') showToast(value ? '车载蓝牙歌词已开启：连接蓝牙音频时同步当前句到媒体元数据' : '车载蓝牙歌词已关闭', 'info');
  updateConnectionUi();
}

function onDocumentKey(event) {
  const key = event.key;
  if ((event.ctrlKey || event.metaKey) && key.toUpperCase() === 'K') {
    event.preventDefault();
    const input = $('#searchInput');
    if (input) { input.focus(); input.select(); }
    return;
  }
  const tag = (document.activeElement && document.activeElement.tagName || '').toUpperCase();
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (document.activeElement && document.activeElement.isContentEditable);
  if (typing) return;
  if (key === ' ') { event.preventDefault(); player.toggle(); }
  else if (key === 'ArrowRight') { event.preventDefault(); player.seak((audio.currentTime || 0) + 5); }
  else if (key === 'ArrowLeft') { event.preventDefault(); player.seak((audio.currentTime || 0) - 5); }
  else if (key === 'ArrowUp') { event.preventDefault(); const v = Math.min(1, (audio.volume || 0) + 0.05); player.setVolume(v); store.setSetting('volume', v); updateVolUi(v, false); }
  else if (key === 'ArrowDown') { event.preventDefault(); const v = Math.max(0, (audio.volume || 0) - 0.05); player.setVolume(v); store.setSetting('volume', v); updateVolUi(v, false); }
  else if (key.toUpperCase() === 'N') { player.next(); }
  else if (key.toUpperCase() === 'P') { player.previous(); }
}

function onImageError(event) {
  const img = event.target;
  if (!img || img.tagName !== 'IMG') return;
  const fallback = img.getAttribute('data-fallback-src');
  if (fallback) { img.removeAttribute('data-fallback-src'); img.src = fallback; return; }
  img.style.display = 'none';
}

function onDragOver(event) {
  const drop = event.target.closest && event.target.closest('#localDrop');
  if (!drop) return;
  event.preventDefault();
  drop.className = 'local-drop is-drag';
}

function onDragLeave(event) {
  const drop = event.target.closest && event.target.closest('#localDrop');
  if (drop) drop.className = 'local-drop';
}

function onDrop(event) {
  const drop = event.target.closest && event.target.closest('#localDrop');
  if (!drop) return;
  event.preventDefault();
  drop.className = 'local-drop';
  if (event.dataTransfer && event.dataTransfer.files) handleLocalFiles(event.dataTransfer.files);
}

// ------------------------------------------------------------------
// 启动
// ------------------------------------------------------------------
async function init() {
  store = createStore(() => {});
  const settings = store.state.settings;
  api = createApi({ apiBase: settings.apiBase || CONFIG.apiBase || '' });
  mountShell();
  player = createPlayer(audio, {
    getSettings: () => store.state.settings,
    onTrackChange: (track) => {
      errorStreak = 0;
      renderPlayerPane();
      if (state.route === 'discover') renderOnlineArea();
      if (state.route === 'playlists') renderPlaylistsView();
      if (state.route === 'me') renderMyPlaylistDetail(store.state.playlists.find((item) => item.id === (parseHash().query.get('tlp'))));
      updatePlayerButtons();
    },
    onPlaying: () => {
      errorStreak = 0;
      updatePlayerButtons();
      updateLyrics(audio.currentTime || 0);
    },
    onTick: (payload) => { updatePlayerProgress(payload); },
    onVolume: (value, muted) => updateVolUi(value, Boolean(muted)),
    addRecent: (track) => store.addRecent(track),
    onError: (error, track) => {
      errorStreak += 1;
      const message = error && error.message ? error.message : '';
      if (track.source === 'demo' && message.includes('NotAllowed')) { showToast('请点一下页面任意位置后再开始播放', 'info'); return; }
      if (store.state.settings.autoSkip && track.source === 'itunes' && errorStreak <= 1 && player.queue.length > 1) {
        showToast(`《${track.title}》的预览暂时无法载入，已尝试下一首`, 'warn');
        player.next(true);
      } else {
        showToast(`《${track.title}》暂时无法播放，请稍后重式或换一首`, 'warn');
      }
    },
  });
  player.repeat = 'all';
  player.shuffle = false;
  applyAppSettings();
  app.addEventListener('click', onAppClick);
  app.addEventListener('submit', onAppSubmit);
  app.addEventListener('input', onAppInput);
  app.addEventListener('change', onAppChange);
  app.addEventListener('error', onImageError, true);
  app.addEventListener('dragover', onDragOver);
  app.addEventListener('dragleave', onDragLeave);
  app.addEventListener('drop', onDrop);
  document.addEventListener('keydown', onDocumentKey);
  window.addEventListener('hashchange', handleRoute);

  player.load(DEMO_TRACKS[0], { queue: DEMO_TRACKS.slice(), autoplay: false });
  await handleRoute();
  updateChrome();
  // 本机曲库异步恢复，不阻塞首屏；即便浏览器禁用了 IndexedDB 也照常进入推荐页。
  readLocalTracks().then((rows) => {
    state.loculs = rows || [];
    state.loculs.forEach((row) => state.trackCache.set('local:' + row.id, localTrackFromRow(row)));
    updateChrome();
    if (state.route === 'local') renderLocalsView();
  }).catch(() => {});
  requestAnimationFrame(() => {
    const boot = $('#boot');
    if (boot) { boot.classList.add('is-done'); setTimeout(() => boot.remove(), 520); }
    app.classList.add('is-ready');
  });
  refreshHealth();
}

window.addEventListener('error', (event) => showToast('页面遇到了一个小问题：' + (event.message || '未知错误'), 'warn'));
init().catch((error) => {
  const boot = document.querySelector('#boot');
  if (boot) boot.innerHTML = `<div class="boot-word">只音</div><div class="boot-sub">启用遇到问题：${esc(error.message || error)}<br>请刷新页面重式。</div>`;
});
