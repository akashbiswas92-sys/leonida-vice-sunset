/* MODULE 6d: THE PEOPLE OF THE DISTRICT — families living in the city's
   homes (js/03b-city.js).

   Four base bodies (assets/people/base: man, woman, boy, girl), built from
   MakeHuman's CC0 base mesh, are auto-rigged once each like "Load 3D".
   Each is then dressed by the wardrobe in a few everyday outfits (shirt &
   trousers, kurta, saree, salwar kameez, school uniform, frock …), and every
   resident is a cheap copy of one of those: the same meshes, with their own
   skeleton, height, build, skin tone, hair colour and clothes colours.
   Adults' base bodies are smooth and unclothed under the clothes; the
   children's bodies have their clothes painted on as well, and the game
   never undresses them.

   Families are given homes; adults may work at the shops, the hospital,
   the school or the police station. Everyone walks the footpaths between
   home and the places they go (a small street graph), and moves between
   rooms at home (a room graph). Detail by distance: close people animate
   every frame and cast shadows, further ones animate less often, and
   people off screen, far away, or indoors where you can't see them are
   not drawn at all (they keep living, though). */
LVS.Population = (function () {
  var BASE = "assets/people/base/";
  var KINDS = {
    man:   { file: "man.glb",   h: 1.70 },
    woman: { file: "woman.glb", h: 1.56 },
    boy:   { file: "boy.glb",   h: 1.30 },
    girl:  { file: "girl.glb",  h: 1.24 }
  };

  /* ---------------- clothes ---------------- */
  // palettes: each entry is a set of colours a piece picks from (ci = indices)
  var PAL = {
    shirt: [[0xf2efe6], [0x9cc3e4], [0xe9dfa8], [0xbfe0c9], [0xc9cbd0], [0xe4b9a4], [0x6f8fb8], [0xf4f4f4]],
    pants: [[0x2b2e35], [0x1f2a44], [0x8a7a58], [0x55595f], [0x5a4632], [0x3c3f45]],
    kurta: [[0xf4f0e6, 0xd8c08a], [0xefe2c4, 0xb48a3c], [0xd8742a, 0xf1d28a], [0x7a2232, 0xe0b45c], [0xa9c6dc, 0xf4f4f4], [0x2f5d4a, 0xe8d6a8]],
    tee:   [[0xd23a3a, 0xffffff], [0x2a3550, 0xf6d24a], [0x3c7a4a, 0xffffff], [0xf2efe6, 0x1d2a44], [0x6a3d8a, 0xf2a2bd], [0xf0a23c, 0x2a2a2a], [0x1f6f8b, 0xffffff]],
    jeans: [[0x3d4a63, 0xb88a3a], [0x5a78a6, 0xc9973f], [0x2a3140, 0xb88a3a], [0x22252b, 0x888888]],
    saree: [[0xb01228, 0xd4a541, 0xc9973f], [0x1e3fa0, 0xd9d9e0, 0x9aa8d4], [0x1f7a3c, 0xd4a541, 0xd4a541], [0xb01e6e, 0xf08a2a, 0xf08a2a],
            [0xe8b820, 0xb01228, 0xb01228], [0x5b2a7a, 0xd4a541, 0xd4a541], [0x137a78, 0xe86a9a, 0xe86a9a], [0xd8581a, 0x2a2f7a, 0x2a2f7a]],
    salwar: [[0xd23f6e, 0xf6e2c8, 0xf6e2c8], [0x2e6f9e, 0xf4f0e6, 0xe9c46a], [0xf2c94c, 0x2f6b4f, 0x2f6b4f], [0x7a2a6e, 0xf1e6cf, 0xf1e6cf],
             [0x3a8a6a, 0xf4e6c8, 0xf08a5a], [0xe0603a, 0x2a3550, 0xf6d24a], [0xf4f0e6, 0xb8325a, 0xb8325a]],
    lungi: [[0x2f6fae, 0xf2e6c8], [0x2f7a3c, 0xf4f0e6], [0x7a2232, 0xe8d6a8], [0xf4f0e6, 0x3a5a8a]],
    kidTee: [[0x2f7fd0, 0xffffff], [0xe04848, 0xffffff], [0x3a9a5a, 0xf6d24a], [0xf6b23a, 0x2a3550], [0x8a4ad0, 0xffffff]],
    shorts: [[0x2a3550], [0x5a5f68], [0x6a5a3a], [0x3d4a63]],
    frock: [[0xe85a8a, 0xffffff], [0xf2b23a, 0xe85a3a], [0x5ab0e0, 0xffffff], [0xb05ad0, 0xf6d24a], [0xf07a5a, 0xffffff], [0x4ab08a, 0xf4f0e6]]
  };
  var OUT = {
    man: [
      { name: "Shirt & trousers", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.08, sleeve: 0.95, hem: -0.18, fit: 0.016, fabric: "cotton", pal: "shirt", ci: [0] },
        { kind: "bottom", style: "trousers", waist: 0.8, leg: 1.0, fit: 0.024, flare: 0.02, fabric: "suit", pal: "pants", ci: [0] },
        { kind: "shoes", style: "loafer", color: 0x1c1712, color2: 0x1c1712 }] },
      { name: "Half sleeves", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.08, sleeve: 0.35, hem: -0.15, fit: 0.016, fabric: "cotton", pal: "shirt", ci: [0] },
        { kind: "bottom", style: "trousers", waist: 0.8, leg: 1.0, fit: 0.024, flare: 0.02, fabric: "canvas", pal: "pants", ci: [0] },
        { kind: "shoes", style: "sandal", color: 0x3a2a1c, color2: 0x3a2a1c }] },
      { name: "Kurta pyjama", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.13, sleeve: 0.92, hem: -0.95, fit: 0.03, fabric: "cotton", pal: "kurta", ci: [0, 1], print: 0 },
        { kind: "bottom", style: "trousers", waist: 0.8, leg: 0.97, fit: 0.03, fabric: "cotton", color: 0xf4f0e6 },
        { kind: "shoes", style: "sandal", color: 0x5a3b26, color2: 0x5a3b26 }] },
      { name: "T-shirt & jeans", pieces: [
        { kind: "top", style: "tee", neck: "crew", sleeve: 0.3, hem: -0.05, fit: 0.014, fabric: "cotton", pal: "tee", ci: [0, 1], print: 1 },
        { kind: "bottom", style: "jeans", waist: 0.8, leg: 1.0, fit: 0.018, fabric: "denim", pal: "jeans", ci: [0, 1] },
        { kind: "shoes", style: "sneaker", color: 0xf0f0ee, color2: 0xe0e0dc }] },
      { name: "Vest & lungi", elder: true, pieces: [
        { kind: "top", style: "plain", neck: "scoop", sleeve: -1, hem: 0.05, straps: 0.55, fit: 0.008, fabric: "rib", color: 0xf4f4f0 },
        { kind: "skirt", hem: -1.05, flare: 1.06, fabric: "cotton", pal: "lungi", ci: [0, 1] },
        { kind: "shoes", style: "sandal", color: 0x3a2a1c, color2: 0x3a2a1c }] },
      { name: "Police khaki", job: "police", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.08, sleeve: 0.35, hem: 0.1, fit: 0.016, fabric: "canvas", color: 0xb59c6a },
        { kind: "bottom", style: "trousers", waist: 0.85, leg: 1.0, fit: 0.022, fabric: "canvas", color: 0xa88f5e },
        { kind: "shoes", style: "boot", color: 0x1a1612, color2: 0x0d0b09 }] },
      { name: "Doctor's coat", job: "doctor", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.08, sleeve: 0.95, hem: -0.1, fit: 0.016, fabric: "cotton", pal: "shirt", ci: [0] },
        { kind: "bottom", style: "trousers", waist: 0.8, leg: 1.0, fit: 0.024, fabric: "suit", pal: "pants", ci: [0] },
        { kind: "top", style: "blazer", neck: "v", vDepth: 0.3, sleeve: 0.97, hem: -0.7, fit: 0.04, fabric: "cotton", color: 0xf7f7f5, color2: 0xd0d0d0 },
        { kind: "shoes", style: "loafer", color: 0x1c1712, color2: 0x1c1712 }] }
    ],
    woman: [
      { name: "Saree", pieces: [
        { kind: "top", style: "tee", neck: "scoop", sleeve: 0.22, hem: 0.85, fit: 0.006, fabric: "satin", pal: "saree", ci: [2] },
        { kind: "skirt", hem: -1.0, flare: 1.1, fabric: "satin", pal: "saree", ci: [0, 1] },
        { kind: "sash", width: 0.1, fabric: "satin", pal: "saree", ci: [0, 1] },
        { kind: "shoes", style: "sandal", color: 0xc9973f, color2: 0xc9973f }] },
      { name: "Cotton saree", pieces: [
        { kind: "top", style: "tee", neck: "crew", sleeve: 0.3, hem: 0.85, fit: 0.006, fabric: "cotton", pal: "saree", ci: [2] },
        { kind: "skirt", hem: -1.0, flare: 1.1, fabric: "cotton", pal: "saree", ci: [0, 1] },
        { kind: "sash", width: 0.11, fabric: "cotton", pal: "saree", ci: [0, 1] },
        { kind: "shoes", style: "sandal", color: 0x6b4a2e, color2: 0x6b4a2e }] },
      { name: "Salwar kameez", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.12, sleeve: 0.62, hem: -0.85, fit: 0.024, fabric: "cotton", pal: "salwar", ci: [0, 2], print: 0 },
        { kind: "bottom", style: "trousers", waist: 0.9, leg: 0.98, fit: 0.032, flare: 0.05, fabric: "cotton", pal: "salwar", ci: [1] },
        { kind: "sash", width: 0.09, fabric: "satin", pal: "salwar", ci: [2, 1] },
        { kind: "shoes", style: "sandal", color: 0xc9973f, color2: 0xc9973f }] },
      { name: "Kurti & jeans", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.12, sleeve: 0.5, hem: -0.4, fit: 0.018, fabric: "cotton", pal: "salwar", ci: [0, 2], print: 1 },
        { kind: "bottom", style: "jeans", waist: 0.9, leg: 1.0, fit: 0.012, fabric: "denim", pal: "jeans", ci: [0, 1] },
        { kind: "shoes", style: "sandal", color: 0x8a5a36, color2: 0x8a5a36 }] },
      { name: "Doctor's coat", job: "doctor", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.12, sleeve: 0.62, hem: -0.6, fit: 0.02, fabric: "cotton", pal: "salwar", ci: [0, 2] },
        { kind: "bottom", style: "trousers", waist: 0.9, leg: 0.98, fit: 0.03, fabric: "cotton", pal: "salwar", ci: [1] },
        { kind: "top", style: "blazer", neck: "v", vDepth: 0.3, sleeve: 0.97, hem: -0.75, fit: 0.045, fabric: "cotton", color: 0xf7f7f5, color2: 0xd0d0d0 },
        { kind: "shoes", style: "loafer", color: 0x1c1712, color2: 0x1c1712 }] }
    ],
    boy: [
      { name: "T-shirt & shorts", pieces: [
        { kind: "top", style: "tee", neck: "crew", sleeve: 0.3, hem: -0.05, fit: 0.014, fabric: "cotton", pal: "kidTee", ci: [0, 1], print: 1 },
        { kind: "bottom", style: "plain", waist: 0.7, leg: 0.42, fit: 0.022, fabric: "cotton", pal: "shorts", ci: [0] },
        { kind: "shoes", style: "sneaker", color: 0xf0f0ee, color2: 0xd23a3a }] },
      { name: "School uniform", pieces: [
        { kind: "top", style: "tee", neck: "v", vDepth: 0.06, sleeve: 0.32, hem: -0.05, fit: 0.014, fabric: "cotton", color: 0xf6f6f2 },
        { kind: "bottom", style: "plain", waist: 0.8, leg: 0.45, fit: 0.022, fabric: "suit", color: 0x1f2a44 },
        { kind: "shoes", style: "loafer", color: 0x141414, color2: 0x141414 }] }
    ],
    girl: [
      { name: "Frock", pieces: [
        { kind: "top", style: "tee", neck: "crew", sleeve: 0.25, hem: 0.0, fit: 0.012, fabric: "cotton", pal: "frock", ci: [0, 1], print: 1 },
        { kind: "skirt", hem: 0.15, flare: 1.3, fabric: "cotton", pal: "frock", ci: [0, 1] },
        { kind: "shoes", style: "sandal", color: 0xd8b48a, color2: 0xd8b48a }] },
      { name: "School pinafore", pieces: [
        { kind: "top", style: "tee", neck: "crew", sleeve: 0.3, hem: 0.0, fit: 0.012, fabric: "cotton", color: 0xf6f6f2 },
        { kind: "skirt", hem: 0.2, flare: 1.25, pleats: 12, fabric: "suit", color: 0x1f2a44, color2: 0x2a3a5a },
        { kind: "shoes", style: "loafer", color: 0x141414, color2: 0x141414 }] }
    ]
  };
  OUT.man.forEach(function (o, i) { o.idx = i; }); OUT.woman.forEach(function (o, i) { o.idx = i; });
  OUT.boy.forEach(function (o, i) { o.idx = i; }); OUT.girl.forEach(function (o, i) { o.idx = i; });

  /* ---------------- names ---------------- */
  var SURNAMES = ["Sharma", "Patil", "Iyer", "Khan", "D'Souza", "Nair", "Kulkarni", "Desai", "Shaikh", "Joshi", "Reddy", "Menon",
    "Gupta", "Pawar", "Fernandes", "Bhatt", "Mehta", "Rao", "Pillai", "Chavan", "Jadhav", "Kapoor", "Singh", "Das", "Bose", "Naik", "Gill", "Mistry"];
  var MEN = ["Rajesh", "Sunil", "Amit", "Imran", "Prakash", "Vijay", "Anil", "Joseph", "Mahesh", "Farhan", "Ravi", "Suresh", "Deepak", "Arvind",
    "Naveen", "Kiran", "Sanjay", "Ashok", "Rakesh", "Harish", "Salim", "Vinod", "Ganesh", "Manoj"];
  var WOMEN = ["Sunita", "Lakshmi", "Fatima", "Priya", "Anjali", "Rekha", "Maria", "Kavita", "Shabana", "Geeta", "Pooja", "Asha", "Neeta",
    "Radha", "Seema", "Usha", "Meena", "Nisha", "Farida", "Smita", "Jyoti", "Lata", "Vidya", "Rupa"];
  var BOYS = ["Aarav", "Vivaan", "Kabir", "Arjun", "Ayaan", "Ishaan", "Rohan", "Zaid", "Om", "Dev", "Aditya", "Neel", "Yash", "Reyansh"];
  var GIRLS = ["Diya", "Ananya", "Saanvi", "Aisha", "Myra", "Kiara", "Isha", "Zoya", "Tara", "Riya", "Meher", "Pari", "Navya", "Sara"];
  var ELDER_M = ["Dadaji", "Nanaji", "Bapuji"], ELDER_F = ["Dadiji", "Naniji", "Aaji"];
  var SKIN = [1.0, 0.93, 0.86, 0.8, 0.74, 0.68, 0.62];

  /* ---------------- state ---------------- */
  var st = null, PH = null, started = false, ready = false;
  var kinds = {}, templates = {}, residents = [], families = [], queue = [];
  var btn = null, panel = null, panelT = 0, frame = 0;
  var frustum = null, projM = null, sph = null;

  function rngF(seed) { var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function seeded(seed) { var s = seed; return function () { s += 1; return rngF(s * 1.37 + 0.11); }; }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }

  /* ---------------- bodies: load + rig once per kind ---------------- */
  function base() { return location.origin + location.pathname.replace(/[^\/]*$/, ""); }
  function loadKind(k) {
    if (kinds[k]) return Promise.resolve(kinds[k]);
    return LVS.Character.loadFromUrl(base() + BASE + KINDS[k].file).then(function (src) {
      src.userData.charId = "pop-" + k;
      var d = LVS.Main.buildSavedRig(src);
      LVS.Main.fixLegWeights(d.rig, d.joints);
      d.rig.root.scale.setScalar(KINDS[k].h / 1.75);
      kinds[k] = { src: src, rig: d.rig, joints: d.joints, restPose: d.restPose || {} };
      return kinds[k];
    });
  }

  /* a copy of a rig: own skeleton (one for all its meshes), shared meshes */
  function parallel(a, b, fn) { fn(a, b); for (var i = 0; i < a.children.length; i++) parallel(a.children[i], b.children[i], fn); }
  function cloneRig(rig, ownGeometry) {
    var root = THREE.SkeletonUtils.clone(rig.root), map = new Map();
    parallel(rig.root, root, function (a, b) { map.set(a, b); });
    var r = Object.assign({}, rig);
    r.root = root;
    r.bones = rig.bones.map(function (b) { return map.get(b); });
    r._legGap = null; r._cloth = [];
    var body = null;
    root.traverse(function (o) {
      if (!o.isSkinnedMesh) return;
      if (o.userData.isCloth) r._cloth.push(o);
      else if (!body || (o.material && o.material.name === "Skin")) body = o;
    });
    if (body) {
      if (ownGeometry) body.geometry = body.geometry.clone();
      r.skeleton = body.skeleton;
      root.traverse(function (o) { if (o.isSkinnedMesh && o !== body) o.bind(body.skeleton, o.bindMatrix); });
    }
    r.body = body;
    return r;
  }

  function template(k, oi) {
    var key = k + ":" + oi;
    if (templates[key]) return templates[key];
    var K = kinds[k], t = cloneRig(K.rig, true);
    LVS.Wardrobe.dress(t, K.joints, OUT[k][oi]);
    t.ankOffL = null;
    // skin under the clothes is never seen: drop those triangles from this outfit's body
    var g = t.body && t.body.geometry, hid = g && g.attributes.aHide;
    if (hid && g.index) {
      var ia = g.index.array, h = hid.array, keep = [];
      for (var q = 0; q < ia.length; q += 3) if (!(h[ia[q]] > 0.5 && h[ia[q + 1]] > 0.5 && h[ia[q + 2]] > 0.5)) keep.push(ia[q], ia[q + 1], ia[q + 2]);
      g.setIndex(keep);
    }            // no leg-clearance pass for the crowd (cheaper; the base bodies don't need it)
    templates[key] = t;
    return t;
  }

  function copyMat(m) {
    var n = m.clone();
    n.onBeforeCompile = m.onBeforeCompile;
    n.customProgramCacheKey = m.customProgramCacheKey;
    return n;
  }

  /* one person's visible body: a copy of the template in their own colours */
  function embody(R) {
    var t = template(R.kind, R.outfit), rig = cloneRig(t, false), r = seeded(R.seed * 31 + 7);
    var outfit = OUT[R.kind][R.outfit], chosen = {};
    rig.root.traverse(function (o) {
      if (!(o.isMesh || o.isSkinnedMesh) || !o.material) return;
      o.frustumCulled = false;
      if (o.userData.isCloth) {
        var pc = outfit.pieces[o.userData.piece] || {};
        if (pc.pal) {
          var e = chosen[pc.pal] || (chosen[pc.pal] = pick(r, PAL[pc.pal]));
          var ci = pc.ci || [0];
          o.material = LVS.Wardrobe.tintGarment(o.material, e[ci[0]], ci.length > 1 ? e[ci[1]] : e[ci[0]]);
        }
        return;
      }
      var nm = o.material.name || "";
      if (nm === "Skin") {
        o.material = copyMat(o.material);
        o.material.color.setScalar(R.skin);
      } else if (/^Hair/.test(nm)) {
        o.material = copyMat(o.material);
        if (R.grey) o.material.color.setRGB(3.2, 3.1, 3.0);     // the strand texture is dark: lift it to grey
        else o.material.color.setScalar(0.85 + r() * 0.3);
        o.material.envMapIntensity = 0.3;
      }
    });
    var s = KINDS[R.kind].h / 1.75 * R.height;
    rig.root.scale.set(s * R.build, s, s * R.build);
    rig.root.position.set(R.x, R.y, R.z);
    rig.root.rotation.y = R.yaw;
    rig.root.userData.noEdit = true;
    st.scene.add(rig.root);
    R.rig = rig; R.root = rig.root;
    R.meshes = [];
    rig.root.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) { o.castShadow = true; R.meshes.push(o); } });
    R.shadow = true;
    LVS.Animator.update(rig, "idle", 0, kinds[R.kind].restPose, null);
  }

  /* ---------------- places and the street graph ---------------- */
  // footpath centre lines of the district (see buildStreets in js/03b-city.js)
  var XL = [-33, -44.5, -89.5, -100.5, -141.5];
  var ZL = [-188.5];
  [-150, -75, 0, 75, 150].forEach(function (c) { ZL.push(c - 5.5, c + 5.5); });
  ZL.push(188.5);
  var nodes = [];   // {x, z, nb:[idx]}
  function nodeId(i, j) { return i * ZL.length + j; }
  function buildGraph() {
    nodes = [];
    for (var i = 0; i < XL.length; i++) for (var j = 0; j < ZL.length; j++) nodes.push({ x: XL[i], z: ZL[j], nb: [] });
    for (i = 0; i < XL.length; i++) for (j = 0; j < ZL.length; j++) {
      var a = nodeId(i, j);
      if (j + 1 < ZL.length) { nodes[a].nb.push(nodeId(i, j + 1)); nodes[nodeId(i, j + 1)].nb.push(a); }
      if (i + 1 < XL.length) { nodes[a].nb.push(nodeId(i + 1, j)); nodes[nodeId(i + 1, j)].nb.push(a); }
    }
  }
  // the nearest footpath line to a point, and the two graph nodes either side of it on that line
  function attach(x, z) {
    var bi = 0, bx = 1e9, bj = 0, bz = 1e9, i;
    for (i = 0; i < XL.length; i++) if (Math.abs(XL[i] - x) < bx) { bx = Math.abs(XL[i] - x); bi = i; }
    for (i = 0; i < ZL.length; i++) if (Math.abs(ZL[i] - z) < bz) { bz = Math.abs(ZL[i] - z); bj = i; }
    var out = { links: [] };
    if (bx <= bz) {
      out.x = XL[bi]; out.z = Math.max(ZL[0], Math.min(ZL[ZL.length - 1], z));
      for (i = 0; i < ZL.length - 1 && ZL[i + 1] < out.z; i++);
      out.links = [nodeId(bi, i), nodeId(bi, Math.min(ZL.length - 1, i + 1))];
    } else {
      out.z = ZL[bj]; out.x = Math.max(XL[XL.length - 1], Math.min(XL[0], x));
      for (i = 0; i < XL.length - 1 && XL[i + 1] > out.x; i++);
      out.links = [nodeId(i, bj), nodeId(Math.min(XL.length - 1, i + 1), bj)];
    }
    return out;
  }
  function streetPath(ax, az, bx, bz) {
    var A = attach(ax, az), B = attach(bx, bz), pts = [];
    pts.push({ x: A.x, z: A.z });
    // same stretch of footpath: straight along it
    var same = A.links[0] === B.links[0] && A.links[1] === B.links[1];
    if (!same) {
      // Dijkstra over the small grid, from A's two links to B's two links
      var n = nodes.length, dist = new Float64Array(n).fill(1e9), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
      A.links.forEach(function (k) { dist[k] = Math.hypot(nodes[k].x - A.x, nodes[k].z - A.z); });
      for (;;) {
        var u = -1, du = 1e9;
        for (var k = 0; k < n; k++) if (!done[k] && dist[k] < du) { du = dist[k]; u = k; }
        if (u < 0) break;
        done[u] = 1;
        nodes[u].nb.forEach(function (v) {
          var d = du + Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
          if (d < dist[v]) { dist[v] = d; prev[v] = u; }
        });
      }
      var best = -1, bd = 1e9;
      B.links.forEach(function (k) { var d = dist[k] + Math.hypot(nodes[k].x - B.x, nodes[k].z - B.z); if (d < bd) { bd = d; best = k; } });
      var chain = [];
      for (var c = best; c >= 0; c = prev[c]) chain.unshift(c);
      chain.forEach(function (c2) { pts.push({ x: nodes[c2].x, z: nodes[c2].z }); });
    }
    pts.push({ x: B.x, z: B.z });
    return pts;
  }

  /* building-local -> world (see Bld.w in js/03b-city.js) */
  function W(b, lx, lz) { return { x: b.ox + lx * b.c + lz * b.s, z: b.oz - lx * b.s + lz * b.c }; }
  function yawIn(b, ly) { return ly + b.rot * Math.PI / 2; }
  /* rooms of a home and the doorways between them (local coordinates) */
  var HOME = {
    door: [-1.5, 8.4], hallIn: [-1.5, 5.6],
    nodes: { living: [-2.2, 4.2], sofa: [-4.6, 4.2], hall: [-0.5, -0.6], hallTop: [-0.5, 1.6],
      kDoor: [-2.6, -1.1], kitchen: [-4.2, -4.6], stove: [-3.65, -5.8], bDoor: [-0.5, -3.1], bath: [-0.6, -4.4],
      rDoor: [1.6, -1.1], bedroom: [3.4, -2.6], cDoor: [2.6, 1.9], kids: [3.8, 3.0] },
    edges: [["hallIn", "living"], ["living", "sofa"], ["living", "hallTop"], ["hallTop", "hall"], ["hall", "kDoor"], ["kDoor", "kitchen"],
      ["kitchen", "stove"], ["hall", "bDoor"], ["bDoor", "bath"], ["hall", "rDoor"], ["rDoor", "bedroom"], ["living", "cDoor"], ["cDoor", "kids"]]
  };
  function homePath(from, to) {
    // BFS on the room graph
    var q = [from], prev = {}; prev[from] = null;
    while (q.length) {
      var u = q.shift(); if (u === to) break;
      HOME.edges.forEach(function (e) {
        var v = e[0] === u ? e[1] : (e[1] === u ? e[0] : null);
        if (v && !(v in prev)) { prev[v] = u; q.push(v); }
      });
    }
    var out = [];
    for (var c = to; c; c = prev[c]) out.unshift(c);
    return out;
  }

  /* where staff stand (local x, z, facing) and the way in past furniture */
  var STAFF = {
    grocery: [{ spot: [4.1, 3.1, -Math.PI / 2] }], cafe: [{ spot: [3.9, -2.7, 0] }], clothes: [{ spot: [-3.4, -2.4, 0] }],
    pharmacy: [{ spot: [0.6, -0.4, 0] }], bakery: [{ spot: [3.6, 0.3, 0] }],
    hospital: [{ via: [[4.5, 6], [4.5, -1.5], [4, -4]], spot: [-1, -4.0, 0], pref: "woman" }, { via: [[4.5, 6], [4.5, -1.5], [4, -4]], spot: [1.6, -4.0, 0], pref: "man" }],
    school: [{ via: [[-10, 5.5], [-10, 3]], spot: [-10.5, -6.6, 0], pref: "woman" }, { via: [[2, 5.5], [2, 3]], spot: [1.5, -6.6, 0] }],
    police: [{ via: [[-3.5, 2.0]], spot: [-5.9, 2.0, 0], pref: "man" }, { spot: [-2, 4.5, 0], pref: "man" }]
  };
  /* a visitor's way in and where they stand */
  function visitSpot(b, r) {
    if (b.kind === "shop") return { via: [], spot: [-1.5 + (r() - 0.5) * 3, 1.2 + r() * 2.5, null] };
    if (b.kind === "hospital") return { via: [[4.5, 6]], spot: [4.2 + r() * 1.6, 1 + r() * 4.5, -Math.PI / 2] };
    if (b.kind === "police") return { via: [], spot: [-4 + (r() - 0.5) * 2, 4.4 + r(), Math.PI] };
    if (b.kind === "school") {
      var ci = Math.floor(r() * 3) % 3, cx = [-12, 0, 12][ci], dx = [-10, 2, 14][ci];
      var c = Math.floor(r() * 3) % 3, row = Math.floor(r() * 3) % 3;
      return { via: [[dx, 5.5], [dx, 3]], spot: [cx - 4.2 + c * 2.8 + 1.4, -3.8 + row * 2.2 + 0.4, Math.PI] };
    }
    return { via: [], spot: [(r() - 0.5) * 3, (r() - 0.5) * 3, null] };
  }
  /* door -> inside -> via -> spot, in world coordinates, and the way back out */
  function intoBuilding(b, v) {
    var pts = [{ x: b.door.x, z: b.door.z }, { x: b.inside.x, z: b.inside.z }];
    (v.via || []).forEach(function (q) { pts.push(W(b, q[0], q[1])); });
    pts.push(W(b, v.spot[0], v.spot[1]));
    var back = pts.slice(0, pts.length - 1).reverse();
    return { pts: pts, exit: back, face: v.spot[2] === null || v.spot[2] === undefined ? null : yawIn(b, v.spot[2]) };
  }

  /* ---------------- families ---------------- */
  function placesOf(kind) { return LVS.City.places().filter(function (p) { return p.kind === kind; }); }

  function person(fam, kind, role, first, seed) {
    var r = seeded(seed);
    var R = {
      id: "r" + residents.length, family: fam, kind: kind, role: role, seed: seed,
      first: first, name: first + " " + fam.surname,
      skin: fam.skin * (0.96 + r() * 0.08), grey: role === "elder",
      height: (role === "elder" ? 0.96 : 0.95) + r() * 0.09, build: 0.94 + r() * 0.14,
      speed: role === "kid" ? 1.25 + r() * 0.3 : (role === "elder" ? 0.8 + r() * 0.15 : 1.15 + r() * 0.3),
      job: null, outfit: 0, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, path: [], state: "stay", inside: null,
      timer: 2 + r() * 20, animT: r() * 5, acc: 0, mode: "idle", doing: "at home", rnd: r
    };
    var list = OUT[kind].filter(function (o) { return !o.job && (role === "elder" || !o.elder); });
    R.outfit = pick(r, list).idx;
    residents.push(R); fam.members.push(R);
    return R;
  }

  function makeFamilies() {
    var homes = LVS.City.places().filter(function (p) { return p.kind === "house" || p.kind === "flat"; });
    var r = seeded(4242);
    // a little over half the homes are lived in (the rest are for later)
    var used = homes.filter(function (h, i) { return i % 2 === 0 || r() < 0.2; }).slice(0, 28);
    var usedNames = {};
    used.forEach(function (home, fi) {
      var sn = SURNAMES[fi % SURNAMES.length];
      var fam = { id: "f" + fi, surname: sn, home: home, members: [], skin: pick(r, SKIN) };
      families.push(fam);
      var t = r(), s0 = 1000 + fi * 97;
      function nm(list, k) { var n; do { n = pick(r, list); } while (usedNames[fam.id + n] && k-- > 0); usedNames[fam.id + n] = 1; return n; }
      if (t < 0.12) {                                    // an elderly couple
        person(fam, "man", "elder", nm(MEN, 5), s0 + 1); person(fam, "woman", "elder", nm(WOMEN, 5), s0 + 2);
      } else if (t < 0.22) {                             // a young couple
        person(fam, "man", "adult", nm(MEN, 5), s0 + 1); person(fam, "woman", "adult", nm(WOMEN, 5), s0 + 2);
      } else {                                           // parents and children, sometimes a grandparent
        person(fam, "man", "adult", nm(MEN, 5), s0 + 1); person(fam, "woman", "adult", nm(WOMEN, 5), s0 + 2);
        var kids = 1 + (r() < 0.55 ? 1 : 0);
        for (var k = 0; k < kids; k++) {
          var boy = r() < 0.5;
          person(fam, boy ? "boy" : "girl", "kid", nm(boy ? BOYS : GIRLS, 5), s0 + 3 + k);
        }
        if (r() < 0.22) { var gm = r() < 0.6; person(fam, gm ? "woman" : "man", "elder", gm ? pick(r, ELDER_F) : pick(r, ELDER_M), s0 + 7); }
      }
    });
    // jobs: shopkeepers, doctors, teachers, police
    var adults = residents.filter(function (R) { return R.role === "adult"; });
    var ai = 0;
    function hire(place, sd, job) {
      for (var n = 0; n < adults.length; n++) {
        var R = adults[(ai + n) % adults.length];
        if (R.job || (sd.pref && R.kind !== sd.pref)) continue;
        R.job = { place: place, kind: job, sd: sd };
        if (job === "police" && R.kind === "man") R.outfit = OUT.man.filter(function (o) { return o.job === "police"; })[0].idx;
        if (job === "doctor") R.outfit = OUT[R.kind].filter(function (o) { return o.job === "doctor"; })[0].idx;
        ai = (ai + n + 3) % adults.length;
        return R;
      }
      return null;
    }
    placesOf("shop").forEach(function (p) { (STAFF[p.shop] || []).forEach(function (sd) { hire(p, sd, "shopkeeper"); }); });
    [["hospital", "doctor"], ["school", "teacher"], ["police", "police"]].forEach(function (k) {
      var pl = placesOf(k[0])[0];
      if (pl) STAFF[k[0]].forEach(function (sd) { hire(pl, sd, k[1]); });
    });
    // everyone starts somewhere: at home, at work, or out and about
    residents.forEach(function (R, i) {
      var h = R.family.home.building, r2 = R.rnd;
      if (R.job && r2() < 0.75) { atWork(R, true); return; }
      if (r2() < 0.55) {
        var room = pick(r2, ["living", "sofa", "kitchen", "bedroom", "kids", "living"]);
        if (R.role === "kid" && room === "bedroom") room = "kids";
        var p = W(h, HOME.nodes[room][0], HOME.nodes[room][1]);
        R.x = p.x + (r2() - 0.5) * 0.8; R.z = p.z + (r2() - 0.5) * 0.8; R.inside = h; R.room = room;
        R.state = "stay"; R.timer = 5 + r2() * 60; R.doing = "at home";
      } else {
        // out on the footpath, on the way somewhere
        var a = attach(R.family.home.x + (r2() - 0.5) * 80, R.family.home.z + (r2() - 0.5) * 120);
        R.x = a.x + (r2() - 0.5) * 1.2; R.z = a.z + (r2() - 0.5) * 1.2;
        planOut(R);
      }
      R.yaw = r2() * Math.PI * 2;
    });
  }

  /* ---------------- what people do ---------------- */
  function go(R, pts, state, doing, then) {
    R.path = pts; R.state = state; R.doing = doing; R.then = then; R.stuck = 0;
  }
  function exitHome(R) {
    // room -> front door -> outside
    var h = R.inside, out = [];
    if (h && h.kind !== "house" && h.kind !== "flat") {
      out = (R.exitPts && R.exitIn === h) ? R.exitPts.slice() : [{ x: h.inside.x, z: h.inside.z }, { x: h.door.x, z: h.door.z }];
    } else if (h) {
      homePath(R.room || "living", "hallIn").forEach(function (n) { var p = W(h, HOME.nodes[n] ? HOME.nodes[n][0] : HOME.hallIn[0], HOME.nodes[n] ? HOME.nodes[n][1] : HOME.hallIn[1]); out.push(p); });
      out.push(W(h, HOME.door[0], HOME.door[1]));
    }
    return out;
  }
  function destinations(R) {
    var P = LVS.City.places(), r = R.rnd, list = [];
    var shops = P.filter(function (p) { return p.kind === "shop"; });
    var park = P.filter(function (p) { return p.kind === "park"; })[0];
    var school = P.filter(function (p) { return p.kind === "school"; })[0];
    var hosp = P.filter(function (p) { return p.kind === "hospital"; })[0];
    if (R.role === "kid") {
      if (school) list.push({ p: school, w: 3, doing: "at school" });
      if (park) list.push({ p: park, w: 3, doing: "playing in the park" });
      list.push({ p: pick(r, shops), w: 1, doing: "buying sweets" });
    } else {
      list.push({ p: pick(r, shops), w: 4, doing: "shopping" });
      if (park) list.push({ p: park, w: R.role === "elder" ? 4 : 2, doing: R.role === "elder" ? "a walk in the park" : "in the park" });
      if (hosp && r() < 0.25) list.push({ p: hosp, w: 1, doing: "at the hospital" });
      var friend = pick(r, families);
      if (friend && friend !== R.family) list.push({ p: friend.home, w: 1.5, doing: "visiting the " + friend.surname + " family", visit: friend });
    }
    var tot = 0; list.forEach(function (d) { tot += d.w; });
    var t = r() * tot;
    for (var i = 0; i < list.length; i++) { t -= list[i].w; if (t <= 0) return list[i]; }
    return list[0];
  }
  function planOut(R) {
    var d = destinations(R), r = R.rnd;
    var pts = exitHome(R);
    var from = pts.length ? pts[pts.length - 1] : { x: R.x, z: R.z };
    pts = pts.concat(streetPath(from.x, from.z, d.p.x, d.p.z));
    var b = d.p.building, then;
    if (d.p.kind === "park") {
      pts.push({ x: d.p.x + (r() - 0.5) * 18, z: d.p.z + (r() - 0.5) * 22 });
      then = { at: null, stay: 30 + r() * 80 };
    } else if (b && (b.kind === "house" || b.kind === "flat")) {
      pts.push({ x: b.door.x, z: b.door.z }, W(b, HOME.hallIn[0], HOME.hallIn[1]), W(b, HOME.nodes.living[0] + (r() - 0.5), HOME.nodes.living[1] + (r() - 0.5)));
      then = { at: b, room: "living", stay: 30 + r() * 60 };
    } else if (b) {
      var ib = intoBuilding(b, visitSpot(b, r));
      pts = pts.concat(ib.pts);
      then = { at: b, stay: (b.kind === "school" ? 60 : 20) + r() * 50, exit: ib.exit, face: ib.face };
    }
    go(R, pts, "walk", "going " + d.doing.replace(/^at /, "to ").replace(/^in /, "to "), then);
    R.goal = d.doing;
  }
  function planHome(R) {
    var h = R.family.home.building, r = R.rnd;
    var pts = exitHome(R);
    var from = pts.length ? pts[pts.length - 1] : { x: R.x, z: R.z };
    pts = pts.concat(streetPath(from.x, from.z, h.door.x, h.door.z));
    pts.push({ x: h.door.x, z: h.door.z });
    var room = pick(r, R.role === "kid" ? ["kids", "living", "kids"] : ["living", "sofa", "kitchen", "bedroom", "stove"]);
    homePath("hallIn", room).forEach(function (n) { pts.push(W(h, HOME.nodes[n] ? HOME.nodes[n][0] : HOME.hallIn[0], HOME.nodes[n] ? HOME.nodes[n][1] : HOME.hallIn[1])); });
    go(R, pts, "walk", "going home", { at: h, room: room, stay: 40 + r() * 120, home: true });
    R.goal = "at home";
  }
  function atWork(R, teleport) {
    var b = R.job.place.building, ib = intoBuilding(b, R.job.sd);
    if (teleport) {
      var s = ib.pts[ib.pts.length - 1];
      R.x = s.x; R.z = s.z; R.inside = b; R.state = "stay"; R.timer = 60 + R.rnd() * 240;
      R.yaw = ib.face || 0; R.face = ib.face; R.atJob = true; R.exitPts = ib.exit; R.exitIn = b;
      R.doing = jobText(R);
      return;
    }
    var pts = exitHome(R);
    var from = pts.length ? pts[pts.length - 1] : { x: R.x, z: R.z };
    pts = pts.concat(streetPath(from.x, from.z, b.door.x, b.door.z)).concat(ib.pts);
    go(R, pts, "walk", "going to work", { at: b, stay: 120 + R.rnd() * 240, work: true, exit: ib.exit, face: ib.face });
    R.goal = jobText(R);
  }
  function jobText(R) {
    var k = R.job.kind;
    return k === "shopkeeper" ? "minding the " + (R.job.place.label || "shop").toLowerCase()
      : k === "doctor" ? "on duty at the hospital" : k === "teacher" ? "teaching at the school" : "on duty at the police station";
  }
  function arrive(R) {
    var t = R.then || {};
    R.inside = t.at || null;
    R.state = "stay"; R.timer = t.stay || 20; R.room = t.room || null; R.atJob = !!t.work;
    R.doing = t.work ? jobText(R) : (t.home ? "at home" : R.goal || "out");
    R.face = t.face === undefined ? null : t.face;
    if (t.exit) { R.exitPts = t.exit; R.exitIn = t.at; }
  }
  function next(R) {
    var r = R.rnd();
    if (R.atJob) { if (r < 0.7) { R.timer = 60 + R.rnd() * 200; return; } planHome(R); return; }
    if (R.state === "stay" && R.inside && R.inside === R.family.home.building) {
      // at home: sometimes move to another room, otherwise go out (or to work)
      if (r < 0.45) {
        var to = pick(R.rnd, R.role === "kid" ? ["kids", "living", "sofa"] : ["living", "sofa", "kitchen", "stove", "bedroom", "bath"]);
        var h = R.inside, pts = [];
        homePath(R.room || "living", to).forEach(function (n) { pts.push(W(h, HOME.nodes[n][0], HOME.nodes[n][1])); });
        go(R, pts, "walk", to === "bath" ? "in the bathroom" : (to === "stove" || to === "kitchen" ? "in the kitchen" : "at home"),
          { at: h, room: to, stay: 15 + R.rnd() * 60, home: true });
        R.goal = R.doing;
        return;
      }
      if (R.job && R.rnd() < 0.6) { atWork(R, false); return; }
      planOut(R); return;
    }
    if (r < 0.55) planHome(R); else planOut(R);
  }

  /* ---------------- per frame ---------------- */
  function update(dt) {
    if (!ready || !st) return;
    frame++;
    var p = st.player, inCar = !!p.inVehicle;
    var px = inCar ? p.inVehicle.mesh.position.x : p.x, pz = inCar ? p.inVehicle.mesh.position.z : p.z;
    var pin = inCar ? null : LVS.City.indoor();
    var cam = st.camera;
    if (!frustum) { frustum = new THREE.Frustum(); projM = new THREE.Matrix4(); sph = new THREE.Sphere(new THREE.Vector3(), 1.3); }
    projM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projM);
    // build a few bodies per frame until everyone has one
    for (var q = 0; q < 2 && queue.length; q++) { try { embody(queue.shift()); } catch (e) { if (window.console) console.warn("Population:", e.message); } }

    for (var i = 0; i < residents.length; i++) {
      var R = residents[i];
      var dxp = R.x - px, dzp = R.z - pz, d2 = dxp * dxp + dzp * dzp, near = d2 < 3600;
      // --- think & move
      if (R.state === "stay") {
        R.timer -= dt;
        if (R.timer <= 0) next(R);
        R.vx = R.vz = 0;
      }
      if (R.state === "walk") {
        var tgt = R.path[0];
        if (!tgt) { arrive(R); }
        else {
          var tx = tgt.x - R.x, tz = tgt.z - R.z, dl = Math.sqrt(tx * tx + tz * tz);
          if (dl < 0.35 || (R.path.length > 1 && dl < 0.9)) {
            R.path.shift();
            // through the front door: now indoors / outdoors
            var b = LVS.City.buildingAt(R.x, R.z); R.inside = b;
          } else {
            var sp = R.speed;
            R.vx = tx / dl * sp; R.vz = tz / dl * sp;
            var ox = R.x, oz = R.z;
            R.x += R.vx * dt; R.z += R.vz * dt;
            if (near) {
              var rs = PH.resolveCircle(R.x, R.z, 0.26); R.x = rs.x; R.z = rs.z;
              var so = PH.separate(R.x, R.z, 0.26, px, pz, inCar ? 1.6 : 0.35); if (so) { R.x = so.x; R.z = so.z; }
            }
            // blocked (a bench, a crowd): skip to the next waypoint after a moment
            var moved = Math.hypot(R.x - ox, R.z - oz);
            if (moved < sp * dt * 0.25) { R.stuck += dt; if (R.stuck > 1.5) { R.path.shift(); R.stuck = 0; } } else R.stuck = 0;
            R.face = Math.atan2(R.vx, R.vz);
          }
        }
      }
      if (R.face !== null && R.face !== undefined) {
        var dy = R.face - R.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        R.yaw += dy * Math.min(1, dt * 7);
      }
      // --- draw
      if (!R.root) continue;
      var vis = d2 < 8100;
      if (vis && R.inside && R.inside !== pin) {
        // indoors: only seen when you are in the same building or right by it
        var bb = R.inside;
        var ex = Math.max(bb.minX - px, 0, px - bb.maxX), ez = Math.max(bb.minZ - pz, 0, pz - bb.maxZ);
        vis = ex * ex + ez * ez < 16;
      }
      if (vis) {
        R.y = PH.groundY(R.x, R.z);
        sph.center.set(R.x, R.y + 0.9, R.z);
        vis = frustum.intersectsSphere(sph);
      }
      R.root.visible = vis;
      if (!vis) continue;
      R.root.position.set(R.x, R.y, R.z);
      R.root.rotation.y = R.yaw;
      var moving = R.state === "walk" && (R.vx || R.vz);
      var spd = moving ? R.speed : 0;
      R.animT += dt * (moving ? Math.max(0.6, Math.min(1.5, spd / 1.3)) : 1);
      R.acc += dt;
      var every = d2 < 625 ? 1 : (d2 < 2500 ? 2 : 4);
      if ((frame + i) % every === 0) {
        LVS.Animator.update(R.rig, moving ? "walk" : "idle", R.animT, kinds[R.kind].restPose, null);
        R.acc = 0;
      }
      var sh = d2 < 900;
      if (sh !== R.shadow) { R.shadow = sh; R.meshes.forEach(function (m) { m.castShadow = sh; }); }
    }
    panelT -= dt;
    if (panel && panel.style.display !== "none" && panelT <= 0) { panelT = 1; renderPanel(); }
  }

  /* ---------------- UI: "🏘 People" ---------------- */
  function makeButton() {
    if (btn) return;
    btn = document.createElement("button");
    btn.id = "btn-people"; btn.type = "button"; btn.textContent = "🏘 People";
    btn.style.cssText = "position:fixed;top:260px;right:12px;z-index:2000;background:rgba(27,30,39,0.85);color:#fff;" +
      "border:1px solid rgba(255,255,255,0.25);border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    btn.onclick = function () {
      if (!panel) {
        panel = document.createElement("div");
        panel.id = "people-panel";
        panel.style.cssText = "position:fixed;top:12px;right:12px;width:min(330px,90vw);max-height:78vh;overflow:auto;z-index:2002;" +
          "background:rgba(18,16,28,0.94);color:#fff;border:1px solid rgba(255,255,255,0.18);border-radius:16px;padding:12px;font:12px system-ui;display:none;";
        document.body.appendChild(panel);
        panel.addEventListener("click", function (e) {
          var b = e.target.closest("[data-c]"); if (!b) return;
          if (b.dataset.c === "close") panel.style.display = "none";
        });
      }
      panel.style.display = panel.style.display === "none" ? "block" : "none";
      panelT = 0; renderPanel();
    };
    document.body.appendChild(btn);
  }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }
  var ICON = { man: "👨", woman: "👩", boy: "👦", girl: "👧" };
  function renderPanel() {
    if (!panel || panel.style.display === "none") return;
    var p = st.player, out = 0, home = 0, work = 0;
    residents.forEach(function (R) { if (R.atJob) work++; else if (R.inside && R.inside === R.family.home.building) home++; else out++; });
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:15px">🏘 People of the district</b>' +
      '<button type="button" data-c="close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>' +
      '<div style="opacity:.75;margin-bottom:8px">' + residents.length + ' residents in ' + families.length + ' families · ' + home + ' at home · ' + work + ' at work · ' + out + ' out</div>';
    families.forEach(function (f) {
      var d = Math.round(Math.hypot(f.home.x - p.x, f.home.z - p.z));
      h += '<div style="border-top:1px solid rgba(255,255,255,.1);padding:5px 0"><b>The ' + esc(f.surname) + ' family</b> <span style="opacity:.6">· ' + esc(f.home.label) + ' · ' + d + ' m</span>';
      f.members.forEach(function (R) {
        var who = R.role === "elder" ? (R.kind === "man" ? "👴" : "👵") : ICON[R.kind];
        h += '<div style="padding-left:8px;opacity:.92">' + who + ' ' + esc(R.first) + (R.job ? ' <span style="color:#ffd27a">(' + R.job.kind + ')</span>' : '') +
          ' — <span style="opacity:.7">' + esc(R.doing) + '</span></div>';
      });
      h += '</div>';
    });
    panel.innerHTML = h;
  }

  /* ---------------- start ---------------- */
  function init(state) {
    if (started) return;
    started = true; st = state; PH = LVS.Physics;
    st.residents = residents;
    var wait = setInterval(function () {
      var p = st.player;
      if (!(LVS.City && st.city && p.customSrc && p.rig && !p.rig.isProcedural && THREE.SkeletonUtils)) return;
      clearInterval(wait);
      buildGraph();
      makeFamilies();
      // bodies one kind at a time, so the game keeps running smoothly
      ["man", "woman", "boy", "girl"].reduce(function (chain, k) {
        return chain.then(function () { return new Promise(function (res) { setTimeout(res, 30); }); }).then(function () { return loadKind(k); })
          .catch(function (e) { if (window.console) console.warn("Population: " + k + " failed:", e && e.message ? e.message : e); });
      }, Promise.resolve()).then(function () {
        // dress the outfits people actually wear, one per tick
        var need = {};
        residents.forEach(function (R) { if (kinds[R.kind]) need[R.kind + ":" + R.outfit] = [R.kind, R.outfit]; });
        return Object.keys(need).reduce(function (chain, key) {
          return chain.then(function () { return new Promise(function (res) { setTimeout(res, 16); }); })
            .then(function () { template(need[key][0], need[key][1]); })
            .catch(function (e) { if (window.console) console.warn("Population: outfit " + key + " failed:", e && e.message ? e.message : e); });
        }, Promise.resolve());
      }).then(function () {
        residents.forEach(function (R) { if (kinds[R.kind] && templates[R.kind + ":" + R.outfit]) queue.push(R); });
        // closest people first
        queue.sort(function (a, b) { return Math.hypot(a.x - st.player.x, a.z - st.player.z) - Math.hypot(b.x - st.player.x, b.z - st.player.z); });
        ready = true;
        makeButton();
      });
    }, 500);
  }

  return { init: init, update: update, residents: function () { return residents; }, families: function () { return families; },
    _streetPath: streetPath, _kinds: kinds, _templates: templates, OUTFITS: OUT };
})();
