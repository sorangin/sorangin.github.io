(function (global) {
  'use strict';

  const SFX_NAMES = [
    'sndArrow',
    'sndEDead',
    'sndGold',
    'sndJump',
    'sndLand',
    'sndSlide',
    'sndSmack',
    'sndSpit',
    'sndSwordShing',
    'sndSwordSwing'
  ];

  const MUSIC_NAMES = ['sndMusic1', 'sndMusic2'];

  class SoundManager {
    constructor() {
      this.ctx = null;
      this.sfxGain = null;
      this.musicGain = null;
      this.buffers = {};
      this.htmlPool = {};
      this.musicTracks = {};
      this.currentMusicKey = null;
      this.currentMusicSource = null;
      this.currentHtmlMusic = null;
      this.unlocked = false;
      this.useWebAudio = typeof (global.AudioContext || global.webkitAudioContext) === 'function';
      this.isFileProtocol = global.location && global.location.protocol === 'file:';
      this.settings = { musicVol: 0.65, sfxVol: 0.9, muted: false, musicMuted: false };
      this.loadingStarted = false;
      this.pausedByVisibility = false;
    }

    initContext() {
      if (!this.useWebAudio || this.ctx) return;
      try {
        const AC = global.AudioContext || global.webkitAudioContext;
        this.ctx = new AC();
        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain.connect(this.ctx.destination);
        this.musicGain.connect(this.ctx.destination);
        this.applyVolumes();
      } catch (e) {
        this.useWebAudio = false;
      }
    }

    applySettings(settings) {
      this.settings = { ...this.settings, ...settings };
      this.applyVolumes();
    }

    applyVolumes() {
      const masterMute = this.settings.muted ? 0 : 1;
      const sfxV = masterMute * this.settings.sfxVol;
      const musV = masterMute * (this.settings.musicMuted ? 0 : this.settings.musicVol);

      if (this.sfxGain && this.ctx) {
        this.sfxGain.gain.setTargetAtTime(sfxV, this.ctx.currentTime, 0.02);
      }
      if (this.musicGain && this.ctx) {
        this.musicGain.gain.setTargetAtTime(musV, this.ctx.currentTime, 0.05);
      }
      if (this.currentHtmlMusic) {
        this.currentHtmlMusic.volume = Math.max(0, Math.min(1, musV));
      }
    }

    async preloadAll() {
      if (this.loadingStarted) return;
      this.loadingStarted = true;

      // Always create lightweight HTMLAudio pools as fallback (or primary under file://)
      for (const name of SFX_NAMES) {
        const pool = [];
        for (let i = 0; i < 3; i++) {
          const a = new Audio(`assets/audio/${name}.mp3`);
          a.preload = 'auto';
          pool.push(a);
        }
        this.htmlPool[name] = { idx: 0, pool };
      }

      if (!this.useWebAudio || this.isFileProtocol) return;
      this.initContext();
      if (!this.ctx) return;

      await Promise.all(
        SFX_NAMES.map(async (name) => {
          try {
            const resp = await fetch(`assets/audio/${name}.mp3`);
            if (!resp.ok) return;
            const buf = await resp.arrayBuffer();
            this.buffers[name] = await this.ctx.decodeAudioData(buf);
          } catch (e) {
            // HTMLAudio fallback handles it cleanly
          }
        })
      );
    }

    unlock() {
      this.unlocked = true;
      this.preloadAll();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    playSfx(name, opts = {}) {
      if (this.settings.muted || this.settings.sfxVol <= 0.01) return;
      const vol = opts.volume !== undefined ? opts.volume : 1.0;
      const rate = opts.pitchJitter ? 1 + (Math.random() * 2 - 1) * opts.pitchJitter : 1.0;

      if (this.ctx && this.buffers[name] && this.ctx.state === 'running') {
        try {
          const src = this.ctx.createBufferSource();
          src.buffer = this.buffers[name];
          src.playbackRate.value = rate;
          const g = this.ctx.createGain();
          g.gain.value = vol;
          src.connect(g);
          g.connect(this.sfxGain);
          src.start(0);
          return;
        } catch (e) {
          // Fall through to HTMLAudio
        }
      }

      const entry = this.htmlPool[name];
      if (entry) {
        const a = entry.pool[entry.idx];
        entry.idx = (entry.idx + 1) % entry.pool.length;
        try {
          a.currentTime = 0;
          a.volume = Math.max(0, Math.min(1, vol * this.settings.sfxVol));
          a.play().catch(() => {});
        } catch (e) {}
      }
    }

    playMusic(preferredName) {
      const name = preferredName || MUSIC_NAMES[Math.floor(Math.random() * MUSIC_NAMES.length)];
      if (this.currentMusicKey === name && this.currentHtmlMusic && !this.currentHtmlMusic.paused) {
        return;
      }
      this.stopMusic();
      this.currentMusicKey = name;

      let el = this.musicTracks[name];
      if (!el) {
        el = new Audio(`assets/audio/${name}.mp3`);
        el.loop = true;
        el.preload = 'auto';
        this.musicTracks[name] = el;
      }
      this.currentHtmlMusic = el;
      this.applyVolumes();
      el.currentTime = 0;
      if (!this.pausedByVisibility) {
        el.play().catch(() => {});
      }
    }

    stopMusic() {
      if (this.currentHtmlMusic) {
        try {
          this.currentHtmlMusic.pause();
        } catch (e) {}
      }
      this.currentHtmlMusic = null;
      this.currentMusicKey = null;
    }

    setAppBackgrounded(hidden) {
      this.pausedByVisibility = hidden;
      if (hidden) {
        if (this.currentHtmlMusic && !this.currentHtmlMusic.paused) {
          this.currentHtmlMusic.pause();
        }
        if (this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      } else {
        if (this.ctx && this.ctx.state === 'suspended' && this.unlocked) {
          this.ctx.resume().catch(() => {});
        }
        if (this.currentHtmlMusic && this.unlocked) {
          this.applyVolumes();
          this.currentHtmlMusic.play().catch(() => {});
        }
      }
    }
  }

  global.EscapeAudio = new SoundManager();
})(window);
