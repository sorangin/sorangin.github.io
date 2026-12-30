(function () {
  "use strict";

  const YTK = (window.YTK = window.YTK || {});

  const isFileProtocol = typeof location !== "undefined" && location.protocol === "file:";

  class AudioManager {
    constructor() {
      this.ctx = null;
      this.sfxGain = null;
      this.musicGain = null;
      this.buffers = new Map();
      this.loadingPromises = new Map();
      this.activeNodes = new Map(); // name -> Set<AudioBufferSourceNode>
      this.htmlPool = new Map(); // name -> Audio[]
      this.musicName = null;
      this.musicSource = null;
      this.musicHtml = null;

      this.sfxEnabled = true;
      this.musicEnabled = true;
      this.sfxVolume = 0.85;
      this.musicVolume = 0.65;
      this._loadSettings();
      this.unlocked = false;
      this.useWebAudio = !isFileProtocol && !!(window.AudioContext || window.webkitAudioContext);
    }

    _loadSettings() {
      try {
        const raw = localStorage.getItem("ytk_audio_v1");
        if (!raw) return;
        const s = JSON.parse(raw);
        if (typeof s.sfxEnabled === "boolean") this.sfxEnabled = s.sfxEnabled;
        if (typeof s.musicEnabled === "boolean") this.musicEnabled = s.musicEnabled;
        if (typeof s.sfxVolume === "number" && Number.isFinite(s.sfxVolume)) {
          this.sfxVolume = Math.max(0, Math.min(1, s.sfxVolume));
        }
        if (typeof s.musicVolume === "number" && Number.isFinite(s.musicVolume)) {
          this.musicVolume = Math.max(0, Math.min(1, s.musicVolume));
        }
      } catch (_) {}
    }

    _saveSettings() {
      try {
        localStorage.setItem(
          "ytk_audio_v1",
          JSON.stringify({
            sfxEnabled: this.sfxEnabled,
            musicEnabled: this.musicEnabled,
            sfxVolume: this.sfxVolume,
            musicVolume: this.musicVolume,
          })
        );
      } catch (_) {}
    }

    init() {
      this.sounds = (window.YTK_DATA && window.YTK_DATA.sounds) || {};
      if (this.useWebAudio && !this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain.connect(this.ctx.destination);
        this.musicGain.connect(this.ctx.destination);
        this._syncGains();
      }
    }

    unlock() {
      this.unlocked = true;
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (this.useWebAudio && this.buffers.size === 0) {
        // Preload SFX asynchronously in background; music loads on demand
        for (const [name, info] of Object.entries(this.sounds)) {
          if (!info.isMusic) {
            this._loadBuffer(name);
          }
        }
      }
      if (this.musicName && this.musicEnabled && !this._isMusicActive()) {
        const pending = this.musicName;
        this.musicName = null;
        this.playMusic(pending);
      }
    }

    _syncGains() {
      const sVol = this.sfxEnabled ? this.sfxVolume : 0;
      const mVol = this.musicEnabled ? this.musicVolume : 0;
      if (this.sfxGain && this.ctx) {
        this.sfxGain.gain.setValueAtTime(sVol, this.ctx.currentTime);
      }
      if (this.musicGain && this.ctx) {
        this.musicGain.gain.setValueAtTime(mVol, this.ctx.currentTime);
      }
      if (this.musicHtml) {
        const meta = this.sounds[this.musicName];
        const base = meta ? meta.volume : 1;
        this.musicHtml.volume = Math.max(0, Math.min(1, mVol * base));
      }
    }

    setSfxEnabled(val) {
      this.sfxEnabled = !!val;
      if (!this.sfxEnabled) this.stopAllSfx();
      this._syncGains();
      this._saveSettings();
    }

    setMusicEnabled(val) {
      this.musicEnabled = !!val;
      if (!this.musicEnabled) {
        this._stopMusicNodes();
      } else if (this.musicName) {
        const name = this.musicName;
        this.musicName = null;
        this.playMusic(name);
      }
      this._syncGains();
      this._saveSettings();
    }

    setSfxVolume(v) {
      this.sfxVolume = Math.max(0, Math.min(1, v));
      this._syncGains();
      this._saveSettings();
    }

    setMusicVolume(v) {
      this.musicVolume = Math.max(0, Math.min(1, v));
      this._syncGains();
      this._saveSettings();
    }

    _loadBuffer(name) {
      if (!this.useWebAudio || !this.ctx) return Promise.resolve(null);
      if (this.buffers.has(name)) return Promise.resolve(this.buffers.get(name));
      if (this.loadingPromises.has(name)) return this.loadingPromises.get(name);
      const info = this.sounds[name];
      if (!info) return Promise.resolve(null);

      const p = fetch(info.file)
        .then((res) => {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.arrayBuffer();
        })
        .then((buf) => this.ctx.decodeAudioData(buf))
        .then((decoded) => {
          this.buffers.set(name, decoded);
          return decoded;
        })
        .catch(() => {
          // If fetch fails (e.g., strict CORS), switch seamlessly to HTML5 audio fallback
          this.useWebAudio = false;
          return null;
        });

      this.loadingPromises.set(name, p);
      return p;
    }

    _trackNode(name, src) {
      let set = this.activeNodes.get(name);
      if (!set) {
        set = new Set();
        this.activeNodes.set(name, set);
      }
      set.add(src);
      src.onended = () => {
        set.delete(src);
        if (this.musicSource === src) {
          this.musicSource = null;
        }
      };
    }

    isPlaying(name) {
      const set = this.activeNodes.get(name);
      if (set && set.size > 0) return true;
      const pool = this.htmlPool.get(name);
      if (pool) {
        for (const a of pool) {
          if (!a.paused && !a.ended) return true;
        }
      }
      if (this.musicName === name && this._isMusicActive()) return true;
      return false;
    }

    _isMusicActive() {
      if (this.musicSource) return true;
      if (this.musicHtml && !this.musicHtml.paused) return true;
      return false;
    }

    playSfx(name, volScale = 1) {
      if (!this.sfxEnabled || !this.sounds[name]) return;
      const info = this.sounds[name];

      if (this.useWebAudio && this.ctx) {
        const buf = this.buffers.get(name);
        if (buf) {
          this._playWebAudioSfx(name, buf, info.volume * volScale);
        } else {
          this._loadBuffer(name).then((decoded) => {
            if (decoded && this.sfxEnabled) {
              this._playWebAudioSfx(name, decoded, info.volume * volScale);
            } else if (!this.useWebAudio && this.sfxEnabled) {
              this._playHtmlSfx(name, info, volScale);
            }
          });
        }
        return;
      }
      this._playHtmlSfx(name, info, volScale);
    }

    _playWebAudioSfx(name, buffer, gainVal) {
      if (!this.ctx || !this.unlocked) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const g = this.ctx.createGain();
      g.gain.value = Math.max(0, Math.min(1, gainVal));
      src.connect(g);
      g.connect(this.sfxGain);
      this._trackNode(name, src);
      src.start(0);
    }

    _playHtmlSfx(name, info, volScale) {
      if (!this.unlocked) return;
      let pool = this.htmlPool.get(name);
      if (!pool) {
        pool = [];
        this.htmlPool.set(name, pool);
      }
      let audio = pool.find((a) => a.paused || a.ended);
      if (!audio) {
        if (pool.length >= 6) {
          audio = pool[0];
          audio.currentTime = 0;
        } else {
          audio = new Audio(info.file);
          pool.push(audio);
        }
      } else {
        audio.currentTime = 0;
      }
      audio.volume = Math.max(0, Math.min(1, this.sfxVolume * info.volume * volScale));
      audio.play().catch(() => {});
    }

    playSfxUnique(name, volScale = 1) {
      if (!this.isPlaying(name)) {
        this.playSfx(name, volScale);
      }
    }

    playMusic(name) {
      if (this.musicName === name && this._isMusicActive()) return;
      this.musicName = name;
      this._stopMusicNodes();
      if (!this.musicEnabled || !this.sounds[name] || !this.unlocked) return;
      const info = this.sounds[name];

      if (this.useWebAudio && this.ctx) {
        const expectedName = name;
        this._loadBuffer(name).then((decoded) => {
          if (!decoded || this.musicName !== expectedName || !this.musicEnabled) return;
          if (!this.useWebAudio) {
            this._playHtmlMusic(info);
            return;
          }
          this._stopMusicNodes();
          const src = this.ctx.createBufferSource();
          src.buffer = decoded;
          src.loop = true;
          const g = this.ctx.createGain();
          g.gain.value = info.volume;
          src.connect(g);
          g.connect(this.musicGain);
          this.musicSource = src;
          src.start(0);
        });
        return;
      }
      this._playHtmlMusic(info);
    }

    _playHtmlMusic(info) {
      if (this.musicHtml) {
        this.musicHtml.pause();
      }
      const a = new Audio(info.file);
      a.loop = true;
      a.volume = Math.max(0, Math.min(1, this.musicVolume * info.volume));
      this.musicHtml = a;
      a.play().catch(() => {});
    }

    _stopMusicNodes() {
      if (this.musicSource) {
        try {
          this.musicSource.stop();
        } catch (_) {}
        this.musicSource = null;
      }
      if (this.musicHtml) {
        try {
          this.musicHtml.pause();
          this.musicHtml.currentTime = 0;
        } catch (_) {}
        this.musicHtml = null;
      }
    }

    stopAllSfx() {
      for (const set of this.activeNodes.values()) {
        for (const src of set) {
          try {
            src.stop();
          } catch (_) {}
        }
        set.clear();
      }
      for (const pool of this.htmlPool.values()) {
        for (const a of pool) {
          try {
            a.pause();
            a.currentTime = 0;
          } catch (_) {}
        }
      }
    }

    stopAll() {
      this.stopAllSfx();
      this.musicName = null;
      this._stopMusicNodes();
    }

    choose(...items) {
      return items[Math.floor(Math.random() * items.length)];
    }
  }

  YTK.audio = new AudioManager();
})();
