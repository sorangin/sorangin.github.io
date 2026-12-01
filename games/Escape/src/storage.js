(function (global) {
  'use strict';

  const STORAGE_KEY = 'escape_runner_save_v1';

  const DEFAULT_LEADERBOARD = [
    { name: 'Sora Ngin', score: 589, date: 'Classic' },
    { name: 'Nara Ngin', score: 124, date: 'Classic' },
    { name: 'Joe Anges', score: 102, date: 'Classic' },
    { name: 'Leslie Ortiz', score: 21, date: 'Classic' },
    { name: 'Guy Overmind', score: 15, date: 'Classic' }
  ];

  const ACHIEVEMENTS = [
    { id: 'obs_30', title: 'Jailbreaker', desc: 'Pass 30 obstacles in runs', reward: 25, icon: '⛓️', target: 30, stat: 'totalObstacles' },
    { id: 'obs_100', title: 'Fugitive', desc: 'Pass 100 total obstacles', reward: 50, icon: '🏃', target: 100, stat: 'totalObstacles' },
    { id: 'obs_500', title: 'Untouchable', desc: 'Pass 500 total obstacles', reward: 150, icon: '⚡', target: 500, stat: 'totalObstacles' },
    { id: 'obs_1000', title: 'Legend of the Run', desc: 'Pass 1,000 total obstacles', reward: 300, icon: '👑', target: 1000, stat: 'totalObstacles' },
    { id: 'water_bottle', title: 'Hydrated!', desc: 'Grab the Water Bottle to unlock Spit', reward: 30, icon: '💧', target: 1, stat: 'foundWaterBottle' },
    { id: 'reach_forest', title: 'Out of the Slammer', desc: 'Escape Prison & reach The Forest (40 pts)', reward: 75, icon: '🌲', target: 2, stat: 'highestZone' },
    { id: 'reach_river', title: 'River Runner', desc: 'Cross into The River Gorge (100 pts)', reward: 125, icon: '🌊', target: 3, stat: 'highestZone' },
    { id: 'bird_spitter', title: 'Aerial Sniper', desc: 'Spit down 5 flying birds', reward: 60, icon: '🐦', target: 5, stat: 'totalBirdsSpit' },
    { id: 'combo_5', title: 'Blade Storm', desc: 'Reach a 5x combo in a single run', reward: 50, icon: '⚔️', target: 5, stat: 'maxCombo' },
    { id: 'zombie_unlock', title: 'Zombie Mode', desc: 'Score 200+ in a run or unlock Zombie skin', reward: 100, icon: '🧟', target: 200, stat: 'bestScore' }
  ];

  const SHOP_ITEMS = [
    {
      id: 'armor',
      name: 'Prison Armor',
      desc: 'Start each run with extra Armor hits.',
      icon: '🛡️',
      maxLevel: 3,
      costs: [40, 100, 220],
      type: 'upgrade'
    },
    {
      id: 'magnet',
      name: 'Gold Magnet',
      desc: 'Pull nearby gold coins straight toward you.',
      icon: '🧲',
      maxLevel: 3,
      costs: [50, 120, 250],
      type: 'upgrade'
    },
    {
      id: 'multiplier',
      name: 'Point Multiplier',
      desc: 'Earn +25% bonus score per upgrade level.',
      icon: '✨',
      maxLevel: 3,
      costs: [60, 150, 300],
      type: 'upgrade'
    },
    {
      id: 'flask',
      name: 'Starter Water Flask',
      desc: 'Start every run with Spit unlocked immediately.',
      icon: '🍶',
      maxLevel: 1,
      costs: [90],
      type: 'upgrade'
    }
  ];

  const SKINS = [
    { id: 'prisoner', name: 'Classic Escapee', desc: 'The original angry runner.', cost: 0, skinColor: [252, 209, 174], tunicColor: [92, 70, 49] },
    { id: 'guard', name: 'Turncoat Guard', desc: 'Stole a guard uniform on the way out.', cost: 80, skinColor: [252, 209, 174], tunicColor: [64, 106, 152] },
    { id: 'ninja', name: 'Shadow Blade', desc: 'Midnight cloth & crimson spirit.', cost: 160, skinColor: [224, 185, 156], tunicColor: [36, 38, 46] },
    { id: 'golden', name: 'Golden Champion', desc: 'Forged in pure prison vault gold.', cost: 300, skinColor: [255, 226, 130], tunicColor: [204, 148, 30] },
    { id: 'zombie', name: 'Zombie Mode', desc: 'Undead runner & eerie green guards!', cost: 220, skinColor: [148, 204, 126], tunicColor: [94, 72, 114] }
  ];

  function makeDefaultSave() {
    return {
      gold: 0,
      bestScore: 0,
      playerName: 'Prisoner',
      totalRuns: 0,
      totalObstacles: 0,
      totalKills: 0,
      totalBirdsSpit: 0,
      totalArrowsParried: 0,
      foundWaterBottle: 0,
      maxCombo: 0,
      highestZone: 1,
      upgrades: { armor: 0, magnet: 0, multiplier: 0, flask: 0 },
      unlockedSkins: ['prisoner'],
      activeSkin: 'prisoner',
      achievements: {},
      leaderboard: DEFAULT_LEADERBOARD.map((e) => ({ ...e })),
      settings: {
        musicVol: 0.65,
        sfxVol: 0.9,
        muted: false,
        musicMuted: false,
        haptics: true,
        controlMode: 'both', // 'buttons' | 'swipe' | 'both'
        skipIntro: false
      }
    };
  }

  let memoryFallback = null;

  function loadSave() {
    const def = makeDefaultSave();
    try {
      const raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : memoryFallback;
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      return {
        ...def,
        ...parsed,
        upgrades: { ...def.upgrades, ...(parsed.upgrades || {}) },
        settings: { ...def.settings, ...(parsed.settings || {}) },
        achievements: parsed.achievements || {},
        unlockedSkins: Array.isArray(parsed.unlockedSkins) && parsed.unlockedSkins.length ? parsed.unlockedSkins : ['prisoner'],
        leaderboard: Array.isArray(parsed.leaderboard) && parsed.leaderboard.length ? parsed.leaderboard : def.leaderboard
      };
    } catch (e) {
      return def;
    }
  }

  function writeSave(data) {
    try {
      const s = JSON.stringify(data);
      memoryFallback = s;
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, s);
    } catch (e) {
      // Ignore storage quota / private-mode restrictions
    }
  }

  function formatDateShort(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (e) {
      return 'Unlocked';
    }
  }

  function evaluateAchievements(save) {
    const newlyUnlocked = [];
    for (const ach of ACHIEVEMENTS) {
      if (save.achievements[ach.id]) continue;
      let val = save[ach.stat] || 0;
      if (ach.id === 'zombie_unlock' && save.unlockedSkins.includes('zombie')) {
        val = ach.target;
      }
      if (val >= ach.target) {
        save.achievements[ach.id] = { unlockedAt: new Date().toISOString() };
        save.gold += ach.reward;
        if (ach.id === 'zombie_unlock' && !save.unlockedSkins.includes('zombie')) {
          save.unlockedSkins.push('zombie');
        }
        newlyUnlocked.push(ach);
      }
    }
    return newlyUnlocked;
  }

  function recordLeaderboardScore(save, score) {
    if (score <= 0) return;
    const today = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    save.leaderboard.push({
      name: save.playerName || 'You',
      score: Math.floor(score),
      date: today,
      isUser: true
    });
    save.leaderboard.sort((a, b) => b.score - a.score);
    save.leaderboard = save.leaderboard.slice(0, 8);
  }

  global.EscapeStorage = {
    ACHIEVEMENTS,
    SHOP_ITEMS,
    SKINS,
    loadSave,
    writeSave,
    makeDefaultSave,
    evaluateAchievements,
    recordLeaderboardScore,
    formatDateShort
  };
})(window);
