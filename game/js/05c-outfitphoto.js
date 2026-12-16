/* Outfit from a photo. MediaPipe finds the body (33 landmarks + a person
   mask); we then read the picture along the body:
   - skin tone from the face, so we can tell skin from fabric;
   - along each arm: where the sleeve ends; along each leg: where the
     trousers/shorts end; the midriff: crop top or not; neckline depth;
   - between the knees: fabric there = skirt/dress (and its hem);
   - leg width from the mask: skinny vs wide-leg;
   - colours by clustering the fabric pixels (two clusters: a strong
     second colour means stripes or a print);
   - fabric from colour + cut (blue mid-saturation bottoms = denim, very
     tight dark legs = lycra, loose long-sleeve = fleece hoodie...);
   - shoes from the feet: skin = sandals, white = sneakers, a dark shaft
     above the ankle = boots.
   The result is an outfit in the same format as the built-in ones. */
LVS.OutfitPhoto = (function () {
  var landmarker = null;
  async function getLandmarker() {
    if (landmarker) return landmarker;
    var base = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
    var mod = await import(base + "/vision_bundle.mjs");
    var fs = await mod.FilesetResolver.forVisionTasks(base + "/wasm");
    var models = ["pose_landmarker_full", "pose_landmarker_lite"];
    for (var i = 0; i < models.length; i++) {
      try {
        landmarker = await mod.PoseLandmarker.createFromOptions(fs, {
          baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/" + models[i] + "/float16/1/" + models[i] + ".task", delegate: "CPU" },
          runningMode: "IMAGE", numPoses: 1, outputSegmentationMasks: true
        });
        return landmarker;
      } catch (e) { if (i === models.length - 1) throw e; }
    }
  }

  function loadImage(file) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error("not an image")); };
      img.src = URL.createObjectURL(file);
    });
  }

  async function fromFile(file, say) {
    say = say || function () {};
    var img = await loadImage(file);
    var sc = Math.min(1, 900 / Math.max(img.width, img.height));
    var c = document.createElement("canvas");
    c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    var ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    say("Loading the body-pose AI…");
    var pl = await getLandmarker();
    say("Finding the body…");
    var r = pl.detect(c);
    if (!r || !r.landmarks || !r.landmarks[0]) throw new Error("no person found in the photo");
    var mask = null;
    if (r.segmentationMasks && r.segmentationMasks[0]) {
      var m = r.segmentationMasks[0];
      mask = { w: m.width, h: m.height, data: m.getAsFloat32Array() };
    }
    var px = ctx.getImageData(0, 0, c.width, c.height);
    say("Reading the outfit…");
    return analyze({ w: c.width, h: c.height, data: px.data }, r.landmarks[0], mask);
  }

  /* ---------------------------------------------------------- colour */
  function toLab(rgb) {
    function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    var r = lin(rgb[0]), g = lin(rgb[1]), b = lin(rgb[2]);
    var x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  }
  function dE(a, b) { var A = toLab(a), B = toLab(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); }
  // the same fabric in light and in shade: hue and chroma count, brightness much less
  function dEshade(a, b) { var A = toLab(a), B = toLab(b); return Math.hypot((A[0] - B[0]) * 0.35, A[1] - B[1], A[2] - B[2]); }
  function hsv(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d > 1e-6) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
    return [h, mx ? d / mx : 0, mx];
  }
  function median(cols) {
    if (!cols.length) return null;
    var out = [0, 0, 0];
    for (var k = 0; k < 3; k++) { var a = cols.map(function (c) { return c[k]; }).sort(function (x, y) { return x - y; }); out[k] = a[a.length >> 1]; }
    return out;
  }
  function toHex(c) { return "#" + c.map(function (v) { return ("0" + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2); }).join(""); }
  // two-means in Lab; returns clusters sorted by size
  function cluster2(cols) {
    if (cols.length < 4) return [{ c: median(cols) || [128, 128, 128], n: cols.length }];
    var L = cols.map(toLab), a = L[0], b = L[0], far = 0;
    L.forEach(function (x) { var d = Math.hypot(x[0] - a[0], x[1] - a[1], x[2] - a[2]); if (d > far) { far = d; b = x; } });
    var ca = a.slice(), cb = b.slice(), asg = new Array(L.length);
    for (var it = 0; it < 8; it++) {
      var sa = [0, 0, 0], sb = [0, 0, 0], na = 0, nb = 0;
      L.forEach(function (x, i) {
        var da = Math.hypot(x[0] - ca[0], x[1] - ca[1], x[2] - ca[2]), db = Math.hypot(x[0] - cb[0], x[1] - cb[1], x[2] - cb[2]);
        asg[i] = da <= db ? 0 : 1;
        if (!asg[i]) { na++; sa[0] += x[0]; sa[1] += x[1]; sa[2] += x[2]; } else { nb++; sb[0] += x[0]; sb[1] += x[1]; sb[2] += x[2]; }
      });
      if (na) ca = [sa[0] / na, sa[1] / na, sa[2] / na];
      if (nb) cb = [sb[0] / nb, sb[1] / nb, sb[2] / nb];
    }
    var A = [], B = [];
    cols.forEach(function (c, i) { (asg[i] ? B : A).push(c); });
    var res = [{ c: median(A), n: A.length }, { c: median(B), n: B.length }].filter(function (x) { return x.n; });
    res.sort(function (x, y) { return y.n - x.n; });
    return res;
  }
  function colourName(c) {
    var h = hsv(c), H = h[0], S = h[1], V = h[2];
    if (V < 0.18 || (V < 0.26 && S < 0.3)) return "black";
    if (S < 0.14) return V > 0.85 ? "white" : (V > 0.55 ? "light grey" : "grey");
    if (S < 0.3 && V > 0.75 && H > 20 && H < 60) return "cream";
    var names = [[15, "red"], [40, "orange"], [65, "yellow"], [160, "green"], [195, "teal"], [255, "blue"], [290, "purple"], [335, "pink"], [360, "red"]];
    var n = "red";
    for (var i = 0; i < names.length; i++) if (H < names[i][0]) { n = names[i][1]; break; }
    if (n === "orange" && V < 0.6) n = "brown";
    if (n === "red" && S < 0.4 && V > 0.6) n = "pink";
    if (n === "blue" && S < 0.55 && V < 0.75) n = "denim blue";
    return (V < 0.45 && n !== "brown" ? "dark " : "") + n;
  }

  /* ---------------------------------------------------------- analysis */
  function analyze(img, lm, mask) {
    var W = img.w, H = img.h, D = img.data;
    function P(i) { return [lm[i].x * W, lm[i].y * H]; }
    function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    function inMask(x, y) {
      if (!mask) return true;
      var mx = Math.min(mask.w - 1, Math.max(0, Math.round(x / W * mask.w))), my = Math.min(mask.h - 1, Math.max(0, Math.round(y / H * mask.h)));
      return mask.data[my * mask.w + mx] > 0.5;
    }
    var scale = Math.hypot(P(11)[0] - P(12)[0], P(11)[1] - P(12)[1]);  // shoulder width, px
    var rad = Math.max(2, Math.round(scale * 0.045));
    function patch(p, rr) {
      rr = rr || rad;
      var cols = [];
      for (var dy = -rr; dy <= rr; dy += Math.max(1, rr >> 1)) for (var dx = -rr; dx <= rr; dx += Math.max(1, rr >> 1)) {
        var x = Math.round(p[0] + dx), y = Math.round(p[1] + dy);
        if (x < 0 || y < 0 || x >= W || y >= H || !inMask(x, y)) continue;
        var o = (y * W + x) * 4; cols.push([D[o], D[o + 1], D[o + 2]]);
      }
      return cols.length ? median(cols) : null;
    }
    // skin: cheeks and the bridge of the nose (avoids hair, eyes and lips)
    var nose = P(0), mL = P(9), mR = P(10), eL = P(2), eR = P(5);
    var skinCols = [patch(lerp(nose, eL, 0.45)), patch(lerp(nose, eR, 0.45)), patch(lerp(lerp(eL, mL, 0.6), nose, 0.2)), patch(lerp(lerp(eR, mR, 0.6), nose, 0.2))].filter(Boolean);
    var skin = median(skinCols) || [190, 140, 110];
    function isSkin(c) {
      if (!c) return false;
      var h = hsv(c), hs = hsv(skin);
      return dE(c, skin) < 17 || (dE(c, skin) < 26 && Math.abs(h[0] - hs[0]) < 14 && Math.abs(h[1] - hs[1]) < 0.16);
    }
    function along(a, b, n, fn) { var out = []; for (var k = 0; k <= n; k++) out.push(fn(lerp(a, b, k / n), k / n)); return out; }

    var shL = P(11), shR = P(12), hpL = P(23), hpR = P(24), knL = P(25), knR = P(26), anL = P(27), anR = P(28);
    var elL = P(13), elR = P(14), wrL = P(15), wrR = P(16);
    var shM = lerp(shL, shR, 0.5), hpM = lerp(hpL, hpR, 0.5);
    var torsoLen = Math.hypot(shM[0] - hpM[0], shM[1] - hpM[1]);

    // torso fabric samples (inner 70% of the shoulder-hip quad)
    var torso = [], torsoSkin = 0, torsoN = 0;
    for (var ty = 0.12; ty <= 0.95; ty += 0.06) for (var tx = 0.18; tx <= 0.82; tx += 0.08) {
      var p = lerp(lerp(shL, hpL, ty), lerp(shR, hpR, ty), tx), c = patch(p, Math.max(1, rad >> 1));
      if (!c) continue;
      torsoN++;
      if (isSkin(c)) torsoSkin++; else torso.push({ c: c, ty: ty });
    }
    // midriff: skin between the bust and the hips = crop top (or bikini)
    function centreSkin(t) { return isSkin(patch(lerp(shM, hpM, t))); }
    var hemT = null;   // where fabric starts, scanning up from the hips
    for (var s2 = 1.0; s2 >= 0.3; s2 -= 0.04) if (!centreSkin(s2)) { hemT = s2; break; }
    var midSkin = centreSkin(0.75) || centreSkin(0.82);
    // under-bust sits ~38% down the torso
    var hem = 0.0;
    if (midSkin && hemT !== null) hem = Math.max(0, Math.min(1, (1 - hemT) / (1 - 0.38)));
    else {
      var below = patch(lerp(hpM, lerp(knL, knR, 0.5), 0.12)), topC = median(torso.map(function (o) { return o.c; }));
      if (below && topC && dE(below, topC) < 14) hem = -0.12;
    }
    // neckline: how far below the shoulder line the fabric starts
    var neckT = 0;
    for (var s3 = 0.0; s3 <= 0.5; s3 += 0.03) { if (!isSkin(patch(lerp(shM, hpM, s3)))) { neckT = s3; break; } neckT = s3; }
    var neck = neckT < 0.07 ? "crew" : (neckT < 0.2 ? "scoop" : "v");
    // sleeves: first skin along each arm (0 = shoulder, 1 = wrist)
    function sleeveEnd(sh, el, wr) {
      var pts = along(sh, el, 5, function (p) { return p; }).concat(along(el, wr, 5, function (p) { return p; }).slice(1));
      for (var k = 1; k < pts.length; k++) if (isSkin(patch(pts[k]))) return k / (pts.length - 1);
      return 1.02;
    }
    var slv = (sleeveEnd(shL, elL, wrL) + sleeveEnd(shR, elR, wrR)) / 2;
    var sleeve = slv < 0.12 ? -1 : Math.min(1.02, slv - 0.04);
    // shoulder tops: skin between the neck and the shoulder = straps
    var shoulderSkin = isSkin(patch(lerp(lerp(shL, shR, 0.2), nose, 0.12))) && isSkin(patch(lerp(lerp(shL, shR, 0.8), nose, 0.12)));
    // legs: first skin from the hip down (0 = hip, 1 = ankle)
    function legEnd(hp, kn, an) {
      var pts = along(hp, kn, 6, function (p) { return p; }).concat(along(kn, an, 6, function (p) { return p; }).slice(1));
      for (var k = 1; k < pts.length; k++) if (isSkin(patch(pts[k]))) return k / (pts.length - 1);
      return 1.0;
    }
    var leg = (legEnd(hpL, knL, anL) + legEnd(hpR, knR, anR)) / 2;
    // between the legs: fabric = skirt/dress
    var kneeM = lerp(knL, knR, 0.5), skirtHem = null, gapFabric = 0, gapN = 0;
    var bottomCols = [];
    along(hpL, knL, 6, function (p, t) { if (t > 0.08 && t < 0.95) { var c = patch(p); if (c && !isSkin(c)) bottomCols.push(c); } return 0; });
    along(hpR, knR, 6, function (p, t) { if (t > 0.08 && t < 0.95) { var c = patch(p); if (c && !isSkin(c)) bottomCols.push(c); } return 0; });
    var botC = median(bottomCols);
    for (var g = 0.35; g <= 1.6; g += 0.08) {
      var pg = lerp(hpM, kneeM, g), cg = inMask(pg[0], pg[1]) ? patch(pg) : null;
      gapN++;
      if (cg && !isSkin(cg) && botC && dE(cg, botC) < 18) { gapFabric++; skirtHem = g; } else if (skirtHem !== null) break;
    }
    // legs standing together leave fabric between the knees in trousers too: when the fabric
    // runs down both legs to the ankles it is trousers, unless the gap is covered down the shins (a maxi)
    var isSkirt = skirtHem !== null && skirtHem > 0.5 && gapFabric >= 3 && !(leg >= 0.9 && skirtHem < 1.3);
    if (isSkirt && leg >= 0.9) {        // wide trousers can touch down the shins: a long skirt also fills the gap between the ankles
      var ank = lerp(kneeM, lerp(anL, anR, 0.5), 0.8), ca = inMask(ank[0], ank[1]) ? patch(ank) : null;
      if (!ca || isSkin(ca) || dEshade(ca, botC) > 16) isSkirt = false;
    }
    // leg width at the knee (mask run) vs the distance between the knees
    var kneeGap = Math.abs(knL[0] - knR[0]);
    function runWidth(p) {
      if (!mask) return kneeGap * 0.6;
      var y = p[1], x0 = p[0], l = x0, r = x0;
      while (l > 0 && inMask(l - 1, y)) l--;
      while (r < W - 1 && inMask(r + 1, y)) r++;
      return r - l;
    }
    var shinW = (runWidth(lerp(knL, anL, 0.45)) + runWidth(lerp(knR, anR, 0.45))) / 2;
    var wide = shinW > scale * 0.42, skinny = shinW < scale * 0.34;
    // shoes
    function footInfo(heel, toe, an, kn) {
      var c = patch(lerp(heel, toe, 0.5)) || patch(toe);
      var shaft = patch(lerp(an, kn, 0.18));
      return { c: c, skin: isSkin(c), shaftSkin: isSkin(shaft), shaft: shaft };
    }
    var fL = footInfo(P(29), P(31), anL, knL), fR = footInfo(P(30), P(32), anR, knR);
    var shoeC = median([fL.c, fR.c].filter(Boolean)) || [240, 240, 240];

    // ---- colours of the top: only above the waistband (high-waisted bottoms fill the lower torso)
    var waistT = 1.1;
    if (botC) for (var wt = 0.3; wt <= 1.0; wt += 0.04) {
      var wc = patch(lerp(shM, hpM, wt)), wc2 = patch(lerp(shM, hpM, Math.min(1, wt + 0.08)));
      if (wc && wc2 && dE(wc, botC) < 14 && dE(wc2, botC) < 14) { waistT = wt; break; }
    }
    var above = torso.filter(function (o) { return o.ty < waistT - 0.02; });
    if (above.length >= 4) torso = above;
    var tops = cluster2(torso.map(function (o) { return o.c; }));
    var topC = tops[0] ? tops[0].c : [200, 200, 200], topC2 = tops[1] ? tops[1].c : topC;
    var print = 0;
    if (tops[1] && tops[1].n > torso.length * 0.22 && dE(topC, topC2) > 25) {
      // stripes: the two colours alternate down the centre line
      var seq = along(shM, hpM, 24, function (p) { var c = patch(p, Math.max(1, rad >> 1)); return c ? (dE(c, topC) < dE(c, topC2) ? 0 : 1) : -1; });
      var flips = 0; for (var q = 1; q < seq.length; q++) if (seq[q] >= 0 && seq[q - 1] >= 0 && seq[q] !== seq[q - 1]) flips++;
      print = flips >= 6 ? 2 : 1;
    }

    // ---- decide the pieces
    var pieces = [], parts = [];
    var torsoSkinFrac = torsoN ? torsoSkin / torsoN : 0;
    var bikini = torsoSkinFrac > 0.55 && leg < 0.12 && !isSkirt;
    if (bikini) {
      var chest = median([patch(lerp(lerp(shL, hpL, 0.3), lerp(shR, hpR, 0.3), 0.25)), patch(lerp(lerp(shL, hpL, 0.3), lerp(shR, hpR, 0.3), 0.75))].filter(Boolean)) || topC;
      var crotch = patch(lerp(hpM, kneeM, 0.12)) || chest;
      pieces.push({ kind: "bikiniTop", color: toHex(chest), fabric: "lycra" });
      pieces.push({ kind: "bikiniBottom", color: toHex(crotch), fabric: "lycra" });
      parts.push(colourName(chest) + " bikini");
    } else {
      var hv = hsv(topC), longS = sleeve > 0.6;
      var torsoW = runWidth(lerp(shM, hpM, 0.6)), loose = torsoW > scale * 1.18;
      var top = { kind: "top", color: toHex(topC), color2: toHex(topC2), neck: neck, sleeve: sleeve, hem: hem, print: print };
      if (sleeve < 0) {
        top.style = hem > 0.85 ? "bra" : "plain"; top.straps = shoulderSkin ? 0.3 : 0.6;
        top.fabric = hem > 0.85 ? "lycra" : (hv[1] > 0.1 && hv[2] > 0.5 ? "satin" : "rib"); top.fit = 0.006;
        parts.push(colourName(topC) + (hem > 0.85 ? " sports top" : " cami"));
      } else if (longS && loose) {
        top.style = "hoodie"; top.fabric = "fleece"; top.fit = 0.04; top.neck = "crew";
        parts.push(colourName(topC) + " hoodie");
      } else {
        top.style = "tee"; top.fabric = hem > 0.4 || !loose ? "rib" : "cotton"; top.fit = loose ? 0.018 : 0.008;
        parts.push(colourName(topC) + (longS ? " long-sleeve top" : (hem > 0.4 ? " crop top" : " tee")));
      }
      if (isSkirt && botC && dEshade(botC, topC) < 12) {
        // a dress: the top carries on into the skirt
        top.hem = 0; top.style = top.style === "hoodie" ? "plain" : top.style;
        pieces.push(top);
        pieces.push({ kind: "skirt", hem: Math.max(-1.1, 1 - skirtHem), flare: wide ? 1.3 : 1.15, color: toHex(botC), fabric: top.fabric === "satin" ? "satin" : "cotton" });
        parts[parts.length - 1] = colourName(botC) + " dress";
      } else {
        pieces.push(top);
        if (isSkirt) {
          pieces.push({ kind: "skirt", hem: Math.max(-1.1, 1 - skirtHem), flare: wide ? 1.3 : 1.18, color: toHex(botC), fabric: "suit" });
          parts.push(colourName(botC) + " skirt");
        } else if (botC) {
          var bh = hsv(botC);
          var denim = bh[0] > 190 && bh[0] < 240 && bh[1] > 0.12 && bh[1] < 0.75 && (bh[2] > 0.3 || bh[1] > 0.35);
          var b = { kind: "bottom", color: toHex(botC), waist: 0.8, leg: leg > 0.95 ? 1.0 : Math.max(0.15, leg - 0.03) };
          if (denim) { b.style = "jeans"; b.fabric = "denim"; b.color2 = "#c9973f"; b.fit = skinny ? 0.008 : 0.014; b.flare = wide ? 0.07 : 0.015; parts.push(colourName(botC) + (b.leg < 0.6 ? " denim shorts" : (wide ? " wide-leg jeans" : " jeans"))); }
          else if (skinny && b.leg > 0.85) { b.style = "plain"; b.fabric = "lycra"; b.fit = 0.006; b.waist = 1.0; parts.push(colourName(botC) + " leggings"); }
          else if (wide) { b.style = "trousers"; b.fabric = "suit"; b.fit = 0.02; b.flare = 0.08; parts.push(colourName(botC) + " wide trousers"); }
          else { b.style = b.leg < 0.6 ? "plain" : "joggers"; b.fabric = b.leg < 0.6 ? "cotton" : "fleece"; b.fit = 0.016; b.cuff = b.leg > 0.9; parts.push(colourName(botC) + (b.leg < 0.6 ? " shorts" : " trousers")); }
          pieces.push(b);
        }
      }
    }
    // shoes
    if (fL.skin && fR.skin) {
      if (!bikini) { pieces.push({ kind: "shoes", style: "sandal", color: "#6b4a2e", color2: "#6b4a2e" }); parts.push("sandals"); }
      else parts.push("barefoot");
    } else {
      var sh = hsv(shoeC), boot = !fL.shaftSkin && !fR.shaftSkin && fL.shaft && botC && dE(fL.shaft, botC) > 20 && dE(fL.shaft, shoeC) < 15;
      if (boot) { pieces.push({ kind: "shoes", style: "boot", color: toHex(shoeC), color2: "#111111" }); parts.push(colourName(shoeC) + " boots"); }
      else if (sh[1] < 0.15 && sh[2] > 0.7) { pieces.push({ kind: "shoes", style: "sneaker", color: toHex(shoeC), color2: "#f4f4f2" }); parts.push(colourName(shoeC) + " sneakers"); }
      else { pieces.push({ kind: "shoes", style: "sneaker", color: toHex(shoeC), color2: "#efefec" }); parts.push(colourName(shoeC) + " shoes"); }
    }
    return {
      label: parts.join(", "),
      pieces: pieces,
      debug: { skin: toHex(skin), sleeve: sleeve, hem: hem, neck: neck, leg: leg, skirt: isSkirt, skirtHem: skirtHem, waist: waistT, shinW: shinW / scale, torsoSkin: torsoSkinFrac, print: print }
    };
  }

  return { fromFile: fromFile, analyze: analyze };
})();
