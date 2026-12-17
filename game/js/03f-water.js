/* =========================================================================
   LVS.Water — the sea, the island lakes and rivers
   One water shader for every surface:
   - ripples: three layers of a tileable wave-normal texture (made here, no
     download) drifting in different directions, calmer with distance;
   - the sky in it: Fresnel reflection of a sky gradient (the fog colour at
     the horizon, blue overhead, dark at night), and the sun's glint;
   - depth: shallow water turquoise and see-through over sand, deep water
     dark blue; foam where it meets the shore;
   - fog, tone mapping and colour space as the rest of the scene.
   Depth comes from a per-vertex attribute (aDepth: the city sea, lakes) or
   from a ground-height texture over the islands (the open sea).
   Lakes and rivers: wherever the island model is painted with water above
   sea level, a water surface is laid just above its bed.
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.Water = (function () {
  var st, scene, mats = [], sun = null, baseSun = 1.55, normTex = null, groundTex = null, lakes = null;
  var D0 = -8, D1 = 4;          // the ground texture covers heights −8 … +4 m (sea level 0)

  /* ---------- a tileable wave-normal texture (rg: normal, b: foam noise) ---------- */
  function makeNormals() {
    var N = 256, c = document.createElement("canvas"); c.width = c.height = N;
    var g = c.getContext("2d"), img = g.createImageData(N, N), H = new Float32Array(N * N), F = new Float32Array(N * N);
    var waves = [], seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var k = 0; k < 28; k++) {
      var f = 1 + Math.floor(rnd() * (k < 8 ? 4 : k < 18 ? 9 : 18)), a = rnd() * Math.PI * 2;
      var kx = Math.round(Math.cos(a) * f), kz = Math.round(Math.sin(a) * f); if (!kx && !kz) kx = 1;
      waves.push({ kx: kx, kz: kz, amp: 1 / Math.pow(Math.hypot(kx, kz), 1.25), ph: rnd() * 6.283 });
    }
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      var h = 0, fo = 0;
      for (var w = 0; w < waves.length; w++) {
        var W = waves[w], s = (W.kx * x + W.kz * y) / N * 6.283 + W.ph;
        // sharper crests than a sine: the troughs broad, the peaks narrow
        h += W.amp * (1 - Math.abs(Math.sin(s * 0.5))) * 1.6;
        if (w > 10) fo += Math.sin(s * 1.7 + w) * W.amp;
      }
      H[y * N + x] = h; F[y * N + x] = fo;
    }
    var fmin = 1e9, fmax = -1e9; for (var i = 0; i < F.length; i++) { if (F[i] < fmin) fmin = F[i]; if (F[i] > fmax) fmax = F[i]; }
    for (var y2 = 0; y2 < N; y2++) for (var x2 = 0; x2 < N; x2++) {
      var l = H[y2 * N + (x2 + N - 1) % N], r = H[y2 * N + (x2 + 1) % N], u = H[((y2 + N - 1) % N) * N + x2], d = H[((y2 + 1) % N) * N + x2];
      var nx = (l - r) * 1.4, nz = (u - d) * 1.4, o = (y2 * N + x2) * 4;
      img.data[o] = Math.max(0, Math.min(255, 128 + nx * 127));
      img.data[o + 1] = Math.max(0, Math.min(255, 128 + nz * 127));
      img.data[o + 2] = (F[y2 * N + x2] - fmin) / (fmax - fmin) * 255;
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
    return t;
  }

  var VS = [
    "attribute float aDepth;",
    "varying vec3 vW; varying float vDepth;",
    "#include <fog_pars_vertex>",
    "void main() {",
    "  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vDepth = aDepth;",
    "  vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;",
    "  #include <fog_vertex>",
    "}"].join("\n");
  var FS = [
    "uniform float uTime, uChop, uDepthMode, uDay;",
    "uniform sampler2D uNormal, uGround;",
    "uniform vec4 uGroundRect;",
    "uniform vec3 uSunDir, uSunCol, uHorizon, uZenith, uDeep, uShallow;",
    "varying vec3 vW; varying float vDepth;",
    "#include <fog_pars_fragment>",
    "vec2 rip(vec2 p, float s, vec2 v) { return texture2D(uNormal, p * s + v * uTime).rg * 2.0 - 1.0; }",
    "void main() {",
    "  vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;",
    "  vec2 p = vW.xz;",
    "  vec2 n2 = rip(p, 0.045, vec2(0.012, 0.008)) + 0.7 * rip(p, 0.11, vec2(-0.019, 0.014)) + 1.2 * rip(p, 0.011, vec2(0.004, -0.003));",
    "  n2 *= uChop * 0.75 * (1.0 - clamp(dist / 900.0, 0.0, 0.85));",
    "  vec3 N = normalize(vec3(n2.x, 1.0, n2.y));",
    "  float depth = vDepth, cdepth = -1.0;",
    "  if (uDepthMode > 0.5) {",
        "    vec2 uv = (p - uGroundRect.xy) / uGroundRect.zw;",
    "    if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) { vec2 gg = texture2D(uGround, uv).rg; depth = min(vDepth, vW.y - mix(" + D0.toFixed(1) + ", " + D1.toFixed(1) + ", gg.r)); cdepth = min(vDepth, vW.y - mix(" + D0.toFixed(1) + ", " + D1.toFixed(1) + ", gg.g)); if (gg.r < 0.003) depth = vDepth; if (gg.g < 0.003) cdepth = vDepth; }",
    "  }",
    "  float cosT = max(dot(N, V), 0.0);",
    "  float F = 0.02 + 0.7 * pow(1.0 - cosT, 5.0);",
    "  vec3 R = reflect(-V, N); R.y = abs(R.y);",
    "  vec3 sky = mix(uHorizon, uZenith, pow(clamp(R.y, 0.0, 1.0), 0.35)) * 0.92;",
    "  float sd = max(dot(R, uSunDir), 0.0);",
    "  vec3 spec = uSunCol * (pow(sd, 900.0) * 7.0 + pow(sd, 90.0) * 0.35);",
    "  float dd = clamp((cdepth < 0.0 ? depth : cdepth) / 9.0, 0.0, 1.0);",
    "  vec3 body = mix(uShallow, uDeep, sqrt(dd)) * (0.08 + 0.92 * uDay);",
    "  body += uShallow * 0.18 * uDay * max(dot(normalize(vec3(N.x, 0.15, N.z)), -uSunDir), 0.0);",
    "  F *= smoothstep(0.0, 0.6, depth);",
    "  vec3 col = mix(body, sky, F) + spec;",
    "  float fo = 1.0 - smoothstep(0.05, 0.75, depth);",
    "  float fnz = texture2D(uNormal, p * 0.21 + vec2(uTime * 0.03, uTime * 0.01)).b;",
    "  fo *= smoothstep(0.35, 0.8, fnz + 0.3 * sin(depth * 10.0 - uTime * 1.7));",
    "  col = mix(col, vec3(0.93, 0.96, 0.97) * (0.15 + 0.85 * uDay), clamp(fo, 0.0, 1.0) * 0.85);",
    "  float alpha = smoothstep(0.0, 0.35, depth) * mix(0.3, 1.0, smoothstep(0.25, 2.6, depth));",   // clear at the very edge: the waterline follows the sand, not the triangles
    "  alpha = clamp(max(alpha, F + fo * 0.6), 0.0, 1.0);",
    "  gl_FragColor = vec4(col, alpha);",
    "  #include <tonemapping_fragment>",
    "  #include <colorspace_fragment>",
    "  #include <fog_fragment>",
    "}"].join("\n");

  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function material(o) {
    o = o || {};
    if (!normTex) normTex = makeNormals();
    var u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uChop: { value: o.chop || 1 }, uDepthMode: { value: o.groundTex ? 1 : 0 }, uDay: { value: 1 },
      uNormal: { value: null }, uGround: { value: null }, uGroundRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.3).normalize() }, uSunCol: { value: new THREE.Color(1, 0.95, 0.85) },
      uHorizon: { value: new THREE.Color(0.75, 0.82, 0.88) }, uZenith: { value: new THREE.Color(0.2, 0.42, 0.75) },
      uDeep: { value: lin(o.deep || 0x0a4f78) }, uShallow: { value: lin(o.shallow || 0x3fd6c6) }
    }]);
    u.uNormal.value = normTex;
    var m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, fog: true, transparent: true, depthWrite: true });
    m.extensions = { derivatives: false };
    mats.push(m);
    return m;
  }

  /* ---------- the ground under the open sea, from the island model's heights ---------- */
  function makeGroundTex() {
    var I = LVS.Islands; if (!I || !I.ready()) return null;
    var r = I.mapRect, N = 640, data = new Uint8Array(N * N * 4);
    for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
      var x = r.x0 + (i + 0.5) / N * (r.x1 - r.x0), z = r.z0 + (j + 0.5) / N * (r.z1 - r.z0), h = I.islandY(x, z), o = (j * N + i) * 4;
      var v = h === null ? 0 : Math.max(1, Math.min(255, Math.round((h - D0) / (D1 - D0) * 255)));
      data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255;
    }
    // green: the same seabed, blurred over ~10 m, for the water's colour, so the turquoise shelves off
    // smoothly from the beach instead of following the model's big flat triangles
    var B = new Float32Array(N * N), B2 = new Float32Array(N * N), RB = 4;
    for (var q = 0; q < N * N; q++) B[q] = data[q * 4];
    for (var pass = 0; pass < 2; pass++) {
      for (var j2 = 0; j2 < N; j2++) for (var i2 = 0; i2 < N; i2++) { var s2 = 0, n2 = 0; for (var a2 = -RB; a2 <= RB; a2++) { var ii = i2 + a2; if (ii < 0 || ii >= N) continue; s2 += B[j2 * N + ii]; n2++; } B2[j2 * N + i2] = s2 / n2; }
      for (var j3 = 0; j3 < N; j3++) for (var i3 = 0; i3 < N; i3++) { var s3 = 0, n3 = 0; for (var b3 = -RB; b3 <= RB; b3++) { var jj = j3 + b3; if (jj < 0 || jj >= N) continue; s3 += B2[jj * N + i3]; n3++; } B[j3 * N + i3] = s3 / n3; }
    }
    for (var q2 = 0; q2 < N * N; q2++) data[q2 * 4 + 1] = Math.round(Math.max(data[q2 * 4] ? 1 : 0, B[q2]));
    var t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    t.userData = { rect: new THREE.Vector4(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0) };
    return t;
  }

  /* ---------- lakes and rivers on the islands ---------- */
  function buildLakes() {
    var I = LVS.Islands, img = LVS.WorldMap && LVS.WorldMap.islandImage && LVS.WorldMap.islandImage();
    if (!I || !I.ready() || !img) return;
    var r = I.mapRect, N = 360, cw = (r.x1 - r.x0) / N, ch = (r.z1 - r.z0) / N, CO = I.COAST;
    var px = img.getContext("2d").getImageData(0, 0, img.width, img.height).data;
    function col(x, z) {
      var u = Math.floor((x - r.x0) / (r.x1 - r.x0) * img.width), v = Math.floor((z - r.z0) / (r.z1 - r.z0) * img.height);
      var o = (Math.max(0, Math.min(img.height - 1, v)) * img.width + Math.max(0, Math.min(img.width - 1, u))) * 4;
      return [px[o], px[o + 1], px[o + 2]];
    }
    var H = new Float32Array(N * N), M = new Uint8Array(N * N);
    for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
      var x = r.x0 + (i + 0.5) * cw, z = r.z0 + (j + 0.5) * ch, h = I.islandY(x, z), k = j * N + i;
      H[k] = h === null ? NaN : h;
      if (h === null || h < CO + 0.25) continue;
      var c = col(x, z), c2 = col(x + cw * 0.3, z + ch * 0.3);
      var wet = function (c) { return c[2] > c[0] + 22 && c[2] > c[1] - 8 && c[2] > 70; };
      if (wet(c) && wet(c2)) M[k] = 1;
    }
    // drop specks: a water cell needs two wet neighbours
    var M2 = new Uint8Array(N * N);
    for (var j2 = 1; j2 < N - 1; j2++) for (var i2 = 1; i2 < N - 1; i2++) {
      var k2 = j2 * N + i2; if (!M[k2]) continue;
      var nb = M[k2 - 1] + M[k2 + 1] + M[k2 - N] + M[k2 + N] + M[k2 - N - 1] + M[k2 - N + 1] + M[k2 + N - 1] + M[k2 + N + 1];
      if (nb >= 2) M2[k2] = 1;
    }
    // the water level: the lowest bed nearby (a lake is flat; a river steps down its valley)
    var L = new Float32Array(N * N).fill(NaN), R0 = 3;
    for (var j3 = 0; j3 < N; j3++) for (var i3 = 0; i3 < N; i3++) {
      var k3 = j3 * N + i3; if (!M2[k3]) continue;
      var lo = 1e9;
      for (var b = -R0; b <= R0; b++) for (var a = -R0; a <= R0; a++) {
        var jj = j3 + b, ii = i3 + a; if (jj < 0 || ii < 0 || jj >= N || ii >= N) continue;
        var kk = jj * N + ii; if (M2[kk] && H[kk] < lo) lo = H[kk];
      }
      L[k3] = lo + 0.25;
    }
    // reach one cell past the painted edge so the banks cut the surface, not the grid
    var L2 = new Float32Array(L);
    for (var j4 = 1; j4 < N - 1; j4++) for (var i4 = 1; i4 < N - 1; i4++) {
      var k4 = j4 * N + i4; if (L[k4] === L[k4]) continue;
      var best = NaN; [k4 - 1, k4 + 1, k4 - N, k4 + N].forEach(function (q) { if (L[q] === L[q] && !(best <= L[q])) best = L[q]; });
      if (best === best) L2[k4] = best;
    }
    // vertices at cell corners, heights averaged from the cells around them
    var pos = [], dep = [], idx = [], vid = new Int32Array((N + 1) * (N + 1)).fill(-1);
    function vert(i, j) {
      var key = j * (N + 1) + i; if (vid[key] >= 0) return vid[key];
      var s = 0, n = 0;
      [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].forEach(function (q) { if (q[0] < 0 || q[1] < 0 || q[0] >= N || q[1] >= N) return; var l = L2[q[1] * N + q[0]]; if (l === l) { s += l; n++; } });
      var x = r.x0 + i * cw, z = r.z0 + j * ch, y = s / n, g = I.islandY(x, z);
      pos.push(x, y, z); dep.push(g === null ? 3 : Math.max(-1, Math.min(6, y - g)));
      return (vid[key] = pos.length / 3 - 1);
    }
    for (var j5 = 0; j5 < N; j5++) for (var i5 = 0; i5 < N; i5++) {
      if (L2[j5 * N + i5] !== L2[j5 * N + i5]) continue;
      var a0 = vert(i5, j5), a1 = vert(i5 + 1, j5), a2 = vert(i5, j5 + 1), a3 = vert(i5 + 1, j5 + 1);
      idx.push(a0, a2, a1, a1, a2, a3);
    }
    lakeGrid = { L: L2, N: N, x0: r.x0, z0: r.z0, cw: cw, ch: ch };     // surfaceAt(): where the lakes and rivers are, and how high
    if (!idx.length) return;
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("aDepth", new THREE.Float32BufferAttribute(dep, 1));
    geo.setIndex(idx); geo.computeBoundingSphere();
    lakes = new THREE.Mesh(geo, material({ chop: 0.55, shallow: 0x3aa597, deep: 0x175a5e }));
    lakes.name = "island-lakes"; lakes.renderOrder = 1;
    scene.add(lakes);
  }

  /* ---------- putting the shader on the seas ---------- */
  function seaDepthAttr(mesh, fn) {
    var g = mesh.geometry, P = g.attributes.position, d = new Float32Array(P.count), v = new THREE.Vector3();
    mesh.updateMatrixWorld(true);
    for (var i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); d[i] = fn(v.x, v.z); }
    g.setAttribute("aDepth", new THREE.BufferAttribute(d, 1));
  }
  function init(sc, state) {
    scene = sc; st = state;
    sc.traverse(function (o) { if (o.isDirectionalLight && o.castShadow && !sun) sun = o; });
    if (sun) baseSun = sun.intensity || baseSun;
    var refs = st.worldRefs || {};
    // the city's sea: deeper away from the beach (it shelves from the waterline at x ≈ 51)
    var ocean = refs.ocean;
    if (ocean) {
      seaDepthAttr(ocean, function (x, z) { return Math.max(0, (x - LVS.World.shoreX(z)) * 0.3); });     // (the beach: js/03-world.js)
      var old = ocean.material; ocean.material = material({ chop: 1 }); ocean.userData.water = true;
      if (old && old.dispose) old.dispose();
    }
    // the open sea round the islands
    var far = sc.getObjectByName("far-sea");
    if (far) {
      // a hole under the mainland and the city's own sea (which has its own swell)
      var sh = new THREE.Shape([[-4000, -4500], [4500, -4500], [4500, 4000], [-4000, 4000]].map(function (q) { return new THREE.Vector2(q[0], -q[1]); }));
      sh.holes.push(new THREE.Path([[-158.5, -470], [-158.5, 209], [218, 209], [218, -209], [56, -209], [56, -470]].map(function (q) { return new THREE.Vector2(q[0], -q[1]); })));
      var fg = new THREE.ShapeGeometry(sh); fg.rotateX(-Math.PI / 2);
      far.geometry.dispose(); far.geometry = fg;
      far.rotation.set(0, 0, 0); far.position.set(0, -0.08, 0);
      far.material = material({ chop: 1 });
      seaDepthAttr(far, function () { return 30; });
    }
    function whenIslands() {
      var I = LVS.Islands;
      if (!I || !I.ready()) { setTimeout(whenIslands, 800); return; }
      try {
        groundTex = makeGroundTex();
        [far, ocean].forEach(function (w) { if (!groundTex || !w || !w.material.uniforms) return; var u = w.material.uniforms; u.uGround.value = groundTex; u.uGroundRect.value = groundTex.userData.rect; u.uDepthMode.value = 1; });   // the islands' shelves show through both seas
        buildLakes();
      } catch (e) { if (window.console) console.warn("Water:", e.message); }
    }
    whenIslands();
  }

  var tmp = null;
  function update(dt) {
    if (!mats.length || !st) return;
    if (!tmp) tmp = { d: new THREE.Vector3(), c: new THREE.Color(), z: new THREE.Color() };
    var t = st.elapsed, day = 1;
    if (sun) {
      tmp.d.copy(sun.position).sub(sun.target.position).normalize();
      day = Math.max(0, Math.min(1, sun.intensity / baseSun));
      tmp.c.copy(sun.color).multiplyScalar(0.25 + 0.75 * day);
    }
    var fogC = scene.fog ? scene.fog.color : tmp.z.setRGB(0.75, 0.82, 0.88);
    tmp.z.setRGB(0.012 + 0.2 * day, 0.02 + 0.4 * day, 0.05 + 0.72 * day);
    for (var i = 0; i < mats.length; i++) {
      var u = mats[i].uniforms;
      u.uTime.value = t; u.uDay.value = day;
      u.uSunDir.value.copy(tmp.d); u.uSunCol.value.copy(tmp.c);
      u.uHorizon.value.copy(fogC); u.uZenith.value.copy(tmp.z);
    }
  }

  /* the water surface at (x, z): a lake or river on the islands, or the open sea (y 0); null on dry land */
  var lakeGrid = null;
  function surfaceAt(x, z) {
    var I = LVS.Islands;
    if (I && I.ready && I.ready() && I.sea && I.sea(x, z)) return 0;
    var G = lakeGrid; if (!G) return null;
    var i = Math.floor((x - G.x0) / G.cw), j = Math.floor((z - G.z0) / G.ch);
    if (i < 0 || j < 0 || i >= G.N || j >= G.N) return null;
    var l = G.L[j * G.N + i];
    return l === l ? l : null;
  }
  return { init: init, update: update, material: material, lakes: function () { return lakes; }, surfaceAt: surfaceAt };
})();
