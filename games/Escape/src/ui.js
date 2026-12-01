(function (global) {
  'use strict';

  const CAUSE_TEXT = {
    log: 'Clotheslined by a swinging log! Slide next time!',
    barricade: 'Impaled on a spiked barricade! Jump over!',
    arrow: 'Took an arrow straight to the head! Jump or slash to parry!',
    guard: 'Cut down by the prison guard! Slash or leap!',
    pit: 'Fell straight into the river gorge!'
  };

  function getMedal(score) {
    if (score >= 200) return { icon: '💎', name: 'Platinum', bg: 'linear-gradient(135deg, #e0f2fe, #38bdf8)' };
    if (score >= 120) return { icon: '🥇', name: 'Gold', bg: 'linear-gradient(135deg, #fef08a, #eab308)' };
    if (score >= 60) return { icon: '🥈', name: 'Silver', bg: 'linear-gradient(135deg, #f1f5f9, #94a3b8)' };
    if (score >= 25) return { icon: '🥉', name: 'Bronze', bg: 'linear-gradient(135deg, #fed7aa, #c2410c)' };
    return { icon: '⛓️', name: 'Escapee', bg: 'linear-gradient(135deg, #64748b, #334155)' };
  }

  class EscapeUI {
    constructor(game) {
      this.game = game;
      this.el = {
        loading: document.getElementById('loading-screen'),
        loadFill: document.getElementById('load-bar-fill'),
        menuHud: document.getElementById('menu-hud'),
        menuGold: document.getElementById('menu-gold-val'),
        menuBest: document.getElementById('menu-best-val'),
        pauseBtn: document.getElementById('pause-btn'),
        pauseModal: document.getElementById('pause-modal'),
        gameoverModal: document.getElementById('gameover-modal'),
        shopModal: document.getElementById('shop-modal'),
        trophyModal: document.getElementById('trophy-modal'),
        settingsModal: document.getElementById('settings-modal'),
        howtoModal: document.getElementById('howto-modal')
      };
      this.shopTab = 'upgrades';
      this.trophyTab = 'achievements';
      this.confirmReset = false;
      this.bindEvents();
    }

    bindEvents() {
      const g = this.game;

      // Menu buttons
      document.getElementById('btn-menu-play').addEventListener('click', () => g.startNewRun(true));
      document.getElementById('btn-menu-shop').addEventListener('click', () => this.openShop());
      document.getElementById('btn-menu-howto').addEventListener('click', () => this.openHowTo());
      document.getElementById('btn-menu-trophy').addEventListener('click', () => this.openTrophy());
      document.getElementById('btn-menu-settings').addEventListener('click', () => this.openSettings());

      // Pause HUD & modal
      this.el.pauseBtn.addEventListener('click', () => g.pauseGame());
      document.getElementById('btn-pause-resume').addEventListener('click', () => g.resumeGame());
      document.getElementById('btn-pause-restart').addEventListener('click', () => g.startNewRun(false));
      document.getElementById('btn-pause-menu').addEventListener('click', () => g.goToMenu());
      document.getElementById('btn-pause-music').addEventListener('click', () => {
        g.save.settings.musicMuted = !g.save.settings.musicMuted;
        this.saveAndApplySettings();
        this.syncPauseToggles();
      });
      document.getElementById('btn-pause-sfx').addEventListener('click', () => {
        g.save.settings.muted = !g.save.settings.muted;
        this.saveAndApplySettings();
        this.syncPauseToggles();
      });

      // Game Over buttons
      document.getElementById('btn-go-retry').addEventListener('click', () => g.startNewRun(false));
      document.getElementById('btn-go-shop').addEventListener('click', () => this.openShop());
      document.getElementById('btn-go-menu').addEventListener('click', () => g.goToMenu());

      // Close modal buttons
      document.querySelectorAll('[data-close-modal]').forEach((btn) => {
        btn.addEventListener('click', () => this.closeAllModals());
      });
      document.querySelectorAll('.modal-backdrop').forEach((bd) => {
        bd.addEventListener('click', (e) => {
          if (e.target === bd && bd.id !== 'gameover-modal' && bd.id !== 'pause-modal') {
            this.closeAllModals();
          }
        });
      });

      // Shop tabs
      document.querySelectorAll('[data-shop-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.shopTab = btn.dataset.shopTab;
          this.renderShop();
        });
      });

      // Trophy tabs
      document.querySelectorAll('[data-trophy-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.trophyTab = btn.dataset.trophyTab;
          this.renderTrophy();
        });
      });

      // Settings controls
      document.getElementById('set-music-vol').addEventListener('input', (e) => {
        g.save.settings.musicVol = parseFloat(e.target.value);
        g.save.settings.musicMuted = g.save.settings.musicVol <= 0.01;
        this.saveAndApplySettings();
      });
      document.getElementById('set-sfx-vol').addEventListener('input', (e) => {
        g.save.settings.sfxVol = parseFloat(e.target.value);
        g.save.settings.muted = g.save.settings.sfxVol <= 0.01;
        this.saveAndApplySettings();
      });
      document.getElementById('set-haptics').addEventListener('change', (e) => {
        g.save.settings.haptics = e.target.checked;
        this.saveAndApplySettings();
      });
      document.getElementById('set-skip-intro').addEventListener('change', (e) => {
        g.save.settings.skipIntro = e.target.checked;
        this.saveAndApplySettings();
      });
      document.getElementById('set-controls').addEventListener('change', (e) => {
        g.save.settings.controlMode = e.target.value;
        this.saveAndApplySettings();
      });
      document.getElementById('set-player-name').addEventListener('change', (e) => {
        const clean = (e.target.value || 'Prisoner').trim().slice(0, 16) || 'Prisoner';
        g.save.playerName = clean;
        e.target.value = clean;
        global.EscapeStorage.writeSave(g.save);
      });
      document.getElementById('btn-reset-save').addEventListener('click', (e) => {
        if (!this.confirmReset) {
          this.confirmReset = true;
          e.target.textContent = 'TAP AGAIN TO WIPE SAVE';
          setTimeout(() => {
            this.confirmReset = false;
            e.target.textContent = 'Reset Save Data';
          }, 3000);
        } else {
          this.confirmReset = false;
          e.target.textContent = 'Reset Save Data';
          g.save = global.EscapeStorage.makeDefaultSave();
          global.EscapeStorage.writeSave(g.save);
          g.applySkinPalette(g.save.activeSkin);
          this.saveAndApplySettings();
          this.openSettings();
          this.refreshMenuHud();
        }
      });
    }

    setLoadProgress(p) {
      if (this.el.loadFill) {
        this.el.loadFill.style.width = `${Math.round(p * 100)}%`;
      }
    }

    onReady() {
      this.el.loading.classList.add('hidden');
      this.refreshMenuHud();
    }

    onStateChange(state) {
      this.el.menuHud.classList.toggle('hidden', state !== 'menu');
      this.el.pauseBtn.classList.toggle('hidden', state !== 'playing');
      this.el.pauseModal.classList.toggle('hidden', state !== 'paused');
      if (state !== 'gameover') {
        this.el.gameoverModal.classList.add('hidden');
      }
      if (state === 'paused') {
        this.syncPauseToggles();
      }
      if (state === 'menu') {
        this.closeAllModals();
        this.refreshMenuHud();
      }
    }

    refreshMenuHud() {
      this.el.menuGold.textContent = this.game.save.gold;
      this.el.menuBest.textContent = this.game.save.bestScore;
    }

    saveAndApplySettings() {
      global.EscapeStorage.writeSave(this.game.save);
      global.EscapeAudio.applySettings(this.game.save.settings);
    }

    syncPauseToggles() {
      const s = this.game.save.settings;
      document.getElementById('btn-pause-music').textContent = s.musicMuted ? '🔇 Music: OFF' : '🎵 Music: ON';
      document.getElementById('btn-pause-sfx').textContent = s.muted ? '🔇 SFX: OFF' : '🔊 SFX: ON';
    }

    closeAllModals() {
      this.el.shopModal.classList.add('hidden');
      this.el.trophyModal.classList.add('hidden');
      this.el.settingsModal.classList.add('hidden');
      this.el.howtoModal.classList.add('hidden');
    }

    showGameOver(summary) {
      this.closeAllModals();
      const medal = getMedal(summary.score);
      const circle = document.getElementById('go-medal-circle');
      circle.textContent = medal.icon;
      circle.style.background = medal.bg;
      document.getElementById('go-medal-name').textContent = medal.name;
      document.getElementById('go-cause').textContent = CAUSE_TEXT[summary.deathCause] || 'Caught by the guards!';

      const scoreEl = document.getElementById('go-score');
      scoreEl.innerHTML = `${summary.score}${summary.isNewBest ? '<span class="new-best-tag">NEW BEST!</span>' : ''}`;
      document.getElementById('go-best').textContent = summary.bestScore;
      document.getElementById('go-gold').textContent = `+${summary.goldEarned}`;
      document.getElementById('go-zone').textContent = summary.zoneName;

      const achStrip = document.getElementById('go-ach-strip');
      if (summary.newAchievements && summary.newAchievements.length) {
        achStrip.classList.remove('hidden');
        achStrip.innerHTML = summary.newAchievements
          .map((a) => `🏆 Achievement Unlocked: <strong>${a.title}</strong> (+${a.reward} Gold)`)
          .join('<br>');
      } else {
        achStrip.classList.add('hidden');
      }

      this.el.gameoverModal.classList.remove('hidden');
    }

    openShop() {
      this.closeAllModals();
      this.renderShop();
      this.el.shopModal.classList.remove('hidden');
    }

    renderShop() {
      const g = this.game;
      const s = g.save;
      document.getElementById('shop-gold-val').textContent = s.gold;

      document.querySelectorAll('[data-shop-tab]').forEach((b) => {
        b.classList.toggle('active', b.dataset.shopTab === this.shopTab);
      });

      const list = document.getElementById('shop-list');
      list.innerHTML = '';

      if (this.shopTab === 'upgrades') {
        for (const item of global.EscapeStorage.SHOP_ITEMS) {
          const lvl = s.upgrades[item.id] || 0;
          const maxed = lvl >= item.maxLevel;
          const cost = maxed ? 0 : item.costs[lvl];
          const card = document.createElement('div');
          card.className = 'list-card';

          const pipsHtml = Array.from({ length: item.maxLevel }, (_, i) => `<span class="pip ${i < lvl ? 'on' : ''}"></span>`).join('');
          card.innerHTML = `
            <div class="item-left">
              <div class="item-icon">${item.icon}</div>
              <div class="item-info">
                <h4>${item.name}</h4>
                <p>${item.desc}</p>
                <div class="pips">${pipsHtml}</div>
              </div>
            </div>
            <button class="buy-btn" ${maxed || s.gold < cost ? 'disabled' : ''}>
              ${maxed ? 'MAXED' : `🪙 ${cost}`}
            </button>
          `;

          card.querySelector('.buy-btn').addEventListener('click', () => {
            if (maxed || s.gold < cost) return;
            s.gold -= cost;
            s.upgrades[item.id] = lvl + 1;
            global.EscapeAudio.playSfx('sndGold');
            global.EscapeStorage.writeSave(s);
            this.renderShop();
            this.refreshMenuHud();
          });
          list.appendChild(card);
        }
      } else {
        for (const skin of global.EscapeStorage.SKINS) {
          const owned = s.unlockedSkins.includes(skin.id);
          const equipped = s.activeSkin === skin.id;
          const card = document.createElement('div');
          card.className = 'list-card';
          const sc = `rgb(${skin.skinColor.join(',')})`;
          const tc = `rgb(${skin.tunicColor.join(',')})`;

          let btnLabel = `🪙 ${skin.cost}`;
          let btnClass = 'buy-btn';
          let disabled = !owned && s.gold < skin.cost;
          if (equipped) {
            btnLabel = 'EQUIPPED';
            btnClass = 'buy-btn equipped';
          } else if (owned) {
            btnLabel = 'EQUIP';
            btnClass = 'buy-btn equip';
          }

          card.innerHTML = `
            <div class="item-left">
              <div class="skin-swatch">
                <div class="skin-swatch-head" style="background:${sc}"></div>
                <div class="skin-swatch-body" style="background:${tc}"></div>
              </div>
              <div class="item-info">
                <h4>${skin.name}</h4>
                <p>${skin.desc}</p>
              </div>
            </div>
            <button class="${btnClass}" ${disabled ? 'disabled' : ''}>${btnLabel}</button>
          `;

          card.querySelector('.buy-btn').addEventListener('click', () => {
            if (equipped) return;
            if (!owned) {
              if (s.gold < skin.cost) return;
              s.gold -= skin.cost;
              s.unlockedSkins.push(skin.id);
              global.EscapeAudio.playSfx('sndSwordShing');
            } else {
              global.EscapeAudio.playSfx('sndLand', { volume: 0.5 });
            }
            s.activeSkin = skin.id;
            g.applySkinPalette(skin.id);
            global.EscapeStorage.evaluateAchievements(s);
            global.EscapeStorage.writeSave(s);
            this.renderShop();
            this.refreshMenuHud();
          });
          list.appendChild(card);
        }
      }
    }

    openTrophy() {
      this.closeAllModals();
      this.renderTrophy();
      this.el.trophyModal.classList.remove('hidden');
    }

    renderTrophy() {
      const s = this.game.save;
      document.querySelectorAll('[data-trophy-tab]').forEach((b) => {
        b.classList.toggle('active', b.dataset.trophyTab === this.trophyTab);
      });

      const list = document.getElementById('trophy-list');
      list.innerHTML = '';

      if (this.trophyTab === 'achievements') {
        const totalUnlocked = Object.keys(s.achievements).length;
        const header = document.createElement('div');
        header.style.cssText = 'font-weight:800;color:#cbd5e1;margin-bottom:6px;font-size:0.9rem;';
        header.textContent = `Completed: ${totalUnlocked} / ${global.EscapeStorage.ACHIEVEMENTS.length}`;
        list.appendChild(header);

        for (const ach of global.EscapeStorage.ACHIEVEMENTS) {
          const rec = s.achievements[ach.id];
          const cur = Math.min(ach.target, s[ach.stat] || 0);
          const card = document.createElement('div');
          card.className = `list-card ${rec ? 'unlocked' : ''}`;
          card.innerHTML = `
            <div class="item-left">
              <div class="item-icon">${ach.icon}</div>
              <div class="item-info">
                <h4>${ach.title}</h4>
                <p>${ach.desc}</p>
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0;font-size:0.8rem;font-weight:800;">
              ${
                rec
                  ? `<span style="color:#4ade80">✔ UNLOCKED</span><br><span style="color:#94a3b8;font-size:0.72rem">${global.EscapeStorage.formatDateShort(rec.unlockedAt)}</span>`
                  : `<span style="color:#fbbf24">+🪙 ${ach.reward}</span><br><span style="color:#94a3b8">${cur} / ${ach.target}</span>`
              }
            </div>
          `;
          list.appendChild(card);
        }
      } else {
        s.leaderboard.forEach((entry, idx) => {
          const card = document.createElement('div');
          card.className = 'list-card';
          const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
          card.innerHTML = `
            <div class="item-left">
              <div class="item-icon">${medal}</div>
              <div class="item-info">
                <h4>${entry.name}</h4>
                <p>${entry.date || ''}</p>
              </div>
            </div>
            <div style="font-family:var(--font-display);font-size:1.35rem;font-weight:900;color:#fbbf24">${entry.score}</div>
          `;
          list.appendChild(card);
        });
      }
    }

    openSettings() {
      this.closeAllModals();
      const s = this.game.save.settings;
      document.getElementById('set-music-vol').value = s.musicMuted ? 0 : s.musicVol;
      document.getElementById('set-sfx-vol').value = s.muted ? 0 : s.sfxVol;
      document.getElementById('set-haptics').checked = !!s.haptics;
      document.getElementById('set-skip-intro').checked = !!s.skipIntro;
      document.getElementById('set-controls').value = s.controlMode || 'both';
      document.getElementById('set-player-name').value = this.game.save.playerName || 'Prisoner';
      this.el.settingsModal.classList.remove('hidden');
    }

    openHowTo() {
      this.closeAllModals();
      this.el.howtoModal.classList.remove('hidden');
    }
  }

  global.EscapeUI = EscapeUI;
})(window);
