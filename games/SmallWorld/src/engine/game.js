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

  const MAX_ACTIVE_HEROES = 6; // Defender, Priest, Leader are secret/locked characters
  const HERO_ROSTER = [
    { key: 'swordsman', name: 'Swordsman', spawner: 'oMCSwordsman', cls: Heroes.Swordsman, icon: 'sHSwordsman', hpKey: 'swordsmanHp', hpMaxKey: 'swordsmanHpMax', lvlKey: 'swordsmanLvl', xpKey: 'swordsmanXp', xpMaxKey: 'swordsmanXpMax', engKey: 'swordsmanEnergy', engMaxKey: 'swordsmanEnergyMax', zDesc: 'Attack', xDesc: 'Dash / Thrust' },
    { key: 'archer', name: 'Archer', spawner: 'oMCArcher', cls: Heroes.Archer, icon: 'sHArcher', hpKey: 'archerHp', hpMaxKey: 'archerHpMax', lvlKey: 'archerLvl', xpKey: 'archerXp', xpMaxKey: 'archerXpMax', zDesc: 'Hold: Charge Shot', xDesc: 'Cycle Arrow' },
    { key: 'woodsman', name: 'Woodsman', spawner: 'oMCCarpenter', cls: Heroes.Woodsman, icon: 'sHCarpenter', hpKey: 'woodsmanHp', hpMaxKey: 'woodsmanHpMax', lvlKey: 'woodsmanLvl', xpKey: 'woodsmanXp', xpMaxKey: 'woodsmanXpMax', engKey: 'woodsmanEnergy', engMaxKey: 'woodsmanEnergyMax', zDesc: 'Axe Cleave', xDesc: 'Crate / Up+X Hook' },
    { key: 'ogre', name: 'Ogre', spawner: 'oMCOgre', cls: Heroes.Ogre, icon: 'sHOgre', hpKey: 'ogreHp', hpMaxKey: 'ogreHpMax', lvlKey: 'ogreLvl', xpKey: 'ogreXp', xpMaxKey: 'ogreXpMax', zDesc: 'Heavy Punch', xDesc: 'Ground Slam' },
    { key: 'wizard', name: 'Wizard', spawner: 'oMCWizard', cls: Heroes.Wizard, icon: 'sHWizard', hpKey: 'wizardHp', hpMaxKey: 'wizardHpMax', lvlKey: 'wizardLvl', xpKey: 'wizardXp', xpMaxKey: 'wizardXpMax', engKey: 'wizardEnergy', engMaxKey: 'wizardEnergyMax', zDesc: 'Cast Fireball', xDesc: 'Fire Cage' },
    { key: 'demolitioner', name: 'Alchemist', spawner: 'oMCDemolitioner', cls: Heroes.Demolitioner, icon: 'sHDemolitioner', hpKey: 'demolitionerHp', hpMaxKey: 'demolitionerHpMax', lvlKey: 'demolitionerLvl', xpKey: 'demolitionerXp', xpMaxKey: 'demolitionerXpMax', zDesc: 'Throw Bomb', xDesc: 'Drop / Boom Keg' },
    { key: 'defender', name: 'Defender', spawner: 'oMCDefender', cls: Heroes.Defender, icon: 'sHDefender', hpKey: 'defenderHp', hpMaxKey: 'defenderHpMax', lvlKey: 'defenderLvl', xpKey: 'defenderXp', xpMaxKey: 'defenderXpMax', zDesc: 'Forward Shield', xDesc: 'Overhead Shield' },
    { key: 'priest', name: 'Priest', spawner: 'oMCPriest', cls: Heroes.Priest, icon: 'sHPriest', hpKey: 'priestHp', hpMaxKey: 'priestHpMax', lvlKey: 'priestLvl', xpKey: 'priestXp', xpMaxKey: 'priestXpMax', engKey: 'priestEnergy', engMaxKey: 'priestEnergyMax', zDesc: 'Party Heal', xDesc: 'Party Heal' },
    { key: 'leader', name: 'Leader', spawner: 'oMCLeader', cls: Heroes.Leader, icon: 'sHLeader', hpKey: 'leaderHp', hpMaxKey: 'leaderHpMax', lvlKey: 'leaderLvl', xpKey: 'leaderXp', xpMaxKey: 'leaderXpMax', engKey: 'leaderEnergy', engMaxKey: 'leaderEnergyMax', zDesc: 'Royal Slash', xDesc: 'Rally Cry' }
  ];

  class InputManager {
    constructor() {
      this.down = new Set();
      this.pressed = new Set();
      this.anyKeyPressed = false;
      this.primarySource = 'keyboard';
      this.mousePrimary = false;
      this.physicalPrimary = new Set();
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
      if (code === 'KeyZ' || code === 'KeyJ') {
        this.physicalPrimary.add(code);
        if (!e.repeat) this.primarySource = 'keyboard';
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
        e.preventDefault();
      }
      if (!this.down.has(code)) {
        this.pressed.add(code);
        const aliased = this.aliases[code];
        // Avoid aliasing KeyK to KeyX when Ctrl+Shift+K cheat kill is held
        if (aliased && !(code === 'KeyK' && e.shiftKey)) {
          this.pressed.add(aliased);
        }
        this.anyKeyPressed = true;
      }
      this.down.add(code);
      const aliased = this.aliases[code];
      if (aliased && !(code === 'KeyK' && e.shiftKey)) {
        this.down.add(aliased);
      }
    }

    onKeyUp(e) {
      const code = e.code;
      this.physicalPrimary.delete(code);
      this.down.delete(code);
      const aliased = this.aliases[code];
      if (aliased) this.down.delete(aliased);
      if (this.mousePrimary || this.physicalPrimary.size) this.down.add('KeyZ');
      if (this.mousePrimary && !this.physicalPrimary.size) this.primarySource = 'mouse';
    }

    setMousePrimary(active) {
      this.mousePrimary = active;
      if (active) {
        this.primarySource = 'mouse';
        this.pressed.add('KeyZ');
        this.down.add('KeyZ');
      } else if (!this.physicalPrimary.size) this.down.delete('KeyZ');
      else this.primarySource = 'keyboard';
    }

    isDown(code) { return this.down.has(code); }
    isPressed(code) { return this.pressed.has(code); }
    clearFrame() {
      this.pressed.clear();
      this.anyKeyPressed = false;
    }
    clearAll() {
      this.physicalPrimary.clear();
      this.mousePrimary = false;
      this.primarySource = 'keyboard';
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
      this.introTimer = 0;
      this.input = new InputManager();
      this.nullInput = window.SWMultiplayer ? window.SWMultiplayer.NULL_INPUT : this.input;
      this.mp = window.SWMultiplayer ? new window.SWMultiplayer.MultiplayerManager(this) : null;
      this.net = window.SWNetwork ? new window.SWNetwork(this) : null;
      this.netProjectiles = [];
      this.netKegs = [];
      this.netItems = [];
      this.netFloatingTexts = [];
      this.netHurtFlashes = new Set();
      this.netWoodBoxes = [];
      this.savedCharacters = 1;
      this.onMenuState = null;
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
      this.worldFeatures = null;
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
        if (this.paused || this.currentRoomName === 'MMRoom' || (this.mp && this.mp.setupOpen)) return;
        const pos = this.clientToCanvas(e.clientX, e.clientY);
        this.hoverPos = pos;
        if (e.button === 0 && this.worldFeatures?.handlePointer(this, pos.x + this.viewX, pos.y + this.viewY)) return;

        const isMP = this.mp && this.mp.isMultiplayer();
        if (!isMP && this.selected === -1 && this.cameraObj) {
          this.panDragging = true;
          this.panLast = pos;
          return;
        }
        // Ignore clicks on HUD buttons/portraits
        if (this.isHudPoint(pos.x, pos.y)) return;

        // In multiplayer, only the designated mouse owner uses mouse click/aim
        const mousePlayer = isMP ? this.mp.getMousePlayer() : null;
        if (isMP && !mousePlayer) return;

        // Left-clicking directly on any living hero's sprite box selects/claims it (never steals!)
        if (e.button === 0) {
          const wxClick = pos.x + this.viewX;
          const wyClick = pos.y + this.viewY;
          for (const h of this.heroes) {
            if (h.dead) continue;
            const box = Col.getEntityAABB(h);
            if (wxClick >= box.left && wxClick <= box.right && wyClick >= box.top && wyClick <= box.bottom) {
              if (isMP) {
                if (this.net && this.net.isGuest() && mousePlayer.claimedSlotIndex === null && h.ownerId && h.ownerId !== mousePlayer.id) {
                  this.spectateTargetPlayerId = h.ownerId;
                } else if (this.net && this.net.isGuest()) {
                  this.net.sendClaimRequest(h.slotIndex);
                } else {
                  this.mp.requestClaim(mousePlayer.id, h.slotIndex);
                }
              } else if (h.slotIndex !== this.selected) {
                this.selectHero(h.slotIndex);
              }
              return;
            }
          }
        }

        // Face owned/selected hero toward mouse click X before triggering Z / X
        const targetSlot = isMP ? mousePlayer.claimedSlotIndex : this.selected;
        const selHero = (targetSlot !== null && targetSlot >= 0)
          ? this.heroes.find((h) => h.slotIndex === targetSlot && !h.dead)
          : null;
        if (selHero && (e.button === 0 || e.button === 2)) {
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

        if (isMP) {
          mousePlayer.input.hoverPos = pos;
          mousePlayer.input.mouseWorld = { x: pos.x + this.viewX, y: pos.y + this.viewY };
          if (e.button === 0) {
            mousePlayer.input.mouseZDown = true;
            mousePlayer.input.mouseWorld = { x: pos.x + this.viewX, y: pos.y + this.viewY };
            mousePlayer.input.pressed.add('KeyZ');
            mousePlayer.input.down.add('KeyZ');
          } else if (e.button === 2) {
            mousePlayer.input.mouseXDown = true;
            mousePlayer.input.pressed.add('KeyX');
            mousePlayer.input.down.add('KeyX');
          }
        } else {
          if (e.button === 0) {
            this.mouseZDown = true;
            this.lastMouseWorld = { x: pos.x + this.viewX, y: pos.y + this.viewY };
            this.input.setMousePrimary(true);
          } else if (e.button === 2) {
            this.mouseXDown = true;
            this.input.pressed.add('KeyX');
            this.input.down.add('KeyX');
          }
        }
      });
      this.canvas.addEventListener('pointermove', (e) => {
        const pos = this.clientToCanvas(e.clientX, e.clientY);
        this.hoverPos = pos;
        if (this.mouseZDown) this.lastMouseWorld = { x: pos.x + this.viewX, y: pos.y + this.viewY };
        if (this.mp && this.mp.isMultiplayer()) {
          const mp = this.mp.getMousePlayer();
          if (mp) {
            mp.input.hoverPos = pos;
            mp.input.mouseWorld = { x: pos.x + this.viewX, y: pos.y + this.viewY };
          }
        }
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
        if (this.mp && this.mp.isMultiplayer()) {
          for (const p of this.mp.players) {
            if (e && e.button === 0 && p.input.mouseZDown) {
              p.input.mouseZDown = false;
              p.input.down.delete('KeyZ');
            } else if (e && e.button === 2 && p.input.mouseXDown) {
              p.input.mouseXDown = false;
              p.input.down.delete('KeyX');
            } else if (!e) {
              if (p.input.mouseZDown) { p.input.mouseZDown = false; p.input.down.delete('KeyZ'); }
              if (p.input.mouseXDown) { p.input.mouseXDown = false; p.input.down.delete('KeyX'); }
            }
          }
        }
        if (e && e.button === 0 && this.mouseZDown) {
          this.mouseZDown = false;
          this.input.setMousePrimary(false);
        } else if (e && e.button === 2 && this.mouseXDown) {
          this.mouseXDown = false;
          this.input.down.delete('KeyX');
        } else if (!e) {
          if (this.mouseZDown) { this.mouseZDown = false; this.input.setMousePrimary(false); }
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
      this.cameraZoom = 1;
      this.prevCameraZoom = 1;
      this.minCameraZoom = 0.55;
      this.cameraObj = null;
      this.spectateTargetPlayerId = null;
      this.shakeTimer = 0;
      this.shakeMag = 0;

      // Global persistent stats
      this.resetGlobalState();

      // Fixed 30 FPS logic + 60+ FPS interpolated rendering, 3x crisp scaling
      this.logicalW = 480;
      this.logicalH = 272;
      this.renderScale = 1920 / 720;
      this.renderAlpha = 1;
      this.prevViewX = 0;
      this.prevViewY = 0;
      this.stepMs = 1000 / 30;
      this.accum = 0;
      this.lastTime = 0;
      this.rafId = null;
      this.hudHotspots = [];
      this.onUIUpdate = null;
      if (this.mp) this.mp.initSinglePlayer();
    }

    // Input routing helpers consumed by HeroBase.resolveControl() and Archer.draw()
    getHeroInput(hero) {
      if (this.mp) return this.mp.getHeroInput(hero);
      return (this.selected === hero.slotIndex && !hero.dead) ? this.input : null;
    }

    isHeroControlled(hero) {
      if (this.mp) return this.mp.isHeroControlled(hero);
      return this.selected === hero.slotIndex && !hero.dead;
    }

    isLocal2P() {
      return !!(this.mp && this.mp.mode === 'local');
    }

    isMultiplayer() {
      return !!(this.mp && this.mp.isMultiplayer());
    }

    startSinglePlayer(roomName) {
      if (this.mp) this.mp.initSinglePlayer();
      this.characters = Math.max(1, Math.min(6, this.savedCharacters || 1));
      this.paused = false;
      this.gotoRoom(roomName || this.savedStartRoom || 'TestRoom');
      this.notifyUI();
    }

    startLocalGame(roomName) {
      if (!this.mp) return false;
      if (!this.mp.startLocalGame()) return false;
      // Use the host-selected local hero count without overwriting the single-player save
      this.characters = Math.max(1, Math.min(6, this.mp.localHeroCount || 6));
      this.paused = false;
      this.healAllStatsOnly();
      this.gotoRoom(roomName || 'TestRoom');
      this.notifyUI();
      return true;
    }

    returnToMainMenu() {
      if (this.net && this.net.isActive()) this.net.shutdown(true);
      if (this.mp) this.mp.initSinglePlayer();
      this.characters = Math.max(1, Math.min(6, this.savedCharacters || 1));
      this.paused = false;
      this.gotoRoom('MMRoom');
      this.notifyUI();
    }

    resetGlobalState() {
      this.selected = 0;
      this.pselected = 0;
      this.characters = 1; // Starts with Swordsman, unlocks up to 7
      this.wingame = false;
      this.gameWonBannerShown = false;
      this.cheatAbilities = false;
      this.wizardBlue = 0;
      this.gold = 0;
      this.equipment = { oil: false, torch: false, fireArrows: false, poisonArrows: false, steelArrows: false, steelSword: false, blueRobes: false };
      this.canOfOil = false;
      this.poisonDip = false;
      this.arrowType = 0; // 0 = Normal, 1 = Fire, 2 = Poison
      this.highestUnlockedStage = 0;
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
        swordsmanEnergy: 120, swordsmanEnergyMax: 120, swordsmanEnergyDelay: 0,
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
      const sheetNames = new Set();
      for (const name of Object.keys(sprMeta)) {
        sheetNames.add(sprMeta[name].sheet || name);
      }
      const total = sheetNames.size + Object.keys(bgMeta).length;
      let done = 0;

      const loadImg = (src) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

      const jobs = [];
      const sheets = {};
      for (const sName of sheetNames) {
        jobs.push(loadImg('assets/sprites/' + sName + '.png').then((img) => {
          sheets[sName] = img;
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
      // Upgraded main menu splash screen art
      this.menuArt = {};
      const menuFiles = [
        ['bg', 'assets/backgrounds/MainMenu BG.jpeg'],
        ['title', 'assets/sprites/Title.png'],
        ['chars', 'assets/sprites/Characters Splash Screen.png'],
        ['sora', 'assets/sprites/Sora Ngin.png']
      ];
      for (const [key, file] of menuFiles) {
        jobs.push(loadImg(file).then((img) => {
          if (img) this.menuArt[key] = img;
        }));
      }
      await Promise.all(jobs);
      for (const name of Object.keys(sprMeta)) {
        this.sprites[name] = sheets[sprMeta[name].sheet || name] || null;
      }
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
          // Always poll gamepads while remapping or in Local Setup (even if paused)
          if (this.mp && (this.mp.remapCapture || this.mp.setupOpen)) {
            this.mp.pollDevices(this.onOpenMenu);
          }
          if (!this.paused) {
            this.accum += dt;
            let steps = 0;
            while (this.accum >= this.stepMs && steps < 4) {
              if (this.mp && this.mp.isMultiplayer()) {
                this.mp.pollDevices(this.onOpenMenu);
              } else {
                this.input.pollGamepad(this.onOpenMenu);
              }
              if (this.hitStop > 0) {
                this.hitStop -= 1;
                if (this.shakeTimer > 0) this.shakeTimer -= 1;
              } else {
                this.capturePrevPositions();
                this.step();
                this.input.clearFrame();
                if (this.mp) this.mp.clearFrameInputs();
              }
              if (this.mp) this.mp.tickToast();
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
      const keepLocal = this.isMultiplayer();
      const prevChars = this.characters;
      this.resetGlobalState();
      if (keepLocal) this.characters = prevChars;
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
      this.worldFeatures = null;
      this.solidGrid = null;
      this.rallyTimer = 0;
      this.zUseTimer = 0;
      this.xUseTimer = 0;
      this.hoverPos = null;
      this.panDragging = false;
      this.panLast = null;
      this.mouseZDown = false;
      this.mouseXDown = false;
      this.archerTarget = null;
      this.blockMask = null;
      this.defenderRef = null;
      this.cameraObj = null;
      this.killsInRoom = 0;
      this.charPointerTimer = 0;

      // Resize canvas to room view size * renderScale (480x272 for MMRoom, 600x400 for gameplay rooms)
      if (roomName === 'MMRoom') {
        this.logicalW = 480;
        this.logicalH = 270;
        this.renderScale = 4;
        this.canvas.width = 1920;
        this.canvas.height = 1080;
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
        if (this.onMenuState) this.onMenuState(false);
        this.notifyUI();
        return;
      }

      if (this.onMenuState) this.onMenuState(false);
      this.mmState = null;
      this.logicalW = 480;
      this.logicalH = 270;
      this.renderScale = 4;
      this.canvas.width = 1920;
      this.canvas.height = 1080;
      this.stageBannerTimer = 75;
      const lvlIdx = LEVEL_ORDER.indexOf(roomName);
      if (!this.isMultiplayer() && lvlIdx >= 0) {
        this.highestUnlockedStage = Math.max(this.highestUnlockedStage || 0, lvlIdx);
      }
      if (!this.isMultiplayer()) this.saveProgress();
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
      const footmanTotal = rData.insts.filter(ins => ins.obj === 'oESwordsman').length;
      let footmanCount = 0;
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
          footmanCount++;
          const lateGame = LEVEL_ORDER.indexOf(roomName) >= 4;
          this.enemies.push((lateGame && footmanCount === Math.min(5, footmanTotal))
            ? new Enemies.EnemyHealer(ins.x, ins.y)
            : new Enemies.EnemySwordsman(ins.x, ins.y));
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

      if (window.SWWorldFeatures) {
        this.worldFeatures = new window.SWWorldFeatures(this);
      }
      Col.buildSpatialGrid(this);

      this.spawnUnlockedHeroes();
      if (this.mp) {
        this.mp.onRoomEntered(true);
      }
      // Select first living unlocked hero (single player)
      if (!this.isMultiplayer() && (this.selected < 0 || !this.heroes[this.selected] || this.heroes[this.selected].dead)) {
        this.selected = 0;
        this.pselected = 0;
        if (this.mp) this.mp.syncSinglePlayerOwner();
      }
      const focusHero = this.isMultiplayer()
        ? (this.mp.getClaimedHeroes()[0]?.hero || this.heroes[0])
        : (this.heroes.find((h) => h.slotIndex === this.selected) || this.heroes[0]);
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
        // These decorations are rendered as movable objects by WorldFeatures.
        if (window.SWPropTileKind?.(t)) continue;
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
      if (this.characters < MAX_ACTIVE_HEROES) {
        this.characters += 1;
        this.spawnUnlockedHeroes();
        this.unlockFlashSlot = this.characters - 1;
        this.unlockFlashTimer = 75;
        const unlocked = HERO_ROSTER[this.characters - 1];
        if (unlocked && fxX != null) {
          this.effects.push(new Ent.FloatingText(fxX, fxY - 10, `Unlocked ${unlocked.name}! Press ${this.characters}`, '#7ef9ff', 75));
        }
        this.notifyUI();
        if (!this.isMultiplayer()) this.saveProgress();
      }
    }

    selectHero(slotIdx) {
      if (this.net && this.net.isGuest()) {
        const me = this.mp && this.mp.getPlayer(this.net.myPlayerId);
        const target = this.heroes.find((h) => h.slotIndex === slotIdx);
        // If spectating and tapping/clicking an already-owned hero portrait, switch camera to watch that player
        if (me && me.claimedSlotIndex === null && target && target.ownerId && target.ownerId !== me.id) {
          this.spectateTargetPlayerId = target.ownerId;
          return;
        }
        this.net.sendClaimRequest(slotIdx);
        return;
      }
      if (this.isMultiplayer()) {
        const mp = this.mp.getMousePlayer();
        if (mp) this.mp.requestClaim(mp.id, slotIdx);
        return;
      }
      if (slotIdx < 0 || slotIdx >= this.characters || slotIdx >= HERO_ROSTER.length) return;
      const target = this.heroes.find((h) => h.slotIndex === slotIdx);
      if (!target || target.dead) return;
      if (this.selected === slotIdx) return;
      this.selected = slotIdx;
      this.pselected = slotIdx;
      this.charPointerTimer = 0;
      if (this.mp) this.mp.syncSinglePlayerOwner();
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
        if ((s[HERO_ROSTER[i].hpKey] ?? 0) <= 0) continue;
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
      this.prevCameraZoom = this.cameraZoom;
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
      const isMP = this.isMultiplayer();

      // Online Guest mode: poll/send local input + claim/cycle requests, interpolate snapshots
      if (this.net && this.net.isGuest()) {
        const me = this.mp.getPlayer(this.net.myPlayerId);
        if (me) {
          me.input.corpseHold = this.input.isDown('KeyV');
          me.input.sceneryAction = this.input.isDown('KeyV');
          me.input.corpseDrop = this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight');
          if (this.input.isPressed('KeyV')) me.input.worldAction = 'talk';
          else if (this.input.isPressed('KeyU')) me.input.worldAction = 'kill';
          else if (this.input.isPressed('KeyI')) me.input.worldAction = 'pay';
          else if (this.input.isPressed('KeyO')) me.input.worldAction = 'leave';
          if (me.claimedSlotIndex === null) {
            // Spectator camera cycling: Left/Right (or A/D) cycles which player the camera follows
            if (me.input.isPressed('ArrowRight')) this.cycleSpectateTarget(1);
            else if (me.input.isPressed('ArrowLeft')) this.cycleSpectateTarget(-1);
          }
          if (me.input.isPressed('KeyZ')) this.zUseTimer = 3;
          else if (this.zUseTimer > 0) this.zUseTimer -= 1;
          if (me.input.isPressed('KeyX')) this.xUseTimer = 3;
          else if (this.xUseTimer > 0) this.xUseTimer -= 1;
          for (const slotIdx of me.input.claimRequests) {
            this.net.sendClaimRequest(slotIdx);
          }
          if (me.input.cycleDir !== 0) {
            this.net.sendCycleRequest(me.input.cycleDir);
          }
          this.net.sendGuestInput(me.input);
        }
        // Smooth interpolation toward latest host snapshot targets
        for (const h of this.heroes) {
          if (h.netTargetX !== undefined) {
            h.x += (h.netTargetX - h.x) * 0.35;
            h.y += (h.netTargetY - h.y) * 0.35;
          }
        }
        this.updateCamera();
        if (this.stageBannerTimer > 0) this.stageBannerTimer -= 1;
        return;
      }

      if (!isMP) {
        // Single-player shortcuts (preserving GM8 shortcuts + intuitive improvements)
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
          if (this.mp) this.mp.syncSinglePlayerOwner();
          this.notifyUI();
        }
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

      const shiftHeld = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
      // Shift+B drops the Blue Robes beside the selected hero, even if already owned.
      if (shiftHeld && inp.isPressed('KeyB')) {
        const hero = this.heroes.find(h => h.slotIndex === this.selected && !h.dead) || this.heroes.find(h => !h.dead);
        if (hero && window.SWWorldPickup) {
          this.items.push(new window.SWWorldPickup(hero.x + 24, hero.y - 8, 'blueRobes'));
          this.effects.push(new Ent.FloatingText(hero.x + 16, hero.y - 18, 'Blue Robes dropped', '#67aaff', 40));
        }
      }
      // Shift+K clears the current map. Ctrl+Shift+K remains supported.
      if (shiftHeld && inp.isPressed('KeyK')) {
        for (const e of this.enemies) {
          if (!e.dead) { e.hp = 0; e.triggerDeath(this); }
        }
      }

      if (this.cheatAbilities) {
        const s = this.stats;
        s.swordsmanEnergy = s.swordsmanEnergyMax;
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
      for (const h of this.heroes) if (h.rallyTicks > 0) h.rallyTicks -= 1;
      if (this.worldFeatures) this.worldFeatures.step(this);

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
      const skillInput = isMP
        ? (this.mp.players[0] ? this.mp.players[0].input : this.nullInput)
        : inp;
      const selHeroStep = isMP
        ? (this.mp.players[0] && this.mp.players[0].claimedSlotIndex !== null
            ? this.heroes.find((h) => h.slotIndex === this.mp.players[0].claimedSlotIndex)
            : null)
        : (this.selected >= 0 ? this.heroes.find((h) => h.slotIndex === this.selected) : null);
      if (selHeroStep && !selHeroStep.dead) {
        if (skillInput.isPressed('KeyZ')) this.zUseTimer = 3;
        else if (this.zUseTimer > 0) this.zUseTimer -= 1;
        if (skillInput.isPressed('KeyX')) this.xUseTimer = 3;
        else if (this.xUseTimer > 0) this.xUseTimer -= 1;
      } else {
        this.zUseTimer = 0;
        this.xUseTimer = 0;
      }
    }

    advanceLevel() {
      // Auto-collect any uncollected orbs in cleared rooms so player doesn't miss unlocks
      for (const it of this.items) {
        if (it instanceof Ent.Orb && it.kind === undefined && !it.destroyed) {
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

      if (s.swordsmanEnergyDelay > 0) {
        s.swordsmanEnergyDelay -= 1;
      } else if (s.swordsmanHp > 0 && s.swordsmanEnergy < s.swordsmanEnergyMax) {
        s.swordsmanEnergy = Math.min(s.swordsmanEnergyMax, s.swordsmanEnergy + 1.5);
      }

      // Energy regeneration (alarm[0] = 40 ticks, paused while hero is dead)
      const needsEnergy = (
        (s.wizardHp > 0 && s.wizardEnergy < s.wizardEnergyMax) ||
        (s.priestHp > 0 && s.priestEnergy < s.priestEnergyMax) ||
        (s.woodsmanHp > 0 && s.woodsmanEnergy < s.woodsmanEnergyMax) ||
        (s.leaderHp > 0 && s.leaderEnergy < s.leaderEnergyMax)
      );
      if (needsEnergy && this.energyAlarm < 0) {
        this.energyAlarm = 40;
      }
      if (this.energyAlarm > 0) {
        this.energyAlarm -= 1;
        if (this.energyAlarm === 0) {
          this.energyAlarm = -1;
          if (s.wizardHp > 0) s.wizardEnergy = Math.min(s.wizardEnergyMax, s.wizardEnergy + 1);
          if (s.priestHp > 0) s.priestEnergy = Math.min(s.priestEnergyMax, s.priestEnergy + 1);
          if (s.woodsmanHp > 0) s.woodsmanEnergy = Math.min(s.woodsmanEnergyMax, s.woodsmanEnergy + 1);
          if (s.leaderHp > 0) s.leaderEnergy = Math.min(s.leaderEnergyMax, s.leaderEnergy + 1);
        }
      }
    }

    cycleSpectateTarget(dir = 1) {
      if (!this.mp) return;
      const targets = this.mp.players.filter((p) => {
        if (!p.connected || p.claimedSlotIndex === null) return false;
        const h = this.heroes.find((x) => x.slotIndex === p.claimedSlotIndex && !x.dead);
        return !!h;
      });
      if (targets.length === 0) {
        this.spectateTargetPlayerId = null;
        return;
      }
      const curIdx = targets.findIndex((p) => p.id === this.spectateTargetPlayerId);
      const nextIdx = curIdx < 0
        ? 0
        : (curIdx + dir + targets.length) % targets.length;
      this.spectateTargetPlayerId = targets[nextIdx].id;
    }

    updateCamera() {
      const inp = this.input;
      const hw = this.logicalW / 2;
      const hh = this.logicalH / 2;

      if (this.isLocal2P()) {
        const claimed = this.mp.getClaimedHeroes().filter((x) => !x.hero.dead);
        let focusX = null, focusY = null;
        let targetZoom = 1;
        if (claimed.length > 0) {
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const { hero } of claimed) {
            const w = hero.key === 'ogre' ? 64 : 32;
            const h = hero.key === 'ogre' ? 64 : 32;
            minX = Math.min(minX, hero.x);
            maxX = Math.max(maxX, hero.x + w);
            minY = Math.min(minY, hero.y);
            maxY = Math.max(maxY, hero.y + h);
          }
          focusX = (minX + maxX) / 2;
          focusY = (minY + maxY) / 2;
          if (claimed.length >= 2) {
            const padX = 110;
            const padY = 90;
            const spanW = (maxX - minX) + padX * 2;
            const spanH = (maxY - minY) + padY * 2;
            const zoomX = this.logicalW / Math.max(this.logicalW, spanW);
            const zoomY = this.logicalH / Math.max(this.logicalH, spanH);
            const roomMinZoom = Math.max(this.logicalW / this.room.w, this.logicalH / this.room.h);
            const floorZoom = Math.max(this.minCameraZoom, roomMinZoom);
            targetZoom = Math.max(floorZoom, Math.min(1, Math.min(zoomX, zoomY)));
          }
        } else {
          // All players spectating: follow first living hero (or first hero)
          const fallback = this.heroes.find((h) => !h.dead) || this.heroes[0];
          if (!fallback) return;
          focusX = fallback.x + (fallback.key === 'ogre' ? 32 : 16);
          focusY = fallback.y + (fallback.key === 'ogre' ? 32 : 16);
        }
        this.cameraZoom += (targetZoom - this.cameraZoom) * 0.14;
        const viewW = this.logicalW / this.cameraZoom;
        const viewH = this.logicalH / this.cameraZoom;
        const targetX = Math.max(0, Math.min(this.room.w - viewW, focusX - viewW / 2));
        const targetY = Math.max(0, Math.min(this.room.h - viewH, focusY - viewH / 2));
        const spd = 15 / Math.max(0.5, this.cameraZoom);
        this.viewX += Math.sign(targetX - this.viewX) * Math.min(spd, Math.abs(targetX - this.viewX));
        this.viewY += Math.sign(targetY - this.viewY) * Math.min(spd, Math.abs(targetY - this.viewY));
        this.viewX = Math.max(0, Math.min(this.room.w - viewW, this.viewX));
        this.viewY = Math.max(0, Math.min(this.room.h - viewH, this.viewY));
        return;
      }
      this.cameraZoom = 1;
      if (this.isMultiplayer() && !this.isLocal2P()) {
        const me = this.net && this.net.isGuest() ? this.mp.getPlayer(this.net.myPlayerId) : this.mp.players[0];
        const host = this.mp.getPlayer('p1');
        const myHero = (me && me.claimedSlotIndex !== null)
          ? this.heroes.find((h) => h.slotIndex === me.claimedSlotIndex)
          : null;
        let spectateHero = null;
        if (!myHero && this.spectateTargetPlayerId) {
          const sp = this.mp.getPlayer(this.spectateTargetPlayerId);
          if (sp && sp.claimedSlotIndex !== null) {
            const sh = this.heroes.find((h) => h.slotIndex === sp.claimedSlotIndex && !h.dead);
            if (sh) spectateHero = sh;
          }
        }
        const hostHero = (host && host.claimedSlotIndex !== null)
          ? this.heroes.find((h) => h.slotIndex === host.claimedSlotIndex)
          : null;
        const focus = myHero || spectateHero || hostHero || this.heroes.find((h) => !h.dead) || this.heroes[0];
        if (focus) {
          const w = focus.key === 'ogre' ? 64 : 32;
          const h = focus.key === 'ogre' ? 64 : 32;
          const targetX = Math.max(0, Math.min(this.room.w - this.logicalW, focus.x + w / 2 - hw));
          const targetY = Math.max(0, Math.min(this.room.h - this.logicalH, focus.y + h / 2 - hh));
          const spd = 15;
          this.viewX += Math.sign(targetX - this.viewX) * Math.min(spd, Math.abs(targetX - this.viewX));
          this.viewY += Math.sign(targetY - this.viewY) * Math.min(spd, Math.abs(targetY - this.viewY));
        }
        return;
      }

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
      // Pressing any key on the starting screen skips intro + title animations straight to the buttons
      if (this.input.anyKeyPressed && !this.mp?.setupOpen) {
        this.introTimer = 0;
        if (mm) {
          mm.titleY = 5;
          mm.titleV = 0;
          mm.charsY = 115;
          mm.charsV = 0;
          mm.soraAlpha = 1;
        }
        if (this.onMenuState) this.onMenuState(true);
        return;
      }
      if (this.introTimer > 0) {
        this.introTimer -= 1;
        return;
      }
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

      if (mm.titleV === 0 && !this.mp?.setupOpen && this.onMenuState) {
        this.onMenuState(true);
      }
    }

    drawSprite(name, frame, x, y, opts = {}) {
      const img = this.sprites[name];
      const meta = window.SW_ASSETS.sprites[name];
      if (!img || !meta) return;
      const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(frame)));
      const ctx = this.ctx;
      const sx = (meta.sx || 0) + fr * meta.w;
      const sy = meta.sy || 0;
      const ox = meta.ox || 0;
      const oy = meta.oy || 0;
      const ds = meta.drawScale ?? 1;
      const xscale = (opts.xscale ?? 1) * ds;
      const yscale = (opts.yscale ?? 1) * ds;
      const angle = opts.angle ?? 0;
      const alpha = opts.alpha ?? 1;

      if (alpha <= 0) return;
      ctx.save();
      if (ds < 1) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
      }
      if (alpha < 1) ctx.globalAlpha = alpha;
      if (angle !== 0 || xscale !== 1 || yscale !== 1) {
        ctx.translate(Math.round(x), Math.round(y));
        if (angle !== 0) ctx.rotate((-angle * Math.PI) / 180);
        if (xscale !== 1 || yscale !== 1) ctx.scale(xscale, yscale);
        ctx.drawImage(img, sx, sy, meta.w, meta.h, -ox, -oy, meta.w, meta.h);
      } else {
        ctx.drawImage(img, sx, sy, meta.w, meta.h, Math.round(x - ox), Math.round(y - oy), meta.w, meta.h);
      }
      ctx.restore();
    }

    drawSpriteStretched(name, frame, x, y, w, h) {
      if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
      const img = this.sprites[name];
      const meta = window.SW_ASSETS.sprites[name];
      if (!img || !meta) return;
      const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(frame)));
      this.ctx.drawImage(img, (meta.sx || 0) + fr * meta.w, meta.sy || 0, meta.w, meta.h, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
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
      const interpZoom = this.isLocal2P()
        ? (this.prevCameraZoom + (this.cameraZoom - this.prevCameraZoom) * a)
        : 1;
      const viewW = this.logicalW / interpZoom;
      const viewH = this.logicalH / interpZoom;
      const camX = Math.round(interpViewX) + shakeX;
      const camY = Math.round(interpViewY) + shakeY;

      ctx.save();
      if (interpZoom !== 1) ctx.scale(interpZoom, interpZoom);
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
      const vw = Math.min(Math.ceil(viewW), this.room.w - vx), vh = Math.min(Math.ceil(viewH), this.room.h - vy);
      if (vw > 0 && vh > 0) {
        for (const layer of this.tileLayers) {
          ctx.drawImage(layer.canvas, vx, vy, vw, vh, vx, vy, vw, vh);
        }
      }

      // Breakable ground blocks & Woodsman crates
      for (const bg of this.breakGrounds) bg.draw(ctx, this);
      if (this.net && this.net.isGuest()) {
        for (const wb of this.netWoodBoxes) {
          const spr = this.currentRoomName === 'SkyBastion' ? 'sBreakGroundSky' : this.currentRoomName === 'ObsidianSanctum' ? 'sBreakGroundObs' : 'sWoodBox';
          this.drawSprite(spr, 0, wb.x, wb.y);
        }
      } else {
        for (const wb of this.woodBoxes) wb.draw(ctx, this);
      }

      // Helper to draw moving entities at integer-snapped interpolated 60fps positions (eliminates motion blur/desync)
      const drawAtInterp = (ent) => {
        const ox = ent.x, oy = ent.y;
        if (ent.prevX !== undefined) ent.x = Math.round(ent.prevX + (ox - ent.prevX) * a);
        if (ent.prevY !== undefined) ent.y = Math.round(ent.prevY + (oy - ent.prevY) * a);
        ent.draw(ctx, this);
        ent.x = ox; ent.y = oy;
      };

      // Collectibles (Orbs), Enemies, Heroes, Kegs, Projectiles
      const isGuest = !!(this.net && this.net.isGuest());
      if (this.worldFeatures) this.worldFeatures.draw(ctx, this);

      // Enemies
      for (const e of this.enemies) drawAtInterp(e);

      // Heroes (draw unclaimed first, claimed/selected on top!)
      const isMP = this.isMultiplayer();
      const activeSlot = this.selected >= 0 ? this.selected : this.pselected;
      if (isMP) {
        for (const h of this.heroes) {
          if (!h.ownerId) drawAtInterp(h);
        }
        for (const h of this.heroes) {
          if (h.ownerId) drawAtInterp(h);
        }
      } else {
        for (const h of this.heroes) {
          if (h.slotIndex !== activeSlot) drawAtInterp(h);
        }
        const selHero = this.heroes.find((h) => h.slotIndex === activeSlot);
        if (selHero) drawAtInterp(selHero);
      }

      // Pickups render above corpses and other world characters.
      if (isGuest) {
        for (const it of this.netItems) {
          if (it.kind && window.SWWorldPickup) window.SWWorldPickup.prototype.draw.call(it, ctx, this);
          else this.drawSprite(it.sprite, Math.floor(it.img || 0), it.x, it.y);
        }
      } else {
        for (const it of this.items) drawAtInterp(it);
      }

      // Archer aiming target & arms
      if (isGuest && this.netArcherTarget) {
        const at = this.netArcherTarget;
        if (at.armsSprite) this.drawSprite(at.armsSprite, 0, at.armsX, at.armsY, { angle: at.armsAngle || 0 });
        this.drawSprite(at.sprite, at.img || 0, at.x, at.y);
      } else if (this.archerTarget) {
        this.archerTarget.draw(ctx, this);
      }

      // Kegs, Projectiles, Effects
      if (isGuest) {
        for (const k of this.netKegs) this.drawSprite(k.sprite, Math.floor(k.img || 0), k.x, k.y);
        for (const p of this.netProjectiles) this.drawSprite(p.sprite, Math.floor(p.img || 0), p.x, p.y, { angle: p.angle || 0 });
      } else {
        for (const k of this.kegs) drawAtInterp(k);
        for (const p of this.projectiles) drawAtInterp(p);
      }
      for (const fx of this.effects) fx.draw && fx.draw(ctx, this);
      if (isGuest && this.netFloatingTexts) {
        for (const ft of this.netFloatingTexts) {
          ctx.save();
          ctx.globalAlpha = ft.alpha ?? 1;
          ctx.font = 'bold 10px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#000000';
          ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
          ctx.fillStyle = ft.color || '#ffe066';
          ctx.fillText(ft.text, ft.x, ft.y);
          ctx.restore();
        }
      }

      // Multiplayer owner name tags & unclaimed slot numbers above heroes
      if (isMP) {
        for (const h of this.heroes) {
          const hx = h.prevX !== undefined ? Math.round(h.prevX + (h.x - h.prevX) * a) : Math.round(h.x);
          const hy = h.prevY !== undefined ? Math.round(h.prevY + (h.y - h.prevY) * a) : Math.round(h.y);
          const cx = hx + (h.key === 'ogre' ? 32 : 16);
          const topY = hy - (h.dead ? 2 : 7);
          const owner = h.ownerId ? this.mp.getPlayer(h.ownerId) : null;
          if (owner) {
            const label = owner.name.length > 10 ? owner.name.slice(0, 9) + '…' : owner.name;
            ctx.save();
            ctx.font = 'bold 5.8px system-ui, sans-serif';
            const tw = Math.ceil(ctx.measureText(label).width) + 6;
            ctx.fillStyle = 'rgba(10, 14, 26, 0.85)';
            ctx.beginPath();
            ctx.roundRect(cx - tw / 2, topY - 9, tw, 9, 3);
            ctx.fill();
            ctx.strokeStyle = owner.color;
            ctx.lineWidth = 0.9;
            ctx.stroke();
            ctx.textAlign = 'center';
            ctx.fillStyle = owner.color;
            ctx.fillText(label, cx, topY - 2.3);
            ctx.restore();
          } else if (!h.dead && h.slotIndex < 6) {
            ctx.save();
            ctx.fillStyle = 'rgba(10, 14, 26, 0.65)';
            ctx.beginPath();
            ctx.roundRect(cx - 5.5, topY - 8.5, 11, 8, 2.5);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
            ctx.lineWidth = 0.7;
            ctx.stroke();
            ctx.font = 'bold 5.5px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
            ctx.fillText(String(h.slotIndex + 1), cx, topY - 2.5);
            ctx.restore();
          }
        }
      }

      // Compute mouseover target once per frame for world/portrait/button highlights + overhead HUD
      const hover = this.getHoverTarget();
      this.canvas.style.cursor = (hover && (hover.kind === 'portrait' || hover.kind === 'menu' || hover.kind === 'skill')) ? 'pointer' : 'default';

      // Sprite outer-glow highlight on hovered character or enemy (no boxy outline)
      if (hover && hover.kind === 'world' && hover.ent) {
        const col = hover.isHero ? '#7ef9ff' : (hover.isBoss ? '#d966ff' : '#ff6666');
        ctx.save();
        ctx.shadowColor = col;
        ctx.shadowBlur = 9;
        this.drawSprite(hover.ent.sprite, Math.floor(hover.ent.imageIndex || 0), hover.ent.x, hover.ent.y);
        ctx.restore();
      }

      // Character Pointer Arrow (oCharPointer) in Single Player
      if (!isMP && this.charPointerTimer < 120 && this.selected >= 0) {
        const selHero = this.heroes.find((h) => h.slotIndex === activeSlot);
        if (selHero) {
          const ptrFrame = Math.floor((this.charPointerTimer * 0.2)) % 6;
          const px = selHero.key === 'ogre' ? selHero.x + 16 : selHero.x;
          const py = selHero.key === 'ogre' ? selHero.y - 20 : selHero.y - 30;
          this.drawSprite('sBigArrow', ptrFrame, px, py);
        }
      }

      ctx.restore();

      // Off-screen indicators for claimed heroes outside the shared camera view
      if (isMP) {
        for (const { player, hero } of this.mp.getClaimedHeroes()) {
          if (hero.dead) continue;
          const sx = hero.x + (hero.key === 'ogre' ? 32 : 16) - interpViewX;
          const sy = hero.y + (hero.key === 'ogre' ? 32 : 16) - interpViewY;
          if (sx < 6 || sx > this.logicalW - 6 || sy < 6 || sy > this.logicalH - 6) {
            const ix = Math.max(12, Math.min(this.logicalW - 12, sx));
            const iy = Math.max(24, Math.min(this.logicalH - 46, sy));
            ctx.save();
            ctx.fillStyle = 'rgba(10, 14, 26, 0.85)';
            ctx.beginPath();
            ctx.arc(ix, iy, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = player.color;
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.fillStyle = player.color;
            ctx.font = 'bold 5.5px system-ui, sans-serif';
            ctx.textAlign = 'center';
            const tag = player.name.length > 3 ? player.name.slice(0, 2).toUpperCase() : player.name;
            ctx.fillText(tag, ix, iy + 2);
            ctx.restore();
          }
        }
      }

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
      const drawContain = (img, cx, cy, maxW, maxH, alpha = 1) => {
        if (!img || !img.naturalWidth || !img.naturalHeight) return;
        const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (alpha < 1) ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
        ctx.restore();
      };

      const art = this.menuArt || {};
      if (art.bg && art.bg.naturalWidth) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(art.bg, 0, 0, this.logicalW, this.logicalH);
        ctx.restore();
      } else {
        const bg = this.backgrounds['bgMainMenu'];
        if (bg) ctx.drawImage(bg, 0, 0, this.logicalW, this.logicalH);
        for (const cl of mm.clouds) {
          this.drawSprite('sMMClouds', 0, cl.x, cl.y);
        }
      }

      if (mm.charsY !== null) {
        if (art.chars) {
          const prog = Math.max(0, Math.min(1, (272 - mm.charsY) / (272 - 115)));
          const targetY = 175 + (1 - prog) * 110;
          drawContain(art.chars, this.logicalW / 2, targetY, 390, 170, Math.min(1, 0.4 + prog * 0.6));
        } else {
          this.drawSprite('sMMSwordsman', 0, 130, mm.charsY);
        }
      }

      if (art.title) {
        const prog = Math.max(0, Math.min(1, (272 - mm.titleY) / (272 - 5)));
        const targetY = 58 + (1 - prog) * 190;
        drawContain(art.title, this.logicalW / 2, targetY, 360, 98, 1);
      } else {
        this.drawSprite('sMMSmallWorld', 0, 0, mm.titleY);
      }

      if (mm.soraAlpha !== null) {
        if (art.sora) {
          drawContain(art.sora, 422, 248, 108, 36, mm.soraAlpha);
        } else {
          this.drawSprite('sMMSora', 0, 370, 250, { alpha: mm.soraAlpha });
        }
      }

      // Prompt handled cleanly by DOM mode buttons once title finishes sliding in
      if (mm.titleV === 0 && !this.mp?.setupOpen && this.onMenuState) {
        this.onMenuState(true);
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

    drawOutlinedText(text, x, y, color = '#ffffff', align = 'center', font = 'bold 5.5px monospace') {
      const ctx = this.ctx;
      ctx.font = font;
      ctx.textAlign = align;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
      ctx.lineWidth = 1.1;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    }

    renderHUD(ctx, hover = null) {
      const s = this.stats;
      const isMP = this.isMultiplayer();
      const isLocal2P = this.isLocal2P();
      const myOnlinePlayer = (isMP && !isLocal2P)
        ? (this.net && this.net.isGuest() ? this.mp.getPlayer(this.net.myPlayerId) : this.mp.players[0])
        : null;
      const activeIdx = isLocal2P
        ? (this.mp.players[0] && this.mp.players[0].claimedSlotIndex !== null ? this.mp.players[0].claimedSlotIndex : -1)
        : (myOnlinePlayer
            ? (myOnlinePlayer.claimedSlotIndex !== null ? myOnlinePlayer.claimedSlotIndex : -1)
            : this.selected);
      const aliveEnemies = this.enemies.filter((e) => !e.dead).length;
      const allDead = this.heroes.length > 0 && this.heroes.every((h) => h.dead);

      // Cheats / Rally status badges (top-left)
      let topLeftY = 8;
      ctx.save();
      this.drawShadowText(`Gold ${this.gold || 0}`, 35, topLeftY + 8, '#ffe066', 'center', 'bold 8px system-ui, sans-serif');
      topLeftY += 17;
      if (this.cheatAbilities) {
        ctx.fillStyle = 'rgba(255, 180, 0, 0.25)';
        ctx.beginPath();
        ctx.roundRect(8, topLeftY, 64, 15, 5);
        ctx.fill();
        this.drawShadowText('CHEATS ON', 40, topLeftY + 10, '#ffd700', 'center', 'bold 8px system-ui, sans-serif');
        topLeftY += 18;
      }
      if (this.rallyTimer > 0) {
        ctx.fillStyle = 'rgba(255, 215, 0, 0.22)';
        ctx.beginPath();
        ctx.roundRect(8, topLeftY, 72, 14, 5);
        ctx.fill();
        this.drawShadowText(`RALLY ${(this.rallyTimer / 30).toFixed(1)}s`, 44, topLeftY + 10, '#ffe066', 'center', 'bold 8px system-ui, sans-serif');
        topLeftY += 17;
      }
      // Multiplayer HUD: Online player list with colors & latency (Local 2P stays clean without top-left chips)
      if (isMP && !isLocal2P) {
        const roomLabel = this.net && this.net.roomId
          ? `ROOM ${this.net.roomId}  ·  ${this.mp.players.length}/8`
          : `ONLINE  ·  ${this.mp.players.length}/8`;
        const rowH = 10.5;
        const listW = 132;
        const listH = 14 + this.mp.players.length * rowH;
        ctx.fillStyle = 'rgba(10, 14, 26, 0.80)';
        ctx.beginPath();
        ctx.roundRect(8, topLeftY, listW, listH, 5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.stroke();

        this.drawShadowText(roomLabel, 14, topLeftY + 9, '#ffd45c', 'left', 'bold 6px monospace');
        let ry = topLeftY + 13;
        for (const p of this.mp.players) {
          const heroInfo = p.claimedSlotIndex !== null ? HERO_ROSTER[p.claimedSlotIndex] : null;
          const isMe = myOnlinePlayer && p.id === myOnlinePlayer.id;
          const nameTxt = p.name.length > 9 ? p.name.slice(0, 8) + '…' : p.name;
          const roleTxt = heroInfo ? heroInfo.name : 'Spec';
          const pingTxt = p.id === 'p1' ? 'Host' : `${p.latencyMs || 0}ms`;
          const pingCol = p.id === 'p1' ? '#ffe066' : (p.latencyMs > 150 ? '#f87171' : (p.latencyMs > 80 ? '#facc15' : '#4ade80'));

          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(14, ry + 5.2, 2.2, 0, Math.PI * 2);
          ctx.fill();
          this.drawShadowText(`${nameTxt}${isMe ? '*' : ''}`, 19, ry + 7.4, '#e8eefc', 'left', 'bold 5.8px system-ui, sans-serif');
          this.drawShadowText(roleTxt, 98, ry + 7.4, heroInfo ? '#cbd5e1' : '#fde68a', 'right', '5.5px system-ui, sans-serif');
          this.drawShadowText(pingTxt, 134, ry + 7.4, pingCol, 'right', 'bold 5.3px monospace');
          ry += rowH;
        }
        topLeftY += listH + 4;
      }

      // Spectator hint banner
      if (isMP) {
        let hint = null;
        let hintColor = '#fde68a';
        if (!isLocal2P) {
          // Online: show hint specifically when YOU are spectating, including who camera follows
          if (myOnlinePlayer && myOnlinePlayer.connected && myOnlinePlayer.claimedSlotIndex === null) {
            const specTarget = this.spectateTargetPlayerId ? this.mp.getPlayer(this.spectateTargetPlayerId) : this.mp.getPlayer('p1');
            const watchName = (specTarget && specTarget.claimedSlotIndex !== null) ? specTarget.name : null;
            hint = watchName
              ? `Spectating ${watchName} (←/→ switch cam) · Press 1–6 to claim`
              : 'Spectating, press 1 to 6 to claim a character';
            hintColor = myOnlinePlayer.color;
          }
        } else {
          const spectators = [];
          for (const p of this.mp.players) {
            const heroInfo = p.claimedSlotIndex !== null ? HERO_ROSTER[p.claimedSlotIndex] : null;
            if (p.connected && !heroInfo) spectators.push(p);
          }
          if (spectators.length > 0) {
            hint = spectators.length === 1 && this.mp.players.length === 1
              ? 'Spectating, press 1 to 6 to claim a character'
              : `${spectators.map((x) => x.name).join(', ')}: Spectating, press 1 to 6 to claim a character`;
            hintColor = spectators[0].color;
          }
        }
        if (hint) {
          ctx.font = 'bold 7.2px system-ui, sans-serif';
          const hw = Math.min(340, Math.ceil(ctx.measureText(hint).width) + 18);
          ctx.fillStyle = 'rgba(12, 16, 28, 0.88)';
          ctx.beginPath();
          ctx.roundRect(240 - hw / 2, 24, hw, 15, 5);
          ctx.fill();
          ctx.strokeStyle = hintColor;
          ctx.lineWidth = 0.9;
          ctx.stroke();
          this.drawShadowText(hint, 240, 34, '#fde68a', 'center', 'bold 7.2px system-ui, sans-serif');
        }
      }
      // Multiplayer status toast (gamepad disconnect/reconnect, etc.)
      if (this.mp && this.mp.statusToast) {
        const toast = this.mp.statusToast;
        const ta = Math.min(1, toast.timer / 20);
        ctx.globalAlpha = ta;
        ctx.font = 'bold 7.2px system-ui, sans-serif';
        const tw = Math.min(360, Math.ceil(ctx.measureText(toast.text).width) + 20);
        ctx.fillStyle = 'rgba(12, 16, 28, 0.92)';
        ctx.beginPath();
        ctx.roundRect(240 - tw / 2, 180, tw, 17, 6);
        ctx.fill();
        ctx.strokeStyle = toast.color || '#ffe066';
        ctx.lineWidth = 1;
        ctx.stroke();
        this.drawShadowText(toast.text, 240, 191, toast.color || '#ffe066', 'center', 'bold 7.2px system-ui, sans-serif');
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      // Top-right corner Menu pill icon & contextual prompts
      const menuHover = hover && hover.kind === 'menu';
      ctx.save();
      ctx.fillStyle = menuHover ? 'rgba(46, 62, 104, 0.92)' : 'rgba(14, 18, 32, 0.82)';
      ctx.beginPath();
      ctx.roundRect(452, 6, 22, 18, 6);
      ctx.fill();
      ctx.strokeStyle = menuHover ? '#ffe066' : 'rgba(180, 198, 232, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = menuHover ? '#ffe066' : '#e4ecfa';
      ctx.beginPath();
      ctx.roundRect(457, 10, 12, 1.8, 1);
      ctx.roundRect(457, 14, 12, 1.8, 1);
      ctx.roundRect(457, 18, 12, 1.8, 1);
      ctx.fill();
      ctx.restore();

      this.nextLevelBtnRect = null;
      if (aliveEnemies === 0) {
        this.drawShadowText("Press 'Enter' for Next Level", 444, 16, '#4ade80', 'right', 'bold 9px system-ui, sans-serif');
        const nbx = 358, nby = 21, nbw = 86, nbh = 16;
        const hoverNext = this.hoverPos && this.hoverPos.x >= nbx && this.hoverPos.x <= nbx + nbw && this.hoverPos.y >= nby && this.hoverPos.y <= nby + nbh;
        this.nextLevelBtnRect = { x: nbx, y: nby, w: nbw, h: nbh };
        ctx.save();
        ctx.fillStyle = hoverNext ? 'rgba(34, 197, 94, 0.85)' : 'rgba(21, 128, 61, 0.78)';
        ctx.beginPath();
        ctx.roundRect(nbx, nby, nbw, nbh, 6);
        ctx.fill();
        ctx.strokeStyle = hoverNext ? '#ffe066' : '#86efac';
        ctx.stroke();
        this.drawShadowText('Next Level ▶', nbx + nbw / 2, nby + 11, hoverNext ? '#ffe066' : '#ffffff', 'center', 'bold 8px system-ui, sans-serif');
        ctx.restore();
      }
      if (this.wingame) {
        this.drawShadowText("Victory! Press Shift + C to toggle Cheats", 444, 29, '#ffe066', 'right', '8px system-ui, sans-serif');
      }
      // Dedicated Boss HP Bar (Stage 8: Obsidian Overlord)
      const boss = this.enemies.find((e) => e instanceof Enemies.EnemyOverlord && !e.dead);
      if (!isMP && this.selected === -1) {
        this.drawShadowText('FREE CAMERA (Arrows pan, Space return)', 240, boss ? 42 : 18, '#7ef9ff', 'center', 'bold 9px Georgia, serif');
      }
      if (boss) {
        const bw = 200, bh = 7;
        const bx = 140, by = 8;
        const ratio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
        ctx.save();
        ctx.fillStyle = 'rgba(14, 10, 26, 0.88)';
        ctx.beginPath();
        ctx.roundRect(bx - 6, by - 3, bw + 12, 21, 6);
        ctx.fill();
        ctx.strokeStyle = boss.phase2 ? '#f472b6' : '#c084fc';
        ctx.lineWidth = 1;
        ctx.stroke();
        this.drawShadowText(`OBSIDIAN OVERLORD  (${boss.hp}/${boss.maxHp})`, 240, by + 5, boss.phase2 ? '#f9a8d4' : '#e9d5ff', 'center', 'bold 8px system-ui, sans-serif');
        ctx.fillStyle = '#181024';
        ctx.beginPath();
        ctx.roundRect(bx, by + 8, bw, bh, 3.5);
        ctx.fill();
        if (ratio > 0) {
          ctx.fillStyle = boss.phase2 ? '#ec4899' : '#a855f7';
          ctx.beginPath();
          ctx.roundRect(bx, by + 8, Math.max(4, Math.round(bw * ratio)), bh, 3.5);
          ctx.fill();
        }
        ctx.restore();
      }

      // Level Up HUD Banner
      if (this.levelUpBanner && this.levelUpBanner.timer > 0) {
        const la = Math.min(1, this.levelUpBanner.timer / 20);
        ctx.save();
        ctx.globalAlpha = la;
        ctx.fillStyle = 'rgba(12, 24, 20, 0.90)';
        ctx.beginPath();
        ctx.roundRect(90, 68, 300, 20, 8);
        ctx.fill();
        ctx.strokeStyle = '#4ade80';
        ctx.stroke();
        this.drawShadowText(this.levelUpBanner.text, 240, 81, '#bbf7d0', 'center', 'bold 8px system-ui, sans-serif');
        ctx.restore();
      }
      // Stage Title Banner (fades out after ~2.5s on room entry)
      if (this.stageBannerTimer > 0) {
        const alpha = Math.min(1, this.stageBannerTimer / 20);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgba(12, 16, 28, 0.86)';
        ctx.beginPath();
        ctx.roundRect(120, 44, 240, 22, 8);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 224, 102, 0.65)';
        ctx.stroke();
        this.drawShadowText(LEVEL_NAMES[this.currentRoomName] || this.currentRoomName, 240, 58, '#ffe066', 'center', 'bold 10px system-ui, sans-serif');
        ctx.restore();
      }
      this.restartBtnRect = null;
      if (allDead) {
        const hoverRestart = this.hoverPos &&
          this.hoverPos.x >= 170 && this.hoverPos.x <= 310 &&
          this.hoverPos.y >= 134 && this.hoverPos.y <= 154;
        this.restartBtnRect = { x: 170, y: 134, w: 140, h: 20 };
        ctx.save();
        ctx.fillStyle = 'rgba(18, 8, 12, 0.88)';
        ctx.beginPath();
        ctx.roundRect(125, 86, 230, 76, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
        ctx.lineWidth = 1;
        ctx.stroke();
        this.drawShadowText('ALL HEROES FALLEN', 240, 106, '#f87171', 'center', 'bold 12px system-ui, sans-serif');
        this.drawShadowText("Press 'Shift + R' to Restart", 240, 123, '#cbd5e1', 'center', '9px system-ui, sans-serif');
        ctx.fillStyle = hoverRestart ? 'rgba(239, 68, 68, 0.85)' : 'rgba(185, 28, 28, 0.78)';
        ctx.beginPath();
        ctx.roundRect(170, 134, 140, 20, 6);
        ctx.fill();
        ctx.strokeStyle = hoverRestart ? '#ffe066' : '#fca5a5';
        ctx.stroke();
        this.drawShadowText('Restart', 240, 148, hoverRestart ? '#ffe066' : '#ffffff', 'center', 'bold 10px system-ui, sans-serif');
        ctx.restore();
      }

      // Bottom Hero Strip (centered in Local 2P, standard left layout in Single Player & Online)
      this.hudHotspots = [];
      const visibleCount = HERO_ROSTER.slice(0, this.characters).length;
      const stripStep = this.isTouchDevice ? 36 : (isLocal2P ? 36 : 38);
      const totalStripW = visibleCount > 0 ? ((visibleCount - 1) * stripStep + 32) : 0;
      const stripStartX = isLocal2P
        ? Math.round((this.logicalW - totalStripW) / 2)
        : (this.isTouchDevice ? 112 : 14);

      for (let i = 0; i < HERO_ROSTER.length; i++) {
        if (this.characters <= i) continue;
        const info = HERO_ROSTER[i];
        const hero = this.heroes.find((h) => h.slotIndex === i);
        if (!hero) continue;
        const sx = stripStartX + i * stripStep;
        const sy = 212;
        this.hudHotspots.push({ slot: i, x: sx, y: sy, w: 32, h: 34 });

        // Modern sleek rounded HP, Energy (Red for Swordsman/Woodsman, Blue for Mana), & XP bars
        const drawBar = (bx, by, bw, bh, ratio, cTop, cBot, fillAlpha = 1) => {
          const r = Math.min(bh / 2, 2.5);
          ctx.save();
          ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
          ctx.beginPath();
          ctx.roundRect(bx - 0.5, by - 0.5, bw + 1, bh + 1, r + 0.5);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 0.6;
          ctx.stroke();
          if (ratio > 0) {
            const fw = Math.max(2, Math.round(bw * ratio));
            const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
            grad.addColorStop(0, cTop);
            grad.addColorStop(1, cBot);
            ctx.globalAlpha = fillAlpha;
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(bx, by, fw, bh, r);
            ctx.fill();
          }
          ctx.restore();
        };

        const hp = Math.max(0, s[info.hpKey] ?? 0);
        const hpMax = Math.max(1, s[info.hpMaxKey] ?? 1);
        const numColor = hero.dead ? 'rgba(255, 255, 255, 0.25)' : '#ffffff';
        drawBar(sx, sy + 34, 32, 5.5, Math.max(0, Math.min(1, hp / hpMax)), '#22ff55', '#00bb33');
        this.drawOutlinedText(`${Math.ceil(hp)}/${hpMax}`, sx + 16, sy + 38.7, numColor, 'center', 'bold 5px monospace');

        // Portrait icon (dead heroes grayed out + death frame; Archer uses 0=normal,1=hurt,2=dead; Wizard uses 0=red,1=blue)
        const isHovered = hover && hover.kind === 'portrait' && hover.slot === i;
        const iconName = info.icon;
        let frame = 0;
        if (hero.dead) {
          frame = info.key === 'archer' ? 2 : 1;
        } else if (info.key === 'archer' && hero.hurt === 1 && hero.alarm0 > 20) {
          frame = 1;
        } else if (info.key === 'wizard' && (this.wizardBlue || this.equipment?.blueRobes)) {
          frame = 1;
        }
        const isHurtFlash = !hero.dead && (
          (this.net && this.net.isGuest())
            ? (this.netHurtFlashes && this.netHurtFlashes.has(info.key))
            : this.effects.some((fx) => fx instanceof Ent.AttackedOutline && fx.heroKey === info.key && Math.floor(fx.timer / 2) % 2 === 0)
        );
        const ownerPlayer = isMP && hero.ownerId ? this.mp.getPlayer(hero.ownerId) : null;
        if (hero.dead) {
          ctx.save();
          ctx.filter = 'grayscale(100%) brightness(0.55)';
          this.drawSprite(iconName, frame, sx, sy, { alpha: 0.8 });
          ctx.restore();
        } else if (ownerPlayer) {
          ctx.save();
          if (isHurtFlash) ctx.filter = 'sepia(100%) saturate(400%) hue-rotate(-50deg) brightness(1.1)';
          ctx.shadowColor = isHurtFlash ? '#ff2222' : (isHovered ? '#ffffff' : ownerPlayer.color);
          ctx.shadowBlur = isHurtFlash ? 12 : 10;
          this.drawSprite(iconName, frame, sx - 2, sy - 4, { xscale: 1.14, yscale: 1.14 });
          ctx.restore();
        } else if (!isMP && activeIdx === i) {
          ctx.save();
          if (isHurtFlash) ctx.filter = 'sepia(100%) saturate(400%) hue-rotate(-50deg) brightness(1.1)';
          ctx.shadowColor = isHurtFlash ? '#ff2222' : (isHovered ? '#7ef9ff' : '#ffe066');
          ctx.shadowBlur = isHurtFlash ? 12 : (isHovered ? 12 : 10);
          this.drawSprite(iconName, frame, sx - 3, sy - 6, { xscale: 1.2, yscale: 1.2 });
          ctx.restore();
        } else if (isHovered) {
          ctx.save();
          if (isHurtFlash) ctx.filter = 'sepia(100%) saturate(400%) hue-rotate(-50deg) brightness(1.1)';
          ctx.shadowColor = isHurtFlash ? '#ff2222' : '#7ef9ff';
          ctx.shadowBlur = isHurtFlash ? 12 : 9;
          this.drawSprite(iconName, frame, sx - 1.5, sy - 2, { xscale: 1.08, yscale: 1.08 });
          ctx.restore();
        } else if (isHurtFlash) {
          ctx.save();
          ctx.filter = 'sepia(100%) saturate(400%) hue-rotate(-50deg) brightness(1.1)';
          ctx.shadowColor = '#ff2222';
          ctx.shadowBlur = 10;
          this.drawSprite(iconName, frame, sx, sy);
          ctx.restore();
        } else {
          this.drawSprite(iconName, frame, sx, sy);
        }

        // Multiplayer slot index & owner badge on each hero portrait
        if (isMP && i < 6) {
          ctx.save();
          ctx.fillStyle = 'rgba(10, 14, 26, 0.85)';
          ctx.beginPath();
          ctx.roundRect(sx - 1, sy - 1, 9, 8.5, 2);
          ctx.fill();
          ctx.font = 'bold 5.5px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = ownerPlayer ? ownerPlayer.color : '#cbd5e1';
          ctx.fillText(String(i + 1), sx + 3.5, sy + 5.5);
          if (ownerPlayer) {
            const pTag = ownerPlayer.id.toUpperCase();
            ctx.fillStyle = ownerPlayer.color;
            ctx.beginPath();
            ctx.roundRect(sx + 18, sy - 2, 14, 8, 2.5);
            ctx.fill();
            ctx.font = 'bold 5px system-ui, sans-serif';
            ctx.fillStyle = '#090d16';
            ctx.fillText(pTag, sx + 25, sy + 4);
          }
          ctx.restore();
        }

        // Secondary bars under every hero portrait: Vibrant Red Stamina or Blue Mana + Gold XP (all with outlined numbers)
        let nextBarY = sy + 41;
        if (info.engKey && info.engMaxKey) {
          const engVal = Math.floor(s[info.engKey] ?? 0);
          const engMax = Math.max(1, s[info.engMaxKey] ?? 1);
          const engRatio = Math.max(0, Math.min(1, engVal / engMax));
          const isStamina = info.key === 'swordsman' || info.key === 'woodsman';
          drawBar(sx, nextBarY, 32, 5, engRatio, isStamina ? '#ff3b3b' : '#38bdf8', isStamina ? '#cc0000' : '#0284c7');
          this.drawOutlinedText(`${engVal}/${engMax}`, sx + 16, nextBarY + 4.3, numColor, 'center', 'bold 4.8px monospace');
          nextBarY += 6.5;
        }
        const xpVal = Math.floor(s[info.xpKey] ?? 0);
        const xpMax = Math.max(1, s[info.xpMaxKey] ?? 1);
        const xpRatio = Math.max(0, Math.min(1, xpVal / xpMax));
        drawBar(sx, nextBarY, 32, 4.5, xpRatio, '#ffe033', '#eab308', hero.dead ? 0.35 : 1);
        this.drawOutlinedText(`${xpVal}/${xpMax}`, sx + 16, nextBarY + 4, numColor, 'center', 'bold 4.6px monospace');

        // Golden Unlock Pulse on Newly Unlocked Hero Portrait
        if (this.unlockFlashTimer > 0 && this.unlockFlashSlot === i && Math.floor(this.unlockFlashTimer / 6) % 2 === 0) {
          ctx.save();
          ctx.strokeStyle = '#ffd700';
          ctx.lineWidth = 2;
          ctx.strokeRect(sx - 1, sy - 1, 34, 36);
          ctx.restore();
        }
      }

      // Z/X Portrait Frame: P1 on left & P2 on right in Local 2P; bottom-right in Single Player
      const drawPlayerSkillFrame = (slotIdx, sk, ownerPlayer, inpSource, zLitOverride, xLitOverride) => {
        if (slotIdx < 0 || slotIdx >= HERO_ROSTER.length) return;
        const info = HERO_ROSTER[slotIdx];
        const hero = this.heroes.find((h) => h.slotIndex === slotIdx);
        const px = sk.px;
        const py = sk.py;
        const sc = sk.scale;
        const drawOpts = sc !== 1 ? { xscale: sc, yscale: sc } : {};

        this.drawSprite('sButtonsBG', 0, px, py, drawOpts);
        if (info.key === 'swordsman') {
          this.drawSprite('sMSMButtons', 0, px, py, drawOpts);
        } else if (info.key === 'archer') {
          this.drawSprite('sMArchButtons', this.arrowType === 3 ? 0 : (this.arrowType || 0), px, py, drawOpts);
          const arrowSpr = this.canOfOil ? 'sMFireArrow' : (this.poisonDip ? 'sMPArrow' : 'sMArrow');
          this.drawSprite(arrowSpr, 0, px + 48 * sc, py + 17 * sc, drawOpts);
          if (this.arrowType === 3) this.drawShadowText('Steel', px + 48 * sc, py + 30 * sc, '#d5e8ff', 'center', 'bold 6px monospace');
        } else if (info.key === 'defender') {
          this.drawSprite('sMDefenderPortrait', 0, px, py, drawOpts);
        } else if (info.key === 'ogre') {
          this.drawSprite('sMOgreButtons', 0, px, py, drawOpts);
        } else if (info.key === 'wizard') {
          this.drawSprite('sMWizButtons', (this.wizardBlue || this.equipment?.blueRobes) ? 1 : 0, px, py, drawOpts);
        } else if (info.key === 'priest') {
          this.drawSprite('sMPriestPortrait', 0, px, py, drawOpts);
          if (s.priestEnergy >= s.priestEnergyMax) {
            this.drawShadowText('READY', px + 32 * sc, py - 2, '#88ff99', 'center', 'bold 7px monospace');
          }
        } else if (info.key === 'demolitioner') {
          this.drawSprite('sMAlchButtons', 0, px, py, drawOpts);
          const hasKeg = (this.net && this.net.isGuest())
            ? (this.netKegs && this.netKegs.length > 0)
            : this.kegs.some((k) => !k.destroyed);
          let rightFrame = 1;
          if (hero && hero.keg === 0) {
            if (hero.touchkeg === 1) rightFrame = 3;
            else if (hasKeg) rightFrame = 2;
            else rightFrame = 4;
          }
          this.drawSprite('sMAlchButtons', rightFrame, px, py, drawOpts);
        } else if (info.key === 'woodsman') {
          this.drawSprite('sMWoodsmanPortrait', 0, px, py, drawOpts);
        } else if (info.key === 'leader') {
          this.drawSprite('sMLeaderPortrait', 0, px, py, drawOpts);
        }

        const zLit = inpSource.isDown('KeyZ') || zLitOverride;
        const xLit = inpSource.isDown('KeyX') || xLitOverride;
        if (ownerPlayer) {
          const badgeX = px + (ownerPlayer.id === 'p2' ? sk.w - 18 : 0);
          ctx.save();
          ctx.fillStyle = ownerPlayer.color;
          ctx.beginPath();
          ctx.roundRect(badgeX, py - 9, 18, 8, 2.5);
          ctx.fill();
          ctx.font = 'bold 5.2px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#090d16';
          ctx.fillText(ownerPlayer.id.toUpperCase(), badgeX + 9, py - 3.2);
          ctx.restore();
        }
        const zHover = hover && hover.kind === 'skill' && hover.skill === 'Z' && (!hover.playerId || !ownerPlayer || hover.playerId === ownerPlayer.id);
        const xHover = hover && hover.kind === 'skill' && hover.skill === 'X' && (!hover.playerId || !ownerPlayer || hover.playerId === ownerPlayer.id);
        if (zLit || zHover) {
          ctx.save();
          ctx.fillStyle = zLit ? 'rgba(255, 224, 90, 0.30)' : 'rgba(255, 224, 90, 0.16)';
          ctx.fillRect(px + 1, py + 1, 30 * sc, 31 * sc);
          ctx.strokeStyle = '#ffe066';
          ctx.lineWidth = zLit ? 2 : 1;
          ctx.strokeRect(px + 0.5, py + 0.5, 31 * sc, 32 * sc);
          ctx.restore();
        }
        if (xLit || xHover) {
          ctx.save();
          ctx.fillStyle = xLit ? 'rgba(110, 235, 255, 0.30)' : 'rgba(110, 235, 255, 0.16)';
          ctx.fillRect(px + 32 * sc + 1, py + 1, 30 * sc, 31 * sc);
          ctx.strokeStyle = '#7ef9ff';
          ctx.lineWidth = xLit ? 2 : 1;
          ctx.strokeRect(px + 32 * sc + 0.5, py + 0.5, 31 * sc, 32 * sc);
          ctx.restore();
        }
      };

      if (isLocal2P) {
        const p1 = this.mp.players[0];
        if (p1 && p1.claimedSlotIndex !== null) {
          drawPlayerSkillFrame(p1.claimedSlotIndex, { px: 12, py: 216, w: 64, h: 33, scale: 1 }, p1, p1.input, this.zUseTimer > 0, this.xUseTimer > 0);
        }
        const p2 = this.mp.players[1];
        if (p2 && p2.claimedSlotIndex !== null) {
          drawPlayerSkillFrame(p2.claimedSlotIndex, { px: 404, py: 216, w: 64, h: 33, scale: 1 }, p2, p2.input, false, false);
        }
      } else if (activeIdx >= 0 && activeIdx < HERO_ROSTER.length) {
        const skInp = myOnlinePlayer ? myOnlinePlayer.input : this.input;
        drawPlayerSkillFrame(activeIdx, this.getSkillFrameLayout(), null, skInp, this.zUseTimer > 0, this.xUseTimer > 0);
      }
    }

    getSkillFrameLayout() {
      if (this.isLocal2P()) {
        return { px: 12, py: 216, w: 64, h: 33, scale: 1 };
      }
      if (this.isTouchDevice) {
        return { px: 368, py: 204, w: 96, h: 49.5, scale: 1.5 };
      }
      return { px: 402, py: 216, w: 64, h: 33, scale: 1 };
    }

    getActiveSkillSlot() {
      if (this.net && this.net.isGuest()) {
        const me = this.mp && this.mp.getPlayer(this.net.myPlayerId);
        return (me && me.claimedSlotIndex !== null) ? me.claimedSlotIndex : -1;
      }
      if (this.isMultiplayer()) {
        const p1 = this.mp.players[0];
        return (p1 && p1.claimedSlotIndex !== null) ? p1.claimedSlotIndex : -1;
      }
      return this.selected;
    }

    getSkillAtClientPos(clientX, clientY) {
      if (!this.showHud || this.currentRoomName === 'MMRoom') return null;
      const skillSlot = this.getActiveSkillSlot();
      if (skillSlot < 0 || skillSlot >= HERO_ROSTER.length) return null;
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
        if (cx >= 452 && cx <= 474 && cy >= 6 && cy <= 24) {
          return { kind: 'menu' };
        }
        const skillSlot = this.getActiveSkillSlot();
        if (skillSlot >= 0 && skillSlot < HERO_ROSTER.length) {
          const sk = this.getSkillFrameLayout();
          if (cy >= sk.py && cy <= sk.py + sk.h) {
            const info = HERO_ROSTER[skillSlot];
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
        const hoverItems = this.net?.isGuest() ? this.netItems : this.items;
        for (const item of hoverItems) {
          if (item.destroyed || (!item.kind && !(item instanceof Ent.Orb) && !this.net?.isGuest())) continue;
          const box = item.kind || this.net?.isGuest()
            ? { left: item.x + 8, right: item.x + 24, top: item.y + 8, bottom: item.y + 24 }
            : Col.getEntityAABB(item);
          if (wx >= box.left - 6 && wx <= box.right + 6 && wy >= box.top - 6 && wy <= box.bottom + 6) {
            const isLegend = item.legendary || item instanceof Ent.LegendaryItem;
            const info = window.SWItemInfo?.[item.kind];
            target = {
              kind: 'item',
              label: info?.label || (isLegend ? 'Legendary Relic' : 'Hero Orb'),
              desc: info?.desc || (isLegend ? 'Activates Cheats!' : 'Unlocks Next Hero'),
              color: info?.color || (isLegend ? '#ffe066' : '#7ef9ff'),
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
        const cardW = Math.max(108, Math.round(Math.max(target.label.length, target.desc.length) * 5.6 + 18));
        const cardH = 30;
        const boxX = Math.round(Math.max(4, Math.min(this.logicalW - cardW - 4, target.screenX - cardW / 2)));
        const boxY = Math.round(Math.max(4, target.screenY - cardH - 5));
        ctx.save();
        ctx.fillStyle = 'rgba(12, 16, 28, 0.90)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, cardW, cardH, 6);
        ctx.fill();
        ctx.strokeStyle = target.color;
        ctx.lineWidth = 1;
        ctx.stroke();
        this.drawShadowText(target.label, boxX + cardW / 2, boxY + 11, target.color, 'center', 'bold 8.5px system-ui, sans-serif');
        this.drawShadowText(target.desc, boxX + cardW / 2, boxY + 23, '#e2e8f0', 'center', '7.5px system-ui, sans-serif');
        ctx.restore();
        return;
      }
      if (target.kind === 'skill') {
        const cardW = Math.max(88, Math.round(target.label.length * 5.4 + 18));
        const cardH = 18;
        const boxX = Math.round(Math.max(4, Math.min(this.logicalW - cardW - 4, target.screenX - cardW / 2)));
        const boxY = Math.round(target.screenY - cardH - 5);
        ctx.save();
        ctx.fillStyle = 'rgba(12, 16, 28, 0.90)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, cardW, cardH, 5);
        ctx.fill();
        ctx.strokeStyle = target.skill === 'Z' ? '#ffe066' : '#7ef9ff';
        ctx.lineWidth = 1;
        ctx.stroke();
        this.drawShadowText(target.label, boxX + cardW / 2, boxY + 12, target.skill === 'Z' ? '#ffe066' : '#7ef9ff', 'center', 'bold 8.5px system-ui, sans-serif');
        ctx.restore();
        return;
      }
      if (target.kind === 'portrait') {
        const title = `${target.name}  Lv.${target.lvl || 1}`;
        const cardW = Math.max(82, Math.round(title.length * 5.4 + 18));
        const cardH = 18;
        const anchorX = Math.round(Math.max(4 + cardW * 0.375, Math.min(this.logicalW - cardW * 0.375 - 4, target.screenX)));
        const anchorY = Math.round(Math.max(cardH * 0.75 + 4, target.screenY - 6));
        ctx.save();
        ctx.translate(anchorX, anchorY);
        ctx.scale(0.75, 0.75);
        const boxX = -cardW / 2;
        const boxY = -cardH;
        ctx.fillStyle = 'rgba(12, 16, 28, 0.90)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, cardW, cardH, 5);
        ctx.fill();
        ctx.strokeStyle = '#7ef9ff';
        ctx.lineWidth = 1;
        ctx.stroke();
        this.drawShadowText(title, 0, boxY + 12, '#e0f2fe', 'center', 'bold 8.5px system-ui, sans-serif');
        ctx.restore();
        return;
      }

      // Overhead HUD card centered above world entity (75% size), clamped cleanly inside viewport
      const ownerObj = (this.isMultiplayer() && target.isHero && target.ent && target.ent.ownerId)
        ? this.mp.getPlayer(target.ent.ownerId)
        : null;
      const baseTitle = target.isHero ? `${target.name} Lv.${target.lvl || 1}` : target.name;
      const title = (this.isMultiplayer() && target.isHero)
        ? (ownerObj ? `${baseTitle} (${ownerObj.name})` : `${baseTitle} [Free]`)
        : baseTitle;
      const cardW = Math.max(96, Math.min(144, title.length * 6 + 22));
      const cardH = 28;
      const anchorX = Math.round(Math.max(4 + cardW * 0.375, Math.min(this.logicalW - cardW * 0.375 - 4, target.screenX)));
      let anchorY = Math.round(target.screenY - 6);
      if (anchorY - cardH * 0.75 < 4) anchorY = Math.round(Math.min(this.logicalH - 4, target.bottomY + 6 + cardH * 0.75));

      ctx.save();
      ctx.translate(anchorX, anchorY);
      ctx.scale(0.75, 0.75);
      const boxX = -cardW / 2;
      const boxY = -cardH;
      ctx.fillStyle = 'rgba(12, 16, 28, 0.88)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, cardW, cardH, 6);
      ctx.fill();
      ctx.strokeStyle = target.isHero ? '#38bdf8' : '#f87171';
      ctx.lineWidth = 1;
      ctx.stroke();

      this.drawShadowText(title, 0, boxY + 11, target.isHero ? '#bae6fd' : '#fecaca', 'center', 'bold 8.5px system-ui, sans-serif');

      const barX = boxX + 8;
      const curY = boxY + 15;
      const barW = cardW - 16;
      const barH = 8;
      const ratio = Math.max(0, Math.min(1, target.hp / target.hpMax));
      ctx.fillStyle = 'rgba(8, 10, 18, 0.9)';
      ctx.beginPath();
      ctx.roundRect(barX, curY, barW, barH, 3);
      ctx.fill();
      if (ratio > 0) {
        ctx.fillStyle = ratio > 0.55 ? '#22ff55' : ratio > 0.28 ? '#facc15' : '#ff3b3b';
        ctx.beginPath();
        ctx.roundRect(barX, curY, Math.max(2, Math.round(barW * ratio)), barH, 3);
        ctx.fill();
      }
      this.drawOutlinedText(`${target.hp}/${target.hpMax}`, 0, curY + 6, '#ffffff', 'center', 'bold 6px monospace');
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
      if (cx >= 452 && cx <= 474 && cy >= 6 && cy <= 24) return true;
      if (this.getActiveSkillSlot() >= 0) {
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
      if (this.showHud && cx >= 452 && cx <= 474 && cy >= 6 && cy <= 24) {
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
        for (const h of this.heroes) {
          if (h.dead) continue;
          const box = Col.getEntityAABB(h);
          if (wx >= box.left && wx <= box.right && wy >= box.top && wy <= box.bottom) {
            this.selectHero(h.slotIndex);
            return;
          }
        }
      }
    }

    saveProgress() {
      if (this.isMultiplayer()) return; // Never overwrite single-player save from a multiplayer match
      try {
        this.savedCharacters = this.characters;
        const data = {
          room: this.currentRoomName === 'MMRoom' ? 'TestRoom' : this.currentRoomName,
          characters: this.characters,
          highestUnlockedStage: this.highestUnlockedStage || 0,
          wingame: this.wingame,
          cheatAbilities: this.cheatAbilities,
          wizardBlue: this.wizardBlue,
          gold: this.gold,
          equipment: this.equipment,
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
        if (Number.isFinite(d.gold)) this.gold = Math.max(0, Math.floor(d.gold));
        if (d.equipment && this.equipment) {
          for (const key of Object.keys(this.equipment)) this.equipment[key] = d.equipment[key] === true;
        }
        if (typeof d.shakeOption === 'boolean') this.shakeOption = d.shakeOption;
        if (typeof d.characters === 'number') this.savedCharacters = Math.max(1, Math.min(6, d.characters));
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
      this.savedCharacters = 1;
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
