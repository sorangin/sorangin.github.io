(function () {
  "use strict";

  const YTK = (window.YTK = window.YTK || {});

  const VIEW_W = 1920;
  const VIEW_H = 1080;
  const MAX_QUADS = 2048;
  const FLOATS_PER_INST = 16; // pos(2), size(2), pivot(2), cossin(2), uv(4), color(4)

  const VS_SRC = `#version 300 es
  precision highp float;
  layout(location = 0) in vec2 aVert;
  layout(location = 1) in vec2 aPos;
  layout(location = 2) in vec2 aSize;
  layout(location = 3) in vec2 aPivot;
  layout(location = 4) in vec2 aCosSin;
  layout(location = 5) in vec4 aUV;
  layout(location = 6) in vec4 aColor;

  uniform vec2 uViewSize;
  uniform vec2 uCam;

  out vec2 vUV;
  out vec4 vColor;

  void main() {
    vec2 localPos = (aVert - aPivot) * aSize;
    vec2 rotPos = vec2(
      localPos.x * aCosSin.x - localPos.y * aCosSin.y,
      localPos.x * aCosSin.y + localPos.y * aCosSin.x
    );
    vec2 worldPos = aPos + rotPos - uCam;
    vec2 ndc = vec2(
      (worldPos.x / uViewSize.x) * 2.0 - 1.0,
      1.0 - (worldPos.y / uViewSize.y) * 2.0
    );
    gl_Position = vec4(ndc, 0.0, 1.0);
    vUV = mix(aUV.xy, aUV.zw, aVert);
    vColor = aColor;
  }`;

  const FS_SRC = `#version 300 es
  precision mediump float;
  in vec2 vUV;
  in vec4 vColor;
  uniform sampler2D uTex;
  uniform float uSolidColor;
  out vec4 outColor;
  void main() {
    vec4 tex = texture(uTex, vUV);
    if (tex.a <= 0.002) discard;
    vec3 rgb = mix(tex.rgb * vColor.rgb, vColor.rgb, uSolidColor);
    outColor = vec4(rgb, tex.a * vColor.a);
  }`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.uiCanvas = document.getElementById("ui-canvas");

      const hasBundledAssets = typeof window !== "undefined" && !!window.YTK_ASSETS;
      const isFileProtocol = typeof window !== "undefined" && window.location && window.location.protocol === "file:";
      this.gl =
        isFileProtocol && !hasBundledAssets
          ? null
          : canvas.getContext("webgl2", {
              alpha: false,
              antialias: false,
              depth: false,
              stencil: false,
              powerPreference: "high-performance",
            });

      this.useGL = false;
      if (this.gl && this._initGL()) {
        this.useGL = true;
        this.ctx = (this.uiCanvas || canvas).getContext("2d", { alpha: true });
      } else {
        if (this.uiCanvas) this.uiCanvas.style.display = "none";
        this.ctx = canvas.getContext("2d", { alpha: false });
      }

      this.images = new Map();
      this.textures = new Map(); // path -> { tex, w, h, repeat }
      this.tintCache = new Map();
      this.patterns = new Map();
      this._colorCache = new Map();
      this.loadedCount = 0;
      this.totalCount = 0;
      this.ready = false;

      // Reusable render queue items (zero per-frame closures!)
      this.drawQueue = [];
      this.qLen = 0;
      this.titleGrad = null;
      this.titleTextGrad = null;

      // Dirty-cached UI text queue for WebGL2 mode
      this.uiQueue = [];
      this.uiLen = 0;
      this.prevUiQueue = [];
      this.prevUiLen = -1;
      this.uiDirty = true;
    }

    _initGL() {
      const gl = this.gl;
      const vs = compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC);
      if (!vs || !fs) return false;

      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;

      this.glProg = prog;
      this.uViewSize = gl.getUniformLocation(prog, "uViewSize");
      this.uCam = gl.getUniformLocation(prog, "uCam");
      this.uTex = gl.getUniformLocation(prog, "uTex");
      this.uSolidColor = gl.getUniformLocation(prog, "uSolidColor");
      this.solidMode = 0;

      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);

      // Static unit quad
      const quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      // Dynamic instance buffer
      this.instData = new Float32Array(MAX_QUADS * FLOATS_PER_INST);
      this.instCount = 0;
      this.currentTex = null;
      this.instBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);

      const stride = FLOATS_PER_INST * 4;
      const attribs = [
        [1, 2, 0],
        [2, 2, 8],
        [3, 2, 16],
        [4, 2, 24],
        [5, 4, 32],
        [6, 4, 48],
      ];
      for (const [loc, size, offset] of attribs) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
        gl.vertexAttribDivisor(loc, 1);
      }
      gl.bindVertexArray(null);

      // 1x1 white texture for solid rectangles
      const whiteTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, whiteTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this.whiteTex = { tex: whiteTex, w: 1, h: 1 };

      gl.viewport(0, 0, VIEW_W, VIEW_H);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      return true;
    }

    _uploadTexture(path, img, repeatX = false) {
      try {
        const gl = this.gl;
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeatX ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.textures.set(path, { tex, w: img.width, h: img.height });
      } catch (_) {
        // Fallback cleanly to Canvas 2D if image cannot be uploaded to WebGL2
        this.useGL = false;
        if (this.uiCanvas) this.uiCanvas.style.display = "none";
        this.ctx = this.canvas.getContext("2d", { alpha: false });
      }
    }

    _parseColor(hex) {
      if (!hex || hex === "#ffffff") return [1, 1, 1];
      let c = this._colorCache.get(hex);
      if (c) return c;
      let r = 1, g = 1, b = 1;
      if (hex[0] === "#" && hex.length === 7) {
        r = parseInt(hex.slice(1, 3), 16) / 255;
        g = parseInt(hex.slice(3, 5), 16) / 255;
        b = parseInt(hex.slice(5, 7), 16) / 255;
      }
      c = [r, g, b];
      this._colorCache.set(hex, c);
      return c;
    }

    beginGL(camX = 0, camY = 0, clear = false, viewW = VIEW_W, viewH = VIEW_H) {
      const gl = this.gl;
      if (clear) {
        gl.disable(gl.SCISSOR_TEST);
        gl.viewport(0, 0, VIEW_W, VIEW_H);
        gl.clearColor(0.529, 0.808, 0.922, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.useProgram(this.glProg);
      gl.bindVertexArray(this.vao);
      gl.uniform2f(this.uViewSize, viewW, viewH);
      gl.uniform2f(this.uCam, camX, camY);
      gl.uniform1i(this.uTex, 0);
      gl.uniform1f(this.uSolidColor, 0.0);
      this.solidMode = 0;
      this.instCount = 0;
      this.currentTex = null;
    }

    setSolidGL(mode) {
      if (!this.useGL || this.solidMode === mode) return;
      if (this.instCount > 0) this.flushGL();
      this.solidMode = mode;
      this.gl.uniform1f(this.uSolidColor, mode ? 1.0 : 0.0);
    }

    setGLCam(camX, camY) {
      if (!this.useGL) return;
      this.flushGL();
      this.gl.uniform2f(this.uCam, camX, camY);
    }

    flushGL() {
      if (!this.useGL || this.instCount === 0 || !this.currentTex) return;
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.currentTex.tex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instData.subarray(0, this.instCount * FLOATS_PER_INST));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.instCount);
      this.instCount = 0;
    }

    pushGLQuad(texObj, x, y, w, h, px, py, cos, sin, u0, v0, u1, v1, r, g, b, a) {
      if (this.currentTex !== texObj) {
        if (this.instCount > 0) this.flushGL();
        this.currentTex = texObj;
      }
      if (this.instCount >= MAX_QUADS) {
        this.flushGL();
      }
      const o = this.instCount * FLOATS_PER_INST;
      const d = this.instData;
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = w;
      d[o + 3] = h;
      d[o + 4] = px;
      d[o + 5] = py;
      d[o + 6] = cos;
      d[o + 7] = sin;
      d[o + 8] = u0;
      d[o + 9] = v0;
      d[o + 10] = u1;
      d[o + 11] = v1;
      d[o + 12] = r;
      d[o + 13] = g;
      d[o + 14] = b;
      d[o + 15] = a;
      this.instCount++;
    }

    fillRectGL(x, y, w, h, hex, alpha = 1) {
      const [r, g, b] = this._parseColor(hex);
      this.pushGLQuad(this.whiteTex, x, y, w, h, 0, 0, 1, 0, 0, 0, 1, 1, r, g, b, alpha);
    }

    loadAll(onProgress, onDone) {
      const imgs = (window.YTK_DATA && window.YTK_DATA.images) || [];
      this.totalCount = imgs.length;
      this.loadedCount = 0;
      if (this.totalCount === 0) {
        this.ready = true;
        onDone();
        return;
      }

      const repeatPaths = new Set();
      const sprites = (window.YTK_DATA && window.YTK_DATA.sprites) || {};
      for (const name of ["bgSky", "bgMountains", "bgMountains2"]) {
        const sp = sprites[name];
        if (sp && sp.frames[0]) repeatPaths.add(sp.frames[0].img);
      }

      let finished = 0;
      const checkDone = () => {
        finished++;
        this.loadedCount = finished;
        if (onProgress) onProgress(finished, this.totalCount);
        if (finished >= this.totalCount) {
          this.ready = true;
          this._buildCaches();
          if (onDone) onDone();
        }
      };

      const canBitmap = !this.useGL && typeof createImageBitmap === "function";
      const bundled = (typeof window !== "undefined" && window.YTK_ASSETS) || null;
      for (const path of imgs) {
        const im = new Image();
        im.onload = () => {
          const finishImg = (src) => {
            this.images.set(path, src);
            if (this.useGL) this._uploadTexture(path, src, repeatPaths.has(path));
            checkDone();
          };
          if (canBitmap) {
            createImageBitmap(im).then(finishImg).catch(() => finishImg(im));
          } else {
            finishImg(im);
          }
        };
        im.onerror = () => checkDone();
        im.src = (bundled && bundled[path]) || path;
      }
    }

    _buildCaches() {
      const sky = window.YTK_DATA.sprites.bgSky;
      if (!this.useGL && sky && sky.frames[0]) {
        const im = this.images.get(sky.frames[0].img);
        if (im) this.patterns.set("bgSky", this.ctx.createPattern(im, "repeat-x"));
      }
      const ctx = this.ctx;
      const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
      g.addColorStop(0, "rgba(10, 12, 18, 0.78)");
      g.addColorStop(0.45, "rgba(10, 12, 18, 0.45)");
      g.addColorStop(1, "rgba(10, 12, 18, 0.85)");
      this.titleGrad = g;

      const tg = ctx.createLinearGradient(0, 110, 0, 215);
      tg.addColorStop(0, "#ffe89e");
      tg.addColorStop(0.55, "#f5b82e");
      tg.addColorStop(1, "#d96a1c");
      this.titleTextGrad = tg;
    }

    clearUI() {
      if (!this.useGL) return;
      if (this.prevUiLen !== 0) {
        this.ctx.clearRect(0, 0, VIEW_W, VIEW_H);
        this.prevUiLen = 0;
      }
    }

    beginUIFrame() {
      this.uiLen = 0;
    }

    endUIFrame() {
      if (!this.useGL) return;
      let same = this.uiLen === this.prevUiLen;
      if (same) {
        for (let i = 0; i < this.uiLen; i++) {
          const a = this.uiQueue[i];
          const b = this.prevUiQueue[i];
          if (
            !b ||
            a.x !== b.x ||
            a.y !== b.y ||
            a.str !== b.str ||
            a.scale !== b.scale ||
            a.color !== b.color ||
            a.alpha !== b.alpha ||
            a.align !== b.align ||
            a.baseline !== b.baseline
          ) {
            same = false;
            break;
          }
        }
      }
      if (same) return;

      const ctx = this.ctx;
      ctx.clearRect(0, 0, VIEW_W, VIEW_H);
      for (let i = 0; i < this.uiLen; i++) {
        const it = this.uiQueue[i];
        this._drawTextImmediate(it.x, it.y, it.str, it.scale, it.color, it.alpha, it.align, it.baseline);
        let p = this.prevUiQueue[i];
        if (!p) {
          p = { x: 0, y: 0, str: "", scale: 1, color: "", alpha: 1, align: "", baseline: "" };
          this.prevUiQueue.push(p);
        }
        p.x = it.x;
        p.y = it.y;
        p.str = it.str;
        p.scale = it.scale;
        p.color = it.color;
        p.alpha = it.alpha;
        p.align = it.align;
        p.baseline = it.baseline;
      }
      this.prevUiLen = this.uiLen;
    }

    pushDraw(depth, kind, obj, arg = 0) {
      let slot = this.drawQueue[this.qLen];
      if (!slot) {
        slot = { depth: 0, kind: 0, obj: null, arg: 0 };
        this.drawQueue.push(slot);
      }
      slot.depth = depth;
      slot.kind = kind;
      slot.obj = obj;
      slot.arg = arg;
      this.qLen++;
    }

    getTintedSprite(spriteName, frameIdx, tint) {
      const sp = window.YTK_DATA.sprites[spriteName];
      if (!sp || !sp.frames.length) return null;
      const fi = ((frameIdx | 0) % sp.frames.length + sp.frames.length) % sp.frames.length;
      const fr = sp.frames[fi];
      if (!tint || tint === "#ffffff") {
        return { img: this.images.get(fr.img), fr, sp, fullFrame: false };
      }
      const key = spriteName + "|" + fi + "|" + tint;
      let cached = this.tintCache.get(key);
      if (!cached) {
        const srcImg = this.images.get(fr.img);
        if (!srcImg) return null;
        const c = document.createElement("canvas");
        c.width = Math.max(1, fr.sw);
        c.height = Math.max(1, fr.sh);
        const cctx = c.getContext("2d");
        cctx.drawImage(srcImg, fr.sx, fr.sy, fr.sw, fr.sh, 0, 0, fr.sw, fr.sh);
        cctx.globalCompositeOperation = "multiply";
        cctx.fillStyle = tint;
        cctx.fillRect(0, 0, c.width, c.height);
        cctx.globalCompositeOperation = "destination-in";
        cctx.drawImage(srcImg, fr.sx, fr.sy, fr.sw, fr.sh, 0, 0, fr.sw, fr.sh);
        cached = c;
        this.tintCache.set(key, cached);
      }
      return { img: cached, fr, sp, fullFrame: true };
    }

    drawSpriteExt(spriteName, frameIdx, x, y, sx = 1, sy = 1, angleDeg = 0, tint = null, alpha = 1) {
      if (alpha <= 0.005) return;
      const sp = window.YTK_DATA.sprites[spriteName];
      if (!sp || !sp.frames.length) return;
      const fi = ((frameIdx | 0) % sp.frames.length + sp.frames.length) % sp.frames.length;
      const fr = sp.frames[fi];
      if (fr.sw <= 1 && fr.sh <= 1 && sp.w > 10 && sp.h > 10) return;

      if (this.useGL) {
        const texObj = this.textures.get(fr.img);
        if (!texObj) return;
        const a = alpha < 1 ? (alpha < 0 ? 0 : alpha) : 1;
        const [r, g, b] = this._parseColor(tint);
        let cos = 1, sin = 0;
        if (angleDeg !== 0) {
          const rad = (-angleDeg * Math.PI) / 180;
          cos = Math.cos(rad);
          sin = Math.sin(rad);
        }
        const px = (sp.ox - fr.dx) / fr.sw;
        const py = (sp.oy - fr.dy) / fr.sh;
        const u0 = fr.sx / texObj.w;
        const v0 = fr.sy / texObj.h;
        const u1 = (fr.sx + fr.sw) / texObj.w;
        const v1 = (fr.sy + fr.sh) / texObj.h;
        this.pushGLQuad(texObj, x, y, fr.sw * sx, fr.sh * sy, px, py, cos, sin, u0, v0, u1, v1, r, g, b, a);
        return;
      }

      const res = this.getTintedSprite(spriteName, frameIdx, tint);
      if (!res || !res.img) return;
      const { img, fullFrame } = res;
      const ctx = this.ctx;
      const hasTransform = sx !== 1 || sy !== 1 || angleDeg !== 0;
      const a = alpha < 1 ? (alpha < 0 ? 0 : alpha) : 1;

      if (hasTransform) {
        ctx.save();
        if (a < 1) ctx.globalAlpha = a;
        ctx.translate(x, y);
        if (angleDeg !== 0) ctx.rotate((-angleDeg * Math.PI) / 180);
        if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
        const dx = fr.dx - sp.ox;
        const dy = fr.dy - sp.oy;
        if (fullFrame) {
          ctx.drawImage(img, 0, 0, fr.sw, fr.sh, dx, dy, fr.sw, fr.sh);
        } else {
          ctx.drawImage(img, fr.sx, fr.sy, fr.sw, fr.sh, dx, dy, fr.sw, fr.sh);
        }
        ctx.restore();
      } else {
        const dx = x + fr.dx - sp.ox;
        const dy = y + fr.dy - sp.oy;
        if (a < 1) ctx.globalAlpha = a;
        if (fullFrame) {
          ctx.drawImage(img, 0, 0, fr.sw, fr.sh, dx, dy, fr.sw, fr.sh);
        } else {
          ctx.drawImage(img, fr.sx, fr.sy, fr.sw, fr.sh, dx, dy, fr.sw, fr.sh);
        }
        if (a < 1) ctx.globalAlpha = 1;
      }
    }

    drawSpriteOutline(spriteName, frameIdx, x, y, sx = 1, sy = 1, angleDeg = 0, color = "#ffd84d", alpha = 0.85, thickness = 3) {
      if (alpha <= 0.005) return;
      const sp = window.YTK_DATA.sprites[spriteName];
      if (!sp || !sp.frames.length) return;
      const fi = ((frameIdx | 0) % sp.frames.length + sp.frames.length) % sp.frames.length;
      const fr = sp.frames[fi];
      if (fr.sw <= 1 && fr.sh <= 1 && sp.w > 10 && sp.h > 10) return;

      if (this.useGL) {
        const texObj = this.textures.get(fr.img);
        if (!texObj) return;
        const a = alpha < 1 ? (alpha < 0 ? 0 : alpha) : 1;
        const [r, g, b] = this._parseColor(color);
        let cos = 1, sin = 0;
        if (angleDeg !== 0) {
          const rad = (-angleDeg * Math.PI) / 180;
          cos = Math.cos(rad);
          sin = Math.sin(rad);
        }
        const px = (sp.ox - fr.dx) / fr.sw;
        const py = (sp.oy - fr.dy) / fr.sh;
        const u0 = fr.sx / texObj.w;
        const v0 = fr.sy / texObj.h;
        const u1 = (fr.sx + fr.sw) / texObj.w;
        const v1 = (fr.sy + fr.sh) / texObj.h;
        const w = fr.sw * sx;
        const h = fr.sh * sy;

        this.setSolidGL(1);
        this.pushGLQuad(texObj, x - thickness, y, w, h, px, py, cos, sin, u0, v0, u1, v1, r, g, b, a);
        this.pushGLQuad(texObj, x + thickness, y, w, h, px, py, cos, sin, u0, v0, u1, v1, r, g, b, a);
        this.pushGLQuad(texObj, x, y - thickness, w, h, px, py, cos, sin, u0, v0, u1, v1, r, g, b, a);
        this.pushGLQuad(texObj, x, y + thickness, w, h, px, py, cos, sin, u0, v0, u1, v1, r, g, b, a);
        this.setSolidGL(0);
        return;
      }

      // Canvas 2D fallback silhouette cache
      const key = "SIL|" + spriteName + "|" + fi + "|" + color;
      let sil = this.tintCache.get(key);
      if (!sil) {
        const srcImg = this.images.get(fr.img);
        if (!srcImg) return;
        const c = document.createElement("canvas");
        c.width = Math.max(1, fr.sw);
        c.height = Math.max(1, fr.sh);
        const cctx = c.getContext("2d");
        cctx.drawImage(srcImg, fr.sx, fr.sy, fr.sw, fr.sh, 0, 0, fr.sw, fr.sh);
        cctx.globalCompositeOperation = "source-in";
        cctx.fillStyle = color;
        cctx.fillRect(0, 0, c.width, c.height);
        sil = c;
        this.tintCache.set(key, sil);
      }
      const ctx = this.ctx;
      const dx = fr.dx - sp.ox;
      const dy = fr.dy - sp.oy;
      const offsets = [
        [-thickness, 0],
        [thickness, 0],
        [0, -thickness],
        [0, thickness],
      ];
      ctx.save();
      ctx.globalAlpha = alpha;
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.translate(x + offsets[i][0], y + offsets[i][1]);
        if (angleDeg !== 0) ctx.rotate((-angleDeg * Math.PI) / 180);
        if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
        ctx.drawImage(sil, 0, 0, fr.sw, fr.sh, dx, dy, fr.sw, fr.sh);
        ctx.restore();
      }
      ctx.restore();
    }

    drawClippedSprite(spriteName, x, y, camX, camY, alpha = 1, viewW = VIEW_W, viewH = VIEW_H) {
      if (alpha <= 0.005) return;
      const sp = window.YTK_DATA.sprites[spriteName];
      if (!sp || !sp.frames[0]) return;
      const fr = sp.frames[0];

      const wx = x + fr.dx - sp.ox;
      const wy = y + fr.dy - sp.oy;
      const x1 = Math.max(wx, camX);
      const y1 = Math.max(wy, camY);
      const x2 = Math.min(wx + fr.sw, camX + viewW);
      const y2 = Math.min(wy + fr.sh, camY + viewH);
      const vw = x2 - x1;
      const vh = y2 - y1;
      if (vw <= 0 || vh <= 0) return;

      const srcX = fr.sx + (x1 - wx);
      const srcY = fr.sy + (y1 - wy);

      if (this.useGL) {
        const texObj = this.textures.get(fr.img);
        if (!texObj) return;
        this.pushGLQuad(
          texObj,
          x1,
          y1,
          vw,
          vh,
          0,
          0,
          1,
          0,
          srcX / texObj.w,
          srcY / texObj.h,
          (srcX + vw) / texObj.w,
          (srcY + vh) / texObj.h,
          1,
          1,
          1,
          alpha
        );
        return;
      }

      const img = this.images.get(fr.img);
      if (!img) return;
      const ctx = this.ctx;
      if (alpha < 1) ctx.globalAlpha = alpha;
      ctx.drawImage(img, srcX, srcY, vw, vh, x1, y1, vw, vh);
      if (alpha < 1) ctx.globalAlpha = 1;
    }

    drawSpriteStretchedExt(spriteName, frameIdx, x, y, w, h, tint = null, alpha = 1) {
      if (w <= 0 || h <= 0 || alpha <= 0.005) return;
      const sp = window.YTK_DATA.sprites[spriteName];
      if (!sp || !sp.frames.length) return;
      const fi = ((frameIdx | 0) % sp.frames.length + sp.frames.length) % sp.frames.length;
      const fr = sp.frames[fi];

      if (this.useGL) {
        const texObj = this.textures.get(fr.img);
        if (!texObj) return;
        const a = alpha < 1 ? (alpha < 0 ? 0 : alpha) : 1;
        const [r, g, b] = this._parseColor(tint);
        this.pushGLQuad(
          texObj,
          x,
          y,
          w,
          h,
          0,
          0,
          1,
          0,
          fr.sx / texObj.w,
          fr.sy / texObj.h,
          (fr.sx + fr.sw) / texObj.w,
          (fr.sy + fr.sh) / texObj.h,
          r,
          g,
          b,
          a
        );
        return;
      }

      const res = this.getTintedSprite(spriteName, frameIdx, tint);
      if (!res || !res.img) return;
      const { img, fullFrame } = res;
      const ctx = this.ctx;
      if (alpha < 1) ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      if (fullFrame) {
        ctx.drawImage(img, 0, 0, fr.sw, fr.sh, x, y, w, h);
      } else {
        ctx.drawImage(img, fr.sx, fr.sy, fr.sw, fr.sh, x, y, w, h);
      }
      if (alpha < 1) ctx.globalAlpha = 1;
    }

    drawHpBar(x, y, bgHeight, bgColor, val, maxVal, fgHeight, fgColor) {
      const ratio = maxVal > 0 ? Math.max(0, Math.min(1, val / maxVal)) : 0;
      this.drawSpriteStretchedExt("sBarBG", 0, x, y, 136, bgHeight, bgColor, 1);
      if (ratio > 0) {
        this.drawSpriteStretchedExt("sBar", 0, x + 4, y + 3, 128 * ratio, fgHeight, fgColor, 1);
      }
    }

    drawTextShadow(x, y, text, scale = 1, color = "#ffffff", alpha = 1, align = "center", baseline = "top") {
      if (alpha <= 0.005) return;
      const str = String(text);
      if (this.useGL && this._bufferingUI) {
        let slot = this.uiQueue[this.uiLen];
        if (!slot) {
          slot = { x: 0, y: 0, str: "", scale: 1, color: "", alpha: 1, align: "", baseline: "" };
          this.uiQueue.push(slot);
        }
        slot.x = x;
        slot.y = y;
        slot.str = str;
        slot.scale = scale;
        slot.color = color;
        slot.alpha = alpha;
        slot.align = align;
        slot.baseline = baseline;
        this.uiLen++;
        return;
      }
      this._drawTextImmediate(x, y, str, scale, color, alpha, align, baseline);
    }

    _drawTextImmediate(x, y, str, scale, color, alpha, align, baseline) {
      const ctx = this.ctx;
      ctx.font = `700 ${Math.round(24 * scale)}px "Trebuchet MS", "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = baseline;

      if (str.indexOf("\n") === -1) {
        const shAlpha = alpha - 0.5;
        if (shAlpha > 0) {
          ctx.globalAlpha = shAlpha;
          ctx.fillStyle = "#000000";
          ctx.fillText(str, x + 2, y + 2);
        }
        ctx.globalAlpha = alpha < 1 ? (alpha < 0 ? 0 : alpha) : 1;
        ctx.fillStyle = color;
        ctx.fillText(str, x, y);
        ctx.globalAlpha = 1;
        return;
      }

      const lines = str.split("\n");
      const lineH = 30 * scale;
      for (let i = 0; i < lines.length; i++) {
        const ly = y + i * lineH;
        const shAlpha = alpha - 0.5;
        if (shAlpha > 0) {
          ctx.globalAlpha = shAlpha;
          ctx.fillStyle = "#000000";
          ctx.fillText(lines[i], x + 2, ly + 2);
        }
        ctx.globalAlpha = alpha < 1 ? (alpha < 0 ? 0 : alpha) : 1;
        ctx.fillStyle = color;
        ctx.fillText(lines[i], x, ly);
      }
      ctx.globalAlpha = 1;
    }

    drawTiledHorizontal(spriteName, worldX, worldY, camX, viewW = VIEW_W) {
      const sp = window.YTK_DATA.sprites[spriteName];
      if (!sp || !sp.frames[0]) return;
      const fr = sp.frames[0];
      const w = sp.w;
      const rel = ((camX - worldX) % w + w) % w;

      if (this.useGL) {
        const texObj = this.textures.get(fr.img);
        if (!texObj) return;
        const u0 = rel / w;
        const u1 = u0 + viewW / w;
        this.pushGLQuad(texObj, camX, worldY, viewW, sp.h, 0, 0, 1, 0, u0, 0, u1, 1, 1, 1, 1, 1);
        return;
      }

      const im = this.images.get(fr.img);
      if (!im) return;
      const h = sp.h;
      let screenX = camX;
      let srcX = rel;
      let rem = viewW;
      while (rem > 0) {
        const chunk = Math.min(w - srcX, rem);
        this.ctx.drawImage(im, srcX, 0, chunk, h, screenX, worldY, chunk, h);
        screenX += chunk;
        rem -= chunk;
        srcX = 0;
      }
    }

    drawLoadingScreen() {
      const ctx = this.ctx;
      if (this.useGL) {
        this.beginGL(0, 0);
        this.fillRectGL(0, 0, VIEW_W, VIEW_H, "#0b0d13", 1);
        this.flushGL();
        ctx.clearRect(0, 0, VIEW_W, VIEW_H);
      } else {
        ctx.fillStyle = "#0b0d13";
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      }

      const pct = this.totalCount > 0 ? this.loadedCount / this.totalCount : 1;
      ctx.fillStyle = "#ffffff";
      ctx.font = '700 54px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("YOINK THE KING", VIEW_W / 2, VIEW_H / 2 - 70);

      ctx.fillStyle = "#9aa4b8";
      ctx.font = '600 22px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.fillText(`Loading assets... ${Math.round(pct * 100)}%`, VIEW_W / 2, VIEW_H / 2 - 15);

      const bw = 520;
      const bh = 22;
      const bx = (VIEW_W - bw) / 2;
      const by = VIEW_H / 2 + 25;
      ctx.fillStyle = "#1d2230";
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = "#f2b632";
      ctx.fillRect(bx + 3, by + 3, (bw - 6) * pct, bh - 6);
    }

    renderWorld(world) {
      const camX = Math.round(world.camX);
      const camY = Math.round(world.camY);

      if (this.useGL) {
        this.beginGL(camX, camY, true);
        this.beginUIFrame();

        // 1. Sky + underground fill
        const skySp = window.YTK_DATA.sprites.bgSky;
        const skyTex = skySp && skySp.frames[0] ? this.textures.get(skySp.frames[0].img) : null;
        if (skyTex) {
          const skyH = Math.min(1327 - camY, VIEW_H);
          if (skyH > 0) {
            const v0 = Math.max(0, camY) / 1327;
            const v1 = Math.min(1327, camY + VIEW_H) / 1327;
            const u1 = VIEW_W / skyTex.w;
            this.pushGLQuad(skyTex, camX, Math.max(0, camY), VIEW_W, skyH, 0, 0, 1, 0, 0, v0, u1, v1, 1, 1, 1, 1);
          }
        } else {
          this.fillRectGL(camX, camY, VIEW_W, VIEW_H, "#87ceeb", 1);
        }
        if (camY + VIEW_H > 1327) {
          const dirtTop = Math.max(camY, 1327);
          this.fillRectGL(camX, dirtTop, VIEW_W, camY + VIEW_H - dirtTop, "#5c4938", 1);
        }

        // 2. Parallax mountains
        this.drawTiledHorizontal("bgMountains", camX * 0.65, 500, camX);
        this.drawTiledHorizontal("bgMountains2", camX * 0.45, 730, camX);

        // 3. Collect & depth-sort renderables
        this._collectAndDrawWorld(world, camX, camY);

        // 4. Screen-space HUD (sprites batched in WebGL2; text dirty-cached in uiCanvas!)
        this.setGLCam(0, 0);
        this._bufferingUI = true;
        world.renderHUD(this);
        this.endUIFrame();
        this._bufferingUI = false;
        this.flushGL();
        return;
      }

      // Canvas 2D fallback
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(-camX, -camY);

      const skyPat = this.patterns.get("bgSky");
      if (skyPat) {
        ctx.fillStyle = skyPat;
        ctx.fillRect(camX, camY, VIEW_W, Math.min(1327 - camY, VIEW_H));
      } else {
        ctx.fillStyle = "#87ceeb";
        ctx.fillRect(camX, camY, VIEW_W, VIEW_H);
      }
      if (camY + VIEW_H > 1327) {
        ctx.fillStyle = "#5c4938";
        ctx.fillRect(camX, Math.max(camY, 1327), VIEW_W, camY + VIEW_H - Math.max(camY, 1327));
      }

      this.drawTiledHorizontal("bgMountains", camX * 0.65, 500, camX);
      this.drawTiledHorizontal("bgMountains2", camX * 0.45, 730, camX);

      this._collectAndDrawWorld(world, camX, camY);
      ctx.restore();
      world.renderHUD(this);
    }

    // Horizontal Split-Screen Renderer: draws each player's 1920×540 viewport with its own camera.
    renderSplitWorld(world, viewports) {
      if (this.useGL) {
        const gl = this.gl;
        gl.disable(gl.SCISSOR_TEST);
        gl.viewport(0, 0, VIEW_W, VIEW_H);
        gl.clearColor(0.06, 0.07, 0.1, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        this.beginUIFrame();

        for (let i = 0; i < viewports.length; i++) {
          const vp = viewports[i];
          const camX = Math.round(vp.camX);
          const camY = Math.round(vp.camY);
          const glY = VIEW_H - vp.y - vp.h; // WebGL viewport origin is bottom-left

          gl.enable(gl.SCISSOR_TEST);
          gl.viewport(vp.x, glY, vp.w, vp.h);
          gl.scissor(vp.x, glY, vp.w, vp.h);
          gl.clearColor(0.529, 0.808, 0.922, 1.0);
          gl.clear(gl.COLOR_BUFFER_BIT);

          this.beginGL(camX, camY, false, vp.w, vp.h);
          this._activeViewOffsetX = vp.x;
          this._activeViewOffsetY = vp.y;
          this._activeViewW = vp.w;
          this._activeViewH = vp.h;

          // Sky + underground fill
          const skySp = window.YTK_DATA.sprites.bgSky;
          const skyTex = skySp && skySp.frames[0] ? this.textures.get(skySp.frames[0].img) : null;
          if (skyTex) {
            const skyH = Math.min(1327 - camY, vp.h);
            if (skyH > 0) {
              const v0 = Math.max(0, camY) / 1327;
              const v1 = Math.min(1327, camY + vp.h) / 1327;
              const u1 = vp.w / skyTex.w;
              this.pushGLQuad(skyTex, camX, Math.max(0, camY), vp.w, skyH, 0, 0, 1, 0, 0, v0, u1, v1, 1, 1, 1, 1);
            }
          } else {
            this.fillRectGL(camX, camY, vp.w, vp.h, "#87ceeb", 1);
          }
          if (camY + vp.h > 1327) {
            const dirtTop = Math.max(camY, 1327);
            this.fillRectGL(camX, dirtTop, vp.w, camY + vp.h - dirtTop, "#5c4938", 1);
          }

          this.drawTiledHorizontal("bgMountains", camX * 0.65, 500, camX, vp.w);
          this.drawTiledHorizontal("bgMountains2", camX * 0.45, 730, camX, vp.w);

          this._collectAndDrawWorld(world, camX, camY, vp.w, vp.h, vp.player);
          this.flushGL();
        }

        // Full-canvas screen-space dividers (2P horiz, 3P T-split, 4P 2x2 grid) + per-player HUDs
        gl.disable(gl.SCISSOR_TEST);
        gl.viewport(0, 0, VIEW_W, VIEW_H);
        this.beginGL(0, 0, false, VIEW_W, VIEW_H);
        this._activeViewOffsetX = 0;
        this._activeViewOffsetY = 0;
        this._activeViewW = VIEW_W;
        this._activeViewH = VIEW_H;
        this.fillRectGL(0, VIEW_H / 2 - 2, VIEW_W, 4, "#0f172a", 1);
        if (viewports.length === 3) {
          this.fillRectGL(VIEW_W / 2 - 2, VIEW_H / 2, 4, VIEW_H / 2, "#0f172a", 1);
        } else if (viewports.length >= 4) {
          this.fillRectGL(VIEW_W / 2 - 2, 0, 4, VIEW_H, "#0f172a", 1);
        }
        this._bufferingUI = true;
        world.renderSplitHUD(this, viewports);
        this.endUIFrame();
        this._bufferingUI = false;
        this.flushGL();
        return;
      }

      // Canvas 2D fallback split-screen
      const ctx = this.ctx;
      for (let i = 0; i < viewports.length; i++) {
        const vp = viewports[i];
        const camX = Math.round(vp.camX);
        const camY = Math.round(vp.camY);
        ctx.save();
        ctx.beginPath();
        ctx.rect(vp.x, vp.y, vp.w, vp.h);
        ctx.clip();
        ctx.translate(vp.x - camX, vp.y - camY);

        const skyPat = this.patterns.get("bgSky");
        if (skyPat) {
          ctx.fillStyle = skyPat;
          ctx.fillRect(camX, camY, vp.w, Math.min(1327 - camY, vp.h));
        } else {
          ctx.fillStyle = "#87ceeb";
          ctx.fillRect(camX, camY, vp.w, vp.h);
        }
        if (camY + vp.h > 1327) {
          ctx.fillStyle = "#5c4938";
          ctx.fillRect(camX, Math.max(camY, 1327), vp.w, camY + vp.h - Math.max(camY, 1327));
        }

        this.drawTiledHorizontal("bgMountains", camX * 0.65, 500, camX, vp.w);
        this.drawTiledHorizontal("bgMountains2", camX * 0.45, 730, camX, vp.w);
        this._collectAndDrawWorld(world, camX, camY, vp.w, vp.h, vp.player);
        ctx.restore();
      }
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, VIEW_H / 2 - 2, VIEW_W, 4);
      if (viewports.length === 3) {
        ctx.fillRect(VIEW_W / 2 - 2, VIEW_H / 2, 4, VIEW_H / 2);
      } else if (viewports.length >= 4) {
        ctx.fillRect(VIEW_W / 2 - 2, 0, 4, VIEW_H);
      }
      world.renderSplitHUD(this, viewports);
    }

    _collectAndDrawWorld(world, camX, camY, viewW = VIEW_W, viewH = VIEW_H, viewPlayer = null) {
      this.qLen = 0;

      if (camX < 2200) this.pushDraw(101, 5, "bgL", 0);
      if (camX + viewW > 2200) this.pushDraw(201, 5, "bgR", 2200);

      const assets = world.roomAssets;
      for (let i = 0, n = assets.length; i < n; i++) {
        const a = assets[i];
        if (a.x + 500 < camX || a.x - 500 > camX + viewW) continue;
        this.pushDraw(a.depth, 1, a, 0);
      }

      world.collectRenderables(this, camX, camY, viewW, viewH);

      const q = this.drawQueue;
      const n = this.qLen;
      for (let i = 1; i < n; i++) {
        const item = q[i];
        const d = item.depth;
        let j = i - 1;
        while (j >= 0 && q[j].depth < d) {
          q[j + 1] = q[j];
          j--;
        }
        q[j + 1] = item;
      }

      const offX = this._activeViewOffsetX || 0;
      const offY = this._activeViewOffsetY || 0;
      for (let i = 0; i < n; i++) {
        const it = q[i];
        const kind = it.kind;
        if (kind === 0) {
          it.obj.draw(this, world);
        } else if (kind === 1) {
          const a = it.obj;
          this.drawSpriteExt(a.sprite, a.anim ? a.frame : 0, a.x, a.y, a.sx, a.sy, a.rot, null, 1);
        } else if (kind === 2) {
          const dk = it.obj;
          this.drawSpriteExt("sDarkness", 0, dk.x, dk.y, dk.sx, dk.sy, 0, null, 0.94);
        } else if (kind === 3) {
          if (!viewPlayer) {
            const cp = world.charPointer;
            const ch = (world.allPlayers && world.allPlayers[world.g.selected]) || world.msm;
            this.drawSpriteExt("sBigArrow", cp.frame, ch.x, ch.y - 100, 1, 1, 0, "#ff0000", cp.rot);
          }
        } else if (kind === 4) {
          const mh = world.mouseHover;
          if (!viewPlayer || viewPlayer.hasMouse) {
            if (this.useGL) {
              this._bufferingUI = true;
              this.drawTextShadow(offX + mh.x - camX + world.g.xx, offY + mh.y - camY - 70 - world.g.yy, world.g.text, 1, "#ffffff", 1);
              this._bufferingUI = false;
            } else {
              this.drawTextShadow(mh.x + world.g.xx, mh.y - 70 - world.g.yy, world.g.text, 1, "#ffffff", 1);
            }
          }
        } else if (kind === 5) {
          this.drawClippedSprite(it.obj, it.arg, 425, camX, camY, 1, viewW, viewH);
        } else if (kind === 6) {
          const ov = it.obj;
          this.drawClippedSprite(ov.sprite, ov.x, ov.y, camX, camY, ov.show, viewW, viewH);
        }
      }

      // Draw TRAPPED! prompt in screen space using the dirty-cached UI queue (never smears!)
      for (let i = 0; i < world.allPlayers.length; i++) {
        const u = world.allPlayers[i];
        if (u.dead !== 0 || !(u.netTrapped > 0) || u.netHidden) continue;
        if (u.x < camX - 80 || u.x > camX + viewW + 80 || u.y < camY - 120 || u.y > camY + viewH + 120) continue;
        const msg = `TRAPPED! ATK x${u.netTrapped}`;
        if (this.useGL) {
          this._bufferingUI = true;
          this.drawTextShadow(offX + u.x - camX, offY + u.y - camY - 112, msg, 0.68, "#fde68a", 1);
          this._bufferingUI = false;
        } else {
          this.drawTextShadow(u.x, u.y - 112, msg, 0.68, "#fde68a", 1);
        }
      }

      // Draw owner rings & name tags above claimed units only (highlighted while speaking in voice)
      if (YTK.app && YTK.app.mp && YTK.app.mp.isMultiplayer()) {
        const mp = YTK.app.mp;
        const voice = YTK.app.voice;
        for (let i = 0; i < world.allPlayers.length; i++) {
          const u = world.allPlayers[i];
          if (u.dead !== 0 || u.x < camX - 80 || u.x > camX + viewW + 80 || u.y < camY - 120 || u.y > camY + viewH + 120) continue;
          const owner = mp.getPlayerByUnit(u);
          if (!owner) continue;
          const speaking = !!(voice && voice.isSpeaking(owner.id));
          const tagCol = speaking ? "#4ade80" : owner.color;
          const label = speaking ? `(( ${owner.name} ))` : owner.name;
          // Colored ring under claimed unit's feet (brightens green when speaking)
          if (this.useGL) {
            this.fillRectGL(u.x - 28, u.y + 58, 56, speaking ? 8 : 6, tagCol, speaking ? 1 : 0.9);
            if (speaking) {
              const pillW = Math.max(82, owner.name.length * 13 + 38);
              this.fillRectGL(u.x - pillW / 2, u.y - 88, pillW, 28, "#052e16", 0.85);
            }
            this._bufferingUI = true;
            this.drawTextShadow(offX + u.x - camX, offY + u.y - camY - 82, label, speaking ? 0.84 : 0.78, tagCol, 1);
            this._bufferingUI = false;
          } else {
            this.ctx.fillStyle = tagCol;
            this.ctx.fillRect(u.x - 28, u.y + 58, 56, speaking ? 8 : 6);
            if (speaking) {
              const pillW = Math.max(82, owner.name.length * 13 + 38);
              this.ctx.save();
              this.ctx.fillStyle = "rgba(5, 46, 22, 0.85)";
              this.ctx.fillRect(u.x - pillW / 2, u.y - 88, pillW, 28);
              this.ctx.restore();
            }
            this.drawTextShadow(u.x, u.y - 82, label, speaking ? 0.84 : 0.78, tagCol, 1);
          }
        }
      }
    }
  }

  YTK.Renderer = Renderer;
  YTK.VIEW_W = VIEW_W;
  YTK.VIEW_H = VIEW_H;
})();
