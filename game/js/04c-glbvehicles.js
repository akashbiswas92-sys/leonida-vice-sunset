/* =========================================================================
   LVS.GlbVehicles — the user's bus and police jeep models on the road
   - assets/world/bus.glb (city bus) and police.glb (Mumbai Police jeep):
     one mesh each, front towards −x in the file. Turned to face +z (the
     game's forward), scaled to real length, wheels cut out of the mesh
     (by where they sit) so they turn with the vehicle's speed.
   - The drawn bus and police jeeps (js/04-vehicles.js) are dressed in the
     model as soon as it loads: same group, same driving, new body.
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.GlbVehicles = (function () {
  // wheel centres and radii in the file's own units (found from its vertices)
  var SPECS = {
    bus: { url: "assets/world/bus.glb", len: 10.6, radius: 2.6, shadow: [2.9, 11], band: [0.28, 0.93], floor: 0.24, wid: 2.3,
      wheels: [{ x: -0.518, y: -0.2, r: 0.1, zIn: 0.165, front: true }, { x: 0.464, y: -0.2, r: 0.1, zIn: 0.165 }] },
    police: { url: "assets/world/police.glb", len: 4.4, radius: 1.5, shadow: [1.9, 4.6], lights: true, band: [0.57, 0.93], floor: 0.3, wid: 1.6,
      wheels: [{ x: -0.671, y: -0.316, r: 0.17, zIn: 0.225, front: true }, { x: 0.554, y: -0.316, r: 0.17, zIn: 0.225 }] }
  };
  var protos = {}, waiting = {};

  function load(kind) {
    if (protos[kind] || waiting[kind]) return;
    waiting[kind] = [];
    var S = SPECS[kind];
    LVS.ensureGLTFLoader().then(function () {
      new THREE.GLTFLoader().load(S.url, function (gl) {
        var src = null; gl.scene.traverse(function (o) { if (o.isMesh && !src) src = o; });
        if (!src) return;
        protos[kind] = cut(src, S);
        var q = waiting[kind]; waiting[kind] = null;
        q.forEach(function (g) { dressNow(g, kind); });
      }, null, function (e) { if (window.console) console.warn("GlbVehicles:", kind, e && e.message); });
    });
  }

  // the body and its wheels, in vehicle space (+z forward, y up from the road)
  function cut(src, S) {
    var geo = src.geometry.clone(), P = geo.attributes.position, n = P.count;
    geo.computeBoundingBox();
    var bb = geo.boundingBox.clone(), K = S.len / (bb.max.x - bb.min.x), y0 = bb.min.y;
    var idx = geo.index ? geo.index.array : null, tris = idx ? idx.length / 3 : n / 3;
    function v(t, k) { return idx ? idx[t * 3 + k] : t * 3 + k; }
    var groups = { body: [] };
    var wheels = [];
    S.wheels.forEach(function (w) { [-1, 1].forEach(function (sd) { wheels.push({ w: w, sd: sd, list: [] }); }); });
    for (var t = 0; t < tris; t++) {
      var hit = null;
      for (var q = 0; q < wheels.length && !hit; q++) {
        var W = wheels[q], all = true;
        for (var k = 0; k < 3 && all; k++) {
          var i = v(t, k), x = P.getX(i), y = P.getY(i), z = P.getZ(i);
          all = z * W.sd > W.w.zIn && (x - W.w.x) * (x - W.w.x) + (y - W.w.y) * (y - W.w.y) < W.w.r * W.w.r * 1.12;
        }
        if (all) hit = W;
      }
      (hit ? hit.list : groups.body).push(v(t, 0), v(t, 1), v(t, 2));
    }
    // file → vehicle space: turn so −x is forward (+z), scale, stand on the road
    var m = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    m.premultiply(new THREE.Matrix4().makeScale(K, K, K));
    m.premultiply(new THREE.Matrix4().makeTranslation(0, -y0 * K, 0));
    geo.applyMatrix4(m);
    var mat = src.material;
    mat.side = THREE.FrontSide;
    mat.metalness = Math.min(mat.metalness, 0.35); mat.roughness = Math.max(0.45, mat.roughness);
    function sub(list) { var g = new THREE.BufferGeometry(); for (var a in geo.attributes) g.setAttribute(a, geo.attributes[a]); g.setIndex(list); g.computeBoundingSphere(); return g; }
    var out = { body: sub(groups.body), mat: mat, wheels: [], K: K, top: (bb.max.y - y0) * K, wid: S.wid, cx: 0, S: S };
    geo.computeBoundingBox(); out.cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) / 2;
    out.bodyMat = glassy(mat, S, out.top, false);
    out.glassMat = glassy(mat, S, out.top, true);
    wheels.forEach(function (W) {
      if (!W.list.length) return;
      var c = new THREE.Vector3(W.w.x, W.w.y, 0).applyMatrix4(m);
      // the wheel's centre across: the middle of its own vertices
      var zs = 0, cnt = 0, pa = geo.attributes.position;
      for (var j = 0; j < W.list.length; j++) { zs += pa.getX(W.list[j]); cnt++; }
      c.x = zs / cnt;
      out.wheels.push({ geo: sub(W.list), c: c, r: W.w.r * K, front: W.w.front });
    });
    return out;
  }

  /* The windows are painted into the model's texture. A texel is glass when
     it has the window colour and sits in the window band (so tyres and
     black trim stay solid): the body cuts those texels out and a second,
     see-through pass draws them as tinted glass, so the people inside show. */
  function glassy(src, S, top, glass) {
    var m = src.clone();
    m.side = THREE.DoubleSide;                       // the far wall's inside shows through the glass
    if (glass) { m.transparent = true; m.depthWrite = false; m.metalness = 0.0; m.roughness = 0.08; m.envMapIntensity = 1.4; m.normalMap = null; m.metalnessMap = null; m.roughnessMap = null; m.emissiveMap = null; m.emissive = new THREE.Color(0); }
    var y0 = (S.band[0] * top).toFixed(3), y1 = (S.band[1] * top).toFixed(3), police = S.lights ? "1.0" : "0.0";
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLoc;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLoc = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vLoc;\n" +
        "float isGlass(vec3 c) {\n" +
        "  if (vLoc.y < " + y0 + " || vLoc.y > " + y1 + ") return 0.0;\n" +
        "  vec3 s = pow(max(c, vec3(0.0)), vec3(0.4545));\n" +
        "  float mx = max(s.r, max(s.g, s.b));\n" +
        "  if (" + police + " < 0.5) return (mx < 0.17 && s.g > s.r + 0.025) ? 1.0 : 0.0;\n" +
        "  return ((s.b > s.r + 0.14 && mx < 0.6) || (mx < 0.36)) ? 1.0 : 0.0;\n" +
        "}")
        .replace("#include <map_fragment>", "#include <map_fragment>\n" + (glass
          ? "if (isGlass(diffuseColor.rgb) < 0.5) discard;\ndiffuseColor = vec4(0.05, 0.09, 0.1, 0.32);"
          : "if (isGlass(diffuseColor.rgb) > 0.5) discard;"));
    };
    m.customProgramCacheKey = function () { return "glbveh-" + (glass ? "g" : "b") + y0 + y1 + police; };
    return m;
  }

  /* People inside: a seated figure in vehicle space (+z forward), cheap
     shapes, coloured clothes; arms reach for the wheel when driving. */
  var SKIN = [0x8d5a3b, 0xa86f4c, 0x6e4430, 0xc08a64, 0x7a4b33], CLOTH = [0xd94848, 0x3a6fd0, 0xe0b640, 0x2f8f5b, 0xf0f0f0, 0x8a3fb0, 0xe07a2a, 0x22303f, 0xd85a9a], HAIR = [0x111111, 0x1c140f, 0x2a1d14];
  var figGeo = null, matCache = {};
  function fmat(c) { return matCache[c] || (matCache[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 })); }
  function figure(seed, opts) {
    if (!figGeo) figGeo = {
      torso: new THREE.CylinderGeometry(0.17, 0.15, 0.55, 8), head: new THREE.SphereGeometry(0.115, 10, 8), hair: new THREE.SphereGeometry(0.122, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      thigh: new THREE.BoxGeometry(0.14, 0.13, 0.42), shin: new THREE.BoxGeometry(0.12, 0.42, 0.12), arm: new THREE.CylinderGeometry(0.045, 0.04, 0.5, 6), cap: new THREE.CylinderGeometry(0.12, 0.13, 0.07, 10)
    };
    var o = opts || {}, f = new THREE.Group(), r = function (k) { return Math.abs(Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1; };
    var skin = fmat(SKIN[Math.floor(r(1) * SKIN.length)]), cloth = fmat(o.cloth || CLOTH[Math.floor(r(2) * CLOTH.length)]), legs = fmat(o.legs || [0x23324a, 0x3b3b3b, 0x6b5a45, 0xe8e2d0][Math.floor(r(3) * 4)]);
    function add(g, m, x, y, z, rx) { var me = new THREE.Mesh(g, m); me.position.set(x, y, z); if (rx) me.rotation.x = rx; f.add(me); return me; }
    add(figGeo.torso, cloth, 0, 0.3, -0.02);
    add(figGeo.head, skin, 0, 0.7, 0);
    add(figGeo.hair, fmat(HAIR[Math.floor(r(4) * HAIR.length)]), 0, 0.72, -0.012);
    if (o.cap) add(figGeo.cap, fmat(o.cap), 0, 0.81, 0);
    [-1, 1].forEach(function (sd) {
      add(figGeo.thigh, legs, sd * 0.09, 0.0, 0.2);
      add(figGeo.shin, legs, sd * 0.09, -0.2, 0.39);
      var a = add(figGeo.arm, cloth, sd * 0.2, 0.32, o.drive ? 0.18 : 0.08, o.drive ? -1.05 : -0.35);
      a.rotation.z = sd * 0.08;
    });
    f.rotation.y = o.yaw || 0;
    f.traverse(function (m) { if (m.isMesh) m.castShadow = false; });
    return f;
  }
  function crew(g, kind, pr) {
    var c = new THREE.Group(); c.name = "crew"; c.position.x = pr.cx;
    var fl = pr.S.floor * pr.top, hip = fl + 0.42, len = pr.S.len, w = pr.wid;
    var seat = new THREE.MeshStandardMaterial({ color: kind === "bus" ? 0x2a4f8a : 0x3a3a3a, roughness: 0.8 });
    var seatGeo = new THREE.BoxGeometry(0.42, 0.1, 0.42), backGeo = new THREE.BoxGeometry(0.42, 0.55, 0.08);
    function chair(x, z) { var s = new THREE.Mesh(seatGeo, seat); s.position.set(x, hip - 0.07, z); c.add(s); var b = new THREE.Mesh(backGeo, seat); b.position.set(x, hip + 0.22, z - 0.22); c.add(b); }
    if (kind === "bus") {
      // the driver on the right, rows of seats, most of them taken
      var dz = len / 2 - 1.55, n = 0;
      chair(-w / 2 + 0.55, dz);
      var dv = figure(g.id * 7 + 1, { drive: true, cloth: 0xb8ab84, legs: 0x5d5340 }); dv.position.set(-w / 2 + 0.55, hip, dz); c.add(dv);
      for (var z = len / 2 - 2.9; z > -len / 2 + 1.1; z -= 0.85) {
        [-1, 1].forEach(function (sd) {
          [0.48, 0.95].forEach(function (off) {
            var x = sd * (w / 2 - off);
            chair(x, z); n++;
            if (((n * 37 + g.id * 11) % 10) < 6) { var fg = figure(n + g.id * 31); fg.position.set(x, hip, z); c.add(fg); }
          });
        });
      }
    } else {
      // two constables in khaki, the driver on the right
      [[-0.38, 1, true], [0.38, 2, false]].forEach(function (p) {
        var fg = figure(g.id * 5 + p[1], { drive: p[2], cloth: 0xb79a63, legs: 0xa48a58, cap: 0x8a6d3b });
        fg.position.set(p[0] * w / 1.8, hip, 0.25); c.add(fg); chair(p[0] * w / 1.8, 0.25);
      });
    }
    g.add(c);
  }

  // put the model on a vehicle group (its old drawn body comes off)
  function dressNow(g, kind) {
    var pr = protos[kind], S = SPECS[kind];
    for (var i = g.children.length - 1; i >= 0; i--) g.remove(g.children[i]);
    var b = new THREE.Mesh(pr.body, pr.bodyMat); b.castShadow = true; b.receiveShadow = true; g.add(b);
    var gl = new THREE.Mesh(pr.body, pr.glassMat); gl.renderOrder = 2; g.add(gl);
    crew(g, kind, pr);
    var wheels = [];
    pr.wheels.forEach(function (w) {
      var pivot = new THREE.Group(); pivot.position.copy(w.c);
      var wm = new THREE.Mesh(w.geo, pr.mat); wm.position.copy(w.c).negate(); wm.castShadow = true;
      pivot.add(wm); g.add(pivot);
      pivot.userData.k = 1 / w.r;                 // radians per metre rolled
      wheels.push(pivot);
    });
    g.userData.wheels = wheels;
    g.userData.radius = S.radius;
    if (S.lights) {                                 // the light bar on the roof, flashing when you're wanted
      var geoL = new THREE.BoxGeometry(0.42, 0.12, 0.2), y = pr.top + 0.02;
      var lb1 = new THREE.Mesh(geoL, new THREE.MeshBasicMaterial({ color: 0xff2030 })); lb1.position.set(-0.24, y, 0.55);
      var lb2 = new THREE.Mesh(geoL, new THREE.MeshBasicMaterial({ color: 0x2050ff })); lb2.position.set(0.24, y, 0.55);
      lb1.visible = lb2.visible = false; g.add(lb1); g.add(lb2);
      g.userData.lb1 = lb1; g.userData.lb2 = lb2;
    } else { g.userData.lb1 = g.userData.lb2 = null; }
    if (LVS.Vehicles && LVS.Vehicles.groundShadow) LVS.Vehicles.groundShadow(g, S.shadow[0], S.shadow[1]);
    g.userData.glb = kind;
  }
  function dress(g, kind) {
    if (!SPECS[kind] || !g) return;
    if (protos[kind]) { dressNow(g, kind); return; }
    load(kind);
    if (waiting[kind]) waiting[kind].push(g);
  }
  return { dress: dress, specs: SPECS };
})();
