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
    girl:  { file: "girl.glb",  h: 1.24 },
    // two grown women's bodies with their own full rig, face keys and clips
    // (js/06t-women.js): for some adult women only, never a child
    naina: { file: "../women/naina.glb", parts: ["../women/naina_hair_bun.glb"], h: 1.60, adultWoman: true },
    zara:  { file: "../women/zara.glb",  parts: ["../women/zara_hair_ponytail.glb"], h: 1.57, adultWoman: true }
  };
  /* which body a resident wears: their kind's, or for some grown women one
     of the women's bodies (Zara up to 35, Naina 36-59), once it has loaded */
  function wantForm(R) {
    if (!R || R.kind !== "woman" || R.role !== "adult") return R ? R.kind : null;
    var age = LVS.Society && LVS.Society.ageOf ? LVS.Society.ageOf(R) : 30;
    if (!(age >= 18) || age >= 60 || rngF((R.seed || 1) * 2.917) > 0.45) return R.kind;
    var f = age <= 35 ? "zara" : "naina";
    return kinds[f] ? f : R.kind;
  }
  function formOf(R) {
    if (!R) return null;
    if (R.form && kinds[R.form]) return R.form;
    if (R.root || R.played) return R.kind;      // already in a body: changed only by rebody
    var f = wantForm(R);
    if (f !== R.kind) R.form = f;
    return f;
  }
  /* once the women's bodies have loaded, the women who should wear one and
     are free (not played, bathing or riding) change into it */
  function loadWomen() {
    return ["naina", "zara"].reduce(function (chain, k) {
      return chain.then(function () { return new Promise(function (res) { setTimeout(res, 60); }); }).then(function () { return loadKind(k); })
        .catch(function (e) { if (window.console) console.warn("Population: " + k + " failed:", e && e.message ? e.message : e); });
    }, Promise.resolve()).then(function () {
      residents.forEach(function (R) {
        if (R.form || R.played || R.bathing || R.undressed || R.state === "ride" || R.gone) return;
        var f = wantForm(R);
        if (f === R.kind || !KINDS[f] || !KINDS[f].adultWoman) return;
        if (R.bare) { if (R.bare.root.parent) R.bare.root.parent.remove(R.bare.root); R.bare = null; }
        R.form = f;
        if (R.root) rebody(R);
      });
    });
  }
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
  OUT.naina = OUT.woman; OUT.zara = OUT.woman;          // the women's bodies wear the women's clothes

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
  var frame = 0;
  var frustum = null, projM = null, sph = null;

  function rngF(seed) { var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function seeded(seed) { var s = seed; return function () { s += 1; return rngF(s * 1.37 + 0.11); }; }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }

  /* ---------------- bodies: load + rig once per kind ---------------- */
  function base() { return location.origin + location.pathname.replace(/[^\/]*$/, ""); }
  function loadKind(k) {
    if (kinds[k]) return Promise.resolve(kinds[k]);
    var load = KINDS[k].parts
      ? LVS.Character.loadParts(base() + BASE + KINDS[k].file, KINDS[k].parts.map(function (u) { return base() + BASE + u; }))
      : LVS.Character.loadFromUrl(base() + BASE + KINDS[k].file);
    return load.then(function (src) {
      src.userData.charId = "pop-" + k;
      var d = LVS.Main.buildSavedRig(src);
      LVS.Main.fixLegWeights(d.rig, d.joints);
      d.rig.root.scale.setScalar(KINDS[k].h / 1.75);
      kinds[k] = { src: src, rig: d.rig, joints: d.joints, restPose: d.restPose || {}, d: d };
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
    // the women's bodies are dense: each garment keeps only the vertices it uses
    if (KINDS[k].adultWoman) t.root.traverse(function (o) { if (o.isSkinnedMesh && o.userData.isCloth && !o.userData.glbCloth) compact(o); });
    templates[key] = t;
    return t;
  }

  /* skin and hair in a person's own colours. The women's bodies have a
     real skin texture: a narrower tone range with a slight warm or cool
     cast, and hair from black through dark brown to henna. */
  var HAIRS = [[0.75, 0.72, 0.7], [0.95, 0.85, 0.78], [1.05, 0.88, 0.75], [1.2, 0.85, 0.7], [0.85, 0.82, 0.8]];
  function tintPart(o, form, skin, grey, seed, r) {
    var nm = o.material.name || "", W = KINDS[form] && KINDS[form].adultWoman;
    if (nm === "Skin" || (W && /^Skin/.test(nm))) {
      o.material = copyMat(o.material);
      if (!W) { o.material.color.setScalar(skin); return; }
      var sc = 0.7 + (skin - 0.62) / 0.38 * 0.32, w = (rngF(seed * 3.71) - 0.45) * 0.08;
      o.material.color.setRGB(sc * (1 + w), sc, sc * (1 - w * 1.2));
    } else if (/^Hair/.test(nm)) {
      o.material = copyMat(o.material);
      if (nm === "HairTie") return;
      if (grey) o.material.color.setRGB(3.2, 3.1, 3.0);     // the strand texture is dark: lift it to grey
      else if (W) { var hc = HAIRS[Math.floor(rngF(seed * 6.13) * HAIRS.length) % HAIRS.length]; o.material.color.setRGB(hc[0], hc[1], hc[2]); }
      else o.material.color.setScalar(0.85 + r() * 0.3);
      o.material.envMapIntensity = 0.3;
    }
  }

  function compact(o) {
    var g = o.geometry, ix = g.index;
    if (!ix || !g.attributes.position) return;
    var n = g.attributes.position.count, map = new Int32Array(n).fill(-1), used = 0, ia = ix.array;
    for (var i = 0; i < ia.length; i++) if (map[ia[i]] < 0) map[ia[i]] = used++;
    if (used > n * 0.7) return;
    var ng = new THREE.BufferGeometry(), back = new Int32Array(used);
    for (var v = 0; v < n; v++) if (map[v] >= 0) back[map[v]] = v;
    var pick = function (a) {
      var k = a.itemSize, src = a.array, out = new src.constructor(used * k);
      for (var q = 0; q < used; q++) for (var c = 0; c < k; c++) out[q * k + c] = src[back[q] * k + c];
      return new THREE.BufferAttribute(out, k, a.normalized);
    };
    Object.keys(g.attributes).forEach(function (nm) { if (!g.attributes[nm].isInterleavedBufferAttribute) ng.setAttribute(nm, pick(g.attributes[nm])); });
    Object.keys(g.morphAttributes).forEach(function (nm) { ng.morphAttributes[nm] = g.morphAttributes[nm].map(function (a) { var b = pick(a); b.name = a.name; return b; }); });
    ng.morphTargetsRelative = g.morphTargetsRelative;
    var ni = new (used > 65535 ? Uint32Array : Uint16Array)(ia.length);
    for (i = 0; i < ia.length; i++) ni[i] = map[ia[i]];
    ng.setIndex(new THREE.BufferAttribute(ni, 1));
    g.groups.forEach(function (gr) { ng.addGroup(gr.start, gr.count, gr.materialIndex); });
    ng.userData = g.userData;
    ng.computeBoundingSphere();
    o.geometry = ng;
  }

  function copyMat(m) {
    var n = m.clone();
    n.onBeforeCompile = m.onBeforeCompile;
    n.customProgramCacheKey = m.customProgramCacheKey;
    return n;
  }

  /* one person's visible body: a copy of the template in their own colours */
  function bodyRig(kind, oi, seed, skin, grey) {
    var t = template(kind, oi), rig = cloneRig(t, false), r = seeded(seed * 31 + 7);
    var outfit = OUT[kind][oi], chosen = {};
    var covered = outfit.pieces.some(function (pc) { return pc.kind === "bottom" || pc.kind === "skirt" || pc.kind === "sash"; });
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
      tintPart(o, kind, skin, grey, seed, r);
      // under a bottom, skirt or saree the anatomy of the women's bodies is never seen: not drawn
      if (o.material.name === "SkinGenital" && covered) o.visible = false;
    });
    rig.root.userData.keySeed = seed;         // the women's bodies: their own face (js/06t-women.js)
    return rig;
  }
  function embody(R) {
    if (LVS.Ages) LVS.Ages.prep(R);                     // middle-aged and elders: build and pace (js/06q-ages.js)
    var rig = bodyRig(formOf(R), R.outfit, R.seed, R.skin, R.grey);
    var s = KINDS[formOf(R)].h / 1.75 * R.height;
    rig.root.scale.set(s * R.build, s, s * R.build);
    rig.root.position.set(R.x, R.y, R.z);
    rig.root.rotation.y = R.yaw;
    st.scene.add(rig.root);
    R.rig = rig; R.root = rig.root;
    R.meshes = [];
    rig.root.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) { o.castShadow = true; R.meshes.push(o); } });
    R.shadow = true;
    if (LVS.Ages) LVS.Ages.style(R, rig);               // stoop, stick, greying hair
    LVS.Animator.update(rig, "idle", 0, kinds[formOf(R)].restPose, null);
    if (LVS.Editor && LVS.Editor.reapply) LVS.Editor.reapply("res" + R.id);
  }

  /* ---------------- a resident's own body ----------------
     Everyone of a kind shares one body mesh and one set of outfit meshes,
     so nobody can be changed on their own. Before a studio, the wardrobe
     or a saved rig touches a resident, they get their own copy: their
     kind's base body, rigged like it (or from their own saved Rig Studio
     settings, lvs-rig-res-<id>), in their own skin and hair colours, with
     their kind's outfits in the colours they wear as their wardrobe. */
  function residentOutfits(R) {
    var r = seeded(R.seed * 31 + 7), chosen = {}, id = "res-" + R.id;
    // the same colour picks embody makes, so their own outfit looks the same
    return OUT[R.kind].map(function (o) {
      var c = { name: o.name, who: id, pieces: o.pieces.map(function (pc) {
        var q = JSON.parse(JSON.stringify(pc));
        if (pc.pal) {
          var e = chosen[pc.pal] || (chosen[pc.pal] = pick(r, PAL[pc.pal])), ci = pc.ci || [0];
          q.color = e[ci[0]]; q.color2 = ci.length > 1 ? e[ci[1]] : e[ci[0]];
          delete q.pal; delete q.ci;
        }
        return q;
      }) };
      return c;
    });
  }
  function personalize(R) {
    var K = kinds[formOf(R)]; if (!K || !R) return null;
    var id = "res-" + R.id, W = LVS.Wardrobe;
    // their outfits join the wardrobe (once)
    if (!W.OUTFITS.some(function (o) { return o.who === id; })) residentOutfits(R).forEach(function (o) { W.OUTFITS.push(o); });
    var ud = K.src.userData; K.src.userData = {};
    var src = K.src.clone(true);                    // shares the geometry
    K.src.userData = ud;
    var s = KINDS[formOf(R)].h / 1.75 * R.height;
    src.userData = Object.assign({}, ud, { charId: id, baseBody: true, defaultOutfit: OUT[R.kind][R.outfit].name,
      heroScale: s, heroBuild: R.build, residentId: R.id });
    src.userData.onPrep = function (rig) {
      rig.root.traverse(function (o) {
        if (!(o.isMesh || o.isSkinnedMesh) || !o.material || o.userData.isCloth || Array.isArray(o.material)) return;
        tintPart(o, formOf(R), R.skin, R.grey, R.seed, function () { return rngF(R.seed * 5.3); });
      });
      rig.root.userData.keySeed = R.seed;
      if (LVS.Ages) LVS.Ages.style(R, rig);
    };
    var d = LVS.Main.loadRig(src), kd = K.d || {};
    if (!d) d = { joints: K.joints, extraBones: kd.extraBones || [], coreImpact: kd.coreImpact || {}, coreEdits: kd.coreEdits || {},
      restPose: K.restPose || {}, flipped: !!kd.flipped };
    var rig;
    try { rig = LVS.AutoRigger.buildRiggedCharacter(src, d.joints, d.extraBones || [], d.coreImpact || {}, d.flipped, d.coreEdits || {}); }
    catch (e) { if (window.console) console.warn("Own body failed:", e.message); return null; }
    LVS.Main.prepCustomRig(rig, d.joints, src);
    rig.root.position.set(R.x, R.y, R.z); rig.root.rotation.y = R.yaw;
    rig.root.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) o.frustumCulled = false; });
    var snap = { customSrc: src, rig: rig, root: rig.root, joints: d.joints, extraBones: d.extraBones || [], coreImpact: d.coreImpact || {},
      coreEdits: d.coreEdits || {}, restPose: d.restPose || {}, flipped: !!d.flipped, personal: true };
    R.personal = snap;
    return snap;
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
    // auto-rickshaw drivers: men of the district, one to each auto (js/04b-autos.js)
    var standPl = { label: "Auto stand", kind: "stand", x: -11, z: -30 };
    var drivers = adults.filter(function (R) { return !R.job && R.kind === "man"; });
    for (var dk = 0; dk < Math.min(LVS.Autos ? LVS.Autos.count : 0, drivers.length); dk++) {
      var D = drivers[(dk * 3 + 1) % drivers.length];
      if (D.job) { D = drivers.filter(function (q) { return !q.job; })[0]; if (!D) break; }
      D.job = { place: standPl, kind: "driver", auto: dk, sd: {} };
    }
    // the cars, buses and police jeeps: each has its owner or its driver (js/04d-traffic.js)
    if (LVS.Traffic) LVS.Traffic.slots().forEach(function (sl) {
      var pool = adults.filter(function (q) { return !q.job && (!sl.man || q.kind === "man"); });
      if (!pool.length) return;
      var Q = pool[(sl.i * 5 + 2) % pool.length];
      Q.job = { place: { label: sl.label, kind: "vehicle" }, kind: sl.job, veh: sl.i, sd: {} };
      if (sl.job === "police" && Q.kind === "man") Q.outfit = OUT.man.filter(function (o) { return o.job === "police"; })[0].idx;
      LVS.Traffic.own(sl.i, Q);
    });
    // household roles: who cooks, the order of the morning baths, beds
    families.forEach(function (fam) {
      var M = fam.members;
      fam.cook = M.filter(function (R) { return R.role === "adult" && !R.job && R.kind === "woman"; })[0] ||
        M.filter(function (R) { return R.role === "adult" && !R.job; })[0] ||
        M.filter(function (R) { return R.role === "elder" && R.kind === "woman"; })[0] ||
        M.filter(function (R) { return R.role === "adult" && R.kind === "woman"; })[0] || M[0];
      var bathers = M.filter(function (R) { return R.role !== "kid"; })
        .sort(function (x, y) { return (x.job ? 0 : (x.role === "elder" ? 2 : 1)) - (y.job ? 0 : (y.role === "elder" ? 2 : 1)); });
      bathers.forEach(function (R, k) { R.bathAt = 6.0 + k * 0.42; });
      var kids = M.filter(function (R) { return R.role === "kid"; });
      kids.forEach(function (R, k) { R.washAt = 6.8 + k * 0.15; R.bed = k === 0 ? "kbed1" : "kbed2"; });
      var grown = M.filter(function (R) { return R.role !== "kid"; });
      grown.forEach(function (R, k) { R.bed = k === 0 ? "bedL" : (k === 1 ? "bedR" : "sofaBed"); });
      fam.home.building.occ = {};
    });
    var kidN = 0;
    residents.forEach(function (R) {
      R.jit = (R.rnd() - 0.5) * 0.5;
      if (R.role === "kid") R.seat = kidN++;
    });
    if (LVS.Society && LVS.Society.restore) try { LVS.Society.restore(); } catch (e) { if (window.console) console.warn("Society:", e.message); }
    // everyone starts where their day has them right now
    residents.forEach(function (R) { R.yaw = R.rnd() * Math.PI * 2; begin(R, wanted(R, clock.min / 60), true); });
  }

  /* ---------------- new people (js/06p-society.js): citizens you add, babies grown up ----------------
     spec: { id, first, surname, kind, role, famId | home (a free home's id), famRole, seed } */
  function freeHomes() {
    var used = {}; families.forEach(function (f) { used[f.home.id] = 1; });
    return LVS.City.places().filter(function (p) { return (p.kind === "house" || p.kind === "flat") && !used[p.id]; });
  }
  function addPerson(spec) {
    var fam = spec.famId ? families.filter(function (f) { return f.id === spec.famId; })[0] : null;
    if (!fam) {
      var home = freeHomes().filter(function (h) { return !spec.home || h.id === spec.home; })[0] || freeHomes()[0];
      if (!home) return null;
      fam = { id: spec.newFam || ("nf" + Date.now().toString(36)), surname: spec.surname || "Kumar", home: home, members: [], skin: SKIN[(spec.seed || 7) % SKIN.length] };
      families.push(fam); home.building.occ = home.building.occ || {};
    }
    var role = spec.role === "kid" || spec.role === "elder" ? spec.role : "adult";
    var kind = role === "kid" ? (spec.kind === "woman" || spec.kind === "girl" ? "girl" : "boy") : (spec.kind === "woman" || spec.kind === "girl" ? "woman" : "man");
    var R = person(fam, kind, role, spec.first || "Guest", spec.seed || (5000 + residents.length * 13));
    R.id = spec.id; R.famRole = spec.famRole || null; R.added = true;
    R.jit = (R.rnd() - 0.5) * 0.5;
    if (role === "kid") {
      R.seat = residents.filter(function (o) { return o.role === "kid"; }).length - 1;
      R.washAt = 6.8 + fam.members.filter(function (o) { return o.role === "kid"; }).length * 0.15; R.bed = "kbed2";
    } else {
      var grown = fam.members.filter(function (o) { return o.role !== "kid"; }).length;
      R.bed = grown === 1 ? "bedL" : grown === 2 ? "bedR" : "sofaBed";
      R.bathAt = 6.0 + (grown - 1) * 0.42;
    }
    if (!fam.cook || fam.members.length === 1) fam.cook = R.role !== "kid" ? R : fam.cook || R;
    if (ready) {
      try { begin(R, wanted(R, hourNow()), true); } catch (e) {}
      if (kinds[formOf(R)]) { try { template(formOf(R), R.outfit); } catch (e) {} queue.push(R); }
    }
    return R;
  }
  function addFamily(spec) {
    var ex = families.filter(function (f) { return f.id === spec.id; })[0]; if (ex) return ex;
    var home = freeHomes().filter(function (h) { return !spec.home || h.id === spec.home; })[0] || (spec.home ? null : freeHomes()[0]);
    if (!home) return null;
    var fam = { id: spec.id, surname: spec.surname || "Kumar", home: home, members: [], skin: SKIN[(spec.seed || 3) % SKIN.length] };
    families.push(fam); home.building.occ = home.building.occ || {};
    return fam;
  }
  // a move to another household (newlyweds); a family left empty is gone and its home free
  function movePerson(R, fam, famRole) {
    var old = R.family; if (!fam || old === fam) return false;
    var j = old.members.indexOf(R); if (j >= 0) old.members.splice(j, 1);
    if (old.cook === R) old.cook = old.members.filter(function (o) { return o.role !== "kid"; })[0] || old.members[0] || null;
    if (!old.members.length) { var k = families.indexOf(old); if (k >= 0) families.splice(k, 1); }
    R.family = fam; fam.members.push(R); R.famRole = famRole || null;
    R.name = R.first + " " + fam.surname;
    var grown = fam.members.filter(function (o) { return o.role !== "kid"; });
    R.bed = grown.length === 1 ? "bedL" : grown.length === 2 ? "bedR" : "sofaBed";
    R.bathAt = 6.0 + (grown.length - 1) * 0.42;
    if (!fam.cook || fam.cook.role === "kid") fam.cook = R;
    if (ready && R.state !== "ride" && !R.played) try { begin(R, wanted(R, hourNow()), false); } catch (e) {}
    return true;
  }
  // a new body of R's kind (a child grown up): the old one goes, the new one comes in the queue
  function rebody(R) {
    if (R.played) return false;
    if (R.root && R.root.parent) R.root.parent.remove(R.root);
    R.root = null; R.rig = null; R.body = null; R.meshes = null;
    if (ready && kinds[formOf(R)]) { try { template(formOf(R), R.outfit); } catch (e) {} queue.push(R); }
    return true;
  }
  function removePerson(R) {
    if (!R || R.played) return false;
    release(R);
    var q = queue.indexOf(R); if (q >= 0) queue.splice(q, 1);
    var i = residents.indexOf(R); if (i >= 0) residents.splice(i, 1);
    var fam = R.family, j = fam.members.indexOf(R); if (j >= 0) fam.members.splice(j, 1);
    if (fam.cook === R) fam.cook = fam.members.filter(function (o) { return o.role !== "kid"; })[0] || fam.members[0] || null;
    if (!fam.members.length) { var k = families.indexOf(fam); if (k >= 0) families.splice(k, 1); }
    if (R.root && R.root.parent) R.root.parent.remove(R.root);
    R.gone = true;
    return true;
  }

  /* ---------------- the clock and the light ---------------- */
  var clock = { min: 7 * 60 + 20, day: 1, speed: 1 };      // 1 real second = 1 game minute
  function hourNow() { return clock.min / 60; }
  function clockText() {
    var m = Math.floor(clock.min), hh = Math.floor(m / 60), mm = m % 60;
    return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm;
  }
  function sm(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  var light = { baseExp: null, lastExp: null, baseSun: null, bg: null, col: null, fog: null, lastFog: null };
  function daylight(h) {
    var f = sm(5.0, 7.0, h) * (1 - sm(17.8, 20.0, h));        // 0 night .. 1 day
    var dusk = Math.min(1, Math.max(0, 1 - Math.abs(h - 18.6) / 1.2) + Math.max(0, 1 - Math.abs(h - 6.0) / 1.0) * 0.7);
    var ren = st.renderer;
    if (light.lastExp === null || Math.abs(ren.toneMappingExposure - light.lastExp) > 1e-4) light.baseExp = ren.toneMappingExposure;
    ren.toneMappingExposure = light.lastExp = light.baseExp * (0.4 + 0.6 * f);
    var sun = LVS.World.sun && LVS.World.sun();
    if (sun) {
      if (light.baseSun === null) light.baseSun = sun.intensity;
      sun.intensity = light.baseSun * (0.1 + 0.9 * f);
      if (f < 0.2) sun.color.setRGB(0.6, 0.7, 1.0);         // moonlight
      else sun.color.setRGB(1, 0.94 - 0.25 * dusk, 0.85 - 0.4 * dusk);
    }
    var sc = st.scene;
    if (sc.background && sc.background.isTexture) light.bg = sc.background;
    if (!light.col) light.col = new THREE.Color();
    if (f < 0.35) {
      light.col.setRGB(0.04, 0.06, 0.13).lerp(new THREE.Color(0.55, 0.36, 0.33), f / 0.35);
      sc.background = light.col;
    } else if (light.bg) sc.background = light.bg;
    if (sc.fog) {
      if (!light.fog) light.fog = sc.fog.color.clone();
      if (sc.fog.color.getHex() !== light.lastFog) light.fog.copy(sc.fog.color);
      sc.fog.color.copy(light.fog).multiplyScalar(0.25 + 0.75 * f);
      light.lastFog = sc.fog.color.getHex();
    }
  }
  var pill = null;
  function clockPill() {
    if (!pill) {
      pill = document.createElement("div");
      pill.id = "clock-pill";
      // in the HUD's top row, before the money, so it never covers it on a narrow screen
      var row = document.querySelector("#hud-top .hud-row");
      if (row) { pill.className = "pill-stat"; pill.style.color = "#fff"; row.insertBefore(pill, row.firstChild); }
      else {
        pill.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:1999;background:rgba(27,30,39,0.8);" +
          "color:#fff;border-radius:14px;padding:5px 12px;font:600 13px system-ui;pointer-events:none;";
        document.body.appendChild(pill);
      }
    }
    pill.style.display = st.appMode === "game" ? "" : "none";
    var h = hourNow();
    pill.textContent = (h < 6 || h >= 20 ? "🌙 " : "☀️ ") + clockText() + " · Day " + clock.day + (clock.speed > 1 ? " · ×" + clock.speed : "");
  }

  /* ---------------- home furniture people use (local coordinates) ---------------- */
  var SPOT = {
    sofaA: { n: "sofa", p: [-5.15, 3.55], y: Math.PI / 2, seat: 0.42 },
    sofaB: { n: "sofa", p: [-5.15, 4.45], y: Math.PI / 2, seat: 0.42 },
    arm: { n: "living", p: [-3.6, 6.05], y: Math.PI, seat: 0.45 },
    dine1: { n: "kmid", p: [-4.4, -3.05], y: 0, seat: 0.45 }, dine2: { n: "kmid", p: [-3.6, -3.05], y: 0, seat: 0.45 },
    dine3: { n: "kDoor", p: [-4.4, -1.35], y: Math.PI, seat: 0.45 }, dine4: { n: "kDoor", p: [-3.6, -1.35], y: Math.PI, seat: 0.45 },
    stove: { n: "kitchen", p: [-3.65, -5.95], y: Math.PI }, counter: { n: "kitchen", p: [-5.0, -5.95], y: Math.PI },
    bedL: { n: "bedroom", p: [3.1, -4.85], y: 0, lie: 0.62 }, bedR: { n: "bedroom", p: [3.9, -4.85], y: 0, lie: 0.62 },
    kbed1: { n: "kids", p: [5.45, 3.62], y: Math.PI, lie: 0.56 }, kbed2: { n: "kids", p: [2.6, 3.92], y: Math.PI, lie: 0.56 },
    sofaBed: { n: "sofa", p: [-5.3, 3.12], y: Math.PI, lie: 0.44 },
    desk: { n: "kids", p: [4.3, 1.98], y: Math.PI, seat: 0.42 },
    shower: { n: "bath", p: [-1.45, -6.4], y: 0 }, basin: { n: "bath", p: [0.22, -4.1], y: Math.PI / 2 },
    standL: { n: "living", p: [-2.2, 4.4], y: Math.PI / 2 }, standK: { n: "kitchen", p: [-3.0, -4.3], y: Math.PI }
  };
  HOME.nodes.kmid = [-2.8, -3.6];
  HOME.edges = HOME.edges.filter(function (e) { return !(e[0] === "kDoor" && e[1] === "kitchen"); });
  HOME.edges.push(["kDoor", "kmid"], ["kmid", "kitchen"]);
  var ACT_SPOTS = {
    tv: ["sofaA", "sofaB", "arm", "standL"], eat: ["dine1", "dine2", "dine3", "dine4", "arm", "standK"],
    cook: ["stove", "counter"], study: ["desk", "dine3", "dine4"], idle: ["standL", "arm", "standK"],
    bath: ["shower"], wash: ["basin"]
  };
  var POSE_OF = { tv: "tv", eat: "eat", cook: "cook", study: "study", bath: "shower", wash: "wash", sleep: "sleep", nap: "sleep", idle: null };
  var DOING = { sleep: "asleep", nap: "having a nap", bath: "having a bath", wash: "washing up", cook: "cooking", eat: "eating",
    tv: "watching TV", study: "doing homework", idle: "at home", school: "in class", park: "in the park", play: "playing in the park",
    errand: "shopping", visit: "visiting friends", work: null, temple: "at the temple", outing: "out on the islands" };

  /* ---------------- poses (clip frames for the animator) ---------------- */
  function F(o, base) { var f = Object.assign({}, base || {}); for (var k in o) f[k] = o[k]; return f; }
  // rig: the skeleton to pose (clothed or bare); s: its world scale
  function poseClip(cache, rig, s, name, seat) {
    var key = name + ":" + (seat || 0);
    if (cache[key]) return cache[key];
    var hy = seat ? (seat + 0.08 * s / 0.97 - rig.hipsRestY * s) / s : 0;
    var sit = { hipsY: hy, spineX: 0.04, thLX: -1.5, thRX: -1.5, shLX: 1.5, shRX: 1.5,
      uArmLX: -0.45, uArmRX: -0.45, fArmLX: -0.95, fArmRX: -0.95 };
    // "car…": a low car seat, legs stretched forward into the footwell (js/04d-traffic.js)
    if (name.indexOf("car") === 0) { name = name.slice(3); sit.thLX = sit.thRX = -1.55; sit.shLX = sit.shRX = 0.3; sit.spineX = -0.1; }
    var stand = { hipsY: 0, spineX: 0, uArmLX: 0, uArmRX: 0, fArmLX: -0.15, fArmRX: -0.15 };
    var fr, dur = 3;
    if (name === "tv") { fr = [F({ headY: 0.06 }, sit), F({ headY: -0.04, spineX: 0.0 }, sit)]; dur = 7; }
    else if (name === "eat") {
      fr = [F({ uArmLX: -0.6, fArmLX: -1.1, uArmRX: -0.5, fArmRX: -1.2 }, sit), F({ uArmLX: -0.6, fArmLX: -1.1, uArmRX: -0.8, fArmRX: -2.1, headPitch: 0.1 }, sit),
        F({ uArmLX: -0.6, fArmLX: -1.1, uArmRX: -0.5, fArmRX: -1.2 }, sit)]; dur = 2.6;
    } else if (name === "study") {
      fr = [F({ spineX: 0.2, headPitch: 0.3, uArmLX: -0.8, uArmRX: -0.8, fArmLX: -0.8, fArmRX: -0.8, uArmRZ: -0.04 }, sit),
        F({ spineX: 0.2, headPitch: 0.3, uArmLX: -0.8, uArmRX: -0.85, fArmLX: -0.8, fArmRX: -0.75, uArmRZ: 0.05 }, sit)]; dur = 1.4;
    } else if (name === "cook") {
      fr = [F({ spineX: 0.08, uArmLX: -0.55, fArmLX: -1.1, uArmRX: -0.7, fArmRX: -1.0, uArmRZ: -0.15 }, stand),
        F({ spineX: 0.08, uArmLX: -0.55, fArmLX: -1.1, uArmRX: -0.75, fArmRX: -0.9, uArmRZ: 0.15 }, stand)]; dur = 1.6;
    } else if (name === "shower") {
      fr = [F({ headPitch: -0.15, uArmLX: -2.3, uArmRX: -2.3, fArmLX: -1.7, fArmRX: -1.7 }, stand), F({ headPitch: -0.2, uArmLX: -2.0, uArmRX: -2.5, fArmLX: -1.9, fArmRX: -1.5, spineY: 0.1 }, stand),
        F({ uArmLX: -0.9, uArmRX: -0.7, fArmLX: -1.4, fArmRX: -1.5, spineY: -0.1 }, stand)]; dur = 5;
    } else if (name === "wash") {
      fr = [F({ spineX: 0.45, headPitch: 0.2, uArmLX: -1.0, uArmRX: -1.0, fArmLX: -1.2, fArmRX: -1.2 }, stand),
        F({ spineX: 0.45, headPitch: 0.2, uArmLX: -1.2, uArmRX: -1.2, fArmLX: -1.6, fArmRX: -1.6 }, stand)]; dur = 1.2;
    } else if (name === "counter") { fr = [F({ uArmLX: -0.35, uArmRX: -0.35, fArmLX: -0.8, fArmRX: -0.8 }, stand), F({ uArmLX: -0.3, uArmRX: -0.4, fArmLX: -0.85, fArmRX: -0.7, headY: 0.15 }, stand)]; dur = 6; }
    else if (name === "teach") {
      fr = [F({ uArmRX: -0.4, fArmRX: -0.6 }, stand), F({ uArmRX: -1.3, uArmRZ: 0.25, fArmRX: -0.5, headY: 0.2 }, stand),
        F({ uArmRX: -0.5, fArmRX: -1.2, headY: -0.2 }, stand)]; dur = 5;
    } else if (name === "drive") {      // hands on the handlebar of an auto
      fr = [F({ uArmLX: -1.0, uArmRX: -1.0, fArmLX: -0.45, fArmRX: -0.45, uArmLZ: -0.12, uArmRZ: 0.12, headY: 0.05 }, sit), F({ uArmLX: -1.0, uArmRX: -1.0, fArmLX: -0.45, fArmRX: -0.45, uArmLZ: -0.12, uArmRZ: 0.12, headY: -0.12 }, sit)]; dur = 6;
    } else if (name === "ride") {       // in the back of an auto, hands on the knees, looking about
      fr = [F({ uArmLX: -0.3, uArmRX: -0.3, fArmLX: -0.7, fArmRX: -0.7, headY: 0.25 }, sit), F({ uArmLX: -0.3, uArmRX: -0.3, fArmLX: -0.7, fArmRX: -0.7, headY: -0.3 }, sit), F({ uArmLX: -0.3, uArmRX: -0.3, fArmLX: -0.7, fArmRX: -0.7, headY: 0.0 }, sit)]; dur = 9;
    } else if (name === "pray") {       // before the deities: palms together, a slow bow
      var nm = { uArmLX: -0.45, uArmRX: -0.45, uArmLZ: -0.25, uArmRZ: 0.25, fArmLX: -2.2, fArmRX: -2.2, headPitch: 0.15, spineX: 0.12 };
      fr = [F(nm, stand), F(F({ spineX: 0.32, headPitch: 0.3 }, nm), stand), F(nm, stand)]; dur = 5;
    } else if (name === "sleep") { fr = [F({ fArmLX: -0.3, fArmRX: -0.3 }, stand), F({ spineX: 0.03, fArmLX: -0.3, fArmRX: -0.3 }, stand)]; dur = 4.5; }
    else return null;
    cache[key] = { pose: { frames: fr.concat([fr[0]]), duration: dur, loop: true } };
    return cache[key];
  }

  /* ---------------- the daily schedule ---------------- */
  function within(h, a, b) { return h >= a && h < b; }
  var JOB_HOURS = { shopkeeper: [9, 20], doctor: [8, 17], teacher: [8, 14.5], police: [8, 19], driver: [7, 21.5], motorist: [8, 20], busdriver: [6.5, 21.5] };
  // a trip out of the city by auto (js/04b-autos.js): to the temple, or an outing on the islands
  function tripDay(R, n, k) { return (clock.day + R.seed) % n === (k || 0) && !(R.noTripDay === clock.day); }
  function wanted(R, h) {
    var j = R.jit || 0, cook = R.family.cook === R;
    if (R.goHome) return "tv";                 // heading home to get dressed (js/06l-react.js, js/06k-brain.js)
    var so = LVS.Society && LVS.Society.override ? LVS.Society.override(R, h) : null;   // an instructor's order, hunger, tiredness (js/06p-society.js)
    if (so) return so;
    if (R.role !== "kid" && R.bathAt && within(h, R.bathAt, R.bathAt + 0.38)) return "bath";
    if (R.role === "kid") {
      if (h < 6.75 + j * 0.3 || h >= 21 + j) return "sleep";
      if (within(h, R.washAt, R.washAt + 0.12)) return "wash";
      if (h < 7.7) return "tv";
      if (h < 8.1) return "eat";
      if (h < 14.5) return "school";
      if (h < 15.0) return "eat";
      if (h < 17.3 + j) return "play";
      if (h < 18.8) return "study";
      if (within(h, 20.0, 20.6)) return "eat";
      return "tv";
    }
    var B = LVS.Brain, sh = B && R.brain ? B.wakeShift(R) : 0;        // an AI brain's early bird or late riser (js/06k-brain.js)
    var wake = (R.role === "elder" ? 5.5 : 6.0) + sh, bed = (R.role === "elder" ? 21.5 : 22.5) + sh;
    if (h < wake + j * 0.3 || h >= bed + j) return "sleep";
    if (!R.job && LVS.Autos && LVS.Islands) {
      if (R.role === "elder" && within(h, 5.8, 9.5) && tripDay(R, 3)) return "temple";
      if (R.role === "adult" && within(h, 9.0, 12.6) && tripDay(R, 4, 2)) return "outing";
      if (R.role === "adult" && within(h, 15.8, 19.0) && tripDay(R, 4, 0)) return "temple";
    }
    if (cook && (within(h, 6.85, 7.7) || within(h, 19.2, 20.0) || (!R.job && within(h, 11.6, 12.7)))) return "cook";
    if (R.job) {
      var J = (R.job.custom && R.job.custom.hours) || JOB_HOURS[R.job.kind] || [9, 18];
      if (within(h, J[0] - 0.45, J[1])) return "work";
      if (within(h, 7.7, 8.1) && J[0] >= 8.6) return "eat";
      if (h < J[0]) return "idle";
      if (within(h, 20.0, 20.6)) return "eat";
      if (J[1] < 17 && within(h, J[1], J[1] + 1.2)) return "errand";
      return "tv";
    }
    if (within(h, 7.7, 8.1) || within(h, 12.8, 13.3) || within(h, 20.0, 20.6)) return "eat";
    if (R.role === "elder") {
      if (h < 7.6) return "park";
      if (h < 12.6) return "tv";
      if (within(h, 13.3, 16.0)) return "nap";
      if (within(h, 16.0, 18.3)) return (B && R.brain && B.leisure(R, "evening")) || (R.seed % 3 ? "park" : "visit");
      return "tv";
    }
    if (h < 9.0) return "idle";
    if (h < 11.5) return (B && R.brain && B.leisure(R, "morning")) || (R.seed % 4 === 1 ? "visit" : "errand");
    if (within(h, 13.3, 15.0)) return "nap";
    if (within(h, 16.0, 18.0)) return (B && R.brain && B.leisure(R, "evening")) || (R.seed % 2 ? "park" : "visit");
    return "tv";
  }
  var HOME_ACTS = { sleep: 1, nap: 1, bath: 1, wash: 1, cook: 1, eat: 1, tv: 1, study: 1, idle: 1 };

  /* ---------------- moving between places ---------------- */
  function isHome(b) { return b && (b.kind === "house" || b.kind === "flat"); }
  function go(R, pts, state, doing, then) {
    R.path = pts; R.state = state; R.then = then; R.stuck = 0;
  }
  function jobText(R) {
    if (R.job.veh !== undefined && LVS.Traffic) return LVS.Traffic.jobText(R) || "driving";
    var k = R.job.kind;
    if (k === "driver") {
      var A = LVS.Autos && LVS.Autos.autos()[R.job.auto];
      if (R.ride && A) return A.job ? (A.state === "carry" ? "driving a fare in auto " + A.plate : "driving auto " + A.plate + " to pick someone up") : "driving auto " + A.plate + ", looking for fares";
      return "waiting at the auto stand for the auto";
    }
 if (R.job.custom) return R.job.custom.name.toLowerCase() + " at " + (R.job.place.label || "work") + (R.job.custom.floor ? ", floor " + R.job.custom.floor : "");
    return k === "shopkeeper" ? "minding the " + (R.job.place.label || "shop").toLowerCase()
      : k === "doctor" ? "on duty at the hospital" : k === "teacher" ? "teaching at the school" : "on duty at the police station";
  }
  function nearestNode(h, x, z) {
    var best = "hallIn", hp = W(h, HOME.hallIn[0], HOME.hallIn[1]), bd = (hp.x - x) * (hp.x - x) + (hp.z - z) * (hp.z - z);
    for (var k in HOME.nodes) { var p = W(h, HOME.nodes[k][0], HOME.nodes[k][1]), d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  function nodeW(h, n) { var q = HOME.nodes[n] || HOME.hallIn; return W(h, q[0], q[1]); }
  /* 🚶 the way from (x, z) to a person: out of where you are, along the footpaths, in at their door,
     through the rooms (js/06c-cast.js "Approach") */
  function approachPath(x, z, T) {
    var me = { x: x, z: z, exitPts: null, exitIn: null }, tb = LVS.City && LVS.City.buildingAt ? LVS.City.buildingAt(T.x, T.z) : null;
    var inCity = function (px, pz) { return pz > -211 && pz < 211 && px < 55 && px > -160; };
    if (!inCity(x, z) || !inCity(T.x, T.z)) return [{ x: T.x, z: T.z }];         // the islands: straight there
    var mb = LVS.City.buildingAt(x, z);
    if (mb && mb === tb) {                                                         // the same building
      if (isHome(tb)) { var o = homePath(nearestNode(tb, x, z), nearestNode(tb, T.x, T.z)).map(function (n) { return nodeW(tb, n); }); o.push({ x: T.x, z: T.z }); return o; }
      return [{ x: T.x, z: T.z }];
    }
    var pts = exitPath(me);
    var from = pts.length ? pts[pts.length - 1] : { x: x, z: z };
    var end = tb ? tb.door : { x: T.x, z: T.z };
    pts = pts.concat(streetPath(from.x, from.z, end.x, end.z));
    if (tb) {
      pts.push({ x: tb.door.x, z: tb.door.z });
      if (isHome(tb)) homePath("hallIn", nearestNode(tb, T.x, T.z)).forEach(function (n) { pts.push(nodeW(tb, n)); });
      else pts.push({ x: tb.inside.x, z: tb.inside.z });
    }
    pts.push({ x: T.x, z: T.z });
    return pts;
  }
  // the way out of wherever they are, ending on the footpath side of the door
  function exitPath(R) {
    var b = LVS.City.buildingAt(R.x, R.z), out = [];
    if (!b) return out;
    if (isHome(b)) {
      homePath(nearestNode(b, R.x, R.z), "hallIn").forEach(function (n) { out.push(nodeW(b, n)); });
      out.push(W(b, HOME.door[0], HOME.door[1]));
    } else {
      out = (R.exitPts && R.exitIn === b) ? R.exitPts.slice() : [{ x: b.inside.x, z: b.inside.z }, { x: b.door.x, z: b.door.z }];
    }
    return out;
  }
  function freeSpot(R, h, act) {
    var occ = h.occ || (h.occ = {}), list = act === "sleep" || act === "nap" ? [R.bed || "sofaBed"] : (ACT_SPOTS[act] || ACT_SPOTS.idle);
    for (var i = 0; i < list.length; i++) {
      var k = list[i], o = occ[k];
      if (!o || o === R || /^stand/.test(k)) return k;
    }
    return list[list.length - 1];
  }
  function release(R) {
    if (R.spotKey && R.spotHome && R.spotHome.occ && R.spotHome.occ[R.spotKey] === R) delete R.spotHome.occ[R.spotKey];
    var home = R.family.home.building;
    if (home.bathBy === R) home.bathBy = null;
    R.spotKey = null; R.spotHome = null;
    endBath(R);
    R.pose = null; R.lie = 0; R.seatH = 0;
  }
  function homeRoute(R, h, key) {
    var sp = SPOT[key], pts = [], b = LVS.City.buildingAt(R.x, R.z);
    if (b === h) {
      homePath(nearestNode(h, R.x, R.z), sp.n).forEach(function (n) { pts.push(nodeW(h, n)); });
    } else {
      pts = exitPath(R);
      var from = pts.length ? pts[pts.length - 1] : { x: R.x, z: R.z };
      pts = pts.concat(streetPath(from.x, from.z, h.door.x, h.door.z));
      pts.push({ x: h.door.x, z: h.door.z });
      homePath("hallIn", sp.n).forEach(function (n) { pts.push(nodeW(h, n)); });
    }
    pts.push(W(h, sp.p[0], sp.p[1]));
    return pts;
  }
  function tripTo(R, place, into) {
    var pts = exitPath(R), from = pts.length ? pts[pts.length - 1] : { x: R.x, z: R.z };
    pts = pts.concat(streetPath(from.x, from.z, place.x, place.z));
    if (into) pts = pts.concat(into.pts);
    return pts;
  }
  function parkPoint(park, r) { return { x: park.x + (r() - 0.5) * 22, z: park.z + (r() - 0.5) * 30 }; }
  function classSeat(R) {
    var k = R.seat || 0, ci = k % 3, c = Math.floor(k / 3) % 4, row = Math.floor(k / 12) % 3;
    var cx = [-12, 0, 12][ci], dx = [-10, 2, 14][ci], x = cx - 4.2 + c * 2.8, z = -3.8 + row * 2.2 + 0.55;
    return { via: [[dx, 5.5], [dx, 3], [x + 1.2, z]], spot: [x, z, Math.PI] };
  }

  /* start doing act (and walk there); teleport = put them straight there */
  /* ---------------- trips by auto (js/04b-autos.js) ----------------
     out: walk to the stand → wait → ride → there (pray at the temple, or
     stroll about an island place); back: walk to the stop → wait → ride →
     home again. The schedule can't pull someone off an auto or off an
     island: a change of plan while they're out sends them back first. */
  var OUTINGS = ["town", "desert", "lake", "forest", "harbour", "jetty", "peaks"];
  var templeSlot = 0;
  function gameNow() { return clock.day * 1440 + clock.min; }
  function placeName(key) { var p = LVS.Islands && LVS.Islands.place(key); return p ? p.name : key; }
  function standWait(R) { return { x: -10.6 + (R.rnd() - 0.5) * 0.8, z: -30 + (R.rnd() - 0.5) * 3 }; }
  // up the seafront footpath to the north end, across to Sagar Ferry Ghat and out along its pier
  function toFerry(R, end) {
    var pts = exitPath(R), from = pts.length ? pts[pts.length - 1] : { x: R.x, z: R.z };
    if (from.x < -30) pts = pts.concat(streetPath(from.x, from.z, -33, -30), [{ x: -26, z: -30 }, { x: -15, z: -30 }]);
    pts.push({ x: -12.3, z: Math.min(from.z, -30) }, { x: -12.3, z: -205 }, { x: -6, z: -266 }, { x: 20, z: -275 }, { x: 52, z: -275 }, end);
    return pts;
  }
  function toStand(R, end) {
    var pts = exitPath(R), from = pts.length ? pts[pts.length - 1] : { x: R.x, z: R.z };
    if (from.x < -30) pts = pts.concat(streetPath(from.x, from.z, -33, -30), [{ x: -26, z: -30 }, { x: -15, z: -30 }]);
    pts.push(end);
    return pts;
  }
  function stopWait(key, r) {
    if (key === "temple") return { x: -46 + (r() - 0.5) * 3, z: -261.2 };
    var I = LVS.Islands, n = I.nodes()[I.stops()[key]];
    for (var k = 0; k < 12; k++) { var a = r() * Math.PI * 2, x = n.x + Math.cos(a) * 3.5, z = n.z + Math.sin(a) * 3.5; if (I.stand(x, z)) return { x: x, z: z }; }
    return { x: n.x, z: n.z };
  }
  function tripPoint(R) {
    var I = LVS.Islands, n = I.nodes()[I.stops()[R.trip.key]], r = R.rnd;
    for (var k = 0; k < 16; k++) { var x = n.x + (r() - 0.5) * 44, z = n.z + (r() - 0.5) * 44; if (I.stand(x, z) && Math.abs(I.islandY(x, z) - I.islandY(n.x, n.z)) < 5) return { x: x, z: z }; }
    return { x: n.x + (r() - 0.5) * 4, z: n.z + (r() - 0.5) * 4 };
  }
  function tripThere(R) {
    var T = R.trip; if (!T) return;
    T.stage = "there"; R.tripReady = undefined;
    T.backAt = gameNow() + (T.key === "temple" ? 40 : 60) + Math.floor(R.rnd() * 40);    // a while there, whatever the clock says
    if (T.key === "temple" && LVS.Temple && LVS.Temple.ready()) {
      var sp = LVS.Temple.prayerSpot(templeSlot++);
      go(R, LVS.Temple.wayIn().concat([{ x: sp.x, z: sp.z }]), "walk", "", { act: T.act, pose: "pray", face: sp.face });
    } else go(R, [tripPoint(R)], "walk", "", { act: T.act, wander: true });
    R.doing = doingText(R);
  }
  function tripBack(R) {
    var T = R.trip; if (!T) return;
    release(R);
    T.stage = "back"; R.tripReady = false;
    var pts = T.key === "temple" && LVS.Temple && LVS.Temple.inside(R.x, R.z) ? LVS.Temple.wayIn().slice().reverse() : [];
    pts.push(stopWait(T.key, R.rnd));
    go(R, pts, "walk", "", { act: T.act, tripBackWait: true });
    R.doing = doingText(R);
  }
  function tripHome(R) {
    R.trip = null; R.tripReady = undefined; R.noTripDay = clock.day; R.state = "stay";
    begin(R, wanted(R, hourNow()), false);
  }
  function tripRequest(R, from, to, back) {
    var T = R.trip;
    T.since = gameNow();
    T.req = LVS.Autos.request(R, from, to, {
      boarded: function () { if (R.trip) { R.trip.stage = back ? "backRide" : "ride"; R.doing = doingText(R); } },
      arrived: function () { if (back) tripHome(R); else tripThere(R); },
      gaveUp: function () { if (R.trip) tripRequest(R, from, to, back); }
    });
  }
  // the schedule wants something else: what that means for someone out on a trip
  function tripIntercept(R, act) {
    var T = R.trip;
    if ((T.stage === "toFerry" || T.stage === "ferryWait") && (act === "sleep" || gameNow() - T.t0 > 420)) {
      if (LVS.Ferry) LVS.Ferry.unqueue(R); R.trip = null; R.tripReady = undefined; R.noTripDay = clock.day; return false;
    }
    if (act === "sleep" || ((T.stage === "toStand" || T.stage === "wait") && gameNow() - T.t0 > 200)) {
      if (T.stage === "toStand" || T.stage === "wait") { if (T.req) LVS.Autos.cancel(T.req); R.trip = null; R.tripReady = undefined; R.noTripDay = clock.day; return false; }
    }
    if (T.stage === "there" && gameNow() >= (T.backAt || 0)) { tripBack(R); return true; }
    return true;          // set out, riding, there for a while, or on the way back: they carry on
  }
  // checked every so often: nobody waits for ever
  function tripWatch(R) {
    var T = R.trip; if (!T) return;
    if (T.stage === "there" && gameNow() >= (T.backAt || 0) + 30 && !R.talk) { tripBack(R); return; }
    if (!T.req) return;
    // their auto has pulled up: walk over to it (it may have stopped in the far lane)
    var Q = T.req, A = Q.auto;
    if (Q.status === "coming" && A && !A.path.length && R.state === "stay" && !R.talk && (T.stage === "wait" || T.stage === "backWait")) {
      var am = A.car.mesh.position, dA = Math.hypot(am.x - R.x, am.z - R.z);
      if (dA > 3) {
        var sx = Math.cos(A.car.yaw), sz = -Math.sin(A.car.yaw), side = (R.x - am.x) * sx + (R.z - am.z) * sz < 0 ? -1 : 1;
        go(R, [{ x: am.x + sx * side * 1.4, z: am.z + sz * side * 1.4 }], "walk", "", { act: R.act });
      }
    }
    var waited = gameNow() - (T.since || gameNow());
    if (T.stage === "wait" && T.req.status === "wait" && waited > 30) {
      LVS.Autos.cancel(T.req); R.trip = null; R.tripReady = undefined; R.noTripDay = clock.day;
      begin(R, wanted(R, hourNow()), false);
    } else if (T.stage === "backWait" && T.req.status === "wait" && waited > 45) {
      // no auto to be had: a neighbour's car brings them home (out of your sight)
      var p = st.player, far = Math.hypot(p.x - R.x, p.z - R.z) > 90 && Math.hypot(p.x + 11, p.z + 30) > 60;
      if (far) { LVS.Autos.cancel(T.req); R.x = -10.6; R.z = -30; tripHome(R); }
    }
  }

  function begin(R, act, teleport) {
    if (R.ride && R.ride.driver) { if (act !== "work") { if (R.ride.traffic && LVS.Traffic) LVS.Traffic.endShift(R); else if (LVS.Autos) LVS.Autos.endShift(R); } return; }   // finishing the shift first
    if (R.ride) return;                                                                   // in the back of an auto: it carries on
    // undressed (js/06l-react.js): home and nowhere else (no errand, shift or plan sends them out) until dressed
    if (R.bareSince && !R.played && !HOME_ACTS[act] && act !== "bath") { act = "tv"; if (!R.bareSince.gaveUp) R.goHome = true; }
    if (R.trip && tripIntercept(R, act)) return;
    if ((act === "temple" || act === "outing") && (teleport || !LVS.Autos || R.role === "kid")) act = "idle";
    release(R);
    var r = R.rnd, P = LVS.City.places(), home = R.family.home.building, then = { act: act }, pts = null, end = null;
    if ((act === "bath" || act === "wash") && home.bathBy && home.bathBy !== R) act = "idle";   // bathroom busy: wait
    if (act === "bath" && R.role === "kid") act = "wash";                                     // children never bathe here
    R.act = act; R.then = null; R.wander = false;
    if (HOME_ACTS[act]) {
      var key = freeSpot(R, home, act), sp = SPOT[key], loose = /^stand/.test(key);
      home.occ[key] = R; R.spotKey = key; R.spotHome = home;
      if (act === "bath" || act === "wash") home.bathBy = R;
      then = { act: act, at: home, spot: sp, key: key, face: yawIn(home, sp.y) };
      end = W(home, sp.p[0] + (loose ? (r() - 0.5) * 0.8 : 0), sp.p[1] + (loose ? (r() - 0.5) * 0.8 : 0));
      if (!teleport) { pts = homeRoute(R, home, key); pts[pts.length - 1] = end; }
    } else if (act === "work" && R.job.veh !== undefined && LVS.Traffic) {
      // their car, bus or police jeep (js/04d-traffic.js)
      end = LVS.Traffic.driverSpot(R) || standWait(R);
      then = { act: act, drive: true };
      if (!teleport) pts = toStand(R, end);
    } else if (act === "work" && R.job.kind === "driver") {
      end = (LVS.Autos && LVS.Autos.driverSpot(R)) || standWait(R);
      then = { act: act, drive: true };
      if (!teleport) pts = toStand(R, end);
    } else if (act === "outing" && LVS.Ferry && LVS.Ferry.ready() && (R.ferryNext || (R.seed + clock.day) % 3 === 0)) {
      // ⛴ by ferry (js/03n-ferry.js): walk up the seafront to the ghat and queue on the pier
      var fkey = OUTINGS[(R.seed + clock.day) % OUTINGS.length];
      R.ferryNext = false;
      R.trip = { act: act, key: fkey, stage: "toFerry", ferry: true, t0: gameNow() }; R.tripReady = false;
      end = LVS.Ferry.enqueue(R);
      then = { act: act, ferryWait: true };
      pts = toFerry(R, end);
    } else if (act === "temple" || act === "outing") {
      var key = act === "temple" ? "temple" : OUTINGS[(R.seed + clock.day) % OUTINGS.length];
      R.ferryNext = false;
      R.trip = { act: act, key: key, stage: "toStand", t0: gameNow() }; R.tripReady = false;
      if (key === "temple" && LVS.Temple && LVS.Temple.want) LVS.Temple.want();         // 📦 streamed in for them (js/03e-temple.js)
      end = standWait(R);
      then = { act: act, tripWait: true };
      pts = toStand(R, end);
    } else if (act === "work") {
      var b = R.job.place.building, ib = intoBuilding(b, R.job.sd);
      then = { act: act, at: b, exit: ib.exit, face: ib.face, pose: R.job.kind === "teacher" ? "teach" : "counter" };
      end = ib.pts[ib.pts.length - 1];
      if (!teleport) pts = tripTo(R, R.job.place, ib);
    } else if (act === "school") {
      var sc = P.filter(function (pp) { return pp.kind === "school"; })[0];
      var ib2 = intoBuilding(sc.building, classSeat(R));
      then = { act: act, at: sc.building, exit: ib2.exit, face: ib2.face, pose: "study", seat: 0.42 };
      end = ib2.pts[ib2.pts.length - 1];
      if (!teleport) pts = tripTo(R, sc, ib2);
    } else if (act === "park" || act === "play") {
      var pk = P.filter(function (pp) { return pp.kind === "park"; })[0];
      end = parkPoint(pk, r);
      then = { act: act, wander: true };
      if (!teleport) pts = tripTo(R, pk, { pts: [end] });
    } else if (act === "visit") {
      var fr = families[(families.indexOf(R.family) + 1 + (R.seed % 5)) % families.length], fh = fr.home.building;
      end = W(fh, -2.6 + (r() - 0.5), 4.6 + (r() - 0.5));
      then = { act: act, at: fh, face: yawIn(fh, -Math.PI / 2), friend: fr };
      if (!teleport) pts = tripTo(R, fr.home, { pts: [{ x: fh.door.x, z: fh.door.z }, nodeW(fh, "hallIn"), end] });
    } else if (act === "errand") {
      var shops = P.filter(function (pp) { return pp.kind === "shop"; }), want = R.wantPlace || null;
      if (!want && R.wantShop) want = shops.filter(function (pp) { return pp.shop === R.wantShop; })[0] || null;
      var shop = want && want.building ? want : pick(r, shops);
      var ib3 = intoBuilding(shop.building, visitSpot(shop.building, r));
      then = { act: act, at: shop.building, exit: ib3.exit, face: ib3.face, stay: 15 + r() * 20, shop: shop };
      end = ib3.pts[ib3.pts.length - 1];
      if (!teleport) pts = tripTo(R, shop, ib3);
    }
    R.then = then; R.dest = end ? { x: end.x, z: end.z } : null;
    if (teleport || !pts) { R.x = end.x; R.z = end.z; arrive(R); }
    else go(R, pts, "walk", "", then);
    R.doing = doingText(R);
  }
  function arrive(R) {
    var t = R.then || {};
    R.state = "stay"; R.path = [];
    if (t.exit) { R.exitPts = t.exit; R.exitIn = t.at; }
    if (t.tripWait && R.trip) { R.trip.stage = "wait"; R.tripReady = true; tripRequest(R, "stand", R.trip.key, false); }
    if (t.ferryWait && R.trip) { R.trip.stage = "ferryWait"; R.tripReady = true; R.face = Math.PI / 2; }
    if (t.tripBackWait && R.trip) { R.trip.stage = "backWait"; R.tripReady = true; tripRequest(R, R.trip.key, "stand", true); }
    if (t.drive) { if (R.job && R.job.veh !== undefined && LVS.Traffic) LVS.Traffic.boardDriver(R); else if (LVS.Autos) LVS.Autos.boardDriver(R); }
    R.face = t.face === undefined ? null : t.face;
    R.timer = t.stay || 0;
    R.wander = !!t.wander;
    if (t.wander) R.timer = 1 + R.rnd() * 4;
    R.pose = null; R.seatH = 0; R.lie = 0;
    if (t.spot) {
      var w = W(t.at, t.spot.p[0], t.spot.p[1]);
      if (!/^stand/.test(t.key)) { R.x = w.x; R.z = w.z; }
      R.pose = POSE_OF[t.act] || null; R.seatH = t.spot.seat || 0; R.lie = t.spot.lie || 0;
      // (a bath starts in update(): door shut and locked first, then clothes off)
      // 🍛 at the dining table: a plate of food in front of them, eaten away as they eat (js/03q-food.js)
      if (t.act === "eat" && /^dine/.test(t.key || "") && LVS.Food && R.face !== null) LVS.Food.homeMeal(R, w.x + Math.sin(R.face) * 0.45, w.z + Math.cos(R.face) * 0.45, R.face);
    } else if (t.pose) { R.pose = t.pose; R.seatH = t.seat || 0; }
    if (R.face !== null && (R.pose || R.lie)) R.yaw = R.face;
    R.doing = doingText(R);
  }
  function doingText(R) {
    var a = R.act, walking = R.state === "walk";
    if (R.ride && R.ride.driver) return jobText(R);
    if (R.trip) {
      var nm = placeName(R.trip.key);
      return { toFerry: "walking to Sagar Ferry Ghat, to take the ferry to " + nm, ferryWait: "waiting on the pier at Sagar Ferry Ghat for the ferry, going to " + nm,
        ferryRide: "on the ferry across the bay, going to " + nm, toStand: "walking to the auto stand, to go to " + nm, wait: "waiting at the auto stand for an auto to " + nm, ride: (R.trip.bus ? "riding the bus to " : "riding in an auto-rickshaw to ") + nm,
        there: R.trip.key === "temple" ? (walking ? "walking into the temple" : "praying before Lord Jagannath at Shri Jagannath Mandir") : "out at " + nm + " on the islands",
        back: "heading back to the auto stop at " + nm, backWait: "waiting for an auto home from " + nm, backRide: (R.trip.bus ? "riding the bus home from " : "riding home in an auto-rickshaw from ") + nm }[R.trip.stage] || "out at " + nm;
    }
    if (R.bareSince && R.bareSince.gaveUp) return "staying in: nothing that fits to wear";
    if (R.bareSince && R.goHome) return LVS.City.buildingAt(R.x, R.z) === R.family.home.building ? "getting dressed" : "hurrying home to get dressed";
    if (a === "work") return walking ? "going to work" : jobText(R);
    var d = DOING[a] || "at home";
    if (a === "visit" && R.then && R.then.friend) d = "visiting the " + R.then.friend.surname + " family";
    if (a === "errand" && R.then && R.then.shop) d = "shopping at the " + (R.then.shop.label || "shop").toLowerCase();
    if (!walking) return d;
    if (a === "school") return "walking to school";
    if (HOME_ACTS[a]) return LVS.City.buildingAt(R.x, R.z) === R.family.home.building ? (a === "sleep" ? "going to bed" : d) : "going home";
    return "on the way: " + d;
  }

  /* ---------------- bathing (adults only, in their own bathroom) ---------------- */
  var waterGeo = null, waterMat = null;
  function makeBare(R) {
    if (!R.bare) {
      var K = kinds[formOf(R)], rig = cloneRig(K.rig, false);
      rig.ankOffL = null;
      rig.root.traverse(function (o) {
        if (!(o.isMesh || o.isSkinnedMesh) || !o.material) return;
        o.frustumCulled = false;
        tintPart(o, formOf(R), R.skin, R.grey, R.seed, function () { return 0.5; });
      });
      rig.root.userData.keySeed = R.seed;
      rig.root.scale.copy(R.root.scale);
      rig.root.rotation.order = "YXZ";
      rig.root.userData.noEdit = true;
      rig.root.visible = false;
      st.scene.add(rig.root);
      R.bare = rig; R.bareClips = {};
    }
  }
  /* 🛁 In the bathroom they shut the door and lock it first; only once it's shut do they undress
     (their own body, a 3D character's body they live in, or a base body alike). Done, they dress
     and unlock. Children never undress: they wash, dressed (wanted() sends them to "wash"). */
  function bathDoorReady(R, gdt) {
    var D = LVS.Doors; if (!D || !D.occupy) return true;
    var h = R.family.home.building, at = W(h, -0.5, -3.1);
    if (!R.bathDoor) { R.bathDoor = D.occupy(at.x, at.z, R) || "none"; R.bathWait = 0; }
    if (R.bathDoor === "none") return true;                      // a bathroom without a door (none in town, so far)
    R.bathWait += gdt;
    return D.shut(R.bathDoor) || R.bathWait > 4;
  }
  function startBath(R) {
    if (R.role === "kid" || !R.root || R.played) return;         // children never undress
    if (R.body) {                                                // a 3D body (theirs, or one they live in): clothes off
      if (!R.body.rig || !LVS.Wardrobe) return;
      try { LVS.Wardrobe.removeCloth(R.body.rig); } catch (e) { return; }
      R.bathCloth = true;
    } else makeBare(R);
    if (!waterGeo) {
      waterGeo = new THREE.BufferGeometry(); waterGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(70 * 6), 3));
      waterMat = new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.55 });
    }
    R.water = new THREE.LineSegments(waterGeo.clone(), waterMat);
    R.water.userData.noEdit = true; R.water.frustumCulled = false;
    st.scene.add(R.water);
    R.bathing = true;
  }
  function endBath(R) {
    var door = R.bathDoor; R.bathDoor = null;
    if (R.bathing) {
      R.bathing = false;
      if (R.bare) R.bare.root.visible = false;
      if (R.water) { st.scene.remove(R.water); R.water.geometry.dispose(); R.water = null; }
      if (R.bathCloth) { R.bathCloth = false; try { redress(R); } catch (e) {} }    // dressed again before the door opens
    }
    if (door && door !== "none" && LVS.Doors && LVS.Doors.vacate) LVS.Doors.vacate(door, R);
  }
  function animateWater(R, t) {
    var h = R.family.home.building, rose = W(h, -1.6, -6.55);      // the shower rose, at the back of the cubicle
    var a = R.water.geometry.attributes.position, y0 = R.y + 1.95;
    for (var i = 0; i < a.count / 2; i++) {
      var ph = ((t * 1.6 + i * 0.137) % 1), ang = i * 2.39, rr = 0.03 + 0.14 * ((i * 0.618) % 1);
      var x = rose.x + Math.cos(ang) * rr, z = rose.z + Math.sin(ang) * rr, y = y0 - ph * 1.9;
      a.setXYZ(i * 2, x, y, z); a.setXYZ(i * 2 + 1, x, y - 0.12, z);
    }
    a.needsUpdate = true;
  }

  /* ---------------- per frame ---------------- */
  var thinkT = 0;
  function update(dt) {
    if (!st) return;
    // the clock runs from the start, so the light changes even before people load
    if (st.appMode === "game") {
      clock.min += dt * clock.speed;
      if (clock.min >= 1440) { clock.min -= 1440; clock.day++; }
    }
    if (!(frame++ % 10)) { daylight(hourNow()); clockPill(); }
    // fighting (and its Punch/Block buttons) works from the start; people
    // join in once they have loaded
    if (LVS.Fight) { LVS.Fight.init(st, LVS.Population); if (!ready) LVS.Fight.update(dt); }
    if (!ready) return;
    var gdt = dt * clock.speed, h = hourNow();
    var p = st.player, inCar = !!p.inVehicle;
    var px = inCar ? p.inVehicle.mesh.position.x : p.x, pz = inCar ? p.inVehicle.mesh.position.z : p.z;
    if (st.focus) { px = st.focus.x; pz = st.focus.z; }      // watching someone (js/06c-cast.js): detail follows them
    var pin = inCar && !st.focus ? null : LVS.City.indoor();
    var cam = st.camera;
    if (!frustum) { frustum = new THREE.Frustum(); projM = new THREE.Matrix4(); sph = new THREE.Sphere(new THREE.Vector3(), 1.3); }
    projM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projM);
    for (var q = 0; q < 2 && queue.length; q++) { try { embody(queue.shift()); } catch (e) { if (window.console) console.warn("Population:", e.message); } }
    thinkT += dt;
    var think = false;
    if (thinkT > 0.25) { thinkT = 0; think = true; }
    var park = null;

    for (var i = 0; i < residents.length; i++) {
      var R = residents[i];
      if (R.played) {                       // the player is living their day (js/06c-cast.js)
        R.x = p.x; R.z = p.z; R.yaw = p.yaw; R.vx = R.vz = 0;
        if (think) R.inside = LVS.City.buildingAt(R.x, R.z);
        continue;
      }
      // nobody ends up out at sea (a shove, a fight, a bad path): back to their front door
      if (think && !R.ride && !R.trip && !R.swim && !R.ctl && LVS.Islands && LVS.Islands.stand && !LVS.Islands.stand(R.x, R.z) &&
        !(LVS.Swim && LVS.Islands.sea && LVS.Islands.sea(R.x, R.z) && LVS.Swim.resident(R))) {     // adults in the sea swim (js/03o-swim.js)
        var hd = R.family.home.building.door;
        if (hd) { R.x = hd.x; R.z = hd.z; R.path = []; R.state = "stay"; try { begin(R, wanted(R, h), false); } catch (e) {} }
      }
      var dxp = R.x - px, dzp = R.z - pz, d2 = dxp * dxp + dzp * dzp, near = d2 < 3600;
      // --- the schedule: change what they're doing when the clock says so
      if (think && !R.talk && !R.ctl && !R.gest) {
        var want = wanted(R, h);
        if (want !== R.act) {
          var busy = (want === "bath" || want === "wash") && R.family.home.building.bathBy && R.family.home.building.bathBy !== R;
          if (!busy) begin(R, want, false);
          else if (R.act !== "idle") begin(R, "idle", false);
        }
      }
      if (R.ctl) R.vx = R.vz = 0;          // in a fight (js/06f-fight.js) moves them itself
      else if (R.gest && LVS.Gestures) LVS.Gestures.step(R, dt);   // a move (js/06m-gestures.js)
      else if (R.talk) {                      // talking with you: stop, and turn to you unless seated
        R.vx = R.vz = 0;
        if (!R.seatH && !R.lie) R.face = Math.atan2(px - R.x, pz - R.z);
      }
      if (think && R.trip) tripWatch(R);
      if (think && R.act === "work" && R.job && R.job.kind === "driver" && !R.ride && R.state === "stay" && LVS.Autos) LVS.Autos.boardDriver(R);
      if (think && R.act === "work" && R.job && R.job.veh !== undefined && !R.ride && R.state === "stay" && !R.ctl && LVS.Traffic) LVS.Traffic.boardDriver(R);
      if (R.state === "stay" && !R.talk && !R.ctl && !R.gest) {
        R.vx = R.vz = 0;
        if (R.act === "bath" && !R.bathing && R.root && R.spotKey === "shower" && R.role !== "kid" && bathDoorReady(R, gdt)) startBath(R);
        if (R.timer > 0) {
          R.timer -= gdt;
          if (R.timer <= 0) {
            if (R.wander && R.trip) go(R, [tripPoint(R)], "walk", "", { act: R.act, wander: true });   // strolling about an island place
            else if (R.wander) {              // stroll or play: another spot in the park
              park = park || LVS.City.places().filter(function (pp) { return pp.kind === "park"; })[0];
              go(R, [parkPoint(park, R.rnd)], "walk", "", { act: R.act, wander: true });
            } else if (R.act === "errand") begin(R, "errand", false);
          }
        }
      }
      if (R.state === "walk" && !R.talk && !R.ctl && !R.gest) {
        var tgt = R.path[0];
        if (!tgt) arrive(R);
        else {
          var tx = tgt.x - R.x, tz = tgt.z - R.z, dl = Math.sqrt(tx * tx + tz * tz);
          if (dl < 0.3 || (R.path.length > 1 && dl < 0.8)) {
            R.path.shift();
            if (!R.path.length) arrive(R);
          } else {
            var sp = R.act === "play" ? R.speed * 1.6 : R.speed;
            var ox = R.x, oz = R.z, stepL = Math.min(dl, sp * dt);
            R.vx = tx / dl * sp; R.vz = tz / dl * sp;
            R.x += tx / dl * stepL; R.z += tz / dl * stepL;
            if (near && R.path.length > 1) {
              var rs = PH.resolveCircle(R.x, R.z, 0.24); R.x = rs.x; R.z = rs.z;
              var so = st.instructor ? null : PH.separate(R.x, R.z, 0.24, px, pz, inCar ? 1.6 : 0.35); if (so) { R.x = so.x; R.z = so.z; }
            }
            if (Math.hypot(R.x - ox, R.z - oz) < stepL * 0.25) { R.stuck += dt; if (R.stuck > 1.5) { R.path.shift(); R.stuck = 0; } } else R.stuck = 0;
            R.face = Math.atan2(R.vx, R.vz);
          }
        }
      }
      if (R.face !== null && R.face !== undefined) {
        var dy = R.face - R.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        R.yaw += dy * Math.min(1, dt * 7);
      }
      if (think || R.state === "walk" || R.ctlMove) R.inside = LVS.City.buildingAt(R.x, R.z);
      // --- draw
      if (!R.root) continue;
      var vis = d2 < 8100;
      if (vis && R.inside && R.inside !== pin) {
        var bb = R.inside;
        var ex = Math.max(bb.minX - px, 0, px - bb.maxX), ez = Math.max(bb.minZ - pz, 0, pz - bb.maxZ);
        vis = ex * ex + ez * ez < 16;
      }
      var lying = !!(R.lie && R.state === "stay"), kl = R.ctl ? (R.ctlLie || 0) : 0;   // kl: knocked down
      R.y = R.ride ? (R.rideY || 0) : PH.groundY(R.x, R.z) + (lying ? R.lie + 0.1 * R.root.scale.y / 0.97 : 0.12 * kl);
      if (vis) { sph.center.set(R.x, R.y + 0.9, R.z); vis = frustum.intersectsSphere(sph); }
      var bare = !!((R.bathing || R.undressed) && !R.body && R.bare), draw = bare ? R.bare : R.rig;
      R.root.visible = vis && !bare;
      if (R.bare) R.bare.root.visible = vis && bare;
      if (R.water) { R.water.visible = vis; if (vis) animateWater(R, st.elapsed + i * 0.37); }
      if (!vis) continue;
      draw.root.rotation.order = "YXZ";
      draw.root.position.set(R.x, R.y, R.z);
      draw.root.rotation.set(lying ? -Math.PI / 2 : (R.swim && R.swimPitch !== undefined ? R.swimPitch : -Math.PI / 2 * kl), R.yaw, 0);
      var GF = !R.ctl && R.gest && LVS.Gestures ? LVS.Gestures.frame(R) : null;
      var moving = R.ctl ? !!R.ctlMove : GF ? GF.moving : (R.state === "walk" && (R.vx || R.vz));
      var spd = moving ? (R.ctl ? R.ctlSpeed : GF ? GF.speed : (R.act === "play" ? R.speed * 1.6 : R.speed)) : 0;
      R.animT += dt * (moving ? Math.max(0.6, Math.min(1.6, spd / 1.3)) : 1);
      // a body with its own clips does its day with them (js/06v-ownmoves.js)
      // 🎞 your choices (js/06w-animset.js; never for a child), else the body's own clips
      var us = LVS.AnimSet ? LVS.AnimSet.forResident(R, draw, { moving: moving, spd: spd, GF: GF, lying: lying }) : null;
      var own = us ? (us.native ? us : null) : (LVS.OwnMoves && draw.native ? LVS.OwnMoves.pick(R, draw, { moving: moving, GF: GF, lying: lying }) : null);
      var every = d2 < 625 ? 1 : (d2 < 2500 ? 2 : 4), fresh = false;
      if (us && us.frames) {
        if ((frame + i) % every === 0) {
          LVS.Animator.update(draw, "pose", us.t, R.body ? R.body.restPose : kinds[formOf(R)].restPose, { pose: us.frames });
          if (LVS.Talk && d2 < 625) LVS.Talk.face(R, draw, dt, d2);
        }
        var shu = d2 < 900; if (shu !== R.shadow) { R.shadow = shu; R.meshes.forEach(function (m) { m.castShadow = shu; }); }
        continue;
      }
      if (own) {
        if ((frame + i) % every === 0) {
          LVS.Animator.update(draw, "pose", own.t, R.body ? R.body.restPose : kinds[formOf(R)].restPose, { pose: { native: own.name, hipsY: own.hipsY } });
          fresh = true;
          if (LVS.Talk && d2 < 625) LVS.Talk.face(R, draw, dt, d2);
        }
        if (own.flat && !LVS.OwnMoves.place(R, draw, own, fresh) && !own.user) own = null;   // (your choice stays, as laid)
        if (own) { var sh0 = d2 < 900; if (sh0 !== R.shadow) { R.shadow = sh0; R.meshes.forEach(function (m) { m.castShadow = sh0; }); } continue; }
      }
      if ((frame + i) % every === 0) {
        var clips = null, at = R.animT;
        if (R.ctl) { clips = R.ctlClip || null; if (clips) at = R.ctlT; }
        else if (GF && GF.clip) { clips = GF.clip; at = GF.t; }
        else if (R.swim && LVS.Swim) clips = LVS.Swim.clip(R.swim.pose);         // swimming, treading water, thrashing
        else if (!moving && (R.state === "stay" || R.state === "ride") && R.pose && !(R.talk && !R.seatH)) {
          if (bare) clips = poseClip(R.bareClips, draw, draw.root.scale.y, R.pose, R.seatH);
          else clips = poseClip(R.clips || (R.clips = {}), draw, draw.root.scale.y, R.pose, R.seatH);
        }
        LVS.Animator.update(draw, moving ? (spd > 2 ? "sprint" : "walk") : (clips ? "pose" : "idle"), at, R.body ? R.body.restPose : kinds[formOf(R)].restPose, clips);
        if (LVS.Talk && d2 < 625) LVS.Talk.face(R, draw, dt, d2);     // blinking, talking, looking (js/06e-talk.js)
      }
      var sh = d2 < 900;
      if (sh !== R.shadow) { R.shadow = sh; R.meshes.forEach(function (m) { m.castShadow = sh; }); }
    }
    if (LVS.Talk) LVS.Talk.update(dt);
    if (LVS.Fight) LVS.Fight.update(dt);
    if (LVS.Ages) LVS.Ages.update(dt, px, pz);          // walking sticks, babies and toddlers (js/06q-ages.js)
  }

  /* ---------------- someone else's body (Cast → Swap) ----------------
     A resident can live their day in a loaded 3D character's body (its own
     rig, weights and animations); their own body waits, hidden. */
  function setBody(R, snap) {
    if (!R || !snap || !snap.root) return false;
    if (!R.own) R.own = { rig: R.rig, root: R.root, meshes: R.meshes };
    if (R.own.root && R.own.root.parent) R.own.root.parent.remove(R.own.root);
    if (R.body && R.body !== snap && R.body.root.parent) R.body.root.parent.remove(R.body.root);   // their own body, under a swap
    endBath(R);
    R.body = snap; R.rig = snap.rig; R.root = snap.root; R.clips = {};
    st.scene.add(snap.root);
    snap.root.visible = true;
    R.meshes = []; snap.root.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) { o.castShadow = true; R.meshes.push(o); } });
    R.shadow = true;
    return true;
  }
  function restoreBody(R) {
    if (!R || !R.body) return null;
    var snap = R.body;
    if (snap.root.parent) snap.root.parent.remove(snap.root);
    if (R.personal && snap !== R.personal) { setBody(R, R.personal); return snap; }   // back in their own body
    R.body = null; R.clips = {};
    if (R.own) {
      R.rig = R.own.rig; R.root = R.own.root; R.meshes = R.own.meshes || [];
      if (R.root) st.scene.add(R.root);
    }
    R.own = null;
    if (R.outfitStale) changeOutfit(R, R.outfit);
    return snap;
  }
  /* ---------------- changing clothes ----------------
     What a resident may wear: their kind's everyday outfits, the elders'
     ones for elders, a uniform only for that job. An AI brain picks from
     these and changes at home (js/06k-brain.js). */
  function wardrobeOf(R) {
    return OUT[R.kind].filter(function (o) { return (!o.job || (R.job && R.job.kind === o.job)) && (R.role === "elder" || !o.elder); });
  }
  function changeOutfit(R, idx) {
    var o = OUT[R.kind][idx];
    if (!o || !kinds[formOf(R)] || R.played || R.bathing || wardrobeOf(R).indexOf(o) < 0) return false;
    if (idx === R.outfit && !R.outfitStale) return true;
    R.outfit = idx; R._look = null; R.outfitStale = false;
    if (R.personal) {                                  // their own body: dressed from their wardrobe
      var id = "res-" + R.id, mine = LVS.Wardrobe.OUTFITS.filter(function (w) { return w.who === id && w.name === o.name; })[0];
      if (mine) {
        try { localStorage.setItem("lvs-outfit-name-" + id, mine.name); } catch (e) {}
        try { LVS.Wardrobe.dress(R.personal.rig, R.personal.joints, mine); } catch (e) { if (window.console) console.warn("Outfit:", e.message); }
      }
      return true;
    }
    if (R.body || !R.root) { R.outfitStale = !!R.body; return true; }   // in a borrowed body: changes when they're back
    var old = R.root, vis = old.visible;
    if (old.parent) old.parent.remove(old);
    embody(R);
    R.root.visible = vis; R.clips = {};
    if (R.faceParts) { R.rig.bones[2].add(R.faceParts.g); R.faceParts.rig = R.rig; }
    return true;
  }
  /* ---------------- undressed by choice (an adult, at home, js/06k-brain.js comfort) ---------------- */
  function undress(R) {
    if (!R || R.role === "kid" || R.played || !R.root || R.bathing || R.undressed) return false;     // children never undress
    if (R.personal && R.personal.customSrc) {                    // their own body: take the outfit off
      try { localStorage.setItem("lvs-outfit-name-res-" + R.id, ""); LVS.Wardrobe.removeCloth(R.personal.rig); } catch (e) { return false; }
    } else if (R.body) return false;                             // a borrowed body: no
    else makeBare(R);
    R.undressed = true; R._look = null;
    return true;
  }
  function dress(R) {
    if (!R || !R.undressed) return false;
    R.undressed = false; R._look = null;
    if (R.personal && R.personal.customSrc) redress(R);
    return true;
  }
  // put their clothes back on (left undressed, e.g. after you played them): their outfit, or their body's default
  function redress(R) {
    if (!R || R.played || R.bathing || !kinds[formOf(R)]) return false;
    var o = OUT[R.kind][R.outfit];
    if (R.personal && R.personal.customSrc) {
      var id = "res-" + R.id, key = "lvs-outfit-name-" + id, W = LVS.Wardrobe;
      var mine = o && W.OUTFITS.filter(function (w) { return w.who === id && w.name === o.name; })[0];
      if (!mine) { try { localStorage.removeItem(key); mine = LVS.Main.currentOutfit(R.personal.customSrc); } catch (e) { mine = null; } }
      // nothing of theirs that fits? anything proper from that body's wardrobe — they never stay stuck bare
      var on = LVS.Main.dressSnap ? LVS.Main.dressSnap(R.personal.customSrc, R.personal.rig, R.personal.joints, mine) : null;
      if (!on) return false;
      try { localStorage.setItem(key, on.name); } catch (e) {}
      R._look = null;
      return true;
    }
    if (R.body && R.body !== R.personal) {             // living in a 3D character's body (a swap)
      var ok = !!(LVS.Main.redressBody && LVS.Main.redressBody(R.body)); R._look = null; return ok;
    }
    R.outfitStale = true;
    return changeOutfit(R, R.outfit);
  }
  // the pose of what they're doing (sitting, cooking, asleep ...) on a rig
  function poseFor(R, rig) {
    if (!R || !R.pose) return null;
    var cache = R.playClips || (R.playClips = {});
    if (cache._rig !== rig) { for (var k in cache) delete cache[k]; cache._rig = rig; }
    return poseClip(cache, rig, rig.root.scale.y, R.pose, R.seatH);
  }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }

  /* ---------------- start ---------------- */
  function init(state) {
    if (started) return;
    started = true; st = state; PH = LVS.Physics;
    if (LVS.Ages) LVS.Ages.init(state);
    st.residents = residents;
    // outside the game (studios) the light goes back to normal and the clock pill hides
    setInterval(function () {
      if (st.appMode === "game") return;
      if (pill) pill.style.display = "none";
      if (light.lastExp !== null && Math.abs(st.renderer.toneMappingExposure - light.lastExp) < 1e-4) { st.renderer.toneMappingExposure = light.baseExp; light.lastExp = null; }
    }, 700);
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
        residents.forEach(function (R) { if (kinds[formOf(R)]) need[formOf(R) + ":" + R.outfit] = [formOf(R), R.outfit]; });
        return Object.keys(need).reduce(function (chain, key) {
          return chain.then(function () { return new Promise(function (res) { setTimeout(res, 16); }); })
            .then(function () { template(need[key][0], need[key][1]); })
            .catch(function (e) { if (window.console) console.warn("Population: outfit " + key + " failed:", e && e.message ? e.message : e); });
        }, Promise.resolve());
      }).then(function () {
        residents.forEach(function (R) { if (kinds[formOf(R)] && templates[formOf(R) + ":" + R.outfit]) queue.push(R); });
        // closest people first
        queue.sort(function (a, b) { return Math.hypot(a.x - st.player.x, a.z - st.player.z) - Math.hypot(b.x - st.player.x, b.z - st.player.z); });
        ready = true;
        setTimeout(loadWomen, 3000);
        if (LVS.Talk) LVS.Talk.init(st, LVS.Population);
        if (LVS.Fight) LVS.Fight.init(st, LVS.Population);
      });
    }, 500);
  }

  return { init: init, update: update, ready: function () { return ready; },
    // talk, fights and faces never pick the resident you are playing
    residents: function () { return residents.filter(function (R) { return !R.played; }); }, all: function () { return residents; },
    families: function () { return families; }, kindRest: function (k) { return kinds[k] ? kinds[k].restPose : {}; }, kindOf: function (k) { return kinds[k]; },
    // back to the day's schedule (a driver whose auto is parked for the night)
    resume: function (R) { R.ride = null; R.state = "stay"; begin(R, wanted(R, hourNow()), false); },
    // a seated pose for any rig (you, riding in the back of an auto)
    rideClip: function (rig, s, name, seat) { return poseClip(rig._rideClips || (rig._rideClips = {}), rig, s, name, seat); },
    tripThere: tripThere, tripHome: tripHome,
    // a body of a kind in an outfit (toddlers, js/06q-ages.js), not in the scene; home spots in world space
    bodyRig: function (kind, oi, seed, skin) { return kinds[kind] ? bodyRig(kind, oi, seed, skin, false) : null; },
    homeW: function (fam, lx, lz) { var b = fam && fam.home && fam.home.building; return b ? W(b, lx, lz) : null; },
    homeYaw: function (fam, ly) { var b = fam && fam.home && fam.home.building; return b ? yawIn(b, ly) : ly; },
    KINDS: KINDS, hourNow: hourNow, clockText: clockText, wanted: wanted, begin: begin, arrive: arrive, release: release, doingText: doingText,
    setBody: setBody, restoreBody: restoreBody, poseFor: poseFor, personalize: personalize, residentOutfits: residentOutfits,
    wardrobeOf: wardrobeOf, changeOutfit: changeOutfit, redress: redress, undress: undress, dress: dress,
    approachPath: approachPath, clock: clock, addPerson: addPerson, removePerson: removePerson, addFamily: addFamily, movePerson: movePerson, rebody: rebody, freeHomes: freeHomes, visitSpot: visitSpot, gameNow: gameNow, _begin: begin, _release: release, _wanted: wanted, _streetPath: streetPath, _kinds: kinds, _templates: templates, OUTFITS: OUT };
})();
