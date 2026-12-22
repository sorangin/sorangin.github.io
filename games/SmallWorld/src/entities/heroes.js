// Small World Playable Heroes (Swordsman, Archer, Defender, Ogre, Wizard, Priest, Demolitioner)
(function () {
  const Col = window.SWCollision;
  const Ent = window.SWEntities;

  function getSpriteFrames(name) {
    return window.SW_ASSETS?.sprites?.[name]?.frames || 1;
  }

  class ArcherTarget {
    constructor(archer, game) {
      this.archer = archer;
      this.sprite = 'sTarget';
      this.imageIndex = 0;
      this.imageSpeed = 0.3;
      const rad = game ? (-game.shotdir * Math.PI) / 180 : 0;
      this.x = archer.x + Math.cos(rad) * 50;
      this.y = archer.y + Math.sin(rad) * 50;
      this.arms = new ArcherArms(archer, this);
      if (game) this.arms.step(game);
      this.destroyed = false;
    }
    step(game, input = game.input) {
      this.imageIndex = (this.imageIndex + this.imageSpeed) % getSpriteFrames(this.sprite);
      const hasWorldAim = input.hasMouse !== undefined
        ? input.hasMouse && input.mouseZDown && input.primarySource !== 'keyboard' && input.mouseWorld
        : game.mouseZDown && input.primarySource === 'mouse' && game.lastMouseWorld;
      if (hasWorldAim) {
        let wx, wy;
        if (input.hasMouse !== undefined && input.mouseWorld) {
          wx = input.mouseWorld.x;
          wy = input.mouseWorld.y;
        } else {
          wx = game.lastMouseWorld.x;
          wy = game.lastMouseWorld.y;
        }
        this.worldTarget = { x: wx, y: wy };
        const dx = wx - (this.archer.x + 16);
        const dy = wy - (this.archer.y + 16);
        game.shotdir = (-Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
        game.shotdirL = dx < 0 ? 1 : 0;
        this.archer.left = game.shotdirL;
        if (game.shotdirL === 1 && this.archer.sprite.endsWith('R')) {
          const fl = this.archer.sprite.slice(0, -1) + 'L';
          if (window.SW_ASSETS?.sprites?.[fl]) this.archer.setSprite(fl);
        } else if (game.shotdirL === 0 && this.archer.sprite.endsWith('L')) {
          const fl = this.archer.sprite.slice(0, -1) + 'R';
          if (window.SW_ASSETS?.sprites?.[fl]) this.archer.setSprite(fl);
        }
      } else {
        this.worldTarget = null;
        // Keep elevation while turning, and adjust it with the aim keys.
        this.elevation = Math.max(-70, Math.min(70, (this.elevation || 0) +
          (input.isDown('ArrowUp') ? 4 : 0) - (input.isDown('ArrowDown') ? 4 : 0)));
        game.shotdirL = this.archer.left ? 1 : 0;
        game.shotdir = ((this.archer.left ? 180 - this.elevation : this.elevation) + 360) % 360;
      }

      if (this.archer.left === 0 && game.shotdirL === 1) {
        game.shotdirL = 0;
        game.shotdir = (180 - game.shotdir + 360) % 360;
      }
      if (this.archer.left === 1 && game.shotdirL === 0) {
        game.shotdirL = 1;
        game.shotdir = (180 - game.shotdir + 360) % 360;
      }

      const rad = (-game.shotdir * Math.PI) / 180;
      this.x = this.archer.x + Math.cos(rad) * 50;
      this.y = this.archer.y + Math.sin(rad) * 50;
      this.arms.step(game);
    }
    draw(ctx, game) {
      this.arms.draw(ctx, game);
      game.drawSprite(this.sprite, Math.floor(this.imageIndex), this.x, this.y);
    }
  }

  class ArcherArms {
    constructor(archer, target) {
      this.archer = archer;
      this.target = target;
      this.x = archer.x + 16;
      this.y = archer.y + 16;
      this.sprite = 'sMArcherAimArmsR';
      this.imageAngle = 0;
    }
    step(game) {
      this.x = this.archer.x + 16;
      this.y = this.archer.y + 16;
      const dx = (this.target.x + 16) - this.x;
      const dy = (this.target.y + 16) - this.y;
      this.imageAngle = (-Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      this.sprite = game.shotdirL === 1 ? 'sMArcherAimArmsL' : 'sMArcherAimArmsR';
    }
    draw(ctx, game) {
      // Only draw separate rotating arms once bow draw frames (0..7) reach frame 8, OR when running/jumping aiming
      const s = this.archer.sprite;
      if ((s === 'sMArcherAimR' || s === 'sMArcherAimL' || s === 'sMArcherAimJumpR' || s === 'sMArcherAimJumpL') && Math.floor(this.archer.imageIndex) < 8) {
        return;
      }
      const a = game.renderAlpha ?? 1;
      const ax = this.archer.prevX !== undefined ? Math.round(this.archer.prevX + (this.archer.x - this.archer.prevX) * a) : this.archer.x;
      const ay = this.archer.prevY !== undefined ? Math.round(this.archer.prevY + (this.archer.y - this.archer.prevY) * a) : this.archer.y;
      game.drawSprite(this.sprite, 0, ax + 16, ay + 16, { angle: this.imageAngle });
    }
  }

  class HeroBase {
    constructor(opts) {
      this.key = opts.key;
      this.name = opts.name;
      this.slotIndex = opts.slotIndex;
      this.hpKey = opts.hpKey;
      this.hpMaxKey = opts.hpMaxKey;
      this.x = opts.x;
      this.y = opts.y;
      this.baseSprite = opts.baseSprite;
      this.sprite = opts.baseSprite;
      this.baseMask = opts.baseMask || 'sMask';
      this.mask = this.baseMask;
      this.imageIndex = 0;
      this.imageSpeed = 0.3;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0;
      this.hurt = 0;
      this.alarm0 = -1;
      this.dead = false;
      this.left = 0;
      this.climb = 0;
      this.dropThrough = 0;
      this.rallyTicks = 0;
      this.ownerId = null; // Player slot id owning this hero, or null when unclaimed
      this.destroyed = false;
    }

    // Resolve the input state controlling this hero (owner's input in multiplayer,
    // game.input for selected hero in single player, or NULL_INPUT when unclaimed).
    resolveControl(game) {
      if (this.dead) return { selected: false, input: game.nullInput || game.input };
      const ownerInput = game.getHeroInput
        ? game.getHeroInput(this)
        : (game.selected === this.slotIndex ? game.input : null);
      return {
        selected: !!ownerInput,
        input: ownerInput || game.nullInput || game.input
      };
    }

    setSprite(name, reset = false) {
      if (this.sprite !== name) {
        this.sprite = name;
        if (reset) this.imageIndex = 0;
        else this.imageIndex %= getSpriteFrames(name);
      }
    }

    takeDamage(game, dmg, sourceX, knockback = false) {
      if (this.dead || this.hurt > 0) return;
      if (this.key === 'wizard' && game.equipment?.blueRobes) dmg = Math.max(0, dmg - 1);
      game.stats[this.hpKey] = Math.max(0, game.stats[this.hpKey] - dmg);
      this.hurt = 1;
      this.alarm0 = 30;
      game.effects.push(new Ent.AttackedOutline(this.key));
      if (knockback) {
        this.vspeed = -2;
        this.hspeed = this.x < sourceX ? -2 : 2;
      }
    }

    commonParentStep(game) {
      if (this.dropThrough > 0) this.dropThrough -= 1;
      if (this.hurt === 1 && this.alarm0 < 0) this.alarm0 = 30;
      if (this.alarm0 > 0) {
        this.alarm0 -= 1;
        if (this.alarm0 === 0) {
          this.alarm0 = -1;
          this.hurt = 0;
        }
      }
      const hp = game.stats[this.hpKey];
      if (hp <= 0 && !this.dead) {
        if (game.stats[this.key + 'Energy'] !== undefined) {
          game.stats[this.key + 'Energy'] = 0;
        }
        this.onDie(game);
      } else if (hp > 0 && this.dead) {
        this.onRevive(game);
      }
      if (this.dead) {
        this.sprite = 'sMDeadR';
        this.imageIndex = 0;
      }
    }

    handleOneWayDrop(game, selected, input = game.input) {
      if (!selected || this.dead || this.climb === 1) return;
      if (input.isDown('ArrowDown') && input.isPressed('ArrowUp') && game.platforms && game.platforms.length) {
        const standing = !Col.placeFree(game, this, this.x, this.y + 1);
        if (standing) {
          this.dropThrough = 10;
          const stillStanding = !Col.placeFree(game, this, this.x, this.y + 1);
          if (!stillStanding) {
            this.y += 2;
            return;
          }
          this.dropThrough = 0;
        }
      }
    }

    // Universal ladder climbing helper (used by all heroes so ladders always work smoothly!)
    handleGenericLadder(game, selected, idleR, idleL, input = game.input) {
      if (this.dead) { this.climb = 0; return false; }
      const ladderHit = Col.placeMeetingList(this, this.x, this.y, game.ladders);
      if (!ladderHit) {
        if (this.climb === 1) {
          this.climb = 0;
          if (!this.sprite.includes('Attk') && !this.sprite.includes('Jump')) {
            this.setSprite(this.left ? idleL : idleR);
          }
        }
        return false;
      }

      const attacking = this.attk > 0 || this.sprite.includes('Attk') || this.sprite.includes('Thrust') || input.isDown('KeyZ');
      if (selected && !attacking && (input.isDown('ArrowUp') || (input.isDown('ArrowDown') && Col.placeFree(game, this, this.x, this.y + 3)))) {
        if (this.climb === 0) {
          this.climb = 1;
          this.vspeed = 0;
          this.hspeed = 0;
          this.gravity = 0;
        }
      }

      if (this.climb !== 1) return false;

      // Gently center on ladder column
      const targetX = ladderHit.x - (this.key === 'ogre' ? 16 : 0);
      if (Math.abs(targetX - this.x) > 0.5 && Col.placeFree(game, this, this.x + Math.sign(targetX - this.x), this.y)) {
        this.x += Math.sign(targetX - this.x) * Math.min(2, Math.abs(targetX - this.x));
      }

      this.vspeed = 0;
      this.gravity = 0;
      if (selected) {
        if (input.isDown('ArrowUp')) {
          if (Col.placeFree(game, this, this.x, this.y - 3)) this.y -= 3;
        } else if (input.isDown('ArrowDown')) {
          if (Col.placeFree(game, this, this.x, this.y + 3)) this.y += 3;
          else {
            this.climb = 0;
            this.setSprite(this.left ? idleL : idleR);
            return false;
          }
        }
        if (input.isDown('ArrowLeft')) {
          this.left = 1;
          if (Col.placeFree(game, this, this.x - 3, this.y)) {
            this.x -= 3;
            if (!Col.placeMeetingList(this, this.x, this.y, game.ladders)) {
              this.climb = 0;
              this.setSprite(idleL);
              return false;
            }
          }
        } else if (input.isDown('ArrowRight')) {
          this.left = 0;
          if (Col.placeFree(game, this, this.x + 3, this.y)) {
            this.x += 3;
            if (!Col.placeMeetingList(this, this.x, this.y, game.ladders)) {
              this.climb = 0;
              this.setSprite(idleR);
              return false;
            }
          }
        }
      }
      return true;
    }

    onDie() {
      this.dead = true;
      this.hspeed = 0;
      this.mask = this.baseMask;
      this.sprite = 'sMDeadR';
      this.imageIndex = 0;
    }

    onRevive() {
      this.dead = false;
      this.hurt = 0;
      this.alarm0 = -1;
      this.mask = this.baseMask;
      this.sprite = this.baseSprite;
      this.imageIndex = 0;
    }

    clampRoomBounds(game) {
      const sprW = window.SW_ASSETS?.sprites?.[this.baseMask]?.w || 32;
      const sprH = window.SW_ASSETS?.sprites?.[this.baseMask]?.h || 32;
      if (this.x < 0) { this.x = 0; this.hspeed = 0; }
      if (this.x > game.room.w - sprW) { this.x = game.room.w - sprW; this.hspeed = 0; }
      if (this.y > game.room.h - sprH) { this.y = game.room.h - sprH; this.vspeed = 0; }
      // In Local 2P, once camera hits max zoom-out, block claimed heroes from walking further past the viewport edge
      // (without teleporting far-away newly-claimed heroes into walls!).
      if (game.isLocal2P && game.isLocal2P() && this.ownerId && !this.dead && game.cameraZoom) {
        const viewW = game.logicalW / game.cameraZoom;
        if (game.cameraZoom <= (game.minCameraZoom || 0.55) + 0.02) {
          const leftEdge = game.viewX;
          const rightEdge = game.viewX + viewW - sprW;
          if (this.x < leftEdge && this.x > leftEdge - 14) {
            if (Col.placeFree(game, this, leftEdge, this.y)) this.x = leftEdge;
            if (this.hspeed < 0) this.hspeed = 0;
          } else if (this.x > rightEdge && this.x < rightEdge + 14) {
            if (Col.placeFree(game, this, rightEdge, this.y)) this.x = rightEdge;
            if (this.hspeed > 0) this.hspeed = 0;
          }
        }
      }
    }

    draw(ctx, game) {
      // Colored owner ring under claimed characters in multiplayer modes
      if (game.mp && game.mp.isMultiplayer() && this.ownerId && !this.dead) {
        const owner = game.mp.getPlayer(this.ownerId);
        if (owner) {
          ctx.save();
          const cx = this.x + (this.key === 'ogre' ? 32 : 16);
          const cy = this.y + (this.key === 'ogre' ? 59 : 30);
          ctx.strokeStyle = owner.color;
          ctx.fillStyle = owner.color;
          ctx.globalAlpha = 0.25;
          ctx.beginPath();
          ctx.ellipse(cx, cy, this.key === 'ogre' ? 19 : 11, 4.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.92;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(cx, cy, this.key === 'ogre' ? 19 : 11, 4.2, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      if (this.rallyTicks > 0 && !this.dead) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 215, 0, 0.55)';
        ctx.lineWidth = 1.5;
        const cx = this.x + (this.key === 'ogre' ? 32 : 16);
        const cy = this.y + (this.key === 'ogre' ? 58 : 29);
        ctx.beginPath();
        ctx.ellipse(cx, cy, this.key === 'ogre' ? 18 : 10, 4, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const alpha = this.hurt === 1 && !this.dead && Math.floor(this.alarm0 / 3) % 2 === 0 ? 0.55 : 1;
      game.drawSprite(this.sprite, Math.floor(this.imageIndex), this.x, this.y, { alpha });
    }
  }

  // ==================== 1. SWORDSMAN ====================
  class Swordsman extends HeroBase {
    constructor(x, y) {
      super({
        key: 'swordsman', name: 'Swordsman', slotIndex: 0,
        hpKey: 'swordsmanHp', hpMaxKey: 'swordsmanHpMax',
        x, y, baseSprite: 'sMSwordsmanR', baseMask: 'sMask'
      });
      this.combo = 0;
      this.spd = 3;
      this.attk = 0;
      this.move = 0;
      this.downAttkObj = null;
    }

    onDie() {
      super.onDie();
      this.attk = 0;
      this.combo = 0;
      this.move = 0;
      if (this.downAttkObj) {
        this.downAttkObj.destroyed = true;
        this.downAttkObj = null;
      }
    }

    onLand(game) {
      if (this.downAttkObj) {
        if (game) {
          for (const bg of game.breakGrounds) {
            if (!bg.destroyed && Col.entitiesCollideAt(this.downAttkObj, this.x, this.y + 12, bg, bg.x, bg.y)) {
              bg.shatter(game);
            }
          }
        }
        this.downAttkObj.destroyed = true;
        this.downAttkObj = null;
      }
      if (this.dead) return;
      if (this.sprite === 'sMSwordsmanJumpR' || this.sprite === 'sMSwordsmanAttkDownR') {
        this.setSprite('sMSwordsmanR');
        this.attk = 0;
        this.imageSpeed = 0.3;
      } else if (this.sprite === 'sMSwordsmanJumpL' || this.sprite === 'sMSwordsmanAttkDownL') {
        this.setSprite('sMSwordsmanL');
        this.attk = 0;
        this.imageSpeed = 0.3;
      }
    }

    step(game) {
      this.commonParentStep(game);
      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      if (this.handleGenericLadder(game, selected, 'sMSwordsmanR', 'sMSwordsmanL', input)) {
        this.attk = 0;
        this.combo = 0;
        this.move = 0;
        this.imageSpeed = 0.3;
        this.clampRoomBounds(game);
        return;
      }
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      if (selected) {
        // BeginStep jump / airborne transition
        if (!grounded && (this.vspeed < 0 || this.vspeed > 0)) {
          if (this.sprite === 'sMSwordsmanR' || this.sprite === 'sMSwordsmanRunR' || this.sprite === 'sMSwordsmanDashR' || this.sprite === 'sMSwordsmanDashRunR') this.setSprite('sMSwordsmanJumpR');
          if (this.sprite === 'sMSwordsmanL' || this.sprite === 'sMSwordsmanRunL' || this.sprite === 'sMSwordsmanDashL' || this.sprite === 'sMSwordsmanDashRunL') this.setSprite('sMSwordsmanJumpL');
        }

        if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown')) {
          if (grounded && this.vspeed === 0) {
            this.vspeed -= 5; // -2 BeginStep + -3 Step combined
          }
        }
        if (this.vspeed < -1 && !input.isDown('ArrowUp')) {
          this.vspeed = -0.5;
        }

        // Left / Right movement sprites (including responsive mid-strike turning & Dash stance)
        if (input.isDown('ArrowLeft')) {
          if (this.sprite === 'sMSwordsmanDashR' || this.sprite === 'sMSwordsmanDashL') this.setSprite('sMSwordsmanDashRunL');
          else if (this.sprite === 'sMSwordsmanDashRunR') this.setSprite('sMSwordsmanDashRunL');
          else if (this.sprite === 'sMSwordsmanL' || this.sprite === 'sMSwordsmanR' || this.sprite === 'sMSwordsmanRunR' || this.sprite === 'sMSwordsmanRollR') {
            this.setSprite('sMSwordsmanRunL');
          }
          if (this.sprite === 'sMSwordsmanJumpR') this.setSprite('sMSwordsmanJumpL');
          if (this.sprite === 'sMSwordsmanAttk1R') this.setSprite('sMSwordsmanAttk1L');
          else if (this.sprite === 'sMSwordsmanAttk2R') this.setSprite('sMSwordsmanAttk2L');
          else if (this.sprite === 'sMSwordsmanAttk3R') this.setSprite('sMSwordsmanAttk3L');
          else if (this.sprite === 'sMSwordsmanAttkDownR') this.setSprite('sMSwordsmanAttkDownL');
          if (this.sprite === 'sMSwordsmanDuckL' || this.sprite === 'sMSwordsmanDuckR' || this.sprite === 'sMSwordsmanDuckingL' || this.sprite === 'sMSwordsmanDuckingR') {
            this.setSprite('sMSwordsmanRollL', true);
          }
        } else {
          if (this.sprite === 'sMSwordsmanRunL') this.setSprite('sMSwordsmanL');
          if (this.sprite === 'sMSwordsmanDashRunL') this.setSprite('sMSwordsmanDashL');
        }

        if (input.isDown('ArrowRight')) {
          if (this.sprite === 'sMSwordsmanDashL' || this.sprite === 'sMSwordsmanDashR') this.setSprite('sMSwordsmanDashRunR');
          else if (this.sprite === 'sMSwordsmanDashRunL') this.setSprite('sMSwordsmanDashRunR');
          else if (this.sprite === 'sMSwordsmanR' || this.sprite === 'sMSwordsmanL' || this.sprite === 'sMSwordsmanRunL' || this.sprite === 'sMSwordsmanRollL') {
            this.setSprite('sMSwordsmanRunR');
          }
          if (this.sprite === 'sMSwordsmanJumpL') this.setSprite('sMSwordsmanJumpR');
          if (this.sprite === 'sMSwordsmanAttk1L') this.setSprite('sMSwordsmanAttk1R');
          else if (this.sprite === 'sMSwordsmanAttk2L') this.setSprite('sMSwordsmanAttk2R');
          else if (this.sprite === 'sMSwordsmanAttk3L') this.setSprite('sMSwordsmanAttk3R');
          else if (this.sprite === 'sMSwordsmanAttkDownL') this.setSprite('sMSwordsmanAttkDownR');
          if (this.sprite === 'sMSwordsmanDuckR' || this.sprite === 'sMSwordsmanDuckL' || this.sprite === 'sMSwordsmanRollL' || this.sprite === 'sMSwordsmanDuckingR' || this.sprite === 'sMSwordsmanDuckingL') {
            this.setSprite('sMSwordsmanRollR', true);
          }
        } else {
          if (this.sprite === 'sMSwordsmanRunR') this.setSprite('sMSwordsmanR');
          if (this.sprite === 'sMSwordsmanDashRunR') this.setSprite('sMSwordsmanDashR');
        }

        // Duck (can cancel ground attacks into duck anytime)
        if (input.isDown('ArrowDown') && grounded) {
          if (
            this.sprite === 'sMSwordsmanR' || this.sprite === 'sMSwordsmanRunR' ||
            this.sprite === 'sMSwordsmanAttk1R' || this.sprite === 'sMSwordsmanAttk2R' ||
            this.sprite === 'sMSwordsmanAttk3R' || this.sprite === 'sMSwordsmanThrustR' ||
            this.sprite === 'sMSwordsmanUnDuckingR'
          ) {
            this.attk = 0; this.combo = 0; this.move = 0; this.imageSpeed = 0.3;
            this.setSprite('sMSwordsmanDuckingR', true);
            this.mask = 'sMaskDuck';
          }
          if (
            this.sprite === 'sMSwordsmanL' || this.sprite === 'sMSwordsmanRunL' ||
            this.sprite === 'sMSwordsmanAttk1L' || this.sprite === 'sMSwordsmanAttk2L' ||
            this.sprite === 'sMSwordsmanAttk3L' || this.sprite === 'sMSwordsmanThrustL' ||
            this.sprite === 'sMSwordsmanUnDuckingL'
          ) {
            this.attk = 0; this.combo = 0; this.move = 0; this.imageSpeed = 0.3;
            this.setSprite('sMSwordsmanDuckingL', true);
            this.mask = 'sMaskDuck';
          }
        }
        if (!input.isDown('ArrowDown')) {
          if (this.sprite === 'sMSwordsmanDuckR' || this.sprite === 'sMSwordsmanDuckingR') {
            this.setSprite('sMSwordsmanUnDuckingR', true);
            this.mask = 'sMask';
          }
          if (this.sprite === 'sMSwordsmanDuckL' || this.sprite === 'sMSwordsmanDuckingL') {
            this.setSprite('sMSwordsmanUnDuckingL', true);
            this.mask = 'sMask';
          }
        }

        // Downward Plunge Attack (Down + Z in midair) - FIXED left sprite & else branch!
        if (input.isDown('ArrowDown') && input.isDown('KeyZ')) {
          if (this.sprite === 'sMSwordsmanJumpR') this.setSprite('sMSwordsmanAttkDownR', true);
          if (this.sprite === 'sMSwordsmanJumpL') this.setSprite('sMSwordsmanAttkDownL', true);
          if (this.sprite === 'sMSwordsmanAttk3R' && !grounded) {
            this.attk = 0; this.combo = 0; this.setSprite('sMSwordsmanAttkDownR', true);
          }
          if (this.sprite === 'sMSwordsmanAttk3L' && !grounded) {
            this.attk = 0; this.combo = 0; this.setSprite('sMSwordsmanAttkDownL', true);
          }
        }
        if (!input.isDown('ArrowDown')) {
          if (this.sprite === 'sMSwordsmanAttkDownR') {
            if (this.downAttkObj) { this.downAttkObj.destroyed = true; this.downAttkObj = null; }
            this.attk = 0;
            this.setSprite(grounded ? 'sMSwordsmanR' : 'sMSwordsmanJumpR');
          }
          if (this.sprite === 'sMSwordsmanAttkDownL') {
            if (this.downAttkObj) { this.downAttkObj.destroyed = true; this.downAttkObj = null; }
            this.attk = 0;
            this.setSprite(grounded ? 'sMSwordsmanL' : 'sMSwordsmanJumpL');
          }
        }

        // Dash / Sprint with Stamina bar (Test2 sMSMDash / sMSMDashRun)
        const canDash = game.stats.swordsmanEnergy > 0 || game.cheatAbilities;
        if (input.isDown('KeyX') && canDash) {
          if (this.sprite === 'sMSwordsmanR') this.setSprite('sMSwordsmanDashR');
          else if (this.sprite === 'sMSwordsmanL') this.setSprite('sMSwordsmanDashL');
          else if (this.sprite === 'sMSwordsmanRunR') this.setSprite('sMSwordsmanDashRunR');
          else if (this.sprite === 'sMSwordsmanRunL') this.setSprite('sMSwordsmanDashRunL');
          this.spd = 5.2;
          if (!game.cheatAbilities && (input.isDown('ArrowLeft') || input.isDown('ArrowRight'))) {
            game.stats.swordsmanEnergy = Math.max(0, game.stats.swordsmanEnergy - 1);
            game.stats.swordsmanEnergyDelay = 30;
          }
        } else {
          this.spd = 3;
          if (this.sprite === 'sMSwordsmanDashR') this.setSprite('sMSwordsmanR');
          else if (this.sprite === 'sMSwordsmanDashL') this.setSprite('sMSwordsmanL');
          else if (this.sprite === 'sMSwordsmanDashRunR') this.setSprite('sMSwordsmanRunR');
          else if (this.sprite === 'sMSwordsmanDashRunL') this.setSprite('sMSwordsmanRunL');
        }

        // Slope / Air / Responsive mid-strike movement
        if (this.sprite === 'sMSwordsmanRunR' || this.sprite === 'sMSwordsmanRollR' || this.sprite === 'sMSwordsmanDashRunR') {
          Col.walkWithSlopes(game, this, this.spd);
        } else if (this.sprite === 'sMSwordsmanRunL' || this.sprite === 'sMSwordsmanRollL' || this.sprite === 'sMSwordsmanDashRunL') {
          Col.walkWithSlopes(game, this, -this.spd);
        } else if (this.sprite === 'sMSwordsmanThrustR' && this.imageIndex < 3) {
          Col.walkWithSlopes(game, this, 6);
        } else if (this.sprite === 'sMSwordsmanThrustL' && this.imageIndex < 3) {
          Col.walkWithSlopes(game, this, -6);
        } else if (grounded && (
          this.sprite === 'sMSwordsmanAttk1R' || this.sprite === 'sMSwordsmanAttk1L' ||
          this.sprite === 'sMSwordsmanAttk2R' || this.sprite === 'sMSwordsmanAttk2L' ||
          this.sprite === 'sMSwordsmanAttk3R' || this.sprite === 'sMSwordsmanAttk3L'
        )) {
          const swingMove = Math.max(2, this.spd * 0.75);
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, swingMove);
          else if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -swingMove);
        }

        if (this.imageIndex >= 1 && this.move === 0 && !grounded) {
          if (input.isDown('ArrowRight') && (this.sprite === 'sMSwordsmanAttk1R' || this.sprite === 'sMSwordsmanAttk2R' || this.sprite === 'sMSwordsmanAttk3R')) {
            if (Col.placeFree(game, this, this.x + 6, this.y)) this.x += 6;
            this.move = 1;
          }
          if (input.isDown('ArrowLeft') && (this.sprite === 'sMSwordsmanAttk1L' || this.sprite === 'sMSwordsmanAttk2L' || this.sprite === 'sMSwordsmanAttk3L')) {
            if (Col.placeFree(game, this, this.x - 6, this.y)) this.x -= 6;
            this.move = 1;
          }
        }

        if (!grounded) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, this.spd);
          if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -this.spd);
        }

        // Attacks & 3-hit Combo (FIXED GML precedence bug!)
        if (input.isPressed('KeyZ')) {
          const swingSpd = game.stats.swordsmanImgSpd;
          if (this.combo === 0) {
            if (!input.isDown('KeyX')) {
              if (this.sprite === 'sMSwordsmanR' || this.sprite === 'sMSwordsmanRunR' || this.sprite === 'sMSwordsmanRollR') {
                this.setSprite('sMSwordsmanAttk1R', true);
                window.SWAudio.play('sndSwordSwing');
                this.imageSpeed = swingSpd;
              } else if (this.sprite === 'sMSwordsmanL' || this.sprite === 'sMSwordsmanRunL' || this.sprite === 'sMSwordsmanRollL') {
                this.setSprite('sMSwordsmanAttk1L', true);
                window.SWAudio.play('sndSwordSwing');
                this.imageSpeed = swingSpd;
              }
            }
            if ((this.sprite === 'sMSwordsmanAttk1R' || this.sprite === 'sMSwordsmanAttk1L') && game.stats.swordsmanCombo > 0) {
              this.combo = 1;
            } else if (this.sprite === 'sMSwordsmanJumpR') {
              this.setSprite('sMSwordsmanAttk3R', true);
              window.SWAudio.play('sndSwordSwing');
              this.imageSpeed = swingSpd;
            } else if (this.sprite === 'sMSwordsmanJumpL') {
              this.setSprite('sMSwordsmanAttk3L', true);
              window.SWAudio.play('sndSwordSwing');
              this.imageSpeed = swingSpd;
            } else if (input.isDown('KeyX')) {
              if (this.sprite === 'sMSwordsmanR' || this.sprite === 'sMSwordsmanRunR' || this.sprite === 'sMSwordsmanDashR' || this.sprite === 'sMSwordsmanDashRunR') {
                this.setSprite('sMSwordsmanThrustR', true);
                window.SWAudio.play('sndSwordSwing');
                this.imageSpeed = swingSpd;
              } else if (this.sprite === 'sMSwordsmanL' || this.sprite === 'sMSwordsmanRunL' || this.sprite === 'sMSwordsmanDashL' || this.sprite === 'sMSwordsmanDashRunL') {
                this.setSprite('sMSwordsmanThrustL', true);
                window.SWAudio.play('sndSwordSwing');
                this.imageSpeed = swingSpd;
              }
            }
          } else if (this.combo === 1) {
            if ((this.sprite === 'sMSwordsmanAttk2R' || this.sprite === 'sMSwordsmanAttk2L') && game.stats.swordsmanCombo > 1) {
              this.combo = 2;
            }
          }
        }
      } else if (!this.dead) {
        // When unselected, settle running sprite cleanly to idle
        if (this.sprite === 'sMSwordsmanRunR') this.setSprite('sMSwordsmanR');
        if (this.sprite === 'sMSwordsmanRunL') this.setSprite('sMSwordsmanL');
      }

      // Attack Hitbox Spawns (run even if switched mid-swing)
      if (!this.dead) {
        if (this.imageIndex > 1 && this.attk === 0) {
          if (this.sprite === 'sMSwordsmanAttk1R') {
            game.projectiles.push(new Ent.SwordsmanAttk(this.x + 5, this.y, 0, this));
            if (game.cheatAbilities) game.projectiles.push(new Ent.SwordsmanFire(this.x + 5, this.y, 1));
            this.attk = 1;
          } else if (this.sprite === 'sMSwordsmanAttk1L') {
            game.projectiles.push(new Ent.SwordsmanAttk(this.x - 20, this.y, 0, this));
            if (game.cheatAbilities) game.projectiles.push(new Ent.SwordsmanFire(this.x - 20, this.y, -1));
            this.attk = 1;
          }
        }
        if (this.imageIndex > 3 && this.attk === 0) {
          if (this.sprite === 'sMSwordsmanAttk2R') {
            game.projectiles.push(new Ent.SwordsmanAttk(this.x + 5, this.y, 1, this));
            if (game.cheatAbilities) game.projectiles.push(new Ent.SwordsmanFire(this.x + 5, this.y, 1));
            this.attk = 1;
          } else if (this.sprite === 'sMSwordsmanAttk2L') {
            game.projectiles.push(new Ent.SwordsmanAttk(this.x - 20, this.y, 1, this));
            if (game.cheatAbilities) game.projectiles.push(new Ent.SwordsmanFire(this.x - 20, this.y, -1));
            this.attk = 1;
          }
        }
        if (this.imageIndex > 1 && this.attk === 0) {
          if (this.sprite === 'sMSwordsmanAttk3R') {
            game.projectiles.push(new Ent.SwordsmanAttk(this.x + 5, this.y, 2, this));
            if (game.cheatAbilities) game.projectiles.push(new Ent.SwordsmanFire(this.x + 5, this.y, 1));
            this.attk = 1;
          } else if (this.sprite === 'sMSwordsmanAttk3L') {
            game.projectiles.push(new Ent.SwordsmanAttk(this.x - 20, this.y, 2, this));
            if (game.cheatAbilities) game.projectiles.push(new Ent.SwordsmanFire(this.x - 20, this.y, -1));
            this.attk = 1;
          } else if (this.sprite === 'sMSwordsmanThrustR') {
            const a = new Ent.SwordsmanAttk(this.x, this.y, 3, this);
            a.hspeed = 6;
            game.projectiles.push(a);
            if (game.cheatAbilities) game.projectiles.push(new Ent.SwordsmanFire(this.x + 5, this.y, 1));
            this.attk = 1;
          } else if (this.sprite === 'sMSwordsmanThrustL') {
            const a = new Ent.SwordsmanAttk(this.x - 10, this.y, 3, this);
            a.hspeed = -6;
            game.projectiles.push(a);
            if (game.cheatAbilities) game.projectiles.push(new Ent.SwordsmanFire(this.x - 20, this.y, -1));
            this.attk = 1;
          }
        }
        if (this.attk === 0 && (this.sprite === 'sMSwordsmanAttkDownR' || this.sprite === 'sMSwordsmanAttkDownL')) {
          const a = new Ent.SwordsmanAttk(this.x, this.y + 10, 4, this);
          this.downAttkObj = a;
          game.projectiles.push(a);
          this.attk = 1;
        }
      }

      // Track facing direction
      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      // Physics
      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);
      this.clampRoomBounds(game);

      // Advance animation
      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        this.onAnimationEnd(game, frames, input);
      }
    }

    onAnimationEnd(game, frames, input = game.input) {
      const isAtk =
        this.sprite === 'sMSwordsmanAttk1R' || this.sprite === 'sMSwordsmanAttk2R' || this.sprite === 'sMSwordsmanAttk3R' || this.sprite === 'sMSwordsmanThrustR' ||
        this.sprite === 'sMSwordsmanAttk1L' || this.sprite === 'sMSwordsmanAttk2L' || this.sprite === 'sMSwordsmanAttk3L' || this.sprite === 'sMSwordsmanThrustL';
      if (isAtk) {
        this.attk = 0;
        this.move = 0;
        this.hspeed = 0;
        this.imageIndex = 0;
      }

      if (this.sprite === 'sMSwordsmanUnDuckingR' || this.sprite === 'sMSwordsmanRollR') {
        this.setSprite('sMSwordsmanR', true); this.imageSpeed = 0.3; return;
      }
      if (this.sprite === 'sMSwordsmanUnDuckingL' || this.sprite === 'sMSwordsmanRollL') {
        this.setSprite('sMSwordsmanL', true); this.imageSpeed = 0.3; return;
      }
      const swingSpd = game.stats.swordsmanImgSpd;
      if (this.combo === 0) {
        if (this.sprite === 'sMSwordsmanAttk1R' || this.sprite === 'sMSwordsmanThrustR') {
          this.setSprite('sMSwordsmanR', true); this.imageSpeed = 0.3; return;
        }
        if (this.sprite === 'sMSwordsmanAttk1L' || this.sprite === 'sMSwordsmanThrustL') {
          this.setSprite('sMSwordsmanL', true); this.imageSpeed = 0.3; return;
        }
      }
      if (this.combo === 1) {
        if (this.sprite === 'sMSwordsmanAttk1R') {
          this.setSprite(input.isDown('ArrowLeft') ? 'sMSwordsmanAttk2L' : 'sMSwordsmanAttk2R', true);
          window.SWAudio.play('sndSwordSwing'); this.imageSpeed = swingSpd; return;
        }
        if (this.sprite === 'sMSwordsmanAttk1L') {
          this.setSprite(input.isDown('ArrowRight') ? 'sMSwordsmanAttk2R' : 'sMSwordsmanAttk2L', true);
          window.SWAudio.play('sndSwordSwing'); this.imageSpeed = swingSpd; return;
        }
        if (this.sprite === 'sMSwordsmanAttk2R') { this.setSprite('sMSwordsmanR', true); this.combo = 0; this.imageSpeed = 0.3; return; }
        if (this.sprite === 'sMSwordsmanAttk2L') { this.setSprite('sMSwordsmanL', true); this.combo = 0; this.imageSpeed = 0.3; return; }
      }
      if (this.combo === 2) {
        if (this.sprite === 'sMSwordsmanAttk2R') {
          this.setSprite(input.isDown('ArrowLeft') ? 'sMSwordsmanAttk3L' : 'sMSwordsmanAttk3R', true);
          window.SWAudio.play('sndSwordSwing'); this.imageSpeed = swingSpd; return;
        }
        if (this.sprite === 'sMSwordsmanAttk2L') {
          this.setSprite(input.isDown('ArrowRight') ? 'sMSwordsmanAttk3R' : 'sMSwordsmanAttk3L', true);
          window.SWAudio.play('sndSwordSwing'); this.imageSpeed = swingSpd; return;
        }
      }
      if (this.sprite === 'sMSwordsmanAttk3R') { this.setSprite('sMSwordsmanR', true); this.combo = 0; this.imageSpeed = 0.3; return; }
      if (this.sprite === 'sMSwordsmanAttk3L') { this.setSprite('sMSwordsmanL', true); this.combo = 0; this.imageSpeed = 0.3; return; }
      if (this.sprite === 'sMSwordsmanDuckingR') { this.setSprite('sMSwordsmanDuckR', true); return; }
      if (this.sprite === 'sMSwordsmanDuckingL') { this.setSprite('sMSwordsmanDuckL', true); return; }
      this.imageIndex %= frames;
    }
  }

  // ==================== 2. ARCHER ====================
  class Archer extends HeroBase {
    constructor(x, y) {
      super({
        key: 'archer', name: 'Archer', slotIndex: 1,
        hpKey: 'archerHp', hpMaxKey: 'archerHpMax',
        x, y, baseSprite: 'sMArcherR', baseMask: 'sMask'
      });
      this.aim = 0;
      this.climb = 0;
      this.target = null;
    }

    onDie(game) {
      super.onDie();
      this.aim = 0;
      this.climb = 0;
      if (this.target) {
        this.target.destroyed = true;
        this.target = null;
        game.archerTarget = null;
      }
    }

    onLand() {
      if (this.dead) return;
      if (this.sprite === 'sMArcherJumpR') this.setSprite('sMArcherR');
      else if (this.sprite === 'sMArcherJumpL') this.setSprite('sMArcherL');
      else if (this.sprite === 'sMArcherAimJumpR') { this.setSprite('sMArcherAimR'); this.imageIndex = 8; }
      else if (this.sprite === 'sMArcherAimJumpL') { this.setSprite('sMArcherAimL'); this.imageIndex = 8; }
    }

    step(game) {
      this.commonParentStep(game);
      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);
      const ladderHit = Col.placeMeetingList(this, this.x, this.y, game.ladders);
      const onLadder = !!ladderHit;

      if (!onLadder) {
        if (this.climb === 1) {
          this.climb = 0;
          if (this.sprite === 'sMArcherClimbU' || this.sprite === 'sMArcherClimbD' || this.sprite === 'sMArcherClimb') {
            this.setSprite(this.left ? 'sMArcherL' : 'sMArcherR');
          }
        }
      } else if (selected && this.aim === 0 && !input.isDown('KeyZ')) {
        if (input.isDown('ArrowUp') || (input.isDown('ArrowDown') && Col.placeFree(game, this, this.x, this.y + 3))) {
          this.climb = 1;
          this.vspeed = 0;
          this.hspeed = 0;
          this.gravity = 0;
          // Gently center on ladder column so Archer doesn't snag on adjacent block corners
          if (Math.abs(ladderHit.x - this.x) > 0.5 && Col.placeFree(game, this, this.x + Math.sign(ladderHit.x - this.x), this.y)) {
            this.x += Math.sign(ladderHit.x - this.x) * Math.min(2, Math.abs(ladderHit.x - this.x));
          }
        }
      }

      if (selected) {
        // Cycle Arrow Type: Normal -> Fire -> Poison
        if (input.isPressed('KeyX')) {
          const available = [0, ...(game.equipment?.fireArrows ? [1] : []), ...(game.equipment?.poisonArrows ? [2] : []), ...(game.equipment?.steelArrows ? [3] : [])];
          game.arrowType = available[(available.indexOf(game.arrowType) + 1) % available.length];
          game.canOfOil = game.arrowType === 1;
          game.poisonDip = game.arrowType === 2;
          const label = game.arrowType === 1 ? 'Fire Arrows ON' : (game.arrowType === 2 ? 'Poison Arrows ON' : (game.arrowType === 3 ? 'Steel Arrows ON' : 'Normal Arrows'));
          const col = game.arrowType === 1 ? '#ff7722' : (game.arrowType === 2 ? '#55ee66' : '#cccccc');
          game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 6, label, col, 32));
        }

        if (this.climb === 1) {
          this.vspeed = 0;
          this.gravity = 0;
          if (input.isDown('ArrowUp')) {
            this.setSprite('sMArcherClimbU');
            if (Col.placeFree(game, this, this.x, this.y - 3)) this.y -= 3;
          } else if (input.isDown('ArrowDown')) {
            this.setSprite('sMArcherClimbD');
            if (Col.placeFree(game, this, this.x, this.y + 3)) this.y += 3;
            else {
              // Hit floor at bottom of ladder -> dismount
              this.climb = 0;
              this.setSprite(this.left ? 'sMArcherL' : 'sMArcherR');
            }
          } else {
            this.setSprite('sMArcherClimb');
          }
          // Allow stepping left/right off a ladder onto adjacent ledges or air
          if (input.isDown('ArrowLeft')) {
            if (Col.placeFree(game, this, this.x - 3, this.y)) {
              this.x -= 3;
              if (!Col.placeMeetingList(this, this.x, this.y, game.ladders)) {
                this.climb = 0;
                this.setSprite('sMArcherL');
              }
            }
          }
          if (input.isDown('ArrowRight')) {
            if (Col.placeFree(game, this, this.x + 3, this.y)) {
              this.x += 3;
              if (!Col.placeMeetingList(this, this.x, this.y, game.ladders)) {
                this.climb = 0;
                this.setSprite('sMArcherR');
              }
            }
          }
        } else {
          // Jump
          if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown') && this.aim === 0 && grounded && this.vspeed === 0) {
            this.vspeed -= 5;
          }
          if (this.vspeed < -1 && !input.isDown('ArrowUp')) this.vspeed = -0.5;

          // Airborne jump sprite
          if (!grounded && this.vspeed !== 0 && this.aim === 0) {
            if (this.sprite === 'sMArcherR' || this.sprite === 'sMArcherRunR' || this.sprite === 'sMArcherRollR' || this.sprite === 'sMArcherFiredR') {
              this.setSprite('sMArcherJumpR');
            }
            if (this.sprite === 'sMArcherL' || this.sprite === 'sMArcherRunL' || this.sprite === 'sMArcherRollL' || this.sprite === 'sMArcherFiredL') {
              this.setSprite('sMArcherJumpL');
            }
          }

          // Aiming ('Z')
          if (input.isDown('KeyZ')) {
            if (game.stats.archerChargeDecrease === 0 || game.stats.archerChargeDecrease === 2) {
              game.stats.mArcherCharge += game.stats.archerChargeMax;
            } else if (game.stats.archerChargeDecrease === 1) {
              game.stats.mArcherCharge -= game.stats.archerChargeMax;
            }
            if (game.stats.mArcherCharge >= 50) {
              if (game.stats.archerChargeDecrease === 0) game.stats.archerChargeDecrease = 1;
              if (game.stats.archerChargeDecrease === 2) game.stats.mArcherCharge = 50;
            }
            if (game.stats.mArcherCharge <= 0 && game.stats.archerChargeDecrease === 1) {
              game.stats.archerChargeDecrease = 0;
              game.stats.mArcherCharge = 0;
            }

            if (!this.target) {
              game.stats.mArcherCharge = Math.max(game.stats.archerChargeMax, game.stats.mArcherCharge);
              if (!game.archerHasAimed) {
                game.shotdirL = this.left ? 1 : 0;
                game.shotdir = this.left ? 180 : 0;
                game.archerHasAimed = true;
              } else {
                if (this.left === 0 && game.shotdirL === 1) {
                  game.shotdirL = 0;
                  game.shotdir = (180 - game.shotdir + 360) % 360;
                } else if (this.left === 1 && game.shotdirL === 0) {
                  game.shotdirL = 1;
                  game.shotdir = (180 - game.shotdir + 360) % 360;
                }
              }
              this.target = new ArcherTarget(this, game);
              game.archerTarget = this.target;
            }

            if (this.sprite === 'sMArcherR' || this.sprite === 'sMArcherRunR' || this.sprite === 'sMArcherFiredR') {
              this.setSprite('sMArcherAimR', true); this.aim = 1;
            } else if (this.sprite === 'sMArcherL' || this.sprite === 'sMArcherRunL' || this.sprite === 'sMArcherFiredL') {
              this.setSprite('sMArcherAimL', true); this.aim = 1;
            } else if (this.sprite === 'sMArcherJumpR') {
              this.setSprite('sMArcherAimJumpR', true); this.aim = 1;
            } else if (this.sprite === 'sMArcherJumpL') {
              this.setSprite('sMArcherAimJumpL', true); this.aim = 1; // FIXED from sMArcherAimL!
            }
          }

          // Left / Right movement
          if (input.isDown('ArrowLeft')) {
            if (this.sprite === 'sMArcherL' || this.sprite === 'sMArcherR' || this.sprite === 'sMArcherRunR' || this.sprite === 'sMArcherRollR') {
              this.setSprite('sMArcherRunL');
            }
            if (this.sprite === 'sMArcherJumpR') this.setSprite('sMArcherJumpL');
            if (this.sprite === 'sMArcherAimJumpR') { this.setSprite('sMArcherAimJumpL'); this.imageIndex = 8; }
            if (this.sprite === 'sMArcherDuckL' || this.sprite === 'sMArcherDuckR' || this.sprite === 'sMArcherDuckingL' || this.sprite === 'sMArcherDuckingR') {
              this.setSprite('sMArcherRollL', true);
            }
            if (this.sprite === 'sMArcherAimR' || this.sprite === 'sMArcherAimRunR') {
              this.setSprite('sMArcherAimL'); this.imageIndex = 8;
            }
            if (this.sprite === 'sMArcherAimL' && grounded) {
              this.setSprite('sMArcherAimRunL');
            }
          } else {
            if (this.sprite === 'sMArcherRunL') this.setSprite('sMArcherL');
            if (this.sprite === 'sMArcherAimRunL') { this.setSprite('sMArcherAimL'); this.imageIndex = 8; }
          }

          if (input.isDown('ArrowRight')) {
            if (this.sprite === 'sMArcherR' || this.sprite === 'sMArcherL' || this.sprite === 'sMArcherRunL' || this.sprite === 'sMArcherRollL') {
              this.setSprite('sMArcherRunR');
            }
            if (this.sprite === 'sMArcherJumpL') this.setSprite('sMArcherJumpR');
            if (this.sprite === 'sMArcherAimJumpL') { this.setSprite('sMArcherAimJumpR'); this.imageIndex = 8; }
            if (this.sprite === 'sMArcherDuckR' || this.sprite === 'sMArcherDuckL' || this.sprite === 'sMArcherRollL' || this.sprite === 'sMArcherDuckingR' || this.sprite === 'sMArcherDuckingL') {
              this.setSprite('sMArcherRollR', true);
            }
            if (this.sprite === 'sMArcherAimL' || this.sprite === 'sMArcherAimRunL') {
              this.setSprite('sMArcherAimR'); this.imageIndex = 8;
            }
            if (this.sprite === 'sMArcherAimR' && grounded) {
              this.setSprite('sMArcherAimRunR');
            }
          } else {
            if (this.sprite === 'sMArcherRunR') this.setSprite('sMArcherR');
            if (this.sprite === 'sMArcherAimRunR') { this.setSprite('sMArcherAimR'); this.imageIndex = 8; }
          }

          // While charging, Down adjusts aim instead of cancelling the shot.
          if (input.isDown('ArrowDown') && grounded && !input.isDown('KeyZ')) {
            if (
              this.sprite === 'sMArcherR' || this.sprite === 'sMArcherRunR' ||
              this.sprite === 'sMArcherAimR' || this.sprite === 'sMArcherAimRunR' ||
              this.sprite === 'sMArcherFiredR' || this.sprite === 'sMArcherUnDuckingR'
            ) {
              this.aim = 0; this.target = null; this.fired = 0;
              this.setSprite('sMArcherDuckingR', true); this.mask = 'sMaskDuck';
            }
            if (
              this.sprite === 'sMArcherL' || this.sprite === 'sMArcherRunL' ||
              this.sprite === 'sMArcherAimL' || this.sprite === 'sMArcherAimRunL' ||
              this.sprite === 'sMArcherFiredL' || this.sprite === 'sMArcherUnDuckingL'
            ) {
              this.aim = 0; this.target = null; this.fired = 0;
              this.setSprite('sMArcherDuckingL', true); this.mask = 'sMaskDuck';
            }
          }
          if (!input.isDown('ArrowDown')) {
            if (this.sprite === 'sMArcherDuckR' || this.sprite === 'sMArcherDuckingR') {
              this.setSprite('sMArcherUnDuckingR', true); this.mask = 'sMask';
            }
            if (this.sprite === 'sMArcherDuckL' || this.sprite === 'sMArcherDuckingL') {
              this.setSprite('sMArcherUnDuckingL', true); this.mask = 'sMask';
            }
          }

          // Physical movement
          if (this.sprite === 'sMArcherRunR' || this.sprite === 'sMArcherAimRunR' || this.sprite === 'sMArcherRollR') {
            Col.walkWithSlopes(game, this, 3);
          } else if (this.sprite === 'sMArcherRunL' || this.sprite === 'sMArcherAimRunL' || this.sprite === 'sMArcherRollL') {
            Col.walkWithSlopes(game, this, -3);
          } else if (!grounded) {
            if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, 3);
            if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -3);
          }

          if (this.target && input.isDown('KeyZ')) {
            this.target.step(game, input);
          }
        }
      }

      // Release bow shot only if charged past minimum threshold (prevents tap-spamming arrows)
      if ((!input.isDown('KeyZ') || !selected) && (this.aim === 1 || this.target)) {
        this.aim = 0;
        const t = this.target;
        const charge = game.stats.mArcherCharge || 0;
        const speed = charge / 4;
        const canFire = selected && charge >= 10 && !!t;
        if (
          this.sprite === 'sMArcherAimR' ||
          this.sprite === 'sMArcherAimRunR' ||
          this.sprite === 'sMArcherAimJumpR'
        ) {
          if (canFire) {
            this.setSprite('sMArcherFiredR', true);
            this.spawnArrows(game, t, speed);
          } else {
            this.setSprite(grounded ? 'sMArcherR' : 'sMArcherJumpR', true);
          }
          game.stats.mArcherCharge = 0;
        } else if (
          this.sprite === 'sMArcherAimL' ||
          this.sprite === 'sMArcherAimRunL' ||
          this.sprite === 'sMArcherAimJumpL'
        ) {
          if (canFire) {
            this.setSprite('sMArcherFiredL', true);
            this.spawnArrows(game, t, speed);
          } else {
            this.setSprite(grounded ? 'sMArcherL' : 'sMArcherJumpL', true);
          }
          game.stats.mArcherCharge = 0;
        }
        if (this.target) {
          this.target.destroyed = true;
          this.target = null;
          game.archerTarget = null;
        }
      }

      if (!selected && !this.dead) {
        if (this.sprite === 'sMArcherRunR') this.setSprite('sMArcherR');
        if (this.sprite === 'sMArcherRunL') this.setSprite('sMArcherL');
      }

      // Facing
      if (this.sprite.endsWith('R') || this.sprite === 'sMArcherClimb') {
        if (this.sprite !== 'sMArcherClimb') this.left = 0;
      } else if (this.sprite.endsWith('L')) {
        this.left = 1;
      }

      // Gravity & Physics (disabled while climbing!)
      if (this.climb === 1) {
        this.gravity = 0;
        this.vspeed = 0;
      } else {
        this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
        Col.stepPhysics(game, this, true);
      }
      this.clampRoomBounds(game);

      // Animation
      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        this.onAnimationEnd(frames);
      }
    }

    spawnArrows(game, target, speed) {
      const bonusDmg = game.stats.mArcherCharge >= 42 ? 1 : 0;
      const tx = target.worldTarget?.x ?? target.x + 16;
      const ty = target.worldTarget?.y ?? target.y + 16;
      const a = new Ent.Arrow(this.x + 16, this.y + 16, tx, ty, speed, game.canOfOil, game.poisonDip, bonusDmg);
      a.owner = this;
      if (game.arrowType === 3) a.bonusDmg += 1;
      game.projectiles.push(a);
      if (game.cheatAbilities) {
        const aUp = new Ent.Arrow(this.x + 16, this.y + 16, tx, ty, speed, game.canOfOil, game.poisonDip, bonusDmg);
        aUp.vspeed -= 1;
        const aDn = new Ent.Arrow(this.x + 16, this.y + 16, tx, ty, speed, game.canOfOil, game.poisonDip, bonusDmg);
        aDn.vspeed += 1;
        game.projectiles.push(aUp, aDn);
      }
    }

    draw(ctx, game) {
      super.draw(ctx, game);
      const controlled = game.isHeroControlled ? game.isHeroControlled(this) : (game.selected === this.slotIndex);
      if (controlled && !this.dead && this.aim === 1 && game.stats.mArcherCharge > 0) {
        const pct = Math.min(1, game.stats.mArcherCharge / 50);
        const bx = Math.round(this.x + 2);
        const by = Math.round(this.y - 8);
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.fillRect(bx - 1, by - 1, 30, 6);
        ctx.fillStyle = pct >= 0.84 ? '#ff7722' : '#ffdd55';
        ctx.fillRect(bx, by, Math.round(28 * pct), 4);
        ctx.restore();
      }
    }

    onAnimationEnd(frames) {
      if (
        this.sprite === 'sMArcherAimR' ||
        this.sprite === 'sMArcherAimL' ||
        this.sprite === 'sMArcherAimJumpR' ||
        this.sprite === 'sMArcherAimJumpL'
      ) {
        this.imageIndex = 8;
        return;
      }
      if (this.sprite === 'sMArcherFiredR' || this.sprite === 'sMArcherUnDuckingR' || this.sprite === 'sMArcherRollR') {
        this.setSprite('sMArcherR', true);
        return;
      }
      if (this.sprite === 'sMArcherFiredL' || this.sprite === 'sMArcherUnDuckingL' || this.sprite === 'sMArcherRollL') {
        this.setSprite('sMArcherL', true);
        return;
      }
      if (this.sprite === 'sMArcherDuckingR') { this.setSprite('sMArcherDuckR', true); return; }
      if (this.sprite === 'sMArcherDuckingL') { this.setSprite('sMArcherDuckL', true); return; }
      this.imageIndex %= frames;
    }
  }

  // ==================== 3. DEFENDER ====================
  class Defender extends HeroBase {
    constructor(x, y) {
      super({
        key: 'defender', name: 'Defender', slotIndex: 6,
        hpKey: 'defenderHp', hpMaxKey: 'defenderHpMax',
        x, y, baseSprite: 'sMDefenderR', baseMask: 'sMask'
      });
      this.block = 0;
      this.blockMask = null;
    }

    onDie(game) {
      super.onDie();
      this.block = 0;
      if (this.blockMask) {
        this.blockMask.destroyed = true;
        this.blockMask = null;
        game.blockMask = null;
      }
    }

    onLand() {
      if (this.dead) return;
      if (this.sprite === 'sMDefenderJumpR') this.setSprite('sMDefenderR');
      if (this.sprite === 'sMDefenderJumpL') this.setSprite('sMDefenderL');
    }

    step(game) {
      this.commonParentStep(game);
      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      if (this.block === 0 && this.handleGenericLadder(game, selected, 'sMDefenderR', 'sMDefenderL', input)) {
        this.clampRoomBounds(game);
        return;
      }
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      if (selected) {
        if (this.block === 0) {
          if (!grounded && this.vspeed !== 0) {
            if (this.sprite === 'sMDefenderR' || this.sprite === 'sMDefenderRunR') this.setSprite('sMDefenderJumpR');
            if (this.sprite === 'sMDefenderL' || this.sprite === 'sMDefenderRunL') this.setSprite('sMDefenderJumpL');
          }
          if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown') && grounded && this.vspeed === 0) {
            this.vspeed -= 5;
          }
          if (this.vspeed < -1 && !input.isDown('ArrowUp')) this.vspeed = -0.5;
        }

        // Movement sprites
        if (input.isDown('ArrowLeft')) {
          if (this.sprite === 'sMDefenderL' || this.sprite === 'sMDefenderR' || this.sprite === 'sMDefenderRunR') this.setSprite('sMDefenderRunL');
          if (this.sprite === 'sMDefenderJumpR') this.setSprite('sMDefenderJumpL');
          if (this.sprite === 'sMDefenderBlockL' || this.sprite === 'sMDefenderBlockR' || this.sprite === 'sMDefenderBlockRunR') this.setSprite('sMDefenderBlockRunL');
          if (this.sprite === 'sMDefenderBlockUpR' || this.sprite === 'sMDefenderBlockUpL' || this.sprite === 'sMDefenderBlockUpRunR') this.setSprite('sMDefenderBlockUpRunL');
        } else {
          if (this.sprite === 'sMDefenderRunL') this.setSprite('sMDefenderL');
          if (this.sprite === 'sMDefenderBlockRunL') this.setSprite('sMDefenderBlockL');
          if (this.sprite === 'sMDefenderBlockUpRunL') this.setSprite('sMDefenderBlockUpL');
        }

        if (input.isDown('ArrowRight')) {
          if (this.sprite === 'sMDefenderR' || this.sprite === 'sMDefenderL' || this.sprite === 'sMDefenderRunL') this.setSprite('sMDefenderRunR');
          if (this.sprite === 'sMDefenderJumpL') this.setSprite('sMDefenderJumpR');
          if (this.sprite === 'sMDefenderBlockR' || this.sprite === 'sMDefenderBlockL' || this.sprite === 'sMDefenderBlockRunL') this.setSprite('sMDefenderBlockRunR');
          if (this.sprite === 'sMDefenderBlockUpL' || this.sprite === 'sMDefenderBlockUpR' || this.sprite === 'sMDefenderBlockUpRunL') this.setSprite('sMDefenderBlockUpRunR');
        } else {
          if (this.sprite === 'sMDefenderRunR') this.setSprite('sMDefenderR');
          if (this.sprite === 'sMDefenderBlockRunR') this.setSprite('sMDefenderBlockR');
          if (this.sprite === 'sMDefenderBlockUpRunR') this.setSprite('sMDefenderBlockUpR');
        }

        // Physical movement
        if (this.sprite === 'sMDefenderRunR') Col.walkWithSlopes(game, this, 3);
        else if (this.sprite === 'sMDefenderRunL') Col.walkWithSlopes(game, this, -3);
        else if (this.sprite === 'sMDefenderBlockRunR' || this.sprite === 'sMDefenderBlockUpRunR') Col.walkWithSlopes(game, this, 1);
        else if (this.sprite === 'sMDefenderBlockRunL' || this.sprite === 'sMDefenderBlockUpRunL') Col.walkWithSlopes(game, this, -1);
        else if (!grounded) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, 3);
          if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -3);
        }

        // Z = Forward Shield Block toggle
        if (input.isPressed('KeyZ')) {
          if (this.block === 0) {
            this.setSprite(this.left ? 'sMDefenderBlockL' : 'sMDefenderBlockR');
            this.block = 1;
          } else {
            if (this.sprite === 'sMDefenderBlockR' || this.sprite === 'sMDefenderBlockRunR') { this.setSprite('sMDefenderR'); this.block = 0; }
            else if (this.sprite === 'sMDefenderBlockL' || this.sprite === 'sMDefenderBlockRunL') { this.setSprite('sMDefenderL'); this.block = 0; }
            else if (this.sprite === 'sMDefenderBlockUpRunR') this.setSprite('sMDefenderBlockRunR');
            else if (this.sprite === 'sMDefenderBlockUpRunL') this.setSprite('sMDefenderBlockRunL');
            else if (this.sprite === 'sMDefenderBlockUpR') this.setSprite('sMDefenderBlockR');
            else if (this.sprite === 'sMDefenderBlockUpL') this.setSprite('sMDefenderBlockL');
          }
        }

        // X = Overhead Shield Block toggle (solid platform for allies!)
        if (input.isPressed('KeyX')) {
          if (this.block === 0) {
            this.setSprite(this.left ? 'sMDefenderBlockUpL' : 'sMDefenderBlockUpR');
            this.block = 1;
          } else {
            if (this.sprite === 'sMDefenderBlockUpR' || this.sprite === 'sMDefenderBlockUpRunR') { this.setSprite('sMDefenderR'); this.block = 0; }
            else if (this.sprite === 'sMDefenderBlockUpL' || this.sprite === 'sMDefenderBlockUpRunL') { this.setSprite('sMDefenderL'); this.block = 0; }
            else if (this.sprite === 'sMDefenderBlockRunR') this.setSprite('sMDefenderBlockUpRunR');
            else if (this.sprite === 'sMDefenderBlockRunL') this.setSprite('sMDefenderBlockUpRunL');
            else if (this.sprite === 'sMDefenderBlockR') this.setSprite('sMDefenderBlockUpR');
            else if (this.sprite === 'sMDefenderBlockL') this.setSprite('sMDefenderBlockUpL');
          }
        }
      } else if (!this.dead) {
        if (this.sprite === 'sMDefenderRunR') this.setSprite('sMDefenderR');
        if (this.sprite === 'sMDefenderRunL') this.setSprite('sMDefenderL');
        if (this.sprite === 'sMDefenderBlockRunR') this.setSprite('sMDefenderBlockR');
        if (this.sprite === 'sMDefenderBlockRunL') this.setSprite('sMDefenderBlockL');
        if (this.sprite === 'sMDefenderBlockUpRunR') this.setSprite('sMDefenderBlockUpR');
        if (this.sprite === 'sMDefenderBlockUpRunL') this.setSprite('sMDefenderBlockUpL');
      }

      // Facing
      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      // Sync BlockMask (persists even when switching to another hero so allies can climb Defender!)
      if (!this.dead && this.block === 1) {
        if (!this.blockMask || this.blockMask.destroyed) {
          this.blockMask = new Ent.BlockMask(this);
          game.blockMask = this.blockMask;
        }
        const prevMaskX = this.blockMask.x;
        const prevMaskY = this.blockMask.y;
        const nextMaskY = this.sprite.includes('BlockUp') ? this.y + 6 : this.y;
        const dx = this.x - prevMaskX;
        const dy = nextMaskY - prevMaskY;
        if ((dx !== 0 || dy !== 0) && this.blockMask.solid) {
          for (const h of game.heroes) {
            if (h !== this && !h.dead && Col.isOnOneWayPlatform(h, h.x, h.y + 4, this.blockMask)) {
              if (dy < 0 && Col.placeFree(game, h, h.x, h.y + dy)) h.y += dy;
              if (dx !== 0 && Col.placeFree(game, h, h.x + dx, h.y)) h.x += dx;
              if (dy > 0 && Col.placeFree(game, h, h.x, h.y + dy)) h.y += dy;
              h.vspeed = 0;
              h.clampRoomBounds(game);
            }
          }
        }
        this.blockMask.step();
      } else if (this.blockMask) {
        this.blockMask.destroyed = true;
        this.blockMask = null;
        game.blockMask = null;
      }

      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);
      this.clampRoomBounds(game);

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex = (this.imageIndex + this.imageSpeed) % frames;
    }
  }

  // ==================== 4. OGRE ====================
  class Ogre extends HeroBase {
    constructor(x, y) {
      super({
        key: 'ogre', name: 'Ogre', slotIndex: 3,
        hpKey: 'ogreHp', hpMaxKey: 'ogreHpMax',
        x, y, baseSprite: 'sMOgreR', baseMask: 'sOgreMask'
      });
      this.attk = 0;
      this.knockback = 0;
      this.alarm2 = -1;
    }

    onDie() {
      super.onDie();
      this.attk = 0;
      this.knockback = 0;
    }

    onLand(game) {
      if (this.dead) return;
      if (this.sprite === 'sMOgreJumpR') this.setSprite('sMOgreR');
      if (this.sprite === 'sMOgreJumpL') this.setSprite('sMOgreL');
      if (this.sprite === 'sMOgreJumpCrushR' || this.sprite === 'sMOgreJumpCrushL') {
        window.SWAudio.play('sndOgreLand');
        const ctrl = game ? this.resolveControl(game) : { selected: false, input: null };
        if (ctrl.selected && (ctrl.input.isDown('ArrowDown') || ctrl.input.isDown('KeyX'))) {
          this.knockback = 1;
          this.alarm2 = 5;
          game.shake(8);
        }
        this.setSprite(this.left ? 'sMOgreL' : 'sMOgreR');
      }
    }

    step(game) {
      this.commonParentStep(game);
      if (this.alarm2 > 0) {
        this.alarm2 -= 1;
        if (this.alarm2 === 0) {
          this.alarm2 = -1;
          this.knockback = 0;
        }
      }

      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      if (this.handleGenericLadder(game, selected, 'sMOgreR', 'sMOgreL', input)) {
        this.attk = 0;
        this.imageSpeed = 0.25;
        this.clampRoomBounds(game);
        return;
      }
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      if (selected) {
        if (!grounded && this.vspeed !== 0) {
          if (this.sprite === 'sMOgreR' || this.sprite === 'sMOgreRunR') this.setSprite('sMOgreJumpR');
          if (this.sprite === 'sMOgreL' || this.sprite === 'sMOgreRunL') this.setSprite('sMOgreJumpL');
        }

        if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown') && !input.isDown('KeyX')) {
          if (grounded && this.vspeed === 0) {
            this.vspeed -= 4.5; // -1.5 BeginStep + -3 Step
          }
        }
        if (this.vspeed < -1 && !input.isDown('ArrowUp')) this.vspeed = -0.5;

        if (input.isDown('ArrowLeft')) {
          if (this.sprite === 'sMOgreL' || this.sprite === 'sMOgreR' || this.sprite === 'sMOgreRunR') this.setSprite('sMOgreRunL');
          if (this.sprite === 'sMOgreJumpR') this.setSprite('sMOgreJumpL');
          if (this.sprite === 'sMOgreJumpCrushR') this.setSprite('sMOgreJumpCrushL');
          if (this.sprite === 'sMOgreAttkR') this.setSprite('sMOgreAttkL');
        } else {
          if (this.sprite === 'sMOgreRunL') this.setSprite('sMOgreL');
        }

        if (input.isDown('ArrowRight')) {
          if (this.sprite === 'sMOgreR' || this.sprite === 'sMOgreL' || this.sprite === 'sMOgreRunL') this.setSprite('sMOgreRunR');
          if (this.sprite === 'sMOgreJumpL') this.setSprite('sMOgreJumpR');
          if (this.sprite === 'sMOgreJumpCrushL') this.setSprite('sMOgreJumpCrushR');
          if (this.sprite === 'sMOgreAttkL') this.setSprite('sMOgreAttkR');
        } else {
          if (this.sprite === 'sMOgreRunR') this.setSprite('sMOgreR');
        }

        // Ground Pound / Crush ('Down' or 'X') - FIXED else branch!
        if (input.isDown('ArrowDown') || input.isDown('KeyX')) {
          if (this.sprite === 'sMOgreR' || this.sprite === 'sMOgreJumpR' || this.sprite === 'sMOgreRunR') this.setSprite('sMOgreJumpCrushR');
          if (this.sprite === 'sMOgreL' || this.sprite === 'sMOgreJumpL' || this.sprite === 'sMOgreRunL') this.setSprite('sMOgreJumpCrushL');
        } else {
          if (this.sprite === 'sMOgreJumpCrushR') this.setSprite(grounded ? 'sMOgreR' : 'sMOgreJumpR');
          if (this.sprite === 'sMOgreJumpCrushL') this.setSprite(grounded ? 'sMOgreL' : 'sMOgreJumpL');
        }

        // Horizontal movement (allow micro-step while punching)
        if (this.sprite === 'sMOgreRunR') Col.walkWithSlopes(game, this, 2);
        else if (this.sprite === 'sMOgreRunL') Col.walkWithSlopes(game, this, -2);
        else if (grounded && (this.sprite === 'sMOgreAttkR' || this.sprite === 'sMOgreAttkL')) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, 1.4);
          else if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -1.4);
        } else if (!grounded) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, 2);
          if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -2);
        }

        // Punch ('Z')
        if (input.isDown('KeyZ') && this.attk === 0) {
          if (this.sprite === 'sMOgreR' || this.sprite === 'sMOgreRunR') {
            this.attk = 1; this.setSprite('sMOgreAttkR', true); window.SWAudio.play('sndSwing');
          } else if (this.sprite === 'sMOgreL' || this.sprite === 'sMOgreRunL') {
            this.attk = 1; this.setSprite('sMOgreAttkL', true); window.SWAudio.play('sndSwing');
          }
        }
      } else if (!this.dead) {
        if (this.sprite === 'sMOgreRunR') this.setSprite('sMOgreR');
        if (this.sprite === 'sMOgreRunL') this.setSprite('sMOgreL');
      }

      // Punch Hitbox (FIXED left punch uses sEAttkL at Ogre's left fist!)
      if (!this.dead && this.attk === 1 && this.imageIndex > 3) {
        if (this.sprite === 'sMOgreAttkR') {
          const a = new Ent.SwordsmanAttk(this.x + 3, this.y + 6, 5, this);
          game.projectiles.push(a);
          this.attk = 2;
        } else if (this.sprite === 'sMOgreAttkL') {
          const a = new Ent.SwordsmanAttk(this.x - 6, this.y + 6, 5, this);
          a.sprite = 'sEAttkL';
          a.mask = 'sEAttkL';
          game.projectiles.push(a);
          this.attk = 2;
        }
      }

      // Stomp / Crush enemies & BreakGround
      if (!this.dead && (this.vspeed > 0 || (selected && (input.isDown('ArrowDown') || input.isDown('KeyX'))))) {
        if (selected && (input.isDown('ArrowDown') || input.isDown('KeyX'))) {
          for (const bg of game.breakGrounds) {
            if (!bg.destroyed && Col.entitiesCollideAt(this, this.x, this.y + 2, bg, bg.x, bg.y)) {
              bg.shatter(game);
            }
          }
        }
        if (this.vspeed > 0) {
          for (const e of game.enemies) {
            if (!e.dead && e.hp > 0 && e.crush === 0 && Col.entitiesCollideAt(this, this.x, this.y + 2, e, e.x, e.y)) {
              if (selected && (input.isDown('ArrowDown') || input.isDown('KeyX'))) {
                e.hp -= game.cheatAbilities ? 2 : 1;
              }
              e.crush = 1;
            }
          }
        }
      }

      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      const heavy = selected && (input.isDown('ArrowDown') || input.isDown('KeyX'));
      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? (heavy ? 0.6 : 0.3) : 0;

      Col.stepPhysics(game, this, true);
      this.clampRoomBounds(game);

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        if (this.sprite === 'sMOgreAttkR') { this.setSprite('sMOgreR', true); this.attk = 0; }
        else if (this.sprite === 'sMOgreAttkL') { this.setSprite('sMOgreL', true); this.attk = 0; }
        else { this.imageIndex %= frames; this.attk = 0; }
      }
    }
  }

  // ==================== 5. WIZARD ====================
  class Wizard extends HeroBase {
    constructor(x, y) {
      super({
        key: 'wizard', name: 'Wizard', slotIndex: 4,
        hpKey: 'wizardHp', hpMaxKey: 'wizardHpMax',
        x, y, baseSprite: 'sMRWizardR', baseMask: 'sMask'
      });
      this.fire = 0;
      this.castprison = 0;
    }

    onDie() {
      super.onDie();
      this.fire = 0;
      this.castprison = 0;
    }

    onRevive(game) {
      super.onRevive();
      this.sprite = (game.wizardBlue || game.equipment?.blueRobes) ? 'sMWizardR' : 'sMRWizardR';
    }

    onLand(game) {
      if (this.dead) return;
      if (this.sprite === 'sMWizardJumpR') this.setSprite('sMWizardR');
      else if (this.sprite === 'sMWizardJumpL') this.setSprite('sMWizardL');
      else if (this.sprite === 'sMRWizardJumpR') this.setSprite('sMRWizardR');
      else if (this.sprite === 'sMRWizardJumpL') this.setSprite('sMRWizardL');
      else if (this.sprite === 'sMRWizardJumpAttk1R') { this.setSprite('sMRWizardAttk1R'); }
      else if (this.sprite === 'sMRWizardJumpAttk1L') { this.setSprite('sMRWizardAttk1L'); }
      else if (this.sprite === 'sMRWizardJumpFPrisonR') { this.setSprite((game.wizardBlue || game.equipment?.blueRobes) ? 'sMWizardR' : 'sMRWizardR'); this.fire = 0; }
      else if (this.sprite === 'sMRWizardJumpFPrisonL') { this.setSprite((game.wizardBlue || game.equipment?.blueRobes) ? 'sMWizardL' : 'sMRWizardL'); this.fire = 0; }
    }

    step(game) {
      this.commonParentStep(game);
      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      const blue = !!(game.wizardBlue || game.equipment?.blueRobes);
      if (this.handleGenericLadder(game, selected, blue ? 'sMWizardR' : 'sMRWizardR', blue ? 'sMWizardL' : 'sMRWizardL', input)) {
        this.fire = 0;
        this.castprison = 0;
        this.imageSpeed = 0.25;
        this.clampRoomBounds(game);
        return;
      }
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      if (!this.dead) {
        if (blue) {
          if (this.sprite === 'sMRWizardR') this.setSprite('sMWizardR');
          if (this.sprite === 'sMRWizardRunR') this.setSprite('sMWizardRunR');
          if (this.sprite === 'sMRWizardJumpR') this.setSprite('sMWizardJumpR');
          if (this.sprite === 'sMRWizardL') this.setSprite('sMWizardL');
          if (this.sprite === 'sMRWizardRunL') this.setSprite('sMWizardRunL');
          if (this.sprite === 'sMRWizardJumpL') this.setSprite('sMWizardJumpL');
        } else {
          if (this.sprite === 'sMWizardR') this.setSprite('sMRWizardR');
          if (this.sprite === 'sMWizardRunR') this.setSprite('sMRWizardRunR');
          if (this.sprite === 'sMWizardJumpR') this.setSprite('sMRWizardJumpR');
          if (this.sprite === 'sMWizardL') this.setSprite('sMRWizardL');
          if (this.sprite === 'sMWizardRunL') this.setSprite('sMRWizardRunL');
          if (this.sprite === 'sMWizardJumpL') this.setSprite('sMRWizardJumpL');
        }
      }

      if (selected) {
        if (!grounded && this.vspeed !== 0) {
          if (this.sprite === 'sMRWizardR' || this.sprite === 'sMRWizardRunR') this.setSprite('sMRWizardJumpR');
          if (this.sprite === 'sMRWizardL' || this.sprite === 'sMRWizardRunL') this.setSprite('sMRWizardJumpL');
          if (this.sprite === 'sMWizardR' || this.sprite === 'sMWizardRunR') this.setSprite('sMWizardJumpR');
          if (this.sprite === 'sMWizardL' || this.sprite === 'sMWizardRunL') this.setSprite('sMWizardJumpL');
        }

        if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown')) {
          if (grounded && this.vspeed === 0) {
            this.vspeed -= blue ? 6 : 5;
          }
        }
        if (this.vspeed < -1 && !input.isDown('ArrowUp')) this.vspeed = -0.5;

        if (input.isDown('ArrowLeft')) {
          if (this.sprite === 'sMWizardL' || this.sprite === 'sMWizardR' || this.sprite === 'sMWizardRunR') this.setSprite('sMWizardRunL');
          if (this.sprite === 'sMWizardJumpR') this.setSprite('sMWizardJumpL');
          if (this.sprite === 'sMRWizardL' || this.sprite === 'sMRWizardR' || this.sprite === 'sMRWizardRunR') this.setSprite('sMRWizardRunL');
          if (this.sprite === 'sMRWizardJumpR') this.setSprite('sMRWizardJumpL');
          if (this.sprite === 'sMRWizardJumpAttk1R') this.setSprite('sMRWizardJumpAttk1L');
          if (this.sprite === 'sMRWizardJumpFPrisonR') this.setSprite('sMRWizardJumpFPrisonL');
        } else {
          if (this.sprite === 'sMWizardRunL') this.setSprite('sMWizardL');
          if (this.sprite === 'sMRWizardRunL') this.setSprite('sMRWizardL');
        }

        if (input.isDown('ArrowRight')) {
          if (this.sprite === 'sMWizardR' || this.sprite === 'sMWizardL' || this.sprite === 'sMWizardRunL') this.setSprite('sMWizardRunR');
          if (this.sprite === 'sMWizardJumpL') this.setSprite('sMWizardJumpR');
          if (this.sprite === 'sMRWizardR' || this.sprite === 'sMRWizardL' || this.sprite === 'sMRWizardRunL') this.setSprite('sMRWizardRunR');
          if (this.sprite === 'sMRWizardJumpL') this.setSprite('sMRWizardJumpR');
          if (this.sprite === 'sMRWizardJumpAttk1L') this.setSprite('sMRWizardJumpAttk1R');
          if (this.sprite === 'sMRWizardJumpFPrisonL') this.setSprite('sMRWizardJumpFPrisonR');
        } else {
          if (this.sprite === 'sMWizardRunR') this.setSprite('sMWizardR');
          if (this.sprite === 'sMRWizardRunR') this.setSprite('sMRWizardR');
        }

        // Duck (can cancel attack into duck anytime on ground)
        if (input.isDown('ArrowDown') && grounded) {
          if (
            this.sprite === 'sMRWizardR' || this.sprite === 'sMRWizardRunR' ||
            this.sprite === 'sMWizardR' || this.sprite === 'sMWizardRunR' ||
            this.sprite === 'sMRWizardAttk1R' || this.sprite === 'sMRWizardFPrisonR' ||
            this.sprite === 'sMRWizardUnDuckingR'
          ) {
            this.fire = 0; this.castprison = 0;
            this.setSprite('sMRWizardDuckingR', true);
            this.mask = 'sMaskDuck';
          }
          if (
            this.sprite === 'sMRWizardL' || this.sprite === 'sMRWizardRunL' ||
            this.sprite === 'sMWizardL' || this.sprite === 'sMWizardRunL' ||
            this.sprite === 'sMRWizardAttk1L' || this.sprite === 'sMRWizardFPrisonL' ||
            this.sprite === 'sMRWizardUnDuckingL'
          ) {
            this.fire = 0; this.castprison = 0;
            this.setSprite('sMRWizardDuckingL', true);
            this.mask = 'sMaskDuck';
          }
        }
        if (!input.isDown('ArrowDown')) {
          if (this.sprite === 'sMRWizardDuckR' || this.sprite === 'sMRWizardDuckingR') {
            this.setSprite('sMRWizardUnDuckingR', true);
            this.mask = 'sMask';
          }
          if (this.sprite === 'sMRWizardDuckL' || this.sprite === 'sMRWizardDuckingL') {
            this.setSprite('sMRWizardUnDuckingL', true);
            this.mask = 'sMask';
          }
        }

        const spd = blue ? 4.4 : 3;
        if (this.sprite === 'sMWizardRunR' || this.sprite === 'sMRWizardRunR') Col.walkWithSlopes(game, this, spd);
        else if (this.sprite === 'sMWizardRunL' || this.sprite === 'sMRWizardRunL') Col.walkWithSlopes(game, this, -spd);
        else if (!grounded) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, spd);
          if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -spd);
        }

        // Fireball ('Z')
        if (input.isPressed('KeyZ')) {
          const useMouseCast = input.primarySource !== 'keyboard' && (input.hasMouse !== undefined
            ? (input.hasMouse && input.mouseZDown && input.mouseWorld)
            : (game.mouseZDown && game.lastMouseWorld));
          const mw = input.hasMouse !== undefined ? input.mouseWorld : game.lastMouseWorld;
          this.castTarget = useMouseCast ? { ...mw } : null;
          const tx = this.castTarget ? this.castTarget.x : null;
          const ty = this.castTarget ? this.castTarget.y : null;
          if (this.sprite === 'sMWizardR' || this.sprite === 'sMWizardRunR' || this.sprite === 'sMWizardJumpR') {
            game.projectiles.push(new Ent.Fireball(this.x + 5, this.y, false, 3, tx, ty));
          } else if (this.sprite === 'sMWizardL' || this.sprite === 'sMWizardRunL' || this.sprite === 'sMWizardJumpL') {
            game.projectiles.push(new Ent.Fireball(this.x - 5, this.y, true, 3, tx, ty));
          } else if (game.stats.wizardEnergy > 0) {
            if (this.sprite === 'sMRWizardR' || this.sprite === 'sMRWizardRunR') this.setSprite('sMRWizardAttk1R', true);
            else if (this.sprite === 'sMRWizardL' || this.sprite === 'sMRWizardRunL') this.setSprite('sMRWizardAttk1L', true);
            else if (this.sprite === 'sMRWizardJumpR') this.setSprite('sMRWizardJumpAttk1R', true);
            else if (this.sprite === 'sMRWizardJumpL') this.setSprite('sMRWizardJumpAttk1L', true);
          }
        }

        // Fire Cage / Prison ('X')
        if (input.isPressed('KeyX') && !this.castprison) {
          if (this.sprite === 'sMRWizardR' || this.sprite === 'sMRWizardRunR' || this.sprite === 'sMWizardR' || this.sprite === 'sMWizardRunR' || this.sprite === 'sMWizardJumpR') {
            this.setSprite('sMRWizardFPrisonR', true);
            window.SWAudio.play('sndFireCage');
          } else if (this.sprite === 'sMRWizardL' || this.sprite === 'sMRWizardRunL' || this.sprite === 'sMWizardL' || this.sprite === 'sMWizardRunL' || this.sprite === 'sMWizardJumpL') {
            this.setSprite('sMRWizardFPrisonL', true);
            window.SWAudio.play('sndFireCage');
          } else if (this.sprite === 'sMRWizardJumpR') {
            this.setSprite('sMRWizardJumpFPrisonR', true);
            window.SWAudio.play('sndFireCage');
          } else if (this.sprite === 'sMRWizardJumpL') {
            this.setSprite('sMRWizardJumpFPrisonL', true);
            window.SWAudio.play('sndFireCage');
          }
        }
      } else if (!this.dead) {
        if (this.sprite === 'sMWizardRunR') this.setSprite('sMWizardR');
        if (this.sprite === 'sMWizardRunL') this.setSprite('sMWizardL');
        if (this.sprite === 'sMRWizardRunR') this.setSprite('sMRWizardR');
        if (this.sprite === 'sMRWizardRunL') this.setSprite('sMRWizardL');
      }

      // Cast Fireball at animation frame
      if (!this.dead && this.fire === 0) {
        const tier = Math.min(3, game.stats.wizardLvl);
        const tx = this.castTarget ? this.castTarget.x : null;
        const ty = this.castTarget ? this.castTarget.y : null;
        if (this.imageIndex > 3) {
          if (this.sprite === 'sMRWizardAttk1R') {
            game.stats.wizardEnergy = Math.max(0, game.stats.wizardEnergy - 1);
            game.projectiles.push(new Ent.Fireball(this.x + 5, this.y, false, tier, tx, ty));
            this.fire = 1;
          } else if (this.sprite === 'sMRWizardAttk1L') {
            game.stats.wizardEnergy = Math.max(0, game.stats.wizardEnergy - 1);
            game.projectiles.push(new Ent.Fireball(this.x - 5, this.y, true, tier, tx, ty));
            this.fire = 1;
          }
        }
        if (this.imageIndex > 3) {
          if (this.sprite === 'sMRWizardJumpAttk1R') {
            game.stats.wizardEnergy = Math.max(0, game.stats.wizardEnergy - 1);
            game.projectiles.push(new Ent.Fireball(this.x + 5, this.y, false, tier, tx, ty));
            this.fire = 1;
          } else if (this.sprite === 'sMRWizardJumpAttk1L') {
            game.stats.wizardEnergy = Math.max(0, game.stats.wizardEnergy - 1);
            game.projectiles.push(new Ent.Fireball(this.x - 5, this.y, true, tier, tx, ty));
            this.fire = 1;
          }
        }
      }

      this.castprison = (
        this.sprite === 'sMRWizardFPrisonR' ||
        this.sprite === 'sMRWizardJumpFPrisonR' ||
        this.sprite === 'sMRWizardFPrisonL' ||
        this.sprite === 'sMRWizardJumpFPrisonL'
      ) ? 1 : 0;

      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);
      this.clampRoomBounds(game);

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        if (this.sprite === 'sMRWizardAttk1R' || this.sprite === 'sMRWizardFPrisonR') {
          this.setSprite(blue ? 'sMWizardR' : 'sMRWizardR', true); this.fire = 0;
        } else if (this.sprite === 'sMRWizardAttk1L' || this.sprite === 'sMRWizardFPrisonL') {
          this.setSprite(blue ? 'sMWizardL' : 'sMRWizardL', true); this.fire = 0;
        } else if (this.sprite === 'sMRWizardJumpAttk1R' || this.sprite === 'sMRWizardJumpFPrisonR') {
          this.setSprite(blue ? 'sMWizardJumpR' : 'sMRWizardJumpR', true); this.fire = 0;
        } else if (this.sprite === 'sMRWizardJumpAttk1L' || this.sprite === 'sMRWizardJumpFPrisonL') {
          this.setSprite(blue ? 'sMWizardJumpL' : 'sMRWizardJumpL', true); this.fire = 0;
        } else if (this.sprite === 'sMRWizardDuckingR') {
          this.setSprite('sMRWizardDuckR', true);
        } else if (this.sprite === 'sMRWizardDuckingL') {
          this.setSprite('sMRWizardDuckL', true);
        } else if (this.sprite === 'sMRWizardUnDuckingR') {
          this.setSprite(blue ? 'sMWizardR' : 'sMRWizardR', true);
        } else if (this.sprite === 'sMRWizardUnDuckingL') {
          this.setSprite(blue ? 'sMWizardL' : 'sMRWizardL', true);
        } else {
          this.imageIndex %= frames;
        }
      }
    }
  }

  // ==================== 6. PRIEST ====================
  class Priest extends HeroBase {
    constructor(x, y) {
      super({
        key: 'priest', name: 'Priest', slotIndex: 7,
        hpKey: 'priestHp', hpMaxKey: 'priestHpMax',
        x, y, baseSprite: 'sMPriestR', baseMask: 'sMask'
      });
    }

    onLand() {
      if (this.dead) return;
      if (this.sprite === 'sMPriestJumpR') this.setSprite('sMPriestR');
      if (this.sprite === 'sMPriestJumpL') this.setSprite('sMPriestL');
    }

    step(game) {
      this.commonParentStep(game);
      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      if (this.handleGenericLadder(game, selected, 'sMPriestR', 'sMPriestL', input)) {
        this.clampRoomBounds(game);
        return;
      }
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      if (selected) {
        if (!grounded && this.vspeed !== 0) {
          if (this.sprite === 'sMPriestR' || this.sprite === 'sMPriestRunR') this.setSprite('sMPriestJumpR');
          if (this.sprite === 'sMPriestL' || this.sprite === 'sMPriestRunL') this.setSprite('sMPriestJumpL');
        }
        if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown') && grounded && this.vspeed === 0) {
          this.vspeed -= 5;
        }
        if (this.vspeed < -1 && !input.isDown('ArrowUp')) this.vspeed = -0.5;

        if (input.isDown('ArrowLeft')) {
          if (this.sprite === 'sMPriestL' || this.sprite === 'sMPriestR' || this.sprite === 'sMPriestRunR') this.setSprite('sMPriestRunL');
          if (this.sprite === 'sMPriestJumpR') this.setSprite('sMPriestJumpL');
        } else {
          if (this.sprite === 'sMPriestRunL') this.setSprite('sMPriestL');
        }
        if (input.isDown('ArrowRight')) {
          if (this.sprite === 'sMPriestR' || this.sprite === 'sMPriestL' || this.sprite === 'sMPriestRunL') this.setSprite('sMPriestRunR');
          if (this.sprite === 'sMPriestJumpL') this.setSprite('sMPriestJumpR');
        } else {
          if (this.sprite === 'sMPriestRunR') this.setSprite('sMPriestR');
        }

        if (this.sprite === 'sMPriestRunR') Col.walkWithSlopes(game, this, 3);
        else if (this.sprite === 'sMPriestRunL') Col.walkWithSlopes(game, this, -3);
        else if (!grounded) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, 3);
          if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -3);
        }

        // Full Party Heal + Revive ('Z' or 'X' at 10 Energy)
        if (game.stats.priestEnergy >= game.stats.priestEnergyMax && (input.isPressed('KeyZ') || input.isPressed('KeyX'))) {
          window.SWAudio.play('sndHeal1');
          game.stats.priestEnergy = 0;
          game.healAllHeroes();
        }
      } else if (!this.dead) {
        if (this.sprite === 'sMPriestRunR') this.setSprite('sMPriestR');
        if (this.sprite === 'sMPriestRunL') this.setSprite('sMPriestL');
      }

      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);
      this.clampRoomBounds(game);

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex = (this.imageIndex + this.imageSpeed) % frames;
    }
  }

  // ==================== 7. DEMOLITIONER ====================
  class Demolitioner extends HeroBase {
    constructor(x, y) {
      super({
        key: 'demolitioner', name: 'Alchemist', slotIndex: 5,
        hpKey: 'demolitionerHp', hpMaxKey: 'demolitionerHpMax',
        x, y, baseSprite: 'sMDemolitionerR', baseMask: 'sMask'
      });
      this.keg = 1;
      this.touchkeg = 0;
    }

    onDie() {
      super.onDie();
    }

    onRevive() {
      super.onRevive();
      this.sprite = this.keg ? 'sMDemolitionerR' : 'sMDemolitionerNoBombR';
    }

    onLand() {
      if (this.dead) return;
      if (this.sprite === 'sMDemolitionerJumpR') this.setSprite('sMDemolitionerR');
      if (this.sprite === 'sMDemolitionerJumpL') this.setSprite('sMDemolitionerL');
      if (this.sprite === 'sMDemolitionerNoBombJumpR') this.setSprite('sMDemolitionerNoBombR');
      if (this.sprite === 'sMDemolitionerNoBombJumpL') this.setSprite('sMDemolitionerNoBombL');
    }

    step(game) {
      this.commonParentStep(game);
      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      if (this.handleGenericLadder(game, selected, this.keg ? 'sMDemolitionerR' : 'sMDemolitionerNoBombR', this.keg ? 'sMDemolitionerL' : 'sMDemolitionerNoBombL', input)) {
        this.clampRoomBounds(game);
        return;
      }
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);

      const activeKeg = game.kegs.find((k) => !k.destroyed);
      this.touchkeg = (activeKeg && Col.entitiesCollideAt(this, this.x, this.y, activeKeg, activeKeg.x, activeKeg.y)) ? 1 : 0;
      if (this.keg === 0 && !activeKeg) {
        this.keg = 1;
        if (this.sprite === 'sMDemolitionerNoBombR') this.setSprite('sMDemolitionerR');
        else if (this.sprite === 'sMDemolitionerNoBombL') this.setSprite('sMDemolitionerL');
        else if (this.sprite === 'sMDemolitionerNoBombRunR') this.setSprite('sMDemolitionerRunR');
        else if (this.sprite === 'sMDemolitionerNoBombRunL') this.setSprite('sMDemolitionerRunL');
        else if (this.sprite === 'sMDemolitionerNoBombJumpR') this.setSprite('sMDemolitionerJumpR');
        else if (this.sprite === 'sMDemolitionerNoBombJumpL') this.setSprite('sMDemolitionerJumpL');
      }

      if (selected) {
        if (!grounded && this.vspeed !== 0) {
          if (this.sprite === 'sMDemolitionerR' || this.sprite === 'sMDemolitionerRunR') this.setSprite('sMDemolitionerJumpR');
          if (this.sprite === 'sMDemolitionerL' || this.sprite === 'sMDemolitionerRunL') this.setSprite('sMDemolitionerJumpL');
          if (this.sprite === 'sMDemolitionerNoBombR' || this.sprite === 'sMDemolitionerNoBombRunR') this.setSprite('sMDemolitionerNoBombJumpR');
          if (this.sprite === 'sMDemolitionerNoBombL' || this.sprite === 'sMDemolitionerNoBombRunL') this.setSprite('sMDemolitionerNoBombJumpL');
        }
        if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown') && grounded && this.vspeed === 0) {
          this.vspeed -= 5;
        }
        if (this.vspeed < -1 && !input.isDown('ArrowUp')) this.vspeed = -0.5;

        if (input.isDown('ArrowLeft')) {
          if (this.sprite === 'sMDemolitionerL' || this.sprite === 'sMDemolitionerR' || this.sprite === 'sMDemolitionerRunR') this.setSprite('sMDemolitionerRunL');
          if (this.sprite === 'sMDemolitionerNoBombL' || this.sprite === 'sMDemolitionerNoBombR' || this.sprite === 'sMDemolitionerNoBombRunR') this.setSprite('sMDemolitionerNoBombRunL');
          if (this.sprite === 'sMDemolitionerJumpR') this.setSprite('sMDemolitionerJumpL');
          if (this.sprite === 'sMDemolitionerNoBombJumpR') this.setSprite('sMDemolitionerNoBombJumpL');
        } else {
          if (this.sprite === 'sMDemolitionerRunL') this.setSprite('sMDemolitionerL');
          if (this.sprite === 'sMDemolitionerNoBombRunL') this.setSprite('sMDemolitionerNoBombL');
        }

        if (input.isDown('ArrowRight')) {
          if (this.sprite === 'sMDemolitionerR' || this.sprite === 'sMDemolitionerL' || this.sprite === 'sMDemolitionerRunL') this.setSprite('sMDemolitionerRunR');
          if (this.sprite === 'sMDemolitionerNoBombR' || this.sprite === 'sMDemolitionerNoBombL' || this.sprite === 'sMDemolitionerNoBombRunL') this.setSprite('sMDemolitionerNoBombRunR');
          if (this.sprite === 'sMDemolitionerJumpL') this.setSprite('sMDemolitionerJumpR');
          if (this.sprite === 'sMDemolitionerNoBombJumpL') this.setSprite('sMDemolitionerNoBombJumpR');
        } else {
          if (this.sprite === 'sMDemolitionerRunR') this.setSprite('sMDemolitionerR');
          if (this.sprite === 'sMDemolitionerNoBombRunR') this.setSprite('sMDemolitionerNoBombR');
        }

        if (this.sprite === 'sMDemolitionerRunR') Col.walkWithSlopes(game, this, 2);
        else if (this.sprite === 'sMDemolitionerRunL') Col.walkWithSlopes(game, this, -2);
        else if (this.sprite === 'sMDemolitionerNoBombRunR') Col.walkWithSlopes(game, this, 3);
        else if (this.sprite === 'sMDemolitionerNoBombRunL') Col.walkWithSlopes(game, this, -3);
        else if (!grounded) {
          const airSpd = this.keg === 1 ? 2 : 3;
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, airSpd);
          if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -airSpd);
        }

        // X = Drop / Pickup / Detonate Keg (strictly 1 keg active at a time)
        if (input.isPressed('KeyX')) {
          if (this.keg === 0) {
            if (activeKeg && !activeKeg.exploding) {
              if (this.touchkeg === 1) {
                activeKeg.destroyed = true;
                this.keg = 1;
                this.setSprite(this.left ? 'sMDemolitionerL' : 'sMDemolitionerR');
              } else {
                activeKeg.detonate(game);
              }
            }
          } else if (!activeKeg) {
            this.keg = 0;
            this.setSprite(this.left ? 'sMDemolitionerNoBombL' : 'sMDemolitionerNoBombR');
            game.kegs.push(new Ent.Keg(this.x, this.y));
          }
        }

        // Z = Throw Bomb (max 3 active unless cheats)
        if (input.isPressed('KeyZ')) {
          const activeBombs = game.projectiles.filter((p) => p instanceof Ent.Bomb && !p.destroyed).length;
          if (activeBombs < 3 || game.cheatAbilities) {
            game.projectiles.push(new Ent.Bomb(this.x + 16, this.y + 16, this.left ? -4 : 4));
          }
        }
      } else if (!this.dead) {
        if (this.sprite === 'sMDemolitionerRunR') this.setSprite('sMDemolitionerR');
        if (this.sprite === 'sMDemolitionerRunL') this.setSprite('sMDemolitionerL');
        if (this.sprite === 'sMDemolitionerNoBombRunR') this.setSprite('sMDemolitionerNoBombR');
        if (this.sprite === 'sMDemolitionerNoBombRunL') this.setSprite('sMDemolitionerNoBombL');
      }

      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);
      this.clampRoomBounds(game);

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex = (this.imageIndex + this.imageSpeed) % frames;
    }
  }

  // ==================== 8. WOODSMAN (EASTER EGG HERO 8) ====================
  class Woodsman extends HeroBase {
    constructor(x, y) {
      super({
        key: 'woodsman', name: 'Woodsman', slotIndex: 2,
        hpKey: 'woodsmanHp', hpMaxKey: 'woodsmanHpMax',
        x, y, baseSprite: 'sMWoodsmanR', baseMask: 'sMask'
      });
      this.attk = 0;
    }

    onDie() {
      super.onDie();
      this.attk = 0;
    }

    onLand() {
      if (this.dead) return;
      if (this.sprite === 'sMWoodsmanJumpR') this.setSprite('sMWoodsmanR');
      if (this.sprite === 'sMWoodsmanJumpL') this.setSprite('sMWoodsmanL');
    }

    step(game) {
      this.commonParentStep(game);
      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      if (this.handleGenericLadder(game, selected, 'sMWoodsmanR', 'sMWoodsmanL', input)) {
        this.attk = 0;
        this.imageSpeed = 0.3;
        this.mask = 'sMask';
        this.clampRoomBounds(game);
        return;
      }
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);
        const spd = 3;

      if (selected) {
        if (!grounded && this.vspeed !== 0 && this.attk === 0) {
          if (this.sprite === 'sMWoodsmanR' || this.sprite === 'sMWoodsmanRunR') this.setSprite('sMWoodsmanJumpR');
          if (this.sprite === 'sMWoodsmanL' || this.sprite === 'sMWoodsmanRunL') this.setSprite('sMWoodsmanJumpL');
        }
        if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown') && grounded && this.vspeed === 0) {
          this.vspeed -= 5;
        }
        if (this.vspeed < -1 && !input.isDown('ArrowUp')) this.vspeed = -0.5;

        if (this.attk === 0) {
          if (input.isDown('ArrowLeft')) {
            if (this.sprite === 'sMWoodsmanL' || this.sprite === 'sMWoodsmanR' || this.sprite === 'sMWoodsmanRunR' || this.sprite === 'sMWoodsmanRollR') this.setSprite('sMWoodsmanRunL');
            if (this.sprite === 'sMWoodsmanJumpR') this.setSprite('sMWoodsmanJumpL');
            if (this.sprite === 'sMWoodsmanDuckL' || this.sprite === 'sMWoodsmanDuckR' || this.sprite === 'sMWoodsmanDuckingL' || this.sprite === 'sMWoodsmanDuckingR') {
              this.setSprite('sMWoodsmanRollL', true);
            }
          } else {
            if (this.sprite === 'sMWoodsmanRunL') this.setSprite('sMWoodsmanL');
          }
          if (input.isDown('ArrowRight')) {
            if (this.sprite === 'sMWoodsmanR' || this.sprite === 'sMWoodsmanL' || this.sprite === 'sMWoodsmanRunL' || this.sprite === 'sMWoodsmanRollL') this.setSprite('sMWoodsmanRunR');
            if (this.sprite === 'sMWoodsmanJumpL') this.setSprite('sMWoodsmanJumpR');
            if (this.sprite === 'sMWoodsmanDuckR' || this.sprite === 'sMWoodsmanDuckL' || this.sprite === 'sMWoodsmanRollL' || this.sprite === 'sMWoodsmanDuckingR' || this.sprite === 'sMWoodsmanDuckingL') {
              this.setSprite('sMWoodsmanRollR', true);
            }
          } else {
            if (this.sprite === 'sMWoodsmanRunR') this.setSprite('sMWoodsmanR');
          }
        } else {
          if (input.isDown('ArrowLeft') && this.sprite === 'sMWoodsmanAttk1R') this.setSprite('sMWoodsmanAttk1L');
          else if (input.isDown('ArrowRight') && this.sprite === 'sMWoodsmanAttk1L') this.setSprite('sMWoodsmanAttk1R');
        }

        // Duck (can cancel attack into duck anytime on ground)
        if (input.isDown('ArrowDown') && grounded) {
          if (this.sprite === 'sMWoodsmanR' || this.sprite === 'sMWoodsmanRunR' || this.sprite === 'sMWoodsmanAttk1R' || this.sprite === 'sMWoodsmanUnDuckingR') {
            this.attk = 0; this.imageSpeed = 0.3;
            this.setSprite('sMWoodsmanDuckingR', true);
            this.mask = 'sMaskDuck';
          }
          if (this.sprite === 'sMWoodsmanL' || this.sprite === 'sMWoodsmanRunL' || this.sprite === 'sMWoodsmanAttk1L' || this.sprite === 'sMWoodsmanUnDuckingL') {
            this.attk = 0; this.imageSpeed = 0.3;
            this.setSprite('sMWoodsmanDuckingL', true);
            this.mask = 'sMaskDuck';
          }
        }
        if (!input.isDown('ArrowDown')) {
          if (this.sprite === 'sMWoodsmanDuckR' || this.sprite === 'sMWoodsmanDuckingR') {
            this.setSprite('sMWoodsmanUnDuckingR', true);
            this.mask = 'sMask';
          }
          if (this.sprite === 'sMWoodsmanDuckL' || this.sprite === 'sMWoodsmanDuckingL') {
            this.setSprite('sMWoodsmanUnDuckingL', true);
            this.mask = 'sMask';
          }
        }

        if (this.sprite === 'sMWoodsmanRunR' || this.sprite === 'sMWoodsmanRollR') Col.walkWithSlopes(game, this, spd);
        else if (this.sprite === 'sMWoodsmanRunL' || this.sprite === 'sMWoodsmanRollL') Col.walkWithSlopes(game, this, -spd);
        else if (grounded && (this.sprite === 'sMWoodsmanAttk1R' || this.sprite === 'sMWoodsmanAttk1L')) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, spd * 0.75);
          else if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -spd * 0.75);
        } else if (!grounded) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, spd);
          if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -spd);
        }

        // Z = Heavy Axe Cleave (2 dmg + breaks cracked blocks)
        if (input.isPressed('KeyZ') && this.attk === 0) {
          this.attk = 1;
          this.setSprite(this.left ? 'sMWoodsmanAttk1L' : 'sMWoodsmanAttk1R', true);
          this.imageSpeed = 0.35;
          window.SWAudio.play('sndSwordSwing');
        }

        // Active Grapple Hook check (Woodsman can cancel with X or jump)
        if (this.activeHook && this.activeHook.destroyed) this.activeHook = null;
        if (this.activeHook && this.activeHook.state === 'latched') {
          this.setSprite(this.left ? 'sMWoodsmanSetL' : 'sMWoodsmanSetR');
          if (input.isPressed('KeyX')) {
            this.activeHook.destroyed = true;
            this.activeHook = null;
          } else {
            this.clampRoomBounds(game);
            this.imageIndex = (this.imageIndex + this.imageSpeed) % getSpriteFrames(this.sprite);
            return;
          }
        }

        // X = Up+X fires Grappling Hook; X alone builds/recycles Wooden Crate
        if (input.isPressed('KeyX') && input.isDown('ArrowUp')) {
          if (this.activeHook) {
            this.activeHook.destroyed = true;
            this.activeHook = null;
          } else {
            const tx = this.x + 16 + (this.left ? -140 : 140);
            const ty = this.y + 16 - 140;
            this.activeHook = new Ent.GrappleHook(this.x + 16, this.y + 12, tx, ty, this);
            game.projectiles.push(this.activeHook);
          }
        } else if (input.isPressed('KeyX')) {
          // Check if standing near an existing crate to recycle
          const nearby = game.woodBoxes.find((wb) => !wb.destroyed && Math.hypot(wb.x - this.x, wb.y - this.y) < 38);
          if (nearby) {
            nearby.destroyed = true;
            game.stats.woodsmanEnergy = Math.min(game.stats.woodsmanEnergyMax, game.stats.woodsmanEnergy + 2);
            window.SWAudio.play('sndSwish');
            game.effects.push(new Ent.FloatingText(nearby.x + 16, nearby.y, 'Crate Recycled', '#e6b87d', 28));
          } else if (game.stats.woodsmanEnergy >= 3 || game.cheatAbilities) {
            const boxX = Math.max(0, Math.min(game.room.w - 32, Math.round((this.x + (this.left ? -28 : 28)) / 16) * 16));
            const boxY = Math.round(this.y / 16) * 16;
            const probe = { x: boxX, y: boxY, mask: 'sWoodBox', maskIsRect: true };
            if (Col.placeFree(game, probe, boxX, boxY) && !Col.entitiesCollideAt(this, this.x, this.y, probe, boxX, boxY)) {
              if (!game.cheatAbilities) game.stats.woodsmanEnergy -= 3;
              if (game.woodBoxes.length >= 3) {
                const oldest = game.woodBoxes.shift();
                if (oldest) oldest.destroyed = true;
              }
              game.woodBoxes.push(new Ent.WoodBox(boxX, boxY));
              window.SWAudio.play('sndOgreLand', 0.55);
              for (let i = 0; i < 6; i++) {
                game.effects.push(new Ent.Particle(boxX + 16, boxY + 16, (Math.random() - 0.5) * 2.5, -1 - Math.random() * 1.5, '#c98542', 12, 2, 0.1));
              }
            }
          }
        }
      } else if (!this.dead) {
        if (this.sprite === 'sMWoodsmanRunR') this.setSprite('sMWoodsmanR');
        if (this.sprite === 'sMWoodsmanRunL') this.setSprite('sMWoodsmanL');
      }

      if (!this.dead && this.attk === 1 && this.imageIndex > 1) {
        if (this.sprite === 'sMWoodsmanAttk1R') {
          game.projectiles.push(new Ent.SwordsmanAttk(this.x + 6, this.y, 6, this));
          this.attk = 2;
        } else if (this.sprite === 'sMWoodsmanAttk1L') {
          const a = new Ent.SwordsmanAttk(this.x - 24, this.y, 6, this);
          a.sprite = 'sEAttkL';
          a.mask = 'sEAttkL';
          game.projectiles.push(a);
          this.attk = 2;
        }
      }

      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);
      this.clampRoomBounds(game);

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        if (this.sprite === 'sMWoodsmanAttk1R') { this.attk = 0; this.imageSpeed = 0.3; this.setSprite('sMWoodsmanR', true); }
        else if (this.sprite === 'sMWoodsmanAttk1L') { this.attk = 0; this.imageSpeed = 0.3; this.setSprite('sMWoodsmanL', true); }
        else if (this.sprite === 'sMWoodsmanDuckingR') this.setSprite('sMWoodsmanDuckR', true);
        else if (this.sprite === 'sMWoodsmanDuckingL') this.setSprite('sMWoodsmanDuckL', true);
        else if (this.sprite === 'sMWoodsmanUnDuckingR') this.setSprite('sMWoodsmanR', true);
        else if (this.sprite === 'sMWoodsmanUnDuckingL') this.setSprite('sMWoodsmanL', true);
        else if (this.sprite === 'sMWoodsmanRollR') {
          this.setSprite(input.isDown('ArrowDown') && selected ? 'sMWoodsmanDuckR' : 'sMWoodsmanR', true);
          if (!input.isDown('ArrowDown') || !selected) this.mask = 'sMask';
        }
        else if (this.sprite === 'sMWoodsmanRollL') {
          this.setSprite(input.isDown('ArrowDown') && selected ? 'sMWoodsmanDuckL' : 'sMWoodsmanL', true);
          if (!input.isDown('ArrowDown') || !selected) this.mask = 'sMask';
        }
        else this.imageIndex %= frames;
      }
    }
  }

  // ==================== 9. LEADER (EASTER EGG HERO 9) ====================
  class Leader extends HeroBase {
    constructor(x, y) {
      super({
        key: 'leader', name: 'Leader', slotIndex: 8,
        hpKey: 'leaderHp', hpMaxKey: 'leaderHpMax',
        x, y, baseSprite: 'sMLeaderR', baseMask: 'sMask'
      });
      this.attk = 0;
      this.combo = 0;
    }

    onDie() {
      super.onDie();
      this.attk = 0;
      this.combo = 0;
    }

    onLand() {
      if (this.dead) return;
      if (this.sprite === 'sMLeaderJumpR') this.setSprite('sMLeaderR');
      if (this.sprite === 'sMLeaderJumpL') this.setSprite('sMLeaderL');
    }

    step(game) {
      this.commonParentStep(game);
      const { selected, input } = this.resolveControl(game);
      this.handleOneWayDrop(game, selected, input);
      if (this.handleGenericLadder(game, selected, 'sMLeaderR', 'sMLeaderL', input)) {
        this.attk = 0;
        this.combo = 0;
        this.imageSpeed = 0.3;
        this.mask = 'sMask';
        this.clampRoomBounds(game);
        return;
      }
      const grounded = !Col.placeFree(game, this, this.x, this.y + 1);
        const spd = 3.2;

      if (selected) {
        if (!grounded && this.vspeed !== 0 && this.attk === 0) {
          if (this.sprite === 'sMLeaderR' || this.sprite === 'sMLeaderRunR') this.setSprite('sMLeaderJumpR');
          if (this.sprite === 'sMLeaderL' || this.sprite === 'sMLeaderRunL') this.setSprite('sMLeaderJumpL');
        }
        if (input.isPressed('ArrowUp') && !input.isDown('ArrowDown') && grounded && this.vspeed === 0) {
          this.vspeed -= 5;
        }
        if (this.vspeed < -1 && !input.isDown('ArrowUp')) this.vspeed = -0.5;

        if (this.attk === 0) {
          if (input.isDown('ArrowLeft')) {
            if (this.sprite === 'sMLeaderL' || this.sprite === 'sMLeaderR' || this.sprite === 'sMLeaderRunR' || this.sprite === 'sMLeaderRollR') this.setSprite('sMLeaderRunL');
            if (this.sprite === 'sMLeaderJumpR') this.setSprite('sMLeaderJumpL');
            if (this.sprite === 'sMLeaderDuckL' || this.sprite === 'sMLeaderDuckR' || this.sprite === 'sMLeaderDuckingL' || this.sprite === 'sMLeaderDuckingR') {
              this.setSprite('sMLeaderRollL', true);
            }
          } else {
            if (this.sprite === 'sMLeaderRunL') this.setSprite('sMLeaderL');
          }
          if (input.isDown('ArrowRight')) {
            if (this.sprite === 'sMLeaderR' || this.sprite === 'sMLeaderL' || this.sprite === 'sMLeaderRunL' || this.sprite === 'sMLeaderRollL') this.setSprite('sMLeaderRunR');
            if (this.sprite === 'sMLeaderJumpL') this.setSprite('sMLeaderJumpR');
            if (this.sprite === 'sMLeaderDuckR' || this.sprite === 'sMLeaderDuckL' || this.sprite === 'sMLeaderRollL' || this.sprite === 'sMLeaderDuckingR' || this.sprite === 'sMLeaderDuckingL') {
              this.setSprite('sMLeaderRollR', true);
            }
          } else {
            if (this.sprite === 'sMLeaderRunR') this.setSprite('sMLeaderR');
          }
        } else {
          if (input.isDown('ArrowLeft')) {
            if (this.sprite === 'sMLeaderAttk1R') this.setSprite('sMLeaderAttk1L');
            else if (this.sprite === 'sMLeaderAttk2R') this.setSprite('sMLeaderAttk2L');
          } else if (input.isDown('ArrowRight')) {
            if (this.sprite === 'sMLeaderAttk1L') this.setSprite('sMLeaderAttk1R');
            else if (this.sprite === 'sMLeaderAttk2L') this.setSprite('sMLeaderAttk2R');
          }
        }

        // Duck (can cancel attack into duck anytime on ground)
        if (input.isDown('ArrowDown') && grounded) {
          if (this.sprite === 'sMLeaderR' || this.sprite === 'sMLeaderRunR' || this.sprite === 'sMLeaderAttk1R' || this.sprite === 'sMLeaderAttk2R' || this.sprite === 'sMLeaderUnDuckingR') {
            this.attk = 0; this.combo = 0; this.imageSpeed = 0.3;
            this.setSprite('sMLeaderDuckingR', true);
            this.mask = 'sMaskDuck';
          }
          if (this.sprite === 'sMLeaderL' || this.sprite === 'sMLeaderRunL' || this.sprite === 'sMLeaderAttk1L' || this.sprite === 'sMLeaderAttk2L' || this.sprite === 'sMLeaderUnDuckingL') {
            this.attk = 0; this.combo = 0; this.imageSpeed = 0.3;
            this.setSprite('sMLeaderDuckingL', true);
            this.mask = 'sMaskDuck';
          }
        }
        if (!input.isDown('ArrowDown')) {
          if (this.sprite === 'sMLeaderDuckR' || this.sprite === 'sMLeaderDuckingR') {
            this.setSprite('sMLeaderUnDuckingR', true);
            this.mask = 'sMask';
          }
          if (this.sprite === 'sMLeaderDuckL' || this.sprite === 'sMLeaderDuckingL') {
            this.setSprite('sMLeaderUnDuckingL', true);
            this.mask = 'sMask';
          }
        }

        if (this.sprite === 'sMLeaderRunR' || this.sprite === 'sMLeaderRollR') Col.walkWithSlopes(game, this, spd);
        else if (this.sprite === 'sMLeaderRunL' || this.sprite === 'sMLeaderRollL') Col.walkWithSlopes(game, this, -spd);
        else if (grounded && (
          this.sprite === 'sMLeaderAttk1R' || this.sprite === 'sMLeaderAttk1L' ||
          this.sprite === 'sMLeaderAttk2R' || this.sprite === 'sMLeaderAttk2L'
        )) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, spd * 0.75);
          else if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -spd * 0.75);
        } else if (!grounded) {
          if (input.isDown('ArrowRight')) Col.walkWithSlopes(game, this, spd);
          if (input.isDown('ArrowLeft')) Col.walkWithSlopes(game, this, -spd);
        }

        // Z = Royal Command Strike (2-hit wide combo)
        if (input.isPressed('KeyZ')) {
          if (this.attk === 0) {
            this.attk = 1;
            this.setSprite(this.left ? 'sMLeaderAttk1L' : 'sMLeaderAttk1R', true);
            this.imageSpeed = 0.4;
            window.SWAudio.play('sndSwordSwing');
          } else if (this.sprite === 'sMLeaderAttk1R' || this.sprite === 'sMLeaderAttk1L') {
            this.combo = 1;
          }
        }

        // X = Rally Cry (costs 5 Energy: +2 HP heal to living heroes, 8s party damage/speed buff, shockwave!)
        if (input.isPressed('KeyX') && (game.stats.leaderEnergy >= 5 || game.cheatAbilities)) {
          if (!game.cheatAbilities) game.stats.leaderEnergy -= 5;
          window.SWAudio.play('sndHeal1');
          game.rallyTimer = 240; // HUD timer
          game.shake(6, 5);
          game.effects.push(new Ent.FloatingText(this.x + 16, this.y - 12, 'RALLY CRY! (+DMG/+SPD)', '#ffd700', 55));
          // Heal living heroes +2 HP
          const s = game.stats;
          for (const h of game.heroes) {
            if (!h.dead && Math.hypot(h.x + (h.key === 'ogre' ? 32 : 16) - (this.x + 16), h.y + (h.key === 'ogre' ? 32 : 16) - (this.y + 16)) <= 160 &&
                !Col.collisionLineSolid(game, this.x + 16, this.y + 16, h.x + (h.key === 'ogre' ? 32 : 16), h.y + (h.key === 'ogre' ? 32 : 16))) {
              h.rallyTicks = 240;
              s[h.hpKey] = Math.min(s[h.hpMaxKey], s[h.hpKey] + 2);
              for (let i = 0; i < 8; i++) {
                const ang = (Math.PI * 2 * i) / 8;
                game.effects.push(new Ent.Particle(h.x + 16, h.y + 16, Math.cos(ang) * 2, Math.sin(ang) * 2 - 0.6, '#ffd700', 18, 2, 0.03));
              }
            }
          }
          // Knock back nearby enemies
          for (const e of game.enemies) {
            if (!e.dead && Math.hypot(e.x - this.x, e.y - this.y) < 110) {
              e.vspeed = -2.5;
              e.hspeed = e.x >= this.x ? 3 : -3;
            }
          }
        }
      } else if (!this.dead) {
        if (this.sprite === 'sMLeaderRunR') this.setSprite('sMLeaderR');
        if (this.sprite === 'sMLeaderRunL') this.setSprite('sMLeaderL');
      }

      if (!this.dead && this.attk === 1 && this.imageIndex > 1) {
        if (this.sprite === 'sMLeaderAttk1R' || this.sprite === 'sMLeaderAttk2R') {
          game.projectiles.push(new Ent.SwordsmanAttk(this.x + 6, this.y, 7, this));
          this.attk = 2;
        } else if (this.sprite === 'sMLeaderAttk1L' || this.sprite === 'sMLeaderAttk2L') {
          const a = new Ent.SwordsmanAttk(this.x - 24, this.y, 7, this);
          a.sprite = 'sEAttkL';
          a.mask = 'sEAttkL';
          game.projectiles.push(a);
          this.attk = 2;
        }
      }

      if (this.sprite.endsWith('R')) this.left = 0;
      else if (this.sprite.endsWith('L')) this.left = 1;

      this.gravity = Col.placeFree(game, this, this.x, this.y + 1) ? 0.3 : 0;
      Col.stepPhysics(game, this, true);
      this.clampRoomBounds(game);

      const frames = getSpriteFrames(this.sprite);
      this.imageIndex += this.imageSpeed;
      if (this.imageIndex >= frames) {
        if ((this.sprite === 'sMLeaderAttk1R' || this.sprite === 'sMLeaderAttk1L') && this.combo === 1) {
          this.combo = 0;
          this.attk = 1;
          this.setSprite(this.left ? 'sMLeaderAttk2L' : 'sMLeaderAttk2R', true);
          window.SWAudio.play('sndSwordSwing');
        } else if (this.sprite === 'sMLeaderAttk1R' || this.sprite === 'sMLeaderAttk2R') {
          this.attk = 0; this.combo = 0; this.imageSpeed = 0.3; this.setSprite('sMLeaderR', true);
        } else if (this.sprite === 'sMLeaderAttk1L' || this.sprite === 'sMLeaderAttk2L') {
          this.attk = 0; this.combo = 0; this.imageSpeed = 0.3; this.setSprite('sMLeaderL', true);
        } else if (this.sprite === 'sMLeaderDuckingR') {
          this.setSprite('sMLeaderDuckR', true);
        } else if (this.sprite === 'sMLeaderDuckingL') {
          this.setSprite('sMLeaderDuckL', true);
        } else if (this.sprite === 'sMLeaderUnDuckingR') {
          this.setSprite('sMLeaderR', true);
        } else if (this.sprite === 'sMLeaderUnDuckingL') {
          this.setSprite('sMLeaderL', true);
        } else if (this.sprite === 'sMLeaderRollR') {
          this.setSprite(input.isDown('ArrowDown') && selected ? 'sMLeaderDuckR' : 'sMLeaderR', true);
          if (!input.isDown('ArrowDown') || !selected) this.mask = 'sMask';
        } else if (this.sprite === 'sMLeaderRollL') {
          this.setSprite(input.isDown('ArrowDown') && selected ? 'sMLeaderDuckL' : 'sMLeaderL', true);
          if (!input.isDown('ArrowDown') || !selected) this.mask = 'sMask';
        } else {
          this.imageIndex %= frames;
        }
      }
    }
  }

  window.SWHeroes = {
    Swordsman,
    Archer,
    Defender,
    Ogre,
    Wizard,
    Priest,
    Demolitioner,
    Woodsman,
    Leader
  };
})();
