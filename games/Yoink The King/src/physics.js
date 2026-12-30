(function () {
  "use strict";

  const YTK = (window.YTK = window.YTK || {});

  function setSpriteBox(out, spriteName, x, y, sx = 1, sy = 1) {
    const sp = window.YTK_DATA.sprites[spriteName];
    if (!sp) {
      out.left = x;
      out.top = y;
      out.right = x;
      out.bottom = y;
      return out;
    }
    const [bl, bt, br, bb] = sp.bbox;
    const lx1 = (bl - sp.ox) * sx;
    const lx2 = (br + 1 - sp.ox) * sx;
    const ly1 = (bt - sp.oy) * sy;
    const ly2 = (bb + 1 - sp.oy) * sy;
    out.left = x + (lx1 < lx2 ? lx1 : lx2);
    out.right = x + (lx1 > lx2 ? lx1 : lx2);
    out.top = y + (ly1 < ly2 ? ly1 : ly2);
    out.bottom = y + (ly1 > ly2 ? ly1 : ly2);
    return out;
  }

  function getSpriteBox(spriteName, x, y, sx = 1, sy = 1) {
    return setSpriteBox({ left: 0, top: 0, right: 0, bottom: 0 }, spriteName, x, y, sx, sy);
  }

  function boxesOverlap(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  function pointInBox(px, py, b) {
    return px >= b.left && px <= b.right && py >= b.top && py <= b.bottom;
  }

  function boxIntersectsRotatedSprite(box, spriteName, rx, ry, sx, sy, angleDeg) {
    if (Math.abs(angleDeg) < 0.01) {
      const sp = window.YTK_DATA.sprites[spriteName];
      if (!sp) return false;
      const [bl, bt, br, bb] = sp.bbox;
      const lx1 = (bl - sp.ox) * sx;
      const lx2 = (br + 1 - sp.ox) * sx;
      const ly1 = (bt - sp.oy) * sy;
      const ly2 = (bb + 1 - sp.oy) * sy;
      const bL = rx + (lx1 < lx2 ? lx1 : lx2);
      const bR = rx + (lx1 > lx2 ? lx1 : lx2);
      const bT = ry + (ly1 < ly2 ? ly1 : ly2);
      const bB = ry + (ly1 > ly2 ? ly1 : ly2);
      return box.left < bR && box.right > bL && box.top < bB && box.bottom > bT;
    }
    const sp = window.YTK_DATA.sprites[spriteName];
    if (!sp) return false;
    const [bl, bt, br, bb] = sp.bbox;
    const lx1 = (bl - sp.ox) * sx;
    const lx2 = (br + 1 - sp.ox) * sx;
    const ly1 = (bt - sp.oy) * sy;
    const ly2 = (bb + 1 - sp.oy) * sy;

    const minLx = lx1 < lx2 ? lx1 : lx2;
    const maxLx = lx1 > lx2 ? lx1 : lx2;
    const minLy = ly1 < ly2 ? ly1 : ly2;
    const maxLy = ly1 > ly2 ? ly1 : ly2;

    const rad = (-angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const c0x = rx + minLx * cos - minLy * sin;
    const c0y = ry + minLx * sin + minLy * cos;
    const c1x = rx + maxLx * cos - minLy * sin;
    const c1y = ry + maxLx * sin + minLy * cos;
    const c2x = rx + maxLx * cos - maxLy * sin;
    const c2y = ry + maxLx * sin + maxLy * cos;
    const c3x = rx + minLx * cos - maxLy * sin;
    const c3y = ry + minLx * sin + maxLy * cos;

    const oMinX = Math.min(c0x, c1x, c2x, c3x);
    const oMaxX = Math.max(c0x, c1x, c2x, c3x);
    const oMinY = Math.min(c0y, c1y, c2y, c3y);
    const oMaxY = Math.max(c0y, c1y, c2y, c3y);
    if (box.right <= oMinX || box.left >= oMaxX || box.bottom <= oMinY || box.top >= oMaxY) {
      return false;
    }

    const bCx = (box.left + box.right) * 0.5;
    const bCy = (box.top + box.bottom) * 0.5;
    const bHx = (box.right - box.left) * 0.5;
    const bHy = (box.bottom - box.top) * 0.5;

    const oLxMid = (minLx + maxLx) * 0.5;
    const oLyMid = (minLy + maxLy) * 0.5;
    const oHx = (maxLx - minLx) * 0.5;
    const oHy = (maxLy - minLy) * 0.5;

    const oCx = rx + oLxMid * cos - oLyMid * sin;
    const oCy = ry + oLxMid * sin + oLyMid * cos;

    const dx = bCx - oCx;
    const dy = bCy - oCy;

    const projU = Math.abs(dx * cos + dy * sin);
    const radU = oHx + bHx * Math.abs(cos) + bHy * Math.abs(sin);
    if (projU >= radU) return false;

    const projV = Math.abs(-dx * sin + dy * cos);
    const radV = oHy + bHx * Math.abs(sin) + bHy * Math.abs(cos);
    if (projV >= radV) return false;

    return true;
  }

  function boxIntersectsRamp(box, ramp) {
    const rb = ramp.box;
    if (box.left >= rb.right || box.right <= rb.left || box.top >= rb.bottom || box.bottom <= rb.top) {
      return false;
    }
    const ox1 = box.left > rb.left ? box.left : rb.left;
    const ox2 = box.right < rb.right ? box.right : rb.right;
    const w = rb.right - rb.left;
    const h = rb.bottom - rb.top;
    if (w <= 0 || h <= 0) return false;

    let t = ramp.sx >= 0 ? (ox2 - rb.left) / w : (rb.right - ox1) / w;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const surfY = rb.bottom - t * h;
    return box.bottom > surfY && box.top < rb.bottom;
  }

  function segmentIntersectsBox(x1, y1, x2, y2, box) {
    // Fast bounding reject
    const minX = x1 < x2 ? x1 : x2;
    const maxX = x1 > x2 ? x1 : x2;
    if (maxX < box.left || minX > box.right) return false;
    const minY = y1 < y2 ? y1 : y2;
    const maxY = y1 > y2 ? y1 : y2;
    if (maxY < box.top || minY > box.bottom) return false;

    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;

    // Left
    if (Math.abs(dx) < 1e-8) {
      if (x1 < box.left || x1 > box.right) return false;
    } else {
      let r1 = (box.left - x1) / dx;
      let r2 = (box.right - x1) / dx;
      if (r1 > r2) { const tmp = r1; r1 = r2; r2 = tmp; }
      if (r1 > t0) t0 = r1;
      if (r2 < t1) t1 = r2;
      if (t0 > t1) return false;
    }

    if (Math.abs(dy) < 1e-8) {
      if (y1 < box.top || y1 > box.bottom) return false;
    } else {
      let r1 = (box.top - y1) / dy;
      let r2 = (box.bottom - y1) / dy;
      if (r1 > r2) { const tmp = r1; r1 = r2; r2 = tmp; }
      if (r1 > t0) t0 = r1;
      if (r2 < t1) t1 = r2;
      if (t0 > t1) return false;
    }

    return t0 <= t1;
  }

  class PhysicsWorld {
    constructor() {
      this.grounds = [];
      this.ramps = [];
      this.ladders = [];
      this.boulderMasks = [];
      this.ghostPlatforms = [];
      this.bridges = [];
      this.trapdoors = [];
      this.doors = [];
      this.blimps = [];

      // Scratch boxes to avoid per-frame allocations
      this._box = { left: 0, top: 0, right: 0, bottom: 0 };
      this._box2 = { left: 0, top: 0, right: 0, bottom: 0 };
    }

    clear() {
      this.grounds.length = 0;
      this.ramps.length = 0;
      this.ladders.length = 0;
      this.boulderMasks.length = 0;
      this.ghostPlatforms.length = 0;
      this.bridges.length = 0;
      this.trapdoors.length = 0;
      this.doors.length = 0;
      this.blimps.length = 0;
    }

    collidesSolid(maskSprite, x, y, sx = 1, sy = 1, opts = null) {
      const box = setSpriteBox(this._box, maskSprite, x, y, sx, sy);
      const bL = box.left;
      const bR = box.right;
      const bT = box.top;
      const bB = box.bottom;

      const grounds = this.grounds;
      for (let i = 0, n = grounds.length; i < n; i++) {
        const gb = grounds[i].box;
        if (bL < gb.right && bR > gb.left && bT < gb.bottom && bB > gb.top) return true;
      }
      const bms = this.boulderMasks;
      for (let i = 0, n = bms.length; i < n; i++) {
        const bm = bms[i];
        if (bm.solid && bL < bm.box.right && bR > bm.box.left && bT < bm.box.bottom && bB > bm.box.top) return true;
      }
      const ramps = this.ramps;
      for (let i = 0, n = ramps.length; i < n; i++) {
        if (boxIntersectsRamp(box, ramps[i])) return true;
      }
      const doors = this.doors;
      for (let i = 0, n = doors.length; i < n; i++) {
        const d = doors[i];
        if (d.solid && bL < d.closedBox.right && bR > d.closedBox.left && bT < d.closedBox.bottom && bB > d.closedBox.top) {
          return true;
        }
      }
      const tds = this.trapdoors;
      for (let i = 0, n = tds.length; i < n; i++) {
        const td = tds[i];
        if (td.solid && boxIntersectsRotatedSprite(box, "sTrapdoor", td.x, td.y, td.sx, td.sy, td.angle)) {
          return true;
        }
      }
      const brs = this.bridges;
      for (let i = 0, n = brs.length; i < n; i++) {
        const br = brs[i];
        if (br.solid && boxIntersectsRotatedSprite(box, "sBridge", br.x, br.y, br.sx, br.sy, br.angle)) {
          return true;
        }
      }
      if (opts && opts.includeGhost) {
        const prevBottom = opts.prevBottom;
        const gps = this.ghostPlatforms;
        for (let i = 0, n = gps.length; i < n; i++) {
          const gp = gps[i].box;
          if (bL < gp.right && bR > gp.left && prevBottom <= gp.top + 6 && bB > gp.top && bT < gp.bottom) {
            return true;
          }
        }
        if (opts.includeBlimp) {
          const bls = this.blimps;
          for (let i = 0, n = bls.length; i < n; i++) {
            const bl = bls[i];
            const deckLeft = bl.x - 104;
            const deckRight = bl.x + 104;
            const deckTop = bl.y + 122;
            const deckBottom = bl.y + 144;
            if (bL < deckRight && bR > deckLeft && prevBottom <= deckTop + 8 && bB > deckTop && bT < deckBottom) {
              return true;
            }
          }
        }
      }
      return false;
    }

    findSupportingBlimp(maskSprite, x, y, vy) {
      if (vy < 0) return null;
      const box = setSpriteBox(this._box, maskSprite, x, y, 1, 1);
      const bL = box.left;
      const bR = box.right;
      const bB = box.bottom;
      const bls = this.blimps;
      for (let i = 0, n = bls.length; i < n; i++) {
        const bl = bls[i];
        const deckLeft = bl.x - 104;
        const deckRight = bl.x + 104;
        const deckTop = bl.y + 122;
        if (bL < deckRight && bR > deckLeft && bB >= deckTop - 2 && bB <= deckTop + 10) {
          return bl;
        }
      }
      return null;
    }

    isOnFloor(maskSprite, x, y, sx = 1, sy = 1, vy = 0, includeBlimp = false) {
      if (this.collidesSolid(maskSprite, x, y + 1, sx, sy)) return true;
      if (vy >= 0) {
        const curBox = setSpriteBox(this._box2, maskSprite, x, y, sx, sy);
        const prevBottom = curBox.bottom;
        const bL = curBox.left;
        const bR = curBox.right;
        const probeB = prevBottom + 1;

        const gps = this.ghostPlatforms;
        for (let i = 0, n = gps.length; i < n; i++) {
          const gp = gps[i].box;
          if (bL < gp.right && bR > gp.left && prevBottom <= gp.top + 6 && probeB > gp.top) {
            return true;
          }
        }
        if (includeBlimp) {
          const bls = this.blimps;
          for (let i = 0, n = bls.length; i < n; i++) {
            const bl = bls[i];
            const deckLeft = bl.x - 104;
            const deckRight = bl.x + 104;
            const deckTop = bl.y + 122;
            if (bL < deckRight && bR > deckLeft && prevBottom <= deckTop + 8 && probeB > deckTop) {
              return true;
            }
          }
        }
      }
      return false;
    }

    walkHorizontal(ent, dx, maxClimb = 8, includeBlimp = false) {
      if (dx === 0) return false;
      const prevBox = setSpriteBox(this._box2, ent.maskSprite, ent.x, ent.y, 1, 1);
      const prevBottom = prevBox.bottom;

      for (let lift = 0; lift <= maxClimb; lift++) {
        if (!this.collidesSolid(ent.maskSprite, ent.x + dx, ent.y - lift, 1, 1)) {
          ent.x += dx;
          ent.y -= lift;

          // Fast check: already touching floor at y + 1?
          if (this.isOnFloor(ent.maskSprite, ent.x, ent.y, 1, 1, 0, includeBlimp)) {
            return true;
          }

          // Check if floor exists within maxClimb + 4 below (for downhill slopes/ramps)
          const maxDrop = maxClimb + 4;
          if (
            this.collidesSolid(ent.maskSprite, ent.x, ent.y + maxDrop, 1, 1, {
              includeGhost: true,
              includeBlimp,
              prevBottom,
            })
          ) {
            for (let d = 1; d <= maxDrop; d++) {
              if (
                this.collidesSolid(ent.maskSprite, ent.x, ent.y + d + 1, 1, 1, {
                  includeGhost: true,
                  includeBlimp,
                  prevBottom,
                })
              ) {
                ent.y += d;
                break;
              }
            }
          }
          return true;
        }
      }
      return false;
    }

    findLadderAt(maskSprite, x, y, extraBottom = 0) {
      const box = setSpriteBox(this._box, maskSprite, x, y, 1, 1);
      if (extraBottom > 0) box.bottom += extraBottom;
      const ladders = this.ladders;
      for (let i = 0, n = ladders.length; i < n; i++) {
        const lb = ladders[i].box;
        if (box.left < lb.right && box.right > lb.left && box.top < lb.bottom && box.bottom > lb.top) {
          return ladders[i];
        }
      }
      return null;
    }

    // Returns the effective floor surface Y right beside a ladder's top (handles ladders whose top
    // sits slightly below the adjacent castle floor, e.g. the Blue underground trapdoor shaft).
    getLadderExitTopY(ladder) {
      if (!ladder) return 0;
      const lTop = ladder.box.top;
      let bestTop = lTop;
      const grounds = this.grounds;
      for (let i = 0, n = grounds.length; i < n; i++) {
        const gb = grounds[i].box;
        if (gb.right < ladder.box.left - 90 || gb.left > ladder.box.right + 90) continue;
        if (gb.top >= lTop - 18 && gb.top <= lTop + 4 && gb.top < bestTop) {
          bestTop = gb.top;
        }
      }
      return bestTop;
    }

    hasLOS(x1, y1, x2, y2, ignoreEntity = null) {
      const grounds = this.grounds;
      for (let i = 0, n = grounds.length; i < n; i++) {
        if (segmentIntersectsBox(x1, y1, x2, y2, grounds[i].box)) return false;
      }
      const bms = this.boulderMasks;
      for (let i = 0, n = bms.length; i < n; i++) {
        const bm = bms[i];
        if (bm.solid && segmentIntersectsBox(x1, y1, x2, y2, bm.box)) return false;
      }
      const doors = this.doors;
      for (let i = 0, n = doors.length; i < n; i++) {
        const d = doors[i];
        if (d !== ignoreEntity && d.solid && segmentIntersectsBox(x1, y1, x2, y2, d.closedBox)) return false;
      }
      // Closed trapdoors block line of sight through shafts
      const trapdoors = this.trapdoors;
      for (let i = 0, n = trapdoors.length; i < n; i++) {
        const td = trapdoors[i];
        if (td !== ignoreEntity && td.solid && segmentIntersectsBox(x1, y1, x2, y2, td.closedBox)) return false;
      }
      // Raised drawbridges block line of sight so enemy archers cannot see players inside their own castle
      const bridges = this.bridges;
      for (let i = 0, n = bridges.length; i < n; i++) {
        const br = bridges[i];
        if (br !== ignoreEntity && Math.abs(br.angle) > 45) {
          const sp = window.YTK_DATA.sprites.sBridge;
          if (sp) {
            const bx1 = br.x - 16;
            const bx2 = br.x + 16;
            const by1 = br.y - sp.w * 0.9;
            const by2 = br.y + 16;
            if (segmentIntersectsBox(x1, y1, x2, y2, { left: bx1, top: by1, right: bx2, bottom: by2 })) {
              return false;
            }
          }
        }
      }
      return true;
    }

    // Solves parabolic arrow trajectories (low direct arc, then high lob volley over walls).
    // Returns { vx, vy } for the first unobstructed arc, or null if no arrow arc can reach (tx, ty).
    findArrowArc(x1, y1, tx, ty, speed = 18, gravity = 0.3) {
      const dx = tx - x1;
      const dy = ty - y1;
      const a = 0.25 * gravity * gravity;
      const b = gravity * dy - speed * speed;
      const c = dx * dx + dy * dy;
      const disc = b * b - 4 * a * c;
      if (disc < 0) return null;

      const sqrtD = Math.sqrt(disc);
      const u1 = (-b - sqrtD) / (2 * a);
      const u2 = (-b + sqrtD) / (2 * a);

      const candidates = [];
      if (u1 > 0) candidates.push(Math.sqrt(u1));
      if (u2 > 0 && Math.abs(u2 - u1) > 1) candidates.push(Math.sqrt(u2));

      for (let k = 0; k < candidates.length; k++) {
        const t = candidates[k];
        if (t < 1 || t > 140) continue;
        const vx = dx / t;
        const vy = (dy - 0.5 * gravity * t * t) / t;

        // Sample trajectory in 3-tick segments starting slightly clear of shooter's own ledge
        let blocked = false;
        const stepT = 3;
        let prevX = x1 + vx * 1.5;
        let prevY = y1 + vy * 1.5 + 0.5 * gravity * 2.25;
        for (let curT = 1.5 + stepT; curT <= t; curT += stepT) {
          const curX = x1 + vx * curT;
          const curY = y1 + vy * curT + 0.5 * gravity * curT * curT;
          if (!this.hasLOS(prevX, prevY, curX, curY)) {
            blocked = true;
            break;
          }
          prevX = curX;
          prevY = curY;
        }
        if (!blocked && this.hasLOS(prevX, prevY, tx, ty)) {
          return { vx, vy };
        }
      }
      return null;
    }
  }

  YTK.physics = {
    setSpriteBox,
    getSpriteBox,
    boxesOverlap,
    pointInBox,
    boxIntersectsRotatedSprite,
    boxIntersectsRamp,
    segmentIntersectsBox,
    PhysicsWorld,
  };
})();
