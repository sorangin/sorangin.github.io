// Small World High-Speed Pixel-Exact Collision Engine (32x32 Spatial Grid + Zero-Alloc Fast Paths + One-Way Platforms)
(function () {
  const MASKS = (window.SW_ASSETS && window.SW_ASSETS.masks) || {};
  const RECT_MASKS = new Set([
    'sGroundMask', 'sMask', 'sMaskDuck', 'sOgreMask', 'sBreakGround',
    'sLadderMask', 'sEAttkR', 'sEAttkL', 'sAttkDown', 'sWoodBox'
  ]);

  function getMaskInfo(maskName, frame = 0) {
    const m = MASKS[maskName];
    if (!m) return null;
    const f = m.frames[frame <= 0 ? 0 : Math.min(m.frames.length - 1, frame | 0)];
    return { w: m.w, h: m.h, ox: m.ox, oy: m.oy, bbox: f.bbox, rows: f.rows };
  }

  function isRectMask(ent) {
    return !!(ent.maskIsRect || RECT_MASKS.has(ent.mask || ent.sprite));
  }

  // Compute AABB into a reusable or returned tuple/object
  function getEntityAABB(ent, x = ent.x, y = ent.y) {
    const maskName = ent.mask || ent.sprite;
    const info = getMaskInfo(maskName, ent.maskFrame || 0);
    if (info) {
      const sx = ent.xscale ?? 1;
      const sy = ent.yscale ?? 1;
      const b = info.bbox;
      const x0 = x + (b[0] - info.ox) * sx;
      const x1 = x + (b[2] - info.ox) * sx;
      const y0 = y + (b[1] - info.oy) * sy;
      const y1 = y + (b[3] - info.oy) * sy;
      return {
        left: x0 < x1 ? x0 : x1,
        top: y0 < y1 ? y0 : y1,
        right: x0 > x1 ? x0 : x1,
        bottom: y0 > y1 ? y0 : y1,
        info
      };
    }
    const spr = window.SW_ASSETS?.sprites?.[maskName];
    const w = (spr ? spr.w : 32) * Math.abs(ent.xscale ?? 1);
    const h = (spr ? spr.h : 32) * Math.abs(ent.yscale ?? 1);
    const ox = (spr ? spr.ox : 0) * Math.abs(ent.xscale ?? 1);
    const oy = (spr ? spr.oy : 0) * Math.abs(ent.yscale ?? 1);
    return { left: x - ox, top: y - oy, right: x - ox + w, bottom: y - oy + h, info: null };
  }

  function boxesOverlap(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  function entitiesCollideAt(entA, ax, ay, entB, bx = entB.x, by = entB.y) {
    const maskA = entA.mask || entA.sprite;
    const maskB = entB.mask || entB.sprite;
    const infoA = getMaskInfo(maskA, entA.maskFrame || 0);
    const infoB = getMaskInfo(maskB, entB.maskFrame || 0);

    const sxA = entA.xscale ?? 1, syA = entA.yscale ?? 1;
    const sxB = entB.xscale ?? 1, syB = entB.yscale ?? 1;

    let aL, aT, aR, aB;
    if (infoA) {
      const b = infoA.bbox;
      const x0 = ax + (b[0] - infoA.ox) * sxA, x1 = ax + (b[2] - infoA.ox) * sxA;
      const y0 = ay + (b[1] - infoA.oy) * syA, y1 = ay + (b[3] - infoA.oy) * syA;
      aL = x0 < x1 ? x0 : x1; aR = x0 > x1 ? x0 : x1;
      aT = y0 < y1 ? y0 : y1; aB = y0 > y1 ? y0 : y1;
    } else {
      aL = ax; aT = ay; aR = ax + 32 * Math.abs(sxA); aB = ay + 32 * Math.abs(syA);
    }

    let bL, bT, bR, bB;
    if (infoB) {
      const b = infoB.bbox;
      const x0 = bx + (b[0] - infoB.ox) * sxB, x1 = bx + (b[2] - infoB.ox) * sxB;
      const y0 = by + (b[1] - infoB.oy) * syB, y1 = by + (b[3] - infoB.oy) * syB;
      bL = x0 < x1 ? x0 : x1; bR = x0 > x1 ? x0 : x1;
      bT = y0 < y1 ? y0 : y1; bB = y0 > y1 ? y0 : y1;
    } else {
      bL = bx; bT = by; bR = bx + 32 * Math.abs(sxB); bB = by + 32 * Math.abs(syB);
    }

    if (!(aL < bR && aR > bL && aT < bB && aB > bT)) return false;

    const rectA = entA.maskIsRect || RECT_MASKS.has(maskA);
    const rectB = entB.maskIsRect || RECT_MASKS.has(maskB);
    if (rectA && rectB) return true;

    const ix0 = Math.floor(aL > bL ? aL : bL);
    const ix1 = Math.ceil(aR < bR ? aR : bR);
    const iy0 = Math.floor(aT > bT ? aT : bT);
    const iy1 = Math.ceil(aB < bB ? aB : bB);
    if (ix0 >= ix1 || iy0 >= iy1) return false;

    for (let wy = iy0; wy < iy1; wy++) {
      let spansA;
      if (infoA && !rectA) {
        const lyA = Math.floor((wy - ay) / syA + infoA.oy);
        if (lyA < 0 || lyA >= infoA.h) continue;
        const raw = infoA.rows[lyA];
        if (!raw.length) continue;
        if (sxA === 1 && infoA.ox === 0) {
          // Fast path: no scaling/offset allocation needed for standard 1x sprites!
          spansA = raw;
        } else {
          spansA = raw.map(([r0, r1]) => {
            const p0 = ax + (r0 - infoA.ox) * sxA;
            const p1 = ax + (r1 - infoA.ox) * sxA;
            return p0 < p1 ? [p0, p1] : [p1, p0];
          });
        }
      } else {
        spansA = null;
      }

      let spansB;
      if (infoB && !rectB) {
        const lyB = Math.floor((wy - by) / syB + infoB.oy);
        if (lyB < 0 || lyB >= infoB.h) continue;
        const raw = infoB.rows[lyB];
        if (!raw.length) continue;
        if (sxB === 1 && infoB.ox === 0) {
          spansB = raw;
        } else {
          spansB = raw.map(([r0, r1]) => {
            const p0 = bx + (r0 - infoB.ox) * sxB;
            const p1 = bx + (r1 - infoB.ox) * sxB;
            return p0 < p1 ? [p0, p1] : [p1, p0];
          });
        }
      } else {
        spansB = null;
      }

      const offA = (infoA && !rectA && sxA === 1 && infoA.ox === 0) ? ax : 0;
      const offB = (infoB && !rectB && sxB === 1 && infoB.ox === 0) ? bx : 0;

      if (spansA && spansB) {
        for (let i = 0; i < spansA.length; i++) {
          const a0 = spansA[i][0] + offA, a1 = spansA[i][1] + offA;
          for (let j = 0; j < spansB.length; j++) {
            const b0 = spansB[j][0] + offB, b1 = spansB[j][1] + offB;
            if (a0 < b1 && a1 > b0) return true;
          }
        }
      } else if (spansA) {
        for (let i = 0; i < spansA.length; i++) {
          const a0 = spansA[i][0] + offA, a1 = spansA[i][1] + offA;
          if (a0 < bR && a1 > bL) return true;
        }
      } else if (spansB) {
        for (let j = 0; j < spansB.length; j++) {
          const b0 = spansB[j][0] + offB, b1 = spansB[j][1] + offB;
          if (aL < b1 && aR > b0) return true;
        }
      } else {
        return true;
      }
    }
    return false;
  }

  // Build 32x32 spatial hash grid for room solids (massive speedup)
  function buildSpatialGrid(game) {
    const cols = Math.ceil(game.room.w / 32) + 2;
    const rows = Math.ceil(game.room.h / 32) + 2;
    const cells = new Array(cols * rows);
    for (let i = 0; i < cells.length; i++) cells[i] = null;

    for (let i = 0; i < game.solids.length; i++) {
      const s = game.solids[i];
      if (s.destroyed || !s.solid) continue;
      const box = getEntityAABB(s);
      const cx0 = Math.max(0, Math.floor(box.left / 32));
      const cy0 = Math.max(0, Math.floor(box.top / 32));
      const cx1 = Math.min(cols - 1, Math.floor((box.right - 0.01) / 32));
      const cy1 = Math.min(rows - 1, Math.floor((box.bottom - 0.01) / 32));
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const idx = cy * cols + cx;
          if (!cells[idx]) cells[idx] = [s];
          else cells[idx].push(s);
        }
      }
    }
    game.solidGrid = { cols, rows, cells };
  }

  function isOnOneWayPlatform(ent, x, y, plat) {
    // One-way platforms only support entities landing/standing from above (feet at or above platform top)
    if (ent.dropThrough && ent.dropThrough > 0) return false;
    if ((ent.vspeed ?? 0) < 0) return false;
    const curBox = getEntityAABB(ent, ent.x, ent.y);
    // Only collide if current feet are at or above platform top (+3px slope tolerance)
    if (curBox.bottom > plat.y + 3) return false;
    const nextBox = getEntityAABB(ent, x, y);
    return nextBox.left < plat.x + 32 && nextBox.right > plat.x && nextBox.bottom > plat.y && nextBox.top < plat.y + 8;
  }

  function placeFree(game, ent, x, y) {
    const grid = game.solidGrid;
    const box = getEntityAABB(ent, x, y);

    if (grid) {
      const cx0 = Math.max(0, Math.floor(box.left / 32));
      const cy0 = Math.max(0, Math.floor(box.top / 32));
      const cx1 = Math.min(grid.cols - 1, Math.floor((box.right - 0.01) / 32));
      const cy1 = Math.min(grid.rows - 1, Math.floor((box.bottom - 0.01) / 32));
      for (let cy = cy0; cy <= cy1; cy++) {
        const rowOff = cy * grid.cols;
        for (let cx = cx0; cx <= cx1; cx++) {
          const cell = grid.cells[rowOff + cx];
          if (!cell) continue;
          for (let i = 0; i < cell.length; i++) {
            const s = cell[i];
            if (!s.destroyed && s.solid && entitiesCollideAt(ent, x, y, s)) {
              return false;
            }
          }
        }
      }
    } else {
      for (let i = 0; i < game.solids.length; i++) {
        const s = game.solids[i];
        if (!s.destroyed && s.solid && entitiesCollideAt(ent, x, y, s)) return false;
      }
    }

    // Woodsman crates (max 3)
    if (game.woodBoxes) {
      for (let i = 0; i < game.woodBoxes.length; i++) {
        const wb = game.woodBoxes[i];
        if (wb !== ent && !wb.destroyed && wb.solid && entitiesCollideAt(ent, x, y, wb)) {
          return false;
        }
      }
    }

    // Defender overhead platform (one-way ghost platform)
    if (game.blockMask && game.blockMask.solid && !game.blockMask.destroyed && ent !== game.defenderRef && y >= ent.y) {
      if (isOnOneWayPlatform(ent, x, y, game.blockMask)) return false;
    }

    // One-way jump-through platforms (ghost platforms fixed!)
    if (game.platforms && y >= ent.y) {
      for (let i = 0; i < game.platforms.length; i++) {
        const p = game.platforms[i];
        if (isOnOneWayPlatform(ent, x, y, p)) return false;
      }
    }

    return true;
  }

  function placeMeetingSolid(game, ent, x, y) {
    return !placeFree(game, ent, x, y);
  }

  function placeMeetingList(ent, x, y, list) {
    for (let i = 0; i < list.length; i++) {
      const other = list[i];
      if (other !== ent && !other.destroyed && entitiesCollideAt(ent, x, y, other)) {
        return other;
      }
    }
    return null;
  }

  function moveContactSolid(game, ent, dirDeg, maxDist) {
    const rad = (-dirDeg * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const steps = Math.max(1, Math.round(maxDist));
    for (let i = 1; i <= steps; i++) {
      const nx = ent.x + dx;
      const ny = ent.y + dy;
      if (!placeFree(game, ent, nx, ny)) {
        return true;
      }
      ent.x = nx;
      ent.y = ny;
    }
    return false;
  }

  function collisionLineSolid(game, x1, y1, x2, y2) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (dist < 1) return false;
    const steps = Math.ceil(dist / 6);
    const grid = game.solidGrid;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      if (grid) {
        const cx = Math.floor(px / 32);
        const cy = Math.floor(py / 32);
        if (cx >= 0 && cy >= 0 && cx < grid.cols && cy < grid.rows) {
          const cell = grid.cells[cy * grid.cols + cx];
          if (cell) {
            for (let i = 0; i < cell.length; i++) {
              const sol = cell[i];
              if (sol.destroyed || !sol.solid) continue;
              const box = getEntityAABB(sol);
              if (px >= box.left && px < box.right && py >= box.top && py < box.bottom) {
                if (isRectMask(sol)) return true;
                if (box.info) {
                  const lx = Math.floor(px - sol.x + box.info.ox);
                  const ly = Math.floor(py - sol.y + box.info.oy);
                  if (ly >= 0 && ly < box.info.h) {
                    const spans = box.info.rows[ly];
                    for (let k = 0; k < spans.length; k++) {
                      if (lx >= spans[k][0] && lx < spans[k][1]) return true;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    return false;
  }

  function stepPhysics(game, ent, applyGravity = true) {
    // Unstick if slightly embedded in a slope/corner
    if (!placeFree(game, ent, ent.x, ent.y)) {
      for (let py = 1; py <= 6; py++) {
        if (placeFree(game, ent, ent.x, ent.y - py)) {
          ent.y -= py;
          break;
        }
      }
    }
    if (applyGravity) {
      ent.vspeed = Math.min(10, ent.vspeed + ent.gravity);
    }
    const vx = ent.hspeed;
    const vy = ent.vspeed;

    if (vx !== 0) {
      if (placeFree(game, ent, ent.x + vx, ent.y)) {
        ent.x += vx;
      } else {
        const stepX = Math.sign(vx);
        const count = Math.floor(Math.abs(vx));
        let moved = false;
        for (let i = 0; i < count; i++) {
          if (placeFree(game, ent, ent.x + stepX, ent.y)) {
            ent.x += stepX;
            moved = true;
          } else {
            break;
          }
        }
        if (!moved || !placeFree(game, ent, ent.x + stepX, ent.y)) ent.hspeed = 0;
      }
    }

    if (vy !== 0) {
      if (placeFree(game, ent, ent.x, ent.y + vy)) {
        ent.y += vy;
      } else {
        const dir = vy > 0 ? 270 : 90;
        moveContactSolid(game, ent, dir, Math.ceil(Math.abs(vy)) + 2);
        if (vy > 0 && !placeFree(game, ent, ent.x, ent.y + 1)) {
          ent.vspeed = 0;
          ent.hspeed = 0;
          ent.onLand && ent.onLand(game);
        } else if (vy < 0 && !placeFree(game, ent, ent.x, ent.y - 1)) {
          ent.vspeed = 0;
        }
      }
    }
  }

  function walkWithSlopes(game, ent, dx) {
    if (dx === 0) return false;
    if (ent.rallyTicks > 0) dx += Math.sign(dx);
    const wasGrounded = !placeFree(game, ent, ent.x, ent.y + 1);
    const stepUp = Math.max(4, Math.ceil(Math.abs(dx)) + 2);
    if (wasGrounded) {
      if (placeFree(game, ent, ent.x + dx, ent.y - stepUp)) {
        const oldY = ent.y;
        ent.x += dx;
        ent.y -= stepUp;
        const hitGround = moveContactSolid(game, ent, 270, stepUp + 8);
        if (!hitGround) {
          ent.y = oldY;
        }
        return true;
      }
      const dir = Math.sign(dx);
      const count = Math.floor(Math.abs(dx));
      let moved = false;
      for (let i = 0; i < count; i++) {
        if (placeFree(game, ent, ent.x + dir, ent.y - 2)) {
          const oldY = ent.y;
          ent.x += dir;
          ent.y -= 2;
          if (!moveContactSolid(game, ent, 270, 6)) ent.y = oldY;
          moved = true;
        } else if (placeFree(game, ent, ent.x + dir, ent.y)) {
          ent.x += dir;
          moved = true;
        } else {
          break;
        }
      }
      return moved;
    } else {
      if (placeFree(game, ent, ent.x + dx, ent.y)) {
        ent.x += dx;
        return true;
      }
      if (ent.vspeed >= -1 && placeFree(game, ent, ent.x + dx, ent.y - 4)) {
        ent.x += dx;
        ent.y -= 4;
        moveContactSolid(game, ent, 270, 4);
        return true;
      }
      const dir = Math.sign(dx);
      const count = Math.floor(Math.abs(dx));
      let moved = false;
      for (let i = 0; i < count; i++) {
        if (placeFree(game, ent, ent.x + dir, ent.y)) {
          ent.x += dir;
          moved = true;
        } else {
          break;
        }
      }
      return moved;
    }
  }

  window.SWCollision = {
    getMaskInfo,
    getEntityAABB,
    boxesOverlap,
    entitiesCollideAt,
    buildSpatialGrid,
    isOnOneWayPlatform,
    placeFree,
    placeMeetingSolid,
    placeMeetingList,
    moveContactSolid,
    collisionLineSolid,
    stepPhysics,
    walkWithSlopes
  };
})();
