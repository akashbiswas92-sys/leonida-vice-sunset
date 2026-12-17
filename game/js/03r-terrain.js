/* Leonida: Vice Sunset — the land itself, shaded from real ground scans.
   The island model came painted in flat atlas colours (blotchy green, grey,
   orange and even snow-white): from close up that reads as a cartoon. Here its
   material keeps the paint only as a map of WHAT grows where and lays real
   CC0 scans from Poly Haven (assets/nature/) over it, in world space:
   - the shore: dry sand above the tide line, darker damp sand at the water's
     edge, sand under the shallows (so the sea shows turquoise over it)
   - green paint: meadow grass on the open ground, leaf-litter forest floor
     where the paint is dark (under the canopy)
   - orange paint: sand and sandy soil
   - grey and white paint, and anything steep: cliff rock, mapped from three
     sides so it never smears down a slope
   Each scan is sampled twice at different scales to hide the tiling, and its
   normal map roughens the light. Far away the layers blend back toward the
   model's own colours so distant hills keep their light and shade.
   LVS.Terrain.island(material) is called by js/03d-islands.js as the model loads. */
"use strict";
window.LVS = window.LVS || {};
LVS.Terrain = (function () {
  var tex = null, mats = [];
  var LAYERS = ["damp_beach_sand", "leafy_grass", "forest_floor", "rock_face_03", "coast_sand_rocks_02"];

  function load() {
    if (tex) return tex;
    tex = {};
    var tl = new THREE.TextureLoader();
    LAYERS.forEach(function (id) {
      ["diff", "nor"].forEach(function (k) {
        var t = tl.load("assets/nature/" + id + "_" + k + ".jpg", function () { mats.forEach(function (m) { m.needsUpdate = true; }); });
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
        if (k === "diff") t.colorSpace = THREE.SRGBColorSpace;
        tex[id + "_" + k] = t;
      });
    });
    return tex;
  }

  var none = new THREE.DataTexture(new Float32Array([-1e5]), 1, 1, THREE.RedFormat, THREE.FloatType); none.needsUpdate = true;
  var ROADU = { tRoadM: { value: none }, uRoadR: { value: new THREE.Vector4(0, 0, 1, 1) } };
  function roadMask(t, rect) { var old = ROADU.tRoadM.value; ROADU.tRoadM.value = t; ROADU.uRoadR.value.copy(rect); if (old && old !== none && old.dispose) old.dispose(); }
  var VERT_PARS = "varying vec3 vTW; varying vec3 vTN;\n";
  var VERT_MAIN = [
    "vTW = (modelMatrix * vec4(transformed, 1.0)).xyz;",
    "vTN = normalize(mat3(modelMatrix) * objectNormal);"].join("\n");

  var FRAG_PARS = [
    "varying vec3 vTW; varying vec3 vTN;",
    "#ifdef LVS_LITE",
    // a phone: five textures, not ten (its GPU may allow only 16 at once, shadows and sky included)
    "uniform sampler2D tSand, tGrass, tForest, tRock, nRock;",
    "#define tShore tRock",
    "#define nSand nRock",
    "#define nGrass nRock",
    "#define nForest nRock",
    "#define nShore nRock",
    "#else",
    "uniform sampler2D tSand, tGrass, tForest, tRock, tShore, nSand, nGrass, nForest, nRock, nShore;",
    "#endif",
    "uniform float uSea, uFar;",
    "uniform sampler2D tRoadM; uniform vec4 uRoadR;",
    // a scan at two scales, mixed, so its repeat doesn't show
    "vec3 two(sampler2D t, vec2 p, float s) { return mix(texture2D(t, p * s).rgb, texture2D(t, p * s * 0.237 + 0.31).rgb, 0.42); }",
    "vec2 nrm(sampler2D t, vec2 p, float s) { return texture2D(t, p * s).rg * 2.0 - 1.0; }",
    "float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
    "float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }",
    "vec3 tW; vec3 tNW;"].join("\n");

  // after the model's own colour is read (diffuseColor = its paint)
  var FRAG_COLOR = [
    // the hill cut away where a road runs through it (js/03d-islands.js buildTracks)
    "{ vec2 ruv = (vTW.xz - uRoadR.xy) / uRoadR.zw;",
    "  if (ruv.x > 0.0 && ruv.y > 0.0 && ruv.x < 1.0 && ruv.y < 1.0) { float rh = texture2D(tRoadM, ruv).r; if (rh > -1e4 && vTW.y > rh + 0.06) discard; } }",
    "{",
    "  vec3 c = diffuseColor.rgb; float sum = c.r + c.g + c.b + 1e-4;",
    "  float lum = dot(c, vec3(0.299, 0.587, 0.114));",
    "  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / (mx + 1e-3);",
    "  vec2 p = vTW.xz; float y = vTW.y - uSea;",
    "  float n1 = vnoise(p * 0.045), n2 = vnoise(p * 0.21);",
    "  float slope = 1.0 - clamp(vTN.y, 0.0, 1.0);",
    // what the paint says grows here
    "  float green = smoothstep(0.36, 0.42, c.g / sum) * (1.0 - smoothstep(0.55, 0.8, lum));",
    "  float tanP = smoothstep(0.38, 0.44, c.r / sum) * smoothstep(0.18, 0.35, sat);",
    "  float pale = smoothstep(0.45, 0.7, lum) * (1.0 - smoothstep(0.12, 0.3, sat));",           // the painted snow: limestone and grass on a tropical island
    "  float dark = 1.0 - smoothstep(0.03, 0.11, lum);",
    "  float wForest = green * mix(0.35, 1.0, dark) * (0.6 + 0.6 * n1);",
    "  float wGrass = green * (1.0 - dark) * 0.9 + pale * (0.55 + 0.5 * n1);",
    "  float wSand = tanP * (0.35 + 0.6 * n2);",
    "  wGrass += tanP * (0.45 + 0.7 * n1);",                     // the painted desert: sandy soil with dry grass through it
    "  float wRock = (1.0 - green) * (1.0 - tanP) * (1.0 - pale) * 0.9 + pale * 0.35;",
    // the ground's lie beats its paint: steep is bare rock, the strand is sand
    "  float steep = smoothstep(0.42 + n2 * 0.12, 0.62 + n2 * 0.12, slope);",
    "  float beach = 1.0 - smoothstep(0.9 + n1 * 1.4, 1.9 + n1 * 1.6, y);",
    "  float shoreRocks = beach * smoothstep(0.22, 0.42, slope);",
    "  wRock = mix(wRock, 3.0, steep);",
    "  wSand = mix(wSand, 3.0, beach * (1.0 - steep));",
    "  float wShore = shoreRocks * 2.5 * (1.0 - steep);",
    "  float tot = wSand + wGrass + wForest + wRock + wShore + 1e-4;",
    "  wSand /= tot; wGrass /= tot; wForest /= tot; wRock /= tot; wShore /= tot;",
    // rock from three sides
    "  vec3 bw = pow(abs(vTN), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);",
    "  vec3 rock = two(tRock, vTW.zy, 0.11) * bw.x + two(tRock, vTW.xz, 0.11) * bw.y + two(tRock, vTW.xy, 0.11) * bw.z;",
    "  vec3 sand = two(tSand, p, 0.3);",
    // damp at the water's edge, dry and pale above it (the damp scan, lifted and bleached)
    "  float damp = 1.0 - smoothstep(0.05, 0.55 + n2 * 0.25, y);",
    "  sand = mix(sand * vec3(1.16, 1.08, 0.94) + 0.015, sand * vec3(0.74, 0.72, 0.7), damp);",
    "  vec3 col = sand * wSand + two(tGrass, p, 0.24) * mix(vec3(0.95, 1.05, 0.8), vec3(1.25, 1.1, 0.7), tanP) * wGrass + mix(two(tForest, p, 0.2), two(tGrass, p * 0.83, 0.24) * vec3(0.8, 0.95, 0.7), 0.45) * wForest + rock * wRock + two(tShore, p, 0.16) * wShore;",
    // under the sea the bed takes the water's turquoise as it deepens, so the shallows run on from the waterline without a seam
    "  col = mix(col, col * vec3(0.55, 0.95, 0.95) + vec3(0.0, 0.05, 0.06), smoothstep(0.05, -1.2, y));",
    // a hint of the painted region's hue, and far off the model's own light and shade
    "  float far = smoothstep(uFar * 0.3, uFar, length(vTW - cameraPosition));",
    "  col = mix(col, col * (0.75 + 0.5 * c / (lum + 0.02) * lum / (dot(col, vec3(0.299, 0.587, 0.114)) + 0.02)), 0.2);",
    "  col = mix(col, c * 1.08, far * 0.4 * (1.0 - pale) * (1.0 - steep));",     // (never the painted snow: that stays rock and grass)
    "  diffuseColor.rgb = col;",
    // the detail normal (world space): planar layers tilt in x/z, rock by its dominant side
    "  vec2 dn = nrm(nSand, p, 0.3) * wSand + nrm(nGrass, p, 0.24) * wGrass + nrm(nForest, p, 0.2) * wForest + nrm(nShore, p, 0.16) * wShore;",
    "  vec2 rx = nrm(nRock, vTW.zy, 0.11), ry = nrm(nRock, vTW.xz, 0.11), rz = nrm(nRock, vTW.xy, 0.11);",
    "  tNW = vec3(dn.x, 0.0, -dn.y) * 0.9 * (1.0 - far) + (vec3(0.0, rx.y, rx.x) * bw.x + vec3(ry.x, 0.0, -ry.y) * bw.y + vec3(rz.x, rz.y, 0.0) * bw.z) * wRock * 1.1 * (1.0 - far);",
    "}"].join("\n");

  // after the model's normal map: add the detail (view space <-> world space by the view matrix)
  var FRAG_NORMAL = [
    "{",
    "  vec3 nW = (vec4(normal, 0.0) * viewMatrix).xyz;",
    "  nW = normalize(nW + tNW);",
    "  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);",
    "}"].join("\n");

  function island(m, opts) {
    opts = opts || {};
    if (m.userData.lvsTerrain) return m;
    m.userData.lvsTerrain = true;
    var low = LVS.Quality && LVS.Quality.effective && LVS.Quality.effective() === "low";
    var T = load();
    m.roughness = 0.97; m.metalness = 0;
    var U = {
      tSand: { value: T.damp_beach_sand_diff }, tGrass: { value: T.leafy_grass_diff }, tForest: { value: T.forest_floor_diff },
      tRock: { value: T.rock_face_03_diff }, tShore: { value: T.coast_sand_rocks_02_diff },
      nSand: { value: T.damp_beach_sand_nor }, nGrass: { value: T.leafy_grass_nor }, nForest: { value: T.forest_floor_nor },
      nRock: { value: T.rock_face_03_nor }, nShore: { value: T.coast_sand_rocks_02_nor },
      uSea: { value: opts.sea || 0 }, uFar: { value: low ? 380 : 900 }, tRoadM: ROADU.tRoadM, uRoadR: ROADU.uRoadR
    };
    var mode = level();                     // 2: all ten scans; 1: the phone's five; 0: the model's own paint
    m.userData.lvsTerrainMode = mode;
    if (mode === 0) { mats.push(m); return m; }
    m.onBeforeCompile = function (sh) {
      Object.keys(U).forEach(function (k) { sh.uniforms[k] = U[k]; });
      if (m.userData.lvsTerrainMode === 1) sh.fragmentShader = "#define LVS_LITE\n" + sh.fragmentShader;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + VERT_PARS)
        .replace("#include <fog_vertex>", "#include <fog_vertex>\n" + VERT_MAIN);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + FRAG_PARS)
        .replace("#include <map_fragment>", "#include <map_fragment>\n" + FRAG_COLOR)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + FRAG_NORMAL);
    };
    m.customProgramCacheKey = function () { return "lvs-terrain-" + m.userData.lvsTerrainMode; };
    m.needsUpdate = true;
    mats.push(m);
    watch();
    return m;
  }
  /* How much the GPU can take. A program that fails to build draws nothing at all (the islands
     vanish, the sea shows through), so a failure steps the ground down a level and builds again. */
  var forced = null, qm = /[?&]terrain=([012])/.exec(location.search || ""); if (qm) forced = +qm[1];      // (?terrain=1 tries a level)
  function units() {
    var r = LVS.State && LVS.State.state && LVS.State.state.renderer;
    return r && r.capabilities ? r.capabilities.maxTextures : 16;
  }
  function level() {
    if (forced !== null) return forced;
    var low = LVS.Quality && LVS.Quality.effective && LVS.Quality.effective() === "low";
    return units() >= 24 && !low ? 2 : 1;
  }
  function stepDown() {
    var cur = level(); if (cur === 0) return;
    forced = cur - 1;
    if (window.console) console.warn("Terrain: the ground shader didn't build here; using level " + forced);
    mats.forEach(function (m) {
      if (!m.userData.lvsTerrain) return;
      m.userData.lvsTerrainMode = forced;
      if (forced === 0) { m.onBeforeCompile = function () {}; m.customProgramCacheKey = function () { return "lvs-terrain-0"; }; }
      m.needsUpdate = true;
    });
  }
  var watching = false;
  function watch() {
    var r = LVS.State && LVS.State.state && LVS.State.state.renderer;
    if (watching || !r || !r.debug) return;
    watching = true;
    var prev = r.debug.onShaderError;
    r.debug.onShaderError = function (gl, program, vs, fs) {
      var src = ""; try { src = gl.getShaderSource(fs) || ""; } catch (e) { /* ignore */ }
      if (src.indexOf("tSand") >= 0) { setTimeout(stepDown, 0); return; }
      if (prev) prev.apply(this, arguments);
      else if (window.console) console.error("THREE.WebGLProgram: shader error", gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
    };
  }


  /* 🪨 rocks: broken, faceted stone (a few flat fracture planes cut into a lumpy core, fine
     grain over that), its hollows darker, and the scanned rock face laid on from three sides so it
     never stretches. rockGeo(seed, {flat}) → an indexed geometry about a metre across, sitting on
     y = 0 (a little buried); rockMat(tint) → the shared material (it works instanced too). */
  function hash3(x, y, z, s) { var h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.19) * 43758.5453; return h - Math.floor(h); }
  function vnoise(x, y, z, s) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    function L(a, b, t) { return a + (b - a) * t; }
    return L(L(L(hash3(xi, yi, zi, s), hash3(xi + 1, yi, zi, s), u), L(hash3(xi, yi + 1, zi, s), hash3(xi + 1, yi + 1, zi, s), u), v),
             L(L(hash3(xi, yi, zi + 1, s), hash3(xi + 1, yi, zi + 1, s), u), L(hash3(xi, yi + 1, zi + 1, s), hash3(xi + 1, yi + 1, zi + 1, s), u), v), w) * 2 - 1;
  }
  function rockGeo(seed, o) {
    o = o || {};
    var r = seed * 9301 + 49297; function R() { r = (r * 16807) % 2147483647; return r / 2147483647; }
    var g = THREE.BufferGeometryUtils.mergeVertices(new THREE.IcosahedronGeometry(1, o.detail || 4).deleteAttribute("normal").deleteAttribute("uv"));
    var cuts = []; for (var c = 0; c < 10; c++) cuts.push([new THREE.Vector3(R() - 0.5, (R() - 0.5) * 1.2, R() - 0.5).normalize(), 0.55 + R() * 0.25]);
    var P = g.attributes.position, v = new THREE.Vector3(), col = new Float32Array(P.count * 3), sx = 0.8 + R() * 0.6, sz = 0.8 + R() * 0.5, sy = o.flat ? 0.45 + R() * 0.2 : 0.6 + R() * 0.35;
    for (var i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).normalize();
      var rad = 1 + 0.3 * vnoise(v.x * 1.6, v.y * 1.6, v.z * 1.6, seed);
      cuts.forEach(function (cp) { var d = v.dot(cp[0]); if (d > 0.05) rad = Math.min(rad, cp[1] / d); });       // the fracture faces
      var fine = 0.05 * vnoise(v.x * 6, v.y * 6, v.z * 6, seed + 3) + 0.025 * vnoise(v.x * 13, v.y * 13, v.z * 13, seed + 7);
      rad += fine;
      var ao = Math.max(0, Math.min(1, 0.72 + (rad - 0.85) * 1.1 + fine * 3));
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao;
      P.setXYZ(i, v.x * rad * sx, Math.max(-0.25, v.y * rad * sy), v.z * rad * sz);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.translate(0, 0.12, 0);
    g.computeVertexNormals();
    var uv = new Float32Array(P.count * 2); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));      // (unused: the texture is laid on from three sides)
    g.computeBoundingSphere();
    return g;
  }
  var rockMats = {};
  function rockMat(tint, plain) {           // plain: for geometry without the rocks' own shading (vertex colours)
    var key = String(tint || 0x9a958c) + (plain ? "p" : ""); if (rockMats[key]) return rockMats[key];
    var T = load();
    var m = new THREE.MeshStandardMaterial({ color: tint || 0x9a958c, roughness: 0.93, metalness: 0, vertexColors: !plain });
    m.onBeforeCompile = function (sh) {
      sh.uniforms.tRock = { value: T.rock_face_03_diff }; sh.uniforms.nRock = { value: T.rock_face_03_nor };
      sh.vertexShader = "varying vec3 vRW; varying vec3 vRN;\n" + sh.vertexShader.replace("#include <worldpos_vertex>", [
        "#include <worldpos_vertex>",
        "{ mat4 rm = modelMatrix;",
        "#ifdef USE_INSTANCING",
        "  rm = modelMatrix * instanceMatrix;",
        "#endif",
        "  vRW = (rm * vec4(transformed, 1.0)).xyz; vRN = normalize(mat3(rm) * objectNormal); }"].join("\n"));
      sh.fragmentShader = "uniform sampler2D tRock, nRock; varying vec3 vRW; varying vec3 vRN;\n" + sh.fragmentShader.replace("#include <map_fragment>", [
        "{ vec3 bw = pow(abs(normalize(vRN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);",
        "  vec3 p = vRW * 0.42;",
        "  vec3 tc = texture2D(tRock, p.zy).rgb * bw.x + texture2D(tRock, p.xz).rgb * bw.y + texture2D(tRock, p.xy).rgb * bw.z;",
        "  float g = dot(tc, vec3(0.333)); diffuseColor.rgb *= mix(vec3(g), tc, 0.55) * 1.55; }"].join("\n"));
    };
    m.customProgramCacheKey = function () { return "lvs-rock" + (plain ? "p" : ""); };
    rockMats[key] = m;
    return m;
  }

  return { island: island, textures: load, rockGeo: rockGeo, rockMat: rockMat, roadMask: roadMask };
})();
