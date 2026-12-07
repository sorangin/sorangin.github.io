// Small World Main Game Engine, Renderer, HUD & State Controller
(function () {
  const Col = window.SWCollision;
  const Ent = window.SWEntities;
  const Heroes = window.SWHeroes;
  const Enemies = window.SWEnemy;

  const LEVEL_ORDER = [
    'TestRoom', 'TestRoomJungle', 'TestRoom2', 'JungleTemple',
    'CrimsonCitadel', 'TwilightRuins', 'SkyBastion', 'ObsidianSanctum'
  ];
  const LEVEL_NAMES = {
    MMRoom: 'Main Menu',
    TestRoom: 'Stage 1: Castle Keep',
    TestRoomJungle: 'Stage 2: Jungle Canopy',
    TestRoom2: 'Stage 3: Castle Depths',
    JungleTemple: 'Stage 4: Jungle Temple',
    CrimsonCitadel: 'Stage 5: Crimson Citadel',
    TwilightRuins: 'Stage 6: Twilight Watchtower',
    SkyBastion: 'Stage 7: Skyward Bastion',
    ObsidianSanctum: 'Stage 8: Obsidian Sanctum'
  };

  const HERO_ROSTER = [
    { key: 'swordsman', name: 'Swordsman', spawner: 'oMCSwordsman', cls: Heroes.Swordsman, icon: 'sHSwordsman', hpKey: 'swordsmanHp', hpMaxKey: 'swordsmanHpMax', lvlKey: 'swordsmanLvl', xpKey: 'swordsmanXp', xpMaxKey: 'swordsmanXpMax', zDesc: 'Attack', xDesc: 'Sprint' },
    { key: 'archer', name: 'Archer', spawner: 'oMCArcher', cls: Heroes.Archer, icon: 'sHArcher', hpKey: 'archerHp', hpMaxKey: 'archerHpMax', lvlKey: 'archerLvl', xpKey: 'archerXp', xpMaxKey: 'archerXpMax', zDesc: 'Attack', xDesc: 'Fire Arrows' },
    { key: 'defender', name: 'Defender', spawner: 'oMCDefender', cls: Heroes.Defender, icon: 'sHDefender', hpKey: 'defenderHp', hpMaxKey: 'defenderHpMax', lvlKey: 'defenderLvl', xpKey: 'defenderXp', xpMaxKey: 'defenderXpMax', zDesc: 'Forward Shield', xDesc: 'Overhead Shield' },
    { key: 'ogre', name: 'Ogre', spawner: 'oMCOgre', cls: Heroes.Ogre, icon: 'sHOgre', hpKey: 'ogreHp', hpMaxKey: 'ogreHpMax', lvlKey: 'ogreLvl', xpKey: 'ogreXp', xpMaxKey: 'ogreXpMax', zDesc: 'Heavy Punch', xDesc: 'Ground Slam' },
    { key: 'wizard', name: 'Wizard', spawner: 'oMCWizard', cls: Heroes.Wizard, icon: 'sHWizard', hpKey: 'wizardHp', hpMaxKey: 'wizardHpMax', lvlKey: 'wizardLvl', xpKey: 'wizardXp', xpMaxKey: 'wizardXpMax', engKey: 'wizardEnergy', engMaxKey: 'wizardEnergyMax', zDesc: 'Cast Fireball', xDesc: 'Fire Cage' },
    { key: 'priest', name: 'Priest', spawner: 'oMCPriest', cls: Heroes.Priest, icon: 'sHPriest', hpKey: 'priestHp', hpMaxKey: 'priestHpMax', lvlKey: 'priestLvl', xpKey: 'priestXp', xpMaxKey: 'priestXpMax', engKey: 'priestEnergy', engMaxKey: 'priestEnergyMax', zDesc: 'Party Heal', xDesc: 'Party Heal' },
    { key: 'demolitioner', name: 'Demolitioner', spawner: 'oMCDemolitioner', cls: Heroes.Demolitioner, icon: 'sHDemolitioner', hpKey: 'demolitionerHp', hpMaxKey: 'demolitionerHpMax', lvlKey: 'demolitionerLvl', xpKey: 'demolitionerXp', xpMaxKey: 'demolitionerXpMax', zDesc: 'Throw Bomb', xDesc: 'Drop / Boom Keg' },
    { key: 'woodsman', name: 'Woodsman', spawner: 'oMCCarpenter', cls: Heroes.Woodsman, icon: 'sHCarpenter', hpKey: 'woodsmanHp', hpMaxKey: 'woodsmanHpMax', lvlKey: 'woodsmanLvl', xpKey: 'woodsmanXp', xpMaxKey: 'woodsmanXpMax', engKey: 'woodsmanEnergy', engMaxKey: 'woodsmanEnergyMax', zDesc: 'Axe Cleave', xDesc: 'Build Crate' },
    { key: 'leader', name: 'Leader', spawner: 'oMCLeader', cls: Heroes.Leader, icon: 'sHLeader', hpKey: 'leaderHp', hpMaxKey: 'leaderHpMax', lvlKey: 'leaderLvl', xpKey: 'leaderXp', xpMaxKey: 'leaderXpMax', engKey: 'leaderEnergy', engMaxKey: 'leaderEnergyMax', zDesc: 'Royal Slash', xDesc: 'Rally Cry' }
  ];

  class InputManager {
    constructor() {
      this.down = new Set();
      this.pressed = new Set();
      this.anyKeyPressed = false;
      this.aliases = {
        KeyW: 'ArrowUp',
        KeyA: 'ArrowLeft',
        KeyS: 'ArrowDown',
        KeyD: 'ArrowRight',
        KeyJ: 'KeyZ',
        KeyK: 'KeyX'
      };
    }

    onKeyDown(e) {
      const code = e.code;
      // Ignore browser shortcuts like Ctrl+R, F5, F12
      if (e.ctrlKey && !e.shiftKey && code !== 'KeyK') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
        e.preventDefault();
      }
      if (!this.down.has(code)) {
        this.pressed.add(code);
        const aliased = this.aliases[code];
        // Avoid aliasing KeyK to KeyX when Ctrl+Shift+K cheat kill is held
        if (aliased && !(code === 'KeyK' && e.ctrlKey && e.shiftKey)) {
          this.pressed.add(aliased);
        }
        this.anyKeyPressed = true;
      }
      this.down.add(code);
      const aliased = this.aliases[code];
      if (aliased && !(code === 'KeyK' && e.ctrlKey && e.shiftKey)) {
        this.down.add(aliased);
      }
    }

    onKeyUp(e) {
      const code = e.code;
      this.down.delete(code);
      const aliased = this.aliases[code];
      if (aliased) this.down.delete(aliased);
    }

    isDown(code) { return this.down.has(code); }
    isPressed(code) { return this.pressed.has(code); }
    clearFrame() {
      this.pressed.clear();
      this.anyKeyPressed = false;
    }
    clearAll() {
      this.down.clear();
      this.pressed.clear();
      this.anyKeyPressed = false;
      this.gpPrev = {};
      this.touchPrev = {};
    }

    setVirtualKey(code, active) {
      if (!this.touchPrev) this.touchPrev = {};
      const was = !!this.touchPrev[code];
      if (active && !was) {
        this.pressed.add(code);
        this.anyKeyPressed = true;
      }
      if (active) this.down.add(code);
      else if (was) this.down.delete(code);
      this.touchPrev[code] = active;
    }

    pollGamepad(onMenu) {
      if (!navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      const gp = pads && pads[0];
      if (!gp) return;
      if (!this.gpPrev) this.gpPrev = {};

      const setVirtual = (code, active) => {
        const was = !!this.gpPrev[code];
        if (active && !was) {
          this.pressed.add(code);
          this.anyKeyPressed = true;
        }
        if (active) this.down.add(code);
        else if (was) this.down.delete(code);
        this.gpPrev[code] = active;
      };

      const ax = gp.axes[0] || 0;
      const ay = gp.axes[1] || 0;
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);

      setVirtual('ArrowLeft', ax < -0.35 || b(14));
      setVirtual('ArrowRight', ax > 0.35 || b(15));
      setVirtual('ArrowUp', ay < -0.5 || b(12) || b(0));
      setVirtual('ArrowDown', ay > 0.5 || b(13));
      setVirtual('KeyZ', b(2));
      setVirtual('KeyX', b(1) || b(3));
      setVirtual('KeyQ', b(4));
      setVirtual('KeyE', b(5));

      const startNow = b(9);
      if (startNow && !this.gpPrev['Start'] && onMenu) onMenu();
      this.gpPrev['Start'] = startNow;
    }
  }

  class SWGame {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.isTouchDevice = (typeof window !== 'undefined') && !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
      this.restartBtnRect = null;
      this.nextLevelBtnRect = null;
      this.input = new InputManager();
      this.sprites = {};
      this.backgrounds = {};
      this.loaded = false;
      this.paused = false;
      this.showHud = true;
      this.showEhp = true;
      this.shakeOption = true;

      this.currentRoomName = 'MMRoom';
      this.room = null;
      this.tileLayers = [];
      this.solids = [];
      this.platforms = [];
      this.woodBoxes = [];
      this.ladders = [];
      this.breakGrounds = [];
      this.spawners = [];
      this.heroes = [];
      this.enemies = [];
      this.projectiles = [];
      this.kegs = [];
      this.items = [];
      this.effects = [];
      this.solidGrid = null;
      this.rallyTimer = 0;
      this.zUseTimer = 0;
      this.xUseTimer = 0;
      this.hoverPos = null;
      this.panDragging = false;
      this.panLast = null;
      this.mouseZDown = false;
      this.mouseXDown = false;
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      this.canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') return;
        if (e.button === 2) e.preventDefault();
        window.SWAudio.unlock();
        if (this.paused || this.currentRoomName === 'MMRoom') return;
        const pos = this.clientToCanvas(e.clientX, e.clientY);
        this.hoverPos = pos;
        if (this.selected === -1 && this.cameraObj) {
          this.panDragging = true;
          this.panLast = pos;
          return;
        }
        // Ignore clicks on HUD buttons/portraits
        if (this.isHudPoint(pos.x, pos.y)) return;

        // Face selected hero toward mouse click X before triggering Z / X
        const selHero = this.selected >= 0 ? this.heroes.find((h) => h.slotIndex === this.selected && !h.dead) : null;
        if (selHero) {
          const wx = pos.x + this.viewX;
          const cx = selHero.x + (selHero.key === 'ogre' ? 32 : 16);
          const wantLeft = wx < cx ? 1 : 0;
          selHero.left = wantLeft;
          if (wantLeft && selHero.sprite.endsWith('R')) {
            const flipped = selHero.sprite.slice(0, -1) + 'L';
            if (window.SW_ASSETS?.sprites?.[flipped]) selHero.setSprite(flipped);
          } else if (!wantLeft && selHero.sprite.endsWith('L')) {
            const flipped = selHero.sprite.slice(0, -1) + 'R';
            if (window.SW_ASSETS?.sprites?.[flipped]) selHero.setSprite(flipped);
          }
        }

        if (e.button === 0) {
          this.mouseZDown = true;
          this.lastMouseWorld = { x: pos.x + this.viewX, y: pos.y + this.viewY };
          this.input.pressed.add('KeyZ');
          this.input.down.add('KeyZ');
        } else if (e.button === 2) {
          this.mouseXDown = true;
          this.input.pressed.add('KeyX');
          this.input.down.add('KeyX');
        }
      });
      this.canvas.addEventListener('pointermove', (e) => {
        const pos = this.clientToCanvas(e.clientX, e.clientY);
        this.hoverPos = pos;
        if (this.panDragging && this.selected === -1 && this.cameraObj && !this.paused && this.panLast) {
          const dx = pos.x - this.panLast.x;
          const dy = pos.y - this.panLast.y;
          const hw = this.logicalW / 2, hh = this.logicalH / 2;
          this.cameraObj.x = Math.max(hw, Math.min(this.room.w - hw, this.cameraObj.x - dx));
          this.cameraObj.y = Math.max(hh, Math.min(this.room.h - hh, this.cameraObj.y - dy));
          this.viewX = this.cameraObj.x - hw;
          this.viewY = this.cameraObj.y - hh;
          this.prevViewX = this.viewX;
          this.prevViewY = this.viewY;
          this.panLast = pos;
        }
      });
      const releaseMouseButtons = (e) => {
        this.panDragging = false;
        if (e && e.button === 0 && this.mouseZDown) {
          this.mouseZDown = false;
          this.input.down.delete('KeyZ');
        } else if (e && e.button === 2 && this.mouseXDown) {
          this.mouseXDown = false;
          this.input.down.delete('KeyX');
        } else if (!e) {
          if (this.mouseZDown) { this.mouseZDown = false; this.input.down.delete('KeyZ'); }
          if (this.mouseXDown) { this.mouseXDown = false; this.input.down.delete('KeyX'); }
        }
      };
      this.canvas.addEventListener('pointerup', releaseMouseButtons);
      this.canvas.addEventListener('pointercancel', () => releaseMouseButtons(null));
      this.canvas.addEventListener('pointerleave', () => {
        this.hoverPos = null;
        releaseMouseButtons(null);
      });
      this.canvas.addEventListener('wheel', (e) => {
        if (this.selected === -1 && this.cameraObj && !this.paused && this.room) {
          e.preventDefault();
          const hw = this.logicalW / 2, hh = this.logicalH / 2;
          this.cameraObj.x = Math.max(hw, Math.min(this.room.w - hw, this.cameraObj.x + e.deltaX));
          this.cameraObj.y = Math.max(hh, Math.min(this.room.h - hh, this.cameraObj.y + e.deltaY));
          this.viewX = this.cameraObj.x - hw;
          this.viewY = this.cameraObj.y - hh;
          this.prevViewX = this.viewX;
          this.prevViewY = this.viewY;
        }
      }, { passive: false });

      this.archerTarget = null;
      this.blockMask = null;
      this.defenderRef = null;

      // Menu entities
      this.mmState = null;

      // Camera
      this.viewX = 0;
      this.viewY = 0;
      this.cameraObj = null;
      this.shakeTimer = 0;
      this.shakeMag = 0;

      // Global persistent stats
      this.resetGlobalState();

      // Fixed 30 FPS logic + 60+ FPS interpolated rendering, 3x crisp scaling
      this.logicalW = 480;
      this.logicalH = 272;
      this.renderScale = 3;
      this.renderAlpha = 1;
      this.prevViewX = 0;
      this.prevViewY = 0;
      this.stepMs = 1000 / 30;
      this.accum = 0;
      this.lastTime = 0;
      this.rafId = null;
      this.hudHotspots = [];
      this.onUIUpdate = null;
    }

    resetGlobalState() {
      this.selected = 0;
      this.pselected = 0;
      this.characters = 1; // Starts with Swordsman, unlocks up to 7
      this.wingame = false;
      this.gameWonBannerShown = false;
      this.cheatAbilities = false;
      this.wizardBlue = 0;
      this.canOfOil = false;
      this.shotdir = 0;
      this.shotdirL = 0;
      this.archerHasAimed = false;
      this.killsInRoom = 0;
      this.totalKills = 0;
      this.songStarted = false;
      this.energyAlarm = -1;
      this.charPointerTimer = 0;
      this.unlockFlashSlot = -1;
      this.unlockFlashTimer = 0;
      this.hitStop = 0;
      this.stageBannerTimer = 0;

      this.stats = {
        swordsmanLvl: 1, archerLvl: 1, defenderLvl: 1, demolitionerLvl: 1, ogreLvl: 1, wizardLvl: 1, priestLvl: 1, woodsmanLvl: 1, leaderLvl: 1,
        swordsmanXp: 0, archerXp: 0, defenderXp: 0, demolitionerXp: 0, ogreXp: 0, wizardXp: 0, priestXp: 0, woodsmanXp: 0, leaderXp: 0,
        swordsmanXpMax: 15, archerXpMax: 15, defenderXpMax: 15, demolitionerXpMax: 15, ogreXpMax: 15, wizardXpMax: 15, priestXpMax: 15, woodsmanXpMax: 15, leaderXpMax: 15,
        swordsmanHp: 5, archerHp: 3, defenderHp: 8, demolitionerHp: 3, ogreHp: 15, wizardHp: 3, priestHp: 3, woodsmanHp: 6, leaderHp: 7,
        swordsmanHpMax: 5, archerHpMax: 3, defenderHpMax: 8, demolitionerHpMax: 3, ogreHpMax: 15, wizardHpMax: 3, priestHpMax: 3, woodsmanHpMax: 6, leaderHpMax: 7,
        wizardEnergy: 10, wizardEnergyMax: 10,
        priestEnergy: 10, priestEnergyMax: 10,
        woodsmanEnergy: 10, woodsmanEnergyMax: 10,
        leaderEnergy: 10, leaderEnergyMax: 10,
        swordsmanCombo: 2,
        swordsmanImgSpd: 0.3,
        swordsmanSwordLvl: 1, swordsmanSwordXp: 0, swordsmanSwordXpMax: 5,
        archerBowLvl: 1, archerBowXp: 0, archerBowXpMax: 5,
        mArcherCharge: 0, archerChargeMax: 1, archerChargeDecrease: 0
      };
    }

    async loadAssets(onProgress) {
      const sprMeta = window.SW_ASSETS.sprites;
      const bgMeta = window.SW_ASSETS.backgrounds;
      const total = Object.keys(sprMeta).length + Object.keys(bgMeta).length;
      let done = 0;

      const loadImg = (src) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

      const jobs = [];
      for (const name of Object.keys(sprMeta)) {
        jobs.push(loadImg('assets/sprites/' + name + '.png').then((img) => {
          this.sprites[name] = img;
          done++;
          if (onProgress) onProgress(done / total);
        }));
      }
      for (const name of Object.keys(bgMeta)) {
        jobs.push(loadImg('assets/backgrounds/' + name + '.png').then((img) => {
          this.backgrounds[name] = img;
          done++;
          if (onProgress) onProgress(done / total);
        }));
      }
      await Promise.all(jobs);
      window.SWAudio.preloadSFX();
      this.loaded = true;
    }

    start() {
      this.gotoRoom('MMRoom');
      this.lastTime = performance.now();
      const loop = (now) => {
        const dt = Math.min(100, now - this.lastTime);
        this.lastTime = now;
        try {
          if (!this.paused) {
            this.accum += dt;
            let steps = 0;
            while (this.accum >= this.stepMs && steps < 4) {
              this.input.pollGamepad(this.onOpenMenu);
              if (this.hitStop > 0) {
                this.hitStop -= 1;
                if (this.shakeTimer > 0) this.shakeTimer -= 1;
              } else {
                this.capturePrevPositions();
                this.step();
                this.input.clearFrame();
              }
              this.accum -= this.stepMs;
              steps++;
            }
            if (steps === 4) this.accum = 0;
            this.renderAlpha = this.accum / this.stepMs;
          } else {
            this.renderAlpha = 1;
          }
          this.render();
        } catch (err) {
          console.error('SWGame loop error:', err);
        }
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    restartGame() {
      this.resetGlobalState();
      this.paused = false;
      this.gotoRoom('TestRoom');
      this.notifyUI();
    }

    gotoRoom(roomName) {
      const rData = window.SW_ROOMS[roomName];
      if (!rData) return;
      this.currentRoomName = roomName;
      this.room = rData;
      this.solids = [];
      this.platforms = [];
      this.woodBoxes = [];
      this.ladders = [];
      this.breakGrounds = [];
      this.spawners = [];
      this.heroes = [];
      this.enemies = [];
      this.projectiles = [];
      this.kegs = [];
      this.items = [];
      this.effects = [];
      this.solidGrid = null;
      this.rallyTimer = 0;
      this.zUseTimer = 0;
      this.xUseTimer = 0;
      this.hoverPos = null;
      this.panDragging = false;
      this.panLast = null;
      this.mouseZDown = false;
      this.mouseXDown = false;
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      this.canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') return;
        if (e.button === 2) e.preventDefault();
        window.SWAudio.unlock();
        if (this.paused || this.currentRoomName === 'MMRoom') return;
        const pos = this.clientToCanvas(e.clientX, e.clientY);
        this.hoverPos = pos;
        if (this.selected === -1 && this.cameraObj) {
          this.panDragging = true;
          this.panLast = pos;
          return;
        }
        // Ignore clicks on HUD buttons/portraits
        if (this.isHudPoint(pos.x, pos.y)) return;

        // Face selected hero toward mouse click X before triggering Z / X
        const selHero = this.selected >= 0 ? this.heroes.find((h) => h.slotIndex === this.selected && !h.dead) : null;
        if (selHero) {
          const wx = pos.x + this.viewX;
          const cx = selHero.x + (selHero.key === 'ogre' ? 32 : 16);
          const wantLeft = wx < cx ? 1 : 0;
          selHero.left = wantLeft;
          if (wantLeft && selHero.sprite.endsWith('R')) {
            const flipped = selHero.sprite.slice(0, -1) + 'L';
            if (window.SW_ASSETS?.sprites?.[flipped]) selHero.setSprite(flipped);
          } else if (!wantLeft && selHero.sprite.endsWith('L')) {
            const flipped = selHero.sprite.slice(0, -1) + 'R';
            if (window.SW_ASSETS?.sprites?.[flipped]) selHero.setSprite(flipped);
          }
        }

        if (e.button === 0) {
          this.mouseZDown = true;
          this.lastMouseWorld = { x: pos.x + this.viewX, y: pos.y + this.viewY };
          this.input.pressed.add('KeyZ');
          this.input.down.add('KeyZ');
        } else if (e.button === 2) {
          this.mouseXDown = true;
          this.input.pressed.add('KeyX');
          this.input.down.add('KeyX');
        }
      });
      this.canvas.addEventListener('pointermove', (e) => {
        const pos = this.clientToCanvas(e.clientX, e.clientY);
        this.hoverPos = pos;
        if (this.panDragging && this.selected === -1 && this.cameraObj && !this.paused && this.panLast) {
          const dx = pos.x - this.panLast.x;
          const dy = pos.y - this.panLast.y;
          const hw = this.logicalW / 2, hh = this.logicalH / 2;
          this.cameraObj.x = Math.max(hw, Math.min(this.room.w - hw, this.cameraObj.x - dx));
          this.cameraObj.y = Math.max(hh, Math.min(this.room.h - hh, this.cameraObj.y - dy));
          this.viewX = this.cameraObj.x - hw;
          this.viewY = this.cameraObj.y - hh;
          this.prevViewX = this.viewX;
          this.prevViewY = this.viewY;
          this.panLast = pos;
        }
      });
      const releaseMouseButtons = (e) => {
        this.panDragging = false;
        if (e && e.button === 0 && this.mouseZDown) {
          this.mouseZDown = false;
          this.input.down.delete('KeyZ');
        } else if (e && e.button === 2 && this.mouseXDown) {
          this.mouseXDown = false;
          this.input.down.delete('KeyX');
        } else if (!e) {
          if (this.mouseZDown) { this.mouseZDown = false; this.input.down.delete('KeyZ'); }
          if (this.mouseXDown) { this.mouseXDown = false; this.input.down.delete('KeyX'); }
        }
      };
      this.canvas.addEventListener('pointerup', releaseMouseButtons);
      this.canvas.addEventListener('pointercancel', () => releaseMouseButtons(null));
      this.canvas.addEventListener('pointerleave', () => {
        this.hoverPos = null;
        releaseMouseButtons(null);
      });
      this.canvas.addEventListener('wheel', (e) => {
        if (this.selected === -1 && this.cameraObj && !this.paused && this.room) {
          e.preventDefault();
          const hw = this.logicalW / 2, hh = this.logicalH / 2;
          this.cameraObj.x = Math.max(hw, Math.min(this.room.w - hw, this.cameraObj.x + e.deltaX));
          this.cameraObj.y = Math.max(hh, Math.min(this.room.h - hh, this.cameraObj.y + e.deltaY));
          this.viewX = this.cameraObj.x - hw;
          this.viewY = this.cameraObj.y - hh;
          this.prevViewX = this.viewX;
          this.prevViewY = this.viewY;
        }
      }, { passive: false });
      this.archerTarget = null;
      this.blockMask = null;
      this.defenderRef = null;
      this.cameraObj = null;
      this.killsInRoom = 0;
      this.charPointerTimer = 0;

      // Resize canvas to room view size * renderScale (480x272 for MMRoom, 600x400 for gameplay rooms)
      if (roomName === 'MMRoom') {
        this.logicalW = 480;
        this.logicalH = 272;
        this.canvas.width = 480 * this.renderScale;
        this.canvas.height = 272 * this.renderScale;
        this.viewX = 0;
        this.viewY = 0;
        this.prevViewX = 0;
        this.prevViewY = 0;
        this.songStarted = false;
        window.SWAudio.loopMusic('MenuMusic');
        this.mmState = {
          titleY: 272,
          titleV: -4,
          charsY: null,
          charsV: -5,
          soraAlpha: null,
          clouds: [
            { x: 40, y: 12 },
            { x: 260, y: 34 }
          ],
          tick: 0
        };
        this.notifyUI();
        return;
      }

      this.mmState = null;
      this.logicalW = 720;
      this.logicalH = 405;
      this.canvas.width = 720 * this.renderScale;
      this.canvas.height = 405 * this.renderScale;
      this.stageBannerTimer = 75;
      this.saveProgress();
      if (!this.songStarted) {
        const tracks = ['BattleMusic1', 'BattleMusic2', 'BattleMusic3', 'BattleMusic4'];
        const pick = tracks[Math.floor(Math.random() * tracks.length)];
        window.SWAudio.loopMusic(pick);
        this.songStarted = true;
      }

      // Restore HP on level transition (just like Shift+F in oController)
      this.healAllStatsOnly();

      // Build static offscreen tile layers sorted descending by depth
      this.buildTileLayers(rData);

      // Instantiate room objects
      for (const ins of rData.insts) {
        const obj = ins.obj;
        if (obj === 'oGround') {
          this.solids.push({ x: ins.x, y: ins.y, mask: 'sGroundMask', maskIsRect: true, solid: true, destroyed: false });
        } else if (obj === 'oPlatform') {
          this.platforms.push({ x: ins.x, y: ins.y });
        } else if (obj === 'oRampR') {
          this.solids.push({ x: ins.x, y: ins.y, mask: 'sRampMaskR', solid: true, destroyed: false });
        } else if (obj === 'oRampL') {
          this.solids.push({ x: ins.x, y: ins.y, mask: 'sRampMaskL', solid: true, destroyed: false });
        } else if (obj === 'oLRampR') {
          this.solids.push({ x: ins.x, y: ins.y, mask: 'sLongRampMaskR', solid: true, destroyed: false });
        } else if (obj === 'oLRampL') {
          this.solids.push({ x: ins.x, y: ins.y, mask: 'sLongRampMaskL', solid: true, destroyed: false });
        } else if (obj === 'oBreakGround') {
          const bg = new Ent.BreakGround(ins.x, ins.y);
          this.breakGrounds.push(bg);
          this.solids.push(bg);
        } else if (obj === 'oLadder') {
          this.ladders.push({ x: ins.x, y: ins.y, mask: 'sLadderMask', maskIsRect: true, destroyed: false });
        } else if (obj === 'oESwordsman') {
          this.enemies.push(new Enemies.EnemySwordsman(ins.x, ins.y));
        } else if (obj === 'oEBerserker') {
          this.enemies.push(new Enemies.EnemyBerserker(ins.x, ins.y));
        } else if (obj === 'oEArcher') {
          this.enemies.push(new Enemies.EnemyArcher(ins.x, ins.y));
        } else if (obj === 'oEShadowArcher') {
          this.enemies.push(new Enemies.EnemyShadowArcher(ins.x, ins.y));
        } else if (obj === 'oEGuard') {
          this.enemies.push(new Enemies.EnemyGuard(ins.x, ins.y));
        } else if (obj === 'oEPyro') {
          this.enemies.push(new Enemies.EnemyPyromancer(ins.x, ins.y));
        } else if (obj === 'oEOverlord') {
          this.enemies.push(new Enemies.EnemyOverlord(ins.x, ins.y));
        } else if (obj.startsWith('oMC')) {
          this.spawners.push({ obj, x: ins.x, y: ins.y });
        }
      }

      Col.buildSpatialGrid(this);

      this.spawnUnlockedHeroes();
      // Select first living unlocked hero
      if (this.selected < 0 || !this.heroes[this.selected] || this.heroes[this.selected].dead) {
        this.selected = 0;
        this.pselected = 0;
      }
      const focusHero = this.heroes[this.selected];
      if (focusHero) {
        this.viewX = Math.max(0, Math.min(this.room.w - this.logicalW, focusHero.x + 16 - this.logicalW / 2));
        this.viewY = Math.max(0, Math.min(this.room.h - this.logicalH, focusHero.y + 16 - this.logicalH / 2));
        this.prevViewX = this.viewX;
        this.prevViewY = this.viewY;
      }
      this.notifyUI();
    }

    buildTileLayers(rData) {
      const byDepth = new Map();
      for (const t of rData.tiles) {
        if (!byDepth.has(t.depth)) byDepth.set(t.depth, []);
        byDepth.get(t.depth).push(t);
      }
      const depths = Array.from(byDepth.keys()).sort((a, b) => b - a);
      this.tileLayers = depths.map((depth) => {
        const c = document.createElement('canvas');
        c.width = rData.w;
        c.height = rData.h;
        const cctx = c.getContext('2d');
        cctx.imageSmoothingEnabled = false;
        for (const t of byDepth.get(depth)) {
          const img = this.backgrounds[t.bg];
          if (img) {
            cctx.drawImage(img, t.tx, t.ty, t.w, t.h, t.x, t.y, t.w, t.h);
          }
        }
        return { depth, canvas: c };
      });
    }

    spawnUnlockedHeroes() {
      const fallbackSp = this.spawners.find((s) => s.obj === 'oMCSwordsman') || this.spawners[0];
      for (let idx = 0; idx < HERO_ROSTER.length; idx++) {
        if (this.characters <= idx) continue;
        const info = HERO_ROSTER[idx];
        if (this.heroes.some((h) => h.key === info.key)) continue;
        const sp = this.spawners.find((s) => s.obj === info.spawner);
        const sx = sp ? sp.x : (fallbackSp ? fallbackSp.x : 256);
        const sy = sp ? sp.y : (fallbackSp ? fallbackSp.y : 256);
        const hero = new info.cls(sx, sy);
        this.heroes.push(hero);
        if (info.key === 'defender') this.defenderRef = hero;
      }
      this.heroes.sort((a, b) => a.slotIndex - b.slotIndex);
    }

    getHero(key) {
      return this.heroes.find((h) => h.key === key) || null;
    }

    unlockNextCharacter(fxX, fxY) {
      if (this.characters < HERO_ROSTER.length) {
        this.characters += 1;
        this.spawnUnlockedHeroes();
        this.unlockFlashSlot = this.characters - 1;
        this.unlockFlashTimer = 75;
        const unlocked = HERO_ROSTER[this.characters - 1];
        if (unlocked && fxX != null) {
          this.effects.push(new Ent.FloatingText(fxX, fxY - 10, `Unlocked ${unlocked.name}! Press ${this.characters}`, '#7ef9ff', 75));
        }
        this.notifyUI();
        this.saveProgress();
      }
    }

    selectHero(slotIdx) {
      if (slotIdx < 0 || slotIdx >= this.characters || slotIdx >= HERO_ROSTER.length) return;
      if (this.selected === slotIdx) return;
      this.selected = slotIdx;
      this.pselected = slotIdx;
      this.charPointerTimer = 0;
      const selVoices = {
        swordsman: ['sndSwordSel1', 'sndSwordSel2', 'sndSwordSel3'],
        archer: ['sndArcherSel1', 'sndArcherSel2', 'sndArcherSel3', 'sndArcherSel4'],
        defender: ['sndDefSel1', 'sndDefSel2', 'sndDefSel3', 'sndDefSel4'],
        ogre: ['sndOgreSel1', 'sndOgreSel2', 'sndOgreSel3', 'sndOgreSel4'],
        wizard: ['sndWizardSel1', 'sndWizardSel2', 'sndWizardSel3'],
        priest: ['sndPriestSel1', 'sndPriestSel2', 'sndPriestSel3'],
        demolitioner: ['sndDemoSel1', 'sndDemoSel2', 'sndDemoSel3'],
        woodsman: ['sndSwordSel1', 'sndSwordSel2'],
        leader: ['sndSwordSel3', 'sndDefSel1']
      };
      const hero = HERO_ROSTER[slotIdx];
      window.SWAudio.choose(selVoices[hero.key]);
      this.notifyUI();
    }

    cycleHero(dir = 1) {
      if (this.characters <= 1) return;
      const cur = this.selected >= 0 ? this.selected : this.pselected;
      for (let step = 1; step <= this.characters; step++) {
        const next = (cur + dir * step + this.characters * 4) % this.characters;
        const h = this.heroes.find((x) => x.slotIndex === next);
        if (h && !h.dead) {
          this.selectHero(next);
          return;
        }
      }
    }

    healAllStatsOnly() {
      const s = this.stats;
      s.archerHp = s.archerHpMax;
      s.swordsmanHp = s.swordsmanHpMax;
      s.defenderHp = s.defenderHpMax;
      s.demolitionerHp = s.demolitionerHpMax;
      s.ogreHp = s.ogreHpMax;
      s.wizardHp = s.wizardHpMax;
      s.priestHp = s.priestHpMax;
      s.woodsmanHp = s.woodsmanHpMax;
      s.leaderHp = s.leaderHpMax;
    }

    healAllHeroes() {
      this.healAllStatsOnly();
      for (const h of this.heroes) {
        if (h.dead) h.onRevive(this);
        for (let i = 0; i < 10; i++) {
          const ang = (Math.PI * 2 * i) / 10;
          this.effects.push(new Ent.Particle(h.x + 16, h.y + 16, Math.cos(ang) * 1.8, Math.sin(ang) * 1.8 - 0.8, '#88ff99', 20, 2, 0.04));
        }
        this.effects.push(new Ent.FloatingText(h.x + 16, h.y - 6, '+HEAL', '#88ff99', 36));
      }
    }

    grantPartyXP(amt, killerSlot = this.selected) {
      const s = this.stats;
      const count = Math.min(this.characters, HERO_ROSTER.length);
      for (let i = 0; i < count; i++) {
        s[HERO_ROSTER[i].xpKey] += (i === killerSlot ? 2 : 1);
      }
    }

    shake(frames = 8, mag = 8) {
      if (!this.shakeOption) return;
      this.shakeTimer = Math.max(this.shakeTimer, frames);
      this.shakeMag = Math.max(this.shakeMag, mag);
    }

    capturePrevPositions() {
      this.prevViewX = this.viewX;
      this.prevViewY = this.viewY;
      const snap = (arr) => {
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
          e.prevX = e.x;
          e.prevY = e.y;
        }
      };
      snap(this.heroes);
      snap(this.enemies);
      snap(this.projectiles);
      snap(this.kegs);
      snap(this.items);
    }

    step() {
      if (this.currentRoomName === 'MMRoom') {
        this.stepMainMenu();
        return;
      }

      const inp = this.input;

      // Global shortcuts (preserving GM8 shortcuts + intuitive improvements)
      if (inp.isPressed('Digit1')) this.selectHero(0);
      if (inp.isPressed('Digit2')) this.selectHero(1);
      if (inp.isPressed('Digit3')) this.selectHero(2);
      if (inp.isPressed('Digit4')) this.selectHero(3);
      if (inp.isPressed('Digit5')) this.selectHero(4);
      if (inp.isPressed('Digit6')) this.selectHero(5);
      if (inp.isPressed('Digit7')) this.selectHero(6);
      if (inp.isPressed('Digit8')) this.selectHero(7);
      if (inp.isPressed('Digit9')) this.selectHero(8);
      if (inp.isPressed('KeyQ')) this.cycleHero(-1);
      if (inp.isPressed('KeyE') || inp.isPressed('Tab')) this.cycleHero(1);

      // Space = Free Camera toggle (oCamera)
      if (inp.isPressed('Space')) {
        if (this.selected === -1) {
          this.selected = this.pselected;
          this.cameraObj = null;
        } else {
          this.pselected = this.selected;
          this.selected = -1;
          this.cameraObj = { x: this.viewX + 300, y: this.viewY + 200 };
        }
        this.notifyUI();
      }

      // Shift+F = Next level (or Enter when stage cleared)
      const aliveEnemies = this.enemies.filter((e) => !e.dead).length;
      if ((inp.isDown('ShiftLeft') || inp.isDown('ShiftRight')) && inp.isPressed('KeyF')) {
        this.advanceLevel();
        return;
      }
      if (aliveEnemies === 0 && inp.isPressed('Enter')) {
        this.advanceLevel();
        return;
      }

      // Shift+U = Unlock next character
      if ((inp.isDown('ShiftLeft') || inp.isDown('ShiftRight')) && inp.isPressed('KeyU')) {
        const hero = this.heroes[this.selected] || this.heroes[0];
        this.unlockNextCharacter(hero ? hero.x + 16 : 300, hero ? hero.y : 200);
      }

      // Shift+R = Restart
      if ((inp.isDown('ShiftLeft') || inp.isDown('ShiftRight')) && inp.isPressed('KeyR')) {
        this.restartGame();
        return;
      }

      // Shift+C = Toggle Cheat Abilities & Blue Wizard
      if ((inp.isDown('ShiftLeft') || inp.isDown('ShiftRight')) && inp.isPressed('KeyC')) {
        this.cheatAbilities = !this.cheatAbilities;
        this.wizardBlue = this.cheatAbilities ? 1 : 0;
        const hero = this.heroes[this.selected] || this.heroes[0];
        if (hero) {
          this.effects.push(new Ent.FloatingText(hero.x + 16, hero.y - 10, this.cheatAbilities ? 'Cheats ON!' : 'Cheats OFF', '#ffdd55', 40));
        }
        this.notifyUI();
      }

      // Shift+Ctrl+K = Clear room enemies shortcut (from GM8 debug shortcut)
      if ((inp.isDown('ShiftLeft') || inp.isDown('ShiftRight')) && (inp.isDown('ControlLeft') || inp.isDown('ControlRight')) && inp.isPressed('KeyK')) {
        for (const e of this.enemies) {
          if (!e.dead) { e.hp = 0; e.triggerDeath(this); }
        }
      }

      if (this.cheatAbilities) {
        const s = this.stats;
        s.wizardEnergy = s.wizardEnergyMax;
        s.priestEnergy = s.priestEnergyMax;
        s.woodsmanEnergy = s.woodsmanEnergyMax;
        s.leaderEnergy = s.leaderEnergyMax;
      }

      // Progression & Energy Updates (oController Step)
      this.updateProgression();

      // Update Heroes
      this.spawnUnlockedHeroes();
      for (const h of this.heroes) {
        h.step(this);
      }

      // Update Enemies
      for (const e of this.enemies) {
        e.step(this);
      }

      if (this.rallyTimer > 0) this.rallyTimer -= 1;

      // Update Kegs, WoodBoxes, Projectiles, Items, Effects
      for (const wb of this.woodBoxes) wb.step(this);
      for (const k of this.kegs) k.step(this);
      for (const p of this.projectiles) p.step(this);
      for (const it of this.items) it.step(this);
      for (const fx of this.effects) fx.step(this);

      // Cleanup destroyed entities
      const prevBgLen = this.breakGrounds.length;
      if (this.woodBoxes.some((wb) => wb.destroyed)) this.woodBoxes = this.woodBoxes.filter((wb) => !wb.destroyed);
      if (this.kegs.some((k) => k.destroyed)) this.kegs = this.kegs.filter((k) => !k.destroyed);
      if (this.projectiles.some((p) => p.destroyed)) this.projectiles = this.projectiles.filter((p) => !p.destroyed);
      if (this.items.some((it) => it.destroyed)) this.items = this.items.filter((it) => !it.destroyed);
      if (this.effects.some((fx) => fx.destroyed)) this.effects = this.effects.filter((fx) => !fx.destroyed);
      if (this.breakGrounds.some((bg) => bg.destroyed)) {
        this.breakGrounds = this.breakGrounds.filter((bg) => !bg.destroyed);
        this.solids = this.solids.filter((s) => !s.destroyed);
        if (this.breakGrounds.length !== prevBgLen) Col.buildSpatialGrid(this);
      }

      // Check victory condition (final stage clear unlocks campaign victory + cheats)
      const remaining = this.enemies.filter((e) => !e.dead).length;
      if (remaining === 0 && this.currentRoomName === 'ObsidianSanctum') {
        if (!this.wingame) {
          this.wingame = true;
          this.notifyUI();
        }
      }

      // Pointer timer
      if (this.charPointerTimer < 120) this.charPointerTimer += 1;

      // Update Camera
      this.updateCamera();

      if (this.shakeTimer > 0) this.shakeTimer -= 1;
      if (this.unlockFlashTimer > 0) this.unlockFlashTimer -= 1;
      if (this.stageBannerTimer > 0) this.stageBannerTimer -= 1;
      if (this.levelUpBanner && this.levelUpBanner.timer > 0) this.levelUpBanner.timer -= 1;

      // Ambient atmosphere particles for CrimsonCitadel & ObsidianSanctum
      if ((this.currentRoomName === 'CrimsonCitadel' || this.currentRoomName === 'ObsidianSanctum') && Math.random() < 0.35) {
        const ex = this.viewX + Math.random() * this.logicalW;
        const ey = this.viewY + this.logicalH - 10;
        const col = this.currentRoomName === 'ObsidianSanctum' && Math.random() < 0.45 ? '#c44dff' : '#ff6622';
        this.effects.push(new Ent.Particle(ex, ey, (Math.random() - 0.5) * 0.6, -0.7 - Math.random() * 0.9, col, 45, 2, -0.01));
      }

      // Track Z / X skill activation highlight timers (snappy 3-frame flash on press, plus held)
      const selHeroStep = this.selected >= 0 ? this.heroes.find((h) => h.slotIndex === this.selected) : null;
      if (selHeroStep && !selHeroStep.dead) {
        if (inp.isPressed('KeyZ')) this.zUseTimer = 3;
        else if (this.zUseTimer > 0) this.zUseTimer -= 1;
        if (inp.isPressed('KeyX')) this.xUseTimer = 3;
        else if (this.xUseTimer > 0) this.xUseTimer -= 1;
      } else {
        this.zUseTimer = 0;
        this.xUseTimer = 0;
      }
    }

    advanceLevel() {
      // Auto-collect any uncollected orbs in cleared rooms so player doesn't miss unlocks
      for (const it of this.items) {
        if (it instanceof Ent.Orb && !it.destroyed) {
          it.collect(this);
        }
      }
      const idx = LEVEL_ORDER.indexOf(this.currentRoomName);
      const next = LEVEL_ORDER[(idx + 1) % LEVEL_ORDER.length];
      this.gotoRoom(next);
    }

    updateProgression() {
      const s = this.stats;

      // Party XP level ups (every hero scales HP, Mana/Energy, & skill power!)
      const levelUpHero = (info, hpGain, engGain, skillNote) => {
        if (s[info.xpKey] < s[info.xpMaxKey]) return;
        s[info.lvlKey] += 1;
        s[info.xpKey] -= s[info.xpMaxKey];
        s[info.xpMaxKey] = Math.round(s[info.xpMaxKey] * 1.5);
        s[info.hpMaxKey] += hpGain;
        s[info.hpKey] = s[info.hpMaxKey];
        if (info.engMaxKey) {
          s[info.engMaxKey] += engGain;
          s[info.engKey] = s[info.engMaxKey];
        }
        const bonusParts = [`+${hpGain} Max HP`];
        if (info.engMaxKey && engGain > 0) bonusParts.push(`+${engGain} Mana`);
        if (skillNote) bonusParts.push(skillNote);
        this.levelUpBanner = {
          text: `LEVEL UP! ${info.name} Lv.${s[info.lvlKey]} (${bonusParts.join(', ')})`,
          timer: 105
        };
      };
      levelUpHero(HERO_ROSTER[0], 1, 0, '+Sword Speed');
      levelUpHero(HERO_ROSTER[1], 1, 0, '+Bow Charge');
      levelUpHero(HERO_ROSTER[2], 2, 0, '+Shield Guard');
      levelUpHero(HERO_ROSTER[3], 2, 0, '+Crush Power');
      levelUpHero(HERO_ROSTER[4], 1, 2, '+Spell Tier');
      levelUpHero(HERO_ROSTER[5], 1, 2, '+Heal Capacity');
      levelUpHero(HERO_ROSTER[6], 1, 0, '+Blast Power');
      levelUpHero(HERO_ROSTER[7], 1, 2, '+Axe/Crate');
      levelUpHero(HERO_ROSTER[8], 1, 2, '+Rally Aura');

      // Weapon / Spell XP upgrades
      if (s.archerBowXp >= s.archerBowXpMax) {
        s.archerBowLvl += 1;
        s.archerBowXp -= s.archerBowXpMax;
        s.archerBowXpMax *= 2;
        if (s.archerBowLvl < 5) s.archerChargeMax += 1;
        if (s.archerBowLvl >= 5) s.archerChargeDecrease = 2;
      }
      if (s.swordsmanSwordXp >= s.swordsmanSwordXpMax) {
        s.swordsmanSwordLvl += 1;
        s.swordsmanSwordXp -= s.swordsmanSwordXpMax;
        s.swordsmanSwordXpMax *= 2;
        s.swordsmanImgSpd += 0.05;
      }
      if (s.wizardXp >= s.wizardXpMax) {
        s.wizardLvl += 1;
        s.wizardXp -= s.wizardXpMax;
        s.wizardXpMax *= 2;
        s.wizardHp = s.wizardHpMax;
        s.wizardEnergy = s.wizardEnergyMax;
      }

      // Energy regeneration (alarm[0] = 40 ticks)
      const needsEnergy = (
        s.wizardEnergy < s.wizardEnergyMax ||
        s.priestEnergy < s.priestEnergyMax ||
        s.woodsmanEnergy < s.woodsmanEnergyMax ||
        s.leaderEnergy < s.leaderEnergyMax
      );
      if (needsEnergy && this.energyAlarm < 0) {
        this.energyAlarm = 40;
      }
      if (this.energyAlarm > 0) {
        this.energyAlarm -= 1;
        if (this.energyAlarm === 0) {
          this.energyAlarm = -1;
          s.wizardEnergy = Math.min(s.wizardEnergyMax, s.wizardEnergy + 1);
          s.priestEnergy = Math.min(s.priestEnergyMax, s.priestEnergy + 1);
          s.woodsmanEnergy = Math.min(s.woodsmanEnergyMax, s.woodsmanEnergy + 1);
          s.leaderEnergy = Math.min(s.leaderEnergyMax, s.leaderEnergy + 1);
        }
      }
    }

    updateCamera() {
      const inp = this.input;
      const hw = this.logicalW / 2;
      const hh = this.logicalH / 2;
      if (this.selected === -1 && this.cameraObj) {
        if (inp.isDown('ArrowLeft') && this.cameraObj.x > hw) this.cameraObj.x -= 15;
        if (inp.isDown('ArrowRight') && this.cameraObj.x < this.room.w - hw) this.cameraObj.x += 15;
        if (inp.isDown('ArrowUp') && this.cameraObj.y > hh) this.cameraObj.y -= 15;
        if (inp.isDown('ArrowDown') && this.cameraObj.y < this.room.h - hh) this.cameraObj.y += 15;
        this.cameraObj.x = Math.max(hw, Math.min(this.room.w - hw, this.cameraObj.x));
        this.cameraObj.y = Math.max(hh, Math.min(this.room.h - hh, this.cameraObj.y));
        const tx = this.cameraObj.x - hw;
        const ty = this.cameraObj.y - hh;
        this.viewX += Math.sign(tx - this.viewX) * Math.min(15, Math.abs(tx - this.viewX));
        this.viewY += Math.sign(ty - this.viewY) * Math.min(15, Math.abs(ty - this.viewY));
        return;
      }

      const targetHero = this.heroes.find((h) => h.slotIndex === this.selected) || this.heroes[0];
      if (!targetHero) return;
      const w = targetHero.key === 'ogre' ? 64 : 32;
      const h = targetHero.key === 'ogre' ? 64 : 32;
      const targetX = Math.max(0, Math.min(this.room.w - this.logicalW, targetHero.x + w / 2 - hw));
      const targetY = Math.max(0, Math.min(this.room.h - this.logicalH, targetHero.y + h / 2 - hh));

      const spd = 15;
      this.viewX += Math.sign(targetX - this.viewX) * Math.min(spd, Math.abs(targetX - this.viewX));
      this.viewY += Math.sign(targetY - this.viewY) * Math.min(spd, Math.abs(targetY - this.viewY));
    }

    stepMainMenu() {
      const mm = this.mmState;
      mm.tick += 1;

      if (mm.titleY + mm.titleV < 5) {
        mm.titleY = 5;
        mm.titleV = 0;
        if (mm.charsY === null) mm.charsY = 272;
      } else {
        mm.titleY += mm.titleV;
      }

      if (mm.charsY !== null) {
        if (mm.charsY + mm.charsV < 115) {
          mm.charsY = 115;
          mm.charsV = 0;
          if (mm.soraAlpha === null) mm.soraAlpha = 0;
        } else {
          mm.charsY += mm.charsV;
        }
      }

      if (mm.soraAlpha !== null && mm.soraAlpha < 1) {
        mm.soraAlpha = Math.min(1, mm.soraAlpha + 0.02);
      }

      if (Math.random() * 300 < 1 && mm.clouds.length < 4) {
        mm.clouds.push({ x: 2, y: Math.random() * 50 });
      }
      for (const cl of mm.clouds) cl.x += 0.5;
      mm.clouds = mm.clouds.filter((cl) => cl.x < 620);

      if (this.input.anyKeyPressed) {
        window.SWAudio.unlock();
        this.gotoRoom(this.savedStartRoom || 'TestRoom');
      }
    }

    drawSprite(name, frame, x, y, opts = {}) {
      const img = this.sprites[name];
      const meta = window.SW_ASSETS.sprites[name];
      if (!img || !meta) return;
      const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(frame)));
      const ctx = this.ctx;
      const sx = fr * meta.w;
      const ox = meta.ox || 0;
      const oy = meta.oy || 0;
      const xscale = opts.xscale ?? 1;
      const yscale = opts.yscale ?? 1;
      const angle = opts.angle ?? 0;
      const alpha = opts.alpha ?? 1;

      if (alpha <= 0) return;
      ctx.save();
      if (alpha < 1) ctx.globalAlpha = alpha;
      if (angle !== 0 || xscale !== 1 || yscale !== 1) {
        ctx.translate(Math.round(x), Math.round(y));
        if (angle !== 0) ctx.rotate((-angle * Math.PI) / 180);
        if (xscale !== 1 || yscale !== 1) ctx.scale(xscale, yscale);
        ctx.drawImage(img, sx, 0, meta.w, meta.h, -ox, -oy, meta.w, meta.h);
      } else {
        ctx.drawImage(img, sx, 0, meta.w, meta.h, Math.round(x - ox), Math.round(y - oy), meta.w, meta.h);
      }
      ctx.restore();
    }

    drawSpriteStretched(name, frame, x, y, w, h) {
      if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
      const img = this.sprites[name];
      const meta = window.SW_ASSETS.sprites[name];
      if (!img || !meta) return;
      const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(frame)));
      this.ctx.drawImage(img, fr * meta.w, 0, meta.w, meta.h, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }

    render() {
      const ctx = this.ctx;
      ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
      ctx.imageSmoothingEnabled = false;

      if (this.currentRoomName === 'MMRoom') {
        this.renderMainMenu(ctx);
        return;
      }

      // Room background color (GM 0xBBGGRR)
      const c = this.room.bg_col;
      const r = c & 0xff, g = (c >> 8) & 0xff, b = (c >> 16) & 0xff;
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, 0, this.logicalW, this.logicalH);

      // Compute screen shake offset
      let shakeX = 0, shakeY = 0;
      if (this.shakeTimer > 0 && this.shakeOption) {
        shakeX = Math.round((Math.random() * 2 - 1) * this.shakeMag);
        shakeY = Math.round((Math.random() * 2 - 1) * this.shakeMag);
      }

      const a = this.renderAlpha;
      const interpViewX = this.prevViewX + (this.viewX - this.prevViewX) * a;
      const interpViewY = this.prevViewY + (this.viewY - this.prevViewY) * a;
      const camX = Math.round(interpViewX) + shakeX;
      const camY = Math.round(interpViewY) + shakeY;

      ctx.save();
      ctx.translate(-camX, -camY);

      // Parallax Backgrounds (Jungle stages & SkyBastion clouds)
      if (this.currentRoomName === 'TestRoomJungle' || this.currentRoomName === 'JungleTemple') {
        const bg1 = this.backgrounds['bgJungle2'];
        const bg2 = this.backgrounds['bgJungle'];
        const yOff = this.currentRoomName === 'JungleTemple' ? 40 : 0;
        if (bg1) {
          const bx1 = this.viewX / 2.3;
          const by1 = this.viewY / 2.3 + 150 + yOff;
          this.drawTiledHoriz(bg1, bx1, by1);
        }
        if (bg2) {
          const bx2 = this.viewX / 3.7;
          const by2 = this.viewY / 3.7 + 100 + yOff;
          this.drawTiledHoriz(bg2, bx2, by2);
        }
      } else if (this.currentRoomName === 'SkyBastion') {
        const drift = (performance.now() * 0.015) % 420;
        for (let cx = -200; cx < this.room.w + 200; cx += 260) {
          this.drawSprite('sMMClouds', 0, cx - drift + this.viewX * 0.45, this.viewY * 0.4 + 45, { alpha: 0.45 });
        }
      }

      // Static tile layers (only visible viewport slice for speed)
      const vx = Math.max(0, camX), vy = Math.max(0, camY);
      const vw = Math.min(this.logicalW, this.room.w - vx), vh = Math.min(this.logicalH, this.room.h - vy);
      if (vw > 0 && vh > 0) {
        for (const layer of this.tileLayers) {
          ctx.drawImage(layer.canvas, vx, vy, vw, vh, vx, vy, vw, vh);
        }
      }

      // Breakable ground blocks & Woodsman crates
      for (const bg of this.breakGrounds) bg.draw(ctx, this);
      for (const wb of this.woodBoxes) wb.draw(ctx, this);

      // Helper to draw moving entities at integer-snapped interpolated 60fps positions (eliminates motion blur/desync)
      const drawAtInterp = (ent) => {
        const ox = ent.x, oy = ent.y;
        if (ent.prevX !== undefined) ent.x = Math.round(ent.prevX + (ox - ent.prevX) * a);
        if (ent.prevY !== undefined) ent.y = Math.round(ent.prevY + (oy - ent.prevY) * a);
        ent.draw(ctx, this);
        ent.x = ox; ent.y = oy;
      };

      // Collectibles (Orbs)
      for (const it of this.items) drawAtInterp(it);

      // Enemies
      for (const e of this.enemies) drawAtInterp(e);

      // Heroes (draw unselected first, selected on top!)
      const activeSlot = this.selected >= 0 ? this.selected : this.pselected;
      for (const h of this.heroes) {
        if (h.slotIndex !== activeSlot) drawAtInterp(h);
      }
      const selHero = this.heroes.find((h) => h.slotIndex === activeSlot);
      if (selHero) drawAtInterp(selHero);

      // Archer aiming target & arms
      if (this.archerTarget) this.archerTarget.draw(ctx, this);

      // Kegs, Projectiles, Effects
      for (const k of this.kegs) drawAtInterp(k);
      for (const p of this.projectiles) drawAtInterp(p);
      for (const fx of this.effects) fx.draw && fx.draw(ctx, this);

      // Compute mouseover target once per frame for world/portrait/button highlights + overhead HUD
      const hover = this.getHoverTarget();
      this.canvas.style.cursor = (hover && (hover.kind === 'portrait' || hover.kind === 'menu' || hover.kind === 'skill')) ? 'pointer' : 'default';

      // Subtle world-space hover highlight around hovered character or enemy
      if (hover && hover.kind === 'world' && hover.box) {
        const b = hover.box;
        const hx = Math.floor(b.left) - 2;
        const hy = Math.floor(b.top) - 2;
        const hw = Math.ceil(b.right - b.left) + 4;
        const hh = Math.ceil(b.bottom - b.top) + 4;
        const col = hover.isHero ? '#7ef9ff' : (hover.isBoss ? '#d966ff' : '#ff8a66');
        const fillCol = hover.isHero ? 'rgba(126, 249, 255, 0.14)' : (hover.isBoss ? 'rgba(217, 102, 255, 0.16)' : 'rgba(255, 138, 102, 0.14)');
        ctx.save();
        ctx.fillStyle = fillCol;
        ctx.fillRect(hx, hy, hw, hh);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        const cl = 5;
        ctx.beginPath();
        // Top-left corner
        ctx.moveTo(hx + 0.5, hy + cl); ctx.lineTo(hx + 0.5, hy + 0.5); ctx.lineTo(hx + cl, hy + 0.5);
        // Top-right corner
        ctx.moveTo(hx + hw - cl, hy + 0.5); ctx.lineTo(hx + hw - 0.5, hy + 0.5); ctx.lineTo(hx + hw - 0.5, hy + cl);
        // Bottom-left corner
        ctx.moveTo(hx + 0.5, hy + hh - cl); ctx.lineTo(hx + 0.5, hy + hh - 0.5); ctx.lineTo(hx + cl, hy + hh - 0.5);
        // Bottom-right corner
        ctx.moveTo(hx + hw - cl, hy + hh - 0.5); ctx.lineTo(hx + hw - 0.5, hy + hh - 0.5); ctx.lineTo(hx + hw - 0.5, hy + hh - cl);
        ctx.stroke();
        ctx.restore();
      }

      // Archer Charge Bar (right above the Archer unit in world space!)
      if (this.selected === 1 && this.input.isDown('KeyZ') && selHero && !selHero.dead) {
        const s = this.stats;
        this.drawSprite('sEHPBG', 0, selHero.x, selHero.y - 9);
        this.drawSpriteStretched('sEHP', 0, selHero.x, selHero.y - 9, (s.mArcherCharge * 32) / 50, 5);
      }

      // Character Pointer Arrow (oCharPointer)
      if (this.charPointerTimer < 120 && this.selected >= 0 && selHero) {
        const ptrFrame = Math.floor((this.charPointerTimer * 0.2)) % 6;
        const px = selHero.key === 'ogre' ? selHero.x + 16 : selHero.x;
        const py = selHero.key === 'ogre' ? selHero.y - 20 : selHero.y - 30;
        this.drawSprite('sBigArrow', ptrFrame, px, py);
      }

      ctx.restore();

      // HUD Overlay (screen space 600x400)
      if (this.showHud) {
        this.renderHUD(ctx, hover);
      }

      // Mouseover Overhead Entity HUD (Name, HP bar, exact HP / Max HP)
      this.renderHoverHUD(ctx, hover);
    }

    drawTiledHoriz(img, offsetX, y) {
      const w = img.width;
      // Compute starting x aligned to modulo period so it tiles across viewX..viewX+600
      let startX = offsetX;
      while (startX > this.viewX) startX -= w;
      while (startX + w <= this.viewX) startX += w;
      for (let x = startX; x < this.viewX + 620; x += w) {
        this.ctx.drawImage(img, Math.round(x), Math.round(y));
      }
    }

    renderMainMenu(ctx) {
      const mm = this.mmState;
      const bg = this.backgrounds['bgMainMenu'];
      if (bg) ctx.drawImage(bg, 0, 0);

      for (const cl of mm.clouds) {
        this.drawSprite('sMMClouds', 0, cl.x, cl.y);
      }
      if (mm.charsY !== null) {
        this.drawSprite('sMMSwordsman', 0, 130, mm.charsY);
      }
      this.drawSprite('sMMSmallWorld', 0, 0, mm.titleY);
      if (mm.soraAlpha !== null) {
        this.drawSprite('sMMSora', 0, 370, 250, { alpha: mm.soraAlpha });
      }

      // Prompt once title finishes sliding in
      if (mm.titleV === 0 && Math.floor(mm.tick / 18) % 2 === 0) {
        ctx.save();
        ctx.font = 'bold 12px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillText('Press Any Key to Play', 241, 256);
        ctx.fillStyle = '#fff4b8';
        ctx.fillText('Press Any Key to Play', 240, 255);
        ctx.restore();
      }
    }

    drawShadowText(text, x, y, color = '#ffffff', align = 'left', font = '10px Georgia, serif') {
      const ctx = this.ctx;
      ctx.font = font;
      ctx.textAlign = align;
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillText(text, Math.round(x) + 1, Math.round(y) + 1);
      ctx.fillStyle = color;
      ctx.fillText(text, Math.round(x), Math.round(y));
    }

    renderHUD(ctx, hover = null) {
      const s = this.stats;
      const activeIdx = this.selected;
      const totalEnemies = this.enemies.length;
      const aliveEnemies = this.enemies.filter((e) => !e.dead).length;
      const allDead = this.heroes.length > 0 && this.heroes.every((h) => h.dead);
      const hasMoreHeroes = this.characters < HERO_ROSTER.length;

      // Top-left stage, enemy count & Next Hero Orb drop progress bar
      ctx.save();
      const badgeH = hasMoreHeroes ? 53 : 30;
      ctx.fillStyle = 'rgba(10, 12, 22, 0.72)';
      ctx.fillRect(8, 8, 178, badgeH);
      ctx.strokeStyle = 'rgba(255, 224, 102, 0.35)';
      ctx.strokeRect(8.5, 8.5, 177, badgeH - 1);
      this.drawShadowText(LEVEL_NAMES[this.currentRoomName] || this.currentRoomName, 14, 20, '#ffe066', 'left', 'bold 10px Georgia, serif');
      const eColor = aliveEnemies === 0 ? '#88ff99' : '#e0e6f0';
      this.drawShadowText(
        aliveEnemies === 0 ? 'Area Clear!' : `Enemies: ${aliveEnemies}/${totalEnemies}`,
        14, 33, eColor, 'left', '10px Georgia, serif'
      );
      if (hasMoreHeroes) {
        const orbOnGround = this.items.some((it) => it instanceof Ent.Orb && !it.destroyed);
        const orbKills = this.killsInRoom % 9;
        const nextHero = HERO_ROSTER[this.characters];
        const barX = 14, barY = 49, barW = 164, barH = 5;
        const ratio = orbOnGround ? 1 : (orbKills / 9);
        const label = orbOnGround
          ? `FIRE ORB READY! (${nextHero.name})`
          : `Next Orb (${nextHero.name}): ${orbKills}/9`;
        const labelCol = orbOnGround || orbKills >= 7 ? '#ffe066' : '#ffd296';
        this.drawShadowText(label, 14, 44, labelCol, 'left', 'bold 8px monospace');
        ctx.fillStyle = '#0d101c';
        ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
        ctx.fillStyle = '#241a18';
        ctx.fillRect(barX, barY, barW, barH);
        if (ratio > 0) {
          const fillW = Math.max(2, Math.round(barW * ratio));
          ctx.fillStyle = orbOnGround || orbKills >= 8 ? '#ffe066' : '#ff8c32';
          ctx.fillRect(barX, barY, fillW, barH);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fillRect(barX, barY, fillW, 1);
        }
      }
      if (this.cheatAbilities) {
        ctx.fillStyle = 'rgba(255, 180, 0, 0.25)';
        ctx.fillRect(190, 8, 66, 16);
        this.drawShadowText('CHEATS ON', 223, 19, '#ffd700', 'center', 'bold 9px Georgia, serif');
      }
      if (this.rallyTimer > 0) {
        ctx.fillStyle = 'rgba(255, 215, 0, 0.22)';
        ctx.fillRect(190, 26, 78, 15);
        this.drawShadowText(`RALLY ${(this.rallyTimer / 30).toFixed(1)}s`, 229, 36, '#ffe066', 'center', 'bold 9px Georgia, serif');
      }
      ctx.restore();

      // Top-right corner Menu hamburger icon & contextual prompts
      const menuHover = hover && hover.kind === 'menu';
      ctx.save();
      ctx.fillStyle = menuHover ? 'rgba(42, 52, 86, 0.92)' : 'rgba(14, 18, 32, 0.80)';
      ctx.fillRect(690, 8, 22, 18);
      ctx.strokeStyle = menuHover ? '#ffe066' : 'rgba(180, 198, 232, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(690.5, 8.5, 21, 17);
      ctx.fillStyle = menuHover ? '#ffe066' : '#e4ecfa';
      ctx.fillRect(695, 12, 12, 2);
      ctx.fillRect(695, 16, 12, 2);
      ctx.fillRect(695, 20, 12, 2);
      ctx.restore();

      this.nextLevelBtnRect = null;
      if (aliveEnemies === 0) {
        this.drawShadowText("Press 'Enter' for Next Level", 682, 18, '#88ff99', 'right', 'bold 10px Georgia, serif');
        const nbx = 592, nby = 23, nbw = 90, nbh = 18;
        const hoverNext = this.hoverPos && this.hoverPos.x >= nbx && this.hoverPos.x <= nbx + nbw && this.hoverPos.y >= nby && this.hoverPos.y <= nby + nbh;
        this.nextLevelBtnRect = { x: nbx, y: nby, w: nbw, h: nbh };
        ctx.save();
        ctx.fillStyle = hoverNext ? 'rgba(60, 160, 80, 0.78)' : 'rgba(20, 80, 35, 0.72)';
        ctx.fillRect(nbx, nby, nbw, nbh);
        ctx.strokeStyle = hoverNext ? '#ffe066' : '#88ff99';
        ctx.strokeRect(nbx + 0.5, nby + 0.5, nbw - 1, nbh - 1);
        this.drawShadowText('Next Level ▶', nbx + nbw / 2, nby + 12, hoverNext ? '#ffe066' : '#88ff99', 'center', 'bold 9px Georgia, serif');
        ctx.restore();
      }
      if (this.wingame) {
        this.drawShadowText("Victory! Press Shift + C to toggle Cheats", 682, 31, '#ffe066', 'right', '10px Georgia, serif');
      }
      // Dedicated Boss HP Bar (Stage 8: Obsidian Overlord)
      const boss = this.enemies.find((e) => e instanceof Enemies.EnemyOverlord && !e.dead);
      if (this.selected === -1) {
        this.drawShadowText('FREE CAMERA (Arrows pan, Space return)', 360, boss ? 46 : 20, '#7ef9ff', 'center', 'bold 11px Georgia, serif');
      }
      if (boss) {
        const bw = 220, bh = 8;
        const bx = 250, by = 12;
        const ratio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
        ctx.save();
        ctx.fillStyle = 'rgba(12, 8, 22, 0.85)';
        ctx.fillRect(bx - 6, by - 4, bw + 12, 24);
        ctx.strokeStyle = boss.phase2 ? '#ff66ff' : '#d49eff';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - 5.5, by - 3.5, bw + 11, 23);
        this.drawShadowText(`OBSIDIAN OVERLORD  (${boss.hp}/${boss.maxHp})`, 360, by + 5, boss.phase2 ? '#ff99ff' : '#f0d8ff', 'center', 'bold 8px Georgia, serif');
        ctx.fillStyle = '#181024';
        ctx.fillRect(bx, by + 9, bw, bh);
        if (ratio > 0) {
          ctx.fillStyle = boss.phase2 ? '#d946ef' : '#9333ea';
          ctx.fillRect(bx, by + 9, Math.max(2, Math.round(bw * ratio)), bh);
        }
        ctx.restore();
      }

      // Level Up HUD Banner
      if (this.levelUpBanner && this.levelUpBanner.timer > 0) {
        const la = Math.min(1, this.levelUpBanner.timer / 20);
        ctx.save();
        ctx.globalAlpha = la;
        ctx.fillStyle = 'rgba(14, 24, 18, 0.88)';
        ctx.fillRect(190, 86, 340, 22);
        ctx.strokeStyle = '#88ff99';
        ctx.strokeRect(190.5, 86.5, 339, 21);
        this.drawShadowText(this.levelUpBanner.text, 360, 100, '#a8ffb8', 'center', 'bold 9px Georgia, serif');
        ctx.restore();
      }
      // Stage Title Banner (fades out after ~2.5s on room entry)
      if (this.stageBannerTimer > 0) {
        const alpha = Math.min(1, this.stageBannerTimer / 20);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgba(10, 12, 22, 0.78)';
        ctx.fillRect(230, 56, 260, 24);
        ctx.strokeStyle = 'rgba(255, 224, 102, 0.6)';
        ctx.strokeRect(230.5, 56.5, 259, 23);
        this.drawShadowText(LEVEL_NAMES[this.currentRoomName] || this.currentRoomName, 360, 72, '#ffe066', 'center', 'bold 11px Georgia, serif');
        ctx.restore();
      }
      this.restartBtnRect = null;
      if (allDead) {
        const hoverRestart = this.hoverPos &&
          this.hoverPos.x >= 290 && this.hoverPos.x <= 430 &&
          this.hoverPos.y >= 197 && this.hoverPos.y <= 219;
        this.restartBtnRect = { x: 290, y: 197, w: 140, h: 22 };
        ctx.save();
        ctx.fillStyle = 'rgba(20, 0, 0, 0.78)';
        ctx.fillRect(235, 142, 250, 86);
        ctx.strokeStyle = '#ff5555';
        ctx.strokeRect(235.5, 142.5, 249, 85);
        this.drawShadowText('ALL HEROES FALLEN', 360, 165, '#ff6666', 'center', 'bold 13px Georgia, serif');
        this.drawShadowText("Press 'Shift + R' to Restart", 360, 185, '#ffffff', 'center', '11px Georgia, serif');
        ctx.fillStyle = hoverRestart ? 'rgba(255, 102, 102, 0.38)' : 'rgba(180, 40, 40, 0.55)';
        ctx.fillRect(290, 197, 140, 22);
        ctx.strokeStyle = hoverRestart ? '#ffe066' : '#ff8888';
        ctx.strokeRect(290.5, 197.5, 139, 21);
        this.drawShadowText('Restart', 360, 212, hoverRestart ? '#ffe066' : '#ffffff', 'center', 'bold 11px Georgia, serif');
        ctx.restore();
      }

      // Bottom Hero Strip (lowered to sy=342, shifted toward center on mobile to avoid D-pad overlap)
      this.hudHotspots = [];
      const stripStartX = this.isTouchDevice ? 155 : 16;
      if (activeIdx >= 0 && activeIdx < HERO_ROSTER.length) {
        const selInfo = HERO_ROSTER[activeIdx];
        this.drawShadowText(`[${activeIdx + 1}] ${selInfo.name}`, stripStartX, 334, '#ffe066', 'left', 'bold 10px Georgia, serif');
      }

      for (let i = 0; i < HERO_ROSTER.length; i++) {
        if (this.characters <= i) continue;
        const info = HERO_ROSTER[i];
        const hero = this.heroes.find((h) => h.slotIndex === i);
        if (!hero) continue;
        const sx = stripStartX + i * 37;
        const sy = 342;
        this.hudHotspots.push({ slot: i, x: sx, y: sy, w: 32, h: 34 });

        // HP Bar
        const hp = Math.max(0, s[info.hpKey] ?? 0);
        const hpMax = Math.max(1, s[info.hpMaxKey] ?? 1);
        const hpW = hp > 0 ? Math.max(1, Math.min(32, (hp * 32) / hpMax)) : 0;
        this.drawSprite('sMHPBG', 0, sx - 1, sy + 33);
        this.drawSpriteStretched('sMHP', 0, sx, sy + 34, hpW, 5);

        // Portrait icon
        let iconName = info.icon;
        if (info.key === 'wizard' && this.wizardBlue === 1) iconName = 'sHWizard2';
        this.drawSprite(iconName, hero.dead ? 1 : 0, sx, sy);
        if (info.key === 'archer' && hero.hurt === 1 && hero.alarm0 > 20) {
          this.drawSprite('sHArcherHurt', 0, sx, sy);
        }

        // Secondary bars under every hero portrait: Mana (50% height) + XP bar (25% height)
        let nextBarY = sy + 40;
        if (info.engKey && info.engMaxKey) {
          const engW = Math.min(32, Math.max(0, (s[info.engKey] * 32) / s[info.engMaxKey]));
          this.drawSpriteStretched('sMEngBG', 0, sx - 1, nextBarY, 34, 4);
          this.drawSpriteStretched('sMEng', 0, sx, nextBarY + 1, engW, 2);
          nextBarY += 5;
        }
        const xpW = Math.min(32, Math.max(0, ((s[info.xpKey] ?? 0) * 32) / Math.max(1, s[info.xpMaxKey] ?? 1)));
        this.drawSpriteStretched('sMXpBG', 0, sx - 1, nextBarY, 34, 3);
        this.drawSpriteStretched('sMXp', 0, sx, nextBarY + 1, xpW, 1);

        // Key number tag
        this.drawShadowText(String(i + 1), sx + 2, sy + 9, '#ffffff', 'left', 'bold 8px monospace');

        // Active Yellow Outline
        if (activeIdx === i) {
          this.drawSprite('sYellowOutline', 0, sx, sy);
        }

        // Subtle Mouseover Highlight on Portrait
        if (hover && hover.kind === 'portrait' && hover.slot === i) {
          ctx.save();
          ctx.fillStyle = 'rgba(155, 224, 255, 0.22)';
          ctx.fillRect(sx + 1, sy + 1, 30, 32);
          ctx.strokeStyle = activeIdx === i ? '#fff4b8' : '#7ef9ff';
          ctx.lineWidth = 1;
          ctx.strokeRect(sx + 0.5, sy + 0.5, 31, 33);
          ctx.restore();
        }

        // Golden Unlock Pulse on Newly Unlocked Hero Portrait
        if (this.unlockFlashTimer > 0 && this.unlockFlashSlot === i && Math.floor(this.unlockFlashTimer / 6) % 2 === 0) {
          ctx.save();
          ctx.strokeStyle = '#ffd700';
          ctx.lineWidth = 2;
          ctx.strokeRect(sx - 1, sy - 1, 34, 36);
          ctx.restore();
        }

        // Hurt Red Flash Outline (oAttkedOutline)
        for (const fx of this.effects) {
          if (fx instanceof Ent.AttackedOutline && fx.heroKey === info.key) {
            this.drawSprite('sAttkedOutline', Math.floor(fx.imageIndex), sx, sy);
          }
        }
      }

      // Z/X Portrait Frame in bottom-right corner (enlarged on mobile touch devices)
      if (activeIdx >= 0 && activeIdx < HERO_ROSTER.length) {
        const info = HERO_ROSTER[activeIdx];
        const hero = this.heroes.find((h) => h.slotIndex === activeIdx);
        const sk = this.getSkillFrameLayout();
        const px = sk.px;
        const py = sk.py;
        const sc = sk.scale;
        const drawOpts = sc !== 1 ? { xscale: sc, yscale: sc } : {};

        this.drawSprite('sPortraitFrame', 0, px, py, drawOpts);
        if (info.key === 'swordsman') {
          this.drawSprite('sMSwordsmanPortrait', 0, px, py, drawOpts);
        } else if (info.key === 'archer') {
          this.drawSprite('sMArcherPortrait', s.archerHp > 0 ? 0 : 1, px, py, drawOpts);
          if (this.canOfOil) {
            this.drawShadowText('FIRE', px + 47 * sc, py + 11 * sc, '#ff8822', 'center', `bold ${Math.round(8 * sc)}px monospace`);
          }
        } else if (info.key === 'defender') {
          this.drawSprite('sMDefenderPortrait', 0, px, py, drawOpts);
        } else if (info.key === 'ogre') {
          this.drawSprite('sMOgrePortrait', 0, px, py, drawOpts);
        } else if (info.key === 'wizard') {
          this.drawSprite(this.wizardBlue ? 'sMWizardPortrait' : 'sMRWizardPortrait', 0, px, py, drawOpts);
        } else if (info.key === 'priest') {
          this.drawSprite('sMPriestPortrait', 0, px, py, drawOpts);
          if (s.priestEnergy >= s.priestEnergyMax) {
            this.drawShadowText('READY', px - 6, py + 22 * sc, '#88ff99', 'right', 'bold 8px monospace');
          }
        } else if (info.key === 'demolitioner') {
          this.drawSprite('sMDemolitionerPortrait', 0, px, py, drawOpts);
          const hasKeg = this.kegs.some((k) => !k.destroyed);
          if (hero && hero.keg === 0) {
            if (hero.touchkeg === 0 && hasKeg) this.drawSprite('sMDemolitionerPortrait', 1, px, py, drawOpts);
            else if (hero.touchkeg === 1) this.drawSprite('sMDemolitionerPortrait', 2, px, py, drawOpts);
            else if (!hasKeg) this.drawSprite('sMDemolitionerPortrait', 3, px, py, drawOpts);
          } else {
            this.drawSprite('sMDemolitionerPortrait', 1, px, py, drawOpts);
          }
        } else if (info.key === 'woodsman') {
          this.drawSprite('sMWoodsmanPortrait', 0, px, py, drawOpts);
        } else if (info.key === 'leader') {
          this.drawSprite('sMLeaderPortrait', 0, px, py, drawOpts);
        }

        // Highlight Z / X bottom-right skill icon frames when activated/held or hovered
        const zLit = this.input.isDown('KeyZ') || this.zUseTimer > 0;
        const xLit = this.input.isDown('KeyX') || this.xUseTimer > 0;
        const zHover = hover && hover.kind === 'skill' && hover.skill === 'Z';
        const xHover = hover && hover.kind === 'skill' && hover.skill === 'X';
        if (zLit || zHover) {
          ctx.save();
          ctx.fillStyle = zLit ? 'rgba(255, 224, 90, 0.30)' : 'rgba(255, 224, 90, 0.16)';
          ctx.fillRect(px + 1, py + 1, 30 * sc, 33 * sc);
          ctx.strokeStyle = '#ffe066';
          ctx.lineWidth = zLit ? 2 : 1;
          ctx.strokeRect(px + 0.5, py + 0.5, 31 * sc, 34 * sc);
          ctx.restore();
        }
        if (xLit || xHover) {
          ctx.save();
          ctx.fillStyle = xLit ? 'rgba(110, 235, 255, 0.30)' : 'rgba(110, 235, 255, 0.16)';
          ctx.fillRect(px + 32 * sc + 1, py + 1, 30 * sc, 33 * sc);
          ctx.strokeStyle = '#7ef9ff';
          ctx.lineWidth = xLit ? 2 : 1;
          ctx.strokeRect(px + 32 * sc + 0.5, py + 0.5, 31 * sc, 34 * sc);
          ctx.restore();
        }

        // Clean stacked Z / X ability labels right-aligned under the bottom-right frame
        const labelOffset1 = sc > 1 ? Math.round(35 * sc) + 10 : 46;
        const labelOffset2 = sc > 1 ? Math.round(35 * sc) + 21 : 57;
        this.drawShadowText(`Z: ${info.zDesc}`, px + 64 * sc, py + labelOffset1, (zLit || zHover) ? '#ffe066' : '#c6d2ea', 'right', (zLit || zHover) ? 'bold 9px Georgia, serif' : '9px Georgia, serif');
        this.drawShadowText(`X: ${info.xDesc}`, px + 64 * sc, py + labelOffset2, (xLit || xHover) ? '#7ef9ff' : '#c6d2ea', 'right', (xLit || xHover) ? 'bold 9px Georgia, serif' : '9px Georgia, serif');
      }
    }

    getSkillFrameLayout() {
      if (this.isTouchDevice) {
        return { px: 594, py: 314, w: 112, h: 61.25, scale: 1.75 };
      }
      return { px: 644, py: 342, w: 64, h: 35, scale: 1 };
    }

    getSkillAtClientPos(clientX, clientY) {
      if (!this.showHud || this.currentRoomName === 'MMRoom') return null;
      if (this.selected < 0 || this.selected >= HERO_ROSTER.length) return null;
      const { x: cx, y: cy } = this.clientToCanvas(clientX, clientY);
      this.hoverPos = { x: cx, y: cy };
      const sk = this.getSkillFrameLayout();
      if (cy >= sk.py && cy <= sk.py + sk.h) {
        if (cx >= sk.px && cx < sk.px + sk.w / 2) return 'KeyZ';
        if (cx >= sk.px + sk.w / 2 && cx <= sk.px + sk.w) return 'KeyX';
      }
      return null;
    }

    getHoverTarget() {
      if (!this.hoverPos || this.currentRoomName === 'MMRoom') return null;
      const cx = this.hoverPos.x;
      const cy = this.hoverPos.y;
      if (cx < 0 || cx > this.logicalW || cy < 0 || cy > this.logicalH) return null;

      // 1. Check top-right corner Menu hamburger icon & bottom-right Z/X skill boxes
      if (this.showHud) {
        if (cx >= 690 && cx <= 712 && cy >= 8 && cy <= 26) {
          return { kind: 'menu' };
        }
        if (this.selected >= 0 && this.selected < HERO_ROSTER.length) {
          const sk = this.getSkillFrameLayout();
          if (cy >= sk.py && cy <= sk.py + sk.h) {
            const info = HERO_ROSTER[this.selected];
            if (cx >= sk.px && cx < sk.px + sk.w / 2) {
              return { kind: 'skill', skill: 'Z', label: `Z: ${info.zDesc}`, screenX: sk.px + sk.w * 0.25, screenY: sk.py };
            }
            if (cx >= sk.px + sk.w / 2 && cx <= sk.px + sk.w) {
              return { kind: 'skill', skill: 'X', label: `X: ${info.xDesc}`, screenX: sk.px + sk.w * 0.75, screenY: sk.py };
            }
          }
        }
        for (const hs of this.hudHotspots) {
          if (cx >= hs.x && cx <= hs.x + hs.w && cy >= hs.y && cy <= hs.y + hs.h) {
            const info = HERO_ROSTER[hs.slot];
            if (info) {
              return {
                kind: 'portrait',
                slot: hs.slot,
                name: info.name,
                lvl: this.stats[info.lvlKey] ?? 1,
                hp: Math.max(0, this.stats[info.hpKey] ?? 0),
                hpMax: Math.max(1, this.stats[info.hpMaxKey] ?? 1),
                eng: info.engKey ? (this.stats[info.engKey] ?? 0) : null,
                engMax: info.engMaxKey ? (this.stats[info.engMaxKey] ?? 0) : null,
                xp: this.stats[info.xpKey] ?? 0,
                xpMax: Math.max(1, this.stats[info.xpMaxKey] ?? 1),
                screenX: hs.x + hs.w / 2,
                screenY: hs.y,
                bottomY: hs.y + hs.h,
                isHero: true
              };
            }
          }
        }
      }

      // 2. Inspect heroes & enemies in world space
      const wx = cx + this.viewX;
      const wy = cy + this.viewY;
      const pad = 5;
      let bestDist = Infinity;
      let target = null;

      const consider = (ent, name, hp, hpMax, isHero, isDead, isBoss) => {
        const box = Col.getEntityAABB(ent);
        if (wx >= box.left - pad && wx <= box.right + pad && wy >= box.top - pad && wy <= box.bottom + pad) {
          const midX = (box.left + box.right) / 2;
          const midY = (box.top + box.bottom) / 2;
          const score = Math.hypot(wx - midX, wy - midY) + (isDead ? 1000 : 0);
          if (score < bestDist) {
            bestDist = score;
            target = {
              kind: 'world',
              ent,
              box,
              name,
              hp: Math.max(0, Math.round(hp)),
              hpMax: Math.max(1, Math.round(hpMax)),
              screenX: midX - this.viewX,
              screenY: box.top - this.viewY,
              bottomY: box.bottom - this.viewY,
              isHero,
              isBoss: !!isBoss
            };
          }
        }
      };

      for (const e of this.enemies) {
        if (e.dead) continue;
        consider(e, e.displayName || 'Enemy', e.hp, e.maxHp, false, e.dead, e instanceof Enemies.EnemyOverlord);
      }
      for (const h of this.heroes) {
        const info = HERO_ROSTER[h.slotIndex];
        if (!info) continue;
        consider(h, info.name, this.stats[info.hpKey] ?? 0, this.stats[info.hpMaxKey] ?? 1, true, h.dead, false);
        if (target && target.ent === h) {
          target.lvl = this.stats[info.lvlKey] ?? 1;
          target.eng = info.engKey ? (this.stats[info.engKey] ?? 0) : null;
          target.engMax = info.engMaxKey ? (this.stats[info.engMaxKey] ?? 0) : null;
          target.xp = this.stats[info.xpKey] ?? 0;
          target.xpMax = Math.max(1, this.stats[info.xpMaxKey] ?? 1);
        }
      }
      if (!target) {
        for (const item of this.items) {
          if (item.destroyed || !(item instanceof Ent.Orb)) continue;
          const box = Col.getEntityAABB(item);
          if (wx >= box.left - 6 && wx <= box.right + 6 && wy >= box.top - 6 && wy <= box.bottom + 6) {
            const isLegend = item instanceof Ent.LegendaryItem;
            target = {
              kind: 'item',
              label: isLegend ? 'Legendary Relic' : 'Hero Orb',
              desc: isLegend ? 'Activates Cheats!' : 'Unlocks Next Hero',
              color: isLegend ? '#ffe066' : '#7ef9ff',
              screenX: (box.left + box.right) / 2 - this.viewX,
              screenY: box.top - this.viewY
            };
            break;
          }
        }
      }
      return target;
    }

    renderHoverHUD(ctx, target) {
      if (!target || target.kind === 'menu') return;
      if (target.kind === 'item') {
        const cardW = Math.max(112, Math.round(Math.max(target.label.length, target.desc.length) * 5.6 + 16));
        const cardH = 30;
        const boxX = Math.round(Math.max(4, Math.min(this.logicalW - cardW - 4, target.screenX - cardW / 2)));
        const boxY = Math.round(Math.max(4, target.screenY - cardH - 5));
        ctx.save();
        ctx.fillStyle = 'rgba(10, 14, 26, 0.92)';
        ctx.fillRect(boxX, boxY, cardW, cardH);
        ctx.strokeStyle = target.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(boxX + 0.5, boxY + 0.5, cardW - 1, cardH - 1);
        this.drawShadowText(target.label, boxX + cardW / 2, boxY + 11, target.color, 'center', 'bold 9px Georgia, serif');
        this.drawShadowText(target.desc, boxX + cardW / 2, boxY + 23, '#e2e8f0', 'center', '8px Georgia, serif');
        ctx.restore();
        return;
      }
      if (target.kind === 'skill') {
        const cardW = Math.max(88, Math.round(target.label.length * 5.6 + 16));
        const cardH = 18;
        const boxX = Math.round(Math.max(4, Math.min(this.logicalW - cardW - 4, target.screenX - cardW / 2)));
        const boxY = Math.round(target.screenY - cardH - 5);
        ctx.save();
        ctx.fillStyle = 'rgba(10, 14, 26, 0.92)';
        ctx.fillRect(boxX, boxY, cardW, cardH);
        ctx.strokeStyle = target.skill === 'Z' ? '#ffe066' : '#7ef9ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(boxX + 0.5, boxY + 0.5, cardW - 1, cardH - 1);
        this.drawShadowText(target.label, boxX + cardW / 2, boxY + 12, target.skill === 'Z' ? '#ffe066' : '#7ef9ff', 'center', 'bold 9px Georgia, serif');
        ctx.restore();
        return;
      }

      // Overhead HUD card centered above target, clamped cleanly inside viewport
      const hasMana = target.isHero && target.engMax > 0;
      const hasXp = target.isHero && target.xpMax > 0;
      const title = target.isHero ? `${target.name} Lv.${target.lvl || 1}` : target.name;
      const cardW = Math.max(106, Math.min(156, title.length * 6.5 + 24));
      const cardH = 34 + (hasMana ? 12 : 0) + (hasXp ? 12 : 0);
      const boxX = Math.round(Math.max(4, Math.min(this.logicalW - cardW - 4, target.screenX - cardW / 2)));
      let boxY = Math.round(target.screenY - cardH - 6);
      if (boxY < 4) boxY = Math.round(Math.min(this.logicalH - cardH - 4, target.bottomY + 6));

      ctx.save();
      ctx.fillStyle = 'rgba(10, 14, 26, 0.90)';
      ctx.fillRect(boxX, boxY, cardW, cardH);
      ctx.strokeStyle = target.isHero ? '#58c4ff' : '#ff6b57';
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX + 0.5, boxY + 0.5, cardW - 1, cardH - 1);

      // Name header
      this.drawShadowText(title, boxX + cardW / 2, boxY + 11, target.isHero ? '#9be0ff' : '#ffd2c8', 'center', 'bold 9px Georgia, serif');

      // HP Bar inside card
      const barX = boxX + 8;
      let curY = boxY + 15;
      const barW = cardW - 16;
      const barH = 5;
      const ratio = Math.max(0, Math.min(1, target.hp / target.hpMax));
      ctx.fillStyle = '#080a10';
      ctx.fillRect(barX - 1, curY - 1, barW + 2, barH + 2);
      ctx.fillStyle = '#2a1a1e';
      ctx.fillRect(barX, curY, barW, barH);
      if (ratio > 0) {
        ctx.fillStyle = ratio > 0.55 ? '#3be369' : ratio > 0.28 ? '#f5b82e' : '#f04438';
        ctx.fillRect(barX, curY, Math.max(1, Math.round(barW * ratio)), barH);
      }
      this.drawShadowText(`HP: ${target.hp}/${target.hpMax}`, boxX + cardW / 2, curY + 13, '#ffffff', 'center', 'bold 8px monospace');
      curY += 16;

      if (hasMana) {
        const mr = Math.max(0, Math.min(1, target.eng / target.engMax));
        ctx.fillStyle = '#080a10';
        ctx.fillRect(barX - 1, curY - 1, barW + 2, 4);
        ctx.fillStyle = '#141a2e';
        ctx.fillRect(barX, curY, barW, 3);
        if (mr > 0) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(barX, curY, Math.max(1, Math.round(barW * mr)), 3);
        }
        this.drawShadowText(`MP: ${target.eng}/${target.engMax}`, boxX + cardW / 2, curY + 10, '#bae6fd', 'center', '8px monospace');
        curY += 12;
      }
      if (hasXp) {
        const xr = Math.max(0, Math.min(1, target.xp / target.xpMax));
        ctx.fillStyle = '#080a10';
        ctx.fillRect(barX - 1, curY - 1, barW + 2, 4);
        ctx.fillStyle = '#242014';
        ctx.fillRect(barX, curY, barW, 3);
        if (xr > 0) {
          ctx.fillStyle = '#facc15';
          ctx.fillRect(barX, curY, Math.max(1, Math.round(barW * xr)), 3);
        }
        this.drawShadowText(`XP: ${target.xp}/${target.xpMax}`, boxX + cardW / 2, curY + 10, '#fef08a', 'center', '8px monospace');
      }
      ctx.restore();
    }

    clientToCanvas(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const cw = this.logicalW;
      const ch = this.logicalH;
      const scale = Math.min(rect.width / cw, rect.height / ch);
      const dispW = cw * scale;
      const dispH = ch * scale;
      const offX = rect.left + (rect.width - dispW) / 2;
      const offY = rect.top + (rect.height - dispH) / 2;
      return {
        x: ((clientX - offX) / dispW) * cw,
        y: ((clientY - offY) / dispH) * ch
      };
    }

    isHudPoint(cx, cy) {
      if (this.restartBtnRect) {
        const rb = this.restartBtnRect;
        if (cx >= rb.x && cx <= rb.x + rb.w && cy >= rb.y && cy <= rb.y + rb.h) return true;
      }
      if (this.nextLevelBtnRect) {
        const nb = this.nextLevelBtnRect;
        if (cx >= nb.x && cx <= nb.x + nb.w && cy >= nb.y && cy <= nb.y + nb.h) return true;
      }
      if (!this.showHud) return false;
      if (cx >= 690 && cx <= 712 && cy >= 8 && cy <= 26) return true;
      if (this.selected >= 0) {
        const sk = this.getSkillFrameLayout();
        if (cx >= sk.px && cx <= sk.px + sk.w && cy >= sk.py && cy <= sk.py + sk.h) return true;
      }
      for (const hs of this.hudHotspots) {
        if (cx >= hs.x && cx <= hs.x + hs.w && cy >= hs.y && cy <= hs.y + hs.h) return true;
      }
      return false;
    }

    handleCanvasClick(clientX, clientY) {
      window.SWAudio.unlock();
      if (this.currentRoomName === 'MMRoom') {
        return;
      }
      const { x: cx, y: cy } = this.clientToCanvas(clientX, clientY);
      this.hoverPos = { x: cx, y: cy };
      if (this.restartBtnRect) {
        const rb = this.restartBtnRect;
        if (cx >= rb.x && cx <= rb.x + rb.w && cy >= rb.y && cy <= rb.y + rb.h) {
          this.restartGame();
          return;
        }
      }
      if (this.nextLevelBtnRect) {
        const nb = this.nextLevelBtnRect;
        if (cx >= nb.x && cx <= nb.x + nb.w && cy >= nb.y && cy <= nb.y + nb.h) {
          this.advanceLevel();
          return;
        }
      }
      if (this.showHud && cx >= 690 && cx <= 712 && cy >= 8 && cy <= 26) {
        if (this.onOpenMenu) this.onOpenMenu();
        return;
      }
      for (const hs of this.hudHotspots) {
        if (cx >= hs.x && cx <= hs.x + hs.w && cy >= hs.y && cy <= hs.y + hs.h) {
          this.selectHero(hs.slot);
          return;
        }
      }
      if (this.isTouchDevice) {
        const wx = cx + this.viewX;
        const wy = cy + this.viewY;
        const pad = 8;
        for (const h of this.heroes) {
          if (h.dead) continue;
          const hw = h.key === 'ogre' ? 64 : 32;
          const hh = h.key === 'ogre' ? 64 : 32;
          if (wx >= h.x - pad && wx <= h.x + hw + pad && wy >= h.y - pad && wy <= h.y + hh + pad) {
            this.selectHero(h.slotIndex);
            return;
          }
        }
      }
    }

    saveProgress() {
      try {
        const data = {
          room: this.currentRoomName === 'MMRoom' ? 'TestRoom' : this.currentRoomName,
          characters: this.characters,
          wingame: this.wingame,
          cheatAbilities: this.cheatAbilities,
          wizardBlue: this.wizardBlue,
          shakeOption: this.shakeOption,
          musicEnabled: window.SWAudio.musicEnabled,
          sfxEnabled: window.SWAudio.sfxEnabled,
          musicVolume: window.SWAudio.musicVolume,
          sfxVolume: window.SWAudio.sfxVolume
        };
        localStorage.setItem('sw_save_v1', JSON.stringify(data));
      } catch (_) {}
    }

    loadSavedSettings() {
      try {
        const raw = localStorage.getItem('sw_save_v1');
        if (!raw) return null;
        const d = JSON.parse(raw);
        if (typeof d.shakeOption === 'boolean') this.shakeOption = d.shakeOption;
        if (typeof d.musicEnabled === 'boolean') window.SWAudio.setMusicEnabled(d.musicEnabled);
        if (typeof d.sfxEnabled === 'boolean') window.SWAudio.setSfxEnabled(d.sfxEnabled);
        if (typeof d.musicVolume === 'number') window.SWAudio.setMusicVolume(d.musicVolume);
        if (typeof d.sfxVolume === 'number') window.SWAudio.setSfxVolume(d.sfxVolume);
        return d;
      } catch (_) {
        return null;
      }
    }

    resetSaveAndRestart() {
      try { localStorage.removeItem('sw_save_v1'); } catch (_) {}
      this.hitStop = 0;
      this.levelUpBanner = null;
      this.accum = 0;
      this.lastTime = performance.now();
      this.restartGame();
    }

    notifyUI() {
      if (this.onUIUpdate) this.onUIUpdate(this);
    }
  }

  window.SWGame = SWGame;
  window.SW_HERO_ROSTER = HERO_ROSTER;
  window.SW_LEVEL_ORDER = LEVEL_ORDER;
  window.SW_LEVEL_NAMES = LEVEL_NAMES;
})();
