(function (global) {
  'use strict';

  const GROUND_Y = 735;

  const BIOMES = [
    {
      id: 'prison',
      zoneIndex: 1,
      minScore: 0,
      name: 'The Prison',
      bannerTitle: 'BREAKOUT!',
      bannerSub: 'ESCAPE THE PRISON!',
      skyTop: '#2a3342',
      skyBottom: '#4b596e',
      floorColor: '#6b7585',
      floorEdge: '#232833',
      floorSub: '#1a1f28',
      accentColor: '#fbbf24'
    },
    {
      id: 'forest',
      zoneIndex: 2,
      minScore: 40,
      name: 'The Forest',
      bannerTitle: 'CONGRATULATIONS! YOU ESCAPED THE PRISON!',
      bannerSub: 'WAIT... NOPE! ESCAPE THE FOREST!',
      skyTop: '#6cb7db',
      skyBottom: '#cde9f5',
      floorColor: '#56853c',
      floorEdge: '#2c471f',
      floorSub: '#4a3525',
      accentColor: '#86efac'
    },
    {
      id: 'river',
      zoneIndex: 3,
      minScore: 100,
      name: 'River Gorge',
      bannerTitle: 'MADE IT TO THE RIVER!',
      bannerSub: 'CROSS THE BRIDGE — WATCH FOR GAPS!',
      skyTop: '#d97745',
      skyBottom: '#fde68a',
      floorColor: '#8a5a36',
      floorEdge: '#3b2414',
      floorSub: '#2b1a0e',
      accentColor: '#7dd3fc'
    },
    {
      id: 'night',
      zoneIndex: 4,
      minScore: 180,
      name: 'Night Pursuit',
      bannerTitle: 'NIGHTFALL PURSUIT!',
      bannerSub: 'THE ROYAL GUARD IS CLOSING IN!',
      skyTop: '#0f172a',
      skyBottom: '#312e81',
      floorColor: '#3f4656',
      floorEdge: '#111827',
      floorSub: '#090d16',
      accentColor: '#f87171'
    }
  ];

  function getBiomeForScore(score) {
    let current = BIOMES[0];
    for (const b of BIOMES) {
      if (score >= b.minScore) current = b;
    }
    return current;
  }

  class BiomeRenderer {
    constructor(assets) {
      this.assets = assets;
      this.scrollBg = 0;
      this.scrollClouds = 0;
      this.scrollMid = 0;
      this.scrollNear = 0;
      this.time = 0;
      this.currentBiome = BIOMES[0];
      this.prevBiome = BIOMES[0];
      this.blend = 1;
      this.leaves = [];
      for (let i = 0; i < 18; i++) {
        this.leaves.push({
          x: Math.random() * 2200,
          y: Math.random() * 760,
          vx: -(1.5 + Math.random() * 2.5),
          vy: 0.6 + Math.random() * 1.3,
          rot: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.08,
          size: 5 + Math.random() * 6
        });
      }
    }

    reset() {
      this.currentBiome = BIOMES[0];
      this.prevBiome = BIOMES[0];
      this.blend = 1;
    }

    setBiome(biome) {
      if (biome.id !== this.currentBiome.id) {
        this.prevBiome = this.currentBiome;
        this.currentBiome = biome;
        this.blend = 0;
      }
    }

    update(dtFrames, worldSpeed) {
      this.time += dtFrames / 60;
      const spd = Math.abs(worldSpeed);
      this.scrollBg = (this.scrollBg + spd * 0.35 * dtFrames) % 1920;
      this.scrollClouds = (this.scrollClouds + (spd * 0.14 + 0.6) * dtFrames) % 944;
      this.scrollMid = (this.scrollMid + spd * 0.52 * dtFrames) % 1920;
      this.scrollNear = (this.scrollNear + spd * dtFrames) % 1920;

      if (this.blend < 1) {
        this.blend = Math.min(1, this.blend + dtFrames / 75);
      }

      for (const leaf of this.leaves) {
        leaf.x += (leaf.vx - spd * 0.45) * dtFrames;
        leaf.y += (leaf.vy + Math.sin(this.time * 2 + leaf.x * 0.01) * 0.6) * dtFrames;
        leaf.rot += leaf.vr * dtFrames;
        if (leaf.x < -60) {
          leaf.x = 2150 + Math.random() * 200;
          leaf.y = Math.random() * 680;
        }
        if (leaf.y > GROUND_Y + 20) {
          leaf.y = -20;
        }
      }
    }

    draw(ctx, viewW, viewH, pitfalls, isZombieMode) {
      if (this.blend < 1 && this.prevBiome.id !== this.currentBiome.id) {
        this.drawBiomeLayer(ctx, this.prevBiome, viewW, viewH, pitfalls, 1);
        ctx.save();
        ctx.globalAlpha = this.blend;
        this.drawBiomeLayer(ctx, this.currentBiome, viewW, viewH, pitfalls, this.blend);
        ctx.restore();
      } else {
        this.drawBiomeLayer(ctx, this.currentBiome, viewW, viewH, pitfalls, 1);
      }

      // Zombie Mode spooky atmosphere tint
      if (isZombieMode) {
        ctx.save();
        ctx.fillStyle = 'rgba(42, 115, 58, 0.14)';
        ctx.fillRect(0, 0, viewW, viewH);
        ctx.restore();
      }
    }

    drawBiomeLayer(ctx, biome, viewW, viewH, pitfalls, alpha) {
      if (biome.id === 'prison') {
        this.drawPrison(ctx, viewW, viewH);
      } else if (biome.id === 'forest') {
        this.drawForest(ctx, viewW, viewH);
      } else if (biome.id === 'river') {
        this.drawRiver(ctx, viewW, viewH, pitfalls);
      } else {
        this.drawNight(ctx, viewW, viewH, pitfalls);
      }

      // Apply shadows atmosphere gently in prison & night
      if (biome.id === 'prison' && this.assets.bgShadows) {
        ctx.save();
        ctx.globalAlpha = 0.55 * alpha;
        ctx.drawImage(this.assets.bgShadows, 0, 0, viewW, viewH);
        ctx.restore();
      }
    }

    drawPrison(ctx, viewW, viewH) {
      const bg = this.assets.bgLvl1;
      if (bg) {
        const w = 1920;
        const startX = -((this.scrollNear % w + w) % w);
        for (let x = startX; x < viewW; x += w) {
          ctx.drawImage(bg, x, 0, w, 1080);
        }
      } else {
        ctx.fillStyle = '#5a677d';
        ctx.fillRect(0, 0, viewW, viewH);
      }

      // Parallax barred prison windows & wall torches
      const winSpacing = 960;
      const winStart = -((this.scrollMid % winSpacing + winSpacing) % winSpacing);
      for (let x = winStart + 380; x < viewW + 200; x += winSpacing) {
        // Torch glow
        const tx = x - 210;
        const ty = 430;
        const flicker = 0.85 + Math.sin(this.time * 11 + x) * 0.12;
        const grad = ctx.createRadialGradient(tx, ty - 20, 8, tx, ty - 20, 150 * flicker);
        grad.addColorStop(0, 'rgba(255, 195, 75, 0.35)');
        grad.addColorStop(1, 'rgba(255, 120, 20, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(tx, ty - 20, 150 * flicker, 0, Math.PI * 2);
        ctx.fill();

        // Torch bracket
        ctx.strokeStyle = '#181a20';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(tx, ty + 38);
        ctx.lineTo(tx, ty - 10);
        ctx.stroke();
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.ellipse(tx, ty - 22, 11 * flicker, 19 * flicker, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.ellipse(tx, ty - 18, 6 * flicker, 11 * flicker, 0, 0, Math.PI * 2);
        ctx.fill();

        // Cell window
        ctx.save();
        ctx.fillStyle = '#1f2937';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 6;
        ctx.fillRect(x, 220, 170, 145);
        ctx.strokeRect(x, 220, 170, 145);
        ctx.fillStyle = '#475569';
        ctx.fillRect(x - 10, 360, 190, 16);
        ctx.strokeRect(x - 10, 360, 190, 16);
        ctx.beginPath();
        for (let bx = 34; bx < 170; bx += 34) {
          ctx.moveTo(x + bx, 220);
          ctx.lineTo(x + bx, 360);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    drawForest(ctx, viewW, viewH) {
      // Sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
      sky.addColorStop(0, '#62b3db');
      sky.addColorStop(0.65, '#bfe6f7');
      sky.addColorStop(1, '#e0f4dc');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, viewW, GROUND_Y);

      // Sun
      ctx.fillStyle = 'rgba(255, 248, 196, 0.9)';
      ctx.beginPath();
      ctx.arc(viewW - 280, 145, 62, 0, Math.PI * 2);
      ctx.fill();

      this.drawClouds(ctx, viewW, 65, 0.9);

      // Distant sketchy hills
      this.drawSketchyHills(ctx, viewW, '#7aa874', '#395735', 560, 0.25, 95);

      // Sketchy trees (inspired by Escape Alpha 1)
      const treeW = 480;
      const startX = -((this.scrollMid % treeW + treeW) % treeW);
      for (let x = startX; x < viewW + 250; x += treeW) {
        this.drawCartoonTree(ctx, x + 130, GROUND_Y, 1.0);
        this.drawCartoonTree(ctx, x + 360, GROUND_Y, 0.78);
      }

      // Forest ground
      ctx.fillStyle = '#5f9442';
      ctx.fillRect(0, GROUND_Y, viewW, 38);
      ctx.fillStyle = '#4a3728';
      ctx.fillRect(0, GROUND_Y + 38, viewW, viewH - (GROUND_Y + 38));

      // Hand-drawn grass blades & dirt dashes scrolling at world speed
      ctx.strokeStyle = '#1c2b17';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      ctx.lineTo(viewW, GROUND_Y);
      ctx.stroke();

      const segW = 320;
      const gStart = -((this.scrollNear % segW + segW) % segW);
      ctx.strokeStyle = '#2d4720';
      ctx.lineWidth = 3.5;
      for (let x = gStart; x < viewW + 100; x += segW) {
        ctx.beginPath();
        ctx.moveTo(x + 40, GROUND_Y);
        ctx.lineTo(x + 32, GROUND_Y - 14);
        ctx.moveTo(x + 48, GROUND_Y);
        ctx.lineTo(x + 56, GROUND_Y - 11);
        ctx.moveTo(x + 180, GROUND_Y + 75);
        ctx.lineTo(x + 235, GROUND_Y + 75);
        ctx.stroke();
      }

      // Drifting leaves
      ctx.save();
      for (const leaf of this.leaves) {
        ctx.translate(leaf.x, leaf.y);
        ctx.rotate(leaf.rot);
        ctx.fillStyle = '#4d8c37';
        ctx.strokeStyle = '#1b2e15';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, leaf.size, leaf.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      ctx.restore();
    }

    drawRiver(ctx, viewW, viewH, pitfalls) {
      const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
      sky.addColorStop(0, '#c2613b');
      sky.addColorStop(0.55, '#f2a65a');
      sky.addColorStop(1, '#fde68a');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, viewW, GROUND_Y);

      // Setting sun
      ctx.fillStyle = 'rgba(255, 232, 145, 0.85)';
      ctx.beginPath();
      ctx.arc(viewW * 0.72, 230, 80, 0, Math.PI * 2);
      ctx.fill();

      this.drawClouds(ctx, viewW, 50, 0.75);
      this.drawSketchyHills(ctx, viewW, '#8c6954', '#422c20', 525, 0.22, 110);

      // Midground shimmering river behind bridge
      const riverY = GROUND_Y - 95;
      const rGrad = ctx.createLinearGradient(0, riverY, 0, viewH);
      rGrad.addColorStop(0, '#2563eb');
      rGrad.addColorStop(0.4, '#1d4ed8');
      rGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = rGrad;
      ctx.fillRect(0, riverY, viewW, viewH - riverY);

      // Animated water foam lines
      const waveW = 240;
      const wOff = -(((this.scrollMid * 1.15) % waveW + waveW) % waveW);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.lineWidth = 4;
      for (let x = wOff; x < viewW + 120; x += waveW) {
        ctx.beginPath();
        ctx.moveTo(x + 20, riverY + 28);
        ctx.quadraticCurveTo(x + 60, riverY + 20, x + 100, riverY + 28);
        ctx.moveTo(x + 130, riverY + 58);
        ctx.quadraticCurveTo(x + 175, riverY + 48, x + 210, riverY + 58);
        ctx.stroke();
      }

      // Wooden bridge deck with gaps for active pitfalls
      this.drawBridgeDeck(ctx, viewW, viewH, pitfalls, '#7c4d2b', '#4d2c14', '#261409');
    }

    drawNight(ctx, viewW, viewH, pitfalls) {
      const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
      sky.addColorStop(0, '#090e1c');
      sky.addColorStop(0.65, '#1e1b4b');
      sky.addColorStop(1, '#312e81');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, viewW, GROUND_Y);

      // Twinkling stars
      ctx.fillStyle = '#e2e8f0';
      for (let i = 0; i < 36; i++) {
        const sx = ((i * 271) % 1900) * (viewW / 1920);
        const sy = 35 + ((i * 113) % 380);
        const r = 1.5 + Math.sin(this.time * 3 + i) * 1.1;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.8, r), 0, Math.PI * 2);
        ctx.fill();
      }

      // Full moon
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(viewW - 260, 140, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 249, 195, 0.16)';
      ctx.beginPath();
      ctx.arc(viewW - 260, 140, 105, 0, Math.PI * 2);
      ctx.fill();

      // Distant castle battlements silhouette
      const castW = 640;
      const cOff = -((this.scrollMid % castW + castW) % castW);
      ctx.fillStyle = '#111827';
      for (let x = cOff; x < viewW + 300; x += castW) {
        ctx.fillRect(x, 520, castW + 4, GROUND_Y - 520);
        for (let bx = 0; bx < castW; bx += 80) {
          ctx.fillRect(x + bx, 485, 42, 40);
        }
        // Tower
        ctx.fillRect(x + 220, 390, 120, 150);
        ctx.beginPath();
        ctx.moveTo(x + 210, 390);
        ctx.lineTo(x + 280, 310);
        ctx.lineTo(x + 350, 390);
        ctx.closePath();
        ctx.fill();
        // Glowing castle window
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(x + 266, 435, 28, 42);
        ctx.fillStyle = '#111827';
      }

      this.drawBridgeDeck(ctx, viewW, viewH, pitfalls, '#475569', '#1e293b', '#090d16');
    }

    drawBridgeDeck(ctx, viewW, viewH, pitfalls, topCol, bodyCol, lineCol) {
      // Compute solid horizontal segments excluding pitfalls
      const sorted = (pitfalls || [])
        .map((p) => ({ left: p.x, right: p.x + p.w }))
        .sort((a, b) => a.left - b.left);

      const segments = [];
      let cursor = -100;
      for (const gap of sorted) {
        if (gap.left > cursor) {
          segments.push({ left: cursor, right: gap.left });
        }
        cursor = Math.max(cursor, gap.right);
      }
      if (cursor < viewW + 100) {
        segments.push({ left: cursor, right: viewW + 100 });
      }

      const plankW = 120;
      const pOff = -((this.scrollNear % plankW + plankW) % plankW);

      for (const seg of segments) {
        const w = seg.right - seg.left;
        // Support pillars
        ctx.fillStyle = bodyCol;
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 4;
        ctx.fillRect(seg.left, GROUND_Y, w, 46);
        ctx.fillStyle = topCol;
        ctx.fillRect(seg.left, GROUND_Y, w, 24);
        ctx.strokeRect(seg.left, GROUND_Y, w, 46);

        // Plank dividers inside segment
        ctx.beginPath();
        for (let px = pOff; px < viewW + plankW; px += plankW) {
          if (px > seg.left + 8 && px < seg.right - 8) {
            ctx.moveTo(px, GROUND_Y);
            ctx.lineTo(px, GROUND_Y + 46);
          }
        }
        ctx.stroke();
      }

      // Draw danger chevron edge markers on pitfalls
      for (const gap of sorted) {
        ctx.save();
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gap.left - 18, GROUND_Y - 8);
        ctx.lineTo(gap.left - 34, GROUND_Y - 34);
        ctx.lineTo(gap.left - 6, GROUND_Y - 34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    drawClouds(ctx, viewW, y, alpha) {
      const cl = this.assets.bgLvl1Clouds;
      if (!cl) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      const cw = 944;
      const startX = -((this.scrollClouds % cw + cw) % cw);
      for (let x = startX; x < viewW + cw; x += cw) {
        ctx.drawImage(cl, x, y);
      }
      ctx.restore();
    }

    drawSketchyHills(ctx, viewW, fill, stroke, baseY, parallax, amp) {
      const w = 960;
      const off = -(((this.scrollBg * parallax / 0.35) % w + w) % w);
      ctx.save();
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-50, GROUND_Y);
      for (let x = off - w; x <= viewW + w; x += 240) {
        ctx.quadraticCurveTo(x + 120, baseY - amp, x + 240, baseY);
      }
      ctx.lineTo(viewW + 100, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    drawCartoonTree(ctx, x, groundY, scale) {
      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(scale, scale);
      ctx.strokeStyle = '#1a1f16';
      ctx.lineWidth = 5;

      // Trunk
      ctx.fillStyle = '#6b4728';
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(-15, -240);
      ctx.lineTo(15, -240);
      ctx.lineTo(24, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bushy hand-drawn canopy
      ctx.fillStyle = '#488234';
      const blobs = [
        [0, -285, 88],
        [-62, -240, 64],
        [62, -240, 64],
        [-32, -315, 58],
        [36, -310, 56]
      ];
      for (const [bx, by, br] of blobs) {
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Interior highlight
      ctx.fillStyle = '#5fa146';
      ctx.beginPath();
      ctx.arc(-14, -295, 48, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  global.EscapeBiomes = {
    GROUND_Y,
    BIOMES,
    getBiomeForScore,
    BiomeRenderer
  };
})(window);
