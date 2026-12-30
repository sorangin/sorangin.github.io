// Yoink The King — Online Peer-to-Peer Networking (Phase 2: PeerJS WebRTC Data Channels)
// Host runs the authoritative simulation; guests send inputs & claim requests only,
// and receive 25 Hz world snapshots built per-player via buildSnapshotFor(player).
// Reuses the proven Small World PeerJS pattern with relative paths and zero servers/CDNs.
(function () {
  "use strict";

  const YTK = (window.YTK = window.YTK || {});

  const PROTOCOL_VERSION = 2; // v2: 2v2 / 4-player + spectators + team voice mode
  const SNAPSHOT_INTERVAL_MS = 40; // 25 snapshots/second (within spec 20–30 Hz)
  const HEARTBEAT_INTERVAL_MS = 2000;
  const HEARTBEAT_TIMEOUT_MS = 8500;
  const CONNECT_TIMEOUT_MS = 12000;
  const RECONNECT_GRACE_MS = 10000;
  const FULL_KEYFRAME_TICKS = 25; // send static/prop arrays at least once per second
  const ROOM_PREFIX = "ytk-p2p-";

  function getOrCreateReconnectToken() {
    try {
      let tok = window.sessionStorage.getItem("ytk_reconnect_token");
      if (!tok) {
        tok = "rt_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        window.sessionStorage.setItem("ytk_reconnect_token", tok);
      }
      return tok;
    } catch (_) {
      return "rt_" + Math.random().toString(36).slice(2, 10);
    }
  }

  function randomRoomId() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "";
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function clampNum(v, min, max, fallback = 0) {
    if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
    return v < min ? min : v > max ? max : v;
  }

  class NetworkManager {
    constructor(app) {
      this.app = app;
      this.role = "none"; // "none" | "host" | "guest"
      this.onlineMode = "coop_online"; // "coop_online" | "versus_online"
      this.peer = null;
      this.roomId = null;
      this.myPlayerId = null;
      this.hostConn = null; // Guest -> Host DataConnection
      this.connections = new Map(); // Host: peerId -> { conn, playerId, token, lastPong, lastSeq, lastPropSig, lastFullTick }
      this.reconnectGrace = new Map(); // Host: token -> { playerId, name, castle, isSpectator, voiceChannel, timer }
      this.inputSeq = 0;
      this.tickCounter = 0;
      this.snapshotTimer = null;
      this.heartbeatTimer = null;
      this.connectTimer = null;
      this.closedByHost = false;
      this.voiceMode = "all"; // "all" | "team" (host toggles All-Talk vs Team-Only in 2v2 Versus)
      this.statusState = "idle"; // "idle" | "connecting" | "hosting" | "lobby" | "connected" | "error"
      this.statusMessage = "";
      this.lastError = "";

      // Optional UI callbacks wired by GameApp
      this.onStatusChange = null;
      this.onInviteReady = null;
      this.onHostEnded = null;
      this.onError = null;
      this.onLobbyUpdate = null;

      window.addEventListener("beforeunload", () => {
        this.shutdown(true);
      });
    }

    isActive() {
      return this.role === "host" || this.role === "guest";
    }

    isHost() {
      return this.role === "host";
    }

    isGuest() {
      return this.role === "guest";
    }

    getInviteUrl() {
      if (!this.roomId) return "";
      const base = window.location.href.split("?")[0].split("#")[0];
      return `${base}?room=${encodeURIComponent(this.roomId)}`;
    }

    // ---------- HOST: Create Room & Accept Guest ----------

    hostRoom(modeKey, displayName = "Player 1") {
      this.shutdown(false);
      if (typeof window.Peer !== "function") {
        this._emitError("PeerJS library failed to load. Check src/vendor/peerjs.min.js.");
        return;
      }

      const fullMode = modeKey === "versus" || modeKey === "versus_online" ? "versus_online" : "coop_online";
      this.onlineMode = fullMode;
      this.role = "host";
      this.roomId = randomRoomId();
      this.myPlayerId = "p1";
      this.closedByHost = false;
      this.lastError = "";

      const mp = this.app.mp;
      mp.initOnlineHost(fullMode, (displayName || "Player 1").trim().slice(0, 16) || "Player 1");
      mp.onClaimResult = (res) => {
        this.broadcast({
          type: "claim_result",
          playerId: res.playerId,
          castle: res.castle || null,
          slotIndex: res.slotIndex != null ? res.slotIndex : null,
          unitId: res.unitId || null,
          prevUnitId: res.prevUnitId || null,
          reason: res.reason || null,
        });
      };

      const peerId = ROOM_PREFIX + this.roomId;
      this._emitStatus("connecting", "Creating peer-to-peer room...");

      try {
        this.peer = new window.Peer(peerId);
        if (this.app.voice) this.app.voice.attachPeer(this.peer);
      } catch (_) {
        this.role = "none";
        this._emitError(
          "Could not start peer-to-peer networking. Your network may be blocking WebRTC — please try another network."
        );
        return;
      }

      this.peer.on("open", () => {
        this._emitStatus("hosting", `Room ${this.roomId} ready — share invite link!`);
        if (this.onInviteReady) this.onInviteReady(this.roomId, this.getInviteUrl());
        this._startHostLoops();
        if (this.onLobbyUpdate) this.onLobbyUpdate();
      });

      this.peer.on("connection", (conn) => {
        this._setupIncomingGuest(conn);
      });

      this.peer.on("error", (err) => {
        this._emitError(this._formatPeerError(err, "host"));
      });

      this.peer.on("disconnected", () => {
        if (this.role === "host" && this.peer && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch (_) {}
        }
      });
    }

    _setupIncomingGuest(conn) {
      conn.on("data", (msg) => {
        if (!msg || typeof msg !== "object") return;
        this._handleHostMessage(conn, msg);
      });
      conn.on("close", () => {
        this._handleGuestDisconnect(conn.peer);
      });
      conn.on("error", () => {
        this._handleGuestDisconnect(conn.peer);
      });
    }

    _handleHostMessage(conn, msg) {
      const mp = this.app.mp;
      const world = this.app.world;

      if (msg.type === "join") {
        if (msg.protocolVersion !== PROTOCOL_VERSION) {
          try {
            conn.send({
              type: "reject",
              reason: "Protocol version mismatch. Please refresh the page and rejoin.",
            });
          } catch (_) {}
          setTimeout(() => {
            try {
              conn.close();
            } catch (_) {}
          }, 150);
          return;
        }

        const reconnectToken = typeof msg.reconnectToken === "string" ? msg.reconnectToken.slice(0, 64) : null;
        const graceEntry = reconnectToken ? this.reconnectGrace.get(reconnectToken) : null;
        if (graceEntry) {
          clearTimeout(graceEntry.timer);
          this.reconnectGrace.delete(reconnectToken);
          const restored = mp.getPlayer(graceEntry.playerId);
          if (restored) {
            restored.connected = true;
            restored.reconnecting = false;
            restored.deviceId = conn.peer;
            restored.input = new YTK.multiplayer.PlayerInputState();
            restored.input.hasMouse = !restored.isSpectator;
            this.connections.set(conn.peer, {
              conn,
              playerId: restored.id,
              token: reconnectToken,
              lastPong: Date.now(),
              lastSeq: -1,
              lastPropSig: "",
              lastFullTick: -1,
            });
            const inMatch = this.app.screen === "playing" && !!world;
            if (inMatch && !restored.isSpectator && !restored.claimedUnitId) {
              const free = mp.getFreeUnits(world, restored.castle);
              if (free.length > 0) {
                mp.requestClaim(world, restored.id, free[0].slot, { silent: true });
              }
            }
            try {
              conn.send({
                type: "welcome",
                protocolVersion: PROTOCOL_VERSION,
                playerId: restored.id,
                color: restored.color,
                castle: restored.castle,
                isSpectator: restored.isSpectator,
                mode: this.onlineMode,
                voiceMode: this.voiceMode,
                inMatch,
                reconnected: true,
                settings: {
                  goal: this.app.settings.goal,
                  difficulty: this.app.settings.difficulty,
                  team: [...this.app.settings.team],
                  rightTeam: [...this.app.settings.rightTeam],
                },
                players: this.serializePlayers(),
                snapshot: inMatch ? this.buildSnapshotFor(restored, true) : null,
              });
            } catch (_) {}
            this.broadcast(
              {
                type: "player_reconnected",
                playerId: restored.id,
                name: restored.name,
                color: restored.color,
                claimedUnitId: restored.claimedUnitId,
                claimedSlotIndex: restored.claimedSlotIndex,
              },
              conn.peer
            );
            mp.showToast(`${restored.name} reconnected!`, "#4ade80", 140);
            this._emitStatus("connected", `${restored.name} reconnected!`);
            if (this.onLobbyUpdate) this.onLobbyUpdate();
            return;
          }
        }

        const wantSpectator = !!msg.asSpectator;
        const activePlayers = mp.getActivePlayers().filter((p) => p.connected);
        const spectators = mp.getSpectators().filter((p) => p.connected);
        let isSpectator = wantSpectator;

        if (!isSpectator && activePlayers.length >= YTK.multiplayer.MAX_PLAYERS) {
          // Offer spectator slot cleanly if all 4 active slots are taken
          if (spectators.length < YTK.multiplayer.MAX_SPECTATORS) {
            isSpectator = true;
          } else {
            try {
              conn.send({
                type: "reject",
                reason: "Room is full (4 players + 6 spectators max).",
              });
            } catch (_) {}
            setTimeout(() => {
              try {
                conn.close();
              } catch (_) {}
            }, 150);
            return;
          }
        } else if (isSpectator && spectators.length >= YTK.multiplayer.MAX_SPECTATORS) {
          try {
            conn.send({
              type: "reject",
              reason: "Spectator limit reached (max 6 spectators).",
            });
          } catch (_) {}
          setTimeout(() => {
            try {
              conn.close();
            } catch (_) {}
          }, 150);
          return;
        }

        const isVs = this.onlineMode === "versus_online";
        const playerId = this._findNextSlotId(isSpectator);
        let castle = "left";
        if (isSpectator) {
          castle = "spectator";
        } else if (isVs) {
          const leftCount = activePlayers.filter((p) => p.castle === "left").length;
          const rightCount = activePlayers.filter((p) => p.castle === "right").length;
          castle = rightCount <= leftCount ? "right" : "left";
        }
        const safeName = String(msg.name || (isSpectator ? "Spectator" : "Player")).trim().slice(0, 16) || "Guest";

        const player = {
          id: playerId,
          name: safeName,
          color: YTK.multiplayer.SPECTATOR_COLOR,
          inputSource: "network",
          deviceId: conn.peer,
          castle,
          isSpectator,
          claimedUnitId: null,
          claimedSlotIndex: null,
          isLocal: false,
          isHost: false,
          hasMouse: !isSpectator,
          connected: true,
          latencyMs: 0,
          voiceChannel: "shared",
          inVoice: false,
          voiceMuted: false,
          voicePeerId: null,
          input: new YTK.multiplayer.PlayerInputState(),
        };
        player.voiceChannel = mp.getVoiceChannelFor(player, this.voiceMode);
        player.input.hasMouse = !isSpectator;
        mp.players = mp.players.filter((p) => p.id !== playerId);
        mp.players.push(player);
        mp.reassignTeamColors();

        this.connections.set(conn.peer, {
          conn,
          playerId,
          token: reconnectToken,
          lastPong: Date.now(),
          lastSeq: -1,
          lastPropSig: "",
          lastFullTick: -1,
        });

        const inMatch = this.app.screen === "playing" && !!world;
        // Mid-game join: active players claim first free unit in their castle; spectators watch live!
        if (inMatch && !isSpectator) {
          const free = mp.getFreeUnits(world, castle);
          if (free.length > 0) {
            mp.requestClaim(world, playerId, free[0].slot, { silent: true });
          }
        }

        // Send full welcome (including full mid-game snapshot built per-player)
        try {
          conn.send({
            type: "welcome",
            protocolVersion: PROTOCOL_VERSION,
            playerId,
            color: player.color,
            castle: player.castle,
            isSpectator,
            mode: this.onlineMode,
            voiceMode: this.voiceMode,
            inMatch,
            settings: {
              goal: this.app.settings.goal,
              difficulty: this.app.settings.difficulty,
              team: [...this.app.settings.team],
              rightTeam: [...this.app.settings.rightTeam],
            },
            players: this.serializePlayers(),
            snapshot: inMatch ? this.buildSnapshotFor(player, true) : null,
          });
        } catch (_) {}

        this.broadcast(
          {
            type: "player_joined",
            playerId: player.id,
            name: player.name,
            color: player.color,
            castle: player.castle,
            isSpectator,
            voiceChannel: player.voiceChannel,
            claimedUnitId: player.claimedUnitId,
            claimedSlotIndex: player.claimedSlotIndex,
          },
          conn.peer
        );

        mp.showToast(
          isSpectator ? `${safeName} joined as Spectator` : `${safeName} joined ${castle === "right" ? "Blue" : "Red"}!`,
          player.color,
          150
        );
        this._emitStatus("connected", `${safeName} joined!`);
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      const entry = this.connections.get(conn.peer);
      if (!entry) return;
      entry.lastPong = Date.now();
      const player = mp.getPlayer(entry.playerId);
      if (!player || !player.connected) return;

      if (msg.type === "input") {
        if (player.isSpectator || player.castle === "spectator") return;
        if (typeof msg.seq === "number" && msg.seq <= entry.lastSeq) return;
        entry.lastSeq = typeof msg.seq === "number" ? msg.seq : entry.lastSeq + 1;

        const inp = player.input;
        const maxW = world ? world.width : 4400;
        const maxH = world ? world.height : 1850;
        inp.moveL = !!msg.left;
        inp.moveR = !!msg.right;
        inp.moveU = !!(msg.up || msg.jump);
        inp.moveD = !!msg.down;
        // Preserve rising-edge pulses received between simulation ticks
        if (msg.pressL) inp.moveL2 = true;
        if (msg.pressR) inp.moveR2 = true;
        if (msg.pressU) inp.moveU2 = true;
        if (msg.pressD) inp.moveD2 = true;
        if (msg.pressPrimary) inp.action1 = true;
        if (msg.pressSecondary) inp.action2 = true;
        if (msg.pressUse) inp.use = true;
        if (msg.mouseAction1) inp.mouseAction1 = true;
        inp.action1hold = !!msg.primary;
        inp.action2hold = !!msg.secondary;
        inp.hasMouse = !!msg.hasMouse;
        inp.mouseWorldX = clampNum(msg.mouseWorldX, 0, maxW, 2200);
        inp.mouseWorldY = clampNum(msg.mouseWorldY, 0, maxH, 1000);
        return;
      }

      if (msg.type === "claim_request") {
        if (world && Number.isInteger(msg.slotIndex)) {
          const res = mp.requestClaim(world, entry.playerId, msg.slotIndex, { silent: true });
          if (!res.ok && res.reason === "owned") {
            try {
              conn.send({
                type: "claim_denied",
                slotIndex: msg.slotIndex,
                ownerId: res.ownerId,
              });
            } catch (_) {}
          }
        }
        return;
      }

      if (msg.type === "cycle_request") {
        if (world) {
          mp.cycleFreeUnit(world, entry.playerId, msg.dir >= 0 ? 1 : -1);
        }
        return;
      }

      if (msg.type === "pong") {
        if (typeof msg.ts === "number") {
          player.latencyMs = Math.max(0, Math.round(Date.now() - msg.ts));
        }
        return;
      }

      if (msg.type === "voice_state") {
        player.inVoice = !!msg.inVoice;
        player.voiceMuted = !!msg.muted;
        player.voicePeerId = typeof msg.voicePeerId === "string" ? msg.voicePeerId : null;
        if (typeof msg.voiceChannel === "string" && msg.voiceChannel) {
          player.voiceChannel = msg.voiceChannel;
        }
        this.broadcast(
          {
            type: "voice_state",
            playerId: player.id,
            inVoice: player.inVoice,
            muted: player.voiceMuted,
            voicePeerId: player.voicePeerId,
            voiceChannel: player.voiceChannel,
          },
          conn.peer
        );
        if (this.app.voice) this.app.voice.onRemoteVoiceState(player);
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }
    }

    _handleGuestDisconnect(peerId) {
      const entry = this.connections.get(peerId);
      if (!entry) return;
      this.connections.delete(peerId);

      const mp = this.app.mp;
      const world = this.app.world;
      const player = mp.getPlayer(entry.playerId);
      if (!player) return;

      const wasSpectator = !!(player.isSpectator || player.castle === "spectator");
      // Relinquish unit immediately so teammates can claim/defend it while disconnected
      if (this.app.voice) this.app.voice.handleRemoteLeft(player.id);
      if (!wasSpectator) mp.relinquish(world, player.id, "disconnect");

      // During an active match, give non-spectator guests a 10s grace window to reconnect
      // before finalizing removal or triggering a Versus forfeit.
      const inActiveMatch = this.app.screen === "playing" && !!world && !world.matchEnd;
      if (inActiveMatch && !wasSpectator && entry.token) {
        player.connected = false;
        player.reconnecting = true;
        player.inVoice = false;
        player.voiceMuted = false;
        const graceSec = Math.round(RECONNECT_GRACE_MS / 1000);
        this.broadcast({
          type: "player_reconnecting",
          playerId: player.id,
          name: player.name,
          color: player.color,
          seconds: graceSec,
        });
        mp.showToast(`${player.name} lost connection — ${graceSec}s to reconnect`, "#fbbf24", 180);
        const timer = setTimeout(() => {
          this.reconnectGrace.delete(entry.token);
          this._finalizeGuestDisconnect(player.id);
        }, RECONNECT_GRACE_MS);
        this.reconnectGrace.set(entry.token, {
          playerId: player.id,
          name: player.name,
          castle: player.castle,
          isSpectator: wasSpectator,
          voiceChannel: player.voiceChannel,
          timer,
        });
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      this._finalizeGuestDisconnect(player.id);
    }

    _finalizeGuestDisconnect(playerId) {
      const mp = this.app.mp;
      const world = this.app.world;
      const player = mp.getPlayer(playerId);
      if (!player) return;

      const wasSpectator = !!(player.isSpectator || player.castle === "spectator");
      const prevCastle = player.castle;
      mp.players = mp.players.filter((p) => p.id !== player.id);

      this.broadcast({
        type: "player_left",
        playerId: player.id,
        name: player.name,
        color: player.color,
        isSpectator: wasSpectator,
      });

      if (this.app.screen === "playing" && world) {
        if (wasSpectator) {
          mp.showToast(`${player.name} stopped spectating.`, "#cbd5e1", 120);
        } else if (this.onlineMode === "versus_online" && !world.matchEnd) {
          // 2v2-aware forfeit: only end match if the disconnecting player's castle now has ZERO connected players!
          const remainingSameTeam = mp.getActivePlayers().filter((p) => p.connected && p.castle === prevCastle);
          if (remainingSameTeam.length === 0) {
            const winCastle = prevCastle === "right" ? "left" : "right";
            world.matchEnd = {
              winner: winCastle,
              reason: "forfeit",
              message: `${prevCastle === "right" ? "Blue" : "Red"} Castle forfeited — ${winCastle === "right" ? "Blue" : "Red"} Wins!`,
            };
            this.broadcast({ type: "match_end", winner: winCastle, reason: "forfeit" });
            mp.showToast(`${player.name} left — Forfeit!`, "#4ade80", 260);
          } else {
            mp.showToast(`${player.name} left — teammate can claim their unit!`, player.color, 180);
          }
        } else {
          // Co-op: match continues against the computer, unit stays free & vulnerable
          mp.showToast(`${player.name} disconnected — unit is now free!`, player.color, 180);
        }
      } else {
        this._emitStatus("hosting", `${player.name} left — waiting for players...`);
      }

      if (this.onLobbyUpdate) this.onLobbyUpdate();
    }

    _findNextSlotId(asSpectator) {
      const used = new Set(this.app.mp.players.map((p) => p.id));
      if (asSpectator) {
        for (let i = 1; i <= YTK.multiplayer.MAX_SPECTATORS; i++) {
          if (!used.has(`spec${i}`)) return `spec${i}`;
        }
        return `spec${Date.now()}`;
      }
      for (let i = 2; i <= YTK.multiplayer.MAX_PLAYERS; i++) {
        if (!used.has(`p${i}`)) return `p${i}`;
      }
      return `p${this.app.mp.players.length + 1}`;
    }

    // Host-only lobby actions: switch voice mode (All-Talk vs Team-Only) and move players between Red/Blue/Spectator
    setVoiceMode(mode) {
      if (this.role !== "host") return;
      this.voiceMode = mode === "team" ? "team" : "all";
      const mp = this.app.mp;
      for (const p of mp.players) {
        p.voiceChannel = mp.getVoiceChannelFor(p, this.voiceMode);
      }
      const me = mp.getPlayer(this.myPlayerId || "p1");
      if (this.app.voice && me) {
        this.app.voice.setVoiceChannel(me.voiceChannel);
      }
      this.broadcast({
        type: "players_sync",
        voiceMode: this.voiceMode,
        players: this.serializePlayers(),
      });
      if (this.onLobbyUpdate) this.onLobbyUpdate();
    }

    assignPlayerRole(playerId, targetCastle) {
      if (this.role !== "host") return false;
      const mp = this.app.mp;
      const p = mp.getPlayer(playerId);
      if (!p) return false;
      if (targetCastle === "spectator") {
        if (this.app.world) mp.relinquish(this.app.world, p.id, "spectate");
        p.isSpectator = true;
        p.castle = "spectator";
        p.hasMouse = false;
      } else {
        const wantCastle = targetCastle === "right" ? "right" : "left";
        const activeCount = mp.getActivePlayers().filter((x) => x.id !== p.id).length;
        if (activeCount >= YTK.multiplayer.MAX_PLAYERS) {
          mp.showToast("All 4 active player slots are full!", "#fbbf24", 120);
          return false;
        }
        p.isSpectator = false;
        p.castle = wantCastle;
        p.hasMouse = true;
        if (this.app.world) {
          mp.relinquish(this.app.world, p.id, "team_change");
        }
      }
      mp.reassignTeamColors();
      for (const pl of mp.players) {
        pl.voiceChannel = mp.getVoiceChannelFor(pl, this.voiceMode);
      }
      const me = mp.getPlayer(this.myPlayerId || "p1");
      if (this.app.voice && me) {
        this.app.voice.setVoiceChannel(me.voiceChannel);
      }
      this.broadcast({
        type: "players_sync",
        voiceMode: this.voiceMode,
        players: this.serializePlayers(),
      });
      if (this.onLobbyUpdate) this.onLobbyUpdate();
      return true;
    }

    sendGameStart() {
      if (this.role !== "host" || !this.app.world) return;
      const mp = this.app.mp;
      for (const pl of mp.players) {
        pl.voiceChannel = mp.getVoiceChannelFor(pl, this.voiceMode);
      }
      const hostP = mp.getPlayer(this.myPlayerId || "p1");
      if (this.app.voice && hostP) {
        this.app.voice.setVoiceChannel(hostP.voiceChannel);
      }
      for (const [, entry] of this.connections.entries()) {
        entry.lastPropSig = "";
        entry.lastFullTick = -1;
        const player = this.app.mp.getPlayer(entry.playerId);
        if (!player) continue;
        // Auto-assign first free unit in guest's castle (skip spectators!)
        if (!player.isSpectator && player.castle !== "spectator" && !player.claimedUnitId) {
          const free = this.app.mp.getFreeUnits(this.app.world, player.castle);
          if (free.length > 0) {
            this.app.mp.requestClaim(this.app.world, player.id, free[0].slot, { silent: true });
          }
        }
        try {
          if (entry.conn && entry.conn.open) {
            entry.conn.send({
              type: "game_start",
              mode: this.onlineMode,
              voiceMode: this.voiceMode,
              settings: {
                goal: this.app.settings.goal,
                difficulty: this.app.settings.difficulty,
                team: [...this.app.settings.team],
                rightTeam: [...this.app.settings.rightTeam],
              },
              players: this.serializePlayers(),
              snapshot: this.buildSnapshotFor(player, true, entry),
            });
          }
        } catch (_) {}
      }
    }

    sendMatchEnd(winner, reason) {
      if (this.role !== "host") return;
      this.broadcast({ type: "match_end", winner, reason });
      // Keep voice connected after king_yoinked / forfeit so players can talk during Rematch!
    }

    sendVoiceState(state) {
      if (!this.isActive() || !state) return;
      const msg = {
        type: "voice_state",
        playerId: this.myPlayerId || "p1",
        inVoice: !!state.inVoice,
        muted: !!state.muted,
        voicePeerId: typeof state.voicePeerId === "string" ? state.voicePeerId : null,
        voiceChannel: state.voiceChannel || "shared",
      };
      if (this.role === "host") {
        this.broadcast(msg);
      } else if (this.hostConn && this.hostConn.open) {
        try {
          this.hostConn.send(msg);
        } catch (_) {}
      }
    }

    _startHostLoops() {
      if (this.snapshotTimer) clearInterval(this.snapshotTimer);
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

      this.snapshotTimer = setInterval(() => {
        if (this.role !== "host" || this.connections.size === 0) return;
        if (this.app.screen !== "playing" || !this.app.world) return;
        this.tickCounter += 1;
        for (const [, entry] of this.connections.entries()) {
          const player = this.app.mp.getPlayer(entry.playerId);
          if (!player || !entry.conn || !entry.conn.open) continue;
          try {
            entry.conn.send({
              type: "snapshot",
              snapshot: this.buildSnapshotFor(player, false, entry),
            });
          } catch (_) {}
        }
      }, SNAPSHOT_INTERVAL_MS);

      this.heartbeatTimer = setInterval(() => {
        if (this.role !== "host") return;
        const now = Date.now();
        for (const [peerId, entry] of Array.from(this.connections.entries())) {
          if (now - entry.lastPong > HEARTBEAT_TIMEOUT_MS) {
            this._handleGuestDisconnect(peerId);
            try {
              entry.conn.close();
            } catch (_) {}
            continue;
          }
          try {
            if (entry.conn && entry.conn.open) {
              entry.conn.send({ type: "ping", ts: now });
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

    joinRoom(roomId, displayName = "Player 2", asSpectator = false) {
      this.shutdown(false);
      if (typeof window.Peer !== "function") {
        this._emitError("PeerJS library failed to load. Check src/vendor/peerjs.min.js.");
        return;
      }

      const cleanRoom = String(roomId || "").trim().toUpperCase();
      if (!cleanRoom) {
        this._emitError("Invalid invite room code.");
        return;
      }

      this.role = "guest";
      this.roomId = cleanRoom;
      this.closedByHost = false;
      this.lastError = "";
      this._emitStatus("connecting", `Connecting to room ${cleanRoom}...`);

      try {
        this.peer = new window.Peer();
        if (this.app.voice) this.app.voice.attachPeer(this.peer);
      } catch (_) {
        this.role = "none";
        this._emitError(
          "Your network may be blocking peer-to-peer connections. Please try another network."
        );
        return;
      }

      if (this.connectTimer) clearTimeout(this.connectTimer);
      this.connectTimer = setTimeout(() => {
        if (this.role === "guest" && (!this.hostConn || !this.hostConn.open)) {
          this._emitError(
            "Connection timed out. Your network may be blocking peer-to-peer connections — please try another network."
          );
          this.shutdown(false);
        }
      }, CONNECT_TIMEOUT_MS);

      this.peer.on("open", () => {
        const targetId = ROOM_PREFIX + this.roomId;
        const conn = this.peer.connect(targetId, { reliable: true });
        this.hostConn = conn;

        conn.on("open", () => {
          try {
            conn.send({
              type: "join",
              name: (displayName || (asSpectator ? "Spectator" : "Player")).trim().slice(0, 16) || "Guest",
              asSpectator: !!asSpectator,
              reconnectToken: getOrCreateReconnectToken(),
              protocolVersion: PROTOCOL_VERSION,
            });
          } catch (_) {}
        });

        conn.on("data", (msg) => {
          if (!msg || typeof msg !== "object") return;
          this._handleGuestMessage(msg);
        });

        conn.on("close", () => {
          if (this.role === "guest" && !this.closedByHost) {
            this.closedByHost = true;
            this.shutdown(false);
            if (this.onHostEnded) this.onHostEnded("The host ended the game.");
          }
        });

        conn.on("error", () => {
          this._emitError(
            "Your network may be blocking peer-to-peer connections. Please try another network."
          );
        });
      });

      this.peer.on("error", (err) => {
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this._emitError(this._formatPeerError(err, "guest"));
        this.shutdown(false);
      });
    }

    _formatPeerError(err, side) {
      const t = err && err.type ? err.type : "";
      if (t === "unavailable-id") {
        return "Room ID was already taken. Click Retry to generate a fresh invite link.";
      }
      if (t === "peer-unavailable") {
        return "Room not found or the host closed it. Ask the host for a new invite link.";
      }
      if (t === "network" || t === "server-error" || t === "socket-error") {
        return "Could not reach the PeerJS signaling service. Check your internet connection or try another network.";
      }
      if (t === "webrtc" || t === "ssl-unavailable") {
        return "Your browser or network is blocking WebRTC peer-to-peer connections. Try another network or disable strict firewall/VPN rules.";
      }
      return side === "host"
        ? "Could not create room. Your network may be blocking peer-to-peer connections — please try another network."
        : "Could not connect to the host. Your network may be blocking peer-to-peer connections — please try another network.";
    }

    _handleGuestMessage(msg) {
      const mp = this.app.mp;

      if (msg.type === "reject") {
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this._emitError(msg.reason || "Could not join room.");
        this.shutdown(false);
        return;
      }

      if (msg.type === "welcome") {
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this.myPlayerId = msg.playerId;
        this.onlineMode = msg.mode === "versus_online" ? "versus_online" : "coop_online";
        this.voiceMode = msg.voiceMode === "team" ? "team" : "all";

        if (msg.settings) {
          this.app.settings.goal = msg.settings.goal || 3;
          this.app.settings.difficulty = msg.settings.difficulty || "Normal";
          if (Array.isArray(msg.settings.team) && msg.settings.team.length === 4) {
            this.app.settings.team = [...msg.settings.team];
          }
          if (Array.isArray(msg.settings.rightTeam) && msg.settings.rightTeam.length === 4) {
            this.app.settings.rightTeam = [...msg.settings.rightTeam];
          }
        }

        mp.initOnlineGuest(this.onlineMode, msg.players || [], this.myPlayerId);
        const me = mp.getPlayer(this.myPlayerId);
        if (this.app.voice && me) {
          this.app.voice.setVoiceChannel(me.voiceChannel || "shared");
        }

        if (msg.inMatch && msg.snapshot) {
          this.app.startOnlineGuestWorld();
          this.applySnapshot(msg.snapshot, true);
          this._emitStatus("connected", me && me.isSpectator ? "Spectating live match!" : `Joined ${this.onlineMode === "versus_online" ? "Versus" : "Co-op"} match!`);
        } else {
          const modeLabel =
            me && me.isSpectator
              ? "Spectator"
              : this.onlineMode === "versus_online"
              ? `Versus (${me && me.castle === "right" ? "Blue" : "Red"} Castle)`
              : "Co-op (Red Castle)";
          this._emitStatus("lobby", `Connected! Role: ${modeLabel} — Waiting for host to start...`);
        }
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      if (msg.type === "players_sync") {
        if (msg.voiceMode) this.voiceMode = msg.voiceMode === "team" ? "team" : "all";
        const prevMe = mp.getPlayer(this.myPlayerId);
        const prevSpec = prevMe ? !!(prevMe.isSpectator || prevMe.castle === "spectator") : false;
        const prevCastle = prevMe ? prevMe.castle : null;
        if (Array.isArray(msg.players)) {
          mp.initOnlineGuest(this.onlineMode, msg.players, this.myPlayerId);
          const me = mp.getPlayer(this.myPlayerId);
          if (this.app.voice && me) {
            this.app.voice.setVoiceChannel(me.voiceChannel || "shared");
          }
          // If the host changed our role mid-match, snap camera & toast clearly!
          if (me && this.app.world && this.app.screen === "playing") {
            const nowSpec = !!(me.isSpectator || me.castle === "spectator");
            if (nowSpec !== prevSpec || me.castle !== prevCastle) {
              this.app.world.spectateTargetId = null;
              if (nowSpec) {
                this.app.world.camX = Math.max(0, (this.app.world.width - YTK.VIEW_W) / 2);
                mp.showToast("Moved to Spectator — WASD/Arrows to pan", "#cbd5e1", 200);
              } else {
                this.app.world.camX = me.castle === "right" ? Math.max(0, this.app.world.width - YTK.VIEW_W) : 0;
                const cName = me.castle === "right" ? "Blue" : "Red";
                mp.showToast(`Moved to ${cName} Castle — press 1–4 to claim!`, me.color || "#ffd84d", 220);
              }
            }
          }
        }
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      if (msg.type === "game_start") {
        if (msg.voiceMode) this.voiceMode = msg.voiceMode === "team" ? "team" : "all";
        if (msg.settings) {
          this.app.settings.goal = msg.settings.goal || 3;
          this.app.settings.difficulty = msg.settings.difficulty || "Normal";
          if (Array.isArray(msg.settings.team) && msg.settings.team.length === 4) {
            this.app.settings.team = [...msg.settings.team];
          }
          if (Array.isArray(msg.settings.rightTeam) && msg.settings.rightTeam.length === 4) {
            this.app.settings.rightTeam = [...msg.settings.rightTeam];
          }
        }
        if (Array.isArray(msg.players)) {
          mp.initOnlineGuest(this.onlineMode, msg.players, this.myPlayerId);
        }
        const me = mp.getPlayer(this.myPlayerId);
        if (this.app.voice && me) {
          this.app.voice.setVoiceChannel(me.voiceChannel || "shared");
        }
        this.app.startOnlineGuestWorld();
        if (msg.snapshot) {
          this.applySnapshot(msg.snapshot, true);
        }
        this._emitStatus("connected", "Match started!");
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      if (msg.type === "snapshot") {
        if (msg.snapshot) this.applySnapshot(msg.snapshot, false);
        return;
      }

      if (msg.type === "claim_result") {
        const world = this.app.world;
        const p = mp.getPlayer(msg.playerId);
        if (world && msg.prevUnitId) {
          const prev = world.allPlayers.find((u) => u.id === msg.prevUnitId);
          if (prev && prev.ownerId === msg.playerId) prev.ownerId = null;
        }
        if (p) {
          p.claimedUnitId = msg.unitId || null;
          p.claimedSlotIndex = msg.slotIndex != null ? msg.slotIndex : null;
        }
        if (world && msg.unitId) {
          const u = world.allPlayers.find((x) => x.id === msg.unitId);
          if (u) u.ownerId = msg.playerId;
        }
        if (msg.playerId === this.myPlayerId && msg.unitId && YTK.audio) {
          YTK.audio.playSfx(YTK.audio.choose("sndSwordSel1", "sndArcherSel1"));
        }
        return;
      }

      if (msg.type === "claim_denied") {
        const owner = msg.ownerId ? mp.getPlayer(msg.ownerId) : null;
        mp.showToast(
          `${owner ? owner.name : "Partner"} owns Unit ${(msg.slotIndex ?? 0) + 1}!`,
          owner ? owner.color : "#ff7b7b",
          95
        );
        return;
      }

      if (msg.type === "player_joined") {
        if (!mp.getPlayer(msg.playerId)) {
          mp.players.push({
            id: msg.playerId,
            name: msg.name,
            color: msg.color,
            castle: msg.isSpectator ? "spectator" : msg.castle || "left",
            isSpectator: !!msg.isSpectator,
            inputSource: "network",
            deviceId: null,
            claimedUnitId: msg.claimedUnitId || null,
            claimedSlotIndex: msg.claimedSlotIndex ?? null,
            isLocal: false,
            isHost: msg.playerId === "p1",
            hasMouse: false,
            connected: true,
            latencyMs: 0,
            voiceChannel: msg.voiceChannel || "shared",
            inVoice: false,
            voiceMuted: false,
            voicePeerId: null,
            input: new YTK.multiplayer.PlayerInputState(),
          });
          mp.showToast(msg.isSpectator ? `${msg.name} is spectating` : `${msg.name} joined!`, msg.color, 120);
        }
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      if (msg.type === "player_reconnecting") {
        const p = mp.getPlayer(msg.playerId);
        if (p) {
          p.connected = false;
          p.reconnecting = true;
        }
        mp.showToast(`${msg.name || "Player"} lost connection — ${msg.seconds || 10}s to reconnect`, "#fbbf24", 180);
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      if (msg.type === "player_reconnected") {
        const p = mp.getPlayer(msg.playerId);
        if (p) {
          p.connected = true;
          p.reconnecting = false;
          p.claimedUnitId = msg.claimedUnitId || null;
          p.claimedSlotIndex = msg.claimedSlotIndex ?? null;
        }
        mp.showToast(`${msg.name || "Player"} reconnected!`, "#4ade80", 140);
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      if (msg.type === "player_left") {
        if (this.app.voice) this.app.voice.handleRemoteLeft(msg.playerId);
        const wasSpec = !!msg.isSpectator;
        if (this.app.world && !wasSpec) mp.relinquish(this.app.world, msg.playerId, "disconnect");
        mp.players = mp.players.filter((p) => p.id !== msg.playerId);
        mp.showToast(
          wasSpec
            ? `${msg.name || "Spectator"} stopped spectating.`
            : `${msg.name || "Player"} disconnected — unit is now free!`,
          wasSpec ? "#cbd5e1" : msg.color || "#ffd84d",
          160
        );
        if (this.onLobbyUpdate) this.onLobbyUpdate();
        return;
      }

      if (msg.type === "voice_state") {
        const p = mp.getPlayer(msg.playerId);
        if (p && !p.isLocal) {
          p.inVoice = !!msg.inVoice;
          p.voiceMuted = !!msg.muted;
          p.voicePeerId = typeof msg.voicePeerId === "string" ? msg.voicePeerId : null;
          if (typeof msg.voiceChannel === "string" && msg.voiceChannel) {
            p.voiceChannel = msg.voiceChannel;
          }
          if (this.app.voice) this.app.voice.onRemoteVoiceState(p);
          if (this.onLobbyUpdate) this.onLobbyUpdate();
        }
        return;
      }

      if (msg.type === "match_end") {
        if (msg.reason === "host_ended") {
          if (this.app.voice) this.app.voice.leaveVoice(false);
          this.closedByHost = true;
          this.shutdown(false);
          if (this.onHostEnded) this.onHostEnded("The host ended the game.");
          return;
        }
        // Keep voice active during post-game Rematch screen!
        const world = this.app.world;
        if (world) {
          const me = mp.getPlayer(this.myPlayerId);
          const isSpec = !!(me && (me.isSpectator || me.castle === "spectator"));
          const iWon = !isSpec && me && me.castle === msg.winner;
          const winLabel = msg.winner === "left" ? "RED CASTLE" : "BLUE CASTLE";
          const text =
            msg.reason === "forfeit"
              ? isSpec
                ? `${winLabel} WINS BY FORFEIT!`
                : iWon
                ? "Opponent left — You Win by Forfeit!"
                : "Match ended by forfeit."
              : isSpec
              ? `${winLabel} WINS!`
              : iWon
              ? "VICTORY!"
              : "DEFEAT!";
          world.matchEnd = { winner: msg.winner, reason: msg.reason, message: text };
        }
        return;
      }

      if (msg.type === "ping") {
        try {
          if (this.hostConn && this.hostConn.open) {
            this.hostConn.send({ type: "pong", ts: msg.ts });
          }
        } catch (_) {}
      }
    }

    // ---------- Guest Outbound Messages ----------

    sendGuestInput(inp) {
      if (this.role !== "guest" || !this.hostConn || !this.hostConn.open) return;
      this.inputSeq += 1;
      try {
        this.hostConn.send({
          type: "input",
          seq: this.inputSeq,
          left: !!inp.moveL,
          right: !!inp.moveR,
          up: !!inp.moveU,
          down: !!inp.moveD,
          jump: !!inp.moveU,
          primary: !!inp.action1hold,
          secondary: !!inp.action2hold,
          use: !!inp.use,
          pressL: !!inp.moveL2,
          pressR: !!inp.moveR2,
          pressU: !!inp.moveU2,
          pressD: !!inp.moveD2,
          pressPrimary: !!inp.action1,
          pressSecondary: !!inp.action2,
          pressUse: !!inp.use,
          mouseAction1: !!inp.mouseAction1,
          hasMouse: !!inp.hasMouse,
          mouseWorldX: Math.round(inp.mouseWorldX || 0),
          mouseWorldY: Math.round(inp.mouseWorldY || 0),
        });
      } catch (_) {}
    }

    sendClaimRequest(slotIndex) {
      if (this.role !== "guest" || !this.hostConn || !this.hostConn.open) return;
      try {
        this.hostConn.send({ type: "claim_request", slotIndex });
      } catch (_) {}
    }

    sendCycleRequest(dir) {
      if (this.role !== "guest" || !this.hostConn || !this.hostConn.open) return;
      try {
        this.hostConn.send({ type: "cycle_request", dir });
      } catch (_) {}
    }

    // ---------- Host Authoritative Snapshot Builder (Per-Player!) ----------
    // Built through buildSnapshotFor(player) so future fog-of-war / enemy hiding
    // in Versus is a tiny filter change here rather than a rewrite.
    serializePlayers() {
      return this.app.mp.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        castle: p.castle,
        isSpectator: !!(p.isSpectator || p.castle === "spectator"),
        claimedUnitId: p.claimedUnitId,
        claimedSlotIndex: p.claimedSlotIndex,
        connected: p.connected,
        reconnecting: !!p.reconnecting,
        latencyMs: p.latencyMs || 0,
        voiceChannel: p.voiceChannel || "shared",
        inVoice: !!p.inVoice,
        voiceMuted: !!p.voiceMuted,
        voicePeerId: p.voicePeerId || null,
      }));
    }

    // Delegates to World.isUnitVisibleTo so Host rendering, minimap, and guest snapshots share identical fog rules.
    _isUnitVisibleTo(world, u, viewerCastle) {
      return world.isUnitVisibleTo(u, viewerCastle);
    }

    buildSnapshotFor(player, forceFull = false, connEntry = null) {
      const w = this.app.world;
      if (!w) return null;
      const g = w.g;
      const isVsFog =
        this.onlineMode === "versus_online" &&
        player &&
        !player.isSpectator &&
        player.castle !== "spectator";
      const viewerCastle = isVsFog ? player.castle : null;

      // Precompute hidden opposing units so we can also filter projectiles fired inside fog
      const hiddenUnits = [];
      const unitsPayload = w.allPlayers.map((u) => {
        if (isVsFog && !this._isUnitVisibleTo(w, u, viewerCastle)) {
          hiddenUnits.push(u);
          return {
            id: u.id,
            castle: u.castle,
            slot: u.slot,
            kind: u.kind,
            hidden: true,
            dead: u.dead || 0,
            ownerId: u.ownerId || null,
          };
        }
        return {
          id: u.id,
          castle: u.castle,
          slot: u.slot,
          kind: u.kind,
          hidden: false,
          x: Math.round(u.x * 10) / 10,
          y: Math.round(u.y * 10) / 10,
          vx: Math.round((u.hspeed || 0) * 10) / 10,
          vy: Math.round((u.vspeed || 0) * 10) / 10,
          right: u.right,
          sprite: u.sprite,
          img: Math.round((u.imageIndex || 0) * 10) / 10,
          depth: u.depth,
          hp: u.hp,
          hpMax: u.hpMax,
          eng: Math.round(u.eng || 0),
          engMax: u.engMax || 0,
          mana: Math.round(u.mana || 0),
          manaMax: u.manaMax || 0,
          xp: u.xp || 0,
          xpMax: u.xpMax || 15,
          lvl: u.lvl || 1,
          dead: u.dead || 0,
          hurt: u.hurt || 0,
          respawnTimer: u.respawnTimer || 0,
          ownerId: u.ownerId || null,
          aim: u.aim || 0,
          arm: Math.round(u.arm || 0),
          archCharge: Math.round((u.archCharge || 0) * 10) / 10,
          mageCharge: Math.round((u.mageCharge || 0) * 10) / 10,
          mageCharging: !!u.mageCharging,
          arrow: u.arrow ?? -1,
          burden: u.burden || 0,
          climb: u.climb ? 1 : 0,
          touchDirt: u.touchDirt ? 1 : 0,
          netTrapped: u.netTrapped || 0,
          ridingBlimpIdx: u.ridingBlimp ? w.blimps.indexOf(u.ridingBlimp) : -1,
          grapple: u.grapple ? { tx: Math.round(u.grapple.tx), ty: Math.round(u.grapple.ty) } : null,
        };
      });

      const isProjNearHidden = (p) => {
        if (!isVsFog || hiddenUnits.length === 0) return false;
        if (p.ownerUnit && hiddenUnits.includes(p.ownerUnit)) return true;
        for (const hu of hiddenUnits) {
          if (Math.hypot(p.x - hu.x, p.y - hu.y) < 110) return true;
        }
        return false;
      };

      // Delta-compressed static/prop state: only transmit when changed or every FULL_KEYFRAME_TICKS
      const doorsArr = w.doors.map((d) => ({
        hp: d.hp,
        open: d.open,
        broken: d.broken,
        solid: d.solid,
        sprite: d.sprite,
        img: Math.round((d.imageIndex || 0) * 10) / 10,
      }));
      const trapdoorsArr = w.trapdoors.map((td) => ({
        open: td.open,
        solid: td.solid,
        angle: Math.round(td.angle || 0),
      }));
      const cranksArr = w.cranks.map((cr) => ({
        open: cr.open,
        crank: Math.round(cr.crank || 0),
      }));
      const torchesArr = w.torches.map((t) => ({ open: t.open }));
      const darknessArr = w.darkness.map((dk) => (dk.visible ? 1 : 0));
      const boulderObj = w.boulder
        ? {
            x: Math.round(w.boulder.x * 10) / 10,
            open: w.boulder.open,
            stop: w.boulder.stop,
            masks: w.phys.boulderMasks.map((bm) => (bm.solid ? 1 : 0)),
          }
        : null;
      const oilObj = w.oil ? { taken: w.oil.taken, hide: w.oil.hide } : null;
      const secretHealObj = w.secretHeal
        ? { x: Math.round(w.secretHeal.x), y: Math.round(w.secretHeal.baseY), taken: w.secretHeal.taken }
        : null;
      const gatorsArr = w.gators.map((ga) => Math.round(ga.y * 10) / 10);

      const propSig = JSON.stringify([doorsArr, trapdoorsArr, cranksArr, torchesArr, darknessArr, boulderObj, oilObj, secretHealObj, gatorsArr]);
      const sendProps =
        forceFull ||
        !connEntry ||
        connEntry.lastPropSig !== propSig ||
        this.tickCounter - (connEntry.lastFullTick || 0) >= FULL_KEYFRAME_TICKS;
      if (sendProps && connEntry) {
        connEntry.lastPropSig = propSig;
        connEntry.lastFullTick = this.tickCounter;
      }

      const snap = {
        tick: this.tickCounter,
        full: sendProps,
        forPlayerId: player ? player.id : null,
        g: {
          p1score: g.p1score,
          p2score: g.p2score,
          goal: g.goal,
          captureR: g.captureR,
          captureB: g.captureB,
          bridgeL: g.bridgeL,
          bridgeR: g.bridgeR,
          crankL: g.crankL,
          crankR: g.crankR,
          onscreentext: Math.round((g.onscreentext || 0) * 100) / 100,
          onscreentexttype: g.onscreentexttype || 0,
          CanOfOil: g.CanOfOil || 0,
        },
        matchEnd: w.matchEnd ? { ...w.matchEnd } : null,
        players: this.serializePlayers(),
        units: unitsPayload,
        enemies: w.enemies.map((e) => ({
          kind: e.kind,
          x: Math.round(e.x * 10) / 10,
          y: Math.round(e.y * 10) / 10,
          right: e.right,
          sprite: e.sprite,
          img: Math.round((e.imageIndex || 0) * 10) / 10,
          hp: e.hp,
          hpmax: e.hpmax,
          dead: e.dead,
          burn: e.burn || 0,
          block: e.block || 0,
          names2: e.names2 || 0,
          rot: Math.round((e.rot ?? 1) * 100) / 100,
          drawScale: e.drawScale || 1,
          shootCooldown: e.shootCooldown || 0,
        })),
        kings: {
          r: w.kingR
            ? {
                x: Math.round(w.kingR.x * 10) / 10,
                y: Math.round(w.kingR.y * 10) / 10,
                sprite: w.kingR.sprite,
                img: Math.round((w.kingR.imageIndex || 0) * 10) / 10,
                right: w.kingR.right,
                walk: w.kingR.walk,
                depth: w.kingR.depth,
              }
            : null,
          b: w.kingB
            ? {
                x: Math.round(w.kingB.x * 10) / 10,
                y: Math.round(w.kingB.y * 10) / 10,
                sprite: w.kingB.sprite,
                img: Math.round((w.kingB.imageIndex || 0) * 10) / 10,
                right: w.kingB.right,
                walk: w.kingB.walk,
                depth: w.kingB.depth,
              }
            : null,
        },
        blimps: w.blimps.map((bl) => ({
          x: Math.round(bl.x * 10) / 10,
          y: Math.round(bl.y * 10) / 10,
          dx: Math.round((bl.dx || 0) * 10) / 10,
          dy: Math.round((bl.dy || 0) * 10) / 10,
          high: bl.high || 0,
          hp: bl.hp ?? 3,
          cargoLeft: bl.cargoLeft ?? 3,
          repairTimer: bl.repairTimer || 0,
        })),
        windGust: w.windGust
          ? { x: Math.round(w.windGust.x), dir: w.windGust.dir }
          : null,
        cargos: w.cargos.slice(0, 12).map((cg) => ({
          x: Math.round(cg.x),
          y: Math.round(cg.y),
          angle: Math.round(cg.angle || 0),
          dead: cg.dead || 0,
          explodeTimer: cg.explodeTimer || 0,
        })),
        stalactites: w.stalactites.map((st) => ({
          y: Math.round(st.y),
          state: st.state || 0,
        })),
        smokeCache: w.smokeCache
          ? { state: w.smokeCache.state, hp: w.smokeCache.hp }
          : null,
        smokeClouds: w.smokeClouds.slice(0, 8).map((sc) => ({
          x: Math.round(sc.x),
          y: Math.round(sc.y),
          timer: sc.timer,
        })),
        pProj: w.playerProjectiles
          .filter((p) => p.kind !== "oAttkMask" && !isProjNearHidden(p))
          .slice(0, 60)
          .map((p) => ({
            kind: p.kind,
            sprite: p.sprite,
            x: Math.round(p.x * 10) / 10,
            y: Math.round(p.y * 10) / 10,
            sx: p.sx,
            sy: p.sy,
            angle: Math.round((p.angle || 0) * 10) / 10,
            attktype: p.attktype || 0,
            rot: Math.round((p.rot ?? 1) * 100) / 100,
          })),
        eProj: w.enemyProjectiles
          .filter((p) => p.kind !== "oEAttk")
          .slice(0, 40)
          .map((p) => ({
            kind: p.kind,
            sprite: p.sprite,
            x: Math.round(p.x * 10) / 10,
            y: Math.round(p.y * 10) / 10,
            angle: Math.round((p.angle || 0) * 10) / 10,
            dead: p.dead || 0,
            alarm0: p.alarm0 || 0,
          })),
        dummyArrows: w.dummyArrows.slice(-30).map((da) => ({
          x: Math.round(da.x),
          y: Math.round(da.y),
          sprite: da.sprite,
          angle: Math.round((da.angle || 0) * 10) / 10,
          rot: Math.round((da.rot ?? 1) * 100) / 100,
        })),
        xpFloats: w.xpFloats.slice(-16).map((xf) => ({
          x: Math.round(xf.x),
          y: Math.round(xf.y),
          alpha: Math.round((xf.alpha ?? 1) * 100) / 100,
        })),
      };

      if (sendProps) {
        snap.doors = doorsArr;
        snap.trapdoors = trapdoorsArr;
        snap.cranks = cranksArr;
        snap.torches = torchesArr;
        snap.darkness = darknessArr;
        snap.boulder = boulderObj;
        snap.oil = oilObj;
        snap.secretHeal = secretHealObj;
        snap.gators = gatorsArr;
      }
      return snap;
    }

    // ---------- Guest Snapshot Application, Interpolation & Local Reconciliation ----------

    applySnapshot(snap, snapImmediate = false) {
      const w = this.app.world;
      const mp = this.app.mp;
      if (!w || !snap) return;

      if (snap.g) {
        Object.assign(w.g, snap.g);
      }
      if (snap.matchEnd) {
        w.matchEnd = snap.matchEnd;
      }

      if (Array.isArray(snap.players)) {
        const aliveIds = new Set(snap.players.map((sp) => sp.id));
        mp.players = mp.players.filter((p) => aliveIds.has(p.id));
        for (const sp of snap.players) {
          let localP = mp.getPlayer(sp.id);
          if (!localP) {
            const isMe = sp.id === this.myPlayerId;
            const inp = new YTK.multiplayer.PlayerInputState();
            inp.hasMouse = isMe;
            localP = {
              id: sp.id,
              name: sp.name,
              color: sp.color,
              castle: sp.isSpectator ? "spectator" : sp.castle,
              isSpectator: !!(sp.isSpectator || sp.castle === "spectator"),
              inputSource: isMe ? "online_local" : "network",
              deviceId: null,
              claimedUnitId: sp.claimedUnitId || null,
              claimedSlotIndex: sp.claimedSlotIndex ?? null,
              isLocal: isMe,
              isHost: sp.id === "p1",
              hasMouse: isMe && !sp.isSpectator,
              connected: !!sp.connected,
              latencyMs: sp.latencyMs || 0,
              voiceChannel: sp.voiceChannel || "shared",
              inVoice: !!sp.inVoice,
              voiceMuted: !!sp.voiceMuted,
              voicePeerId: sp.voicePeerId || null,
              input: inp,
            };
            mp.players.push(localP);
          } else {
            localP.name = sp.name;
            localP.color = sp.color;
            localP.castle = sp.isSpectator ? "spectator" : sp.castle;
            localP.isSpectator = !!(sp.isSpectator || sp.castle === "spectator");
            localP.hasMouse = localP.isLocal && !localP.isSpectator;
            localP.claimedUnitId = sp.claimedUnitId || null;
            localP.claimedSlotIndex = sp.claimedSlotIndex ?? null;
            localP.connected = !!sp.connected;
            localP.latencyMs = sp.latencyMs || 0;
            localP.voiceChannel = sp.voiceChannel || "shared";
            localP.inVoice = !!sp.inVoice;
            localP.voiceMuted = !!sp.voiceMuted;
            localP.voicePeerId = sp.voicePeerId || null;
          }
        }
        mp.players.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      }

      const myPlayer = mp.getPlayer(this.myPlayerId);
      const myUnitId = myPlayer ? myPlayer.claimedUnitId : null;

      if (Array.isArray(snap.units)) {
        for (const su of snap.units) {
          const u = w.allPlayers.find((x) => x.id === su.id);
          if (!u) continue;
          if (su.hidden) {
            u.netHidden = true;
            u.netHasTarget = false;
            u.dead = su.dead || 0;
            u.ownerId = su.ownerId || null;
            continue;
          }
          u.netHidden = false;
          const isMine = u.id === myUnitId;
          u.netTargetX = su.x;
          u.netTargetY = su.y;
          u.netHasTarget = true;

          if (snapImmediate || Math.hypot(su.x - u.x, su.y - u.y) > 96) {
            u.x = su.x;
            u.y = su.y;
          } else if (isMine) {
            // Reconcile local guest prediction smoothly without snapping small latency jitter
            const err = Math.hypot(su.x - u.x, su.y - u.y);
            if (err > 56) {
              u.x = su.x;
              u.y = su.y;
            } else if (err > 4) {
              u.x += (su.x - u.x) * 0.25;
              u.y += (su.y - u.y) * 0.25;
            }
          }

          u.hspeed = su.vx;
          u.vspeed = su.vy;
          u.right = su.right;
          u.sprite = su.sprite;
          u.imageIndex = su.img;
          u.depth = su.depth;
          u.hp = su.hp;
          u.hpMax = su.hpMax;
          u.eng = su.eng;
          u.engMax = su.engMax;
          u.mana = su.mana;
          u.manaMax = su.manaMax;
          u.xp = su.xp;
          u.xpMax = su.xpMax;
          u.lvl = su.lvl;
          u.dead = su.dead;
          u.hurt = su.hurt;
          u.respawnTimer = su.respawnTimer;
          u.ownerId = su.ownerId;
          u.aim = su.aim;
          u.arm = su.arm;
          u.archCharge = su.archCharge;
          u.mageCharge = su.mageCharge;
          u.mageCharging = su.mageCharging;
          u.arrow = su.arrow;
          u.burden = su.burden;
          u.climb = !!su.climb;
          u.touchDirt = !!su.touchDirt;
          u.netTrapped = su.netTrapped || 0;
          u.ridingBlimp = su.ridingBlimpIdx >= 0 ? w.blimps[su.ridingBlimpIdx] || null : null;
          u.grapple = su.grapple || null;
        }
      }

      // Enemies (synced as lightweight renderable snapshots on guest)
      if (Array.isArray(snap.enemies)) {
        const E = YTK.entities;
        while (w.enemies.length > snap.enemies.length) w.enemies.pop();
        for (let i = 0; i < snap.enemies.length; i++) {
          const se = snap.enemies[i];
          let e = w.enemies[i];
          if (!e || e.kind !== se.kind) {
            e = new E.Enemy(se.kind, se.x, se.y);
            w.enemies[i] = e;
            e.netTargetX = se.x;
            e.netTargetY = se.y;
            e.netHasTarget = true;
          } else {
            e.netTargetX = se.x;
            e.netTargetY = se.y;
            e.netHasTarget = true;
            if (snapImmediate || Math.hypot(se.x - e.x, se.y - e.y) > 96) {
              e.x = se.x;
              e.y = se.y;
            }
          }
          e.right = se.right;
          e.sprite = se.sprite;
          e.imageIndex = se.img;
          e.hp = se.hp;
          e.hpmax = se.hpmax;
          e.dead = se.dead;
          e.burn = se.burn;
          e.block = se.block;
          e.names2 = se.names2;
          e.rot = se.rot;
          e.drawScale = se.drawScale || 1;
          e.shootCooldown = se.shootCooldown;
        }
      }

      // Kings
      if (snap.kings) {
        const E = YTK.entities;
        const syncKing = (key, kind, data) => {
          if (!data) {
            w[key] = null;
            return;
          }
          if (!w[key]) {
            w[key] = new E.King(kind, data.x, data.y);
          }
          const k = w[key];
          k.netTargetX = data.x;
          k.netTargetY = data.y;
          k.netHasTarget = true;
          if (snapImmediate || Math.hypot(data.x - k.x, data.y - k.y) > 96) {
            k.x = data.x;
            k.y = data.y;
          }
          k.sprite = data.sprite;
          k.imageIndex = data.img;
          k.right = data.right;
          k.walk = data.walk;
          k.depth = data.depth;
        };
        syncKing("kingR", "oKingR", snap.kings.r);
        syncKing("kingB", "oKingB", snap.kings.b);
      }

      // Blimps, Doors, Trapdoors, Cranks, Torches, Darkness, Boulder, Oil, Gators
      if (Array.isArray(snap.blimps)) {
        snap.blimps.forEach((sb, i) => {
          const bl = w.blimps[i];
          if (!bl) return;
          bl.netTargetX = sb.x;
          bl.netTargetY = sb.y;
          bl.netHasTarget = true;
          if (snapImmediate || Math.hypot(sb.x - bl.x, sb.y - bl.y) > 120) {
            bl.x = sb.x;
            bl.y = sb.y;
          }
          bl.dx = sb.dx;
          bl.dy = sb.dy;
          bl.high = sb.high;
          if (sb.hp != null) bl.hp = sb.hp;
          if (sb.cargoLeft != null) bl.cargoLeft = sb.cargoLeft;
          if (sb.repairTimer != null) bl.repairTimer = sb.repairTimer;
        });
      }
      if (snap.windGust && w.windGust) {
        w.windGust.x = snap.windGust.x;
        w.windGust.dir = snap.windGust.dir;
      }
      if (Array.isArray(snap.cargos)) {
        w.cargos = snap.cargos.map((sc) => {
          const cg = new YTK.entities.BlimpCargo(sc.x, sc.y);
          cg.angle = sc.angle;
          cg.dead = sc.dead;
          cg.explodeTimer = sc.explodeTimer;
          return cg;
        });
      }
      if (Array.isArray(snap.stalactites)) {
        snap.stalactites.forEach((ss, i) => {
          if (w.stalactites[i]) {
            w.stalactites[i].y = ss.y;
            w.stalactites[i].state = ss.state;
          }
        });
      }
      if (snap.smokeCache && w.smokeCache) {
        w.smokeCache.state = snap.smokeCache.state;
        w.smokeCache.hp = snap.smokeCache.hp;
      }
      if (Array.isArray(snap.smokeClouds)) {
        w.smokeClouds = snap.smokeClouds.map((sc) => {
          const c = new YTK.entities.SmokeCloud(sc.x, sc.y);
          c.timer = sc.timer;
          return c;
        });
      }
      if (Array.isArray(snap.doors)) {
        snap.doors.forEach((sd, i) => {
          const d = w.doors[i];
          if (!d) return;
          d.hp = sd.hp;
          d.open = sd.open;
          d.broken = sd.broken;
          d.solid = sd.solid;
          d.sprite = sd.sprite;
          d.imageIndex = sd.img;
        });
      }
      if (Array.isArray(snap.trapdoors)) {
        snap.trapdoors.forEach((st, i) => {
          const td = w.trapdoors[i];
          if (!td) return;
          td.open = st.open;
          td.solid = st.solid;
          td.angle = st.angle;
        });
      }
      if (Array.isArray(snap.cranks)) {
        snap.cranks.forEach((sc, i) => {
          const cr = w.cranks[i];
          if (!cr) return;
          cr.open = sc.open;
          cr.crank = sc.crank;
        });
      }
      if (Array.isArray(snap.torches)) {
        snap.torches.forEach((st, i) => {
          if (w.torches[i]) w.torches[i].open = st.open;
        });
      }
      if (Array.isArray(snap.darkness)) {
        snap.darkness.forEach((vis, i) => {
          if (w.darkness[i]) w.darkness[i].visible = !!vis;
        });
      }
      if (snap.boulder && w.boulder) {
        w.boulder.x = snap.boulder.x;
        w.boulder.open = snap.boulder.open;
        w.boulder.stop = snap.boulder.stop;
        if (Array.isArray(snap.boulder.masks)) {
          snap.boulder.masks.forEach((m, i) => {
            if (w.phys.boulderMasks[i]) w.phys.boulderMasks[i].solid = !!m;
          });
        }
      }
      if (snap.oil && w.oil) {
        w.oil.taken = snap.oil.taken;
        w.oil.hide = snap.oil.hide;
      }
      if (snap.secretHeal) {
        if (!w.secretHeal) {
          w.secretHeal = new YTK.entities.HealElixir(snap.secretHeal.x, snap.secretHeal.y);
          // Only burst bats when the elixir is still freshly uncollected (never replay for late joiners)
          if (snap.secretHeal.taken === 0 && !snapImmediate) {
            w.spawnBatSwarm();
          }
        }
        w.secretHeal.taken = snap.secretHeal.taken;
      }
      if (Array.isArray(snap.gators)) {
        snap.gators.forEach((gy, i) => {
          if (w.gators[i]) w.gators[i].y = gy;
        });
      }

      // Drawbridges mirror g.bridgeL / g.bridgeR directly on guest ticks
      if (Array.isArray(snap.pProj)) {
        const E = YTK.entities;
        w.playerProjectiles = snap.pProj.map((sp) => {
          const o = new E.PlayerAttackObj(sp.kind, sp.x, sp.y);
          o.sprite = sp.sprite;
          o.sx = sp.sx;
          o.sy = sp.sy;
          o.angle = sp.angle;
          o.attktype = sp.attktype;
          o.rot = sp.rot;
          return o;
        });
      }
      if (Array.isArray(snap.eProj)) {
        const E = YTK.entities;
        w.enemyProjectiles = snap.eProj.map((sp) => {
          const o = new E.EnemyAttackObj(sp.kind, sp.x, sp.y);
          o.sprite = sp.sprite;
          o.angle = sp.angle;
          o.dead = sp.dead;
          o.alarm0 = sp.alarm0;
          return o;
        });
      }
      if (Array.isArray(snap.dummyArrows)) {
        w.dummyArrows = snap.dummyArrows.map((da) => ({
          x: da.x,
          y: da.y,
          sprite: da.sprite,
          angle: da.angle,
          rot: da.rot,
          depth: 70,
          draw(r) {
            r.drawSpriteExt(this.sprite, 0, this.x, this.y, 1, 1, this.angle, null, Math.min(1, this.rot));
          },
        }));
      }
      if (Array.isArray(snap.xpFloats)) {
        w.xpFloats = snap.xpFloats.map((xf) => ({
          x: xf.x,
          y: xf.y,
          alpha: xf.alpha,
          depth: -120,
          draw(r) {
            r.drawSpriteExt("sXP", 0, this.x, this.y, 1, 1, 0, null, Math.max(0, this.alpha));
          },
        }));
      }
    }

    // Per-frame smooth interpolation for remote entities + immediate prediction for guest's own unit
    stepGuestVisuals(world) {
      const mp = this.app.mp;
      const myPlayer = mp.getPlayer(this.myPlayerId);
      const myUnit = myPlayer ? mp.getClaimedUnit(world, myPlayer) : null;

      // 1. Lightweight local movement + jump/gravity prediction on guest's own unit so controls feel instant
      if (myUnit && myUnit.dead === 0 && !myUnit.netHidden && !(myUnit.netTrapped > 0) && myPlayer && myPlayer.input) {
        const inp = myPlayer.input;
        const dx = (inp.moveR ? 1 : 0) - (inp.moveL ? 1 : 0);
        if (!myUnit.ridingBlimp) {
          if (dx !== 0) {
            const spd = Math.max(2, (myUnit.spd || 6) - (myUnit.burden || 0)) * (inp.action2hold && myUnit.kind === "oMSM" ? 1.25 : 1);
            world.phys.walkHorizontal(myUnit, dx * spd, 6, true);
            myUnit.right = dx;
          }
          const onFloor = world.phys.isOnFloor(myUnit.maskSprite, myUnit.x, myUnit.y, 1, 1, myUnit.vspeed || 0, true);
          if (inp.moveU2 && onFloor && !myUnit.climb) {
            myUnit.vspeed = -15;
          }
          if (!myUnit.climb) {
            if (!onFloor || (myUnit.vspeed || 0) < 0) {
              myUnit.vspeed = Math.min(18, (myUnit.vspeed || 0) + 0.8);
              const ny = myUnit.y + myUnit.vspeed;
              if (myUnit.vspeed > 0 && world.phys.isOnFloor(myUnit.maskSprite, myUnit.x, ny, 1, 1, myUnit.vspeed, true)) {
                myUnit.vspeed = 0;
              } else if (
                myUnit.vspeed < 0 &&
                world.phys.collidesSolid(myUnit.maskSprite, myUnit.x, ny, 1, 1, { includeGhost: false })
              ) {
                myUnit.vspeed = 0;
              } else {
                myUnit.y = ny;
              }
            } else {
              myUnit.vspeed = 0;
            }
          }
        }
        // Soft reconciliation toward authoritative snapshot target
        if (myUnit.netHasTarget) {
          const errX = myUnit.netTargetX - myUnit.x;
          const errY = myUnit.netTargetY - myUnit.y;
          myUnit.x += Math.abs(errX) > 48 ? errX : errX * 0.28;
          myUnit.y += Math.abs(errY) > 48 ? errY : errY * 0.35;
        }
      }

      // 2. Interpolate remote units, enemies, kings, and blimps smoothly between 25 Hz snapshots
      const interp = (ent, rate = 0.38) => {
        if (!ent || !ent.netHasTarget) return;
        const dx = ent.netTargetX - ent.x;
        const dy = ent.netTargetY - ent.y;
        ent.x += Math.abs(dx) > 96 ? dx : dx * rate;
        ent.y += Math.abs(dy) > 96 ? dy : dy * rate;
      };

      for (const u of world.allPlayers) {
        if (u !== myUnit) interp(u, 0.42);
      }
      for (const e of world.enemies) interp(e, 0.42);
      interp(world.kingR, 0.45);
      interp(world.kingB, 0.45);
      for (const bl of world.blimps) interp(bl, 0.35);

      // Update local drawbridge angles smoothly (visual only — never mutate g.bridgeL/R or play sndBridge on guests!)
      for (const br of world.bridges) br.stepVisual(world);
      for (const t of world.torches) t.index += 0.2;
      for (const fl of world.flags) fl.step();
      if (world.secretHeal && world.secretHeal.taken === 0) world.secretHeal.phase += 0.08;
      if (world.smokeCache) world.smokeCache.phase += 0.09;
      if (world.windGust) world.windGust.phase += 0.14;
      for (let i = world.bats.length - 1; i >= 0; i--) {
        world.bats[i].step();
        if (world.bats[i].destroy) world.bats.splice(i, 1);
      }
      for (const a of world.roomAssets) {
        if (a.anim) a.frame = (a.frame + a.fps / 60) % a.frameCount;
      }
      world.cloudAlarm--;
      if (world.cloudAlarm <= 0) {
        world.cloudAlarm = 200;
        world.clouds.push(new YTK.entities.Cloud(world.width, 10 + Math.random() * 790));
      }
      for (let i = world.clouds.length - 1; i >= 0; i--) {
        world.clouds[i].step();
        if (world.clouds[i].destroy) world.clouds.splice(i, 1);
      }

      // Fade castle/roof/tree/dirt overlays:
      // Spectators see inside BOTH castles and underground tunnel; players only fade for their own castle.
      // Recompute touchDirt locally for our castle units so underground dirt ALWAYS reveals smoothly on guests!
      const isSpec = !!(myPlayer && (myPlayer.isSpectator || myPlayer.castle === "spectator"));
      const myCastle = myPlayer ? myPlayer.castle : "left";
      for (const u of world.allPlayers) {
        if (!isSpec && u.castle !== myCastle) continue;
        if (u.dead !== 0 || u.netHidden) {
          u.touchDirt = false;
          continue;
        }
        const box = u.getBox();
        let inDirt = false;
        for (const d of world.dirtOverlays) {
          if (YTK.physics.boxesOverlap(box, d.box)) {
            inDirt = true;
            break;
          }
        }
        u.touchDirt = inDirt;
      }
      const localTeamView = isSpec
        ? world
        : {
            allPlayers: world.allPlayers.filter((u) => u.castle === myCastle),
            castleL: world.castleL,
            castleR: world.castleR,
          };
      for (const ov of world.overlays) ov.step(localTeamView);
    }

    // ---------- Clean Shutdown ----------

    shutdown(notifyHostEnded = false) {
      if (this.snapshotTimer) {
        clearInterval(this.snapshotTimer);
        this.snapshotTimer = null;
      }
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }

      if (this.app.voice) {
        this.app.voice.leaveVoice(false);
        this.app.voice.detachPeer();
      }

      if (notifyHostEnded && this.role === "host") {
        this.broadcast({ type: "match_end", winner: null, reason: "host_ended" });
      }

      for (const [, entry] of this.connections.entries()) {
        try {
          entry.conn.close();
        } catch (_) {}
      }
      this.connections.clear();
      for (const [, g] of this.reconnectGrace.entries()) {
        if (g.timer) clearTimeout(g.timer);
      }
      this.reconnectGrace.clear();

      if (this.hostConn) {
        try {
          this.hostConn.close();
        } catch (_) {}
        this.hostConn = null;
      }
      if (this.peer) {
        try {
          this.peer.destroy();
        } catch (_) {}
        this.peer = null;
      }

      this.role = "none";
      this.roomId = null;
      this.myPlayerId = null;
      this.inputSeq = 0;
      this.statusState = "idle";
      this.statusMessage = "";
    }

    _emitStatus(state, message) {
      this.statusState = state;
      this.statusMessage = message || "";
      if (this.onStatusChange) this.onStatusChange(state, message);
    }

    _emitError(message) {
      this.lastError = message;
      this.statusState = "error";
      this.statusMessage = message;
      if (this.onError) this.onError(message);
    }
  }

  YTK.NetworkManager = NetworkManager;
})();
