// Small World Audio Engine - dual WebAudio (HTTP) + HTML5 Audio (file://) support
(function () {
  class AudioEngine {
    constructor() {
      this.sfxEnabled = true;
      this.musicEnabled = true;
      this.sfxVolume = 0.75;
      this.musicVolume = 0.45;
      try {
        const sv = localStorage.getItem('sw_sfxVolume');
        if (sv !== null && !Number.isNaN(parseFloat(sv))) {
          this.sfxVolume = Math.max(0, Math.min(1, parseFloat(sv)));
          this.sfxEnabled = this.sfxVolume > 0;
        }
        const mv = localStorage.getItem('sw_musicVolume');
        if (mv !== null && !Number.isNaN(parseFloat(mv))) {
          this.musicVolume = Math.max(0, Math.min(1, parseFloat(mv)));
          this.musicEnabled = this.musicVolume > 0;
        }
      } catch {}
      this.unlocked = false;
      this.ctx = null;
      this.buffers = new Map();
      this.failedDecode = new Set();
      this.currentMusicName = null;
      this.currentMusicEl = null;
      this.soundMeta = (window.SW_ASSETS && window.SW_ASSETS.sounds) || {};
      this.pool = new Map();
    }

    unlock() {
      if (this.unlocked && (!this.ctx || this.ctx.state === 'running')) return;
      if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          this.ctx = new AC();
        } catch (_) {
          this.ctx = null;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => {
          if (this.ctx && this.ctx.state === 'running') this.unlocked = true;
        }).catch(() => {});
      } else {
        this.unlocked = true;
      }
      if (this.musicEnabled && this.currentMusicName && this.currentMusicEl && this.currentMusicEl.paused) {
        this.currentMusicEl.play().catch(() => {});
      }
    }

    preloadSFX() {
      // Preload short SFX elements so file:// playback is instant; over http also decode to AudioBuffer
      const isHttp = location.protocol === 'http:' || location.protocol === 'https:';
      for (const [name, meta] of Object.entries(this.soundMeta)) {
        if (meta.kind === 1) continue; // music streams via <audio>
        const src = 'assets/sounds/' + meta.file;
        const arr = [];
        for (let i = 0; i < 3; i++) {
          const a = new Audio(src);
          a.preload = 'auto';
          arr.push(a);
        }
        this.pool.set(name, { idx: 0, els: arr, src });
        if (isHttp && this.ctx) {
          fetch(src)
            .then((r) => r.arrayBuffer())
            .then((buf) => this.ctx.decodeAudioData(buf))
            .then((decoded) => this.buffers.set(name, decoded))
            .catch(() => this.failedDecode.add(name));
        }
      }
    }

    play(name, volumeScale = 1) {
      if (!this.sfxEnabled || !name) return;
      const meta = this.soundMeta[name];
      if (!meta) return;
      const vol = Math.max(0, Math.min(1, this.sfxVolume * (meta.vol ?? 1) * volumeScale));
      if (vol <= 0.001) return;

      if (this.ctx && this.buffers.has(name)) {
        try {
          if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          const src = this.ctx.createBufferSource();
          src.buffer = this.buffers.get(name);
          const gain = this.ctx.createGain();
          gain.gain.value = vol;
          src.connect(gain);
          gain.connect(this.ctx.destination);
          src.start(0);
          return;
        } catch (_) {
          // fallback to HTML5 pool
        }
      }

      let entry = this.pool.get(name);
      if (!entry) {
        const src = 'assets/sounds/' + meta.file;
        entry = { idx: 0, els: [new Audio(src), new Audio(src)], src };
        this.pool.set(name, entry);
      }
      const el = entry.els[entry.idx];
      entry.idx = (entry.idx + 1) % entry.els.length;
      try {
        el.pause();
        el.currentTime = 0;
        el.volume = vol;
        el.play().catch(() => {});
      } catch (_) {}
    }

    choose(names, volumeScale = 1) {
      if (!names || !names.length) return;
      const pick = names[Math.floor(Math.random() * names.length)];
      this.play(pick, volumeScale);
    }

    loopMusic(name) {
      if (this.currentMusicName === name && this.currentMusicEl) {
        if (this.musicEnabled && this.currentMusicEl.paused && this.unlocked) {
          this.currentMusicEl.play().catch(() => {});
        }
        return;
      }
      this.stopMusic();
      const meta = this.soundMeta[name];
      if (!meta) return;
      this.currentMusicName = name;
      const el = new Audio('assets/sounds/' + meta.file);
      el.loop = true;
      el.volume = this.musicEnabled ? this.musicVolume : 0;
      this.currentMusicEl = el;
      if (this.musicEnabled && this.unlocked) {
        el.play().catch(() => {});
      }
    }

    stopMusic() {
      if (this.currentMusicEl) {
        try {
          this.currentMusicEl.pause();
          this.currentMusicEl.currentTime = 0;
        } catch (_) {}
      }
      this.currentMusicEl = null;
      this.currentMusicName = null;
    }

    setSfxEnabled(v) {
      this.sfxEnabled = !!v;
    }

    setMusicEnabled(v) {
      this.musicEnabled = !!v;
      if (this.currentMusicEl) {
        this.currentMusicEl.volume = this.musicEnabled ? this.musicVolume : 0;
        if (this.musicEnabled && this.unlocked && this.currentMusicEl.paused) {
          this.currentMusicEl.play().catch(() => {});
        } else if (!this.musicEnabled && !this.currentMusicEl.paused) {
          this.currentMusicEl.pause();
        }
      }
    }

    setSfxVolume(v) {
      this.sfxVolume = Math.max(0, Math.min(1, v));
      try { localStorage.setItem('sw_sfxVolume', String(this.sfxVolume)); } catch {}
    }

    setMusicVolume(v) {
      this.musicVolume = Math.max(0, Math.min(1, v));
      try { localStorage.setItem('sw_musicVolume', String(this.musicVolume)); } catch {}
      if (this.currentMusicEl && this.musicEnabled) {
        this.currentMusicEl.volume = this.musicVolume;
      }
    }
  }

  window.SWAudio = new AudioEngine();
})();
