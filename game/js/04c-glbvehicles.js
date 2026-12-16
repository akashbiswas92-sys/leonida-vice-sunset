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
      wheels: [{ x: -0.671, y: -0.316, r: 0.17, zIn: 0.225, front: true }, { x: 0.554, y: -0.316, r: 0.17, zIn: 0.225 }] },
    // 🚒 the fire engine (assets/world/firetruck.glb, placed from 🏗 World Studio): its cab's dark-teal windows are glass,
    // its wheels painted (black tyres, bright silver rims) so they stand out, red beacons on the cab roof
    fire: { url: "assets/world/firetruck.glb", len: 9, radius: 3.0, shadow: [3.1, 9.4], band: [0.41, 0.69], gz: [0.8, 4.7], glass: "teal", floor: 0.27, wid: 2.9,
      seatZ: 2.7, beacon: [3.25, 2.62], siren: true, paint: { tyre: 0x141414, rim: 0xd9dee4 },
      wheels: [{ x: -0.2275, y: -0.117, r: 0.069, zIn: 0.09, front: true }, { x: 0.245, y: -0.117, r: 0.069, zIn: 0.09 }] }
  };
  // glass, by the window's colour in the model's paint (sRGB 0–1): which texels are see-through
  var GLASS = {
    bus: "(mx < 0.17 && s.g > s.r + 0.025)",
    police: "((s.b > s.r + 0.14 && mx < 0.6) || (mx < 0.36))",
    teal: "(mx < 0.24 && s.b > s.r + 0.04 && s.g > s.r + 0.025)",
    dark: "(mx < 0.2)",
    blue: "(s.b > s.r + 0.1 && s.b >= s.g && mx < 0.75)",
    light: "(min(s.r, min(s.g, s.b)) > 0.55 && s.b >= s.r - 0.02)"
  };
  var protos = {}, waiting = {};

  function load(kind) {
    if (protos[kind] || waiting[kind]) return;
    waiting[kind] = [];
    var S = SPECS[kind];
    LVS.ensureGLTFLoader().then(function () { return S.urlP ? S.urlP() : S.url; }).then(function (url) {
      new THREE.GLTFLoader().load(url, function (gl) {
        var src = null; gl.scene.traverse(function (o) { if (o.isMesh && (!src || o.geometry.attributes.position.count > src.geometry.attributes.position.count)) src = o; });
        if (!src) return;
        if (S.auto) autoWheels(src, S);
        protos[kind] = cut(src, S);
        var q = waiting[kind]; waiting[kind] = null;
        q.forEach(function (g) { dressNow(g, kind); });
      }, null, function (e) { if (window.console) console.warn("GlbVehicles:", kind, e && e.message); });
    });
  }

  // the body and its wheels, in vehicle space (+z forward, y up from the road)
  function cut(src, S) {
    var geo = src.geometry.clone(), P = geo.attributes.position, n = P.count;
    if (S.pre) geo.applyMatrix4(S.pre);              // an upload lying the other way: its length along x first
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
    var m = new THREE.Matrix4().makeRotationY(S.flip ? -Math.PI / 2 : Math.PI / 2);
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
      // the painted tyre ring follows the wheel's own outline (most of its vertices), not the guessed radius
      var ds = [];
      for (var j2 = 0; j2 < W.list.length; j2++) ds.push(Math.hypot(pa.getY(W.list[j2]) - c.y, pa.getZ(W.list[j2]) - c.z));
      ds.sort(function (a2, b2) { return a2 - b2; });
      var rp = ds.length ? ds[Math.floor(ds.length * 0.97)] : W.w.r * K; rp = Math.max(W.w.r * K * 0.6, Math.min(W.w.r * K * 1.3, rp));
      out.wheels.push({ geo: sub(W.list), c: c, r: W.w.r * K, front: W.w.front, mat: S.paint ? wheelPaint(mat, S.paint, c, rp) : mat });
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
    var y0 = (S.band[0] * top).toFixed(3), y1 = (S.band[1] * top).toFixed(3), key = S.glass || (S.lights ? "police" : "bus"), rule = GLASS[key] || GLASS.dark;
    var zr = S.gz ? "  if (vLoc.z < " + S.gz[0].toFixed(3) + " || vLoc.z > " + S.gz[1].toFixed(3) + ") return 0.0;\n" : "";
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLoc;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLoc = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vLoc;\n" +
        "float isGlass(vec3 c) {\n" +
        "  if (vLoc.y < " + y0 + " || vLoc.y > " + y1 + ") return 0.0;\n" +
        zr + "  vec3 s = pow(max(c, vec3(0.0)), vec3(0.4545));\n" +
        "  float mx = max(s.r, max(s.g, s.b));\n" +
        "  return " + rule + " ? 1.0 : 0.0;\n" +
        "}")
        .replace("#include <map_fragment>", "#include <map_fragment>\n" + (glass
          ? "if (isGlass(diffuseColor.rgb) < 0.5) discard;\ndiffuseColor = vec4(0.05, 0.09, 0.1, 0.32);"
          : "if (isGlass(diffuseColor.rgb) > 0.5) discard;"));
    };
    var ck = "glbveh-" + (glass ? "g" : "b") + y0 + y1 + key + zr;
    m.customProgramCacheKey = function () { return ck; };
    return m;
  }

  /* The seats inside (people sit in them: real residents, you; js/04d-traffic.js). Their
     places go on g.userData: driverSeat and seats, in the vehicle's own space. */
  function crew(g, kind, pr) {
    var c = new THREE.Group(); c.name = "crew"; c.position.x = pr.cx;
    var fl = pr.S.floor * pr.top, hip = fl + 0.42, len = pr.S.len, w = pr.wid, seats = [];
    var seat = new THREE.MeshStandardMaterial({ color: kind === "bus" ? 0x2a4f8a : 0x3a3a3a, roughness: 0.8 });
    var seatGeo = new THREE.BoxGeometry(0.42, 0.1, 0.42), backGeo = new THREE.BoxGeometry(0.42, 0.55, 0.08);
    function chair(x, z) { var s = new THREE.Mesh(seatGeo, seat); s.position.set(x, hip - 0.07, z); c.add(s); var b = new THREE.Mesh(backGeo, seat); b.position.set(x, hip + 0.22, z - 0.22); c.add(b); }
    if (kind === "bus") {
      // the driver on the right, rows of seats behind
      var dz = len / 2 - 1.55;
      chair(-w / 2 + 0.55, dz);
      g.userData.driverSeat = { x: pr.cx - w / 2 + 0.55, y: hip, z: dz };
      for (var z = len / 2 - 2.9; z > -len / 2 + 1.1; z -= 0.85) {
        [-1, 1].forEach(function (sd) {
          [0.48, 0.95].forEach(function (off) { var x = sd * (w / 2 - off); chair(x, z); seats.push({ x: pr.cx + x, y: hip, z: z }); });
        });
      }
    } else {
      // the driver on the right, a constable beside
      [[-0.38, true], [0.38, false]].forEach(function (p) {
        var sz = pr.S.seatZ || 0.25;
        chair(p[0] * w / 1.8, sz);
        if (p[1]) g.userData.driverSeat = { x: pr.cx + p[0] * w / 1.8, y: hip, z: sz };
        else seats.push({ x: pr.cx + p[0] * w / 1.8, y: hip, z: sz });
      });
    }
    g.userData.seats = seats;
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
      var wm = new THREE.Mesh(w.geo, w.mat || pr.mat); wm.position.copy(w.c).negate(); wm.castShadow = true;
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
    } else if (S.beacon) {                          // 🚒 red beacons on the cab roof (flash while it's driven: js/04-vehicles.js)
      var geoB = new THREE.CylinderGeometry(0.13, 0.15, 0.2, 12);
      var b1 = new THREE.Mesh(geoB, new THREE.MeshBasicMaterial({ color: 0xff1a1a })); b1.position.set(pr.cx - 0.55, S.beacon[1], S.beacon[0]);
      var b2 = new THREE.Mesh(geoB, new THREE.MeshBasicMaterial({ color: 0xff3a10 })); b2.position.set(pr.cx + 0.55, S.beacon[1], S.beacon[0]);
      b1.visible = b2.visible = false; g.add(b1); g.add(b2);
      g.userData.lb1 = b1; g.userData.lb2 = b2;
    } else { g.userData.lb1 = g.userData.lb2 = null; }
    if (LVS.Vehicles && LVS.Vehicles.groundShadow) LVS.Vehicles.groundShadow(g, S.shadow[0], S.shadow[1]);
    g.userData.glb = kind;
  }
  /* 🎨 the wheels painted so they stand out: the tyre (outer ring) dark rubber, the rim (inner disc)
     bright metal, a darker hub — mixed over the model's own paint. c, r: the wheel's centre and radius. */
  function wheelPaint(src, paint, c, r) {
    var m = src.clone(); m.side = THREE.FrontSide;
    var cy = c.y.toFixed(3), cz = c.z.toFixed(3), rr = r.toFixed(3);
    var t = new THREE.Color(paint.tyre === undefined ? 0x141414 : paint.tyre), q = new THREE.Color(paint.rim === undefined ? 0xd9dee4 : paint.rim);
    var tv = "vec3(" + [t.r, t.g, t.b].map(function (v) { return v.toFixed(3); }).join(",") + ")", qv = "vec3(" + [q.r, q.g, q.b].map(function (v) { return v.toFixed(3); }).join(",") + ")";
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWl;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWl = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWl;")
        .replace("#include <map_fragment>", "#include <map_fragment>\n{ float d = length(vec2(vWl.y - " + cy + ", vWl.z - " + cz + ")) / " + rr + ";\n" +
          "  vec3 tyre = " + tv + " * (0.75 + 0.25 * fract(atan(vWl.y - " + cy + ", vWl.z - " + cz + ") * 3.8197));\n" +
          "  vec3 rim = " + qv + " * (d < 0.22 ? 0.55 : 1.0);\n" +
          "  diffuseColor.rgb = mix(diffuseColor.rgb, d > 0.64 ? tyre : rim, 0.86); }");
      sh.fragmentShader = sh.fragmentShader.replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n{ float d2 = length(vec2(vWl.y - " + cy + ", vWl.z - " + cz + ")) / " + rr + "; roughnessFactor = d2 > 0.64 ? 0.9 : 0.25; }")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n{ float d3 = length(vec2(vWl.y - " + cy + ", vWl.z - " + cz + ")) / " + rr + "; metalnessFactor = d3 > 0.64 ? 0.0 : 0.85; }");
    };
    var ck = "glbwheel-" + cy + cz + rr + tv + qv;
    m.customProgramCacheKey = function () { return ck; };
    return m;
  }

  /* An upload's wheels, found from its shape: the lowest part of each side, front half and back half.
     S.wheelAdj (from 🏗 World Studio) nudges them: [front x, back x, radius] as fractions of the length. */
  function autoWheels(src, S) {
    var geo = src.geometry, P = geo.attributes.position; geo.computeBoundingBox();
    var bb = geo.boundingBox, lenX = bb.max.x - bb.min.x, lenZ = bb.max.z - bb.min.z;
    if (lenZ > lenX && !S.pre) { S.pre = new THREE.Matrix4().makeRotationY(Math.PI / 2); }
    var v = new THREE.Vector3(), lo = [], mnY = 1e9, mxY = -1e9, mnX = 1e9, mxX = -1e9, mxZ = 0;
    for (var i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (S.pre) v.applyMatrix4(S.pre); mnY = Math.min(mnY, v.y); mxY = Math.max(mxY, v.y); mnX = Math.min(mnX, v.x); mxX = Math.max(mxX, v.x); mxZ = Math.max(mxZ, Math.abs(v.z)); }
    var h = mxY - mnY, L = mxX - mnX, cut = mnY + h * 0.3;
    for (var j = 0; j < P.count; j++) { v.fromBufferAttribute(P, j); if (S.pre) v.applyMatrix4(S.pre); if (v.y < cut && Math.abs(v.z) > mxZ * 0.55) lo.push(v.x); }
    var mid = (mnX + mxX) / 2, A = lo.filter(function (x) { return x < mid; }), B = lo.filter(function (x) { return x >= mid; });
    function span(a) { if (!a.length) return null; a.sort(function (p, q) { return p - q; }); return [a[Math.floor(a.length * 0.04)], a[Math.floor(a.length * 0.96)]]; }
    var sa = span(A), sb = span(B), adj = S.wheelAdj || [0, 0, 0];
    var r = Math.min(h * 0.24, sa ? (sa[1] - sa[0]) / 2 : h * 0.2, sb ? (sb[1] - sb[0]) / 2 : h * 0.2) * (1 + adj[2]);
    var fx = (sa ? (sa[0] + sa[1]) / 2 : mnX + L * 0.2) + adj[0] * L, bx = (sb ? (sb[0] + sb[1]) / 2 : mxX - L * 0.2) + adj[1] * L;
    S.wheels = [{ x: fx, y: mnY + r, r: r, zIn: mxZ * 0.5, front: true }, { x: bx, y: mnY + r, r: r, zIn: mxZ * 0.5 }];
    if (S.flip) { S.wheels[0].front = false; S.wheels[1].front = true; }
  }
  // a fresh vehicle body of this kind (its model goes on once loaded)
  function make(kind) { var g = new THREE.Group(); dress(g, kind); return g; }
  // a kind made from an upload (🏗 World Studio): the spec says where its glass and wheels are
  function register(kind, spec) { SPECS[kind] = spec; delete protos[kind]; delete waiting[kind]; }
  function dress(g, kind) {
    if (!SPECS[kind] || !g) return;
    if (protos[kind]) { dressNow(g, kind); return; }
    load(kind);
    if (waiting[kind]) waiting[kind].push(g);
  }
  return { dress: dress, make: make, register: register, specs: SPECS, GLASS: Object.keys(GLASS) };
})();
