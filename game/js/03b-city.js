/* MODULE 3b: THE CITY DISTRICT
   A street grid west of the seafront, reached through the alleys between
   the seafront shops: houses and blocks of flats (with families' rooms:
   living room, kitchen, bathroom, two bedrooms), a row of shops, a
   hospital, a school with a playground, a police station and a park.

   Every building can be walked into. Inside, its roof (and any upper
   floors) lifts away and the camera rises to look down into the rooms.

   Cost control for phones:
   - Walls, floors and fittings of each 60 m stretch of street are merged
     into one mesh per material, so a whole block is a handful of draw calls.
   - Furniture and props are real models (CC0, Poly Haven), drawn as
     instanced meshes, and only those near the player are drawn at all.
   - Colliders go into LVS.Physics' spatial grid.

   LVS.City.places lists every home, shop and facility with its door, for
   the people who will live and work here (next phases). */
LVS.City = (function () {
  var st = null, root = null, PH = null;
  var buildings = [], places = [], mapRects = [];
  var MAT = {}, TILE = {};
  var FLOOR = 0.15;          // plinth (yards, footpaths) top
  var IN_FLOOR = 0.2;        // finished floor inside buildings
  var WALL_H = 3.0;

  /* ------------------------------------------------------------------ */
  /* colours and materials                                               */
  /* ------------------------------------------------------------------ */
  var _c = null;
  function lin(hex) {
    if (!_c) _c = new THREE.Color();
    if (typeof hex === "string") _c.set(hex); else _c.setHex(hex);
    _c.convertSRGBToLinear();
    return [_c.r, _c.g, _c.b];
  }
  function rng(seed) { var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  function makeMaterials() {
    function m(name, opts) { MAT[name] = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.9, metalness: 0 }, opts || {})); MAT[name].name = "city-" + name; MAT[name].userData.mk = name; }
    m("plaster", { roughness: 0.92 });  TILE.plaster = 2.4;
    m("facade", { roughness: 0.95 });   TILE.facade = 3.0;
    m("wood", { roughness: 0.55 });     TILE.wood = 1.6;
    m("terrazzo", { roughness: 0.35 }); TILE.terrazzo = 1.4;
    m("tiles", { roughness: 0.3 });     TILE.tiles = 1.0;
    m("concrete", { roughness: 0.95 }); TILE.concrete = 3.0;
    m("pavers", { roughness: 0.95 });   TILE.pavers = 2.0;
    m("asphalt", { roughness: 0.95 });  TILE.asphalt = 6.0;
    m("grass", { roughness: 1.0 });     TILE.grass = 3.0;
    m("plain", { roughness: 0.6 });     TILE.plain = 1;
    m("metal", { roughness: 0.35, metalness: 0.6 }); TILE.metal = 1;
    m("glass", { roughness: 0.08, metalness: 0.5, envMapIntensity: 1.4 }); TILE.glass = 1;
    m("water", { roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.85 }); TILE.water = 1;
    MAT.facade.polygonOffset = false;
    var tl = new THREE.TextureLoader();
    function tex(mat, file, nfile, aniso) {
      tl.load(file, function (t) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso || 4;
        if (!nfile) { mat.map = t; mat.needsUpdate = true; return; }
        tl.load(nfile, function (n) {
          n.wrapS = n.wrapT = THREE.RepeatWrapping;
          mat.map = t; mat.normalMap = n; mat.normalScale.set(0.7, 0.7); mat.needsUpdate = true;
        }, undefined, function () { mat.map = t; mat.needsUpdate = true; });
      }, undefined, function () {});
    }
    var C = "assets/city/", W = "assets/world/";
    tex(MAT.plaster, C + "plaster_diff.jpg", C + "plaster_nor.jpg");
    tex(MAT.facade, C + "plaster_diff.jpg", C + "plaster_nor.jpg");
    tex(MAT.wood, C + "wood_diff.jpg", C + "wood_nor.jpg", 8);
    tex(MAT.terrazzo, C + "terrazzo_diff.jpg", C + "terrazzo_nor.jpg", 8);
    tex(MAT.tiles, C + "tiles_diff.jpg", C + "tiles_nor.jpg", 8);
    tex(MAT.concrete, W + "concrete_diff.jpg", W + "concrete_nor.jpg");
    tex(MAT.pavers, W + "pavers_diff.jpg", W + "pavers_nor.jpg", 8);
    tex(MAT.asphalt, W + "asphalt_diff.jpg", W + "asphalt_nor.jpg", 8);
    tex(MAT.grass, C + "grass_diff.jpg", C + "grass_nor.jpg", 8);
  }

  /* ------------------------------------------------------------------ */
  /* geometry batches: boxes and cylinders merged per material           */
  /* ------------------------------------------------------------------ */
  function Batch() { this.g = {}; }
  Batch.prototype.arr = function (mk) { return this.g[mk] || (this.g[mk] = { p: [], n: [], u: [], c: [] }); };
  var _v = [0, 0, 0];
  function tri(a, p0, p1, p2, n, col, t) {
    // keep the winding facing the normal
    var ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    var vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    var cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) { var tmp = p1; p1 = p2; p2 = tmp; }
    var ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    [p0, p1, p2].forEach(function (p) {
      a.p.push(p[0], p[1], p[2]); a.n.push(n[0], n[1], n[2]); a.c.push(col[0], col[1], col[2]);
      if (ax >= ay && ax >= az) a.u.push(p[2] / t, p[1] / t);
      else if (ay >= az) a.u.push(p[0] / t, p[2] / t);
      else a.u.push(p[0] / t, p[1] / t);
    });
  }
  function quad(a, p0, p1, p2, p3, n, col, t) { tri(a, p0, p1, p2, n, col, t); tri(a, p0, p2, p3, n, col, t); }
  /* Axis-aligned box. */
  Batch.prototype.box = function (x0, x1, y0, y1, z0, z1, col, mk, opt) {
    if (x1 < x0) { var t1 = x0; x0 = x1; x1 = t1; }
    if (z1 < z0) { var t2 = z0; z0 = z1; z1 = t2; }
    var a = this.arr(mk), c = lin(col), t = TILE[mk] || 1, o = opt || {};
    if (!o.noTop) quad(a, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], c, t);
    if (o.bottom) quad(a, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], c, t);
    if (!o.noSides) {
      quad(a, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], c, t);
      quad(a, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], c, t);
      quad(a, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c, t);
      quad(a, [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1], c, t);
    }
  };
  /* Box transformed by a Matrix4 (for slanted things: slides, roofs). */
  var _m4 = null, _nm = null, _pv = null;
  Batch.prototype.boxM = function (m, sx, sy, sz, col, mk) {
    if (!_nm) { _nm = new THREE.Matrix3(); _pv = new THREE.Vector3(); }
    _nm.getNormalMatrix(m);
    var a = this.arr(mk), c = lin(col), t = TILE[mk] || 1, hx = sx / 2, hy = sy / 2, hz = sz / 2;
    function P(x, y, z) { _pv.set(x, y, z).applyMatrix4(m); return [_pv.x, _pv.y, _pv.z]; }
    function N(x, y, z) { _pv.set(x, y, z).applyMatrix3(_nm).normalize(); return [_pv.x, _pv.y, _pv.z]; }
    var f = [
      [N(1, 0, 0), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), P(hx, -hy, hz)],
      [N(-1, 0, 0), P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz)],
      [N(0, 1, 0), P(-hx, hy, -hz), P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz)],
      [N(0, -1, 0), P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz)],
      [N(0, 0, 1), P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)],
      [N(0, 0, -1), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), P(hx, -hy, -hz)]
    ];
    f.forEach(function (q) { quad(a, q[1], q[2], q[3], q[4], q[0], c, t); });
  };
  /* Vertical cylinder (optional top cap). */
  Batch.prototype.cyl = function (cx, cz, y0, y1, r, col, mk, seg, cap, r1) {
    var a = this.arr(mk), c = lin(col), t = TILE[mk] || 1, n = seg || 10, rt = r1 === undefined ? r : r1;
    for (var i = 0; i < n; i++) {
      var a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, am = (a0 + a1) / 2;
      var nn = [Math.sin(am), 0, Math.cos(am)];
      quad(a, [cx + Math.sin(a0) * r, y0, cz + Math.cos(a0) * r], [cx + Math.sin(a1) * r, y0, cz + Math.cos(a1) * r],
        [cx + Math.sin(a1) * rt, y1, cz + Math.cos(a1) * rt], [cx + Math.sin(a0) * rt, y1, cz + Math.cos(a0) * rt], nn, c, t);
      if (cap !== false) tri(a, [cx, y1, cz], [cx + Math.sin(a0) * rt, y1, cz + Math.cos(a0) * rt], [cx + Math.sin(a1) * rt, y1, cz + Math.cos(a1) * rt], [0, 1, 0], c, t);
    }
  };
  Batch.prototype.geometries = function () {
    var out = [], self = this;
    Object.keys(this.g).forEach(function (mk) {
      var a = self.g[mk]; if (!a.p.length) return;
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(a.p, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(a.n, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(a.u, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(a.c, 3));
      g.computeBoundingSphere(); g.computeBoundingBox();
      out.push({ mk: mk, geo: g });
    });
    return out;
  };
  Batch.prototype.toGroup = function (shadow) {
    var grp = new THREE.Group();
    this.geometries().forEach(function (e) {
      var mesh = new THREE.Mesh(e.geo, MAT[e.mk]);
      mesh.castShadow = shadow !== false && e.mk !== "glass" && e.mk !== "water";
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      grp.add(mesh);
    });
    return grp;
  };

  /* ------------------------------------------------------------------ */
  /* props: real models (instanced, near the player only)                */
  /* ------------------------------------------------------------------ */
  var P = "assets/city/props/";
  // s: scale (number or [x,y,z]); col: [w,d] collider footprint, true = from model; far: draw distance
  var PROPS = {
    sofa:      { file: "sofa_02", col: true },
    armchair:  { file: "ArmChair_01", s: 0.95, col: true },
    coffee:    { file: "modern_coffee_table_01", col: true },
    tv:        { file: "Television_01", s: 1.15 },
    dining:    { file: "dining_table", s: [0.62, 0.86, 0.72], col: true },
    chair:     { file: "painted_wooden_chair_02", s: 0.78 },
    mono:      { file: "plastic_monobloc_chair_01" },
    night:     { file: "painted_wooden_nightstand", s: 0.9 },
    sideboard: { file: "painted_wooden_cabinet", col: true },
    shelf:     { file: "steel_frame_shelves_01", s: 0.09, col: true },
    woodshelf: { file: "painted_wooden_shelves", s: 1.4, col: true },
    stove:     { file: "electric_stove", s: [1.2, 1.05, 0.95], col: true },
    microwave: { file: "vintage_microwave", s: 0.42 },
    desk:      { file: "metal_office_desk", s: [0.72, 0.97, 0.75], col: true },
    ochair:    { file: "modern_arm_chair_01", s: 0.75 },
    sdesk:     { file: "SchoolDesk_01", col: true },
    schair:    { file: "SchoolChair_01" },
    register:  { file: "CashRegister_01", s: 0.55 },
    box:       { file: "cardboard_box_01" },
    crate:     { file: "plastic_crate_02" },
    plant:     { file: "potted_plant_04", s: 3.4 },
    fan:       { file: "ceiling_fan", s: 0.62 },
    clock:     { file: "wall_clock", s: 0.9 },
    frame:     { file: "hanging_picture_frame_01" },
    wetsign:   { file: "WetFloorSign_01" },
    medbox:    { file: "medical_box" },
    roundtable:{ file: "round_wooden_table_02", col: true },
    bench:     { file: "painted_wooden_bench", s: 1.3, col: true, far: 70 },
    lamp:      { file: "street_lamp_01", s: 1.5, far: 90, col: [0.35, 0.35] },
    planter:   { file: "planter_box_01", s: 1.3, col: true, far: 50 },
    pot:       { file: "pot_enamel_01" },
    tree:      { url: "assets/world/tree.glb", far: 55, col: [0.6, 0.6], fit: 7.5 }
  };
  var props = {};   // type -> { def, place: [], subs: [InstancedMesh], cap }
  var propRoot = null, lastRefresh = { x: 1e9, z: 1e9, t: -1 };
  if (LVS.Quality) LVS.Quality.onChange(function () { lastRefresh.t = -1; });   // ⚙ draw distance changed

  function propType(type) {
    if (!props[type]) props[type] = { type: type, def: PROPS[type] || PROC[type] || {}, place: [], subs: [], ready: false };
    return props[type];
  }
  var _q = null, _mm = null, _sv = null, _pp = null;
  /* Place prop `type` at world (x, y, z) facing world yaw (front = +z model). */
  function placeProp(type, x, y, z, yaw, opts) {
    if (!_q) { _q = new THREE.Quaternion(); _sv = new THREE.Vector3(1, 1, 1); _pp = new THREE.Vector3(); }
    var pt = propType(type), o = opts || {};
    var m = new THREE.Matrix4();
    _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    _sv.set(o.sx || 1, o.sy || 1, o.sz || 1);
    m.compose(_pp.set(x, y, z), _q, _sv);
    pt.place.push({ x: x, z: z, m: m, yaw: yaw, col: o.col, bld: o.bld === undefined ? -1 : o.bld, lv: o.lv || 0 });
    if (type === "tree") {            // its simpler stand-ins, further off (they share its matrix)
      propType("treeMid").place.push({ x: x, z: z, m: m, yaw: yaw, col: false, bld: -1 });
    }
  }
  /* Colliders for props, once their size is known (models load async; the
     procedural ones are known at once). */
  function propColliders(pt) {
    var def = pt.def; if (!def.col || !pt.size) return;
    var w = Array.isArray(def.col) ? def.col[0] : pt.size[0], d = Array.isArray(def.col) ? def.col[1] : pt.size[2];
    var cx = Array.isArray(def.col) ? 0 : pt.ctr[0], cz = Array.isArray(def.col) ? 0 : pt.ctr[2];
    pt.place.forEach(function (pl) { pl._col = colFor(pt, pl, w, d, cx, cz); });
  }
  function colFor(pt, pl, w, d, cx, cz) {
    {
      if (pl.col === false || pl.del || pl.walk) return null;
      var sc = pl.s || 1; w *= sc; d *= sc; cx *= sc; cz *= sc;
      var q = Math.round(pl.yaw / (Math.PI / 2)) & 3, c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q];
      var wx = cx * c + cz * s, wz = -cx * s + cz * c;
      var ww = (q & 1) ? d : w, dd = (q & 1) ? w : d;
      return PH.addBox(pl.x + wx, pl.z + wz, ww * 0.92, dd * 0.92, undefined, 0, pl.lv || 0);   // upstairs furniture only blocks upstairs
    }
  }
  /* 🛠 Edit (js/11b-editor.js): one piece of furniture or street prop at a time */
  function propOf(obj, instanceId) {
    var type = obj && obj.userData.propType, pt = type && props[type];
    if (!pt || !pt.map || instanceId === undefined || pt.map[instanceId] === undefined) return null;
    // a far-off tree is the simple stand-in (treeLo) of a real one, placed with it: edit the real tree
    if ((type === "treeLo" || type === "treeMid") && props.tree && props.tree.place[pt.map[instanceId]]) return { type: "tree", i: pt.map[instanceId] };
    return { type: type, i: pt.map[instanceId] };
  }
  function propGet(type, i) {
    var pt = props[type], pl = pt && pt.place[i]; if (!pl) return null;
    var p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); pl.m.decompose(p, q, sc);
    return { x: pl.x, y: p.y, z: pl.z, yaw: pl.yaw, s: pl.s || 1, size: pt.size || [1, 1, 1], ctr: pt.ctr || [0, 0, 0], del: !!pl.del, walk: !!pl.walk };
  }
  function propSet(type, i, e) {
    var pt = props[type], pl = pt && pt.place[i]; if (!pl) return false;
    var g = propGet(type, i), base = pl.base || (pl.base = (function () { var sc = new THREE.Vector3(); pl.m.decompose(new THREE.Vector3(), new THREE.Quaternion(), sc); return [sc.x, sc.y, sc.z]; })());
    if (e.x !== undefined) pl.x = e.x; if (e.z !== undefined) pl.z = e.z; if (e.yaw !== undefined) pl.yaw = e.yaw; if (e.s !== undefined) pl.s = e.s;
    if (e.del !== undefined) pl.del = !!e.del; if (e.walk !== undefined) pl.walk = !!e.walk;
    if (type === "tree") {                            // its far stand-ins move, turn, go with it
      ["treeMid", "treeLo"].forEach(function (k) {
        var lo = props[k] && props[k].place[i];
        if (lo) { lo.x = pl.x; lo.z = pl.z; lo.yaw = pl.yaw; lo.s = pl.s; lo.del = pl.del; }
      });
    }
    var y = e.y !== undefined ? e.y : g.y, s = pl.s || 1;
    pl.m.compose(new THREE.Vector3(pl.x, y, pl.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pl.yaw), new THREE.Vector3(base[0] * s, base[1] * s, base[2] * s));
    if (pl._col) { PH.remove(pl._col); pl._col = null; }
    var def = pt.def;
    if (def.col && pt.size) pl._col = colFor(pt, pl, Array.isArray(def.col) ? def.col[0] : pt.size[0], Array.isArray(def.col) ? def.col[1] : pt.size[2], Array.isArray(def.col) ? 0 : pt.ctr[0], Array.isArray(def.col) ? 0 : pt.ctr[2]);
    lastRefresh.t = -1;
    return true;
  }
  function finishProto(pt, parts) {
    var bb = new THREE.Box3();
    parts.forEach(function (p) { p.geo.computeBoundingBox(); bb.union(p.geo.boundingBox); });
    pt.size = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z];
    pt.ctr = [(bb.max.x + bb.min.x) / 2, 0, (bb.max.z + bb.min.z) / 2];
    var cap = Math.max(1, pt.place.length);
    pt.subs = parts.map(function (p) {
      var im = new THREE.InstancedMesh(p.geo, p.mat, cap);
      im.count = 0; im.frustumCulled = false;
      im.castShadow = !pt.def.noShadow; im.receiveShadow = true;
      im.userData.propType = pt.type;
      propRoot.add(im);
      return im;
    });
    pt.ready = true;
    propColliders(pt);
    lastRefresh.t = -1;
    if (pt.type === "tree") midTree(parts);
  }
  /* 🌳 the real tree, simplified (about a fifth of its 25 k triangles): drawn from where the
     full one stops right out into the haze, so a tree looks like itself all along the street
     (no blob stand-ins popping in and out). Made in the browser by
     meshoptimizer's simplifier (src/three-global.js), once the tree has loaded. */
  function midTree(parts) {
    if (!window.LVSSimplifier || !THREE.BufferGeometryUtils) return;
    window.LVSSimplifier().then(function (S) {
      var out = parts.map(function (p) {
        var m = THREE.BufferGeometryUtils.mergeVertices(p.geo), idx = m.index.array, pos = m.attributes.position.array;
        var tri = S.simplify(new Uint32Array(idx), pos, 3, Math.max(3, Math.floor(idx.length * 0.2 / 3) * 3), 0.03, [])[0];
        if (tri.length >= 3) m.setIndex(new THREE.BufferAttribute(tri, 1));
        return { geo: m, mat: p.mat };
      });
      finishProto(propType("treeMid"), out);
    }).catch(function (e) { if (window.console) console.warn("Mid tree:", e && e.message); });
  }
  /* A non-indexed copy with plain float position / normal / uv, whatever
     packing the file used (interleaved, quantised, normalised). */
  function plainGeometry(src) {
    var idx = src.index, n = idx ? idx.count : src.attributes.position.count;
    var g = new THREE.BufferGeometry();
    [["position", 3], ["normal", 3], ["uv", 2]].forEach(function (an) {
      var a = src.attributes[an[0]]; if (!a) return;
      var out = new Float32Array(n * an[1]);
      for (var i = 0; i < n; i++) {
        var k = idx ? idx.getX(i) : i;
        out[i * an[1]] = a.getX(k); out[i * an[1] + 1] = a.getY(k);
        if (an[1] === 3) out[i * an[1] + 2] = a.getZ(k);
      }
      g.setAttribute(an[0], new THREE.BufferAttribute(out, an[1]));
    });
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  }
  /* Bake a loaded model into one geometry per material, scaled. */
  function bakeModel(scene, def) {
    scene.updateMatrixWorld(true);
    var byMat = new Map();
    scene.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      var g = plainGeometry(o.geometry);
      g.applyMatrix4(o.matrixWorld);
      var mt = o.material;
      if (mt.transparent || /leaves|leaf|foliage/i.test(mt.name || "")) {
        // alpha-clip leaves: correct sorting and leaf-shaped shadows
        mt.transparent = false; mt.alphaTest = 0.45; mt.depthWrite = true; mt.side = THREE.DoubleSide;
      }
      var key = o.material.uuid;
      if (!byMat.has(key)) byMat.set(key, { mat: o.material, list: [] });
      byMat.get(key).list.push(g);
    });
    var s = def.s || 1, sv = Array.isArray(s) ? s : [s, s, s];
    var parts = [];
    byMat.forEach(function (e) {
      var n = 0; e.list.forEach(function (g) { n += g.attributes.position.count; });
      var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), k = 0;
      e.list.forEach(function (g) {
        var c = g.attributes.position.count;
        pos.set(g.attributes.position.array, k * 3);
        if (g.attributes.normal) nor.set(g.attributes.normal.array, k * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array, k * 2);
        k += c;
      });
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geo.scale(sv[0], sv[1], sv[2]);
      var m = e.mat;
      if (m.map) m.map.anisotropy = 4;
      parts.push({ geo: geo, mat: m });
    });
    // the scanned tree comes at its own size: fit it to a sensible height
    if (def.fit) {
      var bb = new THREE.Box3(); parts.forEach(function (p) { p.geo.computeBoundingBox(); bb.union(p.geo.boundingBox); });
      var f = def.fit / Math.max(0.1, bb.max.y - bb.min.y);
      parts.forEach(function (p) { p.geo.scale(f, f, f); p.geo.translate(0, -bb.min.y * f, 0); });
    }
    return parts;
  }
  function loadProps() {
    Object.keys(props).forEach(function (type) {
      var pt = props[type];
      if (pt.def.build) {   // procedural: build now
        var b = new Batch(); pt.def.build(b);
        finishProto(pt, b.geometries().map(function (e) { return { geo: e.geo, mat: MAT[e.mk] }; }));
        return;
      }
    });
    LVS.ensureGLTFLoader().then(function () {
      var loader = new THREE.GLTFLoader();
      Object.keys(props).forEach(function (type) {
        var pt = props[type]; if (pt.def.build || pt.ready || (!pt.def.url && !pt.def.file)) return;   // (treeMid is made from the tree)
        var url = pt.def.url || (P + pt.def.file + ".glb");
        loader.load(url, function (gltf) {
          try { finishProto(pt, bakeModel(gltf.scene, pt.def)); } catch (e) { /* leave it out */ }
        }, undefined, function () {});
      });
    }).catch(function () {});
  }
  /* Fill each type's instanced meshes with the placements near the player. */
  var nearB = {};
  function refreshProps(px, pz) {
    // furniture is only drawn in the building you're in or right next to:
    // walls and roofs hide every other interior
    nearB = {};
    for (var b = 0; b < buildings.length; b++) {
      var B = buildings[b], m = 7;
      if (px > B.minX - m && px < B.maxX + m && pz > B.minZ - m && pz < B.maxZ + m) nearB[B.idx] = true;
    }
    Object.keys(props).forEach(function (type) {
      var pt = props[type]; if (!pt.ready) return;
      var qd = LVS.Quality ? Math.max(0.6, LVS.Quality.draw()) : 1, far = (pt.def.far || 42) * (pt.def.keepFar ? Math.max(0.85, qd) : qd), f2 = far * far, mn = (pt.def.min || 0) * qd, n = 0; pt.map = pt.map || [];   // (near and far scale together: no gaps)
      for (var i = 0; i < pt.place.length; i++) {
        var pl = pt.place[i];
        if (pl.bld >= 0) { if (!nearB[pl.bld]) continue; if (pl.lv && inside && inside.idx === pl.bld && pl.lv > lvShown) continue; }   // upstairs furniture hides with its storey
        else {
          var dx = pl.x - px, dz = pl.z - pz, d2 = dx * dx + dz * dz;
          if (d2 > f2 || (mn && d2 < mn * mn)) continue;
        }
        if (pl.del) continue;
        for (var s = 0; s < pt.subs.length; s++) pt.subs[s].setMatrixAt(n, pl.m);
        pt.map[n] = i;
        n++;
      }
      for (var s2 = 0; s2 < pt.subs.length; s2++) { pt.subs[s2].count = n; pt.subs[s2].instanceMatrix.needsUpdate = true; }
    });
  }

  /* ------------------------------------------------------------------ */
  /* procedural fittings the model library lacks (front = +z)            */
  /* ------------------------------------------------------------------ */
  var PROC = {
    bed: { col: true, build: function (b) {
      b.box(-0.85, 0.85, 0, 0.32, -1.07, 1.07, "#6e4a2f", "wood");
      b.box(-0.8, 0.8, 0.32, 0.56, -1.02, 1.02, "#f1ede4", "plain");
      b.box(-0.82, 0.82, 0.5, 0.6, -0.25, 1.04, "#8d2f3c", "plain");
      b.box(-0.7, -0.08, 0.56, 0.7, -0.98, -0.62, "#fbf8f2", "plain");
      b.box(0.08, 0.7, 0.56, 0.7, -0.98, -0.62, "#fbf8f2", "plain");
      b.box(-0.85, 0.85, 0, 1.15, -1.1, -1.03, "#5d3d26", "wood");
    } },
    single: { col: true, build: function (b) {
      b.box(-0.48, 0.48, 0, 0.3, -1.02, 1.02, "#7b5636", "wood");
      b.box(-0.45, 0.45, 0.3, 0.52, -0.98, 0.98, "#f1ede4", "plain");
      b.box(-0.47, 0.47, 0.46, 0.56, -0.2, 1.0, "#2f6f9f", "plain");
      b.box(-0.36, 0.36, 0.52, 0.65, -0.95, -0.6, "#fbf8f2", "plain");
      b.box(-0.48, 0.48, 0, 0.95, -1.05, -0.99, "#6b4a2f", "wood");
    } },
    wardrobe: { col: true, build: function (b) {
      b.box(-0.8, 0.8, 0, 2.1, -0.3, 0.3, "#8a5d3b", "wood");
      b.box(-0.01, 0.01, 0.05, 2.05, 0.3, 0.31, "#3a2618", "plain");
      b.box(-0.12, -0.06, 0.95, 1.25, 0.3, 0.33, "#c9b37a", "metal");
      b.box(0.06, 0.12, 0.95, 1.25, 0.3, 0.33, "#c9b37a", "metal");
    } },
    fridge: { col: true, build: function (b) {
      b.box(-0.35, 0.35, 0, 1.8, -0.33, 0.33, "#e9ecee", "plain");
      b.box(-0.35, 0.35, 1.18, 1.2, 0.33, 0.34, "#9aa3aa", "plain");
      b.box(0.24, 0.28, 0.75, 1.1, 0.33, 0.38, "#b8bec4", "metal");
      b.box(0.24, 0.28, 1.3, 1.6, 0.33, 0.38, "#b8bec4", "metal");
    } },
    counter: { col: true, build: function (b) {
      b.box(-0.5, 0.5, 0, 0.86, -0.3, 0.27, "#f3f1ea", "plain");
      b.box(-0.5, 0.5, 0.86, 0.9, -0.3, 0.3, "#2c2b2e", "terrazzo");
      b.box(-0.47, -0.02, 0.1, 0.8, 0.27, 0.28, "#e6e2d6", "plain");
      b.box(0.02, 0.47, 0.1, 0.8, 0.27, 0.28, "#e6e2d6", "plain");
    } },
    ksink: { col: true, build: function (b) {
      b.box(-0.5, 0.5, 0, 0.86, -0.3, 0.27, "#f3f1ea", "plain");
      b.box(-0.5, 0.5, 0.86, 0.9, -0.3, -0.22, "#2c2b2e", "terrazzo");
      b.box(-0.5, 0.5, 0.86, 0.9, 0.22, 0.3, "#2c2b2e", "terrazzo");
      b.box(-0.5, -0.3, 0.86, 0.9, -0.22, 0.22, "#2c2b2e", "terrazzo");
      b.box(0.3, 0.5, 0.86, 0.9, -0.22, 0.22, "#2c2b2e", "terrazzo");
      b.box(-0.3, 0.3, 0.7, 0.86, -0.22, 0.22, "#b9c0c6", "metal");
      b.cyl(0, -0.25, 0.9, 1.15, 0.015, "#c0c6cc", "metal", 6);
      b.box(-0.015, 0.015, 1.12, 1.15, -0.25, -0.1, "#c0c6cc", "metal");
    } },
    toilet: { col: [0.45, 0.7], build: function (b) {
      b.cyl(0, 0.08, 0, 0.38, 0.19, "#f7f7f5", "plain", 12, true, 0.22);
      b.box(-0.22, 0.22, 0.38, 0.42, -0.12, 0.3, "#ececea", "plain");
      b.box(-0.2, 0.2, 0.42, 0.8, -0.32, -0.14, "#f7f7f5", "plain");
      b.box(-0.04, 0.04, 0.8, 0.83, -0.25, -0.2, "#c0c6cc", "metal");
    } },
    bsink: { build: function (b) {
      b.cyl(0, -0.05, 0, 0.8, 0.07, "#f4f4f2", "plain", 10);
      b.box(-0.27, 0.27, 0.78, 0.92, -0.22, 0.2, "#f7f7f5", "plain");
      b.box(-0.2, 0.2, 0.86, 0.921, -0.14, 0.13, "#dfe6ea", "plain", { noSides: true });
      b.cyl(0, -0.17, 0.92, 1.05, 0.015, "#c0c6cc", "metal", 6);
      b.box(-0.015, 0.015, 1.02, 1.05, -0.17, -0.06, "#c0c6cc", "metal");
    } },
    shower: { col: false, build: function (b) {
      b.box(-0.47, 0.47, 0, 0.06, -0.47, 0.47, "#f3f3f1", "plain");
      b.box(-0.47, 0.47, 0.06, 2.0, 0.455, 0.47, "#cfe3ee", "glass");
      b.box(0.455, 0.47, 0.06, 2.0, -0.47, 0.1, "#cfe3ee", "glass");
      b.box(0.44, 0.48, 0.06, 2.0, 0.44, 0.48, "#b8bec4", "metal");
      b.cyl(-0.4, -0.4, 0.9, 2.05, 0.018, "#c0c6cc", "metal", 6);
      b.box(-0.42, -0.1, 2.02, 2.05, -0.42, -0.38, "#c0c6cc", "metal");
      b.cyl(-0.12, -0.4, 1.94, 2.0, 0.09, "#d4d9dd", "metal", 10);
      b.cyl(0, 0, 0.06, 0.065, 0.04, "#8a9196", "metal", 8);
    } },
    bucket: { build: function (b) {
      b.cyl(0, 0, 0, 0.3, 0.15, "#2f6fb3", "plain", 12, true, 0.18);
      b.cyl(0, 0, 0.28, 0.285, 0.15, "#9fd0ee", "plain", 12, true);
      b.cyl(0.26, 0.1, 0, 0.12, 0.06, "#e0a32a", "plain", 8, true, 0.07);
    } },
    hospbed: { col: true, build: function (b) {
      [[-0.42, -0.95], [0.42, -0.95], [-0.42, 0.95], [0.42, 0.95]].forEach(function (p) {
        b.cyl(p[0], p[1], 0.04, 0.5, 0.025, "#c9cfd4", "metal", 6);
        b.cyl(p[0], p[1], 0, 0.08, 0.05, "#333", "plain", 8);
      });
      b.box(-0.47, 0.47, 0.48, 0.56, -1.02, 1.02, "#c9cfd4", "metal");
      b.box(-0.44, 0.44, 0.56, 0.72, -0.25, 1.0, "#cfe1ee", "plain");
      var m = new THREE.Matrix4().makeRotationX(0.45); m.setPosition(0, 0.82, -0.6);
      b.boxM(m, 0.88, 0.16, 0.8, "#cfe1ee", "plain");
      var m2 = new THREE.Matrix4().makeRotationX(0.45); m2.setPosition(0, 0.95, -0.72);
      b.boxM(m2, 0.6, 0.12, 0.35, "#ffffff", "plain");
      b.box(-0.47, 0.47, 0.5, 1.15, -1.06, -1.02, "#9fb2bf", "metal");
      b.box(-0.47, 0.47, 0.5, 0.9, 1.02, 1.06, "#9fb2bf", "metal");
      b.box(0.47, 0.5, 0.72, 0.95, -0.6, 0.4, "#c9cfd4", "metal");
      b.box(-0.5, -0.47, 0.72, 0.95, -0.6, 0.4, "#c9cfd4", "metal");
    } },
    drip: { build: function (b) {
      b.cyl(0, 0, 0, 0.04, 0.22, "#444", "plain", 8);
      b.cyl(0, 0, 0.04, 1.9, 0.015, "#c9cfd4", "metal", 6);
      b.box(-0.18, 0.18, 1.86, 1.88, -0.01, 0.01, "#c9cfd4", "metal");
      b.box(0.12, 0.2, 1.6, 1.8, -0.02, 0.02, "#e8f3f8", "glass");
    } },
    blackboard: { build: function (b) {
      b.box(-1.6, 1.6, 0.85, 2.15, 0, 0.05, "#7a5534", "wood");
      b.box(-1.52, 1.52, 0.92, 2.08, 0.05, 0.06, "#1f3b2c", "plain");
      b.box(-1.5, 1.5, 0.86, 0.9, 0.05, 0.14, "#7a5534", "wood");
      b.box(-0.6, -0.4, 0.9, 0.92, 0.08, 0.12, "#f3f3ef", "plain");
    } },
    rack: { col: [1.4, 0.5], build: function (b) {
      b.box(-0.72, -0.68, 0, 1.55, -0.02, 0.02, "#b8bec4", "metal");
      b.box(0.68, 0.72, 0, 1.55, -0.02, 0.02, "#b8bec4", "metal");
      b.box(-0.72, 0.72, 1.5, 1.54, -0.02, 0.02, "#b8bec4", "metal");
      b.box(-0.8, -0.6, 0, 0.03, -0.25, 0.25, "#9aa3aa", "metal");
      b.box(0.6, 0.8, 0, 0.03, -0.25, 0.25, "#9aa3aa", "metal");
      var cols = ["#b03a48", "#2f6f9f", "#e0b23a", "#3a7d44", "#f2efe8", "#6a3d8f", "#e06c2f", "#222"];
      for (var i = 0; i < 8; i++) {
        var x = -0.58 + i * 0.165;
        b.box(x - 0.03, x + 0.03, 0.75 + (i % 3) * 0.08, 1.45, -0.22, 0.22, cols[i], "plain");
      }
    } },
    display: { col: true, build: function (b) {
      b.box(-0.75, 0.75, 0, 0.9, -0.3, 0.3, "#8a5d3b", "wood");
      b.box(-0.75, 0.75, 0.9, 0.92, -0.3, 0.3, "#d9d4c8", "plain");
      b.box(-0.75, 0.75, 0.92, 1.32, -0.3, 0.3, "#e3f0f6", "glass");
      var cols = ["#c98a4a", "#f3d9b0", "#7a3b2e", "#f6c6d0", "#e8c06a"];
      for (var i = 0; i < 10; i++) b.cyl(-0.6 + (i % 5) * 0.3, -0.12 + Math.floor(i / 5) * 0.24, 0.92, 1.0 + (i % 2) * 0.03, 0.09, cols[i % 5], "plain", 8);
    } },
    goods: { build: function (b) {   // products for a steel shelf (same transform)
      var cols = ["#c0392b", "#e67e22", "#f1c40f", "#27ae60", "#2980b9", "#8e44ad", "#ecf0f1", "#d35400", "#16a085"];
      var lv = [0.08, 0.6, 1.12, 1.62], k = 0;
      lv.forEach(function (y, li) {
        for (var x = -0.44; x < 0.42; x += 0.13) {
          k++;
          var h = 0.16 + rng(k * 3 + li) * 0.2, c = cols[(k * 7 + li) % cols.length];
          b.box(x, x + 0.11, y, y + h, -0.17, 0.17, c, "plain");
        }
      });
    } },
    medgoods: { build: function (b) {   // pharmacy stock for a wooden shelf
      var cols = ["#ffffff", "#e8f4f8", "#cfe8d4", "#f8e1e1", "#fff4cc"];
      var lv = [0.08, 0.52, 0.98, 1.42], k = 0;
      lv.forEach(function (y, li) {
        for (var x = -0.3; x < 0.28; x += 0.1) { k++; b.box(x, x + 0.08, y, y + 0.1 + rng(k) * 0.12, 0.05, 0.4, cols[k % 5], "plain"); }
      });
    } },
    produce: { build: function (b) {   // fruit and vegetables in a crate
      var cols = ["#d8491f", "#e8a816", "#6daa2c", "#c8311f", "#7b2d6b", "#f0d04a"];
      for (var i = 0; i < 12; i++) { var x = -0.19 + (i % 4) * 0.125, z = -0.13 + Math.floor(i / 4) * 0.13; b.cyl(x, z, 0.2, 0.29, 0.055, cols[(i * 5) % 6], "plain", 7); }
    } },
    swing: { col: [2.6, 0.6], noShadow: false, build: function (b) {
      [-1.3, 1.3].forEach(function (x) {
        var m = new THREE.Matrix4().makeRotationX(0.25); m.setPosition(x, 1.1, -0.28); b.boxM(m, 0.07, 2.3, 0.07, "#d0402e", "metal");
        var m2 = new THREE.Matrix4().makeRotationX(-0.25); m2.setPosition(x, 1.1, 0.28); b.boxM(m2, 0.07, 2.3, 0.07, "#d0402e", "metal");
      });
      b.box(-1.35, 1.35, 2.15, 2.22, -0.04, 0.04, "#d0402e", "metal");
      [-0.6, 0.6].forEach(function (x) {
        b.box(x - 0.22, x - 0.2, 0.45, 2.15, -0.01, 0.01, "#888", "metal");
        b.box(x + 0.2, x + 0.22, 0.45, 2.15, -0.01, 0.01, "#888", "metal");
        b.box(x - 0.24, x + 0.24, 0.42, 0.47, -0.12, 0.12, "#2f6fb3", "plain");
      });
    } },
    slide: { col: [0.8, 3.0], build: function (b) {
      b.box(-0.35, 0.35, 1.5, 1.56, -1.3, -0.8, "#e0b23a", "plain");
      [-0.35, 0.35].forEach(function (x) {
        b.box(x - 0.03, x + 0.03, 0, 1.56, -1.33, -1.27, "#2f6fb3", "metal");
        b.box(x - 0.03, x + 0.03, 0, 1.56, -0.83, -0.77, "#2f6fb3", "metal");
      });
      for (var y = 0.3; y < 1.5; y += 0.3) b.box(-0.33, 0.33, y, y + 0.04, -1.32, -1.28, "#ccc", "metal");
      var m = new THREE.Matrix4().makeRotationX(0.62); m.setPosition(0, 0.85, 0.25); b.boxM(m, 0.6, 0.05, 2.3, "#d0402e", "plain");
      var m2 = new THREE.Matrix4().makeRotationX(0.62); m2.setPosition(-0.3, 0.92, 0.25); b.boxM(m2, 0.04, 0.16, 2.3, "#d0402e", "plain");
      var m3 = new THREE.Matrix4().makeRotationX(0.62); m3.setPosition(0.3, 0.92, 0.25); b.boxM(m3, 0.04, 0.16, 2.3, "#d0402e", "plain");
    } },
    curtain: { col: [1.2, 1.2], build: function (b) {   // changing booth
      b.box(-0.6, 0.6, 2.0, 2.04, -0.6, 0.6, "#b8bec4", "metal");
      b.box(-0.6, 0.6, 0.1, 2.0, 0.57, 0.6, "#7a2f45", "plain");
      b.box(-0.6, -0.57, 0.1, 2.0, -0.6, 0.6, "#7a2f45", "plain");
      b.box(0.57, 0.6, 0.1, 2.0, -0.6, 0.6, "#7a2f45", "plain");
    } },
    mirror: { build: function (b) {
      b.box(-0.3, 0.3, 1.15, 1.85, 0, 0.03, "#7a5534", "wood");
      b.box(-0.27, 0.27, 1.18, 1.82, 0.03, 0.035, "#dfe8ee", "glass");
    } },
    treeMid: { far: 640, min: 55, noShadow: true, keepFar: true },   // the real tree, simplified (midTree), right out to the haze
    treeLo: { far: 300, min: 170, build: function (b) {   // (old far blob tree: no longer placed, the simplified real tree reaches the haze)
      b.cyl(0, 0, 0, 3.2, 0.22, "#5b4632", "plain", 6, false, 0.16);
      b.cyl(0, 0, 2.6, 4.6, 1.6, "#3f6b2c", "plain", 8, false, 2.6);
      b.cyl(0, 0, 4.6, 6.4, 2.6, "#467833", "plain", 8, true, 1.5);
      b.cyl(0.5, 0.4, 6.0, 7.4, 1.5, "#4d8238", "plain", 7, true, 0.4);
    } },
    tank: { far: 160, build: function (b) {   // black water tank on the roof
      b.cyl(0, 0, 0, 1.1, 0.6, "#1d1f24", "plain", 12, true, 0.62);
      b.cyl(0, 0, 1.1, 1.18, 0.2, "#1d1f24", "plain", 10);
    } },
    bars: { build: function (b) {   // a cell's barred front, 3.6 m
      for (var x = -1.75; x <= 1.76; x += 0.15) b.box(x - 0.012, x + 0.012, 0, 2.6, -0.012, 0.012, "#5a6068", "metal");
      b.box(-1.8, 1.8, 2.55, 2.65, -0.03, 0.03, "#5a6068", "metal");
      b.box(-1.8, 1.8, 1.1, 1.14, -0.02, 0.02, "#5a6068", "metal");
    } },
    cot: { col: true, build: function (b) {   // cell bench
      b.box(-0.4, 0.4, 0.4, 0.46, -0.95, 0.95, "#8a5d3b", "wood");
      b.box(-0.4, 0.4, 0, 0.4, -0.95, -0.85, "#5a6068", "metal");
      b.box(-0.4, 0.4, 0, 0.4, 0.85, 0.95, "#5a6068", "metal");
    } }
  };

  /* ------------------------------------------------------------------ */
  /* buildings                                                           */
  /* ------------------------------------------------------------------ */
  /* A building in its own frame: front at local +z, origin at the centre
     of its footprint on the plinth. rot = quarter turns (1: front faces
     +x / east, 3: faces -x / west). */
  function Bld(x, z, rot, W, D, shell, kind, name) {
    this.x = x; this.z = z; this.rot = rot & 3; this.W = W; this.D = D;
    this.c = [1, 0, -1, 0][this.rot]; this.s = [0, 1, 0, -1][this.rot];
    this.shell = shell; this.roofB = new Batch(); this.kind = kind; this.name = name;
    this.y0 = IN_FLOOR; this.lvB = []; this.curLv = 0;
    this.idx = bldCount++;
  }
  var bldCount = 0;
  Bld.prototype.w = function (lx, lz) { return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c]; };
  Bld.prototype.yaw = function (ly) { return ly + this.rot * Math.PI / 2; };
  Bld.prototype.rect = function (lx0, lx1, lz0, lz1) {
    var a = this.w(lx0, lz0), b = this.w(lx1, lz1);
    return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  };
  /* local box -> world box in a batch (roof: into the roof batch) */
  Bld.prototype.box = function (lx0, lx1, y0, y1, lz0, lz1, col, mk, toRoof, opt) {
    var r = this.rect(lx0, lx1, lz0, lz1);
    (toRoof ? this.roofB : this.shell).box(r[0], r[1], y0, y1, r[2], r[3], col, mk, opt);
    // a storey being built (js/03m-storeys.js): it is also drawn on its own, shown while you're on it
    if (toRoof && this.curLv) (this.lvB[this.curLv] = this.lvB[this.curLv] || new Batch()).box(r[0], r[1], y0, y1, r[2], r[3], col, mk, opt);
  };
  Bld.prototype.solid = function (lx0, lx1, lz0, lz1) { var r = this.rect(lx0, lx1, lz0, lz1); PH.addRect(r[0], r[1], r[2], r[3]); };
  Bld.prototype.prop = function (type, lx, lz, lyaw, ly, opt) {
    var p = this.w(lx, lz), o = Object.assign({ bld: this.idx, lv: this.curLv || 0 }, opt || {});
    placeProp(type, p[0], this.y0 + (ly || 0), p[1], this.yaw(lyaw || 0), o);
  };
  Bld.prototype.floor = function (lx0, lx1, lz0, lz1, mk, col) {
    this.box(lx0, lx1, FLOOR - 0.05, this.y0, lz0, lz1, col, mk);
  };
  /* A wall along local x at lz (or along z at lx when alongZ), from a to b,
     thickness 0.16, in two skins: side +1 (towards +z / +x) and side -1.
     sP/sN: {col, mk}. Openings: {a, b, y0, y1, glass, door}. */
  Bld.prototype.wall = function (alongZ, at, a, b, sP, sN, opens, h, toRoof) {
    var self = this, H = h || WALL_H, y0 = this.y0, T = 0.08;
    opens = (opens || []).slice().sort(function (p, q) { return p.a - q.a; });
    function seg(u0, u1, v0, v1, glass, frame) {
      if (u1 - u0 < 0.005 || v1 - v0 < 0.005) return;
      if (glass) {
        if (alongZ) self.box(at - 0.02, at + 0.02, y0 + v0, y0 + v1, u0, u1, "#9fb9c8", "glass", toRoof);
        else self.box(u0, u1, y0 + v0, y0 + v1, at - 0.02, at + 0.02, "#9fb9c8", "glass", toRoof);
        return;
      }
      var F = frame ? 0.012 : 0;   // frames stand proud of the wall
      [[sP, 0, T + F], [sN, -T - F, 0]].forEach(function (sk) {
        var st2 = sk[0];
        if (alongZ) self.box(at + sk[1], at + sk[2], y0 + v0, y0 + v1, u0, u1, frame || st2.col, frame ? "plain" : st2.mk, toRoof);
        else self.box(u0, u1, y0 + v0, y0 + v1, at + sk[1], at + sk[2], frame || st2.col, frame ? "plain" : st2.mk, toRoof);
      });
    }
    function col(u0, u1) {   // collider for a stretch of wall
      if (u1 - u0 < 0.01 || toRoof) return;
      if (alongZ) self.solid(at - T, at + T, u0, u1); else self.solid(u0, u1, at - T, at + T);
    }
    var u = a, cs = a;
    opens.forEach(function (o) {
      seg(u, o.a, 0, H);
      seg(o.a, o.b, o.y1, H);
      if (o.y0 > 0) seg(o.a, o.b, 0, o.y0);
      // 🚪 doors and the windows of the ground storey open and shut (js/03k-doors.js): their leaves
      // and panes are drawn there, one instanced mesh for the whole city
      var pane = !toRoof && !o.door && o.glass !== false && o.y0 > 0.3 && o.b - o.a <= 2.2;
      if (o.door && !toRoof) (self.doors = self.doors || []).push({ alongZ: alongZ, at: at, a: o.a, b: o.b, h: Math.min(2.15, o.y1) });
      else if (pane) (self.wins = self.wins || []).push({ alongZ: alongZ, at: at, a: o.a, b: o.b, y0: o.y0, y1: o.y1 });
      if (o.glass !== false && !o.door && !pane) seg(o.a, o.b, o.y0, o.y1, true);
      // frame
      if (!o.noFrame) {
        seg(o.a - 0.06, o.a, 0, Math.min(H, o.y1 + 0.06), false, "#f2efe8");
        seg(o.b, o.b + 0.06, 0, Math.min(H, o.y1 + 0.06), false, "#f2efe8");
      }
      if (o.door) { col(cs, o.a); cs = o.b; }
      u = o.b;
    });
    seg(u, b, 0, H);
    col(cs, b);
  };
  /* Open door leaf standing against the wall beside a doorway. */
  /* The way a doorway's leaf swings and its colour (the leaf itself is js/03k-doors.js). */
  Bld.prototype.doorLeaf = function (alongZ, at, a, b, side, col) {
    (this.doors || []).forEach(function (d) { if (d.alongZ === alongZ && Math.abs(d.at - at) < 0.01 && Math.abs(d.a - a) < 0.01) { d.side = side; d.col = col; } });
  };
  /* doors and windows in world space: hinge, which way the leaf runs shut and which way it swings */
  var openings = [];
  Bld.prototype.openings = function (b) {
    var self = this;
    function dir(lx, lz) { return [lx * self.c + lz * self.s, -lx * self.s + lz * self.c]; }
    function one(o, kind) {
      var h = o.alongZ ? self.w(o.at, o.a) : self.w(o.a, o.at), run = o.alongZ ? dir(0, 1) : dir(1, 0);
      var side = o.side || (o.at > 0 ? -1 : 1), sw = o.alongZ ? dir(side, 0) : dir(0, side);
      if (kind === "window") sw = [-sw[0], -sw[1]];                 // windows open out
      openings.push({ kind: kind, b: b, x: h[0], z: h[1], y0: self.y0 + (o.y0 || 0), h: kind === "door" ? o.h : o.y1 - o.y0, w: o.b - o.a,
        yaw: Math.atan2(-run[1], run[0]), swing: (run[0] * sw[1] - run[1] * sw[0]) > 0 ? -1 : 1, col: o.col || "#7a4f2e", front: kind === "door" && Math.abs(Math.abs(o.at) - self.D / 2) < 0.3 });
    }
    (this.doors || []).forEach(function (o) { one(o, "door"); });
    (this.wins || []).forEach(function (o) { one(o, "window"); });
  };
  /* Flat roof slab (+ parapet) at height h, into the roof batch. */
  Bld.prototype.roof = function (h, col, noSides) {
    var W = this.W / 2, D = this.D / 2;
    this.box(-W - 0.1, W + 0.1, this.y0 + h, this.y0 + h + 0.25, -D - 0.1, D + 0.1, col || "#bdb5a8", "concrete", true, { bottom: true });
    var y = this.y0 + h + 0.25, pc = col || "#cfc6b8";
    this.box(-W - 0.1, W + 0.1, y, y + 0.6, D - 0.05, D + 0.1, pc, "facade", true);
    this.box(-W - 0.1, W + 0.1, y, y + 0.6, -D - 0.1, -D + 0.05, pc, "facade", true);
    if (!noSides) {       // (blocks of flats draw these once their stairs are placed: a way out onto the terrace)
      this.box(-W - 0.1, -W + 0.05, y, y + 0.6, -D, D, pc, "facade", true);
      this.box(W - 0.05, W + 0.1, y, y + 0.6, -D, D, pc, "facade", true);
    }
    return y;
  };
  /* Shop / facility signboard over the front (canvas texture). */
  Bld.prototype.sign = function (hindi, eng, bg, fg, lx, ly, lz, w, h, icon) {
    var c = document.createElement("canvas"); c.width = 512; c.height = 128;
    var ctx = c.getContext("2d");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 8; ctx.strokeRect(4, 4, 504, 120);
    var tx = 256;
    if (icon === "cross") {
      ctx.fillStyle = fg === "#ffffff" ? "#ffffff" : "#d81e2c";
      ctx.fillRect(28, 34, 60, 20); ctx.fillRect(48, 14, 20, 60);
      tx = 290;
    }
    ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "700 44px 'Nirmala UI','Noto Sans Devanagari',sans-serif"; ctx.fillText(hindi, tx, 42);
    ctx.font = "800 30px 'Segoe UI',sans-serif"; ctx.fillText(eng, tx, 94);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
    var p = this.w(lx, lz);
    m.position.set(p[0], this.y0 + ly, p[1]); m.rotation.y = this.yaw(0);
    m.userData.noEdit = true;
    root.add(m);
  };
  /* Register: footprint for the indoor check, the plinth floor and the place. */
  Bld.prototype.finish = function (label, door, serves) {
    var r = this.rect(-this.W / 2, this.W / 2, -this.D / 2, this.D / 2);
    PH.addFloor(r[0], r[1], r[2], r[3], this.y0);
    var roof = this.roofB.toGroup(true);
    roof.userData.noEdit = true; roof.visible = false;     // shown only while a neighbour's roof is lifted
    root.add(roof);
    roofChunk(this.x, this.z).push(this.roofB);
    var dp = this.w(door[0], door[1] + 1.2), ip = this.w(door[0], door[1] - 1.5);
    var b = { idx: this.idx, chunk: chunkKey(this.x, this.z), kind: this.kind, name: this.name, label: label, minX: r[0] + 0.1, maxX: r[1] - 0.1, minZ: r[2] + 0.1, maxZ: r[3] - 0.1, roof: roof,
      door: { x: dp[0], z: dp[1] }, inside: { x: ip[0], z: ip[1] }, rooms: this.rooms || [],
      ox: this.x, oz: this.z, c: this.c, s: this.s, rot: this.rot };
    buildings.push(b);
    this.bref = b;
    this.openings(b);
    places.push({ id: this.name, kind: this.kind, label: label, x: dp[0], z: dp[1], inside: b.inside, serves: serves || {}, building: b, rooms: b.rooms });
    mapRects.push({ x0: r[0], x1: r[1], z0: r[2], z1: r[3], col: this.mapCol || "#cbbfa9" });
    return b;
  };
  Bld.prototype.room = function (name, lx0, lx1, lz0, lz1) {
    var c = this.w((lx0 + lx1) / 2, (lz0 + lz1) / 2);
    (this.rooms = this.rooms || []).push({ name: name, x: c[0], z: c[1] });
  };

  /* Wall styles */
  function S(col, mk) { return { col: col, mk: mk || "plaster" }; }
  var FACADES = ["#e7d7b8", "#d9c3b6", "#c9d6c1", "#e3c79d", "#cbbfd6", "#e8ddc9", "#bcd3d9", "#f0d9c4", "#d6e0c4"];
  var ROOMS = ["#f2ead9", "#e9efe6", "#efe4e4", "#e6ebf2", "#f4eedd", "#ece4d3"];

  /* ---------------- a home: living, kitchen, bath, two bedrooms ---------------- */
  /* ---------------- 🏢 upstairs: storeys you walk into, outside stairs and a lift ----------------
     A block of flats has 1–3 storeys over its ground floor. Each is a flat of its own you can walk
     into: a door off the front walkway (to the lift) and one off the stair landing at the side.
     The stairs run up the side in two lanes, one flight per storey, turning at each landing; the
     lift stands at the front corner. Upstairs only that storey's walls, floor and furniture count
     (js/03-physics.js lv); js/03m-storeys.js keeps track of which storey you're on and runs the lift. */
  var pendingStoreys = [], storeys = [];
  function freeAt(r, self) {
    for (var i = 0; i < buildings.length; i++) {
      var o = buildings[i]; if (o === self) continue;
      if (r[0] < o.maxX + 0.5 && r[1] > o.minX - 0.5 && r[2] < o.maxZ + 0.5 && r[3] > o.minZ - 0.5) return false;
    }
    for (var j = 0; j < storeys.length; j++) { var q = storeys[j].area; if (r[0] < q[1] + 0.4 && r[1] > q[0] - 0.4 && r[2] < q[3] + 0.4 && r[3] > q[2] - 0.4) return false; }
    return true;
  }
  function buildStoreys() {
    pendingStoreys.forEach(function (ps) {
      var B = ps.B, b = B.bref, up = ps.upper, ext = ps.ext, inn = ps.liv, sd = 0;
      [1, -1].some(function (k) { if (freeAt(B.rect(6.1 * k, 8.25 * k, -7.1, 8.45), b)) { sd = k; return true; } return false; });
      var open = sd !== 0, X = function (v) { return v * (sd || 1); };
      function sol(x0, x1, z0, z1, lv) { var r = B.rect(x0, x1, z0, z1); PH.addRect(r[0], r[1], r[2], r[3], "building", 0, lv); }
      function flo(x0, x1, z0, z1, y, lv) { var r = B.rect(x0, x1, z0, z1); PH.addFloor(r[0], r[1], r[2], r[3], y, lv); }
      function lvY(L) { return B.y0 + L * WALL_H + 0.02; }
      var wp = B.w(X(6.85), 6), g0 = Math.max(FLOOR, PH.groundY(wp[0], wp[1]));
      // a wall of storey f along local x (at z) or z (at x), two skins, with doorways and windows
      function wall(f, alongZ, at, gaps, wins) {
        var y = B.y0 + f * WALL_H, sg = at > 0 ? 1 : -1, T = 0.08, lo = alongZ ? -7.05 : -6.05, hi = -lo, cuts = [];
        gaps.forEach(function (g) { cuts.push(g); });
        cuts.sort(function (p, q) { return p[0] - q[0]; });
        function piece(u0, u1, v0, v1, solid) {
          if (u1 - u0 < 0.01) return;
          [[ext.col, "facade", 0, T * sg], [inn.col, inn.mk, -T * sg, 0]].forEach(function (sk) {
            if (alongZ) B.box(at + Math.min(sk[2], sk[3]), at + Math.max(sk[2], sk[3]), y + v0, y + v1, u0, u1, sk[0], sk[1], true);
            else B.box(u0, u1, y + v0, y + v1, at + Math.min(sk[2], sk[3]), at + Math.max(sk[2], sk[3]), sk[0], sk[1], true);
          });
          if (solid && open) { if (alongZ) sol(at - T, at + T, u0, u1, f); else sol(u0, u1, at - T, at + T, f); }
        }
        var u = lo;
        cuts.forEach(function (g) { piece(u, g[0], 0.02, WALL_H, true); piece(g[0], g[1], 2.2, WALL_H, false); u = g[1]; });
        piece(u, hi, 0.02, WALL_H, true);
        // windows: dark glass on both faces
        wins.forEach(function (w) {
          [sg * (T + 0.02), -sg * (T + 0.02)].forEach(function (o) {
            if (alongZ) B.box(at + o - 0.02, at + o + 0.02, y + 0.9, y + 2.25, w[0], w[1], "#4b5b66", "glass", true);
            else B.box(w[0], w[1], y + 0.9, y + 2.25, at + o - 0.02, at + o + 0.02, "#4b5b66", "glass", true);
          });
        });
      }
      var wx0 = sd < 0 ? -6.15 : -2.2, wx1 = sd < 0 ? 0.2 : 6.15;       // the front walkway, door to lift
      for (var f = 1; f <= up; f++) {
        var y = B.y0 + f * WALL_H, FY = lvY(f);
        B.curLv = f;
        B.box(-6.05, 6.05, y - 0.12, y + 0.02, -7.05, 7.05, "#d6cfc2", "concrete", true, { bottom: true });
        B.box(-5.9, 5.9, y + 0.02, y + 0.03, -6.9, 6.9, "#c9a27a", "wood", true);
        var land = f % 2 ? [-6.3, -5.3] : [5.3, 6.3];                      // the stair landing's end
        wall(f, false, 7, open ? [[-1.9, -0.9]] : [], [[-5, -3.2], [3, 5]]);
        wall(f, false, -7, [], [[-5, -3.2], [-1.5, 0.5], [3, 5]]);
        wall(f, true, X(6), open ? [land] : [], [[-4.6, -3], [3, 4.6]]);
        wall(f, true, X(-6), [], [[-5, -3], [3, 5]]);
        // the front walkway (a balcony when there's no lift)
        var a0 = open ? wx0 : -2, a1 = open ? wx1 : 2;
        B.box(a0, a1, y - 0.1, y + 0.05, 7.08, 8.25, "#cfc6b8", "concrete", true);
        B.box(a0, a1, y + 0.05, y + 1.0, 8.18, 8.25, "#5a6068", "metal", true);
        if (open) {
          var cap = sd > 0 ? wx0 : wx1;
          B.box(cap - 0.04, cap + 0.04, y + 0.05, y + 1.0, 7.08, 8.25, "#5a6068", "metal", true);
          flo(-6, 6, -7, 7, FY, f);
          flo(wx0, wx1, 7.0, 8.2, FY, f);
          sol(wx0, wx1, 8.18, 8.32, f); sol(cap - 0.1, cap + 0.04 * (sd > 0 ? -1 : 1), 7.08, 8.25, f);
          // a home upstairs: a bedroom at the back behind a half wall, a living room at the front
          B.box(-6, 1.2, y + 0.02, y + WALL_H, -1.08, -0.92, inn.col, inn.mk, true); sol(-6, 1.2, -1.08, -0.92, f);
          var ly = f * WALL_H + 0.02;
          B.prop("bed", X(-3.2), -5.85, 0, ly);
          B.prop("wardrobe", X(-5.65), -2.6, sd > 0 ? Math.PI / 2 : -Math.PI / 2, ly);
          B.prop("sofa", X(-5.45), 3.6, sd > 0 ? Math.PI / 2 : -Math.PI / 2, ly);
          B.prop("coffee", X(-3.9), 3.6, 0, ly);
          B.prop("plant", X(-5.5), 6.5, 0, ly);
          B.prop("fan", -1, 3, 0, ly + WALL_H - 0.02);
        }
        B.curLv = 0;
      }
      // 🏙 the roof terrace: a floor of its own (storey up + 1) inside the parapet
      var roofY = B.y0 + WALL_H * (up + 1) + 0.15, RL = up + 1, PW = B.W / 2, PD = B.D / 2, PC = "#cfc6b8";
      flo(-PW, PW, -PD, PD, roofY, RL);
      sol(-PW - 0.1, PW + 0.1, PD - 0.05, PD + 0.1, RL); sol(-PW - 0.1, PW + 0.1, -PD - 0.1, -PD + 0.05, RL);
      [-1, 1].forEach(function (sg2) {
        var x0 = sg2 > 0 ? PW - 0.05 : -PW - 0.1, x1 = sg2 > 0 ? PW + 0.1 : -PW + 0.05;
        var stairSide = open && sg2 === sd;
        // on the stairs' side, a gap where the top flight lands
        var gap = (up + 1) % 2 === 1 ? [-6.85, -5] : [5, 6.85];
        var runs = stairSide ? [[-PD, gap[0]], [gap[1], PD]] : [[-PD, PD]];
        runs.forEach(function (rn) {
          if (rn[1] - rn[0] < 0.01) return;
          var wr = B.rect(x0, x1, rn[0], rn[1]);
          B.box(x0, x1, roofY, roofY + 0.6, rn[0], rn[1], PC, "facade", true);
          PH.addRect(wr[0], wr[1], wr[2], wr[3], "building", 0, RL);
        });
      });
      if (!open) return;
      // 🪜 the stairs: lane A carries the flights from storeys 0, 2 (front → back), lane B from 1, 3 (back → front),
      // and one more from the top storey up onto the roof terrace
      var axX = B.c === 0, sgn = axX ? B.s : B.c;
      for (var k = 0; k <= up; k++) {
        var lane = k % 2 ? [7.05, 7.95] : [6.15, 7.05], yA = k ? lvY(k) : g0, yB = k === up ? roofY : lvY(k + 1), fwd = !(k % 2), n = 16;
        for (var i = 0; i < n; i++) {
          var t0 = i / n, t1 = (i + 1) / n, z0 = fwd ? 5 - 10 * t0 : -5 + 10 * t0, z1 = fwd ? 5 - 10 * t1 : -5 + 10 * t1, top = yA + (yB - yA) * t1;
          B.box(X(lane[0]), X(lane[1]), top - 0.22, top, z0, z1, "#b9b2a6", "concrete");
        }
        var rr = B.rect(X(lane[0]), X(lane[1]), -5, 5);
        PH.addRamp(rr[0], rr[1], rr[2], rr[3], axX ? "x" : "z", fwd ? -sgn : sgn, yA, yB, k, k + 1, n);
      }
      var topY = roofY;               // the cage and its canopy reach over the flight to the roof
      for (var L = 0; L <= up + 1; L++) {
        var yL = L === up + 1 ? roofY : L ? lvY(L) : g0, back = L % 2 === 1;
        sol(X(7.95), X(8.08), -7.0, 6.95, L);                 // the cage on the outside
        sol(X(7.03), X(7.07), -5, 5, L);                      // between the lanes
        if (L === 0) sol(X(6.15), X(7.05), -5.12, -5.0, 0);   // under the first flight's top
        if (L) {
          var le = back ? [-6.85, -5] : [5, 6.85];
          B.box(X(6.1), X(7.95), yL - 0.22, yL, le[0], le[1], "#b9b2a6", "concrete");
          flo(X(6.0), X(7.95), le[0], le[1], yL, L);
          if (back) { sol(X(6.1), X(8.08), -7.0, -6.85, L); sol(X(6.15), X(7.95), 5.0, 5.12, L); }
          else { sol(X(6.1), X(8.08), 6.85, 6.95, L); sol(X(6.15), X(7.95), -5.12, -5.0, L); }
        }
      }
      // the stairwell's cage, a canopy over it
      B.box(X(7.95), X(8.02), g0, topY + 2.4, -6.95, 6.95, "#4d545c", "metal");
      B.box(X(6.1), X(8.02), topY + 2.4, topY + 2.55, -6.95, 6.95, ext.col, "facade");
      // 🛗 the lift shaft at the front corner, open towards the walkway
      var sx0 = 6.15, sx1 = 7.55, sz0 = 7.05, sz1 = 8.25;
      B.box(X(sx1), X(sx1 + 0.1), g0, topY + 2.7, sz0 - 0.1, sz1 + 0.1, ext.col, "facade");
      B.box(X(sx0), X(sx1), g0, topY + 2.7, sz0 - 0.1, sz0, ext.col, "facade");
      B.box(X(sx0), X(sx1), g0, topY + 2.7, sz1, sz1 + 0.1, ext.col, "facade");
      B.box(X(sx0), X(sx1 + 0.1), topY + 2.7, topY + 2.9, sz0 - 0.1, sz1 + 0.1, "#cfc6b8", "concrete");
      var ys = [g0];
      for (var L2 = 0; L2 <= up; L2++) {
        sol(X(sx1), X(sx1 + 0.1), sz0 - 0.1, sz1 + 0.1, L2); sol(X(sx0), X(sx1), sz0 - 0.1, sz0, L2); sol(X(sx0), X(sx1), sz1, sz1 + 0.1, L2);
        if (L2) { ys.push(lvY(L2)); flo(X(sx0 - 0.1), X(sx1), sz0, sz1, lvY(L2), L2); }
      }
      var cr = B.rect(X(sx0), X(sx1), sz0, sz1), out = B.w(X(sx0 - 0.9), (sz0 + sz1) / 2);
      // the storeys get drawn on their own too, shown up to the one you're on
      b.upper = up; b.levels = [];
      for (var f2 = 1; f2 <= up; f2++) { var gl = B.lvB[f2].toGroup(true); gl.userData.noEdit = true; gl.visible = false; root.add(gl); b.levels[f2] = gl; }
      root.remove(b.roof); b.roof = B.roofB.toGroup(true); b.roof.userData.noEdit = true; b.roof.visible = false; root.add(b.roof);
      storeys.push({ b: b, up: up, sd: sd, area: B.rect(X(6.1), X(8.25), -7.1, 8.45), ys: ys,
        lift: { minX: cr[0], maxX: cr[1], minZ: cr[2], maxZ: cr[3], x: (cr[0] + cr[1]) / 2, z: (cr[2] + cr[3]) / 2, yaw: B.yaw(sd > 0 ? -Math.PI / 2 : Math.PI / 2), out: { x: out[0], z: out[1] } } });
    });
    pendingStoreys = [];
  }

  function buildHome(B, seed, upper) {
    var ext = S(FACADES[seed % FACADES.length], "facade"), r = rng(seed);
    var liv = S(ROOMS[seed % ROOMS.length]), bed = S(ROOMS[(seed + 2) % ROOMS.length]), kit = S("#f6f0dc"), bath = S("#f4f7f8", "tiles");
    var hall = liv;
    B.W = 12; B.D = 14;
    // floors
    B.floor(-6, -2, 1, 7, "wood", "#c9a27a"); B.floor(-2, 2, 1, 7, "wood", "#c9a27a");
    B.floor(2, 6, 1, 7, "wood", "#b98f6a"); B.floor(-6, -2, -7, 1, "terrazzo", "#e8e2d6");
    B.floor(-2, 1, -2.5, 1, "wood", "#c9a27a"); B.floor(-2, 1, -7, -2.5, "tiles", "#dfe9ee");
    B.floor(1, 6, -7, 1, "wood", "#b98f6a");
    B.room("living", -6, 2, 1, 7); B.room("kitchen", -6, -2, -7, 1); B.room("bathroom", -2, 1, -7, -2.5);
    B.room("bedroom", 1, 6, -7, 1); B.room("kids", 2, 6, 1, 7);
    var W1 = { y0: 0.9, y1: 2.25 };
    function win(a, b) { return { a: a, b: b, y0: W1.y0, y1: W1.y1 }; }
    // exterior walls (+ skin outside)
    B.wall(false, 7, -6, 6, ext, liv, [{ a: -2.1, b: -0.9, y0: 0, y1: 2.2, door: true }, win(-5, -3), win(3.2, 5)]);
    B.wall(false, -7, -6, 6, liv, ext, [win(-5, -3.2), { a: -1.2, b: -0.2, y0: 1.7, y1: 2.3 }, win(2.6, 4.6)]);
    B.wall(true, -6, -7, 7, liv, ext, [win(-5.2, -3.6), win(3, 5)]);
    B.wall(true, 6, -7, 7, ext, bed, [win(-5, -3), win(3.2, 5)]);
    // interior walls
    B.wall(false, 1, -6, -2, liv, kit, []);
    B.wall(false, 1, 1, 6, liv, bed, []);
    B.wall(true, -2, -7, -2.5, bath, kit, []);
    B.wall(true, -2, -2.5, 1, hall, kit, [{ a: -1.6, b: -0.6, y0: 0, y1: 2.15, door: true }]);
    B.wall(true, 1, -7, -2.5, bed, bath, []);
    B.wall(true, 1, -2.5, 1, bed, hall, [{ a: -1.6, b: -0.6, y0: 0, y1: 2.15, door: true }]);
    B.wall(false, -2.5, -2, 1, hall, bath, [{ a: -1.0, b: 0.0, y0: 0, y1: 2.15, door: true }]);
    B.wall(true, 2, 1, 7, bed, liv, [{ a: 1.4, b: 2.4, y0: 0, y1: 2.15, door: true }]);
    B.doorLeaf(false, -2.5, -1.0, 0.0, -1, "#e9e4da");
    B.doorLeaf(true, 2, 1.4, 2.4, 1);
    // kitchen backsplash, bathroom mirror line
    B.box(-6, -2, B.y0 + 0.9, B.y0 + 1.6, -6.92, -6.9, "#e9f1f3", "tiles");
    B.box(-5, -1, FLOOR - 0.05, B.y0 + 0.01, 2.5, 5.5, ["#8d2f3c", "#2f5d8d", "#7a6a2f"][seed % 3], "plain", false, { noSides: false });
    // living room
    B.prop("sofa", -5.45, 4, Math.PI / 2);
    B.prop("coffee", -3.9, 4, 0);
    B.prop("sideboard", 1.62, 4, -Math.PI / 2);
    B.prop("tv", 1.62, 4, -Math.PI / 2, 1.18);
    B.prop("armchair", -3.6, 6.35, Math.PI);
    B.prop("plant", -5.6, 6.6, 0);
    B.prop("fan", -2, 4, 0, WALL_H);
    B.prop("frame", -5.93, 4, Math.PI / 2, 1.85);
    // kitchen
    B.prop("counter", -5.5, -6.6, 0); B.prop("ksink", -4.5, -6.6, 0); B.prop("stove", -3.65, -6.62, 0); B.prop("counter", -2.85, -6.6, 0);
    B.prop("microwave", -5.5, -6.65, 0, 0.9);
    B.prop("pot", -3.6, -6.55, 0.3, 0.9);
    B.prop("fridge", -5.62, -5.3, Math.PI / 2);
    B.prop("dining", -4.0, -2.2, 0);
    B.prop("chair", -4.4, -3.0, 0); B.prop("chair", -3.6, -3.0, 0);
    B.prop("chair", -4.4, -1.4, Math.PI); B.prop("chair", -3.6, -1.4, Math.PI);
    B.prop("clock", -5.93, -2.2, Math.PI / 2, 2.2);
    // bathroom
    B.prop("shower", -1.48, -6.45, 0);
    B.prop("toilet", 0.5, -6.55, 0);
    B.prop("bsink", 0.72, -4.1, -Math.PI / 2);
    B.prop("mirror", 0.92, -4.1, -Math.PI / 2);
    B.prop("bucket", -0.4, -6.6, 0);
    // main bedroom
    B.prop("bed", 3.5, -5.85, 0);
    B.prop("night", 2.25, -6.65, 0); B.prop("night", 4.75, -6.65, 0);
    B.prop("wardrobe", 5.65, -2.4, -Math.PI / 2);
    B.prop("fan", 3.5, -3.5, 0, WALL_H);
    B.prop("frame", 3.5, -6.93, 0, 1.9);
    // kids' room
    B.prop("single", 5.45, 4.6, Math.PI);
    B.prop("single", 2.6, 4.9, Math.PI);
    B.prop("sdesk", 4.3, 1.42, 0); B.prop("schair", 4.3, 1.95, Math.PI);
    B.prop("crate", 4.0, 6.6, 0);
    // roof or upper floors
    var top = WALL_H;
    if (upper) {
      // the storeys upstairs, their stairs and lift are built once every building is placed
      // (buildStoreys: the stairs go on whichever side has room)
      pendingStoreys.push({ B: B, upper: upper, ext: ext, seed: seed, liv: liv, bed: bed });
      top = WALL_H * (upper + 1);
      B.box(-6.1, 6.1, B.y0 + top - 0.12, B.y0 + top + 0.02, -7.1, 7.1, "#d6cfc2", "concrete", true);
    }
    var ry = B.roof(top - 0.1, "#cfc6b8", !!upper);
    var tp = B.w(-3.5 + r * 6, -4);   // black water tank on the roof (part of the roof)
    B.roofB.cyl(tp[0], tp[1], ry, ry + 1.1, 0.6, "#1d1f24", "plain", 12, true, 0.62);
    B.roofB.cyl(tp[0], tp[1], ry + 1.1, ry + 1.18, 0.2, "#1d1f24", "plain", 10);
    // front path and step
    B.box(-2.2, -0.8, FLOOR - 0.02, B.y0 - 0.02, 7, 9.5, "#b7aea2", "concrete");
    B.mapCol = upper ? "#b9a98f" : "#cdbd9f";
  }

  /* ---------------- shops ---------------- */
  var SHOPS = {
    grocery:  { hi: "किराना स्टोर", en: "KIRANA STORE", bg: "#c7441c", fg: "#fff2cc", serves: { hunger: 0.8, thirst: 0.6 } },
    cafe:     { hi: "चाय कैफ़े", en: "CHAI CAFE", bg: "#1d3f8f", fg: "#ffe9a8", serves: { thirst: 1.0, social: 0.8, hunger: 0.4 } },
    clothes:  { hi: "फ़ैशन हाउस", en: "FASHION HOUSE", bg: "#7a1f6e", fg: "#ffd98a", serves: { fun: 0.9 } },
    pharmacy: { hi: "मेडिकल स्टोर", en: "MEDICAL STORE", bg: "#15508c", fg: "#ffffff", serves: { rest: 0.4 }, icon: "cross" },
    bakery:   { hi: "बेकरी", en: "BOMBAY BAKERY", bg: "#0f7a4d", fg: "#ffffff", serves: { hunger: 1.0 } }
  };
  function buildShop(B, kind, seed) {
    var d = SHOPS[kind], ext = S(FACADES[(seed + 3) % FACADES.length], "facade"), inn = S(kind === "pharmacy" ? "#f3f6f7" : "#f1e9d8");
    B.W = 10; B.D = 12;
    B.floor(-5, 5, -6, 6, "terrazzo", kind === "cafe" ? "#e6d8c4" : "#eeeae2");
    B.room("shop", -5, 5, -3, 6); B.room("store room", -5, 1, -6, -3); B.room("toilet", 1, 5, -6, -3);
    // glass shopfront with a wide door
    B.wall(false, 6, -5, 5, ext, inn, [{ a: -4.6, b: -1.3, y0: 0.45, y1: 2.6 }, { a: -1.1, b: 1.1, y0: 0, y1: 2.6, door: true }, { a: 1.3, b: 4.6, y0: 0.45, y1: 2.6 }]);
    B.box(-5, 5, B.y0 + 2.6, B.y0 + 3.0, 6.08, 6.4, "#7d858c", "metal");      // rolled-up shutter
    B.wall(false, -6, -5, 5, inn, ext, []);
    B.wall(true, -5, -6, 6, inn, ext, []);
    B.wall(true, 5, -6, 6, ext, inn, []);
    B.wall(false, -3, -5, 5, inn, inn, [{ a: -2.6, b: -1.6, y0: 0, y1: 2.15, door: true }, { a: 2.5, b: 3.5, y0: 0, y1: 2.15, door: true }]);
    B.wall(true, 1, -6, -3, inn, inn, []);
    B.doorLeaf(false, -3, 2.5, 3.5, -1);
    B.prop("toilet", 3, -5.55, 0); B.prop("bsink", 4.6, -4.2, -Math.PI / 2); B.prop("bucket", 1.6, -5.6, 0);
    B.prop("box", -4.5, -5.5, 0.3); B.prop("box", -4.4, -4.9, -0.2); B.prop("box", -3.8, -5.5, 0.1); B.prop("shelf", -1.0, -5.65, 0); B.prop("goods", -1.0, -5.65, 0);
    B.prop("fan", 0, 1.5, 0, WALL_H);
    var sx = kind === "pharmacy" ? 0 : -2.8;
    if (kind === "grocery") {
      [-2, 0.2, 2.4].forEach(function (z) {
        B.prop("shelf", -4.72, z, Math.PI / 2); B.prop("goods", -4.72, z, Math.PI / 2);
        B.prop("shelf", 4.72, z, -Math.PI / 2); B.prop("goods", 4.72, z, -Math.PI / 2);
      });
      B.prop("shelf", 0, -1.2, 0); B.prop("goods", 0, -1.2, 0); B.prop("shelf", 0, -1.2 - 0.02, Math.PI); B.prop("goods", 0, -1.25, Math.PI);
      [[-2.6, 4.9], [-1.9, 4.9], [2.0, 4.9], [2.7, 4.9]].forEach(function (p) { B.prop("crate", p[0], p[1], 0); B.prop("produce", p[0], p[1], 0); });
      B.prop("counter", 3.3, 3.6, -Math.PI / 2); B.prop("counter", 3.3, 2.6, -Math.PI / 2); B.prop("register", 3.3, 3.3, -Math.PI / 2, 0.9);
      B.prop("mono", 4.3, 3.1, -Math.PI / 2);
    } else if (kind === "cafe") {
      [[-2.6, 3.4], [0.2, 3.6], [2.8, 3.4], [-2.4, 0.6], [1.0, 0.6]].forEach(function (p, i) {
        B.prop("roundtable", p[0], p[1], 0);
        B.prop("mono", p[0], p[1] - 0.75, 0); B.prop("mono", p[0], p[1] + 0.75, Math.PI);
        if (i % 2) B.prop("mono", p[0] + 0.75, p[1], -Math.PI / 2);
      });
      B.prop("counter", 3.5, -1.8, Math.PI); B.prop("counter", 4.5, -1.8, Math.PI); B.prop("register", 3.6, -1.9, Math.PI, 0.9);
      B.prop("ksink", 2.5, -1.8, Math.PI); B.prop("pot", 2.6, -1.9, 0, 0.9);
      B.prop("frame", -4.93, 1.8, Math.PI / 2, 1.8); B.prop("clock", 4.93, 1.0, -Math.PI / 2, 2.2);
      B.prop("plant", -4.5, 5.4, 0);
    } else if (kind === "clothes") {
      [[-2.6, 3.2], [-2.6, 1.0], [1.2, 3.2], [1.2, 1.0]].forEach(function (p) { B.prop("rack", p[0], p[1], 0); });
      B.prop("curtain", 4.1, -2.2, 0); B.prop("mirror", 4.93, 1.5, -Math.PI / 2);
      B.prop("mirror", 4.93, 2.3, -Math.PI / 2);
      B.prop("counter", -4.3, -1.6, Math.PI / 2); B.prop("register", -4.3, -1.6, Math.PI / 2, 0.9);
      B.prop("woodshelf", -4.72, 2.0, Math.PI / 2); B.prop("woodshelf", -4.72, 3.0, Math.PI / 2);
      B.prop("plant", 4.5, 5.4, 0);
    } else if (kind === "pharmacy") {
      [-1.5, -0.5, 0.5, 1.5].forEach(function (x) { B.prop("counter", x, 0.6, Math.PI); });
      B.prop("register", 1.2, 0.5, Math.PI, 0.9);
      [-3.8, -2.7, -1.6, 1.6, 2.7, 3.8].forEach(function (x) { B.prop("woodshelf", x, -2.7, 0); B.prop("medgoods", x, -2.7, 0); });
      B.prop("woodshelf", -4.72, 2.5, Math.PI / 2); B.prop("medgoods", -4.72, 2.5, Math.PI / 2);
      B.prop("medbox", 0.3, 0.55, 0.4, 0.9); B.prop("ochair", 0, -0.6, 0);
      B.prop("mono", -3.5, 4.8, Math.PI); B.prop("mono", -2.7, 4.8, Math.PI);
    } else if (kind === "bakery") {
      B.prop("display", -1.2, 1.2, 0); B.prop("display", 0.4, 1.2, 0); B.prop("display", 2.0, 1.2, 0);
      B.prop("counter", 3.6, 1.2, 0); B.prop("register", 3.6, 1.15, 0, 0.9);
      B.prop("woodshelf", -1.2, -2.7, 0); B.prop("woodshelf", 0.4, -2.7, 0); B.prop("woodshelf", 2.0, -2.7, 0);
      B.prop("roundtable", -3.4, 4.0, 0); B.prop("mono", -3.4, 3.25, 0); B.prop("mono", -3.4, 4.75, Math.PI);
      B.prop("stove", 4.2, -2.6, 0);
    }
    B.roof(WALL_H - 0.1);
    B.sign(d.hi, d.en, d.bg, d.fg, 0, 3.55, 6.42, 8.6, 1.5, d.icon);
    B.box(-5, 5, FLOOR - 0.02, B.y0 - 0.02, 6, 7.2, "#b7aea2", "concrete");
    B.mapCol = "#d9a066";
    return d;
  }

  /* ---------------- hospital ---------------- */
  function buildHospital(B) {
    var ext = S("#eef1ee", "facade"), inn = S("#eef5f1"), ward = S("#e3f0ea"), loo = S("#f4f7f8", "tiles");
    B.W = 40; B.D = 18;
    B.floor(-20, 20, -9, 9, "terrazzo", "#eef0ec");
    var win = function (a, b) { return { a: a, b: b, y0: 0.9, y1: 2.3 }; };
    B.wall(false, 9, -20, 20, ext, inn, [win(-18.5, -15.5), win(-13, -10), { a: -6.5, b: -2.2, y0: 0.4, y1: 2.6 }, { a: -2, b: 2, y0: 0, y1: 2.6, door: true }, { a: 2.2, b: 6.5, y0: 0.4, y1: 2.6 }, win(10, 13), win(15.5, 18.5)]);
    B.wall(false, -9, -20, 20, inn, ext, [win(-19, -17), win(-15, -13), win(-11, -9), win(10, 13), win(15, 18)]);
    B.wall(true, -20, -9, 9, inn, ext, [win(-6, -3), win(3, 6)]);
    B.wall(true, 20, -9, 9, ext, inn, [win(-6, -3), win(3, 6)]);
    // wings: corridor z[-1,1]; lobby x[-8,8]
    var dr = function (a) { return { a: a - 0.6, b: a + 0.6, y0: 0, y1: 2.2, door: true }; };
    B.wall(true, -8, -9, 9, inn, ward, [dr(0)]);
    B.wall(true, 8, -9, 9, ward, inn, [dr(0)]);
    B.wall(false, -1, -20, -8, ward, ward, [dr(-18), dr(-14), dr(-10)]);
    B.wall(false, 1, -20, -8, ward, ward, [dr(-17), dr(-11)]);
    B.wall(true, -16, -9, -1, ward, ward, []); B.wall(true, -12, -9, -1, ward, ward, []);
    B.wall(true, -14, 1, 9, ward, ward, []);
    B.wall(false, -1, 8, 20, ward, ward, [dr(14)]);
    B.wall(false, 1, 8, 20, ward, ward, [dr(11), dr(15.5)]);
    B.wall(true, 14, 1, 9, loo, ward, []);
    B.box(14, 20, FLOOR - 0.04, B.y0 + 0.005, 1, 9, "#dfe9ee", "tiles");
    // lobby: reception, waiting seats
    B.box(-3, 3, B.y0, B.y0 + 1.05, -3.4, -2.6, "#e8e2d6", "terrazzo"); B.solid(-3, 3, -3.4, -2.6);
    B.box(-3.05, 3.05, B.y0 + 1.05, B.y0 + 1.1, -3.45, -2.55, "#4a6b8a", "plain");
    B.prop("register", 1.5, -3.0, Math.PI, 1.1); B.prop("ochair", -1, -4.3, Math.PI); B.prop("ochair", 1, -4.3, Math.PI);
    B.prop("medbox", -1.8, -3.0, 0.3, 1.1);
    for (var row = 0; row < 3; row++) for (var k = 0; k < 6; k++) B.prop("mono", -3.75 + k * 1.5, 2 + row * 1.7, Math.PI);
    B.prop("plant", -7.4, 8.3, 0); B.prop("plant", 7.4, 8.3, 0); B.prop("wetsign", 4.5, 0.2, 0.5);
    B.prop("clock", 0, -8.93, 0, 2.4); B.prop("fan", -4, 3, 0, WALL_H); B.prop("fan", 4, 3, 0, WALL_H);
    B.room("reception", -8, 8, -9, 9);
    // left wing: three small wards (back), doctor's office and exam room (front)
    [-18, -14, -10].forEach(function (cx, i) {
      B.prop("hospbed", cx, -7.6, 0); B.prop("night", cx + 1.2, -8.5, 0); B.prop("drip", cx - 0.75, -7.4, 0);
      if (i === 1) B.prop("plant", cx + 1.5, -1.6, 0);
      B.prop("fan", cx, -5, 0, WALL_H);
      B.room("ward", cx - 2, cx + 2, -9, -1);
    });
    B.prop("desk", -17, 5.2, Math.PI); B.prop("ochair", -17, 6.2, Math.PI); B.prop("chair", -17.5, 4.1, 0); B.prop("chair", -16.4, 4.1, 0);
    B.prop("woodshelf", -19.7, 7.0, Math.PI / 2); B.prop("medgoods", -19.7, 7.0, Math.PI / 2); B.prop("frame", -14.07, 5, -Math.PI / 2, 1.8);
    B.room("doctor", -20, -14, 1, 9);
    B.prop("hospbed", -11, 6.5, -Math.PI / 2); B.prop("sideboard", -8.6, 3.5, -Math.PI / 2); B.prop("medbox", -8.6, 3.5, -Math.PI / 2, 1.18); B.prop("drip", -11, 7.9, 0);
    B.room("exam", -14, -8, 1, 9);
    // right wing: big ward (back), pharmacy and toilets (front)
    for (var bi = 0; bi < 5; bi++) { var bx = 9.6 + bi * 2.25; B.prop("hospbed", bx, -7.6, 0); B.prop("drip", bx + 0.75, -8.2, 0); }
    B.prop("fan", 12, -5, 0, WALL_H); B.prop("fan", 17, -5, 0, WALL_H); B.prop("wetsign", 14, -2.5, 1.2);
    B.room("ward", 8, 20, -9, -1);
    [9.5, 10.5, 11.5].forEach(function (x) { B.prop("counter", x, 4.6, Math.PI); });
    B.prop("register", 10.5, 4.5, Math.PI, 0.9);
    [9.5, 11, 12.5].forEach(function (x) { B.prop("woodshelf", x, 8.6, Math.PI); B.prop("medgoods", x, 8.6, Math.PI); });
    B.room("pharmacy", 8, 14, 1, 9);
    B.wall(true, 17, 1, 9, loo, loo, [{ a: 1.3, b: 2.3, y0: 0, y1: 2.15, door: true }]);
    B.prop("toilet", 15.5, 8.5, Math.PI); B.prop("toilet", 18.5, 8.5, Math.PI);
    B.prop("bsink", 14.4, 3, Math.PI / 2); B.prop("bsink", 19.6, 3, -Math.PI / 2);
    B.room("toilets", 14, 20, 1, 9);
    // two storeys: the upper one is closed for now
    var y = B.y0 + WALL_H;
    B.box(-20.05, 20.05, y - 0.12, y + 0.02, -9.05, 9.05, "#dcdcd6", "concrete", true, { bottom: true });
    B.box(-20.05, 20.05, y, y + WALL_H, 8.92, 9.08, ext.col, "facade", true);
    B.box(-20.05, 20.05, y, y + WALL_H, -9.08, -8.92, ext.col, "facade", true);
    B.box(-20.08, -19.92, y, y + WALL_H, -9, 9, ext.col, "facade", true);
    B.box(19.92, 20.08, y, y + WALL_H, -9, 9, ext.col, "facade", true);
    for (var wx = -18; wx <= 16; wx += 4) {
      B.box(wx, wx + 2.4, y + 0.9, y + 2.3, 9.08, 9.12, "#4b5b66", "glass", true);
      B.box(wx, wx + 2.4, y + 0.9, y + 2.3, -9.12, -9.08, "#4b5b66", "glass", true);
    }
    B.box(-20.05, 20.05, y + 1.1, y + 1.3, 9.08, 9.14, "#c62f3a", "plain", true);   // red band
    B.roof(WALL_H * 2 - 0.1, "#e2e2dc");
    B.sign("अस्पताल", "CITY HOSPITAL", "#ffffff", "#c62f3a", 0, 3.6, 9.45, 9, 1.7, "cross");
    B.box(-4, 4, B.y0 + 2.8, B.y0 + 3.0, 9, 11.5, "#dcdcd6", "concrete");       // entrance canopy
    [-3.8, 3.8].forEach(function (x) { B.box(x - 0.12, x + 0.12, FLOOR, B.y0 + 2.8, 11.2, 11.45, "#dcdcd6", "concrete"); B.solid(x - 0.12, x + 0.12, 11.2, 11.45); });
    B.box(-4, 4, FLOOR - 0.02, B.y0 - 0.02, 9, 11.5, "#c7c2b8", "concrete");
    B.mapCol = "#f2f2f2";
  }

  /* ---------------- school ---------------- */
  function buildSchool(B) {
    var ext = S("#f0d49a", "facade"), inn = S("#f6f0dc"), cls = S("#e8efe0");
    B.W = 36; B.D = 16;
    B.floor(-18, 18, -8, 8, "terrazzo", "#e9e2d2");
    var win = function (a, b) { return { a: a, b: b, y0: 0.9, y1: 2.3 }; };
    B.wall(false, 8, -18, 18, ext, inn, [win(-16, -12), win(-9, -5), { a: -1.1, b: 1.1, y0: 0, y1: 2.4, door: true }, win(5, 9), win(12, 16)]);
    B.wall(false, -8, -18, 18, cls, ext, [win(-16, -13), win(-10, -7), win(-4, -1), win(1, 4), win(7, 10), win(13, 16)]);
    B.wall(true, -18, -8, 8, inn, ext, [win(-6, -2)]);
    B.wall(true, 18, -8, 8, ext, inn, [win(-6, -2)]);
    B.wall(false, 4, -18, 18, inn, cls, [{ a: -10.6, b: -9.4, y0: 0, y1: 2.2, door: true }, { a: 1.4, b: 2.6, y0: 0, y1: 2.2, door: true }, { a: 13.4, b: 14.6, y0: 0, y1: 2.2, door: true }]);
    B.wall(true, -6, -8, 4, cls, cls, []); B.wall(true, 6, -8, 4, cls, cls, []);
    B.wall(true, -13, 4, 8, inn, inn, [{ a: 5.4, b: 6.6, y0: 0, y1: 2.2, door: true }]);
    B.room("corridor", -13, 18, 4, 8); B.room("office", -18, -13, 4, 8);
    B.prop("desk", -15.5, 6.2, Math.PI); B.prop("ochair", -15.5, 7.2, Math.PI); B.prop("chair", -15.5, 5.1, 0); B.prop("woodshelf", -17.7, 5.0, Math.PI / 2);
    B.prop("plant", -13.6, 7.4, 0); B.prop("clock", 0, 4.07, Math.PI, 2.4);
    [-12, 0, 12].forEach(function (cx, ci) {
      B.prop("blackboard", cx, -7.92, 0);
      B.prop("desk", cx, -6.3, 0); B.prop("ochair", cx + 0.3, -7.2, 0);
      for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++) {
        var x = cx - 4.2 + c * 2.8, z = -3.8 + r * 2.2;
        B.prop("sdesk", x, z, 0); B.prop("schair", x, z + 0.55, Math.PI);
      }
      B.prop("fan", cx - 2.5, -2, 0, WALL_H); B.prop("fan", cx + 2.5, -2, 0, WALL_H);
      B.prop("frame", cx + 5.93, -3, -Math.PI / 2, 1.8);
      B.room("classroom", cx - 6, cx + 6, -8, 4);
    });
    // toilets at the far end of the corridor
    B.box(14, 18, B.y0 + 0.0, B.y0 + 0.01, 4.1, 8, "#dfe9ee", "tiles");
    var y = B.y0 + WALL_H;
    B.box(-18.05, 18.05, y - 0.12, y + 0.02, -8.05, 8.05, "#dcd6c8", "concrete", true, { bottom: true });
    B.box(-18.05, 18.05, y, y + WALL_H, 7.92, 8.08, ext.col, "facade", true);
    B.box(-18.05, 18.05, y, y + WALL_H, -8.08, -7.92, ext.col, "facade", true);
    B.box(-18.08, -17.92, y, y + WALL_H, -8, 8, ext.col, "facade", true);
    B.box(17.92, 18.08, y, y + WALL_H, -8, 8, ext.col, "facade", true);
    for (var wx = -16; wx <= 14; wx += 3.5) { B.box(wx, wx + 2, y + 0.9, y + 2.3, 8.08, 8.12, "#4b5b66", "glass", true); B.box(wx, wx + 2, y + 0.9, y + 2.3, -8.12, -8.08, "#4b5b66", "glass", true); }
    B.roof(WALL_H * 2 - 0.1, "#d9cdb2");
    B.sign("सरकारी विद्यालय", "CITY PUBLIC SCHOOL", "#7a1f1f", "#fff2cc", 0, 3.5, 8.42, 9, 1.6);
    B.box(-1.5, 1.5, FLOOR - 0.02, B.y0 - 0.02, 8, 10, "#b7aea2", "concrete");
    B.mapCol = "#e8c77a";
  }

  /* ---------------- police station ---------------- */
  function buildPolice(B) {
    var ext = S("#e8e4dc", "facade"), inn = S("#eef0f2");
    B.W = 16; B.D = 14;
    B.floor(-8, 8, -7, 7, "terrazzo", "#dedcd6");
    var win = function (a, b) { return { a: a, b: b, y0: 0.9, y1: 2.2 }; };
    B.wall(false, 7, -8, 8, ext, inn, [win(-7, -5), { a: -3.6, b: -2.4, y0: 0, y1: 2.3, door: true }, win(2, 6)]);
    B.wall(false, -7, -8, 8, inn, ext, [{ a: 5.2, b: 6.8, y0: 1.8, y1: 2.3 }]);
    B.wall(true, -8, -7, 7, inn, ext, [win(2, 5)]);
    B.wall(true, 8, -7, 7, ext, inn, [win(2, 5)]);
    B.wall(true, 0, 0, 7, inn, inn, [{ a: 2.0, b: 3.0, y0: 0, y1: 2.2, door: true }]);
    B.wall(false, 0, -8, 8, inn, inn, [{ a: -6.4, b: -5.4, y0: 0, y1: 2.2, door: true }, { a: 4.6, b: 5.6, y0: 0, y1: 2.2, door: true }]);
    B.wall(true, 4, -7, 0, inn, inn, []);
    // cells: x[-8,-4] and [-4,0] behind bars at z = -2.4 ... corridor z[-2.4, 0]
    B.wall(true, -4, -7, -2.4, inn, inn, []);
    B.wall(true, 0, -7, -2.4, inn, inn, []);
    [-6, -2].forEach(function (cx) {
      B.prop("bars", cx, -2.4, 0); B.solid(cx - 1.95, cx - 0.5, -2.45, -2.35); B.solid(cx + 0.5, cx + 1.95, -2.45, -2.35);
      B.prop("cot", cx - 1.4, -4.9, 0); B.prop("toilet", cx + 1.3, -6.5, 0);
    });
    B.room("cells", -8, 0, -7, -2.4); B.room("lobby", -8, 0, 0, 7); B.room("office", 0, 8, 0, 7); B.room("records", 4, 8, -7, 0);
    // lobby: front desk and a bench
    B.box(-7.6, -4.2, B.y0, B.y0 + 1.05, 2.6, 3.3, "#6b7f99", "plain"); B.solid(-7.6, -4.2, 2.6, 3.3);
    B.prop("register", -5.6, 3.0, Math.PI, 1.05); B.prop("ochair", -5.9, 1.8, Math.PI);
    B.prop("bench", -1.2, 6.4, Math.PI); B.prop("plant", -0.6, 4.6, 0); B.prop("clock", -4, 6.93, Math.PI, 2.3);
    // office
    B.prop("desk", 4, 2.6, 0); B.prop("ochair", 4, 1.8, 0); B.prop("chair", 3.6, 3.6, Math.PI); B.prop("chair", 4.6, 3.6, Math.PI);
    B.prop("desk", 4, 5.6, Math.PI); B.prop("ochair", 4, 6.4, Math.PI);
    B.prop("woodshelf", 7.7, 3, -Math.PI / 2); B.prop("fan", 4, 4, 0, WALL_H); B.prop("fan", -4, 4, 0, WALL_H);
    B.prop("shelf", 6, -6.7, 0); B.prop("box", 6.2, -6.7, 0, 1.0); B.prop("box", 5.0, -6.5, 0.4);
    B.roof(WALL_H - 0.1, "#cfd3d8");
    B.box(-8.05, 8.05, B.y0 + WALL_H + 0.15, B.y0 + WALL_H + 0.35, 7.1, 7.16, "#1d3f8f", "plain", true);
    B.sign("पुलिस स्टेशन", "POLICE STATION", "#1d3f8f", "#ffffff", 0, 3.75, 7.4, 7.5, 1.4);
    B.box(-4, -2, FLOOR - 0.02, B.y0 - 0.02, 7, 9, "#b7aea2", "concrete");
    B.mapCol = "#8fa8d8";
  }

  /* ------------------------------------------------------------------ */
  /* streets                                                             */
  /* ------------------------------------------------------------------ */
  var X_AVE = -39, X_PARK = -95, X_WEST = -147, X_EAST_EDGE = -31, X_WEST_EDGE = -151;
  var CROSS = [-150, -75, 0, 75, 150], Z_MIN = -190, Z_MAX = 190, ROAD = 8, WALK = 3;

  function buildStreets(g) {
    // north-south roads
    [X_AVE, X_PARK, X_WEST].forEach(function (x) {
      g.box(x - ROAD / 2, x + ROAD / 2, -0.06, 0.005, Z_MIN, Z_MAX, "#ffffff", "asphalt", { noSides: true });
      for (var z = Z_MIN + 3; z < Z_MAX; z += 9) {
        if (CROSS.some(function (c) { return Math.abs(z - c) < ROAD / 2 + 1.5; })) continue;
        g.box(x - 0.08, x + 0.08, 0.005, 0.012, z, z + 3.2, "#e6e3d6", "plain", { noSides: true });
      }
      mapRects.push({ x0: x - ROAD / 2, x1: x + ROAD / 2, z0: Z_MIN, z1: Z_MAX, col: "#565a60" });
    });
    // east-west cross streets
    CROSS.forEach(function (c) {
      g.box(X_WEST_EDGE, X_EAST_EDGE - WALK - 1, -0.06, 0.006, c - ROAD / 2, c + ROAD / 2, "#ffffff", "asphalt", { noSides: true });
      for (var x = X_WEST_EDGE + 3; x < X_AVE; x += 9) {
        if ([X_AVE, X_PARK, X_WEST].some(function (r) { return Math.abs(x - r) < ROAD / 2 + 1.5; })) continue;
        g.box(x, x + 3.2, 0.006, 0.013, c - 0.08, c + 0.08, "#e6e3d6", "plain", { noSides: true });
      }
      // zebra crossings at each junction
      [X_AVE, X_PARK, X_WEST].forEach(function (r) {
        for (var k = -3; k <= 3; k++) {
          g.box(r + k * 1.1 - 0.35, r + k * 1.1 + 0.35, 0.006, 0.014, c + ROAD / 2 + 0.2, c + ROAD / 2 + 2.6, "#f1efe6", "plain", { noSides: true });
          g.box(r + k * 1.1 - 0.35, r + k * 1.1 + 0.35, 0.006, 0.014, c - ROAD / 2 - 2.6, c - ROAD / 2 - 0.2, "#f1efe6", "plain", { noSides: true });
        }
      });
      mapRects.push({ x0: X_WEST_EDGE, x1: X_AVE, z0: c - ROAD / 2, z1: c + ROAD / 2, col: "#565a60" });
    });
    // plinths (raised blocks with footpaths round their edge), kerbs
    var colsX = [[X_AVE + ROAD / 2, X_EAST_EDGE], [X_PARK + ROAD / 2, X_AVE - ROAD / 2], [X_WEST + ROAD / 2, X_PARK - ROAD / 2]];
    var zs = [Z_MIN].concat(CROSS.map(function (c) { return c - ROAD / 2; })).concat([Z_MAX]);
    var ze = [];
    for (var i = 0; i < zs.length - 1; i++) ze.push([i === 0 ? Z_MIN : CROSS[i - 1] + ROAD / 2, i < CROSS.length ? CROSS[i] - ROAD / 2 : Z_MAX]);
    colsX.forEach(function (cx, ci) {
      ze.forEach(function (zz) {
        var x0 = cx[0], x1 = cx[1], z0 = zz[0], z1 = zz[1];
        // kerb band (footpath) and the inner yard
        g.box(x0, x1, -0.06, FLOOR, z0, z1, "#ffffff", "pavers", { noTop: ci === 0 ? false : true });
        if (ci > 0) {
          g.box(x0 + WALK, x1 - WALK, FLOOR - 0.001, FLOOR, z0 + WALK, z1 - WALK, "#d8d2c2", "concrete", { noSides: true });
          // footpath tops around the yard
          g.box(x0, x1, FLOOR - 0.001, FLOOR, z0, z0 + WALK, "#ffffff", "pavers", { noSides: true });
          g.box(x0, x1, FLOOR - 0.001, FLOOR, z1 - WALK, z1, "#ffffff", "pavers", { noSides: true });
          g.box(x0, x0 + WALK, FLOOR - 0.001, FLOOR, z0 + WALK, z1 - WALK, "#ffffff", "pavers", { noSides: true });
          g.box(x1 - WALK, x1, FLOOR - 0.001, FLOOR, z0 + WALK, z1 - WALK, "#ffffff", "pavers", { noSides: true });
        }
        PH.addFloor(x0, x1, z0, z1, FLOOR);
        mapRects.push({ x0: x0, x1: x1, z0: z0, z1: z1, col: "#a89f8c" });
      });
    });
    // the alleys between the seafront shops: paved, at road level
    for (var bz = -180; bz < 180; bz += 20) {
      g.box(-31, -18, -0.06, 0.01, bz + 8.1, bz + 11.9, "#ffffff", "pavers", { noSides: true });
    }
    // edge of the district: a low wall with railings at the west and the ends
    g.box(X_WEST_EDGE - 0.5, X_WEST_EDGE, 0, 1.1, Z_MIN, Z_MAX, "#bdb5a8", "concrete");
    PH.addRect(X_WEST_EDGE - 0.5, X_WEST_EDGE, Z_MIN, Z_MAX, "prop", 1.1);         // 1.1 m: jump it, or ✋ CLIMB OVER (js/11e-climb.js)
    [Z_MIN - 0.5, Z_MAX].forEach(function (z) {
      g.box(X_WEST_EDGE - 0.5, X_EAST_EDGE, 0, 1.1, z, z + 0.5, "#bdb5a8", "concrete");
      PH.addRect(X_WEST_EDGE - 0.5, X_EAST_EDGE, z, z + 0.5, "prop", 1.1);
    });
    // street trees and lamps along the footpaths
    var k = 0;
    colsX.forEach(function (cx, ci) {
      ze.forEach(function (zz) {
        for (var z = zz[0] + 6; z < zz[1] - 4; z += 15) {
          k++;
          if (ci === 0) { placeProp(k % 2 ? "tree" : "lamp", cx[0] + 1.2, FLOOR, z, -Math.PI / 2); continue; }
          placeProp(k % 2 ? "tree" : "lamp", cx[0] + 1.2, FLOOR, z, -Math.PI / 2);
          placeProp(k % 2 ? "lamp" : "tree", cx[1] - 1.2, FLOOR, z + 7, Math.PI / 2);
        }
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* park and playground                                                 */
  /* ------------------------------------------------------------------ */
  function buildPark(g, x0, x1, z0, z1, label) {
    g.box(x0, x1, FLOOR, FLOOR + 0.02, z0, z1, "#ffffff", "grass", { noSides: true });
    var cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    g.box(cx - 1.2, cx + 1.2, FLOOR + 0.02, FLOOR + 0.03, z0, z1, "#ffffff", "pavers", { noSides: true });
    g.box(x0, x1, FLOOR + 0.02, FLOOR + 0.03, cz - 1.2, cz + 1.2, "#ffffff", "pavers", { noSides: true });
    // fountain
    g.cyl(cx, cz, FLOOR, FLOOR + 0.5, 3.2, "#c9c2b4", "concrete", 20);
    g.cyl(cx, cz, FLOOR + 0.5, FLOOR + 0.52, 2.9, "#5fb3c9", "water", 20);
    g.cyl(cx, cz, FLOOR + 0.5, FLOOR + 1.6, 0.35, "#c9c2b4", "concrete", 10);
    g.cyl(cx, cz, FLOOR + 1.6, FLOOR + 1.75, 0.9, "#c9c2b4", "concrete", 12);
    PH.addCircle(cx, cz, 3.2);
    // benches round the fountain, trees, a playground
    [[0, -5], [0, 5], [-5, 0], [5, 0]].forEach(function (p, i) {
      placeProp("bench", cx + p[0] + (p[0] ? 0 : 2.4), FLOOR, cz + p[1] + (p[1] ? 0 : 2.4), Math.atan2(-p[0], -p[1]));
    });
    for (var i = 0; i < 16; i++) {
      var tx = x0 + 3 + rng(i * 3.1) * (x1 - x0 - 6), tz = z0 + 3 + rng(i * 7.7) * (z1 - z0 - 6);
      if (Math.abs(tx - cx) < 4.5 || Math.abs(tz - cz) < 4.5) continue;
      placeProp("tree", tx, FLOOR, tz, rng(i) * 6);
    }
    var px = x0 + (x1 - x0) * 0.25, pz = z0 + (z1 - z0) * 0.25;
    g.box(px - 6, px + 6, FLOOR + 0.02, FLOOR + 0.04, pz - 5, pz + 5, "#d9b38c", "plain", { noSides: true });
    placeProp("swing", px - 2.5, FLOOR, pz - 1.5, 0);
    placeProp("slide", px + 3, FLOOR, pz, Math.PI / 2);
    placeProp("bench", px, FLOOR, pz + 4.2, Math.PI);
    places.push({ id: "park", kind: "park", label: label || "Shivaji Park", x: cx + 1.5, z: cz + 5, serves: { fun: 1.0, rest: 0.6, social: 0.5 } });
    mapRects.push({ x0: x0, x1: x1, z0: z0, z1: z1, col: "#7fae5e" });
  }
  function buildPlayground(g, x0, x1, z0, z1) {
    g.box(x0, x1, FLOOR, FLOOR + 0.02, z0, z1, "#c9a27a", "plain", { noSides: true });
    var cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // basketball court lines
    g.box(cx - 0.05, cx + 0.05, FLOOR + 0.02, FLOOR + 0.03, z0 + 1, z1 - 1, "#f4f1e6", "plain", { noSides: true });
    g.box(x0 + 1, x1 - 1, FLOOR + 0.02, FLOOR + 0.03, z0 + 1, z0 + 1.1, "#f4f1e6", "plain", { noSides: true });
    g.box(x0 + 1, x1 - 1, FLOOR + 0.02, FLOOR + 0.03, z1 - 1.1, z1 - 1, "#f4f1e6", "plain", { noSides: true });
    placeProp("swing", cx, FLOOR, z0 + 2.5, 0);
    placeProp("slide", cx, FLOOR, z1 - 3, Math.PI);
    placeProp("bench", x0 + 1.5, FLOOR, cz, Math.PI / 2);
    mapRects.push({ x0: x0, x1: x1, z0: z0, z1: z1, col: "#c9a27a" });
  }

  /* ------------------------------------------------------------------ */
  /* lay out the district                                                */
  /* ------------------------------------------------------------------ */
  var shellBatches = {}, roofBatches = {}, roofMeshes = {};
  function chunkKey(x, z) { return Math.floor(x / 40) + ":" + Math.floor(z / 60); }
  function shellFor(x, z) {
    var key = chunkKey(x, z);
    return shellBatches[key] || (shellBatches[key] = new Batch());
  }
  function roofChunk(x, z) { var k = chunkKey(x, z); return roofBatches[k] || (roofBatches[k] = []); }
  /* All roofs of a chunk merged into one mesh per material. */
  function mergeRoofs(list) {
    var m = new Batch();
    list.forEach(function (rb) {
      Object.keys(rb.g).forEach(function (mk) {
        var a = rb.g[mk], d = m.arr(mk);
        Array.prototype.push.apply(d.p, a.p); Array.prototype.push.apply(d.n, a.n);
        Array.prototype.push.apply(d.u, a.u); Array.prototype.push.apply(d.c, a.c);
      });
    });
    return m.toGroup(true);
  }

  var STREET = { [-39]: "Marine Lines Road", [-95]: "Park Road", [-147]: "West Road" };
  function layout(g) {
    // rows: x range of the lots and which way their fronts face
    var ROWS = [
      { id: "AE", x0: -67, x1: -46, rot: 1, street: X_AVE },
      { id: "AW", x0: -88, x1: -67, rot: 3, street: X_PARK },
      { id: "BE", x0: -121, x1: -102, rot: 1, street: X_PARK },
      { id: "BW", x0: -140, x1: -121, rot: 3, street: X_WEST }
    ];
    var BLOCKS = [[-187, -157], [-143, -82], [-68, -7], [7, 68], [82, 143], [157, 187]];
    var homeN = 0, shopN = 0;
    ROWS.forEach(function (row, ri) {
      BLOCKS.forEach(function (bl, bi) {
        var z0 = bl[0], z1 = bl[1];
        var front = row.rot === 1 ? row.x1 - 3 : row.x0 + 3;     // front wall line
        var sgn = row.rot === 1 ? -1 : 1;                        // inward
        function at(D) { return front + sgn * D / 2; }
        var shellB = shellFor((row.x0 + row.x1) / 2, (z0 + z1) / 2);
        // special lots
        if (row.id === "AE" && bi === 3) {
          var H = new Bld(at(18), (z0 + z1) / 2, row.rot, 40, 18, shellB, "hospital", "hospital");
          buildHospital(H); H.finish("City Hospital", [0, 9], { rest: 1.0, health: 1.0 });
          return;
        }
        if (row.id === "AW" && bi === 2) {
          var Sc = new Bld(at(16), z0 + 19, row.rot, 36, 16, shellB, "school", "school");
          buildSchool(Sc); Sc.finish("City Public School", [0, 8], { learn: 1.0, social: 0.6 });
          buildPlayground(g, Math.min(row.x0, row.x1) + 2, Math.max(row.x0, row.x1) - 2, z0 + 39, z1 - 1);
          return;
        }
        if ((row.id === "BE" || row.id === "BW") && bi === 3) {
          if (row.id === "BE") buildPark(g, -143 + WALK, -99 - WALK, z0 + 0, z1 - 0, "Shivaji Park");
          return;
        }
        if (row.id === "AE" && (bi === 2 || bi === 4)) {
          var kinds = bi === 2 ? ["grocery", "cafe", "clothes", "pharmacy", "bakery"] : ["bakery", "pharmacy", "grocery", "cafe", "clothes"];
          kinds.forEach(function (k, i) {
            var bz = z0 + 6 + i * 12;
            var Sh = new Bld(at(12), bz, row.rot, 10, 12, shellB, "shop", "shop-" + k + "-" + (++shopN));
            var d = buildShop(Sh, k, shopN);
            Sh.finish(d.en.charAt(0) + d.en.slice(1).toLowerCase(), [0, 6], d.serves);
            places[places.length - 1].shop = k;
          });
          return;
        }
        // homes: houses and blocks of flats, ~15 m apart
        var n = Math.floor((z1 - z0) / 15), step = (z1 - z0) / n;
        for (var i = 0; i < n; i++) {
          var bz2 = z0 + step * (i + 0.5);
          if (row.id === "AE" && bi === 1 && i === 0) {
            var Po = new Bld(at(14), bz2, row.rot, 16, 14, shellB, "police", "police");
            buildPolice(Po); Po.finish("Police Station", [-3, 7], { safety: 1.0 });
            continue;
          }
          homeN++;
          var seed = homeN * 7 + ri * 3 + bi;
          var floorsUp = (rng(seed * 1.7) < 0.4) ? 1 + Math.floor(rng(seed * 2.3) * 3) : 0;
          var Hm = new Bld(at(14), bz2, row.rot, 12, 14, shellB, floorsUp ? "flat" : "house", "home-" + homeN);
          buildHome(Hm, seed, floorsUp);
          Hm.finish((floorsUp ? "Flat " : "House ") + homeN + ", " + (STREET[row.street] || "Road"), [-1.5, 7], { rest: 1.0, hunger: 0.8, hygiene: 1.0, sleep: 1.0 });
          // a garden wall and gate in front of houses
          if (!floorsUp) {
            var yw = Hm.rect(-6.5, 6.5, 9.6, 9.8);
            var gate = Hm.rect(-2.4, -0.6, 9.6, 9.8);
            if (row.rot === 1 || row.rot === 3) {
              shellB.box(yw[0], yw[1], FLOOR, FLOOR + 0.9, yw[2], gate[2], FACADES[seed % FACADES.length], "facade");
              shellB.box(yw[0], yw[1], FLOOR, FLOOR + 0.9, gate[3], yw[3], FACADES[seed % FACADES.length], "facade");
              PH.addRect(yw[0], yw[1], yw[2], gate[2]); PH.addRect(yw[0], yw[1], gate[3], yw[3]);
            }
            var pl = Hm.w(4.5, 8.6); placeProp("planter", pl[0], FLOOR, pl[1], Hm.yaw(0));
          }
        }
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* build / update                                                      */
  /* ------------------------------------------------------------------ */
  var inside = null, lvShown = 0;

  function build(scene, state) {
    st = state; PH = LVS.Physics;
    makeMaterials();
    root = new THREE.Group(); root.name = "city"; root.userData.noEdit = true;
    propRoot = new THREE.Group(); propRoot.userData.noEdit = true; root.add(propRoot);
    scene.add(root);
    // PROC types must be known before placement
    Object.keys(PROC).forEach(function (k) { PROC[k].far = PROC[k].far || 42; });
    var ground = new Batch();
    buildStreets(ground);
    layout(ground);
    buildStoreys();
    var gg = ground.toGroup(false); gg.children.forEach(function (m) { m.castShadow = false; });
    root.add(gg);
    Object.keys(shellBatches).forEach(function (k) {
      var grp = shellBatches[k].toGroup(true); grp.userData.noEdit = true; root.add(grp);
    });
    Object.keys(roofBatches).forEach(function (k) {
      var grp = mergeRoofs(roofBatches[k]); grp.userData.noEdit = true; root.add(grp);
      roofMeshes[k] = grp;
    });
    loadProps();
    st.city = { buildings: buildings, places: places };
  }

  function buildingAt(x, z) {
    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return b;
    }
    return null;
  }

  function update(dt, state) {
    if (!root) return;
    var p = state.player;
    var px = p.inVehicle ? p.inVehicle.mesh.position.x : p.x, pz = p.inVehicle ? p.inVehicle.mesh.position.z : p.z;
    var fc = state.focus;                 // watching someone (js/06c-cast.js): their building opens up
    if (fc) { px = fc.x; pz = fc.z; }
    // roofs lift off the building you're in
    var b = p.inVehicle && !fc ? null : buildingAt(px, pz), lvNow = fc ? (fc.lv || 0) : (p.lv || 0);
    if (b !== inside || lvNow !== lvShown) {
      // 🏢 upstairs: the storeys up to the one you're on are drawn, the rest lift away with the roof
      if (inside && inside.levels) inside.levels.forEach(function (g) { if (g) g.visible = false; });
      if (b && b.levels) b.levels.forEach(function (g, f) { if (g) g.visible = f <= lvNow; });
      if (b === inside) { lvShown = lvNow; lastRefresh.t = -1; }
    }
    // up on the roof terrace: its roof is the floor under your feet
    if (b && b.upper && b.roof && b === inside) b.roof.visible = lvNow > b.upper;
    if (b !== inside) {
      lvShown = lvNow;
      // the chunk's merged roofs give way to each building's own roof,
      // all but the one you're in
      if (inside) {
        roofMeshes[inside.chunk].visible = true;
        buildings.forEach(function (o) { if (o.chunk === inside.chunk) o.roof.visible = false; });
      }
      if (b) {
        roofMeshes[b.chunk].visible = false;
        buildings.forEach(function (o) { if (o.chunk === b.chunk) o.roof.visible = o !== b; });
      }
      inside = b;
      lastRefresh.t = -1;
      if (b && !fc) window.showToast && window.showToast("🏠 " + b.label, 1400);
    }
    // props near the player
    var dx = px - lastRefresh.x, dz = pz - lastRefresh.z;
    if (lastRefresh.t < 0 || dx * dx + dz * dz > 9 || state.elapsed - lastRefresh.t > 2) {
      lastRefresh.x = px; lastRefresh.z = pz; lastRefresh.t = state.elapsed;
      refreshProps(px, pz);
    }
  }

  /* ✋ the same USE button as the restaurants (js/03p-civic.js) for the city's own furniture:
     🪑 sit on any chair, sofa, bench or swing, 🛏 lie back on a bed, 🚽 use a toilet,
     🚿 take a shower (dressed: you just freshen up), 🚰 wash at a sink, 🍎 pick fruit at a crate */
  var USE = {
    sofa: { l: "🛋 SIT", h: 0.45, pose: "tv", spread: true }, armchair: { l: "🪑 SIT", h: 0.45, pose: "tv" },
    chair: { l: "🪑 SIT", h: 0.47, pose: "eat" }, mono: { l: "🪑 SIT", h: 0.44, pose: "tv" }, ochair: { l: "🪑 SIT", h: 0.5, pose: "study" },
    schair: { l: "🪑 SIT", h: 0.44, pose: "study" }, bench: { l: "🪑 SIT", h: 0.45, pose: "tv", spread: true },
    swing: { l: "🪑 SWING", h: 0.5, pose: "ride" }, cot: { l: "🪑 SIT", h: 0.46, pose: "tv", spread: true },
    bed: { l: "🛏 REST", h: 0.6, pose: "tv", spread: true, rest: true }, single: { l: "🛏 REST", h: 0.6, pose: "tv", rest: true },
    hospbed: { l: "🛏 REST", h: 0.7, pose: "tv", rest: true },
    toilet: { l: "🚽 USE TOILET", h: 0.42, pose: "tv", dur: 6, msg: "🚽 …", done: "🚽 Done — wash your hands!", feed: { bladder: 60, hygiene: -5 } },
    shower: { l: "🚿 SHOWER", h: 0, inside: true, pose: "shower", dur: 8, msg: "🚿 Splashing water…", done: "🚿 Fresh and clean", feed: { hygiene: 60 } },
    bsink: { l: "🚰 WASH HANDS", h: 0, pose: "wash", dur: 3, done: "🧼 Clean hands", feed: { hygiene: 15 } },
    ksink: { l: "🚰 WASH UP", h: 0, pose: "wash", dur: 4, done: "🧽 All washed up", feed: { hygiene: 5 } },
    bucket: { l: "🪣 WASH", h: 0, pose: "wash", dur: 4, done: "💧 Splashed some water on your face", feed: { hygiene: 15 } },
    produce: { l: "🍎 PICK FRUIT · ₹20", h: 0, pose: "counter", dur: 2.5, price: 20, done: "🍎 A crunchy fresh fruit — ₹20", feed: { food: 15, water: 5 } },
    fridge: { l: "🥤 TAKE A DRINK", h: 0, pose: "counter", dur: 2.5, done: "🥤 A cold drink from the fridge", feed: { water: 25 } }
  };
    // +1 if the model's backrest is at its local +z, -1 at -z, 0 if it has none to speak of
  function backSide(pt) {
    if (!pt || pt._bk !== undefined) return pt ? pt._bk : 0;
    var maxY = -1e9, minY = 1e9, pts = [];
    (pt.subs || []).forEach(function (im) {
      var a = im.geometry && im.geometry.attributes.position; if (!a) return;
      for (var i = 0; i < a.count; i += Math.max(1, Math.floor(a.count / 3000))) { var y = a.getY(i); pts.push(y, a.getZ(i)); if (y > maxY) maxY = y; if (y < minY) minY = y; }
    });
    var cut = minY + (maxY - minY) * 0.72, sz = 0, n = 0, zmin = 1e9, zmax = -1e9;
    for (var k = 0; k < pts.length; k += 2) { var z = pts[k + 1]; if (z < zmin) zmin = z; if (z > zmax) zmax = z; if (pts[k] > cut) { sz += z; n++; } }
    var mid = (zmin + zmax) / 2, half = (zmax - zmin) / 2 || 1, m = n ? (sz / n - mid) / half : 0;
    pt._bk = m > 0.25 ? 1 : m < -0.25 ? -1 : 0;
    return pt._bk;
  }
  function nearUse(p, best) {
    if (!p || p.inVehicle || p.swim) return null;
    var lv = p.lv || 0, hit = null, bd = Math.min(best, 1.4);
    Object.keys(USE).forEach(function (type) {
      var pt = props[type]; if (!pt || !pt.ready) return;
      for (var i = 0; i < pt.place.length; i++) {
        var pl = pt.place[i]; if (pl.del) continue;
        if (pl.bld >= 0 && (!nearB[pl.bld] || (pl.lv || 0) !== lv)) continue;
        var dx = p.x - pl.x, dz = p.z - pl.z; if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
        var py = pl.m.elements[13]; if (Math.abs(py - p.y) > 1.2) continue;
        // the nearest edge of its footprint, not its middle: a long sofa or bed is sat on anywhere
        var c = Math.cos(pl.yaw), sn = Math.sin(pl.yaw), lx = dx * c - dz * sn, lz = dx * sn + dz * c;
        var sz = pt.size || [1, 1, 1], sc = pl.s || 1, hx = sz[0] * sc / 2, hz = sz[2] * sc / 2;
        var ex = Math.max(0, Math.abs(lx) - hx), ez = Math.max(0, Math.abs(lz) - hz), d = Math.hypot(ex, ez);
        if (d >= bd) continue;
        bd = d; hit = { type: type, pl: pl, lx: lx, lz: lz, hx: hx, y: py };
      }
    });
    if (!hit) return null;
    var U = USE[hit.type], pl = hit.pl;
    return { d: bd, label: U.l, act: function () {
      var C = LVS.Civic; if (!C || !C.useAt) return;
      if (U.price && !C.pay(U.price)) return;
      // where you sit along it: the end nearest you on a sofa or bench, its middle otherwise
      var off = U.spread ? Math.max(-hit.hx + 0.35, Math.min(hit.hx - 0.35, hit.lx)) : 0;
      var c = Math.cos(pl.yaw), sn = Math.sin(pl.yaw), fz = U.h || U.inside ? 0.05 : 0.45;   // standing things: you stand in front
      // a model's own "front" isn't always ours: sit facing away from its backrest (none: the side you came from)
      var bs = U.h ? backSide(props[hit.type]) : 0;
      var back = bs > 0 || (bs === 0 && U.h && PROPS[hit.type] && hit.lz < 0);
      if (back) fz = -fz;
      var x = pl.x + off * c + fz * sn, z = pl.z - off * sn + fz * c;
      var face = (U.h ? pl.yaw : pl.yaw + Math.PI) + (back ? Math.PI : 0);
      C.useAt({ x: x, z: z, y: hit.y, yaw: face, h: U.h, pose: U.pose, dur: U.dur || (U.rest ? Infinity : Infinity), msg: U.msg || (U.h ? "Move to get up" : null),
        done: U.done ? function () { if (U.feed) C.feed(U.feed); if (window.showToast) window.showToast(U.done, 2000); } : null });
    } };
  }
  (function reg() { if (LVS.Civic && LVS.Civic.provide) LVS.Civic.provide(nearUse); else setTimeout(reg, 500); })();

  return {
    build: build, update: update, buildingAt: buildingAt, nearUse: nearUse,
    places: function () { return places; },
    buildings: function () { return buildings; },
    mapRects: function () { return mapRects; },
    indoor: function () { return inside; },
    bounds: { minX: X_WEST_EDGE + 0.6, maxX: 54, minZ: -195, maxZ: 195 },
    _props: function () { return props; },
    openings: function () { return openings; },
    storeys: function () { return storeys; },
    propOf: propOf, propGet: propGet, propSet: propSet
  };
})();
