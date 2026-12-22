// Small World Online Peer-to-Peer Networking (Phase 2: PeerJS WebRTC Data Channels)
// Host runs the authoritative simulation; guests send inputs and claim requests, and receive
// 20 Hz world snapshots with smooth interpolation.
(function () {
  const PROTOCOL_VERSION = 1;
  const SNAPSHOT_INTERVAL_MS = 50;   // 20 snapshots/second
  const HEARTBEAT_INTERVAL_MS = 2000;
  const HEARTBEAT_TIMEOUT_MS = 8500;
  const CONNECT_TIMEOUT_MS = 12000;
  const ROOM_PREFIX = 'sw-p2p-';

  function randomRoomId() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  class NetworkManager {
    constructor(game) {
      this.game = game;
      this.role = 'none'; // 'none' | 'host' | 'guest'
      this.peer = null;
      this.roomId = null;
      this.myPlayerId = null;
      this.hostConn = null;          // Guest -> Host DataConnection
      this.connections = new Map();  // Host: peerId -> { conn, playerId, lastPong, lastSeq }
      this.inputSeq = 0;
      this.snapshotTimer = null;
      this.heartbeatTimer = null;
      this.connectTimer = null;
      this.tickCounter = 0;
      this.closedByHost = false;

      // UI hooks wired in index.html
      this.onStatus = null;      // (state, message)
      this.onInviteReady = null; // (roomId, inviteUrl)
      this.onHostEnded = null;   // (message)
      this.onError = null;       // (message)

      // Ensure PeerJS cleans up and notifies guests when host closes the tab
      window.addEventListener('beforeunload', () => {
        this.shutdown(true);
      });
    }

    isActive() {
      return this.role === 'host' || this.role === 'guest';
    }

    isHost() {
      return this.role === 'host';
    }

    isGuest() {
      return this.role === 'guest';
    }

    getInviteUrl() {
      if (!this.roomId) return '';
      const base = window.location.href.split('?')[0].split('#')[0];
      return `${base}?room=${encodeURIComponent(this.roomId)}`;
    }

    // ---------- HOST: Create Room & Accept Guests ----------

    hostRoom(displayName = 'Player 1', heroCount = 6) {
      this.shutdown(false);
      if (typeof window.Peer !== 'function') {
        this.emitError('PeerJS library failed to load. Make sure src/vendor/peerjs.min.js is present.');
        return;
      }
      this.role = 'host';
      this.roomId = randomRoomId();
      this.myPlayerId = 'p1';
      this.closedByHost = false;

      const mp = this.game.mp;
      mp.mode = 'online';
      mp.isHost = true;
      mp.localHeroCount = Math.max(1, Math.min(6, heroCount || 6));
      mp.players = [{
        id: 'p1',
        name: (displayName || 'Player 1').trim() || 'Player 1',
        color: window.SWMultiplayer.PLAYER_COLORS[0],
        inputSource: 'keyboard_left',
        deviceId: null,
        claimedSlotIndex: null,
        isLocal: true,
        isHost: true,
        hasMouse: true,
        connected: true,
        latencyMs: 0,
        input: new window.SWMultiplayer.PlayerInputState()
      }];
      mp.mouseOwnerId = 'p1';
      mp.setMouseOwner('p1');
      mp.onClaimResult = (res) => {
        this.broadcast({
          type: 'claim_result',
          playerId: res.playerId,
          slotIndex: res.slotIndex,
          prevSlotIndex: res.prevSlotIndex,
          reason: res.reason || null
        });
      };

      const peerId = ROOM_PREFIX + this.roomId;
      this.emitStatus('connecting', 'Creating online room...');

      try {
        this.peer = new window.Peer(peerId);
      } catch (err) {
        this.emitError('Could not initialize peer-to-peer connection. Your network may be blocking WebRTC.');
        this.role = 'none';
        return;
      }

      this.peer.on('open', () => {
        this.emitStatus('hosting', `Room ready: ${this.roomId}`);
        if (this.onInviteReady) this.onInviteReady(this.roomId, this.getInviteUrl());
        this.startHostLoops();
      });

      this.peer.on('connection', (conn) => {
        this.setupIncomingGuest(conn);
      });

      this.peer.on('error', (err) => {
        const msg = err && err.type === 'unavailable-id'
          ? 'Room ID collision. Please click Invite Player again.'
          : 'Network error creating room. Your network may be blocking peer-to-peer connections.';
        this.emitError(msg);
      });

      this.peer.on('disconnected', () => {
        if (this.role === 'host' && this.peer && !this.peer.destroyed) {
          this.peer.reconnect();
        }
      });
    }

    setupIncomingGuest(conn) {
      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        this.handleHostMessage(conn, msg);
      });
      conn.on('close', () => {
        this.handleGuestDisconnect(conn.peer);
      });
      conn.on('error', () => {
        this.handleGuestDisconnect(conn.peer);
      });
    }

    handleHostMessage(conn, msg) {
      const mp = this.game.mp;

      if (msg.type === 'join') {
        if (msg.protocolVersion !== PROTOCOL_VERSION) {
          conn.send({
            type: 'reject',
            reason: 'Version mismatch. Please refresh the page to join this game.'
          });
          setTimeout(() => { try { conn.close(); } catch (_) {} }, 150);
          return;
        }
        const activeCount = mp.players.filter((p) => p.connected).length;
        if (activeCount >= window.SWMultiplayer.MAX_PLAYERS) {
          conn.send({ type: 'reject', reason: 'Room is full (max 8 players).' });
          setTimeout(() => { try { conn.close(); } catch (_) {} }, 150);
          return;
        }

        const slotNum = this.findNextPlayerNumber();
        const playerId = `p${slotNum}`;
        const color = window.SWMultiplayer.PLAYER_COLORS[(slotNum - 1) % window.SWMultiplayer.PLAYER_COLORS.length];
        const safeName = String(msg.name || `Player ${slotNum}`).trim().slice(0, 16) || `Player ${slotNum}`;

        const player = {
          id: playerId,
          name: safeName,
          color,
          inputSource: 'network',
          deviceId: conn.peer,
          claimedSlotIndex: null,
          isLocal: false,
          isHost: false,
          hasMouse: true,
          connected: true,
          latencyMs: 0,
          input: new window.SWMultiplayer.PlayerInputState()
        };
        player.input.hasMouse = true;
        mp.players.push(player);
        this.connections.set(conn.peer, {
          conn,
          playerId,
          lastPong: Date.now(),
          lastSeq: -1
        });

        // Auto-claim first free hero for the joining guest (or leave spectating if none free)
        const free = mp.getFreeHeroes();
        if (free.length > 0 && this.game.currentRoomName !== 'MMRoom') {
          mp.requestClaim(playerId, free[0].slotIndex, { silent: true });
        }

        // Send full mid-game welcome state
        conn.send({
          type: 'welcome',
          protocolVersion: PROTOCOL_VERSION,
          playerId,
          color,
          roomName: this.game.currentRoomName,
          characters: this.game.characters,
          players: this.serializePlayers(),
          snapshot: this.buildSnapshot()
        });

        // Notify existing players
        this.broadcast({
          type: 'player_joined',
          player: { id: player.id, name: player.name, color: player.color, claimedSlotIndex: player.claimedSlotIndex }
        }, conn.peer);

        mp.showToast(`${safeName} joined!`, color, 120);
        mp.emitSlotsChange();
        return;
      }

      const entry = this.connections.get(conn.peer);
      if (!entry) return;
      entry.lastPong = Date.now();
      const player = mp.getPlayer(entry.playerId);
      if (!player || !player.connected) return;

      if (msg.type === 'input') {
        if (typeof msg.seq === 'number' && msg.seq <= entry.lastSeq) return;
        entry.lastSeq = msg.seq;
        const inp = player.input;
        inp.corpseHold = !!msg.corpseHold;
        inp.sceneryAction = !!msg.sceneryAction;
        inp.corpseDrop = !!msg.corpseDrop;
        inp.hasMouse = true;
        inp.primarySource = msg.primarySource === 'mouse' ? 'mouse' : 'keyboard';
        if (msg.worldAction && player.claimedSlotIndex !== null) {
          const hero = this.game.heroes.find(h => h.slotIndex === player.claimedSlotIndex);
          this.game.worldFeatures?.tollAction(this.game, hero, msg.worldAction);
        }
        if (msg.barrelAction && player.claimedSlotIndex !== null) {
          const hero = this.game.heroes.find(h => h.slotIndex === player.claimedSlotIndex);
          this.game.worldFeatures?.interactBarrel(this.game, hero, msg.barrelAction === 'drop');
        }
        inp.setVirtual('ArrowUp', !!(msg.up || msg.jump));
        inp.setVirtual('ArrowDown', !!msg.down);
        inp.setVirtual('ArrowLeft', !!msg.left);
        inp.setVirtual('ArrowRight', !!msg.right);
        inp.setVirtual('KeyZ', !!msg.primary);
        inp.setVirtual('KeyX', !!msg.secondary);
        if (msg.pressedUp) inp.pressed.add('ArrowUp');
        if (msg.pressedZ) inp.pressed.add('KeyZ');
        if (msg.pressedX) inp.pressed.add('KeyX');
        inp.mouseZDown = !!msg.mouseZDown;
        inp.mouseXDown = !!msg.mouseXDown;
        if (msg.mouseWorld && typeof msg.mouseWorld.x === 'number' && typeof msg.mouseWorld.y === 'number') {
          inp.mouseWorld = { x: msg.mouseWorld.x, y: msg.mouseWorld.y };
        }
        // Face guest's claimed hero toward mouse click X on the host so attacks always match click direction
        if ((msg.mouseZDown && inp.primarySource === 'mouse' || msg.mouseXDown) && inp.mouseWorld && player.claimedSlotIndex !== null) {
          const hero = this.game.heroes.find((h) => h.slotIndex === player.claimedSlotIndex && !h.dead);
          if (hero) {
            const cx = hero.x + (hero.key === 'ogre' ? 32 : 16);
            const wantLeft = inp.mouseWorld.x < cx ? 1 : 0;
            hero.left = wantLeft;
            if (wantLeft && hero.sprite.endsWith('R')) {
              const flipped = hero.sprite.slice(0, -1) + 'L';
              if (window.SW_ASSETS?.sprites?.[flipped]) hero.setSprite(flipped);
            } else if (!wantLeft && hero.sprite.endsWith('L')) {
              const flipped = hero.sprite.slice(0, -1) + 'R';
              if (window.SW_ASSETS?.sprites?.[flipped]) hero.setSprite(flipped);
            }
          }
        }
        return;
      }

      if (msg.type === 'claim_request') {
        if (Number.isInteger(msg.slotIndex)) {
          const res = mp.requestClaim(entry.playerId, msg.slotIndex);
          // Notify only the requesting guest if a simultaneous claim race was won by someone else
          if (!res.ok && res.reason === 'owned') {
            try {
              conn.send({
                type: 'claim_denied',
                slotIndex: msg.slotIndex,
                ownerId: res.ownerId
              });
            } catch (_) {}
          }
        }
        return;
      }

      if (msg.type === 'cycle_request') {
        const dir = msg.dir >= 0 ? 1 : -1;
        mp.cycleFreeHero(entry.playerId, dir);
        return;
      }

      if (msg.type === 'pong') {
        if (typeof msg.ts === 'number') {
          player.latencyMs = Math.max(0, Math.round(Date.now() - msg.ts));
        }
        return;
      }
    }

    handleGuestDisconnect(peerId) {
      const entry = this.connections.get(peerId);
      if (!entry) return;
      this.connections.delete(peerId);
      const mp = this.game.mp;
      const player = mp.getPlayer(entry.playerId);
      if (!player) return;

      // Relinquish character immediately so it stays in the world, unclaimed and vulnerable
      mp.relinquish(player.id, 'disconnect');
      mp.players = mp.players.filter((p) => p.id !== player.id);

      this.broadcast({
        type: 'player_left',
        playerId: player.id,
        name: player.name,
        color: player.color
      });
      mp.showToast(`${player.name} disconnected — character is now free!`, player.color, 150);
      mp.emitSlotsChange();
    }

    findNextPlayerNumber() {
      const used = new Set(this.game.mp.players.map((p) => p.id));
      for (let i = 2; i <= window.SWMultiplayer.MAX_PLAYERS; i++) {
        if (!used.has(`p${i}`)) return i;
      }
      return this.game.mp.players.length + 1;
    }

    startHostLoops() {
      if (this.snapshotTimer) clearInterval(this.snapshotTimer);
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

      this.snapshotTimer = setInterval(() => {
        if (this.role !== 'host' || this.connections.size === 0) return;
        if (this.game.currentRoomName === 'MMRoom') return;
        this.broadcast({
          type: 'snapshot',
          snapshot: this.buildSnapshot()
        });
      }, SNAPSHOT_INTERVAL_MS);

      this.heartbeatTimer = setInterval(() => {
        if (this.role !== 'host') return;
        const now = Date.now();
        for (const [peerId, entry] of Array.from(this.connections.entries())) {
          if (now - entry.lastPong > HEARTBEAT_TIMEOUT_MS) {
            this.handleGuestDisconnect(peerId);
            try { entry.conn.close(); } catch (_) {}
            continue;
          }
          try {
            if (entry.conn && entry.conn.open) {
              entry.conn.send({ type: 'ping', ts: now });
            }
          } catch (_) {}
        }
      }, HEARTBEAT_INTERVAL_MS);
    }

    broadcast(msg, excludePeerId = null) {
      for (const [peerId, entry] of this.connections.entries()) {
        if (peerId === excludePeerId) continue;
        try {
          if (entry.conn && entry.conn.open) entry.conn.send(msg);
        } catch (_) {}
      }
    }

    // ---------- GUEST: Join Room via Invite Link ----------

    joinRoom(roomId, displayName = 'Player 2') {
      this.shutdown(false);
      if (typeof window.Peer !== 'function') {
        this.emitError('PeerJS library failed to load. Make sure src/vendor/peerjs.min.js is present.');
        return;
      }
      this.role = 'guest';
      this.roomId = String(roomId).trim().toUpperCase();
      this.closedByHost = false;
      this.emitStatus('connecting', `Connecting to room ${this.roomId}...`);

      try {
        this.peer = new window.Peer();
      } catch (err) {
        this.emitError('Could not initialize peer-to-peer connection. Your network may be blocking WebRTC.');
        this.role = 'none';
        return;
      }

      if (this.connectTimer) clearTimeout(this.connectTimer);
      this.connectTimer = setTimeout(() => {
        if (this.role === 'guest' && (!this.hostConn || !this.hostConn.open)) {
          this.emitError('Connection timed out. Your network may be blocking peer-to-peer connections — please try another network.');
          this.shutdown(false);
        }
      }, CONNECT_TIMEOUT_MS);

      this.peer.on('open', () => {
        const targetId = ROOM_PREFIX + this.roomId;
        const conn = this.peer.connect(targetId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          conn.send({
            type: 'join',
            name: (displayName || 'Player 2').trim().slice(0, 16) || 'Player 2',
            protocolVersion: PROTOCOL_VERSION
          });
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          this.handleGuestMessage(msg);
        });

        conn.on('close', () => {
          if (this.role === 'guest' && !this.closedByHost) {
            this.closedByHost = true;
            this.shutdown(false);
            if (this.onHostEnded) this.onHostEnded('The host ended the game.');
          }
        });

        conn.on('error', () => {
          this.emitError('Could not reach the host. Your network may be blocking peer-to-peer connections — try another network.');
        });
      });

      this.peer.on('error', (err) => {
        if (this.connectTimer) clearTimeout(this.connectTimer);
        const msg = err && err.type === 'peer-unavailable'
          ? 'Room not found or the host has closed it.'
          : 'Your network may be blocking peer-to-peer connections. Please try another network.';
        this.emitError(msg);
        this.shutdown(false);
      });
    }

    handleGuestMessage(msg) {
      const mp = this.game.mp;

      if (msg.type === 'reject') {
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this.emitError(msg.reason || 'Could not join room.');
        this.shutdown(false);
        return;
      }

      if (msg.type === 'welcome') {
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this.myPlayerId = msg.playerId;
        mp.mode = 'online';
        mp.isHost = false;
        mp.players = (msg.players || []).map((p) => {
          const inp = new window.SWMultiplayer.PlayerInputState();
          const isMe = p.id === this.myPlayerId;
          inp.hasMouse = isMe;
          return {
            id: p.id,
            name: p.name,
            color: p.color,
            inputSource: isMe ? 'keyboard_left' : 'network',
            deviceId: null,
            claimedSlotIndex: p.claimedSlotIndex ?? null,
            isLocal: isMe,
            isHost: p.id === 'p1',
            hasMouse: isMe,
            connected: true,
            latencyMs: p.latencyMs || 0,
            input: inp
          };
        });

        this.game.characters = Math.max(1, Math.min(9, msg.characters || 6));
        if (msg.roomName === 'MMRoom') {
          // Host is still in the lobby — wait for 'game_start' before entering the stage
          this.emitStatus('lobby', `In lobby (${mp.players.length}/8) — Waiting for host to start...`);
          mp.emitSlotsChange();
          return;
        }
        this.game.paused = false;
        this.game.gotoRoom(msg.roomName || 'TestRoom');
        if (msg.snapshot) {
          this.applySnapshot(msg.snapshot, true);
        }
        this.emitStatus('connected', `Connected as ${msg.playerId.toUpperCase()}`);
        mp.emitSlotsChange();
        return;
      }

      if (msg.type === 'game_start') {
        this.game.characters = Math.max(1, Math.min(9, msg.characters || this.game.characters));
        this.game.paused = false;
        this.game.gotoRoom(msg.roomName || 'TestRoom');
        this.emitStatus('connected', `Connected as ${(this.myPlayerId || 'p2').toUpperCase()}`);
        mp.emitSlotsChange();
        return;
      }

      if (msg.type === 'snapshot') {
        if (msg.snapshot) this.applySnapshot(msg.snapshot, false);
        return;
      }

      if (msg.type === 'claim_result') {
        const p = mp.getPlayer(msg.playerId);
        if (p) {
          if (msg.prevSlotIndex !== null && msg.prevSlotIndex !== undefined) {
            const prevH = this.game.heroes.find((h) => h.slotIndex === msg.prevSlotIndex);
            if (prevH && prevH.ownerId === msg.playerId) prevH.ownerId = null;
          }
          p.claimedSlotIndex = msg.slotIndex !== undefined ? msg.slotIndex : null;
          if (p.claimedSlotIndex !== null) {
            const h = this.game.heroes.find((x) => x.slotIndex === p.claimedSlotIndex);
            if (h) h.ownerId = p.id;
          }
        }
        mp.emitSlotsChange();
        return;
      }

      if (msg.type === 'claim_denied') {
        const owner = msg.ownerId ? mp.getPlayer(msg.ownerId) : null;
        const heroNum = (msg.slotIndex ?? 0) + 1;
        const who = owner ? owner.name : 'Another player';
        mp.showToast(`Hero #${heroNum} is already claimed by ${who}`, '#facc15', 90);
        return;
      }

      if (msg.type === 'player_joined' && msg.player) {
        if (!mp.getPlayer(msg.player.id)) {
          mp.players.push({
            id: msg.player.id,
            name: msg.player.name,
            color: msg.player.color,
            inputSource: 'network',
            deviceId: null,
            claimedSlotIndex: msg.player.claimedSlotIndex ?? null,
            isLocal: false,
            isHost: msg.player.id === 'p1',
            hasMouse: false,
            connected: true,
            latencyMs: 0,
            input: new window.SWMultiplayer.PlayerInputState()
          });
          mp.showToast(`${msg.player.name} joined!`, msg.player.color, 110);
          mp.emitSlotsChange();
        }
        return;
      }

      if (msg.type === 'player_left') {
        mp.relinquish(msg.playerId, 'disconnect');
        mp.players = mp.players.filter((p) => p.id !== msg.playerId);
        mp.showToast(`${msg.name || 'A player'} left — character is now free!`, msg.color || '#ffe066', 140);
        mp.emitSlotsChange();
        return;
      }

      if (msg.type === 'ping') {
        try {
          if (this.hostConn && this.hostConn.open) {
            this.hostConn.send({ type: 'pong', ts: msg.ts });
          }
        } catch (_) {}
        return;
      }

      if (msg.type === 'host_ended') {
        this.closedByHost = true;
        this.shutdown(false);
        if (this.onHostEnded) this.onHostEnded('The host ended the game.');
      }
    }

    // Send guest's local keyboard/gamepad input to host every simulation step
    sendGuestInput(inputState) {
      if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
      this.inputSeq += 1;
      try {
        this.hostConn.send({
          type: 'input',
          seq: this.inputSeq,
          up: inputState.isDown('ArrowUp'),
          down: inputState.isDown('ArrowDown'),
          left: inputState.isDown('ArrowLeft'),
          right: inputState.isDown('ArrowRight'),
          primary: inputState.isDown('KeyZ'),
          secondary: inputState.isDown('KeyX'),
          pressedUp: inputState.isPressed('ArrowUp'),
          pressedZ: inputState.isPressed('KeyZ'),
          pressedX: inputState.isPressed('KeyX'),
          mouseZDown: !!inputState.mouseZDown,
          mouseXDown: !!inputState.mouseXDown,
          primarySource: inputState.primarySource,
          worldAction: inputState.worldAction || null,
          barrelAction: inputState.barrelAction || null,
          corpseHold: !!inputState.corpseHold,
          sceneryAction: !!inputState.sceneryAction,
          corpseDrop: !!inputState.corpseDrop,
          mouseWorld: inputState.mouseWorld
            ? { x: Math.round(inputState.mouseWorld.x), y: Math.round(inputState.mouseWorld.y) }
            : null
        });
        inputState.worldAction = null;
        inputState.barrelAction = null;
      } catch (_) {}
    }

    sendClaimRequest(slotIndex) {
      if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
      try {
        this.hostConn.send({ type: 'claim_request', slotIndex });
      } catch (_) {}
    }

    sendCycleRequest(dir) {
      if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
      try {
        this.hostConn.send({ type: 'cycle_request', dir });
      } catch (_) {}
    }

    // ---------- Snapshot Serialization & Guest Interpolation ----------

    serializePlayers() {
      return this.game.mp.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        claimedSlotIndex: p.claimedSlotIndex,
        connected: p.connected,
        latencyMs: p.latencyMs || 0
      }));
    }

    buildSnapshot() {
      const g = this.game;
      this.tickCounter += 1;
      return {
        tick: this.tickCounter,
        roomName: g.currentRoomName,
        characters: g.characters,
        rallyTimer: g.rallyTimer || 0,
        arrowType: g.arrowType || 0,
        wizardBlue: g.wizardBlue || 0,
        gold: g.gold || 0,
        equipment: { ...g.equipment },
        world: g.worldFeatures?.syncState(),
        archerTarget: g.archerTarget ? {
          x: Math.round(g.archerTarget.x),
          y: Math.round(g.archerTarget.y),
          sprite: g.archerTarget.sprite,
          img: Math.floor(g.archerTarget.imageIndex || 0),
          armsSprite: g.archerTarget.arms ? g.archerTarget.arms.sprite : null,
          armsX: g.archerTarget.arms ? Math.round(g.archerTarget.arms.x) : 0,
          armsY: g.archerTarget.arms ? Math.round(g.archerTarget.arms.y) : 0,
          armsAngle: g.archerTarget.arms ? Math.round(g.archerTarget.arms.imageAngle || 0) : 0
        } : null,
        players: this.serializePlayers(),
        stats: { ...g.stats },
        heroes: g.heroes.map((h) => ({
          slotIndex: h.slotIndex,
          x: Math.round(h.x * 10) / 10,
          y: Math.round(h.y * 10) / 10,
          vx: Math.round((h.hspeed || 0) * 10) / 10,
          vy: Math.round((h.vspeed || 0) * 10) / 10,
          sprite: h.sprite,
          img: Math.round((h.imageIndex || 0) * 10) / 10,
          left: h.left || 0,
          hurt: h.hurt || 0,
          dead: !!h.dead,
          ownerId: h.ownerId || null,
          aim: h.aim || 0,
          rallyTicks: h.rallyTicks || 0,
          keg: h.keg !== undefined ? h.keg : 1,
          touchkeg: h.touchkeg || 0
        })),
        enemies: g.enemies.map((e, idx) => ({
          idx,
          x: Math.round(e.x * 10) / 10,
          y: Math.round(e.y * 10) / 10,
          sprite: e.sprite,
          img: Math.round((e.imageIndex || 0) * 10) / 10,
          hp: e.hp,
          maxHp: e.maxHp,
          dead: !!e.dead,
          left: e.left || 0,
          poison: e.poison || 0,
          stunTicks: e.stunTicks || 0,
          showhp: !!e.showhp
        })),
        projectiles: g.projectiles
          .filter((p) => !p.destroyed && p.sprite && p.sprite !== 'sEAttkR' && p.sprite !== 'sEAttkL' && p.sprite !== 'sAttkDown' && p.sprite !== 'sMKegExplode2')
          .slice(0, 80)
          .map((p) => ({
            x: Math.round(p.x * 10) / 10,
            y: Math.round(p.y * 10) / 10,
            sprite: p.sprite,
            img: Math.round((p.imageIndex || 0) * 10) / 10,
            angle: Math.round((p.direction ?? p.angle ?? 0) * 10) / 10
          })),
        kegs: g.kegs
          .filter((k) => !k.destroyed)
          .map((k) => ({
            x: Math.round(k.x * 10) / 10,
            y: Math.round(k.y * 10) / 10,
            sprite: k.sprite,
            img: Math.round((k.imageIndex || 0) * 10) / 10
          })),
        items: g.items
          .filter((it) => !it.destroyed)
          .map((it) => ({
            x: Math.round(it.x * 10) / 10,
            y: Math.round(it.y * 10) / 10,
            sprite: it.sprite,
            kind: it.kind,
            legendary: it instanceof window.SWEntities.LegendaryItem,
            img: Math.round((it.imageIndex || 0) * 10) / 10
          })),
        floatingTexts: g.effects
          .filter((fx) => fx && !fx.destroyed && fx.text !== undefined)
          .slice(-20)
          .map((fx) => ({
            x: Math.round(fx.x),
            y: Math.round(fx.y),
            text: fx.text,
            color: fx.color || '#ffe066',
            alpha: Math.min(1, ((fx.life || 1) / (fx.maxLife || 1)) * 1.4)
          })),
        hurtFlashes: g.effects
          .filter((fx) => fx && !fx.destroyed && fx.heroKey && Math.floor((fx.timer || 0) / 2) % 2 === 0)
          .map((fx) => fx.heroKey),
        woodBoxes: g.woodBoxes
          .filter((wb) => !wb.destroyed)
          .map((wb) => ({ x: Math.round(wb.x), y: Math.round(wb.y) })),
        breakGroundsDestroyed: g.breakGrounds
          .map((bg, idx) => (bg.destroyed ? idx : -1))
          .filter((i) => i >= 0)
      };
    }

    applySnapshot(snap, snapImmediate = false) {
      const g = this.game;
      const mp = g.mp;

      if (snap.roomName && snap.roomName !== g.currentRoomName && snap.roomName !== 'MMRoom') {
        g.characters = Math.max(1, Math.min(6, snap.characters || g.characters));
        g.gotoRoom(snap.roomName);
        snapImmediate = true;
      }

      if (typeof snap.characters === 'number' && snap.characters !== g.characters) {
        g.characters = Math.max(1, Math.min(6, snap.characters));
        g.spawnUnlockedHeroes();
      }
      g.rallyTimer = snap.rallyTimer || 0;
      g.arrowType = snap.arrowType || 0;
      g.canOfOil = g.arrowType === 1;
      g.poisonDip = g.arrowType === 2;
      g.wizardBlue = snap.wizardBlue || 0;
      g.gold = snap.gold || 0;
      if (snap.equipment) Object.assign(g.equipment, snap.equipment);
      if (snap.world) g.worldFeatures?.applyState(g, snap.world);
      if (snap.stats) {
        Object.assign(g.stats, snap.stats);
      }

      if (Array.isArray(snap.players)) {
        const aliveIds = new Set(snap.players.map((sp) => sp.id));
        mp.players = mp.players.filter((p) => aliveIds.has(p.id));
        for (const sp of snap.players) {
          let localP = mp.getPlayer(sp.id);
          if (!localP) {
            const isMe = sp.id === this.myPlayerId;
            const inp = new window.SWMultiplayer.PlayerInputState();
            inp.hasMouse = isMe;
            localP = {
              id: sp.id,
              name: sp.name,
              color: sp.color,
              inputSource: isMe ? 'keyboard_left' : 'network',
              deviceId: null,
              claimedSlotIndex: sp.claimedSlotIndex ?? null,
              isLocal: isMe,
              isHost: sp.id === 'p1',
              hasMouse: isMe,
              connected: true,
              latencyMs: sp.latencyMs || 0,
              input: inp
            };
            mp.players.push(localP);
          } else {
            localP.name = sp.name;
            localP.color = sp.color;
            localP.claimedSlotIndex = sp.claimedSlotIndex ?? null;
            localP.latencyMs = sp.latencyMs || 0;
          }
        }
        mp.players.sort((a, b) => (parseInt(a.id.slice(1), 10) || 0) - (parseInt(b.id.slice(1), 10) || 0));
      }

      // Apply heroes with smooth target positions for guest interpolation
      if (Array.isArray(snap.heroes)) {
        for (const sh of snap.heroes) {
          const h = g.heroes.find((x) => x.slotIndex === sh.slotIndex);
          if (!h) continue;
          if (snapImmediate || Math.hypot(sh.x - h.x, sh.y - h.y) > 96) {
            h.x = sh.x; h.y = sh.y;
            h.prevX = sh.x; h.prevY = sh.y;
          } else {
            h.prevX = h.x; h.prevY = h.y;
            h.x += (sh.x - h.x) * 0.55;
            h.y += (sh.y - h.y) * 0.55;
          }
          h.netTargetX = sh.x;
          h.netTargetY = sh.y;
          h.hspeed = sh.vx;
          h.vspeed = sh.vy;
          h.sprite = sh.sprite;
          h.imageIndex = sh.img;
          h.left = sh.left;
          h.hurt = sh.hurt;
          h.dead = !!sh.dead;
          h.ownerId = sh.ownerId;
          h.aim = sh.aim || 0;
          h.rallyTicks = sh.rallyTicks || 0;
          if (sh.keg !== undefined) h.keg = sh.keg;
          h.touchkeg = sh.touchkeg || 0;
        }
      }

      // Apply enemies by room index
      if (Array.isArray(snap.enemies)) {
        for (const se of snap.enemies) {
          const e = g.enemies[se.idx];
          if (!e) continue;
          if (snapImmediate || Math.hypot(se.x - e.x, se.y - e.y) > 96) {
            e.x = se.x; e.y = se.y;
            e.prevX = se.x; e.prevY = se.y;
          } else {
            e.prevX = e.x; e.prevY = e.y;
            e.x += (se.x - e.x) * 0.55;
            e.y += (se.y - e.y) * 0.55;
          }
          e.sprite = se.sprite;
          e.imageIndex = se.img;
          e.hp = se.hp;
          e.maxHp = se.maxHp;
          e.dead = !!se.dead;
          e.left = se.left;
          e.poison = se.poison;
          e.stunTicks = se.stunTicks || 0;
          e.showhp = !!se.showhp;
        }
      }

      // Mirror lightweight visual-only projectiles, kegs, items, floating text, hurt flashes, and archer reticle
      g.netProjectiles = snap.projectiles || [];
      g.netKegs = snap.kegs || [];
      g.netItems = snap.items || [];
      g.netArcherTarget = snap.archerTarget || null;
      g.netFloatingTexts = snap.floatingTexts || [];
      g.netHurtFlashes = new Set(snap.hurtFlashes || []);
      g.netWoodBoxes = snap.woodBoxes || [];
      if (Array.isArray(snap.breakGroundsDestroyed)) {
        const destSet = new Set(snap.breakGroundsDestroyed);
        for (let i = 0; i < g.breakGrounds.length; i++) {
          g.breakGrounds[i].destroyed = destSet.has(i);
        }
      }
    }

    // ---------- Clean Shutdown ----------

    shutdown(notifyHostEnded = false) {
      if (this.snapshotTimer) { clearInterval(this.snapshotTimer); this.snapshotTimer = null; }
      if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
      if (this.connectTimer) { clearTimeout(this.connectTimer); this.connectTimer = null; }

      if (notifyHostEnded && this.role === 'host') {
        this.broadcast({ type: 'host_ended' });
      }

      for (const [, entry] of this.connections.entries()) {
        try { entry.conn.close(); } catch (_) {}
      }
      this.connections.clear();

      if (this.hostConn) {
        try { this.hostConn.close(); } catch (_) {}
        this.hostConn = null;
      }
      if (this.peer) {
        try { this.peer.destroy(); } catch (_) {}
        this.peer = null;
      }

      this.role = 'none';
      this.roomId = null;
      this.myPlayerId = null;
      this.inputSeq = 0;
    }

    emitStatus(state, message) {
      if (this.onStatus) this.onStatus(state, message);
    }

    emitError(message) {
      if (this.onError) this.onError(message);
    }
  }

  window.SWNetwork = NetworkManager;
})();
