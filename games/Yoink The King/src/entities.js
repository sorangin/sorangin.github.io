(function () {
  "use strict";

  const YTK = (window.YTK = window.YTK || {});
  const P = YTK.physics;

  function choose(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randRange(a, b) {
    return a + Math.random() * (b - a);
  }

  function boxDistToBox(a, b) {
    const dx = a.right < b.left ? b.left - a.right : b.right < a.left ? a.left - b.right : 0;
    const dy = a.bottom < b.top ? b.top - a.bottom : b.bottom < a.top ? a.top - b.bottom : 0;
    return Math.hypot(dx, dy);
  }

  function boxDistToPoint(a, px, py) {
    const dx = px < a.left ? a.left - px : px > a.right ? px - a.right : 0;
    const dy = py < a.top ? a.top - py : py > a.bottom ? py - a.bottom : 0;
    return Math.hypot(dx, dy);
  }

  function pointDirDeg(x1, y1, x2, y2) {
    // GM point_direction: 0=right, 90=up, 180=left, 270=down
    const deg = (-Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    return ((deg % 360) + 360) % 360;
  }

  function advanceSpriteAnim(ent, onEnd) {
    const sp = window.YTK_DATA.sprites[ent.sprite];
    if (!sp || sp.frames.length <= 1) return;
    const len = sp.frames.length;
    if (ent.animHold) {
      ent.imageIndex = len - 1;
      return;
    }
    const fps = sp.spdType === 1 ? sp.spd * 60 : sp.spd;
    const delta = (fps / 60) * ent.imageSpeed;
    if (delta === 0) return;
    ent.imageIndex += delta;
    if (ent.imageIndex >= len) {
      if (onEnd) {
        onEnd();
      }
      const spNow = window.YTK_DATA.sprites[ent.sprite];
      if (!spNow) return;
      if (ent.animHold) {
        ent.imageIndex = spNow.frames.length - 1;
      } else if (ent.sprite === sp.name || spNow === sp) {
        ent.imageIndex = ent.imageIndex % spNow.frames.length;
      }
    }
  }

  function setSprite(ent, newSprite, resetIndex = false) {
    if (ent.sprite !== newSprite) {
      ent.sprite = newSprite;
      ent.animHold = false;
      if (resetIndex) {
        ent.imageIndex = 0;
      } else {
        const sp = window.YTK_DATA.sprites[newSprite];
        if (sp && ent.imageIndex >= sp.frames.length) {
          ent.imageIndex = 0;
        }
      }
    }
  }

  function mapSprite(ent, ...pairsAndTarget) {
    const target = pairsAndTarget[pairsAndTarget.length - 1];
    for (let i = 0; i < pairsAndTarget.length - 1; i++) {
      if (ent.sprite === pairsAndTarget[i]) {
        setSprite(ent, target);
        return true;
      }
    }
    return false;
  }

  // =========================================================================
  // PLAYER CHARACTERS (oMSM & oMArcher)
  // =========================================================================
  class Player {
    constructor(kind, x, y, opts = {}) {
      this.kind = kind; // "oMSM" | "oMArcher" | "oMRogue" | "oMMage"
      this.castle = opts.castle || "left"; // "left" (Red) | "right" (Blue)
      this.team = this.castle === "right" ? 2 : 1;
      this.slot = opts.slot != null ? opts.slot : 0; // 0..3 inside this castle
      this.id = opts.id || `${this.castle === "right" ? "R" : "L"}${this.slot}`;
      this.ownerId = null; // PlayerSlot.id when claimed, null when free
      this.x = x;
      this.y = y;
      this.xprev = x;
      this.yprev = y;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0;
      this.right = this.castle === "right" ? -1 : 1;
      this.spd = kind === "oMRogue" ? 7 : 6;
      this.hor = 0;
      this.ver = 0;
      this.burden = 0;
      this.dead = 0;
      this.hurt = 0;
      this.hurtTimer = -1;
      this.climb = false;
      this.auto = false;
      this.clickable = false;
      this.touchDirt = false;
      this.maskSprite = "sMask";
      this.isMSMFamily = kind === "oMSM" || kind === "oMMage";
      this.sprite = this.isMSMFamily ? "sMSM" : "sMArch";
      this.imageIndex = 0;
      this.imageSpeed = 1;
      this.animHold = false;
      this.depth = -100;
      this.ridingBlimp = null;
      this.isP2 = false;

      // Independent per-unit stats (fixes custom teams like 4 Swordsmen sharing one HP pool!)
      this.hpMax = kind === "oMSM" ? 4 : 3;
      this.hp = this.hpMax;
      this.engMax = kind === "oMSM" ? 300 : kind === "oMRogue" ? 200 : 0;
      this.eng = this.engMax;
      this.engRecover = 0;
      this.manaMax = kind === "oMMage" ? 100 : 0;
      this.mana = this.manaMax;
      this.xp = 0;
      this.xpMax = 15;
      this.lvl = 1;
      this.respawnTimer = 0;
      this.imgSpd = 1;

      // Swordsman state
      this.attk = 0;
      this.combo = 0;
      this.move = 0;
      this.quickstep = 0;
      this.quickstepL = 0;
      this.quickstepR = 0;
      this.quickstepInputTimer = -1;
      this.quickstepMoveTimer = -1;
      this.quickstepCooldownTimer = -1;
      this.engRecoverTimer = -1;

      // Archer state (per-unit!)
      this.arrow = -1; // -1 locked, 0 normal, 1 fire
      this.arm = 0;
      this.aim = 0;
      this.archCharge = 0;
      this.archCharge2 = 0;
      this.archChargeMax = 0.5;

      // Rogue (Grappler) & Mage (Pyromancer) state
      this.grapple = null;
      this.grappleCooldown = 0;
      this.mageCooldown = 0;
      this.gustCooldown = 0;
      this.mageCharge = 0;
      this.mageCharging = false;

      // Net trap state (caught by oENet net-throwing footman)
      this.netTrapped = 0; // remaining attack slashes needed to break free (0 = free)
      this.netTimer = 0; // safety auto-expire timer
    }

    getSpawnPos(world) {
      const slot = this.slot || 0;
      if (this.castle === "right") {
        return { x: 3825 + slot * 36, y: 1015 };
      }
      return { x: 575 - slot * 36, y: 1015 };
    }

    takeDamage(world, amount, force = false) {
      if (this.dead !== 0) return;
      if (!force && this.hurt !== 0) return;
      this.hp = Math.max(0, this.hp - amount);
      this.hurt = 1;
      this.hurtTimer = 30;
    }

    gainXp(amount) {
      if (this.lvl >= 5) return;
      this.xp += amount;
      if (this.xp >= this.xpMax) {
        YTK.audio.playSfx("sndLevelUp");
        this.xp -= this.xpMax;
        this.lvl += 1;
        this.xpMax = 15 + (this.lvl - 1) * 5;
        if (this.kind === "oMSM") {
          if (this.lvl === 3 || this.lvl === 5) this.hpMax += 1;
          this.engMax += 30;
          this.eng = this.engMax;
          this.imgSpd += 0.1;
        } else if (this.kind === "oMArcher") {
          if (this.lvl < 5) this.archChargeMax += 0.2;
          if (this.lvl === 5) this.archCharge2 = 2;
        } else if (this.kind === "oMRogue") {
          this.engMax += 30;
          this.eng = this.engMax;
          this.spd = 7 + (this.lvl - 1) * 0.3;
        } else if (this.kind === "oMMage") {
          this.manaMax += 20;
          this.mana = this.manaMax;
        }
        this.hp = this.hpMax;
      }
    }

    getBox(nx = this.x, ny = this.y) {
      return P.getSpriteBox(this.maskSprite, nx, ny, 1, 1);
    }

    step(world) {
      const inp = world.getUnitInput(this);
      const g = world.g;
      this.xprev = this.x;
      this.yprev = this.y;

      // Timers
      if (this.hurtTimer > 0) {
        this.hurtTimer--;
        if (this.hurtTimer === 0) {
          this.hurt = 0;
          this.hurtTimer = -1;
        }
      }
      if (this.quickstepInputTimer > 0) {
        this.quickstepInputTimer--;
        if (this.quickstepInputTimer === 0) {
          this.quickstepL = 0;
          this.quickstepR = 0;
          this.quickstepInputTimer = -1;
        }
      }
      if (this.engRecoverTimer > 0) {
        this.engRecoverTimer--;
        if (this.engRecoverTimer === 0) {
          this.engRecover = 1;
          this.engRecoverTimer = -1;
        }
      }
      if (this.quickstepMoveTimer > 0) {
        this.quickstepMoveTimer--;
        if (this.quickstepMoveTimer === 0) {
          this.hspeed = 0;
          this.quickstepMoveTimer = -1;
        }
      }
      if (this.quickstepCooldownTimer > 0) {
        this.quickstepCooldownTimer--;
        if (this.quickstepCooldownTimer === 0) {
          this.quickstep = 0;
          this.quickstepCooldownTimer = -1;
        }
      }

      if (this.grappleCooldown > 0) this.grappleCooldown--;
      if (this.mageCooldown > 0) this.mageCooldown--;
      if (this.gustCooldown > 0) this.gustCooldown--;
      if (this.respawnTimer > 0) this.respawnTimer--;

      // Passive stamina & mana regeneration (per-unit)
      if (this.dead === 0) {
        if (this.kind === "oMSM" && this.engRecover === 1 && this.eng < this.engMax) {
          this.eng = Math.min(this.engMax, this.eng + 1);
          if (this.eng >= this.engMax) this.engRecover = 0;
        }
        if (this.kind === "oMSM" && this.eng < this.engPrev) {
          // Reset recovery delay if stamina was spent again mid-recovery
          this.engRecover = 0;
          this.engRecoverTimer = 100;
        }
        this.engPrev = this.eng;
        if (this.kind === "oMRogue" && this.eng < this.engMax) {
          this.eng = Math.min(this.engMax, this.eng + 0.65);
        }
        if (this.kind === "oMMage" && this.mana < this.manaMax) {
          this.mana = Math.min(this.manaMax, this.mana + 0.22 + (this.lvl - 1) * 0.04);
        }
      }

      // Per-unit Death & Respawn checks
      if (this.hp <= 0 && this.dead === 0) {
        setSprite(this, this.isMSMFamily ? "sMSMDead" : "sMArchDead", true);
        this.dead = 1;
        this.hspeed = 0;
        this.attk = 0;
        this.combo = 0;
        this.quickstep = 0;
        this.grapple = null;
        this.mageCharging = false;
        this.mageCharge = 0;
        this.aim = 0;
        this.netTrapped = 0;
        this.netTimer = 0;
        this.archCharge = 0;
        this.archCharge2 = this.lvl >= 5 ? 2 : 0;
        this.maskSprite = this.sprite;
        for (const p of world.playerProjectiles) {
          if (p.sprite === "sAttkMask" && p.attktype === 3 && p.ownerUnit === this) p.destroy = true;
        }
        YTK.audio.playSfx(this.isMSMFamily ? "sndSMDead" : "sndArchDead");
        this.respawnTimer = 1200;
      }
      if (this.respawnTimer === 0 && this.dead === 1) {
        const sp = this.getSpawnPos(world);
        this.x = sp.x;
        this.y = sp.y;
        this.vspeed = 0;
        this.hspeed = 0;
        this.hp = this.hpMax;
        this.eng = this.engMax;
        this.mana = this.manaMax;
        this.dead = 0;
        this.hurt = 0;
        this.right = this.castle === "right" ? -1 : 1;
        this.maskSprite = "sMask";
        setSprite(this, this.isMSMFamily ? "sMSM" : "sMArch", true);
      }

      // Burden when carrying enemy King
      const carryingB = g.captureB === 1 && world.kingB && world.kingB.track === this;
      const carryingR = g.captureR === 1 && world.kingR && world.kingR.track === this;
      if (carryingB || carryingR) {
        this.burden = this.kind === "oMRogue" ? 1 : 2;
      } else {
        this.burden = 0;
      }

      // Ride blimp basket (follows blimp horizontally even while jumping inside, and draws behind blimp)
      const isClimbSprite = this.sprite === "sMSMClimb" || this.sprite === "sMArchClimb";
      const supportingBlimp =
        this.dead === 0 && !isClimbSprite
          ? world.phys.findSupportingBlimp(this.maskSprite, this.x, this.y, this.vspeed)
          : null;
      if (supportingBlimp) {
        this.ridingBlimp = supportingBlimp;
      }
      if (this.ridingBlimp) {
        const bl = this.ridingBlimp;
        const blReset = Math.abs(bl.dx) > 100 || Math.abs(bl.dy) > 100;
        const inBasketBounds =
          this.dead === 0 &&
          !isClimbSprite &&
          !blReset &&
          this.x >= bl.x - 108 &&
          this.x <= bl.x + 108 &&
          this.y >= bl.y - 160 &&
          this.y <= bl.y + 125;
        if (!inBasketBounds) {
          this.ridingBlimp = null;
        } else {
          this.x += bl.dx;
          if (supportingBlimp || bl.dy < 0) {
            this.y += bl.dy;
          }
        }
      }
      this.depth = this.ridingBlimp ? -90 : -100;

      // Physics step vars (scrStep)
      if (this.vspeed > 18) this.vspeed = 18;
      const isSelected = inp !== YTK.multiplayer.NULL_INPUT && this.dead === 0;
      const moveDir = isSelected ? (inp.moveR ? 1 : 0) - (inp.moveL ? 1 : 0) : 0;
      const walkDir = this.auto ? this.right : moveDir !== 0 ? moveDir : this.right;
      this.hor = (this.spd - this.burden) * walkDir;
      this.ver = (this.spd - 1) * ((inp.moveD ? 1 : 0) - (inp.moveU ? 1 : 0));

      const onFloorNow = world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed, true);
      if (!onFloorNow && !isClimbSprite) {
        this.gravity = 0.8;
      } else {
        this.gravity = 0;
      }
      if (this.dead === 1) {
        this.maskSprite = this.sprite;
      }

      // Check ladder & dirt overlap (isClimbing is only true while actively on ladder sprite)
      const isClimbingNow = this.sprite === "sMSMClimb" || this.sprite === "sMArchClimb";
      const ladder = world.phys.findLadderAt(this.maskSprite, this.x, this.y, isClimbingNow ? 8 : 12);
      this.climb = isClimbingNow;
      if (!isClimbingNow && this.imageSpeed === 0) {
        this.imageSpeed = 1;
      }

      const myBox = this.getBox();
      this.touchDirt = false;
      if (this.dead === 0) {
        for (const d of world.dirtOverlays) {
          if (P.boxesOverlap(myBox, d.box)) {
            this.touchDirt = true;
            break;
          }
        }
      }

      if (this.dead === 0) {
        if (this.hurt === 1 && this.hurtTimer < 0) {
          this.hurtTimer = 30;
        }

        // Caught in a net: clear aim/climb/charge/grapple states; player cannot move until slashing free!
        if (this.netTrapped > 0) {
          this.hspeed = 0;
          this.grapple = null;
          this.mageCharging = false;
          this.mageCharge = 0;
          this.aim = 0;
          this.archCharge = 0;
          this.climb = false;
          if (this.sprite === "sMSMClimb" || this.sprite === "sMArchClimb" || this.sprite === "sMArchAim") {
            setSprite(this, this.isMSMFamily ? "sMSM" : "sMArch", true);
            this.imageSpeed = 1;
          }
          if (world.mp && world.mp.mode === "solo" && world.allPlayers[world.g.selected] === this) {
            world.g.aim = 0;
          }
          this.netTimer--;
          if (this.netTimer <= 0) {
            this.netTrapped = 0;
          } else if (isSelected && inp.action1) {
            this.netTrapped -= 1;
            YTK.audio.playSfx("sndSwordSwing");
            YTK.audio.playSfx("sndSwordHit2");
            setSprite(this, this.isMSMFamily ? "sMSMAttk1" : "sMArchRoll", true);
            if (this.netTrapped <= 0) {
              this.netTimer = 0;
              YTK.audio.playSfx("sndSwordHit1");
            }
          }
          if (this.vspeed > 0 && world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed, true)) {
            this.vspeed = 0;
          }
          this._integratePhysics(world);
          advanceSpriteAnim(this, () => this._onAnimEnd(world));
          return;
        }

        // Idle resets when not auto-running
        if (!this.auto) {
          if ((!inp.moveL && !inp.moveR) || !isSelected) {
            mapSprite(this, "sMSMRun", "sMSM");
            mapSprite(this, "sMSMDashRun", "sMSMDash");
            mapSprite(this, "sMArchRun", "sMArchFiredRun", "sMArch");
            if (this.sprite === "sMArchAimRun") {
              setSprite(this, "sMArchAim");
              const sp = window.YTK_DATA.sprites.sMArchAim;
              this.imageIndex = sp.frames.length - 1;
              this.animHold = true;
            }
            mapSprite(this, "sMArchLoadRun", "sMArchAim");
          }

          if (!inp.moveD || !isSelected) {
            if (this.sprite === "sMSMAttkDown") {
              this.attk = 0;
              for (const p of world.playerProjectiles) {
                if (p.sprite === "sAttkMask" && p.attktype === 3 && p.ownerUnit === this) p.destroy = true;
              }
              if (!world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed, true)) {
                setSprite(this, "sMSMJump");
              } else {
                setSprite(this, "sMSM");
              }
            }
            mapSprite(this, "sMSMDuck", "sMSMDucking", "sMSMUnDucking");
            mapSprite(this, "sMArchDuck", "sMArchDucking", "sMArchUnDucking");
            this.maskSprite = "sMask";
          }
        }

        // Ground / Ramp / Blimp basket movement for run/roll/dash/thrust sprites
        if (
          this.sprite === "sMSMRun" ||
          this.sprite === "sMSMRoll" ||
          this.sprite === "sMSMDashRun" ||
          this.sprite === "sMSMThrust" ||
          this.sprite === "sMArchRun" ||
          this.sprite === "sMArchRoll" ||
          this.sprite === "sMArchAimRun" ||
          this.sprite === "sMArchFiredRun" ||
          this.sprite === "sMArchLoadRun"
        ) {
          world.phys.walkHorizontal(this, this.hor, this.spd + 2, true);
        }

        // Airborne sprite transitions
        if (!world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed, true) && !isClimbSprite) {
          if (this.vspeed !== 0) {
            mapSprite(this, "sMSM", "sMSMRun", "sMSMRoll", "sMSMDashRun", "sMSMJump");
            mapSprite(this, "sMArch", "sMArchRun", "sMArchRoll", "sMArchFired", "sMArchJump");
            if (this.sprite === "sMArchAim") {
              const sp = window.YTK_DATA.sprites.sMArchAim;
              if (this.imageIndex > sp.frames.length - 2) {
                setSprite(this, "sMArchAimJump");
              } else {
                setSprite(this, "sMArchLoadJump");
              }
            }
            mapSprite(this, "sMArchAimRun", "sMArchAimJump");
            mapSprite(this, "sMArchLoadRun", "sMArchLoadJump");
          }
          if (this.vspeed > 0) {
            if (this.sprite === "sMSMJump" || this.sprite === "sMSM" || this.sprite === "sMSMRun") {
              setSprite(this, "sMSMFall", true);
            }
            if (this.sprite === "sMArchJump" || this.sprite === "sMArch" || this.sprite === "sMArchRun") {
              setSprite(this, "sMArchFall", true);
            }
            if (this.sprite === "sMArchLoadJump") {
              setSprite(this, "sMArchLoadFall");
            }
            if (this.sprite === "sMArchAimJump") {
              setSprite(this, "sMArchAimFall");
            }
          }
        }

        // Selected player controls
        if (isSelected) {
          const archerAimingNow = this.kind === "oMArcher" && inp.action1hold && this.clickable && this.sprite !== "sMArchClimb";
          if (!archerAimingNow) {
            if (inp.moveL) this.right = -1;
            if (inp.moveR) this.right = 1;
          }

          if (inp.moveL || inp.moveR) {
            // Air control (safe check against walls at y)
            if (
              !world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed, true) &&
              !isClimbSprite &&
              !world.phys.collidesSolid(this.maskSprite, this.x + this.hor, this.y)
            ) {
              this.x += this.hor;
            }
            mapSprite(this, "sMSM", "sMSMRun");
            if (this.sprite === "sMSMDuck" || this.sprite === "sMSMDucking") {
              setSprite(this, "sMSMRoll", true);
              YTK.audio.playSfx("sndRoll");
            }
            mapSprite(this, "sMSMDash", "sMSMDashRun");
            if (
              (this.sprite === "sMSMAttk1" || this.sprite === "sMSMAttk2" || this.sprite === "sMSMAttk3") &&
              this.imageIndex >= 1 &&
              this.move === 0
            ) {
              if (world.phys.walkHorizontal(this, this.hor, this.spd + 2, true)) {
                this.move = 1;
              }
            }
            mapSprite(this, "sMArch", "sMArchRun");
            mapSprite(this, "sMArchFired", "sMArchFiredRun");
            if (this.sprite === "sMArchDuck" || this.sprite === "sMArchDucking") {
              setSprite(this, "sMArchRoll", true);
              YTK.audio.playSfx("sndRoll");
            }
            if (this.sprite === "sMArchAim") {
              const sp = window.YTK_DATA.sprites.sMArchAim;
              if (this.imageIndex > sp.frames.length - 2) {
                setSprite(this, "sMArchAimRun");
              } else {
                setSprite(this, "sMArchLoadRun");
              }
            }
          }

          // Jump
          if (inp.moveU2 && !inp.moveD && !this.climb && onFloorNow) {
            this.vspeed = -15;
            YTK.audio.playSfx("sndJump");
          }
          if (this.vspeed < -0.8 && !inp.moveU && !isClimbSprite) {
            this.vspeed = -0.8;
          }

          // Climb movement & ladder transitions
          if (this.sprite === "sMSMClimb" || this.sprite === "sMArchClimb") {
            this.vspeed = 0;
            this.gravity = 0;
            this.attk = 0;
            this.combo = 0;
            if (!inp.moveU && !inp.moveD && !inp.moveL && !inp.moveR) {
              this.imageSpeed = 0;
            } else {
              this.imageSpeed = 1;
            }
            if (ladder && (inp.moveU || inp.moveD) && !inp.moveL && !inp.moveR) {
              // Gently align toward ladder centerline when climbing straight up/down
              this.x += (ladder.x - this.x) * 0.25;
            }
            // Allow horizontal stepping off ladders (with 0..16px step-up so adjacent ledges never snag!)
            const exitTopY = ladder ? world.phys.getLadderExitTopY(ladder) : this.getBox().bottom;
            const nearTopExit = ladder && this.getBox().bottom <= exitTopY + 18;
            if (inp.moveL || inp.moveR) {
              const stepX = moveDir * 5;
              for (let lift = 0; lift <= (nearTopExit ? 16 : 8); lift++) {
                if (!world.phys.collidesSolid(this.maskSprite, this.x + stepX, this.y - lift)) {
                  this.x += stepX;
                  this.y -= lift;
                  break;
                }
              }
            }
            // Allow climbing through ghost platform & trapdoor shafts when going up/down on ladder
            if (this.ver !== 0) {
              const stepY = Math.sign(this.ver);
              const count = Math.abs(this.ver);
              for (let k = 0; k < count; k++) {
                if (ladder && stepY < 0 && this.getBox().bottom <= exitTopY) {
                  // Only stop at the top without snapping downward if player already stepped higher onto a ledge
                  if (this.getBox().bottom < exitTopY - 2) break;
                  this.y = exitTopY - 64;
                  break;
                }
                if (!world.phys.collidesSolid(this.maskSprite, this.x, this.y + stepY)) {
                  this.y += stepY;
                } else {
                  break;
                }
              }
            }
            // Exit top only if there is actual floor beneath feet (e.g., tree branch or stepped onto ledge);
            // over castle/trapdoor shafts, stay flush with the floor top until player steps left/right onto ledge!
            const curBottom = this.getBox().bottom;
            const supportedAtTop =
              world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, 0) ||
              world.phys.isOnFloor(this.maskSprite, this.x, this.y + 3, 1, 1, 0);
            if (ladder && inp.moveU && curBottom <= exitTopY + 6 && supportedAtTop) {
              this.climb = false;
              setSprite(this, this.isMSMFamily ? "sMSM" : "sMArch");
              this.imageSpeed = 1;
            } else if (
              !world.phys.findLadderAt(this.maskSprite, this.x, this.y, 6) ||
              (supportedAtTop && !inp.moveU && !inp.moveD && (inp.moveL || inp.moveR))
            ) {
              // Exit ladder if stepping off horizontally onto platform or past bottom
              this.climb = false;
              setSprite(this, this.isMSMFamily ? "sMSM" : "sMArch");
              this.imageSpeed = 1;
            }
          }

          if ((this.climb && world.phys.collidesSolid(this.maskSprite, this.x, this.y + this.spd)) || this.attk === 0) {
            if (inp.moveD && !this.climb && !ladder) {
              if (
                this.sprite === "sMArch" ||
                this.sprite === "sMArchRun" ||
                this.sprite === "sMSM" ||
                this.sprite === "sMSMRun"
              ) {
                setSprite(this, this.isMSMFamily ? "sMSMDucking" : "sMArchDucking", true);
                this.maskSprite = "sMaskDuck";
              }
            }
            if (!this.climb) {
              mapSprite(this, "sMArchClimb", "sMArch");
              mapSprite(this, "sMSMClimb", "sMSM");
            }
          }

          if (ladder && !this.climb) {
            const curBox = this.getBox();
            const canClimbDownFromTop =
              inp.moveD &&
              !world.phys.collidesSolid(this.maskSprite, this.x, this.y + this.spd, 1, 1, { includeGhost: false }) &&
              curBox.bottom <= ladder.box.top + 16;
            const canClimbUp = inp.moveU && curBox.bottom > ladder.box.top + 14;
            if (canClimbDownFromTop || canClimbUp) {
              setSprite(this, this.isMSMFamily ? "sMSMClimb" : "sMArchClimb");
              this.vspeed = 0;
              this.gravity = 0;
              this.attk = 0;
              this.combo = 0;
              this.move = 0;
              this.maskSprite = "sMask";
              this.climb = true;
              if (canClimbDownFromTop) {
                this.y += 6;
              }
            }
          } else if (this.climb && inp.moveD && world.phys.collidesSolid(this.maskSprite, this.x, this.y + this.spd)) {
            mapSprite(this, "sMSMClimb", "sMSM");
            mapSprite(this, "sMArchClimb", "sMArch");
            this.climb = false;
            this.imageSpeed = 1;
          }

          // Auto-run toggle
          if (inp.shiftPressed) this.auto = true;
          if (inp.moveL2 || inp.moveR2 || inp.moveU2 || inp.moveD2) this.auto = false;

          // Clickable gate for action1 (allows both mouse click AND keyboard 'Z')
          if (inp.action1 && this.sprite !== "sMSMAttk1") {
            if (inp.mouseAction1) {
              this.right = inp.mouseWorldX > this.x ? 1 : -1;
            }
            const hover = world.mouseHover;
            const hoverDist = hover ? boxDistToBox(myBox, hover.getHoverBox()) : 9999;
            if (
              !inp.mouseAction1 ||
              !hover ||
              (world.mousedoor === 1 && world.trapdoor === 0 && hover.left === 0) ||
              hoverDist >= 170 ||
              hover === world.kingR ||
              world.mousebridgetarget === 1
            ) {
              this.clickable = true;
            } else {
              this.clickable = false;
            }
          }

          // Class-specific step
          if (this.kind === "oMSM") {
            this._stepSwordsman(world, inp);
          } else if (this.kind === "oMArcher") {
            this._stepArcher(world, inp);
          } else if (this.kind === "oMRogue") {
            this._stepRogue(world, inp);
          } else {
            this._stepMage(world, inp);
          }
        } else {
          // Unclaimed unit: stays alive & vulnerable in world; pause climb anim, clear bow/mage charge
          if (isClimbSprite) this.imageSpeed = 0;
          if (this.kind === "oMArcher") {
            this._releaseArcherIfInactive(world);
          }
          if (this.kind === "oMMage") {
            this.mageCharging = false;
            this.mageCharge = 0;
          }
        }
      } else {
        // Dead player: ensure archer stops charging/aiming
        if (this.kind === "oMArcher") {
          this.aim = 0;
          this.archCharge = 0;
          this.archCharge2 = this.lvl >= 5 ? 2 : 0;
        }
      }

      // Swordsman hitbox spawn (runs regardless of selection while mid-swing!)
      if (this.kind === "oMSM" && this.attk === 0 && this.dead === 0) {
        if (
          (this.imageIndex > 1 &&
            (this.sprite === "sMSMAttk1" ||
              this.sprite === "sMSMAttk2" ||
              this.sprite === "sMSMAttk3" ||
              this.sprite === "sMSMThrust")) ||
          this.sprite === "sMSMAttkDown" ||
          this.sprite === "sMSMDuckAttk"
        ) {
          const atk = world.spawnAttackMask(this.x + 70 * this.right, this.y, this);
          this.attk = 1;
          if (this.sprite === "sMSMAttk3") atk.attktype = 1;
          if (this.sprite === "sMSMThrust") {
            atk.x -= 5 * this.right;
            atk.attktype = 2;
          }
          if (this.sprite === "sMSMAttkDown") {
            atk.x = this.x;
            atk.attktype = 3;
            atk.alarm0 = -1; // Keep plunge hitbox active until landing or cancelling Down
          }
          if (this.sprite === "sMSMDuckAttk") {
            atk.y = this.y + 50;
          }
        }
      }

      // Active grapple pull for Rogue (scales speed with King burden & cancels if stuck)
      if (this.kind === "oMRogue" && this.grapple && this.dead === 0) {
        const gr = this.grapple;
        gr.timer--;
        if (gr.blimp) {
          gr.tx = gr.blimp.x;
          gr.ty = gr.blimp.y + 85;
        }
        const gdx = gr.tx - this.x;
        const gdy = gr.ty - this.y;
        const gdist = Math.hypot(gdx, gdy);
        if (gr.timer <= 0 || gdist < 32 || (isSelected && (inp.moveU2 || inp.moveD2))) {
          this.grapple = null;
          this.vspeed = -5;
        } else {
          const pullSpd = Math.max(7, 15 - this.burden * 3.5);
          const vx = (gdx / gdist) * pullSpd;
          const vy = (gdy / gdist) * pullSpd;
          let moved = false;
          if (!world.phys.collidesSolid(this.maskSprite, this.x + vx, this.y)) {
            this.x += vx;
            moved = true;
          }
          if (!world.phys.collidesSolid(this.maskSprite, this.x, this.y + vy)) {
            this.y += vy;
            moved = true;
          }
          gr.stuckTicks = moved ? 0 : (gr.stuckTicks || 0) + 1;
          if (gr.stuckTicks >= 6) {
            this.grapple = null;
            this.vspeed = -3;
          } else {
            this.vspeed = 0;
            this.gravity = 0;
            setSprite(this, "sMArchJump", true);
          }
        }
      }

      // Apply gravity, horizontal speed, vertical speed, and floor/wall collisions
      this._integratePhysics(world);

      // Advance sprite animation
      advanceSpriteAnim(this, () => this._onAnimEnd(world));
    }

    _stepSwordsman(world, inp) {
      // Quickstep double-tap
      if (
        this.eng > 0 &&
        this.quickstep === 0 &&
        world.phys.hasLOS(this.x, this.y, this.x + 250 * this.right, this.y)
      ) {
        if (this.quickstepL === 2 || this.quickstepR === 2) {
          this.quickstepL = 0;
          this.quickstepR = 0;
          setSprite(this, "sMSMDash", true);
          this.hspeed = 12 * this.right;
          this.quickstepMoveTimer = 10;
          this.quickstep = 1;
          this.quickstepCooldownTimer = 40;
          this.spd = 7;
          this.eng = Math.max(0, this.eng - 20);
          this.engRecoverTimer = 100;
          this.engRecover = 0;
        }
        if (inp.moveL2) {
          this.quickstepL += 1;
          this.quickstepR = 0;
          this.quickstepInputTimer = 16;
        }
        if (inp.moveR2) {
          this.quickstepR += 1;
          this.quickstepL = 0;
          this.quickstepInputTimer = 16;
        }
      }

      // Sprint (Action 2 hold)
      if (inp.action2hold && this.eng > 0) {
        mapSprite(this, "sMSM", "sMSMDash");
        mapSprite(this, "sMSMRun", "sMSMDashRun");
        if (world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed) && this.quickstep === 0) {
          this.spd = 9;
        }
        if (inp.moveL || inp.moveR) {
          this.eng = Math.max(0, this.eng - 1);
          this.engRecoverTimer = 200;
          this.engRecover = 0;
        }
        if (
          inp.action1 &&
          (this.sprite === "sMSM" || this.sprite === "sMSMDash" || this.sprite === "sMSMDashRun")
        ) {
          setSprite(this, "sMSMThrust", true);
          YTK.audio.playSfx("sndSwordSwing");
        }
      }

      if (!inp.action2hold || this.eng < 1) {
        if (this.quickstep === 0) this.spd = 6;
        mapSprite(this, "sMSMDash", "sMSM");
        mapSprite(this, "sMSMDashRun", "sMSMRun");
      }

      if (this.combo === 1 && this.imageIndex > 3 && this.sprite === "sMSMAttk1") {
        this.attk = 0;
        setSprite(this, "sMSMAttk2", true);
        YTK.audio.playSfx("sndSwordSwing");
        this.imageSpeed = this.imgSpd;
      }

      if (inp.action1 && (this.clickable || world.cursor === 3 || !inp.mouseAction1)) {
        if (this.combo === 1 && this.sprite === "sMSMAttk2") {
          this.combo = 2;
        }
        this.imageSpeed = this.imgSpd;
        let exitCombo = false;
        if (this.sprite === "sMSM" || this.sprite === "sMSMRun" || this.sprite === "sMSMRoll" || this.sprite === "sMSMJump" || this.sprite === "sMSMFall") {
          this.combo = 0;
        }
        if (this.combo === 0) {
          if (this.sprite === "sMSMAttk1") {
            this.combo = 1;
            exitCombo = true;
          }
          if (
            !exitCombo &&
            !inp.action2hold &&
            (this.sprite === "sMSM" || this.sprite === "sMSMRun" || this.sprite === "sMSMRoll")
          ) {
            setSprite(this, "sMSMAttk1", true);
            YTK.audio.playSfx("sndSwordSwing");
          }
          if (!exitCombo && (this.sprite === "sMSMJump" || this.sprite === "sMSMFall")) {
            setSprite(this, "sMSMAttk3", true);
            YTK.audio.playSfx("sndSwordSwing");
          }
        }

        if (!exitCombo) {
          if (
            this.quickstep === 1 &&
            this.quickstepMoveTimer > 0 &&
            this.sprite !== "sMSMThrust" &&
            this.sprite !== "sMSMClimb" &&
            this.sprite !== "sMSMDuck" &&
            this.sprite !== "sMSMDucking"
          ) {
            setSprite(this, "sMSMThrust", true);
            YTK.audio.playSfx("sndSwordSwing");
          }

          if (inp.moveD) {
            mapSprite(this, "sMSMJump", "sMSMFall", "sMSMAttkDown");
            if (this.sprite === "sMSMDuck") {
              setSprite(this, "sMSMDuckAttk", true);
              YTK.audio.playSfx("sndSwordSwing");
            }
            if (
              !world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed) &&
              this.sprite === "sMSMAttk3"
            ) {
              this.attk = 0;
              setSprite(this, "sMSMAttkDown", true);
              this.combo = 0;
            }
          }
        }
      }
    }

    _stepArcher(world, inp) {
      const g = world.g;
      const canCharge = (this.clickable || !inp.mouseAction1) && this.sprite !== "sMArchClimb";

      if (inp.action1hold && canCharge) {
        if (inp.hasMouse !== false) {
          this.right = inp.mouseWorldX >= this.x ? 1 : -1;
        }
        if (this.archCharge2 === 0 || this.archCharge2 === 2) {
          this.archCharge += this.archChargeMax;
        } else {
          this.archCharge -= this.archChargeMax;
        }
        if (this.sprite === "sMArch" || this.sprite === "sMArchFired") setSprite(this, "sMArchAim");
        if (this.sprite === "sMArchRun" || this.sprite === "sMArchFiredRun") setSprite(this, "sMArchLoadRun");
        if (this.sprite === "sMArchJump" || this.sprite === "sMArchFiredJump") setSprite(this, "sMArchLoadJump");
        if (this.sprite === "sMArchFall" || this.sprite === "sMArchFiredFall") setSprite(this, "sMArchLoadFall");
        if (this.aim === 0) {
          this.imageIndex = 0;
          this.animHold = false;
          this.aim = 1;
        }
      }

      if (inp.action2 && (g.CanOfOil === 1 || this.arrow >= 0)) {
        this.arrow = this.arrow === 1 ? 0 : 1;
        YTK.audio.playSfx("sndHit");
      }

      if (this.archCharge >= 50) {
        if (this.archCharge2 === 0) this.archCharge2 = 1;
        if (this.archCharge2 === 2) this.archCharge = 50;
      }
      if (this.archCharge <= 0 && this.archCharge2 === 1) {
        this.archCharge2 = 0;
      }

      const aimX = inp.hasMouse !== false ? inp.mouseWorldX : this.x + this.right * 220;
      const aimY = inp.hasMouse !== false ? inp.mouseWorldY : this.y - 12;
      this.arm = pointDirDeg(this.x, this.y, aimX, aimY);

      if (!inp.action1hold) {
        if (this.archCharge > 10 || this.archCharge2 === 1) {
          world.spawnPlayerArrow(this.x + 16 * this.right, this.y + 4, aimX, aimY, Math.max(8, this.archCharge / 1.2), this.arrow === 1, this);
        }
        mapSprite(this, "sMArchAim", "sMArchFired");
        if (this.sprite === "sMArchLoadRun" || this.sprite === "sMArchAimRun") setSprite(this, "sMArchFiredRun", true);
        mapSprite(this, "sMArchAimJump", "sMArchFiredJump");
        mapSprite(this, "sMArchAimFall", "sMArchFiredFall");
        mapSprite(this, "sMArchLoadJump", "sMArchFiredJump");
        mapSprite(this, "sMArchLoadFall", "sMArchFiredFall");
        this.aim = 0;
        this.archCharge = 0;
        if (this.archCharge2 === 1) this.archCharge2 = 0;
      }

      // Mirror archer aim flag to g.aim for Solo crosshair rendering
      if (world.mp && world.mp.mode === "solo") {
        g.aim = this.aim;
      }
    }

    _releaseArcherIfInactive(world) {
      this.clickable = false;
      if (this.aim === 1 || this.archCharge > 0) {
        this.aim = 0;
        this.archCharge = 0;
        if (this.archCharge2 === 1) this.archCharge2 = 0;
        if (world.mp && world.mp.mode === "solo" && world.allPlayers[world.g.selected] !== this) {
          world.g.aim = 0;
        }
      }
      mapSprite(this, "sMArchAim", "sMArch");
      mapSprite(this, "sMArchLoadRun", "sMArchAimRun", "sMArch");
      mapSprite(this, "sMArchLoadJump", "sMArchAimJump", "sMArchJump");
      mapSprite(this, "sMArchLoadFall", "sMArchAimFall", "sMArchFall");
    }

    _stepRogue(world, inp) {
      if (inp.action1 && (this.clickable || world.cursor === 3 || !inp.mouseAction1) && this.attk === 0 && this.eng >= 15) {
        const slash = world.spawnAttackMask(this.x + 54 * this.right, this.y, this);
        slash.attktype = 7;
        this.attk = 1;
        this.eng = Math.max(0, this.eng - 15);
        setSprite(this, "sMArchRoll", true);
        YTK.audio.playSfx("sndSwordSwing");
      }
      if (inp.action2 && this.grappleCooldown <= 0 && this.eng >= 65) {
        const tx = inp.hasMouse !== false ? inp.mouseWorldX : this.x + this.right * 320;
        const ty = inp.hasMouse !== false ? inp.mouseWorldY : this.y - 160;
        const dx = tx - this.x;
        const dy = ty - (this.y - 10);
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;
        for (let r = 24; r <= 480; r += 14) {
          const px = this.x + ux * r;
          const py = this.y - 10 + uy * r;
          let hitBlimp = null;
          for (const bl of world.blimps) {
            if (Math.abs(px - bl.x) < 110 && py >= bl.y + 40 && py <= bl.y + 146) {
              hitBlimp = bl;
              break;
            }
          }
          if (hitBlimp || world.phys.collidesSolid("sAttkMask", px, py)) {
            this.right = ux >= 0 ? 1 : -1;
            this.grapple = { tx: px, ty: py, timer: 34, blimp: hitBlimp };
            this.grappleCooldown = 45;
            this.eng = Math.max(0, this.eng - 65);
            YTK.audio.playSfx("sndArrowFire");
            break;
          }
        }
      }
    }

    _stepMage(world, inp) {
      if (this.sprite === "sMSMClimb") {
        this.mageCharging = false;
        this.mageCharge = 0;
        return;
      }
      if (inp.action1hold && (this.clickable || world.cursor === 3 || !inp.mouseAction1) && this.mageCooldown <= 0 && this.mana >= 22) {
        this.mageCharging = true;
        if (inp.hasMouse !== false) this.right = inp.mouseWorldX >= this.x ? 1 : -1;
        this.mageCharge = Math.min(60, this.mageCharge + 1);
      } else if (!inp.action1hold && this.mageCharging) {
        const chargeRatio = this.mageCharge / 60;
        const isBig = chargeRatio >= 0.75 && this.mana >= 42;
        const cost = isBig ? 42 : 22;
        if (this.mana >= cost) {
          const tx = inp.hasMouse !== false ? inp.mouseWorldX : this.x + this.right * 260;
          const ty = inp.hasMouse !== false ? inp.mouseWorldY : this.y - 12;
          this.mana = Math.max(0, this.mana - cost);
          this.mageCooldown = isBig ? 48 : 34;
          world.spawnMageFirebolt(this.x + 18 * this.right, this.y - 6, tx, ty, isBig, this);
          setSprite(this, "sMSMAttk1", true);
        }
        this.mageCharge = 0;
        this.mageCharging = false;
      }
      if (inp.action2 && this.gustCooldown <= 0 && this.mana >= 45) {
        this.gustCooldown = 110;
        this.mana = Math.max(0, this.mana - 45);
        YTK.audio.playSfx("sndFire");
        const wallAhead = world.phys.collidesSolid(this.maskSprite, this.x + 28 * this.right, this.y - 6);
        this.hspeed = wallAhead ? 0 : 8 * this.right;
        this.vspeed = wallAhead ? -3 : -4;
        for (const en of world.enemies) {
          if (en.dead === 0 && Math.hypot(en.x - this.x, en.y - this.y) < 190) {
            en.hspeed = (en.x >= this.x ? 1 : -1) * 11;
            en.vspeed = -7;
            if (en.state === 0) en.state = 3;
          }
        }
        // In Versus, Arcane Gust also knocks back enemy castle units
        for (const other of world.allPlayers) {
          if (other.castle !== this.castle && other.dead === 0 && Math.hypot(other.x - this.x, other.y - this.y) < 190) {
            other.hspeed = (other.x >= this.x ? 1 : -1) * 11;
            other.vspeed = -7;
            this.gainXp(1);
          }
        }
      }
    }

    _onAnimEnd(world) {
      if (
        this.sprite === "sMSMAttk1" ||
        this.sprite === "sMSMAttk2" ||
        this.sprite === "sMSMAttk3" ||
        this.sprite === "sMSMThrust"
      ) {
        this.move = 0;
        this.hspeed = 0;
      }
      if (this.sprite === "sMSM") this.combo = 0;
      if (this.sprite !== "sMSMAttkDown") this.attk = 0;
      this.imageSpeed = 1;
      mapSprite(this, "sMSMThrust", "sMSM");

      if (this.combo === 0) {
        mapSprite(this, "sMSMAttk1", "sMSMThrust", "sMSMUnDucking", "sMSMRoll", "sMSM");
      }
      if (this.combo === 1) {
        mapSprite(this, "sMSMAttk2", "sMSM");
        this.combo = 0;
      }
      if (this.combo === 2 && this.sprite === "sMSMAttk2") {
        setSprite(this, "sMSMAttk3", true);
        YTK.audio.playSfx("sndSwordSwing");
        this.imageSpeed = this.imgSpd;
        return;
      }
      if (this.sprite === "sMSMAttk3") {
        setSprite(this, "sMSM", true);
        this.combo = 0;
      }
      mapSprite(this, "sMSMDucking", "sMSMDuckAttk", "sMSMDuck");

      // Hold last frame for jump/fall/dead/aim states
      const holdList = [
        "sMSMJump",
        "sMSMFall",
        "sMSMDead",
        "sMArchJump",
        "sMArchFall",
        "sMArchDead",
        "sMArchAim",
        "sMArchAimJump",
        "sMArchAimFall",
      ];
      if (holdList.includes(this.sprite)) {
        this.animHold = true;
      }

      mapSprite(this, "sMArchLoadRun", "sMArchAimRun");
      mapSprite(this, "sMArchLoadJump", "sMArchAimJump");
      mapSprite(this, "sMArchLoadFall", "sMArchAimFall");

      mapSprite(this, "sMArchFiredRun", "sMArchRun");
      mapSprite(this, "sMArchFiredJump", "sMArchJump");
      mapSprite(this, "sMArchFiredFall", "sMArchFall");

      mapSprite(this, "sMArchFired", "sMArchUnDucking", "sMArchRoll", "sMArch");
      mapSprite(this, "sMArchDucking", "sMArchDuck");
    }

    _integratePhysics(world) {
      this.vspeed += this.gravity;
      if (this.vspeed > 18) this.vspeed = 18;

      const prevBottom = this.getBox().bottom;

      // Horizontal velocity (quickstep / knockback)
      if (this.hspeed !== 0) {
        const steps = Math.max(1, Math.ceil(Math.abs(this.hspeed)));
        const stepX = this.hspeed / steps;
        for (let i = 0; i < steps; i++) {
          if (!world.phys.collidesSolid(this.maskSprite, this.x + stepX, this.y)) {
            this.x += stepX;
          } else {
            this.hspeed = 0;
            break;
          }
        }
      }

      // Vertical velocity
      if (this.vspeed !== 0) {
        const steps = Math.max(1, Math.ceil(Math.abs(this.vspeed)));
        const stepY = this.vspeed / steps;
        const movingDown = this.vspeed > 0;
        let hitFloor = false;

        for (let i = 0; i < steps; i++) {
          const hit = world.phys.collidesSolid(this.maskSprite, this.x, this.y + stepY, 1, 1, {
            includeGhost: movingDown && this.sprite !== "sMSMClimb" && this.sprite !== "sMArchClimb",
            includeBlimp: movingDown && this.sprite !== "sMSMClimb" && this.sprite !== "sMArchClimb",
            prevBottom,
          });
          if (!hit) {
            this.y += stepY;
          } else {
            if (movingDown) hitFloor = true;
            this.vspeed = 0;
            this.hspeed = 0;
            break;
          }
        }

        if (hitFloor) {
          if (this.isMSMFamily) {
            // Destroy only this unit's plunge attack mask on landing
            for (const p of world.playerProjectiles) {
              if (
                p.sprite === "sAttkMask" &&
                (p.attktype === 3 || p.attktype === 4) &&
                (!p.ownerUnit || p.ownerUnit === this)
              ) {
                p.destroy = true;
              }
            }
            if (
              this.sprite === "sMSMJump" ||
              this.sprite === "sMSMAttkDown" ||
              this.sprite === "sMSMFall"
            ) {
              setSprite(this, "sMSM", true);
              this.attk = 0;
              YTK.audio.playSfx("sndLand");
            }
          } else {
            if (
              this.sprite === "sMArchJump" ||
              this.sprite === "sMArchFall" ||
              this.sprite === "sMArchFiredJump" ||
              this.sprite === "sMArchFiredFall"
            ) {
              setSprite(this, "sMArch", true);
              YTK.audio.playSfx("sndLand");
            }
            if (this.sprite === "sMArchLoadJump" || this.sprite === "sMArchLoadFall") {
              setSprite(this, "sMArchAim", true);
              YTK.audio.playSfx("sndLand");
            }
            if (this.sprite === "sMArchAimJump" || this.sprite === "sMArchAimFall") {
              setSprite(this, "sMArchAim");
              const sp = window.YTK_DATA.sprites.sMArchAim;
              this.imageIndex = sp.frames.length - 1;
              this.animHold = true;
              YTK.audio.playSfx("sndLand");
            }
          }
        }
      }

      // Friction on ground so attack lunges / knockbacks never slide non-stop
      const onFloorEnd = world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed, true);
      if (onFloorEnd && this.quickstepMoveTimer <= 0 && this.hspeed !== 0) {
        this.hspeed *= 0.8;
        if (Math.abs(this.hspeed) < 0.25) this.hspeed = 0;
      } else if (!onFloorEnd && this.hspeed !== 0) {
        this.hspeed *= 0.97;
      }

      // Clamp inside room
      if (this.x < 10) this.x = 10;
      if (this.x > world.width - 10) this.x = world.width - 10;
      if (this.y > world.height + 100) this.y = 700;
    }

    draw(r, world) {
      const inp = world.getUnitInput(this);
      const tint =
        this.castle === "right"
          ? this.kind === "oMRogue"
            ? "#5eead4"
            : this.kind === "oMMage"
            ? "#818cf8"
            : "#60a5fa"
          : this.kind === "oMRogue"
          ? "#7be8a8"
          : this.kind === "oMMage"
          ? "#d39eff"
          : null;
      if (this.kind === "oMRogue" && this.grapple && this.dead === 0) {
        const dx = this.grapple.tx - this.x;
        const dy = this.grapple.ty - (this.y - 8);
        const len = Math.hypot(dx, dy);
        const ang = pointDirDeg(this.x, this.y - 8, this.grapple.tx, this.grapple.ty);
        r.drawSpriteExt("sMArrow", 0, this.grapple.tx, this.grapple.ty, Math.max(1, len / 32), 1, ang, "#d8e4f0", 0.9);
      }
      r.drawSpriteExt(this.sprite, this.imageIndex, this.x, this.y, this.right, 1, 0, tint, 1);
      if (this.kind === "oMMage" && this.dead === 0) {
        const orbScale = 0.28 + (this.mageCharging ? 0.45 * (this.mageCharge / 60) : 0);
        r.drawSpriteExt("sTorchFire", (performance.now() / 110) % 4, this.x + 16 * this.right, this.y - 8, orbScale, orbScale, 0, null, 0.95);
        if (this.mageCharging && this.mageCharge > 4) {
          r.drawSpriteExt("sBar", 0, this.x + 5, this.y - 110, 1, 1, 0, "#4c1d95", 1);
          const col = this.mageCharge >= 45 && this.mana >= 42 ? "#ff7b29" : "#a855f7";
          r.drawSpriteStretchedExt("sBar", 0, this.x - 59, this.y - 120, (this.mageCharge * 128) / 60, 20, col, 1);
        }
      }

      // Trapped in thrown net overlay at the unit's feet (text is drawn in screen-space by renderer.js!)
      if (this.dead === 0 && this.netTrapped > 0) {
        r.drawSpriteExt("sNet", 0, this.x, this.y + 18, 2.32, 1.88, 0, null, 0.96);
        r.drawSpriteExt("sNet", 0, this.x, this.y - 2, 1.8, 1.28, 180, "#d4a373", 0.55);
      }

      if (this.dead === 0 && this.kind === "oMArcher" && this.aim === 1) {
        if (inp.action1hold) {
          r.drawSpriteExt("sBar", 0, this.x + 5, this.y - 110, 1, 1, 0, "#800000", 1);
          r.drawSpriteStretchedExt("sBar", 0, this.x - 59, this.y - 120, Math.max(0, this.archCharge) * 128 / 50, 20, "#ff0000", 1);
        }

        const spAim = window.YTK_DATA.sprites.sMArchAim;
        const armFlipY = Math.cos((this.arm * Math.PI) / 180) < 0 ? -1 : 1;
        if (this.sprite === "sMArchAim" && this.imageIndex > spAim.frames.length - 2) {
          r.drawSpriteExt("sMArchAimArms", 0, this.x, this.y, 1, armFlipY, this.arm, null, 1);
        } else if (
          this.sprite !== "sMArchAim" &&
          this.sprite !== "sMArchLoadRun" &&
          this.sprite !== "sMArchLoadJump" &&
          this.sprite !== "sMArchLoadFall"
        ) {
          r.drawSpriteExt("sMArchAimArms", 0, this.x, this.y, 1, armFlipY, this.arm, null, 1);
        }
      }
    }
  }

  // =========================================================================
  // ENEMIES (oESM, oESM2, oEArch, oEShield, oEBomber, oEBrute)
  // =========================================================================
  const ENEMY_NAMES = [
    "Footman",
    "Dead Footman",
    "Champion",
    "Dead Champion",
    "Archer",
    "Dead Archer",
    "Shieldbearer",
    "Dead Shieldbearer",
    "Bomber",
    "Dead Bomber",
    "Berserker",
    "Dead Berserker",
    "Net Thrower",
    "Dead Net Thrower",
  ];

  class Enemy {
    constructor(kind, x, y) {
      this.kind = kind; // "oESM" | "oESM2" | "oEArch" | "oEShield" | "oEBomber" | "oEBrute" | "oENet"
      this.x = x;
      this.y = y;
      this.xprev = x;
      this.yprev = y;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0;
      this.right = -1; // Default facing left toward Red castle
      this.left = 1;
      this.drawScale = 1;
      if (kind === "oESM") {
        this.hp = 2;
        this.spd = 2;
        this.sprite = "sESM";
      } else if (kind === "oESM2") {
        this.hp = 6;
        this.spd = 3;
        this.sprite = "sESM";
      } else if (kind === "oEShield") {
        this.hp = 8;
        this.spd = 1.6;
        this.sprite = "sESM";
      } else if (kind === "oEBomber") {
        this.hp = 4;
        this.spd = 2.4;
        this.sprite = "sESM";
      } else if (kind === "oEBrute") {
        this.hp = 7;
        this.spd = 2.4;
        this.sprite = "sESM";
        this.drawScale = 1.18;
      } else if (kind === "oENet") {
        this.hp = 4;
        this.spd = 2.8;
        this.sprite = "sESM";
      } else {
        this.hp = 2;
        this.spd = 2;
        this.sprite = "sEArch";
      }
      this.hpmax = this.hp;
      this.maskSprite = "sMask";
      this.imageIndex = 0;
      this.imageSpeed = 1;
      this.animHold = false;
      this.depth = -34;

      this.attk = 0;
      this.attking = 0;
      this.burn = 0;
      this.hor = 0;
      this.state = 0; // 0 wander, 1 tar, 2 confused, 3 alert, 4 charge, 5 capture, 6 guard
      this.death = 0;
      this.dead = 0;
      this.climb = 0;
      this.climbup = 0;
      this.climbdown = 0;
      this.block = kind === "oEShield" ? 1 : 0;
      this.rot = 4;
      this.range = 600;
      this.text = false;
      this.names2 = 0;
      this.near = null;
      this.facenear = 0;
      this.loc = true;
      this.loc2 = true;
      this.bridgeWait = 0;
      this.shootCooldown = 0;
      this.stuckTicks = 0;
      this.meleeTelegraph = 0;
      this.ladderCooldown = 0;
      this.canRoam = false;
      this.targetBridge = null;
      this.aimTargetX = 0;
      this.aimTargetY = 0;
      this.aimLastArc = null;

      // Alarms: 0=burn, 1=turn, 2=fadeout, 3=deathReset, 4=legacy/unused, 5=idleChargeResume
      // Separate timers prevent chase timeout, block/stun, and archer aim windup from overwriting each other!
      this.alarms = [-1, -1, -1, -1, -1, -1];
      this.chaseTimer = -1;
      this.blockTimer = -1;
      this.aimTimer = -1;
      this.destroy = false;
    }

    getBox(nx = this.x, ny = this.y) {
      return P.getSpriteBox(this.maskSprite, nx, ny, 1, 1);
    }

    getHoverBox() {
      return this.getBox();
    }

    step(world) {
      const g = world.g;
      this.xprev = this.x;
      this.yprev = this.y;

      // Update alarms
      for (let i = 0; i < 6; i++) {
        if (this.alarms[i] > 0) {
          this.alarms[i]--;
          if (this.alarms[i] === 0) {
            this.alarms[i] = -1;
            this._onAlarm(i, world);
          }
        }
      }
      if (this.chaseTimer > 0) {
        this.chaseTimer--;
        if (this.chaseTimer === 0) {
          this.chaseTimer = -1;
          if (this.state > 0 && this.state < 4) {
            this.state = 0;
            mapSprite(this, "sESMRun", "sESMWalk");
          }
        }
      }
      if (this.blockTimer > 0) {
        this.blockTimer--;
        if (this.blockTimer === 0) {
          this.blockTimer = -1;
          if (this.block === 1) {
            this.block = 0;
            setSprite(this, "sESMIdleAttk");
            if (this.kind === "oESM2" && this.near && this.near.dead === 0 && !world.isPlayerHidden(this.near) && Math.abs(this.x - this.near.x) < 140) {
              this.right = this.x <= this.near.x ? 1 : -1;
              this.hspeed = 6 * this.right;
              setSprite(this, "sESMAttk1", true);
            }
          }
        }
      }
      if (this.aimTimer > 0) {
        this.aimTimer--;
        if (this.aimTimer === 0) {
          this.aimTimer = -1;
          if (this.sprite === "sEArchAim") {
            setSprite(this, "sEArch", true);
            if (this.hp > 0) {
              const bowX = this.x + 14 * this.right;
              const bowY = this.y - 20;
              if (this.targetBridge) {
                const bt = this.targetBridge;
                this.targetBridge = null;
                const arc = world.phys.findArrowArc(bowX, bowY, bt.x, bt.y, 18, 0.3);
                if (arc) {
                  world.spawnEnemyArrow(bowX, bowY, bt.x, bt.y, arc);
                  this.shootCooldown = Math.round(randRange(100, 145));
                }
              } else {
                const canTrackLive = this.near && this.near.dead === 0 && !world.isPlayerHidden(this.near);
                const tx = canTrackLive ? this.near.x : this.aimTargetX;
                const ty = canTrackLive ? this.near.y - 8 : this.aimTargetY;
                const arc = world.phys.findArrowArc(bowX, bowY, tx, ty, 18, 0.3) || this.aimLastArc;
                if (arc) {
                  world.spawnEnemyArrow(bowX, bowY, tx, ty, arc);
                  this.shootCooldown = Math.round(randRange(100, 145));
                }
                this.aimLastArc = null;
              }
            }
          }
        }
      }
      if (this.destroy) return;

      // Step physics setup (scrStep)
      if (this.vspeed > 18) this.vspeed = 18;
      this.hor = this.spd * this.right;
      const isClimbSprite = this.sprite === "sESMClimb";
      const onFloor = world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed);
      if (!onFloor && !isClimbSprite) {
        this.gravity = 0.8;
      } else {
        this.gravity = 0;
      }
      if (this.dead >= 1) {
        this.maskSprite = this.sprite;
      }

      // Check if there is a visible player below (underground tunnel or lower tower floor)
      const myBox = this.getBox();
      const carrier = g.captureB === 1 && world.kingB && world.kingB.track && world.kingB.track.dead === 0 ? world.kingB.track : null;
      if (carrier && !world.isPlayerHidden(carrier, this) && boxDistToPoint(myBox, carrier.x, carrier.y) < 1050) {
        this.near = carrier;
      } else {
        let bestP = world.msm;
        let bestD = Infinity;
        for (const pl of world.allPlayers) {
          if (pl.dead === 0 && pl.castle === "left") {
            const hiddenPenalty = world.isPlayerHidden(pl, this) ? 2000 : 0;
            const d = boxDistToPoint(myBox, pl.x, pl.y) + hiddenPenalty;
            if (d < bestD) {
              bestD = d;
              bestP = pl;
            }
          }
        }
        this.near = bestP;
      }
      if (this.shootCooldown > 0) this.shootCooldown--;
      if (this.meleeTelegraph > 0) this.meleeTelegraph--;
      if (this.ladderCooldown > 0) this.ladderCooldown--;
      const near = this.near;
      const nearHidden = world.isPlayerHidden(near, this);
      const myWidthHalf = 60;
      const approxDist = Math.abs(this.x - near.x) + Math.abs(this.y - near.y) - myWidthHalf;
      let losClear = false;
      this.aimArc = null;
      if (!nearHidden) {
        if (this.kind === "oEArch") {
          const onScreen =
            this.x >= world.camX - 30 &&
            this.x <= world.camX + 1950 &&
            this.y >= world.camY - 40 &&
            this.y <= world.camY + 1120;
          if (near.dead === 0 && onScreen && approxDist <= 1000) {
            const dirToNear = this.x <= near.x ? 1 : -1;
            this.aimArc = world.phys.findArrowArc(this.x + 14 * dirToNear, this.y - 20, near.x, near.y - 8, 18, 0.3);
            losClear = !!this.aimArc;
          }
        } else {
          losClear =
            approxDist <= 1050 || this.state > 0
              ? world.phys.hasLOS(this.x, this.y - 16, near.x, near.y - 16)
              : false;
        }
      }
      if (nearHidden && this.state > 0 && this.state < 4) {
        this.state = 0;
        mapSprite(this, "sESMRun", "sESMIdleAttk", "sESMWalk");
      }
      this.loc = !losClear;
      this.loc2 = !losClear;

      // HUD name index
      if (this.kind === "oESM") this.names2 = this.dead > 0 ? 1 : 0;
      else if (this.kind === "oESM2") this.names2 = this.dead > 0 ? 3 : 2;
      else if (this.kind === "oEArch") this.names2 = this.dead > 0 ? 5 : 4;
      else if (this.kind === "oEShield") this.names2 = this.dead > 0 ? 7 : 6;
      else if (this.kind === "oEBomber") this.names2 = this.dead > 0 ? 9 : 8;
      else if (this.kind === "oENet") this.names2 = this.dead > 0 ? 13 : 12;
      else this.names2 = this.dead > 0 ? 11 : 10;

      // Helper: does this enemy want to descend through a trapdoor at `td`?
      const wantsToDescendTd = (td) => {
        if (this.kind === "oEArch" || this.state === 5 || this.ladderCooldown > 0) return false;
        if (!near || near.dead !== 0 || world.isPlayerHidden(near)) return false;
        if (near.y <= this.y + 80) return false;
        const tdCx = (td.closedBox.left + td.closedBox.right) * 0.5;
        return !!near.touchDirt || Math.abs(near.x - tdCx) < 700;
      };

      // Treat OPEN trapdoors as a solid walkable surface for non-climbing enemies who are NOT descending,
      // so they walk smoothly across the 97-121px gap instead of dropping into the shaft and getting stuck!
      let bridgedOpenTd = null;
      if (
        this.dead === 0 &&
        this.climb === 0 &&
        this.vspeed >= 0 &&
        this.hspeed === 0 &&
        this.sprite !== "sETent" &&
        this.sprite !== "sESMHurt"
      ) {
        for (const td of world.trapdoors) {
          if (td.open !== 1) continue;
          if (wantsToDescendTd(td)) continue;
          if (
            this.x >= td.closedBox.left - 24 &&
            this.x <= td.closedBox.right + 24 &&
            myBox.bottom >= td.closedBox.top - 10 &&
            myBox.bottom <= td.closedBox.top + 14
          ) {
            bridgedOpenTd = td;
            this.y = td.closedBox.top - 64;
            this.vspeed = 0;
            this.gravity = 0;
            break;
          }
        }
      }

      // Wall / cliff check for non-climbing live enemies
      if (this.dead === 0 && this.climb === 0 && this.sprite !== "sETent") {
        const nextX = this.x + this.hor;
        const wallAhead = world.phys.collidesSolid(this.maskSprite, nextX, this.y - 6);
        const onBridgedAhead =
          !wallAhead &&
          world.trapdoors.some(
            (td) =>
              td.open === 1 &&
              !wantsToDescendTd(td) &&
              nextX >= td.closedBox.left - 24 &&
              nextX <= td.closedBox.right + 24 &&
              myBox.bottom >= td.closedBox.top - 10 &&
              myBox.bottom <= td.closedBox.top + 14
          );
        const groundAhead =
          onBridgedAhead ||
          world.phys.collidesSolid(this.maskSprite, nextX, this.y + 8) ||
          world.phys.isOnFloor(this.maskSprite, nextX, this.y + 6, 1, 1, 0);

        if (wallAhead || (!groundAhead && this.vspeed === 0)) {
          // Check if the gap ahead is an open trapdoor we DO want to descend through!
          const openTdAhead = !wallAhead
            ? world.trapdoors.find(
                (td) =>
                  td.open === 1 &&
                  wantsToDescendTd(td) &&
                  nextX >= td.closedBox.left - 24 &&
                  nextX <= td.closedBox.right + 24 &&
                  td.closedBox.top >= this.y - 10 &&
                  td.closedBox.top <= myBox.bottom + 30
              )
            : null;
          if (openTdAhead) {
            const tdCenterX = (openTdAhead.closedBox.left + openTdAhead.closedBox.right) * 0.5;
            const ladAtTd = world.phys.findLadderAt(this.maskSprite, tdCenterX, this.y + 10, 32);
            if (ladAtTd) {
              setSprite(this, "sESMClimb", true);
              this.climb = 1;
              this.x = ladAtTd.x;
              this.y = Math.max(this.y, openTdAhead.closedBox.top - 56);
              this.climbdown = 1;
              this.climbup = 0;
              this.vspeed = 2;
              this.gravity = 0;
            }
          } else {
            // Check if carrying Red King near a lowered/lowering bridge or closed door!
            let waitForBridge = false;
            if (this.state === 5 && !wallAhead && !groundAhead) {
              for (const br of world.bridges) {
                if (Math.abs(this.x - br.x) < 320 && Math.abs(this.y - br.y) < 120) {
                  waitForBridge = true;
                  break;
                }
              }
            }
            if (waitForBridge) {
              setSprite(this, "sESMIdleAttk");
            } else if (this.state === 5 && wallAhead) {
              // Stop/wait at non-door walls instead of flipping back and forth infinitely
              const nearDoor = world.findNearestDoor(this.x, this.y);
              if (!nearDoor || boxDistToBox(myBox, nearDoor.closedBox) >= 60) {
                this.x = this.xprev;
                setSprite(this, "sESMIdleAttk");
              }
            } else if (this.kind === "oEArch") {
              this.right *= -1;
            } else if (this.sprite === "sESMRun" || this.sprite === "sESMWalk") {
              this.x = this.xprev;
              this._turnAround();
            }
          }
        }
      }

      // Ladder climbing AI — use extraBottom=18 so enemies standing flush on TD 2 / TD 3 floors
      // ALWAYS detect the ladder below (even when ladder.box.top sits 6.5px below the floor)!
      const ladder = world.phys.findLadderAt(this.maskSprite, this.x, this.y, 18);
      if (
        ladder &&
        this.climb === 0 &&
        this.ladderCooldown <= 0 &&
        this.dead === 0 &&
        this.kind !== "oEArch" &&
        this.state !== 5
      ) {
        const curBottom = myBox.bottom;
        const canClimbUp = curBottom > ladder.box.top + 20;
        const canClimbDown = this.y < ladder.box.bottom - 50 && !world.phys.collidesSolid(this.maskSprite, ladder.x, this.y + 12);
        const ladderAtTd = (td) =>
          ladder.x >= td.closedBox.left - 16 &&
          ladder.x <= td.closedBox.right + 16 &&
          Math.abs(td.closedBox.top - curBottom) < 38;
        const tdHere = world.trapdoors.find(ladderAtTd) || null;
        const targetBelow =
          canClimbDown &&
          near.dead === 0 &&
          !world.isPlayerHidden(near) &&
          near.y > this.y + 80 &&
          (!!near.touchDirt || Math.abs(near.x - ladder.x) < 700);
        // If an enemy reaches the player's (Red) castle underground ladder while the Red King is home,
        // climb straight up to raid the King!
        const raidRedKingUp =
          canClimbUp &&
          g.captureR === 0 &&
          ladder.x < 900 &&
          ladder.box.bottom > 1400;
        if (raidRedKingUp) {
          setSprite(this, "sESMClimb", true);
          this.climb = 1;
          this.x = ladder.x;
          this.climbup = 1;
          this.climbdown = 0;
          this.vspeed = -2;
          this.gravity = 0;
          this.state = 4;
        } else if (targetBelow) {
          // If a closed trapdoor is blocking this ladder, open it first and descend immediately!
          if (tdHere && tdHere.open === 0) {
            tdHere.open = 1;
            tdHere.solid = false;
            YTK.audio.playSfx("sndDoorOpen");
          }
          if (!tdHere || tdHere.open === 1) {
            setSprite(this, "sESMClimb", true);
            this.climb = 1;
            this.x = ladder.x;
            this.y = Math.max(this.y, (tdHere ? tdHere.closedBox.top : ladder.box.top) - 56);
            this.climbdown = 1;
            this.climbup = 0;
            this.vspeed = 2;
            this.gravity = 0;
          }
        } else if (
          this.state !== 1 &&
          Math.random() * 350 < 1 &&
          (this.sprite === "sESM" || this.sprite === "sESMWalk" || this.sprite === "sESMRun")
        ) {
          if (canClimbUp || canClimbDown) {
            // Don't randomly climb down through a closed trapdoor
            const blockedDown = tdHere && tdHere.open === 0;
            setSprite(this, "sESMClimb", true);
            this.climb = 1;
            this.x = ladder.x;
            if (canClimbUp && (!canClimbDown || blockedDown || Math.random() < 0.6)) {
              this.climbup = 1;
              this.climbdown = 0;
            } else if (!blockedDown) {
              this.climbdown = 1;
              this.climbup = 0;
            } else {
              this.climb = 0;
            }
          }
        }
      }

      if (this.climb === 1 && (!ladder || this.dead > 0)) {
        this.climbup = 0;
        this.climbdown = 0;
        this.climb = 0;
        this.vspeed = 0;
        if (this.dead === 0 && this.sprite === "sESMClimb") {
          setSprite(this, this.kind === "oEArch" ? "sEArch" : "sESM", true);
        }
      }

      if (this.climb === 1 && this.sprite === "sESMClimb") {
        if (this.climbdown === 1 && world.phys.collidesSolid(this.maskSprite, this.x, this.y + 4)) {
          this.climbdown = 0;
          this.climb = 0;
          this.vspeed = 0;
          this.ladderCooldown = 70;
          setSprite(this, "sESM", true);
        }
        if (this.climbup === 1 && ladder) {
          const exitTopY = world.phys.getLadderExitTopY(ladder);
          if (myBox.bottom <= exitTopY + 4) {
            // Keep feet flush with the actual adjacent floor top so enemies never catch on the shaft lip!
            this.y = exitTopY - 64;
            this.vspeed = 0;
            const supported =
              world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, 0) ||
              world.phys.isOnFloor(this.maskSprite, this.x, this.y + 3, 1, 1, 0);
            if (supported) {
              this.climbup = 0;
              this.climb = 0;
              this.ladderCooldown = 70;
              setSprite(this, "sESMRun", true);
            } else {
              const stepDir = near && near.x >= this.x ? 1 : -1;
              this.right = stepDir;
              const stepX = stepDir * 5;
              for (let lift = 0; lift <= 16; lift++) {
                if (!world.phys.collidesSolid(this.maskSprite, this.x + stepX, this.y - lift)) {
                  this.x += stepX;
                  this.y -= lift;
                  break;
                }
              }
              if (
                world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, 0) ||
                world.phys.isOnFloor(this.maskSprite, this.x, this.y + 3, 1, 1, 0)
              ) {
                this.climbup = 0;
                this.climb = 0;
                this.ladderCooldown = 70;
                setSprite(this, "sESMRun", true);
              }
            }
          }
        }
      }

      if (this.climbup === 1 && myBox.bottom > (ladder ? world.phys.getLadderExitTopY(ladder) : 0)) this.vspeed = -2;
      else if (this.climbup === 1) this.vspeed = 0;
      if (this.climbdown === 1) this.vspeed = 2;

      this.facenear = (this.x < near.x && this.right === 1) || (this.x > near.x && this.right === -1) ? 1 : 0;

      if (this.burn > 0 && this.alarms[0] < 0) {
        this.alarms[0] = 100;
      }

      if (this.dead === 2) {
        this.rot -= 0.02;
        if (this.rot <= 0) {
          this.destroy = true;
          return;
        }
      }

      // State behavior
      if (this.state > 0 && this.state < 5) {
        if (this.kind === "oEShield") this.spd = 3.2;
        else if (this.kind === "oEBomber") this.spd = 4.2;
        else if (this.kind === "oEBrute") this.spd = 5.8;
        else if (this.kind === "oENet") this.spd = 4.0;
        else this.spd = 5;
      }
      this.range = this.state === 3 ? 960 : 600;

      if (this.state === 4 && g.captureR === 0) {
        if (this.kind !== "oEArch") {
          mapSprite(this, "sESM", "sESMWalk", "sESMRun");
          if (this.sprite === "sESMIdleAttk" && this.alarms[5] < 0) this.alarms[5] = 80;
          if (this.sprite !== "sESMIdleAttk") this.alarms[5] = -1;
        }
      }

      if (this.state === 5 && this.attking === 0) {
        this.spd = 3;
        if (g.captureR === 0) {
          this.state = 0;
        } else if (this.kind === "oEArch") {
          setSprite(this, "sEArch");
          this.right = 1;
        } else {
          // Resume running as soon as the bridge/path ahead is clear (prevents permanent idle soft-lock!)
          const wAhead = world.phys.collidesSolid(this.maskSprite, this.x + this.hor, this.y - 6);
          const gAhead =
            world.phys.collidesSolid(this.maskSprite, this.x + this.hor, this.y + 8) ||
            world.phys.isOnFloor(this.maskSprite, this.x + this.hor, this.y + 6, 1, 1, 0);
          const blockedByWall = wAhead || (!gAhead && this.vspeed === 0);
          if (this.sprite === "sESMIdleAttk" && !blockedByWall) {
            setSprite(this, "sESMRun");
            this.right = 1;
          } else if (this.sprite !== "sESMTurn" && this.sprite !== "sESMIdleAttk" && this.sprite !== "sESMAttk1") {
            setSprite(this, "sESMRun");
            this.right = 1;
          }
        }
      }

      if (this.x < 1300 && g.captureR === 0 && this.state === 0 && this.kind !== "oEArch") {
        this.state = 4;
        this.right = -1;
      }

      if (
        this.state !== 5 &&
        this.kind !== "oEArch" &&
        world.kingR &&
        boxDistToBox(myBox, world.kingR.getBox()) < randRange(100, 250) &&
        g.captureR === 1 &&
        Math.random() * 20 < 1 &&
        this.x < 3700
      ) {
        this.state = 6;
      }

      if (this.state === 6) {
        if (g.captureR === 0) {
          mapSprite(this, "sESMRun", "sESMWalk");
          this.right = -1;
          this.state = 0;
        }
        this.spd = 3;
        if (world.kingR && boxDistToBox(myBox, world.kingR.getBox()) > randRange(20, 70)) {
          if (this.x < world.kingR.x && this.right === -1) this.right = 1;
          if (this.x > world.kingR.x && this.right === 1) this.right = -1;
        }
        mapSprite(this, "sESM", "sESMWalk");
        if (world.kingR && boxDistToBox(myBox, world.kingR.getBox()) > 300) this.state = 0;
      }

      // Live AI decision making
      if (this.hp > 0) {
        const nearBox = near.getBox();
        const distNear = boxDistToBox(myBox, nearBox);

        if (near.dead === 0) {
          if (
            losClear &&
            distNear < this.range &&
            distNear > 58 &&
            this.kind !== "oEArch" &&
            (this.sprite === "sESM" || this.sprite === "sESMWalk" || this.sprite === "sESMIdleAttk")
          ) {
            if (this.facenear === 1) {
              setSprite(this, "sESMRun");
              this.state = 1;
              this.alarms[1] = -1;
            }
          }

          if (this.state === 0) {
            this.spd = this.kind === "oEShield" ? 1.6 : this.kind === "oEBrute" || this.kind === "oEBomber" ? 2.4 : this.kind === "oENet" ? 2.8 : 2;
            if (this.sprite === "sESM" || this.sprite === "sESMIdleAttk") {
              if (Math.random() * 150 < 1) {
                setSprite(this, choose(["sESMTurn", "sESMWalk"]), true);
              }
            }
            if (this.sprite === "sEArch" && !losClear && Math.random() * 150 < 1) {
              this.right *= -1;
            }
            if (this.sprite === "sESMWalk" && Math.random() * 150 < 1) {
              setSprite(this, "sESM");
            }
          } else if (this.state < 4) {
            if (this.sprite === "sESM" || this.sprite === "sESMIdleAttk") {
              this.right = this.x < near.x ? 1 : -1;
            }
            if (this.alarms[1] < 0) {
              if (this.sprite === "sESMRun" && this.facenear === 0) {
                this.alarms[1] = 50;
              } else {
                this.alarms[1] = -1;
              }
            }
            if (this.kind !== "oEArch" && losClear && this.chaseTimer < 0) {
              this.chaseTimer = 200;
            }
          }

          // Shieldbearer keeps guard raised unless broken or swinging
          if (
            this.kind === "oEShield" &&
            this.blockTimer < 0 &&
            this.sprite !== "sESMAttk1" &&
            this.sprite !== "sESMAttkLow" &&
            this.sprite !== "sESMHurt"
          ) {
            this.block = 1;
          }

          // Berserker leaping cleave charge (only from neutral/combat ground states)
          if (
            this.kind === "oEBrute" &&
            this.climb === 0 &&
            (this.sprite === "sESM" ||
              this.sprite === "sESMWalk" ||
              this.sprite === "sESMRun" ||
              this.sprite === "sESMIdleAttk") &&
            losClear &&
            distNear < 340 &&
            distNear > 95 &&
            onFloor &&
            this.shootCooldown <= 0 &&
            this.state !== 5
          ) {
            this.right = this.x <= near.x ? 1 : -1;
            this.vspeed = -9.5;
            this.hspeed = 9 * this.right;
            setSprite(this, "sESMAttk1", true);
            this.shootCooldown = 140;
            YTK.audio.playSfx("sndSwing1");
          }

          // Bomber throws powder bomb at players or closed Red doors
          if (
            this.kind === "oEBomber" &&
            this.shootCooldown <= 0 &&
            this.state !== 5 &&
            distNear < 460 &&
            distNear > 80
          ) {
            const throwDir = this.x <= near.x ? 1 : -1;
            const arc = world.phys.findArrowArc(this.x + 14 * throwDir, this.y - 20, near.x, near.y - 10, 12.5, 0.35);
            if (arc) {
              this.right = throwDir;
              world.spawnEnemyBomb(this.x + 14 * throwDir, this.y - 20, arc);
              this.shootCooldown = 165;
            }
          }

          // Net Thrower hurls a rope net at un-trapped targets (prioritizes King carrier!)
          if (
            this.kind === "oENet" &&
            this.shootCooldown <= 0 &&
            this.state !== 5 &&
            near.dead === 0 &&
            !(near.netTrapped > 0) &&
            !world.isPlayerHidden(near) &&
            distNear < 520 &&
            distNear > 90
          ) {
            const throwDir = this.x <= near.x ? 1 : -1;
            const arc = world.phys.findArrowArc(this.x + 14 * throwDir, this.y - 22, near.x, near.y - 8, 13.5, 0.28);
            if (arc) {
              this.right = throwDir;
              world.spawnEnemyNet(this.x + 14 * throwDir, this.y - 22, arc);
              this.shootCooldown = 480; // 8-second cooldown between net throws
            }
          }

          // Melee engagement (non-overlapping hysteresis: engage < 52, resume chase > 58)
          if (distNear < 52 && losClear && this.state !== 5 && this.kind !== "oEArch") {
            if (this.sprite === "sESMRun" || this.sprite === "sESM" || this.sprite === "sESMWalk") {
              setSprite(this, "sESMIdleAttk");
              this.state = 1;
              this.right = this.x <= near.x ? 1 : -1;
              this.meleeTelegraph = 6;
            }
            if (this.sprite === "sESMIdleAttk" || this.block === 1) {
              this.right = this.x <= near.x ? 1 : -1;
            }
            if (
              this.kind !== "oEShield" &&
              this.kind !== "oEBrute" &&
              Math.random() * 80 < 1 &&
              this.sprite === "sESMIdleAttk"
            ) {
              setSprite(this, "sESMBlock", true);
              this.block = 1;
              this.blockTimer = Math.round(randRange(35, 65));
            }
            if (
              this.meleeTelegraph <= 0 &&
              Math.random() * 6 < 1 &&
              (this.sprite === "sESMIdleAttk" || (this.kind === "oEShield" && this.sprite === "sESMRun"))
            ) {
              if (this.kind === "oEShield") this.block = 0;
              if (near.maskSprite === "sMask") {
                setSprite(this, "sESMAttk1", true);
              } else {
                setSprite(this, "sESMAttkLow", true);
              }
            }
          }
        }

        // Attack or bomb closed Red castle door
        const nearDoor = world.findNearestDoor(this.x, this.y);
        if (
          nearDoor &&
          nearDoor.left === 1 &&
          nearDoor.hp > 0 &&
          nearDoor.open === 0 &&
          this.kind !== "oEArch"
        ) {
          const doorDist = boxDistToBox(myBox, nearDoor.closedBox);
          if (this.kind === "oEBomber" && doorDist < 280 && this.shootCooldown <= 0) {
            const throwDir = this.x <= nearDoor.x ? 1 : -1;
            const arc = world.phys.findArrowArc(this.x + 14 * throwDir, this.y - 20, nearDoor.x, nearDoor.y, 12.5, 0.35);
            if (arc) {
              this.right = throwDir;
              world.spawnEnemyBomb(this.x + 14 * throwDir, this.y - 20, arc);
              this.shootCooldown = 150;
            }
          } else if (doorDist < 48) {
            this.attking = 1;
            this.right = this.x < nearDoor.x ? 1 : -1;
            mapSprite(this, "sESMRun", "sESMWalk", "sESMIdleAttk");
            if (Math.random() * 20 < 1 && this.sprite !== "sESMAttk1") {
              setSprite(this, "sESMAttk1", true);
            }
          }
        }

        // Smart Trapdoor & Crank/Drawbridge AI
        // Enemies only open a trapdoor when they actually need to go through it (climbing or chasing a target below),
        // and immediately start climbing down the ladder underneath once they open it!
        if (this.kind !== "oEArch") {
          for (const td of world.trapdoors) {
            const tdDist = boxDistToBox(myBox, td.closedBox);
            const tdCenterX = (td.closedBox.left + td.closedBox.right) * 0.5;
            if (this.climb === 1 && tdDist < 34 && td.open === 0) {
              td.open = 1;
              td.solid = false;
              YTK.audio.playSfx("sndDoorOpen");
            } else if (
              this.climb === 0 &&
              tdDist < 42 &&
              td.open === 0 &&
              wantsToDescendTd(td)
            ) {
              td.open = 1;
              td.solid = false;
              YTK.audio.playSfx("sndDoorOpen");
              const ladAtTd = world.phys.findLadderAt(this.maskSprite, tdCenterX, this.y + 10, 32);
              if (ladAtTd && this.ladderCooldown <= 0) {
                setSprite(this, "sESMClimb", true);
                this.climb = 1;
                this.x = ladAtTd.x;
                this.y = Math.max(this.y, td.closedBox.top - 56);
                this.climbdown = 1;
                this.climbup = 0;
                this.vspeed = 2;
                this.gravity = 0;
              }
            }
          }

          for (const cr of world.cranks) {
            if (boxDistToBox(myBox, cr.box) < 64) {
              if (cr.left === 1 && g.crankL === 0) {
                // Red castle crank: lower drawbridge when raiding OR when escaping with the Red King!
                if (g.bridgeL === 0 && (this.state === 5 || this.state === 4 || this.right === -1)) {
                  g.bridgeL = 1;
                  g.crankL = 1;
                  YTK.audio.playSfx("sndBridge");
                }
              } else if (cr.left === 0 && g.crankR === 0) {
                // Blue castle crank: lower bridge for Red King return, raise bridge to block Blue King thief
                if (g.bridgeR === 0 && this.state === 5) {
                  g.bridgeR = 1;
                  g.crankR = 1;
                  YTK.audio.playSfx("sndBridge");
                } else if (g.bridgeR === 1 && g.captureB === 1 && this.state !== 5 && this.x < cr.x) {
                  g.bridgeR = 0;
                  g.crankR = 1;
                  YTK.audio.playSfx("sndBridge");
                }
              }
            }
          }
        }

        // Spawn enemy melee hitbox (reaches ~56px past front edge to cleanly match distNear < 46)
        if (this.attk === 0) {
          if (this.imageIndex > 4 && this.sprite === "sESMAttk1") {
            world.spawnEnemyAttackMask(this.x + 38 * this.right, this.y, this.kind === "oEBrute" ? 6 : 1);
            this.attk = 1;
            YTK.audio.playSfx("sndSwing1");
          }
          if (this.imageIndex > 5 && this.sprite === "sESMAttkLow") {
            world.spawnEnemyAttackMask(this.x + 38 * this.right, this.y, 4);
            this.attk = 1;
            YTK.audio.playSfx("sndSwing1");
          }
        }

        if (this.sprite === "sESMFall" && onFloor) {
          setSprite(this, this.kind === "oEArch" ? "sEArch" : "sESM");
        }

        // Enemy Archer aiming & firing (targets players if visible; when near Red castle with nothing else to target, shoots drawbridge switch!)
        if (this.kind === "oEArch") {
          if (this.sprite === "sEArch" && this.shootCooldown <= 0) {
            let aimedBridge = false;
            const playerVisible = near.dead === 0 && losClear && distNear < 940;
            if (!playerVisible && g.bridgeL === 0) {
              for (const bt of world.bridgeTargets) {
                if (bt.left === 1 && Math.abs(bt.x - this.x) < 1150) {
                  const dirBt = this.x <= bt.x ? 1 : -1;
                  const btArc = world.phys.findArrowArc(this.x + 14 * dirBt, this.y - 20, bt.x, bt.y, 18, 0.3);
                  if (btArc && Math.random() * 12 < 1) {
                    this.targetBridge = bt;
                    this.right = dirBt;
                    setSprite(this, "sEArchAim", true);
                    this.aimTimer = 95;
                    aimedBridge = true;
                    break;
                  }
                }
              }
            }
            if (!aimedBridge && playerVisible) {
              this.targetBridge = null;
              this.right = this.x <= near.x ? 1 : -1;
              if (Math.random() * 45 < 1) {
                this.aimTargetX = near.x;
                this.aimTargetY = near.y - 8;
                this.aimLastArc = this.aimArc;
                setSprite(this, "sEArchAim", true);
                this.aimTimer = 95;
              }
            }
          } else if (this.sprite === "sEArchAim") {
            if (this.targetBridge) {
              if (g.bridgeL === 1) {
                this.targetBridge = null;
                setSprite(this, "sEArch", true);
                this.aimTimer = -1;
              } else {
                this.right = this.x <= this.targetBridge.x ? 1 : -1;
              }
            } else {
              // Continue loading bow even if player moves out of LOS; track last seen visible position
              if (near.dead === 0 && !world.isPlayerHidden(near) && losClear && distNear < 980) {
                this.aimTargetX = near.x;
                this.aimTargetY = near.y - 8;
                this.aimLastArc = this.aimArc;
                this.right = this.x <= near.x ? 1 : -1;
              } else {
                this.right = this.x <= this.aimTargetX ? 1 : -1;
              }
            }
          }
        }
      }

      // Death transition
      if (this.hp <= 0 && this.dead === 0) {
        if (this.death === 0) {
          setSprite(this, choose(["sESMDead1", "sESMDead2"]), true);
        } else {
          setSprite(this, "sESMExplode", true);
        }
        world.spawnXP(this.x, this.y - 40);
        if (!world.isTouchingGator(this.getBox())) {
          YTK.audio.playSfx(choose(["sndESMDead1", "sndESMDead2"]));
        } else {
          YTK.audio.playSfx("sndWilhelmScream");
        }
        this.maskSprite = this.sprite;
        this.state = 0;
        this.dead = 1;
        this.climb = 0;
        this.climbup = 0;
        this.climbdown = 0;
        this.alarms[2] = 200;
      }

      // Walk / Run movement along ground/ramps + stuck prevention (includes roaming archers & King carriers)
      if ((this.sprite === "sESMRun" || this.sprite === "sESMWalk" || (this.sprite === "sEArch" && (this.state === 5 || (this.canRoam && !losClear)))) && this.dead === 0) {
        world.phys.walkHorizontal(this, this.hor, 6);
        if (Math.abs(this.x - this.xprev) < 0.35) {
          this.stuckTicks++;
          if (this.stuckTicks > 40) {
            this.stuckTicks = 0;
            if (ladder && this.climb === 0 && this.kind !== "oEArch") {
              setSprite(this, "sESMClimb", true);
              this.climb = 1;
              this.x = ladder.x;
              this.climbup = this.y > ladder.box.top + 40 ? 1 : 0;
              this.climbdown = this.climbup ? 0 : 1;
            } else {
              this._turnAround();
            }
          }
        } else {
          this.stuckTicks = 0;
        }
      } else {
        this.stuckTicks = 0;
      }

      // Fall animation while airborne (never interrupt while bridging across an open trapdoor)
      if (this.hp > 0 && !onFloor && !bridgedOpenTd && this.climb === 0 && this.vspeed !== 0) {
        if (this.kind === "oESM" || this.kind === "oESM2") {
          setSprite(this, "sESMFall");
        }
      }

      // Physics integration
      this.vspeed += this.gravity;
      if (this.vspeed > 18) this.vspeed = 18;

      if (this.hspeed !== 0) {
        const steps = Math.max(1, Math.ceil(Math.abs(this.hspeed)));
        const sx = this.hspeed / steps;
        for (let i = 0; i < steps; i++) {
          if (!world.phys.collidesSolid(this.maskSprite, this.x + sx, this.y)) {
            this.x += sx;
          } else {
            this.hspeed = 0;
            break;
          }
        }
        if (onFloor) {
          this.hspeed *= 0.8;
          if (Math.abs(this.hspeed) < 0.25) this.hspeed = 0;
        } else {
          this.hspeed *= 0.97;
        }
      }

      if (this.vspeed !== 0) {
        const steps = Math.max(1, Math.ceil(Math.abs(this.vspeed)));
        const sy = this.vspeed / steps;
        const movingDown = this.vspeed > 0;
        const prevBottom = this.getBox().bottom;
        for (let i = 0; i < steps; i++) {
          const hit = world.phys.collidesSolid(this.maskSprite, this.x, this.y + sy, 1, 1, {
            includeGhost: movingDown && !isClimbSprite,
            prevBottom,
          });
          if (!hit) {
            this.y += sy;
          } else {
            if (movingDown) this.hspeed = 0;
            this.vspeed = 0;
            break;
          }
        }
      }

      // Clamp horizontally inside map
      if (this.x < 30) {
        this.x = 30;
        this._turnAround();
      }
      if (this.x > world.width - 30) {
        this.x = world.width - 30;
        this._turnAround();
      }

      advanceSpriteAnim(this, () => this._onAnimEnd());
    }

    _turnAround() {
      if (this.dead !== 0) return;
      if (this.kind === "oEArch") {
        this.right *= -1;
      } else if (this.sprite !== "sESMTurn") {
        setSprite(this, "sESMTurn", true);
      }
    }

    _onAlarm(idx, world) {
      if (idx === 0) {
        this.hp -= 1;
        this.burn -= 1;
      } else if (idx === 1) {
        if (this.dead === 0) this._turnAround();
      } else if (idx === 2) {
        this.dead = 2;
      } else if (idx === 3) {
        this.death = 0;
      } else if (idx === 4) {
        this.state = 0;
        if (this.block === 1) {
          this.block = 0;
          setSprite(this, "sESMIdleAttk");
          // Champion counter-lunge after blocking
          if (this.kind === "oESM2" && this.near && this.near.dead === 0 && Math.abs(this.x - this.near.x) < 140) {
            this.right = this.x <= this.near.x ? 1 : -1;
            this.hspeed = 6 * this.right;
            setSprite(this, "sESMAttk1", true);
          }
        }
        mapSprite(this, "sESMRun", "sESMWalk");
        if (this.sprite === "sEArchAim") {
          setSprite(this, "sEArch", true);
          if (this.hp > 0) {
            const bowX = this.x + 14 * this.right;
            const bowY = this.y - 20;
            if (this.targetBridge) {
              const bt = this.targetBridge;
              this.targetBridge = null;
              const arc = world.phys.findArrowArc(bowX, bowY, bt.x, bt.y, 18, 0.3);
              if (arc) {
                world.spawnEnemyArrow(bowX, bowY, bt.x, bt.y, arc);
                this.shootCooldown = Math.round(randRange(100, 145));
              }
            } else {
              const tx = this.near && this.near.dead === 0 ? this.near.x : this.aimTargetX;
              const ty = this.near && this.near.dead === 0 ? this.near.y - 8 : this.aimTargetY;
              const arc = world.phys.findArrowArc(bowX, bowY, tx, ty, 18, 0.3) || this.aimLastArc;
              if (arc) {
                world.spawnEnemyArrow(bowX, bowY, tx, ty, arc);
                this.shootCooldown = Math.round(randRange(100, 145));
              }
              this.aimLastArc = null;
            }
          }
        }
      } else if (idx === 5) {
        mapSprite(this, "sESMIdleAttk", "sESMRun");
      }
    }

    _onAnimEnd() {
      if (this.sprite === "sESMTurn") {
        setSprite(this, this.kind === "oEArch" ? "sEArch" : "sESM", true);
        this.right *= -1;
      }
      mapSprite(this, "sETent", "sESM");
      if (this.kind === "oEArch") {
        mapSprite(this, "sESMAttk1", "sESMAttkLow", "sESMHurt", "sEArch");
      } else {
        mapSprite(this, "sESMAttk1", "sESMAttkLow", "sESMHurt", "sESMIdleAttk");
      }
      this.attking = 0;
      this.attk = 0;

      if (
        this.sprite === "sESMBlock" ||
        this.sprite === "sESMDead1" ||
        this.sprite === "sESMDead2" ||
        this.sprite === "sESMExplode" ||
        this.sprite === "sESMFall" ||
        this.sprite === "sEArchAim"
      ) {
        this.animHold = true;
      }
    }

    draw(r) {
      let tint = null;
      if (this.kind === "oESM2") tint = "#d8e1ff";
      else if (this.kind === "oEShield") tint = "#9dbfe6";
      else if (this.kind === "oEBomber") tint = "#ffb88a";
      else if (this.kind === "oEBrute") tint = "#ff9a9a";
      else if (this.kind === "oENet") tint = "#e5c896";
      const alpha = Math.max(0, Math.min(1, this.rot));
      r.drawSpriteExt(this.sprite, this.imageIndex, this.x, this.y, this.right * this.drawScale, this.drawScale, 0, tint, alpha);
      if (this.kind === "oEShield" && this.dead === 0 && this.block === 1) {
        r.drawSpriteStretchedExt("sBarBG", 0, this.x + 16 * this.right - 7, this.y - 24, 14, 54, "#5a6b82", alpha);
        r.drawSpriteStretchedExt("sBar", 0, this.x + 16 * this.right - 4, this.y - 20, 8, 46, "#c2d4ea", alpha);
      }
      if (this.kind === "oEBomber" && this.dead === 0 && this.shootCooldown <= 10) {
        r.drawSpriteExt("sTorchFire", (performance.now() / 120) % 4, this.x + 14 * this.right, this.y - 10, 0.35, 0.35, 0, null, alpha);
      }
      if (this.kind === "oENet" && this.dead === 0 && this.shootCooldown <= 0) {
        r.drawSpriteExt("sNet", 0, this.x + 14 * this.right, this.y - 12, 0.98, 0.98, 0, null, alpha);
      }
      if (this.burn > 0 && this.dead < 2) {
        r.drawSpriteExt("sBurn", Math.floor(performance.now() / 120) % 2, this.x, this.y, 1, 1, 0, null, 1);
      }
    }
  }

  // =========================================================================
  // KINGS (oKingR & oKingB)
  // =========================================================================
  class King {
    constructor(kind, x, y) {
      this.kind = kind; // "oKingR" | "oKingB"
      this.x = x;
      this.y = y;
      this.homeX = x;
      this.homeY = y;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0;
      this.spd = 2;
      this.hor = 0;
      this.right = 1;
      this.left = x > 2000 ? -1 : 1; // FIXED: -1 for Blue King, +1 for Red King
      this.sprite = kind === "oKingR" ? "sKingR" : "sKingB";
      this.maskSprite = this.sprite;
      this.imageIndex = 0;
      this.imageSpeed = 1;
      this.animHold = false;
      this.depth = -67;
      this.walk = 0;
      this.track = null;
      this.kingtalk = 0;
      this.clickable = false;
      this.lastInteractor = null;
      this.destroy = false;
      this.climbing = false;
      this.climbDir = 0;
      this.stuckTicks = 0;
      this.lastX = x;
      this.lastY = y;
      this.ladderCooldown = 0;
    }

    getBox(nx = this.x, ny = this.y) {
      return P.getSpriteBox(this.maskSprite, nx, ny, 1, 1);
    }

    getHoverBox() {
      return this.getBox();
    }

    step(world) {
      const g = world.g;
      this.maskSprite = this.sprite;

      // Left (Red) castle unit picks up Blue King (even while walking back to throne!)
      if (this.left === -1 && g.captureB === 0 && this.clickable) {
        const inter = this.lastInteractor || world.allPlayers[g.selected] || world.msm;
        if (inter && inter.dead === 0 && inter.castle === "left") {
          g.captureB = 1;
          this.walk = 0;
          this.vspeed = 0;
          this.hspeed = 0;
          this.climbing = false;
          this.climbDir = 0;
          YTK.audio.playSfx(choose(["sndKingCaptured1", "sndKingCaptured2"]));
          YTK.audio.playSfx("sndCapture");
          world.mouseHover = null;
          g.text = 0;
          g.yy = 0;
          g.onscreentext = 1;
          g.onscreentexttype = 1;
          this.track = inter;
          this.depth = -101;
        }
      }
      // Right (Blue) castle unit picks up Red King in Versus (even while walking back to throne!)
      if (this.left === 1 && g.captureR === 0 && this.clickable) {
        const inter = this.lastInteractor;
        if (inter && inter.dead === 0 && inter.castle === "right") {
          g.captureR = 1;
          this.walk = 0;
          this.vspeed = 0;
          this.hspeed = 0;
          this.climbing = false;
          this.climbDir = 0;
          YTK.audio.playSfx(choose(["sndKingCaptured1", "sndKingCaptured2"]));
          YTK.audio.playSfx("sndCapture");
          world.mouseHover = null;
          g.text = 0;
          g.yy = 0;
          g.onscreentext = 1;
          g.onscreentexttype = 5;
          this.track = inter;
          this.depth = -101;
        }
      }
      this.lastInteractor = null;

      // Follow carrier (render behind blimp if carrier is inside basket)
      if ((this.left === -1 && g.captureB === 1) || (this.left === 1 && g.captureR === 1)) {
        if (this.track) {
          this.x = this.track.x;
          this.y = this.track.y - 15;
          this.depth = this.track.depth > -95 ? this.track.depth - 1 : -101;
          setSprite(this, this.left === -1 ? "sKingBCapture" : "sKingRCapture");
        }
      }

      // Drop if carrier died
      if (this.track && this.track.dead > 0) {
        this.track = null;
        this.walk = 1;
        this.depth = -67;
        mapSprite(this, "sKingBCapture", "sKingBGetUp");
        mapSprite(this, "sKingRCapture", "sKingRGetUp");
        this.imageIndex = 0;
        if (this.left === -1) {
          g.captureB = 0;
          g.onscreentext = 1;
          g.onscreentexttype = 3;
        } else {
          g.captureR = 0;
          g.onscreentext = 1;
          g.onscreentexttype = 7;
        }
        YTK.audio.playSfx("sndKingUncaptured1");
      }

      // Dropped king walks & climbs ladders back toward home throne
      if (this.ladderCooldown > 0) this.ladderCooldown--;
      if (this.walk === 1) {
        if (this.vspeed > 18) this.vspeed = 18;
        this.hor = this.spd * this.right;

        if (this.climbing) {
          this.gravity = 0;
          this.vspeed = 0;
          const lad = world.phys.findLadderAt(this.maskSprite, this.x, this.y, 12);
          if (!lad) {
            this.climbing = false;
            this.climbDir = 0;
          } else {
            this.x += (lad.x - this.x) * 0.25;
            // Open any closed trapdoor blocking the ladder shaft
            for (const td of world.trapdoors) {
              if (td.open === 0 && boxDistToBox(this.getBox(), td.closedBox) < 42) {
                td.open = 1;
                td.solid = false;
                YTK.audio.playSfx("sndDoorOpen");
              }
            }
            const nextY = this.y + this.climbDir * 3;
            this.y = nextY;
            const curBottom = this.getBox().bottom;
            if (this.climbDir < 0 && curBottom <= lad.box.top + 4) {
              this.y = lad.box.top - 64;
              this.climbing = false;
              this.climbDir = 0;
              this.vspeed = 0;
              this.ladderCooldown = 90;
            } else if (this.climbDir > 0 && (curBottom >= lad.box.bottom - 4 || world.phys.collidesSolid(this.maskSprite, this.x, this.y + 4, 1, 1, { includeGhost: false }))) {
              this.climbing = false;
              this.climbDir = 0;
              this.vspeed = 0;
              this.ladderCooldown = 90;
            }
          }
        } else {
          const onFloor = world.phys.isOnFloor(this.maskSprite, this.x, this.y, 1, 1, this.vspeed);
          this.gravity = !onFloor ? 0.8 : 0;

          this.vspeed += this.gravity;
          if (this.vspeed > 18) this.vspeed = 18;
          if (this.vspeed !== 0) {
            const steps = Math.max(1, Math.ceil(Math.abs(this.vspeed)));
            const sy = this.vspeed / steps;
            const prevBottom = this.getBox().bottom;
            for (let i = 0; i < steps; i++) {
              if (!world.phys.collidesSolid(this.maskSprite, this.x, this.y + sy, 1, 1, { includeGhost: this.vspeed > 0, prevBottom })) {
                this.y += sy;
              } else {
                this.vspeed = 0;
                break;
              }
            }
          }

          if (this.sprite === "sKingRWalk" || this.sprite === "sKingBWalk") {
            if (world.isTouchingGator(this.getBox())) {
              this.x = this.homeX;
              this.y = this.homeY;
              this.walk = 0;
              this.vspeed = 0;
              this.right = 1;
              this.stuckTicks = 0;
              setSprite(this, this.kind === "oKingR" ? "sKingR" : "sKingB", true);
              return;
            }

            if (Math.abs(this.x - this.homeX) <= 12 && Math.abs(this.y - this.homeY) <= 45) {
              this.x = this.homeX;
              this.y = this.homeY;
              this.walk = 0;
              this.vspeed = 0;
              this.right = 1;
              this.stuckTicks = 0;
              setSprite(this, this.kind === "oKingR" ? "sKingR" : "sKingB", true);
            } else {
              // Open any closed door in the King's path back to the throne
              const kBox = this.getBox();
              for (const d of world.doors) {
                if (d.open === 0 && d.hp > 0 && boxDistToBox(kBox, d.closedBox) < 48) {
                  d.open = 1;
                  d.solid = false;
                  YTK.audio.playSfx("sndDoorOpen");
                }
              }

              // If on a different floor than the throne (and off cooldown), seek and climb a ladder
              // whose vertical span actually reaches the King's current floor!
              let targetX = this.homeX;
              const needClimb = this.ladderCooldown <= 0 && Math.abs(this.y - this.homeY) > 45;
              const wantUp = this.homeY < this.y;

              // Manage trapdoors smartly:
              // - Open a closed trapdoor ONLY if the King needs to climb through it.
              // - Close an open trapdoor when walking horizontally across it so he doesn't fall in!
              for (const td of world.trapdoors) {
                const nearTd = boxDistToBox(kBox, td.closedBox) < 48;
                if (!nearTd) continue;
                const wantThroughTd =
                  needClimb &&
                  ((wantUp && td.closedBox.bottom < kBox.bottom + 12) ||
                    (!wantUp && td.closedBox.top >= kBox.bottom - 20 && Math.abs(this.x - td.x) < 44));
                if (wantThroughTd) {
                  if (td.open === 0) {
                    td.open = 1;
                    td.solid = false;
                    YTK.audio.playSfx("sndDoorOpen");
                  }
                } else if (td.open === 1 && !this.climbing && !td.isBlocked(world) && kBox.bottom <= td.closedBox.bottom + 8) {
                  td.open = 0;
                  td.solid = true;
                  td.angle = 0;
                  YTK.audio.playSfx("sndDoorClose");
                }
              }

              if (needClimb) {
                const curLad = world.phys.findLadderAt(this.maskSprite, this.x, this.y, 12);
                if (curLad) {
                  const destY = wantUp ? curLad.box.top : curLad.box.bottom;
                  const getsCloser = Math.abs(destY - this.homeY) < Math.abs(this.y - this.homeY) - 20;
                  const canGo = wantUp
                    ? kBox.bottom > curLad.box.top + 14 && curLad.box.bottom >= kBox.top - 24
                    : kBox.bottom < curLad.box.bottom - 14 && curLad.box.top <= kBox.bottom + 28;
                  if (getsCloser && canGo) {
                    this.climbing = true;
                    this.climbDir = wantUp ? -1 : 1;
                    this.x = curLad.x;
                    this.vspeed = 0;
                    this.gravity = 0;
                    this.stuckTicks = 0;
                  }
                }
                if (!this.climbing) {
                  let bestLad = null;
                  let bestDist = Infinity;
                  for (const ld of world.phys.ladders) {
                    const destY = wantUp ? ld.box.top : ld.box.bottom;
                    const getsCloser = Math.abs(destY - this.homeY) < Math.abs(this.y - this.homeY) - 20;
                    // Only consider ladders reachable from the King's current floor!
                    const reachable = wantUp
                      ? ld.box.bottom >= kBox.top - 24 && ld.box.top < kBox.top - 10
                      : ld.box.top <= kBox.bottom + 28 && ld.box.bottom > kBox.bottom + 24;
                    if (!getsCloser || !reachable) continue;
                    const dist = Math.abs(ld.x - this.x);
                    if (dist < bestDist) {
                      bestDist = dist;
                      bestLad = ld;
                    }
                  }
                  if (bestLad) targetX = bestLad.x;
                }
              }

              if (!this.climbing) {
                const dirToTarget = targetX >= this.x ? 1 : -1;
                this.right = dirToTarget;
                world.phys.walkHorizontal(this, this.spd * dirToTarget, 6);
              }

              // Track stuck timer so a dropped King never soft-locks forever
              if (Math.hypot(this.x - this.lastX, this.y - this.lastY) < 0.4) {
                this.stuckTicks++;
                if (this.stuckTicks > 240) {
                  this.x = this.homeX;
                  this.y = this.homeY;
                  this.walk = 0;
                  this.vspeed = 0;
                  this.right = 1;
                  this.stuckTicks = 0;
                  setSprite(this, this.kind === "oKingR" ? "sKingR" : "sKingB", true);
                }
              } else {
                this.stuckTicks = 0;
              }
              this.lastX = this.x;
              this.lastY = this.y;
            }
          }
        }
      }

      advanceSpriteAnim(this, () => {
        if (this.sprite === "sKingBGetUp") setSprite(this, "sKingBWalk", true);
        if (this.sprite === "sKingRGetUp") setSprite(this, "sKingRWalk", true);
      });
    }

    draw(r, world) {
      let sx = 1;
      if (this.sprite === "sKingRWalk") sx = this.right <= 0 ? 1 : -1;
      else if (this.sprite === "sKingBWalk") sx = this.right >= 0 ? 1 : -1;
      if (world && this.track == null) {
        world.renderOutline(r, this, this.sprite, this.imageIndex, this.x, this.y, sx, 1, 0);
      }
      r.drawSpriteExt(this.sprite, this.imageIndex, this.x, this.y, sx, 1, 0, null, 1);
    }
  }

  // =========================================================================
  // PROJECTILES & HITBOXES
  // =========================================================================
  class PlayerAttackObj {
    constructor(kind, x, y) {
      this.kind = kind; // "oAttkMask" | "oMArrow" | "oMFirebolt"
      this.x = x;
      this.y = y;
      this.sprite = kind === "oAttkMask" ? "sAttkMask" : kind === "oMFirebolt" ? "sTorchFire" : "sMArrow";
      this.sx = 1;
      this.sy = 1;
      this.angle = 0;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0;
      this.dead = 0;
      this.destroy = false;
      this.attktype = 0;
      this.id1 = null;
      this.ownerUnit = null;
      this.ownerCastle = "left";
      this.rot = 1;
      this.depth = 0;
      this.alarm0 = kind === "oAttkMask" ? 5 : -1;
      this.imageIndex = 0;
      this.imageSpeed = 1;
      this.animHold = false;
    }

    getBox() {
      if (this.kind === "oENetProj") {
        // Centered spinning hitbox so mid-air slashing and catching match the visual net
        const hw = 20 * (this.sx || 1);
        const hh = 18 * (this.sy || 1);
        return { left: this.x - hw, right: this.x + hw, top: this.y - hh, bottom: this.y + hh };
      }
      return P.getSpriteBox(this.sprite, this.x, this.y, this.sx, this.sy);
    }

    step(world) {
      if (this.alarm0 > 0) {
        this.alarm0--;
        if (this.alarm0 === 0) {
          this.destroy = true;
          return;
        }
      }

      if (this.kind === "oMFirebolt") {
        this.gravity = 0.14;
        this.vspeed += this.gravity;
        const steps = Math.max(1, Math.ceil(Math.hypot(this.hspeed, this.vspeed) / 6));
        const sx = this.hspeed / steps;
        const sy = this.vspeed / steps;
        for (let i = 0; i < steps; i++) {
          this.x += sx;
          this.y += sy;
          for (const t of world.torches) {
            if (t.open === 0 && P.boxesOverlap(this.getBox(), t.box)) {
              t.open = 1;
              for (const dk of world.darkness) {
                if (P.boxesOverlap(t.box, dk.box)) dk.visible = false;
              }
              YTK.audio.playSfx("sndFire");
            }
          }
          if (world.checkPlayerProjectileHits(this) || world.phys.collidesSolid("sAttkMask", this.x, this.y)) {
            if (this.attktype === 8) {
              // Charged Big Fireball AoE splash (skips direct target, checks LOS, grants XP!)
              for (const en of world.enemies) {
                if (
                  en !== this.id1 &&
                  en.hp > 0 &&
                  Math.hypot(en.x - this.x, en.y - this.y) < 88 &&
                  world.phys.hasLOS(this.x, this.y, en.x, en.y, null)
                ) {
                  en.hp -= 1;
                  en.burn = 2;
                  en.vspeed = -4;
                  en.hspeed = (en.x >= this.x ? 1 : -1) * 5;
                  if (this.ownerUnit) this.ownerUnit.gainXp(1);
                }
              }
              if (world.mp && world.mp.isVersus()) {
                for (const pl of world.allPlayers) {
                  if (
                    pl !== this.id1 &&
                    pl.dead === 0 &&
                    pl.castle !== this.ownerCastle &&
                    Math.hypot(pl.x - this.x, pl.y - this.y) < 88 &&
                    world.phys.hasLOS(this.x, this.y, pl.x, pl.y, null)
                  ) {
                    pl.takeDamage(world, 1);
                    pl.vspeed = -4;
                    pl.hspeed = (pl.x >= this.x ? 1 : -1) * 5;
                    if (this.ownerUnit) this.ownerUnit.gainXp(1);
                  }
                }
              }
              const targetDoorLeft = this.ownerCastle === "right" ? 1 : 0;
              for (const d of world.doors) {
                if (d.left === targetDoorLeft && d.open === 0 && d.hp > 0 && Math.hypot(d.x - this.x, d.y - this.y) < 95) {
                  d.hp = Math.max(0, d.hp - 1);
                }
              }
            }
            YTK.audio.playSfx("sndFire");
            this.destroy = true;
            return;
          }
        }
        if (this.x < -120 || this.x > world.width + 120 || this.y < -200 || this.y > world.height + 200) {
          this.destroy = true;
          return;
        }
        advanceSpriteAnim(this);
        return;
      }

      if (this.kind === "oMArrow") {
        if (this.dead === 0) {
          this.gravity = 0.4;
          this.vspeed += this.gravity;
          const steps = Math.max(1, Math.ceil(Math.hypot(this.hspeed, this.vspeed) / 6));
          const sx = this.hspeed / steps;
          const sy = this.vspeed / steps;

          for (let i = 0; i < steps; i++) {
            this.x += sx;
            this.y += sy;
            this.angle = pointDirDeg(0, 0, this.hspeed, this.vspeed);

            // Flaming arrows light unlit tunnel torches just like Mage firebolts!
            if (this.sprite === "sMFArrow") {
              for (const t of world.torches) {
                if (t.open === 0 && P.boxesOverlap(this.getBox(), t.box)) {
                  t.open = 1;
                  for (const dk of world.darkness) {
                    if (P.boxesOverlap(t.box, dk.box)) dk.visible = false;
                  }
                  YTK.audio.playSfx("sndFire");
                }
              }
            }

            // Check collisions per substep so fast arrows never tunnel!
            if (world.checkPlayerProjectileHits(this)) {
              break;
            }
            // Use small centered mask instead of unrotated sprite AABB for wall/ceiling hits
            if (
              world.phys.collidesSolid("sAttkMask", this.x, this.y, 0.5, 0.5, { includeGhost: false })
            ) {
              this.dead = 1;
              break;
            }
          }
        }
        if (this.dead === 1) {
          this.destroy = true;
          YTK.audio.playSfx("sndArrowHit");
          world.spawnDummyArrow(this);
          return;
        }
      } else {
        // sAttkMask
        const owner = this.ownerUnit || world.msm;
        if (this.attktype === 0 || this.attktype === 4) {
          this.sx = 4;
        } else if (this.attktype === 1) {
          this.sx = 4;
          this.sy = 5.5;
          if (owner) this.y = owner.y;
        } else if (this.attktype === 2) {
          this.sx = 7;
          if (owner) this.hspeed = (owner.spd - owner.burden) * owner.right;
        } else if (this.attktype === 3) {
          this.sx = 3;
          this.sy = 4;
          if (owner) {
            this.x = owner.x;
            this.y = owner.y + 50;
          }
        } else if (this.attktype === 7) {
          this.sx = 3.2;
          this.sy = 3.5;
        }
        this.x += this.hspeed;
        world.checkPlayerProjectileHits(this);
        if (this.dead === 1) {
          this.destroy = true;
          YTK.audio.playSfx(choose(["sndSwordHit1", "sndSwordHit2", "sndSwordHit3"]));
          return;
        }
      }

      if (this.x < -100 || this.x > world.width + 100 || this.y > world.height + 200) {
        this.destroy = true;
      }
      advanceSpriteAnim(this);
    }

    draw(r) {
      if (this.kind === "oAttkMask") return; // invisible hitbox
      if (this.kind === "oMFirebolt") {
        const sc = this.attktype === 8 ? 1.15 : 0.55;
        r.drawSpriteExt("sTorchFire", (performance.now() / 80) % 4, this.x, this.y, sc, sc, 0, null, 0.95);
        return;
      }
      r.drawSpriteExt(this.sprite, this.imageIndex, this.x, this.y, 1, 1, this.angle, null, this.rot);
    }
  }

  class DummyArrow {
    constructor(srcArrow) {
      this.x = srcArrow.x;
      this.y = srcArrow.y;
      this.sprite = srcArrow.sprite;
      this.angle = srcArrow.angle;
      this.id1 = srcArrow.id1;
      this.id2 = this.id1 ? srcArrow.y - this.id1.y : 0;
      this.dx = this.id1 ? Math.max(-22, Math.min(22, srcArrow.x - this.id1.x)) : 0;
      this.rot = 4;
      this.depth = 0;
      this.alarm0 = 2;
      this.destroy = false;
    }

    step() {
      this.rot -= 0.02;
      if (this.rot <= 0) {
        this.destroy = true;
        return;
      }
      if (this.alarm0 > 0) {
        this.alarm0--;
        if (this.alarm0 === 0) {
          this.depth = 70;
        }
      }
      if (this.id1) {
        if (this.id1.destroy) {
          this.id1 = null;
        } else if (this.id1.dead === 0) {
          this.x = this.id1.x + (this.dx || 0);
          this.y = this.id1.y + this.id2;
        } else {
          this.angle = 270;
          this.y = this.id1.y + 30;
        }
      }
    }

    draw(r) {
      r.drawSpriteExt(this.sprite, 0, this.x, this.y, 1, 1, this.angle, null, Math.min(1, this.rot));
    }
  }

  class EnemyAttackObj {
    constructor(kind, x, y) {
      this.kind = kind; // "oEAttk" | "oEArrow" | "oEBomb" | "oENetProj"
      this.x = x;
      this.y = y;
      this.sprite =
        kind === "oEAttk"
          ? "sAttkMask"
          : kind === "oEBomb"
          ? "sBoulder"
          : kind === "oENetProj"
          ? "sNet"
          : "sMArrow";
      this.sx = 1;
      this.sy = 1;
      this.angle = 0;
      this.hspeed = 0;
      this.vspeed = 0;
      this.gravity = 0;
      this.dead = 0;
      this.destroy = false;
      this.attktype = 0;
      this.depth = 0;
      this.alarm0 = 5;
    }

    getBox() {
      if (this.kind === "oENetProj") {
        // Centered spinning hitbox so mid-air slashing and catching match the visual net
        const hw = 20 * (this.sx || 1);
        const hh = 18 * (this.sy || 1);
        return { left: this.x - hw, right: this.x + hw, top: this.y - hh, bottom: this.y + hh };
      }
      return P.getSpriteBox(this.sprite, this.x, this.y, this.sx, this.sy);
    }

    step(world) {
      if (this.alarm0 > 0) {
        this.alarm0--;
        if (this.alarm0 === 0 && this.attktype !== 5 && this.kind !== "oEBomb" && this.kind !== "oENetProj") {
          this.destroy = true;
          return;
        }
      }

      if (this.kind === "oENetProj") {
        if (this.dead === 1) {
          this.destroy = true;
          return;
        }
        this.gravity = 0.28;
        this.vspeed += this.gravity;
        const steps = Math.max(1, Math.ceil(Math.hypot(this.hspeed, this.vspeed) / 6));
        const sx = this.hspeed / steps;
        const sy = this.vspeed / steps;
        for (let i = 0; i < steps; i++) {
          this.x += sx;
          this.y += sy;
          this.angle = (this.angle + 8) % 360;
          if (world.checkEnemyNetHit(this) || world.phys.collidesSolid("sAttkMask", this.x, this.y, 0.6, 0.6)) {
            this.destroy = true;
            return;
          }
        }
        if (this.x < -100 || this.x > world.width + 100 || this.y > world.height + 200) {
          this.destroy = true;
        }
        return;
      }

      if (this.kind === "oEBomb") {
        if (this.dead === 1) {
          this.alarm0--;
          if (this.alarm0 <= 0) this.destroy = true;
          return;
        }
        this.gravity = 0.35;
        this.vspeed += this.gravity;
        const steps = Math.max(1, Math.ceil(Math.hypot(this.hspeed, this.vspeed) / 6));
        const sx = this.hspeed / steps;
        const sy = this.vspeed / steps;
        for (let i = 0; i < steps; i++) {
          this.x += sx;
          this.y += sy;
          this.angle = (this.angle + 12) % 360;
          if (world.checkEnemyBombHit(this) || world.phys.collidesSolid("sAttkMask", this.x, this.y)) {
            world.detonateEnemyBomb(this);
            this.dead = 1;
            this.alarm0 = 14;
            this.sprite = "sESMExplode";
            return;
          }
        }
        if (this.x < -100 || this.x > world.width + 100 || this.y > world.height + 200) {
          this.destroy = true;
        }
        return;
      }

      if (this.attktype === 0) {
        this.sx = 4.6;
      } else if (this.attktype === 6) {
        this.sx = 4.5;
        this.sy = 1.6;
      } else if (this.attktype === 5) {
        this.gravity = 0.3;
        this.vspeed += this.gravity;
        const steps = Math.max(1, Math.ceil(Math.hypot(this.hspeed, this.vspeed) / 6));
        const sx = this.hspeed / steps;
        const sy = this.vspeed / steps;
        for (let i = 0; i < steps; i++) {
          this.x += sx;
          this.y += sy;
          this.angle = pointDirDeg(0, 0, this.hspeed, this.vspeed);
          if (world.checkEnemyProjectileHits(this)) {
            this.destroy = true;
            return;
          }
          if (world.phys.collidesSolid("sAttkMask", this.x, this.y, 0.5, 0.5)) {
            YTK.audio.playSfx("sndArrowHit");
            this.destroy = true;
            return;
          }
        }
      }

      if (this.attktype !== 5) {
        world.checkEnemyProjectileHits(this);
      }

      if (this.x < -100 || this.x > world.width + 100 || this.y > world.height + 200) {
        this.destroy = true;
      }
    }

    draw(r) {
      if (this.kind === "oEAttk") return;
      if (this.kind === "oEBomb") {
        if (this.dead === 1) {
          r.drawSpriteExt("sESMExplode", Math.min(3, Math.floor((14 - this.alarm0) / 3)), this.x, this.y, 0.9, 0.9, 0, null, 0.9);
        } else {
          r.drawSpriteExt("sBoulder", 0, this.x, this.y, 0.32, 0.32, this.angle, "#2d2a32", 1);
          r.drawSpriteExt("sTorchFire", (performance.now() / 90) % 4, this.x, this.y - 10, 0.35, 0.35, 0, null, 1);
        }
        return;
      }
      if (this.kind === "oENetProj") {
        r.drawSpriteExt(this.sprite, 0, this.x, this.y, this.sx, this.sy, this.angle, null, 1);
        return;
      }
      r.drawSpriteExt(this.sprite, 0, this.x, this.y, 1, 1, this.angle, null, 1);
    }
  }

  // =========================================================================
  // WORLD INTERACTABLES & PROPS
  // =========================================================================
  class Door {
    constructor(x, y, sx, sy, depth) {
      this.x = x;
      this.y = y;
      this.sx = sx;
      this.sy = sy;
      this.depth = depth;
      this.hp = 8;
      this.hpmax = 8;
      this.broken = 0; // 0 intact, 1 damaged, -1 uses imageIndex for sDoorBroken
      this.left = x > 2000 ? 0 : 1;
      this.open = 0;
      this.solid = true;
      this.sprite = "sDoor";
      this.imageIndex = 0;
      this.animHold = false;
      this.clickable = false;
      this.lastInteractor = null;
      this.closedBox = P.getSpriteBox("sDoor", x, y, sx, sy);
    }

    getHoverBox() {
      return this.closedBox;
    }

    reset() {
      this.hp = 8;
      this.broken = 0;
      this.sprite = "sDoor";
      this.imageIndex = 0;
      this.animHold = false;
      this.solid = true;
      this.open = 0;
    }

    step(world) {
      if (this.hp < 5 && this.hp > 0) this.broken = 1;
      if (this.hp < 1 && this.sprite !== "sDoorBroken") {
        this.solid = false;
        this.sprite = "sDoorBroken";
        this.imageIndex = 0;
        this.animHold = false;
        this.broken = -1;
        YTK.audio.playSfx("sndDoorBroken");
      }

      // Toggle owning castle's door safely (Left castle -> left===1 Red door, Right castle -> left===0 Blue door)
      const inter = this.lastInteractor;
      const canToggle = inter ? (inter.castle === "right" ? 0 : 1) === this.left : this.left === 1;
      if (this.clickable && canToggle && this.hp > 0) {
        if (this.open === 0) {
          this.open = 1;
          YTK.audio.playSfx("sndDoorOpen");
        } else {
          let blockedByPlayer = false;
          for (const pl of world.allPlayers) {
            if (pl.dead === 0 && P.boxesOverlap(this.closedBox, pl.getBox())) {
              blockedByPlayer = true;
              break;
            }
          }
          let blockedByEnemy = false;
          for (const e of world.enemies) {
            if (e.dead === 0 && P.boxesOverlap(this.closedBox, e.getBox())) {
              blockedByEnemy = true;
              break;
            }
          }
          if (!blockedByPlayer && !blockedByEnemy) {
            this.open = 0;
            YTK.audio.playSfx("sndDoorClose");
          }
        }
      }
      this.lastInteractor = null;

      // Auto open Blue door when AI enemy carrying Red King approaches (non-Versus)
      if (
        !(world.mp && world.mp.isVersus()) &&
        this.open === 0 &&
        this.left === 0 &&
        this.hp > 0 &&
        world.g.captureR === 1 &&
        world.kingR
      ) {
        if (boxDistToBox(this.closedBox, world.kingR.getBox()) < 40) {
          this.open = 1;
          YTK.audio.playSfx("sndDoorOpen");
        }
      }

      if (this.hp > 0) {
        if (this.open === 0) {
          this.sprite = "sDoor";
          this.solid = true;
        } else {
          this.sprite = "sDoorOpen";
          this.solid = false;
        }
      } else if (this.sprite === "sDoorBroken") {
        const sp = window.YTK_DATA.sprites.sDoorBroken;
        if (!this.animHold) {
          this.imageIndex += sp.spd / 60;
          if (this.imageIndex >= sp.frames.length) {
            this.imageIndex = sp.frames.length - 1;
            this.animHold = true;
          }
        }
      }
    }

    draw(r, world) {
      const frame = this.broken === -1 ? this.imageIndex : this.broken;
      if (world && this.hp > 0) {
        world.renderOutline(r, this, this.sprite, frame, this.x, this.y, this.sx, this.sy, 0);
      }
      r.drawSpriteExt(this.sprite, frame, this.x, this.y, this.sx, this.sy, 0, null, 1);
    }
  }

  class Trapdoor {
    constructor(x, y, sx, sy, depth) {
      this.x = x;
      this.y = y;
      this.sx = sx;
      this.sy = sy;
      this.depth = depth;
      this.open = 0;
      this.solid = true;
      this.angle = 0;
      this.clickable = false;
      this.closedBox = P.getSpriteBox("sTrapdoor", x, y, sx, sy);
    }

    getHoverBox() {
      return this.closedBox;
    }

    isBlocked(world) {
      // Only block when a unit's body is actually inside the closing gap or climbing through the shaft.
      // Standing safely on top of the floor beside/above the trapdoor will NOT block closing.
      const gapBox = {
        left: this.closedBox.left + 2,
        right: this.closedBox.right - 2,
        top: this.closedBox.top + 8,
        bottom: this.closedBox.bottom + 8,
      };
      for (const pl of world.allPlayers) {
        if (pl.dead !== 0) continue;
        if (pl.climb) {
          if (
            Math.abs(pl.x - this.x) < 34 &&
            pl.y >= this.closedBox.top - 36 &&
            pl.y <= this.closedBox.bottom + 42
          ) {
            return true;
          }
          continue;
        }
        const pb = pl.getBox();
        if (pb.bottom > gapBox.top + 10 && P.boxesOverlap(gapBox, pb)) return true;
      }
      for (const e of world.enemies) {
        if (e.dead !== 0) continue;
        if (e.climb === 1) {
          if (
            Math.abs(e.x - this.x) < 34 &&
            e.y >= this.closedBox.top - 36 &&
            e.y <= this.closedBox.bottom + 42
          ) {
            return true;
          }
          continue;
        }
        const eb = e.getBox();
        if (eb.bottom > gapBox.top + 10 && P.boxesOverlap(gapBox, eb)) return true;
      }
      return false;
    }

    step(world) {
      if (this.clickable) {
        if (this.open === 0) {
          this.open = 1;
          this.solid = false;
          YTK.audio.playSfx("sndDoorOpen");
        } else if (!this.isBlocked(world)) {
          this.open = 0;
          this.solid = true;
          // Push any unit standing right on top cleanly onto the closed trapdoor surface so they never get stuck
          for (const pl of world.allPlayers) {
            if (pl.dead === 0 && P.boxesOverlap(this.closedBox, pl.getBox())) {
              pl.y = this.closedBox.top - 64;
              pl.vspeed = 0;
            }
          }
          for (const e of world.enemies) {
            if (e.dead === 0 && P.boxesOverlap(this.closedBox, e.getBox())) {
              e.y = this.closedBox.top - 64;
              e.vspeed = 0;
            }
          }
          YTK.audio.playSfx("sndDoorClose");
        }
      }

      if (this.open === 1 && this.angle < 90) this.angle += 5;
      if (this.open === 0 && this.angle > 0) this.angle -= 5;
    }

    draw(r, world) {
      if (world) world.renderOutline(r, this, "sTrapdoor", 0, this.x, this.y, this.sx, this.sy, this.angle);
      r.drawSpriteExt("sTrapdoor", 0, this.x, this.y, this.sx, this.sy, this.angle, null, 1);
    }
  }

  class Bridge {
    constructor(x, y, sx, sy, depth) {
      this.x = x;
      this.y = y;
      this.sx = sx;
      this.sy = sy;
      this.depth = depth;
      this.left = x > 2000 ? 0 : 1;
      this.angle = this.left === 0 ? -90 : 90;
      this.solid = true;
    }

    stepVisual(world) {
      const g = world.g;
      if (this.left === 0) {
        if (g.bridgeR === 0 && this.angle > -90) this.angle -= 2;
        if (g.bridgeR === 1 && this.angle < 0) this.angle += 2;
      } else {
        if (g.bridgeL === 0 && this.angle < 90) this.angle += 2;
        if (g.bridgeL === 1 && this.angle > 0) this.angle -= 2;
      }
    }

    step(world) {
      this.stepVisual(world);
      const g = world.g;

      // Enemy AI carrying Red King automatically opens Blue's drawbridge (disabled in Versus!)
      if (!(world.mp && world.mp.isVersus()) && g.captureR === 1 && world.kingR && this.left === 0 && g.bridgeR === 0) {
        const brBox = P.getSpriteBox("sBridge", this.x, this.y, this.sx, this.sy);
        const dist = boxDistToBox(brBox, world.kingR.getBox());
        if (dist < 200) {
          g.bridgeR = 1;
          YTK.audio.playSfx("sndBridge");
        }
      }
    }

    draw(r) {
      r.drawSpriteExt("sBridge", 0, this.x, this.y, this.sx, 1, this.angle, null, 1);
    }
  }

  class BridgeTarget {
    constructor(x, y, sx, sy, angle, depth) {
      this.x = x;
      this.y = y;
      this.sx = sx;
      this.sy = sy;
      this.angle = angle;
      this.depth = depth;
      this.left = x > 2000 ? 0 : 1;
      this.color = this.left === 1 ? "#ff0000" : "#0000ff";
      this.clickable = false;
      this.box = P.getSpriteBox("sBridgeTarget", x, y, sx, sy);
    }

    getHoverBox() {
      return this.box;
    }

    step(world) {
      const g = world.g;
      if (this.left === 1) {
        this.angle = g.bridgeL === 1 ? 30 : 0;
      } else {
        this.angle = g.bridgeR === 1 ? -30 : 0;
      }
    }

    draw(r, world) {
      if (world) world.renderOutline(r, this, "sBridgeTarget", 0, this.x, this.y, this.sx, this.sy, this.angle);
      r.drawSpriteExt("sBridgeTarget", 0, this.x, this.y, this.sx, this.sy, this.angle, this.color, 1);
    }
  }

  class Crank {
    constructor(x, y, sx, sy, depth) {
      this.x = x;
      this.y = y;
      this.sx = sx;
      this.sy = sy;
      this.depth = depth;
      this.left = x > 2000 ? 0 : 1;
      this.open = 2;
      this.crank = 0;
      this.alarm0 = -1;
      this.clickable = false;
      this.box = P.getSpriteBox("sCrankMask", x, y, sx, sy);
    }

    getHoverBox() {
      return this.box;
    }

    step(world) {
      const g = world.g;
      if (this.alarm0 > 0) {
        this.alarm0--;
        if (this.alarm0 === 0) {
          this.alarm0 = -1;
          if (this.open === 0) this.open = 3;
          if (this.open === 1) this.open = 2;
          g.crankL = 0;
          g.crankR = 0;
        }
      }

      if (this.clickable && g.crankL === 0 && g.crankR === 0) {
        if (this.left === 0) {
          g.bridgeR = g.bridgeR ? 0 : 1;
          g.crankR = 1;
        } else {
          g.bridgeL = g.bridgeL ? 0 : 1;
          g.crankL = 1;
        }
        YTK.audio.playSfx("sndBridge");
      }

      if (this.open === 0) {
        this.crank += 10;
        if (this.alarm0 < 1) this.alarm0 = 60;
      }
      if (this.open === 1) {
        this.crank -= 10;
        if (this.alarm0 < 1) this.alarm0 = 60;
      }

      if (g.crankL === 1 && this.left === 1) this.open = g.bridgeL;
      if (g.crankR === 1 && this.left === 0) this.open = g.bridgeR;
    }

    draw(r, world) {
      if (world) world.renderOutline(r, this, "sCrank", 0, this.x, this.y, this.sx, this.sy, this.crank);
      r.drawSpriteExt("sCrank", 0, this.x, this.y, this.sx, this.sy, this.crank, null, 1);
    }
  }

  class Boulder {
    constructor(x, y, depth) {
      this.x = x;
      this.y = y;
      this.depth = depth;
      this.open = -1;
      this.stop = 1;
      this.hspeed = 0;
      this.alarm0 = -1;
      this.alarm1 = -1;
      this.clickable = false;
    }

    getHoverBox() {
      return P.getSpriteBox("sBoulder", this.x, this.y, 1, 1);
    }

    step(world) {
      if (this.alarm0 > 0) {
        this.alarm0--;
        if (this.alarm0 === 0) {
          this.alarm0 = -1;
          this.stop = 1;
          this.hspeed = 0;
        }
      }
      if (this.alarm1 > 0) {
        this.alarm1--;
        if (this.alarm1 === 0) {
          this.alarm1 = -1;
          if (this.stop === 1 && this.open === 1) {
            this.open = -1;
            this._setMaskSolid(world, true);
            YTK.audio.playSfx("sndBoulder");
            this.alarm0 = 60;
            this.hspeed = 1;
            this.stop = 0;
          }
        }
      }

      if (this.clickable && this.stop === 1) {
        this.stop = 0;
        this.alarm0 = 60;
        this.hspeed = this.open;
        YTK.audio.playSfx("sndBoulder");
        if (this.open === -1) {
          this.open = 1;
          this._setMaskSolid(world, false);
          this.alarm1 = 180;
        } else {
          this.open = -1;
          this.alarm1 = -1;
          this._setMaskSolid(world, true);
        }
      }

      this.x += this.hspeed;
    }

    _setMaskSolid(world, isSolid) {
      for (const bm of world.phys.boulderMasks) {
        bm.solid = isSolid;
        if (isSolid) {
          // Gently push players, enemies, and dropped Kings out if standing in closing shaft gap
          for (const pl of world.allPlayers) {
            if (pl.dead === 0 && P.boxesOverlap(pl.getBox(), bm.box)) {
              pl.y = bm.box.top - 64;
              pl.vspeed = 0;
            }
          }
          for (const en of world.enemies) {
            if (en.dead === 0 && P.boxesOverlap(en.getBox(), bm.box)) {
              en.y = bm.box.top - 64;
              en.vspeed = 0;
            }
          }
          if (world.kingR && world.g.captureR === 0 && P.boxesOverlap(world.kingR.getBox(), bm.box)) {
            world.kingR.y = bm.box.top - 64;
            world.kingR.vspeed = 0;
          }
          if (world.kingB && world.g.captureB === 0 && P.boxesOverlap(world.kingB.getBox(), bm.box)) {
            world.kingB.y = bm.box.top - 64;
            world.kingB.vspeed = 0;
          }
        }
      }
    }

    draw(r, world) {
      if (world) world.renderOutline(r, this, "sBoulder", 0, this.x, this.y, 1, 1, 0);
      r.drawSpriteExt("sBoulder", 0, this.x, this.y, 1, 1, 0, null, 1);
    }
  }

  class Torch {
    constructor(x, y, depth) {
      this.x = x;
      this.y = y;
      this.depth = -20; // Behind players (-100) and enemies (-34) so units walk in front of wall torches
      this.open = 0;
      this.index = 0;
      this.clickable = false;
      this.box = P.getSpriteBox("sTorch", x, y, 1, 1);
    }

    getHoverBox() {
      return this.box;
    }

    step(world) {
      if (this.clickable) {
        this.open = this.open ? 0 : 1;
        for (const d of world.darkness) {
          if (P.boxesOverlap(this.box, d.box)) {
            d.visible = this.open === 0;
          }
        }
        // Fixed sound polarity: sndFire when lighting (open=1), sndHit when extinguishing (open=0)
        if (this.open === 1) {
          YTK.audio.playSfx("sndFire");
        } else {
          YTK.audio.playSfx("sndHit");
        }
      }
      this.index += 0.2;
    }

    draw(r, world) {
      if (world) world.renderOutline(r, this, "sTorch", 0, this.x, this.y, 1, 1, 0);
      r.drawSpriteExt("sTorch", 0, this.x, this.y, 1, 1, 0, null, 1);
      if (this.open === 1) {
        r.drawSpriteExt("sTorchFireGlow", this.index, this.x + 2, this.y - 3, 1, 1, 0, null, 0.85);
        r.drawSpriteExt("sTorchFire", this.index, this.x, this.y - 50, 1, 1, 0, null, 1);
      }
    }
  }

  class OilCan {
    constructor(x, y, depth) {
      this.x = x;
      this.y = y;
      this.depth = depth;
      this.hide = 1;
      this.taken = 0;
      this.clickable = false;
      this.lastInteractor = null;
      this.box = P.getSpriteBox("sOil", x, y, 1, 1);
    }

    getHoverBox() {
      return this.box;
    }

    step(world) {
      if (this.taken === 1) return;
      const g = world.g;
      // Find nearest darkness panel
      let nearDark = null;
      let bestD = Infinity;
      for (const d of world.darkness) {
        const dist = Math.hypot(d.x - this.x, d.y - this.y);
        if (dist < bestD) {
          bestD = dist;
          nearDark = d;
        }
      }
      this.hide = nearDark && nearDark.visible ? 1 : 0;

      if (this.clickable && this.hide === 0 && this.taken === 0 && (g.CanOfOil === 0 || (world.mp && world.mp.isVersus()))) {
        const picker = this.lastInteractor || world.allPlayers[g.selected] || world.msm;
        const pickerCastle = picker ? picker.castle : "left";
        this.taken = 1;
        world.mouseHover = null;
        g.text = 0;
        g.xx = 0;
        g.yy = 0;
        g.onscreentext = 1;
        g.onscreentexttype = 4;
        world.oilRespawnTimer = 4000;
        YTK.audio.playSfx("sndHeal1");
        if (!(world.mp && world.mp.isVersus())) {
          g.CanOfOil = 1;
        }
        for (const u of world.allPlayers) {
          if (u.kind === "oMArcher" && u.castle === pickerCastle && u.arrow < 0) {
            u.arrow = 0;
          }
        }
      }
      this.lastInteractor = null;
    }

    draw(r, world) {
      if (this.taken === 1) return;
      if (world) world.renderOutline(r, this, "sOil", 0, this.x, this.y, 1, 1, 0);
      r.drawSpriteExt("sOil", 0, this.x, this.y, 1, 1, 0, null, 1);
    }
  }

  class Gator {
    constructor(x, y, depth) {
      this.x = x;
      this.y = y;
      this.depth = depth;
      this.vspeed = 0.4;
      this.down = 1;
      this.clickable = false;
    }

    getBox() {
      return P.getSpriteBox("sGator", this.x, this.y, 1, 1);
    }

    getHoverBox() {
      return this.getBox();
    }

    step(world) {
      if (this.down === 1) {
        if (this.vspeed < 0.4) this.vspeed += 0.02;
      } else {
        if (this.vspeed > -0.4) this.vspeed -= 0.02;
      }
      if (this.vspeed >= 0.4) this.down = 0;
      if (this.vspeed <= -0.4) this.down = 1;
      this.y += this.vspeed;

      if (this.clickable) {
        YTK.audio.playSfxUnique("sndCrocodile");
      }

      const gBox = this.getBox();
      for (const pl of world.allPlayers) {
        if (pl.dead === 0 && P.boxesOverlap(gBox, pl.getBox())) {
          pl.takeDamage(world, 999, true);
          YTK.audio.playSfxUnique("sndCrocodileEat");
        }
      }
      for (const e of world.enemies) {
        if (e.hp > 0 && P.boxesOverlap(gBox, e.getBox())) {
          e.hp = 0;
          YTK.audio.playSfxUnique("sndCrocodileEat");
        }
      }
    }

    draw(r, world) {
      if (world) world.renderOutline(r, this, "sGator", 0, this.x, this.y, 1, 1, 0);
      r.drawSpriteExt("sGator", 0, this.x, this.y, 1, 1, 0, null, 1);
    }
  }

  class Blimp {
    constructor(kind, x, y, depth) {
      this.kind = kind; // "oBlimpR" | "oBlimpB"
      this.sprite = kind === "oBlimpR" ? "sBlimpR" : "sBlimpB";
      this.x = x;
      this.y = y;
      this.xx = x;
      this.yy = y;
      this.dx = 0;
      this.dy = 0;
      this.depth = -95; // Just behind players (-100) so players stand visibly inside the basket
      this.left = x > 2000 ? -1 : 1;
      this.high = 0; // 0 = docked, 1 = ascending & flying across arena, 2 = emergency descent (punctured)
      this.hp = 3;
      this.maxHp = 3;
      this.damaged = false;
      this.repairTimer = 0;
      this.cargoCooldown = 0;
      this.cargoLeft = 3;
      this.launchTicks = 0;
      this.hspeed = 0;
      this.vspeed = 0;
      this.clickable = false;
      this.lastInteractor = null;
    }

    getHoverBox() {
      return P.getSpriteBox(this.sprite, this.x, this.y, 1, 1);
    }

    getBalloonHitBox() {
      return {
        left: this.x - 118,
        right: this.x + 118,
        top: this.y - 108,
        bottom: this.y + 42,
      };
    }

    puncture(dmg = 1) {
      if (this.high !== 1 || this.hp <= 0) return;
      this.hp = Math.max(0, this.hp - dmg);
      this.damaged = true;
      YTK.audio.playSfx(this.hp <= 0 ? "sndFire" : "sndSwordHit2");
      if (this.hp <= 0) {
        this.high = 2; // Emergency descent!
        this.hspeed *= 0.35;
        this.vspeed = 1.6;
      }
    }

    dropCargo(world, dropper) {
      if (this.high !== 1 || this.cargoLeft <= 0 || this.cargoCooldown > 0) return false;
      this.cargoLeft--;
      this.cargoCooldown = 130;
      world.cargos.push(new BlimpCargo(this.x, this.y + 135, dropper ? dropper.castle : "left", this.hspeed * 0.45));
      YTK.audio.playSfx("sndSwing1");
      return true;
    }

    step(world) {
      const oldX = this.x;
      const oldY = this.y;

      if (this.repairTimer > 0) {
        this.repairTimer--;
        if (this.repairTimer === 0) {
          this.hp = this.maxHp;
          this.damaged = false;
        }
      }
      if (this.cargoCooldown > 0) this.cargoCooldown--;

      if (this.clickable && this.high === 0 && this.repairTimer <= 0) {
        const active = this.lastInteractor || world.allPlayers[world.g.selected] || world.msm;
        const alreadyInside = active && active.ridingBlimp === this && active.depth > this.depth;
        if (alreadyInside) {
          this.high = 1;
          this.launchTicks = 0;
          this.cargoLeft = 3;
          this.cargoCooldown = 45;
          this.hp = this.maxHp;
          this.damaged = false;
          YTK.audio.playSfx("sndDoorOpen");
        } else if (active && active.dead === 0) {
          // Transport nearby unit into the blimp basket so they are drawn behind it first
          active.x = this.x;
          active.y = this.y + 58;
          active.hspeed = 0;
          active.vspeed = 0;
          active.ridingBlimp = this;
          active.depth = -90;
          YTK.audio.playSfx("sndJump");
        }
      } else if (this.clickable && this.high === 1) {
        // Pressing Use (C) or clicking while airborne drops cargo barrel onto enemies/doors below!
        const active = this.lastInteractor || world.allPlayers[world.g.selected] || world.msm;
        if (active && active.ridingBlimp === this) {
          this.dropCargo(world, active);
        }
      }
      this.lastInteractor = null;

      if (this.high === 1) {
        this.launchTicks++;
        // Gentle initial takeoff: lift slowly first, then ease smoothly into horizontal cruise
        const targetY = 260;
        if (this.y > targetY + 4) {
          this.vspeed = Math.max(-1.6, this.vspeed - 0.04);
        } else {
          this.vspeed *= 0.9;
        }
        const horizRamp = Math.min(1, Math.max(0, (this.launchTicks - 28) / 140));
        const dmgMult = this.hp <= 1 ? 0.65 : this.hp <= 2 ? 0.85 : 1;
        let windPush = 0;
        if (world.windGust && this.y >= world.windGust.y - 160 && this.y <= world.windGust.y + 160) {
          if (Math.abs(this.x - world.windGust.x) < world.windGust.halfW) {
            windPush = world.windGust.dir * world.windGust.strength;
          }
        }
        const targetVx = 2.5 * this.left * horizRamp * dmgMult + windPush;
        this.hspeed += (targetVx - this.hspeed) * 0.018;
      } else if (this.high === 2) {
        // Punctured emergency descent: drift steadily downward until near ground/ejection
        this.hspeed *= 0.985;
        this.vspeed = Math.min(3.4, this.vspeed + 0.06);
        if (this.y > 760 || world.phys.collidesSolid("sAttkMask", this.x, this.y + 148, 2, 1)) {
          for (const pl of world.allPlayers) {
            if (pl.ridingBlimp === this) {
              pl.ridingBlimp = null;
              pl.depth = -100;
              pl.x = Math.max(56, Math.min(world.width - 56, pl.x));
              pl.vspeed = -2;
            }
          }
          this.x = this.xx;
          this.y = this.yy;
          this.dx = 0;
          this.dy = 0;
          this.hspeed = 0;
          this.vspeed = 0;
          this.high = 0;
          this.repairTimer = 360; // 6s repair cooldown back at dock
          return;
        }
      }

      this.x += this.hspeed;
      this.y += this.vspeed;
      this.dx = this.x - oldX;
      this.dy = this.y - oldY;

      // Eject riders as soon as the blimp leaves the playable map edge (never wrap them back to dock!)
      if (this.high >= 1 && (this.x < 40 || this.x > world.width - 40)) {
        for (const pl of world.allPlayers) {
          if (pl.ridingBlimp === this) {
            pl.ridingBlimp = null;
            pl.depth = -100;
            pl.x = Math.max(56, Math.min(world.width - 56, pl.x));
            pl.hspeed = 0;
            pl.vspeed = Math.max(0, pl.vspeed);
          }
        }
      }

      // Reset blimp cleanly at dock once it flies off-screen
      if (this.x < -360 || this.x > world.width + 360 || this.y < -360 || this.y > world.height + 360) {
        for (const pl of world.allPlayers) {
          if (pl.ridingBlimp === this) {
            pl.ridingBlimp = null;
            pl.depth = -100;
            pl.x = Math.max(56, Math.min(world.width - 56, pl.x));
          }
        }
        this.x = this.xx;
        this.y = this.yy;
        this.dx = 0;
        this.dy = 0;
        this.hspeed = 0;
        this.vspeed = 0;
        this.high = 0;
      }
    }

    draw(r, world) {
      if (world && this.high === 0 && this.repairTimer <= 0) {
        world.renderOutline(r, this, this.sprite, 0, this.x, this.y, 1, 1, 0);
      }
      const tint = this.high === 2 ? "#fca5a5" : this.repairTimer > 0 ? "#94a3b8" : null;
      r.drawSpriteExt(this.sprite, 0, this.x, this.y, 1, 1, 0, tint, this.repairTimer > 0 ? 0.65 : 1);
      // Balloon puncture smoke/flame cue when damaged or crashing
      if ((this.high === 1 && this.hp < this.maxHp) || this.high === 2) {
        const sc = this.high === 2 ? 0.72 : 0.42;
        r.drawSpriteExt("sTorchFire", (performance.now() / 110) % 4, this.x + 28 * this.left, this.y - 42, sc, sc, 0, null, 0.9);
        if (this.hp <= 1) {
          r.drawSpriteExt("sTorchFire", (performance.now() / 90 + 1) % 4, this.x - 36 * this.left, this.y - 54, sc * 0.85, sc * 0.85, 0, null, 0.85);
        }
      }
      // Small cargo pips on basket rim while flying
      if (this.high === 1 && this.cargoLeft > 0) {
        const drawR = (x, y, w, h, c, a) => {
          if (r.useGL) r.fillRectGL(x, y, w, h, c, a);
          else {
            r.ctx.save(); r.ctx.globalAlpha = a; r.ctx.fillStyle = c; r.ctx.fillRect(x, y, w, h); r.ctx.restore();
          }
        };
        for (let i = 0; i < this.cargoLeft; i++) {
          drawR(this.x - 18 + i * 14, this.y + 114, 10, 10, "#92400e", 0.95);
          drawR(this.x - 16 + i * 14, this.y + 116, 6, 6, "#d97706", 0.95);
        }
      }
    }
  }

  class Flag {
    constructor(x, y, sx, sy, depth) {
      this.x = x;
      this.y = y;
      this.sx = sx;
      this.sy = sy;
      this.depth = depth;
      this.left = x > 2000 ? 0 : 1;
      this.imageIndex = 0;
      this.clickable = false;
      this.box = P.getSpriteBox("sFlag", x, y, sx, sy);
    }

    getHoverBox() {
      return this.box;
    }

    step() {
      const sp = window.YTK_DATA.sprites.sFlag;
      this.imageIndex = (this.imageIndex + sp.spd / 60) % sp.frames.length;
    }

    draw(r, world) {
      if (world) world.renderOutline(r, this, "sFlag", this.imageIndex, this.x, this.y, this.sx, this.sy, 0);
      const col = this.left === 1 ? "#ff0000" : "#0000ff";
      r.drawSpriteExt("sFlag", this.imageIndex, this.x, this.y, this.sx, this.sy, 0, col, 1);
    }
  }

  class FadeOverlay {
    constructor(kind, x, y, sprite, depth, initialShow) {
      this.kind = kind;
      this.x = x;
      this.y = y;
      this.sprite = sprite;
      this.depth = depth;
      this.show = initialShow;
      this.box = P.getSpriteBox(sprite, x, y, 1, 1);
    }

    step(world) {
      if (this.kind === "oDirtL" || this.kind === "oDirtR") {
        let anyDirt = false;
        for (const pl of world.allPlayers) {
          if (pl.dead === 0 && pl.touchDirt) {
            anyDirt = true;
            break;
          }
        }
        if (anyDirt) {
          if (this.show > 0) this.show = Math.max(0, this.show - 0.1);
        } else {
          if (this.show < 1) this.show = Math.min(1, this.show + 0.1);
        }
        return;
      }

      let touching = false;
      for (const pl of world.allPlayers) {
        if (
          pl.dead === 0 &&
          (P.boxesOverlap(this.box, pl.getBox()) ||
            ((this.kind === "oCastleL" || this.kind === "oCastleR") &&
              P.boxesOverlap(this.box, pl.getBox(pl.x, pl.y - 30))))
        ) {
          touching = true;
          break;
        }
      }

      if (touching) {
        if (this.show > 0) this.show = Math.max(0, this.show - 0.1);
      } else {
        if (this.show < 1) this.show = Math.min(1, this.show + 0.1);
      }

      if (this.kind === "oCastleRoof2L" && !touching && world.castleL && world.castleL.show < 1) {
        this.show = world.castleL.show;
      }
      if (this.kind === "oCastleRoof2R" && !touching && world.castleR && world.castleR.show < 1) {
        this.show = world.castleR.show;
      }
    }

    draw(r) {
      if (this.show <= 0.01) return;
      r.drawSpriteExt(this.sprite, 0, this.x, this.y, 1, 1, 0, null, this.show);
    }
  }

  class Cloud {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.frame = Math.floor(Math.random() * 3);
      this.hspeed = randRange(-0.5, -0.2);
      this.scale = randRange(0.4, 1.2);
      this.depth = 220;
      this.destroy = false;
    }

    step() {
      this.x += this.hspeed;
      if (this.x < -700) {
        this.destroy = true;
      }
    }

    draw(r) {
      r.drawSpriteExt("sCloud", this.frame, this.x, this.y, this.scale, this.scale, 0, null, 1);
    }
  }

  class XPFloat {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.alpha = 1;
      this.depth = -120;
      this.destroy = false;
    }

    step() {
      this.y -= 1;
      this.alpha -= 0.03;
      if (this.alpha <= 0) this.destroy = true;
    }

    draw(r) {
      r.drawSpriteExt("sXP", 0, this.x, this.y, 1, 1, 0, null, Math.max(0, this.alpha));
    }
  }

  // Cave bat spawned when all underground torches are lit (flies upward through trapdoor shafts to tip off players above!)
  class Bat {
    constructor(x, y, idx = 0) {
      this.x = x;
      this.y = y;
      this.baseX = x;
      this.vx = (Math.random() - 0.5) * 2.2;
      this.vy = -3.6 - Math.random() * 2.2;
      this.phase = Math.random() * Math.PI * 2 + idx * 0.7;
      this.swayAmp = 1.6 + Math.random() * 1.8;
      this.scale = 0.85 + Math.random() * 0.55;
      this.depth = -150; // Drawn above ground & castle overlays so anyone watching the surface/sky sees them!
      this.destroy = false;
    }

    step() {
      this.phase += 0.24;
      this.y += this.vy;
      this.x += this.vx + Math.sin(this.phase) * this.swayAmp;
      // Gently fan out once clear into the open sky
      if (this.y < 950) {
        this.vx += Math.sin(this.phase * 0.35) * 0.14;
      }
      if (this.y < -120) {
        this.destroy = true;
      }
    }

    draw(r) {
      const flap = Math.sin(this.phase * 1.6) * 8 * this.scale;
      const bw = 6 * this.scale;
      const ww = 13 * this.scale;
      const rect = (x, y, w, h, col, a) => {
        if (r.useGL) r.fillRectGL(x, y, w, h, col, a);
        else {
          r.ctx.save();
          r.ctx.globalAlpha = a;
          r.ctx.fillStyle = col;
          r.ctx.fillRect(x, y, w, h);
          r.ctx.restore();
        }
      };
      // Wings + dark body + glowing tiny eyes
      rect(this.x - ww - bw * 0.5, this.y - 3 + flap * 0.5, ww, 6 * this.scale, "#1e1b2e", 0.95);
      rect(this.x + bw * 0.5, this.y - 3 + flap * 0.5, ww, 6 * this.scale, "#1e1b2e", 0.95);
      rect(this.x - bw * 0.5, this.y - 4 * this.scale, bw, 9 * this.scale, "#0f0d18", 0.98);
      rect(this.x - 2, this.y - 2, 2, 2, "#fbbf24", 0.95);
      rect(this.x + 1, this.y - 2, 2, 2, "#fbbf24", 0.95);
    }
  }

  // Secret Full-Team Heal Elixir dropped in the underground tunnel when all torches are lit
  class HealElixir {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.baseY = y;
      this.depth = -90;
      this.taken = 0;
      this.clickable = false;
      this.lastInteractor = null;
      this.phase = 0;
    }

    getHoverBox() {
      return { left: this.x - 26, right: this.x + 26, top: this.y - 34, bottom: this.y + 24 };
    }

    step(world) {
      this.phase += 0.08;
      this.y = this.baseY + Math.sin(this.phase) * 5;
      if (this.clickable && this.taken === 0) {
        const picker = this.lastInteractor || world.allPlayers[world.g.selected] || world.msm;
        const castle = picker ? picker.castle : "left";
        this.taken = 1;
        world.mouseHover = null;
        for (const u of world.allPlayers) {
          if (u.castle === castle && u.dead === 0) {
            u.hp = u.hpMax;
            u.eng = u.engMax;
            u.mana = u.manaMax;
            u.hurt = 0;
          }
        }
        YTK.audio.playSfx("sndHeal1");
        world.g.onscreentext = 1;
        world.g.onscreentexttype = 9;
        if (world.mp) {
          world.mp.showToast("Full-Team Heal Elixir Activated!", "#4ade80", 180);
        }
      }
      this.lastInteractor = null;
    }

    draw(r, world) {
      if (this.taken === 1) return;
      const pulse = 0.78 + 0.22 * Math.sin(this.phase * 1.4);
      const rect = (x, y, w, h, col, a) => {
        if (r.useGL) r.fillRectGL(x, y, w, h, col, a);
        else {
          r.ctx.save();
          r.ctx.globalAlpha = a;
          r.ctx.fillStyle = col;
          r.ctx.fillRect(x, y, w, h);
          r.ctx.restore();
        }
      };
      // Yellow proximity/hover outline matching other interactables
      if (world && (world.mouseHover === this || world.inRangeInteractables.has(this))) {
        rect(this.x - 19, this.y - 25, 38, 48, "#ffd84d", 0.85);
      }
      // Soft emerald/gold aura
      rect(this.x - 24 * pulse, this.y - 24 * pulse, 48 * pulse, 48 * pulse, "#22c55e", 0.22 * pulse);
      rect(this.x - 16 * pulse, this.y - 16 * pulse, 32 * pulse, 32 * pulse, "#86efac", 0.35 * pulse);
      // Detailed pixel-style corked potion flask with glass highlight & cross emblem
      rect(this.x - 14, this.y - 9, 28, 28, "#0f172a", 0.88);
      rect(this.x - 12, this.y - 7, 24, 24, "#f8fafc", 0.94);
      rect(this.x - 10, this.y - 2, 20, 17, "#16a34a", 0.98);
      rect(this.x - 10, this.y - 2, 20, 4, "#4ade80", 0.95);
      rect(this.x - 8, this.y - 17, 16, 10, "#0f172a", 0.85);
      rect(this.x - 6, this.y - 16, 12, 9, "#e2e8f0", 0.95);
      rect(this.x - 8, this.y - 22, 16, 7, "#78350f", 1);
      rect(this.x - 6, this.y - 21, 12, 3, "#b45309", 1);
      // Glass specular glint
      rect(this.x - 8, this.y + 1, 3, 10, "#dcfce7", 0.72);
      // White cross heal emblem
      rect(this.x - 2, this.y + 2, 4, 10, "#ffffff", 0.98);
      rect(this.x - 5, this.y + 5, 10, 4, "#ffffff", 0.98);
    }
  }

  // Heavy barrel/sandbag dropped from a flying blimp (Feature #3)
  class BlimpCargo {
    constructor(x, y, ownerCastle = "left", vx = 0) {
      this.x = x;
      this.y = y;
      this.hspeed = vx;
      this.vspeed = 1.5;
      this.angle = 0;
      this.ownerCastle = ownerCastle;
      this.depth = -92;
      this.dead = 0;
      this.explodeTimer = 0;
      this.destroy = false;
    }

    step(world) {
      if (this.dead === 1) {
        this.explodeTimer--;
        if (this.explodeTimer <= 0) this.destroy = true;
        return;
      }
      this.vspeed = Math.min(16, this.vspeed + 0.38);
      this.x += this.hspeed;
      this.y += this.vspeed;
      this.angle = (this.angle + 7) % 360;

      const cBox = { left: this.x - 18, right: this.x + 18, top: this.y - 18, bottom: this.y + 18 };
      let hit = world.phys.collidesSolid("sAttkMask", this.x, this.y, 1.2, 1.2);
      if (!hit) {
        for (const d of world.doors) {
          if (d.open === 0 && d.hp > 0 && P.boxesOverlap(cBox, d.closedBox)) { hit = true; break; }
        }
      }
      if (!hit) {
        for (const en of world.enemies) {
          if (en.hp > 0 && P.boxesOverlap(cBox, en.getBox())) { hit = true; break; }
        }
      }
      if (!hit && world.mp && world.mp.isVersus()) {
        for (const pl of world.allPlayers) {
          if (pl.dead === 0 && pl.castle !== this.ownerCastle && P.boxesOverlap(cBox, pl.getBox())) { hit = true; break; }
        }
      }

      if (hit) {
        this.dead = 1;
        this.explodeTimer = 14;
        YTK.audio.playSfx("sndFire");
        const targetDoorLeft = this.ownerCastle === "right" ? 1 : 0;
        for (const d of world.doors) {
          if (d.left === targetDoorLeft && d.open === 0 && d.hp > 0 && Math.hypot(d.x - this.x, d.y - this.y) < 120) {
            d.hp = Math.max(0, d.hp - 2);
          }
        }
        for (const en of world.enemies) {
          if (en.hp > 0 && Math.hypot(en.x - this.x, en.y - this.y) < 105) {
            en.hp -= 2;
            en.vspeed = -6;
            en.hspeed = (en.x >= this.x ? 1 : -1) * 7;
          }
        }
        if (world.mp && world.mp.isVersus()) {
          for (const pl of world.allPlayers) {
            if (pl.dead === 0 && pl.castle !== this.ownerCastle && Math.hypot(pl.x - this.x, pl.y - this.y) < 105) {
              pl.takeDamage(world, 2);
              pl.vspeed = -6;
              pl.hspeed = (pl.x >= this.x ? 1 : -1) * 7;
            }
          }
        }
      }
      if (this.y > world.height + 120) this.destroy = true;
    }

    draw(r) {
      if (this.dead === 1) {
        r.drawSpriteExt("sESMExplode", Math.min(3, Math.floor((14 - this.explodeTimer) / 3)), this.x, this.y, 1.0, 1.0, 0, null, 0.92);
        return;
      }
      r.drawSpriteExt("sBoulder", 0, this.x, this.y, 0.44, 0.46, this.angle, "#92400e", 1);
    }
  }

  // Cracked hanging ceiling stalactite in underground tunnel (Feature #5)
  class Stalactite {
    constructor(x, y) {
      this.x = x;
      this.homeY = y;
      this.y = y;
      this.state = 0; // 0 = hanging, 1 = falling, 2 = regrowing
      this.vspeed = 0;
      this.regrowTimer = 0;
      this.depth = -45;
    }

    getBox() {
      return { left: this.x - 18, right: this.x + 18, top: this.y, bottom: this.y + 62 };
    }

    trigger() {
      if (this.state !== 0) return;
      this.state = 1;
      this.vspeed = 1.5;
      YTK.audio.playSfx("sndBoulder");
    }

    step(world) {
      if (this.state === 2) {
        this.regrowTimer--;
        if (this.regrowTimer <= 0) {
          this.state = 0;
          this.y = this.homeY;
          this.vspeed = 0;
        }
        return;
      }
      if (this.state === 1) {
        this.vspeed = Math.min(18, this.vspeed + 0.55);
        this.y += this.vspeed;
        const sb = this.getBox();
        for (const en of world.enemies) {
          if (en.hp > 0 && P.boxesOverlap(sb, en.getBox())) {
            en.hp -= 3;
            en.vspeed = -4;
            en.hspeed = (en.x >= this.x ? 1 : -1) * 5;
            YTK.audio.playSfx("sndSwordHit1");
          }
        }
        for (const pl of world.allPlayers) {
          if (pl.dead === 0 && P.boxesOverlap(sb, pl.getBox())) {
            pl.takeDamage(world, 2);
            pl.vspeed = -4;
            pl.hspeed = (pl.x >= this.x ? 1 : -1) * 5;
            YTK.audio.playSfx("sndSwordHit1");
          }
        }
        if (this.y >= 1612 || world.phys.collidesSolid("sAttkMask", this.x, this.y + 56, 0.8, 0.5)) {
          this.state = 2;
          this.regrowTimer = 1500; // 25s reform
          YTK.audio.playSfx("sndBoulder");
        }
      }
    }

    draw(r) {
      if (this.state === 2) return;
      const rect = (x, y, w, h, c, a) => {
        if (r.useGL) r.fillRectGL(x, y, w, h, c, a);
        else {
          r.ctx.save(); r.ctx.globalAlpha = a; r.ctx.fillStyle = c; r.ctx.fillRect(x, y, w, h); r.ctx.restore();
        }
      };
      // Tapered stone spike with bright crack highlight when hanging
      rect(this.x - 16, this.y, 32, 16, "#475569", 1);
      rect(this.x - 12, this.y + 16, 24, 16, "#64748b", 1);
      rect(this.x - 7, this.y + 32, 14, 16, "#475569", 1);
      rect(this.x - 3, this.y + 48, 6, 14, "#334155", 1);
      if (this.state === 0) {
        rect(this.x - 8, this.y + 4, 16, 3, "#fde68a", 0.72);
      }
    }
  }

  // Destructible underground secret cache revealing a Smoke Bomb pickup (Feature #8)
  class SmokeCache {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.hp = 2;
      this.state = 0; // 0 = sealed wall/crate, 1 = Smoke Bomb ready, 2 = respawning
      this.respawnTimer = 0;
      this.clickable = false;
      this.lastInteractor = null;
      this.phase = 0;
      this.depth = -90;
    }

    getHoverBox() {
      return { left: this.x - 28, right: this.x + 28, top: this.y - 36, bottom: this.y + 24 };
    }

    hit() {
      if (this.state !== 0) return false;
      this.hp--;
      YTK.audio.playSfx("sndSwordHit2");
      if (this.hp <= 0) {
        this.state = 1;
        YTK.audio.playSfx("sndBoulder");
      }
      return true;
    }

    step(world) {
      this.phase += 0.09;
      if (this.state === 2) {
        this.respawnTimer--;
        if (this.respawnTimer <= 0) {
          this.state = 0;
          this.hp = 2;
        }
        return;
      }
      if (this.state === 1 && this.clickable) {
        const picker = this.lastInteractor || world.allPlayers[world.g.selected] || world.msm;
        this.state = 2;
        this.respawnTimer = 2700; // 45s respawn
        world.mouseHover = null;
        world.smokeClouds.push(new SmokeCloud(picker ? picker.x : this.x, picker ? picker.y : this.y));
        YTK.audio.playSfx("sndFire");
        if (world.mp) {
          world.mp.showToast("Smoke Bomb deployed! Hidden for 6s!", "#cbd5e1", 150);
        }
      }
      this.lastInteractor = null;
    }

    draw(r, world) {
      if (this.state === 2) return;
      const rect = (x, y, w, h, c, a) => {
        if (r.useGL) r.fillRectGL(x, y, w, h, c, a);
        else {
          r.ctx.save(); r.ctx.globalAlpha = a; r.ctx.fillStyle = c; r.ctx.fillRect(x, y, w, h); r.ctx.restore();
        }
      };
      if (this.state === 0) {
        // Cracked wooden/stone alcove crate
        rect(this.x - 24, this.y - 24, 48, 48, "#334155", 1);
        rect(this.x - 20, this.y - 20, 40, 40, "#475569", 1);
        rect(this.x - 16, this.y - 4, 32, 3, "#fde68a", 0.78);
        rect(this.x - 4, this.y - 16, 3, 28, "#fde68a", 0.65);
        return;
      }
      const bob = Math.sin(this.phase) * 4;
      if (world && (world.mouseHover === this || world.inRangeInteractables.has(this))) {
        rect(this.x - 20, this.y - 22 + bob, 40, 40, "#ffd84d", 0.85);
      }
      rect(this.x - 16, this.y - 16 + bob, 32, 32, "#cbd5e1", 0.25);
      rect(this.x - 11, this.y - 10 + bob, 22, 22, "#1e293b", 0.98);
      rect(this.x - 8, this.y - 7 + bob, 16, 16, "#475569", 0.95);
      rect(this.x - 3, this.y - 16 + bob, 6, 8, "#fbbf24", 1);
    }
  }

  class SmokeCloud {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.timer = 360; // 6s stealth cloud
      this.radius = 125;
      this.depth = -105;
      this.destroy = false;
    }

    step() {
      this.timer--;
      if (this.timer <= 0) this.destroy = true;
    }

    draw(r) {
      const a = Math.min(1, this.timer / 60) * 0.56;
      const pulse = Math.sin(performance.now() * 0.004) * 8;
      const rect = (x, y, w, h, c, al) => {
        if (r.useGL) r.fillRectGL(x, y, w, h, c, al);
        else {
          r.ctx.save(); r.ctx.globalAlpha = al; r.ctx.fillStyle = c; r.ctx.fillRect(x, y, w, h); r.ctx.restore();
        }
      };
      rect(this.x - 110 - pulse, this.y - 70, 220 + pulse * 2, 125, "#334155", a * 0.8);
      rect(this.x - 80 + pulse, this.y - 52, 160, 96, "#94a3b8", a * 0.7);
      rect(this.x - 48, this.y - 84, 96, 56, "#cbd5e1", a * 0.55);
    }
  }

  YTK.entities = {
    ENEMY_NAMES,
    boxDistToBox,
    boxDistToPoint,
    pointDirDeg,
    Player,
    Enemy,
    King,
    PlayerAttackObj,
    DummyArrow,
    EnemyAttackObj,
    Door,
    Trapdoor,
    Bridge,
    BridgeTarget,
    Crank,
    Boulder,
    Torch,
    OilCan,
    Gator,
    Blimp,
    BlimpCargo,
    Stalactite,
    SmokeCache,
    SmokeCloud,
    Flag,
    FadeOverlay,
    Cloud,
    XPFloat,
    Bat,
    HealElixir,
  };
})();
