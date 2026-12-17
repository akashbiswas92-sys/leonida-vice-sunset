/* Native animations: a model that arrives with its own skeleton and clips
   (Mixamo-style: Hips, Spine2, LeftArm, LeftHandMiddle1 ...) keeps the game's
   own rig (so clothes, poses, fights and the Rig Studio all still work), and
   that rig is driven by the model's clips. Each frame the clip is sampled on
   the original skeleton, and every game bone takes the same change in world
   orientation as the bone it matches, fingers and thumbs included.

   capture()  runs when the model is loaded (js/05-character.js) and keeps the
              skeleton's rest pose and clips with the source group.
   bind()     runs when a rig is built from that source (js/07-autorigger.js).
   apply()    is called by the Animator for walk, sprint and emote. */
LVS.NativeAnim = (function () {
  // game bone -> original bone (L/R are matched by position, see bind)
  var MAP = {
    0: "Hips", 1: "Spine1", 2: "Head", 3: "LeftShoulder", 4: "LeftArm", 5: "LeftForeArm",
    6: "RightShoulder", 7: "RightArm", 8: "RightForeArm", 9: "LeftUpLeg", 10: "LeftLeg", 11: "RightUpLeg", 12: "RightLeg",
    13: "LeftHand", 14: "RightHand", 15: "LeftHandMiddle1", 16: "LeftHandThumb1", 17: "RightHandMiddle1", 18: "RightHandThumb1",
    19: "LeftFoot", 20: "RightFoot", 21: "LeftToeBase", 22: "RightToeBase",
    23: "LeftHandMiddle2", 24: "LeftHandMiddle3", 25: "LeftHandThumb2", 26: "RightHandMiddle2", 27: "RightHandMiddle3", 28: "RightHandThumb2"
  };
  // which clip plays for which game mode (the first name that matches)
  var MODES = { walk: [/walking_woman/i, /walk/i], sprint: [/run/i, /sprint/i, /jog/i], emote: [/dance/i, /wave/i, /cheer/i],
    idle: [/idle/i, /breath/i], jump: [/jump/i] };   // 'Alert' is a crouched ready stance, not a rest
  // the game moves the player through these; a model's clip can replace each
  var SLOTS = [["idle", "Idle"], ["walk", "Walk"], ["sprint", "Run"], ["jump", "Jump"], ["emote", "Emote"]];

  /* Bone names as Mixamo writes them, whatever the exporter did to them:
     "mixamorig:LeftArm", "mixamorig1:LeftArm", "mixamorigLeftArm" (FBX),
     Meshy's "Spine01" / "Spine02" / "neck" / "head", other letter case. */
  var CANON = {};
  ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "HeadTop_End"].forEach(function (n) { CANON[n.toLowerCase()] = n; });
  ["Left", "Right"].forEach(function (S) {
    ["Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase", "Toe_End", "Eye"].forEach(function (p) { CANON[(S + p).toLowerCase()] = S + p; });
    ["Thumb", "Index", "Middle", "Ring", "Pinky"].forEach(function (fg) {
      for (var k = 1; k <= 4; k++) CANON[(S + "Hand" + fg + k).toLowerCase()] = S + "Hand" + fg + k;
    });
  });
  CANON.spine01 = "Spine1"; CANON.spine02 = "Spine2"; CANON.spine03 = "Spine2"; CANON.headtopend = "HeadTop_End";
  CANON.lefttoebase = "LeftToeBase"; CANON.righttoebase = "RightToeBase"; CANON.lefttoeend = "LeftToe_End"; CANON.righttoeend = "RightToe_End";
  function plain(n) {
    var s = String(n || "").replace(/^.*[|]/, "").replace(/^mixamorig\d*[:_]?/i, "");
    var k = s.replace(/[^A-Za-z0-9_]/g, "").toLowerCase(), c = CANON[k] || CANON[k.replace(/_/g, "")];
    return c || s.replace(/[^A-Za-z0-9]/g, "");
  }

  /* gltfScene: the loaded scene (before baking); norm: {cx, minY, cz, scale}
     of the bake in normalizeModel. Returns null if there is nothing to use. */
  function capture(gltfScene, clips, norm) {
    clips = clips || [];
    var sm = null;
    gltfScene.traverse(function (o) { if (!sm && o.isSkinnedMesh && o.skeleton && o.skeleton.bones.length > 10) sm = o; });
    if (!sm) return null;
    gltfScene.updateMatrixWorld(true);
    var sk = sm.skeleton, list = sk.bones, idx = new Map();
    list.forEach(function (b, i) { idx.set(b, i); });
    var pp = new THREE.Vector3(), qq = new THREE.Quaternion(), ss = new THREE.Vector3();
    var bones = list.map(function (b, i) {
      var par = b.parent, pi = -1;
      while (par && pi < 0) { if (idx.has(par)) pi = idx.get(par); else if (par.isBone) par = par.parent; else break; }
      // the file loads in its bind pose: orientation and place in world space
      b.matrixWorld.decompose(pp, qq, ss);
      var rec = { name: plain(b.name), raw: b.name, parent: pi, restQ: b.quaternion.clone(), bindWQ: qq.clone(),
        bindP: [(pp.x - norm.cx) * norm.scale, (pp.y - norm.minY) * norm.scale, (pp.z - norm.cz) * norm.scale] };
      if (pi < 0 && b.parent) {
        rec.rootM = b.parent.matrixWorld.clone();
        b.parent.getWorldQuaternion(rec.rootQ = new THREE.Quaternion());
      }
      return rec;
    });
    // tracks by bone, kept per clip
    var byRaw = {}; bones.forEach(function (r, i) { byRaw[r.raw] = i; byRaw[THREE.PropertyBinding.sanitizeNodeName(r.raw)] = i; });
    var cl = clips.map(function (c) {
      var q = [], p = null;
      c.tracks.forEach(function (tr) {
        var dot = tr.name.lastIndexOf("."), node = tr.name.slice(0, dot), prop = tr.name.slice(dot + 1);
        var bi = byRaw[node]; if (bi === undefined) return;
        if (prop === "quaternion") q.push([bi, tr.createInterpolant()]);
        else if (prop === "position" && bones[bi].parent < 0) p = [bi, tr.createInterpolant()];
      });
      var rec = { name: c.name, duration: c.duration || 1, q: q, p: p };
      // the shape keys over the clip (face, eyes, breath: the women's bodies, js/06t-women.js), by name
      var seen = {};
      c.tracks.forEach(function (tr) {
        if (!/\.morphTargetInfluences$/.test(tr.name)) return;
        var nd = tr.name.slice(0, tr.name.lastIndexOf(".")), o = gltfScene.getObjectByName(nd) || gltfScene.getObjectByProperty("uuid", nd);
        var d = o && o.morphTargetDictionary;
        if (!d) return;
        var names = []; Object.keys(d).forEach(function (k2) { names[d[k2]] = k2; });
        var n = names.length, vals = tr.values;
        if (!n || vals.length !== tr.times.length * n || names.every(function (nm) { return seen[nm]; })) return;
        // packed (quantised) values back to 0..1
        var sc = vals instanceof Int16Array ? 1 / 32767 : vals instanceof Uint16Array ? 1 / 65535 : vals instanceof Int8Array ? 1 / 127 : vals instanceof Uint8Array ? 1 / 255 : 1;
        var any = false, fv = new Float32Array(vals.length);
        for (var vi = 0; vi < vals.length; vi++) { fv[vi] = vals[vi] * sc; if (Math.abs(fv[vi]) > 0.01) any = true; }
        if (!any) return;
        names.forEach(function (nm) { seen[nm] = 1; });
        (rec.morph || (rec.morph = [])).push({ times: tr.times, values: fv, names: names });
      });
      return rec;
    }).filter(function (c) { return c.q.length > 8; });
    // a skeleton the game can't read (no hips, arms and legs) is left alone
    var nms = {}; bones.forEach(function (r) { nms[r.name] = 1; });
    if (!(nms.Hips && nms.LeftArm && nms.RightArm && nms.LeftUpLeg && nms.RightUpLeg)) return null;
    // the skin weights of each mesh, in the order normalizeModel bakes them
    var meshW = [];
    gltfScene.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      var g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      if (!o.isSkinnedMesh || o.skeleton !== sk || !si || !sw) { meshW.push(null); return; }
      var n = g.attributes.position.count, I = new Uint16Array(n * 4), W = new Float32Array(n * 4);
      for (var v = 0; v < n; v++) {
        I[v * 4] = si.getX(v); I[v * 4 + 1] = si.getY(v); I[v * 4 + 2] = si.getZ(v); I[v * 4 + 3] = si.getW(v);
        W[v * 4] = sw.getX(v); W[v * 4 + 1] = sw.getY(v); W[v * 4 + 2] = sw.getZ(v); W[v * 4 + 3] = sw.getW(v);
      }
      meshW.push({ n: n, i: I, w: W });
    });
    var hb = bones.filter(function (r) { return r.parent < 0; })[0];
    return { bones: bones, clips: cl, norm: norm, restHipsY: hb ? hb.bindP[1] : undefined, meshW: meshW };
  }

  /* per frame: world orientation of every original bone at time t (and the
     hips' position in the baked model's space) */
  var _q, _v, _D, _inv, FLIP;   // made on first use (THREE loads after this file)
  function init() { if (_q) return; _q = new THREE.Quaternion(); _v = new THREE.Vector3(); _D = new THREE.Quaternion(); _inv = new THREE.Quaternion(); FLIP = new THREE.Quaternion(0, 1, 0, 0); }
  function sample(na, clip, t, out) {
    init();
    var B = na.bones, n = B.length, loc = out.loc, wq = out.wq;
    for (var i = 0; i < n; i++) loc[i].copy(B[i].restQ);
    for (var k = 0; k < clip.q.length; k++) {
      var r = clip.q[k][1].evaluate(t);
      loc[clip.q[k][0]].set(r[0], r[1], r[2], r[3]).normalize();
    }
    for (var b = 0; b < n; b++) {   // skeleton lists parents before children
      var par = B[b].parent;
      if (par >= 0) wq[b].copy(wq[par]).multiply(loc[b]);
      else wq[b].copy(B[b].rootQ || _q.identity()).multiply(loc[b]);
    }
    out.hips = null;
    if (clip.p) {
      var rp = clip.p[1].evaluate(t), rb = B[clip.p[0]], nm = na.norm;
      _v.set(rp[0], rp[1], rp[2]); if (rb.rootM) _v.applyMatrix4(rb.rootM);
      out.hips = [(_v.x - nm.cx) * nm.scale, (_v.y - nm.minY) * nm.scale, (_v.z - nm.cz) * nm.scale];
    }
  }

  /* a rig built from a source that carries native clips */
  function bind(rig, na, j, flipped) {
    init();
    var byName = {}; na.bones.forEach(function (r, i) { byName[r.name] = i; });
    // is the original's "Left" on the same side as the rig's L?
    var swap = false, la = byName.LeftArm;
    if (la !== undefined && j && j.shL) swap = (na.bones[la].bindP[0] * (flipped ? -1 : 1) > 0) !== (j.shL[0] > 0);
    var map = [];
    var natSp = rig.natSpine || [];
    rig.bones.forEach(function (b, k) {
      var nm = MAP[k]; if (!nm || k >= (rig.nFixed || 29)) return;
      if (k === 1 && natSp.length && byName.Spine !== undefined) nm = "Spine";   // the full spine chain: see natSpine
      if (swap) nm = nm.replace(/^Left/, "@").replace(/^Right/, "Left").replace(/^@/, "Right");
      var ni = byName[nm];
      if (ni === undefined && nm === "Spine1") ni = byName.Spine2 !== undefined ? byName.Spine2 : byName.Spine;
      if (ni === undefined && /Thumb[23]$/.test(nm)) ni = byName[nm.replace(/\d$/, function (d) { return d - 1; })];
      if (ni !== undefined) map[k] = ni;
    });
    if (map[0] === undefined || map[4] === undefined || map[9] === undefined) return null;
    // parents before children: the spine chain sits between the spine and the head and collarbones
    var order = [];
    for (var oi = 0; oi < rig.bones.length && oi < (rig.nFixed || 29); oi++) {
      order.push(oi);
      if (oi === 1) natSp.forEach(function (s) { var ns = byName[s.name]; if (ns !== undefined) map[s.idx] = ns; order.push(s.idx); });
    }
    (rig.natFingers || []).forEach(function (f) { var ni2 = byName[f.name]; if (ni2 !== undefined) { map[f.idx] = ni2; order.push(f.idx); } });
    var parentIdx = rig.bones.map(function (b) { return rig.bones.indexOf(b.parent); });
    // the rig's bind orientation of each bone, in rig space
    // (parents first: the extra spine joints come after the head and
    // collarbones in the list but are their parents)
    var bindW = rig.bones.map(function () { return new THREE.Quaternion(); }), bdone = [];
    var bvisit = function (k) {
      if (bdone[k]) return; bdone[k] = true;
      var pk = parentIdx[k]; if (pk >= 0) bvisit(pk);
      bindW[k].copy(pk >= 0 ? bindW[pk] : _q.identity()).multiply(rig.restQuats[k]);
    };
    for (var bk = 0; bk < rig.bones.length; bk++) bvisit(bk);
    var modes = modesOf(na);
    var nb = na.bones.length, buf = { loc: [], wq: [] };
    for (var i = 0; i < nb; i++) { buf.loc.push(new THREE.Quaternion()); buf.wq.push(new THREE.Quaternion()); }
    // where the hips sit at rest and how far each clip drifts over one loop
    var drift = {};
    na.clips.forEach(function (c) {
      if (!c.p) return;
      sample(na, c, 0, buf); var a = buf.hips; sample(na, c, c.duration, buf); var e = buf.hips;
      drift[c.name] = a && e ? [a, e] : null;
    });
    // palms that face forward in the model's own rest pose: the game's own
    // poses turn them down (half in the forearm, half at the wrist), so
    // arms hang with palms in and punches land palm down
    if (rig.detail && j && j.elbL) {
      var tw = {};
      ["L", "R"].forEach(function (S) {
        var hp = rig.detail[S] && rig.detail[S].hand && rig.detail[S].hand.palm, e = j["elb" + S], w = j["wrs" + S];
        if (!hp || !e || !w) return;
        var a = new THREE.Vector3(w[0] - e[0], w[1] - e[1], w[2] - e[2]).normalize();
        var p = new THREE.Vector3(hp[0], hp[1], hp[2]), dn = new THREE.Vector3(0, -1, 0);
        p.addScaledVector(a, -p.dot(a)).normalize(); dn.addScaledVector(a, -dn.dot(a)).normalize();
        var ang = Math.atan2(new THREE.Vector3().crossVectors(p, dn).dot(a), p.dot(dn));
        if (Math.abs(ang) > 0.35) tw[S] = { a: [a.x, a.y, a.z], ang: ang };
      });
      rig.palmTwist = tw;
    }
    return { order: order, na: na, map: map, parentIdx: parentIdx, bindW: bindW, modes: modes, buf: buf, drift: drift, flipped: !!flipped,
      hips0: rig.bones[0].position.clone(), tgt: rig.bones.map(function () { return new THREE.Quaternion(); }),
      clipNames: na.clips.map(function (c) { return c.name; }) };
  }

  /* Which of the model's clips plays for idle, walk, run, jump and emote:
     the choice made when the character was loaded (na.clipMap: slot ->
     clip name, "" = the game's own), or a guess from the clips' names. */
  function guess(na) {
    var g = {};
    Object.keys(MODES).forEach(function (m) {
      for (var i = 0; i < MODES[m].length && !g[m]; i++) {
        var c = na.clips.filter(function (c) { return MODES[m][i].test(c.name); })[0];
        if (c) g[m] = c.name;
      }
    });
    return g;
  }
  function modesOf(na) {
    var cm = na.clipMap || guess(na), out = {};
    Object.keys(cm).forEach(function (m) { if (cm[m]) out[m] = na.clips.filter(function (c) { return c.name === cm[m]; })[0]; });
    return out;
  }
  // a new choice of clips for a rig that is already built
  function remap(rig) { if (rig && rig.native) rig.native.modes = modesOf(rig.native.na); }
  // the clips no slot uses: the character's extra actions (🎬 Actions)
  function extras(rig) {
    var nv = rig && rig.native; if (!nv) return [];
    var used = {}; Object.keys(nv.modes).forEach(function (m) { if (nv.modes[m]) used[nv.modes[m].name] = 1; });
    return nv.na.clips.filter(function (c) { return !used[c.name]; }).map(function (c) { return { name: c.name, duration: c.duration }; });
  }

  /* Pose rig from its native clip for this mode. Returns false when there is
     no clip for it (the Animator then poses the rig as usual). */
  // the clip's face keys at time t, for js/06t-women.js to show
  function morphAt(rig, M, t) {
    var T = M.times, n = M.names.length, lo = 0, hi = T.length - 1;
    if (t <= T[0]) hi = 0; else if (t >= T[hi]) lo = hi;
    else while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
    var a = hi > lo ? (t - T[lo]) / (T[hi] - T[lo]) : 0, out = rig._fkeys, V = M.values;
    for (var i = 0; i < n; i++) { var v = V[lo * n + i] + (V[hi * n + i] - V[lo * n + i]) * a; if (v > 0.003 && out["k:" + M.names[i]] === undefined) out["k:" + M.names[i]] = v; }
  }
  function apply(rig, mode, t, clipName) {
    var nv = rig.native; if (!nv) return false;
    var clip = clipName ? nv.na.clips.filter(function (c) { return c.name === clipName; })[0] : nv.modes[mode];
    if (!clip) return false;
    var lifts = nv.lift || (nv.lift = {});
    if (lifts[clip.name] === undefined) { lifts[clip.name] = 0; lifts[clip.name] = groundLift(rig, clip); }
    var T = clip.duration, tt = ((t % T) + T) % T;
    sample(nv.na, clip, tt, nv.buf);
    if (clip.morph) { rig._fkeys = {}; for (var mi = 0; mi < clip.morph.length; mi++) morphAt(rig, clip.morph[mi], tt); rig._fkeysT = performance.now(); }
    var B = nv.na.bones, wq = nv.buf.wq, map = nv.map, tgt = nv.tgt, bones = rig.bones;
    for (var oi = 0; oi < nv.order.length; oi++) {
      var k = nv.order[oi], ni = map[k];
      if (ni === undefined) {   // follows its parent as at bind
        var pk = nv.parentIdx[k];
        _D.copy(pk >= 0 ? tgt[pk] : _q.identity()).multiply(_inv.copy(nv.bindW[pk >= 0 ? pk : k]).invert());
        if (pk < 0) _D.identity();
      } else {
        // change in world orientation of the original bone since bind
        _D.copy(wq[ni]).multiply(_inv.copy(B[ni].bindWQ).invert());
        if (nv.flipped) _D.premultiply(FLIP).multiply(_inv.copy(FLIP).invert());
      }
      tgt[k].copy(_D).multiply(nv.bindW[k]);
      var p = nv.parentIdx[k];
      bones[k].quaternion.copy(p >= 0 ? _inv.copy(tgt[p]).invert() : _inv.identity()).multiply(tgt[k]);
    }
    // the hips: keep the bounce and sway, not the walk forward
    var h = nv.buf.hips, dr = nv.drift[clip.name];
    if (h && dr) {
      var a = dr[0], e = dr[1], f = tt / T, sx = nv.flipped ? -1 : 1;
      var dx = (h[0] - (a[0] + (e[0] - a[0]) * f)), dz = (h[2] - (a[2] + (e[2] - a[2]) * f));
      var restY = nv.na.restHipsY !== undefined ? nv.na.restHipsY : a[1];
      bones[0].position.set(nv.hips0.x + dx * sx * 0.6, nv.hips0.y + (h[1] - restY), nv.hips0.z + dz * sx * 0.6);
    } else bones[0].position.copy(nv.hips0);
    bones[0].position.y += lifts[clip.name];
    return true;
  }

  /* Feet on the ground. A clip made for another body moves the hips by that
     body's own measures, so her soles can end up under the floor (toes cut
     off by the pavement) or floating. Once per clip: play the loop through,
     find how low her soles go, and lift (or lower) the hips so that, at
     their lowest, they touch the ground under her. */
  var _gv = null;
  function soleOf(body) {
    var pos = body.geometry.attributes.position, n = pos.count, lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < n; i++) { var y = pos.getY(i); if (y < lo) lo = y; if (y > hi) hi = y; }
    var cut = lo + (hi - lo) * 0.03, out = [];       // the lowest 3% of her height: soles, heels and toes
    for (i = 0; i < n; i++) if (pos.getY(i) < cut) out.push(i);
    var step = Math.max(1, Math.floor(out.length / 700));
    return out.filter(function (v, k) { return k % step === 0; });
  }
  function groundLift(rig, clip) {
    var body = LVS.Wardrobe && LVS.Wardrobe.bodyOf ? LVS.Wardrobe.bodyOf(rig) : null;
    if (!body || !body.applyBoneTransform || !rig.root || !rig.bones[0] || !rig.bones[0].parent) return 0;
    var nv = rig.native, sole = nv.sole || (nv.sole = soleOf(body));
    if (!sole.length) return 0;
    if (!_gv) _gv = new THREE.Vector3();
    var keepQ = rig.bones.map(function (b) { return b.quaternion.clone(); }), keepP = rig.bones[0].position.clone();
    var T = clip.duration || 1, N = 16, low = Infinity;
    for (var s = 0; s < N; s++) {
      apply(rig, null, T * s / N, clip.name);
      rig.root.updateMatrixWorld(true);
      var groundY = rig.root.matrixWorld.elements[13];     // the rig stands on the ground at its origin
      for (var k = 0; k < sole.length; k++) {
        body.applyBoneTransform(sole[k], _gv.fromBufferAttribute(body.geometry.attributes.position, sole[k])).applyMatrix4(body.matrixWorld);
        if (_gv.y - groundY < low) low = _gv.y - groundY;
      }
    }
    rig.bones.forEach(function (b, i) { b.quaternion.copy(keepQ[i]); });
    rig.bones[0].position.copy(keepP);
    rig.root.updateMatrixWorld(true);
    if (!isFinite(low)) return 0;
    var sc = rig.bones[0].parent.getWorldScale(_gv).y || 1;
    return Math.max(-0.12, Math.min(0.12, -low)) / sc;  // in the hips' own units
  }

  /* ---- the model's own joints and skin weights for the game rig ---- */
  function find(na, nm) { for (var i = 0; i < na.bones.length; i++) if (na.bones[i].name === nm) return i; return -1; }
  function at(na, nm, flipped) {
    var i = find(na, nm); if (i < 0) return null;
    var p = na.bones[i].bindP; return flipped ? [-p[0], p[1], -p[2]] : [p[0], p[1], p[2]];
  }
  // the game's L side is +x: which of the model's sides is that?
  function sides(na, flipped) {
    var la = at(na, "LeftArm", flipped);
    return la && la[0] < 0 ? { L: "Right", R: "Left" } : { L: "Left", R: "Right" };
  }
  function joints(na, flipped) {
    var sd = sides(na, flipped), j = {}, nat = {};
    var need = { hips: "Hips", neck: "Neck" };
    ["L", "R"].forEach(function (S) {
      need["sh" + S] = sd[S] + "Arm"; need["elb" + S] = sd[S] + "ForeArm"; need["wrs" + S] = sd[S] + "Hand";
      need["kn" + S] = sd[S] + "Leg"; need["ank" + S] = sd[S] + "Foot";
      nat["clav" + S] = at(na, sd[S] + "Shoulder", flipped); nat["th" + S] = at(na, sd[S] + "UpLeg", flipped);
    });
    for (var k in need) {
      j[k] = at(na, need[k], flipped) || (k === "neck" ? at(na, "Head", flipped) : null);
      if (!j[k]) return null;
    }
    nat.spine = at(na, "Spine", flipped);
    Object.keys(nat).forEach(function (k) { if (!nat[k]) delete nat[k]; });
    j.native = nat;
    return j;
  }
  // knuckles, finger joints, thumb and the ball of the foot from the skeleton
  function detailFrom(na, j, dj, flipped) {
    var sd = sides(na, flipped);
    ["L", "R"].forEach(function (S) {
      var n = sd[S], h = dj[S].hand, f = dj[S].foot;
      var w = at(na, n + "Hand", flipped), m1 = at(na, n + "HandMiddle1", flipped), m2 = at(na, n + "HandMiddle2", flipped), m3 = at(na, n + "HandMiddle3", flipped);
      var t1 = at(na, n + "HandThumb1", flipped), t2 = at(na, n + "HandThumb2", flipped), t3 = at(na, n + "HandThumb3", flipped);
      if (w) h.w = w;
      if (m1) h.knuck = m1; if (m2) h.k2 = m2; if (m3) h.k3 = m3;
      var m4 = at(na, n + "HandMiddle4", flipped);
      if (m4) h.tip = m4; else if (m2 && m3) h.tip = [m3[0] + (m3[0] - m2[0]) * 0.9, m3[1] + (m3[1] - m2[1]) * 0.9, m3[2] + (m3[2] - m2[2]) * 0.9];
      if (t1) h.thumb = t1; if (t2) h.th2 = t2;
      var t4 = at(na, n + "HandThumb4", flipped);
      if (t4) h.thTip = t4; else if (t3) h.thTip = t3;
      // curl axes from the skeleton: the palm faces away from the back of the
      // hand, found from the knuckle line (index to little finger)
      var i1 = at(na, n + "HandIndex1", flipped), p1 = at(na, n + "HandPinky1", flipped);
      if (w && m1 && i1 && p1) {
        var V3 = THREE.Vector3, d = new V3(m1[0] - w[0], m1[1] - w[1], m1[2] - w[2]).normalize();
        var sd2 = new V3(i1[0] - p1[0], i1[1] - p1[1], i1[2] - p1[2]).normalize();
        var nrm = new V3().crossVectors(d, sd2).normalize();
        if (n === "Right") nrm.negate();               // mirrored hand
        var ax = new V3().crossVectors(d, nrm).normalize();
        h.curl = [ax.x, ax.y, ax.z]; h.a = [d.x, d.y, d.z]; h.palm = [nrm.x, nrm.y, nrm.z];
        if (t1 && t2) {
          var td = new V3(t2[0] - t1[0], t2[1] - t1[1], t2[2] - t1[2]).normalize();
          var tax = new V3().crossVectors(td, nrm).normalize();
          h.thumbCurl = [tax.x, tax.y, tax.z];
          // opposition: in a fist the thumb lies across the fingers, its tip
          // just in front of the middle knuckle; the turn that takes it there
          var tt = h.thTip || t2, tdir = new V3(tt[0] - t1[0], tt[1] - t1[1], tt[2] - t1[2]).normalize();
          var goal = new V3(m1[0] + nrm.x * 0.03 - d.x * 0.012 - t1[0], m1[1] + nrm.y * 0.03 - d.y * 0.012 - t1[1], m1[2] + nrm.z * 0.03 - d.z * 0.012 - t1[2]).normalize();
          var oax = new V3().crossVectors(tdir, goal), olen = oax.length();
          if (olen > 1e-4) { oax.multiplyScalar(1 / olen); h.thumbOpp = [oax.x, oax.y, oax.z, Math.acos(Math.max(-1, Math.min(1, tdir.dot(goal))))]; }
        }
      }
      var toe = at(na, n + "ToeBase", flipped);
      if (toe) { f.ball = toe; f.ballZ = toe[2]; }
    });
  }
  // the model's bone -> the game bone that takes its weight
  var WMAP_SIDE = [
    [/^(Spine|Spine1|Spine2)$/, 1], [/^(Neck|Head|HeadTopEnd|HeadTop_End|LeftEye|RightEye)$/, 2], [/^Hips$/, 0],
    [/^@Shoulder$/, 3, 6], [/^@Arm$/, 4, 7], [/^@ForeArm$/, 5, 8], [/^@Hand$/, 13, 14],
    [/^@Hand(Index|Middle|Ring|Pinky)1$/, 15, 17], [/^@Hand(Index|Middle|Ring|Pinky)2$/, 23, 26], [/^@Hand(Index|Middle|Ring|Pinky)[34]$/, 24, 27],
    [/^@HandThumb1$/, 16, 18], [/^@HandThumb[234]$/, 25, 28],
    [/^@UpLeg$/, 9, 11], [/^@Leg$/, 10, 12], [/^@Foot$/, 19, 20], [/^@(ToeBase|Toe_End|ToeEnd)$/, 21, 22]
  ];
  function boneMap(na, extra) {
    var sd = sides(na, false), out = [];
    na.bones.forEach(function (r, i) {
      var nm = r.name, g = -1;
      for (var k = 0; k < WMAP_SIDE.length && g < 0; k++) {
        var e = WMAP_SIDE[k];
        if (e.length === 2) { if (e[0].test(nm)) g = e[1]; continue; }
        if (nm.indexOf(sd.L) === 0 && e[0].test("@" + nm.slice(sd.L.length))) g = e[1];
        else if (nm.indexOf(sd.R) === 0 && e[0].test("@" + nm.slice(sd.R.length))) g = e[2];
      }
      if (extra && extra[nm] !== undefined) g = extra[nm];
      out[i] = g;
    });
    // anything else follows its nearest mapped parent
    out.forEach(function (g, i) { var p = na.bones[i].parent; while (out[i] < 0 && p >= 0) { if (out[p] >= 0) out[i] = out[p]; p = na.bones[p].parent; } if (out[i] < 0) out[i] = 0; });
    return out;
  }
  function weightsFor(na, meshNo, nV, extra) {
    var mw = na.meshW && na.meshW[meshNo];
    if (!mw || mw.n !== nV) return null;
    var map = boneMap(na, extra), I = new Float32Array(nV * 4), W = new Float32Array(nV * 4), acc = {};
    for (var v = 0; v < nV; v++) {
      acc = {};
      for (var q = 0; q < 4; q++) {
        var w = mw.w[v * 4 + q]; if (w <= 0) continue;
        var g = map[mw.i[v * 4 + q]]; acc[g] = (acc[g] || 0) + w;
      }
      var ks = Object.keys(acc).sort(function (a, b) { return acc[b] - acc[a]; }).slice(0, 4), tot = 0;
      ks.forEach(function (k) { tot += acc[k]; });
      if (!ks.length) { ks = ["0"]; acc[0] = 1; tot = 1; }
      for (var s2 = 0; s2 < 4; s2++) { I[v * 4 + s2] = s2 < ks.length ? +ks[s2] : 0; W[v * 4 + s2] = s2 < ks.length ? acc[ks[s2]] / tot : 0; }
    }
    return { i: I, w: W };
  }

  return { SLOTS: SLOTS, guess: guess, remap: remap, extras: extras, plain: plain, sideNames: sides, pointOf: at, capture: capture, bind: bind, apply: apply, MAP: MAP, joints: joints, detailFrom: detailFrom, weightsFor: weightsFor };
})();
