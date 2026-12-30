// Yoink The King — Peer-to-Peer Voice Chat (Step 2: Controls, PTT, Listen-Only, Per-Player Volume & Preferences)
// Reuses the existing PeerJS Peer instance and data channel (no extra servers, no recording, no CDNs).
// Audio flows directly between browsers via PeerJS WebRTC media calls.
// Local speaking indicators use AnalyserNode volume thresholding (zero extra network traffic).
(function () {
  "use strict";

  const YTK = (window.YTK = window.YTK || {});

  const STORAGE_KEY = "ytk_voice_v1";
  const SPEAK_RMS_THRESHOLD = 0.032; // Normalized 0..1 RMS threshold for speaking highlight
  const SPEAK_HOLD_MS = 260; // Keep indicator lit briefly between syllables

  function createDefaultPrefs() {
    return {
      defaultMuted: false, // Join muted by default (user preference)
      pttEnabled: false, // Push-to-talk off by default (open mic w/ mute toggle)
      pttKey: "KeyV", // Unused default keyboard hold key
      muteKey: "KeyB", // Unused default keyboard mute/unmute toggle
      pttGamepadBtn: "btn:6", // Unused L2 / LT bonus gamepad hold button
      peerVolumes: {}, // remotePlayerId -> 0..1
      peerMuted: {}, // remotePlayerId -> boolean
      micDeviceId: "", // "" = browser default microphone
    };
  }

  class VoiceManager {
    constructor(app) {
      this.app = app;
      this.peer = null;
      this._peerBound = null;
      this._callHandler = (call) => this._handleIncomingCall(call);

      this.prefs = this.loadPrefs();
      this.inVoice = false;
      this.listenOnly = false;
      this.muted = false; // Manual mute flag
      this.pttHeld = false; // Live push-to-talk hold state
      this.lastSentEffectiveMuted = null;
      this.joining = false;
      this.voiceChannel = "shared"; // Future 2v2 team-only voice hooks onto this field

      this.localStream = null;
      this._silentNodes = null; // { osc, gain, dest } for listen-only silent stream cleanup
      this.calls = new Map(); // remotePlayerId -> MediaConnection
      this.audioEls = new Map(); // remotePlayerId -> HTMLAudioElement
      this.analysers = new Map(); // playerId -> { analyser, data, source }
      this.speakingUntil = new Map(); // playerId -> timestamp ms
      this.audioInputs = []; // Enumerated audioinput devices
      this.audioCtx = null;
      this.meterTimer = null;
      this.autoplayBlocked = false;
      this.statusMessage = "";
      this.statusIsError = false;
      this.audioContainer = null;

      this.onStateChange = null; // UI refresh callback wired in GameApp

      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        this.refreshAudioInputs();
        try {
          navigator.mediaDevices.addEventListener?.("devicechange", () => {
            this.refreshAudioInputs();
          });
        } catch (_) {}
      }
    }

    // ---------- Preferences Persistence (localStorage) ----------
    // Note: preferences never auto-join voice on room entry. Joining voice is always a click.

    loadPrefs() {
      const defaults = createDefaultPrefs();
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return defaults;
        const saved = JSON.parse(raw);
        if (typeof saved.defaultMuted === "boolean") defaults.defaultMuted = saved.defaultMuted;
        if (typeof saved.pttEnabled === "boolean") defaults.pttEnabled = saved.pttEnabled;
        if (typeof saved.pttKey === "string") defaults.pttKey = saved.pttKey;
        if (typeof saved.muteKey === "string") defaults.muteKey = saved.muteKey;
        if (typeof saved.pttGamepadBtn === "string") defaults.pttGamepadBtn = saved.pttGamepadBtn;
        if (typeof saved.micDeviceId === "string") defaults.micDeviceId = saved.micDeviceId;
        if (saved.peerVolumes && typeof saved.peerVolumes === "object") {
          for (const [k, v] of Object.entries(saved.peerVolumes)) {
            if (typeof v === "number" && Number.isFinite(v)) {
              defaults.peerVolumes[k] = Math.max(0, Math.min(1, v));
            }
          }
        }
        if (saved.peerMuted && typeof saved.peerMuted === "object") {
          for (const [k, v] of Object.entries(saved.peerMuted)) {
            defaults.peerMuted[k] = !!v;
          }
        }
      } catch (_) {}
      return defaults;
    }

    savePrefs() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.prefs));
      } catch (_) {}
    }

    resetPrefs() {
      const prevVols = this.prefs.peerVolumes;
      const prevMutes = this.prefs.peerMuted;
      this.prefs = createDefaultPrefs();
      this.prefs.peerVolumes = prevVols || {};
      this.prefs.peerMuted = prevMutes || {};
      this.savePrefs();
      this._syncEffectiveMute(true);
      this._emitChange();
    }

    async refreshAudioInputs() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        this.audioInputs = [];
        return this.audioInputs;
      }
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        this.audioInputs = list.filter((d) => d.kind === "audioinput");
        this._emitChange();
      } catch (_) {
        this.audioInputs = [];
      }
      return this.audioInputs;
    }

    setDefaultMuted(val) {
      this.prefs.defaultMuted = !!val;
      this.savePrefs();
      this._emitChange();
    }

    setPttEnabled(val) {
      this.prefs.pttEnabled = !!val;
      this.pttHeld = false;
      this.savePrefs();
      this._syncEffectiveMute(true);
      this._emitChange();
    }

    setPttKey(code) {
      this.prefs.pttKey = code || "";
      this.savePrefs();
      this._emitChange();
    }

    setMuteKey(code) {
      this.prefs.muteKey = code || "";
      this.savePrefs();
      this._emitChange();
    }

    setPttGamepadBtn(token) {
      this.prefs.pttGamepadBtn = token || "";
      this.savePrefs();
      this._emitChange();
    }

    async setMicDeviceId(deviceId) {
      this.prefs.micDeviceId = deviceId || "";
      this.savePrefs();
      if (this.inVoice && !this.listenOnly) {
        await this._switchMicrophone(this.prefs.micDeviceId);
      }
      this._emitChange();
    }

    getPeerVolume(playerId) {
      const v = this.prefs.peerVolumes[playerId];
      return typeof v === "number" ? v : 1;
    }

    isPeerMuted(playerId) {
      return !!this.prefs.peerMuted[playerId];
    }

    setPeerVolume(playerId, vol) {
      const clamped = Math.max(0, Math.min(1, Number(vol)));
      this.prefs.peerVolumes[playerId] = Number.isFinite(clamped) ? clamped : 1;
      const el = this.audioEls.get(playerId);
      if (el) el.volume = this.prefs.peerVolumes[playerId];
      this.savePrefs();
    }

    setPeerMuted(playerId, muted) {
      this.prefs.peerMuted[playerId] = !!muted;
      const el = this.audioEls.get(playerId);
      if (el) el.muted = this.prefs.peerMuted[playerId];
      this.savePrefs();
      this._emitChange();
    }

    // ---------- PeerJS Lifecycle ----------

    _ensureAudioContainer() {
      if (!this.audioContainer) {
        this.audioContainer = document.getElementById("voice-audio-bin") || document.body;
      }
      return this.audioContainer;
    }

    _ensureAudioCtx() {
      if (!this.audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          this.audioCtx = new AC();
        } catch (_) {
          return null;
        }
      }
      if (this.audioCtx && this.audioCtx.state === "suspended") {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    }

    attachPeer(peer) {
      if (this._peerBound && this._peerBound !== peer) {
        try {
          this._peerBound.off("call", this._callHandler);
        } catch (_) {}
      }
      this.peer = peer || null;
      this._peerBound = peer || null;
      if (this.peer) {
        this.peer.on("call", this._callHandler);
      }
    }

    detachPeer() {
      if (this._peerBound) {
        try {
          this._peerBound.off("call", this._callHandler);
        } catch (_) {}
      }
      this._peerBound = null;
      this.peer = null;
    }

    isEffectivelyMuted() {
      if (!this.inVoice || this.listenOnly) return true;
      if (this.muted) return true;
      if (this.prefs.pttEnabled && !this.pttHeld) return true;
      return false;
    }

    getStateLabel() {
      if (this.joining) return "Joining voice...";
      if (!this.inVoice) return "Not in voice";
      if (this.listenOnly) return "Listen-Only";
      if (this.muted) return "In voice (Muted)";
      if (this.prefs.pttEnabled && !this.pttHeld) return "In voice (PTT Idle)";
      return "In voice (Live)";
    }

    getMyPlayer() {
      const mp = this.app && this.app.mp;
      const net = this.app && this.app.net;
      if (!mp || !net) return null;
      return mp.getPlayer(net.myPlayerId || "p1");
    }

    isSpeaking(playerId) {
      const mp = this.app && this.app.mp;
      const p = mp ? mp.getPlayer(playerId) : null;
      if (!p || !p.inVoice || p.voiceMuted) return false;
      if (!p.isLocal && this.isPeerMuted(playerId)) return false;
      return (this.speakingUntil.get(playerId) || 0) > performance.now();
    }

    isOtherVoiceAvailable() {
      const mp = this.app && this.app.mp;
      const net = this.app && this.app.net;
      if (!mp || !net || !net.isActive()) return false;
      return mp.players.some((p) => !p.isLocal && p.connected && p.inVoice);
    }

    // ---------- Join / Listen-Only / Mic Switching ----------

    _createSilentStream() {
      const ctx = this._ensureAudioCtx();
      if (!ctx || !ctx.createMediaStreamDestination) return null;
      try {
        const dest = ctx.createMediaStreamDestination();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        this._silentNodes = { osc, gain, dest };
        return dest.stream;
      } catch (_) {
        return null;
      }
    }

    _cleanupSilentNodes() {
      if (!this._silentNodes) return;
      try {
        this._silentNodes.osc.stop();
      } catch (_) {}
      try {
        this._silentNodes.osc.disconnect();
        this._silentNodes.gain.disconnect();
      } catch (_) {}
      this._silentNodes = null;
    }

    _buildAudioConstraints(deviceId) {
      const audio = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      };
      if (deviceId) {
        audio.deviceId = { ideal: deviceId };
      }
      return { audio, video: false };
    }

    // Only ever invoked directly from the user clicking "Join Voice" or "Listen-Only"
    async joinVoice(opts = {}) {
      const wantListenOnly = !!opts.listenOnly;
      const net = this.app && this.app.net;
      const mp = this.app && this.app.mp;
      if (!net || !net.isActive() || !this.peer || this.peer.destroyed) {
        this._setStatus("Voice is only available inside an active online room.", true);
        return false;
      }
      if (this.inVoice && this.listenOnly && !wantListenOnly) {
        return this.enableMicFromListenOnly();
      }
      if (this.inVoice || this.joining) return this.inVoice;

      this.joining = true;
      this._ensureAudioCtx();
      let stream = null;

      if (wantListenOnly) {
        stream = this._createSilentStream();
        if (!stream) {
          this.joining = false;
          this._setStatus("Could not initialize listen-only audio in this browser.", true);
          return false;
        }
        this.listenOnly = true;
        this.muted = true;
      } else {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          this.joining = false;
          this._setStatus("Microphone unavailable. You can join Listen-Only or keep playing normally.", true);
          return false;
        }
        this._setStatus("Requesting microphone permission...", false);
        try {
          stream = await navigator.mediaDevices.getUserMedia(this._buildAudioConstraints(this.prefs.micDeviceId));
        } catch (err) {
          this.joining = false;
          const name = err && err.name ? err.name : "";
          const msg =
            name === "NotAllowedError" || name === "PermissionDeniedError"
              ? "Microphone permission declined. Play normally or click Listen-Only."
              : name === "NotFoundError" || name === "DevicesNotFoundError"
              ? "No microphone found. Play normally or click Listen-Only."
              : "Could not access microphone. Play normally or click Listen-Only.";
          this._setStatus(msg, true);
          return false;
        }
        this.listenOnly = false;
        this.muted = !!this.prefs.defaultMuted;
        this.pttHeld = false;
        this.refreshAudioInputs();
      }

      // If the user left the room while the permission prompt was open, stop tracks immediately!
      if (!net.isActive() || !this.peer || this.peer.destroyed) {
        this._stopStream(stream);
        this._cleanupSilentNodes();
        this.joining = false;
        this._emitChange();
        return false;
      }

      this.localStream = stream;
      this.inVoice = true;
      this.joining = false;
      this.lastSentEffectiveMuted = null;

      const me = this.getMyPlayer();
      const myPeerId = this.peer.id || null;
      const effMuted = this.isEffectivelyMuted();
      this._applyTrackEnabled();
      this.lastSentEffectiveMuted = effMuted;

      if (me) {
        me.inVoice = true;
        me.voiceMuted = effMuted;
        me.voicePeerId = myPeerId;
        me.voiceChannel = this.voiceChannel;
        if (!this.listenOnly) this._attachMeter(me.id, stream);
      }
      this._startMeterLoop();

      // Announce voice state over the existing data channel
      net.sendVoiceState({
        inVoice: true,
        muted: effMuted,
        voicePeerId: myPeerId,
        voiceChannel: this.voiceChannel,
      });

      // The player who just joined places the media call to any remote player already in voice
      for (const p of mp.players) {
        if (!p.isLocal && p.connected && p.inVoice && p.voicePeerId && p.voiceChannel === this.voiceChannel) {
          this._placeCall(p);
        }
      }

      this._setStatus("", false);
      return true;
    }

    async enableMicFromListenOnly() {
      if (!this.inVoice || !this.listenOnly) return false;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._setStatus("No microphone API available in this browser.", true);
        return false;
      }
      let micStream = null;
      try {
        micStream = await navigator.mediaDevices.getUserMedia(this._buildAudioConstraints(this.prefs.micDeviceId));
      } catch (_) {
        this._setStatus("Microphone permission declined — staying in Listen-Only.", true);
        return false;
      }
      const newTrack = micStream.getAudioTracks()[0];
      if (!newTrack) {
        this._stopStream(micStream);
        return false;
      }
      this._replaceOutgoingTrack(newTrack);
      this._stopStream(this.localStream);
      this._cleanupSilentNodes();
      this.localStream = micStream;
      this.listenOnly = false;
      this.muted = !!this.prefs.defaultMuted;
      this.pttHeld = false;
      const me = this.getMyPlayer();
      if (me) this._attachMeter(me.id, micStream);
      this.refreshAudioInputs();
      this._syncEffectiveMute(true);
      this._setStatus("", false);
      return true;
    }

    async _switchMicrophone(deviceId) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      try {
        const micStream = await navigator.mediaDevices.getUserMedia(this._buildAudioConstraints(deviceId));
        const newTrack = micStream.getAudioTracks()[0];
        if (!newTrack) {
          this._stopStream(micStream);
          return;
        }
        this._replaceOutgoingTrack(newTrack);
        const old = this.localStream;
        this.localStream = micStream;
        this._stopStream(old);
        const me = this.getMyPlayer();
        if (me) this._attachMeter(me.id, micStream);
        this._applyTrackEnabled();
      } catch (_) {
        this._setStatus("Could not switch microphone.", true);
      }
    }

    _replaceOutgoingTrack(newTrack) {
      for (const call of this.calls.values()) {
        const pc = call.peerConnection;
        if (!pc || !pc.getSenders) continue;
        const sender = pc.getSenders().find((s) => s.track && s.track.kind === "audio");
        if (sender && sender.replaceTrack) {
          sender.replaceTrack(newTrack).catch(() => {});
        }
      }
    }

    // ---------- Mute & Push-to-Talk ----------

    toggleMute() {
      if (!this.inVoice || this.listenOnly) return false;
      this.muted = !this.muted;
      this._syncEffectiveMute(true);
      return this.muted;
    }

    // Called once per simulation tick from GameApp._tick()
    pollVoiceControls(keysDown, keysPressed) {
      if (!this.inVoice || this.listenOnly) return;
      if (this.prefs.muteKey && keysPressed && keysPressed.has(this.prefs.muteKey)) {
        this.toggleMute();
      }
      if (this.prefs.pttEnabled) {
        let held = !!(this.prefs.pttKey && keysDown && keysDown.has(this.prefs.pttKey));
        if (!held && this.prefs.pttGamepadBtn && this.prefs.pttGamepadBtn.startsWith("btn:") && navigator.getGamepads) {
          const idx = parseInt(this.prefs.pttGamepadBtn.slice(4), 10);
          const pads = navigator.getGamepads() || [];
          for (let i = 0; i < pads.length; i++) {
            const gp = pads[i];
            if (!gp || !gp.connected) continue;
            const b = gp.buttons && gp.buttons[idx];
            if (b && (b.pressed || b.value > 0.5)) {
              held = true;
              break;
            }
          }
        }
        if (held !== this.pttHeld) {
          this.pttHeld = held;
          this._syncEffectiveMute(false);
        }
      }
    }

    _syncEffectiveMute(forceNotify = false) {
      const effMuted = this.isEffectivelyMuted();
      this._applyTrackEnabled();
      const me = this.getMyPlayer();
      if (me) {
        me.voiceMuted = effMuted;
        if (effMuted) this.speakingUntil.delete(me.id);
      }
      if (forceNotify || effMuted !== this.lastSentEffectiveMuted) {
        this.lastSentEffectiveMuted = effMuted;
        const net = this.app && this.app.net;
        if (net && net.isActive()) {
          net.sendVoiceState({
            inVoice: this.inVoice,
            muted: effMuted,
            voicePeerId: this.peer ? this.peer.id : null,
            voiceChannel: this.voiceChannel,
          });
        }
      }
      this._emitChange();
    }

    _applyTrackEnabled() {
      if (!this.localStream) return;
      const enabled = !this.isEffectivelyMuted();
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = enabled;
      }
    }

    // ---------- PeerJS Media Calls ----------

    _placeCall(remotePlayer) {
      if (!this.peer || !this.localStream || !remotePlayer || !remotePlayer.voicePeerId) return;
      if (this.calls.has(remotePlayer.id)) return;

      const me = this.getMyPlayer();
      let call = null;
      try {
        call = this.peer.call(remotePlayer.voicePeerId, this.localStream, {
          metadata: {
            playerId: me ? me.id : "p1",
            voiceChannel: this.voiceChannel,
          },
        });
      } catch (_) {
        this._setStatus("Could not start voice call with other player.", true);
        return;
      }
      if (!call) return;
      this._bindCall(remotePlayer.id, call);
    }

    _handleIncomingCall(call) {
      const mp = this.app && this.app.mp;
      if (!mp || !this.inVoice || !this.localStream) {
        try {
          call.close();
        } catch (_) {}
        return;
      }

      const meta = call.metadata || {};
      const remotePlayer =
        (meta.playerId && mp.getPlayer(meta.playerId)) ||
        mp.players.find((p) => !p.isLocal && p.voicePeerId === call.peer) ||
        null;
      if (!remotePlayer || remotePlayer.isLocal) {
        try {
          call.close();
        } catch (_) {}
        return;
      }
      if (remotePlayer.voiceChannel && remotePlayer.voiceChannel !== this.voiceChannel) {
        try {
          call.close();
        } catch (_) {}
        return;
      }

      // Guard against duplicate simultaneous calls (tie-break deterministically by player id)
      const existing = this.calls.get(remotePlayer.id);
      if (existing && existing !== call) {
        const me = this.getMyPlayer();
        if (me && me.id < remotePlayer.id) {
          try {
            call.close();
          } catch (_) {}
          return;
        }
        try {
          existing.close();
        } catch (_) {}
        this.calls.delete(remotePlayer.id);
      }

      try {
        call.answer(this.localStream);
      } catch (_) {
        this._setStatus("Could not answer voice call.", true);
        return;
      }
      this._bindCall(remotePlayer.id, call);
    }

    _bindCall(remotePlayerId, call) {
      this.calls.set(remotePlayerId, call);

      call.on("stream", (remoteStream) => {
        this._attachRemoteStream(remotePlayerId, remoteStream);
      });
      call.on("close", () => {
        if (this.calls.get(remotePlayerId) === call) {
          this._cleanupRemote(remotePlayerId);
          this._emitChange();
        }
      });
      call.on("error", () => {
        if (this.calls.get(remotePlayerId) === call) {
          this._cleanupRemote(remotePlayerId);
          this._setStatus("Voice connection interrupted. Try rejoining voice.", true);
        }
      });
      this._emitChange();
    }

    _attachRemoteStream(remotePlayerId, stream) {
      this._removeAudioEl(remotePlayerId);
      const audio = document.createElement("audio");
      audio.autoplay = true;
      audio.playsInline = true;
      audio.srcObject = stream;
      audio.volume = this.getPeerVolume(remotePlayerId);
      audio.muted = this.isPeerMuted(remotePlayerId);
      audio.dataset.playerId = remotePlayerId;
      this._ensureAudioContainer().appendChild(audio);
      this.audioEls.set(remotePlayerId, audio);

      this._attachMeter(remotePlayerId, stream);
      this._startMeterLoop();

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise
          .then(() => {
            this.autoplayBlocked = false;
            this._emitChange();
          })
          .catch(() => {
            this.autoplayBlocked = true;
            this._emitChange();
          });
      }
    }

    enableBlockedAudio() {
      this._ensureAudioCtx();
      let stillBlocked = false;
      for (const audio of this.audioEls.values()) {
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            stillBlocked = true;
            this.autoplayBlocked = true;
            this._emitChange();
          });
        }
      }
      if (!stillBlocked) {
        this.autoplayBlocked = false;
        this._emitChange();
      }
    }

    onRemoteVoiceState(remotePlayer) {
      if (!remotePlayer || remotePlayer.isLocal) return;
      if (!remotePlayer.inVoice || remotePlayer.voiceChannel !== this.voiceChannel) {
        this._cleanupRemote(remotePlayer.id);
      }
      this._emitChange();
    }

    // Update local player's voiceChannel (e.g. when host toggles All-Talk vs Team-Only in 2v2 Versus)
    setVoiceChannel(newChannel) {
      const ch = newChannel || "shared";
      if (this.voiceChannel === ch) return;
      this.voiceChannel = ch;
      const me = this.getMyPlayer();
      if (me) me.voiceChannel = ch;
      if (!this.inVoice) {
        this._emitChange();
        return;
      }
      // Close calls that no longer match our channel
      const mp = this.app && this.app.mp;
      if (mp) {
        for (const remoteId of Array.from(this.calls.keys())) {
          const rp = mp.getPlayer(remoteId);
          if (!rp || rp.voiceChannel !== ch) {
            this._cleanupRemote(remoteId);
          }
        }
      }
      const net = this.app && this.app.net;
      if (net && net.isActive()) {
        net.sendVoiceState({
          inVoice: true,
          muted: this.isEffectivelyMuted(),
          voicePeerId: this.peer ? this.peer.id : null,
          voiceChannel: ch,
        });
      }
      // Connect to anyone already in the new channel
      if (mp && this.localStream) {
        for (const p of mp.players) {
          if (!p.isLocal && p.connected && p.inVoice && p.voicePeerId && p.voiceChannel === ch) {
            this._placeCall(p);
          }
        }
      }
      this._emitChange();
    }

    handleRemoteLeft(playerId) {
      if (!playerId) return;
      this._cleanupRemote(playerId);
      this._emitChange();
    }

    // ---------- Local AnalyserNode Speaking Indicator ----------

    _cleanupRemote(remotePlayerId) {
      const call = this.calls.get(remotePlayerId);
      if (call) {
        this.calls.delete(remotePlayerId);
        try {
          call.close();
        } catch (_) {}
      }
      this._removeAudioEl(remotePlayerId);
      this._detachMeter(remotePlayerId);
      this.speakingUntil.delete(remotePlayerId);
    }

    _removeAudioEl(remotePlayerId) {
      const el = this.audioEls.get(remotePlayerId);
      if (el) {
        this.audioEls.delete(remotePlayerId);
        try {
          el.pause();
          el.srcObject = null;
          el.remove();
        } catch (_) {}
      }
    }

    _attachMeter(playerId, stream) {
      this._detachMeter(playerId);
      const ctx = this._ensureAudioCtx();
      if (!ctx || !stream || !stream.getAudioTracks().length) return;
      try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.5;
        source.connect(analyser);
        this.analysers.set(playerId, {
          source,
          analyser,
          data: new Uint8Array(analyser.fftSize),
        });
      } catch (_) {}
    }

    _detachMeter(playerId) {
      const m = this.analysers.get(playerId);
      if (m) {
        this.analysers.delete(playerId);
        try {
          m.source.disconnect();
        } catch (_) {}
      }
    }

    _startMeterLoop() {
      if (this.meterTimer) return;
      this.meterTimer = setInterval(() => {
        if (this.analysers.size === 0) {
          this._stopMeterLoop();
          return;
        }
        const now = performance.now();
        let changed = false;
        for (const [playerId, m] of this.analysers.entries()) {
          const mp = this.app && this.app.mp;
          const p = mp ? mp.getPlayer(playerId) : null;
          const wasSpeaking = (this.speakingUntil.get(playerId) || 0) > now;
          if (!p || !p.inVoice || p.voiceMuted || (!p.isLocal && this.isPeerMuted(playerId))) {
            if (this.speakingUntil.has(playerId)) {
              this.speakingUntil.delete(playerId);
              changed = true;
            }
            continue;
          }
          m.analyser.getByteTimeDomainData(m.data);
          let sumSq = 0;
          const arr = m.data;
          for (let i = 0; i < arr.length; i++) {
            const norm = (arr[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / arr.length);
          if (rms >= SPEAK_RMS_THRESHOLD) {
            this.speakingUntil.set(playerId, now + SPEAK_HOLD_MS);
            if (!wasSpeaking) changed = true;
          } else if (wasSpeaking && (this.speakingUntil.get(playerId) || 0) <= now) {
            this.speakingUntil.delete(playerId);
            changed = true;
          }
        }
        if (changed) this._emitChange();
      }, 80);
    }

    _stopMeterLoop() {
      if (this.meterTimer) {
        clearInterval(this.meterTimer);
        this.meterTimer = null;
      }
    }

    _stopStream(stream) {
      if (!stream) return;
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch (_) {}
      }
    }

    leaveVoice(notifyNetwork = true) {
      const wasIn = this.inVoice || this.joining || this.calls.size > 0 || !!this.localStream;

      this.inVoice = false;
      this.listenOnly = false;
      this.muted = false;
      this.pttHeld = false;
      this.lastSentEffectiveMuted = null;
      this.joining = false;
      this.autoplayBlocked = false;

      for (const remoteId of Array.from(this.calls.keys())) {
        this._cleanupRemote(remoteId);
      }
      for (const remoteId of Array.from(this.audioEls.keys())) {
        this._removeAudioEl(remoteId);
      }
      for (const id of Array.from(this.analysers.keys())) {
        this._detachMeter(id);
      }
      this.speakingUntil.clear();
      this._stopMeterLoop();

      if (this.localStream) {
        this._stopStream(this.localStream);
        this.localStream = null;
      }
      this._cleanupSilentNodes();

      const me = this.getMyPlayer();
      if (me) {
        me.inVoice = false;
        me.voiceMuted = false;
        me.voicePeerId = null;
      }

      if (notifyNetwork && wasIn) {
        const net = this.app && this.app.net;
        if (net && net.isActive()) {
          net.sendVoiceState({
            inVoice: false,
            muted: false,
            voicePeerId: null,
            voiceChannel: this.voiceChannel,
          });
        }
      }

      this.statusMessage = "";
      this.statusIsError = false;
      if (wasIn) this._emitChange();
    }

    _setStatus(msg, isError) {
      this.statusMessage = msg || "";
      this.statusIsError = !!isError;
      this._emitChange();
    }

    _emitChange() {
      if (this.onStateChange) this.onStateChange();
    }
  }

  YTK.VoiceManager = VoiceManager;
})();
