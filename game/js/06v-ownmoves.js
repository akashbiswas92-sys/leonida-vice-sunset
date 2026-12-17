/* MODULE 6v: A RESIDENT'S OWN MOVES — residents whose body comes with its
   own clips (Naina and Zara, js/06t-women.js; any body with clips of these
   names) do their day with them instead of the game's shared poses:

     standing           Idle, and now and then Look_Around
     walking, running   Walk, Run_Loop (js/08c-nativeanim.js)
     talking            Talk_Gesture_Loop (teaching too)
     sitting            Sit_Idle (TV, study, riding), Sit_Eat (meals)
     asleep             Lying_Idle_Back, laid on the bed
     gestures           Wave, Point, Nod, Jump_A, Push, Stumble, Look_Around
     fighting           Fight_Idle_Loop on guard, Punch, Kick, Hit_Reaction
     in the water       Tread_Water_Loop, Swim_Freestyle_Loop,
                        Swim_Breaststroke_Underwater_Loop, Drowning_Struggle_Loop

   Cooking, washing, showering, praying, driving and car seats have no clip
   of their own and keep the game's poses. A clip that lies flat (asleep,
   swimming) is turned and placed so the body lies where the game's pose
   would: measured once per clip from the body's own bones. */
LVS.OwnMoves = (function () {
  var SIT = { tv: "Sit_Idle", study: "Sit_Idle", ride: "Sit_Idle", eat: "Sit_Eat" };
  var GEST = { wave: "Wave", point: "Point", nod: "Nod", jump: "Jump_A", push: "Push", stagger: "Stumble", think: "Look_Around" };
  var SWIM = { tread: ["Tread_Water_Loop"], flail: ["Drowning_Struggle_Loop"], swim: ["Swim_Freestyle_Loop", "front"], dive: ["Swim_Breaststroke_Underwater_Loop", "front"] };

  function clipOf(rig, name) {
    var nv = rig && rig.native; if (!nv || !nv.na) return null;
    var c = nv._byName || (nv._byName = {});
    if (c[name] === undefined) c[name] = nv.na.clips.filter(function (x) { return x.name === name; })[0] || null;
    return c[name];
  }
  function loop(rig, name, t) { return clipOf(rig, name) ? { name: name, t: t } : null; }
  function part(rig, name, frac) {
    var c = clipOf(rig, name); if (!c) return null;
    return { name: name, t: Math.max(0, Math.min(0.999, frac)) * c.duration };
  }

  /* what R does now, as one of the body's own clips (or null: the game's way) */
  function pick(R, draw, o) {
    if (!draw || !draw.native) return null;
    var c = R.ctl;
    if (c) {
      if (c.mode === "down") return null;
      if (c.hitT > 0) return part(draw, "Hit_Reaction", (0.42 - c.hitT) / 0.42);
      if (o.moving) return null;
      if (c.move) return part(draw, c.move.name === "kick" ? "Kick" : "Punch", c.move.t / Math.max(0.1, c.move.dur));
      if (R.ctlClip && c.mode !== "flee") return loop(draw, "Fight_Idle_Loop", R.ctlT || 0);
      return null;
    }
    if (o.GF && o.GF.clip && R.gest) {
      var gn = GEST[R.gest.name], lp = LVS.Gestures && LVS.Gestures._LIB[R.gest.name], d = (lp && lp.dur) || 1.5;
      return gn ? part(draw, gn, (o.GF.t % d) / d) : null;
    }
    if (R.swim) {
      var sw = SWIM[R.swim.pose] || SWIM.tread, r = loop(draw, sw[0], R.animT);
      if (r && sw[1]) r.flat = sw[1];
      else if (r) r.hipsY = 0;           // upright in the water: hips where standing has them (the clip lifts them for the floor)
      return r;
    }
    if (o.moving) return null;
    if (o.lying) { var ly = loop(draw, "Lying_Idle_Back", R.animT); if (ly) ly.flat = "back"; return ly; }
    if (R.state !== "stay" && R.state !== "ride") return null;
    if (R.pose && SIT[R.pose] && R.seatH && !(R.talk && !R.seatH)) {
      var si = loop(draw, SIT[R.pose], R.animT);
      if (si) { var s = draw.root.scale.y, hr = draw.hipsRestY || draw.native.hips0.y; si.hipsY = (R.seatH + 0.08 * s / 0.97 - hr * s) / s; }
      return si;
    }
    if (R.talk || R.pose === "teach") return loop(draw, "Talk_Gesture_Loop", R.animT);
    if (R.pose) return null;                      // cooking, washing, showering, praying, driving ...
    // standing about: now and then a look around
    var la = clipOf(draw, "Look_Around"), ph = (R.animT + (R.seed || 0) % 17) % 22;
    if (la && ph < la.duration) return { name: "Look_Around", t: ph };
    return loop(draw, "Idle", R.animT);
  }

  /* a flat clip (asleep on her back, swimming face down): where her feet and
     head are in the clip, so it can be laid where the game's pose would be */
  var _a = null, _b = null;
  function measure(draw, name, fresh) {
    var nv = draw.native, F = nv._flat || (nv._flat = {});
    if (F[name] || !fresh) return F[name] || null;      // measured on a frame that shows this clip
    if (!_a) { _a = new THREE.Vector3(); _b = new THREE.Vector3(); }
    var root = draw.root, B = draw.bones;
    var fL = B[19] || B[10], fR = B[20] || B[12];        // the feet (bones 19, 20), else the shins
    if (!B[0] || !B[2] || !fL || !fR) return null;
    root.updateMatrixWorld(true);
    var loc = function (b) { b.getWorldPosition(_a); return root.worldToLocal(_a).clone(); };
    var hips = loc(B[0]), head = loc(B[2]), fl = loc(fL), fr = loc(fR);
    var feet = fl.add(fr).multiplyScalar(0.5), dx = head.x - feet.x, dz = head.z - feet.z;
    F[name] = { feet: feet, hipsY: hips.y, ang: Math.atan2(dx, dz), flatOk: Math.hypot(dx, dz) > Math.abs(head.y - feet.y) };
    return F[name];
  }
  // R is drawn lying (asleep: on the bed, head the way the game's pose has it;
  // swimming: face down, head forward), her feet where the game's pose has them
  function place(R, draw, own, fresh) {
    var M = measure(draw, own.name, fresh);
    if (!M || !M.flatOk) return false;
    var root = draw.root, s = root.scale.y, sx = root.scale.x;
    var yaw = R.yaw + (own.flat === "back" ? Math.PI : 0) - M.ang;
    var fx = M.feet.x * sx, fz = M.feet.z * sx, cs = Math.cos(yaw), sn = Math.sin(yaw);
    root.rotation.set(0, yaw, 0);
    var y = own.flat === "back" ? R.y - 0.1 * s / 0.97 : R.y - M.hipsY * s;
    root.position.set(R.x - (fx * cs + fz * sn), y, R.z - (-fx * sn + fz * cs));
    return true;
  }

  return { pick: pick, place: place, clipOf: clipOf };
})();
