(function (global) {
  'use strict';

  const GROUND_Y = global.EscapeBiomes.GROUND_Y;
  const STAND_Y = GROUND_Y - 101; // sM feet are +101 below origin -> 634

  // Per-sprite foot Y correction so every animation plants firmly on GROUND_Y
  const HERO_DRAW_Y_OFFSET = {
    sM: 0,
    sMNoSword: 0,
    sMAttk1: -31,
    sMAttk2: -28,
    sMJump: 0,
    sMFall: 0,
    sMFlip: 0,
    sMJumpAttk: -20,
    sMSlide: -32,
    sMSlideAttk: -42,
    sMSpit: -35,
    sMHurt: -26,
    sMDead: -42,
    sMDeadArrow: -42,
    sMDeadBarricade: -14,
    sMDeadBarricade2: -60,
    sMDeadLog: 30
  };

  function rectsOverlap(a, b) {
    return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  }

  function buildTintedSheet(sourceImg, fromSkin, fromTunic, toSkin, toTunic) {
    const c = document.createElement('canvas');
    c.width = sourceImg.width;
    c.height = sourceImg.height;
    const g = c.getContext('2d');
    g.drawImage(sourceImg, 0, 0);
    const imgData = g.getImageData(0, 0, c.width, c.height);
    const d = imgData.data;

    const [fsr, fsg, fsb] = fromSkin;
    const [ftr, ftg, ftb] = fromTunic;
    const [tsr, tsg, tsb] = toSkin;
    const [ttr, ttg, ttb] = toTunic;

    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 20) continue;
      const r = d[i], gr = d[i + 1], b = d[i + 2];
      // Match peach skin pixels (including slight AA blends)
      if (Math.abs(r - fsr) < 35 && Math.abs(gr - fsg) < 35 && Math.abs(b - fsb) < 35 && r > b + 20) {
        const lum = (r + gr + b) / (fsr + fsg + fsb);
        d[i] = Math.min(255, Math.round(tsr * lum));
        d[i + 1] = Math.min(255, Math.round(tsg * lum));
        d[i + 2] = Math.min(255, Math.round(tsb * lum));
      } else if (Math.abs(r - ftr) < 28 && Math.abs(gr - ftg) < 28 && Math.abs(b - ftb) < 28 && r > b + 12) {
        const lum = (r + gr + b) / (ftr + ftg + ftb);
        d[i] = Math.min(255, Math.round(ttr * lum));
        d[i + 1] = Math.min(255, Math.round(ttg * lum));
        d[i + 2] = Math.min(255, Math.round(ttb * lum));
      }
    }
    g.putImageData(imgData, 0, 0);
    return c;
  }

  class EscapeGame {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.callbacks = callbacks || {};
      this.atlas = global.ESCAPE_ATLAS || {};
      this.assets = { sheets: {}, tintedHero: null, tintedEnemies: null };
      this.biomes = new global.EscapeBiomes.BiomeRenderer(this.assets);
      this.spawner = new global.EscapeSpawner.PatternSpawner();

      this.viewW = 1920;
      this.viewH = 1080;
      this.dpr = 1;

      this.state = 'loading'; // loading | menu | intro | playing | paused | dying | gameover
      this.save = global.EscapeStorage.loadSave();
      global.EscapeAudio.applySettings(this.save.settings);

      this.activePointers = new Map();
      this.buttonStates = { jump: 0, slide: 0, spit: 0, hit: 0 };
      this.swipeStarts = new Map();

      this.lastTime = 0;
      this.rafId = null;
      this.ready = false;

      // Gameplay runtime state
      this.score = 0;
      this.rawObstaclesPassed = 0;
      this.runGold = 0;
      this.runKills = 0;
      this.runBirdsSpit = 0;
      this.runArrowsParried = 0;
      this.runMaxCombo = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.worldSpeed = -20;
      this.spitUnlocked = false;
      this.spitCooldown = 0;
      this.biome = global.EscapeBiomes.BIOMES[0];
      this.banner = null;
      this.shakeTimer = 0;
      this.shakeAmp = 0;
      this.hitstop = 0;
      this.deathCause = 'guard';
      this.deathTimer = 0;
      this.goldIconPop = 1;
      this.goldHudTimer = 0;

      this.intro = { active: false, timer: 0, doorSmashed: false, swordCaught: false, sword: null };

      this.player = {
        x: 249,
        y: STAND_Y,
        vy: 0,
        sprite: 'sM',
        frame: 0,
        hp: 1,
        maxHp: 4,
        jumpsUsed: 0,
        slide: false,
        slideTimer: 0,
        hurtTimer: 0,
        dead: 0,
        attk: 0, // 0 none, 1 first slash, 2 combo queued/active
        attkCooldown: 0,
        attkHitDone: false,
        jumpBuffer: 0,
        slideBuffer: 0,
        coyoteTimer: 0,
        onGround: true
      };

      this.enemies = [];
      this.obstacles = [];
      this.projectiles = [];
      this.pickups = [];
      this.pitfalls = [];
      this.particles = [];
      this.popups = [];
      this.slashArcs = [];
      this.warnings = [];

      this.bindInputs();
      this.handleResize();
    }

    async loadAllAssets(onProgress) {
      const entries = [
        ['sheet_hero', 'assets/sprites/atlas_hero.png'],
        ['sheet_enemies', 'assets/sprites/atlas_enemies.png'],
        ['sheet_world', 'assets/sprites/atlas_world.png'],
        ['sheet_ui', 'assets/sprites/atlas_ui.png'],
        ['bgMainMenu', 'assets/backgrounds/bgMainMenu.jpg'],
        ['bgLvl1', 'assets/backgrounds/bgLvl1.png'],
        ['bgShadows', 'assets/backgrounds/bgShadows.png'],
        ['bgLvl1Clouds', 'assets/backgrounds/bgLvl1Clouds.png'],
        ['sHowToPlayScreen', 'assets/backgrounds/sHowToPlayScreen.png']
      ];

      let loaded = 0;
      const loadImg = (key, src) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            loaded++;
            if (onProgress) onProgress(loaded / entries.length);
            resolve([key, img]);
          };
          img.onerror = () => {
            loaded++;
            if (onProgress) onProgress(loaded / entries.length);
            resolve([key, null]);
          };
          img.src = src;
        });

      const results = await Promise.all(entries.map(([k, s]) => loadImg(k, s)));
      for (const [key, img] of results) {
        if (key.startsWith('sheet_')) {
          this.assets.sheets[key.replace('sheet_', '')] = img;
        } else {
          this.assets[key] = img;
        }
      }

      this.applySkinPalette(this.save.activeSkin);
      this.ready = true;
      this.state = 'menu';
      if (this.callbacks.onReady) this.callbacks.onReady();
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
      this.startLoop();
    }

    applySkinPalette(skinId) {
      const skin = global.EscapeStorage.SKINS.find((s) => s.id === skinId) || global.EscapeStorage.SKINS[0];
      const baseHero = this.assets.sheets.hero;
      if (baseHero) {
        if (skin.id === 'prisoner') {
          this.assets.tintedHero = baseHero;
        } else {
          this.assets.tintedHero = buildTintedSheet(
            baseHero,
            [252, 209, 174],
            [92, 70, 49],
            skin.skinColor,
            skin.tunicColor
          );
        }
      }
      const baseEnemies = this.assets.sheets.enemies;
      if (baseEnemies) {
        if (skin.id === 'zombie') {
          this.assets.tintedEnemies = buildTintedSheet(
            baseEnemies,
            [252, 209, 174],
            [74, 114, 152],
            [168, 212, 148],
            [72, 56, 92]
          );
        } else {
          this.assets.tintedEnemies = baseEnemies;
        }
      }
    }

    handleResize() {
      const rect = this.canvas.parentElement
        ? this.canvas.parentElement.getBoundingClientRect()
        : { width: global.innerWidth, height: global.innerHeight };
      const cssW = Math.max(320, rect.width || global.innerWidth);
      const cssH = Math.max(240, rect.height || global.innerHeight);
      const dpr = Math.min(2.2, global.devicePixelRatio || 1);

      this.dpr = dpr;
      this.canvas.width = Math.round(cssW * dpr);
      this.canvas.height = Math.round(cssH * dpr);

      const aspect = cssW / cssH;
      if (aspect >= 1.55) {
        this.viewH = 1080;
        this.viewW = Math.round(1080 * aspect);
      } else {
        // Portrait / narrow tablet fallback: fit 1800 width cleanly without cutting buttons
        this.viewW = 1800;
        this.viewH = Math.max(1080, Math.round(1800 / aspect));
      }
    }

    spawnEdgeX() {
      return Math.max(2050, this.viewW + 140);
    }

    getButtonLayout() {
      const y = this.viewH - 132;
      const leftPad = Math.max(148, this.viewW * 0.08);
      const rightPad = Math.max(148, this.viewW * 0.08);
      const gap = Math.min(340, Math.max(255, this.viewW * 0.165));
      return {
        jump: { x: leftPad, y, r: 112 },
        slide: { x: leftPad + gap, y, r: 112 },
        spit: { x: this.viewW - rightPad - gap, y, r: 112 },
        hit: { x: this.viewW - rightPad, y, r: 112 }
      };
    }

    clientToVirtual(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = (clientX - rect.left) / Math.max(1, rect.width);
      const ny = (clientY - rect.top) / Math.max(1, rect.height);
      return { x: nx * this.viewW, y: ny * this.viewH };
    }

    bindInputs() {
      this.onKeyDown = (e) => {
        if (e.repeat) return;
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        global.EscapeAudio.unlock();

        const openSubModal = document.querySelector('#shop-modal:not(.hidden), #trophy-modal:not(.hidden), #settings-modal:not(.hidden), #howto-modal:not(.hidden)');
        if (openSubModal) {
          if (e.code === 'Escape') {
            openSubModal.classList.add('hidden');
          }
          return;
        }

        if (this.state === 'menu') {
          if (e.code === 'Enter' || e.code === 'Space') {
            e.preventDefault();
            this.startNewRun(true);
          }
          return;
        }

        if (this.state === 'gameover') {
          if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') {
            e.preventDefault();
            this.startNewRun(false);
          }
          return;
        }

        if (this.state === 'intro') {
          if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Enter') {
            e.preventDefault();
            this.finishIntroImmediately();
          }
          return;
        }

        if (e.code === 'Escape' || e.code === 'KeyP') {
          if (this.state === 'playing') {
            this.pauseGame();
            return;
          } else if (this.state === 'paused') {
            this.resumeGame();
            return;
          }
        }

        if (e.code === 'KeyM') {
          this.save.settings.musicMuted = !this.save.settings.musicMuted;
          global.EscapeStorage.writeSave(this.save);
          global.EscapeAudio.applySettings(this.save.settings);
          if (this.callbacks.onSettingsChanged) this.callbacks.onSettingsChanged(this.save.settings);
          return;
        }

        if (this.state !== 'playing') return;

        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault();
          this.triggerJump();
        } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault();
          this.triggerSlide();
        } else if (e.code === 'Space' || e.code === 'KeyJ' || e.code === 'KeyK' || e.code === 'ArrowRight') {
          e.preventDefault();
          this.triggerHit();
        } else if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
          e.preventDefault();
          this.triggerSpit();
        }
      };

      this.onPointerDown = (e) => {
        global.EscapeAudio.unlock();
        const pt = this.clientToVirtual(e.clientX, e.clientY);

        if (this.state === 'menu') {
          // Map pointer into exact cover-cropped bgMainMenu 1920x1080 space
          const r = this.getMenuCoverRect();
          const sx = ((pt.x - r.x) / r.w) * 1920;
          const sy = ((pt.y - r.y) / r.h) * 1080;
          if (Math.hypot(sx - 290, sy - 875) < 195) {
            this.startNewRun(true);
            return;
          }
          if (Math.hypot(sx - 1495, sy - 940) < 130) {
            if (this.callbacks.onOpenModal) this.callbacks.onOpenModal('trophy');
            return;
          }
          if (Math.hypot(sx - 1780, sy - 940) < 130) {
            if (this.callbacks.onOpenModal) this.callbacks.onOpenModal('settings');
            return;
          }
          return;
        }

        if (this.state === 'intro') {
          this.finishIntroImmediately();
          return;
        }

        if (this.state !== 'playing') return;

        const mode = this.save.settings.controlMode;
        const showBtns = mode !== 'swipe';
        if (showBtns) {
          const layout = this.getButtonLayout();
          const hitAction = (btn, name, fn) => {
            if (Math.hypot(pt.x - btn.x, pt.y - btn.y) <= btn.r * 1.18) {
              this.activePointers.set(e.pointerId, name);
              this.buttonStates[name] = 1;
              fn();
              return true;
            }
            return false;
          };
          if (hitAction(layout.jump, 'jump', () => this.triggerJump())) return;
          if (hitAction(layout.slide, 'slide', () => this.triggerSlide())) return;
          if (this.spitUnlocked && hitAction(layout.spit, 'spit', () => this.triggerSpit())) return;
          if (hitAction(layout.hit, 'hit', () => this.triggerHit())) return;
        }

        // Swipe / tap zone handling
        if (mode !== 'buttons') {
          this.swipeStarts.set(e.pointerId, { x: pt.x, y: pt.y, time: performance.now(), acted: false });
        }
      };

      this.onPointerMove = (e) => {
        if (this.state !== 'playing') return;
        const st = this.swipeStarts.get(e.pointerId);
        if (!st || st.acted) return;
        const pt = this.clientToVirtual(e.clientX, e.clientY);
        const dx = pt.x - st.x;
        const dy = pt.y - st.y;
        if (Math.abs(dy) > 46 && Math.abs(dy) > Math.abs(dx)) {
          st.acted = true;
          if (dy < 0) this.triggerJump();
          else this.triggerSlide();
        } else if (dx > 58 && Math.abs(dx) > Math.abs(dy)) {
          st.acted = true;
          this.triggerHit();
        } else if (dx < -58 && Math.abs(dx) > Math.abs(dy)) {
          st.acted = true;
          if (this.spitUnlocked) this.triggerSpit();
        }
      };

      this.onPointerUp = (e) => {
        const act = this.activePointers.get(e.pointerId);
        if (act) {
          this.buttonStates[act] = 0;
          this.activePointers.delete(e.pointerId);
        }
        const st = this.swipeStarts.get(e.pointerId);
        if (st && !st.acted && this.state === 'playing') {
          // Quick tap without swipe: right half -> Hit, left half -> Jump
          if (st.x >= this.viewW * 0.5) {
            if (this.spitUnlocked && st.y < this.viewH * 0.45 && this.enemies.some((en) => en.type === 'bird' && !en.dead)) {
              this.triggerSpit();
            } else {
              this.triggerHit();
            }
          } else {
            this.triggerJump();
          }
        }
        this.swipeStarts.delete(e.pointerId);
      };

      global.addEventListener('keydown', this.onKeyDown);
      this.canvas.addEventListener('pointerdown', this.onPointerDown);
      global.addEventListener('pointermove', this.onPointerMove);
      global.addEventListener('pointerup', this.onPointerUp);
      global.addEventListener('pointercancel', this.onPointerUp);
      global.addEventListener('resize', () => this.handleResize());
    }

    haptic(ms) {
      if (this.save.settings.haptics && global.navigator && typeof global.navigator.vibrate === 'function') {
        try {
          global.navigator.vibrate(ms);
        } catch (e) {}
      }
    }

    startNewRun(withIntro) {
      global.EscapeAudio.unlock();
      global.EscapeAudio.playMusic();

      this.score = 0;
      this.rawObstaclesPassed = 0;
      this.runGold = 0;
      this.runKills = 0;
      this.runBirdsSpit = 0;
      this.runArrowsParried = 0;
      this.runMaxCombo = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.worldSpeed = -20;
      this.spitUnlocked = this.save.upgrades.flask > 0;
      this.spitCooldown = 0;
      this.biome = global.EscapeBiomes.BIOMES[0];
      this.biomes.reset();
      this.spawner.reset();
      this.banner = null;
      this.shakeTimer = 0;
      this.hitstop = 0;
      this.deathCause = 'guard';
      this.deathTimer = 0;
      this.goldIconPop = 1;
      this.goldHudTimer = 0;

      const startHp = 1 + (this.save.upgrades.armor || 0);
      this.player = {
        x: 249,
        y: STAND_Y,
        vy: 0,
        sprite: 'sM',
        frame: 0,
        hp: startHp,
        maxHp: 4,
        jumpsUsed: 0,
        slide: false,
        slideTimer: 0,
        hurtTimer: 0,
        dead: 0,
        attk: 0,
        attkCooldown: 0,
        attkHitDone: false,
        jumpBuffer: 0,
        slideBuffer: 0,
        coyoteTimer: 0,
        onGround: true
      };

      this.enemies = [];
      this.obstacles = [];
      this.projectiles = [];
      this.pickups = [];
      this.pitfalls = [];
      this.particles = [];
      this.popups = [];
      this.slashArcs = [];
      this.warnings = [];

      const playIntro = withIntro && !this.save.settings.skipIntro;
      if (playIntro) {
        this.state = 'intro';
        this.player.sprite = 'sMNoSword';
        this.intro = {
          active: true,
          timer: 0,
          doorSmashed: false,
          swordCaught: false,
          sword: { x: 830, y: 664, vx: -13, vy: -18, frame: 0 }
        };
        this.triggerShake(14, 14);
        global.EscapeAudio.playSfx('sndSmack', { volume: 0.7 });
        this.showBanner('ESCAPE!', 'GRAB THE SWORD AND RUN!', '#fbbf24', 100);
      } else {
        this.state = 'playing';
        this.showBanner('BREAKOUT!', 'RUN FOR YOUR LIFE!', '#fbbf24', 85);
      }

      if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
    }

    finishIntroImmediately() {
      if (this.state !== 'intro') return;
      this.intro.active = false;
      this.intro.swordCaught = true;
      this.player.sprite = 'sM';
      global.EscapeAudio.playSfx('sndSwordShing');
      this.state = 'playing';
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
    }

    pauseGame() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
    }

    resumeGame() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.lastTime = performance.now();
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
    }

    goToMenu() {
      this.state = 'menu';
      global.EscapeAudio.stopMusic();
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
    }

    // --- Player Actions ---
    triggerJump() {
      this.player.jumpBuffer = 7;
      this.executeBufferedJump();
    }

    executeBufferedJump() {
      const p = this.player;
      if (p.dead > 0 || p.jumpBuffer <= 0) return false;

      if (p.onGround || p.coyoteTimer > 0) {
        p.jumpBuffer = 0;
        p.coyoteTimer = 0;
        p.onGround = false;
        p.slide = false;
        p.slideTimer = 0;
        p.vy = -21;
        p.jumpsUsed = 1;
        p.sprite = 'sMJump';
        p.frame = 0;
        global.EscapeAudio.playSfx('sndJump', { volume: 0.65, pitchJitter: 0.05 });
        this.spawnDust(p.x, GROUND_Y, 6, '#cbd5e1');
        return true;
      } else if (p.jumpsUsed === 1) {
        p.jumpBuffer = 0;
        p.slide = false;
        p.slideTimer = 0;
        p.vy = -20.5;
        p.jumpsUsed = 2;
        p.sprite = 'sMFlip';
        p.frame = 0;
        global.EscapeAudio.playSfx('sndJump', { volume: 0.72, pitchJitter: 0.08 });
        this.spawnDust(p.x, p.y + 40, 8, '#e2e8f0');
        return true;
      }
      return false;
    }

    triggerSlide() {
      const p = this.player;
      if (p.dead > 0) return;

      if (!p.onGround) {
        // Fast-fall + buffer ground slide!
        p.vy = Math.max(p.vy, 24);
        p.slideBuffer = 12;
        return;
      }

      if (!p.slide) {
        p.slide = true;
        p.slideTimer = 46;
        p.attk = 0;
        p.sprite = 'sMSlide';
        p.frame = 0;
        global.EscapeAudio.playSfx('sndSlide');
        this.spawnDust(p.x - 20, GROUND_Y, 5, '#94a3b8');
      } else {
        // Refresh slightly if re-tapped
        p.slideTimer = Math.max(p.slideTimer, 30);
      }
    }

    triggerHit() {
      const p = this.player;
      if (p.dead > 0) return;

      if (p.attk === 0) {
        p.attk = 1;
        p.attkCooldown = 0;
        p.attkHitDone = false;
        p.frame = 0;
        global.EscapeAudio.playSfx('sndSwordSwing', { pitchJitter: 0.06 });
        if (p.slide) p.sprite = 'sMSlideAttk';
        else if (!p.onGround) p.sprite = 'sMJumpAttk';
        else p.sprite = 'sMAttk1';
        this.slashArcs.push({ x: p.x + 80, y: p.y - 10, life: 11, maxLife: 11, kind: 1 });
      } else if (p.attk === 1 && p.sprite === 'sMAttk1' && p.frame >= 2.5) {
        // Queue combo thrust!
        p.attk = 2;
      }
    }

    triggerSpit() {
      const p = this.player;
      if (p.dead > 0 || !this.spitUnlocked || this.spitCooldown > 0) return;
      this.spitCooldown = 16;
      p.attk = 0;
      p.sprite = 'sMSpit';
      p.frame = 0;
      global.EscapeAudio.playSfx('sndSpit');
      this.projectiles.push({
        kind: 'spit',
        x: p.x + 42,
        y: p.y - 45,
        vx: 26,
        vy: -12,
        angle: -0.42,
        frame: 0,
        life: 90
      });
    }

    // --- Spawners ---
    spawnGuard(x) {
      this.enemies.push({
        type: 'guard',
        x,
        y: GROUND_Y - 115,
        vx: this.worldSpeed,
        vy: 0,
        sprite: 'sE1',
        frame: 0,
        hp: 1,
        dead: false,
        scored: false,
        attacking: false
      });
    }

    spawnArcher(x) {
      this.enemies.push({
        type: 'archer',
        x,
        y: GROUND_Y - 142,
        vx: this.worldSpeed,
        vy: 0,
        sprite: 'sE2',
        frame: 0,
        hp: 1,
        dead: false,
        scored: false,
        firedUp: false
      });
    }

    spawnArrowWarning(x) {
      this.warnings.push({ timer: 16, y: 590 });
      global.EscapeAudio.playSfx('sndArrow', { volume: 0.75 });
      this.projectiles.push({
        kind: 'arrow',
        x,
        y: 590,
        vx: this.worldSpeed - 14,
        vy: 0,
        angle: 0,
        upward: false,
        dead: false
      });
    }

    spawnBird(x, y) {
      this.enemies.push({
        type: 'bird',
        x,
        y,
        vx: this.worldSpeed - 3.5,
        vy: 0,
        sprite: 'sEBird',
        frame: 0,
        hp: 1,
        dead: false,
        scored: false,
        pooDropped: false,
        rot: 0
      });
    }

    spawnBarricade(x) {
      this.obstacles.push({
        kind: 'barricade',
        x,
        y: GROUND_Y - 85,
        sprite: 'sBarricade',
        scored: false
      });
    }

    spawnLog(x) {
      this.obstacles.push({
        kind: 'log',
        x,
        y: -124,
        sprite: 'sLog',
        scored: false
      });
    }

    spawnPitfall(x, w) {
      this.pitfalls.push({ x, w, scored: false });
    }

    spawnGold(x, y) {
      this.pickups.push({
        kind: 'gold',
        x,
        y,
        frame: Math.random() * 4,
        collecting: false,
        alpha: 1
      });
    }

    spawnArmor(x) {
      this.pickups.push({
        kind: 'armor',
        x,
        y: GROUND_Y - 95,
        bob: Math.random() * Math.PI * 2,
        collected: false
      });
    }

    spawnWaterBottle(x) {
      this.pickups.push({
        kind: 'water',
        x,
        y: GROUND_Y - 74,
        frame: 0,
        collected: false
      });
    }

    // --- Effects ---
    showBanner(title, sub, color, duration) {
      this.banner = { title, sub, color: color || '#fbbf24', timer: duration || 110, maxTimer: duration || 110 };
    }

    triggerShake(amp, timer) {
      this.shakeAmp = Math.max(this.shakeAmp, amp);
      this.shakeTimer = Math.max(this.shakeTimer, timer);
    }

    addPopup(x, y, text, color) {
      this.popups.push({ x, y, text, color: color || '#ffffff', vy: -2.2, life: 44, maxLife: 44 });
    }

    spawnDust(x, y, count, color) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 30,
          y: y - Math.random() * 14,
          vx: -Math.random() * 6 - 2,
          vy: -Math.random() * 4 - 0.5,
          r: 4 + Math.random() * 6,
          color,
          life: 18 + Math.random() * 10,
          maxLife: 28,
          grav: 0.15
        });
      }
    }

    spawnBurst(x, y, count, color, speedScale = 1) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const sp = (2 + Math.random() * 9) * speedScale;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp - 2,
          r: 3 + Math.random() * 6,
          color,
          life: 20 + Math.random() * 14,
          maxLife: 34,
          grav: 0.35
        });
      }
    }

    addScore(rawAmt, reasonX, reasonY, label) {
      const multBonus = 1 + (this.save.upgrades.multiplier || 0) * 0.25;
      const comboFactor = this.combo >= 3 ? 1 + Math.min(4, Math.floor(this.combo / 3)) * 0.25 : 1;
      const gained = Math.max(1, Math.round(rawAmt * multBonus * comboFactor));
      this.score += gained;

      const newBiome = global.EscapeBiomes.getBiomeForScore(this.score);
      if (newBiome.id !== this.biome.id) {
        this.biome = newBiome;
        this.biomes.setBiome(newBiome);
        this.showBanner(newBiome.bannerTitle, newBiome.bannerSub, newBiome.accentColor, 140);
        global.EscapeAudio.playSfx('sndSwordShing');
      }

      if (label) {
        this.addPopup(reasonX, reasonY, `${label} +${gained}`, '#fef08a');
      }
    }

    bumpCombo(x, y, label) {
      this.combo += 1;
      this.comboTimer = 210; // 3.5s
      if (this.combo > this.runMaxCombo) this.runMaxCombo = this.combo;
      if (this.combo >= 2) {
        this.addPopup(x, y - 34, `${this.combo}x ${label || 'COMBO'}!`, '#fb923c');
      }
    }

    // --- Main Loop ---
    startLoop() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.lastTime = performance.now();
      const step = (now) => {
        const dtMs = now - this.lastTime;
        this.lastTime = now;
        const dtFrames = Math.min(2.5, Math.max(0.1, dtMs / (1000 / 60)));
        this.update(dtFrames);
        this.render();
        this.rafId = requestAnimationFrame(step);
      };
      this.rafId = requestAnimationFrame(step);
    }

    update(dtFrames) {
      if (!this.ready) return;
      if (this.state === 'menu' || this.state === 'paused' || this.state === 'gameover') return;

      if (this.shakeTimer > 0) {
        this.shakeTimer -= dtFrames;
        if (this.shakeTimer <= 0) this.shakeAmp = 0;
      }

      if (this.hitstop > 0) {
        this.hitstop -= dtFrames;
        return;
      }

      if (this.banner) {
        this.banner.timer -= dtFrames;
        if (this.banner.timer <= 0) this.banner = null;
      }

      if (this.goldHudTimer > 0) this.goldHudTimer -= dtFrames;
      if (this.goldIconPop > 1) this.goldIconPop = Math.max(1, this.goldIconPop - 0.04 * dtFrames);

      if (this.state === 'intro') {
        this.updateIntro(dtFrames);
        return;
      }

      if (this.state === 'dying') {
        this.updateDying(dtFrames);
        return;
      }

      // Playing state
      // Smooth endless speed ramp from -20 up to -30
      this.worldSpeed = -20 - Math.min(10, Math.floor(this.score / 25) * 0.75);
      this.biomes.update(dtFrames, this.worldSpeed);

      if (this.comboTimer > 0) {
        this.comboTimer -= dtFrames;
        if (this.comboTimer <= 0) this.combo = 0;
      }
      if (this.spitCooldown > 0) this.spitCooldown -= dtFrames;

      this.updatePlayer(dtFrames);
      this.spawner.update(dtFrames, this);
      this.updateEntities(dtFrames);
      this.updateParticles(dtFrames);
    }

    updateIntro(dtFrames) {
      this.biomes.update(dtFrames, this.worldSpeed);
      this.intro.timer += dtFrames;
      this.animateSprite(this.player, dtFrames);

      const sw = this.intro.sword;
      if (sw) {
        sw.x += sw.vx * dtFrames;
        sw.y += sw.vy * dtFrames;
        sw.vy += 0.5 * dtFrames;
        sw.frame += 0.32 * dtFrames;

        if (sw.x <= this.player.x + 28) {
          this.intro.swordCaught = true;
          this.intro.sword = null;
          this.player.sprite = 'sM';
          this.player.frame = 0;
          global.EscapeAudio.playSfx('sndSwordShing');
          this.spawnBurst(this.player.x + 20, this.player.y - 20, 12, '#fde047', 0.9);
          this.state = 'playing';
          if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
        }
      }
    }

    updatePlayer(dtFrames) {
      const p = this.player;
      if (p.jumpBuffer > 0) p.jumpBuffer -= dtFrames;
      if (p.slideBuffer > 0) p.slideBuffer -= dtFrames;
      if (p.hurtTimer > 0) p.hurtTimer -= dtFrames;

      // Ground check (pitfall aware)
      const overPit = this.pitfalls.some((pit) => p.x > pit.x + 18 && p.x < pit.x + pit.w - 18);

      if (!p.onGround || overPit) {
        p.vy += 0.9 * dtFrames;
        if (p.vy > 50) p.vy = 50;
        p.y += p.vy * dtFrames;
        if (overPit && p.y >= STAND_Y && p.onGround) {
          p.onGround = false;
          p.coyoteTimer = 5;
        }
      }

      if (p.coyoteTimer > 0) p.coyoteTimer -= dtFrames;

      // Land on ground if not over a pit
      if (!overPit && p.y >= STAND_Y && p.vy >= 0) {
        const wasAir = !p.onGround;
        p.y = STAND_Y;
        p.vy = 0;
        p.onGround = true;
        p.jumpsUsed = 0;
        if (wasAir) {
          global.EscapeAudio.playSfx('sndLand', { volume: 0.55 });
          this.spawnDust(p.x, GROUND_Y, 5, '#cbd5e1');
          if (p.sprite === 'sMJump' || p.sprite === 'sMFall' || p.sprite === 'sMFlip') {
            p.sprite = 'sM';
            p.frame = 0;
          }
          if (p.slideBuffer > 0) {
            p.slideBuffer = 0;
            this.triggerSlide();
          }
        }
      }

      // Fell into pitfall!
      if (p.y > this.viewH + 120) {
        this.killPlayer('pit');
        return;
      }

      // Execute buffered jump if landed in window
      if (p.jumpBuffer > 0) {
        this.executeBufferedJump();
      }

      // Slide countdown
      if (p.slide) {
        p.slideTimer -= dtFrames;
        if (p.slideTimer <= 0) {
          p.slide = false;
          if (p.sprite === 'sMSlide' || p.sprite === 'sMSlideAttk') {
            p.sprite = 'sM';
            p.frame = 0;
          }
        }
      }

      // Airborne animation states
      if (!p.onGround && p.attk === 0 && p.sprite !== 'sMFlip' && p.sprite !== 'sMSpit') {
        if (p.vy > 1 && p.sprite !== 'sMFall') {
          p.sprite = 'sMFall';
          p.frame = 0;
        } else if (p.vy <= 1 && (p.sprite === 'sM' || p.sprite === 'sMSlide')) {
          p.sprite = 'sMJump';
          p.frame = 0;
        }
      }

      // Advance sprite animation
      const wrapped = this.animateSprite(p, dtFrames);

      // Active sword hitbox window
      if (p.attk > 0) {
        const activeFrame = p.frame >= 1.2 && p.frame <= 4.2;
        if (activeFrame) {
          this.checkSwordHits();
        }
      }

      if (wrapped) {
        if (p.sprite === 'sMAttk1' && p.attk === 2) {
          p.sprite = 'sMAttk2';
          p.frame = 0;
          p.attk = 1;
          p.attkHitDone = false;
          global.EscapeAudio.playSfx('sndSwordSwing', { pitchJitter: 0.1 });
          this.slashArcs.push({ x: p.x + 110, y: p.y - 10, life: 11, maxLife: 11, kind: 2 });
        } else if (
          p.sprite === 'sMAttk1' ||
          p.sprite === 'sMAttk2' ||
          p.sprite === 'sMJumpAttk' ||
          p.sprite === 'sMHurt' ||
          p.sprite === 'sMSpit'
        ) {
          p.attk = 0;
          p.sprite = p.onGround ? 'sM' : 'sMFall';
          p.frame = 0;
        } else if (p.sprite === 'sMSlideAttk') {
          p.attk = 0;
          p.sprite = p.slide ? 'sMSlide' : 'sM';
          p.frame = 0;
        } else if (p.sprite === 'sMFlip') {
          p.sprite = 'sMFall';
          p.frame = 0;
        } else if (p.sprite === 'sMSlide') {
          const meta = this.atlas[p.sprite];
          p.frame = meta ? meta.frames.length - 1 : 0;
        }
      }
    }

    animateSprite(ent, dtFrames) {
      const meta = this.atlas[ent.sprite];
      if (!meta || meta.frames.length <= 1) return false;
      const step = (meta.fps / 60) * dtFrames;
      ent.frame += step;
      if (ent.frame >= meta.frames.length) {
        ent.frame %= meta.frames.length;
        return true;
      }
      return false;
    }

    getPlayerHitbox() {
      const p = this.player;
      if (p.slide) {
        return { l: p.x - 42, r: p.x + 48, t: p.y + 30, b: p.y + 101 };
      }
      return { l: p.x - 32, r: p.x + 34, t: p.y - 102, b: p.y + 101 };
    }

    getSwordHitbox() {
      const p = this.player;
      return { l: p.x + 25, r: p.x + 225, t: p.y - 115, b: p.y + 115 };
    }

    checkSwordHits() {
      const sb = this.getSwordHitbox();
      for (const e of this.enemies) {
        if (e.dead || e.type === 'bird') continue;
        const eb = this.getEnemyHitbox(e);
        if (rectsOverlap(sb, eb)) {
          this.killEnemy(e, 'sword');
        }
      }
      // Sword Parry incoming arrows!
      for (const pr of this.projectiles) {
        if (pr.kind !== 'arrow' || pr.dead) continue;
        const ab = { l: pr.x - 95, r: pr.x + 95, t: pr.y - 32, b: pr.y + 32 };
        if (rectsOverlap(sb, ab)) {
          pr.dead = true;
          pr.vx = 18;
          pr.vy = -22;
          pr.parried = true;
          this.runArrowsParried += 1;
          this.hitstop = 2.5;
          this.triggerShake(7, 8);
          global.EscapeAudio.playSfx('sndSwordShing');
          this.spawnBurst(pr.x, pr.y, 12, '#fde047', 1.1);
          this.bumpCombo(pr.x, pr.y - 20, 'PARRY');
          this.addScore(2, pr.x, pr.y - 50, 'PARRY!');
        }
      }
    }

    killEnemy(e, method) {
      if (e.dead) return;
      e.dead = true;
      this.runKills += 1;
      global.EscapeAudio.playSfx('sndEDead', { pitchJitter: 0.08 });
      this.hitstop = 2.5;
      this.triggerShake(8, 8);

      if (e.type === 'guard') {
        e.sprite = 'sE1Dead';
        e.frame = 0;
        e.y = GROUND_Y - 143;
        this.spawnBurst(e.x, e.y + 30, 14, '#ef4444', 1.1);
        this.bumpCombo(e.x, e.y, 'SLASH');
        this.addScore(1, e.x, e.y - 40);
      } else if (e.type === 'archer') {
        e.sprite = 'sE2Dead';
        e.frame = 0;
        e.y = GROUND_Y - 143;
        this.spawnBurst(e.x, e.y + 30, 14, '#ef4444', 1.1);
        this.bumpCombo(e.x, e.y, 'SLASH');
        this.addScore(1, e.x, e.y - 40);
      } else if (e.type === 'bird') {
        e.sprite = 'sEBirdDead';
        e.frame = 0;
        e.vy = -4;
        this.runBirdsSpit += 1;
        this.spawnBurst(e.x, e.y, 16, '#f8fafc', 1.2);
        this.spawnBurst(e.x, e.y, 8, '#38bdf8', 0.9);
        this.bumpCombo(e.x, e.y, method === 'spit' ? 'BULLSEYE' : 'AIR');
        this.addScore(2, e.x, e.y - 20, 'BLINDED!');
      }
    }

    getEnemyHitbox(e) {
      if (e.type === 'guard') return { l: e.x - 24, r: e.x + 74, t: e.y - 98, b: e.y + 104 };
      if (e.type === 'archer') return { l: e.x - 60, r: e.x + 36, t: e.y - 102, b: e.y + 134 };
      return { l: e.x - 84, r: e.x + 84, t: e.y - 38, b: e.y + 38 };
    }

    getObstacleHitbox(o) {
      if (o.kind === 'barricade') return { l: o.x - 48, r: o.x + 76, t: o.y - 74, b: o.y + 82 };
      // Hanging log: top -124, bottom 620
      return { l: o.x - 125, r: o.x + 105, t: -124, b: 620 };
    }

    hurtPlayer(cause, otherX) {
      const p = this.player;
      if (p.hurtTimer > 0 || p.dead > 0) return;

      p.hp -= 1;
      this.combo = 0;
      this.comboTimer = 0;
      this.haptic(p.hp > 0 ? 45 : 120);

      if (p.hp > 0) {
        p.hurtTimer = 42;
        p.sprite = 'sMHurt';
        p.frame = 0;
        p.attk = 0;
        p.slide = false;
        global.EscapeAudio.playSfx('sndSmack');
        this.triggerShake(12, 12);
        this.spawnBurst(p.x, p.y, 14, '#cbd5e1', 1.1);
        this.addPopup(p.x, p.y - 95, 'ARMOR HIT!', '#f87171');
        return;
      }

      this.killPlayer(cause, otherX);
    }

    killPlayer(cause, otherX) {
      const p = this.player;
      if (p.dead > 0) return;
      p.dead = 1;
      this.deathCause = cause;
      this.deathTimer = 0;
      this.state = 'dying';
      global.EscapeAudio.playSfx('sndSmack');
      this.triggerShake(18, 18);
      this.spawnBurst(p.x, p.y, 20, '#dc2626', 1.3);

      if (cause === 'log') {
        p.sprite = 'sMDeadLog';
      } else if (cause === 'arrow') {
        p.sprite = 'sMDeadArrow';
      } else if (cause === 'barricade') {
        p.sprite = otherX !== undefined && p.x < otherX ? 'sMDeadBarricade' : 'sMDeadBarricade2';
      } else {
        p.sprite = 'sMDead';
      }
      p.frame = 0;

      if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
    }

    updateDying(dtFrames) {
      this.deathTimer += dtFrames;
      const p = this.player;
      if (this.deathCause === 'pit') {
        p.vy += 1.0 * dtFrames;
        p.y += p.vy * dtFrames;
      } else {
        p.x += this.worldSpeed * 0.45 * dtFrames;
        if (p.y < STAND_Y) {
          p.vy += 0.9 * dtFrames;
          p.y = Math.min(STAND_Y, p.y + p.vy * dtFrames);
        }
      }
      this.updateParticles(dtFrames);
      if (this.shakeTimer > 0) this.shakeTimer -= dtFrames;

      if (this.deathTimer >= 48) {
        this.finalizeRun();
      }
    }

    finalizeRun() {
      this.state = 'gameover';
      const s = this.save;
      s.totalRuns += 1;
      s.gold += this.runGold;
      s.totalObstacles += this.rawObstaclesPassed;
      s.totalKills += this.runKills;
      s.totalBirdsSpit += this.runBirdsSpit;
      s.totalArrowsParried += this.runArrowsParried;
      if (this.runMaxCombo > s.maxCombo) s.maxCombo = this.runMaxCombo;
      if (this.biome.zoneIndex > s.highestZone) s.highestZone = this.biome.zoneIndex;
      if (this.spitUnlocked) s.foundWaterBottle = 1;

      const isNewBest = this.score > s.bestScore;
      if (isNewBest) s.bestScore = this.score;

      global.EscapeStorage.recordLeaderboardScore(s, this.score);
      const newAchs = global.EscapeStorage.evaluateAchievements(s);
      global.EscapeStorage.writeSave(s);

      if (this.callbacks.onRunEnd) {
        this.callbacks.onRunEnd({
          score: this.score,
          bestScore: s.bestScore,
          isNewBest,
          goldEarned: this.runGold,
          kills: this.runKills,
          maxCombo: this.runMaxCombo,
          zoneName: this.biome.name,
          deathCause: this.deathCause,
          newAchievements: newAchs
        });
      }
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.state);
    }

    updateEntities(dtFrames) {
      const p = this.player;
      const pb = this.getPlayerHitbox();
      const magnetRange = [0, 260, 440, 680][this.save.upgrades.magnet || 0];

      // Warnings
      for (let i = this.warnings.length - 1; i >= 0; i--) {
        this.warnings[i].timer -= dtFrames;
        if (this.warnings[i].timer <= 0) this.warnings.splice(i, 1);
      }

      // Pitfalls
      for (let i = this.pitfalls.length - 1; i >= 0; i--) {
        const pit = this.pitfalls[i];
        pit.x += this.worldSpeed * dtFrames;
        if (!pit.scored && pit.x + pit.w < p.x) {
          pit.scored = true;
          this.rawObstaclesPassed += 1;
          this.addScore(1, p.x, p.y - 110);
        }
        if (pit.x + pit.w < -250) this.pitfalls.splice(i, 1);
      }

      // Obstacles
      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const o = this.obstacles[i];
        o.x += this.worldSpeed * dtFrames;
        const ob = this.getObstacleHitbox(o);
        if (rectsOverlap(pb, ob)) {
          this.hurtPlayer(o.kind, o.x);
          if (this.state !== 'playing') return;
        }
        if (!o.scored && o.x < p.x) {
          o.scored = true;
          this.rawObstaclesPassed += 1;
          this.addScore(1, p.x, p.y - 105);
        }
        if (o.x < -350) this.obstacles.splice(i, 1);
      }

      // Enemies
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        e.x += (e.type === 'bird' ? this.worldSpeed - 3.5 : this.worldSpeed) * dtFrames;

        if (e.dead && e.type === 'bird') {
          e.vy += 1.0 * dtFrames;
          e.y += e.vy * dtFrames;
          e.rot += 0.2 * dtFrames;
        } else {
          const wrapped = this.animateSprite(e, dtFrames);
          if (e.type === 'guard' && !e.dead) {
            if (e.sprite === 'sE1' && e.x - p.x < 1050 && e.x > p.x) {
              e.sprite = 'sE1Attk';
              e.frame = 0;
            } else if (wrapped && e.sprite === 'sE1Attk') {
              e.sprite = 'sE1';
              e.frame = 0;
            }
          } else if (e.type === 'archer' && !e.dead) {
            if (p.x > e.x - 120 && p.y < e.y - 25 && !e.firedUp) {
              e.firedUp = true;
              e.sprite = 'sE2AttkUp';
              e.frame = 0;
              global.EscapeAudio.playSfx('sndArrow', { volume: 0.75 });
              this.projectiles.push({
                kind: 'arrow',
                x: e.x + 25,
                y: e.y - 20,
                vx: this.worldSpeed,
                vy: -20,
                angle: Math.PI / 2,
                upward: true,
                dead: false
              });
            }
          } else if (e.type === 'bird' && !e.dead) {
            if (e.x < 900 && !e.pooDropped) {
              e.pooDropped = true;
              this.projectiles.push({
                kind: 'poo',
                x: e.x,
                y: e.y + 30,
                vx: this.worldSpeed * 0.55,
                vy: 15,
                dead: false
              });
            }
          }

          if (!e.dead && rectsOverlap(pb, this.getEnemyHitbox(e))) {
            this.hurtPlayer('guard', e.x);
            if (this.state !== 'playing') return;
          }
        }

        if (!e.scored && e.x < p.x) {
          e.scored = true;
          this.rawObstaclesPassed += 1;
          this.addScore(1, p.x, p.y - 105);
        }
        if (e.x < -350 || e.y > this.viewH + 200) this.enemies.splice(i, 1);
      }

      // Projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        if (pr.kind === 'spit') {
          pr.frame += 0.3 * dtFrames;
          pr.life -= dtFrames;
          // Home toward nearest live bird
          let nearest = null;
          let bestDist = 1750;
          for (const e of this.enemies) {
            if (e.type === 'bird' && !e.dead && e.x > pr.x - 100) {
              const d = Math.hypot(e.x - pr.x, e.y - pr.y);
              if (d < bestDist) {
                bestDist = d;
                nearest = e;
              }
            }
          }
          if (nearest) {
            const ang = Math.atan2(nearest.y - pr.y, nearest.x - pr.x);
            pr.vx = Math.cos(ang) * 30;
            pr.vy = Math.sin(ang) * 30;
            pr.angle = ang;
          } else {
            pr.vy += 0.45 * dtFrames;
            pr.angle = Math.atan2(pr.vy, pr.vx);
          }
          pr.x += pr.vx * dtFrames;
          pr.y += pr.vy * dtFrames;

          // Check bird collision
          let hit = false;
          for (const e of this.enemies) {
            if (e.dead) continue;
            if (e.type === 'bird' && Math.hypot(e.x - pr.x, e.y - pr.y) < 105) {
              this.killEnemy(e, 'spit');
              hit = true;
              break;
            }
            if ((e.type === 'guard' || e.type === 'archer') && rectsOverlap({ l: pr.x - 24, r: pr.x + 24, t: pr.y - 14, b: pr.y + 14 }, this.getEnemyHitbox(e))) {
              this.spawnBurst(pr.x, pr.y, 7, '#38bdf8', 0.7);
              this.addPopup(e.x, e.y - 90, 'EW!!', '#7dd3fc');
              hit = true;
              break;
            }
          }
          if (hit || pr.life <= 0 || pr.x > this.viewW + 250 || pr.y < -150 || pr.y > GROUND_Y) {
            this.projectiles.splice(i, 1);
          }
        } else if (pr.kind === 'arrow') {
          if (pr.parried) {
            pr.vy += 1.0 * dtFrames;
            pr.angle += 0.28 * dtFrames;
          }
          pr.x += pr.vx * dtFrames;
          pr.y += pr.vy * dtFrames;

          if (!pr.dead) {
            const ab = pr.upward
              ? { l: pr.x - 18, r: pr.x + 18, t: pr.y - 75, b: pr.y + 75 }
              : { l: pr.x - 75, r: pr.x + 30, t: pr.y - 18, b: pr.y + 18 };
            if (rectsOverlap(pb, ab)) {
              pr.dead = true;
              this.hurtPlayer('arrow', pr.x);
              this.projectiles.splice(i, 1);
              if (this.state !== 'playing') return;
              continue;
            }
          }
          if (pr.x < -300 || pr.y < -300 || pr.y > this.viewH + 200) {
            this.projectiles.splice(i, 1);
          }
        } else if (pr.kind === 'poo') {
          pr.x += pr.vx * dtFrames;
          pr.y += pr.vy * dtFrames;
          const ab = { l: pr.x - 14, r: pr.x + 14, t: pr.y - 26, b: pr.y + 26 };
          if (rectsOverlap(pb, ab)) {
            this.hurtPlayer('guard', pr.x);
            this.projectiles.splice(i, 1);
            if (this.state !== 'playing') return;
            continue;
          }
          if (pr.y > GROUND_Y) {
            this.spawnDust(pr.x, GROUND_Y, 4, '#f8fafc');
            this.projectiles.splice(i, 1);
          }
        }
      }

      // Pickups
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        if (pk.kind === 'gold') {
          pk.frame += 0.2 * dtFrames;
          if (pk.collecting) {
            const ang = Math.atan2(76 - pk.y, 76 - pk.x);
            pk.x += Math.cos(ang) * 28 * dtFrames;
            pk.y += Math.sin(ang) * 28 * dtFrames;
            if (Math.hypot(pk.x - 76, pk.y - 76) < 38) {
              this.goldIconPop = 1.28;
              global.EscapeAudio.playSfx('sndGold', { pitchJitter: 0.06 });
              this.pickups.splice(i, 1);
              continue;
            }
          } else {
            pk.x += this.worldSpeed * dtFrames;
            const dist = Math.hypot(pk.x - p.x, pk.y - p.y);
            if (magnetRange > 0 && dist < magnetRange) {
              const pullAng = Math.atan2(p.y - pk.y, p.x - pk.x);
              pk.x += Math.cos(pullAng) * 18 * dtFrames;
              pk.y += Math.sin(pullAng) * 18 * dtFrames;
            }
            const gb = { l: pk.x - 32, r: pk.x + 32, t: pk.y - 32, b: pk.y + 32 };
            if (rectsOverlap(pb, gb)) {
              pk.collecting = true;
              pk.alpha = 0.9;
              this.runGold += 1;
              this.goldHudTimer = 140;
              global.EscapeAudio.playSfx('sndLand', { volume: 0.45, pitchJitter: 0.08 });
              this.spawnBurst(pk.x, pk.y, 5, '#fbbf24', 0.6);
            }
          }
          if (pk.x < -200) this.pickups.splice(i, 1);
        } else if (pk.kind === 'armor') {
          pk.x += this.worldSpeed * dtFrames;
          pk.bob += 0.1 * dtFrames;
          const ab = { l: pk.x - 52, r: pk.x + 52, t: pk.y - 45, b: pk.y + 45 };
          if (!pk.collected && rectsOverlap(pb, ab)) {
            pk.collected = true;
            p.hp = Math.min(p.maxHp, p.hp + 1);
            global.EscapeAudio.playSfx('sndSwordShing');
            this.spawnBurst(pk.x, pk.y, 12, '#cbd5e1', 0.9);
            this.addPopup(p.x, p.y - 95, '+1 ARMOR!', '#93c5fd');
            this.pickups.splice(i, 1);
            continue;
          }
          if (pk.x < -250) this.pickups.splice(i, 1);
        } else if (pk.kind === 'water') {
          pk.x += this.worldSpeed * dtFrames;
          if (!pk.collected && pk.x < p.x + 35) {
            pk.collected = true;
            pk.frame = 1; // Empty table!
            this.spitUnlocked = true;
            global.EscapeAudio.playSfx('sndGold');
            this.spawnBurst(pk.x, pk.y - 40, 14, '#38bdf8', 1.1);
            this.showBanner('WATER BOTTLE FOUND!', 'SPIT ABILITY UNLOCKED FOR BIRDS!', '#38bdf8', 120);
          }
          if (pk.x < -250) this.pickups.splice(i, 1);
        }
      }
    }

    updateParticles(dtFrames) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dtFrames;
        pt.y += pt.vy * dtFrames;
        pt.vy += pt.grav * dtFrames;
        pt.life -= dtFrames;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pp = this.popups[i];
        pp.y += pp.vy * dtFrames;
        pp.life -= dtFrames;
        if (pp.life <= 0) this.popups.splice(i, 1);
      }
      for (let i = this.slashArcs.length - 1; i >= 0; i--) {
        this.slashArcs[i].life -= dtFrames;
        if (this.slashArcs[i].life <= 0) this.slashArcs.splice(i, 1);
      }
    }

    // --- Drawing ---
    drawSprite(ctx, spriteName, frameIdx, x, y, opts = {}) {
      const meta = this.atlas[spriteName];
      if (!meta) return;
      const sheet =
        meta.atlas === 'hero'
          ? this.assets.tintedHero || this.assets.sheets.hero
          : meta.atlas === 'enemies'
          ? this.assets.tintedEnemies || this.assets.sheets.enemies
          : this.assets.sheets[meta.atlas];
      if (!sheet) return;

      const idx = ((Math.floor(frameIdx) % meta.frames.length) + meta.frames.length) % meta.frames.length;
      const [rx, ry, rw, rh, ox, oy] = meta.frames[idx];
      const scale = opts.scale || 1;
      const alpha = opts.alpha !== undefined ? opts.alpha : 1;
      const angle = opts.angle || 0;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      if (angle) ctx.rotate(angle);
      if (scale !== 1) ctx.scale(scale, scale);
      ctx.drawImage(sheet, rx, ry, rw, rh, ox - meta.xorigin, oy - meta.yorigin, rw, rh);
      ctx.restore();
    }

    render() {
      const ctx = this.ctx;
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      const scaleX = cw / this.viewW;
      const scaleY = ch / this.viewH;
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      if (this.state === 'loading') {
        ctx.fillStyle = '#1a202c';
        ctx.fillRect(0, 0, this.viewW, this.viewH);
        return;
      }

      if (this.state === 'menu') {
        this.renderMenu(ctx);
        return;
      }

      ctx.save();
      if (this.shakeTimer > 0 && this.shakeAmp > 0) {
        const sx = (Math.random() * 2 - 1) * this.shakeAmp;
        const sy = (Math.random() * 2 - 1) * this.shakeAmp;
        ctx.translate(sx, sy);
      }

      const isZombie = this.save.activeSkin === 'zombie';
      this.biomes.draw(ctx, this.viewW, this.viewH, this.pitfalls, isZombie);

      // Intro smashed cell door & crushed guard behind player
      if (this.intro.active || (this.state === 'playing' && this.score < 3)) {
        const doorX = 95 - (this.intro.active ? this.intro.timer * 4 : 999);
        if (doorX > -220) {
          this.drawSprite(ctx, 'sE1Dead', 0, doorX + 75, GROUND_Y - 143);
          ctx.save();
          ctx.translate(doorX, GROUND_Y);
          ctx.rotate(-1.25);
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 6;
          ctx.fillRect(-16, -240, 32, 240);
          ctx.strokeRect(-16, -240, 32, 240);
          ctx.restore();
        }
      }

      // Pickups
      for (const pk of this.pickups) {
        if (pk.kind === 'water') {
          this.drawSprite(ctx, 'sWaterBottle', pk.frame, pk.x, pk.y);
        } else if (pk.kind === 'armor') {
          this.drawSprite(ctx, 'sArmor', 0, pk.x, pk.y + Math.sin(pk.bob) * 8);
        } else if (pk.kind === 'gold') {
          this.drawSprite(ctx, 'sGold', pk.frame, pk.x, pk.y, { alpha: pk.alpha });
        }
      }

      // Obstacles
      for (const o of this.obstacles) {
        this.drawSprite(ctx, o.sprite, 0, o.x, o.y);
      }

      // Enemies
      for (const e of this.enemies) {
        this.drawSprite(ctx, e.sprite, e.frame, e.x, e.y, { angle: e.rot || 0 });
      }

      // Intro spinning sword
      if (this.intro.active && this.intro.sword) {
        const sw = this.intro.sword;
        this.drawSprite(ctx, 'sSword', sw.frame, sw.x, sw.y);
      }

      // Player
      const p = this.player;
      const blinkSkip = p.hurtTimer > 0 && Math.floor(p.hurtTimer / 3) % 2 === 1;
      if (!blinkSkip) {
        const pyOff = HERO_DRAW_Y_OFFSET[p.sprite] || 0;
        this.drawSprite(ctx, p.sprite, p.frame, p.x, p.y + pyOff);
        if (p.hp > 1 && p.dead === 0) {
          if (p.slide) {
            this.drawSprite(ctx, 'sMArmorSlide', Math.min(2, p.frame), p.x, p.y - 32);
          } else {
            this.drawSprite(ctx, 'sMArmor', p.frame, p.x, p.y + (pyOff * 0.5));
          }
        }
      }

      // Slash arcs
      for (const sa of this.slashArcs) {
        const t = sa.life / sa.maxLife;
        ctx.save();
        ctx.globalAlpha = t * 0.9;
        ctx.strokeStyle = sa.kind === 2 ? '#fde047' : '#ffffff';
        ctx.lineWidth = 10 * t;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (sa.kind === 1) {
          ctx.arc(sa.x - 40, sa.y, 130, -0.95, 0.75);
        } else {
          ctx.moveTo(sa.x - 70, sa.y + 45);
          ctx.lineTo(sa.x + 125, sa.y - 30);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Projectiles
      for (const pr of this.projectiles) {
        if (pr.kind === 'arrow') {
          this.drawSprite(ctx, 'sArrow', 0, pr.x, pr.y, { angle: pr.angle });
        } else if (pr.kind === 'spit') {
          this.drawSprite(ctx, 'sSpit', pr.frame, pr.x, pr.y, { angle: pr.angle });
        } else if (pr.kind === 'poo') {
          this.drawSprite(ctx, 'sEBirdPoo', 0, pr.x, pr.y);
        }
      }

      // Particles & floating combat text
      for (const pt of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const pp of this.popups) {
        const a = Math.min(1, pp.life / (pp.maxLife * 0.45));
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = '900 38px "Trebuchet MS", "Arial Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#111827';
        ctx.strokeText(pp.text, pp.x, pp.y);
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.text, pp.x, pp.y);
        ctx.restore();
      }

      ctx.restore(); // end shake

      // Right-edge Arrow warning indicator
      for (const w of this.warnings) {
        const pulse = 0.6 + Math.sin(w.timer * 0.9) * 0.4;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(this.viewW - 58, w.y, 32, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 42px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', this.viewW - 58, w.y + 2);
        ctx.restore();
      }

      // Zone / Unlock Banner
      if (this.banner) {
        const bt = this.banner.timer;
        const fade = bt < 20 ? bt / 20 : Math.min(1, (this.banner.maxTimer - bt) / 12);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        const bw = Math.min(this.viewW - 120, 1080);
        const bx = (this.viewW - bw) / 2;
        this.roundRect(ctx, bx, 128, bw, 138, 22);
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = this.banner.color;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = '900 42px "Trebuchet MS", "Arial Black", sans-serif';
        ctx.fillStyle = this.banner.color;
        ctx.fillText(this.banner.title, this.viewW / 2, 185);
        ctx.font = '700 28px "Trebuchet MS", sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(this.banner.sub, this.viewW / 2, 234);
        ctx.restore();
      }

      this.renderHud(ctx);
    }

    getMenuCoverRect() {
      const targetAspect = 1920 / 1080;
      const viewAspect = this.viewW / this.viewH;
      let w, h, x, y;
      if (viewAspect > targetAspect) {
        w = this.viewW;
        h = w / targetAspect;
        x = 0;
        y = (this.viewH - h) * 0.5;
      } else {
        h = this.viewH;
        w = h * targetAspect;
        x = (this.viewW - w) * 0.5;
        y = 0;
      }
      return { x, y, w, h };
    }

    renderMenu(ctx) {
      const bg = this.assets.bgMainMenu;
      const r = this.getMenuCoverRect();
      if (bg) {
        ctx.drawImage(bg, r.x, r.y, r.w, r.h);
      } else {
        ctx.fillStyle = '#334155';
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }

      // Subtle animated pulse ring around the hand-drawn green Play button
      const t = performance.now() * 0.004;
      const px = r.x + (290 / 1920) * r.w;
      const py = r.y + (878 / 1080) * r.h;
      const pr = ((175 + Math.sin(t) * 10) / 1920) * r.w;
      ctx.save();
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    renderHud(ctx) {
      // Gold counter top-left
      const goldToShow = this.save.gold + this.runGold;
      this.drawSprite(ctx, 'sGoldIcon', 0, 74, 68, { scale: 0.78 * this.goldIconPop });
      ctx.save();
      ctx.font = '900 50px "Trebuchet MS", "Arial Black", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(String(goldToShow), 132, 68);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(String(goldToShow), 132, 68);

      // Armor / HP shields next to gold
      const armorCount = Math.max(0, this.player.hp - 1);
      if (armorCount > 0) {
        for (let i = 0; i < armorCount; i++) {
          this.drawSprite(ctx, 'sArmor', 0, 290 + i * 64, 68, { scale: 0.45 });
        }
      }

      // Score & Biome badge top-right (left of pause button)
      ctx.textAlign = 'right';
      ctx.font = '900 66px "Trebuchet MS", "Arial Black", sans-serif';
      ctx.strokeText(String(this.score), this.viewW - 150, 68);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(this.score), this.viewW - 150, 68);

      ctx.font = '700 24px "Trebuchet MS", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeText(`${this.biome.name.toUpperCase()} • BEST ${Math.max(this.save.bestScore, this.score)}`, this.viewW - 150, 118);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(`${this.biome.name.toUpperCase()} • BEST ${Math.max(this.save.bestScore, this.score)}`, this.viewW - 150, 118);

      // Active combo badge
      if (this.combo >= 2) {
        ctx.textAlign = 'center';
        ctx.font = '900 38px "Trebuchet MS", "Arial Black", sans-serif';
        ctx.lineWidth = 6;
        ctx.strokeText(`${this.combo}x COMBO`, this.viewW / 2, 68);
        ctx.fillStyle = '#fb923c';
        ctx.fillText(`${this.combo}x COMBO`, this.viewW / 2, 68);
      }
      ctx.restore();

      // Touch Action Buttons
      if (this.save.settings.controlMode !== 'swipe' && (this.state === 'playing' || this.state === 'paused')) {
        const layout = this.getButtonLayout();
        const jmpFrame = this.player.jumpsUsed === 1 ? 1 : this.player.jumpsUsed >= 2 ? 2 : this.buttonStates.jump;
        const sldFrame = this.player.slide || this.buttonStates.slide ? 1 : 0;
        const hitFrame = this.player.attk > 0 || this.buttonStates.hit ? 1 : 0;
        const spitFrame = this.spitCooldown > 0 || this.buttonStates.spit ? 1 : 0;

        this.drawSprite(ctx, 'sButtonJump', jmpFrame, layout.jump.x, layout.jump.y, { alpha: 0.92 });
        this.drawSprite(ctx, 'sButtonSlide', sldFrame, layout.slide.x, layout.slide.y, { alpha: 0.92 });
        if (this.spitUnlocked) {
          this.drawSprite(ctx, 'sButtonSpit', spitFrame, layout.spit.x, layout.spit.y, { alpha: 0.92 });
        }
        this.drawSprite(ctx, 'sButtonHit', hitFrame, layout.hit.x, layout.hit.y, { alpha: 0.92 });
      }
    }

    roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  global.EscapeGame = EscapeGame;
})(window);
