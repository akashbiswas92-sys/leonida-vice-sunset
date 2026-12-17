/* MODULE 6q: AGES — how old people look and move, and the city's babies.

   Life stages (from the resident's role and age, js/06p-society.js):
     child        6-17, the boy and girl bodies
     adult        18-44
     middle-aged  45-59: salt-and-pepper hair, a slightly fuller build, a
                  touch slower, the back a little less straight
     elder        60+: grey hair, a stooped back with the head lifted to look
                  ahead, knees a little bent, shorter steps and less arm swing.
                  The older they are, the more so. Elders of 74 or more (and
                  some younger ones) walk with a stick in the right hand: it
                  is planted ahead of them as they step, and leans beside
                  them when they sit.
   The posture is drawn by js/08-animator.js (rig.gait); this module sets it.

   👶 Babies and toddlers (the family records in js/06p-society.js, under 5):
     under 1½   a swaddled baby, wrapped in a soft blanket with a hood. It is
                carried in a grown-up's arms (who then walks cradling it),
                lies on their lap when they sit, is given a bottle at meal
                times, and sleeps in a cot in the main bedroom when nobody
                can hold it (asleep, cooking, bathing, at work, away).
     1½ to 5    a toddler: a small child's body (bigger head, shorter legs),
                always dressed, who toddles along beside a grown-up of the
                family, plays about near them at home, and sleeps on the big
                bed at night. At 5 they join the city as a schoolchild.
   Babies and toddlers only ever stay with a grown-up of their own family
   who is dressed and free; they are never in the water, never in a fight,
   never the target of any action, and are not residents you can play,
   swap or dress. */
window.LVS = window.LVS || {};

LVS.Ages = (function () {
  var P = null, PH = null, st = null, sticks = {}, babies = {}, stageT = 0, thinkT = 0, cotGeo = null, mats = null;
  var v1 = null, v2 = null, v3 = null, v4 = null, UP = null;
  function pop() { return LVS.Population && LVS.Population.ready && LVS.Population.ready() ? LVS.Population : null; }

  /* ---------------- stages ---------------- */
  function isKid(R) { return R.role === "kid" || R.kind === "boy" || R.kind === "girl"; }
  function stage(R) {
    if (!R) return "adult";
    if (isKid(R)) return "kid";
    if (R.role === "elder") return "elder";
    return (R.age || 30) >= 45 ? "middle" : "adult";
  }
  var LABEL = { kid: "child", adult: "adult", middle: "middle-aged", elder: "elder" };
  function label(R) { return LABEL[stage(R)] + (R.age ? ", " + Math.floor(R.age) : ""); }
  function hasStick(R) { return stage(R) === "elder" && ((R.age || 70) >= 74 || (R.seed || 0) % 3 === 0); }
  function gaitOf(R) {
    var s = stage(R), a = R.age || (s === "elder" ? 72 : 40);
    if (s === "elder") {
      var o = Math.max(0, Math.min(1, (a - 62) / 24));
      return { stoop: 0.15 + o * 0.22, knee: 0.07 + o * 0.08, stride: 0.78 - o * 0.2, arm: 0.55 - o * 0.2, stick: hasStick(R) };
    }
    if (s === "middle") {
      var m = Math.max(0, Math.min(1, (a - 45) / 15));
      return { stoop: 0.03 + m * 0.05, stride: 0.96 - m * 0.06, arm: 0.9 };
    }
    return null;
  }
  // build and pace, once per stage (before the body is made, and when they change)
  function prep(R) {
    var s = stage(R);
    if (s === "middle" && !R._ageMid) { R._ageMid = 1; R.build = (R.build || 1) + 0.04; R.speed = (R.speed || 1.2) * 0.93; }
    if (s === "elder" && !R._ageOld) { R._ageOld = 1; R.grey = true; if (hasStick(R)) R.speed = Math.min(R.speed || 0.9, 0.82); }
  }
  function hair(rig, s) {
    if (s !== "middle" && s !== "elder") return;
    rig.root.traverse(function (o) {
      if (!(o.isMesh || o.isSkinnedMesh) || !o.material || Array.isArray(o.material) || o.userData.isCloth) return;
      if (!/^Hair/.test(o.material.name || "")) return;
      if (!o.material._ageOwn) { o.material = o.material.clone(); o.material._ageOwn = true; }
      if (s === "elder") o.material.color.setRGB(3.2, 3.1, 3.0);       // the strand texture is dark: lift it to grey
      else o.material.color.setRGB(1.75, 1.7, 1.66);                    // salt and pepper
    });
  }
  function style(R, rig) {
    rig = rig || R.rig; if (!R || !rig || !rig.root) return;
    var s = stage(R);
    R._stage = s;
    rig.gait = gaitOf(R);
    hair(rig, s);
  }
  function restyle(R) {
    prep(R);
    if (R.rig && R.rig.root && !R.body) {
      style(R, R.rig);
      var sy = R.rig.root.scale.y; R.rig.root.scale.x = R.rig.root.scale.z = sy * (R.build || 1);
    }
    if (R.personal && R.personal.rig) style(R, R.personal.rig);
  }

  /* ---------------- materials and shapes ---------------- */
  function M() {
    if (mats) return mats;
    var S = THREE.MeshStandardMaterial;
    mats = {
      cane: new S({ color: 0x5a3a22, roughness: 0.5, metalness: 0.05 }),
      tip: new S({ color: 0x1c1c1c, roughness: 0.9 }),
      wood: new S({ color: 0xc89a62, roughness: 0.6 }),
      mattress: new S({ color: 0xf4efe6, roughness: 0.95 }),
      sheet: new S({ color: 0xb9d7ef, roughness: 0.95 }),
      eye: new S({ color: 0x2a1d18, roughness: 0.6 }),
      bottle: new S({ color: 0xf8f6ee, roughness: 0.3, transparent: true, opacity: 0.85 }),
      teat: new S({ color: 0xe8b07a, roughness: 0.6 })
    };
    return mats;
  }
  function makeStick() {
    var m = M(), g = new THREE.Group();
    var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.013, 1, 8).translate(0, 0.5, 0), m.cane);
    var tip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.035, 8).translate(0, 0.0175, 0), m.tip);
    var top = new THREE.Group();
    var crook = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 6, 12, Math.PI), m.cane);
    crook.position.x = -0.042;
    top.add(crook);
    g.add(shaft, tip, top);
    g.userData = { shaft: shaft, top: top };
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  // a stick from the ground point (tip) up to the hand (top)
  function placeStick(S, tip, top, yaw) {
    v3.subVectors(top, tip); var L = v3.length(); if (L < 0.01) return;
    v3.multiplyScalar(1 / L);
    S.position.copy(tip);
    S.quaternion.setFromUnitVectors(UP, v3);
    S.userData.shaft.scale.y = L;
    S.userData.top.position.y = L;
    S.userData.top.rotation.y = yaw + Math.PI / 2;          // the crook points the way they face
  }

  /* a swaddled baby: blanket, hood, face. Length along +z, the head at +z, face up */
  function makeBundle(kind, skin, age) {
    var m = M(), g = new THREE.Group(), k = 1 + Math.min(1.5, age) * 0.28;
    var pal = kind === "boy" ? [0xa9cbe8, 0xcfe3f3, 0xf3e9c8] : [0xf2b6c8, 0xf8d7e2, 0xf3e9c8];
    var blanket = new THREE.MeshStandardMaterial({ color: pal[(Math.round(age * 7)) % 2], roughness: 0.95 });
    var trim = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    var sk = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xd9a17e).multiplyScalar(skin || 0.9), roughness: 0.7 });
    var body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), blanket);
    body.scale.set(1.05, 0.8, 2.2); body.position.z = -0.03;
    var fold = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.028, 8, 16), trim);
    fold.position.z = 0.17; fold.scale.set(1, 0.85, 1);
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.066, 16, 12), sk);
    head.position.set(0, 0.012, 0.25);
    var hood = new THREE.Mesh(new THREE.SphereGeometry(0.079, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), blanket);
    hood.rotation.x = Math.PI / 2 - 0.35; hood.position.set(0, 0.0, 0.262);
    var eL = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), m.eye), eR = eL.clone();
    eL.scale.set(1.6, 0.45, 0.7); eR.scale.copy(eL.scale);
    eL.position.set(-0.022, 0.07, 0.245); eR.position.set(0.022, 0.07, 0.245);
    var nose = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), sk); nose.position.set(0, 0.077, 0.228);
    var bottle = new THREE.Group();
    bottle.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 10), m.bottle));
    var teat = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.03, 8), m.teat); teat.position.y = 0.065; bottle.add(teat);
    bottle.position.set(0.02, 0.13, 0.2); bottle.rotation.x = 0.9; bottle.visible = false;
    g.add(body, fold, head, hood, eL, eR, nose, bottle);
    g.scale.setScalar(k);
    g.userData.bottle = bottle;
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  // a wooden cot with bars and a mattress (one merged geometry for the wood)
  function makeCot() {
    var m = M();
    if (!cotGeo) {
      var U = THREE.BufferGeometryUtils, parts = [], W = 0.66, Lz = 1.14, H = 0.86;
      function bx(w, h, d, x, y, z) { parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z)); }
      function bar(x, z, h) { parts.push(new THREE.CylinderGeometry(0.011, 0.011, h, 6).translate(x, 0.36 + h / 2, z)); }
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) { bx(0.05, H, 0.05, c[0] * W / 2, H / 2, c[1] * Lz / 2); });
      bx(W, 0.04, 0.04, 0, H - 0.02, -Lz / 2); bx(W, 0.04, 0.04, 0, H - 0.02, Lz / 2);
      bx(0.04, 0.04, Lz, -W / 2, H - 0.02, 0); bx(0.04, 0.04, Lz, W / 2, H - 0.02, 0);
      bx(W, 0.04, Lz, 0, 0.34, 0);
      bx(W, 0.32, 0.02, 0, 0.52, -Lz / 2); bx(W, 0.32, 0.02, 0, 0.52, Lz / 2);   // end boards
      for (var i = 1; i < 11; i++) { var z = -Lz / 2 + i * Lz / 11; bar(-W / 2, z, H - 0.38); bar(W / 2, z, H - 0.38); }
      var flat = parts.map(function (g) { return g.index ? g.toNonIndexed() : g; });
      cotGeo = U && U.mergeGeometries ? U.mergeGeometries(flat, false) : flat[0];
    }
    var g = new THREE.Group();
    g.add(new THREE.Mesh(cotGeo, m.wood));
    var mat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 1.08), m.mattress); mat.position.y = 0.4; g.add(mat);
    var sh = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.02, 0.62), m.sheet); sh.position.set(0, 0.45, -0.2); g.add(sh);
    g.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  /* ---------------- walking sticks ---------------- */
  function boneW(rig, i, out) { var b = rig.bones && rig.bones[i]; if (!b) return null; return b.getWorldPosition(out); }
  function updateSticks(Pp, px, pz) {
    var all = Pp.all();
    for (var i = 0; i < all.length; i++) {
      var R = all[i], S = sticks[R.id], rig = R.rig;
      var want = !!(rig && rig.gait && rig.gait.stick && R.root && !R.body && !R.played);
      var d2 = (R.x - px) * (R.x - px) + (R.z - pz) * (R.z - pz);
      var show = want && R.root.visible && d2 < 2500 && !R.ride && !R.swim && !R.bathing && !R.undressed;
      if (!show) { if (S) S.visible = false; continue; }
      if (!S) { S = sticks[R.id] = makeStick(); st.scene.add(S); }
      S.visible = true;
      var fx = Math.sin(R.yaw), fz = Math.cos(R.yaw), sy = R.root.scale.y;
      var walking = R.state === "walk" && (R.vx || R.vz);
      var standing = !R.ctl && !R.gest && !R.lie && !R.seatH && (walking || !R.pose);
      var hand = null;
      if (standing) {
        R.root.updateMatrixWorld(true);
        hand = boneW(rig, rig.bones.length > 14 ? 14 : 8, v1);
      }
      if (hand) {
        // the tip a little ahead of the hand, planted with every other step
        var ph = walking ? Math.sin(R.animT * 6.4) : 0;
        v2.set(hand.x + fx * (0.1 + ph * 0.09), R.y + 0.01, hand.z + fz * (0.1 + ph * 0.09));
        v4.copy(hand); v4.y -= 0.03 * sy;
        var L = v4.distanceTo(v2);
        if (L > 0.55 && L < 1.15) { placeStick(S, v2, v4, R.yaw); continue; }
      }
      // sitting, lying, or a hand somewhere odd: the stick leans beside them
      var rx = Math.cos(R.yaw), rz = -Math.sin(R.yaw);
      v2.set(R.x - rx * 0.42 + fx * 0.15, R.y + 0.01, R.z - rz * 0.42 + fz * 0.15);
      v4.set(v2.x - rx * 0.12 + fx * 0.05, R.y + 0.86 * Math.min(1.1, sy / 0.9), v2.z - rz * 0.12 + fz * 0.05);
      if (R.lie) { v2.y = v4.y = -100; }
      placeStick(S, v2, v4, R.yaw);
    }
  }

  /* ---------------- babies and toddlers ---------------- */
  var COT = [5.5, -4.9, 0], BIG_BED = [3.5, -5.7];
  function keyOf(b) { return b.fam + "|" + b.name + "|" + b.born; }
  function famOf(Pp, id) { var f = Pp.families(); for (var i = 0; i < f.length; i++) if (f[i].id === id) return f[i]; return null; }
  function fit(R) {
    return !!(R && !R.gone && !R.played && !isKid(R) && R.root && !R.bodyOf && !R.bathing && !R.undressed && !R.swim &&
      !R.ctl && !R.gest && !R.ride && R.act !== "work" && R.act !== "bath" && !(R.trip && /ferry/i.test(R.trip.stage || "")));
  }
  function chooseCarer(B, fam) {
    var hb = fam.home && fam.home.building, best = null, bs = 1e9;
    fam.members.forEach(function (R) {
      if (!fit(R)) return;
      var sc = (R.inside === hb ? 0 : 10) + (R.kind === "woman" ? 0 : 1) + (R.role === "elder" ? 1.5 : 0) + (R === B.carer ? -0.6 : 0) +
        ((R.act === "sleep" || R.act === "nap") ? 4 : 0);
      if (sc < bs) { bs = sc; best = R; }
    });
    return best;
  }
  function makeBaby(Pp, b, fam, age) {
    var toddler = age >= 1.5, o = { key: keyOf(b), rec: b, toddler: toddler, carer: null, x: 0, z: 0, yaw: 0, animT: 0, wander: null, wT: 0, where: "" };
    var skin = (fam.skin || 0.9) * 0.98;
    if (toddler) {
      var rig = Pp.bodyRig(b.kind, 0, 9000 + (b.born * 13 + b.name.length * 7), skin);
      if (!rig) return null;
      rig.gait = { head: 0.2, legs: -0.1, stride: 0.8, arm: 0.8 };
      var h = 0.74 + Math.min(5, age) * 0.065;               // about 0.84 m at 1½, 1.06 m at 5
      rig.root.scale.setScalar(h / 1.75 * 1.08);
      rig.root.traverse(function (q) { if (q.isMesh || q.isSkinnedMesh) { q.frustumCulled = false; q.castShadow = true; } });
      o.rig = rig; o.obj = rig.root;
      o.rest = Pp.kindRest(b.kind);
      o.ageH = h;
    } else {
      o.obj = makeBundle(b.kind, skin, age);
    }
    o.cot = makeCot();
    st.scene.add(o.obj); st.scene.add(o.cot);
    o.cot.visible = false;
    o.age = age;
    return o;
  }
  function dropBaby(o) {
    if (o.obj && o.obj.parent) o.obj.parent.remove(o.obj);
    if (o.cot && o.cot.parent) o.cot.parent.remove(o.cot);
    if (o.carer && o.carer.rig) o.carer.rig.carry = false;
  }
  function homePt(Pp, fam, lx, lz, out) {
    var w = Pp.homeW(fam, lx, lz); if (!w) return null;
    out.set(w.x, PH.groundY(w.x, w.z), w.z); return out;
  }
  function thinkBabies(Pp) {
    var S = LVS.Society; if (!S || !S.babies) return;
    var list = S.babies(), seen = {};
    list.forEach(function (it) {
      var b = it.rec, k = keyOf(b), fam = famOf(Pp, b.fam); seen[k] = 1;
      var o = babies[k];
      if (!fam) { if (o) { dropBaby(o); delete babies[k]; } return; }
      if (o && (o.toddler !== (it.age >= 1.5) || (o.toddler && Math.abs(o.age - it.age) > 0.5))) { dropBaby(o); o = null; delete babies[k]; }
      if (!o) { o = makeBaby(Pp, b, fam, it.age); if (!o) return; babies[k] = o; o.x = fam.home.x; o.z = fam.home.z; }
      o.age = it.age; o.fam = fam;
      var c = chooseCarer(o, fam);
      if (o.carer && o.carer !== c && o.carer.rig) o.carer.rig.carry = false;
      o.carer = c;
    });
    Object.keys(babies).forEach(function (k) { if (!seen[k]) { dropBaby(babies[k]); delete babies[k]; } });
  }
  function babyFrame(Pp, o, dt, px, pz) {
    var C = o.carer, fam = o.fam, obj = o.obj, t = st.elapsed || 0;
    var cotP = homePt(Pp, fam, COT[0], COT[1], v3);
    var dCot = cotP ? (cotP.x - px) * (cotP.x - px) + (cotP.z - pz) * (cotP.z - pz) : 1e9;
    o.cot.visible = !!cotP && dCot < 1600;
    if (cotP) { o.cot.position.copy(cotP); o.cot.rotation.y = Pp.homeYaw(fam, COT[2]); }
    var asleep = C && (C.act === "sleep" || C.act === "nap") && C.state === "stay";
    var mode = !C || asleep ? "rest" : "with";
    if (!o.toddler && C && mode === "with" && C.state === "stay" && C.pose && !C.seatH) mode = "rest";     // cooking, washing: in the cot
    var cvis = C && C.root && C.root.visible;
    if (o.toddler) return toddlerFrame(Pp, o, C, mode, cvis, dt, px, pz);
    var bottle = obj.userData.bottle;
    bottle.visible = false;
    if (mode === "rest") {
      if (C && C.rig) C.rig.carry = false;
      if (!cotP) { obj.visible = false; return; }
      obj.visible = o.cot.visible;
      obj.position.set(cotP.x, cotP.y + 0.47, cotP.z);
      obj.rotation.set(0, Pp.homeYaw(fam, COT[2]), 0);
      o.where = "asleep in the cot";
      return;
    }
    obj.visible = !!cvis;
    var rig = C.rig, d2 = (C.x - px) * (C.x - px) + (C.z - pz) * (C.z - pz);
    var lap = C.state === "stay" && C.seatH;
    rig.carry = !lap;
    if (!cvis) { o.where = lap ? "on " + C.first + "'s lap" : "in " + C.first + "'s arms"; return; }
    if (d2 < 2500 && rig.bones && rig.bones.length > 14) C.root.updateMatrixWorld(true);
    var fx = Math.sin(C.yaw), fz = Math.cos(C.yaw), sy = C.root.scale.y;
    if (lap && rig.bones) {
      var hipL = boneW(rig, 9, v1), knL = boneW(rig, 10, v2);
      var hipR = rig.bones[11].getWorldPosition(v3), knR = rig.bones[12].getWorldPosition(v4);
      var cx = (hipL.x + hipR.x + knL.x + knR.x) / 4, cz = (hipL.z + hipR.z + knL.z + knR.z) / 4, cy = (hipL.y + hipR.y + knL.y + knR.y) / 4;
      obj.position.set(cx, cy + 0.11 * sy, cz);
      obj.rotation.set(0, 0, 0);
      obj.lookAt(cx + ((knL.x + knR.x) - (hipL.x + hipR.x)), cy + 0.11 * sy, cz + ((knL.z + knR.z) - (hipL.z + hipR.z)));
      obj.rotateX(-0.35);
      if (C.act === "eat") { bottle.visible = true; o.where = "being fed by " + C.first; }
      else o.where = "on " + C.first + "'s lap";
      return;
    }
    // in the arms: across the forearms, the head at the left elbow
    var eL = rig.bones && rig.bones[5] ? rig.bones[5].getWorldPosition(v1) : null, eR = rig.bones && rig.bones[8] ? rig.bones[8].getWorldPosition(v2) : null;
    var cxA, cyA, czA, ax, az;
    var hL = eL && rig.bones[13] ? rig.bones[13].getWorldPosition(v3) : null, hR = eR && rig.bones[14] ? rig.bones[14].getWorldPosition(v4) : null;
    if (eL && eR && hL && hR && Math.abs(eL.y - C.y) < 2.2) {
      // resting on the forearms, between the elbows and the hands
      cxA = (eL.x + eR.x + hL.x + hR.x) / 4; czA = (eL.z + eR.z + hL.z + hR.z) / 4; cyA = (eL.y + eR.y + hL.y + hR.y) / 4 + 0.075 * sy;
      ax = eL.x - eR.x; az = eL.z - eR.z;
    } else {
      cxA = C.x + fx * 0.24; czA = C.z + fz * 0.24; cyA = C.y + 1.08 * sy; ax = Math.cos(C.yaw); az = -Math.sin(C.yaw);
    }
    var walking = C.state === "walk" && (C.vx || C.vz);
    var rock = walking ? 0 : Math.sin(t * 1.7) * 0.025;
    obj.position.set(cxA + ax * rock, cyA + (walking ? Math.abs(Math.sin(C.animT * 6.4)) * 0.01 : 0), czA + az * rock);
    obj.rotation.set(0, 0, 0);
    obj.lookAt(obj.position.x + ax, obj.position.y, obj.position.z + az);
    obj.rotateX(-0.22);
    o.where = walking ? "carried by " + C.first : "in " + C.first + "'s arms" + (rock ? ", rocked to sleep" : "");
  }
  function toddlerFrame(Pp, o, C, mode, cvis, dt, px, pz) {
    var rig = o.rig, root = o.obj, moving = false, spd = 0, t = st.elapsed || 0;
    var d2 = (o.x - px) * (o.x - px) + (o.z - pz) * (o.z - pz);
    if (mode === "rest") {
      var bp = homePt(Pp, o.fam, BIG_BED[0] + (o.rec.name.length % 2 ? 0.45 : -0.45), BIG_BED[1], v1);
      if (!bp) { root.visible = false; return; }
      o.x = bp.x; o.z = bp.z;
      root.visible = d2 < 1600;
      root.rotation.order = "YXZ";
      root.position.set(bp.x, bp.y + 0.64, bp.z);
      root.rotation.set(-Math.PI / 2, Pp.homeYaw(o.fam, 0), 0);
      o.where = "asleep on the big bed";
      if (root.visible) LVS.Animator.update(rig, "idle", t, o.rest, null);
      return;
    }
    // beside the grown-up, or toddling about near them
    var fx = Math.sin(C.yaw), fz = Math.cos(C.yaw), rx = Math.cos(C.yaw), rz = -Math.sin(C.yaw);
    var cWalk = C.state === "walk" && (C.vx || C.vz), tx, tz;
    if (cWalk) { tx = C.x + rx * 0.42 - fx * 0.12; tz = C.z + rz * 0.42 - fz * 0.12; o.wander = null; o.where = "toddling along with " + C.first; }
    else {
      o.wT -= dt;
      if (!o.wander || o.wT <= 0) {
        var a = Math.random() * Math.PI * 2, r = 0.7 + Math.random() * 0.8;
        o.wander = [C.x + Math.cos(a) * r, C.z + Math.sin(a) * r]; o.wT = 3 + Math.random() * 5;
      }
      tx = o.wander[0]; tz = o.wander[1];
      o.where = "playing near " + C.first;
    }
    var dx = tx - o.x, dz = tz - o.z, dl = Math.sqrt(dx * dx + dz * dz);
    if (dl > 4) { o.x = tx; o.z = tz; dl = 0; }                // they were carried over
    else if (dl > 0.12) {
      spd = cWalk ? Math.min(2.2, Math.max(0.5, Math.hypot(C.vx, C.vz) * 1.05 + dl * 0.8)) : 0.55;
      var step = Math.min(dl, spd * dt);
      o.x += dx / dl * step; o.z += dz / dl * step; moving = true;
      if (d2 < 900 && PH.resolveCircle) { var rs = PH.resolveCircle(o.x, o.z, 0.16); o.x = rs.x; o.z = rs.z; }
      var fy = Math.atan2(dx, dz), dy = Math.atan2(Math.sin(fy - o.yaw), Math.cos(fy - o.yaw));
      o.yaw += dy * Math.min(1, dt * 8);
    } else if (!cWalk) {
      var fy2 = Math.atan2(C.x - o.x, C.z - o.z), dy2 = Math.atan2(Math.sin(fy2 - o.yaw), Math.cos(fy2 - o.yaw));
      o.yaw += dy2 * Math.min(1, dt * 3);
    }
    root.visible = !!cvis && d2 < 3600;
    if (!root.visible) return;
    root.rotation.order = "YXZ";
    root.position.set(o.x, PH.groundY(o.x, o.z), o.z);
    root.rotation.set(0, o.yaw, 0);
    o.animT += dt * (moving ? Math.max(0.8, Math.min(2.2, spd / 0.7)) : 1);
    LVS.Animator.update(rig, moving ? "walk" : "idle", o.animT, o.rest, null);
  }

  /* ---------------- every frame (after js/06d-population.js) ---------------- */
  function update(dt, px, pz) {
    var Pp = pop(); if (!Pp) return;
    if (!st || !st.scene) return;
    PH = PH || LVS.Physics;
    if (!v1) { v1 = new THREE.Vector3(); v2 = new THREE.Vector3(); v3 = new THREE.Vector3(); v4 = new THREE.Vector3(); UP = new THREE.Vector3(0, 1, 0); }
    // someone who turned 45 or 60: their look follows
    if ((stageT += dt) > 2) {
      stageT = 0;
      Pp.all().forEach(function (R) { if (R.rig && R._stage !== undefined && R._stage !== stage(R)) restyle(R); });
    }
    try { updateSticks(Pp, px, pz); } catch (e) { if (window.console) console.warn("Ages sticks:", e.message); }
    if ((thinkT += dt) > 0.3) { thinkT = 0; try { thinkBabies(Pp); } catch (e) { if (window.console) console.warn("Ages babies:", e.message); } }
    for (var k in babies) { try { babyFrame(Pp, babies[k], dt, px, pz); } catch (e) { if (window.console) console.warn("Ages baby:", e.message); } }
  }

  // the family's babies and toddlers, for the Cast panel
  function babiesOf(fam) {
    var S = LVS.Society; if (!S || !S.babies) return [];
    return S.babies().filter(function (it) { return it.rec.fam === fam.id; }).map(function (it) {
      var o = babies[keyOf(it.rec)], a = it.age;
      var ageT = a < 1 ? Math.max(1, Math.round(a * 12)) + " months" : (a < 2 ? "1 year " + Math.round((a - 1) * 12) + " months" : Math.floor(a) + " years");
      return { name: it.rec.name, kind: it.rec.kind, age: a, ageText: ageT, toddler: a >= 1.5, doing: o ? o.where : "at home" };
    });
  }
  function init(state) { st = state; PH = LVS.Physics; }

  return { init: init, update: update, stage: stage, label: label, prep: prep, style: style, restyle: restyle, gaitOf: gaitOf, hasStick: hasStick,
    babiesOf: babiesOf, _babies: babies, _sticks: sticks };
})();
