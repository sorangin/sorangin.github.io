// Yoink The King — Multiplayer Core (Phase 1: Local Split-Screen, Co-op & Versus)
// Reuses the proven Small World pattern: PlayerSlots, host-authoritative unit claims,
// atomic switching, split-keyboard + multi-gamepad input routing, and remappable controls.
// Designed so Phase 2 (PeerJS Online 2P) reuses these exact slots & claim referee rules.
(function () {
  "use strict";

  const YTK = (window.YTK = window.YTK || {});

  const MAX_PLAYERS = 4; // Up to 4 active players (4P Co-op or 2v2 Versus!)
  const MAX_SPECTATORS = 6; // Additional online spectators watching live
  const UNITS_PER_CASTLE = 4; // Keys 1–4 claim unit slotIndex 0..3 within player's castle
  const CONTROLS_STORAGE_KEY = "ytk_mp_controls_v1";

  // Distinct per-player colors for up to 4 players per mode + spectators
  const COOP_COLORS = ["#fbbf24", "#38bdf8", "#4ade80", "#f472b6"]; // Gold, Sky, Green, Pink
  const VERSUS_TEAM_COLORS = {
    left: ["#ff5c5c", "#fb923c", "#f87171", "#facc15"], // Red / Orange castle team
    right: ["#3b9eff", "#22d3ee", "#818cf8", "#34d399"], // Blue / Cyan castle team
  };
  const VERSUS_COLORS = {
    left: VERSUS_TEAM_COLORS.left[0],
    right: VERSUS_TEAM_COLORS.right[0],
  };
  const SPECTATOR_COLOR = "#cbd5e1";

  const ACTION_LIST = [
    { key: "up", label: "Up / Jump / Climb Up" },
    { key: "left", label: "Move Left" },
    { key: "down", label: "Down / Duck / Climb Down" },
    { key: "right", label: "Move Right" },
    { key: "jump", label: "Jump (Alt Button)" },
    { key: "primary", label: "Attack / Shoot / Cast" },
    { key: "secondary", label: "Sprint / Fire Arrow / Hook / Gust" },
    { key: "use", label: "Interact / Yoink King" },
    { key: "cyclePrev", label: "Cycle Free Unit (Prev)" },
    { key: "cycleNext", label: "Cycle Free Unit (Next)" },
    { key: "claim1", label: "Claim Unit 1" },
    { key: "claim2", label: "Claim Unit 2" },
    { key: "claim3", label: "Claim Unit 3" },
    { key: "claim4", label: "Claim Unit 4" },
  ];

  // Default remappable profiles.
  // Modifier keys (ShiftLeft / ShiftRight) are preferred for held Secondary actions
  // to avoid matrix blocking on cheap/laptop keyboards.
  function createDefaultControlProfiles() {
    return {
      keyboard_left: {
        label: "Keyboard Left (WASD)",
        togglePrimaryHold: false,
        toggleSecondary: false,
        bindings: {
          up: "KeyW",
          left: "KeyA",
          down: "KeyS",
          right: "KeyD",
          jump: "",
          primary: "KeyZ",
          secondary: "ShiftLeft",
          use: "KeyC",
          cyclePrev: "KeyQ",
          cycleNext: "KeyE",
          claim1: "Digit1",
          claim2: "Digit2",
          claim3: "Digit3",
          claim4: "Digit4",
        },
      },
      keyboard_right: {
        label: "Keyboard Right (Arrows)",
        togglePrimaryHold: false,
        toggleSecondary: false,
        bindings: {
          up: "ArrowUp",
          left: "ArrowLeft",
          down: "ArrowDown",
          right: "ArrowRight",
          jump: "",
          primary: "Slash",
          secondary: "ShiftRight",
          use: "Period",
          cyclePrev: "BracketLeft",
          cycleNext: "BracketRight",
          claim1: "Numpad1",
          claim2: "Numpad2",
          claim3: "Numpad3",
          claim4: "Numpad4",
        },
      },
      gamepad: {
        label: "Gamepad (PS4 / Xbox)",
        togglePrimaryHold: false,
        toggleSecondary: false,
        bindings: {
          // Left analog stick axes always work alongside D-pad buttons 12–15
          up: "btn:12", // D-Pad Up
          left: "btn:14", // D-Pad Left
          down: "btn:13", // D-Pad Down
          right: "btn:15", // D-Pad Right
          jump: "btn:0", // Cross (PS4) / A (Xbox)
          primary: "btn:2", // Square (PS4) / X (Xbox)
          secondary: "btn:1", // Circle (PS4) / B (Xbox)
          use: "btn:3", // Triangle (PS4) / Y (Xbox)
          cyclePrev: "btn:4", // L1 / LB — cycles FREE units in own castle only
          cycleNext: "btn:5", // R1 / RB — cycles FREE units in own castle only
          claim1: "",
          claim2: "",
          claim3: "",
          claim4: "",
        },
      },
    };
  }

  function formatBinding(token) {
    if (!token) return "Unbound";
    if (token.startsWith("btn:")) {
      const idx = parseInt(token.slice(4), 10);
      const names = {
        0: "Cross / A",
        1: "Circle / B",
        2: "Square / X",
        3: "Triangle / Y",
        4: "L1 / LB",
        5: "R1 / RB",
        6: "L2 / LT",
        7: "R2 / RT",
        8: "Share / View",
        9: "Options / Menu",
        10: "L3",
        11: "R3",
        12: "D-Pad Up",
        13: "D-Pad Down",
        14: "D-Pad Left",
        15: "D-Pad Right",
      };
      return names[idx] || `Btn ${idx}`;
    }
    const keyMap = {
      ArrowUp: "Up",
      ArrowDown: "Down",
      ArrowLeft: "Left",
      ArrowRight: "Right",
      ShiftLeft: "L-Shift",
      ShiftRight: "R-Shift",
      ControlLeft: "L-Ctrl",
      ControlRight: "R-Ctrl",
      AltLeft: "L-Alt",
      AltRight: "R-Alt",
      Space: "Space",
      Slash: "/",
      Period: ".",
      Comma: ",",
      BracketLeft: "[",
      BracketRight: "]",
      Tab: "Tab",
      Enter: "Enter",
    };
    if (keyMap[token]) return keyMap[token];
    if (token.startsWith("Key")) return token.slice(3);
    if (token.startsWith("Digit")) return token.slice(5);
    if (token.startsWith("Numpad")) return "Num " + token.slice(6);
    return token;
  }

  function formatSourceLabel(inputSource, deviceId, gamepads) {
    if (inputSource === "keyboard_left") return "Keyboard Left (WASD)";
    if (inputSource === "keyboard_right") return "Keyboard Right (Arrows)";
    if (inputSource === "gamepad") {
      const pad = gamepads && deviceId != null ? Array.from(gamepads).find((p) => p && p.index === deviceId) : null;
      const shortName = pad && pad.id ? pad.id.replace(/\s*\(.*?\)\s*/g, " ").trim().slice(0, 18) || "Controller" : "Controller";
      return `Pad #${(deviceId ?? 0) + 1} (${shortName})`;
    }
    if (inputSource === "network") return "Online";
    if (inputSource === "single") return "Single Player";
    return "Press Any Button";
  }

  // Normalized per-player input object matching the exact flags Player.step() reads!
  class PlayerInputState {
    constructor() {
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
      this.mouseWorldX = 575;
      this.mouseWorldY = 1015;
      this.mouseViewX = 960;
      this.mouseViewY = 540;
      this.hasMouse = false;
      this.use = false;
      this.shiftPressed = false;
      this.confirm = false;

      // Internal rising-edge and toggle latch tracking
      this._prev = {};
      this.togglePrimaryLatched = false;
      this.toggleSecondaryLatched = false;
      this.claimRequests = []; // unit slotIndex (0..3) requested this tick
      this.cycleDir = 0; // -1 prev free, +1 next free
    }

    resetToggles() {
      this.togglePrimaryLatched = false;
      this.toggleSecondaryLatched = false;
    }

    clearEdges() {
      this.moveL2 = false;
      this.moveR2 = false;
      this.moveU2 = false;
      this.moveD2 = false;
      this.action1 = false;
      this.action2 = false;
      this.mouseAction1 = false;
      this.use = false;
      this.shiftPressed = false;
      this.confirm = false;
      this.claimRequests.length = 0;
      this.cycleDir = 0;
    }

    clearAll() {
      this.moveL = false;
      this.moveR = false;
      this.moveU = false;
      this.moveD = false;
      this.action1hold = false;
      this.action2hold = false;
      this._prev = {};
      this.resetToggles();
      this.clearEdges();
    }
  }

  // Empty read-only input passed to unclaimed units so they keep running physics/gravity/blimp/damage
  // without reacting to any keyboard, mouse, or gamepad controls.
  const NULL_INPUT = {
    moveL: false,
    moveR: false,
    moveU: false,
    moveD: false,
    moveL2: false,
    moveR2: false,
    moveU2: false,
    moveD2: false,
    action1: false,
    action2: false,
    action1hold: false,
    action2hold: false,
    mouseAction1: false,
    mouseWorldX: 0,
    mouseWorldY: 0,
    hasMouse: false,
    use: false,
    shiftPressed: false,
    confirm: false,
  };

  class MultiplayerManager {
    constructor(app) {
      this.app = app;
      // mode: 'solo' | 'coop_local' | 'versus_local' (Phase 2 adds 'coop_online' | 'versus_online')
      this.mode = "solo";
      this.isHost = true;
      this.players = []; // Ordered list of PlayerSlot objects
      this.rawKeysDown = new Set();
      this.gpButtonsPrev = new Map(); // padIndex -> boolean[]
      this.connectedPadIndices = new Set();
      this.mouseOwnerId = "p1"; // Single mouse belongs to 'p1' | 'p2' | null
      this.setupOpen = false;
      this.statusToast = null; // { text, color, timer }

      // Phase 2 networking hook
      this.onClaimResult = null;
      // Remap capture callback: { mode: 'keyboard' | 'gamepad', onCapture(token), onCancel() }
      this.remapCapture = null;

      this.controlProfiles = this.loadControlProfiles();
      this.scanGamepadsForEvents(false);
    }

    // ---------- Settings Persistence (localStorage) ----------

    loadControlProfiles() {
      const defaults = createDefaultControlProfiles();
      try {
        const raw = localStorage.getItem(CONTROLS_STORAGE_KEY);
        if (!raw) return defaults;
        const saved = JSON.parse(raw);
        for (const profId of Object.keys(defaults)) {
          if (!saved[profId]) continue;
          if (typeof saved[profId].togglePrimaryHold === "boolean") {
            defaults[profId].togglePrimaryHold = saved[profId].togglePrimaryHold;
          }
          if (typeof saved[profId].toggleSecondary === "boolean") {
            defaults[profId].toggleSecondary = saved[profId].toggleSecondary;
          }
          if (saved[profId].bindings && typeof saved[profId].bindings === "object") {
            for (const act of ACTION_LIST) {
              if (typeof saved[profId].bindings[act.key] === "string") {
                defaults[profId].bindings[act.key] = saved[profId].bindings[act.key];
              }
            }
          }
        }
      } catch (_) {}
      return defaults;
    }

    saveControlProfiles() {
      try {
        localStorage.setItem(CONTROLS_STORAGE_KEY, JSON.stringify(this.controlProfiles));
      } catch (_) {}
    }

    resetControlProfiles() {
      this.controlProfiles = createDefaultControlProfiles();
      this.saveControlProfiles();
    }

    setBinding(profileId, actionKey, token) {
      const prof = this.controlProfiles[profileId];
      if (!prof) return;
      if (token) {
        for (const [k, v] of Object.entries(prof.bindings)) {
          if (k !== actionKey && v === token) prof.bindings[k] = "";
        }
      }
      prof.bindings[actionKey] = token || "";
      this.saveControlProfiles();
    }

    matchesProfileKey(profileId, code) {
      const prof = this.controlProfiles[profileId];
      return !!(prof && Object.values(prof.bindings).includes(code));
    }

    // ---------- Mode Helpers ----------

    isLocalSplitScreen() {
      return this.mode === "coop_local" || this.mode === "versus_local";
    }

    isVersus() {
      return this.mode === "versus_local" || this.mode === "versus_online";
    }

    isCoop() {
      return this.mode === "coop_local" || this.mode === "coop_online";
    }

    isOnline() {
      return this.mode === "coop_online" || this.mode === "versus_online";
    }

    isOnlineHost() {
      return this.isOnline() && this.isHost;
    }

    isOnlineGuest() {
      return this.isOnline() && !this.isHost;
    }

    isMultiplayer() {
      return this.mode !== "solo";
    }

    showToast(text, color = "#ffd84d", frames = 150) {
      this.statusToast = { text, color, timer: frames };
    }

    tickToast() {
      if (this.statusToast && this.statusToast.timer > 0) {
        this.statusToast.timer--;
        if (this.statusToast.timer <= 0) this.statusToast = null;
      }
    }

    // ---------- Player Slot Management ----------

    getPlayer(playerId) {
      return this.players.find((p) => p.id === playerId) || null;
    }

    getPlayerByUnit(unit) {
      if (!unit || unit.ownerId == null) return null;
      return this.getPlayer(unit.ownerId);
    }

    setMouseOwner(playerId) {
      this.mouseOwnerId = playerId || null;
      for (const p of this.players) {
        p.hasMouse = p.id === this.mouseOwnerId;
        p.input.hasMouse = p.hasMouse;
      }
    }

    initSolo() {
      this.mode = "solo";
      this.isHost = true;
      this.setupOpen = false;
      this.players = [
        {
          id: "p1",
          name: "Player 1",
          color: COOP_COLORS[0],
          inputSource: "single",
          deviceId: null,
          castle: "left",
          claimedUnitId: null,
          claimedSlotIndex: null,
          isLocal: true,
          isHost: true,
          hasMouse: true,
          connected: true,
          latencyMs: 0,
          voiceChannel: "shared",
          inVoice: false,
          voiceMuted: false,
          voicePeerId: null,
          input: new PlayerInputState(),
        },
      ];
    }

    prepareLocalLobby(mode, playerCount = 2) {
      this.mode = mode; // 'coop_local' | 'versus_local'
      this.isHost = true;
      this.setupOpen = true;
      const isVs = mode === "versus_local";
      const count = Math.max(2, Math.min(MAX_PLAYERS, playerCount | 0));
      const defaultSources = [
        { inputSource: "keyboard_left", deviceId: null },
        { inputSource: "keyboard_right", deviceId: null },
        { inputSource: null, deviceId: null },
        { inputSource: null, deviceId: null },
      ];
      // Pre-fill extra slots with detected gamepads when available
      if (navigator.getGamepads) {
        const pads = Array.from(navigator.getGamepads() || []).filter((p) => p && p.connected);
        let pi = 0;
        for (let s = 2; s < count && pi < pads.length; s++, pi++) {
          defaultSources[s] = { inputSource: "gamepad", deviceId: pads[pi].index };
        }
      }

      this.players = [];
      let leftIdx = 0;
      let rightIdx = 0;
      for (let i = 0; i < count; i++) {
        // Default balanced split for Versus: 2P -> L,R | 3P -> L,R,L | 4P -> L,R,L,R (2v2!)
        const castle = isVs ? (i % 2 === 1 ? "right" : "left") : "left";
        const color = isVs
          ? VERSUS_TEAM_COLORS[castle][(castle === "left" ? leftIdx++ : rightIdx++) % 4]
          : COOP_COLORS[i % COOP_COLORS.length];
        const src = defaultSources[i];
        this.players.push({
          id: `p${i + 1}`,
          name: `Player ${i + 1}`,
          color,
          inputSource: src.inputSource,
          deviceId: src.deviceId,
          castle,
          isSpectator: false,
          claimedUnitId: null,
          claimedSlotIndex: null,
          isLocal: true,
          isHost: i === 0,
          hasMouse: i === 0,
          connected: !!src.inputSource,
          latencyMs: 0,
          voiceChannel: "shared",
          inVoice: false,
          voiceMuted: false,
          voicePeerId: null,
          input: new PlayerInputState(),
        });
      }
      this.setMouseOwner(this.players.some((p) => p.id === this.mouseOwnerId) ? this.mouseOwnerId : "p1");
    }

    reassignTeamColors() {
      const isVs = this.isVersus();
      let li = 0;
      let ri = 0;
      let ci = 0;
      for (const p of this.players) {
        if (p.isSpectator || p.castle === "spectator") {
          p.color = SPECTATOR_COLOR;
        } else if (isVs) {
          const teamArr = VERSUS_TEAM_COLORS[p.castle === "right" ? "right" : "left"];
          const idx = p.castle === "right" ? ri++ : li++;
          p.color = teamArr[idx % teamArr.length];
        } else {
          p.color = COOP_COLORS[ci++ % COOP_COLORS.length];
        }
      }
    }

    getActivePlayers() {
      return this.players.filter((p) => !p.isSpectator && p.castle !== "spectator");
    }

    getSpectators() {
      return this.players.filter((p) => p.isSpectator || p.castle === "spectator");
    }

    getVoiceChannelFor(player, voiceMode = "all") {
      if (!player) return "shared";
      if (this.isVersus() && voiceMode === "team") {
        if (player.isSpectator || player.castle === "spectator") return "spectator";
        return player.castle === "right" ? "right" : "left";
      }
      return "shared";
    }

    initOnlineHost(mode, hostName = "Player 1") {
      this.mode = mode; // "coop_online" | "versus_online"
      this.isHost = true;
      this.setupOpen = false;
      const isVs = mode === "versus_online";
      this.players = [
        {
          id: "p1",
          name: (hostName || "Player 1").trim().slice(0, 16) || "Player 1",
          color: isVs ? VERSUS_COLORS.left : COOP_COLORS[0],
          inputSource: "online_local",
          deviceId: null,
          castle: "left",
          isSpectator: false,
          claimedUnitId: null,
          claimedSlotIndex: null,
          isLocal: true,
          isHost: true,
          hasMouse: true,
          connected: true,
          latencyMs: 0,
          voiceChannel: "shared",
          inVoice: false,
          voiceMuted: false,
          voicePeerId: null,
          input: new PlayerInputState(),
        },
      ];
      this.mouseOwnerId = "p1";
    }

    initOnlineGuest(mode, playerList, myPlayerId) {
      this.mode = mode; // "coop_online" | "versus_online"
      this.isHost = false;
      this.setupOpen = false;
      this.players = (playerList || []).map((p) => {
        const isMe = p.id === myPlayerId;
        const isSpec = !!(p.isSpectator || p.castle === "spectator");
        const inp = new PlayerInputState();
        inp.hasMouse = isMe && !isSpec;
        return {
          id: p.id,
          name: p.name,
          color: p.color,
          castle: isSpec ? "spectator" : p.castle || "left",
          isSpectator: isSpec,
          inputSource: isMe ? "online_local" : "network",
          deviceId: null,
          claimedUnitId: p.claimedUnitId || null,
          claimedSlotIndex: p.claimedSlotIndex ?? null,
          isLocal: isMe,
          isHost: p.id === "p1",
          hasMouse: isMe && !isSpec,
          connected: p.connected !== false,
          latencyMs: p.latencyMs || 0,
          voiceChannel: p.voiceChannel || "shared",
          inVoice: !!p.inVoice,
          voiceMuted: !!p.voiceMuted,
          voicePeerId: p.voicePeerId || null,
          input: inp,
        };
      });
      this.mouseOwnerId = myPlayerId;
    }

    getDetectedLocalDevices() {
      const devices = [
        { inputSource: "keyboard_left", deviceId: null },
        { inputSource: "keyboard_right", deviceId: null },
      ];
      if (navigator.getGamepads) {
        const pads = navigator.getGamepads() || [];
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i].connected) {
            devices.push({ inputSource: "gamepad", deviceId: pads[i].index });
          }
        }
      }
      return devices;
    }

    assignLocalDevice(slotId, inputSource, deviceId = null) {
      const target = slotId
        ? this.getPlayer(slotId)
        : this.players.find((p) => !p.inputSource) || this.players.find((p) => p.inputSource === inputSource && p.deviceId === deviceId);
      if (!target) return false;
      const dup = this.players.find((p) => p.id !== target.id && p.inputSource === inputSource && p.deviceId === deviceId);
      if (dup) return false;
      target.inputSource = inputSource;
      target.deviceId = deviceId;
      target.connected = true;
      target.input.clearAll();
      return true;
    }

    cycleLocalDevice(slotId) {
      const target = this.getPlayer(slotId);
      if (!target) return;
      const devices = this.getDetectedLocalDevices();
      if (!devices.length) return;
      const curIdx = devices.findIndex((d) => d.inputSource === target.inputSource && d.deviceId === target.deviceId);
      const next = devices[(curIdx + 1) % devices.length];
      target.inputSource = next.inputSource;
      target.deviceId = next.deviceId;
      target.connected = true;
      target.input.clearAll();
    }

    clearLocalSlot(slotId) {
      const target = this.getPlayer(slotId);
      if (!target) return;
      if (target.claimedUnitId !== null) this.relinquish(this.app ? this.app.world : null, target.id, "left_slot");
      target.inputSource = null;
      target.deviceId = null;
      target.connected = false;
      target.input.clearAll();
    }

    hasDuplicateLocalDevices() {
      for (let i = 0; i < this.players.length; i++) {
        for (let j = i + 1; j < this.players.length; j++) {
          const a = this.players[i];
          const b = this.players[j];
          if (a.inputSource && b.inputSource && a.inputSource === b.inputSource && a.deviceId === b.deviceId) {
            return true;
          }
        }
      }
      return false;
    }

    // ---------- Host-Authoritative Unit Claim Referee ----------
    // INVARIANT: A unit has at most one ownerId (null when free), even for a single frame.
    // Every claim & switch flows through requestClaim(), which verifies castle + availability,
    // frees the player's previous unit atomically, and assigns the new unit in one step.

    onWorldEntered(world) {
      for (const u of world.allPlayers) {
        u.ownerId = null;
      }
      if (this.mode === "solo") {
        const p1 = this.players[0];
        if (p1 && world.allPlayers[0]) {
          world.allPlayers[0].ownerId = p1.id;
          p1.claimedUnitId = world.allPlayers[0].id;
          p1.claimedSlotIndex = 0;
          world.g.selected = 0;
        }
        return;
      }
      // In Co-op / Versus (local or online), auto-assign each joined ACTIVE player the first free unit in their castle
      for (const p of this.players) {
        p.claimedUnitId = null;
        p.claimedSlotIndex = null;
        p.input.clearAll();
        if (p.isSpectator || p.castle === "spectator") continue;
        if (!p.connected || !p.inputSource) continue;
        const firstFree = this.getFreeUnits(world, p.castle)[0];
        if (firstFree) {
          this.requestClaim(world, p.id, firstFree.slot, { silent: true });
        }
      }
    }

    getCastleUnits(world, castle) {
      return world.allPlayers
        .filter((u) => u.castle === castle)
        .sort((a, b) => a.slot - b.slot);
    }

    getFreeUnits(world, castle) {
      return this.getCastleUnits(world, castle).filter((u) => u.dead === 0 && u.ownerId === null);
    }

    requestClaim(world, playerId, slotIndex, opts = {}) {
      const player = this.getPlayer(playerId);
      if (!player || !player.connected) {
        return { ok: false, reason: "invalid_player", playerId, slotIndex };
      }
      if (player.isSpectator || player.castle === "spectator") {
        return { ok: false, reason: "spectator", playerId, slotIndex };
      }
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= UNITS_PER_CASTLE) {
        return { ok: false, reason: "out_of_range", playerId, slotIndex };
      }

      // Strictly enforce castle ownership: a player can only claim units from their OWN castle
      const target = world.allPlayers.find((u) => u.castle === player.castle && u.slot === slotIndex);
      if (!target || target.dead !== 0) {
        return { ok: false, reason: "unavailable", playerId, slotIndex };
      }

      // Idempotent no-op if already owned by this player
      if (target.ownerId === playerId) {
        return { ok: true, changed: false, playerId, unitId: target.id, slotIndex };
      }

      // First request wins dibs: reject if another player already owns this unit
      if (target.ownerId !== null) {
        if (!opts.silent) {
          const owner = this.getPlayer(target.ownerId);
          this.showToast(`${owner ? owner.name : "Partner"} owns Unit ${slotIndex + 1}!`, owner ? owner.color : "#ff7b7b", 90);
        }
        return { ok: false, reason: "owned", ownerId: target.ownerId, playerId, slotIndex };
      }

      // Atomic switch: free previous unit in the SAME step (stays in world, active & vulnerable!)
      const prevUnitId = player.claimedUnitId;
      if (prevUnitId) {
        const prev = world.allPlayers.find((u) => u.id === prevUnitId);
        if (prev && prev.ownerId === playerId) {
          prev.ownerId = null;
        }
      }

      target.ownerId = playerId;
      player.claimedUnitId = target.id;
      player.claimedSlotIndex = target.slot;
      player.input.resetToggles();

      if (this.mode === "solo") {
        world.g.selected = target.slot;
      }

      if (!opts.silent && YTK.audio) {
        if (target.kind === "oMSM") YTK.audio.playSfx(YTK.audio.choose("sndSwordSel1", "sndSwordSel2", "sndSwordSel3"));
        else YTK.audio.playSfx(YTK.audio.choose("sndArcherSel1", "sndArcherSel2", "sndArcherSel3", "sndArcherSel4"));
      }

      const result = {
        ok: true,
        changed: true,
        playerId,
        castle: player.castle,
        slotIndex: target.slot,
        unitId: target.id,
        prevUnitId: prevUnitId || null,
      };
      if (this.onClaimResult) this.onClaimResult(result);
      return result;
    }

    relinquish(world, playerId, reason = "relinquish") {
      const player = this.getPlayer(playerId);
      if (!player) return null;
      const prevUnitId = player.claimedUnitId;
      if (!prevUnitId) return null;

      if (world) {
        const prev = world.allPlayers.find((u) => u.id === prevUnitId);
        if (prev && prev.ownerId === playerId) prev.ownerId = null;
      }
      player.claimedUnitId = null;
      player.claimedSlotIndex = null;
      player.input.resetToggles();

      const result = { ok: true, changed: true, playerId, unitId: null, prevUnitId, reason };
      if (this.onClaimResult) this.onClaimResult(result);
      return result;
    }

    // Cycle strictly through FREE living units in the player's own castle (never steals!)
    cycleFreeUnit(world, playerId, dir = 1) {
      const player = this.getPlayer(playerId);
      if (!player || !player.connected || player.isSpectator || player.castle === "spectator") return null;
      const free = this.getFreeUnits(world, player.castle);
      if (!free.length) return null;

      const cur = player.claimedSlotIndex;
      let target = null;
      if (cur === null) {
        target = dir >= 0 ? free[0] : free[free.length - 1];
      } else if (dir >= 0) {
        target = free.find((u) => u.slot > cur) || free[0];
      } else {
        for (let i = free.length - 1; i >= 0; i--) {
          if (free[i].slot < cur) {
            target = free[i];
            break;
          }
        }
        if (!target) target = free[free.length - 1];
      }
      return target ? this.requestClaim(world, playerId, target.slot) : null;
    }

    // Return the active input object for a unit, or NULL_INPUT if unclaimed
    getUnitInput(world, unit) {
      if (!unit || unit.dead !== 0) return NULL_INPUT;
      if (this.mode === "solo") {
        return world.allPlayers[world.g.selected] === unit ? world.input : NULL_INPUT;
      }
      if (!unit.ownerId) return NULL_INPUT;
      const p = this.getPlayer(unit.ownerId);
      if (!p || !p.connected || p.claimedUnitId !== unit.id) return NULL_INPUT;
      return p.input;
    }

    getClaimedUnit(world, player) {
      if (!world || !player || !player.claimedUnitId) return null;
      return world.allPlayers.find((u) => u.id === player.claimedUnitId) || null;
    }

    // Swap castle assignments & team colors for ALL active players (supports 1v1, 2v1, 2v2!)
    swapVersusCastles() {
      if (!this.isVersus()) return false;
      const active = this.getActivePlayers();
      if (active.length < 2) return false;
      for (const p of active) {
        p.castle = p.castle === "right" ? "left" : "right";
        p.claimedUnitId = null;
        p.claimedSlotIndex = null;
      }
      this.reassignTeamColors();
      return true;
    }

    // ---------- Physical Keyboard & Gamepad Events ----------

    onKeyDown(e) {
      const code = e.code;
      if (this.remapCapture && this.remapCapture.mode === "keyboard") {
        e.preventDefault();
        if (code === "Escape") {
          const cancel = this.remapCapture.onCancel;
          this.remapCapture = null;
          if (cancel) cancel();
        } else {
          const cb = this.remapCapture.onCapture;
          this.remapCapture = null;
          if (cb) cb(code);
        }
        return true;
      }

      if (!this.rawKeysDown.has(code)) {
        this.rawKeysDown.add(code);
        if (this.setupOpen) {
          if (this.matchesProfileKey("keyboard_left", code)) {
            this.assignLocalDevice(null, "keyboard_left", null);
            return true;
          }
          if (this.matchesProfileKey("keyboard_right", code)) {
            this.assignLocalDevice(null, "keyboard_right", null);
            return true;
          }
        }
      }
      return false;
    }

    onKeyUp(e) {
      this.rawKeysDown.delete(e.code);
    }

    clearRawKeys() {
      this.rawKeysDown.clear();
      for (const p of this.players) p.input.clearAll();
    }

    onGamepadConnected(gp) {
      if (!gp) return;
      this.connectedPadIndices.add(gp.index);
      const returning = this.players.find((p) => p.inputSource === "gamepad" && p.deviceId === gp.index && !p.connected);
      if (returning) {
        returning.connected = true;
        returning.input.clearAll();
        this.showToast(`${returning.name} controller reconnected! Press L1/R1 to claim`, returning.color, 150);
      }
    }

    onGamepadDisconnected(gp) {
      if (!gp) return;
      this.connectedPadIndices.delete(gp.index);
      this.gpButtonsPrev.delete(gp.index);
      this.handlePadLost(gp.index);
    }

    handlePadLost(padIndex) {
      const world = this.app && this.app.world;
      for (const p of this.players) {
        if (p.inputSource === "gamepad" && p.deviceId === padIndex && p.connected) {
          p.connected = false;
          p.input.clearAll();
          const rel = this.relinquish(world, p.id, "gamepad_disconnected");
          const msg = rel ? `${p.name} controller disconnected — unit is now free!` : `${p.name} controller disconnected`;
          this.showToast(msg, p.color, 165);
        }
      }
    }

    scanGamepadsForEvents(detectLost = true) {
      if (!navigator.getGamepads) return [];
      const pads = navigator.getGamepads() || [];
      const live = new Set();
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) live.add(pads[i].index);
      }
      if (detectLost) {
        for (const prevIdx of Array.from(this.connectedPadIndices)) {
          if (!live.has(prevIdx)) {
            this.connectedPadIndices.delete(prevIdx);
            this.gpButtonsPrev.delete(prevIdx);
            this.handlePadLost(prevIdx);
          }
        }
      }
      for (const idx of live) this.connectedPadIndices.add(idx);
      return pads;
    }

    isPadButtonDown(gp, token) {
      if (!gp || !token || !token.startsWith("btn:")) return false;
      const idx = parseInt(token.slice(4), 10);
      const btn = gp.buttons && gp.buttons[idx];
      return !!(btn && (btn.pressed || btn.value > 0.5));
    }

    // Called once per simulation tick
    pollDevices(world, onPause) {
      this.tickToast();
      const pads = this.scanGamepadsForEvents(true);

      // 1. Gamepad button capture for Remapping UI
      if (this.remapCapture && this.remapCapture.mode === "gamepad") {
        for (let i = 0; i < pads.length; i++) {
          const gp = pads[i];
          if (!gp || !gp.connected) continue;
          const prev = this.gpButtonsPrev.get(gp.index) || [];
          const nowBtns = gp.buttons.map((b) => !!(b && (b.pressed || b.value > 0.5)));
          for (let bi = 0; bi < nowBtns.length; bi++) {
            if (nowBtns[bi] && !prev[bi]) {
              const cb = this.remapCapture.onCapture;
              this.remapCapture = null;
              this.gpButtonsPrev.set(gp.index, nowBtns);
              if (cb) cb(`btn:${bi}`);
              return;
            }
          }
          this.gpButtonsPrev.set(gp.index, nowBtns);
        }
        return;
      }

      // 2. Local Setup "Press any button to join" polling
      if (this.setupOpen) {
        for (let i = 0; i < pads.length; i++) {
          const gp = pads[i];
          if (!gp || !gp.connected) continue;
          const prev = this.gpButtonsPrev.get(gp.index) || [];
          const nowBtns = gp.buttons.map((b) => !!(b && (b.pressed || b.value > 0.5)));
          const pressedAny = nowBtns.some((v, bi) => v && !prev[bi]);
          this.gpButtonsPrev.set(gp.index, nowBtns);
          if (pressedAny) {
            this.assignLocalDevice(null, "gamepad", gp.index);
          }
        }
        return;
      }

      // 2b. Online single-viewport polling (WASD + Arrows + Mouse + first connected Gamepad)
      if (this.isOnline() && world) {
        const myId = this.app && this.app.net ? this.app.net.myPlayerId || "p1" : "p1";
        const me = this.getPlayer(myId);
        if (me && me.connected) {
          me.input.clearEdges();
          this._pollOnlineLocalPlayer(me, pads, this.app.input, onPause);
          if (me.isSpectator || me.castle === "spectator") {
            return;
          }
          if (this.isHost) {
            for (const slotIdx of me.input.claimRequests) {
              this.requestClaim(world, me.id, slotIdx);
            }
            if (me.input.cycleDir !== 0) {
              this.cycleFreeUnit(world, me.id, me.input.cycleDir);
            }
          } else if (this.app && this.app.net) {
            for (const slotIdx of me.input.claimRequests) {
              this.app.net.sendClaimRequest(slotIdx);
            }
            if (me.input.cycleDir !== 0) {
              this.app.net.sendCycleRequest(me.input.cycleDir);
            }
          }
        }
        return;
      }

      if (!this.isLocalSplitScreen() || !world) return;

      // 3. Poll each joined local player into their PlayerInputState
      const rawInp = this.app.input;
      for (const p of this.players) {
        p.input.clearEdges();
        if (!p.connected || !p.isLocal) continue;

        let raw = null;
        let prof = null;
        if (p.inputSource === "keyboard_left" || p.inputSource === "keyboard_right") {
          prof = this.controlProfiles[p.inputSource];
          const b = prof.bindings;
          const down = (tok) => !!(tok && this.rawKeysDown.has(tok));
          raw = {
            up: down(b.up),
            down: down(b.down),
            left: down(b.left),
            right: down(b.right),
            jump: down(b.jump),
            primary: down(b.primary),
            secondary: down(b.secondary),
            use: down(b.use),
            cyclePrev: down(b.cyclePrev),
            cycleNext: down(b.cycleNext),
            claim1: down(b.claim1),
            claim2: down(b.claim2),
            claim3: down(b.claim3),
            claim4: down(b.claim4),
          };
        } else if (p.inputSource === "gamepad") {
          prof = this.controlProfiles.gamepad;
          const gp = Array.from(pads).find((x) => x && x.connected && x.index === p.deviceId);
          if (gp) {
            const b = prof.bindings;
            const ax = gp.axes[0] || 0;
            const ay = gp.axes[1] || 0;
            const btn = (tok) => this.isPadButtonDown(gp, tok);
            raw = {
              left: ax < -0.35 || btn(b.left),
              right: ax > 0.35 || btn(b.right),
              up: ay < -0.5 || btn(b.up),
              down: ay > 0.5 || btn(b.down),
              jump: btn(b.jump),
              primary: btn(b.primary),
              secondary: btn(b.secondary),
              use: btn(b.use),
              cyclePrev: btn(b.cyclePrev),
              cycleNext: btn(b.cycleNext),
              claim1: btn(b.claim1),
              claim2: btn(b.claim2),
              claim3: btn(b.claim3),
              claim4: btn(b.claim4),
            };
            // Options / Start button pauses game
            const startNow = this.isPadButtonDown(gp, "btn:9");
            const startPrev = !!p.input._prev._start;
            if (startNow && !startPrev && onPause) onPause();
            p.input._prev._start = startNow;
          }
        }

        if (raw && prof) {
          this._applyActions(p, prof, raw, rawInp);
        }
      }

      // 4. Process claim & cycle-free requests atomically via host referee
      for (const p of this.players) {
        if (!p.connected) continue;
        for (const slotIdx of p.input.claimRequests) {
          this.requestClaim(world, p.id, slotIdx);
        }
        if (p.input.cycleDir !== 0) {
          this.cycleFreeUnit(world, p.id, p.input.cycleDir);
        }
      }
    }

    _pollOnlineLocalPlayer(player, pads, rawInp, onPause) {
      const prof = this.controlProfiles.keyboard_left;
      const b = prof.bindings;
      const down = (tok) => !!(tok && this.rawKeysDown.has(tok));
      const gp = pads ? Array.from(pads).find((x) => x && x.connected) : null;
      const gpBtn = (tok) => (gp ? this.isPadButtonDown(gp, tok) : false);
      const gb = this.controlProfiles.gamepad.bindings;
      const ax = gp ? gp.axes[0] || 0 : 0;
      const ay = gp ? gp.axes[1] || 0 : 0;

      // Single online viewport: accept WASD, Arrow keys, first gamepad, and mobile touch controls together
      const tc = window.YTK && window.YTK.touchInput ? window.YTK.touchInput : null;
      const raw = {
        left: down(b.left) || this.rawKeysDown.has("ArrowLeft") || ax < -0.35 || gpBtn(gb.left) || !!(tc && tc.left),
        right: down(b.right) || this.rawKeysDown.has("ArrowRight") || ax > 0.35 || gpBtn(gb.right) || !!(tc && tc.right),
        up: down(b.up) || this.rawKeysDown.has("ArrowUp") || ay < -0.5 || gpBtn(gb.up) || !!(tc && tc.up),
        down: down(b.down) || this.rawKeysDown.has("ArrowDown") || ay > 0.5 || gpBtn(gb.down) || !!(tc && tc.down),
        jump: down(b.jump) || gpBtn(gb.jump) || !!(tc && tc.up),
        primary: down(b.primary) || this.rawKeysDown.has("KeyZ") || gpBtn(gb.primary) || !!(tc && tc.primary),
        secondary: down(b.secondary) || this.rawKeysDown.has("KeyX") || gpBtn(gb.secondary) || !!(tc && tc.secondary),
        use: down(b.use) || this.rawKeysDown.has("KeyC") || gpBtn(gb.use) || !!(tc && tc.use),
        cyclePrev: down(b.cyclePrev) || gpBtn(gb.cyclePrev),
        cycleNext: down(b.cycleNext) || this.rawKeysDown.has("KeyF") || gpBtn(gb.cycleNext),
        claim1: down(b.claim1) || this.rawKeysDown.has("Numpad1"),
        claim2: down(b.claim2) || this.rawKeysDown.has("Numpad2"),
        claim3: down(b.claim3) || this.rawKeysDown.has("Numpad3"),
        claim4: down(b.claim4) || this.rawKeysDown.has("Numpad4"),
      };
      if (gp) {
        const startNow = this.isPadButtonDown(gp, "btn:9");
        const startPrev = !!player.input._prev._start;
        if (startNow && !startPrev && onPause) onPause();
        player.input._prev._start = startNow;
      }

      // Override viewport to full 1920x1080 world camera for accurate mouse aiming online
      const w = this.app && this.app.world;
      player.viewport = { x: 0, y: 0, w: YTK.VIEW_W || 1920, h: YTK.VIEW_H || 1080, camX: w ? w.camX : 0, camY: w ? w.camY : 0 };
      player.hasMouse = true;
      this._applyActions(player, prof, raw, rawInp);
    }

    clearNetworkEdges() {
      for (const p of this.players) {
        if (p.inputSource === "network") {
          p.input.clearEdges();
        }
      }
    }

    _applyActions(player, prof, raw, rawInp) {
      const inp = player.input;
      const pv = inp._prev;

      const up = !!(raw.up || raw.jump);
      const down = !!raw.down;
      const left = !!raw.left;
      const right = !!raw.right;

      inp.moveL2 = left && !pv.left;
      inp.moveR2 = right && !pv.right;
      inp.moveU2 = up && !pv.up;
      inp.moveD2 = down && !pv.down;
      inp.moveL = left;
      inp.moveR = right;
      inp.moveU = up;
      inp.moveD = down;
      pv.left = left;
      pv.right = right;
      pv.up = up;
      pv.down = down;

      // Mouse belongs strictly to mouseOwnerId; map mouse coords using that player's split-screen camera!
      let m1 = false;
      let m1Hold = false;
      let m2 = false;
      let m2Hold = false;
      if (player.hasMouse && rawInp) {
        inp.hasMouse = true;
        const vp = player.viewport || { x: 0, y: 0, w: 1920, h: 540, camX: 0, camY: 0 };
        inp.mouseViewX = Math.max(0, Math.min(vp.w || 1920, rawInp.mouseViewX - (vp.x || 0)));
        inp.mouseViewY = Math.max(0, Math.min(vp.h || 540, rawInp.mouseViewY - (vp.y || 0)));
        inp.mouseWorldX = vp.camX + inp.mouseViewX;
        inp.mouseWorldY = vp.camY + inp.mouseViewY;
        m1 = rawInp.mousePressed.has(0);
        m1Hold = rawInp.mouseDown.has(0);
        m2 = rawInp.mousePressed.has(2);
        m2Hold = rawInp.mouseDown.has(2);
      } else {
        inp.hasMouse = false;
        // Aim default forward relative to facing when using keyboard/gamepad without mouse
        const unit = this.getClaimedUnit(this.app.world, player);
        if (unit) {
          inp.mouseWorldX = unit.x + unit.right * 220;
          inp.mouseWorldY = unit.y - 10;
        }
      }

      // Primary action (supports optional Hold-to-Toggle for Archer/Mage charging)
      const primEdge = !!raw.primary && !pv.primary;
      if (prof.togglePrimaryHold) {
        if (primEdge) inp.togglePrimaryLatched = !inp.togglePrimaryLatched;
        inp.action1 = (primEdge && inp.togglePrimaryLatched) || m1;
        inp.action1hold = inp.togglePrimaryLatched || m1Hold;
      } else {
        inp.togglePrimaryLatched = false;
        inp.action1 = primEdge || m1;
        inp.action1hold = !!raw.primary || m1Hold;
      }
      inp.mouseAction1 = m1;
      pv.primary = !!raw.primary;

      // Secondary action (supports optional Hold-to-Toggle for Swordsman Sprint)
      const secEdge = !!raw.secondary && !pv.secondary;
      if (prof.toggleSecondary) {
        if (secEdge) inp.toggleSecondaryLatched = !inp.toggleSecondaryLatched;
        inp.action2 = (secEdge && inp.toggleSecondaryLatched) || m2;
        inp.action2hold = inp.toggleSecondaryLatched || m2Hold;
      } else {
        inp.toggleSecondaryLatched = false;
        inp.action2 = secEdge || m2;
        inp.action2hold = !!raw.secondary || m2Hold;
      }
      pv.secondary = !!raw.secondary;

      // Interact / Use / Yoink King
      const useNow = !!raw.use;
      inp.use = useNow && !pv.use;
      pv.use = useNow;

      // Claim 1–4 rising edges
      for (let i = 1; i <= UNITS_PER_CASTLE; i++) {
        const key = "claim" + i;
        const active = !!raw[key];
        if (active && !pv[key]) inp.claimRequests.push(i - 1);
        pv[key] = active;
      }

      // Cycle free units in own castle only
      const cp = !!raw.cyclePrev;
      if (cp && !pv.cyclePrev) inp.cycleDir = -1;
      pv.cyclePrev = cp;
      const cn = !!raw.cycleNext;
      if (cn && !pv.cycleNext) inp.cycleDir = 1;
      pv.cycleNext = cn;
    }

    clearFrameInputs() {
      for (const p of this.players) {
        p.input.clearEdges();
      }
    }
  }

  YTK.multiplayer = {
    MAX_PLAYERS,
    MAX_SPECTATORS,
    UNITS_PER_CASTLE,
    ACTION_LIST,
    COOP_COLORS,
    VERSUS_COLORS,
    VERSUS_TEAM_COLORS,
    SPECTATOR_COLOR,
    NULL_INPUT,
    PlayerInputState,
    MultiplayerManager,
    formatBinding,
    formatSourceLabel,
  };
})();
