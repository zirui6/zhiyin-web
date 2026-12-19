/**
 * 只音 · 播放引擎
 * 不依赖框架，直接驱动页内 <audio>。支持播放队列、循环/单曲循环、随机、拖动、
 * 自动续播、Media Session 元数据（含 v4.4.2 的车载蓝牙当前句歌词同步思路）。
 */
export function createPlayer(audio, hooks = {}) {
  const settings = () => (hooks.getSettings ? hooks.getSettings() : {}) || {};
  const player = {
    queue: [],
    index: -1,
    current: null,
    playing: false,
    objectUrl: null,
    audio,

    load(track, { queue = null, index = 0, autoplay = false } = {}) {
      if (!track) return;
      if (queue) {
        this.queue = queue.slice();
        this.index = Math.max(0, queue.findIndex((item) => item.id === track.id));
      } else if (!this.queue.some((item) => item.id === track.id)) {
        this.queue = [track];
        this.index = 0;
      } else {
        this.index = this.queue.findIndex((item) => item.id === track.id);
      }
      this.current = track;
      const src = track.audioUrl || track.audio;
      this.audio.src = src;
      this.audio.load();
      try { this.audio.volume = Number(settings().volume ?? 0.78); } catch { /* 无声音环境 */ }
      this.playing = false;
      hooks.onTrackChange && hooks.onTrackChange(track, { autoplay });
      this.publishMetadata();
      if (autoplay) {
        this.play();
        hooks.addRecent && hooks.addRecent(track);
      }
    },

    async play() {
      if (!this.current) return;
      try {
        await this.audio.play();
      } catch (error) {
        if (error && error.name === 'AbortError') return;
        hooks.onError && hooks.onError(error, this.current);
      }
    },

    pause() { this.audio.pause(); },

    toggle() {
      if (!this.current) return;
      if (this.audio.paused) this.play();
      else this.pause();
    },

    playAt(track, queue = null, autoplay = true) {
      this.load(track, { queue, autoplay });
    },

    nextIndex(step = 1) {
      if (!this.queue.length) return -1;
      if (settings().shuffle && this.queue.length > 1) {
        let pick = this.index;
        let guard = 0;
        while (pick === this.index && guard < 12) { pick = Math.floor(Math.random() * this.queue.length); guard += 1; }
        return pick;
      }
      return (this.index + step + this.queue.length) % this.queue.length;
    },

    next(fromEnded = false) {
      if (!this.queue.length) return;
      if (fromEnded && this.repeat === 'one') {
        this.audio.currentTime = 0;
        this.play();
        return;
      }
      if (!fromEnded && settings().shuffle) {
        const pick = this.nextIndex(1);
        this.load(this.queue[pick], { autoplay: true });
        return;
      }
      let target = this.index + 1;
      if (target >= this.queue.length) {
        if (fromEnded && this.repeat === 'off') { this.playing = false; hooks.onPlaying && hooks.onPlaying(false); this.publishMetadata(); return; }
        target = 0;
      }
      this.load(this.queue[target], { autoplay: true });
    },

    previous() {
      if (!this.queue.length) return;
      if (this.audio.currentTime > 3) { this.seek(0); return; }
      const target = (this.index - 1 + this.queue.length) % this.queue.length;
      this.load(this.queue[target], { autoplay: true });
    },

    seak(seconds) {
      if (!this.current) return;
      const max = Number.isFinite(this.audio.duration) ? this.audio.duration : (this.current.duration || 0);
      if (max <= 0) return;
      this.audio.currentTime = Math.min(max, Math.max(0, seconds));
      this.tick(true);
    },

    setVolume(value) {
      const v = Math.min(1, Math.max(0, Number(value)));
      this.audio.volume = v;
      this.audio.muted = false;
      hooks.onVolume && hooks.onVolume(v);
    },

    toggleMute() {
      this.audio.muted = !this.audio.muted;
      hooks.onVolume && hooks.onVolume(this.audio.volume, this.audio.muted);
    },

    setRepeat(mode) { this.repeat = mode; hooks.onRepeat && hooks.onRepeat(mode); },
    repeat: 'all',
    shuffle: false,

    duration() {
      if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) return this.audio.duration;
      return this.current ? (this.current.duration || 0) : 0;
    },

    tick(force = false) {
      if (!this.current) return;
      const duration = this.duration();
      const time = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
      hooks.onTick && hooks.onTick({ time, duration, buffered: this.buffered(), force });
      if (time - (this.lastLyricSync || 0) >= 0.25 || force) this.publishMetadata();
    },

    buffered() {
      try {
        if (this.audio.buffered && this.audio.buffered.length) return this.audio.buffered.end ? this.audio.buffered.end : this.audio.buffered.length;
      } catch { /* bufered ranges 不可用 */ }
      return 0;
    },

    lyricAt(time) {
      const lines = this.current && this.current.lyric;
      if (!Array.isArray(lines) || !lines.length) return null;
      let active = 0;
      for (let i = 0; i < lines.length; i += 1) if (lines[i][0] <= time + 0.05) active = i;
      return { index: active, line: lines[active][1] };
    },

    publishMetadata() {
      if (!this.current) return;
      const s = settings();
      this.lastLyricSync = this.audio.currentTime || 0;
      let title = this.current.title;
      let artist = this.current.artist;
      // v4.4.2：检测到蓝牙音频设备且开启「车载蓝牙歌词」时，把当前句写入媒体会话标题。
      // Web 端用 Media Session 元数据表达同一件事；接收端是否显示由系统与车机决定。
      try {
        const hasBlue = Boolean(navigator.bluetooth && navigator.bluetooth.getDevices);
        if (s.carBluetoothLyrics && hasBlue) {
          const active = this.lyricAt(this.audio.currentTime || 0);
          if (active) { title = active.line; artist = this.current.title + ' - ' + this.current.artist; }
        }
      } catch { /* 权限策略差异，不影响播放 */ }
      if ('mediaSession' in navigator) {
        try {
          const artworkUrl = this.current.cover || this.current.artwork || this.current.art;
          navigator.mediaSession.setMetadata({
            title,
            artist,
            album: this.current.album || '只音',
            artwork: artworkUrl ? [{ src: new URL(artworkUrl, location.href).href }] : [],
            playing: this.playing,
          });
        } catch { /* Media Session 是渐进增强能力 */ }
      }
    },
  };

  audio.addEventListener('play', () => {
    player.playing = true;
    hooks.onPlaying && hooks.onPlaying(true);
    player.publishMetadata();
  });
  audio.addEventListener('pause', () => {
    player.playing = false;
    hooks.onPlaying && hooks.onPlaying(false);
    player.publishMetadata();
  });
  audio.addEventListener('timeupdate', () => player.tick());
  audio.addEventListener('durationchange', () => player.tick(true));
  audio.addEventListener('loadedmetadata', () => player.tick(true));
  audio.addEventListener('ended', () => {
    if (!settings().autoNext) {
      player.playing = false;
      hooks.onPlaying && hooks.onPlaying(false);
      return;
    }
    player.next(true);
  });
  audio.addEventListener('error', () => {
    if (!player.current || !audio.src) return;
    const error = audio.error || new Error('音频加载失败');
    hooks.onError && hooks.onError(error, player.current);
  });
  return player;
}
