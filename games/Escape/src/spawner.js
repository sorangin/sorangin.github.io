(function (global) {
  'use strict';

  const GROUND_Y = 735;

  class PatternSpawner {
    constructor() {
      this.reset();
    }

    reset() {
      this.cooldown = 52; // Wait slightly after sword catch before first threat
      this.spawnedWater = false;
      this.lastArmorScore = -20;
      this.patternHistory = [];
    }

    update(dtFrames, game) {
      const score = game.score;
      const spd = Math.abs(game.worldSpeed);

      // Guaranteed Water Bottle Table around score 16 if Spit not yet unlocked
      if (!this.spawnedWater && score >= 16 && !game.spitUnlocked) {
        this.spawnedWater = true;
        game.spawnWaterBottle(game.spawnEdgeX() + 180);
        this.cooldown = Math.max(this.cooldown, 88);
        return;
      }

      // Periodic Armor crate if player lost armor or hasn't had one recently
      if (score >= 5 && score - this.lastArmorScore >= 34 && game.player.hp < game.maxHp && this.cooldown < 20) {
        this.lastArmorScore = score;
        game.spawnArmor(game.spawnEdgeX() + 140);
        this.cooldown = 68;
        return;
      }

      // Ambient single coins between chunks
      if (Math.random() < 0.012 * dtFrames && this.cooldown > 25 && this.cooldown < 75) {
        game.spawnGold(game.spawnEdgeX() + 80, 320 + Math.random() * 320);
      }

      this.cooldown -= dtFrames;
      if (this.cooldown > 0) return;

      const x0 = game.spawnEdgeX() + 140;
      const pattern = this.pickPattern(score, game.biome.id, game.spitUnlocked);
      const spacingPx = this.executePattern(pattern, x0, game);

      // Convert spacing into frames at current world speed, smoothly tightening as score rises
      const difficultyScale = Math.max(0.76, 1.0 - Math.min(score, 260) * 0.0009);
      this.cooldown = (spacingPx / spd) * difficultyScale;
    }

    pickPattern(score, biomeId, spitUnlocked) {
      const pool = ['guard', 'barricade', 'log_coins', 'archer', 'gold_straight'];

      if (score >= 8) {
        pool.push('barricade_rainbow', 'double_guard');
      }
      if (spitUnlocked || score >= 18) {
        pool.push('bird', 'bird');
      }
      if (score >= 28) {
        pool.push('barricade_ambush', 'log_barricade', 'double_rainbow');
      }
      if (score >= 55) {
        pool.push('log_barricade_log', 'barricade_log_barricade', 'archer_bird_sync');
      }
      if (biomeId === 'river' || biomeId === 'night') {
        pool.push('pitfall', 'pitfall_coins');
      }

      // Avoid repeating exact same pattern twice in a row
      let pick = pool[Math.floor(Math.random() * pool.length)];
      if (this.patternHistory.length && pick === this.patternHistory[this.patternHistory.length - 1]) {
        pick = pool[Math.floor(Math.random() * pool.length)];
      }
      this.patternHistory.push(pick);
      if (this.patternHistory.length > 4) this.patternHistory.shift();
      return pick;
    }

    executePattern(pattern, x0, game) {
      switch (pattern) {
        case 'guard':
          game.spawnGuard(x0);
          return 1550;

        case 'double_guard':
          game.spawnGuard(x0);
          game.spawnGuard(x0 + 230);
          return 1750;

        case 'barricade':
          game.spawnBarricade(x0);
          return 1600;

        case 'barricade_rainbow':
          // gold2: 4 coins rainbow over barricade
          game.spawnBarricade(x0);
          for (let i = 0; i < 4; i++) {
            const t = (i - 1.5) / 1.5;
            game.spawnGold(x0 - 110 + i * 75, 420 + t * t * 90);
          }
          return 1750;

        case 'log_coins':
          // gold1: 4 coins under hanging log
          game.spawnLog(x0);
          for (let i = 0; i < 4; i++) {
            game.spawnGold(x0 - 120 + i * 85, 675);
          }
          return 1700;

        case 'archer':
          game.spawnArcher(x0 + 180);
          game.spawnArrowWarning(x0);
          return 1850;

        case 'bird':
          game.spawnBird(x0, 105 + Math.random() * 55);
          return 1650;

        case 'gold_straight': {
          // gold4 / gold5: 3 or 6 straight coins
          const cnt = Math.random() < 0.5 ? 3 : 6;
          const cy = Math.random() < 0.5 ? 670 : 480;
          for (let i = 0; i < cnt; i++) {
            game.spawnGold(x0 + i * 85, cy);
          }
          return 1150 + cnt * 85;
        }

        case 'barricade_ambush':
          // Escape Notes: Soldiers hiding behind Barricade!
          game.spawnBarricade(x0);
          game.spawnGuard(x0 + 360);
          game.spawnGuard(x0 + 560);
          return 2150;

        case 'log_barricade':
          game.spawnLog(x0);
          game.spawnBarricade(x0 + 780);
          return 2300;

        case 'double_rainbow':
          // gold3: 8 coins double rainbow across two barricades
          game.spawnBarricade(x0);
          game.spawnBarricade(x0 + 720);
          for (let i = 0; i < 4; i++) {
            const t = (i - 1.5) / 1.5;
            game.spawnGold(x0 - 100 + i * 70, 425 + t * t * 85);
            game.spawnGold(x0 + 620 + i * 70, 425 + t * t * 85);
          }
          return 2350;

        case 'log_barricade_log':
          // Escape Notes: Log, Barricade, Log
          game.spawnLog(x0);
          game.spawnBarricade(x0 + 760);
          game.spawnLog(x0 + 1520);
          return 3050;

        case 'barricade_log_barricade':
          // Escape Notes: Barricade, Log, Barricade
          game.spawnBarricade(x0);
          game.spawnLog(x0 + 760);
          game.spawnBarricade(x0 + 1520);
          return 3050;

        case 'archer_bird_sync':
          game.spawnBird(x0, 115);
          game.spawnArcher(x0 + 480);
          game.spawnArrowWarning(x0 + 300);
          return 2150;

        case 'pitfall':
          game.spawnPitfall(x0, 260);
          return 1750;

        case 'pitfall_coins':
          game.spawnPitfall(x0, 280);
          for (let i = 0; i < 4; i++) {
            const t = (i - 1.5) / 1.5;
            game.spawnGold(x0 + 30 + i * 75, 440 + t * t * 90);
          }
          return 1850;

        default:
          game.spawnGuard(x0);
          return 1550;
      }
    }
  }

  global.EscapeSpawner = {
    PatternSpawner
  };
})(window);
