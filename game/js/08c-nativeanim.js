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
    0: "Hips", 1: "Spine2", 2: "Head", 3: "LeftShoulder", 4: "LeftArm", 5: "LeftForeArm",
    6: "RightShoulder", 7: "RightArm", 8: "RightForeArm", 9: "LeftUpLeg", 10: "LeftLeg", 11: "RightUpLeg", 12: "RightLeg",
    13: "LeftHand", 14: "RightHand", 15: "LeftHandMiddle1", 16: "LeftHandThumb2", 17: "RightHandMiddle1", 18: "RightHandThumb2",
    19: "LeftFoot", 20: "RightFoot", 21: "LeftToeBase", 22: "RightToeBase",
    23: "LeftHandMiddle2", 24: "LeftHandMiddle3", 25: "LeftHandThumb3", 26: "RightHandMiddle2", 27: "RightHandMiddle3", 28: "RightHandThumb3"
  };
  // which clip plays for which game mode (the first name that matches)
  var MODES = { walk: [/walking_woman/i, /walk/i], sprint: [/run/i, /sprint/i, /jog/i], emote: [/dance/i, /wave/i, /cheer/i],
    idle: [/idle/i, /breath/i, /alert/i, /stand/i] };

  function plain(n) { return String(n || "").replace(/^mixamorig\d*[:_]?/i, "").replace(/[^A-Za-z0-9]/g, ""); }

  /* gltfScene: the loaded scene (before baking); norm: {cx, minY, cz, scale}
     of the bake in normalizeModel. Returns null if there is nothing to use. */
  function capture(gltfScene, clips, norm) {
    if (!clips || !clips.length) return null;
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
      return { name: c.name, duration: c.duration || 1, q: q, p: p };
    }).filter(function (c) { return c.q.length > 8; });
    if (!cl.length) return null;
    var hb = bones.filter(function (r) { return r.parent < 0; })[0];
    return { bones: bones, clips: cl, norm: norm, restHipsY: hb ? hb.bindP[1] : undefined };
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
    rig.bones.forEach(function (b, k) {
      var nm = MAP[k]; if (!nm || k >= (rig.nFixed || 29)) return;
      if (swap) nm = nm.replace(/^Left/, "@").replace(/^Right/, "Left").replace(/^@/, "Right");
      var ni = byName[nm];
      if (ni === undefined && nm === "Spine2") ni = byName.Spine1 !== undefined ? byName.Spine1 : byName.Spine;
      if (ni === undefined && /Thumb[23]$/.test(nm)) ni = byName[nm.replace(/\d$/, function (d) { return d - 1; })];
      if (ni !== undefined) map[k] = ni;
    });
    if (map[0] === undefined || map[4] === undefined || map[9] === undefined) return null;
    var parentIdx = rig.bones.map(function (b) { return rig.bones.indexOf(b.parent); });
    // the rig's bind orientation of each bone, in rig space
    var bindW = rig.bones.map(function () { return new THREE.Quaternion(); });
    rig.bones.forEach(function (b, k) {
      var pq = parentIdx[k] >= 0 ? bindW[parentIdx[k]] : _q.identity();
      bindW[k].copy(pq).multiply(rig.restQuats[k]);
    });
    var modes = {};
    Object.keys(MODES).forEach(function (m) {
      for (var i = 0; i < MODES[m].length && !modes[m]; i++)
        modes[m] = na.clips.filter(function (c) { return MODES[m][i].test(c.name); })[0];
    });
    var nb = na.bones.length, buf = { loc: [], wq: [] };
    for (var i = 0; i < nb; i++) { buf.loc.push(new THREE.Quaternion()); buf.wq.push(new THREE.Quaternion()); }
    // where the hips sit at rest and how far each clip drifts over one loop
    var drift = {};
    na.clips.forEach(function (c) {
      if (!c.p) return;
      sample(na, c, 0, buf); var a = buf.hips; sample(na, c, c.duration, buf); var e = buf.hips;
      drift[c.name] = a && e ? [a, e] : null;
    });
    return { na: na, map: map, parentIdx: parentIdx, bindW: bindW, modes: modes, buf: buf, drift: drift, flipped: !!flipped,
      hips0: rig.bones[0].position.clone(), tgt: rig.bones.map(function () { return new THREE.Quaternion(); }),
      clipNames: na.clips.map(function (c) { return c.name; }) };
  }

  /* Pose rig from its native clip for this mode. Returns false when there is
     no clip for it (the Animator then poses the rig as usual). */
  function apply(rig, mode, t, clipName) {
    var nv = rig.native; if (!nv) return false;
    var clip = clipName ? nv.na.clips.filter(function (c) { return c.name === clipName; })[0] : nv.modes[mode];
    if (!clip) return false;
    var T = clip.duration, tt = ((t % T) + T) % T;
    sample(nv.na, clip, tt, nv.buf);
    var B = nv.na.bones, wq = nv.buf.wq, map = nv.map, tgt = nv.tgt, bones = rig.bones;
    for (var k = 0; k < bones.length && k < (rig.nFixed || 29); k++) {
      var ni = map[k];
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
    }
    return true;
  }

  return { capture: capture, bind: bind, apply: apply, MAP: MAP };
})();
