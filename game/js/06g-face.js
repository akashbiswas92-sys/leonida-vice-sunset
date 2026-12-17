/* MODULE 6g: FACIAL EXPRESSIONS for the hero, the cast and imported
   characters (rigs built by js/07-autorigger.js).

   None of these models ship with face shapes, so they are made here, once
   per character, from the model's own face:
   - The nose tip is the most forward point of the head on its centre line.
     The eyes, brows, mouth and jaw are placed from it and from the size of
     the head. The lips are refined by their colour in the skin texture, and
     the eyes come from the eye mesh when the model has one (the hero).
   - Six soft shapes are added to the skin as morph targets: jaw open,
     smile, frown, angry brows, raised brows and pain. They only move skin
     that belongs to the head bone, on the front of the face.
   - Eyelids for blinking and a dark mouth opening are small meshes on the
     head bone, as on the residents (js/06e-talk.js).
   - Scans with painted eyes and lips get real openings instead: the skin
     is cut inside each eye and between the lips, with eyeballs that look
     around, a socket, and teeth and a tongue that move with the jaw.

   The player's face follows what is going on (fighting, being hit, dancing,
   running, talking, low health) unless a mood is picked with 🙂 Face or X.
   Cast members walking in the city blink and smile now and then. */
LVS.Face = (function () {
  var CH = ["jaw", "smile", "frown", "angry", "browUp", "pain", "pout", "sneer", "puff", "squint",
    // fine controls (😶 Face Studio → Expressions): each side on its own where faces do that.
    // Sliders that go both ways (−1…1) use negative weights: brows down, cheeks sucked in, jaw left/back
    "browInL", "browInR", "browOutL", "browOutR", "furrow", "cheekL", "cheekR", "puffL", "puffR",
    "sneerL", "sneerR", "flare", "jawSide", "jawFwd", "smileL", "smileR", "lipsIn"];
  var MOODS = ["auto", "happy", "sad", "angry", "surprised", "pain", "pout", "wink", "disgust", "squint", "puff", "tongue", "tease", "lick", "neutral"];
  var MOOD_LBL = { auto: "🙂 Face: Auto", happy: "😄 Happy", sad: "😢 Sad", angry: "😠 Angry", surprised: "😮 Surprised", pain: "😣 Pain",
    pout: "😗 Pout", wink: "😉 Wink", disgust: "🤢 Disgust", squint: "😑 Squint", puff: "🐡 Cheeks puffed", tongue: "😛 Tongue out", tease: "😜 Teasing", lick: "😋 Licking lips", neutral: "😐 Neutral" };
  var mood = "auto";
  try { mood = localStorage.getItem("lvs-face-mood") || "auto"; } catch (e) {}
  if (MOODS.indexOf(mood) < 0 && !/^my:/.test(mood)) mood = "auto";

  // a repeatable random sequence: the face is measured the same way on every load
  var _sd = 1;
  function rnd() { _sd = (_sd * 16807) % 2147483647; return _sd / 2147483647; }
  function smooth01(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function median(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.floor(s.length / 2)]; }
  function inv4(m) { var r = new THREE.Matrix4().copy(m); return r.invert ? r.invert() : new THREE.Matrix4().getInverse(m); }
  var SKIP = /eye|cornea|iris|lash|hair|teeth|tongue|brow_?hair/i;

  function texReader(map) {
    var img = map && map.image;
    if (!img || !img.width) return null;
    try {
      var W = Math.min(1024, img.width), H = Math.round(img.height * W / img.width);
      var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      var cx = cv.getContext("2d"); cx.drawImage(img, 0, 0, W, H);
      var data = cx.getImageData(0, 0, W, H).data;
      return function (u, v) {
        var x = Math.min(W - 1, Math.max(0, Math.floor((u - Math.floor(u)) * W)));
        var y = Math.min(H - 1, Math.max(0, Math.floor((v - Math.floor(v)) * H)));
        var i = (y * W + x) * 4; return [data[i], data[i + 1], data[i + 2]];
      };
    } catch (e) { return null; }
  }
  function matName(m) { var mm = Array.isArray(m.material) ? m.material[0] : m.material; return (m.name || "") + " " + ((mm && mm.name) || ""); }
  // the skin's colour texture (some scans carry it as an emissive map)
  function mapOf(m) { var mm = Array.isArray(m.material) ? m.material[0] : m.material; return mm && (mm.map || mm.emissiveMap); }

  /* ---------- finding the face ---------- */
  function measure(rig) {
    _sd = 20261213;
    var meshes = [], eyeMeshes = [];
    rig.root.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.geometry || !o.geometry.attributes.skinIndex) return;
      if (o.userData.isCloth || o.userData.noFace) return;
      if (/eye|cornea|iris/i.test(matName(o))) eyeMeshes.push(o); else if (!SKIP.test(matName(o))) meshes.push(o);
    });
    if (!meshes.length) return null;
    var body = meshes[0], best = 0;
    // the head's skin: vertices that mostly follow the head bone
    var head = [], per = [];
    meshes.forEach(function (m) {
      var P = m.geometry.attributes.position, SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight, n = 0;
      for (var i = 0; i < P.count; i++) {
        var hw = 0;
        for (var c = 0; c < 4; c++) if (SI.array[i * 4 + c] === 2) hw += SW.array[i * 4 + c];
        if (hw > 0.5) { head.push([P.getX(i), P.getY(i), P.getZ(i)]); n++; }
      }
      per.push(n); if (n > best) { best = n; body = m; }
    });
    if (head.length < 150) return null;
    // the head bone's place in the meshes' space
    var sk = body.skeleton, hb = new THREE.Vector3().setFromMatrixPosition(inv4(sk.boneInverses[2])).applyMatrix4(inv4(body.bindMatrix));
    var ytop = -1e9; head.forEach(function (p) { if (p[1] > ytop) ytop = p[1]; });
    var neckY = hb.y, H = Math.max(0.12, ytop - neckY);
    var cx = median(head.map(function (p) { return p[0]; }));
    var s = Math.max(0.7, Math.min(1.4, H / 0.27));
    // the nose tip: the most forward point near the middle of the face
    var nose = null;
    head.forEach(function (p) {
      if (Math.abs(p[0] - cx) > 0.012 * s || p[1] < neckY + 0.3 * H || p[1] > neckY + 0.78 * H) return;
      if (!nose || p[2] > nose[2]) nose = p;
    });
    if (!nose) return null;
    cx = nose[0];                     // the nose tip is on the face's centre line (hair can skew the median)
    // the face's size: the middle of three measures (neck to crown, crown to
    // nose tip, head width at the nose), so hair or an odd neck joint can't
    // throw it far
    var wlo = 1e9, whi = -1e9;
    head.forEach(function (p) { if (Math.abs(p[1] - nose[1]) < 0.01 && p[2] < nose[2] - 0.02) { wlo = Math.min(wlo, p[0]); whi = Math.max(whi, p[0]); } });
    var ms = [H / 0.27, (ytop - nose[1]) / 0.135, whi > wlo ? (whi - wlo) / 0.145 : H / 0.27].sort(function (a, b) { return a - b; });
    s = Math.max(0.75, Math.min(1.3, ms[1]));
    var F = { s: s, cx: cx, nose: nose, neckY: neckY, top: ytop };
    // eyes: from an eye mesh (two clusters), else from the nose
    var ipd = 0.062 * s, eyeY = nose[1] + 0.036 * s, eyeR = 0.0122 * s, eL = null, eR = null;
    if (eyeMeshes.length) {
      var pts = [];
      eyeMeshes.forEach(function (m) { var P = m.geometry.attributes.position; for (var i = 0; i < P.count; i++) pts.push([P.getX(i), P.getY(i), P.getZ(i)]); });
      var cl = function (side) {
        var c = [0, 0, 0], n = 0, lo = 1e9, hi = -1e9;
        pts.forEach(function (p) { if ((p[0] > cx) === side) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; n++; lo = Math.min(lo, p[0]); hi = Math.max(hi, p[0]); } });
        if (!n) return null;
        return { c: [c[0] / n, c[1] / n, c[2] / n], r: (hi - lo) / 2 };
      };
      var a = cl(true), b = cl(false);
      if (a && b && a.r > 0.004 && a.r < 0.03) { eL = a.c; eR = b.c; eyeR = Math.max(a.r, b.r); eyeY = (a.c[1] + b.c[1]) / 2; ipd = Math.abs(a.c[0] - b.c[0]); }
    }
    // scans without an eye mesh: the eyes and brows are the two dark bands
    // above the nose in the skin texture (sampled across the triangles)
    var read0 = texReader(mapOf(body)), dark = read0 ? darkBands(body, read0, cx, nose, s, eyeMeshes.length ? eyeY : null) : null;
    if (dark && !eyeMeshes.length) {
      eyeY = dark.eyeY;
      if (dark.eyeX) ipd = Math.max(0.05 * s, Math.min(0.068 * s, dark.eyeX * 2));
    }
    if (!eyeMeshes.length) F.surfLids = true;
    F._dark = dark; if (dark) F.eyeRef = dark.ref;
    F.browY = dark && dark.browY ? dark.browY : eyeY + 0.022 * s;
    var surfZ = function (x, y, r) {
      var z = -1e9; head.forEach(function (p) { if (Math.abs(p[0] - x) < r && Math.abs(p[1] - y) < r && p[2] > z) z = p[2]; });
      return z > -1e8 ? z : nose[2] - 0.02 * s;
    };
    if (!eL) {
      var xl = cx + ipd / 2, xr = cx - ipd / 2, yl = eyeY, yr = eyeY;
      if (dark && dark.eyes && !eyeMeshes.length) {
        // the irises, each eye on its own (kept within sensible bounds)
        var okE = function (e) { return e && e[0] > 0.022 * s && e[0] < 0.046 * s && Math.abs(e[1] - eyeY) < 0.007 * s; };
        if (okE(dark.eyes[1]) && okE(dark.eyes[-1])) {
          xl = cx + dark.eyes[1][0]; xr = cx - dark.eyes[-1][0]; yl = dark.eyes[1][1]; yr = dark.eyes[-1][1];
          ipd = xl - xr; eyeY = (yl + yr) / 2;
        }
      }
      var ez = Math.min(nose[2] - 0.014 * s, Math.max(surfZ(xl, yl, 0.006 * s), surfZ(xr, yr, 0.006 * s)));
      eL = [xl, yl, ez - eyeR * 0.85];
      eR = [xr, yr, ez - eyeR * 0.85];
    }
    F.eyeL = eL; F.eyeR = eR; F.eyeR_ = eyeR; F.eyeY = eyeY; F.ipd = ipd;
    // lips: the reddest skin under the nose, if there is a texture
    var mouthY = nose[1] - 0.029 * s, mw = 0.05 * s, read = read0;
    var uv = body.geometry.attributes.uv;
    if (read && uv) {
      var P = body.geometry.attributes.position, zone = [];
      for (var i = 0; i < P.count; i++) {
        var x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        if (Math.abs(x - cx) > 0.036 * s || y > nose[1] - 0.012 * s || y < nose[1] - 0.052 * s || z < nose[2] - 0.04 * s) continue;
        var c = read(uv.getX(i), uv.getY(i));
        zone.push({ x: x, y: y, red: (c[0] - c[1]) / Math.max(1, c[0]) });
      }
      if (zone.length > 12) {
        var reds = zone.map(function (q) { return q.red; }).sort(function (p, q) { return q - p; });
        var cut = reds[Math.floor(reds.length * 0.15)], base = median(reds);
        var lip = zone.filter(function (q) { return q.red >= cut && q.red > base + 0.04; });
        if (lip.length >= 5) {
          var sy = 0, sw = 0, xs = [], sx = [];
          lip.forEach(function (q) { var w = q.red - base; sy += q.y * w; sw += w; sx.push(q.x); });
          sx.sort(function (p, q) { return p - q; });
          // the mouth's own middle: a scan's lips need not sit under the nose tip
          var mcx = (sx[Math.floor(sx.length * 0.06)] + sx[Math.floor(sx.length * 0.94)]) / 2;
          if (Math.abs(mcx - cx) < 0.012 * s) F.mcx = mcx;
          lip.forEach(function (q) { xs.push(Math.abs(q.x - (F.mcx !== undefined ? F.mcx : cx))); });
          mouthY = sy / sw; xs.sort(function (p, q) { return p - q; });
          mw = Math.max(0.036 * s, Math.min(0.062 * s, xs[Math.floor(xs.length * 0.92)] * 2));
          F.lipsFound = true;
        }
      }
    }
    F.mouthY = mouthY; F.mw = mw;
    // the lips' depth from all the skin there (on some scans the lips follow
    // the neck more than the head)
    var Pm = body.geometry.attributes.position, mzz = -1e9;
    var mcx0 = F.mcx !== undefined ? F.mcx : cx;
    for (var im = 0; im < Pm.count; im++) if (Math.abs(Pm.getX(im) - mcx0) < 0.005 * s && Math.abs(Pm.getY(im) - mouthY) < 0.005 * s && Pm.getZ(im) > mzz && Pm.getZ(im) < nose[2]) mzz = Pm.getZ(im);
    F.mz = mzz > nose[2] - 0.06 * s ? mzz : surfZ(cx, mouthY, 0.005 * s);
    F.chinY = nose[1] - 0.072 * s;
    F.pivot = [cx, mouthY + 0.012 * s, nose[2] - 0.09 * s];
    // eyelid colour: the skin just above each eye
    F.lid = new THREE.Color(0.72, 0.52, 0.42);
    if (read && uv && !eyeMeshes.length) {
      // scans: plain skin from the middle of the forehead (the skin right
      // above the eye often carries eyeshadow or shadow)
      var Pf = body.geometry.attributes.position, fc = [];
      for (var kf = 0; kf < Pf.count; kf++) {
        if (Math.abs(Pf.getX(kf) - cx) > 0.02 * s || Math.abs(Pf.getY(kf) - (F.browY + 0.022 * s)) > 0.008 * s || Pf.getZ(kf) < nose[2] - 0.06 * s) continue;
        fc.push(read(uv.getX(kf), uv.getY(kf)));
      }
      if (fc.length > 2) {
        F.lid.setRGB(median(fc.map(function (c) { return c[0]; })) / 255 * 0.94, median(fc.map(function (c) { return c[1]; })) / 255 * 0.92, median(fc.map(function (c) { return c[2]; })) / 255 * 0.92);
        if (F.lid.convertSRGBToLinear) F.lid.convertSRGBToLinear();
      }
    } else if (read && uv) {
      var Pp = body.geometry.attributes.position, cs = [];
      for (var k = 0; k < Pp.count; k++) {
        var yy = Pp.getY(k), xx = Math.abs(Pp.getX(k) - cx);
        if (Math.abs(xx - ipd / 2) > eyeR * 0.8 || yy < eyeY + eyeR * 1.15 || yy > eyeY + eyeR * 1.8 || Pp.getZ(k) < eL[2]) continue;
        cs.push(read(uv.getX(k), uv.getY(k)));
      }
      if (cs.length > 2) {
        F.lid.setRGB(median(cs.map(function (c) { return c[0]; })) / 255, median(cs.map(function (c) { return c[1]; })) / 255, median(cs.map(function (c) { return c[2]; })) / 255);
        if (F.lid.convertSRGBToLinear) F.lid.convertSRGBToLinear();
      }
    }
    F.meshes = meshes; F.body = body; F._read = read0; F.mapCol = mapOf(body);
    return F;
  }

  function darkBands(body, read, cx, nose, s, eyeHint) {
    var g = body.geometry, P = g.attributes.position, uv = g.attributes.uv, idx = g.index ? g.index.array : null;
    if (!uv) return null;
    var y0 = nose[1] + 0.008 * s, y1 = nose[1] + 0.095 * s, zMin = nose[2] - 0.05 * s, pts = [];
    var tc = idx ? idx.length / 3 : P.count / 3;
    for (var t = 0; t < tc; t++) {
      var a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      var ya = P.getY(a), xa = P.getX(a) - cx;
      if (ya < y0 - 0.01 || ya > y1 + 0.01 || Math.abs(xa) > 0.065 * s || P.getZ(a) < zMin) continue;
      for (var k = 0; k < 8; k++) {
        var r1 = rnd(), r2 = rnd(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; } var r0 = 1 - r1 - r2;
        var x = P.getX(a) * r0 + P.getX(b) * r1 + P.getX(c) * r2 - cx, y = P.getY(a) * r0 + P.getY(b) * r1 + P.getY(c) * r2, z = P.getZ(a) * r0 + P.getZ(b) * r1 + P.getZ(c) * r2;
        var ax = Math.abs(x);
        if (y < y0 || y > y1 || ax < 0.009 * s || ax > 0.055 * s || z < zMin) continue;
        var col = read(uv.getX(a) * r0 + uv.getX(b) * r1 + uv.getX(c) * r2, uv.getY(a) * r0 + uv.getY(b) * r1 + uv.getY(c) * r2);
        var lum = 0.3 * col[0] + 0.59 * col[1] + 0.11 * col[2], sat = Math.max(col[0], col[1], col[2]) - Math.min(col[0], col[1], col[2]);
        pts.push([ax, y, lum, 0, sat, x >= 0 ? 1 : -1]);
      }
    }
    if (pts.length < 200) return null;
    var ref = median(pts.map(function (p) { return p[2]; }));
    var B = 1.5e-3 * s, nb = Math.ceil((y1 - y0) / B), hist = new Float32Array(nb), cnt = new Float32Array(nb);
    pts.forEach(function (p) { var d = Math.max(0, (ref - p[2]) / Math.max(1, ref) - 0.2); p[3] = d; var bi = Math.min(nb - 1, Math.floor((p[1] - y0) / B)); hist[bi] += d; cnt[bi]++; });
    var sm = new Float32Array(nb);
    for (var i = 0; i < nb; i++) { var sum = 0, cc = 0; for (var j = -2; j <= 2; j++) if (i + j >= 0 && i + j < nb) { sum += hist[i + j]; cc += cnt[i + j]; } sm[i] = cc ? sum / cc : 0; }
    var mx = 0; for (var i2 = 0; i2 < nb; i2++) mx = Math.max(mx, sm[i2]);
    if (mx < 0.02) return null;
    // the peaks, lowest first: the eyes, then the brows
    var peaks = [];
    for (var i3 = 1; i3 < nb - 1; i3++) if (sm[i3] >= sm[i3 - 1] && sm[i3] > sm[i3 + 1] && sm[i3] > mx * 0.2) {
      var yy = y0 + (i3 + 0.5) * B;
      if (peaks.length && yy - peaks[peaks.length - 1].y < 0.011 * s) { if (sm[i3] > peaks[peaks.length - 1].v) peaks[peaks.length - 1] = { y: yy, v: sm[i3] }; }
      else peaks.push({ y: yy, v: sm[i3] });
    }
    if (!peaks.length) return null;
    // which dark band is the eyes: the one with whites (bright, grey) right
    // next to very dark iris and lashes; brows and baked-in highlights only
    // have one of the two
    var pk0 = peaks[0].y, bestSc = 0, lowest = null;
    peaks.forEach(function (pk) {
      if (pk.y < nose[1] + 0.022 * s || pk.y > nose[1] + 0.075 * s) return;
      var wN = 0, dN = 0;
      pts.forEach(function (p) {
        if (Math.abs(p[1] - pk.y) > 0.0045 * s) return;
        if (p[2] > ref * 1.2 && p[4] < 0.16 * p[2] + 10) wN++;
        else if (p[2] < ref * 0.4) dN++;
      });
      var sc = Math.min(wN, dN);
      if (sc > bestSc) { bestSc = sc; pk0 = pk.y; }
      if (lowest === null && wN >= 2 && dN >= 2) lowest = pk.y;   // the eyes sit below the brows
    });
    if (lowest !== null) pk0 = lowest;
    var eyeY = eyeHint !== null && eyeHint !== undefined ? eyeHint : pk0, browY = null;
    if (eyeY - nose[1] > 0.07 * s) return null;             // only one band, too high for eyes
    for (var q = 0; q < peaks.length; q++) if (peaks[q].y - eyeY > 0.012 * s && peaks[q].y - eyeY < 0.04 * s) { browY = peaks[q].y; break; }
    // across: the middle of the darkest pixels (iris and pupil); pale skin
    // can pass for the whites, and a winged eyeliner is only a thin line
    var xs = [];
    pts.forEach(function (p) {
      if (Math.abs(p[1] - eyeY) > 0.004 * s || p[0] < 0.012 * s || p[0] > 0.05 * s) return;
      if (p[2] < ref * 0.32) xs.push(p[0]);
    });
    // each eye on its own: walk to the middle of the darkest blob near the
    // first guess (the iris and pupil), a few shrinking steps
    var eyes = {};
    [1, -1].forEach(function (sd) {
      var mx2 = xs.length > 6 ? Math.min(0.034 * s, median(xs)) : 0.031 * s, my2 = eyeY, rad = 0.012 * s;
      for (var it = 0; it < 5; it++) {
        var ax2 = 0, ay2 = 0, aw = 0;
        pts.forEach(function (p) {
          if (p[5] !== sd || p[2] > ref * 0.35) return;
          var dx = p[0] - mx2, dy = p[1] - my2; if (dx * dx + dy * dy > rad * rad) return;
          var w = (ref * 0.35 - p[2]); w *= w; ax2 += p[0] * w; ay2 += p[1] * w; aw += w;
        });
        if (aw <= 0) break;
        mx2 = ax2 / aw; my2 = ay2 / aw; rad = Math.max(0.0055 * s, rad * 0.75);
      }
      eyes[sd] = [mx2, my2];
    });
    return { eyeY: eyeY, browY: browY, eyeX: xs.length > 6 ? median(xs) : 0, eyes: eyes, ref: ref, pts: pts };
  }

  /* ---------- the shapes ---------- */
  function gauss(x, y, z, c, r) {
    var dx = (x - c[0]) / r[0], dy = (y - c[1]) / r[1], dz = (z - c[2]) / r[2];
    var q = dx * dx + dy * dy + dz * dz;
    return q > 9 ? 0 : Math.exp(-q);
  }
  // displacement of one shape at a point (before the head-weight mask)
  function shapeAt(F, ch, x, y, z, out) {
    var s = F.s, cx = F.cx, my = F.mouthY, ey = F.eyeY, by = F.browY, mz = F.mz, hw = F.mw / 2, mx = F.mcx !== undefined ? F.mcx : cx;
    out[0] = out[1] = out[2] = 0;
    var mside = x >= mx ? 1 : -1, ax = mx + mside * hw, side = x >= cx ? 1 : -1;
    function add(c, r, d, k) { var g = gauss(x, y, z, c, r) * (k === undefined ? 1 : k); if (g > 0) { out[0] += d[0] * g; out[1] += d[1] * g; out[2] += d[2] * g; } }
    if (ch === "jaw") {
      // everything under the lips turns down about the jaw hinge
      var t;
      if (F.holes) {
        // a real opening: the lower lip moves as one piece, the seam between
        // the lips (where the skin is cut) takes the stretch; the corners
        // stay soft and closed
        var sy = F.seamY, wd = 0.0018 * s + 0.007 * s * smooth01(F.holeMW * 0.8, F.holeMW * 1.35, Math.abs(x - mx));
        t = smooth01(sy + 0.0006 * s, sy + 0.0006 * s - wd, y);
      } else t = smooth01(my + 0.002 * s, my - 0.007 * s, y);
      t = t * Math.exp(-Math.pow((x - mx) / (0.055 * s), 2)) * smooth01(F.chinY - 0.035 * s, F.chinY - 0.005 * s, y);
      if (t > 0 && z > F.pivot[2]) {
        var a = 0.24 * t, dy = y - F.pivot[1], dz = z - F.pivot[2];
        var ny = dy * Math.cos(a) - dz * Math.sin(a), nz = dy * Math.sin(a) + dz * Math.cos(a);
        out[1] = ny - dy; out[2] = nz - dz;
      }
    } else if (ch === "smile") {
      add([ax, my, mz - 0.006 * s], [0.013 * s, 0.011 * s, 0.02 * s], [mside * 0.0035 * s, 0.0055 * s, -0.0025 * s]);
      add([cx + side * 0.032 * s, my + 0.022 * s, mz - 0.01 * s], [0.016 * s, 0.013 * s, 0.025 * s], [side * 0.001 * s, 0.003 * s, 0.0018 * s]);
      add([cx + side * F.ipd / 2, ey - 0.013 * s, mz], [0.012 * s, 0.006 * s, 0.04 * s], [0, 0.0016 * s, 0]);
    } else if (ch === "frown") {
      add([ax, my, mz - 0.006 * s], [0.013 * s, 0.011 * s, 0.02 * s], [mside * 0.0008 * s, -0.0052 * s, -0.001 * s]);
      add([mx, my - 0.013 * s, mz], [0.012 * s, 0.008 * s, 0.03 * s], [0, 0.0016 * s, 0.001 * s]);
      add([cx + side * 0.013 * s, by - 0.001 * s, mz], [0.01 * s, 0.009 * s, 0.05 * s], [0, 0.0032 * s, 0]);
    } else if (ch === "angry") {
      add([cx + side * 0.013 * s, by - 0.002 * s, mz], [0.012 * s, 0.009 * s, 0.05 * s], [-side * 0.0025 * s, -0.0048 * s, 0.001 * s]);
      add([cx + side * 0.03 * s, by + 0.001 * s, mz], [0.012 * s, 0.009 * s, 0.05 * s], [0, -0.0018 * s, 0]);
      add([ax, my, mz - 0.006 * s], [0.012 * s, 0.009 * s, 0.02 * s], [-mside * 0.001 * s, -0.0018 * s, 0]);
      add([cx + side * F.ipd / 2, ey - 0.013 * s, mz], [0.012 * s, 0.006 * s, 0.04 * s], [0, 0.0014 * s, 0]);
    } else if (ch === "browUp") {
      add([cx + side * 0.024 * s, by + 0.002 * s, mz], [0.022 * s, 0.014 * s, 0.05 * s], [0, 0.0058 * s, 0]);
    } else if (ch === "pout") {
      // the lips push forward and gather towards the middle
      // (stronger: the lips gather, push well out and roll outward, the cheeks draw in a touch)
      var gp = gauss(x, y, z, [mx, my, mz - 0.004 * s], [hw * 1.2, 0.013 * s, 0.024 * s]);
      if (gp > 0) { out[0] = -(x - mx) * 0.55 * gp; out[1] = (y - my) * 0.38 * gp; out[2] = 0.0125 * s * gp; }
      add([cx + side * 0.035 * s, my + 0.004 * s, mz - 0.014 * s], [0.012 * s, 0.014 * s, 0.03 * s], [-side * 0.0018 * s, 0, -0.001 * s]);
    } else if (ch === "sneer") {
      add([cx + side * 0.011 * s, F.nose[1] - 0.008 * s, F.nose[2] - 0.012 * s], [0.008 * s, 0.008 * s, 0.03 * s], [0, 0.0022 * s, 0.0005 * s]);
      add([mx + mside * 0.008 * s, my + 0.005 * s, mz], [0.01 * s, 0.005 * s, 0.02 * s], [0, 0.0034 * s, 0]);
      add([cx + side * 0.013 * s, by, mz], [0.012 * s, 0.009 * s, 0.05 * s], [0, -0.002 * s, 0]);
    } else if (ch === "puff") {
      add([cx + side * 0.035 * s, my + 0.006 * s, mz - 0.014 * s], [0.016 * s, 0.016 * s, 0.03 * s], [side * 0.0065 * s, 0, 0.004 * s]);
      add([mx, my, mz], [hw * 0.9, 0.008 * s, 0.02 * s], [0, 0, 0.0012 * s]);
    } else if (ch === "squint") {
      add([cx + side * F.ipd / 2, ey - 0.008 * s, mz], [0.013 * s, 0.005 * s, 0.05 * s], [0, 0.0022 * s, 0]);
      add([cx + side * 0.03 * s, my + 0.02 * s, mz - 0.01 * s], [0.015 * s, 0.012 * s, 0.03 * s], [0, 0.002 * s, 0]);
    } else if (/^browIn[LR]$/.test(ch) || /^browOut[LR]$/.test(ch)) {
      // one brow, its inner or outer half; skin slides with it and the forehead creases (wrinkles)
      var bs = ch.slice(-1) === "L" ? 1 : -1; if (side !== bs) return;
      var inner = ch.indexOf("In") > 0, bx = cx + side * (inner ? 0.012 : 0.034) * s;
      add([bx, by, mz], [0.013 * s, 0.011 * s, 0.05 * s], [inner ? 0 : side * 0.0006 * s, 0.0062 * s, 0]);
      add([bx, by + 0.02 * s, mz], [0.016 * s, 0.018 * s, 0.05 * s], [0, 0.0022 * s, 0]);          // the forehead slides up too
      add([bx, ey - 0.002 * s, mz], [0.012 * s, 0.006 * s, 0.04 * s], [0, 0.0018 * s, 0]);           // and the upper lid opens a little
      var fr = gauss(x, y, z, [bx, by + 0.026 * s, mz], [0.02 * s, 0.016 * s, 0.05 * s]);
      if (fr > 0) out[2] += Math.sin((y - by) / (0.0042 * s) * Math.PI) * 0.0007 * s * fr;              // forehead lines
    } else if (ch === "furrow") {
      // both brows down and together, two upright creases between them
      add([cx + side * 0.013 * s, by - 0.001 * s, mz], [0.012 * s, 0.01 * s, 0.05 * s], [-side * 0.0035 * s, -0.004 * s, 0.0008 * s]);
      var fu = gauss(x, y, z, [cx, by - 0.004 * s, mz], [0.009 * s, 0.012 * s, 0.05 * s]);
      if (fu > 0) out[2] += -Math.abs(Math.sin((x - cx) / (0.0035 * s) * Math.PI)) * 0.0009 * s * fu;
    } else if (ch === "cheekL" || ch === "cheekR") {
      // the cheek rises and bunches the lower lid (a squint of that side), crow's feet at the corner
      var cs = ch === "cheekL" ? 1 : -1; if (side !== cs) return;
      add([cx + side * 0.03 * s, my + 0.022 * s, mz - 0.01 * s], [0.016 * s, 0.013 * s, 0.03 * s], [side * 0.0008 * s, 0.0042 * s, 0.0022 * s]);
      add([cx + side * F.ipd / 2, ey - 0.008 * s, mz], [0.013 * s, 0.005 * s, 0.05 * s], [0, 0.0024 * s, 0]);
      var cf = gauss(x, y, z, [cx + side * (F.ipd / 2 + 0.02 * s), ey, mz - 0.02 * s], [0.007 * s, 0.01 * s, 0.05 * s]);
      if (cf > 0) out[2] += Math.sin((y - ey) / (0.003 * s) * Math.PI) * 0.0006 * s * cf;
    } else if (ch === "puffL" || ch === "puffR") {
      // one cheek full of air (−: sucked in); the lips tighten to keep it (volume)
      var ps = ch === "puffL" ? 1 : -1; if (side !== ps) return;
      add([cx + side * 0.035 * s, my + 0.006 * s, mz - 0.014 * s], [0.017 * s, 0.017 * s, 0.03 * s], [side * 0.008 * s, 0, 0.004 * s]);
      add([ax, my, mz], [0.006 * s, 0.006 * s, 0.02 * s], [-mside * 0.001 * s, 0, 0.001 * s]);
    } else if (ch === "sneerL" || ch === "sneerR") {
      var ns = ch === "sneerL" ? 1 : -1; if (side !== ns) return;
      add([cx + side * 0.011 * s, F.nose[1] - 0.008 * s, F.nose[2] - 0.012 * s], [0.008 * s, 0.009 * s, 0.03 * s], [0, 0.0036 * s, 0.0008 * s]);
      add([mx + mside * 0.009 * s, my + 0.005 * s, mz], [0.011 * s, 0.006 * s, 0.02 * s], [0, 0.0045 * s, 0]);
      var nw = gauss(x, y, z, [cx + side * 0.009 * s, F.nose[1] + 0.006 * s, F.nose[2] - 0.006 * s], [0.006 * s, 0.006 * s, 0.03 * s]);
      if (nw > 0) out[2] += Math.sin((y - F.nose[1]) / (0.0025 * s) * Math.PI) * 0.0005 * s * nw;        // nose creases
    } else if (ch === "flare") {
      add([cx + side * 0.012 * s, F.nose[1] - 0.012 * s, F.nose[2] - 0.016 * s], [0.006 * s, 0.006 * s, 0.03 * s], [side * 0.0028 * s, 0.0006 * s, 0]);
    } else if (ch === "jawSide" || ch === "jawFwd") {
      // the jaw (and the lower lip, chin) slides sideways or forward (−: left / pulled back, clenched)
      var tj = smooth01(my + 0.002 * s, my - 0.008 * s, y) * smooth01(F.chinY - 0.045 * s, F.chinY - 0.01 * s, y);
      if (tj > 0) { if (ch === "jawSide") out[0] = 0.006 * s * tj; else { out[2] = 0.006 * s * tj; out[1] = -0.0008 * s * tj; } }
      if (ch === "jawFwd") add([cx + side * 0.05 * s, my - 0.01 * s, mz - 0.04 * s], [0.012 * s, 0.015 * s, 0.03 * s], [side * 0.0012 * s, 0, 0]);   // the masseter bulges as it clenches
    } else if (ch === "smileL" || ch === "smileR") {
      var ms2 = ch === "smileL" ? 1 : -1; if (mside !== ms2) return;
      add([ax, my, mz - 0.006 * s], [0.013 * s, 0.011 * s, 0.02 * s], [mside * 0.004 * s, 0.0065 * s, -0.003 * s]);
      add([cx + mside * 0.032 * s, my + 0.022 * s, mz - 0.01 * s], [0.016 * s, 0.013 * s, 0.025 * s], [mside * 0.001 * s, 0.0035 * s, 0.002 * s]);
    } else if (ch === "lipsIn") {
      // the lips press and roll in (a thin line); what's around them bulges a touch (volume)
      var gl = gauss(x, y, z, [mx, my, mz], [hw * 1.05, 0.008 * s, 0.02 * s]);
      if (gl > 0) { out[1] = -(y - my) * 0.35 * gl; out[2] = -0.004 * s * gl; }
      add([mx, my - 0.016 * s, mz], [hw * 0.9, 0.007 * s, 0.03 * s], [0, 0, 0.0012 * s]);
    } else if (ch === "pain") {
      add([cx + side * 0.012 * s, by - 0.002 * s, mz], [0.011 * s, 0.009 * s, 0.05 * s], [-side * 0.002 * s, 0.0038 * s, 0]);
      add([cx + side * 0.032 * s, by, mz], [0.012 * s, 0.009 * s, 0.05 * s], [0, -0.0015 * s, 0]);
      add([ax, my, mz - 0.006 * s], [0.013 * s, 0.011 * s, 0.02 * s], [mside * 0.004 * s, -0.003 * s, -0.002 * s]);
      add([cx + side * F.ipd / 2, ey - 0.013 * s, mz], [0.012 * s, 0.006 * s, 0.04 * s], [0, 0.002 * s, 0]);
    }
  }
  function addMorphs(F) {
    var tmp = [0, 0, 0], frontZ = F.nose[2] - 0.075 * F.s;
    F.meshes.forEach(function (m) {
      var g = m.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
      var old = g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length ? g.morphAttributes.position : null;
      if (old && !m.userData.faceMorph) return;      // shapes from elsewhere: leave them
      var arrs = CH.map(function () { return new Float32Array(P.count * 3); }), any = false;
      for (var i = 0; i < P.count; i++) {
        var x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        if (z < frontZ || y < F.chinY - 0.04 * F.s || y > F.browY + 0.05 * F.s || Math.abs(x - F.cx) > 0.08 * F.s) continue;
        var hw = 0;
        for (var c = 0; c < 4; c++) if (SI.array[i * 4 + c] === 2) hw += SW.array[i * 4 + c];
        if (hw < 0.05) continue;
        hw = Math.min(1, hw * 1.8);      // the whole face, fading only into the neck
        for (var k = 0; k < CH.length; k++) {
          shapeAt(F, CH[k], x, y, z, tmp);
          if (tmp[0] || tmp[1] || tmp[2]) { arrs[k][i * 3] = tmp[0] * hw; arrs[k][i * 3 + 1] = tmp[1] * hw; arrs[k][i * 3 + 2] = tmp[2] * hw; any = true; }
        }
      }
      if (old && old.length === arrs.length) {     // a rebuild from the Face Studio
        arrs.forEach(function (a, k) { old[k].array.set(a); old[k].needsUpdate = true; });
        return;
      }
      if (!any) return;
      g.morphAttributes.position = arrs.map(function (a) { return new THREE.Float32BufferAttribute(a, 3); });
      g.morphTargetsRelative = true;
      m.updateMorphTargets();
      setMorphMat(m);
      m.userData.faceMorph = true;
    });
  }
  function setMorphMat(m) {
    (Array.isArray(m.material) ? m.material : [m.material]).forEach(function (mt) {
      if (mt && !mt.morphTargets) { mt.morphTargets = true; mt.needsUpdate = true; }
    });
  }

  /* ---------- eyelids and the mouth opening ---------- */
  var mouthMat = null;
  function mouthMaterial() {
    if (mouthMat) return mouthMat;
    var cv = document.createElement("canvas"); cv.width = 64; cv.height = 32;
    var c = cv.getContext("2d");
    var g = c.createRadialGradient(32, 18, 2, 32, 16, 30);
    g.addColorStop(0, "#230a0b"); g.addColorStop(0.7, "#421618"); g.addColorStop(1, "#5e2626");
    c.fillStyle = g; c.fillRect(0, 0, 64, 32);
    c.fillStyle = "#e9e1d6"; c.fillRect(12, 0, 40, 6);
    c.fillStyle = "#86383c"; c.beginPath(); c.ellipse(32, 30, 14, 6, 0, 0, Math.PI * 2); c.fill();
    var tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    mouthMat = new THREE.MeshBasicMaterial({ map: tx, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return mouthMat;
  }
  // eyelids for scans with painted eyes: a thin copy of the face's own
  // surface over each eye, shown from the crease down as the eye closes,
  // with a dark lash line at its edge
  // the outline of a painted eye: in 16 strips across it, the lowest and
  // highest points that look like eye (whites, iris, lashes) in the texture
  var NB = 16;
  function eyeOutline(F, side, ex, hwE, ey, half) {
    var D = F._dark; if (!D || !D.pts) return null;
    var ref = D.ref, exA = Math.abs(ex - F.cx), bins = [];
    for (var b = 0; b < NB; b++) bins.push([]);
    D.pts.forEach(function (p) {
      if (p[5] !== side || Math.abs(p[1] - ey) > half) return;
      var dx = (p[0] - exA) * side;                       // signed, in the eye's own frame
      var bx = (dx / hwE * 0.5 + 0.5) * NB; if (bx < 0 || bx >= NB) return;
      var eyeLike = p[2] < ref * 0.6 || (p[2] > ref * 1.05 && p[4] < 0.2 * p[2] + 8);
      if (eyeLike) bins[Math.floor(bx)].push(p[1]);
    });
    var lo = new Float32Array(NB), hi = new Float32Array(NB), any = 0;
    for (var k = 0; k < NB; k++) {
      var a = bins[k].sort(function (x, y) { return x - y; });
      if (a.length < 3) { lo[k] = 1e3; hi[k] = -1e3; continue; }
      lo[k] = a[Math.floor(a.length * 0.08)]; hi[k] = a[Math.floor(a.length * 0.92)]; any++;
    }
    if (any < 4) return null;
    // fill single-strip gaps, then pad a little for the lash lines
    for (var g = 1; g < NB - 1; g++) if (lo[g] > hi[g] && lo[g - 1] < hi[g - 1] && lo[g + 1] < hi[g + 1]) { lo[g] = (lo[g - 1] + lo[g + 1]) / 2; hi[g] = (hi[g - 1] + hi[g + 1]) / 2; }
    for (var q = 0; q < NB; q++) if (lo[q] < hi[q]) { lo[q] -= 0.0007 * F.s; hi[q] += 0.0009 * F.s; }
    // a side's x runs outward; flip so the strips run along +x
    if (side < 0) { lo = Float32Array.from(lo).reverse(); hi = Float32Array.from(hi).reverse(); }
    // fit a smooth almond: its ends, a (tilted) middle line, and how far the
    // upper and lower edges reach from it
    var ks = [], kx = function (k) { return ex + ((k + 0.5) / NB * 2 - 1) * hwE; };
    for (var k2 = 0; k2 < NB; k2++) if (lo[k2] < hi[k2]) ks.push(k2);
    var xL = kx(ks[0]) - hwE / NB, xR = kx(ks[ks.length - 1]) + hwE / NB;
    var mxs = 0, mys = 0, sxx = 0, sxy = 0;
    ks.forEach(function (k) { var x = kx(k), y = (lo[k] + hi[k]) / 2; mxs += x; mys += y; });
    mxs /= ks.length; mys /= ks.length;
    ks.forEach(function (k) { var x = kx(k) - mxs, y = (lo[k] + hi[k]) / 2 - mys; sxx += x * x; sxy += x * y; });
    var slope = sxx > 0 ? Math.max(-0.35, Math.min(0.35, sxy / sxx)) : 0;
    var mid = ks.filter(function (k) { var u = (kx(k) - (xL + xR) / 2) / ((xR - xL) / 2); return Math.abs(u) < 0.5; });
    if (!mid.length) mid = ks;
    var hU = median(mid.map(function (k) { return hi[k] - (mys + slope * (kx(k) - mxs)); }));
    var hL = median(mid.map(function (k) { return (mys + slope * (kx(k) - mxs)) - lo[k]; }));
    return { xL: xL, xR: xR, cx: mxs, cy: mys, slope: slope, hU: Math.max(0.003 * F.s, hU), hL: Math.max(0.002 * F.s, hL) };
  }
  function surfaceLid(F, side) {
    var g = F.body.geometry, P = g.attributes.position, N = g.attributes.normal, idx = g.index ? g.index.array : null, s = F.s;
    var e = side > 0 ? F.eyeL : F.eyeR, ex = e[0], hwE = 0.022 * s, half = 0.0095 * s;
    var OL = (F.eyeOL && F.eyeOL[side]) || eyeOutline(F, side, ex, hwE, e[1], half);
    if (!OL) return null;
    var bot = e[1] - half, top = e[1] + half;
    var zMin = e[2] - 0.006 * s, pos = [], nrm = [], si = [], sw = [], tc = idx ? idx.length / 3 : P.count / 3, off = 0.0012 * s;
    var SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    var inBox = function (v) { return Math.abs(P.getX(v) - ex) < hwE * 1.15 && P.getY(v) > bot - 0.006 * s && P.getY(v) < top + 0.006 * s && P.getZ(v) > zMin; };
    for (var t = 0; t < tc; t++) {
      var a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      if (!(inBox(a) || inBox(b) || inBox(c))) continue;
      if (N && N.getZ(a) + N.getZ(b) + N.getZ(c) < -0.6) continue;
      [a, b, c].forEach(function (v) {
        var nx = N ? N.getX(v) : 0, ny = N ? N.getY(v) : 0, nz = N ? N.getZ(v) : 1;
        pos.push(P.getX(v) + nx * off, P.getY(v) + ny * off, P.getZ(v) + nz * off); nrm.push(nx, ny, nz);
        for (var cc = 0; cc < 4; cc++) { si.push(SI.array[v * 4 + cc]); sw.push(SW.array[v * 4 + cc]); }
      });
    }
    if (pos.length < 9) return null;
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    // skinned like the face under it, so it stays on the eye however the
    // head and neck turn
    geo.setAttribute("skinIndex", new THREE.Float32BufferAttribute(si, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    var U = { uShut: { value: 0 }, uLash: { value: 0.0015 * s }, uXL: { value: OL.xL }, uXR: { value: OL.xR }, uCX: { value: OL.cx }, uCY: { value: OL.cy },
      uSlope: { value: OL.slope }, uHU: { value: OL.hU }, uHL: { value: OL.hL } };
    var mat = new THREE.MeshStandardMaterial({ color: F.lid, roughness: 0.7, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = function (sh) {
      for (var k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = "varying vec3 vLP;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLP = position;");
      sh.fragmentShader = "varying vec3 vLP;\nuniform float uShut, uLash, uXL, uXR, uCX, uCY, uSlope, uHU, uHL;\n" + sh.fragmentShader.replace("#include <color_fragment>",
        "#include <color_fragment>\n" +
        "float u = (vLP.x - (uXL + uXR) * 0.5) / ((uXR - uXL) * 0.5);\n" +
        "if (abs(u) > 1.0) discard;\n" +
        "float cl = pow(max(0.0, cos(u * 1.5708)), 0.55);\n" +
        "float cy = uCY + uSlope * (vLP.x - uCX), hi = cy + uHU * cl, lo = cy - uHL * cl;\n" +
        "if (vLP.y > hi) discard;\n" +
        "float edge = hi - uShut * (hi - lo);\n" +
        "if (vLP.y < edge) discard;\n" +
        "float lt = clamp((vLP.y - edge) / uLash, 0.0, 1.0);\n" +
        "diffuseColor.rgb *= mix(0.32, 1.0, smoothstep(0.0, 1.0, lt));");
    };
    mat.customProgramCacheKey = function () { return "lvs-lid4"; };
    var m = new THREE.SkinnedMesh(geo, mat); m.frustumCulled = false; m.visible = false; m.userData.U = U; m.userData.noFace = true; m.userData.side = side;
    F.body.parent.add(m); m.bind(F.body.skeleton, F.body.bindMatrix);
    return m;
  }
  /* ---------- real eyes and an inner mouth for scans ----------
     Scans have their eyes and lips painted on. The skin is cut open inside
     each painted eye and between the lips (the body material drops those
     pixels), and behind the cuts sit eyeballs that look around, a dark
     socket, and a mouth with teeth and a tongue that move with the jaw. */
  // the front of the face as a list of triangles, to find the skin's depth
  function faceTris(F) {
    var g = F.body.geometry, P = g.attributes.position, idx = g.index ? g.index.array : null, s = F.s, out = [];
    var tc = idx ? idx.length / 3 : P.count / 3, zMin = F.nose[2] - 0.08 * s, y0 = F.chinY - 0.03 * s, y1 = F.browY + 0.04 * s;
    var inZ = function (v) { return P.getZ(v) > zMin && P.getY(v) > y0 && P.getY(v) < y1 && Math.abs(P.getX(v) - F.cx) < 0.085 * s; };
    for (var t = 0; t < tc; t++) {
      var a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      if (!(inZ(a) || inZ(b) || inZ(c))) continue;
      out.push(P.getX(a), P.getY(a), P.getZ(a), P.getX(b), P.getY(b), P.getZ(b), P.getX(c), P.getY(c), P.getZ(c));
    }
    return new Float32Array(out);
  }
  // the skin's depth seen straight on at (x, y): the most forward triangle there
  function surfAt(F, x, y) {
    var T = F.tris, best = -1e9;
    if (!T) return null;
    for (var i = 0; i < T.length; i += 9) {
      var x0 = T[i], y0 = T[i + 1], x1 = T[i + 3], y1 = T[i + 4], x2 = T[i + 6], y2 = T[i + 7];
      if ((x < x0 && x < x1 && x < x2) || (x > x0 && x > x1 && x > x2) || (y < y0 && y < y1 && y < y2) || (y > y0 && y > y1 && y > y2)) continue;
      var d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(d) < 1e-14) continue;
      var l0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d, l1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d, l2 = 1 - l0 - l1;
      if (l0 < -1e-5 || l1 < -1e-5 || l2 < -1e-5) continue;
      var z = l0 * T[i + 2] + l1 * T[i + 5] + l2 * T[i + 8];
      if (z > best) best = z;
    }
    return best > -1e8 ? best : null;
  }
  function mX(F) { return F.mcx !== undefined ? F.mcx : F.cx; }
  // the line where the lips meet: the darkest row of the painted mouth
  function lipSeam(F) {
    var g = F.body.geometry, P = g.attributes.position, uv = g.attributes.uv, idx = g.index ? g.index.array : null, s = F.s, read = F._read;
    if (!uv || !read) return F.mouthY;
    var y0 = F.mouthY - 0.006 * s, B = 0.0005 * s, nb = 40, sum = new Float32Array(nb), cnt = new Float32Array(nb), hx = F.mw * 0.3;
    var tc = idx ? idx.length / 3 : P.count / 3, sd = 12345;
    var rand = function () { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };   // the same answer every time
    for (var t = 0; t < tc; t++) {
      var a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      if (Math.abs(P.getY(a) - F.mouthY) > 0.02 * s || Math.abs(P.getX(a) - mX(F)) > F.mw || P.getZ(a) < F.mz - 0.015 * s) continue;
      for (var k = 0; k < 10; k++) {
        var r1 = rand(), r2 = rand(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; } var r0 = 1 - r1 - r2;
        var x = P.getX(a) * r0 + P.getX(b) * r1 + P.getX(c) * r2, y = P.getY(a) * r0 + P.getY(b) * r1 + P.getY(c) * r2, z = P.getZ(a) * r0 + P.getZ(b) * r1 + P.getZ(c) * r2;
        if (Math.abs(x - mX(F)) > hx || z < F.mz - 0.01 * s) continue;
        var bi = Math.floor((y - y0) / B); if (bi < 0 || bi >= nb) continue;
        var col = read(uv.getX(a) * r0 + uv.getX(b) * r1 + uv.getX(c) * r2, uv.getY(a) * r0 + uv.getY(b) * r1 + uv.getY(c) * r2);
        sum[bi] += 0.3 * col[0] + 0.59 * col[1] + 0.11 * col[2]; cnt[bi]++;
      }
    }
    // the darkest band near the lips (the line between them, or a dark
    // upper lip), then its lower edge: that is where the lips meet
    var L = new Float32Array(nb).fill(-1);
    for (var i = 1; i < nb - 1; i++) { var n = cnt[i - 1] + cnt[i] + cnt[i + 1]; if (n >= 6) L[i] = (sum[i - 1] + sum[i] + sum[i + 1]) / n; }
    var im = -1, bv = 1e9;
    for (var i2 = 0; i2 < nb; i2++) {
      if (L[i2] < 0) continue;
      var y2 = y0 + (i2 + 0.5) * B, v = L[i2] + 30 * Math.pow((y2 - (F.mouthY + 0.003 * s)) / (0.01 * s), 2);
      if (v < bv) { bv = v; im = i2; }
    }
    if (im < 0) return F.mouthY;
    var hiL = L[im];
    for (var i3 = im; i3 >= Math.max(0, im - 14); i3--) if (L[i3] > hiL) hiL = L[i3];
    var e = im;
    while (e - 1 >= 0 && L[e - 1] >= 0 && L[e - 1] < L[im] + 0.5 * (hiL - L[im])) e--;
    var best = y0 + e * B;
    return best;
  }
  // the front of the face follows the head bone alone, so the eyeballs and
  // the mouth inside stay exactly behind their openings as the neck bends
  function rigidFace(F) {
    var s = F.s, z0 = F.nose[2] - 0.07 * s;
    F.meshes.forEach(function (m) {
      var g = m.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
      var key = F.cx.toFixed(4) + "/" + F.nose[2].toFixed(4) + "/" + F.chinY.toFixed(4);
      if (SW._lvsRigid === key) return; SW._lvsRigid = key;
      var si = SI.array, sw = SW.array;
      for (var i = 0; i < P.count; i++) {
        var x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        var t = smooth01(F.chinY - 0.03 * s, F.chinY + 0.005 * s, y) * smooth01(0.085 * s, 0.065 * s, Math.abs(x - F.cx)) * smooth01(z0, z0 + 0.015 * s, z);
        if (t <= 0) continue;
        var o = i * 4, slot = -1, mn = 0, tot = 0;
        for (var c = 0; c < 4; c++) { sw[o + c] *= (1 - t); if (si[o + c] === 2) slot = c; }
        if (slot < 0) { mn = 1e9; for (var c2 = 0; c2 < 4; c2++) if (sw[o + c2] < mn) { mn = sw[o + c2]; slot = c2; } si[o + slot] = 2; sw[o + slot] = 0; }
        sw[o + slot] += t;
        for (var c3 = 0; c3 < 4; c3++) tot += sw[o + c3];
        if (tot > 0) for (var c4 = 0; c4 < 4; c4++) sw[o + c4] /= tot;
      }
      SI.needsUpdate = true; SW.needsUpdate = true;
    });
  }
  // decide whether this face gets real openings, and get them ready
  function prepHoles(F) {
    if (!F.surfLids || !F._read) return;
    var s = F.s, OL = {}, auto = false;
    F.tris = faceTris(F);
    var cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
    if (F.tris.length < 9 * 20) F._dark = null;     // the face was not found: openings only once placed by hand
    if (F._dark && F._dark.pts) {
      [1, -1].forEach(function (sd) { var e = sd > 0 ? F.eyeL : F.eyeR; OL[sd] = eyeOutline(F, sd, e[0], 0.022 * s, e[1], 0.0095 * s); });
      var ok = function (o) { var w = o && o.xR - o.xL; return o && w > 0.014 * s && w < 0.06 * s && o.hU + o.hL > 0.004 * s; };
      if (ok(OL[1]) && ok(OL[-1])) {
        // the painted outlines pick up lashes, liner and shadow, so the cut is
        // made to a person's proportions instead: centred on the painted eye,
        // the same size for both eyes, mirrored tilt, heights within bounds
        var wd = cl(Math.min(OL[1].xR - OL[1].xL, OL[-1].xR - OL[-1].xL), 0.024 * s, 0.031 * s);
        var hU = cl((OL[1].hU + OL[-1].hU) / 2, 0.0042 * s, 0.0062 * s), hL = cl((OL[1].hL + OL[-1].hL) / 2, 0.0034 * s, 0.0052 * s);
        var tilt = cl((OL[1].slope - OL[-1].slope) / 2, -0.15, 0.2);
        [1, -1].forEach(function (sd) {
          var e = sd > 0 ? F.eyeL : F.eyeR, o = OL[sd], mid = (o.xL + o.xR) / 2, sp = eyeSpan(F, sd, e);
          // the middle of the painted eye (whites and iris together: a painted
          // eye may look to one side), else the iris
          var x = sp ? F.cx + sd * (sp[0] + sp[1]) / 2 : (Math.abs(mid - e[0]) < 0.004 * s ? (mid + e[0]) / 2 : e[0]);
          e[0] = x;
          var y = Math.abs(o.cy - e[1]) < 0.003 * s ? (o.cy + e[1]) / 2 : e[1];
          // the whites mark the eye's middle line best (dark make-up round
          // the eye pulls the other measures up or down)
          var D = F._dark, wy = [];
          D.pts.forEach(function (p) {
            if (p[5] === sd && Math.abs(p[0] - (x - F.cx) * sd) < wd * 0.45 && Math.abs(p[1] - e[1]) < 0.008 * s && p[2] > D.ref * 1.15 && p[4] < 0.18 * p[2] + 10) wy.push(p[1]);
          });
          if (wy.length >= 6) y = 0.7 * median(wy) + 0.3 * e[1];
          e[1] = y;
          OL[sd] = { xL: x - wd / 2, xR: x + wd / 2, cx: x, cy: y, slope: tilt * sd, hU: hU, hL: hL };
        });
        auto = true;
      }
    }
    if (!auto) [1, -1].forEach(function (sd) {    // a starting point for the Face Studio
      var e = sd > 0 ? F.eyeL : F.eyeR;
      OL[sd] = { xL: e[0] - 0.014 * s, xR: e[0] + 0.014 * s, cx: e[0], cy: e[1], slope: 0, hU: 0.005 * s, hL: 0.0042 * s };
    });
    F.eyeOL = OL;
    // the jaw turns about a hinge well behind the lips, so the mouth opens a
    // proper amount whatever the depth of the face measured
    var mz2 = surfAt(F, mX(F), F.mouthY); if (mz2 !== null && mz2 > F.nose[2] - 0.06 * s) F.mz = mz2;
    F.pivot[2] = Math.min(F.pivot[2], F.mz - 0.075 * s);
    F.seamY = lipSeam(F);
    // the expressions' mouth shapes follow the lips' real meeting line too
    if (Math.abs(F.seamY - F.mouthY) > 0.002 * s) { F.mouthY = F.seamY; var mz3 = surfAt(F, mX(F), F.seamY); if (mz3 !== null && mz3 > F.nose[2] - 0.06 * s) F.mz = mz3; }
    F.holeMW = F.mw * 0.46;
    var c1 = irisColour(F, holeAlmond(OL[1])), c2 = irisColour(F, holeAlmond(OL[-1]));
    var sat = function (c) { return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]); };
    F.icol = sat(c1) >= sat(c2) ? c1 : c2;     // the more coloured read (a highlight or shadow greys one out)
    F.holesPossible = true;
    F.holes = auto;
    F.auto = { OL: { 1: Object.assign({}, OL[1]), "-1": Object.assign({}, OL[-1]) }, seamY: F.seamY, mcx: mX(F), holeMW: F.holeMW, icol: F.icol.slice(), holes: auto };
    if (auto) { var lc0 = lidSample(F, OL); if (lc0) F.lid.copy(lc0); }   // skin right under the found eyes
    F.frame0 = getFrame(F); F.lid0 = F.lid.clone();
  }
  // the eyelids' colour: plain skin just under the eyes (above them there is
  // often eyeshadow, a crease or the brows)
  function lidSample(F, OL) {
    var g = F.body.geometry, P = g.attributes.position, uv = g.attributes.uv, read = F._read, s = F.s;
    if (!read || !uv) return null;
    var cs = [];
    [1, -1].forEach(function (sd) {
      var o = OL[sd], y1 = o.cy - o.hL - 0.006 * s, y0 = o.cy - o.hL - 0.016 * s, z0 = Math.max(F.eyeL[2], F.eyeR[2]) - 0.012 * s;
      for (var i = 0; i < P.count; i++) {
        var x = P.getX(i), y = P.getY(i);
        if (x < o.xL || x > o.xR || y < y0 || y > y1 || P.getZ(i) < z0) continue;
        cs.push(read(uv.getX(i), uv.getY(i)));
      }
    });
    if (cs.length < 3) return null;
    var c = new THREE.Color(median(cs.map(function (q) { return q[0]; })) / 255 * 0.94, median(cs.map(function (q) { return q[1]; })) / 255 * 0.92, median(cs.map(function (q) { return q[2]; })) / 255 * 0.92);
    if (c.convertSRGBToLinear) c.convertSRGBToLinear();
    return c;
  }
  /* ---------- the face placed by hand: three points ----------
     When the face was found in the wrong place (a big hairstyle, a hat, an
     odd scan), the Face Studio asks for three taps: each eye and the line
     where the lips meet. The whole face is laid out again from them. */
  var FRAME = ["s", "cx", "mcx", "nose", "eyeL", "eyeR", "eyeY", "ipd", "browY", "mouthY", "mw", "mz", "chinY", "pivot", "tris", "eyeR_"];
  function getFrame(F) {
    var o = {};
    FRAME.forEach(function (k) { var v = F[k]; o[k] = Array.isArray(v) ? v.slice() : v; });
    return o;
  }
  function setFrame(F, o) { FRAME.forEach(function (k) { var v = o[k]; F[k] = Array.isArray(v) ? v.slice() : v; }); }
  function framePts(F, P) {
    var L = P.L, R = P.R, M = P.M;
    var ipd = Math.hypot(L[0] - R[0], L[1] - R[1]), s = Math.max(0.6, Math.min(1.6, ipd / 0.062));
    F.s = s; F.ipd = ipd;
    F.cx = (L[0] + R[0]) / 2; F.mcx = M[0];
    F.eyeY = (L[1] + R[1]) / 2; F.browY = F.eyeY + 0.022 * s;
    F.mouthY = M[1]; F.mw = 0.05 * s;
    F.chinY = M[1] - 0.043 * s;
    F.nose = [F.cx, M[1] + 0.029 * s, Math.max(L[2], R[2], M[2]) + 0.012 * s];
    F.tris = faceTris(F);
    var nz = surfAt(F, F.cx, F.nose[1]); if (nz !== null) F.nose[2] = Math.max(nz, M[2]);
    F.tris = faceTris(F);
    F.mz = M[2];
    F.pivot = [M[0], M[1] + 0.012 * s, Math.min(F.nose[2] - 0.09 * s, M[2] - 0.075 * s)];
    F.eyeR_ = 0.0122 * s;
    var OL = {};
    [[1, L], [-1, R]].forEach(function (q) {
      var e = q[1];
      OL[q[0]] = { xL: e[0] - 0.014 * s, xR: e[0] + 0.014 * s, cx: e[0], cy: e[1], slope: 0, hU: 0.005 * s, hL: 0.0042 * s };
    });
    // the left eye is the one on the +x side; taps in the other order are swapped
    if (L[0] < R[0]) { var t = OL[1]; OL[1] = OL[-1]; OL[-1] = t; }
    F.eyeL = [OL[1].cx, OL[1].cy, Math.max(L[2], R[2]) - 0.01 * s];
    F.eyeR = [OL[-1].cx, OL[-1].cy, Math.max(L[2], R[2]) - 0.01 * s];
    var icol = F.auto.icol, lc = lidSample(F, OL);
    if (lc) F.lid.copy(lc);
    if (F._read) {
      var c1 = irisColour(F, holeAlmond(OL[1])), c2 = irisColour(F, holeAlmond(OL[-1]));
      var sat = function (c) { return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]); };
      icol = sat(c1) >= sat(c2) ? c1 : c2;
    }
    return { OL: OL, seamY: M[1], mcx: M[0], holeMW: F.mw * 0.46, icol: icol, holes: true };
  }
  // where a tap on the screen lands on the body, in the meshes' own space
  function pickFace(rig, x, y) {
    var F = rig && rig._face, st = LVS.State.state, cam = st.camera, cv = st.renderer && st.renderer.domElement;
    if (!F || !F.body || !cam || !cv) return null;
    var rc = cv.getBoundingClientRect();
    var ndc = new THREE.Vector2((x - rc.left) / rc.width * 2 - 1, -((y - rc.top) / rc.height) * 2 + 1);
    var ray = new THREE.Raycaster(); ray.setFromCamera(ndc, cam);
    var hb = rig.bones[2];
    var M = new THREE.Matrix4().multiplyMatrices(hb.matrixWorld, F.body.skeleton.boneInverses[2]).multiply(F.body.bindMatrix);
    var Mi = inv4(M), o = ray.ray.origin.clone().applyMatrix4(Mi), d = ray.ray.origin.clone().add(ray.ray.direction).applyMatrix4(Mi).sub(o).normalize();
    var g = F.body.geometry, P = g.attributes.position, idx = g.index ? g.index.array : null, tc = idx ? idx.length / 3 : P.count / 3;
    var a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), r = new THREE.Ray(o, d), hit = new THREE.Vector3(), best = null, bt = 1e9;
    for (var t = 0; t < tc; t++) {
      var i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1); c.fromBufferAttribute(P, i2);
      if (r.intersectTriangle(a, b, c, false, hit)) { var dd = hit.distanceTo(o); if (dd < bt) { bt = dd; best = [hit.x, hit.y, hit.z]; } }
    }
    return best;
  }
  /* ---------- hand tuning (the Face Studio, js/06h-facestudio.js) ----------
     A tune is kept per model: eyes moved, sized and tilted, the mouth moved
     and widened, the iris colour and size, the eyeballs' depth, and whether
     the real openings are used at all. */
  function faceKey(F) { return "lvs-face-" + F.body.geometry.attributes.position.count + "-" + Math.round((F.top - F.neckY) * 1e4); }
  function loadTune(F) { try { return JSON.parse(localStorage.getItem(faceKey(F)) || "null"); } catch (e) { return null; } }
  function applyTune(F, T) {
    var A = F.auto; if (!A) return;
    T = T || {};
    setFrame(F, F.frame0); if (F.lid0) F.lid.copy(F.lid0);
    if (T.pts && T.pts.L && T.pts.R && T.pts.M) A = framePts(F, T.pts);   // placed by hand
    if (T.lid) { F.lid.set(T.lid); if (F.lid.convertSRGBToLinear) F.lid.convertSRGBToLinear(); }
    var s = F.s, mm = 0.001 * s;
    F.tune = T;
    F.holes = T.holes === undefined ? A.holes : !!T.holes;
    [1, -1].forEach(function (sd) {
      var o = A.OL[sd], e = (T.eyes && T.eyes[sd > 0 ? "L" : "R"]) || {};
      var mid = (o.xL + o.xR) / 2 + sd * (e.dx || 0) * mm, hw = (o.xR - o.xL) / 2 * (e.w || 1), y = o.cy + (e.dy || 0) * mm;
      F.eyeOL[sd] = { xL: mid - hw, xR: mid + hw, cx: mid, cy: y, slope: o.slope + sd * Math.tan((e.tilt || 0) * Math.PI / 180), hU: o.hU * (e.h || 1), hL: o.hL * (e.h || 1) };
      var E = sd > 0 ? F.eyeL : F.eyeR; E[0] = mid; E[1] = y;
    });
    var M = T.mouth || {};
    F.mcx = A.mcx + (M.dx || 0) * mm; F.seamY = A.seamY + (M.dy || 0) * mm; F.holeMW = A.holeMW * (M.w || 1);
    F.icol = T.iris ? [parseInt(T.iris.substr(1, 2), 16), parseInt(T.iris.substr(3, 2), 16), parseInt(T.iris.substr(5, 2), 16)] : A.icol;
    F.irisK = T.irisK || 1; F.eyeDepth = (T.depth || 0) * mm;
    F.mouthDepth = ((T.mouth && T.mouth.depth) || 0) * mm; F.teethOn = !(T.mouth && T.mouth.teeth === false);
    F.tTune = T.tongue || null; F.tKey = "";
  }
  // how far a painted eye reaches across: the run of whites, iris and
  // lashes along its middle row that holds the iris
  function eyeSpan(F, sd, e) {
    var D = F._dark, s = F.s, ref = D.ref, B = 0.0015 * s, x0 = 0.009 * s, nb = Math.ceil((0.075 * s - x0) / B);
    var n = new Float32Array(nb), k = new Float32Array(nb);
    D.pts.forEach(function (p) {
      if (p[5] !== sd || Math.abs(p[1] - e[1]) > 0.0035 * s) return;
      var bi = Math.floor((p[0] - x0) / B); if (bi < 0 || bi >= nb) return;
      n[bi]++;
      if (p[2] < ref * 0.4 || (p[2] > ref * 1.15 && p[4] < 0.18 * p[2] + 10)) k[bi]++;
    });
    var on = function (b) { return b >= 0 && b < nb && n[b] >= 3 && k[b] / n[b] >= 0.3; };
    var st = Math.floor((Math.abs(e[0] - F.cx) - x0) / B), b0 = -1;
    for (var d = 0; d <= 3 && b0 < 0; d++) { if (on(st - d)) b0 = st - d; else if (on(st + d)) b0 = st + d; }
    if (b0 < 0) return null;
    var a = b0, b = b0;
    while (on(a - 1) || (on(a - 2) && a - 2 >= 0)) a -= on(a - 1) ? 1 : 2;
    while (on(b + 1) || (on(b + 2) && b + 2 < nb)) b += on(b + 1) ? 1 : 2;
    var lo = x0 + a * B, hi = x0 + (b + 1) * B;
    if (hi - lo < 0.016 * s || hi - lo > 0.048 * s) return null;
    return [lo, hi];
  }
  // the cut inside a painted eye: a little inside its outline, so the
  // painted lashes stay on the skin round it
  function holeAlmond(OL) {
    var m = (OL.xL + OL.xR) / 2, h = (OL.xR - OL.xL) / 2 * 0.92;
    return { xL: m - h, xR: m + h, cx: OL.cx, cy: OL.cy, slope: OL.slope, hU: OL.hU * 0.7, hL: OL.hL * 0.72 };
  }
  function holeIn(A, x, y) {
    if (x <= A.xL || x >= A.xR) return false;
    return y < almondY(A, x, true) && y > almondY(A, x, false);
  }
  function almondY(A, x, up) {
    var u = (x - (A.xL + A.xR) / 2) / ((A.xR - A.xL) / 2), cl = Math.pow(Math.max(0, Math.cos(u * Math.PI / 2)), 0.55);
    return A.cy + A.slope * (x - A.cx) + (up ? A.hU : -A.hL) * cl;
  }

  // the body material: drop the skin inside the eye cuts, and between the
  // lips as far as the jaw has opened them
  var HOLE_V = "varying vec3 vFaceR;\nvarying vec3 vFaceM;\n";
  var HOLE_F = HOLE_V + "uniform vec4 uHEL, uHER, uHM;\nuniform vec3 uHEL2, uHER2;\nuniform float uHEZ, uHMZ, uHOpen;\n" +
    "bool lvsAlm(vec3 p, vec4 a, vec3 b) {\n float u = (p.x - (a.x + a.y) * 0.5) / ((a.y - a.x) * 0.5);\n if (abs(u) >= 1.0) return false;\n" +
    " float cl = pow(max(0.0, cos(u * 1.5708)), 0.55);\n float cy = a.w + b.x * (p.x - a.z);\n return p.y < cy + b.y * cl && p.y > cy - b.z * cl;\n}\n";
  var HOLE_CUT = "if (vFaceR.z > uHEZ && (lvsAlm(vFaceR, uHEL, uHEL2) || lvsAlm(vFaceR, uHER, uHER2))) discard;\n" +
    "if (uHOpen > 0.0 && vFaceR.z > uHMZ) { float mu = (vFaceM.x - uHM.x) / uHM.z;\n" +
    "  if (abs(mu) < 1.0) { float op = uHOpen * pow(1.0 - mu * mu, 0.6); if (vFaceM.y < uHM.y + uHM.w && vFaceM.y > uHM.y - op) discard; } }\n";
  function holeUniforms(F) {
    var s = F.s, A = holeAlmond(F.eyeOL[1]), B = holeAlmond(F.eyeOL[-1]);
    var ez = Math.min(F.eyeL[2], F.eyeR[2]) - 0.006 * s;
    return {
      uHEL: { value: new THREE.Vector4(A.xL, A.xR, A.cx, A.cy) }, uHEL2: { value: new THREE.Vector3(A.slope, A.hU, A.hL) },
      uHER: { value: new THREE.Vector4(B.xL, B.xR, B.cx, B.cy) }, uHER2: { value: new THREE.Vector3(B.slope, B.hU, B.hL) },
      uHM: { value: new THREE.Vector4(mX(F), F.seamY, F.holeMW, 0.0003 * s) },
      uHEZ: { value: ez }, uHMZ: { value: F.mz - 0.016 * s }, uHOpen: { value: 0 }
    };
  }
  // (re)patch a mesh's material; an outfit change can swap or re-patch it,
  // so this is checked every frame
  function holeMat(F, m) {
    var arr = Array.isArray(m.material), mats = arr ? m.material.slice() : [m.material], changed = false;
    for (var i = 0; i < mats.length; i++) {
      var mt = mats[i]; if (!mt) continue;
      var own = mt.userData.lvsHoleOwner;
      if (own && own !== m.uuid) {      // shared with someone else: this face gets its own copy
        var n = mt.clone(); n.onBeforeCompile = mt.onBeforeCompile; n.customProgramCacheKey = mt.customProgramCacheKey;
        mats[i] = mt = n; changed = true;
      }
      mt.userData.lvsHoleOwner = m.uuid;
      if (mt.onBeforeCompile === mt._lvsHoleFn) continue;
      var prev = mt.onBeforeCompile, pk = mt.customProgramCacheKey, U = F.holeU;
      var fn = (function (prev, U) {
        return function (sh, r) {
          if (prev) prev.call(this, sh, r);
          for (var k in U) sh.uniforms[k] = U[k];
          if (sh.vertexShader.indexOf("vFaceR") >= 0) return;
          sh.vertexShader = HOLE_V + sh.vertexShader.replace("#include <morphtarget_vertex>", "#include <morphtarget_vertex>\nvFaceR = position; vFaceM = transformed;");
          sh.fragmentShader = HOLE_F + sh.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + HOLE_CUT);
        };
      })(prev, U);
      var key = (function (pk, mt) { return function () { return (pk ? pk.call(mt) : "") + "|lvs-hole1"; }; })(pk, mt);
      mt.onBeforeCompile = fn; mt._lvsHoleFn = fn;
      mt.customProgramCacheKey = key;
      mt.needsUpdate = true;
    }
    if (changed) m.material = arr ? mats : mats[0];
  }

  // the colour of the painted iris
  function irisColour(F, A) {
    var g = F.body.geometry, P = g.attributes.position, uv = g.attributes.uv, idx = g.index ? g.index.array : null, read = F._read, s = F.s;
    var e = [(A.xL + A.xR) / 2, A.cy], pts = [], tc = idx ? idx.length / 3 : P.count / 3, rr = (A.xR - A.xL) * 0.22;
    for (var t = 0; t < tc; t++) {
      var a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      if (Math.abs(P.getX(a) - e[0]) > 0.012 * s || Math.abs(P.getY(a) - e[1]) > 0.012 * s || P.getZ(a) < F.eyeL[2] - 0.01 * s) continue;
      for (var k = 0; k < 10; k++) {
        var r1 = rnd(), r2 = rnd(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; } var r0 = 1 - r1 - r2;
        var x = P.getX(a) * r0 + P.getX(b) * r1 + P.getX(c) * r2, y = P.getY(a) * r0 + P.getY(b) * r1 + P.getY(c) * r2;
        if (Math.hypot(x - e[0], y - e[1]) > rr) continue;
        pts.push(read(uv.getX(a) * r0 + uv.getX(b) * r1 + uv.getX(c) * r2, uv.getY(a) * r0 + uv.getY(b) * r1 + uv.getY(c) * r2));
      }
    }
    var col = [70, 45, 30];
    if (pts.length > 8) {
      // the iris ring: the darker half, without the pupil's near-black
      pts.forEach(function (p) { p.l = 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2]; });
      pts.sort(function (p, q) { return p.l - q.l; });
      var ring = pts.slice(Math.floor(pts.length * 0.15), Math.floor(pts.length * 0.55));
      if (ring.length) col = [0, 1, 2].map(function (j) { return median(ring.map(function (p) { return p[j]; })); });
    }
    // lift very dark eyes a little so the iris still reads against the pupil
    var l = 0.3 * col[0] + 0.59 * col[1] + 0.11 * col[2];
    // a nearly grey read (shadow, a dark scan) is taken as brown, the most
    // likely colour, rather than lifted into an odd blue or violet
    if (Math.max(col[0], col[1], col[2]) - Math.min(col[0], col[1], col[2]) < 22) col = [0, 1, 2].map(function (j) { return col[j] * 0.4 + l * [1.25, 0.92, 0.66][j] * 0.6; });
    if (l < 70) { var f = 70 / Math.max(8, l); col = col.map(function (v) { return Math.min(255, v * Math.min(2.6, f)); }); }
    return col;
  }
  function eyeTexture(col, ang) {
    var W = 256, H = 128, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var c = cv.getContext("2d"), px = H / Math.PI;
    // the white, a little darker towards the back
    var sg = c.createRadialGradient(64, 64, 4, 64, 64, 120);
    sg.addColorStop(0, "#d6ccc1"); sg.addColorStop(0.3, "#c3b4a8"); sg.addColorStop(0.6, "#9c8276"); sg.addColorStop(1, "#6e5650");
    c.fillStyle = sg; c.fillRect(0, 0, W, H);
    // the upper lid's shadow on the top of the eye
    var R0 = ang * px, lg = c.createLinearGradient(0, 64 - R0 * 1.6, 0, 64 - R0 * 0.2);
    lg.addColorStop(0, "rgba(60,35,28,0.75)"); lg.addColorStop(1, "rgba(60,35,28,0)");
    c.fillStyle = lg; c.fillRect(0, 0, W, 64 - R0 * 0.2);
    var R = ang * px, rgb = function (k, a) { return "rgba(" + Math.round(Math.min(255, col[0] * k)) + "," + Math.round(Math.min(255, col[1] * k)) + "," + Math.round(Math.min(255, col[2] * k)) + "," + (a === undefined ? 1 : a) + ")"; };
    var ig = c.createRadialGradient(64, 64, R * 0.3, 64, 64, R);
    ig.addColorStop(0, rgb(1.35)); ig.addColorStop(0.7, rgb(1.0)); ig.addColorStop(0.9, rgb(0.6)); ig.addColorStop(1, rgb(0.3));
    c.fillStyle = ig; c.beginPath(); c.arc(64, 64, R, 0, Math.PI * 2); c.fill();
    // fibres
    for (var i = 0; i < 48; i++) {
      var a = i / 48 * Math.PI * 2 + Math.random() * 0.05, k = i % 2 ? 1.45 : 0.7;
      c.strokeStyle = rgb(k, 0.35); c.lineWidth = 0.8;
      c.beginPath(); c.moveTo(64 + Math.cos(a) * R * 0.45, 64 + Math.sin(a) * R * 0.45); c.lineTo(64 + Math.cos(a) * R * 0.88, 64 + Math.sin(a) * R * 0.88); c.stroke();
    }
    c.fillStyle = "#070505"; c.beginPath(); c.arc(64, 64, R * 0.42, 0, Math.PI * 2); c.fill();
    var tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 4;
    return tx;
  }
  function addEyes(F, g) {
    var s = F.s;
    F.eyes = [];
    var icol = F.icol || [70, 45, 30];
    [1, -1].forEach(function (sd) {
      var A = holeAlmond(F.eyeOL[sd]), mx = (A.xL + A.xR) / 2, hw = (A.xR - A.xL) / 2;
      var my = (almondY(A, mx, true) + almondY(A, mx, false)) / 2;
      var sz = surfAt(F, mx, my); if (sz === null) sz = (sd > 0 ? F.eyeL : F.eyeR)[2] + 0.01 * s;
      var r = Math.max(0.0105 * s, hw * 1.02), sx = 1.1, sz2 = 0.82;
      var C = new THREE.Vector3(mx, my, sz - r * sz2 - 0.0012 * s);
      // sink it until it is behind the skin all round the cut (deep-set
      // eyes curve back fast at the corners), so no white shows outside
      var push = 0;
      for (var gy = -1; gy <= 1; gy += 0.25) for (var gx = -1; gx <= 1; gx += 0.125) {
        var px = mx + gx * hw * 1.35, py = my + gy * (A.hU + A.hL) * 0.85;
        if (holeIn(A, px, py)) continue;
        var qx = (px - C.x) / (r * sx), qy = (py - C.y) / r, q2 = qx * qx + qy * qy;
        if (q2 >= 1) continue;
        var bz = C.z + r * sz2 * Math.sqrt(1 - q2), kz = surfAt(F, px, py);
        if (kz !== null && bz > kz - 0.0006 * s) push = Math.max(push, bz - kz + 0.0006 * s);
      }
      C.z -= Math.min(push, r * 0.6);
      C.z += F.eyeDepth || 0;
      var irisR = (A.xR - A.xL) / 0.92 * 0.2 * (F.irisK || 1), ang = Math.asin(Math.min(0.85, irisR / (r * sx)));
      var mat = new THREE.MeshStandardMaterial({ map: eyeTexture(icol, ang), roughness: 0.22, metalness: 0 });
      var outer = new THREE.Group(); outer.position.copy(C); outer.scale.set(sx, 1, sz2);
      var ball = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), mat);
      ball.rotation.order = "YXZ"; ball.frustumCulled = false;
      outer.add(ball); g.add(outer);
      // the socket: a dark funnel from just under the skin round the cut
      // back to behind the eyeball, so nothing inside the head shows
      var N = 28, pos = [], ap = [mx, my, C.z - r * sz2 * 0.9];
      pos.push(ap[0], ap[1], ap[2]);
      for (var i = 0; i < N; i++) {
        var a = i / N * Math.PI * 2, u = Math.cos(a), x = mx + u * hw * 1.14;
        var yU = almondY(A, x, true), yL = almondY(A, x, false), ym = (yU + yL) / 2, hh = Math.max(0.0012 * s, (Math.sin(a) > 0 ? yU - ym : ym - yL) * 1.3);
        var y = ym + Math.sin(a) * hh;
        var z = surfAt(F, x, y); if (z === null) z = C.z + r * 0.5;
        pos.push(x, y, z - 0.0009 * s);
      }
      var ix = []; for (var j = 0; j < N; j++) ix.push(0, 1 + j, 1 + (j + 1) % N);
      var sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(ix);
      var sock = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x170b0a, side: THREE.DoubleSide }));
      sock.frustumCulled = false; g.add(sock);
      F.eyes.push({ ball: ball, c: C });
    });
  }
  // a mesh on the head group with the jaw's own shape as its one morph
  function jawMesh(F, geo, mat, moves) {
    var P = geo.attributes.position, d = new Float32Array(P.count * 3), tmp = [0, 0, 0];
    // everything inside stays behind the skin
    for (var c = 0; c < P.count; c++) { var kz = surfAt(F, P.getX(c), P.getY(c)); if (kz !== null && P.getZ(c) > kz - 0.001 * F.s) P.setZ(c, kz - 0.001 * F.s); }
    if (geo.attributes.normal) geo.computeVertexNormals();
    if (moves) for (var i = 0; i < P.count; i++) {
      shapeAt(F, "jaw", P.getX(i), P.getY(i), P.getZ(i), tmp);
      d[i * 3] = tmp[0]; d[i * 3 + 1] = tmp[1]; d[i * 3 + 2] = tmp[2];
    }
    geo.morphAttributes.position = [new THREE.Float32BufferAttribute(d, 3)];
    geo.morphTargetsRelative = true;
    mat.morphTargets = true;
    var m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.updateMorphTargets();
    return m;
  }
  var teethTx = null;
  function teethTexture() {
    if (teethTx) return teethTx;
    var cv = document.createElement("canvas"); cv.width = 256; cv.height = 64;
    var c = cv.getContext("2d");
    c.fillStyle = "#e6dfd2"; c.fillRect(0, 0, 256, 64);
    for (var i = 0; i <= 12; i++) {       // gaps between teeth, wider at the gum
      var x = i / 12 * 256;
      var gr = c.createLinearGradient(x - 4, 0, x + 4, 0); gr.addColorStop(0, "rgba(120,100,90,0)"); gr.addColorStop(0.5, "rgba(120,100,90,0.55)"); gr.addColorStop(1, "rgba(120,100,90,0)");
      c.fillStyle = gr; c.fillRect(x - 4, 0, 8, 64);
    }
    var gg = c.createLinearGradient(0, 0, 0, 64); gg.addColorStop(0, "#b4595f"); gg.addColorStop(0.22, "#c97c80"); gg.addColorStop(0.3, "rgba(230,223,210,0)");
    c.fillStyle = gg; c.fillRect(0, 0, 256, 64);
    teethTx = new THREE.CanvasTexture(cv);
    teethTx.colorSpace = THREE.SRGBColorSpace;
    return teethTx;
  }
  function addInnerMouth(F, g) {
    var s = F.s, sy = F.seamY, cx = mX(F), hm = F.holeMW, NX = 16, R = hm * 1.12;
    // how deep the lips are along their seam
    var zs = [];
    for (var i = 0; i <= NX; i++) {
      var x = cx + (i / NX * 2 - 1) * R, z = surfAt(F, x, sy);
      zs.push(z === null ? F.mz - Math.pow((x - cx) / (F.mw * 0.5), 2) * 0.01 * s : z);
    }
    var md = F.mouthDepth || 0;      // the Face Studio's in/out for the inside of the mouth
    var zsm = zs.map(function (z, i) { return Math.min(z, (zs[Math.max(0, i - 1)] + z + zs[Math.min(NX, i + 1)]) / 3); });
    var zc = zsm[NX / 2];
    F.inner = [];
    // a band of teeth following the lips' curve; gum at the top (upper) or bottom (lower)
    var band = function (yTop, yBot, back, flip) {
      var pos = [], uvs = [], ix = [];
      for (var i = 0; i <= NX; i++) {
        var u = i / NX * 2 - 1, x = cx + u * R, z = zsm[i] - back - u * u * 0.002 * s;
        // behind the skin over the band's whole height (the fold under the
        // lower lip sits deeper than the lips)
        for (var yy = 0; yy <= 6; yy++) for (var xx = -1; xx <= 1; xx++) {
          var kz = surfAt(F, x + xx * 0.002 * s, yBot - 0.002 * s + (yTop - yBot + 0.003 * s) * yy / 6);
          if (kz !== null) z = Math.min(z, kz - back * 0.8);
        }
        pos.push(x, yTop, z, x, yBot, z - 0.0006 * s);
        uvs.push(i / NX * 0.75 + 0.125, flip ? 0 : 1, i / NX * 0.75 + 0.125, flip ? 1 : 0);
        if (i < NX) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      var bg = new THREE.BufferGeometry();
      bg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      bg.setIndex(ix); bg.computeVertexNormals();
      return bg;
    };
    var tMat = function () { return new THREE.MeshStandardMaterial({ map: teethTexture(), roughness: 0.5, metalness: 0, side: THREE.DoubleSide, color: 0xb3aaa0 }); };
    // the inside: a dark hollow behind the lips, its floor drops with the jaw
    var cav = new THREE.SphereGeometry(1, 20, 14), CP = cav.attributes.position, cols = [];
    for (var k = 0; k < CP.count; k++) {
      var px = CP.getX(k), py = CP.getY(k), pz = CP.getZ(k);
      CP.setXYZ(k, cx + px * hm * 1.2, sy - 0.003 * s + py * 0.0095 * s, zc - 0.021 * s + pz * 0.017 * s + md);
      var dk = 0.35 + 0.65 * Math.max(0, pz);
      cols.push(0.2 * dk + 0.04, 0.05 * dk + 0.01, 0.055 * dk + 0.012);
    }
    cav.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    var cavM = jawMesh(F, cav, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }), true);
    g.add(cavM); F.inner.push(cavM);
    if (F.teethOn) {
      var up = jawMesh(F, band(sy + 0.0035 * s, sy - 0.0026 * s, Math.max(0.0015 * s, 0.0048 * s - md), false), tMat(), false);
      var lo = jawMesh(F, band(sy - 0.0098 * s, sy - 0.0032 * s, Math.max(0.0025 * s, 0.006 * s - md), true), tMat(), true);
      g.add(up); g.add(lo); F.inner.push(up, lo);
    }
    // the tongue: a soft mound behind the lower teeth
    var tg = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), TP = tg.attributes.position;
    for (var q = 0; q < TP.count; q++) TP.setXYZ(q, cx + TP.getX(q) * hm * 0.85, sy - 0.0085 * s + TP.getY(q) * 0.0042 * s, zc - 0.016 * s + TP.getZ(q) * 0.011 * s + md);
    tg.computeVertexNormals();
    var tongue = jawMesh(F, tg, new THREE.MeshStandardMaterial({ color: 0x8a3a44, roughness: 0.5, metalness: 0 }), true);
    g.add(tongue); F.inner.push(tongue); F.mound = tongue;
    var d = [0, 0, 0]; shapeAt(F, "jaw", cx, sy - 0.003 * s, F.mz, d);
    F.jawDropH = Math.max(0.004 * s, -d[1]);
  }
  // where the eyes look: a point in the world (or nowhere), plus small
  // quick glances of their own
  var _v = null, _mi = null;
  function gaze(F, dt, look) {
    if (!_v) { _v = new THREE.Vector3(); _mi = new THREE.Matrix4(); }
    var G = F.gz || (F.gz = { yaw: [0, 0], pit: [0, 0], t: 0.4, oy: 0, op: 0 });
    G.t -= dt;
    if (G.t < 0) { G.t = 0.5 + Math.random() * 2.3; G.oy = (Math.random() - 0.5) * (look ? 0.07 : 0.34); G.op = (Math.random() - 0.5) * (look ? 0.04 : 0.14); }
    if (look) { F.parts.updateWorldMatrix(true, false); _mi.copy(F.parts.matrixWorld); if (_mi.invert) _mi.invert(); else _mi.getInverse(F.parts.matrixWorld); _v.copy(look).applyMatrix4(_mi); }
    var k = Math.min(1, dt * 24), ov = preview && preview.eyeYaw !== undefined && F.isPlayer;
    F.eyes.forEach(function (e, i) {
      var ty = ov ? preview.eyeYaw : G.oy, tp = ov ? preview.eyePitch : G.op;
      if (ov) look = null;
      if (look) {
        var dx = _v.x - e.c.x, dy = _v.y - e.c.y, dz = _v.z - e.c.z;
        if (dz > 0.05 * Math.abs(dx) + 0.01) {
          ty += Math.max(-0.42, Math.min(0.42, Math.atan2(dx, dz)));
          tp += Math.max(-0.3, Math.min(0.3, Math.atan2(dy, Math.hypot(dx, dz))));
        }
      }
      G.yaw[i] += (ty - G.yaw[i]) * k; G.pit[i] += (tp - G.pit[i]) * k;
      e.ball.rotation.set(-G.pit[i], G.yaw[i], 0);
    });
  }
  /* ---------- the tongue: it can come out ----------
     A soft tube from the back of the mouth to a pointed tip, bent along a
     curve through the lips' opening to wherever the tip is wanted: out,
     up over the upper lip (licking), down, or to one side. Its shape is
     worked out again only while it moves. */
  var TL = 16, TC = 12;
  // the tongue's surface: pink with a pale coat down the middle, tiny bumps
  // (papillae) all over the top, a darker groove, redder edges and a darker,
  // smoother underside. u goes round the tongue (top 0..0.5, groove at
  // 0.25), v along it (root 0, tip 1).
  var tongueTx = null;
  function tongueTextures() {
    if (tongueTx) return tongueTx;
    var W = 256, H = 256, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var bc = document.createElement("canvas"); bc.width = W; bc.height = H;
    var c = cv.getContext("2d"), b = bc.getContext("2d"), rs = 7;
    var rnd = function () { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
    // base: the top pink, the edges redder, the underside deeper and bluer
    var gx = c.createLinearGradient(0, 0, W, 0);
    gx.addColorStop(0, "#c4646c"); gx.addColorStop(0.07, "#d98589"); gx.addColorStop(0.25, "#e29a98"); gx.addColorStop(0.43, "#d98589");
    gx.addColorStop(0.5, "#cf6f74"); gx.addColorStop(0.6, "#c0606c"); gx.addColorStop(0.75, "#b5586a"); gx.addColorStop(0.9, "#c0606c"); gx.addColorStop(1, "#cf6f74");
    c.fillStyle = gx; c.fillRect(0, 0, W, H);
    // darker, shadowed toward the throat
    var gy = c.createLinearGradient(0, 0, 0, H); gy.addColorStop(0, "rgba(60,10,20,0.6)"); gy.addColorStop(0.3, "rgba(60,10,20,0)");
    c.fillStyle = gy; c.fillRect(0, 0, W, H);
    // a pale coat down the middle of the top, thinning toward the tip
    for (var k = 0; k < 900; k++) {
      var u = 0.25 + (rnd() - 0.5) * 0.24 * (0.6 + rnd()), v = Math.pow(rnd(), 0.8) * 0.85;
      c.fillStyle = "rgba(240,215,210," + (0.02 + 0.04 * rnd()) + ")"; c.beginPath(); c.arc(u * W, v * H, 3 + rnd() * 6, 0, 7); c.fill();
    }
    // the groove down the middle
    var gg = c.createLinearGradient(0.25 * W - 7, 0, 0.25 * W + 7, 0);
    gg.addColorStop(0, "rgba(150,60,70,0)"); gg.addColorStop(0.5, "rgba(150,60,70,0.4)"); gg.addColorStop(1, "rgba(150,60,70,0)");
    c.fillStyle = gg; c.fillRect(0.25 * W - 7, 0, 14, H * 0.82);
    // papillae: tiny pale and red dots on the top; bumps in the bump map
    b.fillStyle = "#808080"; b.fillRect(0, 0, W, H);
    for (var q = 0; q < 5200; q++) {
      var pu = rnd() * 0.5, pv = rnd(), r = 0.5 + rnd() * 0.8, red = rnd() < 0.3;
      c.fillStyle = red ? "rgba(196,80,88," + (0.2 + 0.25 * rnd()) + ")" : "rgba(245,205,202," + (0.08 + 0.12 * rnd()) + ")";
      c.beginPath(); c.arc(pu * W, pv * H, red ? r * 1.2 : r, 0, 7); c.fill();
      b.fillStyle = "rgba(255,255,255," + (0.35 + 0.4 * rnd()) + ")"; b.beginPath(); b.arc(pu * W, pv * H, r + 0.5, 0, 7); b.fill();
    }
    // fine veins under the tongue
    c.strokeStyle = "rgba(90,40,90,0.35)"; c.lineWidth = 1.4;
    [0.68, 0.82].forEach(function (x0) { c.beginPath(); c.moveTo(x0 * W, H * 0.2); for (var y = 0.2; y <= 0.9; y += 0.05) c.lineTo((x0 + (rnd() - 0.5) * 0.02) * W, y * H); c.stroke(); });
    var map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
    var bump = new THREE.CanvasTexture(bc);
    tongueTx = { map: map, bump: bump };
    return tongueTx;
  }
  var RC = TC + 1;      // a ring's points, the first repeated at the end so the texture wraps cleanly
  function addTongue(F, g) {
    var n = (TL + 1) * RC + 1, ix = [], uvs = [];
    for (var i = 0; i < TL; i++) for (var j = 0; j < TC; j++) {
      var a = i * RC + j, b = a + 1, c = a + RC, d = b + RC;
      ix.push(a, b, c, b, d, c);      // facing outward
    }
    var tip = (TL + 1) * RC;
    for (var j2 = 0; j2 < TC; j2++) ix.push(TL * RC + j2, TL * RC + j2 + 1, tip);
    for (var i2 = 0; i2 <= TL; i2++) for (var j3 = 0; j3 <= TC; j3++) uvs.push(j3 / TC, i2 / TL);
    uvs.push(0.25, 1);
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(ix);
    var tx = tongueTextures();
    // wet but soft: a moist sheen, not a plastic shine
    var m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tx.map, bumpMap: tx.bump, bumpScale: 0.0006 * F.s, roughness: 0.48, metalness: 0,
      emissive: 0xffffff, emissiveMap: tx.map, emissiveIntensity: 0.1 }));    // light through the tissue: never dull purple in shade
    m.frustumCulled = false; m.visible = false; m.userData.noEdit = true;
    g.add(m); F.tongue = m; F.tKey = "";
  }
  // o: how far out 0..1, u: tip up (+) or down (-), sd: tip to the side, jaw: how open
  function shapeTongue(F, o, u, sd, jaw) {
    var m = F.tongue; if (!m) return;
    var key = [o, u, sd, jaw].map(function (q) { return Math.round(q * 400); }).join(",");
    if (key === F.tKey) return; F.tKey = key;
    var s = F.s, holes = F.holes, mx = holes ? mX(F) : F.cx, sy = holes ? F.seamY : F.mouthY - 0.001 * s;
    var zc = F.mz + (F.mouthDepth || 0) * 0.3, hm = F.holeMW || F.mw * 0.46;
    var V = function (x, y, z) { return new THREE.Vector3(x, y, z); };
    // the lower lip's edge where the open jaw has taken it
    var jd = [0, 0, 0]; shapeAt(F, "jaw", mx, sy - 0.004 * s, zc, jd);
    var lz = surfAt(F, mx, sy - 0.005 * s); if (lz === null) lz = zc;
    var lip = V(mx, sy - 0.003 * s + jaw * jd[1], lz + jaw * jd[2]);
    var oo = Math.min(1, o * 2.2), up = Math.max(0, u), dn = Math.max(0, -u);
    var TT = F.tTune || {}, mmT = 0.001 * s, tw = TT.w || 1, tlen = TT.len || 1, roll = (TT.tilt || 0) * Math.PI / 180;
    var thB = 0.0036 * s;
    // the open lower lip: its top edge (where the lips meet, carried down by
    // the jaw) and how far forward it is
    var js = [0, 0, 0]; shapeAt(F, "jaw", mx, sy - 0.0008 * s, zc, js);
    var lipTopA = sy - 0.0008 * s + jaw * js[1], lfz = -1e9;
    for (var ly = 0.001; ly <= 0.008; ly += 0.0015) { var q0 = surfAt(F, mx, sy - ly * s); if (q0 !== null) lfz = Math.max(lfz, q0); }
    if (lfz < -1e8) lfz = zc;
    lfz += jaw * js[2];
    var lipTop = lipTopA + 0.0015 * s;      // below this the skin in front is the lower lip and chin
    // inside the mouth (o = 0) the tongue lies low behind the lower teeth
    var root = V(mx, sy - 0.012 * s + jaw * jd[1] * 0.6, zc - 0.036 * s).lerp(V(mx, lipTopA + 0.0015 * s, zc - 0.036 * s), oo);
    var in1 = V(mx, sy - 0.006 * s + jaw * jd[1] * 0.8, zc - 0.022 * s), in2 = V(mx, sy - 0.006 * s + jaw * jd[1] * 0.85, zc - 0.012 * s);
    // out: over the top of the lower lip (resting on it, so it covers it),
    // then hanging down in front of the lip and chin with its top towards
    // you, like a real tongue out; raised, it goes up to the upper lip
    var thC = thB * 0.95, sx0 = sd * hm * 0.15;
    var p1 = in1.clone().lerp(V(mx, lipTopA + thC + 0.0028 * s, zc - 0.016 * s), oo);     // its top fills the bottom of the open mouth
    var crest = in2.clone().lerp(V(mx + sx0, lipTopA + thC + 0.0006 * s, lfz - 0.0025 * s), oo);
    var front = in2.clone().add(V(0, -0.001 * s, 0.002 * s)).lerp(V(mx + sx0 * 2, lipTopA - 0.0045 * s, lfz + thC * 0.9 + 0.0008 * s), oo);
    var hang = (0.006 + 0.03 * o) * s * (1 - 0.85 * up) * (1 + 0.6 * dn);
    var tip = V(mx + sd * hm * 0.95 * oo, lipTopA - hang, lfz + (0.004 + 0.01 * o) * s);
    if (up > 0) {
      // licking: in front of the lips, the tip on the upper lip touching it
      var uz0 = surfAt(F, mx, sy + 0.004 * s); uz0 = uz0 === null ? lfz : uz0;
      front.lerp(V(mx + sd * hm * 0.5, sy + 0.0005 * s, Math.max(lfz, uz0) + 0.0045 * s), up * oo);
      tip.y += (sy + 0.0075 * s - tip.y) * up * oo;
      var uz = surfAt(F, tip.x, tip.y); if (uz !== null) tip.z += (uz + 0.0035 * s - tip.z) * up;
    }
    tip.lerp(in2.clone().add(V(0, -0.001 * s, 0.004 * s)), 1 - oo);
    // the Face Studio's placing: longer or shorter, and moved as a whole
    if (tlen !== 1) tip.sub(front).multiplyScalar(tlen).add(front);
    var off = V((TT.dx || 0) * mmT, (TT.dy || 0) * mmT, (TT.dz || 0) * mmT);
    [root, p1, crest, front, tip].forEach(function (q) { q.add(off); });
    // whatever it passes over, the tip stays in front of the skin
    if (oo > 0.3) { var kz = surfAt(F, tip.x, tip.y); if (kz !== null) tip.z = Math.max(tip.z, kz + (up > 0.3 ? 0.003 : 0.0045) * s); }
    // a smooth line through all those points (not just toward them)
    var curve = new THREE.CatmullRomCurve3([root, p1, crest, front, tip], false, "centripetal");
    curve.arcLengthDivisions = 60;
    var P = m.geometry.attributes.position, A = P.array, B = new THREE.Vector3(), Tn = new THREE.Vector3(), Sd = new THREE.Vector3(), Nr = new THREE.Vector3(), X = V(1, 0, 0);
    var hwB = hm * 0.92 * (1 + 0.12 * oo) * tw, lastT = V(0, 0, 1);
    for (var i = 0; i <= TL; i++) {
      var t = 1 - Math.pow(1 - i / TL, 1.7);     // the rings closer together toward the tip, so it is round
      curve.getPointAt(t, B); curve.getTangentAt(Math.min(t, 0.999), Tn);
      if (!(Tn.lengthSq() > 1e-8) || isNaN(Tn.x)) Tn.copy(lastT); else { Tn.normalize(); lastT.copy(Tn); }
      // its sides stay level: "right" made square to the length
      Sd.copy(X).addScaledVector(Tn, -X.dot(Tn)).normalize();
      Nr.crossVectors(Tn, Sd).normalize();
      if (roll) { var ra = roll * Math.min(1, t * 1.6), cr = Math.cos(ra), sr = Math.sin(ra), sx = Sd.clone(); Sd.multiplyScalar(cr).addScaledVector(Nr, sr); Nr.multiplyScalar(cr).addScaledVector(sx, -sr); }   // tilted to one side
      // a real tongue's outline: broad at the back, tapering over its front half to a pointed tip
      // (a narrow rounded point, not a square end); thinner toward the tip
      var e = t < 0.42 ? 0 : (t - 0.42) / 0.58, prof = Math.pow(Math.max(0, 1 - Math.pow(e, 1.7)), 0.62), profT = Math.pow(Math.max(0, 1 - Math.pow(e, 3)), 0.4);
      var hw = hwB * 1.06 * (1 - 0.3 * up * t) * (0.86 + 0.14 * Math.sin(Math.min(1, t * 1.6) * Math.PI / 2)) * prof, th = thB * (1.2 - 0.6 * t) * (1 + 0.7 * up * t) * profT;     // licking, the tip bunches up thicker
      for (var j = 0; j <= TC; j++) {
        var an = j / TC * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an);
        var cx = (cs < 0 ? -1 : 1) * Math.pow(Math.abs(cs), 0.6), sv = (sn < 0 ? -1 : 1) * Math.pow(Math.abs(sn), 0.9);   // flat top and bottom
        var groove = sn > 0 ? 1 - 0.4 * Math.pow(Math.max(0, 1 - Math.abs(cs) * 2), 2) : 1;     // a shallow groove down the middle
        var p = (i * RC + j) * 3, w = hw * cx, h = th * sv * groove;
        A[p] = B.x + Sd.x * w + Nr.x * h; A[p + 1] = B.y + Sd.y * w + Nr.y * h; A[p + 2] = B.z + Sd.z * w + Nr.z * h;
      }
      // it lies on the lower lip and chin, never through them: where the
      // underside would sink into the skin, the whole ring comes forward
      if (oo > 0.05) {
        var need = 0;
        [TC * 3 / 4, TC * 5 / 8, TC * 7 / 8, TC / 2, 0].forEach(function (jj) {
          var q = (i * RC + Math.round(jj)) * 3, x = A[q], y = A[q + 1], z = A[q + 2];
          if (y > lipTop) return;
          var sz = surfAt(F, x, y - jaw * jd[1]); if (sz === null) return;
          sz += jaw * jd[2];
          if (sz - z < 0.012 * s) need = Math.max(need, sz + 0.0009 * s - z);
        });
        if (need > 0) for (var jn = 0; jn <= TC; jn++) A[(i * RC + jn) * 3 + 2] += need;
      }
    }
    var ee = (TL + 1) * RC * 3; A[ee] = tip.x + Tn.x * 0.0004 * s; A[ee + 1] = tip.y + Tn.y * 0.0004 * s; A[ee + 2] = tip.z + Tn.z * 0.0004 * s;
    P.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
  }
  function addParts(rig, F) {
    var hb = rig.bones[2];
    if (!hb) return;
    // eyelids are placed in the meshes' (bind) space, carried by the head bone
    var g = new THREE.Group();
    g.matrixAutoUpdate = false;
    g.matrix.copy(F.body.skeleton.boneInverses[2]).multiply(F.body.bindMatrix);
    g.userData.noEdit = true;
    if (F.surfLids) {
      F.lids = [surfaceLid(F, 1), surfaceLid(F, -1)].filter(Boolean);   // skinned, on the rig root
    } else {
      var r = F.eyeR_ * 1.12;
      var lidGeo = new THREE.SphereGeometry(r, 16, 10, Math.PI / 2 - 1.3, 2.6, 0, 2.0);
      var lidMat = new THREE.MeshStandardMaterial({ color: F.lid, roughness: 0.65, metalness: 0 });
      F.lids = [F.eyeL, F.eyeR].map(function (e, li) {
        var holder = new THREE.Group(); holder.position.set(e[0], e[1], e[2]);
        var m = new THREE.Mesh(lidGeo, lidMat); m.visible = false; m.frustumCulled = false; m.userData.side = li ? -1 : 1;
        holder.add(m); g.add(holder); return m;
      });
    }
    hb.add(g); F.parts = g;
    addTongue(F, g);
    if (F.holes) {
      // real openings: eyeballs and an inside to the mouth, no painted disc
      addEyes(F, g); addInnerMouth(F, g);
      var U = holeUniforms(F);
      if (F.holeU) for (var k in U) F.holeU[k].value = U[k].value; else F.holeU = U;
      F.meshes.forEach(function (m) { holeMat(F, m); });
      return;
    }
    if (F.holeU) { F.holeU.uHEZ.value = 1e9; F.holeU.uHOpen.value = 0; }   // openings switched off in the Face Studio
    // the mouth opening: skinned like the lower lip, and opened by its own
    // shape as the jaw drops, so it stays between the lips
    var d = [0, 0, 0]; shapeAt(F, "jaw", F.cx, F.mouthY - 0.004 * F.s, F.mz, d);
    F.jawDrop = Math.max(0.004 * F.s, -d[1]);
    var BP = F.body.geometry.attributes.position, SI = F.body.geometry.attributes.skinIndex, SW = F.body.geometry.attributes.skinWeight, best = -1, bd = 1e9;
    for (var i = 0; i < BP.count; i++) {
      var dd = Math.pow(BP.getX(i) - F.cx, 2) + Math.pow(BP.getY(i) - (F.mouthY - 0.004 * F.s), 2) + Math.pow(BP.getZ(i) - F.mz, 2) * 0.25;
      if (dd < bd) { bd = dd; best = i; }
    }
    var RING = 20, mwD = F.mw * 0.8, s = F.s, pos = [0, 0, 0], uvs = [0.5, 0.5], opn = [0, 0, 0], ix = [];
    var base = function (u, v) { return [F.cx + u * mwD / 2, F.mouthY - 0.0004 * s * (1 - v), F.mz + 0.0009 * s - u * u * mwD * 0.22]; };
    var openD = function (u, v) { var k = (1 - v) / 2 * (0.75 + 0.25 * Math.sqrt(Math.max(0, 1 - u * u))); return [0, -F.jawDrop * 0.95 * k, d[2] * k]; };
    var c0 = base(0, 0), o0 = openD(0, 0); pos = c0.slice(); opn = o0.slice();
    for (var r2 = 0; r2 < RING; r2++) {
      var an = r2 / RING * Math.PI * 2, u = Math.cos(an), v = Math.sin(an), bp = base(u, v), od = openD(u, v);
      pos.push(bp[0], bp[1], bp[2]); opn.push(od[0], od[1], od[2]); uvs.push((u + 1) / 2, (v + 1) / 2);
      ix.push(0, 1 + r2, 1 + (r2 + 1) % RING);
    }
    var mg = new THREE.BufferGeometry(), nV = RING + 1, si = [], sw = [];
    for (var q = 0; q < nV; q++) for (var cc = 0; cc < 4; cc++) { si.push(SI.array[best * 4 + cc]); sw.push(SW.array[best * 4 + cc]); }
    mg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    mg.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    mg.setAttribute("skinIndex", new THREE.Float32BufferAttribute(si, 4));
    mg.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    mg.setIndex(ix);
    mg.morphAttributes.position = [new THREE.Float32BufferAttribute(opn, 3)];
    mg.morphTargetsRelative = true;
    var mm = mouthMaterial().clone(); mm.map = mouthMaterial().map; mm.skinning = true; mm.morphTargets = true; mm.side = THREE.DoubleSide;
    F.mouth = new THREE.SkinnedMesh(mg, mm);
    F.mouth.frustumCulled = false; F.mouth.visible = false; F.mouth.userData.noFace = true;
    F.body.parent.add(F.mouth);
    F.mouth.bind(F.body.skeleton, F.body.bindMatrix);
    F.mouth.updateMorphTargets();
  }

  /* ---------- per character ---------- */
  function ensure(rig) {
    if (!rig || !rig.bones || !rig.bones[2] || rig.isProcedural) return null;
    if (rig._face !== undefined) return rig._face;
    var F = null;
    // a body with its own face keys (the women's bodies, js/06t-women.js) uses them
    if (LVS.Women && LVS.Women.keyed(rig.root)) F = LVS.Women.faceFor(rig);
    if (!F) try {
      F = measure(rig);
      if (F) {
        try {
          prepHoles(F);
          if (F.auto) { applyTune(F, loadTune(F)); if (F.holes) rigidFace(F); }
        } catch (e1) { F.holes = false; if (window.console) console.warn("face holes", e1); }
        addMorphs(F); addParts(rig, F);
        if (!F.auto) { var tn = loadTune(F); F.tTune = (tn && tn.tongue) || null; }
        if (F._dark) F._dark.pts = null;
        if (!F.holesPossible) F._read = null;   // kept for placing the face by hand
      }
    } catch (e) { F = null; if (window.console) console.warn("face", e); }
    if (F) { F.w = {}; CH.forEach(function (c) { F.w[c] = 0; }); F.shut = 0; F.shutS = { 1: 0, "-1": 0 }; F.blinkT = 1 + Math.random() * 3; F.t = Math.random() * 10; }
    rig._face = F;
    return F;
  }
  // rebuild a face's openings, eyeballs, mouth and shapes with a new tune
  function rebuild(rig, T) {
    var F = rig && rig._face;
    if (!F || !F.auto) return false;
    applyTune(F, T);
    if (F.holes) rigidFace(F);
    var drop = function (o) { if (o && o.parent) o.parent.remove(o); };
    drop(F.parts); (F.lids || []).forEach(function (l) { if (l.isSkinnedMesh) drop(l); });   // sphere lids go with the parts
    drop(F.mouth); F.mouth = null; F.lids = null; F.inner = []; F.eyes = []; F.ez0 = null; F.gz = null; F.tongue = null; F.mound = null;
    addMorphs(F); addParts(rig, F);
    return true;
  }
  function saveTune(rig, T) {
    var F = rig && rig._face; if (!F || !F.body) return;
    try { if (T) localStorage.setItem(faceKey(F), JSON.stringify(T)); else localStorage.removeItem(faceKey(F)); } catch (e) {}
  }
  // what the face is aiming for: each channel 0..1, plus eyes shut and talking
  var MOOD_SET = {
    neutral: {},
    happy: { smile: 1 },
    sad: { frown: 1 },
    angry: { angry: 1 },
    surprised: { browUp: 1, jaw: 0.7 },
    pain: { pain: 1, jaw: 0.3, shut: 0.35 },
    pout: { pout: 1 },
    wink: { winkL: 1, smile: 0.6 },
    disgust: { sneer: 1, frown: 0.3 },
    squint: { squint: 1, shut: 0.35 },
    puff: { puff: 1 },
    tongue: { tAnim: "out", browUp: 0.3 },
    tease: { tAnim: "tease", winkL: 1, smile: 0.4 },
    lick: { tAnim: "lick", smile: 0.3, squint: 0.3 }
  };
  /* 😶 your own expressions (Face Studio → 💾 Save as expression): they join the moods */
  function customs() { try { return JSON.parse(localStorage.getItem("lvs-expr-custom") || "{}") || {}; } catch (e) { return {}; } }
  function loadCustoms() {
    var C = customs();
    Object.keys(C).forEach(function (n) { var key = "my:" + n; MOOD_SET[key] = C[n]; MOOD_LBL[key] = "😶 " + n; if (MOODS.indexOf(key) < 0) MOODS.push(key); });
  }
  function saveCustom(name, w) {
    var C = customs(), o = {}; Object.keys(w).forEach(function (k) { if (typeof w[k] === "number" && Math.abs(w[k]) > 0.005) o[k] = Math.round(w[k] * 100) / 100; else if (k === "tAnim" && w[k]) o[k] = w[k]; });
    C[name] = o; try { localStorage.setItem("lvs-expr-custom", JSON.stringify(C)); } catch (e) {}
    loadCustoms(); return "my:" + name;
  }
  function deleteCustom(name) { var C = customs(); delete C[name]; try { localStorage.setItem("lvs-expr-custom", JSON.stringify(C)); } catch (e) {} var key = "my:" + name, i = MOODS.indexOf(key); if (i >= 0) MOODS.splice(i, 1); delete MOOD_SET[key]; if (mood === key) setMood("auto"); }
  loadCustoms();
  function update(rig, dt, want) {
    var F = ensure(rig);
    if (!F) return;
    want = want || {};
    F.t += dt;
    var k = Math.min(1, dt * 9);
    for (var i = 0; i < CH.length; i++) { var c = CH[i], tv = want[c] || 0; F.w[c] += (tv - F.w[c]) * k; }
    if (F.keyed) { LVS.Women.fromChannels(rig, F, want, dt); return; }
    // talking moves the jaw on top of the mood
    var jaw = F.w.jaw, talking = want.talk || (F.talkUntil && performance.now() < F.talkUntil);
    if (talking) {
      // syllables: the jaw opens and closes, the lips now and then close fully
      var syl = Math.abs(Math.sin(F.t * 10.5 + Math.sin(F.t * 3.7) * 1.9)), gap = Math.sin(F.t * 2.3) > 0.93 ? 0 : 1;
      jaw = Math.max(jaw, (F.holes ? 0.06 + 0.42 * syl : 0.15 + 0.55 * syl) * gap);
    }
    // the tongue: how far out, the tip up or down and to the side; teasing
    // and licking move it by themselves
    var to = want.tongue || 0, tu = want.tUp || 0, ts = want.tSide || 0, ta = want.tAnim, tt = F.t;
    if (ta === "out") { to = Math.max(to, 1); }
    else if (ta === "blep") { to = Math.max(to, 0.4); }
    else if (ta === "tease") { to = 0.62 + 0.12 * Math.sin(tt * 6.5); ts = 0.65 * Math.sin(tt * 9); tu = 0.1 + 0.2 * Math.sin(tt * 4.5); }
    else if (ta === "lick") { to = 0.44; tu = 0.9; ts = 0.85 * Math.sin(tt * 2.4); }
    else if (ta === "lickLow") { to = 0.42; tu = -0.75; ts = 0.85 * Math.sin(tt * 2.4); }
    var TG = F.tg || (F.tg = { o: 0, u: 0, sd: 0 }), tk = Math.min(1, dt * (ta === "tease" || ta === "lick" || ta === "lickLow" ? 20 : 14));
    TG.o += (to - TG.o) * tk; TG.u += (tu - TG.u) * tk; TG.sd += (ts - TG.sd) * tk;
    // the mouth opens wide for the tongue to come out (less while licking)
    if (TG.o > 0.02) jaw = Math.max(jaw, Math.min(1, TG.o * 1.6) * (0.22 + 0.5 * Math.max(0, 1 - Math.max(0, TG.u) * 0.75)) + 0.1);
    if (F.dbgJaw !== undefined) jaw = F.dbgJaw;
    if (F.tongue) {
      var tOn = TG.o > 0.02 && F.body.visible && !F.dbgOff;
      F.tongue.visible = tOn;
      if (F.mound) F.mound.visible = !tOn;
      if (tOn) shapeTongue(F, TG.o, TG.u, TG.sd, jaw);
    }
    F.meshes.forEach(function (m) {
      if (!m.userData.faceMorph || !m.morphTargetInfluences) return;
      setMorphMat(m);   // an outfit or wardrobe change may swap the material
      for (var j = 0; j < CH.length; j++) m.morphTargetInfluences[j] = CH[j] === "jaw" ? jaw : F.w[CH[j]];
    });
    if (F.holes) {
      F.parts.visible = F.body.visible && !F.dbgOff;
      if (!F.ez0) F.ez0 = F.holeU.uHEZ.value;
      F.holeU.uHEZ.value = F.dbgOff ? 1e9 : F.ez0;
      for (var hm = 0; hm < F.meshes.length; hm++) holeMat(F, F.meshes[hm]);
      // the lips stay sealed until the jaw has opened a little, so a barely
      // open mouth doesn't show a line of teeth
      F.holeU.uHOpen.value = Math.max(0, jaw * F.jawDropH * 0.97 - 0.0012 * F.s);
      for (var im = 0; im < F.inner.length; im++) F.inner[im].morphTargetInfluences[0] = jaw;
      gaze(F, dt, want.look || null);
    }
    // the mouth opening follows the lower lip
    if (F.mouth) {
      F.mouth.visible = jaw * F.jawDrop > 0.0022 * F.s && F.body.visible;
      F.mouth.morphTargetInfluences[0] = jaw;
    }
    // blinking; eyes partly shut in pain, shut when asked
    var shut = want.shut || 0;
    F.blinkT -= dt;
    if (F.blinkT < 0) { var ph = -F.blinkT; shut = Math.max(shut, ph < 0.06 ? ph / 0.06 : Math.max(0, 1 - (ph - 0.06) / 0.1)); if (ph > 0.16) F.blinkT = 2 + Math.random() * 4.5; }
    F.shut += (shut - F.shut) * Math.min(1, dt * 30);
    // one eye at a time (a wink)
    var kk = Math.min(1, dt * 18);
    F.shutS[1] += ((want.winkL || 0) - F.shutS[1]) * kk; F.shutS[-1] += ((want.winkR || 0) - F.shutS[-1]) * kk;
    if (F.lids) for (var l = 0; l < F.lids.length; l++) {
      var ld = F.lids[l], sv = Math.max(F.shut, F.shutS[ld.userData.side || 1] || 0); ld.visible = sv > 0.03;
      if (ld.userData.U) ld.userData.U.uShut.value = sv; else ld.rotation.x = -1.3 * (1 - sv);
    }
  }

  /* ---------- the player ---------- */
  var smileT = 4, smileOn = 0, btn = null;
  var preview = null;     // the Face Studio's sliders, while it is open
  function playerWant(st, dt, mode) {
    if (preview) return Object.assign({}, preview);
    var m = mood;
    if (m !== "auto") return Object.assign({}, MOOD_SET[m]);
    var w = {}, Fi = LVS.Fight, me = Fi && Fi._me, t = st.elapsed;
    var convo = LVS.Talk && LVS.Talk._convo && LVS.Talk._convo();
    // a smile now and then
    smileT -= dt;
    if (smileT < 0) { smileOn = smileOn ? 0 : 1; smileT = smileOn ? 1.5 + Math.random() * 2 : 6 + Math.random() * 9; }
    if (smileOn) w.smile = 0.55;
    if (convo) { w.smile = 0.6; }
    if (mode === "emote") { w.smile = 1; w.jaw = 0.25; }
    if (mode === "sprint") { w.jaw = 0.25 + 0.12 * Math.sin(t * 9); w.angry = 0.25; w.smile = 0; }
    if (me) {
      var guard = t - me.lastAct < 3 || st.blocking;
      if (guard) { w.angry = 0.75; w.smile = 0; }
      if (me.move) { w.angry = 1; w.jaw = 0.22; w.smile = 0; }
      if (me.hp < me.max * 0.35) { w.pain = Math.max(w.pain || 0, 0.35); w.smile = 0; }
      if (me.hitT > 0 || t - me.hurtT < 0.7) { w.pain = 1; w.jaw = 0.35; w.shut = 0.45; w.angry = 0; w.smile = 0; }
      if (me.down) { w.pain = 0.8; w.shut = 0.8; w.smile = 0; }
    }
    return w;
  }
  // a point between someone's eyes, in the world
  function eyesOf(rig, out) {
    var hb = rig && rig.bones && rig.bones[2];
    if (!hb) return null;
    var F = rig._face;
    if (F && F.body) {
      var m = new THREE.Matrix4().multiplyMatrices(hb.matrixWorld, F.body.skeleton.boneInverses[2]).multiply(F.body.bindMatrix);
      return out.set(F.cx, F.eyeY, F.nose[2] - 0.02 * F.s).applyMatrix4(m);
    }
    hb.getWorldPosition(out); out.y += 0.1;
    return out;
  }
  // what the player's eyes follow: the camera in a face close-up, the
  // person they are talking to, else their own glances
  function playerLook(st, rig) {
    if (fc.on && fc.who && fc.who.rig === rig && st.camera) return st.camera.position.clone();
    var cv = LVS.Talk && LVS.Talk._convo && LVS.Talk._convo(), R = cv && cv.R;
    if (R && R.rig) return eyesOf(R.rig, new THREE.Vector3());
    if (R && R.root) { var v = new THREE.Vector3(); R.root.getWorldPosition(v); v.y += 1.5 * (R.root.scale.y || 1); return v; }
    return null;
  }
  function updatePlayer(st, dt, mode) {
    var p = st.player;
    if (!p || !p.rig || p.humanRig || p.inVehicle && !p.rig) return;
    var w = playerWant(st, dt, mode);
    if (!w.look) w.look = playerLook(st, p.rig);
    if (p.rig._face) p.rig._face.isPlayer = true;
    update(p.rig, dt, w);
  }
  // the lips move for a while (the player answering in a conversation)
  function speak(rig, dur) {
    var F = ensure(rig);
    if (F) F.talkUntil = performance.now() + dur * 1000;
  }
  function setMood(m) {
    mood = m; try { localStorage.setItem("lvs-face-mood", m); } catch (e) {}
    if (btn) btn.textContent = MOOD_LBL[m];
    if (window.showToast) window.showToast("Face: " + (m === "auto" ? "follows what you do" : m), 1400);
  }
  function cycle() { setMood(MOODS[(MOODS.indexOf(mood) + 1) % MOODS.length]); }
  function init() {
    if (btn) return;
    btn = document.createElement("button");
    btn.id = "btn-face"; btn.type = "button"; btn.textContent = MOOD_LBL[mood];
    btn.style.cssText = "background:rgba(27,30,39,0.85);color:#fff;border:1px solid rgba(255,255,255,0.25);border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    btn.onclick = cycle;
    LVS.State.sideButton(btn, 6);
    window.addEventListener("keydown", function (e) {
      if (e.code === "KeyX" && LVS.State.state.appMode === "game" && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) cycle();
    });
  }

  /* ---------- cast members in the city ---------- */
  function updateNpc(rig, dt, p) {
    var w = {};
    p._smT = (p._smT === undefined ? 3 + Math.random() * 8 : p._smT) - dt;
    if (p._smT < 0) { p._smOn = !p._smOn; p._smT = p._smOn ? 1.5 + Math.random() * 2.5 : 5 + Math.random() * 10; }
    if (p._smOn) w.smile = 0.6;
    // they look at the camera when it comes in close, and at the player
    // when the player is near and in front of them
    var st = LVS.State.state, pl = st.player;
    if (fc.on && fc.who && fc.who.rig === rig && st.camera) w.look = st.camera.position.clone();
    else if (pl && pl.rig && rig._face && rig._face.holes) {
      var hb = rig.bones[2], hp = new THREE.Vector3(); hb.getWorldPosition(hp);
      if (Math.hypot(pl.x - hp.x, pl.z - hp.z) < 6) {
        var fw = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion(); hb.getWorldQuaternion(q); fw.applyQuaternion(q);
        var tgt = eyesOf(pl.rig, new THREE.Vector3());
        if (tgt && tgt.clone().sub(hp).normalize().dot(fw) > 0.35) w.look = tgt;
      }
    }
    update(rig, dt, w);
  }

  /* ---------- face close-up: tap or click a person ----------
     The camera glides to the face of whoever was tapped (you, a cast member
     or a resident). Drag turns round the face, the wheel zooms; tapping
     again, moving or punching goes back to the normal camera. */
  var fc = { on: false, k: 0, who: null, orbit: 0, dist: 0.6, pos: null, tgt: null };
  // where a person's face is, and which way it looks
  function faceOf(who) {
    var rig = who.rig, yaw = who.yaw();
    if (!rig || !rig.bones || !rig.bones[2]) return null;
    var hb = rig.bones[2], c = new THREE.Vector3();
    var F = rig._face;
    var m = null;
    if (F && F.body) {
      // the nose tip and eye line, carried by the head bone
      m = new THREE.Matrix4().multiplyMatrices(hb.matrixWorld, F.body.skeleton.boneInverses[2]).multiply(F.body.bindMatrix);
      c.set(F.cx, (F.eyeY + F.mouthY) / 2, F.nose[2] - 0.03 * F.s).applyMatrix4(m);
    } else {
      hb.getWorldPosition(c);
      c.y += Math.max(0.08, (rig.root.scale.y || 1) * 0.105);
    }
    // which way the face looks: the head bone's own forward (the rig's +z),
    // so a turned head is seen from the front
    var hq = new THREE.Quaternion(); hb.getWorldQuaternion(hq);
    var fw = new THREE.Vector3(0, 0, 1).applyQuaternion(hq);
    if (Math.hypot(fw.x, fw.z) > 0.3) yaw = Math.atan2(fw.x, fw.z);
    // the whole head, neck to crown (hair included), for the Face Studio's
    // view: it doesn't trust where the face was found, which may be wrong
    // until the eyes and mouth have been pointed out
    var hc = null, hh = 0;
    if (F && F.body && F.top !== undefined) {
      var H = F.top - F.neckY, zf = F.nose[2] - 0.03 * F.s;
      var lo = new THREE.Vector3(F.cx, F.neckY - 0.12 * H, zf).applyMatrix4(m), hi = new THREE.Vector3(F.cx, F.top, zf).applyMatrix4(m);
      hc = lo.clone().add(hi).multiplyScalar(0.5); hh = lo.distanceTo(hi);
    }
    return { c: c, yaw: yaw, hc: hc, hh: hh };
  }
  function people() {
    var st = LVS.State.state, list = [], p = st.player;
    if (p && p.rig && !p.inVehicle && !p.humanRig) list.push({ kind: "me", rig: p.rig, yaw: function () { return p.yaw; } });
    (st.peds || []).forEach(function (q) {
      if (q.off || !q.cust || !q.cust.rig || !q.mesh || !q.mesh.visible) return;
      list.push({ kind: "ped", ref: q, rig: q.cust.rig, yaw: function () { return q.mesh.rotation.y; } });
    });
    var res = LVS.Population && LVS.Population.residents ? LVS.Population.residents() : [];
    res.forEach(function (R) {
      if (!R.rig || !R.root || !R.root.visible || R.bathing) return;
      list.push({ kind: "res", ref: R, rig: R.rig, yaw: function () { return R.root.rotation.y; } });
    });
    return list;
  }
  // a tap hits a person if it lands near the line from their feet to their head on screen
  var picker = null;      // the Face Studio waiting for a tap on the face
  function tap(x, y) {
    if (picker) { picker(x, y); return true; }
    if (fc.hold && fc.on) return true;          // the Face Studio keeps its view
    var st = LVS.State.state;
    if (st.appMode !== "game" || (LVS.Talk && LVS.Talk._convo && LVS.Talk._convo())) return false;   // not during a conversation close-up
    if (fc.on) { closeUp(false); return true; }
    var cam = st.camera, cv = st.renderer && st.renderer.domElement;
    if (!cam || !cv) return false;
    var rc = cv.getBoundingClientRect(), best = null, bd = 1e9;
    var toS = function (v) { var q = v.clone().project(cam); return q.z > 1 ? null : { x: rc.left + (q.x + 1) / 2 * rc.width, y: rc.top + (1 - q.y) / 2 * rc.height, d: cam.position.distanceTo(v) }; };
    people().forEach(function (w) {
      var f = faceOf(w); if (!f) return;
      var feet = new THREE.Vector3(); w.rig.root.getWorldPosition(feet);
      if (cam.position.distanceTo(f.c) > 25) return;
      var a = toS(feet), b = toS(f.c); if (!a || !b) return;
      var vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1.15, ((x - a.x) * vx + (y - a.y) * vy) / l2));
      var px = a.x + vx * t, py = a.y + vy * t, d = Math.hypot(x - px, y - py), wdt = Math.max(18, Math.sqrt(l2) * 0.22);
      if (d < wdt && b.d < bd) { bd = b.d; best = w; }
    });
    if (!best) return false;
    fc.who = best; fc.orbit = 0; fc.dist = 0.6; closeUp(true);
    return true;
  }
  function closeUpMe(on) {
    var me = people().filter(function (w) { return w.kind === "me"; })[0];
    if (!on) { if (fc.hold) fc.on = false; fc.hold = false; return; }
    if (!me) return;
    fc.who = me; fc.orbit = 0; fc.dist = 0.62; fc.zf = 1; fc.on = true; fc.hold = true;
  }
  function closeUp(on) {
    fc.on = on;
    if (!on) return;
    if (window.showToast) window.showToast("Tap again, or move, to go back", 1500);
  }
  // called by the main camera: blends the normal view (pos, tgt) towards the face
  function camera(cam, pos, tgt, dt) {
    var st = LVS.State.state;
    if (fc.on) {
      // stop on movement, a punch, a vehicle, or when the person has gone
      var moving = st.joyX || st.joyY || st.keys.KeyW || st.keys.KeyA || st.keys.KeyS || st.keys.KeyD || st.keys.ArrowUp || st.keys.ArrowDown || st.keys.ArrowLeft || st.keys.ArrowRight;
      var me = LVS.Fight && LVS.Fight._me;
      if ((!fc.hold && (moving || (me && me.move))) || st.player.inVehicle || st.appMode !== "game" || !fc.who || !fc.who.rig.root.parent) fc.on = false;
    }
    fc.k += ((fc.on ? 1 : 0) - fc.k) * Math.min(1, dt * 5);
    if (fc.k < 0.002) { fc.k = 0; return false; }
    var f = fc.who && faceOf(fc.who);
    if (!f) { fc.on = false; fc.k = 0; return false; }
    var a = f.yaw + fc.orbit, k = fc.k * fc.k * (3 - 2 * fc.k), fp, aim;
    if (fc.hold && f.hc) {
      // the Face Studio: the whole head fills the screen above the panel
      // (and below the buttons along the top)
      var H = window.innerHeight || 800, pn = document.getElementById("face-studio");
      var pr = pn && pn.getBoundingClientRect(), y1 = pr && pr.height > 0 ? pr.top / H : 0.92, y0 = 0.07;
      y1 = Math.max(0.35, Math.min(0.95, y1));
      var th = Math.tan((cam.fov || 50) * Math.PI / 360), frac = y1 - y0;
      var fitW = f.hh * 0.85 / (2 * th * (cam.aspect || 1));       // not too wide for a narrow screen
      var dist = Math.max(f.hh * 1.12 / (2 * th * frac), fitW) * (fc.zf || 1);
      var ndc = 1 - (y0 + y1);               // where the head's middle should sit (+ is up)
      fp = new THREE.Vector3(f.hc.x + Math.sin(a) * dist, f.hc.y, f.hc.z + Math.cos(a) * dist);
      aim = f.hc.clone(); aim.y -= dist * ndc * th;
    } else {
      fp = new THREE.Vector3(f.c.x + Math.sin(a) * fc.dist, f.c.y + 0.015, f.c.z + Math.cos(a) * fc.dist);
      aim = f.c.clone(); if (fc.hold) aim.y -= fc.dist * 0.24;
    }
    cam.position.copy(pos).lerp(fp, k);
    cam.lookAt(tgt.clone().lerp(aim, k));
    return true;
  }
  function orbit(dx) { if (!fc.on) return false; fc.orbit -= dx * 0.008; return true; }
  function zoom(dy) { if (!fc.on) return false; if (fc.hold) { fc.zf = Math.max(0.35, Math.min(2.5, (fc.zf || 1) * (1 + dy * 0.001))); return true; } fc.dist = Math.max(0.28, Math.min(1.6, fc.dist * (1 + dy * 0.001))); return true; }

  return { init: init, update: update, updatePlayer: updatePlayer, updateNpc: updateNpc, ensure: ensure, setMood: setMood,
    speak: speak, rebuild: rebuild, tongueTune: function (rig, tt) { var F = rig && rig._face; if (F) { F.tTune = tt || null; F.tKey = ""; } }, pick: pickFace, setPicker: function (f) { picker = f || null; }, saveTune: saveTune, CH: CH, MOOD_SET: MOOD_SET,
    preview: function (w) { preview = w || null; }, closeUpMe: closeUpMe, tap: tap, camera: camera, orbit: orbit, zoom: zoom, closeUpOn: function () { return fc.on; },
    mood: function () { return mood; }, MOODS: MOODS, customs: customs, saveCustom: saveCustom, deleteCustom: deleteCustom, _measure: measure, _surfAt: surfAt };
})();
