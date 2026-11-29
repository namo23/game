/* ==========================================================================
   gift v2 — 接星星
   25 秒一场，共 25 颗星；每颗 2.5–5 秒落完，轨道倾斜 ±18°，底部盒子可拖动。
   纯 canvas 2D + requestAnimationFrame，不用 DOM 逐元素动画。
   ========================================================================== */
(function (root) {
  'use strict';

  var CFG = {
    durationMs: 25000,
    stars: 25,
    spawnWindowMs: 20000,   // 星星在这段时间内全部投放完   // 最后一颗在 20 秒内出现，保证 25 秒内落完
    minFallMs: 2500,
    maxFallMs: 5000,
    maxTiltDeg: 18,
    boxW: 86,
    boxH: 26,
    boxY: 0.86            // 盒子中心所在高度比例
  };

  var S = {
    canvas: null,
    ctx: null,
    w: 0,
    h: 0,
    dpr: 1,
    running: false,
    raf: null,
    startMs: 0,
    lastMs: 0,
    spawned: 0,
    nextSpawnAt: 0,
    stars: [],
    caught: 0,
    combo: 0,
    bestCombo: 0,
    boxX: 0.5,
    dragging: false,
    onTick: null,
    onEnd: null
  };

  function now() { return Date.now(); }

  function starPath(ctx, cx, cy, r, inner) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 5;
      var rad = (i % 2 === 0) ? r : inner;
      var x = cx + Math.cos(ang) * rad;
      var y = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function resize() {
    var c = S.canvas;
    if (!c) return;
    var rect = c.getBoundingClientRect();
    S.dpr = root.devicePixelRatio || 1;
    S.w = rect.width;
    S.h = rect.height;
    c.width = Math.round(S.w * S.dpr);
    c.height = Math.round(S.h * S.dpr);
    S.ctx = c.getContext('2d');
    S.ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    S.boxW = Math.max(64, Math.min(110, S.w * 0.22));
  }

  function boxCenterX() { return S.boxX * S.w; }
  function boxTop() { return S.h * CFG.boxY - CFG.boxH / 2; }

  function spawnStar(t) {
    var fallMs = CFG.minFallMs + Math.random() * (CFG.maxFallMs - CFG.minFallMs);
    var tilt = (Math.random() * 2 - 1) * CFG.maxTiltDeg * Math.PI / 180;
    var size = 9 + Math.random() * 4;
    var x = S.w * (0.12 + Math.random() * 0.76);
    var speed = (S.h + size) / fallMs;   // px per ms
    S.stars.push({
      x: x,
      y: -size - 6,
      size: size,
      vy: speed,
      vx: Math.tan(tilt) * speed,
      spin: (Math.random() * 2 - 1) * 0.0035,
      rot: Math.random() * Math.PI,
      alive: true
    });
    S.spawned++;
  }

  function hitBox(s) {
    var bx = boxCenterX();
    var bt = boxTop();
    var halfW = S.boxW / 2;
    return Math.abs(s.x - bx) < halfW + s.size * 0.7 &&
      s.y + s.size > bt && s.y - s.size < bt + CFG.boxH + 6;
  }

  function draw() {
    var ctx = S.ctx;
    if (!ctx) return;

    // 夜空
    var g = ctx.createLinearGradient(0, 0, 0, S.h);
    g.addColorStop(0, '#17141D');
    g.addColorStop(0.65, '#221C2B');
    g.addColorStop(1, '#2C2338');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S.w, S.h);

    // 星星
    for (var i = 0; i < S.stars.length; i++) {
      var s = S.stars[i];
      if (!s.alive) continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      var glow = ctx.createRadialGradient(0, 0, 0, 0, 0, s.size * 2.6);
      glow.addColorStop(0, 'rgba(255, 220, 140, .55)');
      glow.addColorStop(1, 'rgba(255, 220, 140, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, s.size * 2.6, 0, Math.PI * 2);
      ctx.fill();
      starPath(ctx, 0, 0, s.size, s.size * 0.44);
      ctx.fillStyle = '#FFD479';
      ctx.fill();
      ctx.restore();
    }

    // 盒子
    var bx = boxCenterX();
    var by = S.h * CFG.boxY;
    var hw = S.boxW / 2;
    var hh = CFG.boxH / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(255, 150, 180, .45)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(255, 255, 255, .92)';
    ctx.beginPath();
    var rr = 11;
    ctx.moveTo(bx - hw + rr, by - hh);
    ctx.lineTo(bx + hw - rr, by - hh);
    ctx.quadraticCurveTo(bx + hw, by - hh, bx + hw, by - hh + rr);
    ctx.lineTo(bx + hw, by + hh - rr);
    ctx.quadraticCurveTo(bx + hw, by + hh, bx + hw - rr, by + hh);
    ctx.lineTo(bx - hw + rr, by + hh);
    ctx.quadraticCurveTo(bx - hw, by + hh, bx - hw, by + hh - rr);
    ctx.lineTo(bx - hw, by - hh + rr);
    ctx.quadraticCurveTo(bx - hw, by - hh, bx - hw + rr, by - hh);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 盒子上的猫爪
    ctx.fillStyle = 'rgba(255, 143, 163, .85)';
    ctx.beginPath();
    ctx.ellipse(bx, by + 3, 8, 6.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx - 9, by - 4, 2.6, 0, Math.PI * 2);
    ctx.arc(bx - 3, by - 8, 2.6, 0, Math.PI * 2);
    ctx.arc(bx + 3, by - 8, 2.6, 0, Math.PI * 2);
    ctx.arc(bx + 9, by - 4, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  function step(t) {
    if (!S.running) return;
    // 第一次进来时用 rAF 自己的时间基准，别和 Date.now() 混
    if (!S.startMs) { S.startMs = t; S.lastMs = t; }
    var dt = t - S.lastMs;
    if (dt < 0) dt = 0;
    if (dt > 100) dt = 100;
    S.lastMs = t;

    var elapsed = t - S.startMs;

    // 生成
    while (S.spawned < CFG.stars && elapsed >= S.nextSpawnAt) {
      spawnStar(t);
      if (S.spawned < CFG.stars) {
        S.nextSpawnAt = (CFG.spawnWindowMs / CFG.stars) * (S.spawned + 1);
      }
    }

    // 更新
    for (var i = 0; i < S.stars.length; i++) {
      var s = S.stars[i];
      if (!s.alive) continue;
      s.y += s.vy * dt;
      s.x += s.vx * dt;
      s.rot += s.spin * dt;
      if (s.y - s.size > S.h + 10) { s.alive = false; S.combo = 0; continue; }
      if (hitBox(s)) {
        s.alive = false;
        S.caught++;
        S.combo++;
        if (S.combo > S.bestCombo) S.bestCombo = S.combo;
      }
    }

    draw();

    var left = Math.max(0, CFG.durationMs - elapsed);
    if (S.onTick) S.onTick(S.caught, S.combo, left);

    if (left <= 0) {
      finish();
      return;
    }
    S.raf = root.requestAnimationFrame(step);
  }

  function finish() {
    if (!S.running) return;
    S.running = false;
    if (S.raf) root.cancelAnimationFrame(S.raf);
    S.raf = null;
    var done = S.onEnd;
    var result = { caught: S.caught, combo: S.bestCombo };
    S.onTick = null;
    S.onEnd = null;
    if (done) done(result);
  }

  function toLocalX(clientX) {
    var rect = S.canvas.getBoundingClientRect();
    var x = clientX - rect.left;
    var half = S.boxW / 2;
    if (x < half) x = half;
    if (x > S.w - half) x = S.w - half;
    S.boxX = x / S.w;
  }

  var Game = {
    start: function (canvas, opts) {
      opts = opts || {};
      S.canvas = canvas;
      S.onTick = opts.onTick || null;
      S.onEnd = opts.onEnd || null;
      S.stars = [];
      S.spawned = 0;
      S.nextSpawnAt = 0;
      S.caught = 0;
      S.combo = 0;
      S.bestCombo = 0;
      S.boxX = 0.5;
      S.running = true;

      resize();
      // 注意：requestAnimationFrame 给的是 performance.now() 基准的时间，
      // 不能和 Date.now() 混用。这里留 0，等第一次 step 拿到 t 再定基准。
      S.startMs = 0;
      S.lastMs = 0;
      S.raf = root.requestAnimationFrame(step);

      var move = function (e) {
        var cx = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
        if (typeof cx === 'number') toLocalX(cx);
        if (e.cancelable) e.preventDefault();
      };
      var down = function (e) {
        S.dragging = true;
        move(e);
      };
      var up = function () { S.dragging = false; };

      canvas.__gmove = move;
      canvas.__gdown = down;
      canvas.__gup = up;
      canvas.addEventListener('touchstart', down, { passive: false });
      canvas.addEventListener('touchmove', move, { passive: false });
      canvas.addEventListener('touchend', up, false);
      canvas.addEventListener('mousedown', down, false);
      canvas.addEventListener('mousemove', move, false);
      root.addEventListener('mouseup', up, false);
    },

    stop: function () {
      if (!S.running) return;
      S.running = false;
      if (S.raf) root.cancelAnimationFrame(S.raf);
      S.raf = null;
      S.onTick = null;
      S.onEnd = null;
    },

    resize: resize,
    config: CFG
  };

  root.GiftGame = Game;
})(typeof window !== 'undefined' ? window : globalThis);
