(function () {
  "use strict";

  var canvas = document.getElementById("gameCanvas");
  var ctx = canvas.getContext("2d");

  var waveVal = document.getElementById("waveVal");
  var scoreVal = document.getElementById("scoreVal");
  var bestVal = document.getElementById("bestVal");
  var hpVal = document.getElementById("hpVal");
  var muteBtn = document.getElementById("muteBtn");
  var startOverlay = document.getElementById("startOverlay");
  var overOverlay = document.getElementById("overOverlay");
  var playBtn = document.getElementById("playBtn");
  var retryBtn = document.getElementById("retryBtn");
  var reviveBtn = document.getElementById("reviveBtn");
  var fWave = document.getElementById("fWave");
  var fScore = document.getElementById("fScore");
  var fBest = document.getElementById("fBest");
  var touchControls = document.getElementById("touchControls");
  var stickZone = document.getElementById("stickZone");
  var stickKnob = document.getElementById("stickKnob");
  var fireTouchBtn = document.getElementById("fireTouchBtn");
  var dashTouchBtn = document.getElementById("dashTouchBtn");

  var THUMB_MODE = window.location.search.indexOf("thumb=1") !== -1;

  if ("ontouchstart" in window || navigator.maxTouchPoints > 0) {
    touchControls.classList.remove("hidden");
  }

  /* Audio */
  var audioCtx = null;
  var muted = false;
  function tone(freq, dur, type, vol, slide) {
    if (muted) return;
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") audioCtx.resume().catch(function () {});
    var t = audioCtx.currentTime;
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = type || "sawtooth";
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol || 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  muteBtn.addEventListener("click", function () {
    muted = !muted;
    muteBtn.textContent = muted ? "SFX OFF" : "SFX ON";
  });

  /* Arena logical size: 960 x 560 */
  var AW = 960;
  var AH = 560;
  var viewW = 1280;
  var viewH = 720;
  var scale = 1;
  var offX = 0;
  var offY = 0;

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = canvas.clientWidth || window.innerWidth || 1280;
    viewH = canvas.clientHeight || window.innerHeight || 720;
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var padTop = 52;
    scale = Math.min((viewW - 24) / AW, (viewH - padTop - 16) / AH);
    offX = (viewW - AW * scale) * 0.5;
    offY = padTop + (viewH - padTop - AH * scale) * 0.5;
  }
  window.addEventListener("resize", resize);
  resize();

  /* Storage */
  var BEST_KEY = "ricochet_tank_best_v1";
  var bestScore = 0;
  try {
    bestScore = parseInt(window.localStorage.getItem(BEST_KEY) || "0", 10) || 0;
  } catch (e) {
    bestScore = 0;
  }
  bestVal.textContent = String(bestScore);

  /* Arena Wall Layouts */
  var ARENAS = [
    /* 0: Twin Pillars */
    [{ x: 300, y: 150, w: 36, h: 260 }, { x: 624, y: 150, w: 36, h: 260 }],
    /* 1: Center Cross */
    [{ x: 462, y: 110, w: 36, h: 340 }, { x: 300, y: 262, w: 360, h: 36 }],
    /* 2: Ricochet Alley */
    [{ x: 240, y: 120, w: 220, h: 30 }, { x: 500, y: 410, w: 220, h: 30 }, { x: 465, y: 210, w: 30, h: 140 }],
    /* 3: Four Corners */
    [
      { x: 220, y: 130, w: 120, h: 30 }, { x: 620, y: 130, w: 120, h: 30 },
      { x: 220, y: 400, w: 120, h: 30 }, { x: 620, y: 400, w: 120, h: 30 }
    ],
    /* 4: Bunker Gates */
    [
      { x: 330, y: 80, w: 32, h: 160 }, { x: 330, y: 320, w: 32, h: 160 },
      { x: 598, y: 80, w: 32, h: 160 }, { x: 598, y: 320, w: 32, h: 160 }
    ]
  ];

  /* State */
  var state = "start";
  var wave = 1;
  var score = 0;
  var walls = [];
  var player = null;
  var enemies = [];
  var bullets = [];
  var particles = [];
  var shake = 0;
  var bannerText = "";
  var bannerTimer = 0;
  var revivedOnce = false;
  var runs = 0;

  var keys = {};
  var mouse = { x: AW * 0.65, y: AH * 0.5 };
  var stickVec = { x: 0, y: 0 };

  function spawnParticles(x, y, col, n, spd) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = (0.3 + Math.random() * 0.7) * spd;
      particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.3, max: 0.65, r: 2 + Math.random() * 3.5, col: col });
    }
  }

  function circleRectResolve(ent, r) {
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      var cx = Math.max(w.x, Math.min(ent.x, w.x + w.w));
      var cy = Math.max(w.y, Math.min(ent.y, w.y + w.h));
      var dx = ent.x - cx;
      var dy = ent.y - cy;
      var d2 = dx * dx + dy * dy;
      if (d2 < r * r) {
        var d = Math.sqrt(d2) || 0.001;
        ent.x += (dx / d) * (r - d);
        ent.y += (dy / d) * (r - d);
      }
    }
    ent.x = Math.max(r + 12, Math.min(AW - r - 12, ent.x));
    ent.y = Math.max(r + 12, Math.min(AH - r - 12, ent.y));
  }

  function pointInWall(x, y, pad) {
    pad = pad || 0;
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (x >= w.x - pad && x <= w.x + w.w + pad && y >= w.y - pad && y <= w.y + w.h + pad) return w;
    }
    return null;
  }

  function loadWave(wNum) {
    wave = wNum;
    walls = ARENAS[(wNum - 1) % ARENAS.length].slice();
    bullets = [];
    enemies = [];
    player.x = 105;
    player.y = AH * 0.5;
    player.invuln = 1.4;
    player.cooldown = 0;

    var count = Math.min(7, 2 + Math.floor(wNum * 0.75));
    var isBoss = wNum % 4 === 0;
    var spots = [
      { x: AW - 105, y: 110 }, { x: AW - 105, y: AH - 110 },
      { x: AW - 120, y: AH * 0.5 }, { x: AW * 0.55, y: 95 },
      { x: AW * 0.55, y: AH - 95 }, { x: AW * 0.75, y: 200 },
      { x: AW * 0.75, y: AH - 200 }
    ];

    for (var i = 0; i < count; i++) {
      var sp = spots[i % spots.length];
      var kind = "scout";
      if (isBoss && i === 0) kind = "boss";
      else if (wNum >= 3 && i % 3 === 1) kind = "sniper";
      else if (wNum >= 2 && i % 3 === 2) kind = "turret";

      var hp = kind === "boss" ? 6 : kind === "turret" ? 2 : 1;
      var spd = kind === "scout" ? 95 : kind === "sniper" ? 65 : kind === "boss" ? 55 : 0;
      var col = kind === "boss" ? "#f43f5e" : kind === "sniper" ? "#e879f9" : kind === "turret" ? "#fb923c" : "#facc15";
      enemies.push({
        x: sp.x, y: sp.y, r: kind === "boss" ? 26 : 18,
        angle: Math.PI, hp: hp, maxHp: hp, kind: kind, speed: spd, col: col,
        fireCd: 1.0 + Math.random() * 1.3,
        moveAngle: Math.random() * Math.PI * 2,
        moveTimer: 1 + Math.random() * 1.5
      });
    }

    bannerText = isBoss ? "BOSS SECTOR " + wNum : "SECTOR " + wNum;
    bannerTimer = 1.6;
    updateHud();
  }

  function updateHud() {
    waveVal.textContent = String(wave);
    scoreVal.textContent = String(score);
    if (score > bestScore) {
      bestScore = score;
      bestVal.textContent = String(bestScore);
    }
    var hearts = "";
    for (var i = 0; i < (player ? player.hp : 3); i++) hearts += "♥";
    hpVal.textContent = hearts || "—";
  }

  function fireBullet(owner, x, y, ang, spd, maxBounces, col) {
    bullets.push({
      owner: owner,
      x: x + Math.cos(ang) * 22,
      y: y + Math.sin(ang) * 22,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      bounces: 0,
      maxBounces: maxBounces,
      col: col,
      r: owner === "player" ? 5.5 : 5,
      trail: []
    });
    tone(owner === "player" ? 420 : 280, 0.1, "square", 0.08, owner === "player" ? 190 : 140);
  }

  function playerFire() {
    if (state !== "playing" || !player || player.cooldown > 0) return;
    fireBullet("player", player.x, player.y, player.angle, 480, 2, "#38bdf8");
    player.cooldown = 0.26;
    shake = Math.max(shake, 2.5);
  }

  function playerDash() {
    if (state !== "playing" || !player || player.dashCd > 0) return;
    var dx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stickVec.x;
    var dy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + stickVec.y;
    var ang = Math.hypot(dx, dy) > 0.1 ? Math.atan2(dy, dx) : player.angle;
    player.dashVx = Math.cos(ang) * 520;
    player.dashVy = Math.sin(ang) * 520;
    player.dashTime = 0.15;
    player.dashCd = 1.1;
    player.invuln = Math.max(player.invuln, 0.22);
    spawnParticles(player.x, player.y, "#38bdf8", 12, 160);
    tone(520, 0.12, "triangle", 0.1, 880);
  }

  function startGame() {
    player = { x: 105, y: AH * 0.5, r: 18, angle: 0, hp: 3, cooldown: 0, invuln: 1.2, dashTime: 0, dashCd: 0, dashVx: 0, dashVy: 0 };
    score = 0;
    revivedOnce = false;
    runs += 1;
    state = "playing";
    startOverlay.classList.add("hidden");
    overOverlay.classList.add("hidden");
    loadWave(1);
  }

  function gameOver() {
    state = "over";
    try { window.localStorage.setItem(BEST_KEY, String(bestScore)); } catch (e) {}
    fWave.textContent = String(wave);
    fScore.textContent = String(score);
    fBest.textContent = String(bestScore);
    reviveBtn.classList.toggle("hidden", revivedOnce);
    overOverlay.classList.remove("hidden");
  }

  playBtn.addEventListener("click", startGame);
  retryBtn.addEventListener("click", function () {
    if (runs % 3 === 0 && window.PlayDeskAds) {
      window.PlayDeskAds.request("interstitial", "restart", startGame);
    } else {
      startGame();
    }
  });
  reviveBtn.addEventListener("click", function () {
    if (revivedOnce) return;
    var doRevive = function () {
      revivedOnce = true;
      player.hp = 2;
      player.invuln = 2.2;
      bullets = [];
      state = "playing";
      overOverlay.classList.add("hidden");
      updateHud();
    };
    if (window.PlayDeskAds) window.PlayDeskAds.request("rewarded", "revive", doRevive);
    else doRevive();
  });

  /* Inputs */
  window.addEventListener("keydown", function (e) {
    keys[e.code] = true;
    if (e.code === "Space") {
      e.preventDefault();
      if (state === "start") startGame();
      else playerFire();
    } else if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
      playerDash();
    }
  });
  window.addEventListener("keyup", function (e) { keys[e.code] = false; });

  canvas.addEventListener("pointermove", function (e) {
    var r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left - offX) / scale;
    mouse.y = (e.clientY - r.top - offY) / scale;
  });
  canvas.addEventListener("pointerdown", function (e) {
    if (state !== "playing") return;
    if (e.button === 2) { playerDash(); return; }
    var r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left - offX) / scale;
    mouse.y = (e.clientY - r.top - offY) / scale;
    if (player) player.angle = Math.atan2(mouse.y - player.y, mouse.x - player.x);
    playerFire();
  });
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  /* Touch stick */
  var stickId = null;
  stickZone.addEventListener("pointerdown", function (e) {
    stickId = e.pointerId;
    stickZone.setPointerCapture(e.pointerId);
  });
  stickZone.addEventListener("pointermove", function (e) {
    if (e.pointerId !== stickId) return;
    var r = stickZone.getBoundingClientRect();
    var dx = e.clientX - (r.left + r.width / 2);
    var dy = e.clientY - (r.top + r.height / 2);
    var d = Math.hypot(dx, dy);
    var maxD = 32;
    if (d > maxD) { dx = (dx / d) * maxD; dy = (dy / d) * maxD; }
    stickKnob.style.transform = "translate(" + dx + "px, " + dy + "px)";
    stickVec.x = dx / maxD;
    stickVec.y = dy / maxD;
    if (d > 6 && player) player.angle = Math.atan2(dy, dx);
  });
  function releaseStick() {
    stickId = null;
    stickVec.x = 0;
    stickVec.y = 0;
    stickKnob.style.transform = "translate(0px, 0px)";
  }
  stickZone.addEventListener("pointerup", releaseStick);
  stickZone.addEventListener("pointercancel", releaseStick);
  fireTouchBtn.addEventListener("pointerdown", function (e) { e.preventDefault(); playerFire(); });
  dashTouchBtn.addEventListener("pointerdown", function (e) { e.preventDefault(); playerDash(); });

  function update(dt) {
    if (shake > 0) shake = Math.max(0, shake - dt * 30);
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);

    for (var p = particles.length - 1; p >= 0; p--) {
      var pt = particles[p];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(p, 1);
    }

    if (state !== "playing" || !player) return;

    if (player.cooldown > 0) player.cooldown -= dt;
    if (player.invuln > 0) player.invuln -= dt;
    if (player.dashCd > 0) player.dashCd -= dt;

    if (player.dashTime > 0) {
      player.dashTime -= dt;
      player.x += player.dashVx * dt;
      player.y += player.dashVy * dt;
    } else {
      var mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stickVec.x;
      var my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + stickVec.y;
      var ml = Math.hypot(mx, my);
      if (ml > 1) { mx /= ml; my /= ml; }
      player.x += mx * 195 * dt;
      player.y += my * 195 * dt;
    }
    circleRectResolve(player, player.r);

    if (stickId === null) {
      player.angle = Math.atan2(mouse.y - player.y, mouse.x - player.x);
    }

    /* Enemies */
    for (var i = 0; i < enemies.length; i++) {
      var en = enemies[i];
      var angToP = Math.atan2(player.y - en.y, player.x - en.x);
      en.angle = angToP;

      if (en.speed > 0) {
        en.moveTimer -= dt;
        if (en.moveTimer <= 0) {
          en.moveTimer = 1.2 + Math.random() * 1.4;
          en.moveAngle = angToP + (Math.random() - 0.5) * 1.8;
        }
        en.x += Math.cos(en.moveAngle) * en.speed * dt;
        en.y += Math.sin(en.moveAngle) * en.speed * dt;
        circleRectResolve(en, en.r);
      }

      en.fireCd -= dt;
      if (en.fireCd <= 0) {
        if (en.kind === "boss") {
          fireBullet("enemy", en.x, en.y, angToP - 0.14, 340, 2, "#fb7185");
          fireBullet("enemy", en.x, en.y, angToP + 0.14, 340, 2, "#fb7185");
          en.fireCd = 1.5;
        } else if (en.kind === "sniper") {
          fireBullet("enemy", en.x, en.y, angToP, 430, 2, "#f0abfc");
          en.fireCd = 2.0;
        } else if (en.kind === "turret") {
          fireBullet("enemy", en.x, en.y, angToP, 330, 1, "#fb923c");
          en.fireCd = 1.45;
        } else {
          fireBullet("enemy", en.x, en.y, angToP, 310, 1, "#fde047");
          en.fireCd = 1.85;
        }
      }
    }

    /* Bullets with wall ricochets */
    for (var b = bullets.length - 1; b >= 0; b--) {
      var bl = bullets[b];
      bl.trail.push({ x: bl.x, y: bl.y });
      if (bl.trail.length > 10) bl.trail.shift();

      var nx = bl.x + bl.vx * dt;
      var ny = bl.y + bl.vy * dt;
      var bounced = false;

      if (nx < 14 || nx > AW - 14) { bl.vx = -bl.vx; bounced = true; nx = Math.max(14, Math.min(AW - 14, nx)); }
      if (ny < 14 || ny > AH - 14) { bl.vy = -bl.vy; bounced = true; ny = Math.max(14, Math.min(AH - 14, ny)); }

      if (!bounced) {
        var hitW = pointInWall(nx, ny, bl.r);
        if (hitW) {
          var prevXIn = bl.x >= hitW.x - bl.r && bl.x <= hitW.x + hitW.w + bl.r;
          if (prevXIn) bl.vy = -bl.vy;
          else bl.vx = -bl.vx;
          bounced = true;
          nx = bl.x + bl.vx * dt;
          ny = bl.y + bl.vy * dt;
        }
      }

      if (bounced) {
        bl.bounces += 1;
        spawnParticles(bl.x, bl.y, bl.col, 6, 130);
        tone(760, 0.06, "triangle", 0.07, 520);
        if (bl.bounces > bl.maxBounces) {
          bullets.splice(b, 1);
          continue;
        }
      }

      bl.x = nx;
      bl.y = ny;

      /* Hit enemies */
      if (bl.owner === "player") {
        var hitAny = false;
        for (var e = enemies.length - 1; e >= 0; e--) {
          var en2 = enemies[e];
          if (Math.hypot(bl.x - en2.x, bl.y - en2.y) < en2.r + bl.r) {
            en2.hp -= 1;
            hitAny = true;
            spawnParticles(bl.x, bl.y, en2.col, 10, 180);
            if (en2.hp <= 0) {
              var bonus = bl.bounces > 0 ? 150 : 100;
              score += (en2.kind === "boss" ? 500 : bonus);
              shake = Math.max(shake, en2.kind === "boss" ? 12 : 7);
              spawnParticles(en2.x, en2.y, en2.col, 24, 240);
              tone(160, 0.28, "sawtooth", 0.14, 45);
              enemies.splice(e, 1);
              updateHud();
            } else {
              tone(300, 0.09, "square", 0.09, 200);
            }
            break;
          }
        }
        if (hitAny) {
          bullets.splice(b, 1);
          continue;
        }
      } else if (player.invuln <= 0) {
        if (Math.hypot(bl.x - player.x, bl.y - player.y) < player.r + bl.r) {
          bullets.splice(b, 1);
          player.hp -= 1;
          player.invuln = 1.4;
          shake = 12;
          spawnParticles(player.x, player.y, "#fb7185", 20, 210);
          tone(140, 0.3, "sawtooth", 0.15, 42);
          updateHud();
          if (player.hp <= 0) {
            gameOver();
            return;
          }
        }
      }
    }

    if (enemies.length === 0) {
      score += 200;
      if (player.hp < 3 && wave % 2 === 0) player.hp += 1;
      loadWave(wave + 1);
    }
  }

  function drawTank(x, y, r, angle, bodyCol, turretCol, hp, maxHp) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    /* Chassis */
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = bodyCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-r, -r * 0.85, r * 2, r * 1.7, 6);
    ctx.fill();
    ctx.stroke();
    /* Barrel */
    ctx.fillStyle = turretCol;
    ctx.fillRect(0, -4.5, r + 10, 9);
    /* Core */
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (maxHp > 1) {
      var bw = r * 2;
      ctx.fillStyle = "rgba(15,23,42,0.85)";
      ctx.fillRect(x - r, y - r - 12, bw, 5);
      ctx.fillStyle = bodyCol;
      ctx.fillRect(x - r, y - r - 12, bw * (hp / maxHp), 5);
    }
  }

  function render(now) {
    ctx.fillStyle = "#060a14";
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    var sx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    var sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    ctx.translate(offX + sx, offY + sy);
    ctx.scale(scale, scale);

    /* Arena floor */
    ctx.fillStyle = "#0b1326";
    ctx.fillRect(0, 0, AW, AH);

    /* Subtle grid */
    ctx.strokeStyle = "rgba(56, 189, 248, 0.07)";
    ctx.lineWidth = 1;
    for (var gx = 40; gx < AW; gx += 40) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, AH); ctx.stroke();
    }
    for (var gy = 40; gy < AH; gy += 40) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(AW, gy); ctx.stroke();
    }

    /* Arena border */
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, AW - 20, AH - 20);

    /* Walls */
    for (var w = 0; w < walls.length; w++) {
      var wl = walls[w];
      ctx.fillStyle = "#162442";
      ctx.strokeStyle = "#60a5fa";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(wl.x, wl.y, wl.w, wl.h, 6);
      ctx.fill();
      ctx.stroke();
    }

    /* Aim laser preview for player */
    if (player && state === "playing") {
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.lineTo(player.x + Math.cos(player.angle) * 200, player.y + Math.sin(player.angle) * 200);
      ctx.stroke();
      ctx.restore();
    }

    /* Bullets */
    for (var b = 0; b < bullets.length; b++) {
      var bl = bullets[b];
      for (var t = 1; t < bl.trail.length; t++) {
        ctx.strokeStyle = bl.col;
        ctx.globalAlpha = (t / bl.trail.length) * 0.55;
        ctx.lineWidth = (t / bl.trail.length) * 7;
        ctx.beginPath();
        ctx.moveTo(bl.trail[t - 1].x, bl.trail[t - 1].y);
        ctx.lineTo(bl.trail[t].x, bl.trail[t].y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(bl.x, bl.y, bl.r, 0, Math.PI * 2);
      ctx.fill();
    }

    /* Enemies */
    for (var e = 0; e < enemies.length; e++) {
      var en = enemies[e];
      drawTank(en.x, en.y, en.r, en.angle, en.col, en.col, en.hp, en.maxHp);
    }

    /* Player */
    if (player && (player.invuln <= 0 || Math.floor(now / 70) % 2 === 0)) {
      drawTank(player.x, player.y, player.r, player.angle, "#22d3ee", "#7ee8fa", 1, 1);
    }

    /* Particles */
    for (var p = 0; p < particles.length; p++) {
      var pt = particles[p];
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = pt.col;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (bannerTimer > 0 && !THUMB_MODE) {
      ctx.fillStyle = "rgba(255, 255, 255, " + Math.min(1, bannerTimer) + ")";
      ctx.font = "900 34px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(bannerText, AW * 0.5, 72);
    }

    ctx.restore();
  }

  function setupThumb() {
    player = { x: 180, y: 310, r: 18, angle: -0.35, hp: 3, cooldown: 0, invuln: 0, dashTime: 0, dashCd: 0 };
    score = 2450;
    bestScore = Math.max(bestScore, 6800);
    wave = 4;
    walls = ARENAS[2].slice();
    state = "playing";
    startOverlay.classList.add("hidden");
    overOverlay.classList.add("hidden");
    enemies = [
      { x: 740, y: 150, r: 26, angle: 2.7, hp: 4, maxHp: 6, kind: "boss", col: "#f43f5e" },
      { x: 710, y: 390, r: 18, angle: 3.1, hp: 1, maxHp: 1, kind: "sniper", col: "#e879f9" },
      { x: 540, y: 280, r: 18, angle: 2.9, hp: 1, maxHp: 1, kind: "scout", col: "#facc15" }
    ];
    bullets = [
      { owner: "player", x: 465, y: 185, col: "#38bdf8", r: 6, trail: [{ x: 205, y: 298 }, { x: 350, y: 150 }, { x: 465, y: 185 }] },
      { owner: "enemy", x: 580, y: 370, col: "#f0abfc", r: 5, trail: [{ x: 690, y: 390 }, { x: 580, y: 370 }] }
    ];
    spawnParticles(350, 150, "#38bdf8", 16, 80);
    spawnParticles(740, 150, "#f43f5e", 14, 90);
    updateHud();
    render(performance.now());
  }

  var last = performance.now();
  function loop(now) {
    var dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (!THUMB_MODE) update(dt);
    render(now);
    requestAnimationFrame(loop);
  }

  if (THUMB_MODE) {
    resize();
    setupThumb();
    window.addEventListener("load", function () { resize(); render(performance.now()); });
  } else {
    player = { x: 105, y: AH * 0.5, r: 18, angle: 0, hp: 3, cooldown: 0, invuln: 0, dashTime: 0, dashCd: 0 };
    walls = ARENAS[0].slice();
    requestAnimationFrame(loop);
  }
})();
