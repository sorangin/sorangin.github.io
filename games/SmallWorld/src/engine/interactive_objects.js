// Illustrated, interactive scenery. Positions use the ground surface as their baseline.
(function () {
  const Col = window.SWCollision;
  const ink = '#382d38', wood = '#95603e', light = '#d49a58', gold = '#e9b958';
  const kinds = ['mushroom', 'bridge', 'lever', 'bucket', 'hay', 'burst', 'cart', 'bell',
    'campfire', 'chest', 'pot', 'switch', 'snowball'];
  function rect(c, color, x, y, w, h) { c.fillStyle = color; c.fillRect(x, y, w, h); }
  function poly(c, color, points) {
    c.fillStyle = color; c.beginPath(); c.moveTo(...points[0]);
    for (const p of points.slice(1)) c.lineTo(...p);
    c.closePath(); c.fill();
  }
  function oval(c, color, x, y, rx, ry) {
    c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
  }
  function line(c, color, points, width = 1) {
    c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(...points[0]);
    for (const p of points.slice(1)) c.lineTo(...p);
    c.stroke();
  }
  class InteractiveScenery {
    constructor(game, pick, rand) {
      this.objects = []; this.shots = []; this.buttons = new Set(); this.tick = 0;
      this.gate = null;
      if (game.currentRoomName === 'MMRoom') return;
      // Each stage has a different selection, placed on valid ground.
      const stages = ['TestRoom', 'TestRoomJungle', 'TestRoom2', 'JungleTemple',
        'CrimsonCitadel', 'TwilightRuins', 'SkyBastion', 'ObsidianSanctum'];
      const start = Math.max(0, stages.indexOf(game.currentRoomName)) * 3;
      const selection = Array.from({ length: 5 }, (_, i) => kinds[(start + i) % kinds.length]);
      if (selection.includes('lever') || selection.includes('switch')) {
        const p = pick(0.88, 55);
        if (p) {
          this.gate = { x: p.x + 13, y: p.y - 32, mask: 'sGroundMask', maskIsRect: true,
            xscale: 0.2, yscale: 2, solid: true, destroyed: false };
          game.solids.push(this.gate);
        }
      }
      for (let i = 0; i < selection.length; i++) {
        const p = pick(0.12 + i * 0.18 + rand() * 0.035, selection[i] === 'bridge' ? 100 : 52);
        if (!p) continue;
        this.objects.push({ kind: selection[i], x: p.x + 16, floor: p.y + 32,
          active: false, used: false, timer: 0, speed: 0, dir: 1 });
      }
      for (const o of this.objects) if (o.kind === 'bridge') {
        const ground = game.solids.filter(s => s.mask === 'sGroundMask' && s.y === o.floor);
        if ([-48,-16,16,48].every(dx => ground.some(s => s.x === o.x + dx))) {
          o.gap = true;
          game.solids = game.solids.filter(s => !(s.mask === 'sGroundMask' && s.y === o.floor &&
            (s.x === o.x - 16 || s.x === o.x + 16)));
        }
        o.plats = [];
        for (let dx = -32; dx <= 32; dx += 32) {
          const p = { x: o.x + dx - 16, y: o.floor - 10 };
          o.plats.push(p); game.platforms.push(p);
        }
      }
    }
    near(o, h) {
      return Math.abs(h.x + 16 - o.x) < (o.kind === 'bridge' ? 45 : 30) &&
        Math.abs(h.y + 32 - o.floor) < 35;
    }
    particles(game, x, y, color, count = 12) {
      for (let i = 0; i < count; i++) game.effects.push(new window.SWEntities.Particle(
        x, y, (Math.random() - 0.5) * 4, -Math.random() * 3, color, 22, 2, 0.13));
    }
    sound(kind) {
      const sounds = { lever: 'sndSwordHit2', switch: 'sndSwordHit2', bucket: 'sndSwish',
        cart: 'sndOgreLand', bell: 'sndHeal1', campfire: 'sndHeal1', chest: 'pickupCoin',
        pot: 'sndSwordHit1', snowball: 'sndSwish', burst: 'sndKegExplode1' };
      const audio = window.SWAudio;
      if (kind === 'bell' && audio?.ctx && audio.sfxEnabled) {
        const ctx = audio.ctx, osc = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
        osc.type = 'sine'; osc.frequency.setValueAtTime(880, now);
        gain.gain.setValueAtTime(0.09 * audio.sfxVolume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
        osc.connect(gain); gain.connect(ctx.destination); osc.start(now); osc.stop(now + 0.8);
      } else if (sounds[kind]) audio?.play(sounds[kind], 0.35);
    }
    throwSnowball(game, hero) {
      hero.snowball = false;
      const x = hero.x + 16, y = hero.y + 16, dir = hero.left ? -1 : 1;
      const target = game.enemies.filter(e => !e.dead && e.hp > 0 &&
        (e.x + 16 - x) * dir > -6 && (e.x + 16 - x) * dir < 140 &&
        Math.abs(e.y + 16 - y) < 48 && !Col.collisionLineSolid(game, x, y, e.x + 16, e.y + 16))
        .sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))[0];
      const frames = target ? Math.max(1, Math.abs(target.x - hero.x) / 4) : 1;
      const vy = target ? Math.max(-2, Math.min(2, (target.y + 16 - y) / frames - 0.035 * frames)) : 0;
      this.shots.push({ x, y, vx: dir * 4, vy, life: 65 });
    }
    interact(game, hero) {
      if (!hero || hero.dead) return false;
      const o = this.objects.filter(o => this.near(o, hero) &&
        !['mushroom', 'bridge', 'hay', 'switch'].includes(o.kind))
        .sort((a, b) => Math.abs(a.x - hero.x - 16) - Math.abs(b.x - hero.x - 16))[0];
      if (!o || o.kind === 'snowball' && o.used && !hero.snowball) {
        if (!hero.snowball) return false;
        this.throwSnowball(game, hero);
        return true;
      }
      switch (o.kind) {
        case 'lever': case 'switch':
          o.active = !o.active;
          if (this.gate) {
            this.gate.destroyed = o.active;
            Col.buildSpatialGrid(game);
          }
          break;
        case 'bucket': {
          if (o.timer) return false;
          const house = game.worldFeatures.houses.filter(h => h.fire && !h.ruined &&
            Math.hypot(h.x + 24 - o.x, h.y + 22 - o.floor) < 140)[0];
          if (house) { house.fire = 0; house.wet = 0; }
          for (const [u] of game.worldFeatures.burning) if (Math.hypot(u.x + 16 - o.x, u.y + 16 - o.floor) < 65)
            game.worldFeatures.burning.delete(u);
          o.timer = 180; this.particles(game, o.x, o.floor - 15, '#73cbe8'); break;
        }
        case 'burst':
          if (o.used || o.timer) return false;
          o.timer = 35; break;
        case 'cart':
          o.dir = hero.left ? -1 : 1; o.speed = o.speed ? 0 : 2.5 * o.dir; break;
        case 'bell':
          o.timer = 60;
          for (const e of game.enemies) if (!e.dead && Math.hypot(e.x + 16 - o.x, e.y + 16 - o.floor) < 150)
            e.triggerAggro(game, hero);
          break;
        case 'campfire': {
          if (o.timer) return false;
          const key = hero.hpKey;
          const food = game.items.find(i => !i.destroyed && ['food','apple','bread','cheese'].includes(i.kind) &&
            Math.hypot(i.x + 16 - o.x, i.y + 16 - o.floor) < 55);
          if (food) food.destroyed = true;
          if (key) game.stats[key] = Math.min(game.stats[hero.hpMaxKey], game.stats[key] + (food ? 3 : 1));
          hero.rallyTicks = Math.max(hero.rallyTicks || 0, 90);
          if (food) game.effects.push(new window.SWEntities.FloatingText(o.x, o.floor - 30, 'Cooked meal', '#ffe3a1', 40));
          o.timer = 240; break;
        }
        case 'chest': case 'pot':
          if (o.used) return false;
          o.used = true;
          if (o.kind === 'chest') {
            const loot = ['coin', 'coin', 'apple', 'bread', 'cheese'][Math.floor(Math.random() * 5)];
            game.items.push(new window.SWWorldPickup(o.x - 16, o.floor - 30, loot));
          } else if (Math.random() < 0.45) {
            game.items.push(new window.SWWorldPickup(o.x - 16, o.floor - 30, 'coin'));
          }
          this.particles(game, o.x, o.floor - 10, light); break;
        case 'snowball':
          if (hero.snowball) {
            this.throwSnowball(game, hero);
          } else if (!o.used) { o.used = true; hero.snowball = true; }
          else return false;
          break;
        default: return false;
      }
      if (o.kind !== 'burst') this.sound(o.kind);
      return true;
    }
    step(game) {
      this.tick++;
      const units = [...game.heroes, ...game.enemies].filter(u => !u.dead);
      for (const o of this.objects) {
        if (o.timer > 0) {
          o.timer--;
          if (o.kind === 'burst' && !o.timer && !o.used) {
            o.used = true;
            this.sound('burst');
            this.particles(game, o.x, o.floor - 12, '#ff9b42', 36);
            for (const u of units) if (Math.hypot(u.x + 16 - o.x, u.y + 16 - o.floor) < 55) {
              u.hspeed = u.x + 16 < o.x ? -3 : 3; u.vspeed = -3;
            }
          }
        }
        if (o.kind === 'bridge') {
          const weight = units.filter(u => Math.abs(u.x + 16 - o.x) < 45 &&
            Math.abs(u.y + 32 - (o.floor - 10)) < 8).length;
          o.sag = (o.sag || 0) + (Math.min(5, weight * 2) - (o.sag || 0)) * 0.12;
          o.plats?.forEach((p, i) => { p.y = o.floor - 10 + Math.round(Math.sin(this.tick / 22 + i) * 2 + o.sag * (i === 1 ? 1 : 0.4)); });
        }
        if (o.kind === 'switch') {
          const pressed = units.some(u => Math.abs(u.x + 16 - o.x) < 12 &&
            Math.abs(u.y + 32 - o.floor) < 5);
          if (pressed && !o.pressed) {
            o.active = !o.active;
            if (this.gate) { this.gate.destroyed = o.active; Col.buildSpatialGrid(game); }
          }
          o.pressed = pressed;
        }
        if (o.kind === 'mushroom' || o.kind === 'hay') for (const u of units) {
          const feet = u.y + 32;
          if (u.vspeed > 1 && Math.abs(u.x + 16 - o.x) < 15 &&
            feet >= o.floor - 12 && feet <= o.floor + 5) {
            u.vspeed = o.kind === 'mushroom' ? -8 : -0.5;
            o.timer = 12;
          }
        }
        if (o.kind === 'cart' && o.speed) {
          const probe = { x: o.x - 12, y: o.floor - 20, mask: 'sMask', xscale: 0.7, yscale: 0.5 };
          if (Col.placeFree(game, probe, probe.x + o.speed, probe.y) &&
              !Col.placeFree(game, probe, probe.x + o.speed, probe.y + 24)) o.x += o.speed;
          else o.speed = 0;
        }
      }
      for (const h of game.heroes) {
        const input = game.getHeroInput(h);
        const local = !game.isMultiplayer() || game.mp?.getPlayer(h.ownerId)?.isLocal;
        const pressed = !!input && (local ? game.input.isDown('KeyV') : !!input.sceneryAction);
        if (pressed && !this.buttons.has(h) && !game.worldFeatures.corpseInteractions?.has(h)) this.interact(game, h);
        if (pressed) this.buttons.add(h); else this.buttons.delete(h);
      }
      for (const s of this.shots) {
        const ox = s.x, oy = s.y;
        s.x += s.vx; s.y += s.vy; s.vy += 0.07; s.life--;
        const probe = { mask: 'sGroundMask', maskIsRect: true, xscale: 0.25, yscale: 0.25 };
        if (!Col.placeFree(game, probe, s.x - 4, s.y - 4)) s.life = 0;
        for (const e of game.enemies) {
          if (e.dead) continue;
          for (let i = 0; i <= 2; i++) {
            if (Col.entitiesCollideAt(probe, ox + (s.x - ox) * i / 2 - 4,
              oy + (s.y - oy) * i / 2 - 4, e)) {
              e.slowTicks = Math.max(e.slowTicks || 0, 90); s.life = 0; break;
            }
          }
          if (!s.life) break;
        }
      }
      this.shots = this.shots.filter(s => s.life > 0);
    }
    syncState() {
      return { tick: this.tick, objects: this.objects.map(o => ({ x: o.x, active: o.active, used: o.used, timer: o.timer, speed: o.speed })),
        gateOpen: !!this.gate?.destroyed, shots: this.shots.map(s => ({ ...s })) };
    }
    applyState(game, state) {
      if (!state) return;
      this.tick = state.tick || 0;
      state.objects?.forEach((s, i) => { if (this.objects[i]) Object.assign(this.objects[i], s); });
      this.shots = state.shots || [];
      if (this.gate && this.gate.destroyed !== !!state.gateOpen) {
        this.gate.destroyed = !!state.gateOpen; Col.buildSpatialGrid(game);
      }
    }
    draw(c, game) {
      c.save(); c.imageSmoothingEnabled = false;
      if (this.gate && !this.gate.destroyed) {
        const g = this.gate;
        rect(c, ink, g.x - 2, g.y, 10, 64);
        rect(c, wood, g.x, g.y + 2, 6, 60);
        for (let y = g.y + 8; y < g.y + 60; y += 14) rect(c, gold, g.x, y, 6, 2);
      }
      for (const o of this.objects) {
        c.save(); c.translate(Math.round(o.x), Math.round(o.floor));
        const t = this.tick;
        if (o.kind === 'bridge') {
          if (o.gap) {
            rect(c, '#344b65', -16, 0, 64, 32);
            for (let x = -15; x < 47; x += 10) {
              rect(c, '#5f8292', x, 4 + Math.round(Math.sin(t / 18 + x) * 2), 7, 2);
              rect(c, '#476776', x + 2, 17, 6, 1);
            }
          }
          for (const side of [-1, 1]) {
            rect(c, ink, side * 47 - 3, -28, 6, 29);
            rect(c, light, side * 47 - 2, -27, 3, 26);
          }
          const pts = Array.from({ length: 13 }, (_, i) => {
            const x = -47 + i * 94 / 12;
            return [x, -23 + Math.sin(i / 12 * Math.PI) * (9 + Math.sin(t / 22) * 2)];
          });
          line(c, ink, pts, 3); line(c, '#dbb879', pts, 1);
          for (let x = -46; x < 46; x += 8) {
            const y = -10 + Math.round(Math.sin((x + 47) / 94 * Math.PI) * (Math.sin(t / 22) * 2 + (o.sag || 0)));
            rect(c, ink, x, y - 1, 8, 5); rect(c, light, x + 1, y, 6, 2);
            if (x % 16 === 0) line(c, '#b28a59', [[x + 3, y], [x + 3, -17]], 1);
          }
        } else {
          oval(c, '#42363b66', 0, -1, o.kind === 'cart' ? 17 : 12, 3);
          switch (o.kind) {
            case 'mushroom':
              poly(c, ink, [[-6, 0], [-4, -14], [4, -14], [7, 0]]);
              poly(c, '#e7c695', [[-4, -1], [-2, -14], [3, -14], [5, -1]]);
              poly(c, '#bc885c', [[1, -12], [3, -12], [5, -1], [1, -1]]);
              oval(c, ink, 0, -15, 16, 9); oval(c, '#a44352', 0, -17, 15, 8);
              oval(c, '#e16a60', -3, -20, 10, 4);
              for (const [x,y] of [[-9,-17],[0,-22],[8,-17],[2,-15]]) rect(c, '#ffe4b0', x, y, 3, 2);
              break;
            case 'lever':
              rect(c, ink, -10, -6, 20, 6); rect(c, '#777887', -8, -5, 16, 3);
              line(c, ink, [[0,-5],[o.active ? 8 : -6,-21]], 5);
              line(c, light, [[0,-5],[o.active ? 8 : -6,-21]], 2);
              oval(c, ink, o.active ? 8 : -6, -21, 4, 4);
              oval(c, o.active ? '#8dcc83' : '#dc805c', o.active ? 8 : -6, -22, 3, 3);
              break;
            case 'switch':
              rect(c, ink, -13, -5, 26, 5); rect(c, '#777887', -11, -5, 22, 2);
              rect(c, o.active ? '#80c48a' : '#c39555', -8, o.active ? -4 : -8, 16, 4);
              break;
            case 'bucket':
              line(c, ink, [[-9,-13],[-8,-22],[0,-26],[8,-22],[9,-13]], 3);
              line(c, '#b6a899', [[-9,-13],[-8,-22],[0,-25],[8,-22],[9,-13]]);
              poly(c, ink, [[-11,-15],[11,-15],[8,-2],[-8,-2]]);
              poly(c, wood, [[-9,-13],[9,-13],[6,-3],[-6,-3]]);
              for (const x of [-5,0,5]) rect(c, light, x, -12, 1, 8);
              rect(c, '#777b85', -8, -6, 16, 2);
              oval(c, o.timer ? '#70625d' : '#66b8d4', 0, -14, 9, 3);
              break;
            case 'hay':
              rect(c, ink, -15, -17, 30, 17); rect(c, '#b08039', -13, -16, 26, 14);
              rect(c, '#e0b95c', -13, -16, 26, 5);
              for (let x = -12; x < 13; x += 4) {
                rect(c, '#edc76e', x, -10 + (x % 3), 3, 2);
                rect(c, '#90662e', x + 1, -5, 3, 2);
              }
              for (const x of [-8,6]) rect(c, '#754b33', x, -16, 2, 14);
              break;
            case 'burst':
              if (o.used) { rect(c, '#61483c', -9, -3, 5, 3); rect(c, wood, 3, -4, 7, 3); break; }
              oval(c, ink, 0, -13, 12, 14); oval(c, '#994b43', 0, -13, 10, 12);
              rect(c, '#cc7360', -6, -22, 3, 17);
              rect(c, '#555260', -10, -19, 20, 3); rect(c, '#555260', -10, -8, 20, 3);
              rect(c, gold, -3, -16, 6, 6);
              if (o.timer) rect(c, '#ffcf69', 3, -28, 3, 4);
              break;
            case 'cart':
              poly(c, ink, [[-16,-19],[16,-19],[12,-7],[-12,-7]]);
              poly(c, wood, [[-14,-17],[14,-17],[10,-9],[-10,-9]]);
              rect(c, light, -15, -19, 30, 3);
              rect(c, '#664432', -12, -12, 24, 2);
              for (const x of [-9,9]) {
                oval(c, ink, x, -5, 5, 5); oval(c, '#aa7446', x, -5, 3, 3);
                rect(c, gold, x - 1, -6, 2, 2);
              }
              break;
            case 'bell':
              rect(c, ink, -12, -29, 4, 29); rect(c, wood, -11, -28, 2, 27);
              rect(c, light, -10, -29, 22, 3); rect(c, gold, 4, -26, 2, 4);
              c.save(); c.translate(5, -21); if (o.timer) c.rotate(Math.sin(o.timer * 0.4) * 0.35);
              poly(c, ink, [[-4,0],[4,0],[6,8],[9,11],[-9,11],[-6,8]]);
              poly(c, gold, [[-3,1],[3,1],[5,8],[7,9],[-7,9],[-5,8]]);
              rect(c, '#ffe49b', -3, 2, 2, 6); rect(c, '#9b6936', -2, 11, 4, 3); c.restore();
              break;
            case 'campfire':
              line(c, ink, [[-12,-2],[10,-7]], 5); line(c, wood, [[-12,-2],[10,-7]], 3);
              line(c, light, [[-10,-7],[11,-2]], 3);
              poly(c, '#c94d35', [[-8,-7],[-10,-14],[-4,-19],[-2,-26 + Math.sin(t/7)*2],[3,-19],[8,-23],[9,-14],[7,-7]]);
              poly(c, '#ff9c39', [[-6,-8],[-5,-16],[0,-20],[5,-13],[6,-8]]);
              poly(c, '#ffe28b', [[-3,-8],[0,-15],[3,-10],[3,-8]]);
              break;
            case 'chest':
              rect(c, ink, -14, -15, 28, 15);
              if (!o.used) {
                poly(c, ink, [[-14,-14],[-12,-21],[-8,-24],[8,-24],[13,-20],[14,-14]]);
                poly(c, wood, [[-12,-15],[-10,-20],[-7,-22],[7,-22],[11,-19],[12,-15]]);
              } else rect(c, '#6f4939', -13, -22, 26, 4);
              rect(c, wood, -12, -13, 24, 11);
              for (const x of [-9,7]) rect(c, gold, x, o.used ? -20 : -21, 2, o.used ? 18 : 19);
              rect(c, gold, -3, -14, 6, 7); rect(c, ink, -1, -12, 2, 3);
              break;
            case 'pot':
              if (o.used) {
                poly(c, '#b87554', [[-12,0],[-8,-6],[-4,0],[2,-4],[7,0],[11,-5],[13,0]]);
                break;
              }
              oval(c, ink, 0, -9, 10, 10); oval(c, '#b87554', 0, -9, 8, 8);
              rect(c, ink, -6, -21, 12, 6); rect(c, '#d39569', -5, -19, 10, 4);
              rect(c, '#e2a47a', -6, -13, 3, 6); rect(c, '#84513d', -8, -9, 16, 2);
              break;
            case 'snowball':
              if (o.used) break;
              oval(c, '#657e98', 0, -7, 8, 8); oval(c, '#d1e7ee', -1, -8, 7, 7);
              rect(c, '#f1f6e9', -5, -12, 5, 3); rect(c, '#9dbaca', 2, -5, 3, 2);
              break;
          }
        }
        const labels = { lever: 'Pull lever', switch: 'Toggle switch', bucket: 'Splash water',
          burst: 'Activate barrel', cart: o.speed ? 'Stop cart' : 'Roll cart', bell: 'Ring bell',
          campfire: 'Rest by fire', chest: 'Open chest', pot: 'Break pot', snowball: 'Pick up snowball' };
        const near = game.heroes.some(h => !h.dead && game.getHeroInput(h) && this.near(o, h));
        if (near && labels[o.kind] && !(o.used && ['chest','pot','burst','snowball'].includes(o.kind))) {
          c.font = 'bold 8px monospace'; c.textAlign = 'center';
          const label = 'V: ' + labels[o.kind];
          c.fillStyle = '#302733'; c.fillText(label, 1, -32);
          c.fillStyle = '#ffe3a1'; c.fillText(label, 0, -33);
        }
        c.restore();
      }
      for (const s of this.shots) {
        oval(c, '#91aebf', Math.round(s.x), Math.round(s.y), 5, 5);
        oval(c, '#e0edf0', Math.round(s.x) - 1, Math.round(s.y) - 1, 4, 4);
      }
      c.restore();
    }
  }
  window.SWInteractiveScenery = InteractiveScenery;
})();
