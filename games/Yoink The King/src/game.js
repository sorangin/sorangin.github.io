(function () {
  "use strict";

  const YTK = (window.YTK = window.YTK || {});
  const P = YTK.physics;
  const E = YTK.entities;
  const VIEW_W = YTK.VIEW_W;
  const VIEW_H = YTK.VIEW_H;

  function choose(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randRange(a, b) {
    return a + Math.random() * (b - a);
  }

  // =========================================================================
  // INPUT MANAGER
  // =========================================================================
  class InputManager {
    constructor(canvas) {
      this.canvas = canvas;
      this.keysDown = new Set();
      this.keysPressed = new Set();
      this.mouseDown = new Set();
      this.mousePressed = new Set();
      this.mouseViewX = VIEW_W / 2;
      this.mouseViewY = VIEW_H / 2;
      this.mouseWorldX = 575;
      this.mouseWorldY = 1015;
      this.wheelDelta = 0;
      this.anyKeyPressed = false;
      this.anyMousePressed = false;
      this.mp = null;

      // Computed per-tick flags (used in Solo mode; MP routes per-player via YTK.multiplayer)
      this.moveL = false;
      this.moveR = false;
      this.moveU = false;
      this.moveD = false;
      this.moveL2 = false;
      this.moveR2 = false;
      this.moveU2 = false;
      this.moveD2 = false;
      this.action1 = false;
      this.action2 = false;
      this.action1hold = false;
      this.action2hold = false;
      this.mouseAction1 = false;
      this.confirm = false;
      this.use = false;
      this.shiftPressed = false;

      this._bind();
    }

    _bind() {
      const preventCodes = new Set([
        "Space",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Tab",
      ]);

      window.addEventListener("keydown", (e) => {
        // Let HTML text inputs (online name / invite URL) handle keystrokes normally
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        YTK.audio.unlock();
        if (preventCodes.has(e.code)) e.preventDefault();
        if (this.mp && this.mp.onKeyDown(e)) {
          return;
        }
        if (!e.repeat) {
          this.keysPressed.add(e.code);
          this.anyKeyPressed = true;
        }
        this.keysDown.add(e.code);
      });

      window.addEventListener("keyup", (e) => {
        if (this.mp) this.mp.onKeyUp(e);
        this.keysDown.delete(e.code);
      });

      window.addEventListener("blur", () => {
        if (this.mp) this.mp.clearRawKeys();
        this.keysDown.clear();
        this.mouseDown.clear();
      });

      const updatePointerPos = (clientX, clientY) => {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          this.mouseViewX = ((clientX - rect.left) / rect.width) * VIEW_W;
          this.mouseViewY = ((clientY - rect.top) / rect.height) * VIEW_H;
        }
      };

      this.canvas.addEventListener("mousemove", (e) => updatePointerPos(e.clientX, e.clientY));
      this.canvas.addEventListener("mousedown", (e) => {
        YTK.audio.unlock();
        updatePointerPos(e.clientX, e.clientY);
        if (e.button === 0 && YTK.app && YTK.app.tryTapPortrait(this.mouseViewX, this.mouseViewY)) {
          e.preventDefault();
          return;
        }
        this.mouseDown.add(e.button);
        this.mousePressed.add(e.button);
        this.anyMousePressed = true;
      });
      this.canvas.addEventListener(
        "touchstart",
        (e) => {
          if (!e.touches || !e.touches.length) return;
          const t = e.touches[0];
          YTK.audio.unlock();
          updatePointerPos(t.clientX, t.clientY);
          if (YTK.app && YTK.app.tryTapPortrait(this.mouseViewX, this.mouseViewY)) {
            e.preventDefault();
            return;
          }
          e.preventDefault();
          this.mouseDown.add(0);
          this.mousePressed.add(0);
          this.anyMousePressed = true;
        },
        { passive: false }
      );
      window.addEventListener("touchend", () => {
        this.mouseDown.delete(0);
      });
      window.addEventListener("mouseup", (e) => {
        this.mouseDown.delete(e.button);
      });
      this.canvas.addEventListener("contextmenu", (e) => {
        e.preventDefault();
      });
      this.canvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          this.wheelDelta += e.deltaY;
        },
        { passive: false }
      );
    }

    snapshotTick(camX, camY) {
      this.mouseWorldX = camX + this.mouseViewX;
      this.mouseWorldY = camY + this.mouseViewY;
      const tc = YTK.touchInput || null;
      const tp = YTK.touchPressed || null;

      // Solo controls: WASD, Arrow keys, and mobile touch controls all work together
      this.moveL = this.keysDown.has("KeyA") || this.keysDown.has("ArrowLeft") || !!(tc && tc.left);
      this.moveR = this.keysDown.has("KeyD") || this.keysDown.has("ArrowRight") || !!(tc && tc.right);
      this.moveU = this.keysDown.has("KeyW") || this.keysDown.has("ArrowUp") || !!(tc && tc.up);
      this.moveD = this.keysDown.has("KeyS") || this.keysDown.has("ArrowDown") || !!(tc && tc.down);

      this.moveL2 = this.keysPressed.has("KeyA") || this.keysPressed.has("ArrowLeft") || !!(tp && tp.has("left"));
      this.moveR2 = this.keysPressed.has("KeyD") || this.keysPressed.has("ArrowRight") || !!(tp && tp.has("right"));
      this.moveU2 = this.keysPressed.has("KeyW") || this.keysPressed.has("ArrowUp") || !!(tp && tp.has("up"));
      this.moveD2 = this.keysPressed.has("KeyS") || this.keysPressed.has("ArrowDown") || !!(tp && tp.has("down"));

      this.mouseAction1 = this.mousePressed.has(0);
      this.action1 = this.keysPressed.has("KeyZ") || this.mouseAction1 || !!(tp && tp.has("primary"));
      this.action2 = this.keysPressed.has("KeyX") || this.mousePressed.has(2) || !!(tp && tp.has("secondary"));
      this.action1hold = this.keysDown.has("KeyZ") || this.mouseDown.has(0) || !!(tc && tc.primary);
      this.action2hold = this.keysDown.has("KeyX") || this.mouseDown.has(2) || !!(tc && tc.secondary);
      this.confirm =
        this.keysPressed.has("Space") || this.keysPressed.has("Enter") || this.keysPressed.has("KeyZ");
      this.use = this.keysPressed.has("KeyC") || !!(tp && tp.has("use"));
      this.shiftPressed = this.keysPressed.has("ShiftLeft") || this.keysPressed.has("ShiftRight");
      this.hasMouse = true;
    }

    consumeTick() {
      this.keysPressed.clear();
      this.mousePressed.clear();
      if (YTK.touchPressed) YTK.touchPressed.clear();
      this.wheelDelta = 0;
      this.anyKeyPressed = false;
      this.anyMousePressed = false;
    }

    pressed(code) {
      return this.keysPressed.has(code);
    }

    down(code) {
      return this.keysDown.has(code);
    }
  }

  // =========================================================================
  // BATTLE WORLD (TestRoom port + bugfixes)
  // =========================================================================
  class World {
    constructor(input, settings, mp = null) {
      this.input = input;
      this.settings = settings;
      this.mp = mp;
      const room = window.YTK_DATA.room;
      this.width = room.width;
      this.height = room.height;

      this.phys = new P.PhysicsWorld();
      this.roomAssets = [];
      this.darkness = [];
      this.doors = [];
      this.trapdoors = [];
      this.bridges = [];
      this.bridgeTargets = [];
      this.cranks = [];
      this.torches = [];
      this.gators = [];
      this.blimps = [];
      this.flags = [];
      this.overlays = [];
      this.clouds = [];
      this.enemies = [];
      this.playerProjectiles = [];
      this.enemyProjectiles = [];
      this.dummyArrows = [];
      this.xpFloats = [];

      this.msm = null;
      this.archer = null;
      this.rogue = null;
      this.mage = null;
      this.allPlayers = [];
      this.kingR = null;
      this.kingB = null;
      this.boulder = null;
      this.oil = null;
      this.castleL = null;
      this.castleR = null;
      this.spawner = { x: 2840, y: 1025, alarm0: 450 };

      this.camX = 0;
      this.camY = 300;

      // Global gameplay state (mirrors oController Create_0)
      this.g = {
        SMHp: 4,
        SMHpMax: 4,
        ArcherHp: 3,
        ArcherHpMax: 3,
        RogueHp: 3,
        RogueHpMax: 3,
        RogueEng: 200,
        RogueEngMax: 200,
        RogueXp: 0,
        RogueXpMax: 15,
        RogueLvl: 1,
        MageHp: 3,
        MageHpMax: 3,
        MageMana: 100,
        MageManaMax: 100,
        MageXp: 0,
        MageXpMax: 15,
        MageLvl: 1,
        SMEng: 300,
        SMEngMax: 300,
        SMEngRecover: 0,
        SMImgSpd: 1,
        SMRespawn: 0,
        ArchRespawn: 0,
        RogueRespawn: 0,
        MageRespawn: 0,
        selected: 0,
        chars: 4,
        onscreentext: 0,
        onscreentexttype: 0,
        captureR: 0,
        captureB: 0,
        p1score: 0,
        p2score: 0,
        goal: settings.goal || 3,
        bridgeL: 0,
        bridgeR: 0,
        crankL: 0,
        crankR: 0,
        ArchCharge: 0,
        ArcherChargeMax: 0.5,
        ArchCharge2: 0,
        aim: 0,
        ArcherBowLvl: 1,
        ArcherBowXp: 0,
        ArcherBowXpMax: 15,
        SMSwordLvl: 1,
        SMSwordXp: 0,
        SMSwordXpMax: 15,
        CanOfOil: 0,
        kingRx: 129,
        kingRy: 922,
        kingBx: 4269,
        kingBy: 919,
        Oilx: 2100,
        Oily: 1650,
        text: 0,
        xx: 0,
        yy: 0,
      };

      this.HSM = 1.2;
      this.HArch = 1;
      this.HRogue = 1;
      this.HMage = 1;
      this.cursor = 0;
      this.mouseHover = null;
      this.inRangeInteractables = new Set();
      this.mousedoor = 0;
      this.trapdoor = 0;
      this.mousecrank = 0;
      this.mousecroc = 0;
      this.mousetorch = 0;
      this.mousebridgetarget = 0;
      this.mouseflag = 0;

      this.onScreenTextTimer = -1;
      this.oilRespawnTimer = -1;
      this.cloudAlarm = 200;
      this.kingRespawnR = -1;
      this.kingRespawnB = -1;
      this.autoSwitchDelay = -1;
      this.bats = [];
      this.secretHeal = null;
      this.torchSecretTriggered = false;
      this.cargos = [];
      this.stalactites = [
        new E.Stalactite(1350, 1394),
        new E.Stalactite(1820, 1394),
        new E.Stalactite(2620, 1394),
        new E.Stalactite(3080, 1394),
      ];
      this.smokeCache = new E.SmokeCache(1480, 1650);
      this.smokeClouds = [];
      // Drifting tailwind zone in sky (Feature #4)
      this.windGust = { x: 2200, y: 260, halfW: 260, dir: 1, strength: 1.5, timer: 420, phase: 0 };

      this.charPointer = { timer: 0, rot: 1, frame: 0 };
      this.viewports = [];
      this.matchEnd = null; // { winner, reason, message }
      this.spectateTargetId = null; // null = free-pan camera, else PlayerSlot.id

      this._buildFromRoom(room);
    }

    getUnitInput(unit) {
      if (this.mp) return this.mp.getUnitInput(this, unit);
      return this.allPlayers[this.g.selected] === unit ? this.input : YTK.multiplayer.NULL_INPUT;
    }

    _buildFromRoom(room) {
      // Decorative room assets
      for (const a of room.assets) {
        const sp = window.YTK_DATA.sprites[a.sprite];
        this.roomAssets.push({
          sprite: a.sprite,
          depth: a.depth,
          x: a.x,
          y: a.y,
          sx: a.sx,
          sy: a.sy,
          rot: a.rot,
          anim: sp && sp.frames.length > 1,
          fps: sp ? (sp.spdType === 1 ? sp.spd * 60 : sp.spd) : 0,
          frameCount: sp ? sp.frames.length : 1,
          frame: 0,
        });
      }

      // Room instances
      for (const inst of room.instances) {
        const o = inst.obj;
        if (o === "oGround") {
          this.phys.grounds.push({ box: P.getSpriteBox("sGroundMask", inst.x, inst.y, inst.sx, inst.sy) });
        } else if (o === "oRamp") {
          this.phys.ramps.push({
            sx: inst.sx,
            sy: inst.sy,
            box: P.getSpriteBox("sRampMask", inst.x, inst.y, inst.sx, inst.sy),
          });
        } else if (o === "oLadder") {
          this.phys.ladders.push({
            x: inst.x,
            y: inst.y,
            box: P.getSpriteBox("sLadderMask", inst.x, inst.y, inst.sx, inst.sy),
          });
        } else if (o === "oBoulderMask") {
          this.phys.boulderMasks.push({
            solid: true,
            box: P.getSpriteBox("sGroundMask", inst.x, inst.y, inst.sx, inst.sy),
          });
        } else if (o === "oGhostPlatform") {
          this.phys.ghostPlatforms.push({
            box: P.getSpriteBox("sGhostPlatform", inst.x, inst.y, inst.sx, inst.sy),
          });
        } else if (o === "oDarkness") {
          this.darkness.push({
            x: inst.x,
            y: inst.y,
            sx: inst.sx,
            sy: inst.sy,
            depth: inst.depth,
            visible: true,
            box: P.getSpriteBox("sDarkness", inst.x, inst.y, inst.sx, inst.sy),
          });
        } else if (o === "oDoor") {
          const d = new E.Door(inst.x, inst.y, inst.sx, inst.sy, inst.depth);
          this.doors.push(d);
          this.phys.doors.push(d);
        } else if (o === "oTrapdoor") {
          const td = new E.Trapdoor(inst.x, inst.y, inst.sx, inst.sy, inst.depth);
          this.trapdoors.push(td);
          this.phys.trapdoors.push(td);
        } else if (o === "oBridge") {
          const br = new E.Bridge(inst.x, inst.y, inst.sx, inst.sy, inst.depth);
          this.bridges.push(br);
          this.phys.bridges.push(br);
        } else if (o === "oBridgeChain") {
          this.roomAssets.push({
            sprite: "sBridgeChain",
            depth: inst.depth,
            x: inst.x,
            y: inst.y,
            sx: inst.sx,
            sy: inst.sy,
            rot: inst.rot,
            anim: false,
            fps: 0,
            frameCount: 1,
            frame: 0,
          });
        } else if (o === "oBridgeTarget") {
          this.bridgeTargets.push(new E.BridgeTarget(inst.x, inst.y, inst.sx, inst.sy, inst.rot, inst.depth));
        } else if (o === "oCrank") {
          this.cranks.push(new E.Crank(inst.x, inst.y, inst.sx, inst.sy, inst.depth));
        } else if (o === "oBoulder") {
          this.boulder = new E.Boulder(inst.x, inst.y, inst.depth);
        } else if (o === "oTorch") {
          this.torches.push(new E.Torch(inst.x, inst.y, inst.depth));
        } else if (o === "oOil") {
          this.oil = new E.OilCan(inst.x, inst.y, inst.depth);
          this.g.Oilx = inst.x;
          this.g.Oily = inst.y;
        } else if (o === "oGator") {
          this.gators.push(new E.Gator(inst.x, inst.y, inst.depth));
        } else if (o === "oBlimpR" || o === "oBlimpB") {
          const bl = new E.Blimp(o, inst.x, inst.y, inst.depth);
          this.blimps.push(bl);
          this.phys.blimps.push(bl);
        } else if (o === "oFlag") {
          this.flags.push(new E.Flag(inst.x, inst.y, inst.sx, inst.sy, inst.depth));
        } else if (o === "oCastleL") {
          this.castleL = new E.FadeOverlay("oCastleL", inst.x, inst.y, "sCastleL", inst.depth, 1);
          this.overlays.push(this.castleL);
        } else if (o === "oCastleR") {
          this.castleR = new E.FadeOverlay("oCastleR", inst.x, inst.y, "sCastleR", inst.depth, 1);
          this.overlays.push(this.castleR);
        } else if (o === "oCastleRoof2L") {
          this.overlays.push(new E.FadeOverlay("oCastleRoof2L", inst.x, inst.y, "sCastleRoof2L", inst.depth, 1));
        } else if (o === "oCastleRoof2R") {
          this.overlays.push(new E.FadeOverlay("oCastleRoof2R", inst.x, inst.y, "sCastleRoof2R", inst.depth, 1));
        } else if (o === "oTree") {
          this.overlays.push(new E.FadeOverlay("oTree", inst.x, inst.y, "sTree", inst.depth, 1));
        } else if (o === "oDirtL" || o === "oDirtR") {
          const ov = new E.FadeOverlay(o, inst.x, inst.y, o === "oDirtL" ? "sDirtL" : "sDirtR", inst.depth, 1);
          this.overlays.push(ov);
        } else if (o === "oMSM") {
          this.msm = new E.Player("oMSM", inst.x, inst.y);
        } else if (o === "oMArcher") {
          this.archer = new E.Player("oMArcher", inst.x, inst.y);
        } else if (o === "oKingR") {
          this.kingR = new E.King("oKingR", inst.x, inst.y);
          this.g.kingRx = inst.x;
          this.g.kingRy = inst.y;
        } else if (o === "oKingB") {
          this.kingB = new E.King("oKingB", inst.x, inst.y);
          this.g.kingBx = inst.x;
          this.g.kingBy = inst.y;
        } else if (o === "oESM" || o === "oESM2" || o === "oEArch") {
          this.enemies.push(new E.Enemy(o, inst.x, inst.y));
        } else if (o === "oESpawner") {
          this.spawner.x = inst.x;
          this.spawner.y = inst.y;
        }
      }

      this.dirtOverlays = this.overlays.filter((ov) => ov.kind === "oDirtL" || ov.kind === "oDirtR");

      // Ensure every ladder top has a one-way ghost platform so units can walk across instead of falling back down
      for (const ld of this.phys.ladders) {
        const lb = ld.box;
        const hasGhost = this.phys.ghostPlatforms.some(
          (gp) => gp.box.left <= lb.right && gp.box.right >= lb.left && Math.abs(gp.box.top - lb.top) < 24
        );
        if (!hasGhost) {
          this.phys.ghostPlatforms.push({
            box: { left: lb.left - 24, top: lb.top, right: lb.right + 24, bottom: lb.top + 14 },
          });
        }
      }
      const treeOv = this.overlays.find((ov) => ov.kind === "oTree");
      this.treeBox = treeOv ? treeOv.box : null;
      const bushAst = this.roomAssets.find((a) => a.sprite === "sBush");
      this.bushBox = bushAst ? P.getSpriteBox("sBush", bushAst.x, bushAst.y, bushAst.sx, bushAst.sy) : null;

      // Difficulty preset (Easy | Normal | Hard)
      const diff = this.settings.difficulty || "Normal";
      this.diffCfg =
        diff === "Easy"
          ? { maxEnemies: 10, spawnMin: 520, spawnMax: 650, hpMult: 0.75 }
          : diff === "Hard"
          ? { maxEnemies: 20, spawnMin: 260, spawnMax: 340, hpMult: 1.35 }
          : { maxEnemies: 15, spawnMin: 400, spawnMax: 500, hpMult: 1.0 };

      // Mode driven by MultiplayerManager (solo | coop_local | versus_local)
      const isVersus = !!(this.mp && this.mp.isVersus());
      this.mode = this.mp ? this.mp.mode : "solo";

      // Spawn Left (Red) Castle 4-unit team (supports any class mix, independent per-unit stats!)
      const defaultTeam = ["oMSM", "oMArcher", "oMRogue", "oMMage"];
      const leftTeam =
        Array.isArray(this.settings.team) && this.settings.team.length === 4 ? this.settings.team : defaultTeam;
      const baseX = this.msm ? this.msm.x : 575;
      const baseY = this.msm ? this.msm.y : 1015;
      const leftUnits = leftTeam.map((kind, i) => {
        return new E.Player(kind, baseX - i * 36, baseY, { castle: "left", slot: i, id: `L${i}` });
      });

      if (isVersus) {
        // Spawn Right (Blue) Castle 4-unit team for castle-vs-castle PvP (no AI enemies!)
        const rightTeam =
          Array.isArray(this.settings.rightTeam) && this.settings.rightTeam.length === 4
            ? this.settings.rightTeam
            : defaultTeam;
        const rightUnits = rightTeam.map((kind, i) => {
          return new E.Player(kind, 3825 + i * 36, 1015, { castle: "right", slot: i, id: `R${i}` });
        });
        this.allPlayers = [...leftUnits, ...rightUnits];
        this.enemies = [];
      } else {
        this.allPlayers = leftUnits;
        // Apply difficulty HP scaling to initial enemies
        for (const en of this.enemies) {
          en.hp = Math.max(1, Math.round(en.hp * this.diffCfg.hpMult));
          en.hpmax = en.hp;
        }
      }

      this.msm = leftUnits.find((p) => p.kind === "oMSM") || leftUnits[0];
      this.archer = leftUnits.find((p) => p.kind === "oMArcher") || leftUnits[0];
      this.rogue = leftUnits.find((p) => p.kind === "oMRogue") || null;
      this.mage = leftUnits.find((p) => p.kind === "oMMage") || null;

      // Initial clouds (oCloudGenerator Create_0)
      const cloudPos = [
        [10, 70],
        [4000, 270],
        [700, 40],
        [3400, 150],
        [2300, 40],
        [1900, 400],
        [1000, 700],
        [2800, 620],
      ];
      for (const [cx, cy] of cloudPos) {
        this.clouds.push(new E.Cloud(cx, cy));
      }

      // Assign initial unit claims via the host-authoritative claim referee (skip on online guest mirror)
      if (this.mp && !this.mp.isOnlineGuest()) {
        this.mp.onWorldEntered(this);
      }

      // Setup dynamic split-screen viewports for local 2P, 3P, or 4P (2v2):
      // 2P: 1920x540 top/bottom (full horizontal sightline)
      // 3P: 1920x540 top + two 960x540 bottom quadrants
      // 4P: 2x2 grid of 960x540 quadrants
      this.viewports = [];
      if (this.mp && this.mp.isLocalSplitScreen()) {
        const players = this.mp.players;
        const count = players.length;
        const vpH = VIEW_H / 2;
        const layouts =
          count <= 2
            ? [
                { x: 0, y: 0, w: VIEW_W, h: vpH },
                { x: 0, y: vpH, w: VIEW_W, h: vpH },
              ]
            : count === 3
            ? [
                { x: 0, y: 0, w: VIEW_W, h: vpH },
                { x: 0, y: vpH, w: VIEW_W / 2, h: vpH },
                { x: VIEW_W / 2, y: vpH, w: VIEW_W / 2, h: vpH },
              ]
            : [
                { x: 0, y: 0, w: VIEW_W / 2, h: vpH },
                { x: VIEW_W / 2, y: 0, w: VIEW_W / 2, h: vpH },
                { x: 0, y: vpH, w: VIEW_W / 2, h: vpH },
                { x: VIEW_W / 2, y: vpH, w: VIEW_W / 2, h: vpH },
              ];
        for (let i = 0; i < count; i++) {
          const p = players[i];
          const lay = layouts[i] || layouts[layouts.length - 1];
          const unit = this.mp.getClaimedUnit(this, p);
          const fx = unit ? unit.x : p.castle === "right" ? 3825 : 575;
          const fy = unit ? unit.y : 1015;
          const vp = {
            x: lay.x,
            y: lay.y,
            w: lay.w,
            h: lay.h,
            camX: Math.max(0, Math.min(this.width - lay.w, fx - lay.w / 2)),
            camY: Math.max(0, Math.min(this.height - lay.h, fy - lay.h / 2)),
            player: p,
          };
          p.viewport = vp;
          this.viewports.push(vp);
        }
        this.camX = this.viewports[0] ? this.viewports[0].camX : 0;
        this.camY = this.viewports[0] ? this.viewports[0].camY : 300;
      } else {
        // Snap initial camera onto local player's castle / unit (or midfield for spectators)
        const myP = this.mp && this.mp.isOnline() ? this.mp.players.find((p) => p.isLocal) : null;
        const myU = myP ? this.mp.getClaimedUnit(this, myP) : null;
        const focus =
          myU ||
          (myP && myP.isSpectator
            ? { x: this.width / 2, y: 920 }
            : myP && myP.castle === "right"
            ? { x: 3825, y: 1015 }
            : this.allPlayers[0]);
        if (focus) {
          this.camX = Math.max(0, Math.min(this.width - VIEW_W, focus.x - VIEW_W / 2));
          this.camY = Math.max(0, Math.min(this.height - VIEW_H, focus.y - VIEW_H / 2));
        }
      }
    }

    isPlayerHidden(pl, observer = null) {
      if (!pl || pl.dead !== 0) return false;
      const box = pl.getBox();
      if (this.treeBox && P.boxesOverlap(box, this.treeBox)) {
        // An observer who is also up inside the tree can see the player!
        const observerInTree = observer && P.boxesOverlap(observer.getBox(), this.treeBox);
        if (!observerInTree) return true;
      }
      if (this.bushBox && pl.maskSprite === "sMaskDuck" && P.boxesOverlap(box, this.bushBox)) return true;
      for (const sc of this.smokeClouds) {
        if (Math.hypot(pl.x - sc.x, pl.y - sc.y) < sc.radius) return true;
      }
      return false;
    }

    isEnemyHiddenByFog(en) {
      if (!en || en.dead !== 0) return false;
      const eBox = en.getBox();
      // Hidden underground when dirt overlay is opaque
      if (this.dirtOverlays && this.dirtOverlays.length > 0 && this.dirtOverlays[0].show >= 0.92) {
        for (const d of this.dirtOverlays) {
          if (P.boxesOverlap(eBox, d.box)) return true;
        }
      }
      // Hidden inside closed enemy castle overlay
      if (this.castleR && this.castleR.show >= 0.92 && P.boxesOverlap(eBox, this.castleR.box)) {
        return true;
      }
      return false;
    }

    // Shared fog-of-war check for Online Versus (used by Host screen, Host minimap, and guest snapshots).
    // Spectators & Co-op always see everything.
    isUnitVisibleTo(u, viewerCastle) {
      if (!u || !viewerCastle || viewerCastle === "spectator" || u.castle === viewerCastle) return true;

      const viewers = this.allPlayers.filter((v) => v.castle === viewerCastle && v.dead === 0);
      const uHiddenEnv = !!(u.touchDirt || this.isPlayerHidden(u));
      const enemyCastleObj = viewerCastle === "left" ? this.castleR : this.castleL;
      const inEnemyCastle = !!(
        enemyCastleObj &&
        enemyCastleObj.box &&
        u.x >= enemyCastleObj.box.left &&
        u.x <= enemyCastleObj.box.right &&
        u.y >= enemyCastleObj.box.top &&
        u.y <= enemyCastleObj.box.bottom
      );

      // Out in the open (not underground, not in tree/bush, not inside enemy castle) -> visible!
      if (!uHiddenEnv && !inEnemyCastle) return true;

      for (const v of viewers) {
        const dist = Math.hypot(v.x - u.x, v.y - u.y);
        if (u.touchDirt) {
          if (v.touchDirt && dist < 850) return true;
          continue;
        }
        if (this.isPlayerHidden(u)) {
          if (dist < 420 && this.phys.hasLOS(v.x, v.y, u.x, u.y, null)) return true;
          continue;
        }
        if (inEnemyCastle) {
          const vInEnemy =
            enemyCastleObj &&
            enemyCastleObj.box &&
            v.x >= enemyCastleObj.box.left &&
            v.x <= enemyCastleObj.box.right &&
            v.y >= enemyCastleObj.box.top &&
            v.y <= enemyCastleObj.box.bottom;
          if (vInEnemy || (dist < 900 && this.phys.hasLOS(v.x, v.y, u.x, u.y, null))) return true;
        }
      }
      return false;
    }

    findNearestDoor(x, y) {
      let best = null;
      let bestD = Infinity;
      for (const d of this.doors) {
        const dist = Math.hypot(d.x - x, d.y - y);
        if (dist < bestD) {
          bestD = dist;
          best = d;
        }
      }
      return best;
    }

    isTouchingGator(box) {
      for (const g of this.gators) {
        if (P.boxesOverlap(box, g.getBox())) return true;
      }
      return false;
    }

    spawnAttackMask(x, y, owner) {
      const m = new E.PlayerAttackObj("oAttkMask", x, y);
      m.right = owner ? owner.right : 1;
      m.ownerUnit = owner || null;
      m.ownerCastle = owner ? owner.castle : "left";
      this.playerProjectiles.push(m);
      return m;
    }

    spawnPlayerArrow(x, y, tx, ty, speed, isFire, owner = null) {
      const a = new E.PlayerAttackObj("oMArrow", x, y);
      if (isFire) a.sprite = "sMFArrow";
      a.ownerUnit = owner;
      a.ownerCastle = owner ? owner.castle : "left";
      const dx = tx - x;
      const dy = ty - y;
      const dist = Math.hypot(dx, dy) || 1;
      a.hspeed = (dx / dist) * speed;
      a.vspeed = (dy / dist) * speed;
      a.angle = E.pointDirDeg(x, y, tx, ty);
      YTK.audio.playSfx("sndArrowFire");
      this.playerProjectiles.push(a);
      return a;
    }

    spawnMageFirebolt(x, y, tx, ty, isBig = false, owner = null) {
      const fb = new E.PlayerAttackObj("oMFirebolt", x, y);
      fb.ownerUnit = owner;
      fb.ownerCastle = owner ? owner.castle : "left";
      fb.attktype = isBig ? 8 : 0;
      if (isBig) {
        fb.sx = 1.6;
        fb.sy = 1.6;
      }
      const dx = tx - x;
      const dy = ty - y;
      const dist = Math.hypot(dx, dy) || 1;
      const spd = isBig ? 13 : 11.5;
      fb.hspeed = (dx / dist) * spd;
      fb.vspeed = (dy / dist) * spd;
      fb.angle = E.pointDirDeg(x, y, tx, ty);
      YTK.audio.playSfx("sndFire");
      this.playerProjectiles.push(fb);
      return fb;
    }

    spawnDummyArrow(src) {
      this.dummyArrows.push(new E.DummyArrow(src));
    }

    spawnEnemyAttackMask(x, y, yscale = 1) {
      const m = new E.EnemyAttackObj("oEAttk", x, y);
      m.sy = yscale;
      this.enemyProjectiles.push(m);
      return m;
    }

    spawnEnemyArrow(x, y, tx, ty, arc = null) {
      const a = new E.EnemyAttackObj("oEArrow", x, y);
      a.attktype = 5;
      if (arc) {
        a.hspeed = arc.vx;
        a.vspeed = arc.vy;
        a.angle = E.pointDirDeg(0, 0, arc.vx, arc.vy);
      } else {
        const dx = tx - x;
        const dy = ty - y;
        const dist = Math.hypot(dx, dy) || 1;
        a.hspeed = (dx / dist) * 16;
        a.vspeed = (dy / dist) * 16;
        a.angle = E.pointDirDeg(x, y, tx, ty);
      }
      YTK.audio.playSfx("sndArrowFire");
      this.enemyProjectiles.push(a);
      return a;
    }

    spawnEnemyBomb(x, y, arc) {
      const b = new E.EnemyAttackObj("oEBomb", x, y);
      b.hspeed = arc.vx;
      b.vspeed = arc.vy;
      YTK.audio.playSfx("sndSwing1");
      this.enemyProjectiles.push(b);
      return b;
    }

    spawnEnemyNet(x, y, arc) {
      const n = new E.EnemyAttackObj("oENetProj", x, y);
      n.hspeed = arc.vx;
      n.vspeed = arc.vy;
      n.sx = 1.65;
      n.sy = 1.65;
      YTK.audio.playSfx("sndSwing1");
      this.enemyProjectiles.push(n);
      return n;
    }

    checkEnemyNetHit(net) {
      const nBox = net.getBox();
      // Closed doors block nets harmlessly
      for (const d of this.doors) {
        if (d.open === 0 && d.hp > 0 && P.boxesOverlap(nBox, d.closedBox)) {
          return true;
        }
      }
      for (const pl of this.allPlayers) {
        if (
          pl.dead === 0 &&
          pl.castle === "left" &&
          !(pl.netTrapped > 0) &&
          !pl.ridingBlimp &&
          P.boxesOverlap(nBox, pl.getBox())
        ) {
          pl.netTrapped = 3; // 3 attack mashes to slash free
          pl.netTimer = 420; // safety auto-expire (~7s)
          pl.hspeed = 0;
          YTK.audio.playSfx("sndSwordHit2");
          return true;
        }
      }
      return false;
    }

    checkEnemyBombHit(bomb) {
      const bBox = P.getSpriteBox("sAttkMask", bomb.x, bomb.y, 1.5, 1.5);
      for (const d of this.doors) {
        if (d.open === 0 && d.hp > 0 && d.left === 1 && P.boxesOverlap(bBox, d.closedBox)) {
          return true;
        }
      }
      for (const pl of this.allPlayers) {
        if (pl.dead === 0 && pl.castle === "left" && P.boxesOverlap(bBox, pl.getBox())) {
          return true;
        }
      }
      return false;
    }

    detonateEnemyBomb(bomb) {
      YTK.audio.playSfx("sndFire");
      for (const d of this.doors) {
        if (d.open === 0 && d.hp > 0 && d.left === 1 && Math.abs(d.x - bomb.x) < 110 && Math.abs(d.y - bomb.y) < 120) {
          d.hp = Math.max(0, d.hp - 2);
        }
      }
      for (const pl of this.allPlayers) {
        if (
          pl.dead === 0 &&
          pl.castle === "left" &&
          Math.hypot(pl.x - bomb.x, pl.y - bomb.y) < 92 &&
          this.phys.hasLOS(bomb.x, bomb.y, pl.x, pl.y, null)
        ) {
          pl.takeDamage(this, 1);
          pl.hspeed = (pl.x >= bomb.x ? 1 : -1) * 7;
          pl.vspeed = -6;
        }
      }
    }

    spawnXP(x, y) {
      this.xpFloats.push(new E.XPFloat(x, y));
    }

    checkPlayerProjectileHits(proj) {
      if (proj.dead !== 0) return false;
      const pBox = proj.getBox();
      const g = this.g;
      const owner = proj.ownerUnit || this.msm;
      const ownerCastle = proj.ownerCastle || (owner ? owner.castle : "left");
      const targetDoorLeft = ownerCastle === "right" ? 1 : 0;

      // 0. Slice away incoming enemy nets in mid-air!
      for (const ep of this.enemyProjectiles) {
        if (ep.kind === "oENetProj" && ep.dead === 0 && P.boxesOverlap(pBox, ep.getBox())) {
          ep.dead = 1;
          ep.destroy = true;
          if (proj.kind === "oMArrow" || proj.kind === "oMFirebolt") proj.dead = 1;
          if (owner) owner.gainXp(1);
          YTK.audio.playSfx("sndSwordHit1");
          return true;
        }
      }

      // 0b. Hit hanging stalactites (#5), cracked Smoke Bomb cache (#8), or flying blimp balloons (#2)!
      for (const st of this.stalactites) {
        if (st.state === 0 && P.boxesOverlap(pBox, st.getBox())) {
          st.trigger();
          if (proj.kind === "oMArrow" || proj.kind === "oMFirebolt") proj.dead = 1;
          return true;
        }
      }
      if (this.smokeCache && this.smokeCache.state === 0 && P.boxesOverlap(pBox, this.smokeCache.getHoverBox())) {
        this.smokeCache.hit();
        if (proj.kind === "oMArrow" || proj.kind === "oMFirebolt") proj.dead = 1;
        return true;
      }
      if (proj.kind === "oMArrow" || proj.kind === "oMFirebolt") {
        for (const bl of this.blimps) {
          if (bl.high !== 1) continue;
          const blCastle = bl.kind === "oBlimpB" ? "right" : "left";
          if (ownerCastle === blCastle) continue; // Don't accidentally pop your own blimp!
          if (P.boxesOverlap(pBox, bl.getBalloonHitBox())) {
            const isFire = proj.sprite === "sMFArrow" || proj.kind === "oMFirebolt";
            bl.puncture(isFire ? 2 : 1);
            proj.dead = 1;
            return true;
          }
        }
      }

      // 1. Bridge targets (arrows & attacks toggle drawbridge)
      for (const bt of this.bridgeTargets) {
        if (P.boxesOverlap(pBox, bt.box)) {
          if (bt.left === 1) g.bridgeL = g.bridgeL ? 0 : 1;
          else g.bridgeR = g.bridgeR ? 0 : 1;
          proj.dead = 1;
          YTK.audio.playSfx("sndBridge");
          return true;
        }
      }

      // 2. Doors (closed doors block; opposing castle's door takes 1 dmg)
      for (const d of this.doors) {
        if (d.open === 0 && d.hp > 0 && P.boxesOverlap(pBox, d.closedBox)) {
          proj.dead = 1;
          if (d.left === targetDoorLeft) {
            d.hp -= 1;
            if (proj.kind === "oAttkMask") {
              YTK.audio.playSfx(choose(["sndSwordHit1", "sndSwordHit2", "sndSwordHit3"]));
            }
          }
          return true;
        }
      }

      // 3. Red King easter egg (angry dialogue when hit by friendly Left-castle unit)
      if (ownerCastle === "left" && this.kingR && g.captureR === 0 && P.boxesOverlap(pBox, this.kingR.getBox())) {
        proj.dead = 1;
        const kr = this.kingR;
        if (kr.kingtalk === 0 && !YTK.audio.isPlaying("sndKingMad3")) {
          YTK.audio.playSfx("sndKingMad1");
          kr.kingtalk = 1;
        } else if (kr.kingtalk === 1 && !YTK.audio.isPlaying("sndKingMad1")) {
          YTK.audio.playSfx("sndKingMad2");
          kr.kingtalk = 2;
        } else if (kr.kingtalk === 2 && !YTK.audio.isPlaying("sndKingMad2")) {
          YTK.audio.playSfx("sndKingMad3");
          kr.kingtalk = 0;
        }
        return true;
      }

      // 4. Opposing castle player units (Versus mode PvP, no friendly fire)
      if (this.mp && this.mp.isVersus()) {
        for (const pl of this.allPlayers) {
          if (pl.dead === 0 && pl.castle !== ownerCastle && P.boxesOverlap(pBox, pl.getBox())) {
            let dmg = 1;
            if (proj.kind === "oAttkMask" && proj.attktype === 7) {
              const srcX = owner ? owner.x : proj.x;
              const isBackstab = Math.sign(srcX - pl.x) !== pl.right;
              dmg = isBackstab ? 2 : 1;
            } else if (proj.kind === "oMFirebolt" && proj.attktype === 8) {
              dmg = 2;
            } else if (proj.kind === "oMArrow" && proj.y < pl.y - 5) {
              dmg = 2; // Headshot bonus
            }
            pl.takeDamage(this, dmg);
            proj.id1 = pl; // Prevent charged fireball splash from double-hitting direct target
            const kbDir =
              proj.kind === "oMArrow" || proj.kind === "oMFirebolt"
                ? Math.sign(proj.hspeed || 1)
                : Math.sign(pl.x - (owner ? owner.x : proj.x) || 1);
            pl.hspeed = kbDir * (proj.attktype === 8 ? 7 : 5);
            pl.vspeed = proj.attktype === 2 || proj.attktype === 8 ? -6 : -3.5;
            if (owner) owner.gainXp(1);
            proj.dead = 1;
            YTK.audio.playSfx(choose(["sndSwordHit1", "sndSwordHit2", "sndSwordHit3"]));
            return true;
          }
        }
      }

      // 5. Enemies (Solo & Co-op)
      for (const en of this.enemies) {
        if (en.hp > 0 && P.boxesOverlap(pBox, en.getBox())) {
          if (en.block === 1) {
            const guardBroken =
              (proj.kind === "oAttkMask" && (proj.attktype === 1 || proj.attktype === 2 || proj.attktype === 7)) ||
              proj.kind === "oMFirebolt" ||
              (proj.kind === "oMArrow" &&
                (proj.sprite === "sMFArrow" ||
                  (proj.hspeed > 0 && en.right === 1) ||
                  (proj.hspeed < 0 && en.right === -1)));
            if (!guardBroken) {
              proj.dead = 1;
              en.x += 3 * (proj.kind === "oMArrow" ? Math.sign(proj.hspeed) || 1 : owner ? owner.right : 1);
              YTK.audio.playSfx("sndSwordHit2");
              return true;
            }
            en.block = 0;
            if (en.kind === "oEShield") en.blockTimer = 110;
          }
          if (proj.kind === "oAttkMask") {
            if (proj.attktype === 1) {
              en.hp -= 1;
              en.vspeed = -3;
              en.hspeed = (en.x - (owner ? owner.x : proj.x)) / 10;
            }
            if (proj.attktype === 2) {
              en.vspeed = -5;
              en.hspeed = (en.x - (owner ? owner.x : proj.x)) / 7;
            }
            if (proj.attktype === 7) {
              const srcX = owner ? owner.x : proj.x;
              const isBackstab = Math.sign(srcX - en.x) !== en.right;
              en.hp -= isBackstab ? 3 : 1;
              en.vspeed = -3;
              en.hspeed = Math.sign(en.x - (owner ? owner.x : proj.x) || 1) * 4;
              if (owner) owner.gainXp(isBackstab ? 2 : 1);
            } else {
              en.hp -= 1;
              if (owner) {
                owner.gainXp(proj.attktype === 1 && en.hp > 1 ? 2 : 1);
              }
            }
            if (en.attk === 0 && en.kind === "oESM") {
              en.sprite = "sESMHurt";
              en.imageIndex = 0;
            }
          } else if (proj.kind === "oMFirebolt") {
            const isBig = proj.attktype === 8;
            en.hp -= isBig ? 2 : 1;
            en.burn = isBig ? 2 : 1;
            en.vspeed = isBig ? -5 : -3;
            en.hspeed = Math.sign(proj.hspeed || 1) * (isBig ? 6 : 4);
            proj.id1 = en; // Prevent charged fireball splash from double-hitting direct target
            if (owner) owner.gainXp(isBig ? 2 : 1);
            if (en.kind !== "oEArch") {
              en.sprite = "sESMHurt";
              en.imageIndex = 0;
            }
          } else if (proj.kind === "oMArrow") {
            en.hp -= 1;
            if (proj.y < en.y - 5) {
              en.hp = 0; // Headshot!
            }
            proj.id1 = en;
            if (owner) owner.gainXp(1);
            if (proj.sprite === "sMFArrow") en.burn = 2;
            if (en.kind !== "oEArch") {
              en.sprite = "sESMHurt";
              en.imageIndex = 0;
            }
          }
          if (en.state === 0) en.state = 3;
          proj.dead = 1;
          if (en.hp > 0) {
            YTK.audio.playSfx(choose(["sndESMHurt1", "sndESMHurt2"]));
          }
          return true;
        }
      }

      return false;
    }

    checkEnemyProjectileHits(proj) {
      if (proj.dead !== 0) return false;
      const pBox = proj.getBox();

      // Enemy arrows can trigger drawbridge targets!
      if (proj.kind === "oEArrow") {
        for (const bt of this.bridgeTargets) {
          if (P.boxesOverlap(pBox, bt.box)) {
            if (bt.left === 1) this.g.bridgeL = this.g.bridgeL ? 0 : 1;
            else this.g.bridgeR = this.g.bridgeR ? 0 : 1;
            proj.dead = 1;
            YTK.audio.playSfx("sndBridge");
            return true;
          }
        }
      }

      // Enemy arrows can puncture flying Red blimps!
      if (proj.kind === "oEArrow") {
        for (const bl of this.blimps) {
          if (bl.high === 1 && bl.kind === "oBlimpR" && P.boxesOverlap(pBox, bl.getBalloonHitBox())) {
            bl.puncture(1);
            proj.dead = 1;
            return true;
          }
        }
      }

      // Closed Red doors absorb & take damage
      for (const d of this.doors) {
        if (d.open === 0 && d.hp > 0 && d.left === 1 && P.boxesOverlap(pBox, d.closedBox)) {
          YTK.audio.playSfx(choose(["sndSwordHit1", "sndSwordHit2", "sndSwordHit3"]));
          d.hp -= 1;
          proj.dead = 1;
          return true;
        }
      }

      // Left-castle player units
      for (const pl of this.allPlayers) {
        if (pl.dead === 0 && pl.castle === "left" && P.boxesOverlap(pBox, pl.getBox())) {
          pl.takeDamage(this, 1);
          if (proj.attktype === 6) {
            pl.hspeed = (pl.x >= proj.x ? 1 : -1) * 8;
            pl.vspeed = -6;
          }
          YTK.audio.playSfx(choose(["sndSwordHit1", "sndSwordHit2", "sndSwordHit3"]));
          proj.dead = 1;
          return true;
        }
      }
      return false;
    }

    _updateHoverAndClicks(readOnly = false) {
      const g = this.g;
      const isMP = !!(this.mp && this.mp.isMultiplayer());
      const mouseOwner = isMP
        ? this.mp.getPlayer(this.mp.mouseOwnerId)
        : null;
      const mInp = mouseOwner && !mouseOwner.isSpectator ? mouseOwner.input : isMP ? null : this.input;
      const mx = mInp ? mInp.mouseWorldX : -99999;
      const my = mInp ? mInp.mouseWorldY : -99999;

      // Reset hover flags
      this.mouseHover = null;
      this.mousedoor = 0;
      this.trapdoor = 0;
      this.mousecrank = 0;
      this.mousecroc = 0;
      this.mousetorch = 0;
      this.mousebridgetarget = 0;
      this.mouseflag = 0;
      g.text = 0;
      g.xx = 0;
      g.yy = 0;

      // Clear per-tick clickables
      const interactables = [
        ...this.doors.filter((d) => d.hp > 0),
        ...this.cranks,
        ...this.torches,
        ...this.bridgeTargets,
        ...this.gators,
        ...this.flags,
      ];
      for (const bl of this.blimps) {
        if (bl.high === 0 || bl.high === 1) interactables.push(bl);
      }
      if (this.boulder) interactables.push(this.boulder);
      if (this.oil && this.oil.taken === 0) interactables.push(this.oil);
      if (this.secretHeal && this.secretHeal.taken === 0) interactables.push(this.secretHeal);
      if (this.smokeCache && this.smokeCache.state === 1) interactables.push(this.smokeCache);
      if (this.kingB && g.captureB === 0) interactables.push(this.kingB);
      if (this.kingR && g.captureR === 0) interactables.push(this.kingR);

      for (const it of interactables) it.clickable = false;
      for (const td of this.trapdoors) td.clickable = false;
      for (const en of this.enemies) en.text = false;

      // Mouse hover detection (belongs exclusively to mouseOwner in split-screen)
      let hoveredEnemy = null;
      if (mInp) {
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const en = this.enemies[i];
          if (en.dead < 2 && P.pointInBox(mx, my, en.getHoverBox())) {
            en.text = true;
            hoveredEnemy = en;
            break;
          }
        }

        for (let i = interactables.length - 1; i >= 0; i--) {
          const it = interactables[i];
          if (P.pointInBox(mx, my, it.getHoverBox())) {
            this.mouseHover = it;
            if (it instanceof E.Crank) this.mousecrank = 1;
            else if (it instanceof E.Gator) this.mousecroc = 1;
            else if (it instanceof E.Door) this.mousedoor = 1;
            else if (it instanceof E.Torch) this.mousetorch = 1;
            else if (it instanceof E.BridgeTarget) this.mousebridgetarget = 1;
            else if (it instanceof E.Flag) this.mouseflag = 1;
            break;
          }
        }

        if (!this.mouseHover) {
          for (const td of this.trapdoors) {
            if (P.pointInBox(mx, my, td.getHoverBox())) {
              this.mouseHover = td;
              this.trapdoor = 1;
              break;
            }
          }
        }
      }

      // Cursor icon index
      if (hoveredEnemy) this.cursor = 3;
      else if (this.mouseHover) this.cursor = 1;
      else this.cursor = 0;
      if (mInp && mInp.action1hold && !hoveredEnemy) this.cursor = 2;

      const mouseUnit = mouseOwner
        ? this.mp.getClaimedUnit(this, mouseOwner)
        : !isMP
        ? this.allPlayers[g.selected] || this.msm
        : null;
      const mouseCastle = mouseUnit ? mouseUnit.castle : "left";

      // Tooltip text setup
      const mh = this.mouseHover;
      if (mh) {
        if (this.mousedoor === 1 && this.trapdoor === 0) {
          const ownDoor = (mouseCastle === "right" ? 0 : 1) === mh.left;
          if (ownDoor) {
            g.text = mh.open === 0 ? "Click to Open" : "Click to Close";
          } else {
            g.text = "Break";
          }
          g.yy = 60;
        } else if (mh === this.kingR) {
          g.text = mouseCastle === "right" ? "Yoink The Red King" : "The Red King";
          g.yy = 40;
        } else if (mh instanceof E.Blimp) {
          const inside = mouseUnit && mouseUnit.ridingBlimp === mh && mouseUnit.depth > mh.depth;
          if (mh.high === 0) {
            g.text = mh.repairTimer > 0 ? "Repairing..." : inside ? "Blimp (Click to Fly)" : "Click / Use to Board";
          } else if (mh.high === 1 && inside && mh.cargoLeft > 0) {
            g.text = `Drop Cargo [C] (${mh.cargoLeft})`;
          } else {
            g.text = "Blimp";
          }
          g.xx = -25 * mh.left;
          g.yy = 140;
        } else if (mh === this.kingB) {
          g.text = mouseCastle === "left" ? "Yoink The Blue King" : "The Blue King";
          g.yy = 40;
        } else if (this.trapdoor === 1) {
          g.text = mh.open === 0 ? "Click to Open" : "Click to Close";
          g.xx = 52;
          g.yy = -7;
        } else if (this.mousetorch === 1) {
          if (mh.open === 0) {
            g.text = "Click to Light";
            g.yy = 15;
          } else {
            g.text = "Click to Extinguish";
            g.yy = 75;
          }
          g.xx = 2;
        } else if (this.mousebridgetarget === 1) {
          g.text = "Shoot to Activate\nDrawbridge";
          g.xx = 19;
          g.yy = 45;
        } else if (this.mousecrank === 1) {
          g.text = "Click to Crank";
          g.xx = -1;
          g.yy = 3;
        } else if (mh === this.oil) {
          g.text = mh.hide === 0 ? "Can of Oil" : "Unknown Item";
          g.xx = 6;
          g.yy = 10;
        } else if (mh === this.secretHeal) {
          g.text = "Secret Elixir\n(Full Team Heal)";
          g.xx = 6;
          g.yy = 28;
        } else if (mh === this.smokeCache) {
          g.text = "Smoke Bomb\n(Use to Hide!)";
          g.xx = 6;
          g.yy = 28;
        } else if (this.mousecroc === 1) {
          g.text = "Crocodile";
          g.yy = 25;
        } else if (mh === this.boulder) {
          g.text = "Boulder";
          g.yy = 15;
        } else if (this.mouseflag === 1) {
          const ownFlag = (mouseCastle === "right" ? 0 : 1) === mh.left;
          g.text = ownFlag ? "Majestic Flag" : "Hideous Rag";
          g.yy = 20;
        }
      }

      // Per-unit proximity highlight & independent Use activation for ALL claimed units
      this.inRangeInteractables.clear();
      const allActivatable = [...interactables, ...this.trapdoors];
      const canUseForUnit = (it, unit) => {
        if (!unit || unit.dead !== 0) return false;
        if (it instanceof E.Flag || it instanceof E.Gator) return false;
        if (it === this.kingR) return unit.castle === "right" && g.captureR === 0;
        if (it === this.kingB) return unit.castle === "left" && g.captureB === 0;
        if (it instanceof E.Door) {
          const ownDoor = (unit.castle === "right" ? 0 : 1) === it.left;
          return ownDoor && it.hp > 0;
        }
        if (it instanceof E.BridgeTarget) return false;
        if (it instanceof E.OilCan) {
          const oilAllowed = this.mp && this.mp.isVersus() ? true : g.CanOfOil === 0;
          return it.hide === 0 && it.taken === 0 && oilAllowed;
        }
        if (it instanceof E.HealElixir) {
          if (it.taken !== 0) return false;
          // Only highlight/pickup if at least one living teammate needs HP/stamina/mana
          return this.allPlayers.some(
            (u) =>
              u.castle === unit.castle &&
              u.dead === 0 &&
              (u.hp < u.hpMax || u.eng < u.engMax || u.mana < u.manaMax)
          );
        }
        if (it instanceof E.SmokeCache) {
          return it.state === 1;
        }
        if (it instanceof E.Blimp) {
          if (it.high === 0 && it.repairTimer <= 0) {
            return unit.ridingBlimp === it || P.boxesOverlap(unit.getBox(), it.getHoverBox());
          }
          if (it.high === 1 && unit.ridingBlimp === it && it.cargoLeft > 0 && it.cargoCooldown <= 0) {
            return true;
          }
          return false;
        }
        return true;
      };

      const checkList = isMP
        ? this.mp.players
            .filter((p) => p.connected)
            .map((p) => ({ unit: this.mp.getClaimedUnit(this, p), inp: p.input }))
        : [{ unit: this.allPlayers[g.selected] || this.msm, inp: this.input }];

      for (const entry of checkList) {
        const unit = entry.unit;
        if (!unit || unit.dead !== 0) continue;
        const aBox = unit.getBox();
        let closestItem = null;
        let closestBoxDist = 50;
        let closestCenterDist = Infinity;
        for (const it of allActivatable) {
          if (!canUseForUnit(it, unit)) continue;
          const hb = it.getHoverBox();
          const d = E.boxDistToBox(aBox, hb);
          if (d >= 50) continue;
          const cx = (hb.left + hb.right) * 0.5;
          const cy = (hb.top + hb.bottom) * 0.5;
          const cd = Math.hypot(unit.x - cx, unit.y - cy);
          if (d < closestBoxDist - 0.5 || (Math.abs(d - closestBoxDist) <= 0.5 && cd < closestCenterDist)) {
            closestBoxDist = d;
            closestCenterDist = cd;
            closestItem = it;
          }
        }
        if (closestItem) {
          this.inRangeInteractables.add(closestItem);
          if (!readOnly && entry.inp && entry.inp.use) {
            closestItem.clickable = true;
            closestItem.lastInteractor = unit;
          }
        }
      }

      // Mouse click activation for mouseOwner's claimed unit (host/solo authoritative only)
      if (!readOnly && mh && mInp && mInp.mouseAction1 && mouseUnit && mouseUnit.dead === 0) {
        const aBox = mouseUnit.getBox();
        const hb = mh.getHoverBox();
        const dist = E.boxDistToBox(aBox, hb);
        const cx = (hb.left + hb.right) * 0.5;
        const cy = (hb.top + hb.bottom) * 0.5;
        const los = this.phys.hasLOS(mouseUnit.x, mouseUnit.y, cx, cy, mh);
        const blimpOk = !(mh instanceof E.Blimp) || canUseForUnit(mh, mouseUnit);
        const allowed = mh instanceof E.Gator || canUseForUnit(mh, mouseUnit);
        if (dist < 170 && los && blimpOk && allowed) {
          mh.clickable = true;
          mh.lastInteractor = mouseUnit;
        }
      }
    }

    renderOutline(r, obj, spriteName, frame, x, y, sx = 1, sy = 1, angle = 0) {
      const hovered = this.mouseHover === obj;
      const inRange = this.inRangeInteractables.has(obj);
      if (!hovered && !inRange) return;
      r.drawSpriteOutline(spriteName, frame, x, y, sx, sy, angle, "#ffd84d", hovered ? 0.92 : 0.78, hovered ? 4 : 3);
    }

    switchChar(newIdx) {
      const g = this.g;
      const wrapped = ((newIdx % g.chars) + g.chars) % g.chars;
      if (this.mp && this.mp.mode === "solo") {
        const res = this.mp.requestClaim(this, "p1", wrapped);
        if (res && res.changed) {
          this.charPointer.timer = 0;
          this.charPointer.rot = 1;
        }
        return;
      }
      if (wrapped === g.selected) return;
      g.selected = wrapped;
      this.charPointer.timer = 0;
      this.charPointer.rot = 1;
    }

    step() {
      const g = this.g;
      const inp = this.input;
      const isSolo = !this.mp || this.mp.mode === "solo";
      const isVersus = !!(this.mp && this.mp.isVersus());

      // Match end check? Still allow looking around / pressing R
      if (g.onscreentext === 1 && this.onScreenTextTimer < 0) {
        this.onScreenTextTimer = 300;
      }
      if (this.onScreenTextTimer > 0) {
        this.onScreenTextTimer--;
        if (this.onScreenTextTimer === 0) {
          this.onScreenTextTimer = -1;
          g.onscreentext -= 0.02;
        }
      }
      if (g.onscreentext < 1 && g.onscreentext > 0) {
        g.onscreentext = Math.max(0, g.onscreentext - 0.02);
      }
      if (g.onscreentext <= 0) {
        g.onscreentext = 0;
        g.onscreentexttype = 0;
      }

      // Solo character switching inputs (MP switching handled by MultiplayerManager.pollDevices)
      if (isSolo) {
        if (inp.pressed("KeyF") || inp.wheelDelta < 0) {
          this.switchChar(g.selected + 1);
        } else if (inp.wheelDelta > 0) {
          this.switchChar(g.selected - 1);
        }
        if (inp.pressed("Digit1")) this.switchChar(0);
        if (inp.pressed("Digit2")) this.switchChar(1);
        if (inp.pressed("Digit3")) this.switchChar(2);
        if (inp.pressed("Digit4")) this.switchChar(3);

        // Auto-switch if active hero dies and a partner is alive (Solo only)
        if (this.settings.autoSwitch) {
          const curPl = this.allPlayers[g.selected];
          const activeDead = curPl && curPl.dead === 1;
          let partnerIdx = -1;
          for (let i = 1; i < g.chars; i++) {
            const cand = (g.selected + i) % g.chars;
            if (this.allPlayers[cand] && this.allPlayers[cand].dead === 0) {
              partnerIdx = cand;
              break;
            }
          }
          if (activeDead && partnerIdx !== -1) {
            if (this.autoSwitchDelay < 0) this.autoSwitchDelay = 45;
            else {
              this.autoSwitchDelay--;
              if (this.autoSwitchDelay === 0) {
                this.autoSwitchDelay = -1;
                this.switchChar(partnerIdx);
              }
            }
          } else {
            this.autoSwitchDelay = -1;
          }
        }
      }

      // Camera target & portrait pop scale (Solo)
      const camTarget = this.allPlayers[g.selected] || this.msm;
      this.HSM = g.selected === 0 ? 1.2 : 1;
      this.HArch = g.selected === 1 ? 1.2 : 1;
      this.HRogue = g.selected === 2 ? 1.2 : 1;
      this.HMage = g.selected === 3 ? 1.2 : 1;

      if (this.oilRespawnTimer > 0) {
        this.oilRespawnTimer--;
        if (this.oilRespawnTimer === 0) {
          this.oilRespawnTimer = -1;
          if (this.oil && (isVersus || this.g.CanOfOil === 0)) {
            this.oil.taken = 0;
          }
        }
      }

      // Hover & click detection
      this._updateHoverAndClicks();

      // Update animated decorative room assets (water)
      for (const a of this.roomAssets) {
        if (a.anim) {
          a.frame = (a.frame + a.fps / 60) % a.frameCount;
        }
      }

      // Update clouds & cloud spawner
      this.cloudAlarm--;
      if (this.cloudAlarm <= 0) {
        this.cloudAlarm = 200;
        this.clouds.push(new E.Cloud(this.width, randRange(10, 800)));
      }
      for (let i = this.clouds.length - 1; i >= 0; i--) {
        this.clouds[i].step();
        if (this.clouds[i].destroy) this.clouds.splice(i, 1);
      }

      // Update world props
      for (const d of this.doors) d.step(this);
      for (const td of this.trapdoors) td.step(this);
      for (const br of this.bridges) br.step(this);
      for (const bt of this.bridgeTargets) bt.step(this);
      for (const cr of this.cranks) cr.step(this);
      if (this.boulder) this.boulder.step(this);
      for (const t of this.torches) t.step(this);
      // Underground Secret: lighting ALL torches sends a flock of bats bursting upward through the shafts
      // (alerting anyone watching above!) and spawns a hidden Full-Team Heal Elixir in the tunnel!
      if (!this.torchSecretTriggered && this.torches.length > 0 && this.torches.every((t) => t.open === 1)) {
        this.torchSecretTriggered = true;
        this.spawnBatSwarm();
        const avgX = Math.round(this.torches.reduce((s, t) => s + t.x, 0) / this.torches.length);
        const avgY = this.oil ? this.oil.y : 1650;
        this.secretHeal = new E.HealElixir(avgX, avgY - 12);
        YTK.audio.playSfx("sndHeal1");
        g.onscreentext = 1;
        g.onscreentexttype = 8;
        if (this.mp) {
          this.mp.showToast("Cavern bats flee upward — a Secret Elixir appeared!", "#fde68a", 210);
        }
      }
      if (this.secretHeal && this.secretHeal.taken === 0) this.secretHeal.step(this);
      for (let i = this.bats.length - 1; i >= 0; i--) {
        this.bats[i].step();
        if (this.bats[i].destroy) this.bats.splice(i, 1);
      }
      if (this.oil) this.oil.step(this);
      // Drifting sky wind gust (Feature #4)
      if (this.windGust) {
        this.windGust.phase += 0.14;
        this.windGust.x += this.windGust.dir * 1.1;
        this.windGust.timer--;
        if (this.windGust.timer <= 0 || this.windGust.x < 900 || this.windGust.x > 3500) {
          this.windGust.dir *= -1;
          this.windGust.x = Math.max(920, Math.min(3480, this.windGust.x));
          this.windGust.timer = 420;
        }
      }
      for (const bl of this.blimps) bl.step(this);
      for (let i = this.cargos.length - 1; i >= 0; i--) {
        this.cargos[i].step(this);
        if (this.cargos[i].destroy) this.cargos.splice(i, 1);
      }
      for (const st of this.stalactites) st.step(this);
      if (this.smokeCache) this.smokeCache.step(this);
      for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
        this.smokeClouds[i].step();
        if (this.smokeClouds[i].destroy) this.smokeClouds.splice(i, 1);
      }
      for (const fl of this.flags) fl.step(this);

      // Update all player units (each unit owns its own HP/energy/mana/XP/respawn!)
      for (const pl of this.allPlayers) {
        pl.step(this);
      }

      // Update enemies & spawner (disabled in Versus PvP)
      if (!isVersus) {
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          this.enemies[i].step(this);
          if (this.enemies[i].destroy) {
            this.enemies.splice(i, 1);
          }
        }

        const dCfg = this.diffCfg || { maxEnemies: 15, spawnMin: 400, spawnMax: 500, hpMult: 1.0 };
        this.spawner.alarm0--;
        if (this.spawner.alarm0 <= 0) {
          this.spawner.alarm0 = Math.round(randRange(dCfg.spawnMin, dCfg.spawnMax));
          if (this.enemies.length < dCfg.maxEnemies && g.p1score < g.goal && g.p2score < g.goal) {
            const totalCaps = g.p1score + g.p2score;
            let kind;
            if (g.captureB === 1 && Math.random() < 0.55) {
              // High chance of Net Thrower footmen when the enemy King is taken!
              kind = "oENet";
            } else {
              const pool =
                totalCaps === 0
                  ? ["oESM", "oESM", "oESM2", "oEShield", "oEArch"]
                  : ["oESM", "oESM2", "oEShield", "oEBomber", "oEBrute", "oEArch", "oENet"];
              kind = choose(pool);
            }
            const ne = new E.Enemy(kind, this.spawner.x, this.spawner.y + 10);
            ne.hp = Math.max(1, Math.round(ne.hp * dCfg.hpMult));
            ne.hpmax = ne.hp;
            if (kind === "oEArch") {
              ne.canRoam = true;
              ne.sprite = "sEArch";
            } else {
              ne.sprite = "sETent";
            }
            ne.state = choose([0, 4]);
            ne.left = 1;
            ne.right = -1;
            this.enemies.push(ne);
          }
        }
      }

      if (!this.kingB && g.p1score < g.goal) {
        if (this.kingRespawnB < 0) this.kingRespawnB = 400;
        else {
          this.kingRespawnB--;
          if (this.kingRespawnB === 0) {
            this.kingRespawnB = -1;
            this.kingB = new E.King("oKingB", g.kingBx, g.kingBy);
            YTK.audio.playSfx("sndReset");
            this._resetDoorsForNewRound();
          }
        }
      }

      if (!this.kingR && g.p2score < g.goal) {
        if (this.kingRespawnR < 0) this.kingRespawnR = 400;
        else {
          this.kingRespawnR--;
          if (this.kingRespawnR === 0) {
            this.kingRespawnR = -1;
            this.kingR = new E.King("oKingR", g.kingRx, g.kingRy);
            YTK.audio.playSfx("sndReset");
            this._resetDoorsForNewRound();
          }
        }
      }

      // Update Kings & King-to-Enemy / King-to-King collisions
      if (this.kingR) this.kingR.step(this);
      if (this.kingB) this.kingB.step(this);

      if (this.kingR && g.captureR === 0 && this.kingR.sprite !== "sKingRGetUp") {
        const krBox = this.kingR.getBox();
        for (const en of this.enemies) {
          if (en.dead === 0 && P.boxesOverlap(krBox, en.getBox())) {
            this.kingR.depth = -101;
            this.kingR.track = en;
            this.kingR.walk = 0;
            en.climb = 0;
            en.climbup = 0;
            en.climbdown = 0;
            en.vspeed = 0;
            if (en.kind === "oEArch") {
              en.sprite = "sEArch";
              en.right = 1;
            } else {
              en.sprite = "sESMTurn";
            }
            en.imageIndex = 0;
            en.state = 5;
            g.captureR = 1;
            YTK.audio.playSfx(choose(["sndKingCaptured1", "sndKingCaptured2"]));
            YTK.audio.playSfx("sndCapture");
            g.onscreentext = 1;
            g.onscreentexttype = 5;
            break;
          }
        }
      }

      // Scoring collision between Red King and Blue King (defending King must be home on their throne!)
      if (this.kingR && this.kingB && P.boxesOverlap(this.kingR.getBox(), this.kingB.getBox())) {
        const redHome = this.kingR.walk === 0 && Math.hypot(this.kingR.x - g.kingRx, this.kingR.y - g.kingRy) < 150;
        const blueHome = this.kingB.walk === 0 && Math.hypot(this.kingB.x - g.kingBx, this.kingB.y - g.kingBy) < 150;
        if (g.captureB === 1 && g.captureR === 0 && redHome) {
          g.captureB = 0;
          g.p1score += 1;
          for (const pl of this.allPlayers) pl.burden = 0;
          this.mouseHover = null;
          g.text = 0;
          g.xx = 0;
          g.yy = 0;
          this.trapdoor = 0;
          g.onscreentext = 1;
          g.onscreentexttype = 2;
          this.kingB = null;
          YTK.audio.playSfx("sndScore");
        } else if (g.captureB === 0 && g.captureR === 1 && blueHome) {
          g.captureR = 0;
          g.p2score += 1;
          for (const pl of this.allPlayers) pl.burden = 0;
          this.mouseHover = null;
          g.text = 0;
          g.xx = 0;
          g.yy = 0;
          this.trapdoor = 0;
          g.onscreentext = 1;
          g.onscreentexttype = 6;
          if (this.kingR.track && this.kingR.track.state !== undefined) {
            this.kingR.track.state = 0;
            this.kingR.track.sprite = "sESMTurn";
            this.kingR.track.imageIndex = 0;
          }
          this.kingR = null;
          YTK.audio.playSfx("sndScore");
        } else if (g.captureB === 1 && g.captureR === 1 && this.kingR.track && this.kingB.track) {
          // Dual-carrier clash: bounce both carriers apart with impact sound!
          const a = this.kingR.track;
          const b = this.kingB.track;
          const dir = a.x <= b.x ? -1 : 1;
          a.hspeed = dir * 7;
          a.vspeed = -4;
          b.hspeed = -dir * 7;
          b.vspeed = -4;
          YTK.audio.playSfx("sndSwordHit2");
        }
      }

      // Projectiles, dummy arrows, XP popups
      for (let i = this.playerProjectiles.length - 1; i >= 0; i--) {
        this.playerProjectiles[i].step(this);
        if (this.playerProjectiles[i].destroy) this.playerProjectiles.splice(i, 1);
      }
      for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
        this.enemyProjectiles[i].step(this);
        if (this.enemyProjectiles[i].destroy) this.enemyProjectiles.splice(i, 1);
      }
      for (let i = this.dummyArrows.length - 1; i >= 0; i--) {
        this.dummyArrows[i].step();
        if (this.dummyArrows[i].destroy) this.dummyArrows.splice(i, 1);
      }
      for (let i = this.xpFloats.length - 1; i >= 0; i--) {
        this.xpFloats[i].step();
        if (this.xpFloats[i].destroy) this.xpFloats.splice(i, 1);
      }

      // Update Gators after players/enemies so chomp happens accurately
      for (const ga of this.gators) ga.step(this);

      // Update foreground fades (castles, roofs, tree, dirt)
      // In Online Versus, only reveal interiors/underground dirt for the local player's own castle!
      if (this.mp && this.mp.isOnline() && this.mp.isVersus()) {
        const me = this.mp.players.find((p) => p.isLocal);
        const isSpec = !!(me && (me.isSpectator || me.castle === "spectator"));
        const myCastle = me ? me.castle : "left";
        const localView = isSpec
          ? this
          : {
              allPlayers: this.allPlayers.filter((u) => u.castle === myCastle),
              castleL: this.castleL,
              castleR: this.castleR,
            };
        for (const ov of this.overlays) ov.step(localView);
      } else {
        for (const ov of this.overlays) ov.step(this);
      }

      // Character pointer arrow fade
      const cp = this.charPointer;
      cp.frame = (cp.frame + 18 / 60) % 12;
      if (cp.timer < 80) {
        cp.timer += 1;
        cp.rot = 1;
      } else if (cp.rot > 0) {
        cp.rot = Math.max(0, cp.rot - 0.2);
      }

      // Detect king capture win condition & broadcast match_end when hosting online
      if (!this.matchEnd && (g.p1score >= g.goal || g.p2score >= g.goal)) {
        const winner = g.p1score >= g.goal ? "left" : "right";
        const message =
          this.mp && this.mp.isVersus()
            ? winner === "left"
              ? "RED CASTLE WINS!"
              : "BLUE CASTLE WINS!"
            : winner === "left"
            ? "VICTORY!"
            : "DEFEAT!";
        this.matchEnd = { winner, reason: "king_yoinked", message };
        if (YTK.app && YTK.app.net && YTK.app.net.isHost()) {
          YTK.app.net.sendMatchEnd(winner, "king_yoinked");
        }
      }

      // Camera smooth follow (max 45px/tick matching TestRoom view speed)
      if (this.mp && this.mp.isLocalSplitScreen() && this.viewports.length) {
        for (const vp of this.viewports) {
          const unit = this.mp.getClaimedUnit(this, vp.player);
          const fx = unit ? unit.x : vp.camX + vp.w / 2;
          const fy = unit ? unit.y : vp.camY + vp.h / 2;
          const tx = Math.max(0, Math.min(this.width - vp.w, fx - vp.w / 2));
          const ty = Math.max(0, Math.min(this.height - vp.h, fy - vp.h / 2));
          const dx = tx - vp.camX;
          const dy = ty - vp.camY;
          vp.camX += Math.abs(dx) <= 45 ? dx : Math.sign(dx) * 45;
          vp.camY += Math.abs(dy) <= 45 ? dy : Math.sign(dy) * 45;
        }
        this.camX = this.viewports[0].camX;
        this.camY = this.viewports[0].camY;
      } else {
        let focus = camTarget;
        if (this.mp && this.mp.isOnline()) {
          const me = this.mp.players.find((p) => p.isLocal);
          focus = (me && this.mp.getClaimedUnit(this, me)) || focus;
        }
        if (focus) {
          const targetCamX = Math.max(0, Math.min(this.width - VIEW_W, focus.x - VIEW_W / 2));
          const targetCamY = Math.max(0, Math.min(this.height - VIEW_H, focus.y - VIEW_H / 2));
          const dx = targetCamX - this.camX;
          const dy = targetCamY - this.camY;
          this.camX += Math.abs(dx) <= 45 ? dx : Math.sign(dx) * 45;
          this.camY += Math.abs(dy) <= 45 ? dy : Math.sign(dy) * 45;
        }
      }
    }

    spawnBatSwarm() {
      const origins = [];
      for (const td of this.trapdoors) origins.push({ x: td.x, y: td.y + 40 });
      if (!origins.length) origins.push({ x: 2200, y: 1550 });
      for (let i = 0; i < 16; i++) {
        const o = origins[i % origins.length];
        this.bats.push(new E.Bat(o.x + (Math.random() - 0.5) * 60, o.y + Math.random() * 80, i));
      }
    }

    _resetDoorsForNewRound() {
      for (const d of this.doors) {
        d.reset();
      }
    }

    collectRenderables(r, camX, camY, viewW, viewH) {
      const margin = 450;
      const minX = camX - margin;
      const maxX = camX + viewW + margin;

      for (let i = 0; i < this.clouds.length; i++) {
        const c = this.clouds[i];
        if (c.x >= camX - 700 && c.x <= camX + viewW + 200) r.pushDraw(c.depth, 0, c);
      }
      for (let i = 0; i < this.flags.length; i++) {
        const fl = this.flags[i];
        if (fl.x >= minX && fl.x <= maxX) r.pushDraw(fl.depth, 0, fl);
      }
      for (let i = 0; i < this.blimps.length; i++) {
        const bl = this.blimps[i];
        if (bl.x >= camX - 600 && bl.x <= camX + viewW + 600) r.pushDraw(bl.depth, 0, bl);
      }
      // Drifting wind gust streaks (Feature #4)
      if (this.windGust && this.windGust.x + this.windGust.halfW >= minX && this.windGust.x - this.windGust.halfW <= maxX) {
        const wg = this.windGust;
        r.pushDraw(120, 0, {
          draw(rr) {
            const boxR = (x, y, w, h, c, a) => {
              if (rr.useGL) rr.fillRectGL(x, y, w, h, c, a);
              else { rr.ctx.save(); rr.ctx.globalAlpha = a; rr.ctx.fillStyle = c; rr.ctx.fillRect(x, y, w, h); rr.ctx.restore(); }
            };
            for (let k = 0; k < 5; k++) {
              const drift = ((wg.phase * 48 + k * 90) % (wg.halfW * 2)) - wg.halfW;
              const sx = wg.x + drift * wg.dir;
              const sy = wg.y - 80 + k * 38;
              boxR(sx - 28, sy, 56, 3, "#e0f2fe", 0.55);
            }
          },
        });
      }
      for (let i = 0; i < this.cargos.length; i++) {
        const cg = this.cargos[i];
        if (cg.x >= minX && cg.x <= maxX) r.pushDraw(cg.depth, 0, cg);
      }
      for (let i = 0; i < this.bridges.length; i++) {
        const br = this.bridges[i];
        if (br.x >= minX && br.x <= maxX) r.pushDraw(br.depth, 0, br);
      }
      for (let i = 0; i < this.bridgeTargets.length; i++) {
        const bt = this.bridgeTargets[i];
        if (bt.x >= minX && bt.x <= maxX) r.pushDraw(bt.depth, 0, bt);
      }
      for (let i = 0; i < this.cranks.length; i++) {
        const cr = this.cranks[i];
        if (cr.x >= minX && cr.x <= maxX) r.pushDraw(cr.depth, 0, cr);
      }
      for (let i = 0; i < this.trapdoors.length; i++) {
        const td = this.trapdoors[i];
        if (td.x >= minX && td.x <= maxX) r.pushDraw(td.depth, 0, td);
      }
      for (let i = 0; i < this.doors.length; i++) {
        const d = this.doors[i];
        if (d.x >= minX && d.x <= maxX) r.pushDraw(d.depth, 0, d);
      }
      if (this.boulder && this.boulder.x >= minX && this.boulder.x <= maxX) {
        r.pushDraw(this.boulder.depth, 0, this.boulder);
      }

      // Skip underground torches & darkness completely when dirt overlay is opaque
      const dirtOpaque = this.dirtOverlays.length > 0 && this.dirtOverlays[0].show >= 0.99;
      if (!dirtOpaque) {
        for (let i = 0; i < this.torches.length; i++) {
          const t = this.torches[i];
          if (t.x >= camX - 850 && t.x <= camX + viewW + 850) r.pushDraw(t.depth, 0, t);
        }
        for (let i = 0; i < this.darkness.length; i++) {
          const dk = this.darkness[i];
          if (dk.visible && dk.x >= camX - 800 && dk.x <= camX + viewW + 800) {
            r.pushDraw(dk.depth, 2, dk);
          }
        }
      }

      if (this.oil && this.oil.taken === 0 && this.oil.x >= minX && this.oil.x <= maxX) {
        r.pushDraw(this.oil.depth, 0, this.oil);
      }
      if (this.secretHeal && this.secretHeal.taken === 0 && this.secretHeal.x >= minX && this.secretHeal.x <= maxX) {
        r.pushDraw(this.secretHeal.depth, 0, this.secretHeal);
      }
      for (let i = 0; i < this.stalactites.length; i++) {
        const st = this.stalactites[i];
        if (st.state < 2 && st.x >= minX && st.x <= maxX) r.pushDraw(st.depth, 0, st);
      }
      if (this.smokeCache && this.smokeCache.state < 2 && this.smokeCache.x >= minX && this.smokeCache.x <= maxX) {
        r.pushDraw(this.smokeCache.depth, 0, this.smokeCache);
      }
      for (let i = 0; i < this.smokeClouds.length; i++) {
        const sc = this.smokeClouds[i];
        if (sc.x >= minX && sc.x <= maxX) r.pushDraw(sc.depth, 0, sc);
      }
      for (let i = 0; i < this.bats.length; i++) {
        const b = this.bats[i];
        if (b.x >= minX && b.x <= maxX) r.pushDraw(b.depth, 0, b);
      }
      for (let i = 0; i < this.gators.length; i++) {
        const ga = this.gators[i];
        if (ga.x >= minX && ga.x <= maxX) r.pushDraw(ga.depth, 0, ga);
      }
      for (let i = 0; i < this.overlays.length; i++) {
        const ov = this.overlays[i];
        if (ov.show > 0.01 && ov.box.right >= camX && ov.box.left <= camX + viewW) {
          r.pushDraw(ov.depth, 6, ov);
        }
      }
      for (let i = 0; i < this.dummyArrows.length; i++) {
        const da = this.dummyArrows[i];
        if (da.x >= minX && da.x <= maxX) r.pushDraw(da.depth, 0, da);
      }
      // Online Versus Fog-of-War applies on BOTH Host and Guest screens (Spectators see everything!)
      const isOnlineVs = !!(this.mp && this.mp.isOnline() && this.mp.isVersus());
      const meLocal = isOnlineVs ? this.mp.players.find((p) => p.isLocal) : null;
      const fogCastle =
        isOnlineVs && meLocal && !meLocal.isSpectator && meLocal.castle !== "spectator"
          ? meLocal.castle
          : null;
      const isUnitVisible = (u) => !u.netHidden && (!fogCastle || this.isUnitVisibleTo(u, fogCastle));

      for (let i = 0; i < this.playerProjectiles.length; i++) {
        const p = this.playerProjectiles[i];
        if (fogCastle && p.ownerUnit && !isUnitVisible(p.ownerUnit)) continue;
        if (p.x >= minX && p.x <= maxX) r.pushDraw(p.depth, 0, p);
      }
      const isSpectatorView = !!(
        this.mp &&
        this.mp.isOnline() &&
        meLocal &&
        (meLocal.isSpectator || meLocal.castle === "spectator")
      );
      const isPointHiddenByFog = (px, py) => {
        if (isSpectatorView) return false;
        const pBox = { left: px - 8, right: px + 8, top: py - 8, bottom: py + 8 };
        if (this.dirtOverlays && this.dirtOverlays.length > 0 && this.dirtOverlays[0].show >= 0.92) {
          for (const d of this.dirtOverlays) {
            if (P.boxesOverlap(pBox, d.box)) return true;
          }
        }
        if (this.castleR && this.castleR.show >= 0.92 && P.boxesOverlap(pBox, this.castleR.box)) {
          return true;
        }
        return false;
      };
      for (let i = 0; i < this.enemyProjectiles.length; i++) {
        const p = this.enemyProjectiles[i];
        if (p.x < minX || p.x > maxX) continue;
        if (isPointHiddenByFog(p.x, p.y)) continue;
        r.pushDraw(p.depth, 0, p);
      }
      for (let i = 0; i < this.enemies.length; i++) {
        const en = this.enemies[i];
        if (en.x < minX || en.x > maxX) continue;
        if (!isSpectatorView && this.isEnemyHiddenByFog(en)) continue;
        r.pushDraw(en.depth, 0, en);
      }
      if (this.kingR && (isSpectatorView || this.g.captureR === 0 || !isPointHiddenByFog(this.kingR.x, this.kingR.y))) {
        r.pushDraw(this.kingR.depth, 0, this.kingR);
      }
      if (this.kingB) r.pushDraw(this.kingB.depth, 0, this.kingB);

      // Draw all visible player units (fog-of-war enforced on BOTH Host and Guest in Online Versus!)
      for (const pl of this.allPlayers) {
        if (!isUnitVisible(pl)) continue;
        r.pushDraw(pl.depth, 0, pl);
      }

      for (let i = 0; i < this.xpFloats.length; i++) {
        r.pushDraw(this.xpFloats[i].depth, 0, this.xpFloats[i]);
      }

      if (this.charPointer.rot > 0.01) {
        r.pushDraw(-10000, 3, null);
      }
      if (this.mouseHover && this.g.text !== 0) {
        r.pushDraw(-9999999, 4, null);
      }
    }

    // Live miniaturized version of the entire arena (real bgL/bgR, castles, tree, tunnel, bridges, doors,
    // trapdoors, boulder, gators, blimps, units & Kings) with full fog-of-war support!
    renderMinimap(r, mapX, mapY, mapW, mapH, camX, viewW, viewerCastle = null) {
      const drawRect = (x, y, w, h, col, alpha) => {
        if (r.useGL) r.fillRectGL(x, y, w, h, col, alpha);
        else {
          r.ctx.save();
          r.ctx.globalAlpha = alpha;
          r.ctx.fillStyle = col;
          r.ctx.fillRect(x, y, w, h);
          r.ctx.restore();
        }
      };
      const ww = this.width || 4400;
      const wh = this.height || 1850;
      const sx = mapW / ww;
      const sy = mapH / wh;

      const mx = (x) => mapX + x * sx;
      const my = (y) => mapY + y * sy;

      // Outer border & sky/ground backdrop matching the actual game world
      drawRect(mapX - 3, mapY - 3, mapW + 6, mapH + 6, "#0f172a", 0.92);
      drawRect(mapX - 1, mapY - 1, mapW + 2, mapH + 2, "#cbd5e1", 0.72);
      drawRect(mapX, mapY, mapW, mapH, "#87ceeb", 0.96);
      const dirtY = my(1050);
      drawRect(mapX, dirtY, mapW, mapY + mapH - dirtY, "#5c4938", 0.96);

      // Actual arena backgrounds (bgL + bgR scaled down 1:1 with the world!)
      r.drawSpriteExt("bgL", 0, mx(0), my(425), sx, sy, 0, null, 0.96);
      r.drawSpriteExt("bgR", 0, mx(2200), my(425), sx, sy, 0, null, 0.96);

      // Fade overlays (castles, roofs, tree, dirt) so interiors/tunnel match your own fog-of-war state
      for (let i = 0; i < this.overlays.length; i++) {
        const ov = this.overlays[i];
        if (ov.show > 0.02) {
          r.drawSpriteExt(ov.sprite, 0, mx(ov.x), my(ov.y), sx, sy, 0, null, ov.show);
        }
      }

      // Live drawbridges, doors, trapdoors, boulder, gators
      for (const br of this.bridges) {
        r.drawSpriteExt("sBridge", 0, mx(br.x), my(br.y), sx * br.sx, sy * br.sy, br.angle || 0, null, 1);
      }
      for (const d of this.doors) {
        if (d.hp > 0) {
          r.drawSpriteExt(d.sprite, d.imageIndex || 0, mx(d.x), my(d.y), sx * 1.1, sy * 1.1, 0, null, 1);
        }
      }
      for (const td of this.trapdoors) {
        r.drawSpriteExt("sTrapdoor", 0, mx(td.x), my(td.y), sx * td.sx, sy * td.sy, td.angle || 0, null, 1);
      }
      if (this.boulder) {
        r.drawSpriteExt("sBoulder", 0, mx(this.boulder.x), my(this.boulder.y), sx * 1.1, sy * 1.1, 0, null, 1);
      }
      for (const ga of this.gators) {
        r.drawSpriteExt("sGator", 0, mx(ga.x), my(ga.y), sx * 1.15, sy * 1.15, 0, null, 1);
      }

      // Flying blimps (actual colored blimp sprites!)
      for (const bl of this.blimps) {
        const bx = mx(Math.max(0, Math.min(ww, bl.x)));
        const by = my(Math.max(0, Math.min(wh, bl.y)));
        r.drawSpriteExt(bl.sprite, 0, bx, by, sx * 1.35, sy * 1.35, 0, null, 1);
      }

      // Subtle castle tint edge bars for instant left/right orientation
      drawRect(mapX, mapY, 3, mapH, "#ef4444", 0.85);
      drawRect(mapX + mapW - 3, mapY, 3, mapH, "#3b82f6", 0.85);

      // Visible units on minimap:
      // - Spectators see all units everywhere.
      // - Players always see their own team, and only see enemy units that are BOTH visible AND on-screen!
      const isSpecView = viewerCastle === "spectator";
      const useFog = !!(
        this.mp &&
        this.mp.isOnline() &&
        this.mp.isVersus() &&
        viewerCastle &&
        !isSpecView
      );
      // Computer units (enemies in Solo & Co-op) on minimap — obey fog of war & on-screen visibility!
      for (const en of this.enemies) {
        if (en.dead !== 0) continue;
        if (!isSpecView) {
          if (en.x < camX || en.x > camX + viewW) continue;
          if (this.isEnemyHiddenByFog(en)) continue;
        }
        const ex = mx(Math.max(0, Math.min(ww, en.x)));
        const ey = my(Math.max(0, Math.min(wh, en.y)));
        drawRect(ex - 3, ey - 3, 6, 6, "#0f172a", 0.9);
        drawRect(ex - 2, ey - 2, 4, 4, "#3b82f6", 0.95);
      }

      for (const u of this.allPlayers) {
        if (u.dead !== 0 || u.netHidden) continue;
        const isEnemy = !isSpecView && viewerCastle && u.castle !== viewerCastle;
        if (isEnemy) {
          if (u.x < camX || u.x > camX + viewW) continue;
          if (useFog && !this.isUnitVisibleTo(u, viewerCastle)) continue;
        }
        const ux = mx(Math.max(0, Math.min(ww, u.x)));
        const uy = my(Math.max(0, Math.min(wh, u.y)));
        const col = u.castle === "right" ? "#3b82f6" : "#ff3b3b";
        drawRect(ux - 4, uy - 4, 8, 8, "#0f172a", 0.92);
        drawRect(ux - 2.5, uy - 2.5, 5, 5, col, 1);
      }

      // Red & Blue Kings on minimap (actual miniature king portraits!):
      // - Spectators always see both Kings.
      // - Players always see the ENEMY King, and only see their OWN King while at the throne
      //   (so if the enemy kidnaps your King, they disappear from your minimap and can hide!).
      const redAtThrone =
        this.kingR &&
        this.g.captureR === 0 &&
        this.kingR.walk === 0 &&
        Math.hypot(this.kingR.x - this.g.kingRx, this.kingR.y - this.g.kingRy) < 150;
      const blueAtThrone =
        this.kingB &&
        this.g.captureB === 0 &&
        this.kingB.walk === 0 &&
        Math.hypot(this.kingB.x - this.g.kingBx, this.kingB.y - this.g.kingBy) < 150;
      const kScale = Math.max(0.14, Math.min(0.28, sx * 2.7));
      const pulse = 0.78 + 0.22 * Math.sin(performance.now() * 0.008);
      const drawKingGlow = (kx, ky, outerCol, innerCol, spr) => {
        const gy = ky - 4;
        const r1 = 15 + 3 * pulse;
        const r2 = 10 + 2 * pulse;
        drawRect(kx - r1, gy - r1, r1 * 2, r1 * 2, outerCol, 0.28 * pulse);
        drawRect(kx - r2, gy - r2, r2 * 2, r2 * 2, innerCol, 0.55 * pulse);
        drawRect(kx - 7, gy - 7, 14, 14, "#ffffff", 0.75 * pulse);
        r.drawSpriteExt(spr, 0, kx, gy, kScale, kScale, 0, null, 1);
      };
      if (this.kingR && (isSpecView || viewerCastle === "right" || redAtThrone)) {
        const kx = mx(Math.max(0, Math.min(ww, this.kingR.x)));
        const ky = my(Math.max(0, Math.min(wh, this.kingR.y)));
        drawKingGlow(kx, ky, "#ff1e1e", "#ff4d4d", "sKingPortraitR");
      }
      if (this.kingB && (isSpecView || viewerCastle === "left" || blueAtThrone)) {
        const kx = mx(Math.max(0, Math.min(ww, this.kingB.x)));
        const ky = my(Math.max(0, Math.min(wh, this.kingB.y)));
        drawKingGlow(kx, ky, "#1e7bff", "#4da3ff", "sKingPortraitB");
      }

      // Current camera window outline
      const vx = mapX + Math.max(0, camX) * sx;
      const vw = Math.max(10, Math.min(mapW, viewW * sx));
      const vy = mapY + Math.max(0, this.camY || 0) * sy;
      const vh = Math.max(10, Math.min(mapH, (viewW >= 1400 ? VIEW_H : VIEW_H / 2) * sy));
      drawRect(vx, vy, vw, 2, "#fde68a", 0.92);
      drawRect(vx, Math.min(mapY + mapH - 2, vy + vh - 2), vw, 2, "#fde68a", 0.92);
      drawRect(vx, vy, 2, Math.min(mapY + mapH - vy, vh), "#fde68a", 0.92);
      drawRect(vx + vw - 2, vy, 2, Math.min(mapY + mapH - vy, vh), "#fde68a", 0.92);

      // Subtle off-screen arrows for friendly teammates (single-viewport; never leak kidnapped Kings!)
      if (viewerCastle !== null && viewW >= 1400) {
        const markers = [];
        for (const u of this.allPlayers) {
          if (u.dead !== 0 || u.netHidden) continue;
          if (viewerCastle !== "spectator" && u.castle !== viewerCastle) continue;
          if (u.ownerId && this.mp && this.mp.isOnline()) {
            const p = this.mp.getPlayer(u.ownerId);
            if (p && !p.isLocal) markers.push({ x: u.x, label: p.name.slice(0, 8), color: p.color });
          }
        }
        let leftY = 220;
        let rightY = 220;
        for (const m of markers) {
          if (m.x < camX - 40) {
            r.drawTextShadow(32, leftY, `◄ ${m.label}`, 0.62, m.color, 0.9, "left");
            leftY += 28;
          } else if (m.x > camX + viewW + 40) {
            r.drawTextShadow(VIEW_W - 32, rightY, `${m.label} ►`, 0.62, m.color, 0.9, "right");
            rightY += 28;
          }
        }
      }
    }

    renderHUD(r) {
      const g = this.g;
      const isOnline = !!(this.mp && this.mp.isOnline());
      const me = isOnline ? this.mp.players.find((p) => p.isLocal) : null;
      const isSpec = !!(isOnline && me && (me.isSpectator || me.castle === "spectator"));

      // Online Spectator HUD (no unit cards or action buttons; camera follow pills + scoreboard!)
      if (isSpec) {
        const activePlayers = this.mp.getActivePlayers();
        const drawRect = (x, y, w, h, col, alpha) => {
          if (r.useGL) r.fillRectGL(x, y, w, h, col, alpha);
          else {
            r.ctx.save();
            r.ctx.globalAlpha = alpha;
            r.ctx.fillStyle = col;
            r.ctx.fillRect(x, y, w, h);
            r.ctx.restore();
          }
        };
        const barW = Math.min(1100, 180 + activePlayers.length * 190);
        const bx = (VIEW_W - barW) / 2;
        drawRect(bx, 976, barW, 82, "#0f172a", 0.88);
        r.drawTextShadow(VIEW_W / 2, 984, "SPECTATING  |  WASD/Arrows: Free Pan  |  Q/E: Cycle Player  |  1-4: Jump", 0.58, "#cbd5e1", 1);

        // Camera follow buttons (Free Cam + Active Players 1–4)
        const freeActive = !this.spectateTargetId;
        drawRect(bx + 14, 1012, 134, 34, freeActive ? "#f2b632" : "#334155", 0.95);
        r.drawTextShadow(bx + 81, 1020, "Free Cam", 0.6, freeActive ? "#0f172a" : "#f8fafc", 1);
        activePlayers.forEach((pl, idx) => {
          const tx = bx + 162 + idx * 184;
          const active = this.spectateTargetId === pl.id;
          drawRect(tx, 1012, 174, 34, active ? pl.color : "#1e293b", 0.95);
          r.drawTextShadow(tx + 87, 1020, `${idx + 1}. ${pl.name}`, 0.58, active ? "#0f172a" : pl.color, 1);
        });

        // Top-right minimap (left of menu button) + stacked scoreboard below it
        this.renderMinimap(r, VIEW_W - 424, 14, 340, 143, this.camX, VIEW_W, "spectator");
        r.drawTextShadow(1496, 168, "SPECTATOR MODE", 0.72, "#cbd5e1", 1, "left");
        r.drawTextShadow(1496, 196, `Red: ${g.p1score} / ${g.goal}   Blue: ${g.p2score} / ${g.goal}`, 0.78, "#f8fafc", 1, "left");
        if (this.mp.statusToast) {
          r.drawTextShadow(960, 48, this.mp.statusToast.text, 0.88, this.mp.statusToast.color || "#ffd84d", 1);
        }
        if (this.matchEnd) {
          r.drawTextShadow(960, 260, this.matchEnd.message || "MATCH OVER", 1.5, "#ffd262", 1);
        }
        return;
      }

      const myUnits = isOnline && me ? this.mp.getCastleUnits(this, me.castle) : this.allPlayers.slice(0, 4);
      const selUnit = isOnline && me ? this.mp.getClaimedUnit(this, me) : this.allPlayers[g.selected];

      // Action buttons bottom-right
      if (selUnit && selUnit.hp > 0) {
        r.drawSpriteExt("sButtonsBG", 0, 1650, 950, 1, 1, 0, null, 1);
      }

      // Independent unit cards for slots 1–4 (supports any team mix + online claim badges!)
      const cardPop = [this.HSM, this.HArch, this.HRogue, this.HMage];
      for (let i = 0; i < Math.min(4, myUnits.length); i++) {
        const u = myUnits[i];
        const bx = 35 + i * 187;
        const px = 103 + i * 187;
        const isMine = isOnline && me ? u.ownerId === me.id : g.selected === i;
        const pop = isMine ? 1.2 : cardPop[i] && !isOnline ? cardPop[i] : 1;
        const isArchFamily = u.kind === "oMArcher" || u.kind === "oMRogue";
        const portraitSpr = isArchFamily ? "sHArch" : "sHSM";
        const tint =
          u.kind === "oMRogue" ? "#7be8a8" : u.kind === "oMMage" ? "#d39eff" : null;
        const lvlColor = tint || "#ffffff";

        r.drawHpBar(bx, 916, 28, "#00ff00", u.hp, u.hpMax, 20, "#008000");
        if (u.kind === "oMSM" || u.kind === "oMRogue") {
          r.drawHpBar(bx, 945, 18, "#ff0000", u.eng, u.engMax, 12, "#ff0000");
          if (u.lvl < 5) r.drawHpBar(bx, 964, 18, "#ffff00", u.xp, u.xpMax, 12, "#ffff00");
        } else if (u.kind === "oMMage") {
          r.drawHpBar(bx, 945, 18, "#3898ff", u.mana, u.manaMax, 12, "#3898ff");
          if (u.lvl < 5) r.drawHpBar(bx, 964, 18, "#ffff00", u.xp, u.xpMax, 12, "#ffff00");
        } else {
          if (u.lvl < 5) r.drawHpBar(bx, 945, 18, "#ffff00", u.xp, u.xpMax, 12, "#ffff00");
        }

        if (u.hurt === 1) r.drawSpriteExt("sAttkedOutline", 0, px, 870);
        if (u.dead === 0) {
          r.drawSpriteExt(portraitSpr, u.hurt, px, isArchFamily ? 870 : 866, pop, pop, 0, tint, 1);
        } else {
          r.drawSpriteExt(portraitSpr, 2, px, 866, pop, pop, 0, tint, 1);
          r.drawTextShadow(px, 854, Math.round(u.respawnTimer / 60), 1.1, "#ffffff", 1);
        }
        r.drawTextShadow(bx - 15, 900, u.lvl, 1, lvlColor, 1);

        if (isOnline) {
          const owner = this.mp.getPlayerByUnit(u);
          const tag = u.dead ? `${i + 1}: KO` : isMine ? `${i + 1}: YOU` : owner ? `${i + 1}: ${owner.name}` : `${i + 1}`;
          const tagCol = isMine && me ? me.color : owner ? owner.color : "#cbd5e1";
          r.drawTextShadow(px, 992, tag, 0.65, tagCol, 1);
        }
      }

      if (selUnit && selUnit.hp > 0) {
        if (selUnit.kind === "oMSM") {
          r.drawSpriteExt("sMSMButtons", 0, 1650, 950);
        } else if (selUnit.kind === "oMArcher") {
          r.drawSpriteExt("sMArchButtons", selUnit.arrow + 1, 1650, 950);
        } else if (selUnit.kind === "oMRogue") {
          r.drawTextShadow(1650, 922, "LMB: Dagger / Backstab", 0.72, "#7be8a8", 1);
          r.drawTextShadow(1650, 962, "RMB: Grappling Hook", 0.72, "#ffffff", 1);
        } else if (selUnit.kind === "oMMage") {
          r.drawTextShadow(1650, 922, "LMB: Firebolt (Hold!)", 0.72, "#d39eff", 1);
          r.drawTextShadow(1650, 962, "RMB: Arcane Gust", 0.72, "#ffffff", 1);
        }
      }

      // Top-right live miniaturized minimap (left of menu button) + Capture counters stacked cleanly below
      const viewerCastle = isOnline && me ? me.castle : "left";
      const mmX = VIEW_W - 424; // 1496..1836, leaving 12px gap before menu button at 1848..1902
      this.renderMinimap(r, mmX, 14, 340, 143, this.camX, VIEW_W, viewerCastle);

      if (isOnline && me) {
        const peer = this.mp.players.find((p) => !p.isLocal);
        const cLabel = me.castle === "right" ? "BLUE CASTLE" : "RED CASTLE";
        const cCol = me.castle === "right" ? "#60a5fa" : "#ff6b6b";
        r.drawTextShadow(mmX, 166, cLabel, 0.72, cCol, 1, "left");
        if (peer && peer.latencyMs > 0) {
          const pCol = peer.latencyMs < 80 ? "#4ade80" : peer.latencyMs < 160 ? "#fbbf24" : "#f87171";
          r.drawTextShadow(mmX + 340, 166, `${peer.latencyMs}ms`, 0.72, pCol, 1, "right");
        }
        r.drawTextShadow(mmX, 194, `Red: ${g.p1score} / ${g.goal}`, 0.78, "#ff3b3b", 1, "left");
        r.drawTextShadow(mmX + 170, 194, `Blue: ${g.p2score} / ${g.goal}`, 0.78, "#3b82ff", 1, "left");
      } else {
        r.drawTextShadow(mmX, 168, `Captures: ${g.p1score} / ${g.goal}`, 0.8, "#ff2a2a", 1, "left");
        r.drawTextShadow(mmX, 198, `Captures: ${g.p2score} / ${g.goal}`, 0.8, "#3b82ff", 1, "left");
      }
      if (g.captureB === 1) r.drawSpriteExt("sKingPortraitB", 0, mmX + 290, 184, 0.7, 0.7);
      if (g.captureR === 1) r.drawSpriteExt("sKingPortraitR", 0, mmX + 324, 184, 0.7, 0.7);

      // Online status toast (top-center, clear of minimap & menu button)
      if (isOnline && this.mp.statusToast) {
        r.drawTextShadow(960, 102, this.mp.statusToast.text, 0.88, this.mp.statusToast.color || "#ffd84d", 1);
      }

      // Hovered Enemy or Blue Door HP bar (top-center)
      for (const en of this.enemies) {
        if (en.text && en.dead < 2) {
          r.drawSpriteStretchedExt("sBar", 0, 840, 60, 270, 28, "#800000", 1);
          if (en.hp > 0) {
            r.drawSpriteStretchedExt("sBar", 0, 840, 60, (en.hp * 270) / en.hpmax, 28, "#ff0000", 1);
          }
          r.drawTextShadow(975, 28, E.ENEMY_NAMES[en.names2], 1, "#ffffff", 1);
          break;
        }
      }
      if (this.mouseHover instanceof E.Door && this.mouseHover.left === 0 && this.mouseHover.hp > 0) {
        const d = this.mouseHover;
        r.drawSpriteStretchedExt("sBar", 0, 840, 60, 270, 28, "#800000", 1);
        r.drawSpriteStretchedExt("sBar", 0, 840, 60, (d.hp * 270) / d.hpmax, 28, "#ff0000", 1);
        r.drawTextShadow(975, 28, "Door", 1, "#ffffff", 1);
      }

      // Event banners
      if (g.onscreentext > 0) {
        const a = g.onscreentext;
        if (g.onscreentexttype === 1) r.drawTextShadow(960, 130, "Red Team has taken The Blue King!", 1.2, "#ff3b3b", a);
        if (g.onscreentexttype === 2) r.drawTextShadow(960, 130, "Red Team has CAPTURED The Blue King!", 1.2, "#ff3b3b", a);
        if (g.onscreentexttype === 3) r.drawTextShadow(960, 130, "Red Team has DROPPED The Blue King!", 1.2, "#4da3ff", a);
        if (g.onscreentexttype === 4) r.drawTextShadow(960, 600, "Archer now has Flaming Arrows!", 1.2, "#ffbe3b", a);
        if (g.onscreentexttype === 5) r.drawTextShadow(960, 130, "Blue Team has taken The Red King!", 1.2, "#4da3ff", a);
        if (g.onscreentexttype === 6) r.drawTextShadow(960, 130, "Blue Team has CAPTURED The Red King!", 1.2, "#4da3ff", a);
        if (g.onscreentexttype === 7) r.drawTextShadow(960, 130, "Blue Team has DROPPED The Red King!", 1.2, "#ff3b3b", a);
        if (g.onscreentexttype === 8) r.drawTextShadow(960, 130, "Bats flee the tunnel! A Secret Elixir appears!", 1.15, "#fde68a", a);
        if (g.onscreentexttype === 9) r.drawTextShadow(960, 130, "Full-Team Heal Elixir Activated!", 1.2, "#4ade80", a);
      }

      // Victory / Defeat / Forfeit banners (relative to each player's own castle in Online Versus!)
      if (this.matchEnd && this.matchEnd.reason === "forfeit") {
        const myCastle = isOnline && me ? me.castle : "left";
        const iWon = this.matchEnd.winner === myCastle;
        const msg =
          isOnline && this.mp.isVersus()
            ? iWon
              ? "Opponent Left — YOU WIN!"
              : "Match Ended by Forfeit"
            : this.matchEnd.message || "Opponent Left — Win by Forfeit!";
        r.drawTextShadow(960, 260, msg, 1.45, iWon ? "#4ade80" : "#f87171", 1);
        r.drawTextShadow(960, 340, "Use the button below to return to Title.", 0.88, "#f8fafc", 1);
      } else if (g.p1score >= g.goal || g.p2score >= g.goal) {
        const winner = g.p1score >= g.goal ? "left" : "right";
        const myCastle = isOnline && me ? me.castle : "left";
        const iWon = winner === myCastle;
        const winCol = winner === "left" ? "#ff2a2a" : "#3b82ff";
        const spr = iWon ? "sVictory" : "sDefeat";
        r.drawSpriteExt(spr, 0, 965, 285, 1, 1, 0, "#000000", 0.3);
        r.drawSpriteExt(spr, 0, 960, 280, 1, 1, 0, winCol, 1);
        if (!isOnline || (me && me.isHost)) {
          r.drawTextShadow(960, 380, "Press 'R' to Restart", 1, "#ffffff", 1);
        }
      }
    }

    // Horizontal Split-Screen HUD: one compact bar per 1920x540 viewport
    renderSplitHUD(r, viewports) {
      const g = this.g;
      const mp = this.mp;
      const classShort = { oMSM: "SWD", oMArcher: "ARC", oMRogue: "ROG", oMMage: "MAG" };

      const drawRect = (x, y, w, h, col, alpha) => {
        if (r.useGL) r.fillRectGL(x, y, w, h, col, alpha);
        else {
          r.ctx.save();
          r.ctx.globalAlpha = alpha;
          r.ctx.fillStyle = col;
          r.ctx.fillRect(x, y, w, h);
          r.ctx.restore();
        }
      };

      for (let vi = 0; vi < viewports.length; vi++) {
        const vp = viewports[vi];
        const p = vp.player;
        const compact = vp.w < 1200; // 960x540 quadrant in 3P/4P split-screen
        const barY = vp.y + vp.h - (compact ? 66 : 76);
        const castleUnits = mp.getCastleUnits(this, p.castle);
        const castleLabel = p.castle === "right" ? "BLUE" : "RED";
        const castleCol = p.castle === "right" ? "#60a5fa" : "#ff6b6b";
        const claimHint =
          p.inputSource === "gamepad"
            ? "L1/R1"
            : p.inputSource === "keyboard_right"
            ? "Num 1-4"
            : "1-4";

        // Player badge left pill
        const badgeW = compact ? 136 : 210;
        const badgeH = compact ? 58 : 66;
        drawRect(vp.x + 10, barY, badgeW, badgeH, p.color, 0.92);
        drawRect(vp.x + 13, barY + 3, badgeW - 6, badgeH - 6, "#0f172a", 0.92);
        r.drawTextShadow(
          vp.x + (compact ? 18 : 24),
          barY + (compact ? 8 : 10),
          `${p.name}${!compact && p.hasMouse ? " [MOUSE]" : ""}`,
          compact ? 0.56 : 0.68,
          p.color,
          1,
          "left"
        );
        r.drawTextShadow(
          vp.x + (compact ? 18 : 24),
          barY + (compact ? 30 : 34),
          compact ? `${castleLabel} | ${claimHint}` : `${castleLabel} CASTLE | ${claimHint}: Claim`,
          compact ? 0.46 : 0.52,
          castleCol,
          0.95,
          "left"
        );

        // 4 unit selection cards showing claim status (YOU / partner name / blank when free)
        const cardStart = vp.x + (compact ? 154 : 234);
        const cardW = compact ? 116 : 170;
        const cardGap = compact ? 122 : 180;
        const barInnerW = cardW - (compact ? 12 : 20);
        for (let si = 0; si < castleUnits.length; si++) {
          const u = castleUnits[si];
          const cx = cardStart + si * cardGap;
          const isMine = u.ownerId === p.id;
          const owner = mp.getPlayerByUnit(u);
          const borderCol = isMine ? p.color : owner ? owner.color : u.dead ? "#475569" : "#94a3b8";
          const statusText = u.dead
            ? `${Math.ceil(u.respawnTimer / 60)}s`
            : isMine
            ? "YOU"
            : owner
            ? owner.name.slice(0, compact ? 5 : 10)
            : "";

          drawRect(cx, barY, cardW, badgeH, borderCol, isMine ? 1 : 0.72);
          drawRect(cx + 3, barY + 3, cardW - 6, badgeH - 6, isMine ? "#1e293b" : "#0f172a", 0.92);

          r.drawTextShadow(
            cx + (compact ? 6 : 10),
            barY + (compact ? 6 : 7),
            compact ? `${si + 1}.${classShort[u.kind] || "U"}` : `${si + 1}. ${classShort[u.kind] || "UNIT"} L${u.lvl}`,
            compact ? 0.48 : 0.58,
            "#f8fafc",
            1,
            "left"
          );
          if (statusText) {
            r.drawTextShadow(
              cx + cardW - (compact ? 6 : 10),
              barY + (compact ? 6 : 7),
              statusText,
              compact ? 0.46 : 0.54,
              isMine ? p.color : owner ? owner.color : "#cbd5e1",
              1,
              "right"
            );
          }

          // HP bar
          const hpRatio = u.hpMax > 0 ? Math.max(0, Math.min(1, u.hp / u.hpMax)) : 0;
          drawRect(cx + (compact ? 6 : 10), barY + (compact ? 28 : 33), barInnerW, compact ? 8 : 10, "#1f2937", 1);
          if (hpRatio > 0) drawRect(cx + (compact ? 6 : 10), barY + (compact ? 28 : 33), barInnerW * hpRatio, compact ? 8 : 10, "#22c55e", 1);

          // Secondary bar (stamina / mana / XP)
          let secRatio = 0;
          let secCol = "#facc15";
          if (u.kind === "oMSM" || u.kind === "oMRogue") {
            secRatio = u.engMax > 0 ? u.eng / u.engMax : 0;
            secCol = "#ef4444";
          } else if (u.kind === "oMMage") {
            secRatio = u.manaMax > 0 ? u.mana / u.manaMax : 0;
            secCol = "#38bdf8";
          } else {
            secRatio = u.xpMax > 0 ? u.xp / u.xpMax : 0;
            secCol = "#facc15";
          }
          drawRect(cx + (compact ? 6 : 10), barY + (compact ? 40 : 47), barInnerW, compact ? 6 : 7, "#1f2937", 1);
          if (secRatio > 0) drawRect(cx + (compact ? 6 : 10), barY + (compact ? 40 : 47), barInnerW * Math.max(0, Math.min(1, secRatio)), compact ? 6 : 7, secCol, 1);
        }

        // Disconnected pad indicator
        if (!p.connected) {
          const dw = compact ? 340 : 440;
          drawRect(vp.x + vp.w / 2 - dw / 2, vp.y + 14, dw, 40, "#7f1d1d", 0.92);
          r.drawTextShadow(vp.x + vp.w / 2, vp.y + 23, `${p.name} controller disconnected!`, compact ? 0.6 : 0.78, "#fecaca", 1);
        }

        // Compact capture scoreboard per viewport top-right
        const sw = compact ? 168 : 222;
        drawRect(vp.x + vp.w - sw - 12, vp.y + 12, sw, compact ? 48 : 62, "#0f172a", 0.76);
        r.drawTextShadow(
          vp.x + vp.w - sw / 2 - 12,
          vp.y + (compact ? 17 : 18),
          `R:${g.p1score}/${g.goal}  B:${g.p2score}/${g.goal}`,
          compact ? 0.56 : 0.68,
          "#f8fafc",
          1
        );
        const capTxt =
          g.captureB && g.captureR
            ? "BOTH KINGS!"
            : g.captureB
            ? "Blue Taken"
            : g.captureR
            ? "Red Taken"
            : mp.isVersus()
            ? compact ? "VERSUS" : "VERSUS SPLIT-SCREEN"
            : compact ? "CO-OP" : "CO-OP SPLIT-SCREEN";
        r.drawTextShadow(
          vp.x + vp.w - sw / 2 - 12,
          vp.y + (compact ? 36 : 44),
          capTxt,
          compact ? 0.46 : 0.56,
          g.captureB ? "#ff6b6b" : g.captureR ? "#60a5fa" : "#cbd5e1",
          1
        );

        // Live miniaturized arena minimap per split-screen viewport
        const mmW = compact ? 160 : 220;
        const mmH = Math.round(mmW * ((this.height || 1850) / (this.width || 4400)));
        this.renderMinimap(r, vp.x + (vp.w - mmW) / 2, vp.y + 8, mmW, mmH, vp.camX, vp.w, null);
      }

      // Status toast on split divider (dibs rejected, controller lost/reconnected, etc.)
      if (mp && mp.statusToast) {
        drawRect(VIEW_W / 2 - 260, VIEW_H / 2 - 24, 520, 48, "#0f172a", 0.92);
        r.drawTextShadow(VIEW_W / 2, VIEW_H / 2 - 12, mp.statusToast.text, 0.82, mp.statusToast.color || "#ffd84d", 1);
      }

      // Event banner centered across divider
      if (g.onscreentext > 0) {
        const a = g.onscreentext;
        const msgs = {
          1: ["Red Team took The Blue King!", "#ff3b3b"],
          2: ["Red Team CAPTURED The Blue King!", "#ff3b3b"],
          3: ["Red Team DROPPED The Blue King!", "#4da3ff"],
          4: ["Flaming Arrows Unlocked!", "#ffbe3b"],
          5: ["Blue Team took The Red King!", "#4da3ff"],
          6: ["Blue Team CAPTURED The Red King!", "#4da3ff"],
          7: ["Blue Team DROPPED The Red King!", "#ff3b3b"],
          8: ["Bats flee the tunnel! Secret Elixir appears!", "#fde68a"],
          9: ["Full-Team Heal Elixir Activated!", "#4ade80"],
        };
        const m = msgs[g.onscreentexttype];
        if (m) r.drawTextShadow(VIEW_W / 2, VIEW_H / 2 - 74, m[0], 1.15, m[1], a);
      }

      // Match end banner
      if (g.p1score >= g.goal || g.p2score >= g.goal) {
        const redWin = g.p1score >= g.goal;
        const title = mp.isVersus()
          ? redWin
            ? "RED CASTLE WINS!"
            : "BLUE CASTLE WINS!"
          : redWin
          ? "VICTORY!"
          : "DEFEAT!";
        drawRect(VIEW_W / 2 - 330, VIEW_H / 2 - 110, 660, 210, "#0f172a", 0.9);
        r.drawTextShadow(VIEW_W / 2, VIEW_H / 2 - 80, title, 1.9, redWin ? "#ff4d4d" : "#4da3ff", 1);
        r.drawTextShadow(VIEW_W / 2, VIEW_H / 2 - 12, "Press 'R' to Restart", 0.9, "#f8fafc", 1);
      }
    }
  }

  // =========================================================================
  // APPLICATION / MENUS / SCREEN FLOW
  // =========================================================================
  class GameApp {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.renderer = new YTK.Renderer(this.canvas);
      this.input = new InputManager(this.canvas);
      this.mp = new YTK.multiplayer.MultiplayerManager(this);
      this.net = new YTK.NetworkManager(this);
      this.voice = new YTK.VoiceManager(this);
      this.input.mp = this.mp;
      this.mp.initSolo();
      this.netOverlay = document.getElementById("net-overlay");
      this.netCard = document.getElementById("net-card");
      this.voiceHud = document.getElementById("voice-hud");
      this.touchControls = document.getElementById("touch-controls");
      this.isTouchDevice = !!(
        window.matchMedia &&
        window.matchMedia("(pointer: coarse)").matches &&
        window.matchMedia("(hover: none)").matches
      );
      this._initTouchControls();
      this.netOverlayMode = null; // null | "host" | "join" | "notice"
      this.pendingJoinRoom = new URLSearchParams(window.location.search).get("room");

      this.voice.onStateChange = () => {
        this._updateVoiceHud();
        this._updateLobbyVoiceElements();
      };

      const saved = this._loadSettings();
      this.onlineDisplayName = saved.onlineDisplayName || "Player 1";
      this.joinNameDraft = saved.joinNameDraft || "Player 2";
      this.settings = {
        goal: saved.goal || 3,
        autoSwitch: typeof saved.autoSwitch === "boolean" ? saved.autoSwitch : true,
        difficulty: saved.difficulty || "Normal",
        team: Array.isArray(saved.team) && saved.team.length === 4 ? saved.team : ["oMSM", "oMArcher", "oMRogue", "oMMage"],
        rightTeam:
          Array.isArray(saved.rightTeam) && saved.rightTeam.length === 4
            ? saved.rightTeam
            : ["oMSM", "oMArcher", "oMRogue", "oMMage"],
      };

      this.net.onStatusChange = () => {
        this._refreshNetOverlay();
        this._updateVoiceHud();
      };
      this.net.onInviteReady = () => {
        this._refreshNetOverlay();
        this._updateVoiceHud();
      };
      this.net.onLobbyUpdate = () => {
        this._updateLobbyVoiceElements();
        this._updateVoiceHud();
        if (this.netOverlayMode === "host" && !document.activeElement?.matches?.("#net-card input[type='text']")) {
          this._refreshNetOverlay();
        }
      };
      this.net.onError = (msg) => {
        if (this.netOverlayMode) {
          this._refreshNetOverlay(msg, true);
        } else {
          this._openNoticeOverlay("Connection Error", msg, true);
        }
      };
      this.net.onHostEnded = (msg) => {
        this._openNoticeOverlay("Game Ended", msg || "The host ended the game.", true);
      };

      window.addEventListener("gamepadconnected", (e) => {
        this.mp.onGamepadConnected(e.gamepad);
      });
      window.addEventListener("gamepaddisconnected", (e) => {
        this.mp.onGamepadDisconnected(e.gamepad);
      });

      this.screen = "loading"; // loading | title | logo | splash | playing
      this.modal = null; // null | mode_choice | play_setup | local_setup | pause | options | controls
      this.pendingMpMode = "coop"; // "coop" | "versus"
      this.pendingIntro = false;
      this.controlsTab = "overview"; // "overview" | "keyboard_left" | "keyboard_right" | "gamepad"
      this.remapTarget = null; // { profileId, actionKey }
      this.pauseIndex = 0;
      this.titleIndex = 0;

      // Logo video sequence state
      this.logoVideo = document.createElement("video");
      this.logoVideo.src = (window.YTK_DATA && window.YTK_DATA.logoVideo) || "assets/logo.mp4";
      this.logoVideo.muted = true;
      this.logoVideo.playsInline = true;
      this.logoVideo.preload = "auto";
      this.logoTimer = 50;
      this.logoHoldTimer = -1;
      this.logoStarted = false;
      this.logoAlpha = 1;
      this.logoEnded = false;
      this.logoVideo.addEventListener("ended", () => {
        this.logoEnded = true;
      });

      // Splash sequence state
      this.splashTimer = 100;

      this.world = null;
      this.buttons = [];
      this.lastTime = performance.now();
      this.accum = 0;
    }

    start() {
      YTK.audio.init();
      this.renderer.loadAll(null, () => {
        this.screen = "title";
        YTK.audio.playMusic("MenuMusic");
        // Invite link (?room=XXXX): jump straight into the Join panel!
        if (this.pendingJoinRoom) {
          this._openGuestJoinOverlay(this.pendingJoinRoom);
        }
      });

      const loop = (now) => {
        let dt = Math.min(0.1, (now - this.lastTime) / 1000);
        this.lastTime = now;
        const stepSec = 1 / 60;
        if (dt >= 0.015 && dt <= 0.0185) dt = stepSec;
        this.accum += dt;

        let ticks = 0;
        while (this.accum >= stepSec && ticks < 4) {
          this._tick();
          this.accum -= stepSec;
          ticks++;
        }

        this._render();
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }

    isPausedOrModal() {
      return this.screen !== "playing" || this.modal !== null;
    }

    _togglePause() {
      if (this.screen !== "playing") return;
      if (this.modal === "options" || this.modal === "controls") {
        this.remapTarget = null;
        this.mp.remapCapture = null;
        this.modal = "pause";
      } else if (this.modal === "pause") {
        this.modal = null;
      } else {
        this.modal = "pause";
        this.pauseIndex = 0;
      }
      YTK.audio.playSfx("sndJump");
      this._updateVoiceHud();
    }

    _tick() {
      const camX = this.world ? this.world.camX : 0;
      const camY = this.world ? this.world.camY : 0;
      this.input.snapshotTick(camX, camY);

      // Update cursor visibility
      const showSplitCursor =
        this.mp.isLocalSplitScreen() && this.mp.mouseOwnerId !== null;
      const hideCursor =
        this.screen === "playing" &&
        this.modal === null &&
        (!this.mp.isLocalSplitScreen() || showSplitCursor);
      this.canvas.classList.toggle("hide-cursor", hideCursor);

      // Skip global & voice hotkeys while actively capturing a remap key or typing in online overlay
      if (!this.mp.remapCapture && !this.netOverlayMode) {
        if (this.input.pressed("KeyN")) {
          YTK.audio.setSfxEnabled(!YTK.audio.sfxEnabled);
        }
        if (this.input.pressed("KeyM")) {
          YTK.audio.setMusicEnabled(!YTK.audio.musicEnabled);
        }
        if (this.input.pressed("F4")) {
          this._toggleFullscreen();
        }
        if (this.voice && this.net.isActive()) {
          this.voice.pollVoiceControls(this.input.keysDown, this.input.keysPressed);
        }
      }

      if (this.screen === "title") {
        this._tickTitle();
      } else if (this.screen === "logo") {
        this._tickLogo();
      } else if (this.screen === "splash") {
        this._tickSplash();
      } else if (this.screen === "playing") {
        this._tickPlaying();
      }

      this._updateTouchControls();
      this.input.consumeTick();
    }

    _toggleFullscreen() {
      if (!document.fullscreenElement) {
        this.canvas.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    }

    _tickTitle() {
      if (this.netOverlayMode) {
        this.mp.tickToast();
        return;
      }

      if (this.modal === "controls") {
        this.mp.pollDevices(null, null);
        this._tickModalButtons();
        if (this.input.pressed("Escape") && !this.mp.remapCapture) {
          this.remapTarget = null;
          this.modal = null;
          YTK.audio.playSfx("sndJump");
        }
        return;
      }

      if (this.modal === "local_setup") {
        this.mp.setupOpen = true;
        this.mp.pollDevices(null, null);
        this._tickModalButtons();
        if (this.input.pressed("Escape")) {
          this.mp.setupOpen = false;
          this.modal = "mode_choice";
          YTK.audio.playSfx("sndJump");
        }
        return;
      }

      if (this.modal === "mode_choice" || this.modal === "options" || this.modal === "play_setup") {
        this.mp.tickToast();
        this._tickModalButtons();
        if (this.input.pressed("Escape")) {
          this.modal = null;
          YTK.audio.playSfx("sndJump");
        }
        return;
      }

      this._handleButtonMouseClick();
      if (this.input.pressed("ArrowDown") || this.input.pressed("KeyS")) {
        this.titleIndex = (this.titleIndex + 1) % 5;
        YTK.audio.playSfx("sndJump");
      }
      if (this.input.pressed("ArrowUp") || this.input.pressed("KeyW")) {
        this.titleIndex = (this.titleIndex + 4) % 5;
        YTK.audio.playSfx("sndJump");
      }
      if (this.input.pressed("Enter") || this.input.pressed("Space")) {
        this._activateTitleOption(this.titleIndex);
      }
    }

    _activateTitleOption(idx) {
      YTK.audio.playSfx("sndSwordHit1");
      if (idx === 0) {
        this.mp.initSolo();
        this.pendingIntro = false;
        this.modal = "play_setup";
      } else if (idx === 1) {
        this.pendingMpMode = "coop";
        this.modal = "mode_choice";
      } else if (idx === 2) {
        this.pendingMpMode = "versus";
        this.modal = "mode_choice";
      } else if (idx === 3) {
        this.controlsTab = "overview";
        this.remapTarget = null;
        this.mp.remapCapture = null;
        this.modal = "controls";
      } else if (idx === 4) {
        this.modal = "options";
      }
    }

    startIntro() {
      YTK.audio.stopAll();
      this.mp.setupOpen = false;
      this.screen = "logo";
      this.modal = null;
      this.logoTimer = 45;
      this.logoHoldTimer = -1;
      this.logoStarted = false;
      this.logoAlpha = 1;
      this.logoEnded = false;
      try {
        this.logoVideo.pause();
        this.logoVideo.currentTime = 0;
      } catch (_) {}
    }

    startBattle() {
      try {
        this.logoVideo.pause();
      } catch (_) {}
      YTK.audio.stopAll();
      this.mp.setupOpen = false;
      this.mp.statusToast = null;
      this.remapTarget = null;
      this.mp.remapCapture = null;
      this._closeNetOverlay();
      this.world = new World(this.input, this.settings, this.mp);
      this.screen = "playing";
      this.modal = null;
      this.pauseIndex = 0;
      if (this.net.isHost()) {
        this.net.sendGameStart();
      }
      this._updateVoiceHud();
      YTK.audio.playMusic(choose(["BattleMusic1", "BattleMusic2", "BattleMusic3", "BattleMusic4"]));
    }

    startOnlineGuestWorld() {
      YTK.audio.stopAll();
      this.mp.setupOpen = false;
      this.mp.statusToast = null;
      this.remapTarget = null;
      this.mp.remapCapture = null;
      this._closeNetOverlay();
      this.world = new World(this.input, this.settings, this.mp);
      this.screen = "playing";
      this.modal = null;
      this.pauseIndex = 0;
      this._updateVoiceHud();
      YTK.audio.playMusic(choose(["BattleMusic1", "BattleMusic2", "BattleMusic3", "BattleMusic4"]));
    }

    _tickLogo() {
      if (this.logoTimer > 0) {
        this.logoTimer--;
        if (this.logoTimer === 0) {
          this.logoStarted = true;
          this.logoVideo.currentTime = 0;
          this.logoVideo.play().catch(() => {
            this.logoEnded = true;
          });
          YTK.audio.playSfx("sndLogo");
        }
      }
      if (this.logoStarted && this.logoEnded) {
        if (this.logoHoldTimer < 0) this.logoHoldTimer = 45;
        else if (this.logoHoldTimer > 0) {
          this.logoHoldTimer--;
        } else {
          this.logoAlpha = Math.max(0, this.logoAlpha - 0.015);
        }
      }
      if (this.input.anyKeyPressed || this.input.anyMousePressed || this.logoAlpha <= 0) {
        try {
          this.logoVideo.pause();
        } catch (_) {}
        YTK.audio.stopAll();
        this.screen = "splash";
        this.splashTimer = 100;
      }
    }

    _tickSplash() {
      this.splashTimer--;
      if (this.input.anyKeyPressed || this.input.anyMousePressed || this.splashTimer <= 0) {
        this.startBattle();
      }
    }

    _tickPlaying() {
      const inp = this.input;

      if (this.netOverlayMode) {
        this.mp.clearFrameInputs();
        return;
      }

      if (inp.pressed("Escape") && !this.mp.remapCapture) {
        this._togglePause();
        return;
      }

      // Quick restart on Shift+R anytime, or R when match ended (disabled on online guests!)
      const isGuest = this.net.isGuest();
      const matchEnded =
        !!this.world.matchEnd ||
        this.world.g.p1score >= this.world.g.goal ||
        this.world.g.p2score >= this.world.g.goal;
      if (!isGuest && !this.mp.remapCapture && (inp.down("ShiftLeft") || inp.down("ShiftRight")) && inp.pressed("KeyR")) {
        this.startBattle();
        return;
      }
      if (!isGuest && !this.mp.remapCapture && matchEnded && inp.pressed("KeyR")) {
        this.startBattle();
        return;
      }

      if (this.modal === "pause") {
        this.mp.clearFrameInputs();
        this._handleButtonMouseClick();
        if (inp.moveD2) {
          this.pauseIndex = (this.pauseIndex + 1) % 5;
          YTK.audio.playSfx("sndJump");
        }
        if (inp.moveU2) {
          this.pauseIndex = (this.pauseIndex + 4) % 5;
          YTK.audio.playSfx("sndJump");
        }
        if (inp.confirm) {
          this._activatePauseOption(this.pauseIndex);
        }
        return;
      }

      if (this.modal === "options" || this.modal === "controls") {
        this.mp.clearFrameInputs();
        if (this.modal === "controls") this.mp.pollDevices(null, null);
        this._tickModalButtons();
        return;
      }

      // Top-left menu button or match-end buttons click (when unpaused)
      if (this._handleButtonMouseClick()) return;

      // Poll local keyboard/gamepad/mouse inputs (Phase 1 local split OR Phase 2 online)
      this.mp.pollDevices(this.world, () => this._togglePause());

      if (isGuest) {
        const me = this.mp.getPlayer(this.net.myPlayerId);
        const isSpec = !!(me && (me.isSpectator || me.castle === "spectator"));
        this.net.stepGuestVisuals(this.world);

        if (isSpec) {
          // Spectator camera controls: Q/E/Tab cycle followed player, 1-4 jump to player, WASD/Arrows free pan
          const active = this.mp.getActivePlayers();
          if (inp.pressed("KeyQ")) {
            if (!active.length) this.world.spectateTargetId = null;
            else {
              const cur = active.findIndex((p) => p.id === this.world.spectateTargetId);
              this.world.spectateTargetId = active[(cur - 1 + active.length) % active.length].id;
            }
          } else if (inp.pressed("KeyE") || inp.pressed("Tab")) {
            if (!active.length) this.world.spectateTargetId = null;
            else {
              const cur = active.findIndex((p) => p.id === this.world.spectateTargetId);
              this.world.spectateTargetId = active[(cur + 1) % active.length].id;
            }
          }
          for (let i = 0; i < 4; i++) {
            if (inp.pressed("Digit" + (i + 1)) && active[i]) {
              this.world.spectateTargetId = active[i].id;
            }
          }
          const panX = (inp.moveR ? 1 : 0) - (inp.moveL ? 1 : 0);
          const panY = (inp.moveD ? 1 : 0) - (inp.moveU ? 1 : 0);
          if (panX !== 0 || panY !== 0) {
            this.world.spectateTargetId = null;
            this.world.camX = Math.max(0, Math.min(this.world.width - VIEW_W, this.world.camX + panX * 18));
            this.world.camY = Math.max(0, Math.min(this.world.height - VIEW_H, this.world.camY + panY * 14));
          } else if (this.world.spectateTargetId) {
            const targetP = this.mp.getPlayer(this.world.spectateTargetId);
            const targetU = targetP ? this.mp.getClaimedUnit(this.world, targetP) : null;
            if (targetU) {
              const tx = Math.max(0, Math.min(this.world.width - VIEW_W, targetU.x - VIEW_W / 2));
              const ty = Math.max(0, Math.min(this.world.height - VIEW_H, targetU.y - VIEW_H / 2));
              const dx = tx - this.world.camX;
              const dy = ty - this.world.camY;
              this.world.camX += Math.abs(dx) <= 45 ? dx : Math.sign(dx) * 45;
              this.world.camY += Math.abs(dy) <= 45 ? dy : Math.sign(dy) * 45;
            }
          }
          return;
        }

        if (me) {
          this.net.sendGuestInput(me.input);
        }
        // Read-only hover/tooltip sync on guest so prop clickable flags are never mutated locally
        this.world._updateHoverAndClicks(true);
        const myUnit = me ? this.mp.getClaimedUnit(this.world, me) : null;
        if (myUnit) {
          const tx = Math.max(0, Math.min(this.world.width - VIEW_W, myUnit.x - VIEW_W / 2));
          const ty = Math.max(0, Math.min(this.world.height - VIEW_H, myUnit.y - VIEW_H / 2));
          const dx = tx - this.world.camX;
          const dy = ty - this.world.camY;
          this.world.camX += Math.abs(dx) <= 45 ? dx : Math.sign(dx) * 45;
          this.world.camY += Math.abs(dy) <= 45 ? dy : Math.sign(dy) * 45;
        }
        return;
      }

      this.world.step();
      if (this.net.isHost()) {
        this.mp.clearNetworkEdges();
      }
    }

    _activatePauseOption(idx) {
      YTK.audio.playSfx("sndSwordHit1");
      if (idx === 0) this.modal = null;
      else if (idx === 1) {
        if (!this.net.isGuest()) this.startBattle();
      } else if (idx === 2) this.modal = "options";
      else if (idx === 3) this.modal = "controls";
      else if (idx === 4) {
        this._leaveToTitle();
      }
    }

    _leaveToTitle() {
      if (this.voice) {
        this.voice.leaveVoice(true);
      }
      if (this.net.isActive()) {
        this.net.shutdown(this.net.isHost());
      }
      this.mp.initSolo();
      this._closeNetOverlay();
      this._updateVoiceHud();
      YTK.audio.stopAll();
      this.world = null;
      this.modal = null;
      this.screen = "title";
      YTK.audio.playMusic("MenuMusic");
      if (window.location.search.includes("room=")) {
        try {
          window.history.replaceState({}, "", window.location.pathname);
        } catch (_) {}
      }
    }

    _tickModalButtons() {
      this._handleButtonMouseClick();
    }

    _handleButtonMouseClick() {
      const mx = this.input.mouseViewX;
      const my = this.input.mouseViewY;
      for (const b of this.buttons) {
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
          if (b.onHover) b.onHover();
          if (this.input.mousePressed.has(0)) {
            b.onClick();
            return true;
          }
        }
      }
      return false;
    }

    _render() {
      const r = this.renderer;
      const ctx = r.ctx;
      this.buttons.length = 0;

      if (!r.ready || this.screen === "loading") {
        r.drawLoadingScreen();
        return;
      }

      if (this.screen === "title") {
        if (r.useGL) {
          r.beginGL(0, 0);
          r.drawSpriteExt("sSplashScreen", 0, 960, 540, 1, 1, 0, null, 1);
          r.flushGL();
          ctx.clearRect(0, 0, VIEW_W, VIEW_H);
          r.prevUiLen = -1;
        }
        this._renderTitle(r, ctx);
        return;
      }

      if (this.screen === "logo") {
        if (r.useGL) {
          r.beginGL(0, 0);
          r.fillRectGL(0, 0, VIEW_W, VIEW_H, "#ffffff", 1);
          r.flushGL();
          r.prevUiLen = -1;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        if (this.logoVideo.readyState >= 2) {
          const vw = this.logoVideo.videoWidth || 816;
          const vh = this.logoVideo.videoHeight || 784;
          ctx.save();
          ctx.globalAlpha = this.logoAlpha;
          ctx.drawImage(this.logoVideo, 960 - vw / 2, 393 - vh / 2, vw, vh);
          ctx.restore();
        }
        r.drawTextShadow(960, 1020, "Click or press any key to skip", 0.85, "#666666", 0.7);
        return;
      }

      if (this.screen === "splash") {
        if (r.useGL) {
          r.beginGL(0, 0);
          r.fillRectGL(0, 0, VIEW_W, VIEW_H, "#000000", 1);
          r.drawSpriteExt("sSplashScreen", 0, 960, 540, 1, 1, 0, null, 1);
          r.flushGL();
          ctx.clearRect(0, 0, VIEW_W, VIEW_H);
          r.prevUiLen = -1;
        } else {
          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, VIEW_W, VIEW_H);
          r.drawSpriteExt("sSplashScreen", 0, 960, 540, 1, 1, 0, null, 1);
        }
        r.drawTextShadow(960, 1015, "Click or press any key to begin", 0.95, "#ffffff", 0.9);
        return;
      }

      if (this.screen === "playing" && this.world) {
        const isSplit = this.mp.isLocalSplitScreen() && this.world.viewports.length > 0;
        if (isSplit) {
          r.renderSplitWorld(this.world, this.world.viewports);
        } else {
          r.renderWorld(this.world);
        }
        const matchEnded =
          !!this.world.matchEnd ||
          this.world.g.p1score >= this.world.g.goal ||
          this.world.g.p2score >= this.world.g.goal;
        if (matchEnded && !this.modal) {
          r.prevUiLen = -1;
          this._renderEndButtons(r, ctx);
        }
        if (this.modal) {
          if (r.useGL) {
            ctx.clearRect(0, 0, VIEW_W, VIEW_H);
            r.prevUiLen = -1;
          }
          if (this.modal === "pause") this._renderPauseMenu(r, ctx);
          else if (this.modal === "options") this._renderOptionsModal(r, ctx);
          else if (this.modal === "controls") this._renderControlsModal(r, ctx);
        } else {
          // Top-left hamburger menu button + game cursor / bow crosshair
          if (r.useGL) r.beginGL(0, 0, false);
          this._drawHamburgerMenuButton(r, ctx);
          if (!isSplit || this.mp.mouseOwnerId !== null) {
            let showTarget = false;
            if (isSplit) {
              const mOwner = this.mp.getPlayer(this.mp.mouseOwnerId);
              const mUnit = mOwner ? this.mp.getClaimedUnit(this.world, mOwner) : null;
              showTarget = !!(mUnit && mUnit.aim === 1);
            } else if (this.mp.isOnline()) {
              const me = this.mp.players.find((p) => p.isLocal);
              const mUnit = me ? this.mp.getClaimedUnit(this.world, me) : null;
              showTarget = !!(mUnit && mUnit.aim === 1);
            } else {
              showTarget = this.world.g.aim === 1;
            }
            if (!showTarget) {
              r.drawSpriteExt("sCursor", this.world.cursor, this.input.mouseViewX, this.input.mouseViewY, 1, 1, 0, null, 1);
            } else {
              r.drawSpriteExt("sTarget", 0, this.input.mouseViewX, this.input.mouseViewY, 1, 1, 0, null, 1);
            }
          }
          if (r.useGL) r.flushGL();
        }
      }
    }

    _drawHamburgerMenuButton(r, ctx) {
      const x = VIEW_W - 72; // Top-right corner, 12px right of minimap
      const y = 14;
      const w = 54;
      const h = 48;
      const mx = this.input.mouseViewX;
      const my = this.input.mouseViewY;
      const hovered = mx >= x && mx <= x + w && my >= y && my <= y + h;

      if (r.useGL) {
        r.fillRectGL(x, y, w, h, hovered ? "#fff2c6" : "#6c768d", 0.95);
        r.fillRectGL(x + 3, y + 3, w - 6, h - 6, hovered ? "#f2b632" : "#181c26", 0.92);
        const barCol = hovered ? "#171412" : "#f4f6fa";
        r.fillRectGL(x + 12, y + 12, 30, 4, barCol, 1);
        r.fillRectGL(x + 12, y + 22, 30, 4, barCol, 1);
        r.fillRectGL(x + 12, y + 32, 30, 4, barCol, 1);
      } else {
        ctx.save();
        ctx.fillStyle = hovered ? "rgba(242, 182, 50, 0.95)" : "rgba(24, 28, 38, 0.9)";
        ctx.strokeStyle = hovered ? "#fff2c6" : "#6c768d";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = hovered ? "#171412" : "#f4f6fa";
        ctx.fillRect(x + 12, y + 12, 30, 4);
        ctx.fillRect(x + 12, y + 22, 30, 4);
        ctx.fillRect(x + 12, y + 32, 30, 4);
        ctx.restore();
      }

      this.buttons.push({
        x,
        y,
        w,
        h,
        onClick: () => {
          this.modal = "pause";
          this.pauseIndex = 0;
          YTK.audio.playSfx("sndJump");
        },
      });
    }

    _drawUIButton(ctx, x, y, w, h, label, active, onClick, onHover = null) {
      const mx = this.input.mouseViewX;
      const my = this.input.mouseViewY;
      const hovered = mx >= x && mx <= x + w && my >= y && my <= y + h;

      ctx.save();
      ctx.fillStyle = hovered || active ? "rgba(242, 182, 50, 0.95)" : "rgba(24, 28, 38, 0.9)";
      ctx.strokeStyle = hovered || active ? "#fff2c6" : "#6c768d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = hovered || active ? "#171412" : "#f4f6fa";
      ctx.font = '700 28px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, x + w / 2, y + h / 2 + 1);
      ctx.restore();

      this.buttons.push({ x, y, w, h, onClick, onHover });
    }

    _renderTitle(r, ctx) {
      if (!r.useGL) r.drawSpriteExt("sSplashScreen", 0, 960, 540, 1, 1, 0, null, 1);

      ctx.fillStyle = r.titleGrad || "rgba(10, 12, 18, 0.6)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      // Title emblem
      ctx.save();
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(0,0,0,0.65)";
      ctx.font = '900 112px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.fillText("YOINK THE KING", VIEW_W / 2 + 6, 206);
      ctx.lineWidth = 10;
      ctx.strokeStyle = "#16110e";
      ctx.strokeText("YOINK THE KING", VIEW_W / 2, 200);
      ctx.fillStyle = r.titleTextGrad || "#f5b82e";
      ctx.fillText("YOINK THE KING", VIEW_W / 2, 200);
      ctx.restore();

      // FIX: Only draw & register background title buttons when NO modal is open.
      // Previously, hidden title buttons remained in this.buttons ahead of modal buttons
      // and intercepted clicks inside Play Setup!
      if (!this.modal) {
        const bx = VIEW_W / 2 - 210;
        const bw = 420;
        const bh = 62;
        const items = [
          ["SOLO VS COMPUTER", () => this._activateTitleOption(0)],
          ["CO-OP (2–4 PLAYERS)", () => this._activateTitleOption(1)],
          ["VERSUS (2–4P / 2v2)", () => this._activateTitleOption(2)],
          ["CONTROLS & REMAP", () => this._activateTitleOption(3)],
          ["OPTIONS", () => this._activateTitleOption(4)],
        ];
        items.forEach(([label, fn], idx) => {
          this._drawUIButton(ctx, bx, 336 + idx * 80, bw, bh, label, this.titleIndex === idx, fn, () => {
            this.titleIndex = idx;
          });
        });

        r.drawTextShadow(VIEW_W - 36, VIEW_H - 44, "By Sora Ngin", 0.95, "#e9eef7", 0.9, "right");
        return;
      }

      if (this.modal === "mode_choice") this._renderModeChoiceModal(r, ctx);
      else if (this.modal === "play_setup") this._renderPlaySetupModal(r, ctx);
      else if (this.modal === "local_setup") this._renderLocalSetupModal(r, ctx);
      else if (this.modal === "options") this._renderOptionsModal(r, ctx);
      else if (this.modal === "controls") this._renderControlsModal(r, ctx);
    }

    _renderModeChoiceModal(r, ctx) {
      const isVs = this.pendingMpMode === "versus";
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.86)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      const pw = 680;
      const ph = 420;
      const px = (VIEW_W - pw) / 2;
      const py = (VIEW_H - ph) / 2;
      ctx.fillStyle = "#191e2b";
      ctx.strokeStyle = isVs ? "#3b9eff" : "#f2b632";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      r.drawTextShadow(VIEW_W / 2, py + 28, isVs ? "VERSUS (1v1 / 2v2)" : "CO-OP (2–4 PLAYERS)", 1.55, isVs ? "#60a5fa" : "#ffd262", 1);
      r.drawTextShadow(
        VIEW_W / 2,
        py + 88,
        isVs ? "Red Castle vs Blue Castle (up to 4 players + spectators online!)" : "Share Red Castle against the Computer (up to 4 players + spectators!).",
        0.68,
        "#cbd5e1",
        1
      );

      this._drawUIButton(ctx, px + 90, py + 148, 500, 62, "LOCAL SPLIT-SCREEN", true, () => {
        this.mp.prepareLocalLobby(isVs ? "versus_local" : "coop_local");
        this.modal = "local_setup";
        YTK.audio.playSfx("sndJump");
      });

      this._drawUIButton(ctx, px + 90, py + 228, 500, 62, "ONLINE (Invite Player)", false, () => {
        this.modal = null;
        this._openHostOverlay(isVs ? "versus" : "coop");
        YTK.audio.playSfx("sndSwordHit1");
      });

      if (this.mp.statusToast) {
        r.drawTextShadow(VIEW_W / 2, py + 306, this.mp.statusToast.text, 0.68, this.mp.statusToast.color, 1);
      }

      this._drawUIButton(ctx, VIEW_W / 2 - 130, py + 340, 260, 52, "Back", false, () => {
        this.modal = null;
        YTK.audio.playSfx("sndJump");
      });
    }

    _renderLocalSetupModal(r, ctx) {
      const isVs = this.mp.isVersus();
      const classKinds = ["oMSM", "oMArcher", "oMRogue", "oMMage"];
      const classLabels = { oMSM: "Swordsman", oMArcher: "Archer", oMRogue: "Rogue", oMMage: "Mage" };
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];

      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.88)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      const pw = 1420;
      const ph = 860;
      const px = (VIEW_W - pw) / 2;
      const py = (VIEW_H - ph) / 2;
      ctx.fillStyle = "#161b26";
      ctx.strokeStyle = isVs ? "#3b9eff" : "#f2b632";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 16);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const count = this.mp.players.length;
      const splitLabel =
        count <= 2 ? "2P Horizontal Split" : count === 3 ? "3P T-Split (1 Top, 2 Bottom)" : "4P 2x2 Grid";

      r.drawTextShadow(
        VIEW_W / 2,
        py + 18,
        isVs ? `LOCAL SPLIT-SCREEN — VERSUS (${splitLabel})` : `LOCAL SPLIT-SCREEN — CO-OP (${splitLabel})`,
        1.25,
        isVs ? "#60a5fa" : "#ffd262",
        1
      );

      // Player count selector (2P / 3P / 4P)
      [2, 3, 4].forEach((n, i) => {
        this._drawUIButton(ctx, VIEW_W / 2 - 210 + i * 144, py + 62, 132, 42, `${n} Players`, count === n, () => {
          this.mp.prepareLocalLobby(isVs ? "versus_local" : "coop_local", n);
          YTK.audio.playSfx("sndJump");
        });
      });

      // 2x2 player slot cards (supports 2, 3, or 4 local players simultaneously!)
      this.mp.players.forEach((p, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = px + 40 + col * 684;
        const cy = py + 118 + row * 170;
        const cw = 656;
        const ch = 156;
        const castleText = p.castle === "right" ? "BLUE TEAM" : "RED TEAM";

        ctx.save();
        ctx.fillStyle = "#0f172a";
        ctx.strokeStyle = p.connected && p.inputSource ? p.color : "#475569";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cw, ch, 12);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        r.drawTextShadow(cx + 18, cy + 12, `${p.name}  —  ${castleText}`, 0.72, p.color, 1, "left");
        const srcText = p.inputSource
          ? YTK.multiplayer.formatSourceLabel(p.inputSource, p.deviceId, pads)
          : "PRESS ANY BUTTON TO JOIN...";
        r.drawTextShadow(cx + 18, cy + 44, `Input: ${srcText}`, 0.64, p.inputSource ? "#f8fafc" : "#fbbf24", 1, "left");

        const keyHint =
          p.inputSource === "keyboard_left"
            ? "WASD | Z Atk | L-Shift Sec | C Use | 1-4 Claim"
            : p.inputSource === "keyboard_right"
            ? "Arrows | / Atk | R-Shift Sec | . Use | Num 1-4"
            : p.inputSource === "gamepad"
            ? "Stick/D-Pad | X/A | Sq/X | Cir/B | Tri/Y | L1/R1"
            : "Waiting for keyboard or controller...";
        r.drawTextShadow(cx + 18, cy + 72, keyHint, 0.52, "#94a3b8", 1, "left");

        this._drawUIButton(ctx, cx + 18, cy + 102, 162, 42, "Cycle Device", false, () => {
          this.mp.cycleLocalDevice(p.id);
          YTK.audio.playSfx("sndJump");
        });
        this._drawUIButton(ctx, cx + 190, cy + 102, 118, 42, "Clear", false, () => {
          this.mp.clearLocalSlot(p.id);
          YTK.audio.playSfx("sndHit");
        });
        if (isVs) {
          this._drawUIButton(
            ctx,
            cx + 318,
            cy + 102,
            154,
            42,
            p.castle === "right" ? "Team: Blue" : "Team: Red",
            p.castle === "right",
            () => {
              p.castle = p.castle === "right" ? "left" : "right";
              this.mp.reassignTeamColors();
              YTK.audio.playSfx("sndJump");
            }
          );
        }
        this._drawUIButton(
          ctx,
          cx + (isVs ? 482 : 318),
          cy + 102,
          isVs ? 156 : 196,
          42,
          this.mp.mouseOwnerId === p.id ? "Mouse: ON" : "Use Mouse",
          this.mp.mouseOwnerId === p.id,
          () => {
            this.mp.setMouseOwner(this.mp.mouseOwnerId === p.id ? null : p.id);
            YTK.audio.playSfx("sndJump");
          }
        );
      });

      const cfgY = py + (count <= 2 ? 320 : 472);

      // Difficulty (Co-op only) + Mouse Owner summary
      if (!isVs) {
        r.drawTextShadow(px + 220, cfgY - 24, "DIFFICULTY", 0.66, "#e2e8f0", 1);
        ["Easy", "Normal", "Hard"].forEach((d, i) => {
          this._drawUIButton(ctx, px + 44 + i * 156, cfgY + 4, 144, 42, d, this.settings.difficulty === d, () => {
            this.settings.difficulty = d;
            YTK.audio.playSfx("sndJump");
          });
        });
      }
      const mouseOwner = this.mp.getPlayer(this.mp.mouseOwnerId);
      const mouseLabel = mouseOwner ? mouseOwner.name : "None";
      this._drawUIButton(ctx, px + pw - 364, cfgY + 4, 320, 42, `Mouse Aim: ${mouseLabel}`, false, () => {
        const order = [...this.mp.players.map((p) => p.id), null];
        const next = order[(order.indexOf(this.mp.mouseOwnerId) + 1) % order.length];
        this.mp.setMouseOwner(next);
        YTK.audio.playSfx("sndJump");
      });

      // Team Selection rows
      const teamY = cfgY + 66;
      r.drawTextShadow(
        isVs ? px + 368 : VIEW_W / 2,
        teamY,
        isVs ? "RED CASTLE TEAM" : "SHARED RED CASTLE TEAM",
        0.7,
        "#fca5a5",
        1
      );
      for (let i = 0; i < 4; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const curKind = this.settings.team[i] || "oMSM";
        const bx = isVs ? px + 44 + col * 320 : VIEW_W / 2 - 316 + col * 324;
        this._drawUIButton(ctx, bx, teamY + 30 + row * 50, 308, 42, `Unit ${i + 1}: ${classLabels[curKind]}`, false, () => {
          this.settings.team[i] = classKinds[(classKinds.indexOf(curKind) + 1) % classKinds.length];
          YTK.audio.playSfx("sndJump");
        });
      }

      if (isVs) {
        r.drawTextShadow(px + 1052, teamY, "BLUE CASTLE TEAM", 0.7, "#93c5fd", 1);
        for (let i = 0; i < 4; i++) {
          const col = i % 2;
          const row = Math.floor(i / 2);
          const curKind = this.settings.rightTeam[i] || "oMSM";
          this._drawUIButton(
            ctx,
            px + 728 + col * 320,
            teamY + 30 + row * 50,
            308,
            42,
            `Unit ${i + 1}: ${classLabels[curKind]}`,
            false,
            () => {
              this.settings.rightTeam[i] = classKinds[(classKinds.indexOf(curKind) + 1) % classKinds.length];
              YTK.audio.playSfx("sndJump");
            }
          );
        }
      }

      const dup = this.mp.hasDuplicateLocalDevices();
      const missing = this.mp.players.some((p) => !p.inputSource);
      const emptyTeam = isVs && (!this.mp.players.some((p) => p.castle === "left") || !this.mp.players.some((p) => p.castle === "right"));
      if (dup) {
        r.drawTextShadow(VIEW_W / 2, py + 728, "Each player must use a different device!", 0.78, "#f87171", 1);
      } else if (missing) {
        r.drawTextShadow(VIEW_W / 2, py + 728, "Press any key or gamepad button to fill empty slot(s)!", 0.74, "#fbbf24", 1);
      } else if (emptyTeam) {
        r.drawTextShadow(VIEW_W / 2, py + 728, "Each castle needs at least 1 player in Versus!", 0.76, "#fbbf24", 1);
      } else if (this.mp.statusToast) {
        r.drawTextShadow(VIEW_W / 2, py + 728, this.mp.statusToast.text, 0.74, this.mp.statusToast.color, 1);
      }

      const canStart = !dup && !missing && !emptyTeam;
      this._drawUIButton(ctx, px + 400, py + 776, 260, 54, "Back", false, () => {
        this.mp.setupOpen = false;
        this.modal = "mode_choice";
        YTK.audio.playSfx("sndJump");
      });
      this._drawUIButton(ctx, px + 730, py + 776, 290, 54, "START MATCH", canStart, () => {
        if (!canStart) {
          YTK.audio.playSfx("sndHit");
          return;
        }
        this._saveSettings();
        this.startBattle();
      });
    }

    // ---------- Settings Persistence (localStorage) ----------

    _loadSettings() {
      try {
        const raw = localStorage.getItem("ytk_settings_v1");
        return raw ? JSON.parse(raw) || {} : {};
      } catch (_) {
        return {};
      }
    }

    _saveSettings() {
      try {
        localStorage.setItem(
          "ytk_settings_v1",
          JSON.stringify({
            goal: this.settings.goal,
            autoSwitch: this.settings.autoSwitch,
            difficulty: this.settings.difficulty,
            team: this.settings.team,
            rightTeam: this.settings.rightTeam,
            onlineDisplayName: this.onlineDisplayName,
            joinNameDraft: this.joinNameDraft,
          })
        );
      } catch (_) {}
    }

    // ---------- Touch / Click Portrait Claiming (Mobile & Desktop) ----------

    tryTapPortrait(vx, vy) {
      if (this.screen !== "playing" || this.modal || !this.world) return false;
      const w = this.world;

      // Local split-screen (2P, 3P, 4P): tap any unit card inside any player's viewport bar
      if (this.mp.isLocalSplitScreen() && w.viewports.length) {
        for (const vp of w.viewports) {
          const compact = vp.w < 1200;
          const barY = vp.y + vp.h - (compact ? 66 : 76);
          const barH = compact ? 62 : 72;
          if (vy >= barY - 6 && vy <= barY + barH) {
            const cardStart = vp.x + (compact ? 154 : 234);
            const cardW = compact ? 116 : 170;
            const cardGap = compact ? 122 : 180;
            for (let si = 0; si < 4; si++) {
              const cx = cardStart + si * cardGap;
              if (vx >= cx && vx <= cx + cardW) {
                this.mp.requestClaim(w, vp.player.id, si);
                return true;
              }
            }
          }
        }
        return false;
      }

      // Online Spectator camera follow pills bottom-center
      if (this.mp.isOnline()) {
        const me = this.mp.players.find((p) => p.isLocal);
        if (me && (me.isSpectator || me.castle === "spectator")) {
          const activePlayers = this.mp.getActivePlayers();
          const barW = Math.min(1100, 180 + activePlayers.length * 190);
          const bx = (VIEW_W - barW) / 2;
          if (vy >= 1006 && vy <= 1052) {
            if (vx >= bx + 14 && vx <= bx + 148) {
              w.spectateTargetId = null;
              return true;
            }
            for (let i = 0; i < activePlayers.length; i++) {
              const tx = bx + 162 + i * 184;
              if (vx >= tx && vx <= tx + 174) {
                w.spectateTargetId = activePlayers[i].id;
                return true;
              }
            }
          }
          return false;
        }
      }

      // Single-viewport (Solo & Online): tap unit portrait cards 1–4 bottom-left
      if (vy >= 815 && vy <= 1018) {
        for (let i = 0; i < 4; i++) {
          const bx = 35 + i * 187;
          if (vx >= bx - 8 && vx <= bx + 148) {
            if (this.mp.isOnline()) {
              if (this.net.isHost()) {
                this.mp.requestClaim(w, "p1", i);
              } else {
                this.net.sendClaimRequest(i);
              }
            } else {
              w.switchChar(i);
            }
            return true;
          }
        }
      }
      return false;
    }

    _renderEndButtons(r, ctx) {
      const by = this.mp.isLocalSplitScreen() ? VIEW_H / 2 + 24 : 445;
      const isGuest = this.net.isGuest();
      const isForfeit = !!(this.world && this.world.matchEnd && this.world.matchEnd.reason === "forfeit");
      const isVs = this.mp.isVersus();

      if (isGuest || isForfeit) {
        this._drawUIButton(ctx, 960 - 150, by, 300, 56, "Return to Menu", true, () => this._leaveToTitle());
        return;
      }

      if (isVs) {
        this._drawUIButton(ctx, 960 - 305, by, 180, 56, "Rematch", true, () => this.startBattle());
        this._drawUIButton(ctx, 960 - 110, by, 220, 56, "Swap Castles", false, () => {
          this.mp.swapVersusCastles();
          this.startBattle();
        });
        this._drawUIButton(ctx, 960 + 125, by, 180, 56, "Title Screen", false, () => this._leaveToTitle());
      } else {
        this._drawUIButton(ctx, 960 - 220, by, 200, 56, "Play Again", false, () => this.startBattle());
        this._drawUIButton(ctx, 960 + 20, by, 200, 56, "Title Screen", false, () => this._leaveToTitle());
      }
    }

    // ---------- Phase 3 Polished Online DOM Overlay (Lobby, Copy Confirm, Castle Badges, Errors) ----------

    _closeNetOverlay() {
      this.netOverlayMode = null;
      if (this.netOverlay) this.netOverlay.classList.remove("open");
    }

    _openHostOverlay(modeKey) {
      this.pendingMpMode = modeKey === "versus" ? "versus" : "coop";
      this.netOverlayMode = "host";
      if (this.netOverlay) this.netOverlay.classList.add("open");
      this.net.hostRoom(this.pendingMpMode, this.onlineDisplayName || "Player 1");
      this._refreshNetOverlay();
    }

    _openGuestJoinOverlay(roomId) {
      this.pendingJoinRoom = roomId;
      this.netOverlayMode = "join";
      if (this.netOverlay) this.netOverlay.classList.add("open");
      this._refreshNetOverlay();
    }

    _openNoticeOverlay(title, message, isError = false) {
      this.netOverlayMode = "notice";
      if (this.netOverlay) this.netOverlay.classList.add("open");
      this._updateVoiceHud();
      if (!this.netCard) return;
      this.netCard.textContent = "";
      const h2 = document.createElement("h2");
      h2.textContent = title;
      if (isError) h2.style.color = "#f87171";
      const p = document.createElement("p");
      p.textContent = message;
      const row = document.createElement("div");
      row.className = "net-row";
      const btn = document.createElement("button");
      btn.className = "primary";
      btn.textContent = "Return to Menu";
      btn.onclick = () => this._leaveToTitle();
      row.appendChild(btn);
      this.netCard.append(h2, p, row);
    }

    _refreshNetOverlay(overrideStatus = null, isErr = false) {
      if (!this.netCard || !this.netOverlayMode) return;
      if (this.netOverlayMode === "notice") return;

      this.netCard.textContent = "";
      const statusText = overrideStatus || this.net.statusMessage || "";
      const statusIsErr = isErr || this.net.statusState === "error";

      if (this.netOverlayMode === "host") {
        const isVs = this.pendingMpMode === "versus";
        const h2 = document.createElement("h2");
        h2.textContent = isVs ? "ONLINE VERSUS LOBBY" : "ONLINE CO-OP LOBBY";
        if (isVs) h2.style.color = "#60a5fa";

        const pills = document.createElement("div");
        pills.className = "net-pills";
        const modePill = document.createElement("span");
        modePill.className = "net-pill gold";
        modePill.textContent = isVs ? "VERSUS 1v1 / 2v2 (No AI)" : "CO-OP 2–4P vs AI";
        const castlePill = document.createElement("span");
        castlePill.className = "net-pill red";
        castlePill.textContent = isVs ? "Max 4 Players + 6 Spectators" : "Shared Red Castle + Spectators";
        const roomPill = document.createElement("span");
        roomPill.className = "net-pill";
        roomPill.textContent = `Room: ${this.net.roomId || "..."}`;
        pills.append(modePill, castlePill, roomPill);

        const nameLbl = document.createElement("label");
        nameLbl.className = "net-label";
        nameLbl.textContent = "Host Display Name";
        const nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.maxLength = 16;
        nameInput.value = this.onlineDisplayName || "Player 1";
        nameInput.oninput = () => {
          const val = (nameInput.value || "Player 1").trim().slice(0, 16) || "Player 1";
          this.onlineDisplayName = val;
          const p1 = this.mp.getPlayer("p1");
          if (p1) p1.name = val;
          this._saveSettings();
        };

        const linkLbl = document.createElement("label");
        linkLbl.className = "net-label";
        linkLbl.textContent = "Invite Link";
        const linkInput = document.createElement("input");
        linkInput.type = "text";
        linkInput.readOnly = true;
        linkInput.value = this.net.getInviteUrl() || "Creating room link...";
        linkInput.onclick = () => linkInput.select();

        const statusEl = document.createElement("div");
        statusEl.id = "net-status";
        statusEl.className = statusIsErr ? "err" : this.net.statusState === "connected" ? "ok" : "";
        statusEl.textContent = statusText;

        const copyBtn = document.createElement("button");
        copyBtn.textContent = "Copy Invite Link";
        copyBtn.onclick = () => {
          const url = linkInput.value;
          linkInput.select();
          const done = () => {
            copyBtn.textContent = "Copied!";
            statusEl.className = "ok";
            statusEl.textContent = "Invite link copied to clipboard!";
            setTimeout(() => {
              copyBtn.textContent = "Copy Invite Link";
            }, 1600);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(done).catch(() => {
              try { document.execCommand("copy"); } catch (_) {}
              done();
            });
          } else {
            try { document.execCommand("copy"); } catch (_) {}
            done();
          }
        };

        const playersBox = document.createElement("div");
        playersBox.id = "net-players";
        this._populatePlayerListDOM(playersBox);

        const voiceBox = document.createElement("div");
        voiceBox.id = "net-voice-box";
        voiceBox.className = "voice-box";
        this._populateVoiceBoxDOM(voiceBox);

        const row = document.createElement("div");
        row.className = "net-row";

        if (statusIsErr) {
          const retryBtn = document.createElement("button");
          retryBtn.className = "primary";
          retryBtn.textContent = "Retry Room";
          retryBtn.onclick = () => this._openHostOverlay(this.pendingMpMode);
          row.appendChild(retryBtn);
        } else {
          const startBtn = document.createElement("button");
          startBtn.className = "primary";
          startBtn.textContent = this.mp.players.length >= 2 ? "Start Match" : "Start (Mid-Game Join OK)";
          startBtn.onclick = () => {
            this._saveSettings();
            this.startBattle();
          };
          row.append(copyBtn, startBtn);
        }

        const closeBtn = document.createElement("button");
        closeBtn.textContent = "Close Room";
        closeBtn.onclick = () => this._leaveToTitle();
        row.appendChild(closeBtn);

        this.netCard.append(h2, pills, nameLbl, nameInput, linkLbl, linkInput);
        // Online Host Lobby Team Pickers (customize Red / Blue 4-unit teams directly in lobby!)
        const classKinds = ["oMSM", "oMArcher", "oMRogue", "oMMage"];
        const classLabels = { oMSM: "Sword", oMArcher: "Arch", oMRogue: "Rogue", oMMage: "Mage" };
        const buildTeamBox = (label, arrKey, color) => {
          const box = document.createElement("div");
          box.className = "net-team-box";
          const lbl = document.createElement("div");
          lbl.className = "net-label";
          lbl.style.color = color;
          lbl.style.margin = "0";
          lbl.textContent = label;
          const grid = document.createElement("div");
          grid.className = "net-team-grid";
          for (let i = 0; i < 4; i++) {
            const cur = this.settings[arrKey][i] || "oMSM";
            const b = document.createElement("button");
            b.textContent = `${i + 1}: ${classLabels[cur]}`;
            b.onclick = () => {
              this.settings[arrKey][i] = classKinds[(classKinds.indexOf(cur) + 1) % classKinds.length];
              this._saveSettings();
              this._refreshNetOverlay();
            };
            grid.appendChild(b);
          }
          box.append(lbl, grid);
          return box;
        };
        this.netCard.appendChild(buildTeamBox("Red Castle Team (click to cycle)", "team", "#fca5a5"));
        if (isVs) {
          this.netCard.appendChild(buildTeamBox("Blue Castle Team (click to cycle)", "rightTeam", "#93c5fd"));
        }
        if (!isVs) {
          const diffRow = document.createElement("div");
          diffRow.className = "net-select-row";
          ["Easy", "Normal", "Hard"].forEach((d) => {
            const b = document.createElement("button");
            b.textContent = `AI: ${d}`;
            if (this.settings.difficulty === d) b.className = "active";
            b.onclick = () => {
              this.settings.difficulty = d;
              this._saveSettings();
              this._refreshNetOverlay();
            };
            diffRow.appendChild(b);
          });
          this.netCard.appendChild(diffRow);
        } else {
          const vModeRow = document.createElement("div");
          vModeRow.className = "net-select-row";
          [
            ["all", "Voice: All-Talk"],
            ["team", "Voice: Team-Only"],
          ].forEach(([vm, lbl]) => {
            const b = document.createElement("button");
            b.textContent = lbl;
            if (this.net.voiceMode === vm) b.className = "active";
            b.onclick = () => {
              this.net.setVoiceMode(vm);
              this._refreshNetOverlay();
            };
            vModeRow.appendChild(b);
          });
          this.netCard.appendChild(vModeRow);
        }
        this.netCard.append(playersBox, voiceBox, statusEl, row);
        return;
      }

      if (this.netOverlayMode === "join") {
        const h2 = document.createElement("h2");
        h2.textContent = "JOIN ONLINE MATCH";

        const pills = document.createElement("div");
        pills.className = "net-pills";
        const roomPill = document.createElement("span");
        roomPill.className = "net-pill";
        roomPill.textContent = `Room: ${this.pendingJoinRoom || "?"}`;
        pills.appendChild(roomPill);

        if (this.net.statusState === "lobby") {
          const isVs = this.mp.isVersus();
          const me = this.mp.getPlayer(this.net.myPlayerId);
          const modePill = document.createElement("span");
          modePill.className = "net-pill gold";
          modePill.textContent = isVs ? "VERSUS 2P" : "CO-OP 2P vs AI";
          const castlePill = document.createElement("span");
          castlePill.className = `net-pill ${me && me.castle === "right" ? "blue" : "red"}`;
          castlePill.textContent = `Your Castle: ${me && me.castle === "right" ? "Blue Castle" : "Red Castle"}`;
          pills.append(modePill, castlePill);
        }

        const nameLbl = document.createElement("label");
        nameLbl.className = "net-label";
        nameLbl.textContent = "Your Display Name";
        const nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.maxLength = 16;
        nameInput.value = this.joinNameDraft || "Player 2";
        nameInput.placeholder = "Display name (default: Player 2)";
        nameInput.disabled = this.net.statusState === "connecting" || this.net.statusState === "lobby";
        nameInput.oninput = () => {
          this.joinNameDraft = nameInput.value;
          this._saveSettings();
        };

        const statusEl = document.createElement("div");
        statusEl.id = "net-status";
        statusEl.className = statusIsErr ? "err" : this.net.statusState === "lobby" ? "ok" : "";
        statusEl.textContent = statusText || "Enter your display name and click Join Match.";

        const row = document.createElement("div");
        row.className = "net-row";

        if (this.net.statusState === "idle" || this.net.statusState === "error") {
          const joinBtn = document.createElement("button");
          joinBtn.className = "primary";
          joinBtn.textContent = statusIsErr ? "Retry Join" : "Join as Player";
          joinBtn.onclick = () => {
            const nm = (nameInput.value || "Player").trim().slice(0, 16) || "Player";
            this.joinNameDraft = nm;
            this._saveSettings();
            this.net.joinRoom(this.pendingJoinRoom, nm, false);
          };
          const specBtn = document.createElement("button");
          specBtn.textContent = "Join as Spectator";
          specBtn.onclick = () => {
            const nm = (nameInput.value || "Spectator").trim().slice(0, 16) || "Spectator";
            this.joinNameDraft = nm;
            this._saveSettings();
            this.net.joinRoom(this.pendingJoinRoom, nm, true);
          };
          row.append(joinBtn, specBtn);
        }

        const cancelBtn = document.createElement("button");
        cancelBtn.textContent = "Back to Menu";
        cancelBtn.onclick = () => this._leaveToTitle();
        row.appendChild(cancelBtn);

        this.netCard.append(h2, pills, nameLbl, nameInput);
        if (this.net.statusState === "lobby") {
          const playersBox = document.createElement("div");
          playersBox.id = "net-players";
          this._populatePlayerListDOM(playersBox);
          const voiceBox = document.createElement("div");
          voiceBox.id = "net-voice-box";
          voiceBox.className = "voice-box";
          this._populateVoiceBoxDOM(voiceBox);
          this.netCard.append(playersBox, voiceBox);
        }
        this.netCard.append(statusEl, row);
      }
    }

    // ---------- Voice Chat UI Helpers (Step 2: Lobby, Pause, In-Game Pill, Volume & Mic) ----------

    _populatePlayerListDOM(container) {
      container.textContent = "";
      const activeList = this.mp.getActivePlayers();
      const specList = this.mp.getSpectators();
      const hdr = document.createElement("div");
      hdr.style.fontWeight = "700";
      hdr.style.marginBottom = "4px";
      hdr.textContent = `Players (${activeList.length}/4)` + (specList.length ? `  •  Spectators (${specList.length})` : "");
      container.appendChild(hdr);
      const isHostLobby = this.net && this.net.isHost() && this.netOverlayMode === "host";
      const isVs = this.mp.isVersus();

      this.mp.players.forEach((pl) => {
        const speaking = !!(this.voice && this.voice.isSpeaking(pl.id));
        const row = document.createElement("div");
        row.className = "net-player-row" + (speaking ? " speaking" : "");
        const left = document.createElement("span");
        left.style.color = speaking ? "#4ade80" : pl.color;
        const pingStr = pl.reconnecting ? " (Reconnecting...)" : !pl.isLocal && pl.latencyMs > 0 ? ` (${pl.latencyMs}ms)` : "";
        const roleTxt = pl.isSpectator ? "Spectator" : pl.castle === "right" ? "Blue" : "Red";
        left.textContent = `${speaking ? "● " : ""}${pl.name} — ${roleTxt}${pl.isHost ? " Host" : ""}${pingStr}`;

        const right = document.createElement("div");
        right.style.display = "flex";
        right.style.alignItems = "center";
        right.style.gap = "4px";
        if (isHostLobby && !pl.isHost) {
          if (isVs) {
            const swapBtn = document.createElement("button");
            swapBtn.style.padding = "2px 6px";
            swapBtn.style.fontSize = "11px";
            swapBtn.textContent = pl.castle === "right" ? "→Red" : "→Blue";
            swapBtn.onclick = () => this.net.assignPlayerRole(pl.id, pl.castle === "right" ? "left" : "right");
            right.appendChild(swapBtn);
          }
          const specBtn = document.createElement("button");
          specBtn.style.padding = "2px 6px";
          specBtn.style.fontSize = "11px";
          specBtn.textContent = pl.isSpectator ? "Play" : "Spec";
          specBtn.onclick = () => this.net.assignPlayerRole(pl.id, pl.isSpectator ? "left" : "spectator");
          right.appendChild(specBtn);
        }
        const badge = document.createElement("span");
        badge.className = "voice-badge" + (pl.inVoice ? (pl.voiceMuted ? " muted" : " live") : "");
        badge.textContent = pl.inVoice ? (pl.voiceMuted ? "Muted" : speaking ? "Speaking" : "Live") : "No Voice";
        right.appendChild(badge);
        row.append(left, right);
        container.appendChild(row);

        // Per-player mute & volume slider for the remote player (local only)
        if (!pl.isLocal && this.voice) {
          const volRow = document.createElement("div");
          volRow.className = "net-peer-vol";
          const pMuted = this.voice.isPeerMuted(pl.id);
          const pVol = Math.round(this.voice.getPeerVolume(pl.id) * 100);
          const muteBtn = document.createElement("button");
          muteBtn.textContent = pMuted ? "Unmute" : "Mute";
          muteBtn.onclick = () => this.voice.setPeerMuted(pl.id, !pMuted);
          const slider = document.createElement("input");
          slider.type = "range";
          slider.min = "0";
          slider.max = "100";
          slider.value = String(pVol);
          const pct = document.createElement("span");
          pct.textContent = `${pVol}%`;
          slider.oninput = () => {
            const v = Number(slider.value);
            pct.textContent = `${v}%`;
            this.voice.setPeerVolume(pl.id, v / 100);
          };
          const lbl = document.createElement("span");
          lbl.textContent = "Vol:";
          volRow.append(muteBtn, lbl, slider, pct);
          container.appendChild(volRow);
        }
      });
      if (this.mp.players.length < 2) {
        const wait = document.createElement("div");
        wait.style.color = "#94a3b8";
        wait.style.marginTop = "4px";
        wait.textContent = "Waiting for guest to open the invite link...";
        container.appendChild(wait);
      }
    }

    _populateVoiceBoxDOM(container) {
      container.textContent = "";
      if (!this.voice) return;
      const top = document.createElement("div");
      top.style.display = "flex";
      top.style.alignItems = "center";
      top.style.justifyContent = "space-between";
      top.style.gap = "8px";
      top.style.flexWrap = "wrap";

      const badge = document.createElement("span");
      badge.className = "voice-badge" + (this.voice.inVoice ? (this.voice.isEffectivelyMuted() ? " muted" : " live") : "");
      badge.textContent = `Voice: ${this.voice.getStateLabel()}`;
      top.appendChild(badge);

      const btnWrap = document.createElement("div");
      btnWrap.style.display = "flex";
      btnWrap.style.gap = "6px";
      btnWrap.style.flexWrap = "wrap";

      if (!this.voice.inVoice) {
        const joinBtn = document.createElement("button");
        joinBtn.className = "primary";
        joinBtn.textContent = this.voice.joining ? "Joining..." : "Join Voice";
        joinBtn.disabled = this.voice.joining || !this.net.peer;
        joinBtn.onclick = () => this.voice.joinVoice({ listenOnly: false });
        const listenBtn = document.createElement("button");
        listenBtn.textContent = "Listen-Only";
        listenBtn.disabled = this.voice.joining || !this.net.peer;
        listenBtn.onclick = () => this.voice.joinVoice({ listenOnly: true });
        btnWrap.append(joinBtn, listenBtn);
      } else {
        if (this.voice.listenOnly) {
          const micBtn = document.createElement("button");
          micBtn.className = "primary";
          micBtn.textContent = "Enable Mic";
          micBtn.onclick = () => this.voice.enableMicFromListenOnly();
          btnWrap.appendChild(micBtn);
        } else {
          const muteBtn = document.createElement("button");
          muteBtn.textContent = this.voice.muted ? `Unmute (${YTK.multiplayer.formatBinding(this.voice.prefs.muteKey)})` : `Mute (${YTK.multiplayer.formatBinding(this.voice.prefs.muteKey)})`;
          muteBtn.onclick = () => this.voice.toggleMute();
          btnWrap.appendChild(muteBtn);
        }
        const leaveBtn = document.createElement("button");
        leaveBtn.textContent = "Leave Voice";
        leaveBtn.onclick = () => this.voice.leaveVoice(true);
        btnWrap.appendChild(leaveBtn);
      }
      if (this.voice.autoplayBlocked) {
        const enableBtn = document.createElement("button");
        enableBtn.className = "primary";
        enableBtn.textContent = "Enable Voice Audio";
        enableBtn.onclick = () => this.voice.enableBlockedAudio();
        btnWrap.appendChild(enableBtn);
      }
      top.appendChild(btnWrap);
      container.appendChild(top);

      // Push-to-talk toggle + Microphone selector (only when >1 mic detected)
      const optRow = document.createElement("div");
      optRow.className = "voice-ctrl-row";
      const pttBtn = document.createElement("button");
      const pttKeyTxt = YTK.multiplayer.formatBinding(this.voice.prefs.pttKey);
      pttBtn.textContent = `Push-to-Talk: ${this.voice.prefs.pttEnabled ? `ON (Hold ${pttKeyTxt})` : "OFF"}`;
      if (this.voice.prefs.pttEnabled) pttBtn.style.borderColor = "#4ade80";
      pttBtn.onclick = () => this.voice.setPttEnabled(!this.voice.prefs.pttEnabled);
      optRow.appendChild(pttBtn);

      if (this.voice.audioInputs && this.voice.audioInputs.length > 1) {
        const sel = document.createElement("select");
        const defOpt = document.createElement("option");
        defOpt.value = "";
        defOpt.textContent = "Default Microphone";
        sel.appendChild(defOpt);
        this.voice.audioInputs.forEach((d, idx) => {
          const o = document.createElement("option");
          o.value = d.deviceId;
          o.textContent = d.label || `Microphone ${idx + 1}`;
          if (this.voice.prefs.micDeviceId === d.deviceId) o.selected = true;
          sel.appendChild(o);
        });
        sel.onchange = () => this.voice.setMicDeviceId(sel.value);
        optRow.appendChild(sel);
      }
      container.appendChild(optRow);

      // Echo hint near Join Voice
      const hint = document.createElement("div");
      hint.className = "voice-hint";
      hint.textContent = "Headphones or push-to-talk prevent echo when playing through TV speakers.";
      container.appendChild(hint);

      if (!this.voice.inVoice && this.voice.isOtherVoiceAvailable()) {
        const avail = document.createElement("div");
        avail.style.color = "#86efac";
        avail.style.fontSize = "12px";
        avail.style.marginTop = "4px";
        avail.textContent = "Other player is in voice — click Join Voice when ready.";
        container.appendChild(avail);
      }
      if (this.voice.statusMessage) {
        const msg = document.createElement("div");
        msg.style.color = this.voice.statusIsError ? "#f87171" : "#fbbf24";
        msg.style.fontSize = "12px";
        msg.style.marginTop = "4px";
        msg.textContent = this.voice.statusMessage;
        container.appendChild(msg);
      }
    }

    _updateLobbyVoiceElements() {
      // Avoid rebuilding range sliders / selects while user is interacting with them
      const activeEl = document.activeElement;
      const editingControl = activeEl && (activeEl.type === "range" || activeEl.tagName === "SELECT");
      const playersBox = document.getElementById("net-players");
      if (playersBox && this.netOverlayMode && this.netOverlayMode !== "notice" && !editingControl) {
        this._populatePlayerListDOM(playersBox);
      }
      const voiceBox = document.getElementById("net-voice-box");
      if (voiceBox && this.netOverlayMode && this.netOverlayMode !== "notice" && !editingControl) {
        this._populateVoiceBoxDOM(voiceBox);
      }
    }

    _updateVoiceHud() {
      if (!this.voiceHud || !this.voice) return;
      const show = this.net && this.net.isActive() && this.screen === "playing" && !this.netOverlayMode;
      this.voiceHud.classList.toggle("open", !!show);
      if (!show) return;
      const activeEl = document.activeElement;
      if (activeEl && this.voiceHud.contains(activeEl) && (activeEl.type === "range" || activeEl.tagName === "SELECT")) {
        return;
      }

      this.voiceHud.textContent = "";
      const row = document.createElement("div");
      row.className = "vh-row";

      const badge = document.createElement("span");
      badge.className = "voice-badge" + (this.voice.inVoice ? (this.voice.isEffectivelyMuted() ? " muted" : " live") : "");
      badge.textContent = this.voice.getStateLabel();
      row.appendChild(badge);

      if (!this.voice.inVoice) {
        const joinBtn = document.createElement("button");
        joinBtn.className = "primary";
        joinBtn.textContent = this.voice.joining ? "Joining..." : "Join Voice";
        joinBtn.disabled = this.voice.joining;
        joinBtn.onclick = () => this.voice.joinVoice({ listenOnly: false });
        const listenBtn = document.createElement("button");
        listenBtn.textContent = "Listen-Only";
        listenBtn.disabled = this.voice.joining;
        listenBtn.onclick = () => this.voice.joinVoice({ listenOnly: true });
        row.append(joinBtn, listenBtn);
      } else {
        if (this.voice.listenOnly) {
          const micBtn = document.createElement("button");
          micBtn.className = "primary";
          micBtn.textContent = "Enable Mic";
          micBtn.onclick = () => this.voice.enableMicFromListenOnly();
          row.appendChild(micBtn);
        } else {
          const muteBtn = document.createElement("button");
          muteBtn.className = this.voice.muted ? "warn" : "";
          muteBtn.textContent = this.voice.muted ? "Unmute" : "Mute";
          muteBtn.onclick = () => this.voice.toggleMute();
          row.appendChild(muteBtn);
        }
        const leaveBtn = document.createElement("button");
        leaveBtn.className = "danger";
        leaveBtn.textContent = "Leave";
        leaveBtn.onclick = () => this.voice.leaveVoice(true);
        row.appendChild(leaveBtn);
      }

      if (this.voice.autoplayBlocked) {
        const enBtn = document.createElement("button");
        enBtn.className = "primary";
        enBtn.textContent = "Enable Audio";
        enBtn.onclick = () => this.voice.enableBlockedAudio();
        row.appendChild(enBtn);
      }

      this.voiceHud.appendChild(row);

      if (this.modal === "pause") {
        const optRow = document.createElement("div");
        optRow.className = "voice-ctrl-row";
        const pttBtn = document.createElement("button");
        const pttLbl = YTK.multiplayer.formatBinding(this.voice.prefs.pttKey);
        pttBtn.textContent = `PTT: ${this.voice.prefs.pttEnabled ? `ON (${pttLbl})` : "OFF"}`;
        if (this.voice.prefs.pttEnabled) pttBtn.style.borderColor = "#4ade80";
        pttBtn.onclick = () => this.voice.setPttEnabled(!this.voice.prefs.pttEnabled);
        optRow.appendChild(pttBtn);

        if (this.voice.audioInputs && this.voice.audioInputs.length > 1) {
          const sel = document.createElement("select");
          const defOpt = document.createElement("option");
          defOpt.value = "";
          defOpt.textContent = "Default Mic";
          sel.appendChild(defOpt);
          this.voice.audioInputs.forEach((d, idx) => {
            const o = document.createElement("option");
            o.value = d.deviceId;
            o.textContent = d.label || `Mic ${idx + 1}`;
            if (this.voice.prefs.micDeviceId === d.deviceId) o.selected = true;
            sel.appendChild(o);
          });
          sel.onchange = () => this.voice.setMicDeviceId(sel.value);
          optRow.appendChild(sel);
        }
        this.voiceHud.appendChild(optRow);

        const list = document.createElement("div");
        list.style.width = "100%";
        list.style.minWidth = "290px";
        this._populatePlayerListDOM(list);
        this.voiceHud.appendChild(list);

        const hint = document.createElement("div");
        hint.className = "voice-hint";
        hint.style.textAlign = "center";
        hint.textContent = "Headphones or push-to-talk prevent echo on TV speakers.";
        this.voiceHud.appendChild(hint);
      } else if (!this.voice.inVoice && this.voice.isOtherVoiceAvailable()) {
        const note = document.createElement("div");
        note.style.color = "#86efac";
        note.style.fontSize = "11px";
        note.textContent = "Voice available — click Join Voice to talk";
        this.voiceHud.appendChild(note);
      }

      if (this.voice.statusMessage) {
        const err = document.createElement("div");
        err.style.color = this.voice.statusIsError ? "#f87171" : "#fbbf24";
        err.style.fontSize = "11px";
        err.style.textAlign = "center";
        err.textContent = this.voice.statusMessage;
        this.voiceHud.appendChild(err);
      }
    }

    _initTouchControls() {
      YTK.touchInput = { left: false, right: false, up: false, down: false, primary: false, secondary: false, use: false };
      YTK.touchPressed = new Set();
      if (!this.touchControls) return;
      const btns = this.touchControls.querySelectorAll("[data-tc]");
      btns.forEach((btn) => {
        const key = btn.getAttribute("data-tc");
        const setActive = (on) => {
          if (!key) return;
          if (on && !YTK.touchInput[key]) YTK.touchPressed.add(key);
          YTK.touchInput[key] = on;
          btn.classList.toggle("active", on);
        };
        btn.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.pointerType === "touch") this.isTouchDevice = true;
          YTK.audio.unlock();
          setActive(true);
        });
        btn.addEventListener("pointerup", (e) => {
          e.preventDefault();
          setActive(false);
        });
        btn.addEventListener("pointercancel", () => setActive(false));
        btn.addEventListener("pointerleave", () => setActive(false));
      });
    }

    _updateTouchControls() {
      if (!this.touchControls) return;
      const me = this.mp && this.mp.isOnline() ? this.mp.players.find((p) => p.isLocal) : null;
      const isSpec = !!(me && (me.isSpectator || me.castle === "spectator"));
      const show =
        !!this.isTouchDevice &&
        this.screen === "playing" &&
        !this.modal &&
        !this.netOverlayMode &&
        !isSpec &&
        !this.mp.isLocalSplitScreen();
      this.touchControls.classList.toggle("open", show);
    }

    _renderPauseMenu(r, ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.restore();

      r.drawTextShadow(VIEW_W / 2, 232, "PAUSED", 2.1, "#ffd262", 1);
      if (this.net && this.net.isActive()) {
        r.drawTextShadow(
          VIEW_W / 2,
          306,
          "Match is still live online — other players keep playing!",
          0.82,
          "#fbbf24",
          1
        );
      }

      const isGuest = this.net.isGuest();
      const opts = isGuest
        ? ["Resume", "Restart (Host Only)", "Options", "Controls", "Leave Online Room"]
        : ["Resume", "Restart", "Options", "Controls", this.net.isHost() ? "Close Room & Title" : "Return to Title"];
      const bw = 380;
      const bh = 58;
      const bx = VIEW_W / 2 - bw / 2;
      opts.forEach((label, i) => {
        this._drawUIButton(
          ctx,
          bx,
          360 + i * 76,
          bw,
          bh,
          label,
          this.pauseIndex === i,
          () => this._activatePauseOption(i),
          () => {
            this.pauseIndex = i;
          }
        );
      });
    }

    _renderPlaySetupModal(r, ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.86)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      const pw = 760;
      const ph = 590;
      const px = (VIEW_W - pw) / 2;
      const py = (VIEW_H - ph) / 2;
      ctx.fillStyle = "#191e2b";
      ctx.strokeStyle = "#f2b632";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      r.drawTextShadow(VIEW_W / 2, py + 24, "SOLO PLAY SETUP", 1.7, "#ffd262", 1);

      // Difficulty row
      r.drawTextShadow(VIEW_W / 2, py + 95, "DIFFICULTY", 0.85, "#e2e8f0", 1);
      const diffs = ["Easy", "Normal", "Hard"];
      diffs.forEach((d, i) => {
        this._drawUIButton(ctx, px + 70 + i * 212, py + 128, 196, 52, d, this.settings.difficulty === d, () => {
          this.settings.difficulty = d;
          YTK.audio.playSfx("sndJump");
        });
      });

      // Intro toggle row
      this._drawUIButton(
        ctx,
        px + 170,
        py + 210,
        420,
        50,
        `Play With Intro: ${this.pendingIntro ? "ON" : "OFF"}`,
        this.pendingIntro,
        () => {
          this.pendingIntro = !this.pendingIntro;
          YTK.audio.playSfx("sndJump");
        }
      );

      // Team row
      r.drawTextShadow(VIEW_W / 2, py + 294, "TEAM (click any slot to change)", 0.85, "#e2e8f0", 1);
      const classKinds = ["oMSM", "oMArcher", "oMRogue", "oMMage"];
      const classLabels = { oMSM: "Swordsman", oMArcher: "Archer", oMRogue: "Rogue", oMMage: "Mage" };
      for (let i = 0; i < 4; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const curKind = this.settings.team[i] || "oMSM";
        this._drawUIButton(
          ctx,
          px + 70 + col * 320,
          py + 332 + row * 66,
          300,
          52,
          `Unit ${i + 1}: ${classLabels[curKind]}`,
          false,
          () => {
            const next = classKinds[(classKinds.indexOf(curKind) + 1) % classKinds.length];
            this.settings.team[i] = next;
            YTK.audio.playSfx("sndJump");
          }
        );
      }

      this._drawUIButton(ctx, px + 110, py + 500, 250, 56, "Back", false, () => {
        this.modal = null;
        YTK.audio.playSfx("sndJump");
      });
      this._drawUIButton(ctx, px + 400, py + 500, 250, 56, "START GAME", true, () => {
        this._saveSettings();
        this.mp.initSolo();
        this.modal = null;
        if (this.pendingIntro) this.startIntro();
        else this.startBattle();
      });
    }

    _renderOptionsModal(r, ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.84)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      const pw = 680;
      const ph = 540;
      const px = (VIEW_W - pw) / 2;
      const py = (VIEW_H - ph) / 2;
      ctx.fillStyle = "#191e2b";
      ctx.strokeStyle = "#f2b632";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      r.drawTextShadow(VIEW_W / 2, py + 30, "OPTIONS", 1.7, "#ffd262", 1);

      const sfxPct = Math.round(YTK.audio.sfxVolume * 100);
      const musPct = Math.round(YTK.audio.musicVolume * 100);

      this._drawUIButton(ctx, px + 70, py + 120, 250, 54, `SFX: ${YTK.audio.sfxEnabled ? "ON" : "OFF"}`, YTK.audio.sfxEnabled, () => {
        YTK.audio.setSfxEnabled(!YTK.audio.sfxEnabled);
        YTK.audio.playSfx("sndJump");
      });
      this._drawUIButton(ctx, px + 360, py + 120, 110, 54, "-", false, () => {
        YTK.audio.setSfxVolume(Math.max(0, YTK.audio.sfxVolume - 0.15));
        YTK.audio.playSfx("sndJump");
      });
      this._drawUIButton(ctx, px + 490, py + 120, 120, 54, `${sfxPct}% +`, false, () => {
        YTK.audio.setSfxVolume(Math.min(1, YTK.audio.sfxVolume + 0.15));
        YTK.audio.playSfx("sndJump");
      });

      this._drawUIButton(ctx, px + 70, py + 195, 250, 54, `Music: ${YTK.audio.musicEnabled ? "ON" : "OFF"}`, YTK.audio.musicEnabled, () => {
        YTK.audio.setMusicEnabled(!YTK.audio.musicEnabled);
        YTK.audio.playSfx("sndJump");
      });
      this._drawUIButton(ctx, px + 360, py + 195, 110, 54, "-", false, () => {
        YTK.audio.setMusicVolume(Math.max(0, YTK.audio.musicVolume - 0.15));
      });
      this._drawUIButton(ctx, px + 490, py + 195, 120, 54, `${musPct}% +`, false, () => {
        YTK.audio.setMusicVolume(Math.min(1, YTK.audio.musicVolume + 0.15));
      });

      this._drawUIButton(ctx, px + 70, py + 270, 540, 54, `Captures to Win: ${this.settings.goal}`, false, () => {
        const goals = [1, 3, 5];
        const next = goals[(goals.indexOf(this.settings.goal) + 1) % goals.length];
        this.settings.goal = next;
        if (this.world) this.world.g.goal = next;
        this._saveSettings();
        YTK.audio.playSfx("sndJump");
      });

      this._drawUIButton(ctx, px + 70, py + 345, 540, 54, `Auto-Switch on Death: ${this.settings.autoSwitch ? "ON" : "OFF"}`, this.settings.autoSwitch, () => {
        this.settings.autoSwitch = !this.settings.autoSwitch;
        this._saveSettings();
        YTK.audio.playSfx("sndJump");
      });

      this._drawUIButton(ctx, VIEW_W / 2 - 140, py + 445, 280, 56, "Back", false, () => {
        this.modal = this.screen === "playing" ? "pause" : null;
        YTK.audio.playSfx("sndJump");
      });
    }

    _renderControlsModal(r, ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.88)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      const pw = 1360;
      const ph = 900;
      const px = (VIEW_W - pw) / 2;
      const py = (VIEW_H - ph) / 2;
      ctx.fillStyle = "#191e2b";
      ctx.strokeStyle = "#f2b632";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      r.drawTextShadow(VIEW_W / 2, py + 22, "CONTROLS & REMAP", 1.55, "#ffd262", 1);

      const tabs = [
        ["overview", "Overview"],
        ["keyboard_left", "KB Left (WASD)"],
        ["keyboard_right", "KB Right (Arrows)"],
        ["gamepad", "Gamepad (PS4/Xbox)"],
        ["voice", "Voice Chat"],
      ];
      tabs.forEach(([id, label], i) => {
        this._drawUIButton(ctx, px + 56 + i * 252, py + 82, 240, 48, label, this.controlsTab === id, () => {
          this.controlsTab = id;
          this.remapTarget = null;
          this.mp.remapCapture = null;
          YTK.audio.playSfx("sndJump");
        });
      });

      if (this.controlsTab === "voice") {
        const vp = this.voice.prefs;
        this._drawUIButton(
          ctx,
          px + 120,
          py + 186,
          540,
          56,
          `Start Muted by Default: ${vp.defaultMuted ? "ON" : "OFF"}`,
          vp.defaultMuted,
          () => {
            this.voice.setDefaultMuted(!vp.defaultMuted);
            YTK.audio.playSfx("sndJump");
          }
        );
        this._drawUIButton(
          ctx,
          px + 700,
          py + 186,
          540,
          56,
          `Push-to-Talk Mode: ${vp.pttEnabled ? "ON" : "OFF"}`,
          vp.pttEnabled,
          () => {
            this.voice.setPttEnabled(!vp.pttEnabled);
            YTK.audio.playSfx("sndJump");
          }
        );

        const voiceBindings = [
          ["muteKey", "Mute / Unmute Self (Toggle)", false, vp.muteKey, (tok) => this.voice.setMuteKey(tok)],
          ["pttKey", "Push-to-Talk Key (Hold)", false, vp.pttKey, (tok) => this.voice.setPttKey(tok)],
          ["pttGamepadBtn", "Push-to-Talk Gamepad (Hold)", true, vp.pttGamepadBtn, (tok) => this.voice.setPttGamepadBtn(tok)],
        ];
        voiceBindings.forEach(([key, label, isPad, curTok, setter], idx) => {
          const by = py + 290 + idx * 92;
          const capturing =
            this.remapTarget &&
            this.remapTarget.profileId === "voice" &&
            this.remapTarget.actionKey === key;
          const btnTxt = capturing ? (isPad ? "Press button..." : "Press key...") : YTK.multiplayer.formatBinding(curTok);
          r.drawTextShadow(px + 140, by + 18, label, 0.85, "#e2e8f0", 1, "left");
          this._drawUIButton(ctx, px + 760, by + 2, 340, 56, btnTxt, capturing, () => {
            this.remapTarget = { profileId: "voice", actionKey: key };
            this.mp.remapCapture = {
              mode: isPad ? "gamepad" : "keyboard",
              onCapture: (token) => {
                setter(token);
                this.remapTarget = null;
                YTK.audio.playSfx("sndSwordHit1");
              },
              onCancel: () => {
                this.remapTarget = null;
                YTK.audio.playSfx("sndHit");
              },
            };
          });
        });

        r.drawTextShadow(
          VIEW_W / 2,
          py + 602,
          "Headphones or push-to-talk prevent echo when playing through TV speakers.",
          0.74,
          "#fbbf24",
          1
        );
        r.drawTextShadow(
          VIEW_W / 2,
          py + 650,
          "Voice preferences are saved in localStorage. Joining voice always requires clicking Join Voice.",
          0.66,
          "#94a3b8",
          1
        );
      } else if (this.controlsTab === "overview") {
        const ctrlSp = window.YTK_DATA.sprites.sControlsScreen;
        const ctrlFr = ctrlSp && ctrlSp.frames[0];
        const ctrlImg = ctrlFr ? r.images.get(ctrlFr.img) : null;
        if (ctrlImg) {
          const w = ctrlFr.sw * 0.78;
          const h = ctrlFr.sh * 0.78;
          ctx.drawImage(ctrlImg, ctrlFr.sx, ctrlFr.sy, ctrlFr.sw, ctrlFr.sh, VIEW_W / 2 - w / 2, py + 365 - h / 2, w, h);
        }

        const lines = [
          "Solo: WASD/Arrows Move | LMB/Z Attack | RMB/X Secondary | C Use/Yoink | F / 1-4 / Wheel Switch",
          "Local 2P KB Left: WASD Move | Z Attack | L-Shift Secondary | C Use | Q/E Free | 1-4 Claim",
          "Local 2P KB Right: Arrows Move | / Attack | R-Shift Secondary | . Use | [ / ] Free | Num 1-4 Claim",
          "PS4 / Xbox Pad: Stick or D-Pad Move | X/A Jump | Sq/X Atk | Cir/B Sec | Tri/Y Use | L1/R1 Free",
          "Tip: Modifier keys (Shift) avoid laptop keyboard blocking; toggle holds are inside each tab.",
        ];
        lines.forEach((ln, idx) => {
          r.drawTextShadow(VIEW_W / 2, py + 606 + idx * 32, ln, 0.74, "#edf1fa", 1);
        });
      } else {
        const profId = this.controlsTab;
        const prof = this.mp.controlProfiles[profId];
        const actions = YTK.multiplayer.ACTION_LIST;
        const isPad = profId === "gamepad";

        // Toggle hold options for laptop keyboard friendliness
        this._drawUIButton(
          ctx,
          px + 60,
          py + 148,
          600,
          44,
          `Hold-to-Toggle Primary (Bow/Mage): ${prof.togglePrimaryHold ? "ON" : "OFF"}`,
          prof.togglePrimaryHold,
          () => {
            prof.togglePrimaryHold = !prof.togglePrimaryHold;
            this.mp.saveControlProfiles();
            YTK.audio.playSfx("sndJump");
          }
        );
        this._drawUIButton(
          ctx,
          px + 700,
          py + 148,
          600,
          44,
          `Hold-to-Toggle Secondary (Sprint): ${prof.toggleSecondary ? "ON" : "OFF"}`,
          prof.toggleSecondary,
          () => {
            prof.toggleSecondary = !prof.toggleSecondary;
            this.mp.saveControlProfiles();
            YTK.audio.playSfx("sndJump");
          }
        );

        // 2-column remappable action bindings grid
        actions.forEach((act, idx) => {
          const col = idx < 7 ? 0 : 1;
          const row = idx % 7;
          const bx = px + 60 + col * 640;
          const by = py + 216 + row * 72;
          const capturing =
            this.remapTarget &&
            this.remapTarget.profileId === profId &&
            this.remapTarget.actionKey === act.key;
          const curTok = prof.bindings[act.key];
          const labelText = capturing ? (isPad ? "Press button..." : "Press key...") : YTK.multiplayer.formatBinding(curTok);

          r.drawTextShadow(bx + 10, by + 16, act.label, 0.72, "#e2e8f0", 1, "left");
          this._drawUIButton(ctx, bx + 330, by + 2, 260, 48, labelText, capturing, () => {
            this.remapTarget = { profileId: profId, actionKey: act.key };
            this.mp.remapCapture = {
              mode: isPad ? "gamepad" : "keyboard",
              onCapture: (token) => {
                this.mp.setBinding(profId, act.key, token);
                this.remapTarget = null;
                YTK.audio.playSfx("sndSwordHit1");
              },
              onCancel: () => {
                this.remapTarget = null;
                YTK.audio.playSfx("sndHit");
              },
            };
          });
        });

        r.drawTextShadow(
          VIEW_W / 2,
          py + 736,
          "Controls are saved automatically in your browser (localStorage).",
          0.66,
          "#94a3b8",
          1
        );
      }

      this._drawUIButton(ctx, px + 360, py + 812, 290, 56, "Reset Defaults", false, () => {
        this.remapTarget = null;
        this.mp.remapCapture = null;
        if (this.controlsTab === "voice") this.voice.resetPrefs();
        else this.mp.resetControlProfiles();
        YTK.audio.playSfx("sndHit");
      });
      this._drawUIButton(ctx, px + 710, py + 812, 290, 56, "Back", false, () => {
        this.remapTarget = null;
        this.mp.remapCapture = null;
        this.modal = this.screen === "playing" ? "pause" : null;
        YTK.audio.playSfx("sndJump");
      });
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    YTK.app = new GameApp();
    YTK.app.start();
  });
})();
