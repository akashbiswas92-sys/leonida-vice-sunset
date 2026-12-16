/* Wardrobe: modern outfits for the bundled hero, built from her own
   skinned body so every garment deforms with her.

   A garment is the body surface pushed out a little, cut by a smooth
   "inside" field (metres; > 0 = covered). The field is stored per vertex
   (aCut) and the fragment shader discards where it goes negative, so
   hems, necklines and crop lines are clean curves rather than jagged
   triangle edges. Fabric (denim twill, rib knit, fleece, lycra, satin,
   leather, suiting, canvas) and details (hems, stitching, seams, pockets,
   waistbands, laces, soles) are procedural in the shader, in the body's
   rest space, so they stick to the cloth while she moves. Skin that is
   fully covered is hidden, so nothing pokes through. */
LVS.Wardrobe = (function () {
  var FAB = { cotton: 0, rib: 1, denim: 2, fleece: 3, lycra: 4, satin: 5, leather: 6, suit: 7, canvas: 8 };
  var STYLE = { plain: 0, tee: 1, hoodie: 2, blazer: 3, jacket: 4, jeans: 5, cargo: 6, joggers: 7, shoes: 8, bra: 9, trousers: 10, skirt: 11 };
  function hex(c) { return typeof c === "string" ? parseInt(c.replace("#", ""), 16) : c; }

  /* Outfits: pieces drawn inside -> out. */
  var OUTFITS = [
    { name: "Street denim", pieces: [
      { kind: "top", style: "tee", neck: "crew", sleeve: 0.28, hem: 0.62, fit: 0.010, color: 0xf2efe8, fabric: "rib" },
      { kind: "bottom", style: "jeans", waist: 0.9, leg: 1.0, fit: 0.014, flare: 0.02, color: 0x7d9cc4, color2: 0xc9973f, fabric: "denim" },
      { kind: "shoes", style: "sneaker", color: 0xf4f4f2, color2: 0xffffff }] },
    { name: "Hoodie & joggers", pieces: [
      { kind: "top", style: "hoodie", neck: "crew", sleeve: 1.02, hem: 0.02, fit: 0.042, color: 0x9ea3a8, fabric: "fleece" },
      { kind: "bottom", style: "joggers", waist: 0.6, leg: 0.97, fit: 0.024, cuff: true, color: 0x26282c, fabric: "fleece" },
      { kind: "shoes", style: "sneaker", color: 0xf4f4f2, color2: 0xe9e9e6 }] },
    { name: "Bikini", pieces: [
      { kind: "bikiniTop", color: 0xe0574a, fabric: "lycra" },
      { kind: "bikiniBottom", color: 0xe0574a, fabric: "lycra" }] },
    { name: "Athleisure", pieces: [
      { kind: "top", style: "bra", neck: "scoop", sleeve: -1, hem: 1.0, straps: 0.5, fit: 0.005, color: 0x16171b, fabric: "lycra" },
      { kind: "bottom", style: "plain", waist: 1.0, leg: 0.92, fit: 0.006, color: 0x5b3a5e, fabric: "lycra" },
      { kind: "shoes", style: "sneaker", color: 0x2a2c31, color2: 0xf0f0ee }] },
    { name: "Office chic", pieces: [
      { kind: "top", style: "plain", neck: "scoop", sleeve: -1, hem: 0.35, straps: 0.45, fit: 0.008, color: 0x1b1b1d, fabric: "satin" },
      { kind: "bottom", style: "trousers", waist: 0.85, leg: 1.0, fit: 0.02, flare: 0.07, color: 0x1e1f23, fabric: "suit" },
      { kind: "top", style: "blazer", neck: "v", vDepth: 0.30, sleeve: 0.98, hem: -0.05, fit: 0.034, color: 0xe6dccb, color2: 0x3a3127, fabric: "suit" },
      { kind: "shoes", style: "loafer", color: 0x141414, color2: 0x141414 }] },
    { name: "Slip dress", pieces: [
      { kind: "top", style: "plain", neck: "square", sleeve: -1, hem: 0.0, straps: 0.18, fit: 0.007, color: 0xc9a877, fabric: "satin" },
      { kind: "skirt", hem: -0.75, flare: 1.18, color: 0xc9a877, fabric: "satin" },
      { kind: "shoes", style: "sandal", color: 0x6b4a2e, color2: 0x6b4a2e }] },
    { name: "Y2K pleats", pieces: [
      { kind: "top", style: "tee", neck: "crew", sleeve: 0.2, hem: 0.72, fit: 0.007, color: 0xf3b8cc, color2: 0xffffff, fabric: "rib", print: 1 },
      { kind: "skirt", hem: 0.45, flare: 1.28, pleats: 16, color: 0x2a3550, color2: 0x9aa7c7, fabric: "suit" },
      { kind: "shoes", style: "sneaker", color: 0xffffff, color2: 0xe8e2d8, chunky: true }] },
    { name: "Cargo", pieces: [
      { kind: "top", style: "plain", neck: "scoop", sleeve: -1, hem: 0.55, straps: 0.6, fit: 0.007, color: 0x121315, fabric: "rib" },
      { kind: "bottom", style: "cargo", waist: 0.5, leg: 1.0, fit: 0.03, flare: 0.03, color: 0x59603f, color2: 0x3c4129, fabric: "canvas" },
      { kind: "shoes", style: "boot", color: 0x1a1918, color2: 0x0d0d0d }] },
    { name: "Biker", pieces: [
      { kind: "top", style: "tee", neck: "crew", sleeve: 0.25, hem: 0.3, fit: 0.009, color: 0xf2f0ec, fabric: "cotton", print: 2, color2: 0x1d2a44 },
      { kind: "bottom", style: "jeans", waist: 0.75, leg: 1.0, fit: 0.009, color: 0x2f3e5c, color2: 0xb88a3a, fabric: "denim" },
      { kind: "top", style: "jacket", neck: "v", vDepth: 0.16, sleeve: 1.0, hem: 0.12, fit: 0.03, color: 0x161616, color2: 0xb9bcc2, fabric: "leather" },
      { kind: "shoes", style: "boot", color: 0x161616, color2: 0x0b0b0b }] },

    /* Zia's own wardrobe (who: "zia"): young, bright, casual */
    { name: "Campus", who: "zia", pieces: [
      { kind: "top", style: "tee", neck: "crew", sleeve: 0.22, hem: 0.7, fit: 0.008, color: 0xc9b6e4, color2: 0xffffff, fabric: "rib", print: 1 },
      { kind: "bottom", style: "joggers", waist: 0.7, leg: 0.96, fit: 0.02, cuff: true, color: 0x8fa58a, fabric: "fleece" },
      { kind: "shoes", style: "sneaker", color: 0xffffff, color2: 0xd9d4ec, chunky: true }] },
    { name: "Sunny skirt", who: "zia", pieces: [
      { kind: "top", style: "plain", neck: "scoop", sleeve: -1, hem: 0.62, straps: 0.42, fit: 0.007, color: 0xf6d24a, fabric: "rib" },
      { kind: "skirt", hem: 0.3, flare: 1.16, color: 0x6f8fbf, fabric: "denim" },
      { kind: "shoes", style: "sandal", color: 0xd8b48a, color2: 0xd8b48a }] },
    { name: "Gym crop", who: "zia", pieces: [
      { kind: "top", style: "hoodie", neck: "crew", sleeve: 1.0, hem: 0.55, fit: 0.03, color: 0xf2a2bd, fabric: "fleece" },
      { kind: "bottom", style: "plain", waist: 1.0, leg: 0.9, fit: 0.006, color: 0x232329, fabric: "lycra" },
      { kind: "shoes", style: "sneaker", color: 0xf4f4f2, color2: 0xf2a2bd }] },
    { name: "Sundress", who: "zia", pieces: [
      { kind: "top", style: "plain", neck: "square", sleeve: -1, hem: 0.0, straps: 0.3, fit: 0.008, color: 0xf3a65a, fabric: "cotton" },
      { kind: "skirt", hem: -0.45, flare: 1.24, color: 0xf3a65a, fabric: "cotton" },
      { kind: "shoes", style: "sandal", color: 0xa8703f, color2: 0xa8703f }] },
    { name: "Mom jeans", who: "zia", pieces: [
      { kind: "top", style: "tee", neck: "crew", sleeve: 0.26, hem: 0.5, fit: 0.012, color: 0x2e4a7d, color2: 0xf6d24a, fabric: "cotton", print: 2 },
      { kind: "bottom", style: "jeans", waist: 1.0, leg: 0.93, fit: 0.02, flare: 0.04, color: 0xa9c1dd, color2: 0xc9973f, fabric: "denim" },
      { kind: "shoes", style: "sneaker", color: 0xe94e3c, color2: 0xffffff }] },
    { name: "Swim (teal)", who: "zia", pieces: [
      { kind: "bikiniTop", color: 0x1fa6a0, fabric: "lycra" },
      { kind: "bikiniBottom", color: 0x1fa6a0, fabric: "lycra" }] },

    /* Ria's own wardrobe (who: "ria"): taller, polished, grown-up */
    { name: "Linen day", who: "ria", pieces: [
      { kind: "top", style: "tee", neck: "v", vDepth: 0.18, sleeve: 0.95, hem: 0.12, fit: 0.024, color: 0xf1ebdf, fabric: "cotton" },
      { kind: "bottom", style: "trousers", waist: 0.95, leg: 1.0, fit: 0.026, flare: 0.08, color: 0xc4ae8c, fabric: "canvas" },
      { kind: "shoes", style: "sandal", color: 0x5a3b26, color2: 0x5a3b26 }] },
    { name: "Power suit", who: "ria", pieces: [
      { kind: "top", style: "plain", neck: "scoop", sleeve: -1, hem: 0.3, straps: 0.5, fit: 0.007, color: 0xf7f5f0, fabric: "satin" },
      { kind: "bottom", style: "trousers", waist: 0.9, leg: 1.0, fit: 0.02, flare: 0.05, color: 0x1d2a44, fabric: "suit" },
      { kind: "top", style: "blazer", neck: "v", vDepth: 0.32, sleeve: 0.98, hem: -0.08, fit: 0.034, color: 0x1d2a44, color2: 0x0f1626, fabric: "suit" },
      { kind: "shoes", style: "loafer", color: 0x3b1f1a, color2: 0x3b1f1a }] },
    { name: "Evening black", who: "ria", pieces: [
      { kind: "top", style: "plain", neck: "v", vDepth: 0.22, sleeve: -1, hem: 0.0, straps: 0.14, fit: 0.006, color: 0x101012, fabric: "satin" },
      { kind: "skirt", hem: -0.92, flare: 1.08, color: 0x101012, fabric: "satin" },
      { kind: "shoes", style: "sandal", color: 0x101012, color2: 0x101012 }] },
    { name: "Weekend", who: "ria", pieces: [
      { kind: "top", style: "tee", neck: "scoop", sleeve: 0.3, hem: 0.4, fit: 0.01, color: 0x8a2433, fabric: "rib" },
      { kind: "bottom", style: "jeans", waist: 0.85, leg: 1.0, fit: 0.01, color: 0x3d4a63, color2: 0xb88a3a, fabric: "denim" },
      { kind: "shoes", style: "boot", color: 0x5a3824, color2: 0x2a1a10 }] },
    { name: "Wrap midi", who: "ria", pieces: [
      { kind: "top", style: "plain", neck: "v", vDepth: 0.26, sleeve: 0.55, hem: 0.0, fit: 0.012, color: 0x2f6b4f, fabric: "satin" },
      { kind: "skirt", hem: -0.6, flare: 1.14, color: 0x2f6b4f, fabric: "satin" },
      { kind: "shoes", style: "sandal", color: 0xc9a877, color2: 0xc9a877 }] },
    { name: "Swim (black)", who: "ria", pieces: [
      { kind: "bikiniTop", color: 0x141416, fabric: "lycra" },
      { kind: "bikiniBottom", color: 0x141416, fabric: "lycra" }] },

    /* Anya's own wardrobe (who: "anya") */
    { name: "Silk saree", who: "anya", pieces: [
      { kind: "top", style: "tee", neck: "scoop", sleeve: 0.2, hem: 0.85, fit: 0.006, color: 0xc9973f, fabric: "satin" },
      { kind: "skirt", hem: -1.0, flare: 1.1, color: 0xa3123a, color2: 0xd4a541, fabric: "satin" },
      { kind: "sash", width: 0.1, color: 0xa3123a, color2: 0xd4a541, fabric: "satin" },
      { kind: "shoes", style: "sandal", color: 0xc9973f, color2: 0xc9973f }] },
    { name: "Cotton saree", who: "anya", pieces: [
      { kind: "top", style: "tee", neck: "crew", sleeve: 0.3, hem: 0.85, fit: 0.006, color: 0x1f3b6e, fabric: "cotton" },
      { kind: "skirt", hem: -1.0, flare: 1.1, color: 0x2f6fae, color2: 0xf2e6c8, fabric: "cotton" },
      { kind: "sash", width: 0.11, color: 0x2f6fae, color2: 0xf2e6c8, fabric: "cotton" },
      { kind: "shoes", style: "sandal", color: 0x6b4a2e, color2: 0x6b4a2e }] },
    { name: "Kurti & palazzo", who: "anya", pieces: [
      { kind: "top", style: "tee", neck: "v", vDepth: 0.14, sleeve: 0.6, hem: -0.25, fit: 0.02, color: 0xb8325a, color2: 0xe8c36a, fabric: "cotton", print: 1 },
      { kind: "bottom", style: "trousers", waist: 0.9, leg: 1.0, fit: 0.035, flare: 0.16, color: 0xf1e6cf, fabric: "cotton" },
      { kind: "shoes", style: "sandal", color: 0xc9973f, color2: 0xc9973f }] },
    { name: "Denim & white", who: "anya", pieces: [
      { kind: "top", style: "tee", neck: "scoop", sleeve: 0.25, hem: 0.4, fit: 0.01, color: 0xfbfaf6, fabric: "cotton" },
      { kind: "bottom", style: "jeans", waist: 0.9, leg: 1.0, fit: 0.012, flare: 0.03, color: 0x4a6a9a, color2: 0xc9973f, fabric: "denim" },
      { kind: "top", style: "jacket", neck: "v", vDepth: 0.2, sleeve: 1.0, hem: 0.45, fit: 0.03, color: 0x6f8fbf, color2: 0xc9c2b4, fabric: "denim" },
      { kind: "shoes", style: "sneaker", color: 0xffffff, color2: 0xe6e2da }] },
    { name: "Silk maxi", who: "anya", pieces: [
      { kind: "top", style: "plain", neck: "square", sleeve: -1, hem: 0.0, straps: 0.22, fit: 0.007, color: 0x7a2a6e, fabric: "satin" },
      { kind: "skirt", hem: -0.95, flare: 1.12, color: 0x7a2a6e, fabric: "satin" },
      { kind: "shoes", style: "sandal", color: 0xc9a877, color2: 0xc9a877 }] },
    { name: "Studio fit", who: "anya", pieces: [
      { kind: "top", style: "bra", neck: "scoop", sleeve: -1, hem: 1.0, straps: 0.5, fit: 0.005, color: 0x2c6e6a, fabric: "lycra" },
      { kind: "bottom", style: "plain", waist: 1.0, leg: 0.92, fit: 0.006, color: 0x1f2a2a, fabric: "lycra" },
      { kind: "shoes", style: "sneaker", color: 0x2c6e6a, color2: 0xf0f0ee }] },
    { name: "Burgundy sequins", who: "anya", pieces: [
      { kind: "glb", src: "assets/clothes/burgundy_outfit.glb", part: "garment", color: 0x8c1d2c, tint: 0x86525c, sequins: 1 },
      { kind: "glb", src: "assets/clothes/red_laceup_heels.glb", part: "shoes", color: 0xc01020 }] },     // open lace-ups, the straps wrapped up her calves
    { name: "Burgundy sequins (pumps)", who: "anya", pieces: [
      { kind: "glb", src: "assets/clothes/burgundy_outfit.glb", part: "garment", color: 0x8c1d2c, tint: 0x86525c, sequins: 1 },
      { kind: "glb", src: "assets/clothes/burgundy_heels.glb", part: "shoes", color: 0x7a1424, lenK: 1.3, toeBox: true, tint: 0xd8c0c4, sequins: 1 }] },   // closed pointed pumps
    { name: "Swim (coral)", who: "anya", pieces: [
      { kind: "bikiniTop", color: 0xf07a5f, fabric: "lycra" },
      { kind: "bikiniBottom", color: 0xf07a5f, fabric: "lycra" }] }
  ];

  /* ------------------------------------------------------------ body map */
  function bodyOf(rig) {
    var body = null;
    rig.root.traverse(function (o) {
      if (!o.isSkinnedMesh || o.userData.isCloth) return;
      var isSkin = o.material && o.material.name === "Skin";
      if (isSkin) { body = o; return; }
      if (!body || (body.material.name !== "Skin" && o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o;
    });
    return body;
  }

  function segParam(p, a, b) {
    var vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2], l2 = vx * vx + vy * vy + vz * vz || 1e-6;
    var t = ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy + (p[2] - a[2]) * vz) / l2;
    var tc = Math.max(0, Math.min(1, t));
    var dx = p[0] - (a[0] + vx * tc), dy = p[1] - (a[1] + vy * tc), dz = p[2] - (a[2] + vz * tc);
    return { t: t, d: Math.sqrt(dx * dx + dy * dy + dz * dz), len: Math.sqrt(l2) };
  }

  /* Per-vertex body map: region (0 torso/neck, 1 arm, 2 leg, 3 head,
     4 hand, 5 foot), distance along the limb in metres, and landmarks. */
  function mapBody(body, j) {
    var g = body.geometry, pos = g.attributes.position, n = pos.count;
    if (g.userData && g.userData._lvsMap && g.userData._lvsMap.n === n) return g.userData._lvsMap;
    var si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    var reg = new Uint8Array(n), along = new Float32Array(n), side = new Int8Array(n);
    var p = [0, 0, 0];
    var thighL = [j.shL[0] * 0.52, j.hips[1], j.hips[2]], thighR = [j.shR[0] * 0.52, j.hips[1], j.hips[2]];
    var armL1 = segParam(j.elbL, j.shL, j.elbL).len, armR1 = segParam(j.elbR, j.shR, j.elbR).len;
    var legL1 = segParam(j.knL, thighL, j.knL).len, legR1 = segParam(j.knR, thighR, j.knR).len;
    var armLen = (armL1 + segParam(j.wrsL, j.elbL, j.wrsL).len + armR1 + segParam(j.wrsR, j.elbR, j.wrsR).len) / 2;
    var legLen = (legL1 + segParam(j.ankL, j.knL, j.ankL).len + legR1 + segParam(j.ankR, j.knR, j.ankR).len) / 2;
    var minY = 1e9;
    for (var i = 0; i < n; i++) {
      p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i);
      if (p[1] < minY) minY = p[1];
      var best = 0, bw = -1;
      for (var k = 0; k < 4; k++) {
        var w = sw.getComponent ? sw.getComponent(i, k) : sw.array[i * 4 + k];
        if (w > bw) { bw = w; best = Math.round(si.array[i * 4 + k]); }
      }
      side[i] = p[0] >= 0 ? 1 : -1;
      var bcm = g.userData && g.userData.boneCore;
      best = bcm && bcm[best] !== undefined ? bcm[best] : LVS.AutoRigger.coreOf(best);   // hand/finger/foot/toe bones count as their limb
      if (best === 2) { reg[i] = 3; continue; }
      if (best === 4 || best === 5 || best === 7 || best === 8) {
        var L = best <= 5;
        var sh = L ? j.shL : j.shR, el = L ? j.elbL : j.elbR, wr = L ? j.wrsL : j.wrsR, l1 = L ? armL1 : armR1;
        var a = segParam(p, sh, el), b = segParam(p, el, wr);
        var s = (a.d <= b.d) ? Math.max(0, a.t) * a.len : l1 + Math.max(0, b.t) * b.len;
        if (b.t > 1.0 && b.d >= a.d * 0 && a.t > 1) s = l1 + b.t * b.len;
        along[i] = s; reg[i] = s > armLen * 1.03 ? 4 : 1; side[i] = L ? 1 : -1;
        continue;
      }
      if (best >= 9 && best <= 12) {
        var LL = best <= 10;
        var hp = LL ? thighL : thighR, kn = LL ? j.knL : j.knR, an = LL ? j.ankL : j.ankR, m1 = LL ? legL1 : legR1;
        var c = segParam(p, hp, kn), d = segParam(p, kn, an);
        var s2 = (c.d <= d.d && c.t < 1.05) ? Math.max(0, c.t) * c.len : m1 + Math.max(0, d.t) * d.len;
        along[i] = s2; side[i] = LL ? 1 : -1;
        reg[i] = (p[1] < an[1] + 0.02) ? 5 : 2;
        continue;
      }
      reg[i] = 0;
    }
    // breast apex per side, crotch, hip half-width
    var apex = { 1: null, "-1": null }, crotchY = j.hips[1], hipHalf = 0.15, waistHalf = 0.12;
    // search the chest band only (56–82% of the way from hips to neck, off
    // the midline): on slim scans the stomach sticks out as far as the bust,
    // and the bikini top / necklines were placed at the stomach
    var tH = j.neck[1] - j.hips[1], bLo = j.hips[1] + Math.max(0.22, 0.56 * tH), bHi = Math.min(j.neck[1] - 0.08, j.hips[1] + 0.82 * tH);
    // the breastbone line (front of the midline) per 1 cm band: the bust is
    // the point standing furthest out from it, which also copes with scans
    // that lean forward
    var NB = 64, mid = new Float32Array(NB).fill(-1e9), bW = (bHi - bLo) / NB;
    for (var q0 = 0; q0 < n; q0++) {
      if (reg[q0] !== 0) continue;
      var y0 = pos.getY(q0);
      if (y0 <= bLo || y0 >= bHi || Math.abs(pos.getX(q0)) > 0.025) continue;
      var bi = Math.min(NB - 1, Math.floor((y0 - bLo) / bW));
      mid[bi] = Math.max(mid[bi], pos.getZ(q0));
    }
    for (var b0 = 1; b0 < NB; b0++) if (mid[b0] < -1e8) mid[b0] = mid[b0 - 1];
    for (var b1 = NB - 2; b1 >= 0; b1--) if (mid[b1] < -1e8) mid[b1] = mid[b1 + 1];
    var score = { 1: -1e9, "-1": -1e9 };
    for (var q = 0; q < n; q++) {
      if (reg[q] !== 0) continue;
      var x = pos.getX(q), y = pos.getY(q), z = pos.getZ(q);
      if (y > bLo && y < bHi && Math.abs(x) > 0.06 && Math.abs(x) < 0.15) {
        var key = x > 0 ? 1 : "-1", mz = mid[Math.min(NB - 1, Math.floor((y - bLo) / bW))];
        var sc = (mz > -1e8 ? z - mz : 0) + z * 0.25;
        if (!apex[key] || sc > score[key]) { apex[key] = [x, y, z]; score[key] = sc; }
      }
      if (Math.abs(x) < 0.03 && y < crotchY && z > j.hips[2] - 0.08) crotchY = y;
    }
    // no crotch among the torso vertices: on bodies whose hip joints sit high the crotch is
    // mapped onto the legs. Follow the centre line down from the hips, 1 cm at a time, to where
    // it ends (the gap between the legs), at most 25 cm down
    if (crotchY > j.hips[1] - 0.01) {
      var CB = 25, band = new Uint8Array(CB);
      for (var c0 = 0; c0 < n; c0++) {
        if (reg[c0] !== 0 && reg[c0] !== 2) continue;
        var cy = pos.getY(c0), cb = Math.floor((j.hips[1] - cy) / 0.01);
        if (cb >= 0 && cb < CB && Math.abs(pos.getX(c0)) < 0.02) band[cb] = 1;
      }
      var cEnd = -1;
      for (var c1 = 0; c1 < CB; c1++) { if (band[c1]) cEnd = c1; else if (cEnd >= 0) break; }
      if (cEnd >= 0) crotchY = j.hips[1] - (cEnd + 1) * 0.01;
    }
    // inner thighs that touch carry the centre line (and the torso points) on down the legs, and
    // high hip joints leave it on the belly: a crotch sits at 44.5-47% of the body's height
    var yLo = Infinity, yHi = -Infinity;
    for (var c2 = 0; c2 < n; c2++) { var yc = pos.getY(c2); if (yc < yLo) yLo = yc; if (yc > yHi) yHi = yc; }
    if (yHi > yLo) crotchY = Math.min(yLo + 0.47 * (yHi - yLo), Math.max(yLo + 0.445 * (yHi - yLo), crotchY));
    for (var r = 0; r < n; r++) {
      if (reg[r] === 1 || reg[r] === 4 || reg[r] === 3) continue;
      var yy = pos.getY(r), xx = Math.abs(pos.getX(r));
      if (Math.abs(yy - (j.hips[1] - 0.03)) < 0.02 && xx > hipHalf) hipHalf = xx;
      if (Math.abs(yy - (j.hips[1] + 0.12)) < 0.02 && xx > waistHalf && reg[r] === 0) waistHalf = xx;
    }
    if (!apex[1]) apex[1] = [0.09, j.hips[1] + 0.42, j.hips[2] + 0.12];
    if (!apex["-1"]) apex["-1"] = [-0.09, j.hips[1] + 0.42, j.hips[2] + 0.12];
    // a body is symmetric: one bust point mirrored, 7.5-12 cm off the middle (on a small bust the
    // search alone can land by the breastbone, which put both cups together in the middle)
    var apX = Math.max(0.075, Math.min(0.12, (Math.abs(apex[1][0]) + Math.abs(apex["-1"][0])) / 2));
    var apY = (apex[1][1] + apex["-1"][1]) / 2, apZ = (apex[1][2] + apex["-1"][2]) / 2;
    apex[1] = [apX, apY, apZ]; apex["-1"] = [-apX, apY, apZ];
    var mp = { n: n, reg: reg, along: along, side: side, armLen: armLen, legLen: legLen, minY: minY,
      apexL: apex[1], apexR: apex["-1"], crotchY: crotchY, hipHalf: hipHalf, waistHalf: waistHalf };
    g.userData = g.userData || {};
    Object.defineProperty(g.userData, "_lvsMap", { value: mp, enumerable: false, configurable: true, writable: true });
    return mp;
  }

  /* ------------------------------------------------------ inside fields */
  function smooth01(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function segDist(p, a, b) { return segParam(p, a, b).d; }

  function topField(pc, j, mp) {
    var hipsY = j.hips[1], neckY = j.neck[1], ap = mp.apexL;
    var underBust = ap[1] - 0.07;
    // hem: 0 = at the hips, 1 = just under the bust; negative = below the hips
    var hemY = hipsY + 0.02 + (underBust - hipsY - 0.02) * pc.hem;
    var shX = Math.abs(j.shL[0]);
    var neckZ = j.neck[2];
    var depth = { crew: 0.0, v: pc.vDepth || 0.14, scoop: 0.11, square: 0.13 }[pc.neck || "crew"];
    var strapHalf = pc.straps !== undefined ? pc.straps : null; // fraction of the shoulder width
    return function (i, x, y, z) {
      var reg = mp.reg[i];
      if (reg === 3 || reg === 4 || reg === 5) return -1;
      // long tops reach over the hips, but hang past the crotch instead of wrapping it
      if (reg === 2) return pc.hem < 0 ? Math.min(y - hemY, y - mp.crotchY - 0.05) : -1;
      if (reg === 1) {
        if (pc.sleeve < 0) return -1;
        return Math.min(pc.sleeve * mp.armLen - mp.along[i], y - hemY + 0.5);
      }
      var d = y - hemY;
      // neckline: a base ring round the neck, lowered at the front
      var u = Math.abs(x) / 0.11;
      var front = smooth01(-0.02, 0.05, z - neckZ);
      var shape;
      if (pc.neck === "v") shape = Math.max(0, 1 - u * 0.95);
      else if (pc.neck === "square") shape = u < 0.95 ? 1 : Math.max(0, 1 - (u - 0.95) * 6);
      else shape = Math.max(0, 1 - u * u);
      var cutY = neckY - 0.035 - depth * front * shape - (pc.neck === "scoop" || pc.neck === "square" ? 0.05 * (1 - front) * Math.max(0, 1 - u * u) : 0);
      d = Math.min(d, cutY - y);
      if (strapHalf !== null && y > ap[1] + 0.02) {
        // straps / armholes: above the bust only a band over each shoulder is covered
        var sx = Math.abs(x) / shX, c = 0.5 + strapHalf * 0.15;
        var hw = Math.max(0.05, strapHalf * 0.32);
        d = Math.min(d, (hw - Math.abs(sx - c)) * shX + Math.max(0, (ap[1] + 0.06 - y)) * 2);
      }
      return d;
    };
  }

  function bottomField(pc, j, mp) {
    var hipsY = j.hips[1];
    var waistY = hipsY + 0.02 + 0.13 * pc.waist;  // 0 = low rise .. 1 = high rise
    return function (i, x, y, z) {
      var reg = mp.reg[i];
      if (reg === 1 || reg === 3 || reg === 4) return -1;
      if (reg === 5) return pc.leg >= 1 ? -0.004 : -1;
      var d = waistY - y;
      // its rise from her crotch (hip joints sit at different heights), higher at the back over the seat
      if (pc.style === "brief") d = mp.crotchY + 0.11 + 0.06 * pc.waist + 0.04 * smooth01(j.hips[2] + 0.05, j.hips[2] - 0.05, z) - y;
      if (pc.style === "brief" && (reg === 0 || reg === 2)) {
        // a brief: measured from her crotch, not from the hip joints (set high on some bodies, which
        // put the crotch "on the legs"). The leg opening sits just under the crotch in the middle and
        // rises towards the outer hip at the front; the back stays full over the seat. The same cut
        // for torso and leg points, blended front to back, so its edges are clean lines (where the
        // torso / leg split zigzags across a thigh, a cut on the legs alone left a sawtooth)
        var ax = Math.abs(x), fb = smooth01(j.hips[2] - 0.05, j.hips[2] + 0.05, z);
        var cutF = mp.crotchY - 0.045 + 1.3 * Math.max(0, ax - 0.025), cutB = mp.crotchY - 0.015 + 0.7 * Math.max(0, ax - 0.03);
        return Math.min(d, y - (cutB + (cutF - cutB) * fb));
      }
      if (reg === 2) d = Math.min(d, pc.leg * mp.legLen - mp.along[i]);
      return d;
    };
  }

  function shoeField(pc, j, mp) {
    var top = pc.style === "boot" ? 0.16 : (pc.style === "sandal" ? -0.02 : 0.035);
    var ankY = (j.ankL[1] + j.ankR[1]) / 2;
    return function (i, x, y, z) {
      var reg = mp.reg[i];
      if (reg !== 5 && reg !== 2) return -1;
      var d = ankY + top - y;
      if (pc.style === "sandal") {
        // straps: a band across the toes and one round the ankle
        var footZ = z - (x > 0 ? j.ankL[2] : j.ankR[2]);
        var band = Math.max(0.012 - Math.abs(footZ - 0.1), 0.008 - Math.abs(y - (ankY + 0.005)));
        return Math.max(Math.min(band, ankY + 0.03 - y), mp.minY + 0.012 - y);
      }
      return d;
    };
  }

  function bikiniTopField(pc, j, mp) {
    var neckY = j.neck[1], neckZ = j.neck[2];
    return function (i, x, y, z) {
      var reg = mp.reg[i];
      if (reg !== 0) return -1;
      var ap = x >= 0 ? mp.apexL : mp.apexR, sg = x >= 0 ? 1 : -1;
      var u = (x - ap[0]) * sg + 0.008, v = y - ap[1];
      // triangle cup: base under the bust, point above it; on the front only, fading out smoothly
      // round the side (a hard cut-off there tore the cup's edges on some bodies)
      var h = 0.075, bot = -0.062, half = 0.095;
      var t = (v - bot) / (h - bot);
      var hw = half * (1 - t);
      var best = Math.min(v - bot, h - v, hw - Math.abs(u), z - (ap[2] - 0.1));
      // under-bust band all the way round
      var bandY = ap[1] - 0.07;
      // taller than a scan's triangles (a band narrower than them falls into holes), and only as wide
      // as her ribcage (an arm hanging close by isn't banded)
      var xLim = Math.max(Math.abs(mp.apexL[0]) + 0.06, mp.waistHalf * 1.2);
      best = Math.max(best, 0.03 - Math.abs(y - bandY));
      best = Math.min(best, xLim - Math.abs(x));     // cups and band both end at her sides
      // halter straps from the cup tips round the neck
      var tip = [ap[0] - 0.008 * sg, ap[1] + 0.075, ap[2] - 0.01];
      var nk = [0.045 * sg, neckY - 0.015, neckZ + 0.02], back = [0.02 * sg, neckY + 0.01, neckZ - 0.06];
      var p = [x, y, z];
      best = Math.max(best, 0.0065 - Math.min(segDist(p, tip, nk), segDist(p, nk, back)));
      return best;
    };
  }

  /* Saree pallu: a band of cloth from the left shoulder diagonally across
     the front to the right hip, falling straight down the back from the
     same shoulder. Worn over the blouse (bigger fit). */
  function sashField(pc, j, mp) {
    var w = pc.width || 0.1, sh = j.shL, frontZ = j.hips[2];
    var a = [sh[0] * 0.7, sh[1] + 0.01, 0], bR = [-mp.hipHalf * 0.75, j.hips[1] + 0.02, 0];
    var backTop = [sh[0] * 0.55, sh[1] + 0.01, 0], backBot = [sh[0] * 0.55, j.hips[1] + 0.1, 0];
    return function (i, x, y, z) {
      var reg = mp.reg[i];
      if (reg !== 0 && !(reg === 1 && mp.along[i] < 0.06 && mp.side[i] > 0)) return -1;
      var p = [x, y, 0];
      if (z >= frontZ - 0.02) return w - segDist(p, a, bR);
      return w * 0.95 - segDist(p, backTop, backBot);
    };
  }

  function bikiniBottomField(pc, j, mp) {
    var lowY = Math.max(j.hips[1] + 0.035, mp.crotchY + 0.13);
    return function (i, x, y, z) {
      var reg = mp.reg[i];
      if (reg === 1 || reg === 3 || reg === 4 || reg === 5) return -1;
      if (y > lowY + 0.02 || y < mp.crotchY - 0.04) return -1;
      var front = z > j.hips[2];
      var t = smooth01(mp.crotchY + 0.01, lowY, y);
      var w = (front ? 0.03 : 0.045) + (mp.hipHalf * (front ? 0.82 : 0.95) - (front ? 0.03 : 0.045)) * Math.pow(t, front ? 1.6 : 1.1);
      var tri = Math.min(lowY - y, w - Math.abs(x));
      if (reg === 2) tri = Math.min(tri, 0.06 - mp.along[i]);
      var strap = 0.008 - Math.abs(y - (lowY - 0.008));
      return Math.max(tri, strap);
    };
  }

  /* ------------------------------------------------------------ shading */
  var VERT_PARS = "attribute float aCut;\nvarying float vCut;\nvarying vec3 vRest;\nvarying vec3 vRestN;\n";
  var FRAG_PARS = [
    "varying float vCut; varying vec3 vRest; varying vec3 vRestN;",
    "uniform vec3 uColor; uniform vec3 uColor2; uniform float uFab; uniform float uStyle; uniform float uPrint;",
    "uniform float uWaistY; uniform float uHipsY; uniform float uChestY; uniform float uLegX; uniform float uSoleY; uniform float uHemY;",
    "float gH; vec3 gCol; float gRough;",
    "float wHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }",
    "float wNoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(mix(wHash(i), wHash(i + vec3(1,0,0)), f.x), mix(wHash(i + vec3(0,1,0)), wHash(i + vec3(1,1,0)), f.x), f.y),",
    "             mix(mix(wHash(i + vec3(0,0,1)), wHash(i + vec3(1,0,1)), f.x), mix(wHash(i + vec3(0,1,1)), wHash(i + vec3(1,1,1)), f.x), f.y), f.z); }",
    // anti-aliased periodic pattern: fades to its average once a period is sub-pixel
    "float wWave(float ph){ float w = fwidth(ph); return mix(0.5 + 0.5 * sin(ph), 0.5, clamp(w * 0.35, 0.0, 1.0)); }",
    "float wLine(float d, float width){ float w = max(fwidth(d), 1e-5); return 1.0 - smoothstep(width - w, width + w, abs(d)); }",
    "float wDash(float s, float per){ float ph = fract(s / per); float w = fwidth(s / per); return mix(step(0.45, ph), 0.55, clamp(w * 2.0, 0.0, 1.0)); }",
    "void garment(){",
    "  vec3 p = vRest; vec3 n = normalize(vRestN);",
    "  float legs = step(p.y, uHipsY - 0.04);",
    "  float cx = legs > 0.5 ? sign(p.x) * uLegX : 0.0;",
    "  float ang = atan(p.x - cx, p.z);",
    "  float circ = ang * (legs > 0.5 ? 0.065 : 0.14);",   // metres round the limb/torso
    "  vec3 col = uColor; float h = 0.0; float rough = 0.85;",
    "  float nz = wNoise(p * 160.0);",
    "  if (uFab < 0.5) { h = 0.25 * wNoise(p * 900.0); rough = 0.88; col *= 0.96 + 0.06 * nz; }",
    "  else if (uFab < 1.5) { float r = wWave(circ * 6.283 / 0.0045); h = r; rough = 0.86; col *= 0.9 + 0.12 * r; }",
    "  else if (uFab < 2.5) {",
    "    float tw = wWave((circ + p.y) * 6.283 / 0.006); h = tw * 0.8 + 0.3 * wNoise(p * 700.0);",
    "    float fade = 0.75 + 0.5 * wNoise(vec3(p.x * 9.0, p.y * 3.0, p.z * 9.0));",
    "    float front = smoothstep(0.2, 0.8, n.z);",
    "    float whisk = front * legs * wLine(fract((p.y - uHipsY) * 22.0 + abs(p.x) * 6.0) - 0.5, 0.06) * smoothstep(uHipsY - 0.02, uHipsY - 0.12, p.y) * smoothstep(uHipsY - 0.3, uHipsY - 0.15, p.y);",
    "    col *= (0.82 + 0.22 * tw) * fade; col = mix(col, vec3(0.86, 0.9, 0.95), (front * 0.12 + whisk * 0.25) * legs); rough = 0.92; }",
    "  else if (uFab < 3.5) { h = 0.5 * wNoise(p * 420.0); rough = 0.97; col *= 0.92 + 0.12 * wNoise(p * 60.0); }",
    "  else if (uFab < 4.5) { h = 0.12 * wNoise(p * 1400.0); rough = 0.42; col *= 0.95 + 0.06 * nz; }",
    "  else if (uFab < 5.5) { h = 0.05 * wNoise(vec3(p.x * 40.0, p.y * 900.0, p.z * 40.0)); rough = 0.26; col *= 0.92 + 0.1 * wNoise(vec3(p.x * 30.0, p.y * 4.0, p.z * 30.0)); }",
    "  else if (uFab < 6.5) { float gr = wNoise(p * 1800.0); h = 0.5 * gr; rough = 0.38 + 0.25 * gr; col *= 0.85 + 0.3 * wNoise(p * 70.0); }",
    "  else if (uFab < 7.5) { float tw = wWave((circ - p.y) * 6.283 / 0.004); h = 0.4 * tw; rough = 0.78; col *= 0.94 + 0.08 * tw; }",
    "  else { float wv = wWave(circ * 6.283 / 0.003) * wWave(p.y * 6.283 / 0.003); h = 0.6 * wv; rough = 0.9; col *= 0.9 + 0.14 * wv + 0.06 * nz; }",
    // hems: a folded band with a stitch line near every cut edge
    "  float hem = smoothstep(0.016, 0.006, vCut);",
    "  float stitch = wLine(vCut - 0.011, 0.0009) * wDash(circ + p.y, 0.006);",
    "  col *= 1.0 - 0.08 * hem; h += 0.6 * hem - 0.8 * stitch;",
    "  vec3 thread = uStyle == 5.0 || uStyle == 6.0 ? uColor2 : uColor * 0.7;",
    "  col = mix(col, thread, stitch * 0.85);",
    // waistband on bottoms
    "  if (uWaistY > 0.0) { float wb = smoothstep(uWaistY - 0.042, uWaistY - 0.036, p.y);",
    "    col *= 1.0 - 0.05 * wb; h += 0.3 * wb;",
    "    float ws = wLine(p.y - (uWaistY - 0.039), 0.0009) * wDash(circ, 0.006); col = mix(col, thread, ws * 0.85); }",
    // jeans / trousers / cargo: side seams, fly, pockets
    "  if (uStyle == 5.0 || uStyle == 6.0 || uStyle == 10.0) {",
    "    float side = 1.0 - smoothstep(0.05, 0.09, abs(n.z));",
    "    float below = step(p.y, uWaistY - 0.04);",
    "    col *= 1.0 - 0.15 * side * below; h -= 0.5 * side * below;",
    "    if (uStyle != 10.0) {",
    "      float fly = step(0.0, n.z) * step(uWaistY - 0.19, p.y) * step(p.y, uWaistY - 0.04);",
    "      float fx = p.x - 0.03; float fc = length(vec2(fx, max(0.0, (uWaistY - 0.16) - p.y)));",
    "      float jline = fly * (p.y > uWaistY - 0.16 ? wLine(fx, 0.0009) : wLine(fc - 0.0, 0.0012));",
    "      col = mix(col, thread, jline * 0.85 * wDash(p.y, 0.005));",
    "      float fr = step(0.15, n.z) * step(uWaistY - 0.1, p.y);",
    "      float pk = length(vec2(abs(p.x) - 0.02, p.y - uWaistY)) - 0.095;",
    "      col = mix(col, thread, fr * wLine(pk, 0.001) * 0.8);",
    "      float bk = step(n.z, -0.2) * legs * 0.0 + step(n.z, -0.2);",
    "      vec2 q = vec2(abs(p.x) - 0.075, p.y - (uWaistY - 0.13));",
    "      float pocket = max(abs(q.x) - 0.06 + max(0.0, -q.y) * 0.25, abs(q.y) - 0.065);",
    "      col = mix(col, thread, bk * wLine(pocket, 0.0012) * 0.85); h -= bk * wLine(pocket, 0.002) * 0.6; }",
    "    if (uStyle == 6.0) {",
    "      vec2 c = vec2(atan(p.x - cx, p.z) * sign(p.x), p.y - (uHipsY - 0.28));",
    "      float cp = max(abs(c.x - 1.5) * 0.065 - 0.065, abs(c.y) - 0.08);",
    "      float on = smoothstep(0.003, 0.0, cp) * legs;",
    "      col = mix(col, uColor2, on * 0.25); h += on * 0.6; col = mix(col, thread, wLine(cp, 0.001) * legs * 0.9);",
    "      float flap = wLine(c.y - 0.065, 0.0012) * step(cp, 0.0) * legs; col *= 1.0 - flap * 0.3; } }",
    // hoodie: kangaroo pocket, ribbed cuffs and hem, drawcords
    "  if (uStyle == 2.0) {",
    "    float rb = smoothstep(0.07, 0.05, vCut); col *= 1.0 - 0.1 * rb * wWave(circ * 6.283 / 0.004); h += rb * 0.8 * wWave(circ * 6.283 / 0.004);",
    "    vec2 q = vec2(p.x, p.y - (uHemY + 0.12)); float kp = max(abs(q.x) - 0.12 + max(0.0, q.y) * 0.6, abs(q.y) - 0.07);",
    "    float fr = step(0.2, n.z); col = mix(col, uColor * 0.8, fr * wLine(kp, 0.0015)); h -= fr * wLine(kp, 0.0025);",
    "    float cord = fr * step(uChestY + 0.03, p.y) * step(p.y, uChestY + 0.16) * max(wLine(p.x - 0.035, 0.0025), wLine(p.x + 0.035, 0.0025));",
    "    col = mix(col, vec3(0.95), cord); h += cord; }",
    // blazer / leather jacket: lapels, buttons or zipper, pocket flaps
    "  if (uStyle == 3.0 || uStyle == 4.0) {",
    "    float fr = step(0.3, n.z);",
    "    float lap = fr * smoothstep(0.045, 0.035, vCut) * step(uChestY - 0.06, p.y);",
    "    col *= 1.0 - 0.12 * lap; h += lap * 0.5 + wLine(vCut - 0.04, 0.001) * fr * 0.8;",
    "    if (uStyle == 3.0) {",
    "      float bt = fr * (1.0 - smoothstep(0.006, 0.008, length(vec2(p.x, p.y - (uHipsY + 0.13)))));",
    "      col = mix(col, uColor2, bt); h += bt * 1.5;",
    "      float flap = fr * step(0.06, abs(p.x)) * step(abs(p.x), 0.14) * wLine(p.y - (uHipsY + 0.02), 0.0012);",
    "      col *= 1.0 - flap * 0.35; }",
    "    else {",
    "      float zp = fr * wLine(vCut - 0.006, 0.0025) * step(p.y, uChestY + 0.1);",
    "      col = mix(col, uColor2, zp * (0.6 + 0.4 * wWave(p.y * 6.283 / 0.003))); h += zp;",
    "      rough = mix(rough, 0.25, zp); } }",
    // tees: chest graphic or breton stripes
    "  if (uPrint > 0.5 && uPrint < 1.5) { vec2 q = vec2(p.x, p.y - (uChestY - 0.01)); float fr = step(0.3, n.z);",
    "    float ring = wLine(length(q) - 0.045, 0.006) + (1.0 - smoothstep(0.022, 0.024, length(q)));",
    "    col = mix(col, uColor2, clamp(ring, 0.0, 1.0) * fr); }",
    "  if (uPrint > 1.5) { float st = step(0.5, fract(p.y / 0.026)); col = mix(col, uColor2, st * step(p.y, uChestY + 0.07)); }",
    // shoes: soles, toe caps, laces
    "  if (uStyle == 8.0) {",
    "    float sole = 1.0 - smoothstep(uSoleY - 0.002, uSoleY, p.y);",
    "    col = mix(col, uColor2, sole); rough = mix(rough, 0.7, sole); h += sole * 0.5 * wWave(p.y * 6.283 / 0.004);",
    "    float top = step(0.45, n.y) * step(0.0, n.z);",
    "    float lace = top * step(abs(p.x - sign(p.x) * uLegX * 0.9), 0.022) * wWave((p.z + abs(p.x - sign(p.x) * uLegX * 0.9)) * 6.283 / 0.012);",
    "    col = mix(col, uColor2 * 0.95, lace * 0.9); h += lace; }",
    "  gCol = col; gH = h; gRough = rough; }"
  ].join("\n");

  var VERT_PARS_BODY = "attribute float aHide;\nvarying float vHide;\nattribute float aNail;\nvarying float vNail;\n";

  function garmentMaterial(pc, j, mp) {
    var fab = FAB[pc.fabric] !== undefined ? FAB[pc.fabric] : 0;
    var style = STYLE[pc.style] !== undefined ? STYLE[pc.style] : 0;
    if (pc.kind === "shoes") style = STYLE.shoes;
    if (pc.kind === "skirt") style = STYLE.skirt;
    var hemY = j.hips[1] + 0.02 + ((mp.apexL[1] - 0.07) - j.hips[1] - 0.02) * (pc.hem || 0);
    var u = {
      uColor: { value: new THREE.Color(hex(pc.color)).convertSRGBToLinear() },
      uColor2: { value: new THREE.Color(hex(pc.color2 !== undefined ? pc.color2 : pc.color)).convertSRGBToLinear() },
      uFab: { value: fab }, uStyle: { value: style }, uPrint: { value: pc.print || 0 },
      uWaistY: { value: pc.kind === "bottom" ? j.hips[1] + 0.02 + 0.13 * pc.waist : -1 },
      uHipsY: { value: j.hips[1] }, uChestY: { value: mp.apexL[1] }, uHemY: { value: hemY },
      uLegX: { value: Math.abs(j.knL[0] - j.knR[0]) / 2 },
      uSoleY: { value: mp.minY + (pc.chunky ? 0.045 : (pc.style === "boot" ? 0.03 : 0.022)) }
    };
    return makeGarmentMat(u);
  }
  function makeGarmentMat(u) {
    var m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
    m.skinning = true;
    m.extensions = { derivatives: true };
    m.userData.garment = u;
    m.onBeforeCompile = function (sh) {
      for (var k in u) sh.uniforms[k] = u[k];
      sh.vertexShader = VERT_PARS + sh.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCut = aCut; vRest = position; vRestN = objectNormal;");
      sh.fragmentShader = FRAG_PARS + "\n" + sh.fragmentShader
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vCut < 0.0) discard;\ngarment();")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = gCol;")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = gRough;")
        .replace("#include <normal_fragment_begin>", [
          "#include <normal_fragment_begin>",
          "{ vec3 dpx = dFdx(-vViewPosition); vec3 dpy = dFdy(-vViewPosition);",
          "  float hx = dFdx(gH) * 0.0012; float hy = dFdy(gH) * 0.0012;",
          "  vec3 gR1 = cross(dpy, normal); vec3 gR2 = cross(normal, dpx); float gDet = dot(dpx, gR1);",
          "  vec3 grad = sign(gDet) * (hx * gR1 + hy * gR2); normal = normalize(abs(gDet) * normal - grad);",
          "  if (!gl_FrontFacing) diffuseColor.rgb *= 0.55; }"].join("\n"));
    };
    m.customProgramCacheKey = function () { return "lvs-garment-2"; };
    return m;
  }
  /* A copy of a garment's material in other colours (the crowd shares one
     garment mesh per outfit and gives each person their own colours). */
  function tintGarment(m, color, color2) {
    var u = m.userData.garment, v = {};
    if (!u) return m;
    for (var k in u) v[k] = { value: u[k].value && u[k].value.clone ? u[k].value.clone() : u[k].value };
    if (color !== undefined && color !== null) v.uColor.value = new THREE.Color(hex(color)).convertSRGBToLinear();
    if (color2 !== undefined && color2 !== null) v.uColor2.value = new THREE.Color(hex(color2)).convertSRGBToLinear();
    return makeGarmentMat(v);
  }

  /* The body's own look, drawn in its shader (js/05e-fashionstudio.js sets it):
     - nail polish where aNail is painted (1 = finger nails, 2 = toe nails): colour, gloss, and
       fingers / toes each on or off;
     - makeup from the face's landmarks (bind space, the face module measures them): lipstick,
       blush on the cheeks, eyeshadow over the upper lids and a thin eyeliner at the lash line.
     All amounts start at 0 except the nails (a deep red where a character has them painted). */
  function lookUniforms(body) {
    if (body.userData.lvsLook) return body.userData.lvsLook;
    var v3 = function (x, y, z) { return new THREE.Vector3(x || 0, y || 0, z || 0); }, v4 = function () { return new THREE.Vector4(0, 0, 0, 0); };
    var U = body.userData.lvsLook = {
      uNailCol: { value: new THREE.Color(0x8c0a1e).convertSRGBToLinear() }, uNailF: { value: 1 }, uNailT: { value: 1 }, uNailRough: { value: 0.38 },
      uLip: { value: v4() }, uMouth: { value: v4() }, uMouthR: { value: v4() },
      uBlush: { value: v4() }, uCheekL: { value: v4() }, uCheekR: { value: v4() },
      uShadow: { value: v4() }, uEyeL: { value: v4() }, uEyeR: { value: v4() }, uLiner: { value: 0 }
    };
    return U;
  }
  var LOOK_FRAG = [
    "uniform vec3 uNailCol; uniform float uNailF, uNailT, uNailRough;",
    "uniform vec4 uLip, uMouth, uMouthR, uBlush, uCheekL, uCheekR, uShadow, uEyeL, uEyeR; uniform float uLiner;",
    "varying vec3 vBind; varying vec3 vBindN;",
    "float lvsNailK = 0.0, lvsLipK = 0.0;",
    "vec3 lvsLook(vec3 col) {",
    "  float nf = vNail <= 1.2 ? vNail : 0.0, nt = vNail > 1.2 ? vNail - 1.0 : 0.0;",
    "  lvsNailK = smoothstep(0.25, 0.6, nf * uNailF + nt * uNailT);",
    "  col = mix(col, uNailCol, lvsNailK);",
    "  vec3 q = vBind; float front = step(0.05, vBindN.z);",
    "  if (uLip.a > 0.0) { vec2 d = (q.xy - uMouth.xy) / uMouthR.xy;",
    "    lvsLipK = (1.0 - smoothstep(0.62, 1.0, length(d))) * step(uMouth.z - uMouthR.z, q.z) * front * uLip.a;",
    "    col = mix(col, uLip.rgb * (0.7 + 0.4 * dot(col, vec3(0.3, 0.5, 0.2))), lvsLipK * 0.96); }",
    "  if (uBlush.a > 0.0) { float k = (1.0 - smoothstep(0.15, 1.0, length(q - uCheekL.xyz) / uCheekL.w)) + (1.0 - smoothstep(0.15, 1.0, length(q - uCheekR.xyz) / uCheekR.w));",
    "    col = mix(col, uBlush.rgb, clamp(k, 0.0, 1.0) * front * uBlush.a * 0.42); }",
    "  for (int i = 0; i < 2; i++) { vec4 E = i == 0 ? uEyeL : uEyeR; if (E.w <= 0.0) continue; float s = E.w;",
    "    float ax = abs(q.x - E.x) / (0.022 * s), inZ = step(E.z - 0.022 * s, q.z) * front;",
    "    if (uShadow.a > 0.0) { vec2 d = vec2(ax, (q.y - (E.y + 0.0145 * s)) / (0.0075 * s));",
    "      float k = (1.0 - smoothstep(0.5, 1.0, length(d))) * smoothstep(E.y + 0.0085 * s, E.y + 0.0105 * s, q.y) * inZ;",
    "      col = mix(col, uShadow.rgb, k * uShadow.a * 0.75); }",
    "    if (uLiner > 0.0) { float yl = E.y + 0.0098 * s + 0.003 * s * pow(max(0.0, ax - 0.4), 2.0) * sign(q.x - E.x) * sign(E.x - uMouth.x);",
    "      float k = (1.0 - smoothstep(0.0006 * s, 0.0014 * s, abs(q.y - yl))) * (1.0 - smoothstep(1.0, 1.25, ax)) * inZ;",
    "      col = mix(col, vec3(0.015, 0.012, 0.014), k * uLiner); }",
    "  }",
    "  return col; }"].join("\n");
  function patchBodyMaterial(body) {
    var mats = Array.isArray(body.material) ? body.material : [body.material], U = lookUniforms(body);
    mats.forEach(function (m) {
      if (m.userData.lvsHide) return;
      m.userData.lvsHide = true;
      var prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
      m.onBeforeCompile = function (sh, r) {
        if (prev) prev.call(this, sh, r);      // keep "this": the soft-body hook before it reads this.userData
        for (var k in U) sh.uniforms[k] = U[k];
        sh.vertexShader = VERT_PARS_BODY + "varying vec3 vBind; varying vec3 vBindN;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvHide = aHide; vNail = aNail; vBind = position; vBindN = normal;");
        sh.fragmentShader = "varying float vHide;\nvarying float vNail;\n" + LOOK_FRAG + "\n" + sh.fragmentShader
          .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vHide > 0.5) discard;")
          .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = lvsLook(diffuseColor.rgb);")
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, uNailRough, lvsNailK), 0.3, lvsLipK * 0.8);");
      };
      m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : "") + "|lvs-body-look-1"; };
      m.needsUpdate = true;
    });
  }
  /* Set a body's look. look = { nails: { color, fingers, toes, gloss }, makeup: { lip: { color, a },
     blush: {...}, shadow: {...}, liner: a } }; F: the face (LVS.Face.ensure) for where things go. */
  function setLook(body, look, F) {
    if (!body) return;
    patchBodyMaterial(body);
    var U = lookUniforms(body), c = function (hex) { return new THREE.Color(hex).convertSRGBToLinear(); };
    var N = (look && look.nails) || {};
    if (N.color) U.uNailCol.value.copy(c(N.color));
    U.uNailF.value = N.fingers === false ? 0 : 1; U.uNailT.value = N.toes === false ? 0 : 1;
    U.uNailRough.value = N.gloss !== undefined ? 0.75 - 0.6 * N.gloss : 0.38;
    var M = (look && look.makeup) || {};
    var put = function (u, o) { var col = c(o && o.color || "#000000"); u.value.set(col.r, col.g, col.b, (o && o.a) || 0); };
    put(U.uLip, M.lip); put(U.uBlush, M.blush); put(U.uShadow, M.shadow); U.uLiner.value = M.liner || 0;
    if (F && F.eyeL && F.eyeR) {
      var s = F.s, mx = F.mcx !== undefined ? F.mcx : F.cx, L = M.lipSize || 1;
      U.uMouth.value.set(mx, F.mouthY + 0.0005 * s, F.mz, s);
      U.uMouthR.value.set(F.mw * 0.53 * L, 0.0088 * s * L, 0.014 * s, 0);
      var eL = F.eyeL, eR = F.eyeR, out = function (e) { return e[0] + (e[0] - F.cx) * 0.35; };
      U.uCheekL.value.set(out(eL), F.eyeY - 0.03 * s, eL[2] + 0.004 * s, 0.022 * s);
      U.uCheekR.value.set(out(eR), F.eyeY - 0.03 * s, eR[2] + 0.004 * s, 0.022 * s);
      U.uEyeL.value.set(eL[0], eL[1], eL[2] + 0.01 * s, s); U.uEyeR.value.set(eR[0], eR[1], eR[2] + 0.01 * s, s);
    } else { U.uLip.value.w = 0; U.uBlush.value.w = 0; U.uShadow.value.w = 0; U.uLiner.value = 0; U.uEyeL.value.w = 0; U.uEyeR.value.w = 0; }
  }

  /* Red nail polish on the toes and fingertips (a per-vertex mask, aNail):
     the end bone of the toes / fingers / thumbs, the last few mm towards
     the tip of each toe or finger (measured strip by strip across the
     foot or hand, so short toes get their own tips), on the top side
     (toes: facing up; fingers: the back of the hand). */
  function paintNails(rig, body) {
    body = body || bodyOf(rig);
    if (!body || !body.skeleton) return;
    var g = body.geometry, pos = g.attributes.position, n = pos.count, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
    if (!g.attributes.normal) g.computeVertexNormals();
    var nr = g.attributes.normal, P = pos.array, N = nr.array;
    var M = new Float32Array(n), inv = body.skeleton.boneInverses;
    var bp = function (b) { if (!inv[b]) return null; var m = inv[b].clone(); if (m.invert) m.invert(); else m.getInverse(inv[b]); return new THREE.Vector3().setFromMatrixPosition(m); };
    var dom = new Int16Array(n).fill(-1);
    for (var i = 0; i < n; i++) { var bw = 0.45, b = -1; for (var k = 0; k < 4; k++) if (sw[i * 4 + k] > bw) { bw = sw[i * 4 + k]; b = si[i * 4 + k]; } dom[i] = b; }
    // one group of vertices: axis a (towards the tips), up u (the nail side), across c
    var group = function (bones, a, u, nailLen, upMin, val) { val = val || 1;
      var c = new THREE.Vector3().crossVectors(a, u).normalize(), L = [];
      for (var i = 0; i < n; i++) if (bones.indexOf(dom[i]) >= 0) L.push(i);
      if (!L.length) return;
      var SW = 0.004, tip = {}, key = function (i) { return Math.floor((P[i * 3] * c.x + P[i * 3 + 1] * c.y + P[i * 3 + 2] * c.z) / SW); };
      var along = function (i) { return P[i * 3] * a.x + P[i * 3 + 1] * a.y + P[i * 3 + 2] * a.z; };
      L.forEach(function (i) { var k = key(i), s = along(i); if (tip[k] === undefined || s > tip[k]) tip[k] = s; });
      L.forEach(function (i) {
        var k = key(i), t = Math.max(tip[k], tip[k - 1] === undefined ? -1e9 : tip[k - 1] - 0.002, tip[k + 1] === undefined ? -1e9 : tip[k + 1] - 0.002);
        var s = along(i), up = N[i * 3] * u.x + N[i * 3 + 1] * u.y + N[i * 3 + 2] * u.z, fw = N[i * 3] * a.x + N[i * 3 + 1] * a.y + N[i * 3 + 2] * a.z;
        if (s > t - nailLen && up > upMin && fw < 0.75) M[i] = val;
      });
    };
    // toes: forward is +z, the nails face up
    [21, 22].forEach(function (b) { group([b], new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), 0.009, 0.3, 2); });   // (2: toe nails)
    // fingers and thumbs: along the end joint, the nails on the back of the hand
    [[13, 15, 16, 23, 24, 25, 1], [14, 17, 18, 26, 27, 28, -1]].forEach(function (h) {
      var w = bp(h[0]), kn = bp(h[1]), th = bp(h[2]), f2 = bp(h[3]), f3 = bp(h[4]), t2 = bp(h[5]);
      if (!w || !kn || !th || !f3) return;
      var a = new THREE.Vector3().subVectors(kn, w).normalize();
      var tu = new THREE.Vector3().subVectors(th, w); tu.addScaledVector(a, -tu.dot(a)).normalize();
      var palm = h[6] > 0 ? new THREE.Vector3().crossVectors(a, tu) : new THREE.Vector3().crossVectors(tu, a);
      var back = palm.normalize().negate();
      // every finger chain under this hand (some rigs give each finger its own bones), thumb apart
      var bones = body.skeleton.bones, hand = bones[h[0]], thumbs = [bones[h[2]], bones[h[5]]];
      bones.forEach(function (e, ei) {
        if (!e.parent || e.children.some(function (c) { return c.isBone; })) return;     // finger tips only
        var up = e, inThumb = false, under = false;
        while (up) { if (thumbs.indexOf(up) >= 0) inThumb = true; if (up === hand) { under = true; break; } up = up.parent; }
        if (!under || inThumb || e === hand) return;
        var pi = bones.indexOf(e.parent), pe = bp(ei), pp = bp(pi); if (!pe || !pp) return;
        var da = new THREE.Vector3().subVectors(pe, pp); if (da.length() < 1e-4) return; da.normalize();
        var db = back.clone().addScaledVector(da, -back.dot(da)).normalize();
        group(pi === h[0] ? [ei] : [pi, ei], da, db, 0.007, 0.25);
      });
      if (t2) { var ta = new THREE.Vector3().subVectors(t2, th).normalize(); var tb = back.clone().addScaledVector(ta, -back.dot(ta)).normalize(); group([h[5]], ta, tb, 0.007, 0.1); }
    });
    g.setAttribute("aNail", new THREE.BufferAttribute(M, 1));
    if (!g.attributes.aHide) g.setAttribute("aHide", new THREE.BufferAttribute(new Float32Array(n), 1));
    patchBodyMaterial(body);
    var cnt = 0; for (var q = 0; q < n; q++) cnt += M[q] > 0 ? 1 : 0; return cnt;
  }

  /* ------------------------------------------------------------- build */
  function removeCloth(rig) {
    if (rig._cloth) rig._cloth.forEach(function (c) {
      if (c.parent) c.parent.remove(c);
      c.geometry.dispose(); c.material.dispose();
    });
    rig._cloth = [];
    rig._outfit = null;      // she wears nothing now ("None"): nothing may put the last outfit back
    if (LVS.GlbCloth) LVS.GlbCloth.clear(rig);
    var body = rig.root ? bodyOf(rig) : null;
    if (body && body.geometry.attributes.aHide) {
      body.geometry.attributes.aHide.array.fill(0);
      body.geometry.attributes.aHide.needsUpdate = true;
    }
  }

  function addCloth(rig, body, geo, mat) {
    var cloth = new THREE.SkinnedMesh(geo, mat);
    cloth.userData.isCloth = true;
    cloth.castShadow = true;
    cloth.frustumCulled = false;
    body.parent.add(cloth);
    cloth.bind(body.skeleton, body.bindMatrix);
    rig._cloth.push(cloth);
    return cloth;
  }

  // welded vertex neighbours (the glTF splits vertices at UV seams), cached per body
  function weldAdj(geo, mp) {
    if (mp._adj) return mp._adj;
    var pos = geo.attributes.position, n = pos.count, key = {}, wid = new Int32Array(n), cnt = 0;
    for (var i = 0; i < n; i++) {
      var k = Math.round(pos.getX(i) * 2e4) + "," + Math.round(pos.getY(i) * 2e4) + "," + Math.round(pos.getZ(i) * 2e4);
      if (key[k] === undefined) key[k] = cnt++;
      wid[i] = key[k];
    }
    var sets = []; for (var c = 0; c < cnt; c++) sets.push([]);
    var idx = geo.index.array;
    for (var t = 0; t < idx.length; t += 3) for (var e = 0; e < 3; e++) {
      var a = wid[idx[t + e]], b = wid[idx[t + (e + 1) % 3]];
      if (sets[a].indexOf(b) < 0) sets[a].push(b);
      if (sets[b].indexOf(a) < 0) sets[b].push(a);
    }
    mp._adj = { wid: wid, cnt: cnt, nb: sets };
    return mp._adj;
  }
  // fabric bridges small bumps (nipples, under-bust creases) instead of shrink-wrapping them
  function smoothChest(geo, mp, j, puffed, strength, iters) {
    if (!geo.index) return;
    var A = weldAdj(geo, mp), pos = geo.attributes.position, nrm = geo.attributes.normal, n = pos.count;
    var P = new Float32Array(A.cnt * 3), W = new Float32Array(A.cnt), cntv = new Float32Array(A.cnt), i, c;
    var y0 = j.hips[1] + 0.12, y1 = j.neck[1] - 0.02;
    for (i = 0; i < n; i++) {
      c = A.wid[i];
      P[c * 3] += puffed[i * 3]; P[c * 3 + 1] += puffed[i * 3 + 1]; P[c * 3 + 2] += puffed[i * 3 + 2]; cntv[c]++;
      if (mp.reg[i] === 0 && pos.getZ(i) > j.hips[2] - 0.02) W[c] = strength * smooth01(y0, y0 + 0.06, pos.getY(i)) * smooth01(y1, y1 - 0.06, pos.getY(i));
    }
    for (c = 0; c < A.cnt; c++) { P[c * 3] /= cntv[c]; P[c * 3 + 1] /= cntv[c]; P[c * 3 + 2] /= cntv[c]; }
    var Q = new Float32Array(P.length);
    // Taubin smoothing (shrink, then inflate) removes small bumps without deflating the bust
    for (var it = 0; it < iters * 2; it++) {
      var lam = it % 2 ? -0.64 : 0.6;
      for (c = 0; c < A.cnt; c++) {
        var nb = A.nb[c], w = W[c] * lam;
        if (!w || !nb.length) { Q[c * 3] = P[c * 3]; Q[c * 3 + 1] = P[c * 3 + 1]; Q[c * 3 + 2] = P[c * 3 + 2]; continue; }
        var sx = 0, sy = 0, sz = 0;
        for (var k = 0; k < nb.length; k++) { sx += P[nb[k] * 3]; sy += P[nb[k] * 3 + 1]; sz += P[nb[k] * 3 + 2]; }
        Q[c * 3] = P[c * 3] + (sx / nb.length - P[c * 3]) * w;
        Q[c * 3 + 1] = P[c * 3 + 1] + (sy / nb.length - P[c * 3 + 1]) * w;
        Q[c * 3 + 2] = P[c * 3 + 2] + (sz / nb.length - P[c * 3 + 2]) * w;
      }
      var tmp = P; P = Q; Q = tmp;
    }
    for (i = 0; i < n; i++) {
      c = A.wid[i]; if (!W[c]) continue;
      var x = P[c * 3], y = P[c * 3 + 1], z = P[c * 3 + 2];
      // never sink into the skin
      var d = (x - pos.getX(i)) * nrm.getX(i) + (y - pos.getY(i)) * nrm.getY(i) + (z - pos.getZ(i)) * nrm.getZ(i);
      if (d < 0.0015) { var f = 0.0015 - d; x += nrm.getX(i) * f; y += nrm.getY(i) * f; z += nrm.getZ(i) * f; }
      puffed[i * 3] = x; puffed[i * 3 + 1] = y; puffed[i * 3 + 2] = z;
    }
  }
  // normals of the smoothed shell, welded across UV seams so no hard creases show
  function shellNormals(geo, mp, puffed, keep) {
    var A = weldAdj(geo, mp), n = geo.attributes.position.count, src = geo.attributes.normal;
    var acc = new Float32Array(A.cnt * 3), out = new Float32Array(n * 3);
    for (var t = 0; t < keep.length; t += 3) {
      var a = keep[t] * 3, b = keep[t + 1] * 3, c = keep[t + 2] * 3;
      var ux = puffed[b] - puffed[a], uy = puffed[b + 1] - puffed[a + 1], uz = puffed[b + 2] - puffed[a + 2];
      var vx = puffed[c] - puffed[a], vy = puffed[c + 1] - puffed[a + 1], vz = puffed[c + 2] - puffed[a + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (var e = 0; e < 3; e++) { var w = A.wid[keep[t + e]] * 3; acc[w] += nx; acc[w + 1] += ny; acc[w + 2] += nz; }
    }
    for (var i = 0; i < n; i++) {
      var w2 = A.wid[i] * 3, x = acc[w2], y = acc[w2 + 1], z = acc[w2 + 2], l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-12) { x = src.getX(i); y = src.getY(i); z = src.getZ(i); l = 1; }
      out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
    }
    return new THREE.BufferAttribute(out, 3);
  }
  function shellPiece(rig, body, j, mp, pc, field, hide) {
    var geo = body.geometry, pos = geo.attributes.position, nrm = geo.attributes.normal, n = pos.count;
    var cut = new Float32Array(n), any = false;
    for (var i = 0; i < n; i++) {
      cut[i] = field(i, pos.getX(i), pos.getY(i), pos.getZ(i));
      if (cut[i] > 0) any = true;
    }
    if (!any) return;
    var idx = geo.index ? geo.index.array : null, tc = idx ? idx.length / 3 : n / 3, keep = [];
    for (var t = 0; t < tc; t++) {
      var a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      if (cut[a] > 0 || cut[b] > 0 || cut[c] > 0) keep.push(a, b, c);
    }
    var fit = pc.fit !== undefined ? pc.fit : 0.006, flare = pc.flare || 0;
    var puffed = new Float32Array(n * 3);
    for (var v = 0; v < n; v++) {
      var f = fit;
      if (mp.reg[v] === 2 && flare) f += flare * smooth01(0.35, 1.0, mp.along[v] / mp.legLen);
      if (pc.cuff && mp.reg[v] === 2) f *= 1 - 0.6 * smooth01(0.06, 0.0, pc.leg * mp.legLen - mp.along[v]);
      if (pc.kind === "shoes") f = (nrm.getY(v) < -0.5 ? 0.006 : 0.011) + (pc.chunky && pos.getY(v) < mp.minY + 0.05 ? 0.01 : 0);
      // loose tops hang: less puff on the upper chest, more at the hem
      if (pc.kind === "top" && f > 0.02 && mp.reg[v] === 0) f *= 0.75 + 0.35 * smooth01(j.neck[1] - 0.15, j.hips[1], pos.getY(v));
      var yk = pc.kind === "shoes" ? 1 : 0.4;
      puffed[v * 3] = pos.getX(v) + nrm.getX(v) * f;
      puffed[v * 3 + 1] = pos.getY(v) + nrm.getY(v) * f * yk;
      puffed[v * 3 + 2] = pos.getZ(v) + nrm.getZ(v) * f;
    }
    var smoothed = pc.kind === "top" || pc.kind === "bikiniTop" || pc.kind === "sash";
    if (pc.kind === "top" || pc.kind === "sash") smoothChest(geo, mp, j, puffed, 1.0, pc.kind === "sash" ? 45 : 30);
    else if (pc.kind === "bikiniTop") smoothChest(geo, mp, j, puffed, 1.0, 8);
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(puffed, 3));
    g.setAttribute("normal", smoothed ? shellNormals(geo, mp, puffed, keep) : nrm);
    g.setAttribute("skinIndex", geo.attributes.skinIndex);
    g.setAttribute("skinWeight", geo.attributes.skinWeight);
    g.setAttribute("aCut", new THREE.BufferAttribute(cut, 1));
    g.setIndex(keep);
    addCloth(rig, body, g, garmentMaterial(pc, j, mp));
    if (hide) for (var h = 0; h < n; h++) if (cut[h] > 0.018) hide.arr[h] = 1;
  }

  /* skirts can't come from the body surface (they'd split round each
     leg): a flared, optionally pleated lathe from waist to hem, skinned
     to the hips and, lower down, to the thigh on each side */
  function skirtPiece(rig, body, j, mp, pc) {
    var pos = body.geometry.attributes.position;
    var cx = j.hips[0], cz = j.hips[2], hipsY = j.hips[1];
    var waistY = hipsY + 0.11, kneeY = (j.knL[1] + j.knR[1]) * 0.5;
    var hemY = kneeY + (hipsY - kneeY) * pc.hem;
    var rings = 16, segs = 96, P = [], SI = [], SW = [], I = [], C = [];
    var pleats = pc.pleats || 0, ringY = [], R = [];
    for (var r = 0; r <= rings; r++) ringY.push(waistY + (hemY - waistY) * r / rings);
    var band = Math.abs(hemY - waistY) / rings * 0.5 + 0.012;
    // body radius per angle at each ring: the skirt hugs the waist and hips, then hangs
    for (r = 0; r <= rings; r++) {
      var row = new Float32Array(segs + 1);
      for (var i = 0; i < pos.count; i++) {
        var y = pos.getY(i);
        if (Math.abs(y - ringY[r]) > band || mp.reg[i] === 1 || mp.reg[i] === 4 || mp.reg[i] === 3) continue;
        var dx = pos.getX(i) - cx, dz = pos.getZ(i) - cz;
        if (Math.abs(dx) > 0.35 || Math.abs(dz) > 0.3) continue;
        var bi = Math.round(((Math.atan2(dz, dx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * segs) % segs;
        var rr = Math.sqrt(dx * dx + dz * dz);
        for (var o = -2; o <= 2; o++) { var b2 = (bi + o + segs) % segs; if (rr > row[b2]) row[b2] = rr; }
      }
      // close gaps (between the legs) with the ring above, then never narrow going down
      for (var s0 = 0; s0 < segs; s0++) {
        if (r > 0) row[s0] = Math.max(row[s0], R[r - 1][s0]);
        if (!row[s0]) row[s0] = 0.1;
      }
      var sm = new Float32Array(segs + 1);
      for (s0 = 0; s0 < segs; s0++) {
        var acc = 0; for (o = -3; o <= 3; o++) acc += row[(s0 + o + segs) % segs];
        sm[s0] = Math.max(row[s0], acc / 7);
      }
      sm[segs] = sm[0];
      R.push(sm);
    }
    var flareStart = Math.max(0, Math.min(1, (waistY - (hipsY - 0.06)) / Math.max(0.01, waistY - hemY)));
    for (r = 0; r <= rings; r++) {
      var t = r / rings, y2 = ringY[r];
      var grow = 1 + (pc.flare - 1) * Math.pow(Math.max(0, (t - flareStart) / (1 - flareStart)), 1.4);
      for (var s = 0; s <= segs; s++) {
        var a = (s / segs) * Math.PI * 2, sx = Math.cos(a), sz = Math.sin(a);
        var pl = pleats ? 1 + 0.035 * Math.min(1, t * 3) * Math.abs(Math.sin(a * pleats)) : 1;
        var rad = (R[r][s % segs] + 0.012 + 0.006 * t) * grow * pl;
        P.push(cx + sx * rad, y2, cz + sz * rad);
        var thigh = sx >= 0 ? 9 : 11, side = Math.min(1, Math.abs(sx) * 1.6);
        var wl = t * t * 0.8 * side;
        SI.push(0, thigh, 0, 0); SW.push(1 - wl, wl, 0, 0);
        C.push(y2 - hemY + 0.0005);
      }
    }
    for (var r2 = 0; r2 < rings; r2++) for (var s3 = 0; s3 < segs; s3++) {
      var a0 = r2 * (segs + 1) + s3, b0 = a0 + segs + 1;
      I.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(SI, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(SW, 4));
    g.setAttribute("aCut", new THREE.Float32BufferAttribute(C, 1));
    g.setIndex(I);
    g.computeVertexNormals();
    addCloth(rig, body, g, garmentMaterial(pc, j, mp));
  }


  /* The Fashion Studio's hand shaping of a piece (pc.xf), in her bind space:
     w / d = width / depth (x), len = length down from its top (x), h = mm up
     or down, tilt = degrees (+ swings the hem forward), inflate = mm out along
     its own normals. Shoes: width per foot, length along the foot from the
     heel, tilt about the heel. */
  function hasXf(pc) {
    var X = pc && pc.xf; if (!X) return false;
    return (X.w || 1) !== 1 || (X.d || 1) !== 1 || (X.len || 1) !== 1 || !!X.h || !!X.tilt || !!X.inflate;
  }
  function shapePiece(body, meshes, pc, j) {
    if (!hasXf(pc) || !meshes.length) return;
    var X = pc.xf, w = X.w || 1, d = X.d || 1, L = X.len || 1, h = (X.h || 0) / 1000, inf = (X.inflate || 0) / 1000;
    var an = (X.tilt || 0) * Math.PI / 180, ca = Math.cos(an), sa = Math.sin(an), shoes = pc.kind === "shoes" || pc.part === "shoes";
    var cx = j ? j.hips[0] : 0, fr = {}, i, s;
    // only the part a piece covers: shells are her whole surface, cut down by their triangles
    var list = meshes.map(function (m) {
      var f = m.userData.fit, g = m.geometry, nr = g.attributes.normal, a = f ? f.bind : g.attributes.position.array, use = null;
      if (!f && g.index) { use = new Uint8Array(a.length / 3); var ix = g.index.array; for (var q = 0; q < ix.length; q++) use[ix[q]] = 1; }
      return { m: m, a: a, n: !f && nr ? new Float32Array(nr.array) : null, fit: !!f, use: use };
    });
    var side = function (x) { return shoes ? (x >= cx ? 1 : -1) : 0; };
    list.forEach(function (o) {
      for (i = 0; i < o.a.length; i += 3) {
        if (o.use && !o.use[i / 3]) continue;
        s = side(o.a[i]); var F = fr[s] || (fr[s] = { x: 0, z: 0, k: 0, y0: 1e9, y1: -1e9, z0: 1e9 });
        F.x += o.a[i]; F.z += o.a[i + 2]; F.k++; F.y0 = Math.min(F.y0, o.a[i + 1]); F.y1 = Math.max(F.y1, o.a[i + 1]); F.z0 = Math.min(F.z0, o.a[i + 2]);
      }
    });
    for (s in fr) { fr[s].x /= fr[s].k; fr[s].z /= fr[s].k; if (!shoes) fr[s].x = cx; }
    list.forEach(function (o) {
      var A = o.a;
      for (i = 0; i < A.length; i += 3) {
        if (o.use && !o.use[i / 3]) continue;
        var F = fr[side(A[i])], x = A[i], y = A[i + 1], z = A[i + 2], dy, dz;
        if (inf && o.n) { x += o.n[i] * inf; y += o.n[i + 1] * inf; z += o.n[i + 2] * inf; }
        if (shoes) {
          x = F.x + (x - F.x) * w; z = F.z0 + (z - F.z0) * L;
          dy = y - F.y0; dz = z - F.z0; y = F.y0 + dy * ca + dz * sa; z = F.z0 - dy * sa + dz * ca;
        } else {
          x = F.x + (x - F.x) * w; z = F.z + (z - F.z) * d; y = F.y1 - (F.y1 - y) * L;
          dy = y - F.y1; dz = z - F.z; y = F.y1 + dy * ca + dz * sa; z = F.z - dy * sa + dz * ca;
        }
        A[i] = x; A[i + 1] = y + h; A[i + 2] = z;
      }
      if (!o.fit) {          // its own normals (a shell can share her body's normals: never write those)
        var g = o.m.geometry; g.attributes.position.needsUpdate = true;
        g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(A.length), 3)); g.computeVertexNormals(); g.computeBoundingSphere();
      }
    });
  }

  function dress(rig, j, outfit) {
    var body = bodyOf(rig);
    if (!body || !outfit) return;
    removeCloth(rig);
    rig._outfit = outfit;
    var geo = body.geometry;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    var mp = mapBody(body, j);
    if (!geo.attributes.aHide) geo.setAttribute("aHide", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
    var hide = { arr: geo.attributes.aHide.array };
    hide.arr.fill(0);
    patchBodyMaterial(body);
    (outfit.pieces || []).forEach(function (pc, pi) {
      var n0 = rig._cloth.length;
      var field = null;
      if (pc.kind === "top") field = topField(pc, j, mp);
      else if (pc.kind === "bottom") field = bottomField(pc, j, mp);
      else if (pc.kind === "shoes") field = shoeField(pc, j, mp);
      else if (pc.kind === "bikiniTop") { pc.fit = pc.fit || 0.0035; field = bikiniTopField(pc, j, mp); }
      else if (pc.kind === "bikiniBottom") { pc.fit = pc.fit || 0.0035; field = bikiniBottomField(pc, j, mp); }
      else if (pc.kind === "sash") { pc.fit = pc.fit || 0.016; field = sashField(pc, j, mp); }
      // skin under a piece is hidden (no poke-through) unless the Fashion Studio reshapes it or lets it swing
      var free = hasXf(pc) || (pc.phys && pc.phys.sim);
      if (field) shellPiece(rig, body, j, mp, pc, field, (pc.kind === "shoes" && pc.style === "sandal") || free ? null : { arr: hide.arr });
      else if (pc.kind === "skirt") skirtPiece(rig, body, j, mp, pc);
      else if (pc.kind === "glb" && LVS.GlbCloth) { pc._pi = pi; LVS.GlbCloth.add(rig, body, j, mp, pc, hide.arr); }   // a garment or shoes from a 3D file (js/05d-glbcloth.js)
      for (var c = n0; c < rig._cloth.length; c++) { rig._cloth[c].userData.piece = pi; rig._cloth[c].userData.item = pc._item; }
      if (pc.kind !== "glb") {
        var made = rig._cloth.slice(n0);
        shapePiece(body, made, pc, j);
        if (pc.phys && pc.phys.sim && pc.kind !== "shoes" && LVS.GlbCloth && LVS.GlbCloth.simulate)
          made.forEach(function (m) { if (m.isSkinnedMesh) LVS.GlbCloth.simulate(rig, body, m, pc); });
      }
    });
    geo.attributes.aHide.needsUpdate = true;
    if (LVS.FashionStudio) LVS.FashionStudio.onDress(rig);   // her saved nails and makeup (js/05e-fashionstudio.js)
  }

  return { OUTFITS: OUTFITS, dress: dress, paintNails: paintNails, setLook: setLook, tintGarment: tintGarment, patchBodyMaterial: patchBodyMaterial, removeCloth: removeCloth, bodyOf: bodyOf, shapePiece: shapePiece, hasXf: hasXf, mapBody: mapBody };
})();
