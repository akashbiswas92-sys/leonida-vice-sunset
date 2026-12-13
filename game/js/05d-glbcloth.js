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
   - Then nothing of her may be outside it: any point of the garment inside
     her (bust, hips, bottom) is pushed out to just over her skin, and the
     push is smoothed so the fabric stays smooth.
   - Each point takes its bone weights from the skin under it; below the
     hips a skirt hangs from the hips as much as from the legs.
   - The skin it covers is hidden, so the body can never show through. Legs
     under a skirt stay (they walk out from under it); the skirt is pushed
     off them instead.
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
   - Each shoe is skinned to its foot; the bare foot inside is hidden.

   Use: an outfit piece { kind: "glb", src: "assets/clothes/x.glb", part:
   "garment" | "shoes" } in js/05b-wardrobe.js. */
LVS.GlbCloth = (function () {
  // cloth settings (see the notes above)
  var CLOTH = { stiffness: 0.12, damping: 0.3, gravity: 1.25, iterations: 2, stretch: 1.03, squash: 0.85, swing: 0.05 };
  var cache = {};

  function loadGlb(src) {
    if (cache[src]) return cache[src];
    cache[src] = LVS.ensureGLTFLoader().then(function () {
      return new Promise(function (res, rej) { new THREE.GLTFLoader().load(src, res, null, rej); });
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
    var keep = { p: root.position.clone(), q: root.quaternion.clone() };
    root.position.set(0, 0, 0); root.quaternion.set(0, 0, 0, 1);
    LVS.Animator.update(rig, "idle", 0, rp, null);
    root.updateMatrixWorld(true);
    var M = boneMats(body, root);
    var g = body.geometry, n = g.attributes.position.count;
    var P = skinAll(g.attributes.position.array, g.attributes.skinIndex.array, g.attributes.skinWeight.array, M, n);
    root.position.copy(keep.p); root.quaternion.copy(keep.q); root.updateMatrixWorld(true);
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

  /* ---------- fit a garment ---------- */
  function fitGarment(rig, body, j, mp, src, hideArr, piece, shared) {
    shared = shared || {};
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
    var mapY = function (v) {
      if (v <= gk[1]) return bk[1] + (v - gk[1]) * kSlope;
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
      isTop = new Uint8Array(n).fill(role === "top" ? 1 : 0);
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
    var HB = hullTable(Pb, B.n, trunk, hemY - 0.05, shY + 0.06, 0.005, 96);
    var pLo = 1e9, pHi = -1e9; for (var i0 = 0; i0 < n; i0++) { pLo = Math.min(pLo, G[i0 * 3 + 1]); pHi = Math.max(pHi, G[i0 * 3 + 1]); }
    var pH = pHi - pLo, anchors;
    if (role === "top") anchors = [pLo + 0.08 * pH, gBust];
    else if (role === "bottom") anchors = [gHip, pHi - 0.06 * pH];
    else anchors = [gHip, gWaist, gBust];
    var KN = anchors.map(function (g) {
      var s = statW(g), by = mapY(g), r = HB.row(by);
      return { g: g, sx: HB.W[r] / s.W, sz: HB.D[r] / s.D, gx: s.cx, gz: s.cz, bx: HB.cx[r], bz: HB.cz[r] };
    });
    KN.sort(function (a, b) { return a.g - b.g; });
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
    for (var v0 = 0; v0 < n; v0++) {
      var gy0 = G[v0 * 3 + 1], fr = frame(gy0);
      F[v0 * 3] = fr.bx + (G[v0 * 3] - fr.gx) * fr.sx;
      F[v0 * 3 + 1] = mapY(gy0) - (role === "top" ? 0.026 * smoothstep(pLo + 0.18 * pH, pLo, gy0) : 0);   // a top's hem laps over the skirt's band
      F[v0 * 3 + 2] = fr.bz + (G[v0 * 3 + 2] - fr.gz) * fr.sz;
    }
    // …then nothing of her outside it. Below the arms her outline is a convex hull (cloth
    // bridges hollows and hangs from the bust and the seat); over the shoulders, the skin's
    // own normal. Pushes spread to their neighbours so the garment keeps its folds.
    var topHemB = twoPiece ? mapY(gTopHem) : waistY, RD = HB.R.slice(), drape = 0.55 * HB.dy;
    for (var dr = HB.NR - 2; dr >= 0; dr--) {
      var yd = HB.y0 + (dr + 0.5) * HB.dy;
      var on = (yd < bust.y && yd > topHemB - 0.01) || yd < hipY;
      if (on) for (var da = 0; da < HB.A; da++) { var up = RD[(dr + 1) * HB.A + da] - drape; if (up > RD[dr * HB.A + da]) RD[dr * HB.A + da] = up; }
    }
    var rAt = function (yv, ang) {
      var r = HB.row(yv), fa = ((ang / (Math.PI * 2)) % 1 + 1) % 1 * HB.A, a0 = Math.floor(fa) % HB.A, a1 = (a0 + 1) % HB.A, t = fa - Math.floor(fa);
      return RD[r * HB.A + a0] * (1 - t) + RD[r * HB.A + a1] * t;
    };
    var yArm = bust.y + 0.3 * (shY - bust.y);
    var NB0 = bodyNormals(Pb, B.n, body.geometry.index ? body.geometry.index.array : null);
    var ncell = 0.025, ngrid = {};
    for (var nb0 = 0; nb0 < B.n; nb0++) {
      if (reg[nb0] !== 0 || Pb[nb0 * 3 + 1] < yArm - 0.08) continue;
      var nk = Math.floor(Pb[nb0 * 3] / ncell) + "," + Math.floor(Pb[nb0 * 3 + 1] / ncell) + "," + Math.floor(Pb[nb0 * 3 + 2] / ncell);
      (ngrid[nk] || (ngrid[nk] = [])).push(nb0);
    }
    var gapAt = function (yv) { return yv < hipY ? 0.008 : 0.005; };
    var rep = new Int32Array(W.n).fill(-1); for (var q0 = 0; q0 < n; q0++) if (rep[W.wid[q0]] < 0) rep[W.wid[q0]] = q0;
    var X = new Float32Array(W.n * 3); for (var w5 = 0; w5 < W.n; w5++) { var r5 = rep[w5]; X[w5 * 3] = F[r5 * 3]; X[w5 * 3 + 1] = F[r5 * 3 + 1]; X[w5 * 3 + 2] = F[r5 * 3 + 2]; }
    var need3 = function (w, o) {
      var px = X[w * 3], py = X[w * 3 + 1], pz = X[w * 3 + 2]; o[0] = o[1] = o[2] = 0;
      if (py < yArm) {
        var r = HB.row(py), dx = px - HB.cx[r], dz = pz - HB.cz[r], d = Math.sqrt(dx * dx + dz * dz) || 1e-6;
        var rb = rAt(py, Math.atan2(dz, dx)), nd = rb > 0 ? rb + gapAt(py) + (role === "top" ? 0.006 * smoothstep(topHemB + 0.05, topHemB, py) : 0) - d : 0;
        if (nd > 0) { o[0] = dx / d * nd; o[2] = dz / d * nd; }
      }
      var blend = smoothstep(yArm - 0.05, yArm + 0.02, py);
      if (blend > 0) {
        var cxk = Math.floor(px / ncell), cyk = Math.floor(py / ncell), czk = Math.floor(pz / ncell), bd = 0.04 * 0.04, bi = -1;
        for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) for (var oz = -1; oz <= 1; oz++) {
          var L = ngrid[(cxk + ox) + "," + (cyk + oy) + "," + (czk + oz)]; if (!L) continue;
          for (var li = 0; li < L.length; li++) { var c = L[li], ex = px - Pb[c * 3], ey = py - Pb[c * 3 + 1], ez = pz - Pb[c * 3 + 2], dd = ex * ex + ey * ey + ez * ez; if (dd < bd) { bd = dd; bi = c; } }
        }
        if (bi >= 0) {
          var s = (px - Pb[bi * 3]) * NB0[bi * 3] + (py - Pb[bi * 3 + 1]) * NB0[bi * 3 + 1] + (pz - Pb[bi * 3 + 2]) * NB0[bi * 3 + 2], g = 0.005;
          if (s < g) { var k = (g - s) * blend; o[0] = o[0] * (1 - blend) + NB0[bi * 3] * k; o[1] = NB0[bi * 3 + 1] * k; o[2] = o[2] * (1 - blend) + NB0[bi * 3 + 2] * k; }
        }
      }
    };
    var D0 = new Float32Array(W.n * 3), Dv = new Float32Array(W.n * 3), tmp3 = [0, 0, 0];
    for (var pit = 0; pit < (CLOTH.noPush ? 0 : 5); pit++) {
      for (var w6 = 0; w6 < W.n; w6++) { need3(w6, tmp3); D0[w6 * 3] = tmp3[0]; D0[w6 * 3 + 1] = tmp3[1]; D0[w6 * 3 + 2] = tmp3[2]; }
      Dv.set(D0);
      for (var sp = 0; sp < 2; sp++) {
        var Ac = new Float32Array(W.n * 3), Cn = new Float32Array(W.n);
        for (var e3 = 0; e3 < E.length; e3 += 2) { var a3 = E[e3], b3 = E[e3 + 1]; for (var c3 = 0; c3 < 3; c3++) { Ac[a3 * 3 + c3] += Dv[b3 * 3 + c3]; Ac[b3 * 3 + c3] += Dv[a3 * 3 + c3]; } Cn[a3]++; Cn[b3]++; }
        for (var w7 = 0; w7 < W.n; w7++) {
          if (!Cn[w7]) continue;
          var l0 = 0, l1 = 0;
          for (var c4 = 0; c4 < 3; c4++) { var sv = 0.5 * Dv[w7 * 3 + c4] + 0.5 * Ac[w7 * 3 + c4] / Cn[w7]; l0 += D0[w7 * 3 + c4] * D0[w7 * 3 + c4]; l1 += sv * sv; Ac[w7 * 3 + c4] = sv; }
          if (l1 >= l0) { Dv[w7 * 3] = Ac[w7 * 3]; Dv[w7 * 3 + 1] = Ac[w7 * 3 + 1]; Dv[w7 * 3 + 2] = Ac[w7 * 3 + 2]; }
          else { Dv[w7 * 3] = D0[w7 * 3]; Dv[w7 * 3 + 1] = D0[w7 * 3 + 1]; Dv[w7 * 3 + 2] = D0[w7 * 3 + 2]; }
        }
      }
      for (var w8 = 0; w8 < W.n * 3; w8++) X[w8] += Dv[w8];
    }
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
      var tot = 0;
      for (var c0 = 0; c0 < Math.min(8, ds.length); c0++) {
        var wgt = 1 / (ds[c0][0] + 1e-6), vi = ds[c0][1];
        for (var kk = 0; kk < 4; kk++) { var bw = bsw[vi * 4 + kk]; if (bw > 0) Wt[wq * nb + bsi[vi * 4 + kk]] += wgt * bw; }
        tot += wgt;
      }
      if (!tot) Wt[wq * nb] = 1;
      else for (var bn = 0; bn < nb; bn++) Wt[wq * nb + bn] /= tot;
      // a skirt below the hips hangs from them as much as from the legs
      if (py < crotchY) { var hk = 0.3; for (var bn2 = 0; bn2 < nb; bn2++) Wt[wq * nb + bn2] *= 1 - hk; Wt[wq * nb] += hk; }
    }
    for (var sm = 0; sm < 1; sm++) {
      var A2 = new Float32Array(W.n * nb), C2 = new Float32Array(W.n);
      for (var e1 = 0; e1 < E.length; e1 += 2) {
        var a2 = E[e1], b2 = E[e1 + 1];
        for (var bb = 0; bb < nb; bb++) { A2[a2 * nb + bb] += Wt[b2 * nb + bb]; A2[b2 * nb + bb] += Wt[a2 * nb + bb]; }
        C2[a2]++; C2[b2]++;
      }
      for (var w4 = 0; w4 < W.n; w4++) if (C2[w4]) for (var b3 = 0; b3 < nb; b3++) Wt[w4 * nb + b3] = 0.5 * Wt[w4 * nb + b3] + 0.5 * A2[w4 * nb + b3] / C2[w4];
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
      if (isTop[q4]) f = 0.35 * smoothstep(topHemY + 0.05 * tH, topHemY, yq);    // the top: only its hem
      else f = 0.08 + 0.92 * Math.pow(smoothstep(hipY, hemY, yq), 1.2);                             // a skirt: more and more free down to the hem
      if (yq > hipY + 0.02 * tH && !isTop[q4]) f = 0;
      Free[W.wid[q4]] = Math.max(Free[W.wid[q4]], f);
    }

    // hide the skin it covers (legs only well above the hem: they walk out from under a skirt)
    if (hideArr) {
      var dyH = 0.012, AH = 48, y0H = hemY - 0.02, NRH = Math.ceil((shY + 0.05 - y0H) / dyH);
      var cov = new Float32Array(NRH * AH);     // the garment's radius in each cell, 0 = not covered
      if (!shared.cov || shared.cov.length !== cov.length) shared.cov = new Float32Array(cov.length);
      var putCov = function (px, py, pz) {
        var rH = Math.floor((py - y0H) / dyH); if (rH < 0 || rH >= NRH) return;
        var tr = TL.row(py), hx = px - TL.cx[tr], hz = pz - TL.cz[tr], hd = Math.sqrt(hx * hx + hz * hz);
        var aH = Math.floor(((Math.atan2(hz, hx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * AH) % AH;
        if (hd > cov[rH * AH + aH]) cov[rH * AH + aH] = hd;
      };
      var tix = src.geo.index.array;                 // sample all over each triangle, not just its corners
      for (var t5 = 0; t5 < tix.length; t5 += 3) {
        var ia5 = tix[t5] * 3, ib5 = tix[t5 + 1] * 3, ic5 = tix[t5 + 2] * 3;
        var e1 = Math.hypot(F[ia5] - F[ib5], F[ia5 + 1] - F[ib5 + 1], F[ia5 + 2] - F[ib5 + 2]), e2 = Math.hypot(F[ia5] - F[ic5], F[ia5 + 1] - F[ic5 + 1], F[ia5 + 2] - F[ic5 + 2]), e3 = Math.hypot(F[ib5] - F[ic5], F[ib5 + 1] - F[ic5 + 1], F[ib5 + 2] - F[ic5 + 2]);
        var ks = Math.min(24, Math.max(1, Math.ceil(Math.max(e1, e2, e3) / 0.005)));
        for (var u5 = 0; u5 <= ks; u5++) for (var v5 = 0; v5 <= ks - u5; v5++) {
          var bu = u5 / ks, bv = v5 / ks, bw = 1 - bu - bv;
          putCov(F[ia5] * bw + F[ib5] * bu + F[ic5] * bv, F[ia5 + 1] * bw + F[ib5 + 1] * bu + F[ic5 + 1] * bv, F[ia5 + 2] * bw + F[ib5 + 2] * bu + F[ic5 + 2] * bv);
        }
      }
      // fill small holes between the garment's points, then keep a margin from its edges
      for (var pass = 0; pass < 2; pass++) for (var r5 = 0; r5 < NRH; r5++) for (var a5 = 0; a5 < AH; a5++) {
        var i5 = r5 * AH + a5; if (cov[i5]) continue;
        var l5 = cov[r5 * AH + (a5 + AH - 1) % AH], r6 = cov[r5 * AH + (a5 + 1) % AH], u5 = r5 + 1 < NRH ? cov[i5 + AH] : 0, d5 = r5 > 0 ? cov[i5 - AH] : 0;
        if ((l5 && r6) || (u5 && d5)) cov[i5] = Math.max(l5, r6, u5, d5);
      }
      for (var c6 = 0; c6 < cov.length; c6++) { if (cov[c6] > shared.cov[c6]) shared.cov[c6] = cov[c6]; }
      cov = shared.cov;                         // pieces together: what one lays over another's edge counts
      var inside = function (r, a) { return r >= 0 && r < NRH && cov[r * AH + ((a + AH) % AH)] > 0; };
      var legTop = hemY + 0.09 * (tH / 0.46);
      for (var h0 = 0; h0 < B.n; h0++) {
        var rg = reg[h0]; if (rg !== 0 && rg !== 2) continue;
        var hy0 = Pb[h0 * 3 + 1]; if (rg === 2 && hy0 < legTop) continue;
        var r7 = Math.floor((hy0 - y0H) / dyH); if (r7 < 1 || r7 >= NRH - 1) continue;
        var tr2 = TL.row(hy0), qx = Pb[h0 * 3] - TL.cx[tr2], qz = Pb[h0 * 3 + 2] - TL.cz[tr2];
        var a7 = Math.floor(((Math.atan2(qz, qx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * AH) % AH, ok = true;
        for (var oy2 = -1; oy2 <= 1 && ok; oy2++) for (var oa = -1; oa <= 1 && ok; oa++) if (!inside(r7 + oy2, a7 + oa)) ok = false;
        if (ok && Math.sqrt(qx * qx + qz * qz) < cov[r7 * AH + a7] + 0.01) hideArr[h0] = 1;
      }
    }

    // capsules round the legs to keep the skirt off them
    var caps = [];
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
    // each point's patch of skin and how far over it the cloth sits: while she moves the cloth
    // may come closer, never through
    var anc = new Int32Array(W.n).fill(-1), aoff = new Float32Array(W.n), an = body.geometry.attributes.normal;
    var NB1 = bodyNormals(Pb, B.n, body.geometry.index ? body.geometry.index.array : null);
    for (var q6 = 0; q6 < n; q6++) {
      var w10 = W.wid[q6]; if (anc[w10] !== -1) continue; anc[w10] = -2;
      var x6 = F[q6 * 3], y6 = F[q6 * 3 + 1], z6 = F[q6 * 3 + 2], ck = [Math.floor(x6 / cell), Math.floor(y6 / cell), Math.floor(z6 / cell)], bd6 = 0.035 * 0.035, bi6 = -1;
      for (var ox6 = -1; ox6 <= 1; ox6++) for (var oy6 = -1; oy6 <= 1; oy6++) for (var oz6 = -1; oz6 <= 1; oz6++) {
        var L6 = grid[(ck[0] + ox6) + "," + (ck[1] + oy6) + "," + (ck[2] + oz6)]; if (!L6) continue;
        for (var l6 = 0; l6 < L6.length; l6++) { var c6b = L6[l6], ex6 = x6 - Pb[c6b * 3], ey6 = y6 - Pb[c6b * 3 + 1], ez6 = z6 - Pb[c6b * 3 + 2], d6 = ex6 * ex6 + ey6 * ey6 + ez6 * ez6; if (d6 < bd6) { bd6 = d6; bi6 = c6b; } }
      }
      if (bi6 < 0) continue;
      var s6 = (x6 - Pb[bi6 * 3]) * NB1[bi6 * 3] + (y6 - Pb[bi6 * 3 + 1]) * NB1[bi6 * 3 + 1] + (z6 - Pb[bi6 * 3 + 2]) * NB1[bi6 * 3 + 2];
      if (s6 <= 0) continue;
      anc[w10] = bi6; aoff[w10] = Math.max(0.003, Math.min(0.8 * s6, s6 - 0.002));
    }
    return { bind: Bind, SI: SI, SW: SW, W: W, E: E, free: Free, caps: caps, hemY: hemY, anc: anc, aoff: aoff };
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
    if (split < 0 || best < -0.06 * (hi - lo)) return [{ role: "dress", geo: geo, mat: src.mat }];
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
      return { role: role, geo: g, mat: src.mat };
    });
  }

  /* ---------- the cloth at run time ---------- */
  function makeCloth(rig, body, src, fit) {
    var n = fit.bind.length / 3, geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    if (src.geo.attributes.uv) geo.setAttribute("uv", src.geo.attributes.uv.clone());
    geo.setIndex(src.geo.index.clone());
    var mat = src.mat.clone(); mat.side = THREE.DoubleSide; mat.skinning = false;
    if (mat.map) { mat.map.anisotropy = 4; }
    mat.roughness = 0.62; mat.metalness = 0.05;     // a little sequin sparkle, not plastic
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.castShadow = true;
    mesh.userData.isCloth = true; mesh.userData.glbCloth = true;
    var Wn = fit.W.n, X = new Float32Array(Wn * 3), Xp = new Float32Array(Wn * 3), Tg = new Float32Array(Wn * 3), rest = new Float32Array(fit.E.length / 2);
    var rep = new Int32Array(Wn).fill(-1);
    for (var i = 0; i < n; i++) if (rep[fit.W.wid[i]] < 0) rep[fit.W.wid[i]] = i;
    var S = { started: false, frame: -1, t: 0 };
    var Mw = [], mv = new THREE.Vector3(), acc = new THREE.Vector3(), tv = new THREE.Vector3(), inv = new THREE.Matrix4();
    var capW = fit.caps.map(function () { return { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 }; });
    var faceN = new Float32Array(Wn * 3), idx = geo.index.array;
    mesh.onBeforeRender = function (renderer) {
      var fr = renderer.info.render.frame;
      if (fr === S.frame) return; S.frame = fr;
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
      if (!S.started || jump || CLOTH.off) { X.set(Tg); Xp.set(Tg); S.started = true; }
      // soft cloth: inertia with damping, a little extra gravity, a soft spring home
      var k60 = dt * 60, stiff = CLOTH.stiffness, damp = Math.pow(1 - CLOTH.damping, k60), gy = -9.81 * CLOTH.gravity * dt * dt;
      for (var w1 = 0; w1 < Wn && !CLOTH.off; w1++) {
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
      for (var itr = 0; itr < (CLOTH.off ? 0 : CLOTH.iterations); itr++) {
        for (var e2 = 0; e2 < rest.length; e2++) {
          var a2 = fit.E[e2 * 2], b2 = fit.E[e2 * 2 + 1], fa = fit.free[a2], fb = fit.free[b2];
          if (fa + fb <= 0) continue;
          var dx = X[b2 * 3] - X[a2 * 3], dy = X[b2 * 3 + 1] - X[a2 * 3 + 1], dz = X[b2 * 3 + 2] - X[a2 * 3 + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
          var L = rest[e2], tgt = d > L * CLOTH.stretch ? L * CLOTH.stretch : d < L * CLOTH.squash ? L * CLOTH.squash : d;
          if (tgt === d) continue;
          var cr = (d - tgt) / d, sa = fa / (fa + fb), sb = fb / (fa + fb);
          X[a2 * 3] += dx * cr * sa; X[a2 * 3 + 1] += dy * cr * sa; X[a2 * 3 + 2] += dz * cr * sa;
          X[b2 * 3] -= dx * cr * sb; X[b2 * 3 + 1] -= dy * cr * sb; X[b2 * 3 + 2] -= dz * cr * sb;
        }
      }
      // never far from the body, and never inside her legs
      var sw = CLOTH.swing * sc;
      for (var w2 = 0; w2 < Wn && !CLOTH.off; w2++) {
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
      if (bnm) for (var w5 = 0; w5 < Wn; w5++) {
        var ai = fit.anc[w5]; if (ai < 0) continue;
        var sx0 = 0, sy0 = 0, sz0 = 0, nx0 = 0, ny0 = 0, nz0 = 0, bx = bp[ai * 3], by = bp[ai * 3 + 1], bz = bp[ai * 3 + 2], nxb = bnm[ai * 3], nyb = bnm[ai * 3 + 1], nzb = bnm[ai * 3 + 2];
        for (var k7 = 0; k7 < 4; k7++) {
          var wb = bsW[ai * 4 + k7]; if (!wb) continue; var me = Mw[bsI[ai * 4 + k7]].elements;
          sx0 += wb * (me[0] * bx + me[4] * by + me[8] * bz + me[12]); sy0 += wb * (me[1] * bx + me[5] * by + me[9] * bz + me[13]); sz0 += wb * (me[2] * bx + me[6] * by + me[10] * bz + me[14]);
          nx0 += wb * (me[0] * nxb + me[4] * nyb + me[8] * nzb); ny0 += wb * (me[1] * nxb + me[5] * nyb + me[9] * nzb); nz0 += wb * (me[2] * nxb + me[6] * nyb + me[10] * nzb);
        }
        var nl = Math.sqrt(nx0 * nx0 + ny0 * ny0 + nz0 * nz0) || 1; nx0 /= nl; ny0 /= nl; nz0 /= nl;
        var o5 = w5 * 3, sd = (X[o5] - sx0) * nx0 + (X[o5 + 1] - sy0) * ny0 + (X[o5 + 2] - sz0) * nz0, mo = fit.aoff[w5] * sc;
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
    body.parent.add(mesh);
    return mesh;
  }

  /* ---------- shoes ---------- */
  function fitShoes(rig, body, j, mp, src, hideArr, pc) {
    pc = pc || {};
    var size = pc.size || 1.04, toeRoom = pc.toeRoom === undefined ? 1.1 : pc.toeRoom;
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
    var seatY = seatUnder < 1e8 ? seatUnder + 0.35 * (ballY - gy0) : ballY;
    var heelA = Math.asin(Math.max(0, Math.min(0.75, (seatY - ballY) / (0.55 * len))));
    // the feet: their lateral axes in each bone's own frame, for the heel pose
    var rp = restPoseOf(rig), root = rootOf(rig);
    var keep = { p: root.position.clone(), q: root.quaternion.clone() };
    root.position.set(0, 0, 0); root.quaternion.set(0, 0, 0, 1);
    rig._heel = null;
    LVS.Animator.update(rig, "idle", 0, rp, null);
    root.updateMatrixWorld(true);
    var ax = {}, wq = new THREE.Quaternion();
    [19, 20, 21, 22].forEach(function (k) {
      var b = rig.bones[k]; if (!b) return;
      b.getWorldQuaternion(wq);
      ax[k] = new THREE.Vector3(1, 0, 0).applyQuaternion(wq.clone().invert ? wq.clone().invert() : wq.clone().inverse()).toArray();
    });
    rig._heel = { a: heelA, lift: 0, ax: ax, toe: 1, toeS: 0.6 };
    root.position.copy(keep.p); root.quaternion.copy(keep.q);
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
      var flen = far - back, ballMin = 1e9, wMin = 1e9, wMax = -1e9;
      L.forEach(function (i) {
        var s = (Pb[i * 3] - cxs) * fwd.x + (Pb[i * 3 + 2] - czs) * fwd.y, u = (s - back) / flen;
        if (u > 0.6 && u < 0.85 && Pb[i * 3 + 1] < ballMin) ballMin = Pb[i * 3 + 1];
        var lat = (Pb[i * 3] - cxs) * fwd.y - (Pb[i * 3 + 2] - czs) * fwd.x;     // across the foot, + towards her left
        if (lat < wMin) wMin = lat; if (lat > wMax) wMax = lat;
      });
      footInfo[sd] = { c: [cxs, czs], fwd: fwd, back: back, far: far, len: flen, ballY: ballMin, w: wMax - wMin, latMid: (wMax + wMin) / 2 };
    });
    var sides = Object.keys(footInfo);
    if (!sides.length) { rig._heel = null; return null; }
    // the shoe's scale: its length to the foot's (a pointed toe is longer)
    var flenAvg = sides.reduce(function (s, k) { return s + footInfo[k].len; }, 0) / sides.length;
    var ss = flenAvg * 1.13 / len * size;
    var ballTarget = (ballY - gy0) * ss;
    var ballNow = sides.reduce(function (s, k) { return Math.min(s, footInfo[k].ballY); }, 1e9);
    rig._heel.lift = ballTarget - ballNow;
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
    var placed = new Float32Array(n * 3);
    for (var v3 = 0; v3 < n; v3++) {
      var sdS = G[v3 * 3] > 0 ? 1 : -1, F = footInfo[sdS] || footInfo[-sdS], fb = sdS > 0 ? 19 : 20;
      if (!F) continue;
      var sw = Math.max(ss, (F.w + 0.014) * size / shoeW[sdS]);       // never narrower than her foot
      var gyv = G[v3 * 3 + 1], uv3 = (G[v3 * 3 + 2] - bb.min.z) / len;
      if (gyv > ballY) gyv = ballY + (gyv - ballY) * (1 + toeRoom * smoothstep(0.5, 0.72, uv3));   // more room over the toes
      var lx = (G[v3 * 3] - cxShoe[sdS]) * sw, lz = (G[v3 * 3 + 2] - bb.min.z) * ss, ly = (gyv - gy0) * ss;
      // heel back of the shoe 4 mm behind her heel
      var along = F.back - 0.004 + lz, wx = F.c[0] + F.fwd.x * along + F.fwd.y * (lx + F.latMid), wz = F.c[1] + F.fwd.y * along - F.fwd.x * (lx + F.latMid);
      placed[v3 * 3] = wx; placed[v3 * 3 + 1] = ly; placed[v3 * 3 + 2] = wz;
      inv.copy(Bl.M[fb]); if (inv.invert) inv.invert(); else inv.getInverse(Bl.M[fb]);
      pv.set(wx, ly, wz).applyMatrix4(inv);
      map[v3] = out.P.length / 3;
      out.P.push(pv.x, pv.y, pv.z); out.SI.push(fb, 0, 0, 0); out.SW.push(1, 0, 0, 0);
      if (uv) out.UV.push(uv.getX(v3), uv.getY(v3));
    }
    for (var t = 0; t < idx.length; t += 3) if (map[idx[t]] >= 0 && map[idx[t + 1]] >= 0 && map[idx[t + 2]] >= 0) out.I.push(map[idx[t]], map[idx[t + 1]], map[idx[t + 2]]);
    // hide the bare foot inside: under the shoe's top in each column of its footprint (sampled
    // over its triangles), and in its front, where the vamp closes over the toes, all of the foot
    if (hideArr) {
      var cell = 0.006, top = {}, bot = {}, fr = {};
      var put = function (x, y, z, u) {
        var key = Math.floor(x / cell) + "," + Math.floor(z / cell);
        if (top[key] === undefined) { top[key] = y; bot[key] = y; fr[key] = u; }
        else { if (y > top[key]) top[key] = y; if (y < bot[key]) bot[key] = y; fr[key] = Math.max(fr[key], u); }
      };
      for (var t4 = 0; t4 < idx.length; t4 += 3) {
        var A4 = idx[t4], B4 = idx[t4 + 1], C4 = idx[t4 + 2]; if (map[A4] < 0 || map[B4] < 0 || map[C4] < 0) continue;
        var pa = [placed[A4 * 3], placed[A4 * 3 + 1], placed[A4 * 3 + 2]], pb = [placed[B4 * 3], placed[B4 * 3 + 1], placed[B4 * 3 + 2]], pc3 = [placed[C4 * 3], placed[C4 * 3 + 1], placed[C4 * 3 + 2]];
        var ua = (G[A4 * 3 + 2] - bb.min.z) / len, ub = (G[B4 * 3 + 2] - bb.min.z) / len, uc = (G[C4 * 3 + 2] - bb.min.z) / len;
        var mxE = Math.max(Math.hypot(pa[0] - pb[0], pa[2] - pb[2]), Math.hypot(pa[0] - pc3[0], pa[2] - pc3[2]), Math.hypot(pb[0] - pc3[0], pb[2] - pc3[2]));
        var kk = Math.min(30, Math.max(1, Math.ceil(mxE / (cell * 0.5))));
        for (var i4 = 0; i4 <= kk; i4++) for (var j4 = 0; j4 <= kk - i4; j4++) {
          var bu = i4 / kk, bv = j4 / kk, bw = 1 - bu - bv;
          put(pa[0] * bw + pb[0] * bu + pc3[0] * bv, pa[1] * bw + pb[1] * bu + pc3[1] * bv, pa[2] * bw + pb[2] * bu + pc3[2] * bv, ua * bw + ub * bu + uc * bv);
        }
      }
      [1, -1].forEach(function (sd) {
        feet[sd].forEach(function (i) {
          var cx = Math.floor(Bl.P[i * 3] / cell), cz = Math.floor(Bl.P[i * 3 + 2] / cell), hmin = 1e9, all = true, roof = true;
          for (var ox = -1; ox <= 1; ox++) for (var oz = -1; oz <= 1; oz++) {
            var kq = (cx + ox) + "," + (cz + oz), tp = top[kq];
            if (tp === undefined) { all = false; continue; }
            hmin = Math.min(hmin, tp);
            if (!(fr[kq] > 0.62)) roof = false;
          }
          if (all && Bl.P[i * 3 + 1] < hmin + (roof ? 0.008 : 0.002)) hideArr[i] = 1;
        });
      });
    }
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

  /* ---------- from the wardrobe ---------- */
  function add(rig, body, j, mp, pc, hideArr, done) {
    hookAnimator();
    var gen = rig._clothGen || 0;   // clear() bumps this when the outfit changes
    var url = (LVS.assetBase ? LVS.assetBase() : "") + pc.src;
    loadGlb(pc.src).then(function (src) {
      if (rig._clothGen !== gen || !body.parent) return;      // changed clothes meanwhile
      var mesh = null;
      try {
        if (pc.part === "shoes") mesh = fitShoes(rig, body, j, mp, src, hideArr, pc);
        else { var shared = {}; mesh = splitGarment(src).map(function (pz) {
          var m = makeCloth(rig, body, pz, fitGarment(rig, body, j, mp, src, hideArr, pz, shared));
          m.name = "cloth-" + pz.role; m.userData.role = pz.role; return m;
        }); }
      } catch (e) { if (window.console) console.warn("3D clothes:", e); }
      if (mesh) [].concat(mesh).forEach(function (m) { (rig._cloth || (rig._cloth = [])).push(m); m.userData.piece = pc._pi; });
      var ah = body.geometry.attributes.aHide; if (ah) ah.needsUpdate = true;
      if (done) done();
    }).catch(function (e) { if (window.console) console.warn("3D clothes: could not load " + url, e); });
  }
  function clear(rig) { if (rig) { if (rig._heel && rig.bones) [21, 22].forEach(function (k) { if (rig.bones[k]) rig.bones[k].scale.setScalar(1); }); rig._heel = null; rig._clothGen = (rig._clothGen || 0) + 1; } }

  return { add: add, clear: clear, applyHeel: applyHeel, CLOTH: CLOTH, _load: loadGlb };
})();
