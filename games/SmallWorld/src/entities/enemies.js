// Small World Enemies: Swordsman, Crimson Berserker, Shadow Archer, Iron Shield Guard, Pyro Mage
(function () {
  const Col = window.SWCollision;
  const Ent = window.SWEntities;

  function getSpriteFrames(name) {
    return window.SW_ASSETS?.sprites?.[name]?.frames || 1;
  }

  function bboxDistance(a, b) {
    const ba = Col.getEntityAABB(a);
    const bb = Col.getEntityAABB(b);
    const dx = Math.max(0, bb.left - ba.right, ba.left - bb.right);
    const dy = Math.max(0, bb.top - ba.bottom, ba.top - bb.bottom);
    return Math.hypot(dx, dy);
  }

  class EnemyBase {
    constructor(x, y, opts) {
      this.x = x; this.y = y;
      this.prefix = opts.prefix;
      this.displayName = opts.displayName || 'Enemy';
      this.hp = opts.hp;
      this.maxHp = opts.hp;
      this.xpReward = opts.xpReward ?? 1;
      this.hasStandardSet = opts.hasStandardSet !== false;
      this.sprite = this.spr('R');
      this.mask = 'sMask';
      this.imageIndex = 0;
      this.imageSpeed = 0.3;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0;
      this.attk = 0;
      this.crush = 0;
      this.showhp = true;
      this.prison = 0;
      this.burn = 0;
      this.poison = 0;
      this.left = 0;
      this.state = 0;
      this.death = 0;
      this.dead = false;
      this.cooldown = 0;
      this.aggroTimer = 0;
      this.aggroTarget = null;
      this.alarm1 = -1;
      this.alarm2 = -1;
      this.alarm3 = -1;
      this.alarm4 = -1;
      this.alarm5 = -1;
      this.destroyed = false;
    }

    spr(suffix) {
      const candidate = this.prefix + suffix;
      if (window.SW_ASSETS?.sprites?.[candidate]) return candidate;
      // Fallback to sESwordsman* for shared hurt/dead/explode/prison/crush/fall frames on reskinned variants
      return 'sESwordsman' + suffix;
    }

    setSprite(name, reset = false) {
      if (this.sprite !== name) {
        this.sprite = name;
        if (reset) this.imageIndex = 0;
        else this.imageIndex %= getSpriteFrames(name);
      }
    }

    onLand() {
      if (this.hp > 0 && !this.prison && !this.crush) {
        if (this.sprite === this.spr('FallR') || this.sprite === this.spr('JumpR')) this.setSprite(this.spr('R'));
        if (this.sprite === this.spr('FallL') || this.sprite === this.spr('JumpL')) this.setSprite(this.spr('L'));
      }
    }

    triggerAggro(game, attacker = null, duration = 240) {
      this.aggroTimer = Math.max(this.aggroTimer, duration);
      if (game) {
        game.lastTargetEnemy = this;
        game.lastTargetTimer = 180;
      }
      if (attacker && !attacker.dead) {
        this.aggroTarget = attacker;
      } else if (game && game.heroes) {
        const sel = game.heroes.find((h) => h.slotIndex === game.selected);
        this.aggroTarget = (sel && !sel.dead) ? sel : this.findNearestLivingHero(game);
      }
    }

    hasLineOfSight(game, hero) {
      if (!hero || hero.dead) return false;
      const hx = hero.x + (hero.key === 'ogre' ? 32 : 16);
      const hy = hero.y + (hero.key === 'ogre' ? 32 : 16);
      return !Col.collisionLineSolid(game, this.x + 16, this.y + 16, hx, hy);
    }

    getTargetHero(game) {
      let bestVisible = null;
      let bestVisibleDist = Infinity;
      for (const h of game.heroes) {
        if (h.dead) continue;
        if (this.hasLineOfSight(game, h)) {
          const d = Math.hypot(h.x - this.x, h.y - this.y);
          if (d < bestVisibleDist) {
            bestVisibleDist = d;
            bestVisible = h;
          }
        }
      }
      if (bestVisible) {
        if (this.aggroTimer > 0 && this.aggroTarget && !this.aggroTarget.dead && this.hasLineOfSight(game, this.aggroTarget)) {
          const aggroDist = Math.hypot(this.aggroTarget.x - this.x, this.aggroTarget.y - this.y);
          return aggroDist < bestVisibleDist ? this.aggroTarget : bestVisible;
        }
        return bestVisible;
      }
      if (this.aggroTimer > 0 && this.aggroTarget && !this.aggroTarget.dead) {
        return this.aggroTarget;
      }
      // A low ledge can hide a nearby target while remaining traversable.
      const nearby = this.findNearestLivingHero(game);
      if (nearby && Math.hypot(nearby.x - this.x, nearby.y - this.y) < 115 &&
          this.findLedge(game, Math.sign(nearby.x - this.x) * 4) !== null) return nearby;
      if (nearby && Math.abs(nearby.y - this.y) > 40 && game.ladders?.some(l =>
        Math.abs(l.x - this.x) < 90 && l.y <= this.y + 32 && l.y + 32 >= this.y)) return nearby;
      return null;
    }

    findLedge(game, dx) {
      if (!dx || Col.placeFree(game, this, this.x, this.y + 1) ||
          Col.placeFree(game, this, this.x + dx, this.y)) return null;
      for (let rise = 2; rise <= 32; rise += 2) {
        if (!Col.placeFree(game, this, this.x, this.y - rise)) return null;
        if (Col.placeFree(game, this, this.x + dx, this.y - rise) &&
            !Col.placeFree(game, this, this.x + dx, this.y - rise + 2)) return rise;
      }
      return null;
    }

    walkChase(game, dx) {
      if (this.ledgeClimb || this.ladderUse) return true;
      const target = this.aggroTarget || this.getTargetHero(game);
      if (target && Math.abs(target.y - this.y) > 40 && !this.ladderCooldown) {
        const ladder = game.ladders?.filter(l => Math.abs(l.x - this.x) < 90 &&
          l.y <= this.y + 32 && l.y + 32 >= this.y).sort((a, b) =>
          Math.abs(a.x - this.x) - Math.abs(b.x - this.x))[0];
        if (ladder) {
          this.ladderTarget = target;
          if (Math.abs(ladder.x - this.x) < 12) return true;
          dx = Math.sign(ladder.x - this.x) * Math.abs(dx);
        }
      }
      if (Col.walkWithSlopes(game, this, dx)) return true;
      const rise = this.findLedge(game, Math.sign(dx) * Math.max(4, Math.abs(dx)));
      if (rise === null) return false;
      this.ledgeClimb = { y: this.y - rise, dx, remaining: 8 };
      this.vspeed = 0;
      this.hspeed = 0;
      return true;
    }

    walkSafe(game, dx) {
      if (this.ladderUse) return true;
      if (!Col.placeFree(game, this, this.x, this.y + 1) &&
          Col.placeFree(game, this, this.x + dx + Math.sign(dx) * 3, this.y + 8)) return false;
      return Col.walkWithSlopes(game, this, dx);
    }

    useLadder(game) {
      if (this.hp <= 0 || this.dead || this.prison || this.crush || this.vspeed < -1 || !game.ladders?.length) {
        this.ladderUse = null;
        return false;
      }
      if (this.ladderCooldown > 0) this.ladderCooldown--;
      let use = this.ladderUse;
      if (!use && !this.ladderCooldown) {
        const target = this.healTarget || this.ladderTarget || ((this.aggroTimer > 0 || this.state === 1) ? this.getTargetHero(game) : null);
        this.ladderTarget = null;
        if (!target || target.dead || Math.abs(target.y - this.y) < 40) return false;
        const ladder = game.ladders.find(l => Math.abs(l.x - this.x) < 12 &&
          this.y + 32 >= l.y && this.y < l.y + 32);
        if (!ladder) return false;
        const column = game.ladders.filter(l => l.x === ladder.x).sort((a, b) => a.y - b.y);
        let top = ladder.y, bottom = ladder.y + 32;
        for (let pass = 0; pass < column.length; pass++) for (const l of column) {
          if (l.y + 32 >= top && l.y <= bottom) {
            top = Math.min(top, l.y); bottom = Math.max(bottom, l.y + 32);
          }
        }
        use = this.ladderUse = { x: ladder.x, top, bottom, dir: Math.sign(target.y - this.y), targetX: target.x };
      }
      if (!use) return false;
      // Climb above the lip, then move sideways onto supported ground.
      if (use.dir < 0 && this.y <= use.top - 30 && !use.exit) {
        const y = use.top - 32;
        const preferred = Math.sign(use.targetX - use.x) || 1;
        for (const distance of [32, 24, 40, 16, 48, 8]) {
          for (const side of [preferred, -preferred]) {
            const x = use.x + distance * side;
            if (Col.placeFree(game, this, x, y) && !Col.placeFree(game, this, x, y + 2)) {
              use.exit = { x, y };
              break;
            }
          }
          if (use.exit) break;
        }
        if (!use.exit) {
          this.ladderUse = null;
          this.ladderCooldown = 30;
          return false;
        }
      }
      if (use.exit) {
        const nx = this.x + Math.max(-2, Math.min(2, use.exit.x - this.x));
        if (!Col.placeFree(game, this, nx, use.exit.y)) {
          this.ladderUse = null;
          this.ladderCooldown = 30;
          return false;
        }
        this.x = nx; this.y = use.exit.y; this.vspeed = 0; this.hspeed = 0;
        if (Math.abs(this.x - use.exit.x) < 1) {
          this.ladderUse = null;
          this.ladderCooldown = 30;
        }
        return true;
      }
      const nx = this.x + Math.max(-2, Math.min(2, use.x - this.x));
      const ny = this.y + use.dir * 1.8;
      if (ny < use.top - 32 || ny > use.bottom - 30 || !Col.placeFree(game, this, nx, ny)) {
        this.ladderUse = null;
        this.ladderCooldown = 30;
        this.vspeed = 0;
        return false;
      }
      this.x = nx; this.y = ny; this.vspeed = 0; this.hspeed = 0;
      this.setSprite(this.left ? this.spr('RunL') : this.spr('RunR'));
      return true;
    }

    stepLedgeClimb(game) {
      const climb = this.ledgeClimb;
      if (!climb) return false;
      if (this.dead || this.prison || this.crush || this.vspeed < -1) {
        this.ledgeClimb = null;
        return false;
      }
      if (this.y > climb.y) {
        const ny = Math.max(climb.y, this.y - 2);
        if (!Col.placeFree(game, this, this.x, ny)) { this.ledgeClimb = null; return false; }
        this.y = ny;
      } else {
        const nx = this.x + climb.dx;
        if (!Col.placeFree(game, this, nx, this.y)) { this.ledgeClimb = null; return false; }
        this.x = nx;
        climb.remaining -= Math.abs(climb.dx);
        if (climb.remaining <= 0) this.ledgeClimb = null;
      }
      this.vspeed = 0;
      this.hspeed = 0;
      return true;
    }

    findNearestLivingHero(game) {
      let near = null;
      let minDist = Infinity;
      for (const h of game.heroes) {
        if (h.dead) continue;
        const d = Math.hypot(h.x - this.x, h.y - this.y);
        if (d < minDist) {
          minDist = d;
          near = h;
        }
      }
      return near;
    }

    commonPreStep(game) {
      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      if (this.cooldown > 0) this.cooldown -= 1;
      if (this.aggroTimer > 0) {
        this.aggroTimer -= 1;
        if (this.aggroTimer === 0) this.aggroTarget = null;
      }

      if (this.alarm1 > 0) {
        this.alarm1 -= 1;
        if (this.alarm1 === 0) {
          this.alarm1 = -1;
          if (this.hp > 0 && !this.prison && !this.crush) {
            if (this.sprite === this.spr('RunR') || this.sprite === this.spr('WalkR')) this.setSprite(this.spr('L'));
            else if (this.sprite === this.spr('RunL') || this.sprite === this.spr('WalkL')) this.setSprite(this.spr('R'));
          }
          this.state = 0;
        }
      }
      if (this.alarm2 > 0) {
        this.alarm2 -= 1;
        if (this.alarm2 === 0) {
          this.alarm2 = -1;
          this.prison = 0;
          if (this.hp > 0) this.setSprite(this.left ? this.spr('L') : this.spr('R'));
        }
      }
      if (this.alarm3 > 0) {
        this.alarm3 -= 1;
        if (this.alarm3 === 0) {
          this.alarm3 = -1;
          this.death = 0;
        }
      }
      if (this.alarm4 > 0) {
        this.alarm4 -= 1;
        if (this.alarm4 === 0) {
          this.alarm4 = -1;
          if (this.hp > 0) {
            this.hp -= 1;
            game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 2, '-1', '#ff7733', 20));
          }
        }
      }
      if (this.alarm5 > 0) {
        this.alarm5 -= 1;
        if (this.alarm5 === 0) {
          this.alarm5 = -1;
          if (this.hp > 0 && this.poison > 0) {
            this.hp -= 1;
            this.poison -= 1;
            game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 2, '-1', '#55ee66', 20));
            for (let i = 0; i < 4; i++) {
              game.effects.push(new Ent.Particle(this.x + 16, this.y + 12, (Math.random() - 0.5) * 2, -0.8 - Math.random(), '#55ee66', 14, 2, 0.04));
            }
            if (this.poison > 0 && this.hp > 0) this.alarm5 = 45;
          }
        }
      }

      if (this.burn === 1) {
        game.effects.push(new Ent.BurnEffect(this));
        this.burn = 2;
        this.alarm4 = 50;
      }
      if (this.poison > 0 && this.hp > 0 && Math.random() < 0.35) {
        game.effects.push(new Ent.Particle(this.x + 8 + Math.random() * 16, this.y + 8 + Math.random() * 16, (Math.random() - 0.5) * 0.6, -0.7 - Math.random() * 0.5, Math.random() < 0.5 ? '#44dd55' : '#99ff77', 14, 2, 0.02));
      }

      // Ogre knockback shockwave
      const ogre = game.getHero('ogre');
      if (this.hp > 0 && ogre && !ogre.dead && ogre.knockback === 1 && this.crush === 0) {
        if (bboxDistance(this, ogre) < 48) {
          this.vspeed = -2;
          this.hspeed = ogre.x > this.x ? -1 : 1;
        }
      }

      // Wizard Fire Cage (Prison)
      const wizard = game.getHero('wizard');
      if (this.hp > 0 && wizard && !wizard.dead && wizard.castprison === 1 && wizard.imageIndex > 4 && this.prison === 0) {
        if (bboxDistance(this, wizard) < 160 && !Col.collisionLineSolid(game, this.x + 16, this.y + 16, wizard.x + 16, wizard.y + 16)) {
          this.prison = 1;
        }
      }
      if (this.prison === 1 && this.alarm2 < 0) {
        this.alarm2 = 180;
        this.attk = 0;
        this.setSprite(this.left ? this.spr('PrisonL') : this.spr('PrisonR'), true);
      }

      // Crushed state
      if (this.hp > 0 && this.crush === 1) {
        this.setSprite(this.left ? this.spr('CrushL') : this.spr('CrushR'), true);
        this.mask = this.sprite;
        if (!ogre || !Col.entitiesCollideAt(this, this.x, this.y, ogre, ogre.x, ogre.y)) {
          this.crush = 0;
          this.mask = 'sMask';
          this.setSprite(this.left ? this.spr('UnCrushL') : this.spr('UnCrushR'), true);
        }
      } else if (this.hp > 0 && this.crush === 2) {
        this.setSprite(this.left ? this.spr('CrushL') : this.spr('CrushR'), true);
        this.mask = this.sprite;
      }
    }

    commonPostStep(game) {
      if (this.corpseCarry || this.corpseFlight) return;
      if (this.hp <= 0 && !this.dead) {
        this.triggerDeath(game);
      }

      if (!this.useLadder(game) && !this.stepLedgeClimb(game)) {
        this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
        Col.stepPhysics(game, this, true);
      }

      if (this.x < 0) { this.x = 0; this.hspeed = 0; }
      if (this.x > game.room.w - 32) { this.x = game.room.w - 32; this.hspeed = 0; }
      if (this.y > game.room.h - 24 && !this.dead) {
        this.y = game.room.h - 32;
        this.hp = 0;
        this.triggerDeath(game);
      }

      if (this.death > 0 && this.alarm3 < 0) this.alarm3 = 5;

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        this.onAnimationEnd(frames);
      }
    }

    stepStunned(game) {
      if (this.slowTicks > 0) {
        this.slowTicks--;
        if (this.slowTicks % 2 === 0 && !this.stunTicks && this.hp > 0) {
          this.commonPreStep(game);
          this.hspeed = 0;
          this.commonPostStep(game);
          return true;
        }
      }
      if (!this.stunTicks || this.hp <= 0) return false;
      this.stunTicks--;
      this.attk = 0;
      this.ladderUse = null;
      this.ledgeClimb = null;
      this.commonPreStep(game);
      this.setSprite(this.left ? this.spr('HurtL') : this.spr('HurtR'));
      this.commonPostStep(game);
      return true;
    }

    onAnimationEnd(frames) {
      if (
        this.sprite === this.spr('AttkR') ||
        this.sprite === this.spr('HurtR') ||
        this.sprite === this.spr('UnCrushR')
      ) {
        this.attk = 0;
        this.setSprite(this.prison ? this.spr('PrisonR') : this.spr('R'), true);
        return;
      }
      if (
        this.sprite === this.spr('AttkL') ||
        this.sprite === this.spr('HurtL') ||
        this.sprite === this.spr('UnCrushL')
      ) {
        this.attk = 0;
        this.setSprite(this.prison ? this.spr('PrisonL') : this.spr('L'), true);
        return;
      }
      if (this.sprite === this.spr('PrisonR') || this.sprite === this.spr('PrisonL')) {
        this.imageIndex = 4; return;
      }
      if (this.sprite === this.spr('DeadR') || this.sprite === this.spr('DeadL')) {
        this.imageIndex = frames - 1; this.showhp = false; return;
      }
      if (this.sprite === this.spr('ExplodeR') || this.sprite === this.spr('ExplodeL')) {
        this.imageIndex = frames - 1; this.showhp = false; return;
      }
      if (this.crush === 2) {
        this.crush = 0;
        this.mask = 'sMask';
        this.setSprite(this.left ? this.spr('UnCrushL') : this.spr('UnCrushR'), true);
        return;
      }
      if (this.sprite === this.spr('CrushR') || this.sprite === this.spr('CrushL')) {
        this.imageIndex = 1; return;
      }
      this.imageIndex %= frames;
    }

    triggerDeath(game) {
      if (this.dead) return;
      this.dead = true;
      this.prison = 0;
      this.crush = 0;
      this.mask = 'sMask';
      const spr = this.death === 1
        ? (this.left ? this.spr('ExplodeL') : this.spr('ExplodeR'))
        : (this.left ? this.spr('DeadL') : this.spr('DeadR'));
      this.setSprite(spr, true);
      window.SWAudio.play('sndEnemyDead');
      game.grantPartyXP(this.xpReward);
      game.effects.push(new Ent.XPFloat(this.x, this.y, this.xpReward));
      game.killsInRoom += 1;
      if (game.worldFeatures) game.worldFeatures.dropLoot(game, this);
      if (game.characters < 6 && game.killsInRoom > 0 && game.killsInRoom % 9 === 0) {
        game.items.push(new Ent.Orb(this.x, this.y));
      }
    }

    isBlockingHit(sourceX, isBypassable) {
      return false;
    }

    onHitByHeroAttk(game, attkObj) {
      if (this.hp <= 0) return;
      this.triggerAggro(game, attkObj.owner || null);
      const rallyBonus = (attkObj.owner?.rallyTicks || 0) > 0 ? 1 : 0;
      const bypassShield = attkObj.attktype === 4 || attkObj.attktype === 5 || attkObj.attktype === 6;
      const srcX = attkObj.owner ? attkObj.owner.x : attkObj.x;
      if (this.isBlockingHit(srcX, bypassShield)) {
        window.SWAudio.choose(['sndSwordHit1', 'sndSwordHit2', 'sndSwordHit3'], 0.6);
        for (let i = 0; i < 4; i++) {
          game.effects.push(new Ent.Particle(this.x + (this.left ? 4 : 26), this.y + 16, (Math.random() - 0.5) * 3, -1 - Math.random(), '#ffd45c', 10, 2, 0.1));
        }
        return;
      }

      if (attkObj.attktype < 5) {
        if (game.stats.swordsmanSwordLvl < 5) game.stats.swordsmanSwordXp += 1;
        if (game.stats.swordsmanSwordLvl < 5 && attkObj.attktype === 2 && this.hp > 1) {
          game.stats.swordsmanSwordXp += 1;
        }
        window.SWAudio.choose(['sndSwordHit1', 'sndSwordHit2', 'sndSwordHit3']);
      } else {
        window.SWAudio.choose(['sndSwordHit1', 'sndSwordHit2', 'sndSwordHit3']);
      }

      const prevHp = this.hp;
      if (attkObj.attktype === 0 || attkObj.attktype === 1) {
        this.hp -= (1 + rallyBonus + (game.equipment?.steelSword && attkObj.owner?.key === 'swordsman' ? 1 : 0));
      } else if (attkObj.attktype === 2) {
        this.hp -= (2 + rallyBonus + (game.equipment?.steelSword && attkObj.owner?.key === 'swordsman' ? 1 : 0));
        this.vspeed = -2;
      } else if (attkObj.attktype === 3) {
        this.hp -= (1 + rallyBonus + (game.equipment?.steelSword && attkObj.owner?.key === 'swordsman' ? 1 : 0));
        this.vspeed = -2;
        this.hspeed = attkObj.hspeed >= 0 ? 2 : -2;
      } else if (attkObj.attktype === 4) {
        const dmg = 1 + rallyBonus;
        this.hp -= dmg;
        this.crush = 2;
        attkObj.destroyed = true;
        game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 2, `-${dmg}`, '#ffffff', 24));
        return;
      } else if (attkObj.attktype === 5) {
        const dmg = (2 + rallyBonus) * (game.cheatAbilities ? 2 : 1);
        this.hp -= dmg;
        this.vspeed = -2;
        const ogre = game.getHero('ogre');
        if (ogre) this.hspeed = this.x >= ogre.x ? 2 : -2;
        window.SWAudio.play('sndOgrePunch');
        game.hitStop = Math.max(game.hitStop || 0, 2);
        if (game.cheatAbilities) {
          this.vspeed -= 2;
          if (ogre) this.hspeed += this.x >= ogre.x ? 4 : -4;
          this.death = 1;
        }
      } else if (attkObj.attktype === 6 || attkObj.attktype === 7) {
        this.hp -= (2 + rallyBonus);
        this.vspeed = -2;
        if (attkObj.owner) this.hspeed = this.x >= attkObj.owner.x ? 2 : -2;
      }
      const dealt = prevHp - this.hp;
      if (dealt > 0) {
        game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 2, `-${dealt}`, dealt >= 2 ? '#ffae42' : '#ffffff', 24));
      }
      if (!this.prison) this.setSprite(this.left ? this.spr('HurtL') : this.spr('HurtR'), true);
    }

    onHitBySwordsmanFire(game) {
      if (this.hp <= 0) return;
      this.triggerAggro(game, game.getHero('swordsman'));
      if (game.stats.swordsmanSwordLvl < 5) game.stats.swordsmanSwordXp += 10;
      window.SWAudio.choose(['sndKegExplode1', 'sndKegExplode2']);
      this.hp -= 1;
      game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 2, '-1', '#ff7733', 24));
      if (!this.prison) this.setSprite(this.left ? this.spr('HurtL') : this.spr('HurtR'), true);
    }

    onHitByArrow(game, arrow) {
      if (this.hp <= 0) return;
      this.triggerAggro(game, game.getHero('archer'));
      if (this.isBlockingHit(arrow.x - arrow.hspeed * 5, false)) {
        window.SWAudio.play('sndArrowHit', 0.8);
        for (let i = 0; i < 4; i++) {
          game.effects.push(new Ent.Particle(arrow.x, arrow.y, (Math.random() - 0.5) * 2.5, -1 - Math.random(), '#ffd45c', 10, 2, 0.1));
        }
        return;
      }
      const rallyBonus = (arrow.owner?.rallyTicks || 0) > 0 ? 1 : 0;
      const chargeBonus = arrow.bonusDmg || 0;
      const dmg = 1 + rallyBonus + chargeBonus;
      this.hp -= dmg;
      if (arrow.y < this.y + 32 * 0.35) {
        const hsDmg = 3 + chargeBonus + rallyBonus;
        this.hp -= (hsDmg - dmg);
        game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 4, `HEADSHOT! -${hsDmg}`, '#ff6644', 32));
      } else {
        game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 2, `-${dmg}`, dmg >= 2 ? '#ffae42' : '#ffffff', 24));
      }
      if (game.stats.archerBowLvl < 5) game.stats.archerBowXp += 1;
      window.SWAudio.play('sndArrowHit');
      if (arrow.isFire && this.hp > 0) this.burn = 1;
      if (arrow.isPoison && this.hp > 0) {
        this.poison = 3;
        if (this.alarm5 < 0) this.alarm5 = 45;
      }
      if (!this.prison) this.setSprite(this.left ? this.spr('HurtL') : this.spr('HurtR'), true);
    }

    onHitByFireball(game, fb) {
      if (this.hp <= 0) return;
      this.triggerAggro(game, game.getHero('wizard'));
      const rallyBonus = (game.getHero('wizard')?.rallyTicks || 0) > 0 ? 1 : 0;
      const dmg = (fb.tier >= 2 ? 2 : 1) + rallyBonus;
      this.hp -= dmg;
      game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 2, `-${dmg}`, dmg >= 2 ? '#ffae42' : '#ffffff', 24));
      if (!this.prison) this.setSprite(this.left ? this.spr('HurtL') : this.spr('HurtR'), true);
    }

    draw(ctx, game) {
      if (this.poison > 0 && this.hp > 0) {
        ctx.save();
        ctx.filter = 'sepia(70%) hue-rotate(65deg) saturate(1.8)';
        game.drawSprite(this.sprite, Math.floor(this.imageIndex), this.x, this.y);
        ctx.restore();
      } else {
        game.drawSprite(this.sprite, Math.floor(this.imageIndex), this.x, this.y);
      }
      if (game.showEhp && this.showhp && this.hp < this.maxHp && this.hp > 0) {
        const bx = Math.round(this.x + 2);
        const by = Math.round(this.y - 6);
        const bw = 28;
        const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
        ctx.save();
        ctx.fillStyle = 'rgba(10, 12, 20, 0.85)';
        ctx.beginPath();
        ctx.roundRect(bx - 1, by - 1, bw + 2, 5, 2.5);
        ctx.fill();
        if (ratio > 0) {
          ctx.fillStyle = this.poison > 0 ? '#4ade80' : '#ef4444';
          ctx.beginPath();
          ctx.roundRect(bx, by, Math.max(2, Math.round(bw * ratio)), 3, 1.5);
          ctx.fill();
        }
        ctx.restore();
      }
      if (this.stunTicks > 0) {
        ctx.save(); ctx.fillStyle = '#ffe27b';
        for (let i = 0; i < 3; i++) {
          const a = this.stunTicks * 0.18 + i * Math.PI * 2 / 3;
          ctx.fillRect(this.x + 15 + Math.cos(a) * 10, this.y - 4 + Math.sin(a) * 3, 3, 3);
        }
        ctx.restore();
      }
    }
  }

  // ==================== 1. ORIGINAL ENEMY SWORDSMAN ====================
  class EnemySwordsman extends EnemyBase {
    constructor(x, y, opts = {}) {
      super(x, y, {
        prefix: opts.prefix || 'sESwordsman',
        displayName: opts.displayName || 'Footman',
        hp: opts.hp ?? 2,
        xpReward: opts.xpReward ?? 1
      });
      this.runSpeed = opts.runSpeed ?? 2;
      this.walkSpeed = opts.walkSpeed ?? 0.8;
      this.attkDmg = opts.attkDmg ?? 1;
      this.attkKnockback = opts.attkKnockback ?? false;
      this.enraged = false;
    }

    step(game) {
      if (this.stepStunned(game)) return;
      this.commonPreStep(game);
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      if (this.hp > 0 && !grounded && this.vspeed !== 0 && !this.prison && !this.crush) {
        this.setSprite(this.left ? this.spr('FallL') : this.spr('FallR'));
      }

      if (this.hp > 0) {
        const near = this.getTargetHero(game);
        const isHurt = this.sprite === this.spr('HurtR') || this.sprite === this.spr('HurtL');
        const isAtk = this.sprite === this.spr('AttkR') || this.sprite === this.spr('AttkL');
        const canAct = !this.prison && !this.crush && !isHurt && !isAtk;

        if (canAct && grounded) {
          if (near) {
            const dist = bboxDistance(this, near);
            const blockedLOS = Col.collisionLineSolid(game, this.x + 16, this.y + 16, near.x + 16, near.y + 16);
            const chaseRange = this.aggroTimer > 0 ? 320 : 115;
            const dxHero = near.x - this.x;
            const dyHero = near.y - this.y;
            const directlyAboveOrBelow = Math.abs(dyHero) > 24 && Math.abs(dxHero) < 20;

            if (blockedLOS && this.aggroTimer > 0) {
              this.aggroTimer = Math.max(0, this.aggroTimer - 2);
              if (this.aggroTimer === 0) this.state = 0;
            }
            const ladderRoute = Math.abs(dyHero) > 40 && game.ladders?.some(l =>
              Math.abs(l.x - this.x) < 90 && l.y <= this.y + 32 && l.y + 32 >= this.y);
            if ((!blockedLOS || this.aggroTimer > 0 || this.findLedge(game, Math.sign(dxHero) * 4) !== null || this.ledgeClimb || ladderRoute) && dist < chaseRange && dist > 4 && (!directlyAboveOrBelow || ladderRoute)) {
              if (this.x > near.x) { this.setSprite(this.spr('RunL')); this.state = 1; }
              else { this.setSprite(this.spr('RunR')); this.state = 1; }
              if (this.alarm1 < 0 && ((this.sprite === this.spr('RunL') && this.x < near.x) || (this.sprite === this.spr('RunR') && this.x > near.x))) {
                this.alarm1 = 15;
              }
            } else if (directlyAboveOrBelow && this.state === 1) {
              this.state = 0;
              this.setSprite(dxHero < 0 ? this.spr('L') : this.spr('R'));
            }

            if (dist < 6) {
              if (this.sprite === this.spr('RunL')) this.setSprite(this.spr('L'));
              if (this.sprite === this.spr('RunR')) this.setSprite(this.spr('R'));
              if (this.sprite === this.spr('L') && this.x < near.x) this.setSprite(this.spr('R'));
              if (this.sprite === this.spr('R') && this.x > near.x) this.setSprite(this.spr('L'));
              const atkChance = this.enraged ? 10 : 20;
              if (Math.random() * atkChance < 1) {
                if (this.sprite === this.spr('R') && this.x <= near.x + 8) this.setSprite(this.spr('AttkR'), true);
                else if (this.sprite === this.spr('L') && this.x >= near.x - 8) this.setSprite(this.spr('AttkL'), true);
              }
            }
          } else if (this.state === 1) {
            this.state = 0;
            this.setSprite(this.left ? this.spr('L') : this.spr('R'));
          }

          if (this.state === 0) {
            if (Math.random() * 50 < 1) {
              if (this.sprite === this.spr('L')) this.setSprite(this.spr('R'));
              else if (this.sprite === this.spr('R')) this.setSprite(this.spr('L'));
            }
            if (Math.random() * 50 < 1) {
              if (this.sprite === this.spr('L')) {
                this.setSprite(this.spr('WalkL'));
                this.alarm1 = Math.floor(20 + Math.random() * 40);
              } else if (this.sprite === this.spr('R')) {
                this.setSprite(this.spr('WalkR'));
                this.alarm1 = Math.floor(20 + Math.random() * 40);
              }
            }
          }
        }

        if (this.imageIndex > 4 && this.attk === 0 && !this.prison) {
          if (this.sprite === this.spr('AttkR')) {
            game.projectiles.push(new Ent.EnemyAttk(this.x, this.y, false, this, this.attkDmg, this.attkKnockback));
            this.attk = 1;
          } else if (this.sprite === this.spr('AttkL')) {
            game.projectiles.push(new Ent.EnemyAttk(this.x, this.y, true, this, this.attkDmg, this.attkKnockback));
            this.attk = 1;
          }
        }
      }

      if (this.hp > 0 && !this.prison && !this.crush) {
        let dx = 0;
        if (this.sprite === this.spr('RunR')) dx = this.runSpeed;
        else if (this.sprite === this.spr('RunL')) dx = -this.runSpeed;
        else if (this.sprite === this.spr('WalkR')) dx = this.walkSpeed;
        else if (this.sprite === this.spr('WalkL')) dx = -this.walkSpeed;

        if (dx !== 0) {
          if (this.poison > 0) dx *= 0.5;
          if (!(this.state === 1 ? this.walkChase(game, dx) : this.walkSafe(game, dx))) {
            if (this.aggroTimer > 0) {
              this.setSprite(this.left ? this.spr('L') : this.spr('R'));
            } else {
              if (this.sprite === this.spr('RunL')) this.setSprite(this.spr('RunR'));
              else if (this.sprite === this.spr('RunR')) this.setSprite(this.spr('RunL'));
              else if (this.sprite === this.spr('WalkL')) this.setSprite(this.spr('WalkR'));
              else if (this.sprite === this.spr('WalkR')) this.setSprite(this.spr('WalkL'));
            }
          }
        }
      }

      this.commonPostStep(game);
    }
  }

  // ==================== 2. CRIMSON BERSERKER ====================
  class EnemyBerserker extends EnemySwordsman {
    constructor(x, y) {
      super(x, y, {
        prefix: 'sEBerserker',
        displayName: 'Crimson Berserker',
        hp: 4,
        xpReward: 2,
        runSpeed: 2.6,
        walkSpeed: 1.0,
        attkDmg: 2,
        attkKnockback: true
      });
    }

    step(game) {
      if (this.hp > 0 && this.hp <= 2) {
        this.enraged = true;
        this.imageSpeed = 0.45;
        this.runSpeed = 3.1;
        if (Math.random() < 0.25) {
          game.effects.push(new Ent.Particle(this.x + 16, this.y + 12, (Math.random() - 0.5) * 1.2, -1.2, '#ff4422', 10, 2, 0));
        }
      }
      super.step(game);
    }
  }

  // ==================== 3. BASIC GRAY ARCHER & SHADOW ARCHER ====================
  class EnemyArcher extends EnemyBase {
    constructor(x, y, opts = {}) {
      super(x, y, {
        prefix: opts.prefix || 'sEArcher',
        displayName: opts.displayName || 'Enemy Archer',
        hp: opts.hp ?? 2,
        xpReward: opts.xpReward ?? 1
      });
      this.fired = false;
      this.arrowSprite = opts.arrowSprite || 'sMArrow';
    }

    spr(suffix) {
      const candidate = this.prefix + suffix;
      if (window.SW_ASSETS?.sprites?.[candidate]) return candidate;
      return 'sESwordsman' + suffix;
    }

    step(game) {
      if (this.stepStunned(game)) return;
      this.commonPreStep(game);
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      if (this.hp > 0 && !grounded && this.vspeed !== 0 && !this.prison && !this.crush) {
        this.setSprite(this.left ? this.spr('JumpL') : this.spr('JumpR'));
      }

      if (this.hp > 0 && !this.prison && !this.crush && grounded) {
        const near = this.getTargetHero(game);
        const isHurt = this.sprite === this.spr('HurtR') || this.sprite === this.spr('HurtL');
        const isAim = this.sprite === this.spr('AimR') || this.sprite === this.spr('AimL');
        const isFired = this.sprite === this.spr('FiredR') || this.sprite === this.spr('FiredL');

        if (!isAim && !isFired && !isHurt) {
          if (near) {
          const dist = bboxDistance(this, near);
          const blockedLOS = Col.collisionLineSolid(game, this.x + 16, this.y + 14, near.x + 16, near.y + 14);
          if (blockedLOS && this.aggroTimer > 0) {
            this.aggroTimer = Math.max(0, this.aggroTimer - 2);
          }
          const detectRange = this.aggroTimer > 0 ? 360 : 230;
          if (!blockedLOS && dist < detectRange) {
            const wantLeft = near.x < this.x ? 1 : 0;
            this.left = wantLeft;
            if (dist < 52) {
              // Step back from melee heroes
              const retreatDx = wantLeft ? 2 : -2;
          if (this.walkSafe(game, retreatDx)) {
                this.setSprite(wantLeft ? this.spr('RunR') : this.spr('RunL'));
              } else if (this.cooldown <= 0) {
                this.fired = false;
                this.setSprite(wantLeft ? this.spr('AimL') : this.spr('AimR'), true);
              }
            } else if (this.cooldown <= 0) {
              this.fired = false;
              this.setSprite(wantLeft ? this.spr('AimL') : this.spr('AimR'), true);
            } else {
              this.setSprite(wantLeft ? this.spr('L') : this.spr('R'));
            }
          } else if (this.aggroTimer > 0 && dist < 360 && dist > 60 && (Math.abs(near.x - this.x) >= 16 || Math.abs(near.y - this.y) <= 24)) {
            const wantLeft = near.x < this.x ? 1 : 0;
            this.left = wantLeft;
            const chaseDx = wantLeft ? -1.8 : 1.8;
          if (this.walkChase(game, chaseDx)) {
              this.setSprite(wantLeft ? this.spr('RunL') : this.spr('RunR'));
            } else {
              this.setSprite(wantLeft ? this.spr('L') : this.spr('R'));
            }
          } else {
            this.setSprite(this.left ? this.spr('L') : this.spr('R'));
          }
          } else {
            this.setSprite(this.left ? this.spr('L') : this.spr('R'));
          }
        }

        // Fire arrow at frame 7 of Aim animation
        if (isAim && !this.fired && this.imageIndex >= 7) {
          this.fired = true;
          const nearT = this.getTargetHero(game);
          if (nearT) {
            const dx = (nearT.x + 16) - (this.x + 16);
            // Compensate slightly upward for gravity arc
            const arcLift = Math.min(48, Math.abs(dx) * 0.2);
            game.projectiles.push(new Ent.EnemyArrow(this.x + 16, this.y + 14, nearT.x + 16, nearT.y + 12 - arcLift, 8.5, this.arrowSprite));
          }
          this.cooldown = 45;
          this.setSprite(this.left ? this.spr('FiredL') : this.spr('FiredR'), true);
        }
      }

      this.commonPostStep(game);
    }

    onAnimationEnd(frames) {
      if (this.sprite === this.spr('FiredR')) { this.setSprite(this.spr('R'), true); return; }
      if (this.sprite === this.spr('FiredL')) { this.setSprite(this.spr('L'), true); return; }
      if (this.sprite === this.spr('AimR') || this.sprite === this.spr('AimL')) {
        this.imageIndex = 8; return;
      }
      super.onAnimationEnd(frames);
    }
  }

  class EnemyShadowArcher extends EnemyArcher {
    constructor(x, y) {
      super(x, y, { prefix: 'sEShadowArcher', displayName: 'Shadow Archer', hp: 3, xpReward: 2, arrowSprite: 'sEDarkArrow' });
    }
  }

  // A support caster with a visible wind-up. Knockback cancels the cast.
  class EnemyHealer extends EnemyBase {
    constructor(x, y) {
      super(x, y, { prefix: 'sEPyro', displayName: 'Field Healer', hp: 3, xpReward: 2 });
      this.castTicks = 0;
      this.healTarget = null;
      this.cooldown = 30;
      this.homeX = x;
      this.patrolDir = 1;
      this.patrolPause = 0;
      this.followAlly = null;
      this.followCooldown = 0;
    }

    step(game) {
      if (this.stepStunned(game)) return;
      this.commonPreStep(game);
      if (this.hp > 0 && !this.prison && !this.crush) {
        if (this.vspeed < -1 && Math.abs(this.hspeed) >= 1) {
          if (this.castTicks > 0) {
            this.castTicks = 0;
            this.healTarget = null;
            this.cooldown = 60;
            game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 8, 'Interrupted!', '#ff9955', 30));
          }
        } else if (this.castTicks > 0) {
          const t = this.healTarget;
          if (!t || t.dead || t.hp <= 0 || Math.hypot(t.x - this.x, t.y - this.y) > 150 ||
              Col.collisionLineSolid(game, this.x + 16, this.y + 12, t.x + 16, t.y + 12)) {
            this.castTicks = 0;
            this.healTarget = null;
            this.cooldown = 45;
          } else if (--this.castTicks === 0) {
            const amount = Math.min(2, t.maxHp - t.hp);
            t.hp += amount;
            if (amount > 0) game.effects.push(new Ent.FloatingText(t.x + 16, t.y - 8, '+' + amount, '#77ffb0', 32));
            this.healTarget = null;
            this.cooldown = 90;
            this.setSprite(this.left ? this.spr('L') : this.spr('R'));
          }
        } else if (this.cooldown <= 0) {
          const allies = game.enemies.filter(e => e !== this && !e.dead && e.hp > 0 && e.hp < e.maxHp &&
            Math.hypot(e.x - this.x, e.y - this.y) <= 140 &&
            !Col.collisionLineSolid(game, this.x + 16, this.y + 12, e.x + 16, e.y + 12));
          allies.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
          if (allies.length) {
            this.healTarget = allies[0];
            this.left = this.healTarget.x < this.x ? 1 : 0;
            this.castTicks = 45;
            this.setSprite(this.left ? this.spr('AttkL') : this.spr('AttkR'), true);
          }
        }
        if (!this.castTicks && this.vspeed >= -1 && !Col.placeFree(game, this, this.x, this.y + 1)) {
          if (this.followAlly && (this.followAlly.dead || this.followAlly.hp >= this.followAlly.maxHp ||
              Math.abs(this.followAlly.x - this.x) < 40)) this.followAlly = null;
          if (this.followCooldown > 0) this.followCooldown--;
          if (!this.followAlly && !this.followCooldown) {
            this.followAlly = game.enemies.find(e => e !== this && !e.dead && e.hp > 0 &&
              e.hp < e.maxHp && Math.abs(e.x - this.x) > 70 && Math.abs(e.y - this.y) < 40) || null;
          }
          if (this.patrolPause > 0) {
            this.patrolPause--;
            this.setSprite(this.left ? this.spr('L') : this.spr('R'));
          } else {
            const dir = this.followAlly ? Math.sign(this.followAlly.x - this.x) : this.patrolDir;
            const atEnd = !this.followAlly && Math.abs(this.x - this.homeX) >= 48 &&
              Math.sign(this.x - this.homeX) === dir;
            if (atEnd || !this.walkSafe(game, dir * 1.3)) {
              this.patrolDir = atEnd ? Math.sign(this.homeX - this.x) : -dir;
              if (this.followAlly) this.followCooldown = 90;
              this.followAlly = null;
              this.patrolPause = 25;
              this.setSprite(this.left ? this.spr('L') : this.spr('R'));
            } else {
              this.left = dir < 0 ? 1 : 0;
              this.setSprite(this.left ? this.spr('RunL') : this.spr('RunR'));
            }
          }
        }
      } else {
        this.castTicks = 0;
        this.healTarget = null;
      }
      this.commonPostStep(game);
    }

    draw(ctx, game) {
      ctx.save();
      ctx.filter = 'hue-rotate(85deg)';
      super.draw(ctx, game);
      ctx.restore();
      if (this.hp <= 0) return;
      ctx.save();
      ctx.fillStyle = '#8dffb0';
      ctx.fillRect(this.x + 13, this.y - 8, 6, 2);
      ctx.fillRect(this.x + 15, this.y - 10, 2, 6);
      if (this.castTicks > 0 && this.healTarget) {
        ctx.strokeStyle = '#8dffb0';
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(this.castTicks * 0.4);
        ctx.beginPath();
        ctx.moveTo(this.x + 16, this.y + 12);
        ctx.lineTo(this.healTarget.x + 16, this.healTarget.y + 12);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ==================== 4. IRON SHIELD GUARD ====================
  class EnemyGuard extends EnemyBase {
    constructor(x, y) {
      super(x, y, { prefix: 'sEGuard', displayName: 'Iron Guard', hp: 5, xpReward: 2 });
      this.blocking = true;
      this.blockCount = 0;
      this.guardOpenTimer = 0;
    }

    spr(suffix) {
      const candidate = this.prefix + suffix;
      if (window.SW_ASSETS?.sprites?.[candidate]) return candidate;
      return 'sESwordsman' + suffix;
    }

    isBlockingHit(sourceX, isBypassable) {
      if (isBypassable || this.prison || this.crush || !this.blocking || this.guardOpenTimer > 0) return false;
      const fromLeft = sourceX < this.x + 8;
      const blocked = (fromLeft && this.left === 1) || (!fromLeft && this.left === 0);
      if (blocked) {
        this.blockCount += 1;
        if (this.blockCount >= 2) {
          this.blockCount = 0;
          this.guardOpenTimer = 60; // 2s stagger opening after blocking 2 hits
        }
      }
      return blocked;
    }

    step(game) {
      if (this.stepStunned(game)) return;
      this.commonPreStep(game);
      if (this.guardOpenTimer > 0) this.guardOpenTimer -= 1;
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);
      this.blocking = !this.prison && !this.crush && this.attk === 0 && this.cooldown <= 0 && this.guardOpenTimer <= 0;

      if (this.hp > 0 && !grounded && this.vspeed !== 0 && !this.prison && !this.crush) {
        this.setSprite(this.left ? this.spr('JumpL') : this.spr('JumpR'));
      }

      if (this.hp > 0 && !this.prison && !this.crush && grounded) {
        const near = this.getTargetHero(game);
        const isHurt = this.sprite === this.spr('HurtR') || this.sprite === this.spr('HurtL');
        const isAtk = this.sprite === this.spr('AttkR') || this.sprite === this.spr('AttkL');

        if (!isAtk && !isHurt) {
          if (near) {
          const dist = bboxDistance(this, near);
          const blockedLOS = Col.collisionLineSolid(game, this.x + 16, this.y + 16, near.x + 16, near.y + 16);
          if (blockedLOS && this.aggroTimer > 0) {
            this.aggroTimer = Math.max(0, this.aggroTimer - 2);
          }
          const wantLeft = near.x < this.x ? 1 : 0;
          const detectRange = this.aggroTimer > 0 ? 320 : 130;

          if ((!blockedLOS || this.aggroTimer > 0) && dist < detectRange) {
            this.left = wantLeft;
            const directlyAboveOrBelow = Math.abs(near.y - this.y) > 24 && Math.abs(near.x - this.x) < 16;
            if (dist < 8 && this.cooldown <= 0) {
              this.blocking = false;
              this.attk = 0;
              this.setSprite(wantLeft ? this.spr('AttkL') : this.spr('AttkR'), true);
            } else if (dist >= 8 && !directlyAboveOrBelow) {
              const stepDx = wantLeft ? -1.1 : 1.1;
              if (this.walkChase(game, stepDx)) {
                this.setSprite(wantLeft ? this.spr('BlockRunL') : this.spr('BlockRunR'));
              } else {
                this.setSprite(wantLeft ? this.spr('BlockL') : this.spr('BlockR'));
              }
            } else {
              this.setSprite(wantLeft ? this.spr('BlockL') : this.spr('BlockR'));
            }
          } else {
            this.setSprite(this.left ? this.spr('BlockL') : this.spr('BlockR'));
          }
          } else {
            this.setSprite(this.left ? this.spr('BlockL') : this.spr('BlockR'));
          }
        }

        if (isAtk && this.imageIndex > 4 && this.attk === 0) {
          game.projectiles.push(new Ent.EnemyAttk(this.x, this.y, this.sprite === this.spr('AttkL'), this, 1, true));
          this.attk = 1;
          this.cooldown = 35;
        }
      }

      this.commonPostStep(game);
    }

    onAnimationEnd(frames) {
      if (this.sprite === this.spr('AttkR')) {
        this.attk = 0;
        this.setSprite(this.spr('BlockR'), true);
        return;
      }
      if (this.sprite === this.spr('AttkL')) {
        this.attk = 0;
        this.setSprite(this.spr('BlockL'), true);
        return;
      }
      super.onAnimationEnd(frames);
    }
  }

  // ==================== 5. PYRO MAGE ====================
  class EnemyPyromancer extends EnemyBase {
    constructor(x, y) {
      super(x, y, { prefix: 'sEPyro', displayName: 'Pyro Mage', hp: 3, xpReward: 2 });
      this.fired = false;
    }

    spr(suffix) {
      const candidate = this.prefix + suffix;
      if (window.SW_ASSETS?.sprites?.[candidate]) return candidate;
      return 'sESwordsman' + suffix;
    }

    step(game) {
      if (this.stepStunned(game)) return;
      this.commonPreStep(game);
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      if (this.hp > 0 && !grounded && this.vspeed !== 0 && !this.prison && !this.crush) {
        this.setSprite(this.left ? this.spr('JumpL') : this.spr('JumpR'));
      }

      if (this.hp > 0 && !this.prison && !this.crush && grounded) {
        const near = this.getTargetHero(game);
        const isHurt = this.sprite === this.spr('HurtR') || this.sprite === this.spr('HurtL');
        const isCast = this.sprite === this.spr('AttkR') || this.sprite === this.spr('AttkL');

        if (!isCast && !isHurt) {
          if (near) {
          const dist = bboxDistance(this, near);
          const blockedLOS = Col.collisionLineSolid(game, this.x + 16, this.y + 16, near.x + 16, near.y + 16);
          if (blockedLOS && this.aggroTimer > 0) {
            this.aggroTimer = Math.max(0, this.aggroTimer - 2);
          }
          const detectRange = this.aggroTimer > 0 ? 320 : 190;
          if (!blockedLOS && dist < detectRange) {
            const wantLeft = near.x < this.x ? 1 : 0;
            this.left = wantLeft;
            if (dist < 45) {
              const retreatDx = wantLeft ? 2.2 : -2.2;
          if (this.walkSafe(game, retreatDx)) {
                this.setSprite(wantLeft ? this.spr('RunR') : this.spr('RunL'));
              } else if (this.cooldown <= 0) {
                this.fired = false;
                this.setSprite(wantLeft ? this.spr('AttkL') : this.spr('AttkR'), true);
              }
            } else if (this.cooldown <= 0) {
              this.fired = false;
              this.setSprite(wantLeft ? this.spr('AttkL') : this.spr('AttkR'), true);
            } else {
              this.setSprite(wantLeft ? this.spr('L') : this.spr('R'));
            }
          } else if (this.aggroTimer > 0 && dist < 320 && dist > 60 && (Math.abs(near.x - this.x) >= 16 || Math.abs(near.y - this.y) <= 24)) {
            const wantLeft = near.x < this.x ? 1 : 0;
            this.left = wantLeft;
            const chaseDx = wantLeft ? -2.0 : 2.0;
          if (this.walkChase(game, chaseDx)) {
              this.setSprite(wantLeft ? this.spr('RunL') : this.spr('RunR'));
            } else {
              this.setSprite(wantLeft ? this.spr('L') : this.spr('R'));
            }
          } else {
            this.setSprite(this.left ? this.spr('L') : this.spr('R'));
          }
          } else {
            this.setSprite(this.left ? this.spr('L') : this.spr('R'));
          }
        }

        if (isCast && !this.fired && this.imageIndex > 3) {
          this.fired = true;
          const castLeft = this.sprite === this.spr('AttkL');
          const ox = this.x + (castLeft ? -5 : 5);
          const target = this.getTargetHero(game);
          if (target) {
            const tx = target.x + (target.key === 'ogre' ? 32 : 16);
            const ty = target.y + (target.key === 'ogre' ? 32 : 16);
            game.projectiles.push(new Ent.EnemyFirebolt(ox, this.y, castLeft, tx, ty));
          } else {
            game.projectiles.push(new Ent.EnemyFirebolt(ox, this.y, castLeft));
          }
          this.cooldown = 55;
        }
      }

      this.commonPostStep(game);
    }
  }

  // ==================== 6. STAGE 8 BOSS: OBSIDIAN OVERLORD ====================
  class EnemyOverlord extends EnemySwordsman {
    constructor(x, y) {
      super(x, y, {
        prefix: 'sEOverlord',
        displayName: 'Obsidian Overlord',
        hp: 24,
        xpReward: 12,
        runSpeed: 2.3,
        walkSpeed: 1.0,
        attkDmg: 3,
        attkKnockback: true
      });
      this.boltCooldown = 45;
      this.phase2 = false;
    }

    triggerDeath(game) {
      if (this.dead) return;
      super.triggerDeath(game);
      game.items.push(new Ent.LegendaryItem(this.x, this.y));
    }

    onHitByArrow(game, arrow) {
      if (this.hp <= 0) return;
      this.triggerAggro(game, game.getHero('archer'));
      const rallyBonus = (arrow.owner?.rallyTicks || 0) > 0 ? 1 : 0;
      const isHead = arrow.y < this.y + 32 * 0.35;
      const dmg = (isHead ? 3 : 1) + rallyBonus + (arrow.bonusDmg || 0);
      this.hp -= dmg;
      if (isHead) {
        game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 4, `CRIT! -${dmg}`, '#ffd24c', 36));
      }
      if (game.stats.archerBowLvl < 5) game.stats.archerBowXp += 1;
      window.SWAudio.play('sndArrowHit');
      if (arrow.isFire && this.hp > 0) this.burn = 1;
      if (!this.prison && this.hp > 0) this.setSprite(this.left ? this.spr('HurtL') : this.spr('HurtR'), true);
    }

    step(game) {
      if (this.stepStunned(game)) return;
      if (this.hp > 0 && this.hp <= 12 && !this.phase2) {
        this.phase2 = true;
        this.enraged = true;
        this.runSpeed = 2.9;
        this.imageSpeed = 0.42;
        game.shake(10, 6);
        game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 12, 'OVERLORD ENRAGED!', '#ff66ff', 50));
      }
      if (this.phase2 && this.hp > 0 && Math.random() < 0.35) {
        game.effects.push(new Ent.Particle(this.x + 16, this.y + 12, (Math.random() - 0.5) * 1.6, -1.4, '#c44dff', 12, 2, 0));
      }

      if (this.boltCooldown > 0) this.boltCooldown -= 1;

      // Ranged Obsidian Firebolt volley when hero is at mid/long range with clear LOS
      if (this.hp > 0 && !this.prison && !this.crush && this.boltCooldown <= 0) {
        const near = this.findNearestLivingHero(game);
        if (near) {
          const dist = bboxDistance(this, near);
          const blockedLOS = Col.collisionLineSolid(game, this.x + 16, this.y + 16, near.x + 16, near.y + 16);
          if (blockedLOS && this.aggroTimer > 0) {
            this.aggroTimer = Math.max(0, this.aggroTimer - 2);
          }
          if (!blockedLOS && dist >= 48 && dist < 240) {
            const castLeft = near.x < this.x;
            this.left = castLeft ? 1 : 0;
            const ox = this.x + (castLeft ? -6 : 6);
            const tx = near.x + (near.key === 'ogre' ? 32 : 16);
            const ty = near.y + (near.key === 'ogre' ? 32 : 16);
            game.projectiles.push(new Ent.EnemyFirebolt(ox, this.y - 4, castLeft, tx, ty));
            if (this.phase2) {
              game.projectiles.push(new Ent.EnemyFirebolt(ox, this.y + 8, castLeft, tx, ty));
            }
            this.boltCooldown = this.phase2 ? 60 : 85;
          }
        }
      }

      super.step(game);
    }
  }

  window.SWEnemy = {
    EnemySwordsman,
    EnemyBerserker,
    EnemyArcher,
    EnemyShadowArcher,
    EnemyHealer,
    EnemyGuard,
    EnemyPyromancer,
    EnemyOverlord
  };
})();
