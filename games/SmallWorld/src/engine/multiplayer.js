// Small World Multiplayer Core (Phase 1: Player Slots, Claim Referee, Split Input & Gamepads)
// Designed so Phase 2 (PeerJS Online 2P) and Phase 3 (up to 8P + Spectators) reuse the exact same
// PlayerSlot / claim / PlayerInputState system with network inputs instead of local devices.
(function () {
  const MAX_PLAYERS = 8;
  const MAX_CLAIMABLE_SLOTS = 6; // Keys 1–6 map to hero slotIndex 0..5
  const CONTROLS_STORAGE_KEY = 'sw_mp_controls_v1';

  // High-contrast colors assigned by player join order (up to 8 players)
  const PLAYER_COLORS = [
    '#38bdf8', // P1: Sky Blue
    '#fb7185', // P2: Coral Rose
    '#4ade80', // P3: Mint Green
    '#fbbf24', // P4: Amber Gold
    '#c084fc', // P5: Violet
    '#2dd4bf', // P6: Teal
    '#fb923c', // P7: Tangerine
    '#f472b6'  // P8: Pink
  ];

  // Action metadata for the remapping settings UI
  const ACTION_LIST = [
    { key: 'up', label: 'Up / Jump / Climb' },
    { key: 'left', label: 'Move Left' },
    { key: 'down', label: 'Down / Duck / Drop' },
    { key: 'right', label: 'Move Right' },
    { key: 'jump', label: 'Jump (Alt Button)' },
    { key: 'primary', label: 'Primary Action (Z)' },
    { key: 'secondary', label: 'Secondary / Dash (X)' },
    { key: 'cyclePrev', label: 'Cycle Free Hero (Prev)' },
    { key: 'cycleNext', label: 'Cycle Free Hero (Next)' },
    { key: 'claim1', label: 'Claim Hero 1' },
    { key: 'claim2', label: 'Claim Hero 2' },
    { key: 'claim3', label: 'Claim Hero 3' },
    { key: 'claim4', label: 'Claim Hero 4' },
    { key: 'claim5', label: 'Claim Hero 5' },
    { key: 'claim6', label: 'Claim Hero 6' }
  ];

  // Default remappable profiles.
  // Keyboard warning: ShiftLeft/ShiftRight are modifier keys, so holding them with movement + attack
  // rarely triggers matrix blocking on cheap/laptop keyboards. Toggle options further cut held keys.
  function createDefaultControlProfiles() {
    return {
      keyboard_left: {
        label: 'Keyboard Left (WASD)',
        toggleSecondary: false,
        togglePrimaryHold: false,
        bindings: {
          up: 'KeyW',
          left: 'KeyA',
          down: 'KeyS',
          right: 'KeyD',
          jump: '',
          primary: 'KeyE',        // Conflict-free with Shift+F/R/C/U shortcuts
          secondary: 'ShiftLeft', // Modifier key avoids keyboard blocking on Dash/Slam
          cyclePrev: 'KeyQ',
          cycleNext: 'Tab',
          claim1: 'Digit1',
          claim2: 'Digit2',
          claim3: 'Digit3',
          claim4: 'Digit4',
          claim5: 'Digit5',
          claim6: 'Digit6'
        }
      },
      keyboard_right: {
        label: 'Keyboard Right (Arrows)',
        toggleSecondary: false,
        togglePrimaryHold: false,
        bindings: {
          up: 'ArrowUp',
          left: 'ArrowLeft',
          down: 'ArrowDown',
          right: 'ArrowRight',
          jump: '',
          primary: 'Slash',        // Works on laptops without a numpad
          secondary: 'ShiftRight', // Modifier key avoids keyboard blocking on Dash/Slam
          cyclePrev: 'BracketLeft',
          cycleNext: 'BracketRight',
          claim1: 'Numpad1',
          claim2: 'Numpad2',
          claim3: 'Numpad3',
          claim4: 'Numpad4',
          claim5: 'Numpad5',
          claim6: 'Numpad6'
        }
      },
      gamepad: {
        label: 'Gamepad (PS4 / Xbox)',
        toggleSecondary: false,
        togglePrimaryHold: false,
        bindings: {
          // Left stick axes always drive movement alongside D-pad buttons 12–15
          up: 'btn:12',       // D-pad Up
          left: 'btn:14',     // D-pad Left
          down: 'btn:13',     // D-pad Down
          right: 'btn:15',    // D-pad Right
          jump: 'btn:0',      // Cross (PS4) / A (Xbox)
          primary: 'btn:2',   // Square (PS4) / X (Xbox)
          secondary: 'btn:1', // Circle (PS4) / B (Xbox); Triangle/Y (btn:3) also acts as alt
          cyclePrev: 'btn:4', // L1 / LB — cycles FREE characters only
          cycleNext: 'btn:5', // R1 / RB — cycles FREE characters only
          claim1: '',
          claim2: '',
          claim3: '',
          claim4: '',
          claim5: '',
          claim6: ''
        }
      }
    };
  }

  function cloneProfiles(src) {
    const out = {};
    for (const [id, prof] of Object.entries(src)) {
      out[id] = {
        label: prof.label,
        toggleSecondary: !!prof.toggleSecondary,
        togglePrimaryHold: !!prof.togglePrimaryHold,
        bindings: { ...prof.bindings }
      };
    }
    return out;
  }

  function formatBinding(token) {
    if (!token) return 'Unbound';
    if (token.startsWith('btn:')) {
      const idx = parseInt(token.slice(4), 10);
      const names = {
        0: 'Cross / A',
        1: 'Circle / B',
        2: 'Square / X',
        3: 'Triangle / Y',
        4: 'L1 / LB',
        5: 'R1 / RB',
        6: 'L2 / LT',
        7: 'R2 / RT',
        8: 'Share / View',
        9: 'Options / Menu',
        10: 'L3',
        11: 'R3',
        12: 'D-Pad Up',
        13: 'D-Pad Down',
        14: 'D-Pad Left',
        15: 'D-Pad Right'
      };
      return names[idx] || `Button ${idx}`;
    }
    const keyMap = {
      ArrowUp: 'Up',
      ArrowDown: 'Down',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      ShiftLeft: 'L-Shift',
      ShiftRight: 'R-Shift',
      ControlLeft: 'L-Ctrl',
      ControlRight: 'R-Ctrl',
      AltLeft: 'L-Alt',
      AltRight: 'R-Alt',
      Space: 'Space',
      Slash: '/',
      Backslash: '\\',
      Period: '.',
      Comma: ',',
      Semicolon: ';',
      Quote: "'",
      BracketLeft: '[',
      BracketRight: ']',
      Minus: '-',
      Equal: '=',
      Backquote: '`',
      Tab: 'Tab',
      Enter: 'Enter'
    };
    if (keyMap[token]) return keyMap[token];
    if (token.startsWith('Key')) return token.slice(3);
    if (token.startsWith('Digit')) return token.slice(5);
    if (token.startsWith('Numpad')) return 'Num ' + token.slice(6);
    return token;
  }

  function formatSourceLabel(inputSource, deviceId, gamepads) {
    if (inputSource === 'keyboard_left') return 'Keyboard Left (WASD)';
    if (inputSource === 'keyboard_right') return 'Keyboard Right (Arrows)';
    if (inputSource === 'gamepad') {
      const pad = gamepads && deviceId != null ? gamepads[deviceId] : null;
      const shortName = pad && pad.id
        ? (pad.id.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 22) || 'Controller')
        : 'Controller';
      return `Pad #${(deviceId ?? 0) + 1} (${shortName})`;
    }
    if (inputSource === 'network') return 'Online';
    return 'Single Player';
  }

  // Normalized per-player input state exposing the exact isDown(code) / isPressed(code) API
  // expected by all hero classes in src/entities/heroes.js.
  class PlayerInputState {
    constructor() {
      this.down = new Set();
      this.pressed = new Set();
      this.prevRaw = {};
      this.hasMouse = false;
      this.mouseZDown = false;
      this.mouseXDown = false;
      this.mouseWorld = null;
      this.hoverPos = null;
      // Optional toggle latches (used when player enables Hold-to-Toggle in Settings)
      this.togglePrimaryLatched = false;
      this.toggleSecondaryLatched = false;
      // Edge actions consumed by the multiplayer manager each simulation step
      this.claimRequests = [];
      this.cycleDir = 0;
    }

    // Apply a boolean virtual key state with automatic rising-edge detection.
    setVirtual(code, active) {
      const was = !!this.prevRaw[code];
      if (active && !was) this.pressed.add(code);
      if (active) this.down.add(code);
      else this.down.delete(code);
      this.prevRaw[code] = !!active;
    }

    // Pulse a key for this step (used by mouse clicks & claim actions).
    pressOnce(code) {
      this.pressed.add(code);
      this.down.add(code);
    }

    isDown(code) { return this.down.has(code); }
    isPressed(code) { return this.pressed.has(code); }

    resetToggles() {
      this.togglePrimaryLatched = false;
      this.toggleSecondaryLatched = false;
    }

    clearFrame() {
      this.pressed.clear();
      this.claimRequests.length = 0;
      this.cycleDir = 0;
    }

    clearAll() {
      this.down.clear();
      this.pressed.clear();
      this.prevRaw = {};
      this.mouseZDown = false;
      this.mouseXDown = false;
      this.togglePrimaryLatched = false;
      this.toggleSecondaryLatched = false;
      this.claimRequests.length = 0;
      this.cycleDir = 0;
    }
  }

  // Empty read-only input adapter passed to unclaimed heroes so they never throw or react to input
  // while still running physics, gravity, animations, and taking enemy damage normally.
  const NULL_INPUT = {
    hasMouse: false,
    mouseZDown: false,
    mouseXDown: false,
    mouseWorld: null,
    hoverPos: null,
    isDown() { return false; },
    isPressed() { return false; }
  };

  class MultiplayerManager {
    constructor(game) {
      this.game = game;
      this.mode = 'single'; // 'single' | 'local' | 'online' (online wired in Phase 2)
      this.isHost = true;   // Local & host always referee claims
      this.players = [];    // Ordered array of PlayerSlot objects (max 8)
      this.rawKeysDown = new Set(); // Physical KeyboardEvent.code set for split-keyboard polling
      this.gpButtonsPrev = new Map(); // padIndex -> boolean[] for setup-screen edge detection
      this.connectedPadIndices = new Set();
      this.mouseOwnerId = 'p1'; // Single mouse cursor belongs to at most one player ('p1' | 'p2' | null)
      this.localHeroCount = 6;  // Number of heroes spawned in Local 2P (default 6 so both players can test switching right away)
      this.setupOpen = false;
      this.nextPlayerNum = 1;
      this.statusToast = null;  // { text, color, timer }

      // Hook for Phase 2 networking to broadcast claim results without rewriting claim logic
      this.onClaimResult = null;
      // UI callback when slots/devices change (used by Local Setup & HUD)
      this.onSlotsChange = null;
      // Callback when a physical key/gamepad button is captured during remapping
      this.remapCapture = null; // { mode: 'keyboard' | 'gamepad', onCapture(token) }

      this.controlProfiles = this.loadControlProfiles();

      // Pre-track currently connected gamepads if browser already exposes them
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
          if (typeof saved[profId].toggleSecondary === 'boolean') {
            defaults[profId].toggleSecondary = saved[profId].toggleSecondary;
          }
          if (typeof saved[profId].togglePrimaryHold === 'boolean') {
            defaults[profId].togglePrimaryHold = saved[profId].togglePrimaryHold;
          }
          if (saved[profId].bindings && typeof saved[profId].bindings === 'object') {
            for (const act of ACTION_LIST) {
              if (typeof saved[profId].bindings[act.key] === 'string') {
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
      // Avoid conflicting duplicates within the same input profile
      if (token) {
        for (const [otherKey, otherToken] of Object.entries(prof.bindings)) {
          if (otherKey !== actionKey && otherToken === token) {
            prof.bindings[otherKey] = '';
          }
        }
      }
      prof.bindings[actionKey] = token || '';
      this.saveControlProfiles();
    }

    isBoundKey(code) {
      if (!this.isMultiplayer()) return false;
      for (const p of this.players) {
        if (p.inputSource === 'keyboard_left' || p.inputSource === 'keyboard_right') {
          const prof = this.controlProfiles[p.inputSource];
          if (!prof) continue;
          if (Object.values(prof.bindings).includes(code)) return true;
        }
      }
      return false;
    }

    // ---------- Toast Notifications ----------

    showToast(text, color = '#ffe066', frames = 120) {
      this.statusToast = { text, color, timer: frames };
    }

    tickToast() {
      if (this.statusToast && this.statusToast.timer > 0) {
        this.statusToast.timer -= 1;
        if (this.statusToast.timer <= 0) this.statusToast = null;
      }
    }

    // ---------- Player Slot Management ----------

    isMultiplayer() {
      return this.mode === 'local' || this.mode === 'online';
    }

    getPlayer(playerId) {
      return this.players.find((p) => p.id === playerId) || null;
    }

    getPlayerByHero(hero) {
      if (!hero || hero.ownerId == null) return null;
      return this.getPlayer(hero.ownerId);
    }

    getMousePlayer() {
      if (this.mode === 'single') return this.getPlayer('p1');
      if (this.mode === 'online') {
        const net = this.game && this.game.net;
        if (net && net.isGuest()) return this.getPlayer(net.myPlayerId);
        return this.getPlayer('p1');
      }
      if (!this.mouseOwnerId) return null;
      const p = this.getPlayer(this.mouseOwnerId);
      return p && p.connected ? p : null;
    }

    setMouseOwner(playerId) {
      this.mouseOwnerId = playerId || null;
      for (const p of this.players) {
        p.hasMouse = (p.id === this.mouseOwnerId);
        if (!p.hasMouse) {
          p.input.hasMouse = false;
          p.input.mouseZDown = false;
          p.input.mouseXDown = false;
        } else {
          p.input.hasMouse = true;
        }
      }
      this.emitSlotsChange();
    }

    // Ensure Single Player always has one clean default slot mirroring game.selected
    initSinglePlayer() {
      this.mode = 'single';
      this.isHost = true;
      this.setupOpen = false;
      this.nextPlayerNum = 2;
      this.players = [{
        id: 'p1',
        name: 'Player 1',
        color: PLAYER_COLORS[0],
        inputSource: 'single',
        deviceId: null,
        claimedSlotIndex: null,
        isLocal: true,
        isHost: true,
        hasMouse: true,
        connected: true,
        latencyMs: 0,
        input: new PlayerInputState()
      }];
      this.syncSinglePlayerOwner();
      this.emitSlotsChange();
    }

    // Keep hero.ownerId aligned with game.selected during Single Player
    syncSinglePlayerOwner() {
      if (this.mode !== 'single') return;
      const p1 = this.players[0];
      if (!p1) return;
      for (const h of this.game.heroes) {
        h.ownerId = (h.slotIndex === this.game.selected) ? p1.id : null;
      }
      p1.claimedSlotIndex = this.game.selected >= 0 ? this.game.selected : null;
    }

    // Prepare Local 2P slots with WASD pre-assigned to P1 and Arrows to P2
    prepareLocalLobby() {
      this.players = [
        {
          id: 'p1',
          name: 'Player 1',
          color: PLAYER_COLORS[0],
          inputSource: 'keyboard_left',
          deviceId: null,
          claimedSlotIndex: null,
          isLocal: true,
          isHost: true,
          hasMouse: false,
          connected: true,
          latencyMs: 0,
          input: new PlayerInputState()
        },
        {
          id: 'p2',
          name: 'Player 2',
          color: PLAYER_COLORS[1],
          inputSource: 'keyboard_right',
          deviceId: null,
          claimedSlotIndex: null,
          isLocal: true,
          isHost: false,
          hasMouse: false,
          connected: true,
          latencyMs: 0,
          input: new PlayerInputState()
        }
      ];
      this.setMouseOwner(this.mouseOwnerId || 'p1');
      this.emitSlotsChange();
    }

    // Return list of all currently available local input devices (both keyboard sides + connected gamepads)
    getDetectedLocalDevices() {
      const devices = [
        { inputSource: 'keyboard_left', deviceId: null },
        { inputSource: 'keyboard_right', deviceId: null }
      ];
      if (navigator.getGamepads) {
        const pads = navigator.getGamepads() || [];
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i].connected) {
            devices.push({ inputSource: 'gamepad', deviceId: pads[i].index });
          }
        }
      }
      return devices;
    }

    // Cycle a Local 2P slot to the next detected device
    cycleLocalDevice(slotId) {
      const target = this.getPlayer(slotId);
      if (!target) return;
      const devices = this.getDetectedLocalDevices();
      if (devices.length === 0) return;
      const curIdx = devices.findIndex((d) => d.inputSource === target.inputSource && d.deviceId === target.deviceId);
      const next = devices[(curIdx + 1) % devices.length];
      target.inputSource = next.inputSource;
      target.deviceId = next.deviceId;
      target.connected = true;
      target.input.clearAll();
      this.emitSlotsChange();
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

    // Assign a local device to a specific slot (or first open slot) during Local Setup
    assignLocalDevice(slotId, inputSource, deviceId = null) {
      const target = slotId
        ? this.getPlayer(slotId)
        : this.players.find((p) => !p.inputSource);
      if (!target) return false;

      // Prevent the same physical device from claiming two slots simultaneously
      const duplicate = this.players.find(
        (p) => p.id !== target.id && p.inputSource === inputSource && p.deviceId === deviceId
      );
      if (duplicate) return false;

      target.inputSource = inputSource;
      target.deviceId = deviceId;
      target.connected = true;
      target.input.clearAll();
      target.hasMouse = (target.id === this.mouseOwnerId);
      target.input.hasMouse = target.hasMouse;
      this.emitSlotsChange();
      return true;
    }

    clearLocalSlot(slotId) {
      const target = this.getPlayer(slotId);
      if (!target) return;
      if (target.claimedSlotIndex !== null) {
        this.relinquish(target.id, 'left_slot');
      }
      target.inputSource = null;
      target.deviceId = null;
      target.connected = false;
      target.input.clearAll();
      this.emitSlotsChange();
    }

    // Begin Local 2P gameplay using the assigned slots from Local Setup
    startLocalGame() {
      const joined = this.players.filter((p) => p.inputSource && p.connected);
      if (joined.length === 0) return false;
      // Keep only joined players (and preserve p1/p2 ids and names)
      this.mode = 'local';
      this.isHost = true;
      this.setupOpen = false;
      this.players = joined;
      // Ensure mouse owner points to a joined player (or null if user picked None)
      if (this.mouseOwnerId && !this.players.some((p) => p.id === this.mouseOwnerId)) {
        this.mouseOwnerId = this.players[0].id;
      }
      this.setMouseOwner(this.mouseOwnerId);
      for (const p of this.players) {
        p.claimedSlotIndex = null;
        p.input.clearAll();
        p.input.hasMouse = p.hasMouse;
      }
      this.emitSlotsChange();
      return true;
    }

    // Reset ownership references on room entry and optionally auto-claim first free hero per player
    onRoomEntered(autoAssignFree = true) {
      for (const h of this.game.heroes) {
        h.ownerId = null;
      }
      if (this.mode === 'single') {
        this.syncSinglePlayerOwner();
        return;
      }
      if (autoAssignFree) {
        // Assign each connected player their previous character if still available, else first free hero
        const previousClaims = new Map();
        for (const p of this.players) {
          previousClaims.set(p.id, p.claimedSlotIndex);
          p.claimedSlotIndex = null;
          p.input.resetToggles();
        }
        for (const p of this.players) {
          if (!p.connected) continue;
          const prev = previousClaims.get(p.id);
          if (prev !== null && this.requestClaim(p.id, prev, { silent: true }).ok) continue;
          const firstFree = this.getFreeHeroes()[0];
          if (firstFree) {
            this.requestClaim(p.id, firstFree.slotIndex, { silent: true });
          }
        }
      } else {
        for (const p of this.players) {
          p.claimedSlotIndex = null;
          p.input.resetToggles();
        }
      }
      this.emitSlotsChange();
    }

    // ---------- Host-Authoritative Character Claim Referee ----------
    // INVARIANT: Never allow two players to own the same hero, even for one frame.
    // All claims flow through requestClaim(), which atomically validates availability,
    // frees the player's previous hero (if any), and assigns the new hero in one step.

    getFreeHeroes() {
      const maxSlots = this.mode === 'single' ? this.game.heroes.length : Math.min(this.game.characters, MAX_CLAIMABLE_SLOTS);
      return this.game.heroes
        .filter((h) => !h.dead && h.slotIndex < maxSlots && h.ownerId === null)
        .sort((a, b) => a.slotIndex - b.slotIndex);
    }

    requestClaim(playerId, slotIndex, opts = {}) {
      const player = this.getPlayer(playerId);
      if (!player || !player.connected) {
        return { ok: false, reason: 'invalid_player', playerId, slotIndex };
      }

      const maxSlots = this.mode === 'single'
        ? Math.min(this.game.characters, window.SW_HERO_ROSTER.length)
        : Math.min(this.game.characters, MAX_CLAIMABLE_SLOTS);

      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= maxSlots) {
        return { ok: false, reason: 'out_of_range', playerId, slotIndex };
      }

      const target = this.game.heroes.find((h) => h.slotIndex === slotIndex);
      if (!target || target.dead) {
        return { ok: false, reason: 'unavailable', playerId, slotIndex };
      }

      // Already owned by this exact player -> idempotent no-op
      if (target.ownerId === playerId) {
        return { ok: true, changed: false, playerId, slotIndex, prevSlotIndex: slotIndex };
      }

      // First to claim gets dibs: reject immediately if someone else already owns this character
      if (target.ownerId !== null) {
        return { ok: false, reason: 'owned', ownerId: target.ownerId, playerId, slotIndex };
      }

      // Atomic switch: free previous hero in the SAME synchronous step before assigning the new one
      const prevSlotIndex = player.claimedSlotIndex;
      if (prevSlotIndex !== null) {
        const prevHero = this.game.heroes.find((h) => h.slotIndex === prevSlotIndex);
        if (prevHero && prevHero.ownerId === playerId) {
          prevHero.ownerId = null;
        }
      }

      target.ownerId = playerId;
      player.claimedSlotIndex = slotIndex;
      player.input.resetToggles();

      if (this.mode === 'single') {
        this.game.selected = slotIndex;
        this.game.pselected = slotIndex;
        this.game.charPointerTimer = 0;
      }

      if (!opts.silent) {
        this.playSelectVoice(slotIndex);
      }

      const result = {
        ok: true,
        changed: true,
        playerId,
        slotIndex,
        prevSlotIndex: prevSlotIndex !== null ? prevSlotIndex : null
      };

      if (this.onClaimResult) this.onClaimResult(result);
      this.emitSlotsChange();
      return result;
    }

    // Relinquish a player's current character (disconnect, leave slot, gamepad unplugged).
    // The character remains right where it is in the world — unclaimed, active, and vulnerable.
    relinquish(playerId, reason = 'relinquish') {
      const player = this.getPlayer(playerId);
      if (!player) return null;
      const prevSlotIndex = player.claimedSlotIndex;
      if (prevSlotIndex === null) return null;

      const prevHero = this.game.heroes.find((h) => h.slotIndex === prevSlotIndex);
      if (prevHero && prevHero.ownerId === playerId) {
        prevHero.ownerId = null;
      }
      player.claimedSlotIndex = null;
      player.input.resetToggles();

      const result = {
        ok: true,
        changed: true,
        playerId,
        slotIndex: null,
        prevSlotIndex,
        reason
      };
      if (this.onClaimResult) this.onClaimResult(result);
      this.emitSlotsChange();
      return result;
    }

    // Cycle strictly through FREE (unclaimed, living) characters — never steals from another player.
    cycleFreeHero(playerId, dir = 1) {
      const player = this.getPlayer(playerId);
      if (!player || !player.connected) return null;
      const free = this.getFreeHeroes();
      if (free.length === 0) return null;

      const cur = player.claimedSlotIndex;
      let target = null;
      if (cur === null) {
        target = dir >= 0 ? free[0] : free[free.length - 1];
      } else if (dir >= 0) {
        target = free.find((h) => h.slotIndex > cur) || free[0];
      } else {
        for (let i = free.length - 1; i >= 0; i--) {
          if (free[i].slotIndex < cur) {
            target = free[i];
            break;
          }
        }
        if (!target) target = free[free.length - 1];
      }

      if (target) return this.requestClaim(playerId, target.slotIndex);
      return null;
    }

    playSelectVoice(slotIdx) {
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
      const hero = window.SW_HERO_ROSTER && window.SW_HERO_ROSTER[slotIdx];
      if (hero && selVoices[hero.key]) window.SWAudio.choose(selVoices[hero.key]);
    }

    // ---------- Input Routing for Heroes ----------

    getHeroInput(hero) {
      if (!hero || hero.dead) return null;
      if (this.mode === 'single') {
        return this.game.selected === hero.slotIndex ? this.game.input : null;
      }
      if (hero.ownerId == null) return null;
      const p = this.getPlayer(hero.ownerId);
      if (!p || !p.connected || p.claimedSlotIndex !== hero.slotIndex) return null;
      return p.input;
    }

    isHeroControlled(hero) {
      return !!this.getHeroInput(hero);
    }

    getClaimedHeroes() {
      const out = [];
      for (const p of this.players) {
        if (!p.connected || p.claimedSlotIndex === null) continue;
        const h = this.game.heroes.find((x) => x.slotIndex === p.claimedSlotIndex);
        if (h) out.push({ player: p, hero: h });
      }
      return out;
    }

    // ---------- Physical Keyboard & Gamepad Capture ----------

    onKeyDown(e) {
      const code = e.code;
      // Ignore browser reload/devtools shortcuts
      if (e.ctrlKey && !e.shiftKey && code !== 'KeyK') return;

      // Capture mode for Controls Remapping UI
      if (this.remapCapture && this.remapCapture.mode === 'keyboard') {
        e.preventDefault();
        if (code === 'Escape') {
          const done = this.remapCapture.onCancel;
          this.remapCapture = null;
          if (done) done();
        } else {
          const cb = this.remapCapture.onCapture;
          this.remapCapture = null;
          if (cb) cb(code);
        }
        return;
      }

      if (!this.rawKeysDown.has(code)) {
        this.rawKeysDown.add(code);
        // During Local Setup screen, pressing any bound key joins that keyboard side!
        if (this.setupOpen) {
          if (this.matchesKeyboardProfile('keyboard_left', code)) {
            e.preventDefault();
            this.assignLocalDevice(null, 'keyboard_left', null);
          } else if (this.matchesKeyboardProfile('keyboard_right', code)) {
            e.preventDefault();
            this.assignLocalDevice(null, 'keyboard_right', null);
          }
          return;
        }
      }

      if (this.isMultiplayer() && this.isBoundKey(code)) {
        e.preventDefault();
      }
    }

    onKeyUp(e) {
      this.rawKeysDown.delete(e.code);
    }

    clearRawInputs() {
      this.rawKeysDown.clear();
      for (const p of this.players) {
        p.input.clearAll();
      }
    }

    clearFrameInputs() {
      for (const p of this.players) {
        p.input.clearFrame();
      }
    }

    matchesKeyboardProfile(profileId, code) {
      const prof = this.controlProfiles[profileId];
      if (!prof) return false;
      return Object.values(prof.bindings).includes(code);
    }

    // Handle gamepad connection/disconnection events (also backed by polling scan for browser quirks)
    onGamepadConnected(gp) {
      if (!gp) return;
      this.connectedPadIndices.add(gp.index);
      // If a player previously lost this exact gamepad, re-attach it so they can immediately reclaim
      const returning = this.players.find((p) => p.inputSource === 'gamepad' && p.deviceId === gp.index && !p.connected);
      if (returning) {
        returning.connected = true;
        returning.input.clearAll();
        this.showToast(`${returning.name} controller reconnected! Press L1/R1 or 1–6 to claim`, returning.color, 150);
      }
      this.emitSlotsChange();
    }

    onGamepadDisconnected(gp) {
      if (!gp) return;
      this.connectedPadIndices.delete(gp.index);
      this.gpButtonsPrev.delete(gp.index);
      this.handlePadLost(gp.index);
    }

    handlePadLost(padIndex) {
      for (const p of this.players) {
        if (p.inputSource === 'gamepad' && p.deviceId === padIndex && p.connected) {
          p.connected = false;
          p.input.clearAll();
          const rel = this.relinquish(p.id, 'gamepad_disconnected');
          const msg = rel
            ? `${p.name} controller disconnected — hero is now free!`
            : `${p.name} controller disconnected`;
          this.showToast(msg, p.color, 165);
          this.emitSlotsChange();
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
      if (!gp || !token || !token.startsWith('btn:')) return false;
      const idx = parseInt(token.slice(4), 10);
      const btn = gp.buttons && gp.buttons[idx];
      if (!btn) return false;
      return !!(btn.pressed || btn.value > 0.5);
    }

    // Called once per 30fps logic tick in game.js when in Local Setup, Remapping, or Local 2P play
    pollDevices(onMenu) {
      const pads = this.scanGamepadsForEvents(true);

      // 1. Remap button capture for Gamepad tab
      if (this.remapCapture && this.remapCapture.mode === 'gamepad') {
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

      // 2. Local Setup "Press any button to join" polling for all connected gamepads
      if (this.setupOpen) {
        for (let i = 0; i < pads.length; i++) {
          const gp = pads[i];
          if (!gp || !gp.connected) continue;
          const prev = this.gpButtonsPrev.get(gp.index) || [];
          const nowBtns = gp.buttons.map((b) => !!(b && (b.pressed || b.value > 0.5)));
          const pressedAny = nowBtns.some((v, bi) => v && !prev[bi]);
          this.gpButtonsPrev.set(gp.index, nowBtns);
          if (pressedAny) {
            this.assignLocalDevice(null, 'gamepad', gp.index);
          }
        }
        return;
      }

      if (this.mode !== 'local' && this.mode !== 'online') return;

      // 3. Poll each joined local player's assigned input device into their normalized PlayerInputState
      for (const p of this.players) {
        if (!p.connected || !p.isLocal) continue;
        if (this.mode === 'online') {
          // Online mode isn't device-limited: allow full SP-style controls (WASD + Arrows + Z/X + J/K + 1–6)
          const down = (tok) => this.rawKeysDown.has(tok);
          const prof = this.controlProfiles.keyboard_left;
          this.applyActionStates(p, prof, {
            up: down('ArrowUp') || down('KeyW'),
            down: down('ArrowDown') || down('KeyS'),
            left: down('ArrowLeft') || down('KeyA'),
            right: down('ArrowRight') || down('KeyD'),
            jump: false,
            primary: down('KeyZ') || down('KeyJ'),
            secondary: down('KeyX') || down('KeyK'),
            cyclePrev: down('KeyQ'),
            cycleNext: down('KeyE') || down('Tab'),
            claim1: down('Digit1') || down('Numpad1'),
            claim2: down('Digit2') || down('Numpad2'),
            claim3: down('Digit3') || down('Numpad3'),
            claim4: down('Digit4') || down('Numpad4'),
            claim5: down('Digit5') || down('Numpad5'),
            claim6: down('Digit6') || down('Numpad6')
          });
          // Also allow gamepad on the same device if connected
          if (pads && pads[0] && pads[0].connected) {
            this.pollGamepadIntoPlayer(p, pads[0], onMenu);
          }
          continue;
        }
        if (p.inputSource === 'keyboard_left' || p.inputSource === 'keyboard_right') {
          this.pollKeyboardIntoPlayer(p);
        } else if (p.inputSource === 'gamepad') {
          const gp = Array.from(pads).find((x) => x && x.connected && x.index === p.deviceId);
          if (gp) {
            this.pollGamepadIntoPlayer(p, gp, onMenu);
          }
        }
      }

      // 4. Process claim & free-character cycle requests atomically through the host referee
      if (this.isHost && this.game.currentRoomName !== 'MMRoom') {
        for (const p of this.players) {
          if (!p.connected || !p.isLocal) continue;
          for (const slotIdx of p.input.claimRequests) {
            this.requestClaim(p.id, slotIdx);
          }
          if (p.input.cycleDir !== 0) {
            this.cycleFreeHero(p.id, p.input.cycleDir);
          }
        }
      }
    }

    applyActionStates(player, prof, raw) {
      const inp = player.input;
      // Combine Up with optional dedicated Jump button (ArrowUp handles jump + climb up in heroes.js)
      const upActive = !!(raw.up || raw.jump);
      inp.setVirtual('ArrowLeft', !!raw.left);
      inp.setVirtual('ArrowRight', !!raw.right);
      inp.setVirtual('ArrowUp', upActive);
      inp.setVirtual('ArrowDown', !!raw.down);

      // Primary (Z): optional Hold-to-Toggle mode (helpful for Archer bow charge on laptop keyboards)
      inp.primarySource = raw.primary ? 'keyboard' : (inp.mouseZDown ? 'mouse' : 'keyboard');
      if (prof.togglePrimaryHold) {
        const wasPrim = !!inp.prevRaw._rawPrimEdge;
        if (raw.primary && !wasPrim) {
          inp.togglePrimaryLatched = !inp.togglePrimaryLatched;
          if (inp.togglePrimaryLatched) inp.pressed.add('KeyZ');
        }
        inp.prevRaw._rawPrimEdge = !!raw.primary;
        if (inp.togglePrimaryLatched || inp.mouseZDown) inp.down.add('KeyZ');
        else inp.down.delete('KeyZ');
      } else {
        inp.togglePrimaryLatched = false;
        inp.setVirtual('KeyZ', !!(raw.primary || inp.mouseZDown));
      }

      // Secondary (X): optional Hold-to-Toggle mode (great for Swordsman Dash / Ogre Ground Slam)
      if (prof.toggleSecondary) {
        const wasSec = !!inp.prevRaw._rawSecEdge;
        if (raw.secondary && !wasSec) {
          inp.toggleSecondaryLatched = !inp.toggleSecondaryLatched;
          if (inp.toggleSecondaryLatched) inp.pressed.add('KeyX');
        }
        inp.prevRaw._rawSecEdge = !!raw.secondary;
        if (inp.toggleSecondaryLatched || inp.mouseXDown) inp.down.add('KeyX');
        else inp.down.delete('KeyX');
      } else {
        inp.toggleSecondaryLatched = false;
        inp.setVirtual('KeyX', !!(raw.secondary || inp.mouseXDown));
      }

      // Rising-edge detection for Claim 1–6 and Cycle Free Prev/Next
      for (let i = 1; i <= MAX_CLAIMABLE_SLOTS; i++) {
        const key = 'claim' + i;
        const active = !!raw[key];
        const prevKey = '_claim' + i;
        if (active && !inp.prevRaw[prevKey]) {
          inp.claimRequests.push(i - 1);
        }
        inp.prevRaw[prevKey] = active;
      }

      const cp = !!raw.cyclePrev;
      if (cp && !inp.prevRaw._cyclePrev) inp.cycleDir = -1;
      inp.prevRaw._cyclePrev = cp;

      const cn = !!raw.cycleNext;
      if (cn && !inp.prevRaw._cycleNext) inp.cycleDir = 1;
      inp.prevRaw._cycleNext = cn;
    }

    pollKeyboardIntoPlayer(player) {
      const prof = this.controlProfiles[player.inputSource];
      if (!prof) return;
      const b = prof.bindings;
      const down = (tok) => !!(tok && this.rawKeysDown.has(tok));
      this.applyActionStates(player, prof, {
        up: down(b.up),
        down: down(b.down),
        left: down(b.left),
        right: down(b.right),
        jump: down(b.jump),
        primary: down(b.primary),
        secondary: down(b.secondary),
        cyclePrev: down(b.cyclePrev),
        cycleNext: down(b.cycleNext),
        claim1: down(b.claim1),
        claim2: down(b.claim2),
        claim3: down(b.claim3),
        claim4: down(b.claim4),
        claim5: down(b.claim5),
        claim6: down(b.claim6)
      });
    }

    pollGamepadIntoPlayer(player, gp, onMenu) {
      const prof = this.controlProfiles.gamepad;
      const b = prof.bindings;
      const ax = gp.axes[0] || 0;
      const ay = gp.axes[1] || 0;
      const btn = (tok) => this.isPadButtonDown(gp, tok);

      // Left stick AND D-pad always work together for fluid diagonal movement on PS4/Xbox pads
      const raw = {
        left: ax < -0.35 || btn(b.left),
        right: ax > 0.35 || btn(b.right),
        up: ay < -0.5 || btn(b.up),
        down: ay > 0.5 || btn(b.down),
        jump: btn(b.jump),
        primary: btn(b.primary),
        // Preserve Triangle/Y (btn:3) as secondary alt if user hasn't rebound it elsewhere
        secondary: btn(b.secondary) || (!Object.values(b).includes('btn:3') && this.isPadButtonDown(gp, 'btn:3')),
        cyclePrev: btn(b.cyclePrev),
        cycleNext: btn(b.cycleNext),
        claim1: btn(b.claim1),
        claim2: btn(b.claim2),
        claim3: btn(b.claim3),
        claim4: btn(b.claim4),
        claim5: btn(b.claim5),
        claim6: btn(b.claim6)
      };

      this.applyActionStates(player, prof, raw);

      // Start / Options (btn:9) opens pause menu
      const startNow = this.isPadButtonDown(gp, 'btn:9');
      const startPrev = !!player.input.prevRaw._start;
      if (startNow && !startPrev && onMenu) onMenu();
      player.input.prevRaw._start = startNow;
    }

    emitSlotsChange() {
      if (this.onSlotsChange) this.onSlotsChange(this);
    }
  }

  window.SWMultiplayer = {
    MAX_PLAYERS,
    MAX_CLAIMABLE_SLOTS,
    PLAYER_COLORS,
    ACTION_LIST,
    NULL_INPUT,
    PlayerInputState,
    MultiplayerManager,
    formatBinding,
    formatSourceLabel
  };
})();
