// Collectibles, destructible fire states and the bridge keeper.
(function () {
  const Col = window.SWCollision;
  const Ent = window.SWEntities;
  const iconOrder = ['coin', 'oil', 'torch', 'steelSword', 'blueRobes', 'apple', 'bread', 'cheese', 'food'];
  const iconSheet = typeof Image !== 'undefined' ? new Image() : null;
  if (iconSheet) iconSheet.src = 'assets/sprites/world_pickups.png';
  const keeperImage = typeof Image !== 'undefined' ? new Image() : null;
  if (keeperImage) keeperImage.src = 'assets/sprites/bridge_keeper.png';
  const keeperStates = typeof Image !== 'undefined' ? new Image() : null;
  if (keeperStates) keeperStates.src = 'assets/sprites/bridge_keeper_states.png';
  const propArt = {
    crate: [9, 19, 13, 13], barrel: [10, 49, 11, 15],
    flag: [38, 35, 23, 29], brazier: [67, 32, 24, 32]
  };
  function propTileKind(tile) {
    if (tile.bg !== 'dCastle' || tile.w !== 32 || tile.h !== 32) return null;
    if (tile.tx === 0 && tile.ty === 0) return 'crate';
    if (tile.tx === 0 && tile.ty === 32) return 'barrel';
    if (tile.tx === 32 && tile.ty === 32) return 'flag';
    if (tile.tx === 64 && tile.ty === 32) return 'brazier';
    return null;
  }
  class WorldBarrel {
    constructor(x, y, kind = 'barrel') {
      this.kind = kind;
      [, , this.width, this.height] = propArt[kind];
      this.x = x; this.y = y; this.mask = 'worldProp';
      this.maskIsRect = true;
      this.xscale = this.width / 32; this.yscale = this.height / 32;
      this.hspeed = 0; this.vspeed = 0; this.gravity = 0.3;
      this.carrier = null; this.thrown = 0; this.destroyed = false;
    }
    step(game) {
      if (this.carrier && !this.carrier.dead) {
        this.x = this.carrier.x + 16 - this.width / 2;
        this.y = this.carrier.y - this.height + 8;
        return;
      }
      this.carrier = null;
      const vx = this.hspeed;
      const oldX = this.x, oldY = this.y;
      if (this.thrown && this.aimTarget && !this.aimTarget.dead && this.aimTarget.hp > 0) {
        const dx = this.aimTarget.x + 16 - (this.x + this.width / 2);
        const dy = this.aimTarget.y + 16 - (this.y + this.height / 2);
        if (Math.sign(dx) === Math.sign(this.hspeed) && Math.abs(dx) > 3) {
          const t = Math.max(1, Math.abs(dx / this.hspeed));
          const desired = dy / t - 0.15 * t;
          this.vspeed += Math.max(-0.8, Math.min(0.8, desired - this.vspeed));
        }
      }
      this.gravity = 0.3;
      Col.stepPhysics(game, this, true);
      if (this.thrown > 0) {
        this.thrown--;
        for (const e of game.enemies) {
          if (e.dead || e.hp <= 0) continue;
          const steps = Math.max(1, Math.ceil(Math.hypot(this.x - oldX, this.y - oldY) / 3));
          let hit = false;
          for (let i = 0; i <= steps && !hit; i++) {
            const x = oldX + (this.x - oldX) * i / steps;
            const y = oldY + (this.y - oldY) * i / steps;
            hit = [-5, 0, 5].some(pad => Col.entitiesCollideAt(this, x, y + pad, e));
          }
          if (hit) {
            e.hp -= 1;
            if (this.kind === 'brazier' && e.hp > 0) e.burn = 1;
            e.triggerAggro(game, this.thrower);
            e.hspeed = Math.sign(vx) * 2; e.vspeed = -2;
            game.effects.push(new Ent.FloatingText(e.x + 16, e.y - 4, '-1', '#ffffff', 24));
            this.shatter(game);
            return;
          }
        }
        if (Math.abs(vx) > 1 && this.hspeed === 0) { this.shatter(game); return; }
      }
      if (!Col.placeFree(game, this, this.x, this.y + 2)) this.hspeed *= 0.94;
      if (Math.abs(this.hspeed) < 0.15) this.hspeed = 0;
      if (!this.hspeed && !this.vspeed) this.thrown = 0;
      if (this.y > game.room.h || this.x < -32 || this.x > game.room.w) this.destroyed = true;
    }
    shatter(game) {
      this.destroyed = true;
      window.SWAudio.play(this.kind === 'brazier' ? 'sndFireCage' : 'sndSwordHit1', 0.35);
      for (let i = 0; i < 8; i++) game.effects.push(new Ent.Particle(this.x + this.width / 2, this.y + this.height / 2,
        (Math.random() - 0.5) * 4, -Math.random() * 3,
        this.kind === 'brazier' ? '#ff9944' : '#a77341', 20, 3, 0.18));
    }
    draw(ctx, game) {
      const atlas = game.backgrounds.dCastle;
      if (atlas) {
        ctx.save(); ctx.imageSmoothingEnabled = false;
        const [sx, sy] = propArt[this.kind];
        ctx.drawImage(atlas, sx, sy, this.width, this.height,
          Math.round(this.x), Math.round(this.y), this.width, this.height);
        ctx.restore();
      }
    }
  }
  const pickupSounds = {
    coin: 'pickupCoin', apple: 'pickupFood', bread: 'pickupFood', cheese: 'pickupFood', food: 'pickupFood',
    oil: 'pickupOil', torch: 'pickupTorch', steelSword: 'pickupSteel', steelArrows: 'pickupSteel',
    poisonArrows: 'pickupPoison', blueRobes: 'pickupUpgrade'
  };
  for (const name of new Set(Object.values(pickupSounds))) {
    if (window.SWAudio?.soundMeta) window.SWAudio.soundMeta[name] = { file: name + '.wav', kind: 0 };
  }
  function drawKeeper(ctx, x, y, flip = false, frame = 0) {
    if (!keeperImage?.complete || !keeperImage.naturalWidth) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y + 6));
    ctx.scale(0.75, 0.75);
    if (flip) { ctx.translate(36, 0); ctx.scale(-1, 1); }
    if (keeperStates?.complete && keeperStates.naturalWidth) {
      ctx.drawImage(keeperStates, frame * 36, 0, 36, 40, 0, 0, 36, 40);
    } else ctx.drawImage(keeperImage, 4, 2);
    ctx.restore();
  }
  const ITEMS = {
    coin: ['Gold coin', '#ffd45a'], food: ['Food', '#efaa61'],
    apple: ['Apple', '#ed6554'], bread: ['Bread', '#e5b46c'], cheese: ['Cheese', '#f1d25a'],
    oil: ['Can of Oil', '#df9b55'], torch: ['Torch', '#ff7733'],
    steelArrows: ['Steel Arrows', '#b9d0df'], poisonArrows: ['Poison Arrows', '#73dd72'],
    steelSword: ['Steel Sword', '#b9d0df'], blueRobes: ['Blue Robes', '#67aaff']
  };
  const DESCRIPTIONS = {
    coin: 'Adds 1 gold.', food: 'Restores 2 HP.', apple: 'Restores 2 HP.',
    bread: 'Restores 2 HP.', cheese: 'Restores 2 HP.',
    oil: 'Combine with a torch to unlock Fire Arrows.',
    torch: 'Combine with oil to unlock Fire Arrows.',
    steelArrows: 'Unlocks arrows that deal extra damage.',
    poisonArrows: 'Unlocks arrows that inflict poison.',
    steelSword: 'Increases Swordsman damage.',
    blueRobes: 'Transforms the Wizard into a faster Blue Wizard with a higher jump.'
  };
  function available(game, kind) {
    if (!(kind in DESCRIPTIONS) || ['coin', 'food', 'apple', 'bread', 'cheese'].includes(kind)) return true;
    return !game.equipment[kind] && !game.items.some(i => !i.destroyed && i.kind === kind);
  }

  class WorldPickup extends Ent.Orb {
    constructor(x, y, kind) {
      super(x, y);
      this.kind = kind;
      this.vspeed = -1;
    }
    collect(game) {
      if (this.destroyed) return;
      const kind = this.kind;
      const eq = game.equipment;
      const isFood = ['food', 'apple', 'bread', 'cheese'].includes(kind);
      if (isFood) {
        const hero = game.heroes.filter(h => !h.dead && game.stats[h.hpKey] < game.stats[h.hpMaxKey] &&
          Col.entitiesCollideAt(this, this.x, this.y, h)).sort((a, b) =>
          game.stats[a.hpKey] / game.stats[a.hpMaxKey] - game.stats[b.hpKey] / game.stats[b.hpMaxKey])[0];
        if (!hero) return;
        game.stats[hero.hpKey] = Math.min(game.stats[hero.hpMaxKey], game.stats[hero.hpKey] + 2);
      } else if (kind === 'coin') {
        game.gold += 1;
      } else {
        eq[kind] = true;
        if (eq.oil && eq.torch) eq.fireArrows = true;
      }
      this.destroyed = true;
      window.SWAudio.play(pickupSounds[kind] || 'pickupUpgrade', 0.65);
      const label = isFood ? '+2 HP' : kind === 'coin' ? '+1 gold' : ITEMS[kind][0];
      game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 8, label, ITEMS[kind][1], 40));
      if (kind === 'oil') {
        game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 22,
          'Covers your arrow in oil, allowing it to be set ablaze', '#ffb36b', 75));
      }
      if ((kind === 'oil' || kind === 'torch') && eq.fireArrows) {
        game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 22, 'Fire Arrows unlocked!', '#ff9944', 55));
      }
      if (!game.isMultiplayer || !game.isMultiplayer()) game.saveProgress?.();
    }
    draw(ctx, game) {
      const index = iconOrder.indexOf(this.kind);
      if (index >= 0 && iconSheet?.complete && iconSheet.naturalWidth > 0) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(iconSheet, index * 16, 0, 16, 16, Math.round(this.x + 10), Math.round(this.y + 10), 12, 12);
        ctx.restore();
        return;
      }
      const icons = {
        steelArrows: ['sMArrow', 'grayscale(1) brightness(1.55)'],
        poisonArrows: ['sMPArrow', 'none'],
        coin: ['sOrb', 'sepia(1) saturate(3)'],
        oil: ['sOrb', 'sepia(1) saturate(1.8)'],
        torch: ['sOrb', 'sepia(1) saturate(3) hue-rotate(335deg)'],
        steelSword: ['sOrb', 'grayscale(1) brightness(1.5)'],
        blueRobes: ['sOrb', 'hue-rotate(25deg) saturate(1.4)']
      };
      const [sprite, filter] = icons[this.kind] ||
        ['sOrb', this.kind === 'apple' ? 'sepia(1) saturate(4) hue-rotate(320deg)' : 'sepia(1) saturate(2)'];
      const scale = sprite === 'sMArrow' || sprite === 'sMPArrow' ? 0.45 : 0.4;
      ctx.save();
      ctx.filter = filter;
      game.drawSprite(sprite, 0, this.x + (32 - 32 * scale) / 2,
        this.y + (32 - 32 * scale) / 2, { xscale: scale, yscale: scale });
      ctx.restore();
    }
  }

  class WorldFeatures {
    constructor(game) {
      this.houses = [];
      this.barrels = [];
      this.corpseDrags = new Map();
      this.corpseButtons = new Set();
      this.burning = new Map();
      this.toll = null;
      let seed = 2166136261;
      for (const c of game.currentRoomName) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
      const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
      const spots = [];
      for (const s of game.solids) {
        if (s.mask !== 'sGroundMask') continue;
        const b = Col.getEntityAABB(s);
        const x = (b.left + b.right) / 2 - 16;
        const y = b.top - 32;
        const probe = { x, y, mask: 'sMask' };
        if (x > 32 && x < game.room.w - 64 && Col.placeFree(game, probe, x, y - 1) &&
            !Col.placeFree(game, probe, x, y + 2)) spots.push({ x, y });
      }
      const used = [];
      const pick = (fraction, gap) => {
        const options = spots.filter(p => used.every(q => Math.hypot(p.x - q.x, p.y - q.y) > gap));
        options.sort((a, b) => Math.abs(a.x - game.room.w * fraction) - Math.abs(b.x - game.room.w * fraction));
        if (!options.length) return null;
        used.push(options[0]); return options[0];
      };
      if (game.currentRoomName === 'CrimsonCitadel') {
        // Replace a short stretch of flat ground with a traversable bridge.
        const ground = game.solids.filter(s => s.mask === 'sGroundMask');
        const spans = ground.filter(s => [-32, 0, 32, 64].every(dx =>
          ground.some(q => q.x === s.x + dx && q.y === s.y)) &&
          Col.placeFree(game, { mask: 'sMask' }, s.x - 32, s.y - 33) &&
          Col.placeFree(game, { mask: 'sMask' }, s.x + 32, s.y - 33));
        spans.sort((a, b) => Math.abs(a.x - game.room.w * 0.55) - Math.abs(b.x - game.room.w * 0.55));
        const p = spans[0];
        if (p) {
          const left = p.x - 32, floor = p.y, right = p.x + 96;
          game.solids = game.solids.filter(s => !(s.mask === 'sGroundMask' && s.x >= left && s.x < right && s.y >= floor));
          for (let x = left; x < right; x += 32) game.platforms.push({ x, y: floor });
          const gate = { x: p.x + 8, y: floor - 128, mask: 'sGroundMask', maskIsRect: true, yscale: 4, xscale: 0.5, solid: true };
          game.solids.push(gate);
          this.toll = { x: p.x + 16, floor, left, right, gate, open: false, talking: false, cost: 5 };
          used.push({ x: p.x, y: floor - 32 });
        }
      }
      for (const f of [0.28, 0.72]) {
        const p = pick(f, 75);
        if (p) this.houses.push({ x: p.x - 8, y: p.y - 12, w: 48, h: 44, fire: 0, wet: 0, ruined: false });
      }
      if (this.houses.length) {
        const first = this.houses[0];
        const neighbor = spots.filter(p => Math.abs(p.y - 12 - first.y) < 4 &&
          Math.abs(p.x - 8 - first.x) >= 48 && Math.abs(p.x - 8 - first.x) < 100 &&
          used.every(q => Math.hypot(p.x - q.x, p.y - q.y) > 46))[0];
        if (neighbor) {
          used.push(neighbor);
          this.houses.push({ x: neighbor.x - 8, y: neighbor.y - 12, w: 48, h: 44, fire: 0, wet: 0, ruined: false });
        }
      }
      const kinds = ['oil', 'torch', 'steelArrows', 'poisonArrows', 'food'];
      for (let i = 0; i < 3; i++) {
        const p = pick(0.15 + rand() * 0.7, 48);
        if (p) {
          const kind = i < 2 ? kinds[i] : kinds[2 + Math.floor(rand() * 3)];
          if (!available(game, kind) || i === 2 && rand() < 0.5) continue;
          const item = new WorldPickup(p.x, p.y - 4, kind);
          item.hspeed = 0; item.vspeed = 0;
          game.items.push(item);
        }
      }
      for (const tile of game.room.tiles) {
        const kind = propTileKind(tile);
        if (!kind) continue;
        const [sx, sy] = propArt[kind];
        this.barrels.push(new WorldBarrel(tile.x + sx - tile.tx, tile.y + sy - tile.ty, kind));
      }
      this.scenery = window.SWInteractiveScenery ? new window.SWInteractiveScenery(game, pick, rand) : null;
    }

    interactBarrel(game, hero, drop = false) {
      if (!hero || hero.dead) return;
      const held = this.barrels.find(b => !b.destroyed && b.carrier === hero);
      if (held) {
        held.carrier = null;
        held.x = hero.x + 16 - held.width / 2;
        held.y = hero.y + (drop ? 20 : 16 - held.height / 2);
        held.hspeed = drop ? 0 : (hero.left ? -5 : 5);
        held.vspeed = drop ? 0 : -0.6;
        held.thrown = drop ? 0 : 90;
        held.thrower = hero;
        const dir = hero.left ? -1 : 1;
        held.aimTarget = drop ? null : game.enemies.filter(e => !e.dead && e.hp > 0 &&
          (e.x + 16 - (hero.x + 16)) * dir > -8 &&
          (e.x + 16 - (hero.x + 16)) * dir < 180 && Math.abs(e.y - hero.y) < 80 &&
          !Col.collisionLineSolid(game, hero.x + 16, hero.y + 12, e.x + 16, e.y + 16))
          .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))[0] || null;
        if (held.aimTarget) {
          const target = Col.getEntityAABB(held.aimTarget);
          const dx = (target.left + target.right) / 2 - (held.x + held.width / 2);
          const dy = (target.top + target.bottom) / 2 - (held.y + held.height / 2);
          const frames = Math.max(1, Math.abs(dx) / 5);
          held.vspeed = Math.max(-3, Math.min(3, dy / frames - 0.15 * frames));
        }
        return true;
      }
      const barrel = this.barrels.filter(b => !b.destroyed && !b.carrier && !b.thrown &&
        Math.hypot(b.x - hero.x, b.y - hero.y) < 38)
        .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))[0];
      if (barrel) { barrel.carrier = hero; barrel.hspeed = 0; barrel.vspeed = 0; return true; }
      return false;
    }

    stepCorpses(game) {
      this.corpseInteractions = new Set();
      for (const hero of game.heroes) {
        const input = game.getHeroInput(hero);
        const local = !game.isMultiplayer() || game.mp?.getPlayer(hero.ownerId)?.isLocal;
        const held = !!input && !hero.dead && (local ? game.input.isDown('KeyV') : !!input.corpseHold);
        const previous = this.corpseDrags.get(hero);
        if (held && !this.corpseButtons?.has(hero)) {
          const carryingBarrel = this.barrels.some(b => !b.destroyed && b.carrier === hero);
          const corpse = !carryingBarrel && game.enemies.filter(e => e.dead && !e.corpseCarry && !e.corpseFlight &&
            Math.hypot(e.x - hero.x, e.y - hero.y) < 46)
            .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))[0];
          if (corpse) {
            corpse.corpseCarry = hero;
            this.corpseDrags.set(hero, corpse);
            this.corpseInteractions.add(hero);
          } else {
            if (this.interactBarrel(game, hero, local
              ? game.input.isDown('ShiftLeft') || game.input.isDown('ShiftRight')
              : !!input.corpseDrop)) this.corpseInteractions.add(hero);
          }
        }
        if (!held && previous) {
          previous.corpseCarry = null;
          previous.corpseFlight = { ticks: 60, hit: new Set() };
          previous.x = hero.x;
          previous.y = hero.y;
          previous.hspeed = hero.left ? -5 : 5;
          previous.vspeed = 0;
          const dir = hero.left ? -1 : 1;
          const target = game.enemies.filter(e => !e.dead && e.hp > 0 &&
            (e.x - hero.x) * dir > -8 && (e.x - hero.x) * dir < 120 &&
            Math.abs(e.y - hero.y) < 48 &&
            !Col.collisionLineSolid(game, hero.x + 16, hero.y + 16, e.x + 16, e.y + 16))
            .sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))[0];
          if (target) {
            const frames = Math.max(1, Math.abs(target.x - hero.x) / 5);
            previous.vspeed = Math.max(-3, Math.min(3, (target.y - hero.y) / frames - 0.15 * frames));
          }
          this.corpseDrags.delete(hero);
        }
        if (held) this.corpseButtons.add(hero); else this.corpseButtons.delete(hero);
      }
      for (const [hero, corpse] of this.corpseDrags) {
        const tx = hero.x + (hero.left ? 28 : -28);
        const ty = hero.y + 8;
        const nx = corpse.x + Math.max(-4, Math.min(4, tx - corpse.x));
        const ny = corpse.y + Math.max(-4, Math.min(4, ty - corpse.y));
        if (Col.placeFree(game, corpse, nx, corpse.y)) corpse.x = nx;
        if (Col.placeFree(game, corpse, corpse.x, ny)) corpse.y = ny;
      }
      for (const corpse of game.enemies) {
        if (!corpse.corpseFlight) continue;
        const ox = corpse.x, oy = corpse.y;
        const vx = corpse.hspeed;
        corpse.gravity = 0.3;
        Col.stepPhysics(game, corpse, true);
        for (const enemy of game.enemies) {
          if (enemy.dead || enemy.hp <= 0 || corpse.corpseFlight.hit.has(enemy)) continue;
          const steps = Math.max(1, Math.ceil(Math.hypot(corpse.x - ox, corpse.y - oy) / 4));
          for (let i = 0; i <= steps; i++) {
            if (Col.entitiesCollideAt(corpse, ox + (corpse.x - ox) * i / steps,
              oy + (corpse.y - oy) * i / steps, enemy)) {
              enemy.stunTicks = Math.max(enemy.stunTicks || 0, 30);
              corpse.corpseFlight.hit.add(enemy);
              game.effects.push(new Ent.FloatingText(enemy.x + 16, enemy.y - 8, 'Stunned!', '#ffe27b', 30));
              break;
            }
          }
        }
        if (--corpse.corpseFlight.ticks <= 0 || Math.abs(corpse.hspeed) < 0.1 && !corpse.vspeed) {
          corpse.corpseFlight = null;
          corpse.hspeed = 0; corpse.vspeed = 0;
        } else if (!corpse.hspeed && vx) corpse.hspeed = 0;
      }
    }

    dropLoot(game, enemy) {
      const drop = kind => { if (available(game, kind)) game.items.push(new WorldPickup(enemy.x, enemy.y, kind)); };
      if (Math.random() < 0.2) drop('coin');
      if (Math.random() < 0.05) drop(['apple', 'bread', 'cheese'][Math.floor(Math.random() * 3)]);
      if (enemy.displayName === 'Footman' && Math.random() < 0.03) drop('steelSword');
      if (enemy.displayName === 'Pyro Mage' && Math.random() < 0.02) drop('blueRobes');
      if (enemy.displayName.includes('Archer') && Math.random() < 0.04) {
        drop(Math.random() < 0.5 ? 'steelArrows' : 'poisonArrows');
      }
    }

    hitBuilding(x, y) {
      const house = this.houses.find(h => !h.ruined && x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
      if (!house) return false;
      if (!house.fire) house.fire = 1;
      return true;
    }

    chooseToll(game, choice) {
      const t = this.toll;
      if (!t || !t.talking || t.open) return;
      if (choice === 'leave') { t.talking = false; t.canAttack = true; return; }
      if (choice === 'pay' && game.gold < t.cost) {
        game.effects.push(new Ent.FloatingText(t.x, t.floor - 48, 'Not enough gold', '#ff9966', 40));
        return;
      }
      if (choice === 'pay') game.gold -= t.cost;
      t.open = true; t.talking = false; t.gate.destroyed = true;
      Col.buildSpatialGrid(game);
      game.effects.push(new Ent.FloatingText(t.x, t.floor - 48, choice === 'pay' ? 'Toll paid' : 'Gate opened', '#ffd45a', 45));
      if (!game.isMultiplayer()) game.saveProgress?.();
    }

    makeKeeperHostile(game) {
      const t = this.toll;
      if (!t || t.hostile || t.open) return;
      t.hostile = true;
      const keeper = new window.SWEnemy.EnemySwordsman(t.x - 32, t.floor - 32,
        { displayName: 'Bridge Keeper', hp: 4, xpReward: 2, runSpeed: 1.8 });
      keeper.draw = function(ctx, game) {
        const frames = window.SW_ASSETS?.sprites?.[this.sprite]?.frames || 1;
        const progress = Math.min(0.999, this.imageIndex / frames);
        let frame = 0;
        if (this.dead || this.hp <= 0) frame = 4 + Math.min(2, Math.floor(progress * 3));
        else if (this.sprite.includes('Attk')) frame = 1 + Math.min(2, Math.floor(progress * 3));
        drawKeeper(ctx, this.x + 2, this.y - 3, !!this.left, frame);
        if (this.hp < this.maxHp && this.hp > 0) {
          ctx.fillStyle = '#33283a'; ctx.fillRect(this.x + 4, this.y - 7, 24, 3);
          ctx.fillStyle = '#e5b35a'; ctx.fillRect(this.x + 4, this.y - 7, 24 * this.hp / this.maxHp, 3);
        }
      };
      t.keeper = keeper;
      game.enemies.push(keeper);
    }

    keeperHitTarget() {
      const t = this.toll;
      return t && t.canAttack && !t.hostile && !t.open
        ? { x: t.x - 32, y: t.floor - 32, mask: 'sMask' } : null;
    }

    provokeKeeper(game) {
      this.makeKeeperHostile(game);
    }

    tollAction(game, hero, action) {
      const t = this.toll;
      if (!t || t.open || !hero || hero.dead ||
          Math.hypot(hero.x + 16 - t.x, hero.y + 32 - t.floor) >= 55) return;
      if (action === 'talk') t.talking = !t.talking;
      else if (t.talking && ['pay', 'leave'].includes(action)) this.chooseToll(game, action);
    }

    syncState() {
      return {
        scenery: this.scenery?.syncState(),
        houses: this.houses.map(h => ({ fire: h.fire, ruined: h.ruined })),
        barrels: this.barrels.map(b => ({ x: b.x, y: b.y, destroyed: b.destroyed, carrierSlot: b.carrier?.slotIndex ?? null })),
        toll: this.toll ? { open: this.toll.open, talking: this.toll.talking, hostile: !!this.toll.hostile, canAttack: !!this.toll.canAttack } : null
      };
    }

    applyState(game, state) {
      if (!state) return;
      this.scenery?.applyState(game, state.scenery);
      if (Array.isArray(state.houses)) state.houses.forEach((s, i) => {
        if (this.houses[i]) { this.houses[i].fire = s.fire; this.houses[i].ruined = s.ruined; }
      });
      if (Array.isArray(state.barrels)) state.barrels.forEach((s, i) => {
        const b = this.barrels[i];
        if (b) { b.x = s.x; b.y = s.y; b.destroyed = !!s.destroyed; b.netCarrierSlot = s.carrierSlot; }
      });
      if (this.toll && state.toll) {
        const t = this.toll;
        if (state.toll.hostile && !t.hostile) this.makeKeeperHostile(game);
        if (t.open !== !!state.toll.open) {
          t.gate.destroyed = !!state.toll.open;
          Col.buildSpatialGrid(game);
        }
        t.open = !!state.toll.open; t.talking = !!state.toll.talking;
        t.canAttack = !!state.toll.canAttack;
      }
    }

    handlePointer(game, x, y) {
      const t = this.toll;
      if (!t || t.open || t.hostile) return false;
      const guest = game.net && game.net.isGuest();
      const queue = action => {
        const player = game.mp?.getPlayer(game.net.myPlayerId);
        if (player) player.input.worldAction = action;
      };
      if (!t.talking && x >= t.x - 30 && x <= t.x && y >= t.floor - 32 && y <= t.floor &&
          game.heroes.some(h => !h.dead && game.getHeroInput(h) && Math.hypot(h.x + 16 - t.x, h.y + 32 - t.floor) < 55)) {
        if (guest) queue('talk'); else t.talking = true;
        return true;
      }
      if (t.talking) {
        const row = Math.floor((y - (t.floor - 78)) / 15);
        if (x >= t.x - 105 && x <= t.x + 75 && row >= 0 && row < 2) {
          const action = ['pay', 'leave'][row];
          if (guest) queue(action); else this.chooseToll(game, action);
          return true;
        }
      }
      return false;
    }

    step(game) {
      this.stepCorpses(game);
      this.scenery?.step(game);
      for (const barrel of this.barrels) if (!barrel.destroyed) barrel.step(game);
      // Fire spreads between nearby units and houses. Enemies can extinguish a house before ignition.
      const units = [...game.heroes.filter(h => !h.dead), ...game.enemies.filter(e => !e.dead)];
      for (const e of game.enemies) if (e.burn === 2 && e.alarm4 > 0 && !this.burning.has(e)) this.burning.set(e, 90);
      for (const [u, ticks] of this.burning) {
        if (ticks <= 0 || u.dead) { this.burning.delete(u); continue; }
        this.burning.set(u, ticks - 1);
        if (ticks % 30 === 0) {
          if (u.hpKey) game.stats[u.hpKey] = Math.max(0, game.stats[u.hpKey] - 1);
          else if (u.hp > 0) u.hp -= 1;
          for (const v of units) {
            if (v !== u && !this.burning.has(v) && Math.hypot(v.x - u.x, v.y - u.y) < 28) this.burning.set(v, 90);
          }
          for (const h of this.houses) if (!h.ruined && !h.fire &&
            Math.hypot(h.x + 24 - (u.x + 16), h.y + 22 - (u.y + 16)) < 42) h.fire = 1;
        }
        if (Math.random() < 0.3) game.effects.push(new Ent.Particle(u.x + 16, u.y + 12, 0, -1, '#ff8833', 12, 2, 0));
      }
      for (const h of this.houses) {
        if (!h.fire || h.ruined) continue;
        const defender = game.enemies.some(e => !e.dead && Math.hypot(e.x + 16 - (h.x + 24), e.y + 16 - (h.y + 22)) < 45);
        h.wet = defender ? h.wet + 1 : 0;
        if (h.wet >= 30 && h.fire < 90) { h.fire = 0; h.wet = 0; continue; }
        h.fire++;
        if (h.fire >= 90) {
          for (const u of units) if (!this.burning.has(u) &&
            Math.hypot(u.x + 16 - (h.x + 24), u.y + 16 - (h.y + 22)) < 48) this.burning.set(u, 90);
          if (h.fire % 30 === 0) for (const other of this.houses) {
            if (other !== h && !other.fire && !other.ruined && Math.hypot(other.x - h.x, other.y - h.y) < 100) other.fire = 1;
          }
        }
        if (h.fire >= 360) { h.ruined = true; h.fire = 0; }
      }
      const t = this.toll;
      if (t?.hostile && !t.open && t.keeper?.dead) {
        t.open = true; t.gate.destroyed = true;
        Col.buildSpatialGrid(game);
      }
      if (t && !t.open) {
        if (t.hostile) return;
        const hero = game.heroes.find(h => !h.dead && game.getHeroInput(h) && Math.hypot(h.x + 16 - t.x, h.y + 32 - t.floor) < 55);
        const owner = hero && game.mp?.getPlayer(hero.ownerId);
        const input = hero && (!game.isMultiplayer() || owner?.isLocal) ? game.input : null;
        if (!hero) t.talking = false;
        else if (input?.isPressed('KeyV') && !this.corpseInteractions.has(hero)) this.tollAction(game, hero, 'talk');
        if (t.talking && input) {
          if (input.isPressed('KeyI')) this.chooseToll(game, 'pay');
          else if (input.isPressed('KeyO')) this.chooseToll(game, 'leave');
        }
      }
    }

    draw(ctx, game) {
      ctx.save();
      this.scenery?.draw(ctx, game);
      for (const barrel of this.barrels) {
        if (barrel.destroyed) continue;
        barrel.draw(ctx, game);
        const hero = game.heroes.find(h => !h.dead && game.getHeroInput(h) &&
          (barrel.carrier === h || barrel.netCarrierSlot === h.slotIndex ||
           Math.hypot(barrel.x - h.x, barrel.y - h.y) < 38));
        if (hero) {
          const held = barrel.carrier === hero || barrel.netCarrierSlot === hero.slotIndex;
          ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center';
          ctx.fillStyle = '#231a20'; ctx.fillText(held ? 'V Throw · Shift+V Drop' : 'V Lift', barrel.x + 17, barrel.y - 2);
          ctx.fillStyle = '#ffe3a1'; ctx.fillText(held ? 'V Throw · Shift+V Drop' : 'V Lift', barrel.x + 16, barrel.y - 3);
        }
      }
      for (const h of this.houses) {
        ctx.fillStyle = h.ruined ? '#51444a' : '#aa7954'; ctx.fillRect(h.x + 5, h.y + 15, 38, 29);
        ctx.fillStyle = '#63444a'; ctx.beginPath(); ctx.moveTo(h.x, h.y + 17);
        ctx.lineTo(h.x + 24, h.y); ctx.lineTo(h.x + 48, h.y + 17); ctx.fill();
        ctx.fillStyle = '#493540'; ctx.fillRect(h.x + 19, h.y + 27, 10, 17);
        if (h.fire) {
          ctx.fillStyle = '#ff7833';
          for (let i = 0; i < 4; i++) ctx.fillRect(h.x + 5 + i * 10, h.y + 14 - (h.fire >= 90 ? 5 : 0) + Math.sin(game.rallyTimer + h.fire * 0.1 + i) * 3, 5, 10);
        }
      }
      const t = this.toll;
      if (t) {
        ctx.fillStyle = '#252943';
        ctx.fillRect(t.left, t.floor + 4, t.right - t.left, game.room.h - t.floor);
        ctx.fillStyle = '#80583e';
        for (let x = t.left; x < t.right; x += 8) ctx.fillRect(x, t.floor - 3, 7, 7);
        if (!t.open) {
          ctx.fillStyle = '#68432e'; ctx.fillRect(t.x - 8, t.floor - 128, 16, 128);
          ctx.fillStyle = '#d8a55d'; ctx.fillRect(t.x - 8, t.floor - 128, 16, 4);
        }
        if (!t.hostile) {
          drawKeeper(ctx, t.x - 32, t.floor - 36);
          ctx.textAlign = 'center'; ctx.font = 'bold 8px monospace'; ctx.fillStyle = '#ffe49b';
          if (t.talking) {
            ctx.fillStyle = '#292333'; ctx.fillRect(t.x - 105, t.floor - 132, 180, 100);
            ctx.strokeStyle = '#c59b59'; ctx.strokeRect(t.x - 105, t.floor - 132, 180, 100);
            ctx.textAlign = 'left'; ctx.fillStyle = '#ffe49b';
            ctx.fillText('Bridge Keeper', t.x - 98, t.floor - 120);
            ctx.fillStyle = '#f4e8d0'; ctx.font = '8px monospace';
            ctx.fillText('This bridge is under my care.', t.x - 98, t.floor - 106);
            ctx.fillText(t.cost + ' gold to cross. Do we have a deal?', t.x - 98, t.floor - 94);
            ctx.fillStyle = '#ffe49b';
            ['I  Pay the toll', 'O  Leave'].forEach((v, i) =>
              ctx.fillText(v, t.x - 98, t.floor - 68 + i * 15));
          } else if (!t.open) ctx.fillText('V: Talk to keeper', t.x - 18, t.floor - 40);
        }
      }
      ctx.restore();
    }
  }
  window.SWWorldPickup = WorldPickup;
  window.SWPropTileKind = propTileKind;
  window.SWItemInfo = Object.fromEntries(Object.keys(ITEMS).map(k => [k, {
    label: ITEMS[k][0], color: ITEMS[k][1], desc: DESCRIPTIONS[k]
  }]));
  window.SWWorldFeatures = WorldFeatures;
})();
