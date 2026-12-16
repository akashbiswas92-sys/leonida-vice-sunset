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

  var VERT_PARS = "varying vec3 vTW; varying vec3 vTN;\n";
  var VERT_MAIN = [
    "vTW = (modelMatrix * vec4(transformed, 1.0)).xyz;",
    "vTN = normalize(mat3(modelMatrix) * objectNormal);"].join("\n");

  var FRAG_PARS = [
    "varying vec3 vTW; varying vec3 vTN;",
    "uniform sampler2D tSand, tGrass, tForest, tRock, tShore, nSand, nGrass, nForest, nRock, nShore;",
    "uniform float uSea, uFar;",
    // a scan at two scales, mixed, so its repeat doesn't show
    "vec3 two(sampler2D t, vec2 p, float s) { return mix(texture2D(t, p * s).rgb, texture2D(t, p * s * 0.237 + 0.31).rgb, 0.42); }",
    "vec2 nrm(sampler2D t, vec2 p, float s) { return texture2D(t, p * s).rg * 2.0 - 1.0; }",
    "float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
    "float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }",
    "vec3 tW; vec3 tNW;"].join("\n");

  // after the model's own colour is read (diffuseColor = its paint)
  var FRAG_COLOR = [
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
      uSea: { value: opts.sea || 0 }, uFar: { value: low ? 380 : 900 }
    };
    m.onBeforeCompile = function (sh) {
      Object.keys(U).forEach(function (k) { sh.uniforms[k] = U[k]; });
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + VERT_PARS)
        .replace("#include <fog_vertex>", "#include <fog_vertex>\n" + VERT_MAIN);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + FRAG_PARS)
        .replace("#include <map_fragment>", "#include <map_fragment>\n" + FRAG_COLOR)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + FRAG_NORMAL);
    };
    m.customProgramCacheKey = function () { return "lvs-terrain"; };
    m.needsUpdate = true;
    mats.push(m);
    return m;
  }

  return { island: island, textures: load };
})();
