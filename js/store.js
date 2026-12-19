import { DEFAULT_SETTINGS } from './data.js';

const KEY = 'zhiyin:preferences:v1';

function safeRead() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function safeWrite(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 私密窗口下仍可播放 */ }
}

export function createStore(onChange) {
  const saved = safeRead();
  const state = {
    settings: { ...DEFAULT_SETTINGS, ...(saved.settings || {}) },
    favorites: Array.isArray(saved.favorites) ? saved.favorites : [],
    recents: Array.isArray(saved.recents) ? saved.recents : [],
    histories: Array.isArray(saved.histories) ? saved.histories : [],
    playlists: Array.isArray(saved.playlists) ? saved.playlists : [],
  };

  function persist() {
    safeWrite({ settings: state.settings, favorites: state.favorites, recents: state.recents, histories: state.histories, playlists: state.playlists });
    if (onChange) onChange();
  }

  return {
    state,
    setSetting(key, value) {
      state.settings[key] = value;
      persist();
    },
    resetSettings() {
      state.settings = { ...DEFAULT_SETTINGS };
      persist();
    },
    isLiked(id) { return state.favorites.some((track) => track.id === id); },
    toggleLike(track) {
      const idx = state.favorites.findIndex((item) => item.id === track.id);
      if (idx >= 0) state.favorites.splice(idx, 1);
      else state.favorites.unshift(track);
      persist();
      return idx < 0;
    },
    addRecent(track) {
      state.recents = [track, ...state.recents.filter((item) => item.id !== track.id)].slice(0, 24);
      persist();
    },
    addHistory(keyword) {
      const word = keyword.trim();
      if (!word) return;
      state.histories = [word, ...state.histories.filter((item) => item !== word)].slice(0, 8);
      persist();
    },
    clearHistory() {
      state.histories = [];
      persist();
    },
    createPlaylist(title, trackIds) {
      const item = { id: 'me:' + Date.now().toString(36), title, tracks: trackIds.slice(), createdAt: Date.now() };
      state.playlists.unshift(item);
      persist();
      return item;
    },
    deletePlaylist(id) {
      state.playlists = state.playlists.filter((item) => item.id !== id);
      persist();
    },
    togglePlaylistTrack(id, track) {
      const list = state.playlists.find((item) => item.id === id);
      if (!list) return false;
      const had = list.tracks.includes(track.id);
      list.tracks = had ? list.tracks.filter((x) => x !== track.id) : [...list.tracks, track.id];
      persist();
      return !had;
    },
  };
}

// ---------- 本地音乐：音频二进制保存在浏览器 IndexedDB，不上传 ----------
const DB_NAME = 'zhiyin-local-library';
const STORE = 'tracks';

function openb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB 不可用'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withDB(mode, action) {
  const db = await openb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    const req = action(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('本地库写入中断'));
  });
}

export async function readLocalTracks() {
  try {
    const rows = await withDB('readonly', (store) => store.getAll());
    return (rows || []).map((row) => { const { audioBlub, ...meta } = row; return meta; });
  } catch {
    return [];
  }
}

export async function putLocalTrack(row) {
  return withDB('readwrite', (store) => store.put(row));
}

export async function readLocalTrack(id) {
  return withDB('readonly', (store) => store.get(id));
}

export async function deleteLocalTrack(id) {
  return withDB('readwrite', (store) => store.delete(id));
}
