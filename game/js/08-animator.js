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
    if (rp) {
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

  function applyRestPose(rig, restPose) {
    if (!rig || rig.isProcedural || !rig.bones) return;
    if (rig.bones[0]) rig.bones[0].position.y = rig.hipsRestY || rig.bones[0].position.y;
    for (var i = 0; i < rig.bones.length; i++) applyRestAndDelta(rig, i, 0, 0, 0, restPose);
    if (rig.skeleton) rig.skeleton.update();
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

  function applyClipFrame(rig, f, t, mode, restPose) {
    // bring the upper arms down to ~77° below horizontal, whatever the
    // model's bind pose (T-pose, A-pose): swinging an arm that still sticks
    // out sideways lifts it towards horizontal at the front of each stride
    var targetDropL = Math.min(0, -1.35 - (rig.armRestAngleL || -0.6));
    var targetDropR = Math.min(0, -1.35 - (rig.armRestAngleR || -0.6));
    var clavL = Math.max(-0.31, Math.min(0.17, targetDropL * 0.22));
    var clavR = Math.max(-0.17, Math.min(0.31, -targetDropR * 0.22));
    var dropL = targetDropL - clavL;
    var dropR = -targetDropR - clavR;

    rig.bones[0].position.y = rig.hipsRestY + (f.hipsY || 0);
    if (rig.hipsRestX !== undefined) rig.bones[0].position.x = rig.hipsRestX + (f.hipsX || 0);
    applyRestAndDelta(rig, 0, 0, f.hipsYaw || 0, f.hipsRoll || 0, restPose);
    applyRestAndDelta(rig, 1, f.spineX || f.spineTiltX || 0, f.spineY || 0, f.spineTiltZ || 0, restPose);
    applyRestAndDelta(rig, 2, f.headPitch || 0, f.headY || f.headYaw || 0, 0, restPose);
    applyRestAndDelta(rig, 3, 0, 0, clavL, restPose);
    var pitchL = rig.armRestPitchL || 0, pitchR = rig.armRestPitchR || 0;
    applyRestAndDelta(rig, 4, (f.uArmLX || 0) + pitchL, 0, dropL + (f.uArmLZ || 0), restPose);
    applyRestAndDelta(rig, 5, f.fArmLX !== undefined ? f.fArmLX : -0.15, 0, 0, restPose);
    applyRestAndDelta(rig, 6, 0, 0, clavR, restPose);
    applyRestAndDelta(rig, 7, (f.uArmRX || 0) + pitchR, 0, dropR + (f.uArmRZ || 0), restPose);
    applyRestAndDelta(rig, 8, f.fArmRX !== undefined ? f.fArmRX : -0.15, 0, 0, restPose);
    applyRestAndDelta(rig, 9, f.thLX || 0, 0, f.thLZ || 0, restPose);
    applyRestAndDelta(rig, 10, Math.max(0, f.shLX || 0), 0, 0, restPose);
    applyRestAndDelta(rig, 11, f.thRX || 0, 0, f.thRZ || 0, restPose);
    applyRestAndDelta(rig, 12, Math.max(0, f.shRX || 0), 0, 0, restPose);

    var exList = rig.extraBones || [];
    var swayAmp = (mode === "sprint" ? 0.24 : (mode === "walk" ? 0.13 : 0.04));
    for (var e = 0; e < exList.length; e++) {
      var sw = (exList[e].sway !== undefined ? exList[e].sway : 0.35) * swayAmp;
      applyRestAndDelta(rig, 13 + e, Math.sin(t * 7 + e) * sw, Math.cos(t * 5 + e) * sw * 0.6, 0, restPose);
    }
    if (rig.skeleton) rig.skeleton.update();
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
    var f = sampleClip(clip, t * ((clip && clip.speed) || 1));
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
    applyClipFrame(rig, f, t, mode, restPose);
  }

  return { update: update, applyRestPose: applyRestPose, applyClipFrame: applyClipFrame };
})();
  
