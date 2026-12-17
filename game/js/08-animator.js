LVS.Animator = (function () {
  var _s = null;
  function sc() {
    if (!_s) {
      _s = { e: new THREE.Euler(0, 0, 0, "YXZ"), q: new THREE.Quaternion(), qr: new THREE.Quaternion() };
    }
    return _s;
  }

  function applyRestAndDelta(rig, idx, rx, ry, rz, restPose) {
    var b = rig.bones && rig.bones[idx];
    if (!b || !rig.restQuats || !rig.restQuats[idx]) return;
    var s = sc();
    b.quaternion.copy(rig.restQuats[idx]);
    var rp = restPose && restPose[idx];
    if (rp && rp.m === 2) {
      // anatomical: rx bends the bone towards the front, rz swings it out to
      // the side (or up, for a limb that already points sideways), ry twists
      // it about itself; measured from the bone's own direction
      var F = boneFrame(rig, idx);
      if (F) {
        s.e.set((rp.rx || 0) * Math.PI / 180, (rp.ry || 0) * Math.PI / 180, (rp.rz || 0) * F.zs * Math.PI / 180, "XZY");
        s.q.copy(F.q); s.q = s.q.invert ? s.q.invert() : s.q.inverse();
        s.qr.setFromEuler(s.e).premultiply(F.q).multiply(s.q);
        b.quaternion.multiply(s.qr);
      }
    } else if (rp) {
      s.e.set((rp.rx || 0) * Math.PI / 180, (rp.ry || 0) * Math.PI / 180, (rp.rz || 0) * Math.PI / 180, "YXZ");
      s.qr.setFromEuler(s.e);
      b.quaternion.multiply(s.qr);
    }
    if (rx || ry || rz) {
      s.e.set(rx || 0, ry || 0, rz || 0, "YXZ");
      s.q.setFromEuler(s.e);
      b.quaternion.multiply(s.q);
    }
  }

  /* Each bone's own axes for the rest-pose sliders, in its bind frame:
     X = bend axis (turning about it moves the bone towards the front),
     Y = the bone's length (twist), Z = side axis (moves it outwards, or up
     for a limb pointing sideways). Cached on the rig. */
  var MAIN_CHILD = { 0: 1, 1: 2, 13: 15, 14: 17 };
  function boneFrame(rig, idx) {
    var c = rig._rpFrames || (rig._rpFrames = {});
    if (c[idx] !== undefined) return c[idx];
    var bones = rig.bones, V = THREE.Vector3, Q = THREE.Quaternion;
    // bind orientation and place of every bone, in rig space
    // (parents first: a bone can come after its children in the list, as
    // the extra spine joints of a Mixamo rig do)
    if (!rig._bindW || rig._bindW.length !== bones.length) {
      var bw = [], bp = [];
      var visit = function (k) {
        if (bw[k]) return;
        var b = bones[k], pi = bones.indexOf(b.parent);
        if (pi >= 0) visit(pi);
        bw[k] = new Q().copy(pi >= 0 ? bw[pi] : new Q()).multiply(rig.restQuats[k]);
        bp[k] = pi >= 0 ? b.position.clone().applyQuaternion(bw[pi]).add(bp[pi]) : b.position.clone();
      };
      for (var bk = 0; bk < bones.length; bk++) visit(bk);
      rig._bindW = bw; rig._bindP = bp; rig._rpFrames = c = {};
    }
    var dirOf = function (k, depth) {
      // an extra bone points from its root to its tip
      var ex = rig.extraBones && k >= (rig.nFixed || 23) ? rig.extraBones[k - (rig.nFixed || 23)] : null;
      if (ex && ex.root && ex.tip) {
        var de = new V(ex.tip[0] - ex.root[0], ex.tip[1] - ex.root[1], ex.tip[2] - ex.root[2]);
        if (de.lengthSq() > 1e-8) return de.normalize();
      }
      var b = bones[k], ch = MAIN_CHILD[k] !== undefined ? bones[MAIN_CHILD[k]] : null;
      if (!ch) for (var i = 0; i < b.children.length; i++) if (bones.indexOf(b.children[i]) >= 0) { ch = b.children[i]; break; }
      if (ch) { var d = rig._bindP[bones.indexOf(ch)].clone().sub(rig._bindP[k]); if (d.lengthSq() > 1e-8) return d.normalize(); }
      var pk = bones.indexOf(b.parent);
      return pk >= 0 && depth < 4 ? dirOf(pk, depth + 1) : new V(0, 1, 0);
    };
    var d = dirOf(idx, 0), fwd = new V(0, 0, 1), up = new V(0, 1, 0);
    // bend: towards the front (or up, for a bone that already points forward)
    var tgt = Math.abs(d.dot(fwd)) > 0.9 ? up : fwd;
    var X = new V().crossVectors(d, tgt).normalize();   // +turn about X moves d towards tgt
    var Z = new V().crossVectors(X, d).normalize();     // right-handed frame (X, d, Z)
    // side: outwards from the body's middle (or up, for a limb pointing out)
    var px = rig._bindP[idx].x, out = new V(Math.abs(px) > 0.02 ? Math.sign(px) : 1, 0, 0);
    if (Math.abs(d.dot(out)) > 0.85) out = up;
    var zs = new V().crossVectors(Z, d).dot(out) >= 0 ? 1 : -1;
    var qf = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, d, Z));
    var inv = rig._bindW[idx].clone(); inv = inv.invert ? inv.invert() : inv.inverse();
    qf.premultiply(inv);                                // into the bone's own bind frame
    return (c[idx] = { q: qf, zs: zs });
  }

  function applyRestPose(rig, restPose) {
    if (!rig || rig.isProcedural || !rig.bones) return;
    if (rig.bones[0]) rig.bones[0].position.y = rig.hipsRestY || rig.bones[0].position.y;
    for (var i = 0; i < rig.bones.length; i++) applyRestAndDelta(rig, i, 0, 0, 0, restPose);
    if (rig.skeleton) rig.skeleton.update();
  }

  /* Leg clearance. Captured catwalks put each foot on (or past) the centre
     line; copied straight onto a body with real thighs and calves, the
     swinging shin passes through the standing one. Measure the knee,
     mid-shin and ankle gaps where the legs pass each other, and turn the
     thighs outwards just enough, mostly the swinging leg. */
  function legPoints(rig, out) {
    var s = sc(), b = rig.bones;
    b[0].updateMatrixWorld(true);
    if (!s.lp) s.lp = { v: [0, 1, 2, 3, 4, 5, 6, 7].map(function () { return new THREE.Vector3(); }) };
    var V = s.lp.v;
    var kL = V[0].setFromMatrixPosition(b[10].matrixWorld), kR = V[1].setFromMatrixPosition(b[12].matrixWorld);
    var aL = V[2].set(rig.ankOffL[0], rig.ankOffL[1], rig.ankOffL[2]).applyMatrix4(b[10].matrixWorld);
    var aR = V[3].set(rig.ankOffR[0], rig.ankOffR[1], rig.ankOffR[2]).applyMatrix4(b[12].matrixWorld);
    // pelvis frame: lateral = right hip socket -> left hip socket, forward = lateral x up
    var lat = V[4].setFromMatrixPosition(b[9].matrixWorld).sub(V[5].setFromMatrixPosition(b[11].matrixWorld));
    var sc0 = lat.length() || 1; lat.multiplyScalar(1 / sc0);
    var fwd = V[6].set(0, 1, 0).cross(lat).normalize(), up = V[7].copy(lat).cross(fwd).normalize();
    // the knee/ankle centres are ~a limb's thickness apart when the legs just touch
    if (!rig._legGap) {
      var R = rig.legRadii || { knee: [0.05, 0.05], shin: [0.05, 0.05], ankle: [0.035, 0.035] };
      var kg = Math.abs(rig.kneeRestGap || 0.2), ag = Math.abs(rig.ankleRestGap || 0.2);
      // touching surfaces plus a hair of air, but never wider than the model's own stance
      rig._legGap = {
        knee: Math.min(R.knee[0] + R.knee[1] + 0.008, kg * 0.97),
        shin: Math.min(R.shin[0] + R.shin[1] + 0.008, (kg * 0.67 + ag * 0.33) * 0.97),
        ankle: Math.min(R.ankle[0] + R.ankle[1] + 0.008, ag * 0.97)
      };
    }
    var wsc = V[5].setFromMatrixScale(b[0].matrixWorld).x || 1;
    var G = rig._legGap, worst = -1;
    function deficit(p, q, min) {
      min *= wsc;
      var sep = min + 0.02;
      var dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z;
      var gx = dx * lat.x + dy * lat.y + dz * lat.z;
      var gz = Math.abs(dx * fwd.x + dy * fwd.y + dz * fwd.z), gy = Math.abs(dx * up.x + dy * up.y + dz * up.z);
      var near = Math.max(0, Math.min(1, (sep + 0.06 - Math.max(gz, gy * 0.7)) / 0.06));
      return (min - gx) * near;
    }
    var mLx = kL.x + (aL.x - kL.x) / 3, mLy = kL.y + (aL.y - kL.y) / 3, mLz = kL.z + (aL.z - kL.z) / 3;
    var mRx = kR.x + (aR.x - kR.x) / 3, mRy = kR.y + (aR.y - kR.y) / 3, mRz = kR.z + (aR.z - kR.z) / 3;
    worst = Math.max(deficit(kL, kR, G.knee), deficit(aL, aR, G.ankle),
      deficit({ x: mLx, y: mLy, z: mLz }, { x: mRx, y: mRy, z: mRz }, G.shin));
    out.d = worst;
    return out;
  }
  function legClearance(rig, f, restPose) {
    var o = {};
    if (legPoints(rig, o).d <= 0.002) return;
    // which way spreads the legs (depends on the bind frame): probe once
    if (!rig._spread) {
      var d0 = o.d;
      applyRestAndDelta(rig, 9, f.thLX || 0, 0, (f.thLZ || 0) + 0.05, restPose);
      applyRestAndDelta(rig, 11, f.thRX || 0, 0, (f.thRZ || 0) - 0.05, restPose);
      rig._spread = legPoints(rig, {}).d < d0 ? 1 : -1;
    }
    var sL = f.shLX || 0, sR = f.shRX || 0;
    var wL = 0.5 + 0.35 * Math.tanh((sL - sR) * 3);   // the more bent knee is the swinging leg
    var c = 0;
    for (var it = 0; it < 3 && o.d > 0.002; it++) {
      var hip = 0.75;   // ~leg length: radians per metre of gap, roughly
      c = Math.min(0.4, c + o.d / hip);
      applyRestAndDelta(rig, 9, f.thLX || 0, 0, (f.thLZ || 0) + rig._spread * c * wL * 2, restPose);
      applyRestAndDelta(rig, 11, f.thRX || 0, 0, (f.thRZ || 0) - rig._spread * c * (1 - wL) * 2, restPose);
      legPoints(rig, o);
    }
  }

  function sampleClip(clip, t) {
    if (!clip || !clip.frames || !clip.frames.length) return null;
    var dur = Math.max(0.05, clip.duration || 1);
    var lt = clip.loop !== false ? ((t % dur) + dur) % dur : Math.min(dur, Math.max(0, t));
    var fPos = (lt / dur) * (clip.frames.length - 1);
    var i0 = Math.floor(fPos), i1 = Math.min(clip.frames.length - 1, i0 + 1);
    var a = fPos - i0;
    var f0 = clip.frames[i0], f1 = clip.frames[i1], out = {};
    for (var k in f0) out[k] = f0[k] + ((f1[k] || 0) - f0[k]) * a;
    return out;
  }

  var EXTRA0 = 29;   // rigs carry their own (rig.nFixed); older rigs used 23
  /* Hands, fingers and feet (bones 13-22). Bones are built unrotated, so
     their local axes are the rig's: curling about z folds the fingers
     towards the palm whether the arm hangs or is held out (L -, R +).
     Feet: undo most of the leg's pitch so soles stay near flat, and let the
     toes bend back at push-off. A clip frame may name any of these
     (handLX, fingL, thumbL, footLX, toesLX ...) to take over. */
  /* Like applyRestAndDelta, but the delta is a turn of ang about axis ax
     (given in the bone's unrotated frame, i.e. rig space at bind). */
  var _ax = null, _qa = null;
  function applyRestAxis(rig, idx, ax, ang, restPose, pre) {
    applyRestAndDelta(rig, idx, 0, 0, 0, restPose);
    if (pre) twist(rig, idx, pre, 0.5);   // palm turn first, so the curl follows the turned hand
    var b = rig.bones[idx]; if (!b || !ang || !ax) return;
    if (!_ax) { _ax = new THREE.Vector3(); _qa = new THREE.Quaternion(); }
    _qa.setFromAxisAngle(_ax.set(ax[0], ax[1], ax[2]), ang);
    b.quaternion.multiply(_qa);
  }
  /* Hands, fingers and feet (bones 13-22). The rig measures each hand's
     palm side when it is built (rig.detail), so fingers fold into the palm
     whichever way the model holds its hands. Feet undo most of the leg's
     pitch so soles stay near flat; toes bend back at push-off. A clip frame
     may set any of: handL, handR (wrist flex), fingL, fingR, thumbL, thumbR,
     footLX, footRX, toesLX, toesRX (radians). */
  // turn bone idx by a share of a palm twist {a: axis in rig space, ang}
  function twist(rig, idx, tw, share) {
    var b = rig.bones[idx]; if (!b || !tw) return;
    if (!_ax) { _ax = new THREE.Vector3(); _qa = new THREE.Quaternion(); }
    _qa.setFromAxisAngle(_ax.set(tw.a[0], tw.a[1], tw.a[2]), tw.ang * share);
    b.quaternion.multiply(_qa);
  }
  function poseHandsFeet(rig, f, t, mode, restPose) {
    var dL = rig.detail && rig.detail.L.hand, dR = rig.detail && rig.detail.R.hand;
    var fist = mode === "sprint" ? 1.2 : (mode === "emote" ? 0.1 : (mode === "walk" ? 0.4 : 0.3));
    var breathe = Math.sin(t * 1.3) * 0.03;
    var pick = function (k, d) { return f[k] !== undefined ? f[k] : d; };
    var fingL = pick("fingL", fist + breathe), fingR = pick("fingR", fist - breathe);
    // skeleton-placed knuckles sit further back in the palm: close them a bit more
    var kg = rig.nativeWeights ? 1.2 : 1, kg2 = rig.nativeWeights ? 1.5 : 1.25, kg3 = rig.nativeWeights ? 1.05 : 0.85;
    // mitten hands (scans with fused fingers): a rounder, gentler fold
    if (!rig.nativeWeights && dL && dL.soft) { kg = 1.05; kg2 = 1.05; kg3 = 0.6; }
    applyRestAxis(rig, 13, dL && dL.curl, pick("handL", 0.12), restPose, rig.palmTwist && rig.palmTwist.L);
    applyRestAxis(rig, 14, dR && dR.curl, pick("handR", 0.12), restPose, rig.palmTwist && rig.palmTwist.R);
    applyRestAxis(rig, 15, dL && dL.curl, fingL * kg, restPose);
    applyRestAxis(rig, 16, dL && dL.thumbCurl, pick("thumbL", fist * 0.5), restPose);
    applyRestAxis(rig, 17, dR && dR.curl, fingR * kg, restPose);
    applyRestAxis(rig, 18, dR && dR.thumbCurl, pick("thumbR", fist * 0.5), restPose);
    // thumbs that know where a fist puts them (models with their own
    // skeleton) turn across the fingers instead
    if (dL && dL.thumbOpp) { var oL = dL.thumbOpp; applyRestAxis(rig, 16, oL, oL[3] * Math.min(1.1, pick("thumbL", fist * 0.5) / 0.8), restPose); }
    if (dR && dR.thumbOpp) { var oR = dR.thumbOpp; applyRestAxis(rig, 18, oR, oR[3] * Math.min(1.1, pick("thumbR", fist * 0.5) / 0.8), restPose); }
    var pL = (f.thLX || 0) + (f.shLX || 0), pR = (f.thRX || 0) + (f.shRX || 0);
    applyRestAndDelta(rig, 19, pick("footLX", -pL * 0.75), 0, 0, restPose);
    applyRestAndDelta(rig, 20, pick("footRX", -pR * 0.75), 0, 0, restPose);
    applyRestAndDelta(rig, 21, pick("toesLX", -Math.max(0, f.thLX || 0) * 0.6), 0, 0, restPose);
    applyRestAndDelta(rig, 22, pick("toesRX", -Math.max(0, f.thRX || 0) * 0.6), 0, 0, restPose);
    // middle and end finger joints follow the knuckles, so a curl closes a fist
    if (rig.bones.length > 28 && (rig.nFixed || 0) >= 29) {
      var thL = pick("thumbL", fist * 0.5), thR = pick("thumbR", fist * 0.5);
      applyRestAxis(rig, 23, dL && dL.curl, fingL * kg2, restPose);
      applyRestAxis(rig, 24, dL && dL.curl, fingL * kg3, restPose);
      applyRestAxis(rig, 25, dL && dL.thumbCurl, thL * 0.9, restPose);
      applyRestAxis(rig, 26, dR && dR.curl, fingR * kg2, restPose);
      applyRestAxis(rig, 27, dR && dR.curl, fingR * kg3, restPose);
      applyRestAxis(rig, 28, dR && dR.thumbCurl, thR * 0.9, restPose);
    }
    // the spine chain of a model with its own skeleton: the game bends the
    // spine as one; the chest follows at rest (a native clip turns it itself)
    if (rig.natSpine) rig.natSpine.forEach(function (sp) { applyRestAndDelta(rig, sp.idx, 0, 0, 0, restPose); });
    // the other fingers' own joints (models with their own skeleton)
    if (rig.natFingers) rig.natFingers.forEach(function (fj) {
      var L = fj.S === "L", d = L ? dL : dR, amt = L ? fingL : fingR;
      applyRestAxis(rig, fj.idx, d && d.curl, amt * (fj.seg === 1 ? kg : fj.seg === 2 ? kg2 : kg3), restPose);
    });
  }

  /* Feet on the ground after the A-stance fix below. Bringing a wide stance's
     feet under the hips makes each leg reach lower (it was slanted, now it's
     upright), so without this the soles and toes sink into the pavement or
     the studio floor. Once per rig: stand it in the plain pose, find how far
     the lowest points of the soles went below the ground, and raise the hips
     by that much. */
  var _sv = null;
  function stanceLift(rig, restPose) {
    if (!(rig.legSpreadL > 0.16 || rig.legSpreadR > 0.16)) return 0;   // the stance isn't touched
    var body = LVS.Wardrobe && LVS.Wardrobe.bodyOf ? LVS.Wardrobe.bodyOf(rig) : null;
    if (!body || !body.applyBoneTransform || !rig.root || !rig.bones[0].parent) return 0;
    var pos = body.geometry.attributes.position, n = pos.count, lo = Infinity, hi = -Infinity, i, y;
    for (i = 0; i < n; i++) { y = pos.getY(i); if (y < lo) lo = y; if (y > hi) hi = y; }
    var cut = lo + (hi - lo) * 0.03, sole = [];          // the lowest 3% of the body: soles, heels, toes
    for (i = 0; i < n; i++) if (pos.getY(i) < cut) sole.push(i);
    if (!sole.length) return 0;
    var step = Math.max(1, Math.floor(sole.length / 700));
    var keepQ = rig.bones.map(function (b) { return b.quaternion.clone(); }), keepP = rig.bones[0].position.clone();
    applyClipFrame(rig, {}, 0, "idle", restPose);         // the plain standing pose (its lift is 0 meanwhile)
    rig.root.updateMatrixWorld(true);
    if (!_sv) _sv = new THREE.Vector3();
    var groundY = rig.root.matrixWorld.elements[13], low = Infinity;
    for (i = 0; i < sole.length; i += step) {
      body.applyBoneTransform(sole[i], _sv.fromBufferAttribute(body.geometry.attributes.position, sole[i])).applyMatrix4(body.matrixWorld);
      if (_sv.y - groundY < low) low = _sv.y - groundY;
    }
    rig.bones.forEach(function (b, k) { b.quaternion.copy(keepQ[k]); });
    rig.bones[0].position.copy(keepP);
    if (!isFinite(low) || low >= 0) return 0;             // only ever lift feet out of the ground
    return Math.min(0.12, -low) / (rig.bones[0].parent.getWorldScale(_sv).y || 1);
  }

  function applyClipFrame(rig, f, t, mode, restPose) {
    if (rig._stanceLift === undefined) { rig._stanceLift = 0; rig._stanceLift = stanceLift(rig, restPose); }
    // bring the upper arms down to ~77° below horizontal, whatever the
    // model's bind pose (T-pose, A-pose): swinging an arm that still sticks
    // out sideways lifts it towards horizontal at the front of each stride
    // (or less for a fuller figure, whose arms would sink into the waist)
    var hangL = rig.armHangL ? Math.min(1.35, rig.armHangL) : 1.35, hangR = rig.armHangR ? Math.min(1.35, rig.armHangR) : 1.35;
    var targetDropL = Math.min(0, -hangL - (rig.armRestAngleL || -0.6));
    var targetDropR = Math.min(0, -hangR - (rig.armRestAngleR || -0.6));
    var clavL = Math.max(-0.31, Math.min(0.17, targetDropL * 0.22));
    var clavR = Math.max(-0.17, Math.min(0.31, -targetDropR * 0.22));
    var dropL = targetDropL - clavL;
    var dropR = -targetDropR - clavR;

    // seated poses place the hips on the seat themselves
    var seated = (f.thLX || 0) < -1 && (f.thRX || 0) < -1;
    rig.bones[0].position.y = rig.hipsRestY + (f.hipsY || 0) + (seated ? 0 : rig._stanceLift);
    if (rig.hipsRestX !== undefined) rig.bones[0].position.x = rig.hipsRestX + (f.hipsX || 0);
    applyRestAndDelta(rig, 0, 0, f.hipsYaw || 0, f.hipsRoll || 0, restPose);
    applyRestAndDelta(rig, 1, f.spineX || f.spineTiltX || 0, f.spineY || 0, f.spineTiltZ || 0, restPose);
    applyRestAndDelta(rig, 2, f.headPitch || 0, f.headY || f.headYaw || 0, 0, restPose);
    applyRestAndDelta(rig, 3, 0, 0, clavL, restPose);
    var pitchL = rig.armRestPitchL || 0, pitchR = rig.armRestPitchR || 0;
    applyRestAndDelta(rig, 4, (f.uArmLX || 0) + pitchL, f.uArmLY || 0, dropL + (f.uArmLZ || 0), restPose);
    applyRestAndDelta(rig, 5, f.fArmLX !== undefined ? f.fArmLX : -0.15, f.fArmLY || 0, f.fArmLZ || 0, restPose);
    applyRestAndDelta(rig, 6, 0, 0, clavR, restPose);
    applyRestAndDelta(rig, 7, (f.uArmRX || 0) + pitchR, f.uArmRY || 0, dropR + (f.uArmRZ || 0), restPose);
    applyRestAndDelta(rig, 8, f.fArmRX !== undefined ? f.fArmRX : -0.15, f.fArmRY || 0, f.fArmRZ || 0, restPose);
    if (rig.palmTwist) { twist(rig, 5, rig.palmTwist.L, 0.5); twist(rig, 8, rig.palmTwist.R, 0.5); }
    // models built in a wide A-stance: bring the feet under the hips, like the
    // arm drop above. Only clearly wide stances (> ~9° per leg) are touched,
    // so ordinary models, the bundled hero included, keep their own stance
    var stL = rig.legSpreadL > 0.16 ? -(rig.legSpreadL - 0.06) : 0;
    var stR = rig.legSpreadR > 0.16 ? (rig.legSpreadR - 0.06) : 0;
    f = Object.assign({}, f, { thLZ: (f.thLZ || 0) + stL, thRZ: (f.thRZ || 0) + stR });
    applyRestAndDelta(rig, 9, f.thLX || 0, 0, f.thLZ || 0, restPose);
    applyRestAndDelta(rig, 10, Math.max(0, f.shLX || 0), 0, 0, restPose);
    applyRestAndDelta(rig, 11, f.thRX || 0, 0, f.thRZ || 0, restPose);
    applyRestAndDelta(rig, 12, Math.max(0, f.shRX || 0), 0, 0, restPose);
    if (rig.ankOffL && !api.noLegGuard) legClearance(rig, f, restPose);

    if (rig.bones.length > 22) poseHandsFeet(rig, f, t, mode, restPose);

    var exList = rig.extraBones || [];
    var swayAmp = (mode === "sprint" ? 0.24 : (mode === "walk" ? 0.13 : 0.04));
    for (var e = 0; e < exList.length; e++) {
      var sw = (exList[e].sway !== undefined ? exList[e].sway : 0.35) * swayAmp;
      applyRestAndDelta(rig, (rig.nFixed || 23) + e, Math.sin(t * 7 + e) * sw, Math.cos(t * 5 + e) * sw * 0.6, 0, restPose);
    }
    applyStretch(rig, f);
    if (rig.skeleton) rig.skeleton.update();
  }

  /* 🫳 Stretch (js/10b-keystudio.js): sArmL/R and sLegL/R lengthen a whole
     limb like elastic (each bone along its own length; the hand or foot at
     the end keeps its size), sSpine the body, sHead the head's size. 0 is
     as built; the bones go back to normal when a clip has no stretch. */
  var STRETCH = { sArmL: [4, 5], sArmR: [7, 8], sLegL: [9, 10], sLegR: [11, 12], sSpine: [1], sHead: [2] };
  var END = { sArmL: 13, sArmR: 14 };
  function lengthAxis(b) {
    if (b.userData.lenAx) return b.userData.lenAx;
    var c = null; for (var i = 0; i < b.children.length; i++) if (b.children[i].isBone) { c = b.children[i]; break; }
    var ax = "y";
    if (c) { var q = c.position, x = Math.abs(q.x), y = Math.abs(q.y), z = Math.abs(q.z); ax = x > y && x > z ? "x" : z > y ? "z" : "y"; }
    return (b.userData.lenAx = ax);
  }
  function applyStretch(rig, f) {
    var any = false, k;
    for (k in STRETCH) if (f[k]) { any = true; break; }
    if (!any && !rig._stretched) return;
    rig._stretched = any;
    for (k in STRETCH) {
      var v = Math.max(0.3, 1 + (f[k] || 0)), list = STRETCH[k];
      for (var j = 0; j < list.length; j++) {
        var b = rig.bones[list[j]]; if (!b) continue;
        if (k === "sHead") { b.scale.setScalar(v); continue; }
        b.scale.set(1, 1, 1); b.scale[lengthAxis(b)] = v;
      }
      var e = END[k] !== undefined ? rig.bones[END[k]] : null;
      if (e) { e.scale.set(1, 1, 1); if (v !== 1) e.scale[lengthAxis(rig.bones[list[list.length - 1]])] = 1 / (v * v); }
    }
  }

  /* One of the model's own clips by name (its extra actions, js/06i-actions.js). */
  function playNative(rig, name, t, restPose) {
    if (!rig || !rig.native || !LVS.NativeAnim.apply(rig, null, t, name)) return false;
    var exN = rig.extraBones || [];
    for (var en = 0; en < exN.length; en++) applyRestAndDelta(rig, (rig.nFixed || 23) + en, 0, 0, 0, restPose);
    if (rig.skeleton) rig.skeleton.update();
    return true;
  }

  function update(rig, mode, t, restPose, mocapClips) {
    if (!rig) return;
    if (rig.isProcedural) {
      var p = rig.parts, spd = mode === "sprint" ? 11 : (mode === "walk" ? 6.5 : 2);
      var amp = mode === "sprint" ? 0.72 : (mode === "walk" ? 0.45 : 0.04);
      var s = Math.sin(t * spd);
      p.hips.position.y = 0.92 + Math.abs(s) * (mode === "idle" ? 0.01 : 0.05);
      p.thighL.rotation.x = s * amp; p.thighR.rotation.x = -s * amp;
      p.shinL.rotation.x = Math.max(0, -s * amp * 1.1); p.shinR.rotation.x = Math.max(0, s * amp * 1.1);
      p.uArmL.rotation.x = -s * amp * 0.8; p.uArmR.rotation.x = s * amp * 0.8;
      if (mode === "emote") { p.uArmL.rotation.z = 2.4 + Math.sin(t * 8) * 0.3; p.uArmR.rotation.z = -2.4 - Math.sin(t * 8) * 0.3; }
      else { p.uArmL.rotation.z = 0.1; p.uArmR.rotation.z = -0.1; }
      return;
    }

    var clip = mocapClips && mocapClips[mode];
    // the model's own clips (js/08c-nativeanim.js) for walk, sprint, emote, idle
    // (they win over the default player clips; 'pose' clips from fights and
    // daily life are not touched)
    // ...but a clip you captured in 🎥 MoCap for this move wins over the model's own
    // a clip of the model's own by name ({native: "Sit_Idle", hipsY}: js/06v-ownmoves.js)
    if (rig.native && !(clip && clip.frames && clip.frames.length) && LVS.NativeAnim.apply(rig, mode, t, clip && clip.native)) {
      if (clip && clip.hipsY !== undefined) rig.bones[0].position.y = (rig.hipsRestY || rig.native.hips0.y) + clip.hipsY;
      var exN = rig.extraBones || [];
      for (var en = 0; en < exN.length; en++) applyRestAndDelta(rig, (rig.nFixed || 23) + en, 0, 0, 0, restPose);
      if (rig.skeleton) rig.skeleton.update();
      return;
    }
    var f = sampleClip(clip, t * ((clip && clip.speed) || 1));
    // shape keys in the frames (🎞 Keyframe Studio, "k:<key>"): the face shows them (js/06t-women.js)
    if (f && clip) {
      if (clip._fk === undefined) { clip._fk = false; for (var fk in clip.frames[0]) if (fk.charCodeAt(0) === 107 && fk.charAt(1) === ":") { clip._fk = true; break; } }
      if (clip._fk) { rig._fkeys = f; rig._fkeysT = performance.now(); }
    }
    if (!f) {
      f = { hipsY: 0, spineX: 0, spineY: 0, headY: 0, uArmLX: 0, uArmLZ: 0, fArmLX: -0.15, uArmRX: 0, uArmRZ: 0, fArmRX: -0.15, thLX: 0, shLX: 0, thRX: 0, shRX: 0 };
      if (mode === "walk" || mode === "sprint") {
        var freq = mode === "sprint" ? 10.5 : 6.4;
        var legA = mode === "sprint" ? 0.72 : 0.44;
        var armA = mode === "sprint" ? 0.65 : 0.36;
        var sw = Math.sin(t * freq), cw = Math.cos(t * freq);
        f.hipsY = Math.abs(sw) * (mode === "sprint" ? 0.055 : 0.028);
        f.spineX = mode === "sprint" ? 0.14 : 0.05;
        f.spineY = -sw * 0.10;
        f.thLX = sw * legA; f.shLX = Math.max(0, -cw * legA * 1.15);
        f.thRX = -sw * legA; f.shRX = Math.max(0, cw * legA * 1.15);
        f.uArmLX = -sw * armA; f.fArmLX = -0.18 - Math.max(0, -sw * 0.22);
        f.uArmRX = sw * armA; f.fArmRX = -0.18 - Math.max(0, sw * 0.22);
      } else if (mode === "jump") {
        f.hipsY = 0.08; f.spineX = 0.1; f.thLX = -0.45; f.shLX = 0.7; f.thRX = -0.25; f.shRX = 0.45;
        f.uArmLX = -0.5; f.uArmRX = -0.5;
      } else if (mode === "emote") {
        var se = Math.sin(t * 7);
        f.hipsY = Math.abs(se) * 0.06; f.spineY = se * 0.25;
        f.uArmLX = -1.6; f.uArmLZ = 0.4 + se * 0.3; f.uArmRX = -1.6; f.uArmRZ = -0.4 - se * 0.3;
      } else {
        f.spineX = Math.sin(t * 2.1) * 0.02;
      }
    }
    if ((rig.gait || rig.carry) && (mode === "walk" || mode === "idle" || mode === "sprint")) f = gaitFrame(rig, f, mode, t);
    applyClipFrame(rig, f, t, mode, restPose);
  }

  /* 🧓 Age and carrying (js/06q-ages.js) reshape a walk or idle frame:
     rig.gait = { stoop, knee, stride, arm, stick, head, legs } and
     rig.carry (a baby in the arms).
       stoop   forward bend of the back (rad); the head comes up to look ahead
       knee    knees kept a little bent (rad)
       stride  share of the normal step; arm: share of the arm swing
       stick   the right hand holds a walking stick, a little forward
       head    a bigger head (toddlers), legs: shorter legs (toddlers) */
  function gaitFrame(rig, f0, mode, t) {
    var f = Object.assign({}, f0), g = rig.gait || {}, hr = rig.hipsRestY || 0.95;
    var st = g.stride === undefined ? 1 : g.stride, k = g.knee || 0, s = g.stoop || 0;
    if (mode !== "idle") {
      f.thLX = (f.thLX || 0) * st; f.thRX = (f.thRX || 0) * st;
      f.shLX = (f.shLX || 0) * st; f.shRX = (f.shRX || 0) * st;
      f.hipsY = (f.hipsY || 0) * st;
      f.spineY = (f.spineY || 0) * st;
    }
    if (k) {
      f.thLX = (f.thLX || 0) - k; f.thRX = (f.thRX || 0) - k; f.shLX = (f.shLX || 0) + k * 1.7; f.shRX = (f.shRX || 0) + k * 1.7;
      f.hipsY = (f.hipsY || 0) - hr * k * k * 0.9;
    }
    if (s) { f.spineX = (f.spineX || 0) + s; f.headPitch = (f.headPitch || 0) - s * 0.55; }
    if (g.arm !== undefined) {
      f.uArmLX = (f.uArmLX || 0) * g.arm; f.uArmRX = (f.uArmRX || 0) * g.arm;
      f.uArmLX -= s * 0.35; f.uArmRX -= s * 0.35;               // arms hang forward of a bent back
    }
    if (g.stick) {
      var sw = mode === "idle" ? 0 : Math.sin(t * 6.4) * 0.12;
      f.uArmRX = -0.32 - s * 0.5 + sw; f.fArmRX = -0.62;
    }
    if (g.head) f.sHead = g.head;
    if (g.legs) { f.sLegL = g.legs; f.sLegR = g.legs; f.hipsY = (f.hipsY || 0) + hr * g.legs * 0.92; }
    if (rig.carry) {                                           // cradling a baby: forearms across the front
      var cp = api.carryPose;
      f.uArmLX = cp.uX - s * 0.4; f.uArmRX = cp.uX - s * 0.4; f.fArmLX = cp.fX; f.fArmRX = cp.fX;
      f.uArmLZ = cp.uZ; f.uArmRZ = -cp.uZ; f.uArmLY = cp.uY || 0; f.uArmRY = -(cp.uY || 0);
      f.fArmLY = cp.fY || 0; f.fArmRY = -(cp.fY || 0); f.fArmLZ = cp.fZ || 0; f.fArmRZ = -(cp.fZ || 0);
    }
    return f;
  }

  /* A pose clip's frame at time t with walking (or running) legs under it,
     so you can punch or do your own action while you move (js/12-main.js). */
  function withLegs(clip, t, el, sprint) {
    var f = sampleClip(clip, t * ((clip && clip.speed) || 1)); if (!f) return null;
    var freq = sprint ? 10.5 : 6.4, legA = sprint ? 0.62 : 0.4, sw = Math.sin(el * freq), cw = Math.cos(el * freq);
    f.thLX = sw * legA; f.shLX = Math.max(0, -cw * legA * 1.15); f.thRX = -sw * legA; f.shRX = Math.max(0, cw * legA * 1.15);
    f.thLZ = 0; f.thRZ = 0; f.hipsY = Math.abs(sw) * 0.025;
    return { pose: { frames: [f, f], duration: 1, loop: true } };
  }

  var api = { playNative: playNative, update: update, sample: sampleClip, withLegs: withLegs, applyRestPose: applyRestPose, applyClipFrame: applyClipFrame, legPoints: legPoints, noLegGuard: false,
    carryPose: { uX: -0.6, uZ: 0, fX: -0.3, fZ: -1.2 } };   // forearms meet in front (measured on the district bodies)
  return api;
})();
  
