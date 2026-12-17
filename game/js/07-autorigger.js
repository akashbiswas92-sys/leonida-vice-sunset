LVS.AutoRigger = (function () {
  var BONE_NAMES = ["Hips","Spine","Head","L Clav","L Arm","L Forearm","R Clav","R Arm","R Forearm","L Thigh","L Shin","R Thigh","R Shin"];
  var COMPAT_BONES = [
    [0, 1, 9, 11], [1, 0, 2, 3, 6], [2, 1],
    [3, 1, 4], [4, 3, 5], [5, 4],
    [6, 1, 7], [7, 6, 8], [8, 7],
    [9, 0, 10], [10, 9], [11, 0, 12], [12, 11]
  ];
  var CORE_MIRROR = { 3:6, 6:3, 4:7, 7:4, 5:8, 8:5, 9:11, 11:9, 10:12, 12:10 };
  /* Detail bones (fixed, after the 13 core bones): hands, fingers, thumbs,
     feet and toes, then the middle and end finger joints and the thumb's
     second joint (23-28), so the fingers can close into a fist. Their weights are split off the forearm / shin weights
     at build time, so painting stays on the 13 core bones. Extra bones
     start after them, at EXTRA0. */
  var NCORE = 13, EXTRA0 = 29;
  var DETAIL_NAMES = ["L Hand", "R Hand", "L Fingers", "L Thumb", "R Fingers", "R Thumb", "L Foot", "R Foot", "L Toes", "R Toes",
    "L Fingers 2", "L Fingers 3", "L Thumb 2", "R Fingers 2", "R Fingers 3", "R Thumb 2"];
  var DETAIL_CORE = { 13: 5, 14: 8, 15: 5, 16: 5, 17: 8, 18: 8, 19: 10, 20: 12, 21: 10, 22: 12, 23: 5, 24: 5, 25: 5, 26: 8, 27: 8, 28: 8 }; // the core bone each one splits from
  var ALL_MIRROR = Object.assign({ 13: 14, 14: 13, 15: 17, 17: 15, 16: 18, 18: 16, 19: 20, 20: 19, 21: 22, 22: 21, 23: 26, 26: 23, 24: 27, 27: 24, 25: 28, 28: 25 }, CORE_MIRROR);
  function boneName(i) {
    if (i < NCORE) return BONE_NAMES[i];
    if (i < EXTRA0) return DETAIL_NAMES[i - NCORE];
    return "Extra " + (i - EXTRA0 + 1);
  }
  // the core bone a skin index belongs to (detail bones map to their limb)
  function coreOf(b) { return b >= NCORE && b < EXTRA0 ? DETAIL_CORE[b] : b; }
  var PART_COLORS = [
    [250,198,56],[42,226,252],[252,110,198],
    [182,138,252],[252,100,130],[36,242,216],
    [182,138,252],[252,158,64],[92,238,120],
    [82,168,252],[252,92,92],[82,168,252],[252,92,92]
  ];
  // Module-level scratch to avoid per-vertex allocations
  var _wScratch = new Float32Array(13);
  var _dScratch = new Float32Array(13);
  var _swCache = new WeakMap();

  function defaultJoints() {
    return {
      hips: [0, 0.92, 0], neck: [0, 1.44, 0],
      shL: [0.20, 1.39, 0], elbL: [0.36, 1.15, 0], wrsL: [0.46, 0.92, 0],
      shR: [-0.20, 1.39, 0], elbR: [-0.36, 1.15, 0], wrsR: [-0.46, 0.92, 0],
      knL: [0.11, 0.48, 0], ankL: [0.11, 0.08, 0],
      knR: [-0.11, 0.48, 0], ankR: [-0.11, 0.08, 0]
    };
  }

  /* Models can carry their own skin weights for the 13 core bones as
     custom vertex attributes _LVSW0.._LVSW3 (bones 0-12, normalised
     bytes), plus _LVSW4 = hand L/R, foot L/R markers used to place the
     wrists and ankles. The bundled hero ships MakeHuman's hand-made
     weights this way; the analytic capsule weights below tear on its
     shoulders. Returns {w: n*13, m: n*4} already in rig orientation
     (mirrored L<->R when the model faces the other way), or null. */
  function storedWeights(geo, matWorld) {
    if (!geo.attributes._lvsw0) return null;
    // decoded once per geometry and orientation (painting redraws often)
    var ck = matWorld ? Array.prototype.join.call(matWorld.elements, ",") : "-";
    var cache = _swCache.get(geo);
    if (!cache) { cache = {}; _swCache.set(geo, cache); }
    if (cache[ck]) return cache[ck];
    var keys = Object.keys(cache);
    if (keys.length > 3) delete cache[keys[0]];
    return (cache[ck] = decodeStoredWeights(geo, matWorld));
  }
  function decodeStoredWeights(geo, matWorld) {
    var at = [];
    for (var k = 0; k < 5; k++) {
      at.push(geo.attributes["_lvsw" + k]);
      if (!at[k]) return null;
    }
    var pos = geo.attributes.position, n = pos.count;
    var W = new Float32Array(n * 13), Mk = new Float32Array(n * 4);
    function rd(attr, i, c) {
      var v = attr.array[i * attr.itemSize + c];
      return (attr.normalized && attr.array instanceof Uint8Array) ? v / 255 : v;
    }
    for (var i = 0; i < n; i++) {
      for (var b = 0; b < 13; b++) W[i * 13 + b] = rd(at[b >> 2], i, b & 3);
      for (var m = 0; m < 4; m++) Mk[i * 4 + m] = rd(at[4], i, m);
    }
    // left-side bones must sit at +x: if the weights say otherwise the
    // model was turned round (Flip), so swap the sides
    var v = new THREE.Vector3(), side = 0;
    for (var i2 = 0; i2 < n; i2 += 7) {
      v.fromBufferAttribute(pos, i2);
      if (matWorld) v.applyMatrix4(matWorld);
      var o = i2 * 13;
      side += v.x * ((W[o + 3] + W[o + 4] + W[o + 5] + W[o + 9] + W[o + 10]) - (W[o + 6] + W[o + 7] + W[o + 8] + W[o + 11] + W[o + 12]));
    }
    if (side < 0) {
      var tmp = new Float32Array(13);
      for (var i3 = 0; i3 < n; i3++) {
        var o3 = i3 * 13;
        for (var b3 = 0; b3 < 13; b3++) tmp[b3] = W[o3 + b3];
        for (var b4 = 0; b4 < 13; b4++) W[o3 + (CORE_MIRROR[b4] !== undefined ? CORE_MIRROR[b4] : b4)] = tmp[b4];
        var t0 = Mk[i3 * 4]; Mk[i3 * 4] = Mk[i3 * 4 + 1]; Mk[i3 * 4 + 1] = t0;
        var t2 = Mk[i3 * 4 + 2]; Mk[i3 * 4 + 2] = Mk[i3 * 4 + 3]; Mk[i3 * 4 + 3] = t2;
      }
    }
    return { w: W, m: Mk };
  }

  /* Joint centres from stored weights: each joint is where its two bones
     share vertices (weighted by wa*wb); wrists/ankles from the markers. */
  function jointsFromWeights(srcGrp) {
    var acc = {}, found = false, v = new THREE.Vector3();
    function add(key, x, y, z, w) {
      if (w <= 1e-4) return;
      var a = acc[key] || (acc[key] = [0, 0, 0, 0]);
      a[0] += x * w; a[1] += y * w; a[2] += z * w; a[3] += w;
    }
    var pairs = { hipsL: [0, 9], hipsR: [0, 11], neck: [1, 2], shL: [3, 4], shR: [6, 7],
      elbL: [4, 5], elbR: [7, 8], knL: [9, 10], knR: [11, 12] };
    srcGrp.updateMatrixWorld(true);
    srcGrp.traverse(function (o) {
      if (!o.isMesh || !o.geometry || o.userData.isWeightOverlay) return;
      var sw = storedWeights(o.geometry, o.matrixWorld);
      if (!sw) return;
      found = true;
      var pos = o.geometry.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        var b = i * 13;
        for (var key in pairs) add(key, v.x, v.y, v.z, sw.w[b + pairs[key][0]] * sw.w[b + pairs[key][1]]);
        var mk = i * 4;
        add("wrsL", v.x, v.y, v.z, sw.m[mk] * (1 - sw.m[mk]));
        add("wrsR", v.x, v.y, v.z, sw.m[mk + 1] * (1 - sw.m[mk + 1]));
        add("ankL", v.x, v.y, v.z, sw.m[mk + 2] * (1 - sw.m[mk + 2]));
        add("ankR", v.x, v.y, v.z, sw.m[mk + 3] * (1 - sw.m[mk + 3]));
      }
    });
    if (!found) return null;
    var j = defaultJoints();
    function c(key, fb) { var a = acc[key]; return a && a[3] > 1e-6 ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : fb; }
    var hL = c("hipsL", null), hR = c("hipsR", null);
    if (hL && hR) j.hips = [0, (hL[1] + hR[1]) * 0.5, (hL[2] + hR[2]) * 0.5];
    var nk = c("neck", j.neck); j.neck = [0, nk[1], nk[2]];
    ["shL", "shR", "elbL", "elbR", "knL", "knR", "wrsL", "wrsR", "ankL", "ankR"].forEach(function (k) { j[k] = c(k, j[k]); });
    return j;
  }

  function autoDetectJoints(srcGrp) {
    var jw = jointsFromWeights(srcGrp);
    if (jw) return jw;
    var j = defaultJoints();
    var verts = [], minY = 1e9, maxY = -1e9, v = new THREE.Vector3();
    srcGrp.updateMatrixWorld(true);
    srcGrp.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      var pos = o.geometry.attributes.position;
      var stride = Math.max(1, Math.floor(pos.count / 12000));
      for (var i = 0; i < pos.count; i += stride) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        verts.push(v.x, v.y, v.z);
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
      }
    });
    if (!verts.length) return j;
    var H = Math.max(0.5, maxY - minY);
    function clamp(val, lo, hi) { return Math.max(lo, Math.min(hi, val)); }

    var neckY = minY + 0.82 * H, bestNeckW = 1e9;
    for (var s = 0; s <= 9; s++) {
      var sy = minY + (0.77 + s * 0.01) * H, band = 0.012 * H;
      var lx = 1e9, rx = -1e9, cnt = 0;
      for (var i = 0; i < verts.length; i += 3) {
        if (Math.abs(verts[i + 1] - sy) <= band && Math.abs(verts[i]) < 0.22 * H) {
          if (verts[i] < lx) lx = verts[i]; if (verts[i] > rx) rx = verts[i]; cnt++;
        }
      }
      if (cnt > 4 && (rx - lx) < bestNeckW) { bestNeckW = rx - lx; neckY = sy; }
    }
    neckY = clamp(neckY, minY + 0.79 * H, minY + 0.85 * H);

    var crotchY = minY + 0.455 * H;
    for (var c = 0; c <= 14; c++) {
      var cy = minY + (0.35 + c * 0.015) * H, bandC = 0.014 * H;
      var hasMid = false, hasL = false, hasR = false;
      for (var i2 = 0; i2 < verts.length; i2 += 3) {
        if (Math.abs(verts[i2 + 1] - cy) <= bandC) {
          var vx = verts[i2];
          if (Math.abs(vx) < 0.016 * H) hasMid = true;
          else if (vx > 0.02 * H) hasL = true;
          else if (vx < -0.02 * H) hasR = true;
        }
      }
      if (hasMid && hasL && hasR) { crotchY = cy; break; }
    }
    var hipsY = clamp(crotchY + 0.055 * H, minY + 0.46 * H, minY + 0.56 * H);
    j.neck = [0, neckY, 0]; j.hips = [0, hipsY, 0];

    var shScanY = neckY - 0.03 * H, shMaxX = 0;
    for (var i3 = 0; i3 < verts.length; i3 += 3) {
      if (Math.abs(verts[i3 + 1] - shScanY) <= 0.025 * H && Math.abs(verts[i3]) < 0.22 * H) {
        if (Math.abs(verts[i3]) > shMaxX) shMaxX = Math.abs(verts[i3]);
      }
    }
    var shX = clamp(shMaxX > 0 ? shMaxX * 0.85 : 0.115 * H, 0.095 * H, 0.145 * H);
    var shY = neckY - 0.025 * H;
    j.shL = [shX, shY, 0]; j.shR = [-shX, shY, 0];

    function detectArm(sign) {
      var cand = [];
      for (var i4 = 0; i4 < verts.length; i4 += 3) {
        var vx = verts[i4], vy = verts[i4 + 1], vz = verts[i4 + 2];
        if (vy > minY + 0.30 * H && vx * sign > shX + 0.03 * H) cand.push([vx, vy, vz]);
      }
      if (cand.length < 8) {
        // No geometry out to the side: the arms hang down along the body, so
        // place elbow/wrist hugging the torso instead of inventing a T-pose.
        return {
          elb: [sign * (shX + 0.045), shY - 0.26, 0.015],
          wrs: [sign * (shX + 0.060), shY - 0.50, 0.035]
        };
      }
      cand.sort(function (a, b) { return (b[0] * sign) - (a[0] * sign); });
      var take = Math.max(4, Math.floor(cand.length * 0.05)), tx = 0, ty = 0, tz = 0;
      for (var k = 0; k < take; k++) { tx += cand[k][0]; ty += cand[k][1]; tz += cand[k][2]; }
      tx /= take; ty /= take; tz /= take;
      var sx0 = sign * shX, sy0 = shY;
      var wx = sx0 + (tx - sx0) * 0.88, wy = sy0 + (ty - sy0) * 0.88, wz = tz * 0.88;
      return { elb: [sx0 + (wx - sx0) * 0.48, sy0 + (wy - sy0) * 0.48, wz * 0.48], wrs: [wx, wy, wz] };
    }
    var armL = detectArm(1), armR = detectArm(-1);
    j.elbL = armL.elb; j.wrsL = armL.wrs; j.elbR = armR.elb; j.wrsR = armR.wrs;

    // T-pose scans: the joints above follow the top of the arm (the shoulder
    // height comes from the neck), so lowering the arm swung its underside
    // into the ribs. For near-horizontal arms, move each joint to the
    // middle of the arm's cross-section. A-pose models are left alone.
    function centreT(sign) {
      var sh = sign > 0 ? j.shL : j.shR, wr = sign > 0 ? j.wrsL : j.wrsR, el = sign > 0 ? j.elbL : j.elbR;
      if (Math.atan2(sh[1] - wr[1], Math.abs(wr[0] - sh[0]) || 0.01) > 0.45) return;
      function mid(p, dx) {
        var X = p[0] + sign * dx, lo = 1e9, hi = -1e9, n = 0;
        for (var i6 = 0; i6 < verts.length; i6 += 3) {
          if (Math.abs(verts[i6] - X) > 0.012 || Math.abs(verts[i6 + 1] - p[1]) > 0.14) continue;
          lo = Math.min(lo, verts[i6 + 1]); hi = Math.max(hi, verts[i6 + 1]); n++;
        }
        return n >= 6 && hi - lo < 0.2 ? (lo + hi) / 2 : null;
      }
      var ms = mid(sh, 0.07), me = mid(el, 0), mw = mid(wr, -0.03);
      // only a clearly off-centre shoulder (> 4 cm) counts: well-centred
      // rigs (the bundled hero) keep their joints exactly
      if (ms === null || Math.abs(ms - sh[1]) <= 0.04) return;
      if (ms !== null && Math.abs(ms - sh[1]) < 0.1) sh[1] = ms;
      if (me !== null && Math.abs(me - el[1]) < 0.1) el[1] = me;
      if (mw !== null && Math.abs(mw - wr[1]) < 0.1) wr[1] = mw;
    }
    centreT(1); centreT(-1);

    function legSlice(yFrac, sign, minCl, maxCl) {
      var sy = minY + yFrac * H, band = 0.025 * H, sx = 0, sz = 0, cnt = 0;
      for (var i5 = 0; i5 < verts.length; i5 += 3) {
        if (Math.abs(verts[i5 + 1] - sy) <= band && verts[i5] * sign > 0.01 * H) {
          sx += verts[i5]; sz += verts[i5 + 2]; cnt++;
        }
      }
      var avgX = cnt > 0 ? Math.abs(sx / cnt) : 0.068 * H;
      var avgZ = cnt > 0 ? sz / cnt : 0;
      return [sign * clamp(avgX, minCl * H, maxCl * H), sy, avgZ];
    }
    j.knL = legSlice(0.27, 1, 0.045, 0.12); j.knR = legSlice(0.27, -1, 0.045, 0.12);
    j.ankL = legSlice(0.06, 1, 0.045, 0.14); j.ankR = legSlice(0.06, -1, 0.045, 0.14);
    return j;
  }

  function ptSegDist(px, py, pz, a, b) {
    var vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
    var l2 = vx * vx + vy * vy + vz * vz || 1e-6;
    var t = Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy + (pz - a[2]) * vz) / l2));
    var dx = px - (a[0] + t * vx), dy = py - (a[1] + t * vy), dz = pz - (a[2] + t * vz);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function weldKey(x, y, z) {
    return Math.round(x * 2000) + "," + Math.round(y * 2000) + "," + Math.round(z * 2000);
  }

  // Strict anatomical isolation: zero arm-to-hip/glute bleed
  function computeCoreWeights(px, py, pz, j, coreImpact, outW) {
    var ci = coreImpact || {};
    var w = outW || _wScratch;
    for (var z0 = 0; z0 < 13; z0++) w[z0] = 0;

    var headTop = [j.neck[0], j.neck[1] + 0.24, j.neck[2]];
    var hipL = [j.shL[0] * 0.52, j.hips[1], j.hips[2]];
    var hipR = [j.shR[0] * 0.52, j.hips[1], j.hips[2]];
    var footL = [j.ankL[0], j.ankL[1] - 0.08, j.ankL[2] + 0.08];
    var footR = [j.ankR[0], j.ankR[1] - 0.08, j.ankR[2] + 0.08];
    var handL = [j.wrsL[0] + (j.wrsL[0] - j.elbL[0]) * 0.42, j.wrsL[1] + (j.wrsL[1] - j.elbL[1]) * 0.42, j.wrsL[2] + (j.wrsL[2] - j.elbL[2]) * 0.42];
    var handR = [j.wrsR[0] + (j.wrsR[0] - j.elbR[0]) * 0.42, j.wrsR[1] + (j.wrsR[1] - j.elbR[1]) * 0.42, j.wrsR[2] + (j.wrsR[2] - j.elbR[2]) * 0.42];

    var segs = [
      [j.hips, [j.hips[0], j.hips[1] + 0.08, j.hips[2]], 0.17],
      [j.hips, j.neck, 0.17],
      [j.neck, headTop, 0.13],
      [j.neck, j.shL, 0.085],
      [j.shL, j.elbL, 0.070],
      [j.elbL, handL, 0.062],
      [j.neck, j.shR, 0.085],
      [j.shR, j.elbR, 0.070],
      [j.elbR, handR, 0.062],
      [hipL, j.knL, 0.105],
      [j.knL, footL, 0.085],
      [hipR, j.knR, 0.105],
      [j.knR, footR, 0.085]
    ];

    var shX = Math.max(0.12, Math.abs(j.shL[0]), Math.abs(j.shR[0]));
    var torsoWallX = Math.max(0.125, shX * 0.84);
    var hipWallX = Math.max(0.168, shX * 0.94);

    // Raw axis distance to every bone capsule, reused for gating and fallback
    for (var b0 = 0; b0 < 13; b0++) _dScratch[b0] = ptSegDist(px, py, pz, segs[b0][0], segs[b0][1]);
    var armDistL = Math.min(_dScratch[4], _dScratch[5]);
    var armDistR = Math.min(_dScratch[7], _dScratch[8]);
    var torsoDist = Math.min(_dScratch[0], _dScratch[1]);
    var legDistL = Math.min(_dScratch[9], _dScratch[10]);
    var legDistR = Math.min(_dScratch[11], _dScratch[12]);

    // Arm membership: the original T-pose "X wall" test, OR a pose-independent
    // relative test (clearly closer to the arm capsule than to torso and leg).
    // The relative test is what makes arms-down / A-pose models — and joints
    // the user dragged onto the mesh — weight correctly: the walls alone
    // vetoed every arm vertex inside |x| < hipWallX, welding arms to the hips.
    var wallArmL = (px >= torsoWallX && !(py < j.shL[1] - 0.08 && px < hipWallX) && py >= j.hips[1] - 0.26 && armDistL <= 0.125);
    var wallArmR = (px <= -torsoWallX && !(py < j.shR[1] - 0.08 && px > -hipWallX) && py >= j.hips[1] - 0.26 && armDistR <= 0.125);
    var relArmL = (armDistL <= 0.12 && armDistL * 1.25 < torsoDist && armDistL * 1.25 < legDistL && armDistL < armDistR);
    var relArmR = (armDistR <= 0.12 && armDistR * 1.25 < torsoDist && armDistR * 1.25 < legDistR && armDistR < armDistL);
    var onArmL = wallArmL || relArmL;
    var onArmR = wallArmR || relArmR;

    // Armpit cut: below the shoulder, arm and torso meet along the bisector
    // of the upper arm and straight down. Torso skin under the armpit used
    // to be claimed by the arm (it's nearer the arm capsule than the spine
    // axis), and tore when an A/T-pose arm was lowered.
    var pitL = armpitSide(px, py, pz, j.shL, j.elbL, j.hips), pitR = armpitSide(px, py, pz, j.shR, j.elbR, j.hips);
    var bandL = 0, bandR = 0;
    if (pitL !== null && armDistL <= 0.13 && armDistL <= armDistR) {
      if (onArmL && pitL < -0.02) onArmL = false;
      else if (!onArmL && pitL > 0.025 && armDistL <= 0.1) onArmL = true;
      if (Math.abs(pitL) < 0.025) bandL = smoothStep(-0.025, 0.025, pitL) || 1e-4;
    }
    if (pitR !== null && armDistR <= 0.13 && armDistR < armDistL) {
      if (onArmR && pitR < -0.02) onArmR = false;
      else if (!onArmR && pitR > 0.025 && armDistR <= 0.1) onArmR = true;
      if (Math.abs(pitR) < 0.025) bandR = smoothStep(-0.025, 0.025, pitR) || 1e-4;
    }

    // Out past the shoulder above the waist it's arm, whatever the reach: on
    // T-pose scans the joints sit along the top edge of the arm, and the
    // underside (~15 cm below) fell to the Spine, tearing off when the arm
    // came down (and capping the arm drop at ~26°)
    if (!onArmL && px > Math.abs(j.shL[0]) + 0.06 && py > j.hips[1] + 0.3 && armDistL <= 0.22 && armDistL <= armDistR) onArmL = true;
    if (!onArmR && px < -Math.abs(j.shR[0]) - 0.06 && py > j.hips[1] + 0.3 && armDistR <= 0.22 && armDistR < armDistL) onArmR = true;

    // Leg membership: original hip-wall test, OR clearly closest to that leg —
    // fixes wide hips/stances where |x| > hipWallX dropped outer thighs to Hips.
    var relLegL = (!onArmL && legDistL <= 0.15 && legDistL * 1.15 < torsoDist && legDistL * 1.15 < armDistL && legDistL <= legDistR && py <= j.hips[1] + 0.06);
    var relLegR = (!onArmR && legDistR <= 0.15 && legDistR * 1.15 < torsoDist && legDistR * 1.15 < armDistR && legDistR <= legDistL && py <= j.hips[1] + 0.06);

    // below the knees everything is leg: splayed toes used to fall outside
    // every leg test and drop to the Hips, so the feet smeared when walking
    var lowKnee = Math.max(j.knL[1], j.knR[1]);
    if (py < lowKnee && !onArmL && !onArmR) { if (legDistL <= legDistR) relLegL = true; else relLegR = true; }
    var bestB = -1, bestD = 1e9;
    for (var b = 0; b < 13; b++) {
      if (py < lowKnee && (b <= 3 || b === 6) && !onArmL && !onArmR) continue;
      // well above the neck joint it's head (hair buns, ponytails), not chest
      if (py > j.neck[1] + 0.07 && (b === 0 || b === 1 || b === 3 || b === 6) && !onArmL && !onArmR) continue;
      if ((b === 4 || b === 5) && !onArmL) continue;
      if ((b === 7 || b === 8) && !onArmR) continue;
      if ((b === 9 || b === 10) && !relLegL && (px < -0.015 || py > j.hips[1] + 0.06 || Math.abs(px) > hipWallX || onArmL)) continue;
      if ((b === 11 || b === 12) && !relLegR && (px > 0.015 || py > j.hips[1] + 0.06 || Math.abs(px) > hipWallX || onArmR)) continue;
      if (b === 2 && py < j.neck[1] - 0.05) continue;
      if ((b === 0 || b === 1 || b === 3 || b === 6) && (onArmL || onArmR)) continue;

      var s = segs[b], scale = ci[b] || 1.0;
      var d = _dScratch[b] / (s[2] * scale);
      if (d < bestD) { bestD = d; bestB = b; }
      w[b] = d <= 2.2 ? Math.exp(-d * d * 2.8) : 0;
    }
    // Every bone vetoed (e.g. a hand below the hip line): bind to the globally
    // nearest bone instead of silently defaulting to Hips like before.
    if (bestB < 0) {
      for (var b1 = 0; b1 < 13; b1++) {
        var d1 = _dScratch[b1] / (segs[b1][2] * (ci[b1] || 1.0));
        if (d1 < bestD) { bestD = d1; bestB = b1; }
      }
      w[bestB] = 1;
    }
    var sum = 0, compat = COMPAT_BONES[bestB];
    for (var k = 0; k < 13; k++) {
      if (compat.indexOf(k) < 0) w[k] = 0;
      sum += w[k];
    }
    if (sum < 1e-6) { w[bestB] = 1; sum = 1; }
    for (var m = 0; m < 13; m++) w[m] /= sum;
    // soft crease along the armpit cut: upper arm <-> chest
    if (bandL || bandR) {
      var ab = bandL ? 4 : 7, f = bandL || bandR;
      for (var m2 = 0; m2 < 13; m2++) w[m2] = 0;
      w[ab] = f; w[1] = 1 - f;
      bestB = f >= 0.5 ? ab : 1;
    }
    return { w: w, owner: bestB };
  }
  function smoothStep(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  /* Signed distance from the armpit cut plane (>0 = arm side), or null
     away from the armpit (above the shoulder, far front/back, the hips). */
  function armpitSide(px, py, pz, sh, elb, hips) {
    if (py > sh[1] + 0.01 || py < hips[1] + 0.06 || Math.abs(pz - sh[2]) > 0.16) return null;
    var side = sh[0] >= 0 ? 1 : -1;
    var ax = elb[0] - sh[0], ay = elb[1] - sh[1], al = Math.sqrt(ax * ax + ay * ay) || 1;
    ax /= al; ay /= al;
    if (ax * side < 0.05) return null;                 // arm hangs straight: no armpit to cut
    var bx = ax, by = ay - 1, bl = Math.sqrt(bx * bx + by * by) || 1;
    bx /= bl; by /= bl;
    var nx = by, ny = -bx;
    if (nx * ax + ny * ay < 0) { nx = -nx; ny = -ny; }
    // the crease runs ~an arm radius below/inside the joint centre
    return (px - sh[0]) * nx + (py - sh[1]) * ny + 0.045;
  }

  /* Painted weight edits. Each bone's edit record holds
       amt: Map(weldKey -> a), a in [-1, 1]
     a > 0 pulls the vertex towards that bone (a = 1: fully owned),
     a < 0 pushes it away (a = -1: none of that bone). The old binary
     paintedKeys / erasedKeys sets still count as +1 / -1. */
  var BONE_PARENT = [-1, 0, 1, 1, 3, 4, 1, 6, 7, 0, 9, 0, 11];

  function editAmt(ed, k) {
    if (!ed) return 0;
    if (ed.amt && ed.amt.has(k)) return ed.amt.get(k);
    if (ed.erasedKeys && ed.erasedKeys.has(k)) return -1;
    if (ed.paintedKeys && ed.paintedKeys.has(k)) return 1;
    return 0;
  }
  function setAmt(ed, k, a) {
    if (!ed.amt) ed.amt = new Map();
    if (ed.paintedKeys) ed.paintedKeys.delete(k);
    if (ed.erasedKeys) ed.erasedKeys.delete(k);
    a = Math.max(-1, Math.min(1, a));
    if (Math.abs(a) < 0.004) ed.amt.delete(k); else ed.amt.set(k, a);
  }
  function hasEdits(ed) {
    return !!ed && ((ed.amt && ed.amt.size) || (ed.paintedKeys && ed.paintedKeys.size) || (ed.erasedKeys && ed.erasedKeys.size));
  }
  function newEdit() { return { paintedKeys: new Set(), erasedKeys: new Set(), amt: new Map() }; }
  function copyEdit(ed) {
    var c = newEdit();
    if (!ed) return c;
    if (ed.paintedKeys) ed.paintedKeys.forEach(function (k) { c.paintedKeys.add(k); });
    if (ed.erasedKeys) ed.erasedKeys.forEach(function (k) { c.erasedKeys.add(k); });
    if (ed.amt) ed.amt.forEach(function (v, k) { c.amt.set(k, v); });
    return c;
  }

  // Extra bone: capsule weight, raised (a > 0) or cut (a < 0) by painting
  function extraBoneWeight(px, py, pz, eb) {
    var a = editAmt(eb, weldKey(px, py, pz));
    if (a <= -1) return 0.0;
    var r = eb.root, t = eb.tip;
    var vx = t[0] - r[0], vy = t[1] - r[1], vz = t[2] - r[2];
    var len = Math.sqrt(vx * vx + vy * vy + vz * vz) || 0.12;
    var nx = vx / len, ny = vy / len, nz = vz / len;
    var dx = px - r[0], dy = py - r[1], dz = pz - r[2];
    var proj = dx * nx + dy * ny + dz * nz;
    var rad = eb.impactRadius || 0.085;
    var capW = 0.0;
    if (proj >= -rad && proj <= len + rad) {
      var cl = Math.max(0, Math.min(len, proj));
      var dist = Math.hypot(px - (r[0] + nx * cl), py - (r[1] + ny * cl), pz - (r[2] + nz * cl));
      if (dist <= rad) capW = Math.max(0, 1 - (dist / rad) * (dist / rad));
    }
    return a >= 0 ? Math.max(capW, a) : capW * (1 + a);
  }

  /* How the skin near extra bones is shared out. Bones in a chain split it
     at their joint with a soft blend (like upper arm and forearm), instead of
     the nearest capsule taking all of it. Returns the total extra weight and
     [bone, weight] pairs that add up to it. */
  function capsuleProj(px, py, pz, eb) {
    var r = eb.root, t = eb.tip, vx = t[0] - r[0], vy = t[1] - r[1], vz = t[2] - r[2];
    var len = Math.sqrt(vx * vx + vy * vy + vz * vz) || 0.12;
    return { s: ((px - r[0]) * vx + (py - r[1]) * vy + (pz - r[2]) * vz) / len, len: len };
  }
  function extraShares(px, py, pz, ebList) {
    var raw = [], tot = 0, i;
    for (i = 0; i < ebList.length; i++) { var w = extraBoneWeight(px, py, pz, ebList[i]); raw.push(w); if (w > tot) tot = w; }
    if (tot <= 0.01) return { tot: 0, list: [] };
    var f = [], fs = 0;
    for (i = 0; i < ebList.length; i++) {
      var w2 = raw[i];
      if (w2 > 0.001) {
        var eb = ebList[i], cp = null, bw = Math.max(0.01, (eb.impactRadius || 0.085) * 0.3);
        // past its tip, a bone with a child in the chain hands over to it
        for (var c = 0; c < ebList.length; c++) if (c !== i && ebList[c].parentBone === EXTRA0 + i && raw[c] > 0.001) {
          cp = cp || capsuleProj(px, py, pz, eb); w2 *= smooth01(cp.len + bw, cp.len - bw, cp.s); break;
        }
        // before its root, a chained bone hands back to its parent
        var pb = eb.parentBone;
        if (pb >= EXTRA0 && pb - EXTRA0 < i && raw[pb - EXTRA0] > 0.001) {
          var cq = capsuleProj(px, py, pz, eb); w2 *= smooth01(-bw, bw, cq.s);
        }
      }
      f.push(w2); fs += w2;
    }
    var list = [];
    if (fs < 1e-6) { var bi = raw.indexOf(tot); list.push([EXTRA0 + bi, tot]); }
    else for (i = 0; i < f.length; i++) if (f[i] / fs * tot > 0.005) list.push([EXTRA0 + i, f[i] / fs * tot]);
    return { tot: tot, list: list };
  }

  /* Blend the painted edits into a normalised 13-bone weight vector.
     Painting bone b by a moves weight from the other bones to b in
     proportion (w_b -> w_b + (1 - w_b) a); erasing hands b's weight to
     the other bones that already share the vertex, or to b's parent. */
  function applyCoreEdits(px, py, pz, w, coreEdits) {
    if (!coreEdits) return;
    var k = null;
    for (var b = 0; b < 13; b++) {
      var ed = coreEdits[b];
      if (!hasEdits(ed)) continue;
      if (k === null) k = weldKey(px, py, pz);
      var a = editAmt(ed, k);
      if (!a) continue;
      var sum = 0, i;
      for (i = 0; i < 13; i++) sum += w[i];
      if (sum < 1e-6) { w[0] = 1; sum = 1; }
      for (i = 0; i < 13; i++) w[i] /= sum;
      var wb = w[b], rest = 1 - wb;
      if (a > 0) {
        var nb = wb + (1 - wb) * a;
        if (rest > 1e-6) { var sc = (1 - nb) / rest; for (i = 0; i < 13; i++) if (i !== b) w[i] *= sc; }
        w[b] = nb;
      } else {
        var cut = wb * -a;
        if (cut < 1e-6) continue;
        w[b] = wb - cut;
        if (rest > 0.02) { for (i = 0; i < 13; i++) if (i !== b) w[i] += cut * w[i] / rest; }
        else {
          var p = BONE_PARENT[b];
          if (p < 0) p = 1;  // hips hands over to the spine
          w[p] += cut;
        }
      }
    }
  }

  function buildAdjacency(geo, matWorld) {
    var pos = geo.attributes.position, idx = geo.index;
    var keyToVerts = new Map(), vKeys = new Array(pos.count), v = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(matWorld);
      var k = weldKey(v.x, v.y, v.z);
      vKeys[i] = k;
      if (!keyToVerts.has(k)) keyToVerts.set(k, []);
      keyToVerts.get(k).push(i);
    }
    var adj = new Map();
    function link(a, b) {
      if (a === b) return;
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a).add(b); adj.get(b).add(a);
    }
    var triCount = idx ? idx.count / 3 : pos.count / 3;
    for (var t = 0; t < triCount; t++) {
      var i0 = idx ? idx.getX(t * 3) : t * 3;
      var i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      var i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      link(vKeys[i0], vKeys[i1]); link(vKeys[i1], vKeys[i2]); link(vKeys[i2], vKeys[i0]);
    }
    return { keyToVerts: keyToVerts, vKeys: vKeys, adj: adj };
  }

  function getBoneEditSet(boneIdx, extraBones, coreEdits) {
    if (boneIdx >= EXTRA0 && extraBones[boneIdx - EXTRA0]) {
      var eb = extraBones[boneIdx - EXTRA0];
      if (!eb.paintedKeys) eb.paintedKeys = new Set();
      if (!eb.erasedKeys) eb.erasedKeys = new Set();
      if (!eb.amt) eb.amt = new Map();
      return eb;
    }
    if (!coreEdits[boneIdx]) coreEdits[boneIdx] = newEdit();
    if (!coreEdits[boneIdx].amt) coreEdits[boneIdx].amt = new Map();
    return coreEdits[boneIdx];
  }

  /* The weight a bone currently has at every welded vertex of a mesh:
     the model's own weights when it carries them, otherwise the analytic
     ones, with the edits applied. Returns {topo, keyW: Map(key -> w)}. */
  function boneWeightsByKey(o, boneIdx, joints, extraBones, coreImpact, coreEdits) {
    var pos = o.geometry.attributes.position, v = new THREE.Vector3();
    var topo = buildAdjacency(o.geometry, o.matrixWorld);
    var nb = nativeBase(o.geometry);
    var stored = boneIdx < NCORE && !nb ? storedWeights(o.geometry, o.matrixWorld) : null;
    var keyW = new Map();
    for (var i = 0; i < pos.count; i++) {
      var k = topo.vKeys[i];
      if (keyW.has(k)) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      var wVal;
      if (boneIdx >= EXTRA0) wVal = extraBoneWeight(v.x, v.y, v.z, extraBones[boneIdx - EXTRA0]);
      else if (nb) { nativeSlots(nb, i, v.x, v.y, v.z, coreEdits, null); wVal = slotsToCore(nb.bc, _wScratch)[boneIdx]; }
      else {
        if (stored) for (var b = 0; b < 13; b++) _wScratch[b] = stored.w[i * 13 + b];
        else computeCoreWeights(v.x, v.y, v.z, joints, coreImpact, _wScratch);
        applyCoreEdits(v.x, v.y, v.z, _wScratch, coreEdits);
        wVal = _wScratch[boneIdx];
      }
      keyW.set(k, wVal);
    }
    return { topo: topo, keyW: keyW };
  }
  function eachBodyMesh(grp, fn) {
    grp.updateMatrixWorld(true);
    grp.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.isWeightOverlay) return;
      fn(o);
    });
  }

  // Fill: everything this bone mostly owns becomes fully its own
  function floodBone(srcGrp, boneIdx, joints, extraBones, coreImpact, coreEdits) {
    var ed = getBoneEditSet(boneIdx, extraBones, coreEdits);
    eachBodyMesh(srcGrp, function (o) {
      var r = boneWeightsByKey(o, boneIdx, joints, extraBones, coreImpact, coreEdits);
      r.keyW.forEach(function (w, k) { if (w > 0.4) setAmt(ed, k, 1); });
    });
  }

  // Grow: the ring of vertices just outside the bone's area joins it
  function growBone(srcGrp, boneIdx, joints, extraBones, coreImpact, coreEdits) {
    var ed = getBoneEditSet(boneIdx, extraBones, coreEdits), toAdd = new Set();
    eachBodyMesh(srcGrp, function (o) {
      var r = boneWeightsByKey(o, boneIdx, joints, extraBones, coreImpact, coreEdits);
      r.keyW.forEach(function (w, k) {
        if (w <= 0.3) return;
        var nbs = r.topo.adj.get(k);
        if (nbs) nbs.forEach(function (nb) { if ((r.keyW.get(nb) || 0) <= 0.3) toAdd.add(nb); });
      });
    });
    toAdd.forEach(function (k) { setAmt(ed, k, Math.max(editAmt(ed, k), 0.75)); });
  }

  // Shrink: the bone's outermost ring of vertices lets go of it
  function shrinkBone(srcGrp, boneIdx, joints, extraBones, coreImpact, coreEdits) {
    var ed = getBoneEditSet(boneIdx, extraBones, coreEdits), toRem = new Set();
    eachBodyMesh(srcGrp, function (o) {
      var r = boneWeightsByKey(o, boneIdx, joints, extraBones, coreImpact, coreEdits);
      r.keyW.forEach(function (w, k) {
        if (w <= 0.3) return;
        var nbs = r.topo.adj.get(k), border = false;
        if (nbs) nbs.forEach(function (nb) { if ((r.keyW.get(nb) || 0) <= 0.3) border = true; });
        if (border) toRem.add(k);
      });
    });
    toRem.forEach(function (k) { setAmt(ed, k, -1); });
  }

  function clearBone(boneIdx, extraBones, coreEdits) {
    if (boneIdx >= EXTRA0 && extraBones[boneIdx - EXTRA0]) {
      var eb = extraBones[boneIdx - EXTRA0];
      eb.paintedKeys = new Set(); eb.erasedKeys = new Set(); eb.amt = new Map();
    } else {
      delete coreEdits[boneIdx];
    }
  }

  function mirrorKey(k) { var p = k.split(","); return (-p[0]) + "," + p[1] + "," + p[2]; }
  function mirrorEdit(ed) {
    var c = newEdit();
    if (!ed) return c;
    if (ed.paintedKeys) ed.paintedKeys.forEach(function (k) { c.paintedKeys.add(mirrorKey(k)); });
    if (ed.erasedKeys) ed.erasedKeys.forEach(function (k) { c.erasedKeys.add(mirrorKey(k)); });
    if (ed.amt) ed.amt.forEach(function (v, k) { c.amt.set(mirrorKey(k), v); });
    return c;
  }

  function mirrorBone(boneIdx, extraBones, coreImpact, coreEdits) {
    if (boneIdx >= EXTRA0 && extraBones[boneIdx - EXTRA0]) {
      var s = extraBones[boneIdx - EXTRA0], me = mirrorEdit(s);
      extraBones.push({
        root: [-s.root[0], s.root[1], s.root[2]],
        tip: [-s.tip[0], s.tip[1], s.tip[2]],
        parentBone: CORE_MIRROR[s.parentBone] !== undefined ? CORE_MIRROR[s.parentBone] : (s.parentBone >= EXTRA0 ? 0 : s.parentBone),
        impactRadius: s.impactRadius, brushRadius: s.brushRadius, sway: s.sway,
        paintedKeys: me.paintedKeys, erasedKeys: me.erasedKeys, amt: me.amt
      });
      return EXTRA0 + extraBones.length - 1;
    }
    var m = CORE_MIRROR[boneIdx];
    if (m !== undefined) {
      coreImpact[m] = coreImpact[boneIdx] || 1.0;
      if (coreEdits[boneIdx]) coreEdits[m] = mirrorEdit(coreEdits[boneIdx]);
      else delete coreEdits[m];
    }
    return boneIdx;
  }

  /* Which bone owns the vertex nearest to a raycast hit on the unrigged
     model, using the same weights the rig will be built from. */
  function pickBoneAtHit(hit, joints, extraBones, coreImpact, coreEdits) {
    if (!hit || !hit.object || !hit.face) return 0;
    var o = hit.object, geo = o.geometry, pos = geo.attributes.position, v = new THREE.Vector3();
    var best = hit.face.a, bd = 1e9;
    [hit.face.a, hit.face.b, hit.face.c].forEach(function (vi) {
      v.fromBufferAttribute(pos, vi).applyMatrix4(o.matrixWorld);
      var d = v.distanceToSquared(hit.point);
      if (d < bd) { bd = d; best = vi; }
    });
    v.fromBufferAttribute(pos, best).applyMatrix4(o.matrixWorld);
    var ebList = extraBones || [];
    for (var e = 0; e < ebList.length; e++) if (extraBoneWeight(v.x, v.y, v.z, ebList[e]) > 0.5) return EXTRA0 + e;
    var nb = nativeBase(geo), stored = nb ? null : storedWeights(geo, o.matrixWorld);
    if (nb) { nativeSlots(nb, best, v.x, v.y, v.z, coreEdits, null); slotsToCore(nb.bc, _wScratch); }
    else {
      if (stored) for (var b = 0; b < 13; b++) _wScratch[b] = stored.w[best * 13 + b];
      else computeCoreWeights(v.x, v.y, v.z, joints, coreImpact, _wScratch);
      applyCoreEdits(v.x, v.y, v.z, _wScratch, coreEdits);
    }
    var ob = 0;
    for (var b2 = 1; b2 < 13; b2++) if (_wScratch[b2] > _wScratch[ob]) ob = b2;
    return ob;
  }

  /* Hands and feet, measured on the mesh (rig orientation, +z = forward).
     Hand: axis = forearm direction, tip = furthest point along it near the
     wrist; knuckles at 45% of the hand, thumb root just forward of the
     palm base. Foot: toe = most forward point below the ankle, ball at 70%
     of the way from ankle to toe, at the sole. */
  function detailJoints(srcGrp, j, flipped) {
    var out = { L: {}, R: {} }, v = new THREE.Vector3(), HAND = 0.175;
    // scans without painted weights (fingers usually fused into one lump)
    // fold the hand like a mitten: knuckles further out, softer blends
    var soft = true;
    srcGrp.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.attributes._lvsw0) soft = false; });
    var FK = soft ? [0.53, 0.75, 0.885] : [0.45, 0.6975, 0.8625];
    var sides = [["L", j.elbL, j.wrsL, j.ankL, [j.shL[0] * 0.52, j.hips[1], j.hips[2]], j.knL],
                 ["R", j.elbR, j.wrsR, j.ankR, [j.shR[0] * 0.52, j.hips[1], j.hips[2]], j.knR]];
    var H = sides.map(function (sd) {
      var ax = sd[2][0] - sd[1][0], ay = sd[2][1] - sd[1][1], az = sd[2][2] - sd[1][2], al = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      return { a: [ax / al, ay / al, az / al], fa: al, tip: 0, toeZ: -1e9, minY: 1e9, toeX: 0, n: 0,
        thU: [0, 0, 0], thP: 0, thS: 0, thSc: 0 };
    });
    function segDist(p, s0, s1) {
      var dx = s1[0] - s0[0], dy = s1[1] - s0[1], dz = s1[2] - s0[2], l2 = dx * dx + dy * dy + dz * dz || 1;
      var t = Math.max(0, Math.min(1, ((p.x - s0[0]) * dx + (p.y - s0[1]) * dy + (p.z - s0[2]) * dz) / l2));
      var ex = p.x - s0[0] - dx * t, ey = p.y - s0[1] - dy * t, ez = p.z - s0[2] - dz * t;
      return Math.sqrt(ex * ex + ey * ey + ez * ez);
    }
    function eachVert(fn) {
      srcGrp.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.isWeightOverlay) return;
        var pos = o.geometry.attributes.position;
        for (var i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          if (flipped) { v.x = -v.x; v.z = -v.z; }
          fn(v);
        }
      });
    }
    srcGrp.updateMatrixWorld(true);
    // pass 1: fingertips (furthest point along the forearm line, from the
    // elbow, that belongs to the arm rather than a thigh it rests against)
    // and toes
    eachVert(function (p) {
      for (var k = 0; k < 2; k++) {
        var e = sides[k][1], an = sides[k][3], h = H[k], a = h.a;
        var dx = p.x - e[0], dy = p.y - e[1], dz = p.z - e[2], sAx = dx * a[0] + dy * a[1] + dz * a[2];
        if (sAx > h.fa * 0.6 && sAx < h.fa + 0.35 && sAx > h.tip) {
          var px = dx - a[0] * sAx, py = dy - a[1] * sAx, pz = dz - a[2] * sAx, pd = Math.sqrt(px * px + py * py + pz * pz);
          if (pd < 0.09) {
            var leg = Math.min(segDist(p, sides[k][4], sides[k][5]), segDist(p, sides[1 - k][4], sides[1 - k][5]));
            if (pd < leg * 0.6) h.tip = sAx;
          }
        }
        if (p.y < an[1] + 0.03 && Math.abs(p.x - an[0]) < 0.1 && Math.abs(p.z - an[2]) < 0.3) {
          if (p.z > h.toeZ) { h.toeZ = p.z; h.toeX = p.x; }
          if (p.y < h.minY) h.minY = p.y;
          h.n++;
        }
      }
    });
    // the hand runs HAND metres back from the fingertips (never past 60% of
    // the forearm), whatever the wrist pin says
    H.forEach(function (h, k) {
      var e = sides[k][1], a = h.a;
      if (!(h.tip > 0)) h.tip = h.fa + HAND * 0.97;
      var s0 = Math.max(h.fa * 0.6, h.tip - HAND);
      h.len = Math.max(0.08, h.tip - s0);
      h.w = [e[0] + a[0] * s0, e[1] + a[1] * s0, e[2] + a[2] * s0];
    });
    // pass 2: the thumb is what sticks out furthest sideways from the
    // palm half of the hand
    eachVert(function (p) {
      for (var k = 0; k < 2; k++) {
        var h = H[k], a = h.a, w = h.w;
        var dx = p.x - w[0], dy = p.y - w[1], dz = p.z - w[2], sAx = dx * a[0] + dy * a[1] + dz * a[2];
        if (sAx < 0.035 || sAx > h.len * 0.6) continue;
        var px = dx - a[0] * sAx, py = dy - a[1] * sAx, pz = dz - a[2] * sAx, pd = Math.sqrt(px * px + py * py + pz * pz);
        if (pd > 0.11 || pd < 1e-4) continue;
        // in both rest poses (arms down, palms in; T-pose, palms down or
        // forward) the thumb points forward or up, never back or down
        var sc = pd * (1 + 0.6 * (py * 0.51 + pz * 0.86) / pd);
        if (sc > h.thSc) {
          var leg = Math.min(segDist(p, sides[k][4], sides[k][5]), segDist(p, sides[1 - k][4], sides[1 - k][5]));
          if (pd < leg * 0.6) { h.thSc = sc; h.thP = pd; h.thS = sAx; h.thU = [px / pd, py / pd, pz / pd]; }
        }
      }
    });
    sides.forEach(function (sd, k) {
      var h = H[k], w = h.w, an = sd[3], a = h.a, len = h.len;
      var at = function (f) { return [w[0] + a[0] * len * f, w[1] + a[1] * len * f, w[2] + a[2] * len * f]; };
      if (!(h.thP > 0.035)) { h.thU = [0, 0, 1]; h.thP = 0.06; h.thS = len * 0.35; }   // no clear thumb: assume forward
      var u = h.thU, th = at(0.15);
      th = [th[0] + u[0] * 0.022, th[1] + u[1] * 0.022, th[2] + u[2] * 0.022];
      if (!(h.n > 4)) { h.toeZ = an[2] + 0.16; h.minY = Math.max(0, an[1] - 0.07); h.toeX = an[0]; }
      var ballZ = an[2] + (h.toeZ - an[2]) * 0.7;
      // palm faces n (L: a x u, R: u x a); fingers curl about a x n, the thumb about u x n
      var cr = function (p, q) { return [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; };
      var nz = function (p) { var l = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
      var n = nz(k === 0 ? cr(a, u) : cr(u, a));
      // finger joints: knuckles at 45% of the hand, then the middle and end
      // joints at 45% and 75% along the fingers; the thumb bends halfway out
      var thTip = [w[0] + a[0] * h.thS + u[0] * h.thP, w[1] + a[1] * h.thS + u[1] * h.thP, w[2] + a[2] * h.thS + u[2] * h.thP];
      var th2 = [(th[0] + thTip[0]) / 2, (th[1] + thTip[1]) / 2, (th[2] + thTip[2]) / 2];
      out[sd[0]] = {
        hand: { w: w, a: a, len: len, knuck: at(FK[0]), k2: at(FK[1]), k3: at(FK[2]), tip: at(1), s2: len * FK[1], s3: len * FK[2],
          thumb: th, th2: th2, thTip: thTip, sK: len * FK[0], u: u, thP: h.thP, thS: h.thS, soft: soft,
          palm: n, curl: nz(cr(a, n)), thumbCurl: nz(cr(u, n)) },
        foot: { ank: an.slice(), ball: [an[0] + (h.toeX - an[0]) * 0.7, h.minY + 0.025, ballZ], ballZ: ballZ, soleY: h.minY }
      };
    });
    return out;
  }
  function smooth01(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  /* Split one core limb weight into forearm/hand/fingers/thumb or
     shin/foot/toes by where the vertex sits. */
  function splitDetail(b, wv, p, dj, pairs) {
    if (b === 5 || b === 8) {
      var L = b === 5, hd = (L ? dj.L : dj.R).hand, a = hd.a;
      var dx = p.x - hd.w[0], dy = p.y - hd.w[1], dz = p.z - hd.w[2], sAx = dx * a[0] + dy * a[1] + dz * a[2];
      var fh = smooth01(-0.02, 0.015, sAx);                 // past the wrist: hand
      if (fh <= 0.001) { pairs.push([b, wv]); return; }
      var bl = hd.soft ? 1.6 : 1;                            // blend width (mitten hands: wider)
      var ff = smooth01(hd.sK - 0.015 * bl, hd.sK + 0.015 * bl, sAx);  // past the knuckles: fingers
      // towards the thumb, past the palm's edge and short of the thumb tip: thumb
      var u = hd.u, fu = (dx - a[0] * sAx) * u[0] + (dy - a[1] * sAx) * u[1] + (dz - a[2] * sAx) * u[2];
      var lo = Math.max(0.022, hd.thP * 0.42);
      var ft = sAx < hd.thS + 0.03 ? smooth01(lo, lo + 0.015, fu) * smooth01(hd.thS + 0.03, hd.thS + 0.005, sAx) : 0;
      var hw = wv * fh, fing = hw * ff * (1 - ft), thumb = hw * ft, palm = hw - fing - thumb;
      if (wv - hw > 0.005) pairs.push([b, wv - hw]);
      if (palm > 0.005) pairs.push([L ? 13 : 14, palm]);
      if (fing > 0.005) {
        // knuckle / middle / end segments of the fingers
        var f2 = smooth01(hd.s2 - 0.008 * bl, hd.s2 + 0.008 * bl, sAx), f3 = smooth01(hd.s3 - 0.007 * bl, hd.s3 + 0.007 * bl, sAx);
        var g1 = fing * (1 - f2), g2 = fing * f2 * (1 - f3), g3 = fing * f2 * f3;
        if (g1 > 0.005) pairs.push([L ? 15 : 17, g1]);
        if (g2 > 0.005) pairs.push([L ? 23 : 26, g2]);
        if (g3 > 0.005) pairs.push([L ? 24 : 27, g3]);
      }
      if (thumb > 0.005) {
        var tb = hd.thumb, tt = hd.thTip, tx = tt[0] - tb[0], ty = tt[1] - tb[1], tz = tt[2] - tb[2], tl2 = tx * tx + ty * ty + tz * tz || 1;
        var tpar = ((p.x - tb[0]) * tx + (p.y - tb[1]) * ty + (p.z - tb[2]) * tz) / tl2, t2 = smooth01(0.42, 0.58, tpar);
        if (thumb * (1 - t2) > 0.005) pairs.push([L ? 16 : 18, thumb * (1 - t2)]);
        if (thumb * t2 > 0.005) pairs.push([L ? 25 : 28, thumb * t2]);
      }
      return;
    }
    var LF = b === 10, ft2 = (LF ? dj.L : dj.R).foot;
    var ffo = smooth01(ft2.ank[1] + 0.012, ft2.ank[1] - 0.025, p.y);   // below the ankle: foot
    if (ffo <= 0.001) { pairs.push([b, wv]); return; }
    var fto = smooth01(ft2.ballZ - 0.012, ft2.ballZ + 0.015, p.z) * smooth01(ft2.ank[1] - 0.02, ft2.ank[1] - 0.05, p.y);
    var fw = wv * ffo, toes = fw * fto, foot = fw - toes;
    if (wv - fw > 0.005) pairs.push([b, wv - fw]);
    if (foot > 0.005) pairs.push([LF ? 19 : 20, foot]);
    if (toes > 0.005) pairs.push([LF ? 21 : 22, toes]);
  }

  /* ---- A model with its own skeleton (j.native): its own skin weights,
     moved onto the game's bones, are what the rig really uses. The
     Rig Studio's colours, part picking and flood tools read the same
     weights through nativeBase(), so step 1 shows what step 2 and the
     game move. Painted edits work on the 13 core bones: the model's
     weights inside a core bone (thigh vs knee blend, the hand's own
     bones) keep their split and are scaled with it. */
  // the per-finger joints (index, ring, little) a native model gets, in
  // the order buildRiggedCharacter makes them, starting at bone index base
  function nativeFingerMap(NA, flipped, base) {
    var list = [], map = {}, nsd = LVS.NativeAnim.sideNames(NA, flipped);
    ["L", "R"].forEach(function (S) {
      ["Index", "Ring", "Pinky"].forEach(function (fg) {
        for (var sg = 1; sg <= 3; sg++) {
          var nm = nsd[S] + "Hand" + fg + sg, pt = LVS.NativeAnim.pointOf(NA, nm, flipped);
          if (!pt) break;
          var gi = base + list.length;
          list.push({ idx: gi, S: S, fg: fg, seg: sg, name: nm, pt: pt }); map[nm] = gi;
          if (sg === 3) map[nsd[S] + "Hand" + fg + "4"] = gi;
        }
      });
    });
    // the full spine: Spine1 and Spine2 (the chest) get their own bones under
    // the game's spine (which sits on Spine); the head and collarbones hang off the chest
    if (LVS.NativeAnim.pointOf(NA, "Spine", flipped)) {
      ["Spine1", "Spine2"].forEach(function (nm) {
        var pt = LVS.NativeAnim.pointOf(NA, nm, flipped);
        if (!pt) return;
        var gi = base + list.length;
        list.push({ idx: gi, kind: "spine", core: 1, name: nm, pt: pt }); map[nm] = gi;
      });
    }
    var bc = {}; list.forEach(function (f) { bc[f.idx] = f.kind === "spine" ? f.core : (f.S === "L" ? 5 : 8); });
    return { list: list, map: map, bc: bc };
  }
  function slotCore(b, bc) { return b < EXTRA0 ? coreOf(b) : (bc && bc[b] !== undefined ? bc[b] : -1); }
  var _neOld = new Float32Array(13), _neNew = new Float32Array(13);
  // painted core-bone edits on one vertex's four native slots (in place)
  function nativeEdit(I, W, o4, px, py, pz, coreEdits, bc) {
    if (!coreEdits) return;
    _neOld.fill(0);
    for (var s = 0; s < 4; s++) { var c = slotCore(Math.round(I[o4 + s]), bc); if (c >= 0) _neOld[c] += W[o4 + s]; }
    var sum = 0, b;
    for (b = 0; b < 13; b++) { _neNew[b] = _neOld[b]; sum += _neOld[b]; }
    if (sum < 1e-6) return;
    applyCoreEdits(px, py, pz, _neNew, coreEdits);
    var ch = false;
    for (b = 0; b < 13; b++) if (Math.abs(_neNew[b] - _neOld[b] / sum) > 1e-5) { ch = true; break; }
    if (!ch) return;
    for (var s2 = 0; s2 < 4; s2++) {
      var c2 = slotCore(Math.round(I[o4 + s2]), bc);
      if (c2 >= 0 && _neOld[c2] > 1e-6) W[o4 + s2] *= (_neNew[c2] * sum) / _neOld[c2];
    }
    // a core bone the model gave nothing here: its own bone takes the share
    for (b = 0; b < 13; b++) {
      if (_neOld[b] > 1e-6 || _neNew[b] < 0.005) continue;
      var mn = 0; for (var s3 = 1; s3 < 4; s3++) if (W[o4 + s3] < W[o4 + mn]) mn = s3;
      if (W[o4 + mn] >= _neNew[b] * sum) continue;
      I[o4 + mn] = b; W[o4 + mn] = _neNew[b] * sum;
    }
    var t = 0; for (var s4 = 0; s4 < 4; s4++) t += W[o4 + s4];
    if (t > 1e-6) for (var s5 = 0; s5 < 4; s5++) W[o4 + s5] /= t;
  }
  // the extra bones take the places of the smallest shares (in place)
  function nativeExtras(I, W, o4, px, py, pz, ebList) {
    if (!ebList.length) return;
    var xS = extraShares(px, py, pz, ebList), exM = xS.tot;
    if (exM <= 0.01) return;
    for (var xs2 = 0; xs2 < 4; xs2++) W[o4 + xs2] *= (1 - exM);
    xS.list.sort(function (p1, p2) { return p2[1] - p1[1]; });
    for (var xl = 0; xl < Math.min(2, xS.list.length); xl++) {
      var mn = -1;
      for (var xs = 0; xs < 4; xs++) if (I[o4 + xs] < EXTRA0 && (mn < 0 || W[o4 + xs] < W[o4 + mn])) mn = xs;
      if (mn < 0) break;
      I[o4 + mn] = xS.list[xl][0]; W[o4 + mn] = xS.list[xl][1];
    }
    var nsum = 0; for (var xs3 = 0; xs3 < 4; xs3++) nsum += W[o4 + xs3];
    if (nsum > 1e-6) for (var xs4 = 0; xs4 < 4; xs4++) W[o4 + xs4] /= nsum;
  }
  // geometry -> the model's own weights on the game's bones, before edits
  var _natGeo = new WeakMap();
  function registerNative(grp, joints, extraBones, flipped, srcGrp) {
    var ud = (srcGrp || grp).userData;
    var NA = ud.nativeAnim && LVS.NativeAnim ? ud.nativeAnim : null;
    var use = !!(NA && joints && joints.native);
    var fm = use ? nativeFingerMap(NA, flipped, EXTRA0 + (extraBones || []).length) : null;
    var key = use ? (EXTRA0 + (extraBones || []).length) + "|" + !!flipped : "";
    var meshNo = -1;
    grp.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.isWeightOverlay) return;
      meshNo++;
      if (!use) { _natGeo.delete(o.geometry); return; }
      var had = _natGeo.get(o.geometry);
      if (had && had.key === key && had.NA === NA) return;
      var nw = LVS.NativeAnim.weightsFor(NA, meshNo, o.geometry.attributes.position.count, fm.map);
      if (nw) _natGeo.set(o.geometry, { key: key, NA: NA, i: nw.i, w: nw.w, bc: fm.bc });
      else _natGeo.delete(o.geometry);
    });
  }
  function nativeBase(geo) { return _natGeo.get(geo) || null; }
  var _nsI = new Float32Array(4), _nsW = new Float32Array(4);
  // one vertex's slots as the rig gets them (edits, then extras), into _nsI/_nsW
  function nativeSlots(nb, i, px, py, pz, coreEdits, ebList) {
    for (var s = 0; s < 4; s++) { _nsI[s] = nb.i[i * 4 + s]; _nsW[s] = nb.w[i * 4 + s]; }
    nativeEdit(_nsI, _nsW, 0, px, py, pz, coreEdits, nb.bc);
    if (ebList) nativeExtras(_nsI, _nsW, 0, px, py, pz, ebList);
  }
  // core-bone weights (13) of the slots in _nsI/_nsW
  function slotsToCore(bc, out) {
    out.fill(0);
    for (var s = 0; s < 4; s++) { var c = slotCore(Math.round(_nsI[s]), bc); if (c >= 0) out[c] += _nsW[s]; }
    return out;
  }

  function buildRiggedCharacter(srcGrp, joints, extraBones, coreImpact, flipped, coreEdits) {
    var root = new THREE.Group();
    var j = joints || defaultJoints();
    var ebList = extraBones || [];
    var bones = [];
    function mkBone(name, p, parent) {
      var b = new THREE.Bone(); b.name = name;
      if (parent) {
        parent.add(b);
        var pw = new THREE.Vector3(); parent.updateMatrixWorld(true); parent.getWorldPosition(pw);
        b.position.set(p[0] - pw.x, p[1] - pw.y, p[2] - pw.z);
      } else { b.position.set(p[0], p[1], p[2]); }
      bones.push(b); return b;
    }
    var bHips = mkBone("hips", j.hips, null);
    // a model with its own skeleton (j.native, see js/08c-nativeanim.js) puts
    // the spine, collarbones and hip joints where that skeleton has them
    var jn = j.native || {};
    var bSpine = mkBone("spine", jn.spine || [(j.hips[0] + j.neck[0]) * 0.5, (j.hips[1] + j.neck[1]) * 0.5, (j.hips[2] + j.neck[2]) * 0.5], bHips);
    var NA = srcGrp.userData.nativeAnim && LVS.NativeAnim ? srcGrp.userData.nativeAnim : null;
    var fmap = NA && j.native ? nativeFingerMap(NA, flipped, EXTRA0 + ebList.length) : null;
    // the model's own spine chain (made now, numbered after the fingers)
    var chest = bSpine, natSpine = [];
    if (fmap) fmap.list.forEach(function (f) {
      if (f.kind !== "spine") return;
      var nb = new THREE.Bone(); nb.name = "nat_" + f.name; chest.add(nb);
      var cw = new THREE.Vector3(); chest.updateMatrixWorld(true); chest.getWorldPosition(cw);
      nb.position.set(f.pt[0] - cw.x, f.pt[1] - cw.y, f.pt[2] - cw.z);
      natSpine.push({ idx: f.idx, name: f.name, core: f.core, bone: nb });
      chest = nb;
    });
    var bHead = mkBone("head", j.neck, chest);
    var bClavL = mkBone("clavL", jn.clavL || j.neck, chest);
    var bUArmL = mkBone("uArmL", j.shL, bClavL);
    var bFArmL = mkBone("fArmL", j.elbL, bUArmL);
    var bClavR = mkBone("clavR", jn.clavR || j.neck, chest);
    var bUArmR = mkBone("uArmR", j.shR, bClavR);
    var bFArmR = mkBone("fArmR", j.elbR, bUArmR);
    var bThighL = mkBone("thighL", jn.thL || [j.shL[0] * 0.52, j.hips[1], j.hips[2]], bHips);
    var bShinL = mkBone("shinL", j.knL, bThighL);
    var bThighR = mkBone("thighR", jn.thR || [j.shR[0] * 0.52, j.hips[1], j.hips[2]], bHips);
    var bShinR = mkBone("shinR", j.knR, bThighR);

    // detail bones: hands (fingers, thumb) and feet (toes), measured from the mesh
    var dj = detailJoints(srcGrp, j, flipped);
    if (NA && j.native) LVS.NativeAnim.detailFrom(NA, j, dj, flipped);
    var bHandL = mkBone("handL", dj.L.hand.w, bFArmL), bHandR = mkBone("handR", dj.R.hand.w, bFArmR);
    mkBone("fingersL", dj.L.hand.knuck, bHandL); mkBone("thumbL", dj.L.hand.thumb, bHandL);
    mkBone("fingersR", dj.R.hand.knuck, bHandR); mkBone("thumbR", dj.R.hand.thumb, bHandR);
    var bFootL = mkBone("footL", j.ankL, bShinL), bFootR = mkBone("footR", j.ankR, bShinR);
    mkBone("toesL", dj.L.foot.ball, bFootL); mkBone("toesR", dj.R.foot.ball, bFootR);
    // 23-28: middle and end finger joints, the thumb's second joint
    var bF2L = mkBone("fingers2L", dj.L.hand.k2, bones[15]); mkBone("fingers3L", dj.L.hand.k3, bF2L); mkBone("thumb2L", dj.L.hand.th2, bones[16]);
    var bF2R = mkBone("fingers2R", dj.R.hand.k2, bones[17]); mkBone("fingers3R", dj.R.hand.k3, bF2R); mkBone("thumb2R", dj.R.hand.th2, bones[18]);

    ebList.forEach(function (eb, idx) {
      // an extra bone can hang off a core bone or off an earlier extra
      // bone (a chain: bending the first carries the rest along)
      var pb = eb.parentBone, pIdx = (pb >= 0 && pb < EXTRA0) ? pb : (pb >= EXTRA0 && pb - EXTRA0 < idx ? pb : 0);
      mkBone("extra_" + idx, eb.root, bones[pIdx]);
    });

    // a model with its own skeleton: the index, ring and little fingers get
    // their own joints too (after the extras), so each finger bends where it
    // really bends; the middle finger uses the fixed finger bones
    var natFingers = [], natMap = {};
    if (fmap) {
      if (bones.length !== EXTRA0 + ebList.length) throw new Error("bone numbering");
      var fpar = {};
      fmap.list.forEach(function (f) {
        if (f.kind === "spine") return;
        var par = f.seg === 1 ? bones[f.S === "L" ? 13 : 14] : fpar[f.S + f.fg];
        fpar[f.S + f.fg] = mkBone("fing_" + f.S + f.fg + f.seg, f.pt, par);
        natFingers.push(f);
      });
      natSpine.forEach(function (sp) { bones.push(sp.bone); });
      natMap = fmap.map;
    }

    root.add(bHips);
    root.updateMatrixWorld(true);
    var skeleton = new THREE.Skeleton(bones);
    var skinnedMeshes = [];
    var v = new THREE.Vector3();

    srcGrp.updateMatrixWorld(true);
    var meshNo = -1, usedNative = false;
    srcGrp.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.isWeightOverlay) return;
      meshNo++;
      var geo = o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      if (flipped) geo.rotateY(Math.PI);
      // shape keys turn with the mesh
      if (geo.morphAttributes.position && LVS.Character.morphXform) {
        var mm3 = new THREE.Matrix3().setFromMatrix4(o.matrixWorld);
        if (flipped) mm3.premultiply(new THREE.Matrix3().set(-1, 0, 0, 0, 1, 0, 0, 0, -1));
        LVS.Character.morphXform(geo, mm3, 1);
      }

      var pos = geo.attributes.position, nV = pos.count;
      // the model's own skin weights, moved onto the game's bones
      var nw = NA && j.native ? LVS.NativeAnim.weightsFor(NA, meshNo, nV, natMap) : null;
      if (nw) {
        usedNative = true;
        var nbc = fmap.bc;
        for (var xi = 0; xi < nV; xi++) {
          v.fromBufferAttribute(pos, xi);
          nativeEdit(nw.i, nw.w, xi * 4, v.x, v.y, v.z, coreEdits, nbc);
          nativeExtras(nw.i, nw.w, xi * 4, v.x, v.y, v.z, ebList);
        }
      }
      if (nw) {
        // the per-finger bones belong to the forearm, like the fixed finger bones
        geo.userData.boneCore = fmap.bc;
        geo.setAttribute("skinIndex", new THREE.Float32BufferAttribute(nw.i, 4));
        geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(nw.w, 4));
        var matsN = Array.isArray(o.material)
          ? o.material.map(function (m) { var c = m.clone(); c.skinning = true; c.needsUpdate = true; return c; })
          : (function () { var c = o.material.clone(); c.skinning = true; c.needsUpdate = true; return c; })();
        var smN = new THREE.SkinnedMesh(geo, matsN);
        if (o.visible === false) smN.visible = false;     // a hair style not worn (js/05g-hairstudio.js)
        smN.frustumCulled = false; smN.bind(skeleton); root.add(smN); skinnedMeshes.push(smN);
        return;
      }
      var sIdx = new Float32Array(nV * 4), sWgt = new Float32Array(nV * 4);
      var flatW = new Float32Array(nV * 13);
      var owners = new Int16Array(nV);
      var stored = storedWeights(geo, null);

      for (var i = 0; i < nV; i++) {
        v.fromBufferAttribute(pos, i);
        if (stored) {
          for (var bs = 0; bs < 13; bs++) _wScratch[bs] = stored.w[i * 13 + bs];
          applyCoreEdits(v.x, v.y, v.z, _wScratch, coreEdits);
          var ob = 0;
          for (var bo = 1; bo < 13; bo++) if (_wScratch[bo] > _wScratch[ob]) ob = bo;
          owners[i] = ob;
          for (var bt = 0; bt < 13; bt++) flatW[i * 13 + bt] = _wScratch[bt];
          continue;
        }
        var cw = computeCoreWeights(v.x, v.y, v.z, j, coreImpact, _wScratch);
        applyCoreEdits(v.x, v.y, v.z, cw.w, coreEdits);
        owners[i] = cw.owner;
        for (var b = 0; b < 13; b++) flatW[i * 13 + b] = cw.w[b];
      }

      // Cap Laplacian smoothing to <= 35000 vertices to keep mobile RAM safe
      // (stored weights are already smooth)
      if (nV <= 35000 && !stored) {
        var topo = buildAdjacency(geo, new THREE.Matrix4());
        var nextW = new Float32Array(nV * 13);
        for (var pass = 0; pass < 2; pass++) {
          for (var i2 = 0; i2 < nV; i2++) {
            var k = topo.vKeys[i2], nbs = topo.adj.get(k);
            var compat = COMPAT_BONES[owners[i2]], base = i2 * 13;
            for (var b1 = 0; b1 < 13; b1++) nextW[base + b1] = flatW[base + b1] * 0.6;
            if (nbs && nbs.size) {
              var inv = 0.4 / nbs.size;
              nbs.forEach(function (nb) {
                var vi = topo.keyToVerts.get(nb)[0] * 13;
                for (var b2 = 0; b2 < 13; b2++) {
                  if (compat.indexOf(b2) >= 0) nextW[base + b2] += flatW[vi + b2] * inv;
                }
              });
            }
            var sum = 0;
            for (var b3 = 0; b3 < 13; b3++) sum += nextW[base + b3];
            if (sum > 1e-6) for (var b4 = 0; b4 < 13; b4++) nextW[base + b4] /= sum;
          }
          flatW.set(nextW);
        }
      }

      for (var i3 = 0; i3 < nV; i3++) {
        v.fromBufferAttribute(pos, i3);
        var pairs = [], exS = extraShares(v.x, v.y, v.z, ebList), exMax = exS.tot;
        for (var e = 0; e < exS.list.length; e++) pairs.push(exS.list[e]);
        var rem = Math.max(0, 1 - exMax), base3 = i3 * 13;
        for (var b5 = 0; b5 < 13; b5++) {
          var wv = flatW[base3 + b5] * rem;
          if (wv <= 0.005) continue;
          if (b5 === 5 || b5 === 8 || b5 === 10 || b5 === 12) splitDetail(b5, wv, v, dj, pairs);
          else pairs.push([b5, wv]);
        }
        pairs.sort(function (a, b) { return b[1] - a[1]; });
        var top = pairs.slice(0, 4), tot = 0;
        for (var s = 0; s < top.length; s++) tot += top[s][1];
        if (tot < 1e-6) { top = [[0, 1]]; tot = 1; }
        for (var s2 = 0; s2 < 4; s2++) {
          sIdx[i3 * 4 + s2] = s2 < top.length ? top[s2][0] : 0;
          sWgt[i3 * 4 + s2] = s2 < top.length ? top[s2][1] / tot : 0;
        }
      }

      geo.setAttribute("skinIndex", new THREE.Float32BufferAttribute(sIdx, 4));
      geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sWgt, 4));

      var mats = Array.isArray(o.material)
        ? o.material.map(function (m) { var c = m.clone(); c.skinning = true; c.needsUpdate = true; return c; })
        : (function () { var c = o.material.clone(); c.skinning = true; c.needsUpdate = true; return c; })();
      var sm = new THREE.SkinnedMesh(geo, mats);
      if (o.visible === false) sm.visible = false;
      sm.frustumCulled = false;
      sm.bind(skeleton);
      root.add(sm);
      skinnedMeshes.push(sm);
    });

    var restQuats = bones.map(function (b) { return b.quaternion.clone(); });
    var armRestAngleL = Math.atan2(j.elbL[1] - j.shL[1], Math.abs(j.elbL[0] - j.shL[0]) || 0.01);
    var armRestAngleR = Math.atan2(j.elbR[1] - j.shR[1], Math.abs(j.elbR[0] - j.shR[0]) || 0.01);

    // how far the bind-pose arm leans forward (hands held in front of the
    // thighs): the animator cancels it so the swing is centred on the side
    function pitch(sh, wr) {
      var dx = wr[0] - sh[0], dy = wr[1] - sh[1], dz = wr[2] - sh[2];
      return Math.atan2(dz, Math.sqrt(dx * dx + dy * dy) || 0.01);
    }
    var armRestPitchL = pitch(j.shL, j.wrsL), armRestPitchR = pitch(j.shR, j.wrsR);

    // leg thickness on the inner side at the knee, calf and ankle: the
    // animator keeps the legs this far apart where they pass each other
    function innerR(L, frac, lift) {
      var kn = L ? j.knL : j.knR, an = L ? j.ankL : j.ankR, oth = L ? j.knR : j.knL;
      var y = kn[1] + (an[1] - kn[1]) * frac + lift, x0 = kn[0] + (an[0] - kn[0]) * frac;
      var mid = (kn[0] + oth[0]) * 0.5, r = 0;
      skinnedMeshes.forEach(function (sm) {
        if (sm.userData && sm.userData.isCloth) return;
        var ps = sm.geometry.attributes.position;
        for (var q = 0; q < ps.count; q++) {
          if (Math.abs(ps.getY(q) - y) > 0.012) continue;
          var x = ps.getX(q);
          if ((L ? x < mid || x > x0 : x > mid || x < x0)) continue;
          if (Math.abs(x - x0) > r) r = Math.abs(x - x0);
        }
      });
      return Math.min(0.09, r || 0.05);
    }
    // How far each arm can hang down before it sinks into the body: the walk
    // lowers arms to ~77° below horizontal, which pushes the forearms into
    // the waist and hips of a fuller figure. Rotate each arm's vertices down
    // about the shoulder against a map of the body's sideways extent.
    function armHangLimit(L) {
      var sh = L ? j.shL : j.shR, side = L ? 1 : -1, armB = L ? [4, 5, 13, 15, 16, 23, 24, 25] : [7, 8, 14, 17, 18, 26, 27, 28], othB = L ? [7, 8, 14, 17, 18, 26, 27, 28] : [4, 5, 13, 15, 16, 23, 24, 25];
      natFingers.forEach(function (f) { ((f.S === "L") === L ? armB : othB).push(f.idx); });
      var Y0 = -0.2, Z0 = -0.6, CS = 0.01, NY = 240, NZ = 120;
      var ext = new Float32Array(NY * NZ).fill(-1e9), arm = [];
      skinnedMeshes.forEach(function (sm) {
        var ps = sm.geometry.attributes.position, si = sm.geometry.attributes.skinIndex, sw = sm.geometry.attributes.skinWeight;
        for (var q = 0; q < ps.count; q++) {
          var ob = si.getX(q), bw = sw.getX(q);
          if (sw.getY(q) > bw) { ob = si.getY(q); bw = sw.getY(q); }
          if (sw.getZ(q) > bw) { ob = si.getZ(q); bw = sw.getZ(q); }
          if (sw.getW(q) > bw) { ob = si.getW(q); }
          var x = ps.getX(q), y = ps.getY(q), z = ps.getZ(q);
          if (armB.indexOf(ob) >= 0) { arm.push(x, y, z); continue; }
          if (othB.indexOf(ob) >= 0) continue;               // the other arm
          var cy = Math.floor((y - Y0) / CS), cz = Math.floor((z - Z0) / CS);
          if (cy < 0 || cy >= NY || cz < 0 || cz >= NZ) continue;
          var k = cy * NZ + cz;
          if (x * side > ext[k]) ext[k] = x * side;
        }
      });
      if (arm.length < 30) return 1.35;
      var a0 = Math.atan2(sh[1] - (L ? j.elbL : j.elbR)[1], Math.abs((L ? j.elbL : j.elbR)[0] - sh[0]) || 0.01);
      var wr = L ? j.wrsL : j.wrsR, handR2 = Math.pow(Math.hypot(wr[0] - sh[0], wr[1] - sh[1]) * 0.97, 2);
      var best = a0;
      for (var phi = Math.max(a0, 0.2); phi <= 1.351; phi += 0.05) {
        var d = phi - a0, c = Math.cos(d), sn = Math.sin(d), bad = 0, tot = 0;
        for (var q2 = 0; q2 < arm.length; q2 += 6) {
          var dx = (arm[q2] - sh[0]) * side, dy = arm[q2 + 1] - sh[1];
          var r2 = dx * dx + dy * dy;
          if (r2 < 0.0144 || r2 > handR2) continue;          // the shoulder itself; hands may rest on the hips
          var rx = dx * c + dy * sn, ry = -dx * sn + dy * c; // rotate down (outer side = +x)
          var cy2 = Math.floor((sh[1] + ry - Y0) / CS), cz2 = Math.floor((arm[q2 + 2] - Z0) / CS);
          tot++;
          if (cy2 < 0 || cy2 >= NY || cz2 < 0 || cz2 >= NZ) continue;
          if (sh[0] * side + rx < ext[cy2 * NZ + cz2] - 0.015) bad++;   // sunk in, not just brushing
        }
        if (tot && bad / tot > 0.02) break;
        best = phi;
      }
      return Math.min(1.35, Math.max(a0, best));
    }
    // one limit for both arms (bodies are near-symmetric); only a clear
    // collision changes anything, so slim models keep the full 77° drop
    var armHangL = Math.min(armHangLimit(true), armHangLimit(false));
    if (armHangL > 1.25) armHangL = 1.35;
    var armHangR = armHangL;

    var legRadii = {
      knee: [innerR(true, 0, 0), innerR(false, 0, 0)],
      shin: [innerR(true, 0.33, 0), innerR(false, 0.33, 0)],
      ankle: [innerR(true, 1, 0.03), innerR(false, 1, 0.03)]
    };

    var rigOut = {
      legRadii: legRadii,
      root: root, bones: bones, skeleton: skeleton, skinnedMeshes: skinnedMeshes,
      restQuats: restQuats, hipsRestY: j.hips[1], hipsRestX: j.hips[0],
      ankOffL: [j.ankL[0] - j.knL[0], j.ankL[1] - j.knL[1], j.ankL[2] - j.knL[2]],
      kneeRestGap: j.knL[0] - j.knR[0], ankleRestGap: j.ankL[0] - j.ankR[0],
      // how far each leg is spread out sideways in the bind pose (radians, + = outwards)
      legSpreadL: Math.atan2(j.ankL[0] - j.shL[0] * 0.52, Math.max(0.1, j.hips[1] - j.ankL[1])),
      legSpreadR: Math.atan2(j.shR[0] * 0.52 - j.ankR[0], Math.max(0.1, j.hips[1] - j.ankR[1])),
      ankOffR: [j.ankR[0] - j.knR[0], j.ankR[1] - j.knR[1], j.ankR[2] - j.knR[2]],
      armRestAngleL: armRestAngleL, armRestAngleR: armRestAngleR,
      armHangL: armHangL, armHangR: armHangR,
      armRestPitchL: armRestPitchL, armRestPitchR: armRestPitchR,
      extraBones: ebList, isProcedural: false, detail: dj, nFixed: EXTRA0, nativeWeights: usedNative,
      natFingers: usedNative ? natFingers : null,
      natSpine: natSpine.length ? natSpine.map(function (sp) { return { idx: sp.idx, name: sp.name, core: sp.core }; }) : null
    };
    // a model that came with its own skeleton and clips plays them on this rig
    if (srcGrp.userData.nativeAnim && LVS.NativeAnim) {
      try { rigOut.native = LVS.NativeAnim.bind(rigOut, srcGrp.userData.nativeAnim, j, flipped); }
      catch (e) { if (window.console) console.warn("Native clips not bound:", e.message); }
    }
    return rigOut;
  }

  // High-contrast self-illuminated weight heatmap shader (Three.js r128 safe)
  function createWeightOverlayMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      vertexShader: [
        "attribute vec4 aWeightCol;",
        "varying vec4 vCol;",
        "void main(){",
        "  vCol = aWeightCol;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec4 vCol;",
        "void main(){",
        "  if (vCol.a <= 0.02) discard;",
        "  gl_FragColor = vCol;",
        "}"
      ].join("\n")
    });
  }

  function coreHeatRGBA(t, out, off) {
    // Electric Blue -> Neon Cyan -> Vivid Yellow -> Bright Coral-Red
    var r, g, b;
    if (t < 0.33) {
      var u = t / 0.33;
      r = 16 + u * 20; g = 110 + u * 135; b = 255;
    } else if (t < 0.66) {
      var u2 = (t - 0.33) / 0.33;
      r = 36 + u2 * 219; g = 245; b = 255 - u2 * 215;
    } else {
      var u3 = (t - 0.66) / 0.34;
      r = 255; g = 245 - u3 * 165; b = 40 + u3 * 24;
    }
    out[off] = r; out[off + 1] = g; out[off + 2] = b; out[off + 3] = Math.min(220, Math.round(90 + t * 130));
  }

  function extraHeatRGBA(t, out, off) {
    // Electric Gold -> Bright Tangerine
    out[off] = 255;
    out[off + 1] = Math.round(235 - t * 95);
    out[off + 2] = Math.round(35 - t * 20);
    out[off + 3] = Math.min(230, Math.round(105 + t * 125));
  }

  function updateWeightOverlays(cloneGrp, joints, extraBones, coreImpact, coreEdits, selBone, showAll, dj) {
    var detCore = (dj && selBone >= NCORE && selBone < EXTRA0) ? DETAIL_CORE[selBone] : -1, dPairs = [];
    var j = joints || defaultJoints(), ebList = extraBones || [], v = new THREE.Vector3(), count = 0;
    var active = (selBone >= 0 || showAll);
    cloneGrp.updateMatrixWorld(true);
    cloneGrp.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.isWeightOverlay) return;
      var ov = o.userData.weightOverlay;
      if (!ov) {
        var colArr = new Uint8Array(o.geometry.attributes.position.count * 4);
        var ovGeo = new THREE.BufferGeometry();
        ovGeo.index = o.geometry.index;
        ovGeo.setAttribute("position", o.geometry.attributes.position);
        ovGeo.setAttribute("aWeightCol", new THREE.BufferAttribute(colArr, 4, true));
        ov = new THREE.Mesh(ovGeo, createWeightOverlayMaterial());
        ov.frustumCulled = false;
        ov.raycast = function () {};
        ov.userData.isWeightOverlay = true;
        o.userData.weightOverlay = ov;
        o.add(ov);
      }
      ov.visible = active;
      if (!active) return;

      var pos = o.geometry.attributes.position;
      var attr = ov.geometry.attributes.aWeightCol;
      var arr = attr.array;
      var nb = nativeBase(o.geometry);
      var stored = nb ? null : storedWeights(o.geometry, o.matrixWorld);
      for (var i = 0; i < pos.count; i++) {
        var off = i * 4;
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        var cw;
        if (nb) {
          // the model's own weights, exactly as the rig gets them
          nativeSlots(nb, i, v.x, v.y, v.z, coreEdits, ebList);
          slotsToCore(nb.bc, _wScratch);
          var nob = 0; for (var nq = 1; nq < 13; nq++) if (_wScratch[nq] > _wScratch[nob]) nob = nq;
          cw = { w: _wScratch, owner: nob };
        } else if (stored) {
          var ob = 0;
          for (var bs = 0; bs < 13; bs++) { _wScratch[bs] = stored.w[i * 13 + bs]; if (_wScratch[bs] > _wScratch[ob]) ob = bs; }
          cw = { w: _wScratch, owner: ob };
        } else cw = computeCoreWeights(v.x, v.y, v.z, j, coreImpact, _wScratch);
        if (!nb) applyCoreEdits(v.x, v.y, v.z, cw.w, coreEdits);
        if (stored) { var ob2 = 0; for (var bq = 1; bq < 13; bq++) if (cw.w[bq] > cw.w[ob2]) ob2 = bq; cw.owner = ob2; }

        if (selBone >= EXTRA0 && ebList[selBone - EXTRA0]) {
          // what this bone really gets, after chained neighbours take their share
          var ew = 0, esh = extraShares(v.x, v.y, v.z, ebList).list;
          for (var esi = 0; esi < esh.length; esi++) if (esh[esi][0] === selBone) ew = esh[esi][1];
          if (ew > 0.04) { count++; extraHeatRGBA(ew, arr, off); }
          else { arr[off + 3] = 0; }
        } else if (detCore >= 0) {
          // hand, finger, thumb, foot or toe bone: split its arm/leg weight
          var dw = 0, cwv = cw.w[detCore];
          if (nb) { for (var nd = 0; nd < 4; nd++) if (Math.round(_nsI[nd]) === selBone) dw += _nsW[nd]; }
          else if (cwv > 0.04) {
            dPairs.length = 0; splitDetail(detCore, cwv, v, dj, dPairs);
            for (var dq = 0; dq < dPairs.length; dq++) if (dPairs[dq][0] === selBone) dw += dPairs[dq][1];
          }
          if (dw > 0.04) { count++; coreHeatRGBA(dw, arr, off); }
          else { arr[off + 3] = 0; }
        } else if (selBone >= 0 && selBone < 13) {
          var wVal = cw.w[selBone];
          if (wVal > 0.04) { count++; coreHeatRGBA(wVal, arr, off); }
          else { arr[off + 3] = 0; }
        } else if (showAll) {
          var pc = PART_COLORS[cw.owner] || [180, 180, 200];
          arr[off] = pc[0]; arr[off + 1] = pc[1]; arr[off + 2] = pc[2]; arr[off + 3] = 155;
        } else {
          arr[off + 3] = 0;
        }
      }
      attr.needsUpdate = true;
    });
    return count;
  }

  // Step 2 Rest Pose companion additive highlight SkinnedMesh
  function applySkinnedHighlight(rig, hlBone) {
    if (!rig || !rig.skinnedMeshes) return;
    rig.skinnedMeshes.forEach(function (sm) {
      var hlMesh = sm.userData.hlMesh;
      if (!hlMesh && rig.skeleton) {
        var nV = sm.geometry.attributes.position.count;
        var hlGeo = new THREE.BufferGeometry();
        hlGeo.index = sm.geometry.index;
        hlGeo.setAttribute("position", sm.geometry.attributes.position);
        hlGeo.setAttribute("skinIndex", sm.geometry.attributes.skinIndex);
        hlGeo.setAttribute("skinWeight", sm.geometry.attributes.skinWeight);
        hlGeo.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(nV * 3), 3, true));
        var hlMat = new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        hlMesh = new THREE.SkinnedMesh(hlGeo, hlMat);
        hlMesh.frustumCulled = false;
        hlMesh.raycast = function () {};
        // bind with the body's own bind matrix: a bare bind() recomputes the
        // skeleton's inverses from the CURRENT (rest-posed) bones, which made
        // that pose the new bind pose. Step 2 then showed the model unposed
        // and every change stacked on top of the hidden saved pose.
        hlMesh.bind(rig.skeleton, sm.bindMatrix);
        sm.userData.hlMesh = hlMesh;
        sm.parent.add(hlMesh);
      }
      if (!hlMesh) return;
      hlMesh.visible = (hlBone >= 0);
      if (hlBone < 0) return;

      var isEx = hlBone >= EXTRA0;
      var r = isEx ? 255 : 32, g = isEx ? 215 : 235, b = isEx ? 24 : 255;
      var sIdx = sm.geometry.attributes.skinIndex.array;
      var sWgt = sm.geometry.attributes.skinWeight.array;
      var cAttr = hlMesh.geometry.attributes.color;
      var cArr = cAttr.array;
      var count = sm.geometry.attributes.position.count;
      var hbc = sm.geometry.userData.boneCore || {};
      for (var i = 0; i < count; i++) {
        var w = 0;
        for (var s = 0; s < 4; s++) { var bi = Math.round(sIdx[i * 4 + s]); if (bi === hlBone || (hlBone < NCORE && (bi < EXTRA0 ? coreOf(bi) : hbc[bi]) === hlBone)) w += sWgt[i * 4 + s]; }
        var off = i * 3;
        if (w > 0.08) { cArr[off] = Math.round(r * w); cArr[off + 1] = Math.round(g * w); cArr[off + 2] = Math.round(b * w); }
        else { cArr[off] = 0; cArr[off + 1] = 0; cArr[off + 2] = 0; }
      }
      cAttr.needsUpdate = true;
    });
  }

  function pickSkinnedBone(hit) {
    if (!hit || !hit.object || !hit.object.geometry || !hit.face) return -1;
    var geo = hit.object.geometry;
    if (!geo.attributes.skinIndex || !geo.attributes.skinWeight) return -1;
    var vi = hit.face.a;
    var sIdx = geo.attributes.skinIndex.array, sWgt = geo.attributes.skinWeight.array;
    var bestB = sIdx[vi * 4], bestW = sWgt[vi * 4];
    for (var s = 1; s < 4; s++) {
      if (sWgt[vi * 4 + s] > bestW) { bestW = sWgt[vi * 4 + s]; bestB = sIdx[vi * 4 + s]; }
    }
    return Math.round(bestB);
  }

  return {
    BONE_NAMES: BONE_NAMES, NCORE: NCORE, EXTRA0: EXTRA0, detailPoints: detailJoints, ALL_MIRROR: ALL_MIRROR, boneName: boneName, coreOf: coreOf, defaultJoints: defaultJoints, autoDetectJoints: autoDetectJoints,
    registerNative: registerNative, nativeBase: nativeBase,
    computeCoreWeights: computeCoreWeights, extraBoneWeight: extraBoneWeight, applyCoreEdits: applyCoreEdits,
    storedWeights: storedWeights, jointsFromWeights: jointsFromWeights,
    buildRiggedCharacter: buildRiggedCharacter, updateWeightOverlays: updateWeightOverlays,
    applySkinnedHighlight: applySkinnedHighlight, pickSkinnedBone: pickSkinnedBone,
    floodBone: floodBone, growBone: growBone, shrinkBone: shrinkBone, clearBone: clearBone, mirrorBone: mirrorBone,
    weldKey: weldKey, editAmt: editAmt, setAmt: setAmt, copyEdit: copyEdit, newEdit: newEdit,
    pickBoneAtHit: pickBoneAtHit, CORE_MIRROR: CORE_MIRROR
  };
})();
  
