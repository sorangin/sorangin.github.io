(function (global) {
  'use strict';

  function boot() {
    const canvas = document.getElementById('game-canvas');
    let ui = null;

    const game = new global.EscapeGame(canvas, {
      onReady: () => ui && ui.onReady(),
      onStateChange: (st) => ui && ui.onStateChange(st),
      onRunEnd: (summary) => ui && ui.showGameOver(summary),
      onOpenModal: (kind) => {
        if (!ui) return;
        if (kind === 'trophy') ui.openTrophy();
        else if (kind === 'settings') ui.openSettings();
        else if (kind === 'shop') ui.openShop();
        else if (kind === 'howto') ui.openHowTo();
      },
      onSettingsChanged: () => {
        if (ui && !ui.el.pauseModal.classList.contains('hidden')) {
          ui.syncPauseToggles();
        }
      }
    });

    ui = new global.EscapeUI(game);

    // Expose cleanly for debugging/tests
    global.__ESCAPE_GAME__ = game;
    global.__ESCAPE_UI__ = ui;

    // App Store / Mobile lifecycle compliance: auto-pause & mute when app goes to background
    document.addEventListener('visibilitychange', () => {
      const hidden = document.visibilityState === 'hidden';
      global.EscapeAudio.setAppBackgrounded(hidden);
      if (hidden && game.state === 'playing') {
        game.pauseGame();
      }
    });

    global.addEventListener('blur', () => {
      if (game.state === 'playing') {
        game.pauseGame();
      }
    });

    // Lock orientation if supported by mobile browser / TWA / WebView
    if (global.screen && global.screen.orientation && typeof global.screen.orientation.lock === 'function') {
      global.screen.orientation.lock('landscape').catch(() => {});
    }

    // Register Service Worker on http/https origins
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    game.loadAllAssets((progress) => ui.setLoadProgress(progress));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
