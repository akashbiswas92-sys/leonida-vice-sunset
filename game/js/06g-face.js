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

   The player's face follows what is going on (fighting, being hit, dancing,
   running, talking, low health) unless a mood is picked with 🙂 Face or X.
   Cast members walking in the city blink and smile now and then. */
LVS.Face = (function () {
  var CH = ["jaw", "smile", "frown", "angry", "browUp", "pain"];
  var MOODS = ["auto", "happy", "sad", "angry", "surprised", "pain", "neutral"];
  var MOOD_LBL = { auto: "🙂 Face: Auto", happy: "😄 Happy", sad: "😢 Sad", angry: "😠 Angry", surprised: "😮 Surprised", pain: "😣 Pain", neutral: "😐 Neutral" };
  var mood = "auto";
  try { mood = localStorage.getItem("lvs-face-mood") || "auto"; } catch (e) {}
  if (MOODS.indexOf(mood) < 0) mood = "auto";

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
        if (Math.abs(x - cx) > 0.03 * s || y > nose[1] - 0.012 * s || y < nose[1] - 0.052 * s || z < nose[2] - 0.04 * s) continue;
        var c = read(uv.getX(i), uv.getY(i));
        zone.push({ x: x, y: y, red: (c[0] - c[1]) / Math.max(1, c[0]) });
      }
      if (zone.length > 12) {
        var reds = zone.map(function (q) { return q.red; }).sort(function (p, q) { return q - p; });
        var cut = reds[Math.floor(reds.length * 0.15)], base = median(reds);
        var lip = zone.filter(function (q) { return q.red >= cut && q.red > base + 0.04; });
        if (lip.length >= 5) {
          var sy = 0, sw = 0, xs = [];
          lip.forEach(function (q) { var w = q.red - base; sy += q.y * w; sw += w; xs.push(Math.abs(q.x - cx)); });
          mouthY = sy / sw; xs.sort(function (p, q) { return p - q; });
          mw = Math.max(0.036 * s, Math.min(0.062 * s, xs[Math.floor(xs.length * 0.92)] * 2));
          F.lipsFound = true;
        }
      }
    }
    F.mouthY = mouthY; F.mw = mw; F.mz = surfZ(cx, mouthY, 0.005 * s);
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
    F.meshes = meshes; F.body = body;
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
        var r1 = Math.random(), r2 = Math.random(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; } var r0 = 1 - r1 - r2;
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
    var s = F.s, cx = F.cx, my = F.mouthY, ey = F.eyeY, by = F.browY, mz = F.mz, hw = F.mw / 2;
    out[0] = out[1] = out[2] = 0;
    var side = x >= cx ? 1 : -1, ax = cx + side * hw;
    function add(c, r, d, k) { var g = gauss(x, y, z, c, r) * (k === undefined ? 1 : k); if (g > 0) { out[0] += d[0] * g; out[1] += d[1] * g; out[2] += d[2] * g; } }
    if (ch === "jaw") {
      // everything under the lips turns down about the jaw hinge
      var t = smooth01(my + 0.002 * s, my - 0.007 * s, y) * Math.exp(-Math.pow((x - cx) / (0.055 * s), 2)) * smooth01(F.chinY - 0.035 * s, F.chinY - 0.005 * s, y);
      if (t > 0 && z > F.pivot[2]) {
        var a = 0.24 * t, dy = y - F.pivot[1], dz = z - F.pivot[2];
        var ny = dy * Math.cos(a) - dz * Math.sin(a), nz = dy * Math.sin(a) + dz * Math.cos(a);
        out[1] = ny - dy; out[2] = nz - dz;
      }
    } else if (ch === "smile") {
      add([ax, my, mz - 0.006 * s], [0.013 * s, 0.011 * s, 0.02 * s], [side * 0.0035 * s, 0.0055 * s, -0.0025 * s]);
      add([cx + side * 0.032 * s, my + 0.022 * s, mz - 0.01 * s], [0.016 * s, 0.013 * s, 0.025 * s], [side * 0.001 * s, 0.003 * s, 0.0018 * s]);
      add([cx + side * F.ipd / 2, ey - 0.013 * s, mz], [0.012 * s, 0.006 * s, 0.04 * s], [0, 0.0016 * s, 0]);
    } else if (ch === "frown") {
      add([ax, my, mz - 0.006 * s], [0.013 * s, 0.011 * s, 0.02 * s], [side * 0.0008 * s, -0.0052 * s, -0.001 * s]);
      add([cx, my - 0.013 * s, mz], [0.012 * s, 0.008 * s, 0.03 * s], [0, 0.0016 * s, 0.001 * s]);
      add([cx + side * 0.013 * s, by - 0.001 * s, mz], [0.01 * s, 0.009 * s, 0.05 * s], [0, 0.0032 * s, 0]);
    } else if (ch === "angry") {
      add([cx + side * 0.013 * s, by - 0.002 * s, mz], [0.012 * s, 0.009 * s, 0.05 * s], [-side * 0.0025 * s, -0.0048 * s, 0.001 * s]);
      add([cx + side * 0.03 * s, by + 0.001 * s, mz], [0.012 * s, 0.009 * s, 0.05 * s], [0, -0.0018 * s, 0]);
      add([ax, my, mz - 0.006 * s], [0.012 * s, 0.009 * s, 0.02 * s], [-side * 0.001 * s, -0.0018 * s, 0]);
      add([cx + side * F.ipd / 2, ey - 0.013 * s, mz], [0.012 * s, 0.006 * s, 0.04 * s], [0, 0.0014 * s, 0]);
    } else if (ch === "browUp") {
      add([cx + side * 0.024 * s, by + 0.002 * s, mz], [0.022 * s, 0.014 * s, 0.05 * s], [0, 0.0058 * s, 0]);
    } else if (ch === "pain") {
      add([cx + side * 0.012 * s, by - 0.002 * s, mz], [0.011 * s, 0.009 * s, 0.05 * s], [-side * 0.002 * s, 0.0038 * s, 0]);
      add([cx + side * 0.032 * s, by, mz], [0.012 * s, 0.009 * s, 0.05 * s], [0, -0.0015 * s, 0]);
      add([ax, my, mz - 0.006 * s], [0.013 * s, 0.011 * s, 0.02 * s], [side * 0.004 * s, -0.003 * s, -0.002 * s]);
      add([cx + side * F.ipd / 2, ey - 0.013 * s, mz], [0.012 * s, 0.006 * s, 0.04 * s], [0, 0.002 * s, 0]);
    }
  }
  function addMorphs(F) {
    var tmp = [0, 0, 0], frontZ = F.nose[2] - 0.075 * F.s;
    F.meshes.forEach(function (m) {
      var g = m.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
      if (g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length) return;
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
    if (THREE.sRGBEncoding) tx.encoding = THREE.sRGBEncoding;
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
    var OL = eyeOutline(F, side, ex, hwE, e[1], half);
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
    var mat = new THREE.MeshStandardMaterial({ color: F.lid, roughness: 0.7, metalness: 0, skinning: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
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
    var m = new THREE.SkinnedMesh(geo, mat); m.frustumCulled = false; m.visible = false; m.userData.U = U; m.userData.noFace = true;
    F.body.parent.add(m); m.bind(F.body.skeleton, F.body.bindMatrix);
    return m;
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
      F.lids = [F.eyeL, F.eyeR].map(function (e) {
        var holder = new THREE.Group(); holder.position.set(e[0], e[1], e[2]);
        var m = new THREE.Mesh(lidGeo, lidMat); m.visible = false; m.frustumCulled = false;
        holder.add(m); g.add(holder); return m;
      });
    }
    hb.add(g); F.parts = g;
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
    try { F = measure(rig); if (F) { addMorphs(F); addParts(rig, F); if (F._dark) F._dark.pts = null; } } catch (e) { F = null; if (window.console) console.warn("face", e); }
    if (F) { F.w = {}; CH.forEach(function (c) { F.w[c] = 0; }); F.shut = 0; F.blinkT = 1 + Math.random() * 3; F.t = Math.random() * 10; }
    rig._face = F;
    return F;
  }
  // what the face is aiming for: each channel 0..1, plus eyes shut and talking
  var MOOD_SET = {
    neutral: {},
    happy: { smile: 1 },
    sad: { frown: 1 },
    angry: { angry: 1 },
    surprised: { browUp: 1, jaw: 0.7 },
    pain: { pain: 1, jaw: 0.3, shut: 0.35 }
  };
  function update(rig, dt, want) {
    var F = ensure(rig);
    if (!F) return;
    want = want || {};
    F.t += dt;
    var k = Math.min(1, dt * 9);
    for (var i = 0; i < CH.length; i++) { var c = CH[i], tv = want[c] || 0; F.w[c] += (tv - F.w[c]) * k; }
    // talking moves the jaw on top of the mood
    var jaw = F.w.jaw;
    if (want.talk) jaw = Math.max(jaw, 0.15 + 0.55 * Math.abs(Math.sin(F.t * 11 + Math.sin(F.t * 4.3) * 1.8)));
    F.meshes.forEach(function (m) {
      if (!m.userData.faceMorph || !m.morphTargetInfluences) return;
      setMorphMat(m);   // an outfit or wardrobe change may swap the material
      for (var j = 0; j < CH.length; j++) m.morphTargetInfluences[j] = CH[j] === "jaw" ? jaw : F.w[CH[j]];
    });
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
    if (F.lids) for (var l = 0; l < F.lids.length; l++) {
      var ld = F.lids[l]; ld.visible = F.shut > 0.03;
      if (ld.userData.U) ld.userData.U.uShut.value = F.shut; else ld.rotation.x = -1.3 * (1 - F.shut);
    }
  }

  /* ---------- the player ---------- */
  var smileT = 4, smileOn = 0, btn = null;
  function playerWant(st, dt, mode) {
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
  function updatePlayer(st, dt, mode) {
    var p = st.player;
    if (!p || !p.rig || p.humanRig || p.inVehicle && !p.rig) return;
    update(p.rig, dt, playerWant(st, dt, mode));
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
    if (F && F.body) {
      // the nose tip and eye line, carried by the head bone
      var m = new THREE.Matrix4().multiplyMatrices(hb.matrixWorld, F.body.skeleton.boneInverses[2]).multiply(F.body.bindMatrix);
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
    return { c: c, yaw: yaw };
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
  function tap(x, y) {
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
      if (moving || (me && me.move) || st.player.inVehicle || st.appMode !== "game" || !fc.who || !fc.who.rig.root.parent) fc.on = false;
    }
    fc.k += ((fc.on ? 1 : 0) - fc.k) * Math.min(1, dt * 5);
    if (fc.k < 0.002) { fc.k = 0; return false; }
    var f = fc.who && faceOf(fc.who);
    if (!f) { fc.on = false; fc.k = 0; return false; }
    var a = f.yaw + fc.orbit, fp = new THREE.Vector3(f.c.x + Math.sin(a) * fc.dist, f.c.y + 0.015, f.c.z + Math.cos(a) * fc.dist);
    var k = fc.k * fc.k * (3 - 2 * fc.k);
    cam.position.copy(pos).lerp(fp, k);
    cam.lookAt(tgt.clone().lerp(f.c, k));
    return true;
  }
  function orbit(dx) { if (!fc.on) return false; fc.orbit -= dx * 0.008; return true; }
  function zoom(dy) { if (!fc.on) return false; fc.dist = Math.max(0.28, Math.min(1.6, fc.dist * (1 + dy * 0.001))); return true; }

  return { init: init, update: update, updatePlayer: updatePlayer, updateNpc: updateNpc, ensure: ensure, setMood: setMood,
    tap: tap, camera: camera, orbit: orbit, zoom: zoom, closeUpOn: function () { return fc.on; },
    mood: function () { return mood; }, MOODS: MOODS, _measure: measure };
})();
