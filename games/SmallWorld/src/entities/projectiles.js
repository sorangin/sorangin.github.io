// Small World Projectiles, Hitboxes, Explosives, Destructibles & Particles
(function () {
  const Col = window.SWCollision;

  function getSpriteFrames(name) {
    return window.SW_ASSETS?.sprites?.[name]?.frames || 1;
  }

  class Particle {
    constructor(x, y, vx, vy, color, life = 18, size = 2, gravity = 0.08) {
      this.x = x; this.y = y; this.vx = vx; this.vy = vy;
      this.color = color; this.life = life; this.maxLife = life;
      this.size = size; this.gravity = gravity;
      this.destroyed = false;
    }
    step() {
      this.vy += this.gravity;
      this.x += this.vx;
      this.y += this.vy;
      this.life -= 1;
      if (this.life <= 0) this.destroyed = true;
    }
    draw(ctx) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
      ctx.fillStyle = this.color;
      ctx.fillRect(Math.round(this.x), Math.round(this.y), this.size, this.size);
      ctx.restore();
    }
  }

  class FloatingText {
    constructor(x, y, text, color = '#ffe066', life = 45) {
      this.x = x; this.y = y; this.text = text; this.color = color;
      this.life = life; this.maxLife = life; this.destroyed = false;
    }
    step() {
      this.y -= 0.7;
      this.life -= 1;
      if (this.life <= 0) this.destroyed = true;
    }
    draw(ctx) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (this.life / this.maxLife) * 1.4);
      ctx.font = 'bold 10px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText(this.text, Math.round(this.x) + 1, Math.round(this.y) + 1);
      ctx.fillStyle = this.color;
      ctx.fillText(this.text, Math.round(this.x), Math.round(this.y));
      ctx.restore();
    }
  }

  class XPFloat {
    constructor(x, y, amount = 1) {
      this.x = x; this.y = y;
      this.sprite = amount >= 2 ? 'sXP2' : 'sXP1';
      this.alpha = 1;
      this.destroyed = false;
    }
    step() {
      this.y -= 1;
      this.alpha -= 0.03;
      if (this.alpha <= 0) this.destroyed = true;
    }
    draw(ctx, game) {
      game.drawSprite(this.sprite, 0, this.x, this.y, { alpha: Math.max(0, this.alpha) });
    }
  }

  class AttackedOutline {
    constructor(heroKey) {
      this.heroKey = heroKey; // 'swordsman','archer','defender','ogre','wizard','priest','demolitioner'
      this.timer = 15;
      this.imageIndex = 0;
      this.imageSpeed = 0.5;
      this.destroyed = false;
    }
    step() {
      this.imageIndex = (this.imageIndex + this.imageSpeed) % getSpriteFrames('sAttkedOutline');
      this.timer -= 1;
      if (this.timer <= 0) this.destroyed = true;
    }
  }

  class BreakGround {
    constructor(x, y) {
      this.x = x; this.y = y;
      this.sprite = 'sBreakGround';
      this.mask = 'sBreakGround';
      this.maskIsRect = true;
      this.solid = true;
      this.destroyed = false;
    }
    shatter(game) {
      if (this.destroyed) return;
      this.destroyed = true;
      window.SWAudio.play('sndKegExplode2');
      for (let i = 0; i < 8; i++) {
        game.effects.push(new BreakGroundDebris(this.x, this.y));
      }
    }
    draw(ctx, game) {
      if (this.destroyed) return;
      const spr = game.currentRoomName === 'SkyBastion'
        ? 'sBreakGroundSky'
        : game.currentRoomName === 'ObsidianSanctum'
          ? 'sBreakGroundObs'
          : this.sprite;
      game.drawSprite(spr, 0, this.x, this.y);
    }
  }

  class BreakGroundDebris {
    constructor(x, y) {
      this.x = x; this.y = y;
      this.sprite = Math.random() < 0.5 ? 'sBreakGroundDebris2' : 'sBreakGroundDebris1';
      this.mask = this.sprite;
      this.vspeed = Math.random() < 0.5 ? -4 : (Math.random() < 0.5 ? -2 : 0);
      this.hspeed = Math.random() < 0.5 ? 3 : (Math.random() < 0.5 ? 4 : -4);
      this.gravity = 0.3;
      this.life = 150;
      this.destroyed = false;
    }
    step(game) {
      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);
      this.life -= 1;
      if (this.life <= 0) this.destroyed = true;
    }
    draw(ctx, game) {
      const alpha = this.life < 30 ? this.life / 30 : 1;
      game.drawSprite(this.sprite, 0, this.x, this.y, { alpha });
    }
  }

  class BurnEffect {
    constructor(enemy) {
      this.oburn = enemy;
      this.x = enemy.x; this.y = enemy.y;
      this.sprite = 'sBurn';
      this.imageIndex = 0;
      this.imageSpeed = 0.3;
      this.alarm0 = 100;
      this.destroyed = false;
    }
    step() {
      if (!this.oburn || this.oburn.destroyed) {
        this.destroyed = true;
        return;
      }
      this.x = this.oburn.x;
      this.y = this.oburn.y;
      if (this.alarm0 > 0) {
        this.alarm0 -= 1;
        if (this.alarm0 <= 0) this.sprite = 'sBurnOut';
      }
      if (this.oburn.dead) this.sprite = 'sBurnOut';
      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        if (this.sprite === 'sBurnOut') {
          this.destroyed = true;
        } else {
          this.imageIndex %= frames;
        }
      }
    }
    draw(ctx, game) {
      const spr = this.sprite === 'sBreakGround'
        ? (game.currentRoomName === 'SkyBastion' ? 'sBreakGroundSky' : game.currentRoomName === 'ObsidianSanctum' ? 'sBreakGroundObs' : 'sBreakGround')
        : this.sprite;
      if (this.aimed && this.explode === 0) {
        const img = game.sprites[spr];
        const meta = window.SW_ASSETS.sprites[spr];
        if (img && meta) {
          const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(this.imageIndex)));
          ctx.save();
          ctx.translate(Math.round(this.x + 16), Math.round(this.y + 16));
          ctx.rotate((-this.angle * Math.PI) / 180);
          ctx.drawImage(img, (meta.sx || 0) + fr * meta.w, meta.sy || 0, meta.w, meta.h, -16, -16, meta.w, meta.h);
          ctx.restore();
          return;
        }
      }
      game.drawSprite(spr, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class Orb {
    constructor(x, y) {
      this.x = x; this.y = y;
      this.sprite = 'sOrb';
      this.mask = 'sOrb';
      this.imageIndex = 0;
      this.imageSpeed = 0.25;
      this.vspeed = -2;
      this.hspeed = (Math.random() * 4) - 2;
      this.gravity = 0.2;
      this.destroyed = false;
    }
    step(game) {
      this.imageIndex = (this.imageIndex + this.imageSpeed) % getSpriteFrames(this.sprite);
      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.2 : 0;
      Col.stepPhysics(game, this, true);
      if (this.x < 4) { this.x = 4; this.hspeed = Math.abs(this.hspeed); }
      if (this.x > game.room.w - 36) { this.x = game.room.w - 36; this.hspeed = -Math.abs(this.hspeed); }
      if (this.y > game.room.h - 48) { this.y = game.room.h - 48; this.vspeed = 0; }

      // Pickup by any living hero
      for (const h of game.heroes) {
        if (!h.dead && Col.entitiesCollideAt(this, this.x, this.y, h, h.x, h.y)) {
          this.collect(game);
          return;
        }
      }
    }
    collect(game) {
      if (this.destroyed) return;
      this.destroyed = true;
      window.SWAudio.play('sndHeal1');
      game.unlockNextCharacter(this.x + 16, this.y);
      for (let i = 0; i < 12; i++) {
        const ang = (Math.PI * 2 * i) / 12;
        game.effects.push(new Particle(this.x + 16, this.y + 16, Math.cos(ang) * 2.2, Math.sin(ang) * 2.2, '#ffd700', 22, 3, 0.02));
      }
    }
    draw(ctx, game) {
      const spr = this.sprite === 'sBreakGround'
        ? (game.currentRoomName === 'SkyBastion' ? 'sBreakGroundSky' : game.currentRoomName === 'ObsidianSanctum' ? 'sBreakGroundObs' : 'sBreakGround')
        : this.sprite;
      if (this.aimed && this.explode === 0) {
        const img = game.sprites[spr];
        const meta = window.SW_ASSETS.sprites[spr];
        if (img && meta) {
          const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(this.imageIndex)));
          ctx.save();
          ctx.translate(Math.round(this.x + 16), Math.round(this.y + 16));
          ctx.rotate((-this.angle * Math.PI) / 180);
          ctx.drawImage(img, (meta.sx || 0) + fr * meta.w, meta.sy || 0, meta.w, meta.h, -16, -16, meta.w, meta.h);
          ctx.restore();
          return;
        }
      }
      game.drawSprite(spr, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class LegendaryItem extends Orb {
    constructor(x, y) {
      super(x, y);
      this.vspeed = -3.2;
      this.pulse = 0;
    }
    step(game) {
      this.pulse += 0.12;
      if (Math.random() < 0.35) {
        game.effects.push(new Particle(this.x + 16 + (Math.random() - 0.5) * 14, this.y + 16 + (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 0.8, -0.8 - Math.random() * 0.6, '#ffe066', 16, 2, 0.04));
      }
      super.step(game);
    }
    collect(game) {
      if (this.destroyed) return;
      this.destroyed = true;
      window.SWAudio.play('sndHeal1');
      game.cheatAbilities = true;
      game.wizardBlue = 1;
      game.wingame = true;
      game.saveProgress();
      game.notifyUI();
      game.effects.push(new FloatingText(this.x + 16, this.y - 8, 'LEGENDARY! CHEATS ON!', '#ffe066', 65));
      for (let i = 0; i < 20; i++) {
        const ang = (Math.PI * 2 * i) / 20;
        game.effects.push(new Particle(this.x + 16, this.y + 16, Math.cos(ang) * 2.8, Math.sin(ang) * 2.8, i % 2 === 0 ? '#ffd700' : '#7ef9ff', 28, 3, 0.02));
      }
    }
    draw(ctx, game) {
      const cx = Math.round(this.x + 16);
      const cy = Math.round(this.y + 16);
      const r = 13 + Math.sin(this.pulse) * 2.5;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      grad.addColorStop(0, 'rgba(255, 245, 150, 0.85)');
      grad.addColorStop(0.6, 'rgba(255, 200, 40, 0.35)');
      grad.addColorStop(1, 'rgba(255, 180, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      game.drawSprite(this.sprite, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class SwordsmanAttk {
    constructor(x, y, attktype = 0, owner = null) {
      this.x = x; this.y = y;
      // 0,1: slash, 2: finisher/air, 3: thrust, 4: downstab, 5: ogre punch, 6: woodsman axe, 7: leader strike
      this.attktype = attktype;
      this.owner = owner;
      this.sprite = attktype === 4 ? 'sAttkDown' : 'sEAttkR';
      this.mask = this.sprite;
      this.xscale = attktype === 5 ? 2 : (attktype === 6 || attktype === 7 ? 1.5 : 1.2);
      this.yscale = attktype === 5 ? 2 : 1;
      this.hspeed = 0;
      this.vspeed = 0;
      this.alarm0 = 5;
      this.hitSet = new Set();
      this.destroyed = false;
    }
    step(game) {
      if (this.attktype === 4 && this.owner) {
        this.x = this.owner.x;
        this.y = this.owner.y + 10;
        this.vspeed = this.owner.vspeed;
        // Destroy breakable ground beneath downstab
        for (const bg of game.breakGrounds) {
          if (!bg.destroyed && Col.entitiesCollideAt(this, this.x, this.y + 2, bg, bg.x, bg.y)) {
            bg.shatter(game);
          }
        }
      } else {
        if (this.attktype === 6) {
          // Woodsman axe cleave can also smash oBreakGround in front!
          for (const bg of game.breakGrounds) {
            if (!bg.destroyed && Col.entitiesCollideAt(this, this.x, this.y, bg, bg.x, bg.y)) {
              bg.shatter(game);
            }
          }
        }
        this.x += this.hspeed;
        this.y += this.vspeed;
        if (this.alarm0 > 0) {
          this.alarm0 -= 1;
          if (this.alarm0 <= 0) {
            this.destroyed = true;
            return;
          }
        }
      }

      // Check enemy hits (include close-range overlap box around owner so stacked enemies never miss!)
      const ow = this.owner;
      const hitEnemy = (e) => {
        if (Col.entitiesCollideAt(this, this.x, this.y, e, e.x, e.y)) return true;
        if (ow && this.attktype !== 4) {
          const isOgre = ow.key === 'ogre';
          const owW = isOgre ? 64 : 32;
          const reachL = ow.left ? -22 : -4;
          const reachR = ow.left ? owW + 4 : owW + 22;
          const eb = Col.getEntityAABB(e);
          return eb.right > ow.x + reachL && eb.left < ow.x + reachR && eb.bottom > ow.y - 2 && eb.top < ow.y + owW + 2;
        }
        return false;
      };
      const keeperTarget = game.worldFeatures?.keeperHitTarget();
      if (keeperTarget && hitEnemy(keeperTarget)) game.worldFeatures.provokeKeeper(game);
      for (const e of game.enemies) {
        if (e.dead || e.hp <= 0 || this.hitSet.has(e)) continue;
        if (hitEnemy(e)) {
          this.hitSet.add(e);
          e.onHitByHeroAttk(game, this);
          if (this.attktype !== 4 && this.attktype !== 5 && this.attktype !== 7) {
            this.destroyed = true;
            return;
          }
        }
      }
    }
    draw() {
      // Invisible hitbox (matches GM visible=0)
    }
  }

  class SwordsmanFire {
    constructor(x, y, dir = 1) {
      this.x = x; this.y = y;
      this.hspeed = dir >= 0 ? 6 : -6;
      this.sprite = dir >= 0 ? 'sMSwordsmanFireR' : 'sMSwordsmanFireL';
      this.mask = this.sprite;
      this.imageIndex = 0;
      this.imageSpeed = 0.2;
      this.destroyed = false;
    }
    step(game) {
      this.imageIndex = (this.imageIndex + this.imageSpeed) % getSpriteFrames(this.sprite);
      this.x += this.hspeed;
      if (this.x < -32 || this.x > game.room.w + 32) {
        this.destroyed = true;
        return;
      }
      if (!Col.placeFree(game, this, this.x, this.y)) {
        this.destroyed = true;
        return;
      }
      for (const e of game.enemies) {
        if (!e.dead && e.hp > 0 && Col.entitiesCollideAt(this, this.x, this.y, e, e.x, e.y)) {
          e.onHitBySwordsmanFire(game, this);
          this.destroyed = true;
          return;
        }
      }
    }
    draw(ctx, game) {
      const spr = this.sprite === 'sBreakGround'
        ? (game.currentRoomName === 'SkyBastion' ? 'sBreakGroundSky' : game.currentRoomName === 'ObsidianSanctum' ? 'sBreakGroundObs' : 'sBreakGround')
        : this.sprite;
      if (this.aimed && this.explode === 0) {
        const img = game.sprites[spr];
        const meta = window.SW_ASSETS.sprites[spr];
        if (img && meta) {
          const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(this.imageIndex)));
          ctx.save();
          ctx.translate(Math.round(this.x + 16), Math.round(this.y + 16));
          ctx.rotate((-this.angle * Math.PI) / 180);
          ctx.drawImage(img, (meta.sx || 0) + fr * meta.w, meta.sy || 0, meta.w, meta.h, -16, -16, meta.w, meta.h);
          ctx.restore();
          return;
        }
      }
      game.drawSprite(spr, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class Arrow {
    constructor(x, y, targetX, targetY, speed, isFire, isPoison = false, bonusDmg = 0) {
      this.x = x; this.y = y;
      this.isFire = !!isFire;
      this.isPoison = !!isPoison;
      this.bonusDmg = bonusDmg || 0;
      this.sprite = this.isFire ? 'sMFireArrow' : (this.isPoison ? 'sMPArrow' : 'sMArrow');
      this.mask = 'sMArrow';
      const angle = Math.atan2(targetY - y, targetX - x);
      const spd = Math.max(4.5, speed); // Fix quick-tap 0-speed bug
      this.hspeed = Math.cos(angle) * spd;
      this.vspeed = Math.sin(angle) * spd;
      this.gravity = 0.15;
      this.direction = (-angle * 180 / Math.PI + 360) % 360;
      this.broken = false;
      this.fadeTimer = 180;
      this.destroyed = false;
      window.SWAudio.play('sndArrowFire');
    }
    step(game) {
      if (this.broken) {
        if (this.stuckTarget) {
          if (this.stuckTarget.dead || this.stuckTarget.destroyed) {
            this.destroyed = true;
            return;
          }
          this.x = this.stuckTarget.x + this.stuckOffX;
          this.y = this.stuckTarget.y + this.stuckOffY;
        }
        this.fadeTimer -= 1;
        if (this.fadeTimer <= 0) this.destroyed = true;
        return;
      }

      this.vspeed += this.gravity;
      this.direction = (-Math.atan2(this.vspeed, this.hspeed) * 180 / Math.PI + 360) % 360;

      // Substep motion to prevent tunneling through thin enemies/kegs
      const steps = Math.max(1, Math.ceil(Math.hypot(this.hspeed, this.vspeed) / 4));
      const dx = this.hspeed / steps;
      const dy = this.vspeed / steps;

      for (let s = 0; s < steps; s++) {
        this.x += dx;
        this.y += dy;

        if (this.isFire && game.worldFeatures?.hitBuilding(this.x, this.y)) {
          this.broken = true;
          this.hspeed = 0; this.vspeed = 0;
          return;
        }

        if (this.isFire && Math.random() < 0.45) {
          game.effects.push(new Particle(this.x, this.y, (Math.random() - 0.5) * 0.8, -0.5, Math.random() < 0.5 ? '#ff7700' : '#ffdd33', 10, 2, 0));
        } else if (this.isPoison && Math.random() < 0.45) {
          game.effects.push(new Particle(this.x, this.y, (Math.random() - 0.5) * 0.8, -0.5, Math.random() < 0.5 ? '#44dd55' : '#aaff77', 10, 2, 0));
        }

        // Hit keg?
        for (const k of game.kegs) {
          if (!k.destroyed && !k.exploding && Col.entitiesCollideAt(this, this.x, this.y, k, k.x, k.y)) {
            k.detonate(game);
            this.broken = true;
            this.hspeed = 0; this.vspeed = 0;
            return;
          }
        }

        const keeperTarget = game.worldFeatures?.keeperHitTarget();
        if (keeperTarget && Col.entitiesCollideAt(this, this.x, this.y, keeperTarget)) {
          game.worldFeatures.provokeKeeper(game);
        }
        // Hit enemy? Stick to the unit it hit!
        for (const e of game.enemies) {
          if (!e.dead && e.hp > 0 && Col.entitiesCollideAt(this, this.x, this.y, e, e.x, e.y)) {
            e.onHitByArrow(game, this);
            this.stuckTarget = e;
            this.stuckOffX = this.x - e.x;
            this.stuckOffY = this.y - e.y;
            this.broken = true;
            this.fadeTimer = 90;
            this.hspeed = 0; this.vspeed = 0;
            return;
          }
        }

        // Hit solid floor/wall? Embed tip slightly into surface so it never floats
        if (!Col.placeFree(game, this, this.x, this.y)) {
          this.x += dx * 0.35;
          this.y += dy * 0.35;
          this.broken = true;
          this.hspeed = 0; this.vspeed = 0;
          window.SWAudio.play('sndArrowHit');
          return;
        }

        // Outside room?
        if (this.x < 0 || this.x > game.room.w || this.y > game.room.h) {
          this.broken = true;
          this.hspeed = 0; this.vspeed = 0;
          window.SWAudio.play('sndArrowHit');
          return;
        }
      }
    }
    draw(ctx, game) {
      const alpha = this.broken && this.fadeTimer < 30 ? this.fadeTimer / 30 : 1;
      game.drawSprite(this.sprite, 0, this.x, this.y, { angle: this.direction, alpha });
    }
  }

  class Fireball {
    constructor(x, y, left, tier = 1, targetX = null, targetY = null) {
      this.x = x; this.y = y;
      this.tier = tier;
      this.left = !!left;
      const spd = tier >= 3 ? 6 : 5;
      if (targetX !== null && targetY !== null) {
        const dx = targetX - (x + 16);
        const dy = targetY - (y + 16);
        const dist = Math.hypot(dx, dy) || 1;
        this.hspeed = (dx / dist) * spd;
        this.vspeed = (dy / dist) * spd;
        this.aimed = true;
        this.angle = (-Math.atan2(this.vspeed, this.hspeed) * 180 / Math.PI + 360) % 360;
      } else {
        this.hspeed = this.left ? -spd : spd;
        this.vspeed = 0;
        this.aimed = false;
        this.angle = 0;
      }
      this.baseSprite = `sMFireball${tier}${(!this.aimed && this.left) ? 'L' : 'R'}`;
      this.expSprite = `sMFireball${tier}Exp${(!this.aimed && this.left) ? 'L' : 'R'}`;
      this.sprite = this.baseSprite;
      this.mask = this.baseSprite;
      this.imageIndex = 0;
      this.imageSpeed = 0.5;
      this.explode = 0;
      this.destroyed = false;
      window.SWAudio.play('sndKegExplode1');
    }
    triggerExplode() {
      if (this.explode !== 0) return;
      this.explode = 1;
      this.hspeed = 0;
      this.vspeed = 0;
    }
    step(game) {
      if (this.explode === 1) {
        window.SWAudio.play('sndKegExplode2');
        this.explode = 2;
        this.sprite = this.expSprite;
        this.imageIndex = 0;
      }

      if (this.explode === 0) {
        this.x += this.hspeed;
        this.y += this.vspeed;
        // Detonate Kegs (fixed: all 3 fireball tiers can detonate kegs!)
        for (const k of game.kegs) {
          if (!k.destroyed && !k.exploding && Col.entitiesCollideAt(this, this.x, this.y, k, k.x, k.y)) {
            k.detonate(game);
            this.triggerExplode();
            break;
          }
        }
        // Hit Enemies
        if (this.explode === 0) {
          const keeperTarget = game.worldFeatures?.keeperHitTarget();
          if (keeperTarget && Col.entitiesCollideAt(this, this.x, this.y, keeperTarget)) {
            game.worldFeatures.provokeKeeper(game);
          }
          for (const e of game.enemies) {
            if (!e.dead && e.hp > 0 && Col.entitiesCollideAt(this, this.x, this.y, e, e.x, e.y)) {
              e.onHitByFireball(game, this);
              this.triggerExplode();
              break;
            }
          }
        }
        // Hit Solids or Room edges
        if (this.explode === 0 && (!Col.placeFree(game, this, this.x, this.y) || this.x < 0 || this.x > game.room.w || this.y < 0 || this.y > game.room.h)) {
          this.triggerExplode();
        }
      }

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        if (this.explode >= 1) {
          this.destroyed = true;
        } else {
          this.imageIndex %= frames;
        }
      }
    }
    draw(ctx, game) {
      const spr = this.sprite === 'sBreakGround'
        ? (game.currentRoomName === 'SkyBastion' ? 'sBreakGroundSky' : game.currentRoomName === 'ObsidianSanctum' ? 'sBreakGroundObs' : 'sBreakGround')
        : this.sprite;
      if (this.aimed && this.explode === 0) {
        const img = game.sprites[spr];
        const meta = window.SW_ASSETS.sprites[spr];
        if (img && meta) {
          const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(this.imageIndex)));
          ctx.save();
          ctx.translate(Math.round(this.x + 16), Math.round(this.y + 16));
          ctx.rotate((-this.angle * Math.PI) / 180);
          ctx.drawImage(img, (meta.sx || 0) + fr * meta.w, meta.sy || 0, meta.w, meta.h, -16, -16, meta.w, meta.h);
          ctx.restore();
          return;
        }
      }
      game.drawSprite(spr, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class Bomb {
    constructor(x, y, hspeed) {
      this.x = x; this.y = y;
      this.sprite = 'sMBomb';
      this.mask = 'sMBomb';
      this.imageIndex = 0;
      this.imageSpeed = 0.3;
      this.hspeed = hspeed;
      this.vspeed = -2.5;
      this.gravity = 0.15;
      this.explode = 0;
      this.hitEnemies = new Set();
      this.destroyed = false;
      window.SWAudio.play('sndSwing');
    }
    triggerExplode(game) {
      if (this.explode !== 0) return;
      this.explode = 1;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0;
      window.SWAudio.play('sndKegExplode1');
      // Splash damage to nearby enemies, breakGround, and kegs!
      const cx = this.x, cy = this.y;
      for (const e of game.enemies) {
        if (e.dead || e.hp <= 0 || this.hitEnemies.has(e)) continue;
        const dx = (e.x + 16) - cx;
        const dy = (e.y + 18) - cy;
        if (Math.hypot(dx, dy) <= 32) {
          this.hitEnemies.add(e);
          e.hp -= 2;
          e.death = 1;
          e.vspeed = -2;
          e.hspeed = dx >= 0 ? 1.5 : -1.5;
          game.effects.push(new FloatingText(e.x + 16, e.y - 2, '-2', '#ffae42', 24));
        }
      }
      for (const bg of game.breakGrounds) {
        if (!bg.destroyed && Math.hypot((bg.x + 16) - cx, (bg.y + 16) - cy) <= 32) {
          bg.shatter(game);
        }
      }
      for (const k of game.kegs) {
        if (!k.destroyed && !k.exploding && Math.hypot((k.x + 16) - cx, (k.y + 16) - cy) <= 34) {
          k.detonate(game);
        }
      }
    }
    step(game) {
      if (this.explode === 0) {
        this.vspeed = Math.min(10, this.vspeed + this.gravity);
        const steps = Math.max(1, Math.ceil(Math.hypot(this.hspeed, this.vspeed) / 3));
        const dx = this.hspeed / steps;
        const dy = this.vspeed / steps;
        for (let s = 0; s < steps; s++) {
          this.x += dx;
          this.y += dy;
          for (const e of game.enemies) {
            if (!e.dead && e.hp > 0 && Col.entitiesCollideAt(this, this.x, this.y, e, e.x, e.y)) {
              this.triggerExplode(game);
              break;
            }
          }
          if (this.explode === 0 && !Col.placeFree(game, this, this.x, this.y)) {
            this.x -= dx;
            this.y -= dy;
            this.triggerExplode(game);
            break;
          }
          if (this.explode === 0 && (this.x < 0 || this.x > game.room.w || this.y > game.room.h)) {
            this.triggerExplode(game);
            break;
          }
        }
      }
      if (this.explode === 1) {
        this.explode = 2;
        this.sprite = 'sMBombExplode';
        this.imageIndex = 0;
        this.imageSpeed = 0.5;
      }
      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        if (this.sprite === 'sMBombExplode') {
          this.destroyed = true;
        } else {
          this.imageIndex %= frames;
        }
      }
    }
    draw(ctx, game) {
      const spr = this.sprite === 'sBreakGround'
        ? (game.currentRoomName === 'SkyBastion' ? 'sBreakGroundSky' : game.currentRoomName === 'ObsidianSanctum' ? 'sBreakGroundObs' : 'sBreakGround')
        : this.sprite;
      if (this.aimed && this.explode === 0) {
        const img = game.sprites[spr];
        const meta = window.SW_ASSETS.sprites[spr];
        if (img && meta) {
          const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(this.imageIndex)));
          ctx.save();
          ctx.translate(Math.round(this.x + 16), Math.round(this.y + 16));
          ctx.rotate((-this.angle * Math.PI) / 180);
          ctx.drawImage(img, (meta.sx || 0) + fr * meta.w, meta.sy || 0, meta.w, meta.h, -16, -16, meta.w, meta.h);
          ctx.restore();
          return;
        }
      }
      game.drawSprite(spr, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class KegPiece {
    constructor(x, y, idx) {
      this.x = x; this.y = y;
      this.idx = idx; // 1..4
      this.sprite = `sMKegPiece${idx}`;
      this.mask = this.sprite;
      this.imageIndex = 0;
      this.imageSpeed = 0;
      if (idx === 1) { this.hspeed = (Math.random() * 6) - 4; this.vspeed = -4; }
      else if (idx === 2) { this.hspeed = 2 + Math.random() * 2; this.vspeed = -4; }
      else if (idx === 3) { this.hspeed = (Math.random() * 4) - 2; this.vspeed = -6; }
      else { this.hspeed = (Math.random() * 3) - 1.5; this.vspeed = -3; }
      this.gravity = 0.3;
      this.life = 160;
      this.destroyed = false;
    }
    step(game) {
      const free = Col.placeFree(game, this, this.x, this.y + 1);
      this.gravity = free ? 0.3 : 0;
      if (this.idx === 4) this.imageIndex = free ? 0 : 1;
      Col.stepPhysics(game, this, true);
      if (this.x < 0 || this.x > game.room.w - 32) this.hspeed = -this.hspeed;
      this.life -= 1;
      if (this.life <= 0) this.destroyed = true;
    }
    draw(ctx, game) {
      const alpha = this.life < 30 ? this.life / 30 : 1;
      game.drawSprite(this.sprite, Math.floor(this.imageIndex), this.x, this.y, { alpha });
    }
  }

  class KegExplode2 {
    constructor(x, y) {
      this.x = x; this.y = y;
      this.sprite = 'sMKegExplode2';
      this.mask = 'sMKegExplode2';
      this.alarm0 = 20;
      this.hitEnemies = new Set();
      this.destroyed = false;
    }
    step(game) {
      this.alarm0 -= 1;
      if (this.alarm0 <= 0) {
        this.destroyed = true;
        return;
      }
      // Damage nearby heroes once (with hurt i-frames)
      for (const h of game.heroes) {
        if (!h.dead && h.hurt === 0 && Col.entitiesCollideAt(this, this.x, this.y, h, h.x, h.y)) {
          h.takeDamage(game, 1, this.x);
        }
      }
      // Damage nearby enemies once
      for (const e of game.enemies) {
        if (!e.dead && e.hp > 0 && !this.hitEnemies.has(e) && Col.entitiesCollideAt(this, this.x, this.y, e, e.x, e.y)) {
          this.hitEnemies.add(e);
          e.hp -= 2;
          e.death = 1;
          e.vspeed = -1;
        }
      }
    }
    draw() {
      // Invisible shockwave (matches GM visible=0)
    }
  }

  class Keg {
    constructor(x, y) {
      this.x = x; this.y = y;
      this.sprite = 'sMKeg';
      this.mask = 'sMKeg';
      this.imageIndex = 0;
      this.imageSpeed = 0.3;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0.3;
      this.exploding = false;
      this.spawnedWave = false;
      this.hitEnemies = new Set();
      this.destroyed = false;
    }
    detonate(game) {
      if (this.exploding) return;
      this.exploding = true;
      this.sprite = 'sMKegExplode';
      this.mask = 'sMKegExplode';
      this.imageIndex = 0;
      window.SWAudio.choose(['sndKegExplode1', 'sndKegExplode2']);
      game.shake(8);
      game.hitStop = Math.max(game.hitStop || 0, 2);
    }
    step(game) {
      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);

      if (this.exploding) {
        if (!this.spawnedWave) {
          this.spawnedWave = true;
          for (let i = 1; i <= 4; i++) {
            game.effects.push(new KegPiece(this.x, this.y, i));
          }
          game.projectiles.push(new KegExplode2(this.x + 20, this.y + 20));
          // Fix: Only break BreakGround within blast radius instead of all BreakGround in room
          for (const bg of game.breakGrounds) {
            if (!bg.destroyed && Math.hypot(bg.x - this.x, bg.y - this.y) <= 44) {
              bg.shatter(game);
            }
          }
        }

        for (const h of game.heroes) {
          if (!h.dead && h.hurt === 0 && Col.entitiesCollideAt(this, this.x, this.y, h, h.x, h.y)) {
            h.takeDamage(game, 2, this.x);
          }
        }
        for (const e of game.enemies) {
          if (!e.dead && e.hp > 0 && !this.hitEnemies.has(e) && Col.entitiesCollideAt(this, this.x, this.y, e, e.x, e.y)) {
            this.hitEnemies.add(e);
            e.hp -= 3;
            e.death = 1;
            e.vspeed = -2;
            game.effects.push(new FloatingText(e.x + 16, e.y - 2, '-3', '#ffae42', 24));
          }
        }

        const frames = getSpriteFrames('sMKegExplode');
        this.imageIndex += this.imageSpeed;
        if (this.imageIndex >= frames) {
          this.destroyed = true;
        }
      }
    }
    draw(ctx, game) {
      const spr = this.sprite === 'sBreakGround'
        ? (game.currentRoomName === 'SkyBastion' ? 'sBreakGroundSky' : game.currentRoomName === 'ObsidianSanctum' ? 'sBreakGroundObs' : 'sBreakGround')
        : this.sprite;
      if (this.aimed && this.explode === 0) {
        const img = game.sprites[spr];
        const meta = window.SW_ASSETS.sprites[spr];
        if (img && meta) {
          const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(this.imageIndex)));
          ctx.save();
          ctx.translate(Math.round(this.x + 16), Math.round(this.y + 16));
          ctx.rotate((-this.angle * Math.PI) / 180);
          ctx.drawImage(img, (meta.sx || 0) + fr * meta.w, meta.sy || 0, meta.w, meta.h, -16, -16, meta.w, meta.h);
          ctx.restore();
          return;
        }
      }
      game.drawSprite(spr, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class EnemyAttk {
    constructor(x, y, left, owner, dmg = 1, knockback = false) {
      this.x = x; this.y = y;
      this.left = !!left;
      this.owner = owner;
      this.dmg = dmg;
      this.knockback = knockback;
      this.sprite = this.left ? 'sEAttkL' : 'sEAttkR';
      this.mask = this.sprite;
      this.alarm0 = 5;
      this.destroyed = false;
      window.SWAudio.play('sndSwish');
    }
    step(game) {
      this.alarm0 -= 1;
      if (this.alarm0 <= 0) {
        this.destroyed = true;
        return;
      }
      for (const h of game.heroes) {
        if (h.dead || h.hurt !== 0) continue;
        if (Col.entitiesCollideAt(this, this.x, this.y, h, h.x, h.y)) {
          // Check Defender active shield block!
          if (h.key === 'defender' && h.block === 1) {
            const attackerOnLeft = (this.owner ? this.owner.x : this.x) < h.x;
            const facingAttacker = (attackerOnLeft && h.left === 1) || (!attackerOnLeft && h.left === 0);
            const blockingUp = h.sprite.includes('BlockUp');
            if (facingAttacker || blockingUp) {
              window.SWAudio.choose(['sndSwordHit1', 'sndSwordHit2', 'sndSwordHit3'], 0.8);
              for (let i = 0; i < 6; i++) {
                game.effects.push(new Particle(h.x + (h.left ? 6 : 24), h.y + 16, (Math.random() - 0.5) * 3, -1 - Math.random() * 2, '#99ddff', 12, 2, 0.1));
              }
              this.destroyed = true;
              return;
            }
          }
          h.takeDamage(game, this.dmg, this.owner ? this.owner.x : this.x, this.knockback);
          window.SWAudio.choose(['sndSwordHit1', 'sndSwordHit2', 'sndSwordHit3']);
          this.destroyed = true;
          return;
        }
      }
    }
    draw() {
      // Invisible enemy attack box
    }
  }

  class EnemyArrow {
    constructor(x, y, targetX, targetY, speed = 8, spriteName = 'sEDarkArrow') {
      this.x = x; this.y = y;
      this.sprite = spriteName;
      this.mask = spriteName;
      const angle = Math.atan2(targetY - y, targetX - x);
      this.hspeed = Math.cos(angle) * speed;
      this.vspeed = Math.sin(angle) * speed;
      this.gravity = 0.15;
      this.direction = (-angle * 180 / Math.PI + 360) % 360;
      this.broken = false;
      this.fadeTimer = 90;
      this.destroyed = false;
      window.SWAudio.play('sndArrowFire', 0.85);
    }
    step(game) {
      if (this.broken) {
        if (this.stuckTarget) {
          if (this.stuckTarget.dead || this.stuckTarget.destroyed) {
            this.destroyed = true;
            return;
          }
          this.x = this.stuckTarget.x + this.stuckOffX;
          this.y = this.stuckTarget.y + this.stuckOffY;
        }
        this.fadeTimer -= 1;
        if (this.fadeTimer <= 0) this.destroyed = true;
        return;
      }
      this.vspeed += this.gravity;
      this.direction = (-Math.atan2(this.vspeed, this.hspeed) * 180 / Math.PI + 360) % 360;
      const steps = Math.max(1, Math.ceil(Math.hypot(this.hspeed, this.vspeed) / 4));
      const dx = this.hspeed / steps;
      const dy = this.vspeed / steps;

      for (let s = 0; s < steps; s++) {
        this.x += dx;
        this.y += dy;

        for (const h of game.heroes) {
          if (h.dead || h.hurt !== 0) continue;
          if (Col.entitiesCollideAt(this, this.x, this.y, h, h.x, h.y)) {
            if (h.key === 'defender' && h.block === 1) {
              const fromLeft = this.hspeed > 0;
              const facingArrow = (fromLeft && h.left === 1) || (!fromLeft && h.left === 0);
              if (facingArrow || h.sprite.includes('BlockUp')) {
                window.SWAudio.play('sndArrowHit', 0.8);
                for (let i = 0; i < 5; i++) {
                  game.effects.push(new Particle(this.x, this.y, (Math.random() - 0.5) * 2.5, -1 - Math.random(), '#cc88ff', 10, 2, 0.08));
                }
                this.destroyed = true;
                return;
              }
            }
            h.takeDamage(game, 1, this.x - this.hspeed * 5, false);
            window.SWAudio.play('sndArrowHit');
            this.destroyed = true;
            return;
          }
        }

        if (!Col.placeFree(game, this, this.x, this.y)) {
          this.x -= dx; this.y -= dy;
          this.broken = true; this.hspeed = 0; this.vspeed = 0;
          window.SWAudio.play('sndArrowHit', 0.7);
          return;
        }
        if (this.x < 0 || this.x > game.room.w || this.y > game.room.h) {
          this.destroyed = true;
          return;
        }
      }
    }
    draw(ctx, game) {
      const alpha = this.broken && this.fadeTimer < 25 ? this.fadeTimer / 25 : 1;
      game.drawSprite(this.sprite, 0, this.x, this.y, { angle: this.direction, alpha });
    }
  }

  class EnemyFirebolt {
    constructor(x, y, left, targetX = null, targetY = null) {
      this.x = x; this.y = y;
      this.left = !!left;
      const spd = 4.5;
      if (targetX !== null && targetY !== null) {
        const dx = targetX - (x + 16);
        const dy = targetY - (y + 16);
        const dist = Math.hypot(dx, dy) || 1;
        this.hspeed = (dx / dist) * spd;
        this.vspeed = (dy / dist) * spd;
        this.aimed = true;
        this.angle = (-Math.atan2(this.vspeed, this.hspeed) * 180 / Math.PI + 360) % 360;
      } else {
        this.hspeed = this.left ? -spd : spd;
        this.vspeed = 0;
        this.aimed = false;
        this.angle = 0;
      }
      this.baseSprite = (!this.aimed && this.left) ? 'sEFireboltL' : 'sEFireboltR';
      this.expSprite = (!this.aimed && this.left) ? 'sEFireboltExpL' : 'sEFireboltExpR';
      this.sprite = this.baseSprite;
      this.mask = this.baseSprite;
      this.imageIndex = 0;
      this.imageSpeed = 0.5;
      this.explode = 0;
      this.destroyed = false;
      window.SWAudio.play('sndKegExplode1', 0.75);
    }
    triggerExplode() {
      if (this.explode !== 0) return;
      this.explode = 1;
      this.hspeed = 0;
      this.vspeed = 0;
    }
    step(game) {
      if (this.explode === 1) {
        window.SWAudio.play('sndKegExplode2', 0.7);
        this.explode = 2;
        this.sprite = this.expSprite;
        this.imageIndex = 0;
      }
      if (this.explode === 0) {
        this.x += this.hspeed;
        this.y += this.vspeed;
        for (const h of game.heroes) {
          if (h.dead || h.hurt !== 0) continue;
          if (Col.entitiesCollideAt(this, this.x, this.y, h, h.x, h.y)) {
            if (h.key === 'defender' && h.block === 1) {
              const fromLeft = this.hspeed > 0;
              if ((fromLeft && h.left === 1) || (!fromLeft && h.left === 0) || h.sprite.includes('BlockUp')) {
                for (let i = 0; i < 6; i++) {
                  game.effects.push(new Particle(this.x, this.y, (Math.random() - 0.5) * 3, -1 - Math.random(), '#ff88ff', 12, 2, 0.08));
                }
                this.triggerExplode();
                break;
              }
            }
            h.takeDamage(game, 1, this.x - this.hspeed * 4, true);
            this.triggerExplode();
            break;
          }
        }
        if (this.explode === 0 && (!Col.placeFree(game, this, this.x, this.y) || this.x < 0 || this.x > game.room.w || this.y < -32 || this.y > game.room.h + 32)) {
          this.triggerExplode();
        }
      }
      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        if (this.explode >= 1) this.destroyed = true;
        else this.imageIndex %= frames;
      }
    }
    draw(ctx, game) {
      const spr = this.sprite === 'sBreakGround'
        ? (game.currentRoomName === 'SkyBastion' ? 'sBreakGroundSky' : game.currentRoomName === 'ObsidianSanctum' ? 'sBreakGroundObs' : 'sBreakGround')
        : this.sprite;
      if (this.aimed && this.explode === 0) {
        const img = game.sprites[spr];
        const meta = window.SW_ASSETS.sprites[spr];
        if (img && meta) {
          const fr = Math.max(0, Math.min(meta.frames - 1, Math.floor(this.imageIndex)));
          ctx.save();
          ctx.translate(Math.round(this.x + 16), Math.round(this.y + 16));
          ctx.rotate((-this.angle * Math.PI) / 180);
          ctx.drawImage(img, (meta.sx || 0) + fr * meta.w, meta.sy || 0, meta.w, meta.h, -16, -16, meta.w, meta.h);
          ctx.restore();
          return;
        }
      }
      game.drawSprite(spr, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class WoodBox {
    constructor(x, y) {
      this.x = x; this.y = y;
      this.sprite = 'sWoodBox';
      this.mask = 'sWoodBox';
      this.maskIsRect = true;
      this.solid = true;
      this.vspeed = 0;
      this.gravity = 0;
      this.destroyed = false;
    }
    step(game) {
      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      if (this.gravity > 0 || this.vspeed !== 0) {
        // Temporarily disable solid while checking floor below itself
        this.solid = false;
        const canFall = Col.placeFree(game, this, this.x, this.y + 1);
        if (canFall) {
          this.vspeed = Math.min(8, this.vspeed + 0.3);
          if (Col.placeFree(game, this, this.x, this.y + this.vspeed)) {
            this.y += this.vspeed;
          } else {
            Col.moveContactSolid(game, this, 270, Math.ceil(this.vspeed) + 2);
            this.vspeed = 0;
          }
        } else {
          this.vspeed = 0;
        }
        this.solid = true;
      }
    }
    draw(ctx, game) {
      if (this.destroyed) return;
      const spr = game.currentRoomName === 'SkyBastion'
        ? 'sBreakGroundSky'
        : game.currentRoomName === 'ObsidianSanctum'
          ? 'sBreakGroundObs'
          : this.sprite;
      game.drawSprite(spr, 0, this.x, this.y);
    }
  }

  class BlockMask {
    constructor(defender) {
      this.defender = defender;
      this.x = defender.x;
      this.y = defender.y;
      this.sprite = 'sBlockMask';
      this.mask = 'sBlockMask';
      this.maskFrame = 0;
      this.solid = false;
      this.destroyed = false;
    }
    step() {
      if (!this.defender || this.defender.dead || this.defender.block === 0) {
        this.solid = false;
        this.destroyed = true;
        return;
      }
      this.x = this.defender.x;
      this.y = this.defender.y;
      if (this.defender.sprite.includes('BlockUp')) {
        this.y = this.defender.y + 6;
        this.maskFrame = 2;
        this.solid = true; // Overhead platform for allies!
      } else if (this.defender.left === 1) {
        this.maskFrame = 0;
        this.solid = false;
      } else {
        this.maskFrame = 1;
        this.solid = false;
      }
    }
  }

  class GrappleHook {
    constructor(x, y, targetX, targetY, owner) {
      this.x = x; this.y = y;
      this.startX = x; this.startY = y;
      this.owner = owner;
      this.sprite = 'sMHook';
      this.mask = 'sMHook';
      this.state = 'flying'; // 'flying' | 'latched' | 'retract'
      const ang = Math.atan2(targetY - y, targetX - x);
      const spd = 10;
      this.vx = Math.cos(ang) * spd;
      this.vy = Math.sin(ang) * spd;
      this.angle = (-ang * 180 / Math.PI + 360) % 360;
      this.life = 150;
      this.destroyed = false;
      window.SWAudio.play('sndSwish');
    }
    step(game) {
      if (!this.owner || this.owner.dead || --this.life <= 0) {
        this.destroyed = true;
        return;
      }
      const ox = this.owner.x + 16;
      const oy = this.owner.y + 16;
      if (this.state === 'flying') {
        const steps = 3;
        for (let i = 0; i < steps; i++) {
          this.x += this.vx / steps;
          this.y += this.vy / steps;
          if (this.x < 4 || this.x > game.room.w - 4 || this.y < 4 || this.y > game.room.h - 4) {
            this.state = 'retract';
            return;
          }
          if (!Col.placeFree(game, { x: this.x - 3, y: this.y - 3, mask: 'sMHook' }, this.x - 3, this.y - 3)) {
            this.state = 'latched';
            window.SWAudio.play('sndSwordHit1', 0.65);
            return;
          }
        }
        if (Math.hypot(this.x - this.startX, this.y - this.startY) > 220) {
          this.state = 'retract';
        }
      } else if (this.state === 'latched') {
        const dx = this.x - ox;
        const dy = this.y - oy;
        const dist = Math.hypot(dx, dy);
        if (dist < 24) {
          this.owner.vspeed = -2;
          this.destroyed = true;
          return;
        }
        const pull = 6;
        const mx = (dx / dist) * pull;
        const my = (dy / dist) * pull;
        this.owner.vspeed = 0;
        this.owner.gravity = 0;
        if (Col.placeFree(game, this.owner, this.owner.x + mx, this.owner.y)) {
          this.owner.x += mx;
        }
        if (Col.placeFree(game, this.owner, this.owner.x, this.owner.y + my)) {
          this.owner.y += my;
        }
      } else if (this.state === 'retract') {
        const dx = ox - this.x;
        const dy = oy - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 14) {
          this.destroyed = true;
          return;
        }
        this.x += (dx / dist) * 12;
        this.y += (dy / dist) * 12;
      }
    }
    draw(ctx, game) {
      if (!this.owner) return;
      const ox = this.owner.x + 16;
      const oy = this.owner.y + 16;
      const dx = this.x - ox;
      const dy = this.y - oy;
      const dist = Math.hypot(dx, dy);
      const rad = Math.atan2(dy, dx);
      const ropeImg = game.sprites['sMRope'];
      const ropeMeta = window.SW_ASSETS.sprites['sMRope'];
      if (ropeImg && ropeMeta && dist > 2) {
        ctx.save();
        ctx.translate(Math.round(ox), Math.round(oy));
        ctx.rotate(rad);
        ctx.drawImage(ropeImg, ropeMeta.sx || 0, ropeMeta.sy || 0, ropeMeta.w, ropeMeta.h, 0, -1, dist, 3);
        ctx.restore();
      }
      game.drawSprite('sMHook', 0, this.x, this.y, { angle: (-rad * 180 / Math.PI + 360) % 360 });
    }
  }

  window.SWEntities = {
    Particle,
    FloatingText,
    XPFloat,
    AttackedOutline,
    BreakGround,
    BreakGroundDebris,
    BurnEffect,
    Orb,
    LegendaryItem,
    SwordsmanAttk,
    SwordsmanFire,
    Arrow,
    Fireball,
    Bomb,
    KegPiece,
    KegExplode2,
    Keg,
    EnemyAttk,
    EnemyArrow,
    EnemyFirebolt,
    WoodBox,
    GrappleHook,
    BlockMask
  };
})();
