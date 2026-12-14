/* MODULE 5d: CLOTHES FROM 3D FILES — a ready-made garment or pair of shoes
   (a plain .glb mesh with no bones, like the ones AI model makers export)
   fitted to a character's own body.

   Garments (a top, a skirt, a dress...):
   - Fitted on the body as it stands in the game (her rest pose), not on
     the T-pose she was modelled in.
   - Heights first: the garment's shoulder straps, bust, waist gap, hips and
     hem go to hers, so it sits where it should.
   - Then across: slice by slice it is scaled to her width and depth (with
     a little ease), keeping its own shape, folds and flare.
   - Then a body-shaped mask: drawn in to her shape and pushed out along its
     own surface until it is 5 mm clear of her skin, smoothed so the fabric
     stays smooth (her skin is never hidden).
   - Each point takes its bone weights from the skin under it; below the
     hips a skirt hangs from the hips as much as from the legs.
   - Under a skirt, points between the legs blend both legs and the hips, so
     the skirt stretches with a walking thigh.
   - Soft cloth on top of the skinning: each point springs towards where the
     skin would carry it (soft stiffness 0.05–0.2), loses energy (damping
     0.2–0.4), feels a little more than normal gravity so light fabric hangs
     straight, and is kept from stretching by 2 solver passes over its
     edges. It may bend freely (folds) but never swing more than a few cm.
     Waistbands and straps stay put; hems move most. The skirt is pushed off
     capsules round her thighs and shins every frame.

   Shoes (a pair side by side):
   - Each shoe is matched to a foot: its length, width, and its heel.
   - High heels: the foot points down by the shoe's own heel angle, the toes
     bend back to lie flat, and the body is lifted so the ball of the foot
     stands on the sole; this is applied after every animation frame.
   - A slightly bigger mask of the foot: widened slice by slice to her foot;
     closed toe boxes (toeBox) grown smoothly over her toes; straps up the
     leg (lace-ups) wrapped round her calf. Skinned to the nearest skin.

   Use: an outfit piece { kind: "glb", src: "assets/clothes/x.glb", part:
   "garment" | "shoes" } in js/05b-wardrobe.js. */
LVS.GlbCloth = (function () {
  // cloth settings (see the notes above)
  var CLOTH = { stiffness: 0.12, damping: 0.3, gravity: 1.25, iterations: 2, stretch: 1.03, squash: 0.85, swing: 0.05 };
  var cache = {};

  function loadGlb(src) {
    if (cache[src]) return cache[src];
    // a file the player uploaded in the Fashion Studio lives on the device ("idb:<id>")
    var where = /^idb:/.test(src) && LVS.FashionStudio ? LVS.FashionStudio.fileUrl(src.slice(4)) : Promise.resolve(src);
    cache[src] = LVS.ensureGLTFLoader().then(function () { return where; }).then(function (u) {
      return new Promise(function (res, rej) { new THREE.GLTFLoader().load(u, res, null, rej); });
    }).then(function (gl) {
      var mesh = null;
      gl.scene.updateMatrixWorld(true);
      gl.scene.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
      if (!mesh) throw new Error("no mesh in " + src);
      var geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
      if (!geo.index) { var ix = []; for (var i = 0; i < geo.attributes.position.count; i++) ix.push(i); geo.setIndex(ix); }
      return { geo: geo, mat: mesh.material };
    });
    cache[src].catch(function () { delete cache[src]; });
    return cache[src];
  }

  /* ---------- small helpers ---------- */
  function rootOf(rig) { return rig.root; }
  function restPoseOf(rig) {
    var st = LVS.State.state, p = st.player;
    if (p && p.rig === rig) return p.restPose || null;
    var ps = st.peds || [];
    for (var i = 0; i < ps.length; i++) if (ps[i].cust && ps[i].cust.rig === rig) return ps[i].cust.restPose || null;
    return rig._restPose || null;
  }
  // per bone: from the body's bind space to the space of `space` (an Object3D) as it stands now
  function boneMats(body, space) {
    var sk = body.skeleton, inv = new THREE.Matrix4();
    if (space) { space.updateMatrixWorld(true); inv.copy(space.matrixWorld); if (inv.invert) inv.invert(); else inv.getInverse(space.matrixWorld); }
    return sk.bones.map(function (b, k) {
      var m = new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[k]).multiply(body.bindMatrix);
      if (space) m.premultiply(inv);
      return m;
    });
  }
  function skinAll(P, SI, SW, M, n) {
    var out = new Float32Array(n * 3), v = new THREE.Vector3(), acc = new THREE.Vector3(), t = new THREE.Vector3();
    for (var i = 0; i < n; i++) {
      v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); acc.set(0, 0, 0);
      for (var k = 0; k < 4; k++) { var w = SW[i * 4 + k]; if (w > 0) acc.addScaledVector(t.copy(v).applyMatrix4(M[SI[i * 4 + k]]), w); }
      out[i * 3] = acc.x; out[i * 3 + 1] = acc.y; out[i * 3 + 2] = acc.z;
    }
    return out;
  }
  function weld(P, n, q) {
    var key = {}, wid = new Int32Array(n), cnt = 0;
    for (var i = 0; i < n; i++) {
      var k = Math.round(P[i * 3] * q) + "," + Math.round(P[i * 3 + 1] * q) + "," + Math.round(P[i * 3 + 2] * q);
      if (key[k] === undefined) key[k] = cnt++;
      wid[i] = key[k];
    }
    return { wid: wid, n: cnt };
  }
  function edgesOf(index, wid) {
    var seen = {}, E = [];
    for (var t = 0; t < index.length; t += 3) for (var e = 0; e < 3; e++) {
      var a = wid[index[t + e]], b = wid[index[t + (e + 1) % 3]];
      if (a === b) continue;
      var k = a < b ? a + "_" + b : b + "_" + a;
      if (!seen[k]) { seen[k] = 1; E.push(a, b); }
    }
    return new Int32Array(E);
  }
  function smoothstep(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function quant(arr, q) { if (!arr.length) return 0; var s = arr.slice().sort(function (a, b) { return a - b; }); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }

  /* ---------- the heel pose ----------
     rig._heel = { a: angle, lift, ax: {19: axis, 20: axis, 21: axis, 22: axis} } */
  var _q = null, _v = null;
  function applyHeel(rig) {
    var H = rig && rig._heel;
    if (!H || !rig.bones) return;
    if (!_q) { _q = new THREE.Quaternion(); _v = new THREE.Vector3(); }
    [[19, H.a], [20, H.a], [21, -H.a * H.toe], [22, -H.a * H.toe]].forEach(function (p) {
      var b = rig.bones[p[0]], ax = H.ax[p[0]];
      if (!b || !ax) return;
      _q.setFromAxisAngle(_v.fromArray(ax), p[1]);
      b.quaternion.multiply(_q);
    });
    // toes drawn in a little: they sit in a pointed toe box
    [21, 22].forEach(function (k) { if (rig.bones[k]) rig.bones[k].scale.setScalar(H.toeS || 1); });
    if (rig.bones[0]) rig.bones[0].position.y += H.lift;
  }
  // after every animation frame
  function hookAnimator() {
    if (!LVS.Animator || LVS.Animator._heelHook) return;
    var up = LVS.Animator.update;
    LVS.Animator.update = function (rig) {
      var r = up.apply(this, arguments);
      if (rig && rig._heel) applyHeel(rig);
      return r;
    };
    LVS.Animator._heelHook = true;
  }

  /* ---------- the body as it stands ---------- */
  // (the heel pose, if any, comes with the animator hook)
  function posedBody(rig, body) {
    var rp = restPoseOf(rig), root = rootOf(rig);
    // keep her turn as the angles the game sets (rotation.y = yaw): copying the quaternion back
    // re-derives them as (π, π − yaw, π) once she faces more than 90° round, and the game, which
    // then sets only .y (and clears .x in fights), turned her upside down under the ground
    var keep = { p: root.position.clone(), r: root.rotation.clone() };
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
    LVS.Animator.update(rig, "idle", 0, rp, null);
    root.updateMatrixWorld(true);
    var M = boneMats(body, root);
    var g = body.geometry, n = g.attributes.position.count;
    var P = skinAll(g.attributes.position.array, g.attributes.skinIndex.array, g.attributes.skinWeight.array, M, n);
    root.position.copy(keep.p); root.rotation.copy(keep.r); root.updateMatrixWorld(true);
    return { P: P, M: M, n: n };
  }

  /* ---------- the body's outline per height (for fitting, pushing out and hiding) ----------
     rows every `dy`, angles in `A` steps round the middle of each row */
  function bodyTable(B, mp, use, y0, y1, dy, A) {
    var NR = Math.max(1, Math.ceil((y1 - y0) / dy)), cx = new Float32Array(NR), cz = new Float32Array(NR), W = new Float32Array(NR), D = new Float32Array(NR);
    var mnx = new Float32Array(NR).fill(1e9), mxx = new Float32Array(NR).fill(-1e9), mnz = new Float32Array(NR).fill(1e9), mxz = new Float32Array(NR).fill(-1e9);
    var P = B.P;
    for (var i = 0; i < B.n; i++) {
      if (!use(i)) continue;
      var r = Math.floor((P[i * 3 + 1] - y0) / dy); if (r < 0 || r >= NR) continue;
      var x = P[i * 3], z = P[i * 3 + 2];
      if (x < mnx[r]) mnx[r] = x; if (x > mxx[r]) mxx[r] = x; if (z < mnz[r]) mnz[r] = z; if (z > mxz[r]) mxz[r] = z;
    }
    for (var r2 = 0; r2 < NR; r2++) {
      if (mnx[r2] > 1e8) { var s = r2 > 0 ? r2 - 1 : -1; if (s >= 0) { cx[r2] = cx[s]; cz[r2] = cz[s]; W[r2] = W[s]; D[r2] = D[s]; } continue; }
      cx[r2] = (mnx[r2] + mxx[r2]) / 2; cz[r2] = (mnz[r2] + mxz[r2]) / 2; W[r2] = mxx[r2] - mnx[r2]; D[r2] = mxz[r2] - mnz[r2];
    }
    for (var r3 = NR - 2; r3 >= 0; r3--) if (!W[r3]) { cx[r3] = cx[r3 + 1]; cz[r3] = cz[r3 + 1]; W[r3] = W[r3 + 1]; D[r3] = D[r3 + 1]; }
    // smooth the middles a little (single rows are noisy)
    var sm = function (a) { var o = new Float32Array(NR); for (var r = 0; r < NR; r++) { var s = 0, c = 0; for (var k = -2; k <= 2; k++) { var q = r + k; if (q >= 0 && q < NR) { s += a[q]; c++; } } o[r] = s / c; } return o; };
    cx = sm(cx); cz = sm(cz);
    // radius per angle: the furthest skin out in that direction
    var R = new Float32Array(NR * A);
    for (var j = 0; j < B.n; j++) {
      if (!use(j)) continue;
      var rr = Math.floor((P[j * 3 + 1] - y0) / dy); if (rr < 0 || rr >= NR) continue;
      var dx = P[j * 3] - cx[rr], dz = P[j * 3 + 2] - cz[rr], d = Math.sqrt(dx * dx + dz * dz);
      var ab = Math.floor(((Math.atan2(dz, dx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * A) % A;
      for (var o2 = -1; o2 <= 1; o2++) { var q2 = rr * A + (ab + o2 + A) % A; if (d > R[q2]) R[q2] = d; }
    }
    return { y0: y0, dy: dy, NR: NR, A: A, cx: cx, cz: cz, W: W, D: D, R: R,
      row: function (y) { return Math.max(0, Math.min(NR - 1, Math.floor((y - y0) / dy))); } };
  }
  /* her outline per height as a convex hull (cloth spans hollows), as a radius at each angle */
  function hullTable(P, n, use, y0, y1, dy, A) {
    var NR = Math.max(1, Math.ceil((y1 - y0) / dy)), rows = [];
    for (var r = 0; r < NR; r++) rows.push([]);
    for (var i = 0; i < n; i++) {
      if (!use(i)) continue;
      var rr = Math.floor((P[i * 3 + 1] - y0) / dy);
      for (var o = -1; o <= 1; o++) { var q = rr + o; if (q >= 0 && q < NR) rows[q].push(P[i * 3], P[i * 3 + 2]); }
    }
    var cx = new Float32Array(NR), cz = new Float32Array(NR), W = new Float32Array(NR), D = new Float32Array(NR), R = new Float32Array(NR * A), has = new Uint8Array(NR);
    var hulls = [];
    for (var r1 = 0; r1 < NR; r1++) {
      var L = rows[r1], m = L.length / 2; if (m < 3) { hulls.push(null); continue; }
      var idx = []; for (var k = 0; k < m; k++) idx.push(k);
      idx.sort(function (a, b) { return L[a * 2] - L[b * 2] || L[a * 2 + 1] - L[b * 2 + 1]; });
      var cross = function (o2, a2, b2) { return (L[a2 * 2] - L[o2 * 2]) * (L[b2 * 2 + 1] - L[o2 * 2 + 1]) - (L[a2 * 2 + 1] - L[o2 * 2 + 1]) * (L[b2 * 2] - L[o2 * 2]); };
      var lo = [], hi = [];
      idx.forEach(function (p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
      for (var k2 = idx.length - 1; k2 >= 0; k2--) { var p2 = idx[k2]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p2) <= 0) hi.pop(); hi.push(p2); }
      lo.pop(); hi.pop();
      var H = lo.concat(hi).map(function (p3) { return [L[p3 * 2], L[p3 * 2 + 1]]; });
      var mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
      H.forEach(function (h) { mnx = Math.min(mnx, h[0]); mxx = Math.max(mxx, h[0]); mnz = Math.min(mnz, h[1]); mxz = Math.max(mxz, h[1]); });
      cx[r1] = (mnx + mxx) / 2; cz[r1] = (mnz + mxz) / 2; W[r1] = mxx - mnx; D[r1] = mxz - mnz; has[r1] = 1;
      hulls.push(H);
    }
    for (var r2 = 1; r2 < NR; r2++) if (!has[r2] && has[r2 - 1]) { cx[r2] = cx[r2 - 1]; cz[r2] = cz[r2 - 1]; W[r2] = W[r2 - 1]; D[r2] = D[r2 - 1]; hulls[r2] = hulls[r2 - 1]; has[r2] = 1; }
    for (var r3 = NR - 2; r3 >= 0; r3--) if (!has[r3] && has[r3 + 1]) { cx[r3] = cx[r3 + 1]; cz[r3] = cz[r3 + 1]; W[r3] = W[r3 + 1]; D[r3] = D[r3 + 1]; hulls[r3] = hulls[r3 + 1]; has[r3] = 1; }
    // a steady middle, then where each ray from it leaves the hull
    var sm = function (a) { var o3 = new Float32Array(NR); for (var r = 0; r < NR; r++) { var s = 0, c = 0; for (var k = -3; k <= 3; k++) { var q = r + k; if (q >= 0 && q < NR) { s += a[q]; c++; } } o3[r] = s / c; } return o3; };
    cx = sm(cx); cz = sm(cz);
    for (var r4 = 0; r4 < NR; r4++) {
      var Hh = hulls[r4]; if (!Hh) continue;
      for (var a4 = 0; a4 < A; a4++) {
        var th = (a4 + 0.0) / A * Math.PI * 2, ux = Math.cos(th), uz = Math.sin(th), best = 0;
        for (var e = 0; e < Hh.length; e++) {
          var p0 = Hh[e], p1 = Hh[(e + 1) % Hh.length];
          var ex = p1[0] - p0[0], ez = p1[1] - p0[1], wx = p0[0] - cx[r4], wz = p0[1] - cz[r4];
          var den = ux * ez - uz * ex; if (Math.abs(den) < 1e-12) continue;
          var t = (wx * ez - wz * ex) / den, s2 = (wx * uz - wz * ux) / den;
          if (s2 >= -1e-6 && s2 <= 1 + 1e-6 && t > best) best = t;
        }
        R[r4 * A + a4] = best;
      }
    }
    return { y0: y0, dy: dy, NR: NR, A: A, cx: cx, cz: cz, W: W, D: D, R: R,
      row: function (y) { return Math.max(0, Math.min(NR - 1, Math.floor((y - y0) / dy))); } };
  }
  // the same outline for the garment's own points
  function meshRows(G, n, y0, y1, dy) {
    var NR = Math.max(1, Math.ceil((y1 - y0) / dy)), mnx = new Float32Array(NR).fill(1e9), mxx = new Float32Array(NR).fill(-1e9), mnz = new Float32Array(NR).fill(1e9), mxz = new Float32Array(NR).fill(-1e9);
    for (var i = 0; i < n; i++) {
      var r = Math.floor((G[i * 3 + 1] - y0) / dy); if (r < 0 || r >= NR) continue;
      var x = G[i * 3], z = G[i * 3 + 2];
      if (x < mnx[r]) mnx[r] = x; if (x > mxx[r]) mxx[r] = x; if (z < mnz[r]) mnz[r] = z; if (z > mxz[r]) mxz[r] = z;
    }
    return { y0: y0, dy: dy, NR: NR, mnx: mnx, mxx: mxx, mnz: mnz, mxz: mxz };
  }

  function bodyNormals(P, n, index) {
    var N = new Float32Array(n * 3);
    if (index) for (var t = 0; t < index.length; t += 3) {
      var a = index[t], b = index[t + 1], c = index[t + 2];
      var ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
      var vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      [a, b, c].forEach(function (k) { N[k * 3] += nx; N[k * 3 + 1] += ny; N[k * 3 + 2] += nz; });
    }
    for (var i = 0; i < n; i++) { var l = Math.sqrt(N[i * 3] * N[i * 3] + N[i * 3 + 1] * N[i * 3 + 1] + N[i * 3 + 2] * N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
    return N;
  }

  /* ---------- lay a garment over her like a mask a few mm off the skin, keeping its design ----------
     X: welded points (moved in place), Wn of them; E: their edges; T: welded triangles.
     o.use(i): which of her points count; o.off: the gap; o.pull: 0..1 how far a loose part comes in;
     o.ease: looseness left; o.keep(p, nb): true where it should not come in (hangs instead);
     o.radial(x, y, z): for parts that span both legs, {dx, dz, need} to her outline instead */
  function wrapOnto(X, Wn, E, T, Pb, NB, nB, o) {
    var cell = 0.03, grid = {};
    for (var i = 0; i < nB; i++) {
      if (!o.use(i)) continue;
      var k = Math.floor(Pb[i * 3] / cell) + "," + Math.floor(Pb[i * 3 + 1] / cell) + "," + Math.floor(Pb[i * 3 + 2] / cell);
      (grid[k] || (grid[k] = [])).push(i);
    }
    var near = function (x, y, z, R) {
      var cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell), bd = 1e9, bi = -1;
      for (var ox = -R; ox <= R; ox++) for (var oy = -R; oy <= R; oy++) for (var oz = -R; oz <= R; oz++) {
        var L = grid[(cx + ox) + "," + (cy + oy) + "," + (cz + oz)]; if (!L) continue;
        for (var l = 0; l < L.length; l++) { var c = L[l], ex = x - Pb[c * 3], ey = y - Pb[c * 3 + 1], ez = z - Pb[c * 3 + 2], d = ex * ex + ey * ey + ez * ez; if (d < bd) { bd = d; bi = c; } }
      }
      return bi;
    };
    var N = new Float32Array(Wn * 3);
    var normals = function () {
      N.fill(0);
      for (var t = 0; t < T.length; t += 3) {
        var a = T[t], b = T[t + 1], c = T[t + 2];
        var ux = X[b * 3] - X[a * 3], uy = X[b * 3 + 1] - X[a * 3 + 1], uz = X[b * 3 + 2] - X[a * 3 + 2];
        var vx = X[c * 3] - X[a * 3], vy = X[c * 3 + 1] - X[a * 3 + 1], vz = X[c * 3 + 2] - X[a * 3 + 2];
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        N[a * 3] += nx; N[a * 3 + 1] += ny; N[a * 3 + 2] += nz; N[b * 3] += nx; N[b * 3 + 1] += ny; N[b * 3 + 2] += nz; N[c * 3] += nx; N[c * 3 + 1] += ny; N[c * 3 + 2] += nz;
      }
      // outward: the side away from her skin
      var vote = 0;
      for (var w = 0; w < Wn; w++) {
        var l = Math.hypot(N[w * 3], N[w * 3 + 1], N[w * 3 + 2]) || 1; N[w * 3] /= l; N[w * 3 + 1] /= l; N[w * 3 + 2] /= l;
        if (w % 5) continue;
        var bi = near(X[w * 3], X[w * 3 + 1], X[w * 3 + 2], 1); if (bi < 0) continue;
        vote += (X[w * 3] - Pb[bi * 3]) * N[w * 3] + (X[w * 3 + 1] - Pb[bi * 3 + 1]) * N[w * 3 + 1] + (X[w * 3 + 2] - Pb[bi * 3 + 2]) * N[w * 3 + 2];
      }
      if (vote < 0) for (var q = 0; q < N.length; q++) N[q] = -N[q];
    };
    var D = new Float32Array(Wn * 3), D0 = new Float32Array(Wn * 3);
    var smooth = function (passes, keepMax) {
      for (var s = 0; s < passes; s++) {
        var A = new Float32Array(Wn * 3), C = new Float32Array(Wn);
        for (var e = 0; e < E.length; e += 2) { var a = E[e], b = E[e + 1]; for (var c = 0; c < 3; c++) { A[a * 3 + c] += D[b * 3 + c]; A[b * 3 + c] += D[a * 3 + c]; } C[a]++; C[b]++; }
        for (var w = 0; w < Wn; w++) {
          if (!C[w]) continue;
          var sx = 0.5 * D[w * 3] + 0.5 * A[w * 3] / C[w], sy = 0.5 * D[w * 3 + 1] + 0.5 * A[w * 3 + 1] / C[w], sz = 0.5 * D[w * 3 + 2] + 0.5 * A[w * 3 + 2] / C[w];
          if (keepMax && sx * sx + sy * sy + sz * sz < D0[w * 3] * D0[w * 3] + D0[w * 3 + 1] * D0[w * 3 + 1] + D0[w * 3 + 2] * D0[w * 3 + 2]) { sx = D0[w * 3]; sy = D0[w * 3 + 1]; sz = D0[w * 3 + 2]; }
          D[w * 3] = sx; D[w * 3 + 1] = sy; D[w * 3 + 2] = sz;
        }
      }
    };
    var apply = function () { for (var q = 0; q < Wn * 3; q++) X[q] += D[q]; };
    normals();
    // 1) loose parts come in towards her (the change spread wide, so folds and seams stay)
    if (o.pull > 0) for (var pi = 0; pi < (o.passes || 2); pi++) {
      D.fill(0);
      for (var w1 = 0; w1 < Wn; w1++) {
        var x = X[w1 * 3], y = X[w1 * 3 + 1], z = X[w1 * 3 + 2], rd = o.radial && o.radial(x, y, z);
        if (rd) { D[w1 * 3] = rd.dx * rd.need * o.pull; D[w1 * 3 + 2] = rd.dz * rd.need * o.pull; continue; }
        var bi = near(x, y, z, o.reach || 2); if (bi < 0) continue;
        var nbx = NB[bi * 3], nby = NB[bi * 3 + 1], nbz = NB[bi * 3 + 2];
        var sd = (x - Pb[bi * 3]) * nbx + (y - Pb[bi * 3 + 1]) * nby + (z - Pb[bi * 3 + 2]) * nbz, of1 = o.offAt ? o.offAt(x, y, z) : o.off;
        if (sd <= of1 + o.ease || (o.keep && o.keep(y, nby))) continue;
        var m = -(sd - of1 - o.ease) * o.pull; D[w1 * 3] = nbx * m; D[w1 * 3 + 1] = nby * m; D[w1 * 3 + 2] = nbz * m;
      }
      smooth(3, false); apply(); normals();
    }
    // 2) nothing of her outside it: each point out along its own normal until clear of her skin
    for (var it = 0; it < (o.iters || 8); it++) {
      D.fill(0); var any = 0;
      for (var w2 = 0; w2 < Wn; w2++) {
        var x2 = X[w2 * 3], y2 = X[w2 * 3 + 1], z2 = X[w2 * 3 + 2], rd2 = o.radial && o.radial(x2, y2, z2);
        if (rd2) { if (rd2.need > 0) { D[w2 * 3] = rd2.dx * rd2.need; D[w2 * 3 + 2] = rd2.dz * rd2.need; any++; } continue; }
        var b2 = near(x2, y2, z2, 1); if (b2 < 0) continue;
        var nx = NB[b2 * 3], ny = NB[b2 * 3 + 1], nz = NB[b2 * 3 + 2];
        var sd2 = (x2 - Pb[b2 * 3]) * nx + (y2 - Pb[b2 * 3 + 1]) * ny + (z2 - Pb[b2 * 3 + 2]) * nz, of2 = o.offAt ? o.offAt(x2, y2, z2) : o.off;
        if (sd2 >= of2) continue;
        var vx = N[w2 * 3], vy = N[w2 * 3 + 1], vz = N[w2 * 3 + 2], dn = vx * nx + vy * ny + vz * nz, amt;
        if (o.outward) {
          // out from the middle of the limb, in steps: inside a thin part (toes) the nearest skin
          // may be the far side, so its normal can't be trusted
          var od = o.outward(x2, y2, z2), dd = vx * od[0] + vy * od[1] + vz * od[2];
          if (dd < 0) { vx = -vx; vy = -vy; vz = -vz; dd = -dd; }
          if (dd < 0.3) { vx = od[0]; vy = od[1]; vz = od[2]; }
          dn = vx * nx + vy * ny + vz * nz;
          amt = dn >= 0.35 ? Math.min(0.006, (of2 - sd2) / dn) : 0.003;
        } else {
          if (dn < 0.35 || o.skinPush) { vx = nx; vy = ny; vz = nz; dn = 1; }      // (lingerie: always straight off the skin)
          amt = Math.min(0.03, (of2 - sd2) / dn);
        }
        D[w2 * 3] = vx * amt; D[w2 * 3 + 1] = vy * amt; D[w2 * 3 + 2] = vz * amt; any++;
      }
      if (!any) break;
      D0.set(D); smooth(2, true); apply();
      // spikes (a point dragged far from its neighbours, e.g. into a crease): back among them
      if (o.despike && it < (o.iters || 8) - 2) {
        var A1 = new Float32Array(Wn * 3), C1 = new Float32Array(Wn);
        for (var e1 = 0; e1 < E.length; e1 += 2) { var a1 = E[e1], b1 = E[e1 + 1]; for (var c1 = 0; c1 < 3; c1++) { A1[a1 * 3 + c1] += X[b1 * 3 + c1]; A1[b1 * 3 + c1] += X[a1 * 3 + c1]; } C1[a1]++; C1[b1]++; }
        for (var w3 = 0; w3 < Wn; w3++) {
          if (!C1[w3]) continue;
          var mx = A1[w3 * 3] / C1[w3], my = A1[w3 * 3 + 1] / C1[w3], mz = A1[w3 * 3 + 2] / C1[w3];
          if (Math.hypot(X[w3 * 3] - mx, X[w3 * 3 + 1] - my, X[w3 * 3 + 2] - mz) > o.despike) { X[w3 * 3] = mx; X[w3 * 3 + 1] = my; X[w3 * 3 + 2] = mz; }
        }
        normals();
      }
    }
    return near;
  }

  /* ---------- fit a garment ---------- */
  function fitGarment(rig, body, j, mp, src, hideArr, piece, shared) {
    shared = shared || {};
    // the Fashion Studio's hand fixes (all optional): ease = mm off the skin, loose 0..1 (how
    // little it is drawn in to her shape), dy = mm up/down, len = hem length (x below the hips)
    var PC = shared.pc || {}, LEN = PC.len || 1, DY = (PC.dy || 0) / 1000;
    var B = posedBody(rig, body);
    var gp = src.geo.attributes.position, n = gp.count, G = new Float32Array(gp.array);
    var Pb = B.P, reg = mp.reg;
    var trunk = function (i) { var r = reg[i]; return r === 0 || r === 2; };
    // the body's landmarks, standing
    var y = function (i) { return Pb[i * 3 + 1]; };
    var hips = new THREE.Vector3().fromArray(j.hips).applyMatrix4(B.M[0]);
    var neck = new THREE.Vector3().fromArray(j.neck).applyMatrix4(B.M[2]);
    var tH = neck.y - hips.y;
    var T = bodyTable(B, mp, function (i) { return reg[i] === 0; }, hips.y - 0.6 * tH, neck.y + 0.2 * tH, 0.005, 96);
    var bust = { y: 0, z: -1e9 };
    for (var i = 0; i < B.n; i++) {
      if (reg[i] !== 0) continue;
      var yy = y(i); if (yy < hips.y + 0.45 * tH || yy > neck.y - 0.08 * tH) continue;
      if (Math.abs(Pb[i * 3] - T.cx[T.row(yy)]) < 0.02 * tH) continue;
      if (Pb[i * 3 + 2] > bust.z) { bust.z = Pb[i * 3 + 2]; bust.y = yy; }
    }
    // waist: the narrowest between hips and bust; hips: the widest just below
    var waistY = hips.y + 0.3 * tH, wMin = 1e9;
    for (var wy = hips.y + 0.15 * tH; wy < bust.y - 0.12 * tH; wy += 0.005) { var w0 = T.W[T.row(wy)]; if (w0 < wMin) { wMin = w0; waistY = wy; } }
    var TL = bodyTable(B, mp, trunk, hips.y - 0.8 * tH, neck.y + 0.2 * tH, 0.005, 96);
    var hipY = hips.y, hMax = 0;
    for (var hy = hips.y - 0.25 * tH; hy < waistY - 0.05 * tH; hy += 0.005) { var rq0 = TL.row(hy), w1 = TL.D[rq0] / 2 - TL.cz[rq0]; if (w1 > hMax) { hMax = w1; hipY = hy; } }   // the seat: furthest back
    // where straps sit: the top of the shoulders half way from the neck to the shoulder tip
    var shY = -1e9, shX = Math.abs(j.shL[0] - j.shR[0]) * 0.25;
    for (var s1 = 0; s1 < B.n; s1++) {
      if (reg[s1] !== 0) continue;
      var dxs = Math.abs(Pb[s1 * 3] - T.cx[T.row(y(s1))]);
      if (dxs > shX * 0.7 && dxs < shX * 1.5 && y(s1) < neck.y + 0.04 * tH && y(s1) > shY) shY = y(s1);
    }
    if (shY < -1e8) shY = neck.y - 0.02 * tH;

    // the garment's landmarks. Its pieces are found by what joins to what (a low-poly mesh
    // can have empty bands of height inside one piece, so gaps in height say nothing).
    var gb = new THREE.Box3().setFromBufferAttribute(gp), gTop = gb.max.y, gHem = gb.min.y, gH = gTop - gHem;
    var W = weld(G, n, 1e5), E = edgesOf(src.geo.index.array, W.wid);
    var par = new Int32Array(W.n); for (var u0 = 0; u0 < W.n; u0++) par[u0] = u0;
    var find = function (a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (var e9 = 0; e9 < E.length; e9 += 2) { var ra = find(E[e9]), rb9 = find(E[e9 + 1]); if (ra !== rb9) par[ra] = rb9; }
    var comps = {};
    for (var c9 = 0; c9 < n; c9++) {
      var cr9 = find(W.wid[c9]), cc = comps[cr9] || (comps[cr9] = { id: cr9, lo: 1e9, hi: -1e9, sy: 0, k: 0 });
      var gy9 = G[c9 * 3 + 1]; cc.lo = Math.min(cc.lo, gy9); cc.hi = Math.max(cc.hi, gy9); cc.sy += gy9; cc.k++;
    }
    var CL = Object.keys(comps).map(function (k9) { var c = comps[k9]; c.my = c.sy / c.k; return c; }).sort(function (a, b) { return a.my - b.my; });
    var split = -1, bestGap = -1e9;
    for (var s9 = 1; s9 < CL.length; s9++) {
      var lowK = 0, lowHi = -1e9, upLo = 1e9;
      for (var t9 = 0; t9 < CL.length; t9++) { if (t9 < s9) { lowK += CL[t9].k; lowHi = Math.max(lowHi, CL[t9].hi); } else upLo = Math.min(upLo, CL[t9].lo); }
      if (lowK < 0.15 * n || lowK > 0.85 * n) continue;
      if (upLo - lowHi > bestGap) { bestGap = upLo - lowHi; split = s9; }
    }
    var twoPiece = split > 0 && bestGap > -0.06 * gH;
    var upper = {}; if (twoPiece) for (var t8 = split; t8 < CL.length; t8++) upper[CL[t8].id] = 1;
    var isTop = new Uint8Array(n); var gTopHem = 1e9, gSkirtTop = -1e9;
    if (twoPiece) for (var c8 = 0; c8 < n; c8++) {
      if (upper[find(W.wid[c8])]) { isTop[c8] = 1; gTopHem = Math.min(gTopHem, G[c8 * 3 + 1]); } else gSkirtTop = Math.max(gSkirtTop, G[c8 * 3 + 1]);
    }
    var gWaist = twoPiece ? (gTopHem + gSkirtTop) / 2 : gHem + 0.5 * gH;
    if (!twoPiece) { gTopHem = gWaist; gSkirtTop = gWaist; }
    // the bust: the deepest point of the top away from its hem and straps
    var tLo = twoPiece ? gTopHem : gWaist, tHt = gTop - tLo, gBust = tLo + 0.55 * tHt, gbz = -1e9;
    for (var g1 = 0; g1 < n; g1++) { var yb = G[g1 * 3 + 1]; if (yb > tLo + 0.25 * tHt && yb < gTop - 0.2 * tHt && G[g1 * 3 + 2] > gbz) { gbz = G[g1 * 3 + 2]; gBust = yb; } }
    // the hips: where the skirt reaches furthest back (over the seat), in its upper part
    var sHt = gSkirtTop - gHem, gHip = gHem + 0.6 * sHt, gzMin = 1e9;
    for (var g3 = 0; g3 < n; g3++) {
      if (isTop[g3] && twoPiece) continue;
      var yh = G[g3 * 3 + 1]; if (yh > gSkirtTop - 0.1 * sHt || yh < gHem + 0.3 * sHt) continue;
      if (G[g3 * 3 + 2] < gzMin) { gzMin = G[g3 * 3 + 2]; gHip = yh; }
    }
    // heights: hem, hips, waist, bust, straps → hers
    var kSlope = (shY - hipY) / Math.max(1e-4, gTop - gHip);
    var gk = [gHem, gHip, gWaist, gBust, gTop], bk = [hipY - (gHip - gHem) * kSlope, hipY, waistY, bust.y, shY + 0.004];
    for (var kq = 1; kq < 5; kq++) if (gk[kq] <= gk[kq - 1] + 1e-4) gk[kq] = gk[kq - 1] + 1e-3;
    var LENH = LEN;   // below the hips (a skirt's or dress's length); a top's is set per piece below
    var mapY = function (v) {
      if (v <= gk[1]) return bk[1] + (v - gk[1]) * kSlope * LENH;
      for (var k = 1; k < 4; k++) if (v <= gk[k + 1]) return bk[k] + (v - gk[k]) / (gk[k + 1] - gk[k]) * (bk[k + 1] - bk[k]);
      return bk[4] + (v - gk[4]) * kSlope;
    };
    var hemY = bk[0];
    rig._glbDbg = { gk: gk, bk: bk, twoPiece: twoPiece, comps: CL.length, gap: bestGap, gTopHem: gTopHem, gSkirtTop: gSkirtTop, n: n };
    // one piece at a time (a top and a skirt are separate objects): the landmarks above came
    // from the whole outfit, the rest works on this piece's own points
    var role = "dress";
    if (piece) {
      role = piece.role; src = piece;
      gp = src.geo.attributes.position; n = gp.count; G = new Float32Array(gp.array);
      W = weld(G, n, 1e5); E = edgesOf(src.geo.index.array, W.wid);
      isTop = new Uint8Array(n).fill(role === "top" || role === "bra" ? 1 : 0);
    }
    // lingerie (a bra, a brief): fitted by its own landmarks, snug, not as part of an outfit
    var LING = role === "bra" || role === "brief", gLo = 1e9, gHi = -1e9;
    if (LING) for (var gl0 = 0; gl0 < n; gl0++) { gLo = Math.min(gLo, G[gl0 * 3 + 1]); gHi = Math.max(gHi, G[gl0 * 3 + 1]); }
    var gH2 = gHi - gLo, crotchP = (mp.crotchY !== undefined ? mp.crotchY : j.hips[1] - 0.08) + (hips.y - j.hips[1]);
    // Length works on this piece only: a top's hem goes down (or up) from the bust, its straps and
    // bust staying put; a skirt or dress is lengthened below the hips (as before)
    var mapP = mapY;
    if (role === "top") {
      LENH = 1;
      if (LEN !== 1) { var yBust = mapY(gBust); mapP = function (v) { var y = mapY(v); return v < gBust ? yBust - (yBust - y) * LEN : y; }; }
    }
    // across: a smooth scale and middle, set at a few anchor heights, from the garment's
    // width and depth to hers (between the anchors it blends; beyond them it holds)
    var statW = function (v) {
      for (var win = 0.015; win < 0.5; win *= 1.6) {
        var mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9, k = 0;
        for (var i = 0; i < n; i++) { var yv = G[i * 3 + 1]; if (Math.abs(yv - v) > win) continue; k++; var x = G[i * 3], z = G[i * 3 + 2]; if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (z < mnz) mnz = z; if (z > mxz) mxz = z; }
        if (k >= 8) return { cx: (mnx + mxx) / 2, cz: (mnz + mxz) / 2, W: Math.max(1e-3, mxx - mnx), D: Math.max(1e-3, mxz - mnz) };
      }
      return { cx: 0, cz: 0, W: 1, D: 1 };
    };
    if (role === "bra") hemY = bust.y - 0.16; else if (role === "brief") hemY = crotchP - 0.03;
    var HB = hullTable(Pb, B.n, trunk, hemY - 0.05, shY + 0.06, 0.005, 96);
    var lingAnchors = null, lingScale = 0;
    if (role === "bra") {
      // the cups' deepest point → her bust; the cups keep their proportions (scaled to her chest's
      // width), and the straps above them reach up to the top of her shoulders
      var gB = gLo + 0.4 * gH2, gbz2 = -1e9, gCup = -1e9;
      for (var b0 = 0; b0 < n; b0++) { var yb0 = G[b0 * 3 + 1]; if (yb0 < gLo + 0.6 * gH2 && G[b0 * 3 + 2] > gbz2) { gbz2 = G[b0 * 3 + 2]; gB = yb0; } }
      for (var b1 = 0; b1 < n; b1++) if (G[b1 * 3 + 2] > 0.35 * gbz2 && Math.abs(G[b1 * 3]) > 0.04 * gH2) gCup = Math.max(gCup, G[b1 * 3 + 1]);
      if (gCup <= gB) gCup = gB + 0.3 * gH2;
      var sB = HB.W[HB.row(bust.y)] / statW(gB).W, cupB = bust.y + (gCup - gB) * sB, strapTop = Math.max(cupB + 0.02, shY + 0.004);
      mapP = function (v) { return (v <= gCup ? bust.y + (v - gB) * sB : cupB + (v - gCup) / Math.max(1e-4, gHi - gCup) * (strapTop - cupB)) + DY; };
      lingAnchors = [gLo + 0.06 * gH2, gB];
      hemY = mapP(gLo);
    } else if (role === "brief") {
      // a brief is cut to real proportions: one scale for all of it, set so its waistband goes round
      // her as far as her body does at that height (ellipse perimeters), the gusset just under her crotch
      var ell = function (w, d) { var a = w / 2, c = d / 2; return Math.PI * (3 * (a + c) - Math.sqrt((3 * a + c) * (a + 3 * c))); };
      var gRing = gHi - 0.05 * gH2, sg = statW(gRing), gPer = ell(sg.W, sg.D), sP = 0.4;
      for (var it0 = 0; it0 < 3; it0++) { var yr = crotchP - 0.012 + (gRing - gLo) * sP, rr = HB.row(yr); sP = ell(HB.W[rr], HB.D[rr]) / gPer; }
      sP *= LEN;
      mapP = function (v) { return crotchP - 0.012 + (v - gLo) * sP + DY; };
      lingAnchors = [gRing, gHi - 0.4 * gH2]; lingScale = sP;
      hemY = mapP(gLo);
    }
    var pLo = 1e9, pHi = -1e9; for (var i0 = 0; i0 < n; i0++) { pLo = Math.min(pLo, G[i0 * 3 + 1]); pHi = Math.max(pHi, G[i0 * 3 + 1]); }
    var pH = pHi - pLo, anchors;
    if (lingAnchors) anchors = lingAnchors;
    else if (role === "top") anchors = [pLo + 0.08 * pH, gBust];
    else if (role === "bottom") anchors = [gHip, pHi - 0.06 * pH];
    else anchors = [gHip, gWaist, gBust];
    var KN = anchors.map(function (g) {
      var s = statW(g), by = mapP(g), r = HB.row(by);
      return { g: g, sx: HB.W[r] / s.W, sz: HB.D[r] / s.D, gx: s.cx, gz: s.cz, bx: HB.cx[r], bz: HB.cz[r] };
    });
    KN.sort(function (a, b) { return a.g - b.g; });
    // a brief: the front keeps its own cut at one scale; the back follows her width at each height
    // (a fuller seat than the pattern's), blended across the sides
    var KNB = null;
    if (lingScale) { KNB = KN; KN = KN.map(function (k) { return Object.assign({}, k, { sx: lingScale, sz: lingScale }); }); }
    var frame = function (v) {
      if (v <= KN[0].g) return KN[0];
      if (v >= KN[KN.length - 1].g) return KN[KN.length - 1];
      for (var k = 0; k < KN.length - 1; k++) if (v <= KN[k + 1].g) {
        var a = KN[k], b = KN[k + 1], t = (v - a.g) / Math.max(1e-6, b.g - a.g), o = {};
        ["sx", "sz", "gx", "gz", "bx", "bz"].forEach(function (f) { o[f] = a[f] + (b[f] - a[f]) * t; });
        return o;
      }
      return KN[KN.length - 1];
    };
    var F = new Float32Array(n * 3);
    var frameF = frame, frameB = KNB ? function (v) { var K0 = KN; KN = KNB; var o = frameF(v); KN = K0; return o; } : null;
    for (var v0 = 0; v0 < n; v0++) {
      var gy0 = G[v0 * 3 + 1], fr = frame(gy0);
      if (frameB) {
        var fb = frameB(gy0), tb = smoothstep(0.02, -0.1, G[v0 * 3 + 2] - fr.gz), fm = {};
        ["sx", "sz", "gx", "gz", "bx", "bz"].forEach(function (f) { fm[f] = fr[f] + (fb[f] - fr[f]) * tb; }); fr = fm;
      }
      F[v0 * 3] = fr.bx + (G[v0 * 3] - fr.gx) * fr.sx;
      F[v0 * 3 + 1] = mapP(gy0) + (LING ? 0 : DY);   // (a two-piece keeps its own little gap at the waist)
      F[v0 * 3 + 2] = fr.bz + (G[v0 * 3 + 2] - fr.gz) * fr.sz;
    }
    // …then laid over her like a mask, a few millimetres off the skin, keeping its folds. Where
    // cloth spans a hollow it does so: it hangs from the bust and the seat, and a skirt goes
    // round both legs together (her outline there is a convex hull).
    var topHemB = twoPiece ? mapP(gTopHem) : waistY, RD = HB.R.slice(), drape = 0.55 * HB.dy;
    for (var dr = HB.NR - 2; dr >= 0; dr--) {
      var yd = HB.y0 + (dr + 0.5) * HB.dy;
      if (yd < hipY) for (var da = 0; da < HB.A; da++) { var up = RD[(dr + 1) * HB.A + da] - drape; if (up > RD[dr * HB.A + da]) RD[dr * HB.A + da] = up; }
    }
    var rAt = function (yv, ang) {
      var r = HB.row(yv), fa = ((ang / (Math.PI * 2)) % 1 + 1) % 1 * HB.A, a0 = Math.floor(fa) % HB.A, a1 = (a0 + 1) % HB.A, t = fa - Math.floor(fa);
      return RD[r * HB.A + a0] * (1 - t) + RD[r * HB.A + a1] * t;
    };
    var OFF = PC.ease !== undefined ? Math.max(0.001, PC.ease / 1000) : LING ? 0.003 : 0.005, crotchY0 = hips.y - 0.04 * tH;
    var rep = new Int32Array(W.n).fill(-1); for (var q0 = 0; q0 < n; q0++) if (rep[W.wid[q0]] < 0) rep[W.wid[q0]] = q0;
    var X = new Float32Array(W.n * 3); for (var w5 = 0; w5 < W.n; w5++) { var r5 = rep[w5]; X[w5 * 3] = F[r5 * 3]; X[w5 * 3 + 1] = F[r5 * 3 + 1]; X[w5 * 3 + 2] = F[r5 * 3 + 2]; }
    var Tw = []; var six = src.geo.index.array; for (var t0 = 0; t0 < six.length; t0 += 3) { var ta = W.wid[six[t0]], tb = W.wid[six[t0 + 1]], tc = W.wid[six[t0 + 2]]; if (ta !== tb && tb !== tc && ta !== tc) Tw.push(ta, tb, tc); }
    var NB0 = bodyNormals(Pb, B.n, body.geometry.index ? body.geometry.index.array : null);
    var offAt = null, tipSkin = null;
    if (role === "bra") {
      var ap = [{ z: -1e9 }, { z: -1e9 }];
      for (var a0 = 0; a0 < B.n; a0++) {
        if (reg[a0] !== 0) continue;
        var ya = y(a0); if (ya < bust.y - 0.08 || ya > bust.y + 0.08) continue;
        var dxa = Pb[a0 * 3] - T.cx[T.row(ya)]; if (Math.abs(dxa) < 0.03) continue;
        var sa = ap[dxa > 0 ? 0 : 1]; if (Pb[a0 * 3 + 2] > sa.z) { sa.x = Pb[a0 * 3]; sa.y = ya; sa.z = Pb[a0 * 3 + 2]; }
      }
      offAt = function (x, yv, z) {
        var best = 1e9; ap.forEach(function (a) { if (a.z > -1e8) best = Math.min(best, Math.hypot(x - a.x, yv - a.y, z - a.z)); });
        return OFF + 0.005 * smoothstep(0.085, 0.02, best);          // a moulded cup: a smooth dome clear of the tip
      };
      // like the wardrobe's pieces: the skin right under the tip of each cup is hidden (no poke-through),
      // unless the piece is reshaped or simulated
      tipSkin = new Uint8Array(B.n);
      for (var h0 = 0; h0 < B.n; h0++) {
        if (reg[h0] !== 0) continue;
        for (var h1 = 0; h1 < 2; h1++) { var A0 = ap[h1]; if (A0.z > -1e8 && Math.hypot(Pb[h0 * 3] - A0.x, y(h0) - A0.y, Pb[h0 * 3 + 2] - A0.z) < 0.028 && Pb[h0 * 3 + 2] > A0.z - 0.035) tipSkin[h0] = 1; }
      }
      if (hideArr && !(PC.phys && PC.phys.sim)) for (var h2 = 0; h2 < B.n; h2++) if (tipSkin[h2]) hideArr[h2] = 1;
    }
    wrapOnto(X, W.n, E, Tw, Pb, NB0, B.n, {
      use: tipSkin ? function (i) { return trunk(i) && !tipSkin[i]; } : trunk, off: OFF, offAt: offAt, iters: LING ? 14 : 8, skinPush: LING, despike: role === "brief" ? 0.005 : 0, reach: LING ? 4 : 2, passes: LING ? 4 : 2, ease: 0.003, pull: 0.85 * (1 - Math.max(0, Math.min(1, PC.loose || 0))),
      keep: function (yv, nby) { return nby < -0.35 && !(role === "brief" && yv < crotchP + 0.02); },   // undersides: the cloth hangs (a brief's gusset: snug)
      radial: LING ? null : function (x, yv, z) {
        if (yv > crotchY0) return null;
        var r = HB.row(yv), dx = x - HB.cx[r], dz = z - HB.cz[r], d = Math.sqrt(dx * dx + dz * dz) || 1e-6;
        return { dx: dx / d, dz: dz / d, need: rAt(yv, Math.atan2(dz, dx)) + OFF + 0.002 - d };
      }
    });
    for (var p1 = 0; p1 < n; p1++) { var w9 = W.wid[p1]; F[p1 * 3] = X[w9 * 3]; F[p1 * 3 + 1] = X[w9 * 3 + 1]; F[p1 * 3 + 2] = X[w9 * 3 + 2]; }
    var TL = HB;

    // bone weights from the skin under each point
    var cell = 0.03, grid = {};
    for (var bi = 0; bi < B.n; bi++) {
      if (!trunk(bi)) continue;
      var key = Math.floor(Pb[bi * 3] / cell) + "," + Math.floor(Pb[bi * 3 + 1] / cell) + "," + Math.floor(Pb[bi * 3 + 2] / cell);
      (grid[key] || (grid[key] = [])).push(bi);
    }
    var bsi = body.geometry.attributes.skinIndex.array, bsw = body.geometry.attributes.skinWeight.array, nb = body.skeleton.bones.length;
    var Wt = new Float32Array(W.n * nb), done = new Uint8Array(W.n), crotchY = hips.y - 0.04 * tH;
    for (var q = 0; q < n; q++) {
      var wq = W.wid[q]; if (done[wq]) continue; done[wq] = 1;
      var px = F[q * 3], py = F[q * 3 + 1], pz = F[q * 3 + 2], cxk = Math.floor(px / cell), cyk = Math.floor(py / cell), czk = Math.floor(pz / cell);
      var cand = [];
      for (var R2 = 1; R2 <= 4 && cand.length < 8; R2++) {
        cand.length = 0;
        for (var ox = -R2; ox <= R2; ox++) for (var oy = -R2; oy <= R2; oy++) for (var oz = -R2; oz <= R2; oz++) {
          var L = grid[(cxk + ox) + "," + (cyk + oy) + "," + (czk + oz)]; if (L) for (var li = 0; li < L.length; li++) cand.push(L[li]);
        }
      }
      var ds = cand.map(function (c) { var ex = Pb[c * 3] - px, ey = Pb[c * 3 + 1] - py, ez = Pb[c * 3 + 2] - pz; return [ex * ex + ey * ey + ez * ez, c]; });
      ds.sort(function (a1, b1) { return a1[0] - b1[0]; });
      var tot = 0, bridge = role !== "top" && py < crotchY, kN = bridge ? 8 : 4;
      for (var c0 = 0; c0 < Math.min(kN, ds.length); c0++) {
        // over her skin: the very skin under it moves it, so it can't drift through her
        var wgt = bridge ? 1 / (ds[c0][0] + 1e-6) : 1 / (ds[c0][0] * ds[c0][0] + 1e-12), vi = ds[c0][1];
        for (var kk = 0; kk < 4; kk++) { var bw = bsw[vi * 4 + kk]; if (bw > 0) Wt[wq * nb + bsi[vi * 4 + kk]] += wgt * bw; }
        tot += wgt;
      }
      if (!tot) Wt[wq * nb] = 1;
      else for (var bn = 0; bn < nb; bn++) Wt[wq * nb + bn] /= tot;
      // a skirt below the hips hangs from them as much as from the legs
      if (bridge) { var hk = 0.3; for (var bn2 = 0; bn2 < nb; bn2++) Wt[wq * nb + bn2] *= 1 - hk; Wt[wq * nb] += hk; }
    }
    var WtKeep = Wt.slice(), lowW = new Uint8Array(W.n); for (var qq = 0; qq < n; qq++) if (role !== "top" && F[qq * 3 + 1] < crotchY) lowW[W.wid[qq]] = 1;
    for (var sm = 0; sm < 5; sm++) {
      var A2 = new Float32Array(W.n * nb), C2 = new Float32Array(W.n);
      for (var e1 = 0; e1 < E.length; e1 += 2) {
        var a2 = E[e1], b2 = E[e1 + 1];
        for (var bb = 0; bb < nb; bb++) { A2[a2 * nb + bb] += Wt[b2 * nb + bb]; A2[b2 * nb + bb] += Wt[a2 * nb + bb]; }
        C2[a2]++; C2[b2]++;
      }
      for (var w4 = 0; w4 < W.n; w4++) if (C2[w4] && lowW[w4]) for (var b3 = 0; b3 < nb; b3++) Wt[w4 * nb + b3] = 0.5 * Wt[w4 * nb + b3] + 0.5 * A2[w4 * nb + b3] / C2[w4];   // only where a skirt spans her legs: the hem moves as one
    }
    var SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
    for (var q2 = 0; q2 < n; q2++) {
      var row = [], wq2 = W.wid[q2];
      for (var b4 = 0; b4 < nb; b4++) if (Wt[wq2 * nb + b4] > 0.002) row.push([Wt[wq2 * nb + b4], b4]);
      row.sort(function (x1, x2) { return x2[0] - x1[0]; }); row = row.slice(0, 4);
      var sum = row.reduce(function (s, r) { return s + r[0]; }, 0) || 1;
      for (var k4 = 0; k4 < 4; k4++) { SI[q2 * 4 + k4] = row[k4] ? row[k4][1] : 0; SW[q2 * 4 + k4] = row[k4] ? row[k4][0] / sum : 0; }
    }
    // back to her bind space through the blend of its bones
    var Bind = new Float32Array(n * 3), Mb = new THREE.Matrix4(), vv = new THREE.Vector3();
    for (var q3 = 0; q3 < n; q3++) {
      var e = Mb.elements; for (var z0 = 0; z0 < 16; z0++) e[z0] = 0;
      for (var k5 = 0; k5 < 4; k5++) { var ww = SW[q3 * 4 + k5]; if (!ww) continue; var me = B.M[SI[q3 * 4 + k5]].elements; for (var z1 = 0; z1 < 16; z1++) e[z1] += me[z1] * ww; }
      if (Mb.invert) Mb.invert(); else Mb.getInverse(Mb.clone());
      vv.set(F[q3 * 3], F[q3 * 3 + 1], F[q3 * 3 + 2]).applyMatrix4(Mb);
      Bind[q3 * 3] = vv.x; Bind[q3 * 3 + 1] = vv.y; Bind[q3 * 3 + 2] = vv.z;
    }
    // how free each point is: waistband and straps fixed, hems free
    var topHemY = topHemB, Free = new Float32Array(W.n);
    for (var q4 = 0; q4 < n; q4++) {
      var yq = F[q4 * 3 + 1], f;
      if (LING) f = 0;                                                            // lingerie: snug, moves with her skin
      else if (isTop[q4]) f = 0.35 * smoothstep(topHemY + 0.05 * tH, topHemY, yq);    // the top: only its hem
      else f = 0.08 + 0.92 * Math.pow(smoothstep(hipY, hemY, yq), 1.2);                             // a skirt: more and more free down to the hem
      if (yq > hipY + 0.02 * tH && !isTop[q4]) f = 0;
      Free[W.wid[q4]] = Math.max(Free[W.wid[q4]], f);
    }

    // her skin is never hidden: the cloth is laid clear of it instead

    // capsules round the legs to keep the skirt off them
    var caps = legCaps(body);
    // each point's three nearest patches of skin and how far over them the cloth sits: while
    // she moves it may move away, never closer (a swinging thigh carries the skirt with it)
    var KA = 2, anc = new Int32Array(W.n * KA).fill(-1), aoff = new Float32Array(W.n * KA), seenA = new Uint8Array(W.n);
    var NB1 = NB0;
    for (var q6 = 0; q6 < n; q6++) {
      var w10 = W.wid[q6]; if (seenA[w10]) continue; seenA[w10] = 1;
      var x6 = F[q6 * 3], y6 = F[q6 * 3 + 1], z6 = F[q6 * 3 + 2], ck = [Math.floor(x6 / cell), Math.floor(y6 / cell), Math.floor(z6 / cell)], cand6 = [];
      for (var ox6 = -2; ox6 <= 2; ox6++) for (var oy6 = -2; oy6 <= 2; oy6++) for (var oz6 = -2; oz6 <= 2; oz6++) {
        var L6 = grid[(ck[0] + ox6) + "," + (ck[1] + oy6) + "," + (ck[2] + oz6)]; if (!L6) continue;
        for (var l6 = 0; l6 < L6.length; l6++) { var c6b = L6[l6], ex6 = x6 - Pb[c6b * 3], ey6 = y6 - Pb[c6b * 3 + 1], ez6 = z6 - Pb[c6b * 3 + 2], d6 = ex6 * ex6 + ey6 * ey6 + ez6 * ez6; if (d6 < 0.08 * 0.08) cand6.push([d6, c6b]); }
      }
      cand6.sort(function (u1, u2) { return u1[0] - u2[0]; });
      var got = 0;
      for (var m6 = 0; m6 < cand6.length && got < KA; m6++) {
        var bi6 = cand6[m6][1], far6 = true;
        for (var g6 = 0; g6 < got; g6++) { var o6 = anc[w10 * KA + g6]; if (Math.hypot(Pb[o6 * 3] - Pb[bi6 * 3], Pb[o6 * 3 + 1] - Pb[bi6 * 3 + 1], Pb[o6 * 3 + 2] - Pb[bi6 * 3 + 2]) < 0.012) far6 = false; }
        if (!far6) continue;
        var s6 = (x6 - Pb[bi6 * 3]) * NB1[bi6 * 3] + (y6 - Pb[bi6 * 3 + 1]) * NB1[bi6 * 3 + 1] + (z6 - Pb[bi6 * 3 + 2]) * NB1[bi6 * 3 + 2];
        if (s6 <= 0.001) continue;
        anc[w10 * KA + got] = bi6; aoff[w10 * KA + got] = Math.max(0.002, s6 - 0.0015); got++;
      }
    }
    return { bind: Bind, SI: SI, SW: SW, W: W, E: E, free: Free, caps: caps, hemY: hemY, anc: anc, aoff: aoff, KA: KA };
  }

  // one step of 1→4 subdivision (midpoints), so the cloth has enough points to follow her
  function subdivide(geo) {
    var ix = geo.index.array, names = ["position", "normal", "uv"].filter(function (k) { return geo.attributes[k]; });
    var A = {}; names.forEach(function (k) { A[k] = Array.prototype.slice.call(geo.attributes[k].array); });
    var mid = {}, nv = geo.attributes.position.count, out = [];
    var m = function (a, b) {
      var key = a < b ? a + "_" + b : b + "_" + a; if (mid[key] !== undefined) return mid[key];
      names.forEach(function (k) { var sz = geo.attributes[k].itemSize; for (var c = 0; c < sz; c++) A[k].push((A[k][a * sz + c] + A[k][b * sz + c]) / 2); });
      return (mid[key] = nv++);
    };
    for (var t = 0; t < ix.length; t += 3) {
      var a = ix[t], b = ix[t + 1], c = ix[t + 2], ab = m(a, b), bc = m(b, c), ca = m(c, a);
      out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    var g = new THREE.BufferGeometry();
    names.forEach(function (k) { g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(A[k]), geo.attributes[k].itemSize)); });
    g.setIndex(out);
    return g;
  }

  /* ---------- an outfit's separate garments (a top and a skirt) as separate objects ---------- */
  function splitGarment(src) {
    var geo = src.geo, P = geo.attributes.position.array, n = geo.attributes.position.count, ix = geo.index.array;
    var W = weld(P, n, 1e5), E = edgesOf(ix, W.wid), par = new Int32Array(W.n);
    for (var i = 0; i < W.n; i++) par[i] = i;
    var find = function (a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (var e = 0; e < E.length; e += 2) { var a = find(E[e]), b = find(E[e + 1]); if (a !== b) par[a] = b; }
    var comps = {}, lo = 1e9, hi = -1e9;
    for (var v = 0; v < n; v++) {
      var c = find(W.wid[v]), cc = comps[c] || (comps[c] = { id: c, lo: 1e9, hi: -1e9, sy: 0, k: 0 }), y = P[v * 3 + 1];
      cc.lo = Math.min(cc.lo, y); cc.hi = Math.max(cc.hi, y); cc.sy += y; cc.k++; lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    var CL = Object.keys(comps).map(function (k) { var c2 = comps[k]; c2.my = c2.sy / c2.k; return c2; }).sort(function (p, q) { return p.my - q.my; });
    var split = -1, best = -1e9;
    for (var s = 1; s < CL.length; s++) {
      var lk = 0, lh = -1e9, ul = 1e9;
      for (var t = 0; t < CL.length; t++) { if (t < s) { lk += CL[t].k; lh = Math.max(lh, CL[t].hi); } else ul = Math.min(ul, CL[t].lo); }
      if (lk < 0.15 * n || lk > 0.85 * n) continue;
      if (ul - lh > best) { best = ul - lh; split = s; }
    }
    if (split < 0 || best < -0.06 * (hi - lo)) return [{ role: "dress", geo: subdivide(geo), mat: src.mat }];
    var up = {}; for (var u = split; u < CL.length; u++) up[CL[u].id] = 1;
    return ["bottom", "top"].map(function (role) {
      var want = role === "top", map = new Int32Array(n).fill(-1), keep = [], tri = [];
      for (var f = 0; f < ix.length; f += 3) {
        if (!!up[find(W.wid[ix[f]])] !== want) continue;
        for (var k2 = 0; k2 < 3; k2++) { var o = ix[f + k2]; if (map[o] < 0) { map[o] = keep.length; keep.push(o); } tri.push(map[o]); }
      }
      var g = new THREE.BufferGeometry();
      ["position", "normal", "uv"].forEach(function (nm) {
        var at = geo.attributes[nm]; if (!at) return;
        var sz = at.itemSize, arr = new Float32Array(keep.length * sz);
        keep.forEach(function (o2, i2) { for (var c3 = 0; c3 < sz; c3++) arr[i2 * sz + c3] = at.array[o2 * sz + c3]; });
        g.setAttribute(nm, new THREE.BufferAttribute(arr, sz));
      });
      g.setIndex(tri);
      return { role: role, geo: subdivide(g), mat: src.mat };
    });
  }

  var steppers = [], hooked = null;
  function hookScene(o) {
    while (o && o.parent) o = o.parent;
    if (!o || !o.isScene || o.userData.glbClothHook) return;
    o.userData.glbClothHook = true;
    var prev = o.onBeforeRender;
    o.onBeforeRender = function (renderer, scene, camera, rt) {
      if (prev) prev.apply(this, arguments);
      for (var i = steppers.length - 1; i >= 0; i--) {
        var m = steppers[i], top = m; while (top.parent) top = top.parent;
        if (!m.parent) { steppers.splice(i, 1); continue; }       // taken off
        if (top === scene && m.visible) m.userData.step(renderer);
      }
    };
  }

  function legCaps(body) {
    var caps = [], B = { n: body.geometry.attributes.position.count }, bsi = body.geometry.attributes.skinIndex.array, bsw = body.geometry.attributes.skinWeight.array;
    [[9, 10], [11, 12], [10, 19], [12, 20]].forEach(function (pr) {
      var sk = body.skeleton, A0 = sk.bones[pr[0]], B0 = sk.bones[pr[1]]; if (!A0 || !B0) return;
      var oa = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[pr[0]]).invert ? new THREE.Matrix4().copy(sk.boneInverses[pr[0]]).invert() : new THREE.Matrix4().getInverse(sk.boneInverses[pr[0]]));
      var ob = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[pr[1]]).invert ? new THREE.Matrix4().copy(sk.boneInverses[pr[1]]).invert() : new THREE.Matrix4().getInverse(sk.boneInverses[pr[1]]));
      // the flesh's own middle line (a thigh is not centred on its bone), and its radius round it
      var g2 = body.geometry.attributes.position.array, ab = ob.clone().sub(oa), l2 = ab.lengthSq() || 1e-6, pv = new THREE.Vector3();
      var pts = [], c1 = new THREE.Vector3(), c2 = new THREE.Vector3(), k1 = 0, k2 = 0;
      for (var i6 = 0; i6 < B.n; i6++) {
        var main = 0, mw = -1; for (var k6 = 0; k6 < 4; k6++) if (bsw[i6 * 4 + k6] > mw) { mw = bsw[i6 * 4 + k6]; main = bsi[i6 * 4 + k6]; }
        if (main !== pr[0]) continue;
        pv.set(g2[i6 * 3], g2[i6 * 3 + 1], g2[i6 * 3 + 2]);
        var t6 = pv.clone().sub(oa).dot(ab) / l2;
        if (t6 < 0.12 || t6 > 0.9) continue;
        pts.push(pv.clone());
        if (t6 < 0.4) { c1.add(pv); k1++; } else if (t6 > 0.6) { c2.add(pv); k2++; }
      }
      if (k1 > 5 && k2 > 5) {
        c1.divideScalar(k1); c2.divideScalar(k2);
        var dir = c2.clone().sub(c1), dl = dir.lengthSq() || 1e-6, ta = oa.clone().sub(c1).dot(dir) / dl, tb = ob.clone().sub(c1).dot(dir) / dl;
        oa = c1.clone().addScaledVector(dir, ta); ob = c1.clone().addScaledVector(dir, tb); ab = ob.clone().sub(oa); l2 = ab.lengthSq() || 1e-6;
      }
      var ds2 = pts.map(function (q) { var t7 = Math.max(0, Math.min(1, q.clone().sub(oa).dot(ab) / l2)); return q.distanceTo(oa.clone().addScaledVector(ab, t7)); });
      if (ds2.length > 10) caps.push({ bone: pr[0], a: oa, b: ob, r: quant(ds2, 0.92) });
    });
    return caps;
  }

  /* ---------- any garment as soft cloth (the Fashion Studio's "Cloth simulation") ----------
     A wardrobe piece built on her skin (a skinned shell or skirt) becomes the
     same Verlet cloth as the 3D clothes: each point follows the skin it was
     built on, and the hem hangs free with the piece's own fabric (pc.phys):
     elastic, stiffness, softness, weight, swing. */
  function physOf(pc) {
    var P = pc && pc.phys; if (!P) return undefined;
    return { sim: P.sim, stretch: P.elastic, stiffness: P.stiff, damping: P.soft, gravity: P.weight, swing: P.swing };
  }
  function simulate(rig, body, sk, pc) {
    var g0 = sk.geometry; if (!g0.index || !g0.attributes.skinIndex) return null;
    // only the vertices its triangles use (a shell is her whole surface, cut down)
    var ix0 = g0.index.array, map = new Int32Array(g0.attributes.position.count).fill(-1), cnt = 0, q0;
    for (q0 = 0; q0 < ix0.length; q0++) if (map[ix0[q0]] < 0) map[ix0[q0]] = cnt++;
    var g = new THREE.BufferGeometry();
    Object.keys(g0.attributes).forEach(function (k) {
      var at = g0.attributes[k], sz = at.itemSize, out = new at.array.constructor(cnt * sz);
      for (var v0 = 0; v0 < map.length; v0++) if (map[v0] >= 0) for (var c0 = 0; c0 < sz; c0++) out[map[v0] * sz + c0] = at.array[v0 * sz + c0];
      g.setAttribute(k, new THREE.BufferAttribute(out, sz, at.normalized));
    });
    var ix1 = new Uint32Array(ix0.length); for (q0 = 0; q0 < ix0.length; q0++) ix1[q0] = map[ix0[q0]];
    g.setIndex(new THREE.BufferAttribute(ix1, 1));
    var n = cnt, P = new Float32Array(g.attributes.position.array);
    var SI = g.attributes.skinIndex.array, SW = g.attributes.skinWeight.array;
    var W = weld(P, n, 2e4), E = edgesOf(g.index.array, W.wid);
    var hm = new THREE.Matrix4().copy(body.skeleton.boneInverses[0]); hm = hm.invert ? hm.invert() : new THREE.Matrix4().getInverse(body.skeleton.boneInverses[0]);
    var hipsY = new THREE.Vector3().setFromMatrixPosition(hm).y, y0 = 1e9, y1 = -1e9, i;
    for (i = 0; i < n; i++) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
    var top = /^(top|bikiniTop|sash)$/.test(pc.kind), K = (pc.phys && pc.phys.free !== undefined) ? pc.phys.free : 1, Free = new Float32Array(W.n);
    var hold = Math.min(y1 - 0.02, hipsY + 0.02);
    for (i = 0; i < n; i++) {
      var yv = P[i * 3 + 1], f;
      if (top) f = 0.35 * smoothstep(y0 + 0.3 * (y1 - y0), y0, yv);          // a top: its hem
      else f = yv > hold ? 0 : 0.08 + 0.92 * Math.pow(smoothstep(hold, y0, yv), 1.2);   // from the waistband down to the hem
      Free[W.wid[i]] = Math.max(Free[W.wid[i]], Math.min(1, f * K));
    }
    // anchors: the two nearest patches of skin under each point, and how far over them it sits
    var bg = body.geometry, Pb = bg.attributes.position.array, NB = bg.attributes.normal.array, nB = bg.attributes.position.count, cell = 0.03, grid = {};
    for (var b = 0; b < nB; b++) { var kb = Math.floor(Pb[b * 3] / cell) + "," + Math.floor(Pb[b * 3 + 1] / cell) + "," + Math.floor(Pb[b * 3 + 2] / cell); (grid[kb] || (grid[kb] = [])).push(b); }
    var KA = 2, anc = new Int32Array(W.n * KA).fill(-1), aoff = new Float32Array(W.n * KA), seen = new Uint8Array(W.n);
    for (i = 0; i < n; i++) {
      var w = W.wid[i]; if (seen[w]) continue; seen[w] = 1;
      var x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell), cand = [];
      for (var ox = -2; ox <= 2; ox++) for (var oy = -2; oy <= 2; oy++) for (var oz = -2; oz <= 2; oz++) {
        var L = grid[(cx + ox) + "," + (cy + oy) + "," + (cz + oz)]; if (!L) continue;
        for (var l = 0; l < L.length; l++) { var c = L[l], ex = x - Pb[c * 3], ey = y - Pb[c * 3 + 1], ez = z - Pb[c * 3 + 2], dd = ex * ex + ey * ey + ez * ez; if (dd < 0.0064) cand.push([dd, c]); }
      }
      cand.sort(function (u, v) { return u[0] - v[0]; });
      for (var m = 0, got = 0; m < cand.length && got < KA; m++) {
        var bi = cand[m][1], far = true;
        for (var gq = 0; gq < got; gq++) { var o = anc[w * KA + gq]; if (Math.hypot(Pb[o * 3] - Pb[bi * 3], Pb[o * 3 + 1] - Pb[bi * 3 + 1], Pb[o * 3 + 2] - Pb[bi * 3 + 2]) < 0.012) far = false; }
        if (!far) continue;
        var sd = (x - Pb[bi * 3]) * NB[bi * 3] + (y - Pb[bi * 3 + 1]) * NB[bi * 3 + 1] + (z - Pb[bi * 3 + 2]) * NB[bi * 3 + 2];
        if (sd <= 0.001) continue;
        anc[w * KA + got] = bi; aoff[w * KA + got] = Math.max(0.002, sd - 0.0015); got++;
      }
    }
    var fit = { bind: P, SI: SI, SW: SW, W: W, E: E, free: Free, caps: legCaps(body), hemY: y0, anc: anc, aoff: aoff, KA: KA };
    hookAnimator();
    var mesh = makeCloth(rig, body, { geo: g, mat: sk.material, keep: true }, fit);
    mesh.userData.phys = physOf(pc); mesh.userData.piece = sk.userData.piece; mesh.userData.item = sk.userData.item; mesh.userData.simulated = true;
    mesh.receiveShadow = sk.receiveShadow;
    if (sk.parent) sk.parent.remove(sk);
    var at = rig._cloth ? rig._cloth.indexOf(sk) : -1; if (at >= 0) rig._cloth[at] = mesh;
    return mesh;
  }

  /* ---------- the cloth at run time ---------- */
  /* A piece with no free points (lingerie, anything snug) moves only with her
     skin: drawn as a skinned mesh on her own skeleton, the graphics card does
     the work, and nothing runs per frame in script. */
  function skinnedCloth(rig, body, src, fit) {
    var n = fit.bind.length / 3, geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(fit.bind, 3));       // the same array: the studio's shaping edits it
    Object.keys(src.geo.attributes).forEach(function (k) { if (!/^(position|normal|skinIndex|skinWeight)$/.test(k)) geo.setAttribute(k, src.geo.attributes[k].clone()); });
    var SI = new Uint16Array(n * 4); for (var i = 0; i < n * 4; i++) SI[i] = fit.SI[i];
    geo.setAttribute("skinIndex", new THREE.BufferAttribute(SI, 4));
    geo.setAttribute("skinWeight", new THREE.BufferAttribute(new Float32Array(fit.SW), 4));
    geo.setIndex(src.geo.index.clone());
    smoothNormals(geo, fit);
    var mat = src.keep ? src.mat : src.mat.clone(); mat.side = THREE.DoubleSide; mat.skinning = true; mat.needsUpdate = true;
    if (!src.keep) { if (mat.map) mat.map.anisotropy = 4; mat.roughness = 0.62; mat.metalness = 0.05; }
    var mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.frustumCulled = false; mesh.castShadow = true;
    mesh.userData.isCloth = true; mesh.userData.glbCloth = true; mesh.userData.fit = fit; mesh.userData.gpu = true;
    mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion); mesh.scale.copy(body.scale);
    body.parent.add(mesh);
    mesh.bind(body.skeleton, body.bindMatrix);
    return mesh;
  }
  // normals smooth across the texture seams (welded points share one)
  function smoothNormals(geo, fit) {
    var P = geo.attributes.position.array, n = P.length / 3, idx = geo.index.array, wid = fit.W.wid, F = new Float32Array(fit.W.n * 3), N = new Float32Array(n * 3);
    for (var t = 0; t < idx.length; t += 3) {
      var a = idx[t], b = idx[t + 1], c = idx[t + 2];
      var ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      [a, b, c].forEach(function (v) { var w = wid[v] * 3; F[w] += nx; F[w + 1] += ny; F[w + 2] += nz; });
    }
    for (var i = 0; i < n; i++) { var w = wid[i] * 3, l = Math.hypot(F[w], F[w + 1], F[w + 2]) || 1; N[i * 3] = F[w] / l; N[i * 3 + 1] = F[w + 1] / l; N[i * 3 + 2] = F[w + 2] / l; }
    if (geo.attributes.normal) { geo.attributes.normal.array.set(N); geo.attributes.normal.needsUpdate = true; }
    else geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
  }
  function makeCloth(rig, body, src, fit) {
    var anyFree = false; for (var fi = 0; fi < fit.free.length && !anyFree; fi++) if (fit.free[fi] > 0) anyFree = true;
    if (!anyFree && body.isSkinnedMesh && fit.SI && fit.SW) return skinnedCloth(rig, body, src, fit);
    var n = fit.bind.length / 3, geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    Object.keys(src.geo.attributes).forEach(function (k) { if (!/^(position|normal|skinIndex|skinWeight)$/.test(k)) geo.setAttribute(k, src.geo.attributes[k].clone()); });
    geo.setIndex(src.geo.index.clone());
    var mat = src.keep ? src.mat : src.mat.clone(); mat.side = THREE.DoubleSide; mat.skinning = false;
    if (src.keep) mat.needsUpdate = true;
    else {
      if (mat.map) { mat.map.anisotropy = 4; }
      mat.roughness = 0.62; mat.metalness = 0.05;     // a little sequin sparkle, not plastic
    }
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.castShadow = true;
    mesh.userData.isCloth = true; mesh.userData.glbCloth = true; mesh.userData.fit = fit;
    var Wn = fit.W.n, X = new Float32Array(Wn * 3), Xp = new Float32Array(Wn * 3), Tg = new Float32Array(Wn * 3), rest = new Float32Array(fit.E.length / 2);
    var rep = new Int32Array(Wn).fill(-1);
    for (var i = 0; i < n; i++) if (rep[fit.W.wid[i]] < 0) rep[fit.W.wid[i]] = i;
    var S = { started: false, frame: -1, t: 0 };
    var Mw = [], mv = new THREE.Vector3(), acc = new THREE.Vector3(), tv = new THREE.Vector3(), inv = new THREE.Matrix4();
    var capW = fit.caps.map(function () { return { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 }; });
    var faceN = new Float32Array(Wn * 3), idx = geo.index.array;
    var step = function (renderer) {
      var fr = renderer.info.render.frame;
      if (fr === S.frame) return; S.frame = fr;     // once per render (the scene hook runs before the count moves on)
      // this piece's own fabric (the Fashion Studio's physics), else the shared settings
      var C = CLOTH, ph = mesh.userData.phys;
      if (ph) { C = S.C || (S.C = {}); for (var ck in CLOTH) C[ck] = CLOTH[ck]; for (var pk in ph) if (ph[pk] !== undefined) C[pk] = ph[pk]; if (ph.sim === false) C.off = true; }
      var now = performance.now(), dt = S.t ? Math.min(1 / 30, Math.max(1 / 120, (now - S.t) / 1000)) : 1 / 60; S.t = now;
      var sk = body.skeleton;
      for (var k = 0; k < sk.bones.length; k++) {
        if (!Mw[k]) Mw[k] = new THREE.Matrix4();
        Mw[k].multiplyMatrices(sk.bones[k].matrixWorld, sk.boneInverses[k]).multiply(body.bindMatrix);
      }
      var sc = new THREE.Vector3().setFromMatrixScale(Mw[0]).x || 1;
      fit.caps.forEach(function (c, ci) { capW[ci].a.copy(c.a).applyMatrix4(Mw[c.bone]); capW[ci].b.copy(c.b).applyMatrix4(Mw[c.bone]); capW[ci].r = c.r * sc; });
      // where the skin would carry each point
      for (var w = 0; w < Wn; w++) {
        var q = rep[w]; mv.set(fit.bind[q * 3], fit.bind[q * 3 + 1], fit.bind[q * 3 + 2]); acc.set(0, 0, 0);
        for (var kk = 0; kk < 4; kk++) { var ww = fit.SW[q * 4 + kk]; if (ww > 0) acc.addScaledVector(tv.copy(mv).applyMatrix4(Mw[fit.SI[q * 4 + kk]]), ww); }
        Tg[w * 3] = acc.x; Tg[w * 3 + 1] = acc.y; Tg[w * 3 + 2] = acc.z;
      }
      var jump = false;
      if (S.started) for (var w0 = 0; w0 < Wn && !jump; w0 += 7) { var jx = X[w0 * 3] - Tg[w0 * 3], jy = X[w0 * 3 + 1] - Tg[w0 * 3 + 1], jz = X[w0 * 3 + 2] - Tg[w0 * 3 + 2]; if (jx * jx + jy * jy + jz * jz > 0.25 * sc * sc) jump = true; }
      if (!S.rmin) {        // how close each point may come to each leg: its distance there now, at most the capsule
        S.rmin = new Float32Array(Wn * capW.length);
        for (var wr = 0; wr < Wn; wr++) for (var cr0 = 0; cr0 < capW.length; cr0++) {
          var C0 = capW[cr0], ax = C0.b.x - C0.a.x, ay = C0.b.y - C0.a.y, az = C0.b.z - C0.a.z, al = ax * ax + ay * ay + az * az || 1e-9;
          var tt = Math.max(0, Math.min(1, ((Tg[wr * 3] - C0.a.x) * ax + (Tg[wr * 3 + 1] - C0.a.y) * ay + (Tg[wr * 3 + 2] - C0.a.z) * az) / al));
          var qx0 = Tg[wr * 3] - C0.a.x - ax * tt, qy0 = Tg[wr * 3 + 1] - C0.a.y - ay * tt, qz0 = Tg[wr * 3 + 2] - C0.a.z - az * tt;
          S.rmin[wr * capW.length + cr0] = Math.min(C0.r + 0.006 * sc, 0.97 * Math.sqrt(qx0 * qx0 + qy0 * qy0 + qz0 * qz0)) / sc;
        }
      }
      if (!S.started || jump || C.off) { X.set(Tg); Xp.set(Tg); S.started = true; }
      // soft cloth: inertia with damping, a little extra gravity, a soft spring home
      var k60 = dt * 60, stiff = C.stiffness, damp = Math.pow(1 - C.damping, k60), gy = -9.81 * C.gravity * dt * dt;
      for (var w1 = 0; w1 < Wn && !C.off; w1++) {
        var f = fit.free[w1], o = w1 * 3;
        if (f <= 0) { X[o] = Tg[o]; X[o + 1] = Tg[o + 1]; X[o + 2] = Tg[o + 2]; Xp[o] = X[o]; Xp[o + 1] = X[o + 1]; Xp[o + 2] = X[o + 2]; continue; }
        var vx = (X[o] - Xp[o]) * damp, vy = (X[o + 1] - Xp[o + 1]) * damp, vz = (X[o + 2] - Xp[o + 2]) * damp;
        Xp[o] = X[o]; Xp[o + 1] = X[o + 1]; Xp[o + 2] = X[o + 2];
        X[o] += vx; X[o + 1] += vy + gy * f; X[o + 2] += vz;
        var kh = 1 - Math.pow(1 - (1 - f * (1 - stiff)), k60);
        X[o] += (Tg[o] - X[o]) * kh; X[o + 1] += (Tg[o + 1] - X[o + 1]) * kh; X[o + 2] += (Tg[o + 2] - X[o + 2]) * kh;
      }
      // stretch kept tight (a few passes), bending free
      for (var e = 0; e < rest.length; e++) {
        var a = fit.E[e * 2], b = fit.E[e * 2 + 1];
        var rx = Tg[a * 3] - Tg[b * 3], ry = Tg[a * 3 + 1] - Tg[b * 3 + 1], rz = Tg[a * 3 + 2] - Tg[b * 3 + 2];
        rest[e] = Math.sqrt(rx * rx + ry * ry + rz * rz);
      }
      for (var itr = 0; itr < (C.off ? 0 : C.iterations); itr++) {
        for (var e2 = 0; e2 < rest.length; e2++) {
          var a2 = fit.E[e2 * 2], b2 = fit.E[e2 * 2 + 1], fa = fit.free[a2], fb = fit.free[b2];
          if (fa + fb <= 0) continue;
          var dx = X[b2 * 3] - X[a2 * 3], dy = X[b2 * 3 + 1] - X[a2 * 3 + 1], dz = X[b2 * 3 + 2] - X[a2 * 3 + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
          var L = rest[e2], tgt = d > L * C.stretch ? L * C.stretch : d < L * C.squash ? L * C.squash : d;
          if (tgt === d) continue;
          var cr = (d - tgt) / d, sa = fa / (fa + fb), sb = fb / (fa + fb);
          X[a2 * 3] += dx * cr * sa; X[a2 * 3 + 1] += dy * cr * sa; X[a2 * 3 + 2] += dz * cr * sa;
          X[b2 * 3] -= dx * cr * sb; X[b2 * 3 + 1] -= dy * cr * sb; X[b2 * 3 + 2] -= dz * cr * sb;
        }
      }
      // never far from the body, and never inside her legs
      var sw = C.swing * sc;
      for (var w2 = 0; w2 < Wn && !C.off; w2++) {
        var f2 = fit.free[w2]; if (f2 <= 0) continue;
        var o2 = w2 * 3, ex = X[o2] - Tg[o2], ey = X[o2 + 1] - Tg[o2 + 1], ez = X[o2 + 2] - Tg[o2 + 2], el = Math.sqrt(ex * ex + ey * ey + ez * ez), lim = sw * f2;
        if (el > lim) { var s2 = lim / el; X[o2] = Tg[o2] + ex * s2; X[o2 + 1] = Tg[o2 + 1] + ey * s2; X[o2 + 2] = Tg[o2 + 2] + ez * s2; }
        for (var c = 0; c < capW.length; c++) {
          var C = capW[c], abx = C.b.x - C.a.x, aby = C.b.y - C.a.y, abz = C.b.z - C.a.z, l2 = abx * abx + aby * aby + abz * abz || 1e-9;
          var t = ((X[o2] - C.a.x) * abx + (X[o2 + 1] - C.a.y) * aby + (X[o2 + 2] - C.a.z) * abz) / l2; t = Math.max(0, Math.min(1, t));
          var px = X[o2] - (C.a.x + abx * t), py = X[o2 + 1] - (C.a.y + aby * t), pz = X[o2 + 2] - (C.a.z + abz * t), pd = Math.sqrt(px * px + py * py + pz * pz), rr = S.rmin[w2 * capW.length + c] * sc;
          if (pd < rr && pd > 1e-6) { var s3 = rr / pd; X[o2] = C.a.x + abx * t + px * s3; X[o2 + 1] = C.a.y + aby * t + py * s3; X[o2 + 2] = C.a.z + abz * t + pz * s3; }
        }
      }
      // never under her skin: each point stays over its patch (skinned here like her body)
      var bp = body.geometry.attributes.position.array, bnm = body.geometry.attributes.normal ? body.geometry.attributes.normal.array : null, bsI = body.geometry.attributes.skinIndex.array, bsW = body.geometry.attributes.skinWeight.array;
      var KA = fit.KA || 1;
      if (bnm && !C.noAnchor) for (var a5 = 0; a5 < Wn * KA; a5++) {
        var w5 = Math.floor(a5 / KA), ai = fit.anc[a5]; if (ai < 0) continue;
        var sx0 = 0, sy0 = 0, sz0 = 0, nx0 = 0, ny0 = 0, nz0 = 0, bx = bp[ai * 3], by = bp[ai * 3 + 1], bz = bp[ai * 3 + 2], nxb = bnm[ai * 3], nyb = bnm[ai * 3 + 1], nzb = bnm[ai * 3 + 2];
        for (var k7 = 0; k7 < 4; k7++) {
          var wb = bsW[ai * 4 + k7]; if (!wb) continue; var me = Mw[bsI[ai * 4 + k7]].elements;
          sx0 += wb * (me[0] * bx + me[4] * by + me[8] * bz + me[12]); sy0 += wb * (me[1] * bx + me[5] * by + me[9] * bz + me[13]); sz0 += wb * (me[2] * bx + me[6] * by + me[10] * bz + me[14]);
          nx0 += wb * (me[0] * nxb + me[4] * nyb + me[8] * nzb); ny0 += wb * (me[1] * nxb + me[5] * nyb + me[9] * nzb); nz0 += wb * (me[2] * nxb + me[6] * nyb + me[10] * nzb);
        }
        var nl = Math.sqrt(nx0 * nx0 + ny0 * ny0 + nz0 * nz0) || 1; nx0 /= nl; ny0 /= nl; nz0 /= nl;
        var o5 = w5 * 3, sd = (X[o5] - sx0) * nx0 + (X[o5 + 1] - sy0) * ny0 + (X[o5 + 2] - sz0) * nz0, mo = fit.aoff[a5] * sc;
        if (sd < mo) { var pu = mo - sd; X[o5] += nx0 * pu; X[o5 + 1] += ny0 * pu; X[o5 + 2] += nz0 * pu; if (fit.free[w5] > 0) { Xp[o5] += nx0 * pu; Xp[o5 + 1] += ny0 * pu; Xp[o5 + 2] += nz0 * pu; } }
      }
      // into the mesh's own space, with smooth normals across the texture seams
      var par = mesh.parent; inv.copy(par.matrixWorld); if (inv.invert) inv.invert(); else inv.getInverse(par.matrixWorld);
      var Pa = geo.attributes.position.array, Na = geo.attributes.normal.array, ie = inv.elements;
      for (var i2 = 0; i2 < n; i2++) {
        var w3 = fit.W.wid[i2] * 3, x = X[w3], y = X[w3 + 1], z = X[w3 + 2];
        Pa[i2 * 3] = ie[0] * x + ie[4] * y + ie[8] * z + ie[12];
        Pa[i2 * 3 + 1] = ie[1] * x + ie[5] * y + ie[9] * z + ie[13];
        Pa[i2 * 3 + 2] = ie[2] * x + ie[6] * y + ie[10] * z + ie[14];
      }
      faceN.fill(0);
      for (var t3 = 0; t3 < idx.length; t3 += 3) {
        var ia = idx[t3], ib = idx[t3 + 1], ic = idx[t3 + 2];
        var ux = Pa[ib * 3] - Pa[ia * 3], uy = Pa[ib * 3 + 1] - Pa[ia * 3 + 1], uz = Pa[ib * 3 + 2] - Pa[ia * 3 + 2];
        var qx = Pa[ic * 3] - Pa[ia * 3], qy = Pa[ic * 3 + 1] - Pa[ia * 3 + 1], qz = Pa[ic * 3 + 2] - Pa[ia * 3 + 2];
        var nx = uy * qz - uz * qy, ny = uz * qx - ux * qz, nz = ux * qy - uy * qx;
        [ia, ib, ic].forEach(function (vi) { var wv = fit.W.wid[vi] * 3; faceN[wv] += nx; faceN[wv + 1] += ny; faceN[wv + 2] += nz; });
      }
      for (var i3 = 0; i3 < n; i3++) {
        var w4 = fit.W.wid[i3] * 3, l = Math.sqrt(faceN[w4] * faceN[w4] + faceN[w4 + 1] * faceN[w4 + 1] + faceN[w4 + 2] * faceN[w4 + 2]) || 1;
        Na[i3 * 3] = faceN[w4] / l; Na[i3 * 3 + 1] = faceN[w4 + 1] / l; Na[i3 * 3 + 2] = faceN[w4 + 2] / l;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
    };
    // run before the renderer uploads geometry (an object's own onBeforeRender comes too late
    // for that, so the cloth would trail her body by a frame)
    mesh.userData.step = step;
    body.parent.add(mesh);
    steppers.push(mesh); hookScene(body);
    return mesh;
  }

  /* ---------- shoes ---------- */
  function fitShoes(rig, body, j, mp, src, hideArr, pc) {
    pc = pc || {};
    src = { geo: subdivide(src.geo), mat: src.mat };     // enough points to follow her foot
    var size = pc.size || 1, toeRoom = pc.toeRoom || 0, LENK = pc.lenK || 1, TOEBOX = !!pc.toeBox;   // closed pumps: the toe box reaches a little further, and is grown over her toes
    var gp = src.geo.attributes.position, n = gp.count, G = gp.array;
    var bb = new THREE.Box3().setFromBufferAttribute(gp), gy0 = bb.min.y, len = bb.max.z - bb.min.z;
    // the shoe's own heel: how high the heel seat stands above the ball of the foot
    var band = function (z0, z1, side) {
      var lo = 1e9;
      for (var i = 0; i < n; i++) {
        var x = G[i * 3]; if (x * side <= 0) continue;
        var z = (G[i * 3 + 2] - bb.min.z) / len; if (z < z0 || z > z1) continue;
        var y = G[i * 3 + 1]; if (y > gy0 + 0.02 * len && y < lo) lo = y;
      }
      return lo;
    };
    // the insole under the ball of the foot: the lowest upward-facing surface there above the outsole
    var NN = src.geo.attributes.normal, insole = function (z0, z1) {
      var lo = 1e9;
      for (var i = 0; i < n; i++) {
        var z = (G[i * 3 + 2] - bb.min.z) / len; if (z < z0 || z > z1 || (NN && NN.getY(i) < 0.5)) continue;
        var y = G[i * 3 + 1]; if (y > gy0 + 0.03 * len && y < lo) lo = y;
      }
      return lo;
    };
    var seatUnder = Math.min(band(0.08, 0.2, 1), band(0.08, 0.2, -1)), ballY = insole(0.6, 0.75);
    if (!(ballY < 1e8)) ballY = gy0 + 0.06 * len;
    // the heel seat: the insole over the heel where the shoe has one (open sandals, block heels),
    // else a little above the underside of the heel's top (closed pumps)
    var seatIns = insole(0.06, 0.18);
    var seatY = seatIns < 1e8 && seatIns > ballY + 0.04 * len ? seatIns : seatUnder < 1e8 ? seatUnder + 0.35 * (ballY - gy0) : ballY;
    // the sole's own back and length (strap ends or bows can hang out behind the heel)
    var zb = 1e9; for (var iz = 0; iz < n; iz++) if (G[iz * 3 + 1] <= seatY + 0.02 * len && G[iz * 3 + 2] < zb) zb = G[iz * 3 + 2];
    if (!(zb < 1e8)) zb = bb.min.z;
    var lenS = bb.max.z - zb;
    var heelA = Math.asin(Math.max(0, Math.min(0.75, (seatY - ballY) / (0.55 * len))));
    // the feet: their lateral axes in each bone's own frame, for the heel pose
    var rp = restPoseOf(rig), root = rootOf(rig);
    // keep her turn as the angles the game sets (rotation.y = yaw): copying the quaternion back
    // re-derives them as (π, π − yaw, π) once she faces more than 90° round, and the game, which
    // then sets only .y (and clears .x in fights), turned her upside down under the ground
    var keep = { p: root.position.clone(), r: root.rotation.clone() };
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
    rig._heel = null;
    LVS.Animator.update(rig, "idle", 0, rp, null);
    root.updateMatrixWorld(true);
    var ax = {}, wq = new THREE.Quaternion();
    [19, 20, 21, 22].forEach(function (k) {
      var b = rig.bones[k]; if (!b) return;
      b.getWorldQuaternion(wq);
      ax[k] = new THREE.Vector3(1, 0, 0).applyQuaternion(wq.clone().invert ? wq.clone().invert() : wq.clone().inverse()).toArray();
    });
    rig._heel = { a: heelA, lift: 0, ax: ax, toe: 1 };
    root.position.copy(keep.p); root.rotation.copy(keep.r);
    // the heel angle: from the shoe's insole first, then corrected (twice) so her heel comes down
    // onto the heel seat - her foot sits down inside the shoe, not perched above it
    for (var hp = 0; hp < 3; hp++) {
      rig._heel.lift = 0;
    // the feet in the heel pose, not yet lifted
    var B = posedBody(rig, body);
    var reg = mp.reg, Pb = B.P, bsi = body.geometry.attributes.skinIndex.array, bsw = body.geometry.attributes.skinWeight.array;
    var feet = { 1: [], "-1": [] };
    var ankY = (j.ankL[1] + j.ankR[1]) / 2;
    for (var i = 0; i < B.n; i++) {
      var main = 0, mw = -1; for (var k = 0; k < 4; k++) if (bsw[i * 4 + k] > mw) { mw = bsw[i * 4 + k]; main = bsi[i * 4 + k]; }
      if (main !== 19 && main !== 20 && main !== 21 && main !== 22 && !(reg[i] === 5)) continue;
      if (body.geometry.attributes.position.array[i * 3 + 1] > ankY + 0.03) continue;
      var sd = (main === 19 || main === 21) ? 1 : (main === 20 || main === 22) ? -1 : (body.geometry.attributes.position.array[i * 3] > 0 ? 1 : -1);
      feet[sd].push(i);
    }
    // lift: the ball of each foot onto the sole
    var footInfo = {};
    [1, -1].forEach(function (sd) {
      var L = feet[sd]; if (!L.length) return;
      // the foot's direction on the ground: heel to toe tip
      var minY = 1e9, cxs = 0, czs = 0;
      L.forEach(function (i) { cxs += Pb[i * 3]; czs += Pb[i * 3 + 2]; });
      cxs /= L.length; czs /= L.length;
      var fwd = new THREE.Vector2(0, 1), far = -1e9, back = 1e9;
      // principal direction in xz, pointing forward (+z)
      var sxx = 0, sxz = 0, szz = 0;
      L.forEach(function (i) { var dx = Pb[i * 3] - cxs, dz = Pb[i * 3 + 2] - czs; sxx += dx * dx; sxz += dx * dz; szz += dz * dz; });
      var th = 0.5 * Math.atan2(2 * sxz, sxx - szz); fwd.set(Math.cos(th), Math.sin(th)); if (fwd.y < 0) fwd.multiplyScalar(-1);
      L.forEach(function (i) { var s = (Pb[i * 3] - cxs) * fwd.x + (Pb[i * 3 + 2] - czs) * fwd.y; if (s > far) far = s; if (s < back) back = s; });
      // the back of her heel where it sits in the shoe: the back-most point of the low part of
      // the heel (in a steep heel the back of the ankle reaches further back than that)
      var yLow = 1e9; L.forEach(function (i) { var s = (Pb[i * 3] - cxs) * fwd.x + (Pb[i * 3 + 2] - czs) * fwd.y; if (s < back + 0.3 * (far - back) && Pb[i * 3 + 1] < yLow) yLow = Pb[i * 3 + 1]; });
      var heelBack = 1e9; L.forEach(function (i) { var s = (Pb[i * 3] - cxs) * fwd.x + (Pb[i * 3 + 2] - czs) * fwd.y; if (s < back + 0.3 * (far - back) && Pb[i * 3 + 1] < yLow + 0.045 && s < heelBack) heelBack = s; });
      if (!(heelBack < 1e8)) heelBack = back;
      var flen = far - back, ballMin = 1e9, wMin = 1e9, wMax = -1e9;
      L.forEach(function (i) {
        var s = (Pb[i * 3] - cxs) * fwd.x + (Pb[i * 3 + 2] - czs) * fwd.y, u = (s - back) / flen;
        if (u > 0.6 && u < 0.85 && Pb[i * 3 + 1] < ballMin) ballMin = Pb[i * 3 + 1];
        var lat = (Pb[i * 3] - cxs) * fwd.y - (Pb[i * 3 + 2] - czs) * fwd.x;     // across the foot, + towards her left
        if (lat < wMin) wMin = lat; if (lat > wMax) wMax = lat;
      });
      footInfo[sd] = { c: [cxs, czs], fwd: fwd, back: back, heelBack: heelBack, far: far, len: flen, ballY: ballMin, w: wMax - wMin, latMid: (wMax + wMin) / 2 };
    });
    var sides = Object.keys(footInfo);
    if (!sides.length) { rig._heel = null; return null; }
    // the shoe's scale: its length to the foot's (a pointed toe is longer)
    var flenAvg = sides.reduce(function (s, k) { return s + footInfo[k].len; }, 0) / sides.length;
    var ss = flenAvg * 1.13 / lenS * size;
    var ballTarget = (ballY - gy0) * ss;
    var ballNow = sides.reduce(function (s, k) { return Math.min(s, footInfo[k].ballY); }, 1e9);
    rig._heel.lift = ballTarget - ballNow;
      var seatW = (seatY - gy0) * ss, gapH = 0, cH = 0;
      sides.forEach(function (k) {
        var Fk = footInfo[k], lowH = 1e9;
        feet[k].forEach(function (i) { var sA = (Pb[i * 3] - Fk.c[0]) * Fk.fwd.x + (Pb[i * 3 + 2] - Fk.c[1]) * Fk.fwd.y; if (sA < Fk.back + 0.25 * Fk.len && Pb[i * 3 + 1] < lowH) lowH = Pb[i * 3 + 1]; });
        if (lowH < 1e8) { gapH += lowH + rig._heel.lift - seatW - 0.002; cH++; }
      });
      gapH = cH ? gapH / cH : 0;
      if (Math.abs(gapH) < 0.002 || hp === 2) break;
      rig._heel.a = Math.asin(Math.max(0, Math.min(0.92, Math.sin(rig._heel.a) - gapH / (0.62 * flenAvg))));
    }
    // shoe vertices placed on each foot (in the lifted pose), then skinned to it
    var Bl = posedBody(rig, body);
    var out = { P: [], SI: [], SW: [], UV: [], I: [] }, uv = src.geo.attributes.uv, idx = src.geo.index.array;
    var cxShoe = { 1: 0, "-1": 0 }, cntS = { 1: 0, "-1": 0 };
    for (var v = 0; v < n; v++) { var sd2 = G[v * 3] > 0 ? 1 : -1; cxShoe[sd2] += G[v * 3]; cntS[sd2]++; }
    cxShoe[1] /= cntS[1] || 1; cxShoe[-1] /= cntS[-1] || 1;
    var map = new Int32Array(n).fill(-1), inv = new THREE.Matrix4(), pv = new THREE.Vector3();
    var shoeW = {};
    [1, -1].forEach(function (sd) {
      var mn = 1e9, mx = -1e9;
      for (var v2 = 0; v2 < n; v2++) if ((G[v2 * 3] > 0 ? 1 : -1) === sd) { var x = G[v2 * 3] - cxShoe[sd]; if (x < mn) mn = x; if (x > mx) mx = x; }
      shoeW[sd] = mx - mn;
    });
    var placed = new Float32Array(n * 3), keepV = new Uint8Array(n);
    for (var v3 = 0; v3 < n; v3++) {
      var sdS = G[v3 * 3] > 0 ? 1 : -1, F = footInfo[sdS] || footInfo[-sdS];
      if (!F) continue; keepV[v3] = 1;
      var sw = Math.max(ss, (F.w + 0.01) * size / shoeW[sdS]);       // never narrower than her foot
      var gyv = G[v3 * 3 + 1], uv3 = (G[v3 * 3 + 2] - bb.min.z) / len;
      if (gyv > ballY && toeRoom) gyv = ballY + (gyv - ballY) * (1 + toeRoom * smoothstep(0.5, 0.72, uv3));
      var lx = (G[v3 * 3] - cxShoe[sdS]) * sw, lz = (G[v3 * 3 + 2] - zb) * ss * (1 + (LENK - 1) * smoothstep(0.4, 0.7, (G[v3 * 3 + 2] - zb) / lenS)), ly = (gyv - gy0) * ss;
      // heel back of the shoe 4 mm behind her heel
      var along = F.back - 0.006 + lz;     // the shoe's back just behind the back of her heel
      placed[v3 * 3] = F.c[0] + F.fwd.x * along + F.fwd.y * (lx + F.latMid);
      placed[v3 * 3 + 1] = ly;
      placed[v3 * 3 + 2] = F.c[1] + F.fwd.y * along - F.fwd.x * (lx + F.latMid);
    }
    // a slightly bigger mask of her foot, keeping the shoe's design: slice by slice from heel
    // to toe, wider where her foot is wider, and where the shoe closes over the foot (the toe
    // box) higher over her toes; open parts (the heel collar, the throat) keep their height
    // straps that climb the leg (lace-ups, ankle straps): the leg points of each side, and the
    // height where the foot ends and the leg begins
    var legY0 = {}, legPts = { 1: [], "-1": [] };
    [1, -1].forEach(function (sd) { var mx = -1e9; feet[sd].forEach(function (i) { if (Bl.P[i * 3 + 1] > mx) mx = Bl.P[i * 3 + 1]; }); legY0[sd] = mx - 0.03; });
    for (var il = 0; il < B.n; il++) {
      var mb = 0, mwl = -1; for (var kl = 0; kl < 4; kl++) if (bsw[il * 4 + kl] > mwl) { mwl = bsw[il * 4 + kl]; mb = bsi[il * 4 + kl]; }
      var sdl = mb === 10 ? 1 : mb === 12 ? -1 : 0; if (!sdl) continue;     // the shin (the instep is the foot's, below)
      var yl = Bl.P[il * 3 + 1]; if (yl > legY0[sdl] - 0.04 && yl < legY0[sdl] + 0.5) legPts[sdl].push(il);
    }
    var OFFS = 0.003, SL = 0.006;
    [1, -1].forEach(function (sd) {
      var Fi = footInfo[sd]; if (!Fi) return;
      var toF = function (x, z) { var dx = x - Fi.c[0], dz = z - Fi.c[1]; return [dx * Fi.fwd.x + dz * Fi.fwd.y, dx * Fi.fwd.y - dz * Fi.fwd.x]; };
      var s0 = Fi.back - 0.02, NSL = Math.ceil((Fi.len * 1.4 + 0.04) / SL), sl = function (sA) { return Math.max(0, Math.min(NSL - 1, Math.floor((sA - s0) / SL))); };
      var fMn = new Float32Array(NSL).fill(1e9), fMx = new Float32Array(NSL).fill(-1e9), fTop = new Float32Array(NSL).fill(-1e9), fBot = new Float32Array(NSL).fill(1e9);
      feet[sd].forEach(function (i) {
        var st = toF(Bl.P[i * 3], Bl.P[i * 3 + 2]), k = sl(st[0]), y = Bl.P[i * 3 + 1];
        fMn[k] = Math.min(fMn[k], st[1]); fMx[k] = Math.max(fMx[k], st[1]); fTop[k] = Math.max(fTop[k], y); fBot[k] = Math.min(fBot[k], y);
      });
      var vs = []; for (var v6 = 0; v6 < n; v6++) if (keepV[v6] && (G[v6 * 3] > 0 ? 1 : -1) === sd && placed[v6 * 3 + 1] < legY0[sd]) vs.push(v6);   // the foot part (straps up the leg: below)
      var sMn = new Float32Array(NSL).fill(1e9), sMx = new Float32Array(NSL).fill(-1e9), roof = new Float32Array(NSL).fill(-1e9);
      vs.forEach(function (v) {
        var st = toF(placed[v * 3], placed[v * 3 + 2]), k = sl(st[0]);
        sMn[k] = Math.min(sMn[k], st[1]); sMx[k] = Math.max(sMx[k], st[1]);
      });
      vs.forEach(function (v) {     // the top of the shoe over the middle of the foot
        var st = toF(placed[v * 3], placed[v * 3 + 2]), k = sl(st[0]), mid = (sMn[k] + sMx[k]) / 2, hw = (sMx[k] - sMn[k]) / 2;
        roof[k] = Math.max(roof[k], placed[v * 3 + 1]);
      });
      var kx = new Float32Array(NSL).fill(1), ky = new Float32Array(NSL).fill(1), base = new Float32Array(NSL), cen = new Float32Array(NSL);
      for (var k = 0; k < NSL; k++) {
        if (fMn[k] > 1e8 || sMn[k] > 1e8) continue;
        cen[k] = (fMn[k] + fMx[k]) / 2; base[k] = fBot[k];
        var fh = Math.max(Math.abs(fMx[k] - cen[k]), Math.abs(fMn[k] - cen[k])) + OFFS, sh = Math.min(sMx[k] - cen[k], cen[k] - sMn[k]);
        if (sh > 0.003) kx[k] = Math.min(1.6, Math.max(1, fh / sh));     // (a thin strap alone in a slice is never flung out)
        var sMid = s0 + (k + 0.5) * SL;
        if (false) ky[k] = 1 + (Math.min(6, Math.max(1, (fTop[k] + OFFS + 0.002 - fBot[k]) / (roof[k] - fBot[k]))) - 1) * smoothstep(Fi.back + 0.5 * Fi.len, Fi.back + 0.62 * Fi.len, sMid);   // only the toe box
      }
      // carry on past her toes (the pointed tip), and blend slice to slice
      var last = -1; for (var k1 = 0; k1 < NSL; k1++) if (fMn[k1] < 1e8) last = k1;
      for (var k2 = last + 1; k2 < NSL && last >= 0; k2++) { var f2 = Math.max(0, 1 - (k2 - last) / 6); kx[k2] = 1 + (kx[last] - 1) * f2; ky[k2] = 1 + (ky[last] - 1) * f2; cen[k2] = cen[last]; base[k2] = base[last]; }
      var first = -1; for (var k3 = 0; k3 < NSL; k3++) if (fMn[k3] < 1e8) { first = k3; break; }
      for (var k4 = first - 1; k4 >= 0 && first >= 0; k4--) { kx[k4] = kx[first]; ky[k4] = 1; cen[k4] = cen[first]; base[k4] = base[first]; }
      var smx = function (A) { var O = new Float32Array(NSL); for (var q = 0; q < NSL; q++) { var m = 0, c = 0; for (var o = -3; o <= 3; o++) { var r = q + o; if (r < 0 || r >= NSL) continue; m += A[r]; c++; } O[q] = Math.max(A[q], m / c); } return O; };
      kx = smx(kx); ky = smx(ky);
      // the toe box: a pointed pump's toe is a low arch and toes are boxy, so each slice of the
      // shoe is grown, angle by angle around the bottom middle of the slice, until its outline is
      // a few mm over her toes' outline. One smooth growth factor per (slice, angle), blended
      // between slices and angles: the shoe's shape and thickness scale together, no folds
      var NA = 24, S = new Float32Array(NSL * NA), T = new Float32Array(NSL * NA), GF = new Float32Array(NSL * NA).fill(1);
      var bin = function (dt, dy) { return ((Math.atan2(dy, dt) + 2 * Math.PI) % (2 * Math.PI)) / Math.PI * NA / 2; };   // 0..NA over 0..pi
      var fk = function (sA) { return Math.max(0, Math.min(NSL - 1.001, (sA - s0) / SL - 0.5)); };
      var Q = {};
      vs.forEach(function (v) {
        var st = toF(placed[v * 3], placed[v * 3 + 2]), k = sl(st[0]);
        var t2 = cen[k] + (st[1] - cen[k]) * kx[k], y2 = placed[v * 3 + 1];
        Q[v] = [st[0], t2, y2];
        var dt = t2 - cen[k], dy = y2 - base[k] + 0.004, b0 = bin(dt, dy);
        if (dy > 0.005 && b0 < NA) { var q = k * NA + Math.floor(b0), r = Math.hypot(dt, dy); if (r > S[q]) S[q] = r; }
      });
      feet[sd].forEach(function (i) {
        var st = toF(Bl.P[i * 3], Bl.P[i * 3 + 2]), k0 = sl(st[0]); if (fMn[k0] > 1e8) return;
        for (var o = -1; o <= 1; o++) {
          var k = k0 + o; if (k < 0 || k > last) continue;
          var dt = st[1] - cen[k], dy = Bl.P[i * 3 + 1] - base[k] + 0.004, b0 = bin(dt, dy); if (dy <= 0 || b0 >= NA) continue;
          var q = k * NA + Math.floor(b0), r = Math.hypot(dt, dy); if (r > T[q]) T[q] = r;
        }
      });
      for (var kg = 0; kg < NSL; kg++) {
        var row = []; for (var ag = 0; ag < NA; ag++) if (S[kg * NA + ag] > 0) row.push(ag);
        if (!row.length) continue;
        for (var ag2 = 0; ag2 < NA; ag2++) if (!(S[kg * NA + ag2] > 0)) {      // fill the gaps around the arch
          var lo = -1, hi = -1; row.forEach(function (x) { if (x < ag2) lo = x; else if (hi < 0) hi = x; });
          S[kg * NA + ag2] = lo < 0 ? S[kg * NA + hi] : hi < 0 ? S[kg * NA + lo] : S[kg * NA + lo] + (S[kg * NA + hi] - S[kg * NA + lo]) * (ag2 - lo) / (hi - lo);
        }
        var rp = smoothstep(Fi.back + 0.5 * Fi.len, Fi.back + 0.62 * Fi.len, s0 + (kg + 0.5) * SL);
        for (var ag3 = 0; ag3 < NA; ag3++) { var q = kg * NA + ag3; if (T[q] > 0 && S[q] > 0.002) GF[q] = 1 + (Math.min(4, Math.max(1, (T[q] + OFFS + 0.003) / S[q])) - 1) * rp * smoothstep(2, 5, Math.min(ag3, NA - 1 - ag3)); }   // the sides are kx's job
      }
      for (var kt = last + 1; kt < NSL && last >= 0; kt++) for (var at = 0; at < NA; at++) GF[kt * NA + at] = 1 + (GF[last * NA + at] - 1) * Math.max(0, 1 - (kt - last) / 5);
      var spread = function (fn) { var O = new Float32Array(GF.length); for (var k = 0; k < NSL; k++) for (var a = 0; a < NA; a++) { var m = fn ? 0 : -1e9, c = 0; for (var ok = -1; ok <= 1; ok++) for (var oa = -1; oa <= 1; oa++) { var kk = k + ok, aa = a + oa; if (kk < 0 || kk >= NSL || aa < 0 || aa >= NA) continue; var g = GF[kk * NA + aa]; if (fn) { m += g; c++; } else m = Math.max(m, g); } O[k * NA + a] = fn ? m / c : m; } GF = O; };
      spread(false); spread(true); spread(true); spread(true);
      var Gat = function (sA, dt, dy) {
        var kf = fk(sA), k0 = Math.floor(kf), wk = kf - k0, af = Math.max(0, Math.min(NA - 1.001, bin(dt, dy) - 0.5)), a0 = Math.floor(af), wa = af - a0;
        var g = function (k, a) { return GF[Math.min(NSL - 1, k) * NA + Math.min(NA - 1, a)]; };
        return (g(k0, a0) * (1 - wa) + g(k0, a0 + 1) * wa) * (1 - wk) + (g(k0 + 1, a0) * (1 - wa) + g(k0 + 1, a0 + 1) * wa) * wk;
      };
      vs.forEach(function (v) {
        var w = Q[v], k = sl(w[0]), t2 = w[1], y2 = w[2], ox = cen[k], oy = base[k] - 0.004;
        var dt = t2 - ox, dy = y2 - oy, up = smoothstep(0.002, 0.007, dy);
        if (up > 0 && TOEBOX) { var g = 1 + (Gat(w[0], dt, dy) - 1) * up; t2 = ox + dt * g; y2 = oy + dy * g; }
        placed[v * 3 + 1] = y2;
        placed[v * 3] = Fi.c[0] + Fi.fwd.x * w[0] + Fi.fwd.y * t2;
        placed[v * 3 + 2] = Fi.c[1] + Fi.fwd.y * w[0] - Fi.fwd.x * t2;
      });
    });
    // the heel cup: at each height its back wall is moved back to clear the back of her heel
    // (+3 mm), the same amount for its inside and outside, fading out towards the arch
    [1, -1].forEach(function (sd) {
      var Fi = footInfo[sd]; if (!Fi || CLOTH.noCup) return;
      var toS = function (x, z) { return (x - Fi.c[0]) * Fi.fwd.x + (z - Fi.c[1]) * Fi.fwd.y; };
      var y0h = 1e9, y1h = -1e9; feet[sd].forEach(function (i) { var y = Bl.P[i * 3 + 1]; if (y < y0h) y0h = y; if (y > y1h) y1h = y; });
      var DYH = 0.005, NH = Math.max(1, Math.ceil((y1h - y0h + 0.08) / DYH)), hb = function (y) { return Math.max(0, Math.min(NH - 1, Math.floor((y - y0h + 0.04) / DYH))); };
      var footS = new Float32Array(NH).fill(1e9), shoeS = new Float32Array(NH).fill(-1e9);
      feet[sd].forEach(function (i) { var sA = toS(Bl.P[i * 3], Bl.P[i * 3 + 2]); if (sA > Fi.back + 0.3 * Fi.len) return; var k = hb(Bl.P[i * 3 + 1]); if (sA < footS[k]) footS[k] = sA; });
      var rear = []; for (var v = 0; v < n; v++) if (keepV[v] && (G[v * 3] > 0 ? 1 : -1) === sd) { var sA = toS(placed[v * 3], placed[v * 3 + 2]); if (sA < Fi.back + 0.35 * Fi.len) rear.push([v, sA]); }
      rear.forEach(function (r) { if (r[1] > Fi.back + 0.12 * Fi.len) return; var k = hb(placed[r[0] * 3 + 1]); if (r[1] > shoeS[k]) shoeS[k] = r[1]; });   // the wall's inside
      var sh = new Float32Array(NH);
      for (var k = 0; k < NH; k++) if (footS[k] < 1e8 && shoeS[k] > -1e8) sh[k] = Math.min(0, footS[k] - 0.003 - shoeS[k]);
      for (var pass = 0; pass < 3; pass++) { var o = new Float32Array(sh); for (var k2 = 0; k2 < NH; k2++) { var m = sh[k2]; for (var d = -2; d <= 2; d++) { var kk = k2 + d; if (kk >= 0 && kk < NH) m = Math.min(m, sh[kk] * (1 - Math.abs(d) * 0.2)); } o[k2] = m; } sh = o; }
      rear.forEach(function (r) {
        var v = r[0], d = sh[hb(placed[v * 3 + 1])] * (1 - smoothstep(Fi.back + 0.12 * Fi.len, Fi.back + 0.35 * Fi.len, r[1]));
        if (d < 0) { placed[v * 3] += Fi.fwd.x * d; placed[v * 3 + 2] += Fi.fwd.y * d; }
      });
    });
    // the straps above the foot: wrapped round her leg, a few mm off it, row by row (the leg's
    // outline per angle around its middle at that height); each strap keeps its own thickness
    [1, -1].forEach(function (sd) {
      var LP = legPts[sd], y0 = legY0[sd] - 0.04, DY = 0.01, NR = 56, NA = 32, cx = new Float32Array(NR), cz = new Float32Array(NR), cn = new Float32Array(NR), RL = new Float32Array(NR * NA);
      if (!LP.length) return;
      var row = function (y) { return Math.max(0, Math.min(NR - 1, Math.floor((y - y0) / DY))); };
      LP.forEach(function (i) { var r = row(Bl.P[i * 3 + 1]); cx[r] += Bl.P[i * 3]; cz[r] += Bl.P[i * 3 + 2]; cn[r]++; });
      for (var r = 0; r < NR; r++) if (cn[r]) { cx[r] /= cn[r]; cz[r] /= cn[r]; }
      for (var r1 = 0; r1 < NR; r1++) if (!cn[r1]) { var nb = -1; for (var o = 1; o < NR && nb < 0; o++) { if (r1 - o >= 0 && cn[r1 - o]) nb = r1 - o; else if (r1 + o < NR && cn[r1 + o]) nb = r1 + o; } if (nb >= 0) { cx[r1] = cx[nb]; cz[r1] = cz[nb]; } }
      var ang = function (dx, dz) { return Math.floor(((Math.atan2(dz, dx) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * NA) % NA; };
      // the outline per row: the convex hull of her shin within 2 cm of that height, measured
      // along each angle from the row's middle (so it's whole and smooth, however sparse the mesh)
      var byRow = []; for (var rb = 0; rb < NR; rb++) byRow.push([]);
      LP.forEach(function (i) { byRow[row(Bl.P[i * 3 + 1])].push(i); });
      var crs = function (o, p, q) { return (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); };
      for (var rh = 0; rh < NR; rh++) {
        var pts = []; for (var o = -2; o <= 2; o++) { var rr = rh + o; if (rr >= 0 && rr < NR) byRow[rr].forEach(function (i) { pts.push([Bl.P[i * 3], Bl.P[i * 3 + 2]]); }); }
        if (pts.length < 6) continue;
        pts.sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; });
        var lo = [], hi = [];
        pts.forEach(function (p) { while (lo.length > 1 && crs(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
        for (var ih = pts.length - 1; ih >= 0; ih--) { var p = pts[ih]; while (hi.length > 1 && crs(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
        var H = lo.slice(0, -1).concat(hi.slice(0, -1)), mx = 0, mz = 0; H.forEach(function (p) { mx += p[0]; mz += p[1]; }); mx /= H.length; mz /= H.length;
        cx[rh] = mx; cz[rh] = mz; cn[rh] = 1;
        for (var ah = 0; ah < NA; ah++) {
          var th = (ah + 0.5) / NA * 2 * Math.PI, dx = Math.cos(th), dz = Math.sin(th), best = 0;
          for (var e = 0; e < H.length; e++) {
            var A = H[e], B2 = H[(e + 1) % H.length], ex = B2[0] - A[0], ez = B2[1] - A[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue;
            var tt = ((A[0] - mx) * ez - (A[1] - mz) * ex) / den, uu = ((A[0] - mx) * dz - (A[1] - mz) * dx) / den;
            if (tt > 0 && uu >= -1e-6 && uu <= 1 + 1e-6 && tt > best) best = tt;
          }
          RL[rh * NA + ah] = best;
        }
      }
      // rows without enough of her leg: copy the nearest row that has it
      for (var r3 = 0; r3 < NR; r3++) if (!(RL[r3 * NA] > 0)) { var nb3 = -1; for (var o3 = 1; o3 < NR && nb3 < 0; o3++) { if (r3 - o3 >= 0 && RL[(r3 - o3) * NA] > 0) nb3 = r3 - o3; else if (r3 + o3 < NR && RL[(r3 + o3) * NA] > 0) nb3 = r3 + o3; } if (nb3 >= 0) { cx[r3] = cx[nb3]; cz[r3] = cz[nb3]; for (var a3 = 0; a3 < NA; a3++) RL[r3 * NA + a3] = RL[nb3 * NA + a3]; } }
      var vsL = []; for (var v = 0; v < n; v++) if (keepV[v] && (G[v * 3] > 0 ? 1 : -1) === sd && placed[v * 3 + 1] > legY0[sd] - 0.02) vsL.push(v);
      // lace-ups climb to just below her knee: the straps above the ankle are drawn up to there
      var kn = sd === 1 ? j.knL : j.knR, kneeY = kn && Bl.M[sd === 1 ? 10 : 12] ? new THREE.Vector3(kn[0], kn[1], kn[2]).applyMatrix4(Bl.M[sd === 1 ? 10 : 12]).y : null;
      var topS = -1e9; vsL.forEach(function (v) { if (placed[v * 3 + 1] > topS) topS = placed[v * 3 + 1]; });
      var Ys = legY0[sd] + 0.01;
      if (kneeY !== null && topS > Ys + 0.05 && pc.climb !== false) {
        var kY = Math.max(1, Math.min(3, (kneeY - 0.06 - Ys) / (topS - Ys)));
        vsL.forEach(function (v) { var y = placed[v * 3 + 1]; if (y > Ys) placed[v * 3 + 1] = Ys + (y - Ys) * kY; });
      }
      // smooth lookups between rows and angles (no steps from one row to the next)
      var fr = function (y) { return Math.max(0, Math.min(NR - 1.001, (y - y0) / DY - 0.5)); };
      var cAt = function (y) { var f = fr(y), r = Math.floor(f), w = f - r; return [cx[r] + (cx[r + 1] - cx[r]) * w, cz[r] + (cz[r + 1] - cz[r]) * w]; };
      var fa = function (dx, dz) { return ((Math.atan2(dz, dx) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * NA - 0.5; };
      var at = function (A, y, dx, dz) { var f = fr(y), r = Math.floor(f), w = f - r, g = fa(dx, dz), a0 = Math.floor(g), wa = g - a0, A0 = (a0 + NA) % NA, A1 = (a0 + 1 + NA) % NA;
        return (A[r * NA + A0] * (1 - wa) + A[r * NA + A1] * wa) * (1 - w) + (A[(r + 1) * NA + A0] * (1 - wa) + A[(r + 1) * NA + A1] * wa) * w; };
      // how far the straps sit from the middle of her leg, per (row, angle): their inner side
      var SMIN = new Float32Array(NR * NA).fill(1e9);
      vsL.forEach(function (v) { var y = placed[v * 3 + 1], c = cAt(y), dx = placed[v * 3] - c[0], dz = placed[v * 3 + 2] - c[1], q = row(y) * NA + ang(dx, dz), d = Math.hypot(dx, dz); if (d < SMIN[q]) SMIN[q] = d; });
      // one scale per (row, angle) bringing the strap's inner side to her leg's outline + 3 mm,
      // filled in where no strap passes and smoothed, so each strap is scaled as a whole
      var K = new Float32Array(NR * NA), has = new Uint8Array(NR * NA);
      for (var q = 0; q < NR * NA; q++) if (SMIN[q] < 1e8 && RL[q] > 0 && SMIN[q] > 0.004) { K[q] = (RL[q] + 0.003) / SMIN[q]; has[q] = 1; }
      for (var it = 0; it < 40; it++) { var K2 = new Float32Array(K);
        for (var r = 0; r < NR; r++) for (var a = 0; a < NA; a++) { var q2 = r * NA + a; if (has[q2] && it < 1) continue;
          var m = 0, c = 0; for (var or = -1; or <= 1; or++) for (var oa = -1; oa <= 1; oa++) { var rr = r + or; if (rr < 0 || rr >= NR) continue; var qq = rr * NA + (a + oa + NA) % NA; if (K[qq] > 0) { m += K[qq]; c++; } }
          if (c) K2[q2] = has[q2] ? 0.5 * K[q2] + 0.5 * m / c : m / c; }
        K = K2; }
      vsL.forEach(function (v) {
        var y = placed[v * 3 + 1], c = cAt(y), dx = placed[v * 3] - c[0], dz = placed[v * 3 + 2] - c[1], d = Math.hypot(dx, dz) || 1e-6;
        var k = at(K, y, dx, dz), rl = at(RL, y, dx, dz); if (!(k > 0)) return;
        // tight on her leg: on her outline + 2.5 mm, the strap's own thickness kept (so where two
        // straps cross, the outer one stays outside)
        var si = SMIN[row(y) * NA + ang(dx, dz)], th = si < 1e8 ? Math.min(0.003, Math.max(0, d - si)) : 0;
        var nd = rl + 0.0025 + th, w = smoothstep(legY0[sd] - 0.02, legY0[sd] + 0.02, y);
        nd = d + (nd - d) * w;
        placed[v * 3] = c[0] + dx / d * nd; placed[v * 3 + 2] = c[1] + dz / d * nd;
      });
    });
    // each part moves with the foot under it (the front bends with her toes)
    var nbB = body.skeleton.bones.length, Mb = new THREE.Matrix4(), pv2 = new THREE.Vector3();
    var fcell = 0.02, fgrid = {};
    feet[1].concat(feet[-1], legPts[1], legPts[-1]).forEach(function (i) { var k = Math.floor(Bl.P[i * 3] / fcell) + "," + Math.floor(Bl.P[i * 3 + 1] / fcell) + "," + Math.floor(Bl.P[i * 3 + 2] / fcell); (fgrid[k] || (fgrid[k] = [])).push(i); });
    for (var v8 = 0; v8 < n; v8++) {
      if (!keepV[v8]) continue;
      var px = placed[v8 * 3], py = placed[v8 * 3 + 1], pz = placed[v8 * 3 + 2], cand = [];
      for (var R = 1; R <= 6 && cand.length < 4; R++) {
        cand.length = 0;
        for (var ox = -R; ox <= R; ox++) for (var oy = -R; oy <= R; oy++) for (var oz = -R; oz <= R; oz++) {
          var L = fgrid[(Math.floor(px / fcell) + ox) + "," + (Math.floor(py / fcell) + oy) + "," + (Math.floor(pz / fcell) + oz)];
          if (L) for (var l = 0; l < L.length; l++) { var c = L[l]; cand.push([Math.pow(px - Bl.P[c * 3], 2) + Math.pow(py - Bl.P[c * 3 + 1], 2) + Math.pow(pz - Bl.P[c * 3 + 2], 2), c]); }
        }
      }
      cand.sort(function (x1, x2) { return x1[0] - x2[0]; });
      var Wv = {}, tot = 0;
      cand.slice(0, 4).forEach(function (cd) { var wg = 1 / (cd[0] * cd[0] + 1e-12); tot += wg; for (var k = 0; k < 4; k++) { var bw = bsw[cd[1] * 4 + k]; if (bw > 0) Wv[bsi[cd[1] * 4 + k]] = (Wv[bsi[cd[1] * 4 + k]] || 0) + wg * bw; } });
      var row = Object.keys(Wv).map(function (k) { return [Wv[k] / (tot || 1), +k]; }).sort(function (x1, x2) { return x2[0] - x1[0]; }).slice(0, 4);
      if (!row.length) row = [[1, G[v8 * 3] > 0 ? 19 : 20]];
      var sum = row.reduce(function (s0, r0) { return s0 + r0[0]; }, 0);
      var e = Mb.elements; for (var z0 = 0; z0 < 16; z0++) e[z0] = 0;
      var si4 = [0, 0, 0, 0], sw4 = [0, 0, 0, 0];
      row.forEach(function (r0, k) { si4[k] = r0[1]; sw4[k] = r0[0] / sum; var me = Bl.M[r0[1]].elements; for (var z1 = 0; z1 < 16; z1++) e[z1] += me[z1] * sw4[k]; });
      if (Mb.invert) Mb.invert(); else Mb.getInverse(Mb.clone());
      pv2.set(px, py, pz).applyMatrix4(Mb);
      map[v8] = out.P.length / 3;
      out.P.push(pv2.x, pv2.y, pv2.z); out.SI.push(si4[0], si4[1], si4[2], si4[3]); out.SW.push(sw4[0], sw4[1], sw4[2], sw4[3]);
      if (uv) out.UV.push(uv.getX(v8), uv.getY(v8));
    }
    for (var t = 0; t < idx.length; t += 3) if (map[idx[t]] >= 0 && map[idx[t + 1]] >= 0 && map[idx[t + 2]] >= 0) out.I.push(map[idx[t]], map[idx[t + 1]], map[idx[t + 2]]);
    // her feet are never hidden: the shoe is laid clear of them instead
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(out.P, 3));
    if (out.UV.length) geo.setAttribute("uv", new THREE.Float32BufferAttribute(out.UV, 2));
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(out.SI, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(out.SW, 4));
    geo.setIndex(out.I); geo.computeVertexNormals();
    var mat = src.mat.clone(); mat.skinning = true; mat.side = THREE.DoubleSide; mat.roughness = 0.4; mat.metalness = 0.1;
    var mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.userData.isCloth = true; mesh.userData.glbCloth = true;
    body.parent.add(mesh); mesh.bind(body.skeleton, body.bindMatrix);
    return mesh;
  }

  /* Sequins: each little cell of the texture is its own tilted disc, so it
     catches the light on its own (glitter), on a base tinted to the outfit's
     colour (pc.tint multiplies the file's own colours). */
  function sequinize(mat, pc) {
    if (pc.tint !== undefined) mat.color = new THREE.Color(pc.tint);
    if (!pc.sequins) return;
    mat.roughness = 0.34; mat.metalness = 0.45;
    var N = pc.sequins > 1 ? pc.sequins : 260;
    mat.onBeforeCompile = function (sh) {
      sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_maps>", [
        "#include <normal_fragment_maps>",
        "#ifdef USE_UV",
        "{ vec2 sc = floor(vUv * " + N.toFixed(1) + ");",
        "  float h1 = fract(sin(dot(sc, vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(sin(dot(sc, vec2(39.3468, 11.135))) * 24634.6345);",
        "  normal = normalize(normal + 0.7 * vec3(h1 - 0.5, h2 - 0.5, 0.0)); }",
        "#endif"].join("\n"));
    };
    mat.customProgramCacheKey = function () { return "lvs-sequins-" + N; };
    mat.needsUpdate = true;
  }

  /* ---------- from the wardrobe ---------- */
  function add(rig, body, j, mp, pc, hideArr, done) {
    hookAnimator();
    var gen = rig._clothGen || 0;   // clear() bumps this when the outfit changes
    var url = /^(blob:|idb:|data:)/.test(pc.src) ? pc.src : (LVS.assetBase ? LVS.assetBase() : "") + pc.src;
    loadGlb(pc.src).then(function (src) {
      if (rig._clothGen !== gen || !body.parent) return;      // changed clothes meanwhile
      var mesh = null;
      try {
        if (pc.part === "shoes") mesh = fitShoes(rig, body, j, mp, src, hideArr, pc);
        else { var shared = { pc: pc }; mesh = (pc.fit === "bra" || pc.fit === "brief" ? [{ role: pc.fit, geo: subdivide(src.geo), mat: src.mat }] : splitGarment(src)).filter(function (pz) { return !pc.only || pz.role === pc.only || pz.role === "dress" || pz.role === pc.fit; }).map(function (pz) {
          var m = makeCloth(rig, body, pz, fitGarment(rig, body, j, mp, src, hideArr, pz, shared));
          m.name = "cloth-" + pz.role; m.userData.role = pz.role; return m;
        }); }
      } catch (e) { if (window.console) console.warn("3D clothes:", e); }
      if (mesh) {
        var ms = [].concat(mesh);
        ms.forEach(function (m) { sequinize(m.material, pc); (rig._cloth || (rig._cloth = [])).push(m); m.userData.piece = pc._pi; m.userData.item = pc._item; m.userData.phys = physOf(pc); });
        if (LVS.Wardrobe.shapePiece) LVS.Wardrobe.shapePiece(body, ms, pc, j);     // the Fashion Studio's width / length / tilt...
        ms.forEach(function (m) { if (m.userData.gpu) { m.geometry.attributes.position.needsUpdate = true; smoothNormals(m.geometry, m.userData.fit); } });
      }
      var ah = body.geometry.attributes.aHide; if (ah) ah.needsUpdate = true;
      if (done) done();
    }).catch(function (e) { if (window.console) console.warn("3D clothes: could not load " + url, e); });
  }
  function clear(rig) { if (rig) { if (rig._heel && rig.bones) [21, 22].forEach(function (k) { if (rig.bones[k]) rig.bones[k].scale.setScalar(1); }); rig._heel = null; rig._clothGen = (rig._clothGen || 0) + 1; } }

  return { add: add, simulate: simulate, physOf: physOf, clear: clear, applyHeel: applyHeel, CLOTH: CLOTH, _load: loadGlb };
})();
