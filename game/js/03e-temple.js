/* MODULE 3e: SHRI JAGANNATH MANDIR — the temple on the north outskirts.

   The user's temple model (assets/world/temple.glb, a Kalinga-style
   complex: the tall deul, the white pyramid halls, side shrines and a
   walled courtyard) stands at the end of the seafront road, its lion gate
   facing the city.

   The model is a closed shell, so two openings are cut into it: a passage
   through the gate, and a doorway into the main hall (jagamohana). Inside
   the hall is a sanctum built here: polished marble, a red runner, carved
   sandstone walls and pillars, a lotus ceiling with brass bells, garlands
   of marigold, brass lamp towers and rows of diyas, incense smoke, and on
   the jewelled throne (Ratna Simhasana) under a gold arch the three
   deities as they are worshipped at Puri: Balabhadra (white), Subhadra
   (yellow) and Jagannath (dark), with their great round eyes.

   The sanctum is lit by its lamps (glowing materials, no extra lights, so
   it costs nothing on a phone), and the camera stays inside with you.
   Footing: the model's own surface, drawn into a 0.6 m grid; anything more
   than a step high is a wall. */
LVS.Temple = (function () {
  var scene = null, st = null;
  var TS = 45, AX = -0.115, TX = -48 + 0.115 * 45, TY = 0.02 + 0.78 * 45, TZ = -262 - 0.86 * 45;
  var FLOOR = -0.78;
  function wx(x) { return TX + x * TS; } function wz(z) { return TZ + z * TS; }
  // the openings and the sanctum, in model units
  var CUTS = [
    { x0: AX - 0.06, x1: AX + 0.06, y0: -0.9, y1: FLOOR + 0.105, z0: 0.50, z1: 0.93 },    // through the gate
    { x0: AX - 0.045, x1: AX + 0.045, y0: -0.9, y1: FLOOR + 0.09, z0: 0.38, z1: 0.55 },   // the hall door
    { x0: AX - 0.125, x1: AX + 0.125, y0: -0.9, y1: FLOOR + 0.205, z0: 0.02, z1: 0.42 }    // the hall inside
  ];
  // the same in world metres
  var ROOM = { x0: wx(AX - 0.125), x1: wx(AX + 0.125), z0: wz(0.025), z1: wz(0.415), h: 0.2 * TS };
  var DOOR = { x0: wx(AX - 0.045), x1: wx(AX + 0.045), z0: wz(0.41), z1: wz(0.54) };
  var GATE = { x0: wx(AX - 0.06), x1: wx(AX + 0.06), z0: wz(0.52), z1: wz(0.835) };
  var CXW = wx(AX);
  // footing grid
  var G = null, GX0 = wx(-0.86), GZ0 = wz(-0.96), GC = 0.6, GNX = 0, GNZ = 0;
  var flames = [], smoke = [], glow = [], bells = [], built = false, inRoomWas = false;

  function inRect(r, x, z, m) { m = m || 0; return x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m; }

  /* ---------------- footing ---------------- */
  function rasterFoot(geo) {
    var P = geo.attributes.position.array, I = geo.index.array;
    GNX = Math.ceil(1.72 * TS / GC); GNZ = Math.ceil(1.92 * TS / GC);
    var Hh = new Float32Array(GNX * GNZ).fill(-9);
    for (var t = 0; t < I.length; t += 3) {
      var a = I[t], b = I[t + 1], c = I[t + 2];
      var ax = wx(P[a * 3]), ay = P[a * 3 + 1], az = wz(P[a * 3 + 2]), bx = wx(P[b * 3]), by = P[b * 3 + 1], bz = wz(P[b * 3 + 2]), cx = wx(P[c * 3]), cy = P[c * 3 + 1], cz = wz(P[c * 3 + 2]);
      var d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      var i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - GX0) / GC)), i1 = Math.min(GNX - 1, Math.floor((Math.max(ax, bx, cx) - GX0) / GC) + 1);
      var j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - GZ0) / GC)), j1 = Math.min(GNZ - 1, Math.floor((Math.max(az, bz, cz) - GZ0) / GC) + 1);
      for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
        var x = GX0 + (i + 0.5) * GC, z = GZ0 + (j + 0.5) * GC;
        var l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        var y = l1 * ay + l2 * by + l3 * cy, k = j * GNX + i;
        if (y > Hh[k]) Hh[k] = y;
      }
    }
    // metres above the ground; NaN = a wall
    G = new Float32Array(GNX * GNZ);
    for (var k2 = 0; k2 < G.length; k2++) {
      var h = Hh[k2] < -1 ? 0 : (Hh[k2] - FLOOR) * TS;
      G[k2] = h > 0.75 ? NaN : Math.max(0, h);
    }
    // the passages and the sanctum are open floor
    for (var j2 = 0; j2 < GNZ; j2++) for (var i2 = 0; i2 < GNX; i2++) {
      var x2 = GX0 + (i2 + 0.5) * GC, z2 = GZ0 + (j2 + 0.5) * GC;
      if (inRect(ROOM, x2, z2, -0.35) || inRect(DOOR, x2, z2, -0.3) || inRect(GATE, x2, z2, -0.3) ||
          (Math.abs(x2 - CXW) < 1.6 && z2 > DOOR.z1 - 0.5 && z2 < GATE.z0 + 0.5) ||
          // the gate's threshold and steps, out to the forecourt: you walk straight in
          (x2 > GATE.x0 + 0.3 && x2 < GATE.x1 - 0.3 && z2 > GATE.z1 - 0.5 && z2 < GATE.z1 + 3)) G[j2 * GNX + i2] = 0.02;
    }
    // the throne: you can't climb onto it
    for (var j3 = 0; j3 < GNZ; j3++) for (var i3 = 0; i3 < GNX; i3++) {
      var x3 = GX0 + (i3 + 0.5) * GC, z3 = GZ0 + (j3 + 0.5) * GC;
      if (x3 > CXW - 4.6 && x3 < CXW + 4.6 && z3 < ROOM.z0 + 4.4 && z3 > ROOM.z0 - 1) G[j3 * GNX + i3] = NaN;
      // pillars
      PILLARS.forEach(function (p) { if (Math.hypot(x3 - p.x, z3 - p.z) < 0.6) G[j3 * GNX + i3] = NaN; });
    }
  }
  function cell(x, z) {
    if (!G) return undefined;
    var i = Math.floor((x - GX0) / GC), j = Math.floor((z - GZ0) / GC);
    if (i < 0 || j < 0 || i >= GNX || j >= GNZ) return undefined;
    return G[j * GNX + i];
  }
  function ground(x, z) { var c = cell(x, z); if (c === undefined) return null; return c !== c ? 0.02 : c; }
  function blocked(x, z) { var c = cell(x, z); return c !== undefined && c !== c; }
  function inside(x, z) { return x > GX0 && x < GX0 + GNX * GC && z > GZ0 && z < GZ0 + GNZ * GC; }
  function inSanctum(x, z) { return inRect(ROOM, x, z, 0); }
  function inPassage(x, z) { return inRect(DOOR, x, z, 0.2) || inRect(GATE, x, z, 0.2) || (Math.abs(x - CXW) < 2 && z > DOOR.z1 - 0.5 && z < GATE.z0 + 0.5); }

  /* ---------------- cutting the openings ---------------- */
  function cut(geo) {
    var P = geo.attributes.position.array, I = geo.index.array, keep = [];
    function inBox(x, y, z) { for (var b = 0; b < CUTS.length; b++) { var C = CUTS[b]; if (x > C.x0 && x < C.x1 && y > C.y0 && y < C.y1 && z > C.z0 && z < C.z1) return true; } return false; }
    for (var t = 0; t < I.length; t += 3) {
      var a = I[t], b = I[t + 1], c = I[t + 2], hit = false;
      [a, b, c].forEach(function (v) { if (inBox(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])) hit = true; });
      var mx = (P[a * 3] + P[b * 3] + P[c * 3]) / 3, my = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, mz = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3;
      if (inBox(mx, my, mz)) hit = true;
      if (!hit) keep.push(a, b, c);
    }
    geo.setIndex(keep);
  }

  /* ---------------- textures ---------------- */
  function tex(w, h, draw, rx, ry) {
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry || rx); }
    return t;
  }
  function noise(ctx, w, h, amt) {
    var img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) { var n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    ctx.putImageData(img, 0, 0);
  }
  function marble() {
    return tex(512, 512, function (ctx, w, h) {
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
        ctx.fillStyle = (i + j) % 2 ? "#e6d8bc" : "#4a2c1e"; ctx.fillRect(i * 128, j * 128, 128, 128);
      }
      ctx.globalAlpha = 0.25; ctx.strokeStyle = "#8a8070"; ctx.lineWidth = 1.2;
      for (var v = 0; v < 40; v++) { ctx.beginPath(); var x = Math.random() * w, y = Math.random() * h; ctx.moveTo(x, y); for (var s = 0; s < 6; s++) { x += (Math.random() - 0.3) * 40; y += (Math.random() - 0.5) * 30; ctx.lineTo(x, y); } ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.strokeStyle = "rgba(160,120,60,0.8)"; ctx.lineWidth = 3;
      for (var g = 0; g <= 4; g++) { ctx.beginPath(); ctx.moveTo(g * 128, 0); ctx.lineTo(g * 128, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, g * 128); ctx.lineTo(w, g * 128); ctx.stroke(); }
      noise(ctx, w, h, 10);
    }, 6, 10);
  }
  function runner() {
    return tex(128, 512, function (ctx, w, h) {
      ctx.fillStyle = "#9c1420"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#e0a82c"; ctx.fillRect(0, 0, 10, h); ctx.fillRect(w - 10, 0, 10, h);
      ctx.fillStyle = "#6a0c14"; ctx.fillRect(14, 0, 4, h); ctx.fillRect(w - 18, 0, 4, h);
      ctx.fillStyle = "#e0a82c";
      for (var y = 20; y < h; y += 64) { ctx.beginPath(); ctx.moveTo(w / 2, y); ctx.lineTo(w / 2 + 22, y + 22); ctx.lineTo(w / 2, y + 44); ctx.lineTo(w / 2 - 22, y + 22); ctx.closePath(); ctx.fill(); }
      noise(ctx, w, h, 14);
    }, 1, 4);
  }
  // carved sandstone: courses of stone, a frieze of lotus niches and floral bands
  function sandstone() {
    return tex(512, 512, function (ctx, w, h) {
      ctx.fillStyle = "#c08a5a"; ctx.fillRect(0, 0, w, h); noise(ctx, w, h, 28);
      ctx.strokeStyle = "rgba(90,50,25,0.45)"; ctx.lineWidth = 2;
      for (var y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); for (var x = (y / 32) % 2 ? 0 : 48; x < w; x += 96) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke(); } }
      // a band of niches with little figures
      ctx.fillStyle = "#a8724a"; ctx.fillRect(0, 160, w, 150);
      for (var n = 0; n < 4; n++) {
        var cx = 64 + n * 128;
        ctx.fillStyle = "#6e4426"; ctx.beginPath(); ctx.moveTo(cx - 40, 300); ctx.lineTo(cx - 40, 210); ctx.quadraticCurveTo(cx, 160, cx + 40, 210); ctx.lineTo(cx + 40, 300); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#c9935e"; ctx.beginPath(); ctx.arc(cx, 222, 11, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx - 14, 236); ctx.lineTo(cx + 14, 236); ctx.lineTo(cx + 18, 296); ctx.lineTo(cx - 18, 296); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "#c9935e"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx - 14, 244); ctx.lineTo(cx - 28, 262); ctx.moveTo(cx + 14, 244); ctx.lineTo(cx + 28, 228); ctx.stroke();
      }
      // floral bands
      [130, 330].forEach(function (by) {
        ctx.fillStyle = "#8e5a34"; ctx.fillRect(0, by, w, 22);
        ctx.fillStyle = "#d9a46c";
        for (var x = 8; x < w; x += 22) { ctx.beginPath(); for (var p = 0; p < 8; p++) { var a = p / 8 * Math.PI * 2; ctx.ellipse(x + Math.cos(a) * 4, by + 11 + Math.sin(a) * 4, 3, 1.6, a, 0, Math.PI * 2); } ctx.fill(); }
      });
      // a dado of elephants' heads (simplified) at the bottom
      ctx.fillStyle = "#7a4a2a"; ctx.fillRect(0, 440, w, 72);
      for (var e = 0; e < 8; e++) { var ex = 32 + e * 64; ctx.fillStyle = "#b07a4a"; ctx.beginPath(); ctx.arc(ex, 470, 18, Math.PI, 0); ctx.lineTo(ex + 6, 505); ctx.lineTo(ex - 6, 505); ctx.closePath(); ctx.fill(); }
    }, 2, 1);
  }
  function lotusCeiling() {
    return tex(512, 512, function (ctx, w, h) {
      ctx.fillStyle = "#5a2a18"; ctx.fillRect(0, 0, w, h);
      var cx = w / 2, cy = h / 2;
      [[230, "#7a3a1e"], [200, "#a85a2a"], [170, "#c9862e"]].forEach(function (r) { ctx.fillStyle = r[1]; ctx.beginPath(); ctx.arc(cx, cy, r[0], 0, Math.PI * 2); ctx.fill(); });
      for (var ring = 0; ring < 3; ring++) {
        var n = 8 + ring * 8, R = 150 - ring * 40;
        for (var p = 0; p < n; p++) {
          var a = (p + ring * 0.5) / n * Math.PI * 2;
          ctx.save(); ctx.translate(cx + Math.cos(a) * R * 0.55, cy + Math.sin(a) * R * 0.55); ctx.rotate(a);
          ctx.fillStyle = ["#f4d27a", "#e8a24a", "#f8e2a8"][ring];
          ctx.beginPath(); ctx.ellipse(0, 0, R * 0.42, R * 0.12, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
      }
      ctx.fillStyle = "#ffd24a"; ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#e0b050"; ctx.lineWidth = 6; ctx.strokeRect(10, 10, w - 20, h - 20);
    });
  }
  function throneFront() {
    return tex(512, 128, function (ctx, w, h) {
      ctx.fillStyle = "#7a1018"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#e5b43c"; ctx.fillRect(0, 0, w, 10); ctx.fillRect(0, h - 10, w, 10);
      for (var x = 16; x < w; x += 48) {
        ctx.fillStyle = "#e5b43c"; ctx.beginPath(); ctx.arc(x + 8, h / 2, 16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ["#1a8a4a", "#2050b0", "#b01830"][(x / 48 | 0) % 3]; ctx.beginPath(); ctx.arc(x + 8, h / 2, 8, 0, Math.PI * 2); ctx.fill();
      }
    }, 2, 1);
  }
  function backdrop() {
    return tex(512, 512, function (ctx, w, h) {
      var g = ctx.createRadialGradient(w / 2, h * 0.55, 40, w / 2, h * 0.55, w * 0.7);
      g.addColorStop(0, "#c8381c"); g.addColorStop(1, "#5a0a10"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(240,190,80,0.55)"; ctx.lineWidth = 2;
      for (var i = 0; i < 24; i++) { var a = i / 24 * Math.PI; ctx.beginPath(); ctx.moveTo(w / 2, h * 0.62); ctx.lineTo(w / 2 + Math.cos(a) * w, h * 0.62 - Math.sin(a) * w); ctx.stroke(); }
      ctx.fillStyle = "#e5b43c";
      for (var y = 30; y < h; y += 60) for (var x = 30; x < w; x += 60) { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); }
    });
  }
  function dress(c1, c2, c3) {
    return tex(256, 256, function (ctx, w, h) {
      ctx.fillStyle = c1; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = c2; for (var y = 0; y < h; y += 42) ctx.fillRect(0, y, w, 12);
      ctx.fillStyle = c3; for (var y2 = 21; y2 < h; y2 += 42) for (var x = 6; x < w; x += 18) { ctx.beginPath(); ctx.arc(x, y2, 4, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "#f0c040"; ctx.fillRect(0, h - 16, w, 16);
    });
  }
  /* the faces, painted the way they are painted at Puri: the great round
     eyes (chakanayana), the wide red smile, the tilak */
  function face(kind) {
    return tex(512, 384, function (ctx, w, h) {
      var bg = kind === "jagannath" ? "#151313" : kind === "balabhadra" ? "#f4efe4" : "#f0bf2a";
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
      var small = kind === "subhadra";
      var eyeY = h * 0.47, ex = w * (small ? 0.27 : 0.25), R = small ? 62 : 76;
      [-1, 1].forEach(function (s) {
        var x = w / 2 + s * (w / 2 - ex);
        // the red rim, the white, the black pupil
        if (kind === "balabhadra") {
          ctx.fillStyle = "#c01818"; ctx.beginPath(); ctx.ellipse(x, eyeY, R + 10, R * 0.72 + 10, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.ellipse(x, eyeY, R, R * 0.72, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = "#111"; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(x, eyeY, R, R * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.fillStyle = "#d01c1c"; ctx.beginPath(); ctx.arc(x, eyeY, R + 12, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(x, eyeY, R, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = kind === "jagannath" ? "#f2f2f2" : "#111"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, eyeY, R + 12, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = "#0a0a0a"; ctx.beginPath(); ctx.arc(x, eyeY, R * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.beginPath(); ctx.arc(x - R * 0.14, eyeY - R * 0.16, R * 0.09, 0, Math.PI * 2); ctx.fill();
        // brows
        ctx.strokeStyle = kind === "jagannath" ? "#ffffff" : "#1a1010"; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(x, eyeY + 18, R + 34, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();
      });
      // the tilak: a white U and a red flame on the forehead (Jagannath), sandal and red for the others
      var tx = w / 2;
      ctx.fillStyle = kind === "jagannath" ? "#ffffff" : "#d8a040";
      ctx.beginPath(); ctx.moveTo(tx - 18, 24); ctx.lineTo(tx - 10, 120); ctx.quadraticCurveTo(tx, 136, tx + 10, 120); ctx.lineTo(tx + 18, 24); ctx.lineTo(tx + 9, 24); ctx.lineTo(tx + 4, 106); ctx.lineTo(tx - 4, 106); ctx.lineTo(tx - 9, 24); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#e01818"; ctx.beginPath(); ctx.moveTo(tx, 34); ctx.quadraticCurveTo(tx + 8, 70, tx, 100); ctx.quadraticCurveTo(tx - 8, 70, tx, 34); ctx.fill();
      // nose and the wide red smile
      ctx.fillStyle = kind === "jagannath" ? "#2a2626" : "rgba(0,0,0,0.12)";
      ctx.beginPath(); ctx.ellipse(tx, h * 0.66, 12, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#d01818";
      ctx.beginPath(); ctx.moveTo(w * 0.28, h * 0.76); ctx.quadraticCurveTo(tx, h * 0.98, w * 0.72, h * 0.76); ctx.quadraticCurveTo(tx, h * 0.87, w * 0.28, h * 0.76); ctx.fill();
      ctx.strokeStyle = kind === "jagannath" ? "#f0f0f0" : "#2a1010"; ctx.lineWidth = 3; ctx.stroke();
    });
  }
  function glowTex() {
    return tex(64, 64, function (ctx, w, h) {
      var g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,230,160,1)"); g.addColorStop(0.3, "rgba(255,170,60,0.55)"); g.addColorStop(1, "rgba(255,120,20,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
  }
  function smokeTex() {
    return tex(64, 64, function (ctx, w, h) {
      var g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(230,230,235,0.5)"); g.addColorStop(1, "rgba(230,230,235,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
  }

  /* ---------------- the sanctum ---------------- */
  var PILLARS = [];
  (function () {
    var L = ROOM.z1 - ROOM.z0;
    [0.3, 0.52, 0.74].forEach(function (f) { [-1, 1].forEach(function (s) { PILLARS.push({ x: (ROOM.x0 + ROOM.x1) / 2 + s * 3.7, z: ROOM.z0 + L * f }); }); });
  })();
  // a material lit by the lamps: its own colours glow a little, the sky's light barely reaches in
  function lit(opts, glowAmt) {
    var m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.6, metalness: 0, envMapIntensity: 0.18 }, opts));
    if (m.map) { m.emissiveMap = m.map; m.emissive = new THREE.Color(1, 0.78, 0.55); m.emissiveIntensity = (glowAmt === undefined ? 0.42 : glowAmt) * 0.8; }
    else if (glowAmt) { m.emissive = m.color.clone(); m.emissiveIntensity = glowAmt; }
    return m;
  }
  function box(g, w, h, d, mat, x, y, z) { var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; }

  function buildSanctum() {
    var g = new THREE.Group(); g.name = "sanctum";
    var W = ROOM.x1 - ROOM.x0, D = ROOM.z1 - ROOM.z0, Hh = ROOM.h, cx = (ROOM.x0 + ROOM.x1) / 2, cz = (ROOM.z0 + ROOM.z1) / 2;
    var stoneT = sandstone(), stone = lit({ map: stoneT, roughness: 0.85 }, 0.38);
    // floor and runner
    var fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), lit({ map: marble(), roughness: 0.18, metalness: 0.05, envMapIntensity: 0.35 }, 0.3));
    fl.rotation.x = -Math.PI / 2; fl.position.set(cx, 0.03, cz); fl.receiveShadow = true; g.add(fl);
    var rn = new THREE.Mesh(new THREE.PlaneGeometry(2.0, D - 4.6), lit({ map: runner(), roughness: 0.95 }, 0.4));
    rn.rotation.x = -Math.PI / 2; rn.position.set(cx, 0.045, cz + 2.3); g.add(rn);
    // walls (facing in) and the front wall round the door
    var sideGeo = new THREE.PlaneGeometry(D, Hh);
    var wl = new THREE.Mesh(sideGeo, stone); wl.rotation.y = Math.PI / 2; wl.position.set(ROOM.x0, Hh / 2, cz); g.add(wl);
    var wr = new THREE.Mesh(sideGeo, stone); wr.rotation.y = -Math.PI / 2; wr.position.set(ROOM.x1, Hh / 2, cz); g.add(wr);
    var wb = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), lit({ map: backdrop(), roughness: 0.7 }, 0.55)); wb.position.set(cx, Hh / 2, ROOM.z0); g.add(wb);
    var dw = DOOR.x1 - DOOR.x0, dh = 4.0, sw = (W - dw) / 2;
    [[ROOM.x0 + sw / 2, sw], [ROOM.x1 - sw / 2, sw]].forEach(function (p) { var m = new THREE.Mesh(new THREE.PlaneGeometry(p[1], Hh), stone); m.rotation.y = Math.PI; m.position.set(p[0], Hh / 2, ROOM.z1); g.add(m); });
    var lint = new THREE.Mesh(new THREE.PlaneGeometry(dw, Hh - dh), stone); lint.rotation.y = Math.PI; lint.position.set(cx, dh + (Hh - dh) / 2, ROOM.z1); g.add(lint);
    // the ceiling: a lotus, with a dark coffered border
    var cl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), lit({ map: lotusCeiling(), roughness: 0.8 }, 0.5)); cl.rotation.x = Math.PI / 2; cl.position.set(cx, Hh, cz); g.add(cl);
    // the door passage (and the gate's) lined with carved stone, a dark wood door frame with brass studs
    var lining = lit({ map: stoneT.clone(), roughness: 0.85 }, 0.3); lining.map.needsUpdate = true; lining.map.repeat.set(1, 1);
    function passage(r, h, frameAt) {
      var L = r.z1 - r.z0, mz = (r.z0 + r.z1) / 2, wdt = r.x1 - r.x0;
      var a = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.6, h), lining); a.rotation.y = Math.PI / 2; a.position.set(r.x0, h / 2, mz); g.add(a);
      var b = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.6, h), lining); b.rotation.y = -Math.PI / 2; b.position.set(r.x1, h / 2, mz); g.add(b);
      var c = new THREE.Mesh(new THREE.PlaneGeometry(wdt, L + 0.6), lining); c.rotation.x = Math.PI / 2; c.position.set((r.x0 + r.x1) / 2, h, mz); g.add(c);
      var f = new THREE.Mesh(new THREE.PlaneGeometry(wdt, L + 0.6), lit({ color: 0x9a8a78, roughness: 0.9 }, 0.15)); f.rotation.x = -Math.PI / 2; f.position.set((r.x0 + r.x1) / 2, 0.025, mz); g.add(f);
      // the carved frames at each end, standing proud of the cut
      var wood = lit({ color: 0x4a2a14, roughness: 0.55 }, 0.12), brass = lit({ color: 0xd8a83a, roughness: 0.3, metalness: 0.9 }, 0.2);
      frameAt.forEach(function (zz) {
        box(g, 0.7, h + 0.7, 1.1, wood, r.x0 - 0.2, (h + 0.7) / 2, zz);
        box(g, 0.7, h + 0.7, 1.1, wood, r.x1 + 0.2, (h + 0.7) / 2, zz);
        box(g, wdt + 1.8, 0.9, 1.1, wood, (r.x0 + r.x1) / 2, h + 0.45, zz);
        for (var k = 0; k < 6; k++) { box(g, 0.12, 0.12, 0.08, brass, r.x0 - 0.2, 0.6 + k * h / 6, zz + 0.56); box(g, 0.12, 0.12, 0.08, brass, r.x1 + 0.2, 0.6 + k * h / 6, zz + 0.56); }
        // a mango-leaf toran over the door
        for (var q = 0; q < 9; q++) { var lf = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 4), lit({ color: 0x2f7a2a, roughness: 0.7 }, 0.25)); lf.rotation.x = Math.PI; lf.position.set(r.x0 + (q + 0.5) / 9 * wdt, h - 0.25, zz + 0.6); g.add(lf); }
      });
    }
    passage(DOOR, dh, [DOOR.z1]);
    passage(GATE, 4.7, [GATE.z0, GATE.z1]);
    // the gate's great doors stand open against the passage walls
    var doorMat = lit({ color: 0x5a3216, roughness: 0.6 }, 0.12);
    [-1, 1].forEach(function (s) { box(g, 0.18, 4.4, 2.6, doorMat, (s < 0 ? GATE.x0 + 0.12 : GATE.x1 - 0.12), 2.2, GATE.z1 - 1.4); });

    // pillars: an octagonal shaft on a square base, with a bracket capital
    var pil = lit({ map: stoneT, roughness: 0.8 }, 0.4), cap = lit({ color: 0x9a6038, roughness: 0.8 }, 0.25);
    PILLARS.forEach(function (p) {
      var s = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, Hh - 1.6, 8), pil); s.position.set(p.x, (Hh - 1.6) / 2 + 0.8, p.z); g.add(s);
      box(g, 1.0, 0.8, 1.0, cap, p.x, 0.4, p.z);
      box(g, 1.2, 0.5, 1.2, cap, p.x, Hh - 0.55, p.z);
      box(g, 0.8, 0.3, 0.8, cap, p.x, Hh - 0.95, p.z);
      [2.2, 4.6].forEach(function (yy) { var r = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.16, 8), cap); r.position.set(p.x, yy, p.z); g.add(r); });
    });

    // the Ratna Simhasana: three tiers, red and gold
    var tf = lit({ map: throneFront(), roughness: 0.5 }, 0.5), gold = lit({ color: 0xe0aa32, roughness: 0.28, metalness: 0.95, envMapIntensity: 0.5 }, 0.35);
    var top = ROOM.z0 + 0.2;
    [[9.0, 0.45, 4.0], [8.2, 0.45, 3.4], [7.4, 0.5, 2.8]].forEach(function (t, k) {
      var y0 = [0, 0.45, 0.9][k];
      var m = new THREE.Mesh(new THREE.BoxGeometry(t[0], t[1], t[2]), [gold, gold, gold, gold, tf, gold]);
      m.position.set(cx, y0 + t[1] / 2, top + t[2] / 2); g.add(m);
    });
    var seatY = 1.4;
    // the gold arch (torana) over the three
    var arch = new THREE.Mesh(new THREE.TorusGeometry(3.9, 0.22, 8, 40, Math.PI), gold); arch.position.set(cx, seatY + 0.4, top + 0.25); g.add(arch);
    var arch2 = new THREE.Mesh(new THREE.TorusGeometry(4.25, 0.1, 6, 40, Math.PI), gold); arch2.position.set(cx, seatY + 0.4, top + 0.2); g.add(arch2);
    [-1, 1].forEach(function (s) { var post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.6, 8), gold); post.position.set(cx + s * 3.9, seatY + 0.1, top + 0.25); g.add(post); });
    for (var fk = 0; fk < 13; fk++) { var a = fk / 12 * Math.PI, fl2 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 6), gold); fl2.position.set(cx + Math.cos(a) * 4.25, seatY + 0.4 + Math.sin(a) * 4.25, top + 0.2); fl2.rotation.z = a - Math.PI / 2; g.add(fl2); }

    // the three deities, left to right as you face them
    deity(g, "balabhadra", cx - 2.55, seatY, top + 1.1, 1.08);
    deity(g, "subhadra", cx, seatY, top + 1.0, 0.78);
    deity(g, "jagannath", cx + 2.55, seatY, top + 1.1, 1.0);
    // Sudarshana: a red pillar with a wheel, beside Jagannath
    var sud = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.2, 8), lit({ color: 0xb01818, roughness: 0.6 }, 0.35)); sud.position.set(cx + 3.95, seatY + 1.1, top + 0.9); g.add(sud);
    var wheel = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 16), gold); wheel.position.set(cx + 3.95, seatY + 2.35, top + 0.9); g.add(wheel);

    // brass lamp towers (deepa stambha) at the corners of the throne, rows of diyas, offerings
    var brass = lit({ color: 0xc9902a, roughness: 0.32, metalness: 0.95, envMapIntensity: 0.5 }, 0.3);
    var gt = glowTex();
    [-1, 1].forEach(function (s) {
      var bx = cx + s * 4.9, bz = top + 4.2;
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 2.6, 10), brass); shaft.position.set(bx, 1.3, bz); g.add(shaft);
      var foot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.2, 14), brass); foot.position.set(bx, 0.1, bz); g.add(foot);
      [0.9, 1.5, 2.1, 2.6].forEach(function (yy, k) {
        var r = 0.42 - k * 0.08, tray = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.7, 0.06, 14), brass); tray.position.set(bx, yy, bz); g.add(tray);
        var n = 6 - k;
        for (var q = 0; q < n; q++) { var aa = q / n * Math.PI * 2; flame(g, gt, bx + Math.cos(aa) * r * 0.85, yy + 0.08, bz + Math.sin(aa) * r * 0.85, 0.6); }
      });
      flame(g, gt, bx, 2.72, bz, 1);
    });
    for (var d = 0; d < 11; d++) {
      var dx = cx - 3.4 + d * 0.68, dy = 0.92, dz = top + 3.75;
      var diya = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lit({ color: 0xb05a24, roughness: 0.8 }, 0.3));
      diya.position.set(dx, dy + 0.08, dz); g.add(diya);
      flame(g, gt, dx, dy + 0.1, dz, 0.55);
    }
    // a brass aarti plate with a conch and flowers, and an incense stand
    var plate = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.36, 0.04, 20), brass); plate.position.set(cx - 1.4, 1.38, top + 3.5); g.add(plate);
    var conch = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 10), lit({ color: 0xf4efe4, roughness: 0.4 }, 0.4)); conch.rotation.z = Math.PI / 2; conch.position.set(cx - 1.5, 1.45, top + 3.5); g.add(conch);
    var st2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.0, 8), brass); st2.position.set(cx + 1.6, 0.5, top + 4.8); g.add(st2);
    var st3 = smokeTex();
    for (var sm = 0; sm < 7; sm++) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: st3, transparent: true, depthWrite: false, opacity: 0.5 }));
      sp.scale.set(0.5, 0.5, 1); sp.position.set(cx + 1.6, 1.1, top + 4.8); g.add(sp);
      smoke.push({ s: sp, t: sm / 7, x: cx + 1.6, z: top + 4.8 });
    }
    // marigold garlands looped between the pillars and over the throne; mango leaves
    var mari = lit({ color: 0xff8c10, roughness: 0.75 }, 0.45), mari2 = lit({ color: 0xffc020, roughness: 0.75 }, 0.45);
    var beadGeo = new THREE.SphereGeometry(0.075, 6, 4), beads = [];
    function garland(ax, ay, az, bx, by, bz, sag) {
      var n = Math.max(6, Math.round(Math.hypot(bx - ax, bz - az, by - ay) / 0.12));
      for (var i = 0; i <= n; i++) { var t = i / n; beads.push([ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t), az + (bz - az) * t]); }
    }
    for (var pp = 0; pp + 2 < PILLARS.length; pp++) { var p1 = PILLARS[pp], p2 = PILLARS[pp + 2]; garland(p1.x, 5.2, p1.z, p2.x, 5.2, p2.z, 0.9); }
    garland(PILLARS[0].x, 6.0, PILLARS[0].z, PILLARS[1].x, 6.0, PILLARS[1].z, 1.2);
    garland(cx - 3.9, seatY + 0.6, top + 0.35, cx + 3.9, seatY + 0.6, top + 0.35, -2.6);
    [["balabhadra", cx - 2.55, 1.08], ["subhadra", cx, 0.78], ["jagannath", cx + 2.55, 1.0]].forEach(function (q) {
      var s = q[2], y0 = seatY + 1.3 * s, half = 0.62 * s;
      garland(q[1] - half, y0 + 0.2, top + 1.1 + 0.55 * s, q[1] + half, y0 + 0.2, top + 1.1 + 0.55 * s, 0.75 * s);
      garland(q[1] - half * 0.8, y0 + 0.1, top + 1.1 + 0.58 * s, q[1] + half * 0.8, y0 + 0.1, top + 1.1 + 0.58 * s, 1.05 * s);
    });
    var im1 = new THREE.InstancedMesh(beadGeo, mari, beads.length), im2 = new THREE.InstancedMesh(beadGeo, mari2, beads.length), mm = new THREE.Matrix4(), c1 = 0, c2 = 0;
    beads.forEach(function (b, i) { mm.makeTranslation(b[0], b[1], b[2]); if (i % 3) im1.setMatrixAt(c1++, mm); else im2.setMatrixAt(c2++, mm); });
    im1.count = c1; im2.count = c2; g.add(im1); g.add(im2);
    // brass bells hanging from the ceiling
    var bellGeo = new THREE.LatheGeometry([new THREE.Vector2(0.02, 0.4), new THREE.Vector2(0.12, 0.36), new THREE.Vector2(0.16, 0.2), new THREE.Vector2(0.2, 0.05), new THREE.Vector2(0.26, 0)], 16);
    [[cx - 1.3, ROOM.z1 - 2.2], [cx + 1.3, ROOM.z1 - 2.2], [cx, cz]].forEach(function (b) {
      var gb = new THREE.Group(); gb.position.set(b[0], Hh, b[1]);
      var chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.2, 4), brass); chain.position.y = -1.1; gb.add(chain);
      var bell = new THREE.Mesh(bellGeo, brass); bell.position.y = -2.6; gb.add(bell);
      g.add(gb); bells.push({ g: gb, ph: Math.random() * 6, amp: 0 });
    });
    // a warm haze of lamplight over the throne
    var haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.22, color: 0xffb060 }));
    haze.scale.set(12, 7, 1); haze.position.set(cx, 3.0, top + 2.5); g.add(haze);
    g.traverse(function (o) { if (o.isMesh) { o.receiveShadow = true; o.castShadow = false; } });
    scene.add(g);
  }
  function flame(g, gt, x, y, z, s) {
    var f = new THREE.Mesh(new THREE.ConeGeometry(0.035 * s + 0.02, 0.14 * s + 0.04, 6), new THREE.MeshBasicMaterial({ color: 0xffd070 }));
    f.position.set(x, y + 0.08 * s, z); g.add(f);
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
    sp.scale.set(0.42 * s + 0.15, 0.55 * s + 0.2, 1); sp.position.set(x, y + 0.12 * s, z); g.add(sp);
    flames.push({ f: f, s: sp, ph: Math.random() * 10, b: sp.scale.x, y: f.position.y });
  }
  /* a deity: the broad head with the painted face, arms reaching forward
     from it (none for Subhadra), the robed body, a gold crown with flowers */
  function deity(g, kind, x, y, z, s) {
    var faceCol = kind === "jagannath" ? 0x151313 : kind === "balabhadra" ? 0xf4efe4 : 0xf0bf2a;
    var skin = lit({ color: faceCol, roughness: 0.45 }, kind === "jagannath" ? 0.05 : 0.3);
    var fm = lit({ map: face(kind), roughness: 0.4 }, 0.55);
    var robe = lit({ map: kind === "jagannath" ? dress("#f2b81c", "#c0141c", "#1a7a3a") : kind === "balabhadra" ? dress("#2a5ab0", "#f2b81c", "#c0141c") : dress("#c0141c", "#f2b81c", "#ffffff"), roughness: 0.8 }, 0.45);
    var gold = lit({ color: 0xe8b23a, roughness: 0.25, metalness: 0.95, envMapIntensity: 0.6 }, 0.4);
    var d = new THREE.Group(); d.position.set(x, y, z); d.scale.setScalar(s);
    // the robed body, wider at the base
    var body = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 1.25, 4, 1), robe); body.rotation.y = Math.PI / 4; body.scale.set(1.0, 1, 0.62); body.position.y = 0.62; d.add(body);
    // the head: front face painted, the rest in the face colour
    var head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.12, 0.9), [skin, skin, skin, skin, fm, skin]); head.position.y = 1.25 + 0.56; d.add(head);
    var crownTop = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.75, 0.16, 20, 1, false, 0, Math.PI * 2), skin); crownTop.scale.z = 0.6; crownTop.position.y = 2.42; d.add(crownTop);
    // the crown: gold bands, a tall gold crest and red flowers
    var band = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.18, 0.96), gold); band.position.y = 2.36; d.add(band);
    var crest = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 6), gold); crest.position.y = 2.95; crest.scale.z = 0.55; d.add(crest);
    var orb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lit({ color: 0xc8141c, roughness: 0.3 }, 0.6)); orb.position.set(0, 2.62, 0.3); d.add(orb);
    [-0.55, -0.27, 0.27, 0.55].forEach(function (ox) { var fl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), lit({ color: ox > 0 ? 0xffffff : 0xd8141c, roughness: 0.6 }, 0.5)); fl.position.set(ox, 2.52, 0.46); d.add(fl); });
    if (kind === "balabhadra") {         // Balabhadra's crown carries the serpent hood
      var hood = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lit({ color: 0x2a6a3a, roughness: 0.5 }, 0.3)); hood.scale.set(1.2, 1.3, 0.35); hood.position.set(0, 2.95, -0.2); d.add(hood);
    }
    // the arms reach forward from the sides of the face, with gold bangles
    if (kind !== "subhadra") {
      [-1, 1].forEach(function (sd) {
        var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.75, 10), skin); arm.rotation.x = Math.PI / 2; arm.position.set(sd * 0.86, 1.62, 0.55); d.add(arm);
        var bang = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 6, 14), gold); bang.position.set(sd * 0.86, 1.62, 0.8); d.add(bang);
        var palm = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), skin); palm.position.set(sd * 0.86, 1.62, 0.93); d.add(palm);
      });
    }
    // a gold collar and a broad gold belt
    var col = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 24, Math.PI), gold); col.rotation.x = Math.PI / 2 + 0.2; col.rotation.z = Math.PI; col.position.set(0, 1.25, 0.08); d.add(col);
    var belt = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.8), gold); belt.position.y = 0.55; d.add(belt);
    g.add(d);
  }

  /* ---------------- loading ---------------- */
  function load() {
    return LVS.ensureGLTFLoader().then(function () {
      return new Promise(function (res, rej) { new THREE.GLTFLoader().load("assets/world/temple.glb", res, null, rej); });
    }).then(function (gl) {
      var mesh = null; gl.scene.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
      if (!mesh) throw new Error("no mesh");
      cut(mesh.geometry);
      rasterFoot(mesh.geometry);
      var m = mesh.material; m.side = THREE.FrontSide; m.metalness = 0; m.roughness = 0.9;
      var root = gl.scene; root.scale.setScalar(TS); root.position.set(TX, TY, TZ);
      root.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(root);
      buildSanctum();
      built = true;
    });
  }
  /* 📦 streamed: the temple (1.9 MB) stands out on the north outskirts, so it isn't part of the
     start. It loads when you (or your car) come within 200 m (the start is ~300 m away), when someone sets off to pray, or
     after the first minute and a half anyway; whatever needs it waits for ready(). */
  var loading = false;
  function build(sc, state) { scene = sc; st = state; }
  function want() {
    if (loading || !scene) return;
    loading = true;
    load().catch(function (e) { loading = false; if (window.console) console.warn("Temple:", e && e.message ? e.message : e); });
  }

  /* ---------------- each frame ---------------- */
  var sanc = null;
  function update(dt) {
    if (!st) return;
    var p = st.player, px = p.inVehicle ? p.inVehicle.mesh.position.x : p.x, pz = p.inVehicle ? p.inVehicle.mesh.position.z : p.z;
    var dT = Math.hypot(px - CXW, pz - (ROOM.z0 + ROOM.z1) / 2);
    if (!built) { if (!loading && (dT < 200 || st.elapsed > 90)) want(); return; }
    // the hall inside is only drawn from near the temple (it's ~300 draw calls, and walled in)
    if (!sanc) sanc = st.scene.getObjectByName("sanctum");
    if (sanc) { var showS = dT < 90; if (sanc.visible !== showS) sanc.visible = showS; }
    if (dT > 60) return;
    var t = st.elapsed;
    flames.forEach(function (f) {
      var k = 0.85 + 0.15 * Math.sin(t * 13 + f.ph) + 0.08 * Math.sin(t * 29 + f.ph * 2);
      f.s.scale.set(f.b * k, f.b * 1.3 * k, 1); f.f.scale.y = k; f.f.position.y = f.y + (k - 1) * 0.02;
    });
    smoke.forEach(function (s) {
      s.t += dt * 0.18; if (s.t > 1) s.t -= 1;
      s.s.position.set(s.x + Math.sin(s.t * 9 + t) * 0.15 * s.t, 1.1 + s.t * 2.6, s.z + Math.cos(s.t * 7) * 0.1 * s.t);
      s.s.material.opacity = 0.45 * (1 - s.t); s.s.scale.setScalar(0.3 + s.t * 1.1);
    });
    var inRoom = !p.inVehicle && inSanctum(p.x, p.z);
    if (inRoom && !inRoomWas) { bells.forEach(function (b) { b.amp = 0.25; }); if (LVS.Audio.bell) LVS.Audio.bell(); }
    inRoomWas = inRoom;
    bells.forEach(function (b) { b.amp *= Math.pow(0.4, dt); b.g.rotation.z = Math.sin(t * 3 + b.ph) * (0.02 + b.amp); });
  }
  // the camera, inside the passages and the sanctum: kept within the walls
  function camera(cam, tx, ty, tz, ang) {
    if (!built) return false;
    var p = st.player;
    if (p.inVehicle || st.focus) return false;
    var inR = inSanctum(tx, tz), inP = inPassage(tx, tz);
    if (!inR && !inP) return false;
    var dist = 3.4, cxp = tx - Math.sin(ang) * dist, czp = tz - Math.cos(ang) * dist, cy = ty + 0.9;
    if (inR) {
      cxp = Math.max(ROOM.x0 + 0.5, Math.min(ROOM.x1 - 0.5, cxp)); czp = Math.max(ROOM.z0 + 5, Math.min(ROOM.z1 - 0.4, czp));
      cy = Math.min(ROOM.h - 1, cy + 0.6);
    } else {
      cxp = Math.max(Math.min(GATE.x0, DOOR.x0) + 0.4, Math.min(Math.max(GATE.x1, DOOR.x1) - 0.4, cxp));
      cxp = Math.max(CXW - 1.6, Math.min(CXW + 1.6, cxp)); cy = Math.min(3.4, cy);
    }
    cam.position.set(cxp, cy, czp);
    cam.lookAt(tx, ty, tz);
    return true;
  }
  // where people stand to pray (rows before the throne), facing the deities
  function prayerSpot(k) {
    var cx = (ROOM.x0 + ROOM.x1) / 2, row = Math.floor(k / 5) % 3, col = k % 5;
    return { x: cx - 2.4 + col * 1.2, z: ROOM.z0 + 6.4 + row * 1.5, face: Math.PI };
  }
  // the way in from the forecourt: through the gate, along the passage, into the hall
  function wayIn() { return [{ x: CXW, z: GATE.z1 + 2.5 }, { x: CXW, z: GATE.z1 - 0.5 }, { x: CXW, z: DOOR.z1 + 0.6 }, { x: CXW, z: ROOM.z1 - 1.2 }]; }

  return {
    build: build, want: want, update: update, camera: camera, ground: ground, blocked: blocked, inside: inside, inSanctum: inSanctum,
    prayerSpot: prayerSpot, wayIn: wayIn, gate: function () { return { x: CXW, z: GATE.z1 + 2 }; },
    rect: function () { return { x0: GX0, x1: GX0 + GNX * GC, z0: GZ0, z1: GZ0 + GNZ * GC }; },
    footprint: { x0: wx(-0.86), x1: wx(0.86), z0: wz(-0.96), z1: wz(0.96) }, ready: function () { return built; }
  };
})();
