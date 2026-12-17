/* MODULE 6e: FACES AND SPEECH — the residents of js/06d-population.js
   get living faces and something to say.

   Faces (built at run time on each base body, no new assets):
   - Eyelids that blink every few seconds, and stay shut while asleep.
   - A mouth that opens and closes while the person speaks.
   - Heads (and a little of the upper body) turn to look at whoever is
     speaking, or at you when you walk up close.
   The eyes, lips and skin colour are found on each body by reading its
   own mesh and skin texture, so the parts sit where the face really is.

   Speech:
   - Everyday conversations, shown as speech bubbles: families at the
     table and in front of the TV, the cook in the kitchen, homework,
     bedtime, customers and shopkeepers, the teacher and the class,
     friends in the park, children playing, visitors.
   - Talk to anyone yourself: walk up and press T (or tap "💬 Talk").
     The camera moves in close, and you can ask how they are, what they
     are doing, about their family (live: where each of them is right
     now) and the way to any place in the district.
   - Voices use the browser's speech synthesiser (an Indian English
     voice when the device has one), with a pitch for each person.
     "🔊 Voices" in the People panel: conversations with you only,
     everyone nearby, or off. */
LVS.Talk = (function () {
  var st = null, P = null;
  var faces = {};            // kind -> measured face data
  var faced = [];            // residents that currently have face parts
  var lines = [];            // speech bubbles on screen: {R, text, until}
  var groups = {};           // running ambient conversations, by key
  var convo = null;          // the player's conversation
  var scanT = 0, frameN = 0;
  var bubbleEls = [], talkBtn = null, box = null;
  var V = null, V2 = null;
  var voiceMode = "talk";
  try { voiceMode = localStorage.getItem("lvs-voices") || "talk"; } catch (e) {}

  function rnd(a) { return a[Math.floor(Math.random() * a.length) % a.length]; }
  function now() { return st ? st.elapsed : 0; }
  function hour() { return P.clock.min / 60; }

  /* ================= faces ================= */
  function texReader(map) {
    var img = map && map.image;
    if (!img || !img.width) return null;
    try {
      var cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
      var cx = cv.getContext("2d"); cx.drawImage(img, 0, 0);
      var data = cx.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, H = cv.height;
      return function (u, v) {
        var x = Math.min(W - 1, Math.max(0, Math.floor((u - Math.floor(u)) * W)));
        var y = Math.min(H - 1, Math.max(0, Math.floor((v - Math.floor(v)) * H)));   // glTF textures are not flipped
        var i = (y * W + x) * 4; return [data[i], data[i + 1], data[i + 2]];
      };
    } catch (e) { return null; }
  }
  function median(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.floor(s.length / 2)]; }
  // where the eyes and the mouth are on a base body, in its head bone's space
  function measure(kind) {
    if (faces[kind] !== undefined) return faces[kind];
    var K = P._kinds[kind];
    if (!K) return null;
    var rig = K.rig, body = null, eyes = null, head = rig.bones[2];
    rig.root.updateMatrixWorld(true);
    rig.root.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.material) return;
      if (o.material.name === "Skin") body = o;
      if (o.material.name === "Eyes") eyes = o;
    });
    if (!body || !eyes || !head) { faces[kind] = null; return null; }
    var v = new THREE.Vector3();
    function worldOf(mesh, i, out) {
      out.fromBufferAttribute(mesh.geometry.attributes.position, i);
      if (mesh.applyBoneTransform) mesh.applyBoneTransform(i, out);
      return out.applyMatrix4(mesh.matrixWorld);
    }
    // the eyes: two clusters of the eye mesh
    var ep = eyes.geometry.attributes.position, pts = [], mx = 0;
    for (var i = 0; i < ep.count; i++) { var w = worldOf(eyes, i, new THREE.Vector3()); pts.push(w); mx += w.x; }
    mx /= pts.length;
    function cluster(sel) {
      var c = new THREE.Vector3(), n = 0, lo = 1e9, hi = -1e9, fz = -1e9;
      pts.forEach(function (p) { if (sel(p)) { c.add(p); n++; lo = Math.min(lo, p.x); hi = Math.max(hi, p.x); fz = Math.max(fz, p.z); } });
      c.multiplyScalar(1 / Math.max(1, n));
      return { c: c, r: Math.max((hi - lo) / 2, fz - c.z) };
    }
    var eL = cluster(function (p) { return p.x > mx; }), eR = cluster(function (p) { return p.x <= mx; });
    var iod = eL.c.distanceTo(eR.c), cx = (eL.c.x + eR.c.x) / 2, ey = (eL.c.y + eR.c.y) / 2, ez = (eL.c.z + eR.c.z) / 2;
    // the lower face: front-facing skin under the eyes
    var read = texReader(body.material.map);
    var bp = body.geometry.attributes.position, bn = body.geometry.attributes.normal, buv = body.geometry.attributes.uv;
    var mwi = body.matrixWorld, cand = [];
    for (var k = 0; k < bp.count; k++) {
      v.fromBufferAttribute(bp, k).applyMatrix4(mwi);
      if (Math.abs(v.x - cx) > iod * 1.1 || v.y > ey + iod * 1.2 || v.y < ey - iod * 2.0 || v.z < ez - iod * 0.6) continue;
      if (bn && bn.getZ(k) < 0.25) continue;
      var w2 = worldOf(body, k, new THREE.Vector3());
      cand.push({ p: w2, c: read && buv ? read(buv.getX(k), buv.getY(k)) : null });
    }
    // lips: the reddest skin around the centre line, below the nose
    var mouthY = ey - iod * 1.08, mouthW = iod * 0.62, found = false;
    if (read) {
      var zone = cand.filter(function (q) { return Math.abs(q.p.x - cx) < iod * 0.6 && q.p.y < ey - iod * 0.65 && q.p.y > ey - iod * 1.6; });
      zone.forEach(function (q) { q.red = (q.c[0] - q.c[1]) / Math.max(1, q.c[0]); });
      var reds = zone.map(function (q) { return q.red; }).sort(function (a, b) { return b - a; });
      var cut = reds[Math.floor(reds.length * 0.12)] || 1, base = median(reds);
      var lip = zone.filter(function (q) { return q.red >= cut && q.red > base + 0.04; });
      if (lip.length >= 4) {
        var sy = 0, sw = 0, xs = [];
        lip.forEach(function (q) { var wgt = q.red - base; sy += q.p.y * wgt; sw += wgt; xs.push(Math.abs(q.p.x - cx)); });
        mouthY = sy / sw;
        xs.sort(function (a, b) { return a - b; });
        mouthW = Math.max(iod * 0.4, Math.min(iod * 0.8, xs[Math.floor(xs.length * 0.9)] * 2));
        found = true;
      }
    }
    var mz = -1e9;
    cand.forEach(function (q) { if (Math.abs(q.p.y - mouthY) < iod * 0.08 && Math.abs(q.p.x - cx) < iod * 0.15) mz = Math.max(mz, q.p.z); });
    if (mz < -1e8) mz = ez + iod * 0.3;
    // eyelid colour: the skin just above each eye
    var lidC = [];
    cand.length = 0;
    for (var k2 = 0; k2 < bp.count && read; k2++) {
      v.fromBufferAttribute(bp, k2).applyMatrix4(mwi);
      if (Math.abs(Math.abs(v.x - cx) - iod / 2) > eL.r || v.y < ey + eL.r * 1.1 || v.y > ey + eL.r * 1.7 || v.z < ez - eL.r) continue;
      var t = read(buv.getX(k2), buv.getY(k2)); lidC.push(t);
    }
    var lc = new THREE.Color(0.75, 0.55, 0.42);
    if (lidC.length) lc.setRGB(median(lidC.map(function (c) { return c[0]; })) / 255, median(lidC.map(function (c) { return c[1]; })) / 255, median(lidC.map(function (c) { return c[2]; })) / 255);
    if (lc.convertSRGBToLinear) lc.convertSRGBToLinear();
    // into the head bone's space
    var inv = new THREE.Matrix4().copy(head.matrixWorld).invert ? new THREE.Matrix4().copy(head.matrixWorld).invert() : new THREE.Matrix4().getInverse(head.matrixWorld);
    var hs = new THREE.Vector3(), hq = new THREE.Quaternion(), hsc = new THREE.Vector3();
    head.matrixWorld.decompose(hs, hq, hsc);
    var F = {
      eyeL: eL.c.clone().applyMatrix4(inv), eyeR: eR.c.clone().applyMatrix4(inv),
      eyeRad: Math.max(eL.r, eR.r) / hsc.x,
      mouth: new THREE.Vector3(cx, mouthY, mz + iod * 0.02).applyMatrix4(inv),
      mouthW: mouthW * 0.72 / hsc.x, lid: lc, lipsFound: found,
      quat: hq.clone().invert ? hq.clone().invert() : hq.clone().inverse(),
      eyeH: ey - rig.root.position.y
    };
    // shared parts for this body
    var r = F.eyeRad * 1.1;
    F.lidGeo = new THREE.SphereGeometry(r, 16, 10, Math.PI / 2 - 1.3, 2.6, 0, 2.0);
    var mg = new THREE.CircleGeometry(0.5, 20), mp = mg.attributes.position;
    for (var m = 0; m < mp.count; m++) {
      var x = mp.getX(m) * F.mouthW;
      mp.setXYZ(m, x, mp.getY(m), -Math.pow(x / F.mouthW, 2) * F.mouthW * 0.35);
    }
    mg.computeVertexNormals();
    F.mouthGeo = mg;
    faces[kind] = F;
    return F;
  }
  var mouthMat = null;
  function mouthMaterial() {
    if (mouthMat) return mouthMat;
    var cv = document.createElement("canvas"); cv.width = 64; cv.height = 32;
    var c = cv.getContext("2d");
    var g = c.createRadialGradient(32, 18, 2, 32, 16, 30);
    g.addColorStop(0, "#2a0d0d"); g.addColorStop(0.7, "#4a1a1c"); g.addColorStop(1, "#6b2a2a");
    c.fillStyle = g; c.fillRect(0, 0, 64, 32);
    c.fillStyle = "#e9e1d6"; c.fillRect(12, 0, 40, 7);        // a hint of upper teeth
    c.fillStyle = "#8a3a3e"; c.beginPath(); c.ellipse(32, 30, 14, 6, 0, 0, Math.PI * 2); c.fill();   // tongue
    var tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    mouthMat = new THREE.MeshBasicMaterial({ map: tx, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return mouthMat;
  }
  function buildFace(R, rig) {
    var F = measure(R.kind);
    if (!F) return null;
    var g = new THREE.Group();
    g.quaternion.copy(F.quat);
    g.userData.noEdit = true;
    var lidMat = new THREE.MeshStandardMaterial({ color: F.lid.clone().multiplyScalar(R.skin), roughness: 0.65, metalness: 0 });
    var lids = [F.eyeL, F.eyeR].map(function (e) {
      var holder = new THREE.Group();
      holder.position.copy(e).applyQuaternion(F.quat.clone().invert ? F.quat.clone().invert() : F.quat.clone().inverse());
      var m = new THREE.Mesh(F.lidGeo, lidMat);
      m.visible = false; m.frustumCulled = false;
      holder.add(m); g.add(holder);
      return m;
    });
    var mouth = new THREE.Mesh(F.mouthGeo, mouthMaterial());
    mouth.position.copy(F.mouth).applyQuaternion(F.quat.clone().invert ? F.quat.clone().invert() : F.quat.clone().inverse());
    mouth.visible = false; mouth.frustumCulled = false;
    g.add(mouth);
    rig.bones[2].add(g);
    return { g: g, lids: lids, mouth: mouth, rig: rig, F: F, open: 0, frame: 0 };
  }
  // called by the population after each close person is animated
  var qa = null, ea = null;
  function face(R, draw, dt, d2) {
    if (!st) return;
    if (!qa) { qa = new THREE.Quaternion(); ea = new THREE.Euler(); V = new THREE.Vector3(); V2 = new THREE.Vector3(); }
    // --- where to look
    var tgt = null, lying = !!(R.lie && R.state === "stay") || (R.ctlLie || 0) > 0.5;
    var p = st.player;
    if (!lying && !R.bathing) {
      if (R.talk || (R.ctl && R.ctl.mode === "fight")) tgt = [p.x, p.y + 1.58, p.z];
      else if (R.lookAt && R.lookUntil > now() && R.lookAt.root) {
        var O = R.lookAt; tgt = [O.x, O.y + headH(O), O.z];
      } else if (d2 < 12 && !p.inVehicle && R.state === "stay") tgt = [p.x, p.y + 1.58, p.z];
    }
    var ty = 0, tp = 0;
    if (tgt) {
      var hy = R.y + headH(R), dx = tgt[0] - R.x, dz = tgt[2] - R.z;
      var rel = Math.atan2(dx, dz) - R.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      if (Math.abs(rel) < 2.0) {
        ty = Math.max(-1.15, Math.min(1.15, rel));
        tp = Math.max(-0.45, Math.min(0.45, -Math.atan2(tgt[1] - hy, Math.max(0.3, Math.hypot(dx, dz)))));
      }
    }
    var k = Math.min(1, dt * 5);
    R.lookY = (R.lookY || 0) + (ty - (R.lookY || 0)) * k;
    R.lookP = (R.lookP || 0) + (tp - (R.lookP || 0)) * k;
    if (Math.abs(R.lookY) > 1e-3 || Math.abs(R.lookP) > 1e-3) {
      ea.set(0, R.lookY * 0.3, 0, "YXZ"); qa.setFromEuler(ea); draw.bones[1].quaternion.multiply(qa);
      ea.set(R.lookP, R.lookY * 0.7, 0, "YXZ"); qa.setFromEuler(ea); draw.bones[2].quaternion.multiply(qa);
    }
    // --- a resident living in another character's body (👥 Cast → Swap) has that body's own
    // face: eyes, lids and lips measured on it (js/06g-face.js), not the base body's
    if (R.bodyOf && draw === R.rig && LVS.Face && LVS.Face.ensure) {
      if (R.faceParts) R.faceParts.g.visible = false;
      if (d2 > 144 || !LVS.Face.ensure(draw)) return;
      if (now() < (R.mouthUntil || 0) && R._spoke !== R.mouthUntil) { R._spoke = R.mouthUntil; LVS.Face.speak(draw, R.mouthUntil - now()); }
      LVS.Face.updateNpc(draw, dt, R);
      return;
    }
    // --- the women's bodies have their own face keys (js/06t-women.js), on the shower body too
    if (LVS.Women && draw.root && LVS.Women.keyed(draw.root)) {
      if (R.faceParts) R.faceParts.g.visible = false;
      if (d2 <= 144) LVS.Women.resident(R, draw, dt, { lying: lying || !!R.eyesShut, talk: now() < (R.mouthUntil || 0) });
      return;
    }
    // --- face parts, only up close and never on the shower body
    if (d2 > 144 || draw !== R.rig) { if (R.faceParts) R.faceParts.g.visible = false; return; }
    if (!R.faceParts) { R.faceParts = buildFace(R, draw); if (!R.faceParts) return; faced.push(R); }
    var fp = R.faceParts;
    fp.g.visible = true; fp.frame = frameN;
    // blinking (shut while asleep)
    var shut = 0;
    if (lying || R.eyesShut) shut = 1;
    else {
      R.blinkT = (R.blinkT === undefined ? Math.random() * 4 : R.blinkT) - dt;
      if (R.blinkT < 0) { var ph = -R.blinkT; shut = ph < 0.06 ? ph / 0.06 : Math.max(0, 1 - (ph - 0.06) / 0.1); if (ph > 0.16) R.blinkT = 2 + Math.random() * 4.5; }
    }
    for (var i = 0; i < 2; i++) { fp.lids[i].visible = shut > 0.02; fp.lids[i].rotation.x = -1.3 * (1 - shut); }
    // talking
    var speaking = now() < (R.mouthUntil || 0), t = now() * 1.0 + R.seed;
    var want = speaking ? 0.2 + 0.8 * Math.abs(Math.sin(t * 11 + Math.sin(t * 4.3) * 1.8)) : 0;
    fp.open += (want - fp.open) * Math.min(1, dt * 18);
    fp.mouth.visible = fp.open > 0.05;
    fp.mouth.scale.set(1, Math.max(0.01, fp.open) * 0.36 * fp.F.mouthW, 1);
  }
  function headH(R) {
    if (R.bodyOf && R.rig && R.rig.bones && R.rig.bones[2] && R.root) {         // a borrowed body: where its head really is
      if (!V2) V2 = new THREE.Vector3();
      R.rig.bones[2].getWorldPosition(V2); var hh = V2.y - R.root.position.y;
      if (hh > 0.5 && hh < 2.4) return R.seatH ? R.seatH + hh * 0.4 : hh + 0.1;
    }
    var h = (R.root ? R.root.scale.y : 0.9) * 1.75;
    return R.seatH ? R.seatH + h * 0.4 : h * 0.92;
  }

  /* ================= voices ================= */
  var voices = [];
  function loadVoices() { try { voices = (window.speechSynthesis && speechSynthesis.getVoices()) || []; } catch (e) { voices = []; } }
  if (window.speechSynthesis) { loadVoices(); try { speechSynthesis.addEventListener("voiceschanged", loadVoices); } catch (e) {} }
  var FEM = /female|heera|veena|lekha|kalpana|swara|neerja|aditi|raveena|priya|zira|samantha|karen|moira|tessa|susan|hazel|libby|sonia|natasha/i;
  var MAL = /\bmale|ravi|rishi|hemant|prabhat|madhur|david|daniel|alex|george|ryan|thomas|guy|mark|fred/i;
  function voiceFor(R) {
    if (!voices.length) return null;
    var female = R.kind === "woman" || R.kind === "girl";
    function score(v) {
      var s = 0, l = (v.lang || "").toLowerCase();
      if (l === "en-in") s += 6; else if (/^en/.test(l)) s += 3; else if (/^hi/.test(l)) s += 1; else s -= 10;
      if (female && FEM.test(v.name)) s += 3; if (!female && MAL.test(v.name)) s += 3;
      if (female && MAL.test(v.name) && !FEM.test(v.name)) s -= 2; if (!female && FEM.test(v.name)) s -= 2;
      if (v.localService) s += 0.5;
      return s;
    }
    var best = voices.slice().sort(function (a, b) { return score(b) - score(a); });
    var top = best.filter(function (v) { return score(v) >= score(best[0]) - 0.6; });
    return top[R.seed % top.length] || best[0];
  }
  function speechText(t) { return t.replace(/₹\s?(\d+)/g, "$1 rupees").replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, "").replace(/\.\.\./g, ","); }
  // how loud someone is where you're listening (the camera: you, or whoever you're watching).
  // Full voice within 7 m, fading out by 30 m; through a wall (they're indoors, you aren't, or the
  // other way round) only half as loud. 0: too far to hear at all.
  function hearVol(R) {
    if (!st || !R) return 1;
    var c = st.camera && st.camera.position, lx = c ? c.x : st.player.x, lz = c ? c.z : st.player.z, ly = c ? c.y : 0;
    var d = Math.hypot((R.x || 0) - lx, (R.z || 0) - lz, ((R.y || 0) + 1.5 - ly) * 0.6);
    if (d >= 30) return 0;
    var v = d <= 7 ? 1 : 1 - (d - 7) / 23;
    var pin = null; try { pin = LVS.City && LVS.City.indoor ? LVS.City.indoor() : null; } catch (e) {}
    if ((R.inside || null) !== (pin || null) && d > 4) v *= 0.5;
    return Math.max(0, Math.min(1, v * v));
  }
  // say a line out loud (if voices allow) and move the mouth for as long as it lasts
  function say(R, text, toPlayer) {
    var dur = Math.max(1.4, text.length * 0.062 + 0.5);
    R.mouthUntil = now() + dur;
    var allowed = voiceMode === "all" || (voiceMode === "talk" && toPlayer);
    if (!allowed || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return dur;
    try {
      if (toPlayer) speechSynthesis.cancel();
      else if (speechSynthesis.speaking || speechSynthesis.pending) return dur;
      var vol = toPlayer ? Math.max(0.5, hearVol(R)) : hearVol(R);
      if (vol < 0.04) return dur;                         // too far off to be heard
      var u = new SpeechSynthesisUtterance(speechText(text)), vv = voiceFor(R);
      if (vv) { u.voice = vv; u.lang = vv.lang; } else u.lang = "en-IN";
      var kid = R.role === "kid", el = R.role === "elder", fem = R.kind === "woman" || R.kind === "girl";
      u.pitch = Math.max(0.1, Math.min(2, (kid ? 1.5 : (fem ? 1.12 : 0.88)) + ((R.seed % 7) - 3) * 0.03 - (el ? 0.08 : 0)));
      u.rate = el ? 0.86 : (kid ? 1.05 : 0.97);
      u.volume = vol;
      u.onstart = function () { R.mouthUntil = now() + 30; };
      u.onend = u.onerror = function () { R.mouthUntil = now(); };
      speechSynthesis.speak(u);
      setTimeout(function () { if (R.mouthUntil > now() + dur * 2) R.mouthUntil = now(); }, dur * 2500);
    } catch (e) {}
    return dur;
  }
  function cycleVoices() {
    voiceMode = voiceMode === "talk" ? "all" : (voiceMode === "all" ? "off" : "talk");
    try { localStorage.setItem("lvs-voices", voiceMode); } catch (e) {}
    if (voiceMode === "off" && window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) {}
    return voiceMode;
  }
  function voiceLabel() { return { talk: "🔊 Voices: talking to you", all: "🔊 Voices: everyone nearby", off: "🔇 Voices off" }[voiceMode]; }

  /* ================= who is who ================= */
  function fem(R) { return R.kind === "woman" || R.kind === "girl"; }
  function call(R, O) {          // what R calls O out loud
    if (R.family !== O.family) {
      if (O.role === "kid") return "beta";
      if (O.role === "elder") return fem(O) ? "Aunty" : "Uncle";
      if (R.role === "kid") return fem(O) ? "Aunty" : "Uncle";
      return fem(O) ? O.first + " ji" : O.first + " bhai";
    }
    if (R.role === "kid") return O.role === "adult" ? (fem(O) ? "Mummy" : "Papa") : (O.role === "elder" ? (fem(O) ? "Dadi" : "Dadaji") : O.first);
    if (O.role === "kid") return Math.random() < 0.5 ? O.first : "beta";
    if (R.role === "adult" && O.role === "elder") return fem(O) ? "Mummyji" : "Papaji";
    return O.first;
  }
  function relation(R, O) {      // "my wife", "my son"...
    if (R.role === "kid") {
      if (O.role === "kid") return fem(O) ? "my sister" : "my brother";
      if (O.role === "adult") return fem(O) ? "my mummy" : "my papa";
      return fem(O) ? "my dadi" : "my dadaji";
    }
    if (O.role === "kid") return R.role === "elder" ? (fem(O) ? "my granddaughter" : "my grandson") : (fem(O) ? "my daughter" : "my son");
    if (R.role === O.role) return fem(O) ? "my wife" : "my husband";
    if (R.role === "adult") return fem(O) ? "my mother" : "my father";
    return fem(O) ? "my daughter-in-law" : "my son";
  }
  function he(O) { return fem(O) ? "she" : "he"; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  var SHOP_NAME = { grocery: "kirana store", cafe: "café", clothes: "clothes shop", pharmacy: "pharmacy", bakery: "bakery" };
  function jobDesc(R) {
    var k = R.job.kind;
    if (k === "shopkeeper") return "I run the " + (R.job.place.label || SHOP_NAME[R.job.place.shop] || "shop").toLowerCase();
    if (k === "doctor") return "I'm a doctor at the hospital";
    if (k === "teacher") return "I teach at the school";
    if (k === "motorist") return "I drive my own car about — fares, deliveries, whatever pays";
    if (k === "busdriver") return "I drive the " + (R.job.place.label || "bus");
    if (k === "driver") return "I drive an auto-rickshaw";
    if (R.job.veh !== undefined) return "I'm a constable, on patrol in the police jeep";
    return "I'm a constable at the police station";
  }
  function fmt(h) { h = (h + 24) % 24; var hh = Math.floor(h), mm = Math.round((h - hh) * 60); if (mm === 60) { hh++; mm = 0; } var ap = hh >= 12 ? "pm" : "am", h12 = hh % 12 || 12; return h12 + (mm ? ":" + (mm < 10 ? "0" : "") + mm : "") + " " + ap; }
  var NEXT_TXT = { sleep: "go to bed", nap: "have a little rest", bath: "have my bath", wash: "wash up", cook: "start cooking", eat: "eat",
    tv: "watch some TV", study: "do my homework", idle: "relax at home", school: "go to school", park: "go to the park", play: "go and play in the park",
    errand: "go shopping", visit: "visit friends", work: "go to work" };
  function nextAct(R) {
    var h = hour(), a = P._wanted(R, h);
    for (var s = 1; s < 200; s++) {
      var t = h + s / 12, b = P._wanted(R, t % 24);
      if (b !== a) return { at: t, act: b };
    }
    return null;
  }

  /* ================= ambient conversations ================= */
  var FOOD = ["dal chawal", "rajma chawal", "aloo paratha", "chole", "fish curry", "sambar rice", "paneer sabzi", "khichdi", "biryani", "poha"];
  var BREAKFAST = ["poha", "upma", "idli", "paratha", "bread omelette", "dosa"];
  function scriptFor(G) {
    var M = G.members, h = hour(), acts = {}, i;
    M.forEach(function (R) { acts[R.act] = (acts[R.act] || []).concat([R]); });
    var fam = M.every(function (R) { return R.family === M[0].family; }) ? M[0].family : null;
    var kids = M.filter(function (R) { return R.role === "kid"; }), grown = M.filter(function (R) { return R.role !== "kid"; });
    var a = M[0], b = M[1];
    function pair(x, y) { a = x; b = y; }
    // school: the teacher and the class
    var teacher = M.filter(function (R) { return R.act === "work" && R.job && R.job.kind === "teacher"; })[0];
    if (teacher && kids.length) {
      var k = rnd(kids), n = 2 + Math.floor(Math.random() * 7), m = 2 + Math.floor(Math.random() * 7);
      return rnd([
        [[teacher, "Open your books to page " + (10 + Math.floor(Math.random() * 80)) + ", please."], [k, "Yes, ma'am!"]],
        [[teacher, "Who can tell me what " + n + " times " + m + " is?"], [k, n * m + "!"], [teacher, "Very good, " + k.first + "!"]],
        [[teacher, "Silence, please! No talking in class."]],
        [[teacher, "Write this down: the Earth goes around the Sun once a year."], [k, "Ma'am, then why is it hot only in May?"]],
        [[k, "Ma'am, may I drink some water?"], [teacher, "Quickly, then back to your seat."]],
        [[teacher, "Tomorrow we have a spelling test. Revise at home!"], [k, "Oh no..."]]
      ]);
    }
    // shop: a customer and the shopkeeper
    var keeper = M.filter(function (R) { return R.act === "work" && R.job && R.job.kind === "shopkeeper"; })[0];
    var buyer = M.filter(function (R) { return R.act === "errand"; })[0] || M.filter(function (R) { return R.act !== "work"; })[0];
    if (keeper && buyer) {
      var kind = keeper.job.place.shop, c1 = call(buyer, keeper), c2 = fem(buyer) ? "madam" : "sir";
      var S = {
        grocery: [[[buyer, "One kilo rice and half a kilo of toor dal, please."], [keeper, "Here you are, " + c2 + ". That's ₹140."], [buyer, "So costly! Give me some coriander free, at least."], [keeper, "For you, always!"]],
          [[buyer, "Are the tomatoes fresh, " + c1 + "?"], [keeper, "Came this morning from the market!"]],
          [[keeper, "Anything else, " + c2 + "? Sugar, tea, biscuits?"], [buyer, "Just a packet of Parle-G."]]],
        cafe: [[[buyer, "One cutting chai and a samosa, please."], [keeper, "Coming right up!"]], [[keeper, "Filter coffee today, " + c2 + "?"], [buyer, "Yes, strong, less sugar."]]],
        bakery: [[[buyer, "Is the pav fresh?"], [keeper, "Baked at five this morning, " + c2 + "!"]], [[buyer, "Half a dozen nankhatai, please."], [keeper, "Shall I pack some rusk also?"]]],
        pharmacy: [[[buyer, "Something for a headache, please."], [keeper, "Take this after food, twice a day."]], [[buyer, "Do you have cough syrup?"], [keeper, "Yes. Is it for a child or an adult?"]]],
        clothes: [[[buyer, "Do you have this kurta in blue?"], [keeper, "Let me check in the back, " + c2 + "."]], [[keeper, "This colour will really suit you!"], [buyer, "How much is it?"], [keeper, "₹899, but for you ₹799."]]]
      };
      return rnd(S[kind] || S.grocery);
    }
    // two at work together
    var workers = M.filter(function (R) { return R.act === "work"; });
    if (workers.length >= 2 && workers[0].job.kind === workers[1].job.kind) {
      var w1 = workers[0], w2 = workers[1];
      if (w1.job.kind === "doctor") return rnd([[[w1, "The patient in bed three needs a check-up."], [w2, "I'll go now."]], [[w2, "So many fever cases this week."], [w1, "It's the weather. Tell people to drink boiled water."]]]);
      if (w1.job.kind === "police") return rnd([[[w1, "Anything to report?"], [w2, "All quiet on the main road."]], [[w2, "Did you see that car speeding?"], [w1, "If it comes again, we'll stop it."]]]);
      return rnd([[[w1, "Chai break?"], [w2, "Five minutes, then back to work."]]]);
    }
    if (grown.length + kids.length < 2) return null;
    var A = M[0].act;
    var parent = grown.filter(function (R) { return R.role === "adult"; })[0], elder = grown.filter(function (R) { return R.role === "elder"; })[0];
    var kid = kids[0], kid2 = kids[1];
    var spouse2 = grown.filter(function (R) { return R.role === (grown[0] && grown[0].role) && R !== grown[0]; })[0];
    var cook = M.filter(function (R) { return R.act === "cook"; })[0];
    var opts = [];
    if (fam) {
      if (acts.eat && acts.eat.length >= 2) {
        var food = h < 10 ? rnd(BREAKFAST) : rnd(FOOD);
        if (kid && parent) {
          opts.push([[parent, "Eat properly, " + call(parent, kid) + ". No leaving the vegetables."], [kid, "But " + call(kid, parent) + ", I don't like bhindi!"], [parent, "Finish it, then you can have something sweet."]]);
          if (h < 10) opts.push([[parent, "Hurry up, " + call(parent, kid) + ", the school bus won't wait!"], [kid, "Coming, coming!"]]);
          else opts.push([[kid, call(kid, parent) + ", can we go to the beach on Sunday?"], [parent, "If your homework is done, then yes."]]);
          opts.push([[kid, "Today in school " + (Math.random() < 0.5 ? "I got a star for drawing!" : "we learnt about dinosaurs!")], [parent, "Wah! Very good."]]);
        }
        if (elder && kid) opts.push([[elder, "When I was your age, we walked five kilometres to school."], [kid, "Every day, " + call(kid, elder) + "?"], [elder, "Every single day!"]]);
        if (grown.length >= 2) {
          var g1 = grown[0], g2 = grown[1], ck = M.filter(function (R) { return R === R.family.cook; })[0] || g2;
          var other = ck === g1 ? g2 : g1;
          opts.push([[other, "The " + food + " is very tasty today."], [ck, "There's more, take some."]]);
          if (h < 10 && other.job) opts.push([[other, "I'm getting late for work!"], [ck, "Take your tiffin, it's on the table."]]);
          opts.push([[g1, "Did you pay the electricity bill?"], [g2, "Yes, yes, yesterday itself."]]);
        }
      }
      if (acts.tv && acts.tv.length >= 2) {
        if (kid && grown.length) opts.push([[kid, "Can I watch cartoons, please?"], [grown[0], h > 20 ? "No, it's bedtime soon." : "Half an hour, then homework."]]);
        if (grown.length >= 2) {
          opts.push([[grown[0], "Change the channel, the cricket match has started!"], [grown[1], "No, my serial is on!"]]);
          opts.push([[grown[0], "Who is winning?"], [grown[1], "India needs " + (20 + Math.floor(Math.random() * 30)) + " runs off three overs."], [grown[0], "Arre, tension!"]]);
          opts.push([[grown[0], "Did you see the news? Prices are up again."], [grown[1], "Everything is so costly these days."]]);
        }
        if (kid && kid2) opts.push([[kid, "Give me the remote!"], [kid2, "I had it first!"]]);
        if (h > 20.4 && kid && parent) opts.push([[parent, call(parent, kid) + ", brush your teeth and go to bed."], [kid, "Five more minutes, please!"]]);
      }
      if (cook && M.length >= 2) {
        var o2 = M.filter(function (R) { return R !== cook; })[0];
        var what = h < 10 ? rnd(BREAKFAST) : rnd(FOOD);
        opts.push([[o2, "What's cooking? It smells so good!"], [cook, cap(what) + ". Ready in ten minutes."]]);
        if (o2.role === "kid") opts.push([[o2, "I'm hungry!"], [cook, "Wait, beta, it's still hot."]]);
        else opts.push([[cook, "Can you cut the onions for me?"], [o2, "Okay, okay. Where's the knife?"]]);
      }
      if (acts.study && grown.length) opts.push([[grown[0], "Show me your homework."], [acts.study[0], "It's maths, it's so hard!"], [grown[0], "Let's do it together."]]);
      if (acts.idle && acts.idle.length >= 2 && h < 12) opts.push([[acts.idle[0], "Have you seen my keys?"], [acts.idle[1], "On the table, where you left them."]]);
    }
    if (A === "visit" || acts.visit) {
      var vis = (acts.visit || [])[0], host = M.filter(function (R) { return R.act !== "visit"; })[0] || M[1];
      if (vis && host) {
        opts.push([[host, "Come in, come in! Will you have some tea?"], [vis, "Just half a cup, thank you."]]);
        opts.push([[vis, "Your house looks so nice and clean!"], [host, "Arre, nothing special. Sit, sit."]]);
      } else if (acts.visit && acts.visit.length >= 2) opts.push([[acts.visit[0], "How is your family?"], [acts.visit[1], "All good, by God's grace."]]);
    }
    if (acts.park && acts.park.length >= 2) {
      var p1 = acts.park[0], p2 = acts.park[1];
      opts.push([[p1, "Lovely weather today, " + call(p1, p2) + "."], [p2, "Yes, but it may rain in the evening."]]);
      opts.push([[p1, "My knees are hurting again."], [p2, "Try yoga in the morning. It helped me a lot."]]);
      opts.push([[p1, "How are the grandchildren?"], [p2, "Very naughty, but very sweet!"]]);
      opts.push([[p1, "Did you hear? A new sweet shop is opening on the main road."], [p2, "Then we must go together!"]]);
    }
    if (acts.play && acts.play.length >= 2) {
      var q1 = acts.play[0], q2 = acts.play[1];
      opts.push([[q1, "You're it, " + q2.first + "!"], [q2, "Can't catch me!"]]);
      opts.push([[q1, "Let's play cricket!"], [q2, "Okay, but I'm batting first!"]]);
      opts.push([[q1, "Race you to the tree!"], [q2, "Ready, steady, go!"]]);
      opts.push([[q2, "My papa got me a new ball!"], [q1, "Can I try?"]]);
    }
    if (!opts.length && grown.length >= 2) opts.push([[grown[0], "Kya haal hai?"], [grown[1], "All fine. And you?"]]);
    return opts.length ? rnd(opts) : null;
  }
  function busy(R) { return R.ctl || R.talk || R.convo || (R.lie && R.state === "stay") || R.bathing; }
  function scan() {
    var p = st.player, near = [];
    P.residents().forEach(function (R) {
      if (!R.root || !R.root.visible || R.state !== "stay" || busy(R)) return;
      var d = Math.hypot(R.x - p.x, R.z - p.z);
      if (d < 26) near.push(R);
    });
    var used = {};
    near.forEach(function (R) {
      if (used[R.id] || (R.chatCD || 0) > now()) return;
      var radius = R.act === "work" && R.job && R.job.kind === "teacher" ? 11 : 3.3;
      var G = [R];
      near.forEach(function (O) {
        if (O === R || used[O.id] || (O.chatCD || 0) > now()) return;
        if (O.inside !== R.inside) return;
        if (Math.hypot(O.x - R.x, O.z - R.z) < radius) G.push(O);
      });
      // a shopkeeper with no customer calls out to you
      if (G.length === 1 && R.act === "work" && R.job.kind === "shopkeeper" && Math.hypot(R.x - p.x, R.z - p.z) < 6 && Math.random() < 0.5) {
        var sh = R.job.place.shop;
        var call1 = { grocery: "Aaiye, aaiye! Fresh vegetables, best price!", cafe: "Hot chai, hot samosa! Come, sit!", bakery: "Fresh pav, just out of the oven!",
          pharmacy: "Need anything? Just ask.", clothes: "New stock has come! Have a look!" }[sh] || "Come in, have a look!";
        start([[R, call1]], [R]); used[R.id] = 1; return;
      }
      if (G.length < 2 || Math.random() < 0.35) { R.chatCD = now() + 3 + Math.random() * 5; return; }
      G.forEach(function (O) { used[O.id] = 1; });
      var lines2 = scriptFor({ members: G });
      if (lines2) start(lines2, G);
      else G.forEach(function (O) { O.chatCD = now() + 10; });
    });
  }
  function start(script, members) {
    var key = members.map(function (R) { return R.id; }).join("-");
    groups[key] = { script: script, i: 0, t: 0.2, members: members };
    members.forEach(function (R) { R.convo = key; });
  }
  function stepGroups(dt) {
    Object.keys(groups).forEach(function (key) {
      var G = groups[key];
      var broken = G.members.some(function (R) { return R.convo !== key || R.state !== "stay" || R.talk; });
      if (broken || !G.members.every(function (R) { return R.root; })) return end(key);
      G.t -= dt;
      if (G.t > 0) return;
      if (G.i >= G.script.length) return end(key);
      var ln = G.script[G.i++], R = ln[0], text = ln[1];
      heard(R, text, G.members);
      var gx = LVS.Gestures && LVS.Gestures.forLine(text); if (gx) LVS.Gestures.play(R, gx);     // 🎭 hands while talking
      var d = Math.hypot(R.x - st.player.x, R.z - st.player.z);
      var dur = d < 7 ? say(R, text, false) : (R.mouthUntil = now() + Math.max(1.4, text.length * 0.062 + 0.5)) - now();
      bubble(R, text, dur + 0.4);
      G.members.forEach(function (O) { if (O !== R) { O.lookAt = R; O.lookUntil = now() + dur + 0.8; } });
      var nxt = G.script[G.i];
      R.lookAt = nxt ? nxt[0] : G.members.filter(function (O) { return O !== R; })[0];
      R.lookUntil = now() + dur + 0.8;
      if (R.lookAt === R) R.lookAt = null;
      G.t = dur + 0.35;
    });
    function end(key) {
      var G = groups[key]; delete groups[key];
      G.members.forEach(function (R) { if (R.convo === key) R.convo = null; R.chatCD = now() + 14 + Math.random() * 22; });
    }
  }

  /* ================= speech bubbles ================= */
  // AI residents within earshot remember what was said (js/06k-brain.js)
  function heard(R, text, to) {
    if (!LVS.Brain || !LVS.Brain.note || !R) return;
    var who = to && to.length ? to.filter(function (O) { return O !== R; }).map(function (O) { return O.first; }).join(" and ") : "";
    LVS.Brain.note("say", R.name + (who ? " said to " + who : " said") + ': "' + text + '"', R.x, R.z, { r: 9, by: R });
  }
  function bubble(R, text, dur) {
    lines = lines.filter(function (l) { return l.R !== R; });
    lines.push({ R: R, text: text, until: now() + dur });
  }
  function drawBubbles() {
    while (bubbleEls.length < 6) {
      var el = document.createElement("div");
      el.className = "lvs-say";
      el.style.cssText = "position:fixed;left:0;top:0;z-index:1500;pointer-events:none;max-width:210px;background:#fffdf7;color:#1d1b24;" +
        "border-radius:12px;padding:5px 9px;font:500 12px/1.3 system-ui;box-shadow:0 2px 8px rgba(0,0,0,.35);transform:translate(-50%,-100%);display:none;";
      el.innerHTML = '<div class="n" style="font:700 10px system-ui;color:#a03a62;margin-bottom:1px"></div><div class="t"></div>' +
        '<div style="position:absolute;left:50%;bottom:-6px;margin-left:-6px;width:0;height:0;border:6px solid transparent;border-bottom:0;border-top-color:#fffdf7"></div>';
      document.body.appendChild(el); bubbleEls.push(el);
    }
    var t = now(), p = st.player;
    lines = lines.filter(function (l) { return l.until > t; });
    var vis = lines.filter(function (l) { return l.R.root && l.R.root.visible && (!convo || l.R !== convo.R); })
      .map(function (l) { return { l: l, d: Math.hypot(l.R.x - p.x, l.R.z - p.z) }; })
      .sort(function (a, b) { return a.d - b.d; });
    var W = window.innerWidth, H = window.innerHeight;
    for (var i = 0; i < bubbleEls.length; i++) {
      var el = bubbleEls[i], v = vis[i];
      if (!v) { el.style.display = "none"; continue; }
      var R = v.l.R;
      V.set(R.x, R.y + (R.lie ? 0.5 : headH(R) + 0.32), R.z).project(st.camera);
      if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1) { el.style.display = "none"; continue; }
      el.style.display = "block";
      el.style.left = ((V.x + 1) / 2 * W) + "px"; el.style.top = ((1 - V.y) / 2 * H - 4) + "px";
      el.style.opacity = v.d > 18 ? 0.75 : 1;
      if (el._text !== v.l.text) { el._text = v.l.text; el.querySelector(".n").textContent = R.first; el.querySelector(".t").textContent = v.l.text; }
    }
  }

  /* ================= talking to the player ================= */
  function candidate() {
    var p = st.player;
    if (p.inVehicle || convo) return null;
    var best = null, bd = 2.4;
    P.residents().forEach(function (R) {
      if (!R.root || !R.root.visible || (R.lie && R.state === "stay") || R.bathing || R.ctl) return;
      var d = Math.hypot(R.x - p.x, R.z - p.z);
      if (d < bd) { bd = d; best = R; }
    });
    return best;
  }
  function greeting(R) {
    var h = hour(), hi = h < 12 ? "Good morning" : (h < 17 ? "Good afternoon" : "Good evening");
    R.met = (R.met || 0) + 1;
    if (R.role === "kid") {
      if (R.act === "school" && R.state === "stay") return "Shh! Ma'am will scold me if I talk in class!";
      return R.met > 1 ? "Hi again! Do you want to play?" : rnd(["Hi! I'm " + R.first + ". Who are you?", "Hello! I'm " + R.first + ". Are you new here?"]);
    }
    if (R.met > 1) return rnd(["Oh, hello again!", hi + "! Back so soon?", "Arre, you again! " + hi + "."]);
    var where = R.family.home.label ? " I live at " + R.family.home.label + "." : "";
    var intro = R.role === "elder" ? "Namaste, beta. I'm " + R.first + "." : rnd(["Namaste!", hi + "!"]) + " I'm " + R.name + ".";
    if (R.act === "work" && R.state === "stay") return intro + " " + jobDesc(R) + ". How can I help you?";
    return intro + where;
  }
  function howAreYou(R) {
    var h = hour(), A = R.act;
    if (R.role === "kid") {
      if (A === "school") return "I'm okay. But maths is boring!";
      if (A === "play") return "Super! We're playing. Do you want to join?";
      if (A === "study") return "Bored! I have so much homework.";
      if (h > 20) return "Sleepy... but I don't want to go to bed!";
      return rnd(["I'm good! I got a star today.", "Hungry! When is dinner?", "Fine. My brother keeps teasing me."]);
    }
    if (A === "work") {
      var k = R.job.kind;
      if (k === "shopkeeper") return rnd(["Business is a little slow today, but what to do.", "Very busy! Everyone needs something today."]);
      if (k === "doctor") return rnd(["A long day, so many patients. Drink plenty of water, okay?", "Busy, but good. Everyone is recovering well."]);
      if (k === "teacher") return rnd(["The children are very naughty today!", "Good! The class did well in the test."]);
      return rnd(["All quiet today. Stay out of trouble, okay?", "On duty. Everything is under control."]);
    }
    if (A === "cook") return "Busy! The dal won't cook itself.";
    if (h > 21 || h < 6.5) return "A bit sleepy, it's late!";
    if (A === "park") return R.role === "elder" ? "Fit and fine! A walk every day keeps the doctor away." : "Very good. It's so nice in the park.";
    if (A === "errand") return "Fine, fine. Just picking up a few things.";
    if (A === "nap") return "I was just going to rest a little.";
    return rnd(["I'm well, thank you. And you?", "All good, by God's grace.", "Fine! Just relaxing at home."]);
  }
  function doingNow(R) {
    var A = R.act, h = hour(), nx = nextAct(R);
    var s;
    if (A === "work") s = jobDesc(R).replace(/^I /, "I ").replace("I run", "I'm minding").replace("I'm a doctor at", "I'm on duty at").replace("I teach at", "I'm teaching at").replace("I'm a constable at", "I'm on duty at") + ".";
    else if (A === "cook") s = "Cooking " + (h < 10 ? rnd(BREAKFAST) : rnd(FOOD)) + " for the family.";
    else if (A === "eat") s = "Eating! Come, have something with us.";
    else if (A === "tv") s = R.role === "kid" ? "Watching cartoons!" : rnd(["Watching the news.", "Watching my serial. Don't tell me what happens!", "Watching the cricket match."]);
    else if (A === "study") s = "Homework. " + rnd(["Maths.", "English spellings.", "Science, about plants."]);
    else if (A === "school") s = "I'm in class!";
    else if (A === "play") s = "Playing tag with my friends!";
    else if (A === "park") s = "Taking a walk in the park.";
    else if (A === "errand") s = R.then && R.then.shop ? "Shopping at the " + (R.then.shop.label || "shop").toLowerCase() + "." : "Going to the shops.";
    else if (A === "visit") s = R.then && R.then.friend ? "Visiting the " + R.then.friend.surname + " family." : "Visiting friends.";
    else if (A === "nap") s = "Resting a little after lunch.";
    else if (A === "wash") s = "Washing up!";
    else s = "Nothing much, just relaxing at home.";
    if (R.state === "walk" && A !== "work") s = "On my way. " + s;
    if (nx && nx.at - h < 10) s += " At " + fmt(nx.at) + " I'll " + NEXT_TXT[nx.act] + ".";
    return s;
  }
  function familyTalk(R) {
    var others = R.family.members.filter(function (O) { return O !== R; });
    if (!others.length) return "It's just me.";
    var parts = others.map(function (O) {
      var s = cap(relation(R, O)) + " " + (/^(Dadaji|Nanaji|Bapuji|Dadiji|Naniji|Aaji)$/.test(O.first) ? "" : O.first + " ");
      s += O.job ? "— " + (O.job.kind === "shopkeeper" ? he(O) + " runs the " + (O.job.place.label || "shop").toLowerCase() : O.job.kind === "doctor" ? he(O) + "'s a doctor" : O.job.kind === "teacher" ? he(O) + " teaches at the school" : he(O) + "'s in the police") + ". Right now " + he(O) + "'s " + (O.doing || "around") + "."
        : "is " + (O.doing || "at home") + " right now.";
      return s.replace(/\s+/g, " ").replace(" —", ",");
    });
    var lead = R.role === "kid" ? "" : "We are " + R.family.members.length + " at home, the " + R.family.surname + " family. ";
    return lead + parts.join(" ");
  }
  var WHERE = [["hospital", "The hospital"], ["school", "The school"], ["police", "The police station"], ["park", "The park"],
    ["shop:grocery", "The kirana store"], ["shop:cafe", "The café"], ["shop:bakery", "The bakery"], ["shop:pharmacy", "The pharmacy"], ["shop:clothes", "The clothes shop"]];
  function directions(R, key) {
    var p = st.player, parts = key.split(":"), places = LVS.City.places().filter(function (q) { return q.kind === parts[0] && (!parts[1] || q.shop === parts[1]); });
    if (!places.length) return "Hmm, I don't think we have one around here.";
    places.sort(function (a, b) { return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z); });
    var pl = places[0], name = WHERE.filter(function (w) { return w[0] === key; })[0][1];
    var d = Math.hypot(pl.x - p.x, pl.z - p.z);
    if (LVS.City.buildingAt(p.x, p.z) === pl.building) return "You're already here!";
    var path = P._streetPath(p.x, p.z, pl.x, pl.z) || [], len = 0, px = p.x, pz = p.z, first = null;
    path.forEach(function (q) { var l = Math.hypot(q.x - px, q.z - pz); len += l; px = q.x; pz = q.z; if (!first && len > 6) first = q; });
    len += Math.hypot(pl.x - px, pl.z - pz);
    if (!first) first = { x: pl.x, z: pl.z };
    var dist = Math.max(d, len), dtxt = dist < 40 ? "just a few steps from here" : "about " + (Math.round(dist / 10) * 10) + " metres";
    var fwd = st.camYaw + Math.PI, g = Math.atan2(first.x - p.x, first.z - p.z), rel = Math.atan2(Math.sin(g - fwd), Math.cos(g - fwd));
    var turn = Math.abs(rel) < 0.6 ? "straight ahead" : (Math.abs(rel) > 2.4 ? "back the way you're facing" : (rel < 0 ? "to your right" : "to your left"));
    var label = pl.label && parts[0] === "shop" ? " — " + pl.label : "";
    return name + label + "? It's " + dtxt + ". Head " + turn + " and follow the footpath" + (dist > 60 ? "; you can't miss it." : ".");
  }
  function sells(R) {
    return { grocery: "Rice, dal, atta, oil, spices, soap... everything for the house!", cafe: "Chai, filter coffee, samosa, vada pav. Everything fresh!",
      bakery: "Pav, bread, cakes, nankhatai and khari biscuits.", pharmacy: "Medicines, bandages, and good advice for free.",
      clothes: "Kurtas, sarees, shirts, and school uniforms too." }[R.job.place.shop] || "A bit of everything!";
  }
  function menu() {
    var R = convo.R, o = [];
    if (convo.sub === "where") {
      WHERE.forEach(function (w) { o.push([w[1].replace(/^The /, ""), function () { convo.sub = null; reply(directions(R, w[0])); }]); });
      o.push(["Back", function () { convo.sub = null; render(); }]);
      return o;
    }
    o.push(["How are you?", function () { reply(howAreYou(R)); }]);
    o.push(["What are you doing?", function () { reply(doingNow(R)); }]);
    o.push(["Tell me about your family.", function () { reply(familyTalk(R)); }]);
    if (R.act === "work" && R.job && R.job.kind === "shopkeeper" && R.state === "stay") o.push(["What do you sell?", function () { reply(sells(R)); }]);
    o.push(["Where is…?", function () { convo.sub = "where"; reply(R.role === "elder" ? "Where do you want to go, beta?" : "Where do you want to go?"); }]);
    o.push(["Goodbye.", function () { var t = R.role === "kid" ? "Bye bye!" : rnd(["Okay, take care!", "Chalo, see you!", "Bye! Come again."]); reply(t); convo.closing = now() + Math.min(2.5, t.length * 0.07 + 0.8); }]);
    return o;
  }
  function reply(text) { if (!convo) return; convo.text = text; heard(convo.R, text.replace(/\s+/g, " ").slice(0, 160), [convo.R, { first: "{you}" }]); say(convo.R, text, true); render(); }

  /* ---- 🤖 an AI brain's conversation (js/06k-brain.js): you type or say
     anything, they answer in character, in their own voice ---- */
  function aiTurn(said) {
    var c = convo; if (!c) return;
    var R = c.R, B = LVS.Brain;
    c.wait = true; c.you = said || ""; c.sugg = []; c.thought = ""; c.leaving = null; render();
    B.audio();                                   // (unlocks sound on phones: this runs from a tap)
    B.meet(R).then(function () {
      if (!R.brain) throw new Error(B.lastError() || "no personality");
      return B.chat(R, said);
    }).then(function (o) {
      if (convo !== c) return;
      c.wait = false; c.text = o.say; c.sugg = o.replies; c.mood = o.mood; c.thought = o.thought;
      heard(R, o.say, [R, { first: "{you}" }]);
      aiVoice(R, o.say); render(); aiAction(c, o.action, o);
      if (o.move && LVS.Gestures) LVS.Gestures.play(R, o.move, { with: "player" });         // 🎭 (js/06m-gestures.js)
    }).catch(function (e) {
      if (convo !== c) return;
      c.wait = false; c.ai = false; c.err = (e && e.message) || String(e);
      reply(said ? howAreYou(R) : greeting(R));
    });
  }
  // their line, spoken; the talk stays open until it has been said (convo.voiceUntil)
  function aiVoice(R, text) {
    var est = Math.max(1.4, text.length * 0.062 + 0.5), c = convo;
    R.mouthUntil = now() + est;
    if (c) c.voiceUntil = now() + est + 0.4;
    if (voiceMode === "off") return;
    if (c) c.voiceUntil = now() + 25;                       // waiting for the voice model (25 s at most)
    LVS.Brain.speak(R, text).then(function (d) {
      R.mouthUntil = now() + d;
      if (c) c.voiceUntil = now() + d + 0.5;
    }, function () {
      var d2 = say(R, text, true);
      if (c) c.voiceUntil = now() + Math.max(d2, est) + 0.5;
    });
  }
  // an AI talk may end once nothing is pending and their last line has been spoken
  function aiDone(c) { return !c.wait && !(c.voiceUntil > now()); }
  function aiAction(c, a, o) {
    var R = c.R, after = null;
    if (a === "leave") after = function () {};
    if (a === "go_home") after = function () { try { P.begin(R, "tv", false); } catch (e) {} };
    if (a === "fight") after = function () { if (LVS.Fight && LVS.Fight.provoke) LVS.Fight.provoke(R); };
    if (a === "run_away") after = function () { if (LVS.Fight && LVS.Fight.flee) LVS.Fight.flee(R); };
    if (a === "change_clothes") after = function () { LVS.Brain.dressFor(R, o && o.outfit); };
    if (a === "undress" || a === "get_dressed") {   // 🧺 (js/06k-brain.js comfort; the code checks it, not the model)
      if (a === "undress" && LVS.Brain.mayUndress && LVS.Brain.mayUndress(R) && P.undress && P.undress(R)) R.undressedMin = P.clock.day * 1440 + P.clock.min;
      if (a === "get_dressed" && P.dress) P.dress(R);
      return;
    }
    if (a === "call_police") {                   // they phone the police, and can still give you a piece of their mind
      st.wanted = Math.max(st.wanted || 0, 1); st.wantedTimer = 0;
      if (window.showToast) window.showToast("📞 " + R.first + " called the police on you!", 2400);
      return;
    }
    if (!after) return;
    if (a === "fight") { c.after = after; c.closing = now() + 0.8; return; }   // (after their line is spoken: aiDone)
    // walking off (shocked, disgusted, fed up …): the box stays open a few seconds after their line,
    // so you can still answer; say something and they listen (and decide again)
    c.leaving = { after: after, a: a, at: null };
    render();
  }
  function aiSend(text) {
    text = String(text || "").trim().slice(0, 300);
    if (!text || !convo || convo.wait || convo.closing) return;
    if (LVS.Face && LVS.Face.speak && st.player && st.player.rig) LVS.Face.speak(st.player.rig, Math.max(0.9, text.length * 0.065));
    if (LVS.Brain.note) LVS.Brain.note("say", "{you} said to " + convo.R.name + ': "' + text + '"', st.player.x, st.player.z, { r: 9, skip: [convo.R] });
    aiTurn(text);
  }
  var recog = null;
  function listen() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR || !convo) return;
    try {
      recog = new SR(); recog.lang = "en-IN"; recog.interimResults = false; recog.maxAlternatives = 1;
      recog.onresult = function (ev) { var t = ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript; if (t) aiSend(t); };
      recog.onend = function () { recog = null; render(); };
      recog.start(); render();
    } catch (e) { recog = null; }
  }
  function render() {
    if (!box) {
      box = document.createElement("div");
      box.id = "talk-box";
      box.style.cssText = "position:fixed;left:50%;bottom:56px;transform:translateX(-50%);width:min(560px,94vw);z-index:2100;background:rgba(18,16,28,0.93);" +
        "color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:16px;padding:12px 14px;font:13px/1.4 system-ui;";
      document.body.appendChild(box);
      box.addEventListener("click", function (e) {
        var b = e.target.closest("[data-o]"); if (b && convo) { pickOpt(+b.dataset.o); return; }
        var a = e.target.closest("[data-ai]"); if (!a || !convo) return;
        var k = a.dataset.ai;
        if (k === "send") { var inp = box.querySelector("#talk-in"); aiSend(inp && inp.value); }
        else if (k === "mic") listen();
        else if (k === "bye") { LVS.Audio.click(); aiSend("Goodbye!"); convo.closing = now() + 0.8; convo.closeBy = now() + 40; }
        else if (k === "s") aiSend(a.dataset.t);
      });
      box.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.id === "talk-in") { e.preventDefault(); aiSend(e.target.value); } });
    }
    if (!convo) { box.style.display = "none"; return; }
    if (convo.ai) { renderAI(); return; }
    var R = convo.R, opts = convo.opts = menu();
    var role = R.job ? R.job.kind : (R.role === "kid" ? (R.kind === "boy" ? "boy" : "girl") : (R.role === "elder" ? "grandparent" : "homemaker"));
    var h = '<div style="font:700 13px system-ui;color:#ffb3cf">' + esc(R.name) + ' <span style="font-weight:400;opacity:.65">· ' + role + ' · ' + esc(R.doing || "") + '</span></div>' +
      '<div style="margin:6px 0 9px;font-size:14px">“' + esc(convo.text) + '”</div><div style="display:flex;flex-wrap:wrap;gap:6px">';
    opts.forEach(function (o, i) {
      h += '<button type="button" data-o="' + i + '" style="background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:12px;padding:5px 10px;font:12px system-ui;cursor:pointer">' +
        (i < 9 ? '<b style="opacity:.6">' + (i + 1) + '</b> ' : '') + esc(o[0]) + '</button>';
    });
    box.innerHTML = h + '</div>';
    box.style.display = "block";
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function renderAI() {
    var c = convo, R = c.R, b = R.brain;
    var keepIn = box.querySelector("#talk-in"), typed = keepIn && document.activeElement === keepIn ? keepIn.value : "";
    var bt = "background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:12px;padding:5px 10px;font:12px system-ui;cursor:pointer";
    var h = '<div style="font:700 13px system-ui;color:#ffb3cf">🤖 ' + esc(R.name) + ' <span style="font-weight:400;opacity:.65">· ' + esc(R.doing || "") +
      (b && b.traits.length ? ' · ' + esc(b.traits.slice(0, 3).join(", ")) : '') + (c.mood ? ' · ' + esc(c.mood) : '') + '</span></div>' +
      (c.you ? '<div style="opacity:.6;font-size:12px;margin-top:4px">You: “' + esc(c.you) + '”</div>' : '') +
      '<div style="margin:6px 0 8px;font-size:14px">' + (c.wait ? '<span style="opacity:.7">' + (b ? "…" : "🤖 getting to know " + esc(R.first) + "…") + '</span>' : '“' + esc(c.text) + '”') + '</div>' +
      (!c.wait && c.thought ? '<div style="margin:-4px 0 8px;font-size:12px;font-style:italic;opacity:.6">💭 ' + esc(c.thought) + '</div>' : '') +
      (c.leaving && !c.wait ? '<div style="margin:-2px 0 8px;font-size:12px;color:#ffcf7a">🚶 ' + esc(R.first) + ' is ' + ({ run_away: "about to run off", go_home: "about to head home", change_clothes: "about to go and change" }[c.leaving.a] || "about to walk off") + ' — say something to stop ' + (R.kind === "man" ? "him" : "her") + '.</div>' : '');
    if (!c.closing) {
      h += '<div style="display:flex;gap:6px;margin-bottom:6px"><input id="talk-in" maxlength="300" autocomplete="off" placeholder="Say something to ' + esc(R.first) + '…" value="' + esc(typed) + '" style="flex:1;min-width:0;padding:7px 9px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:#24202f;color:#fff;font:13px system-ui"' + (c.wait ? " disabled" : "") + '>' +
        ((window.SpeechRecognition || window.webkitSpeechRecognition) ? '<button type="button" data-ai="mic" style="' + bt + (recog ? ';background:#c0567a' : '') + '">🎤</button>' : '') +
        '<button type="button" data-ai="send" style="' + bt + ';background:#5ce1ff;color:#111;border:none;font-weight:700">Send</button></div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:6px">' + (c.sugg || []).map(function (t) { return '<button type="button" data-ai="s" data-t="' + esc(t) + '" style="' + bt + '">' + esc(t) + '</button>'; }).join("") +
        '<button type="button" data-ai="bye" style="' + bt + '">Goodbye.</button></div>';
    }
    box.innerHTML = h;
    box.style.display = "block";
    var inp = box.querySelector("#talk-in");
    if (inp && typed) { inp.focus(); inp.setSelectionRange(typed.length, typed.length); }
  }
  function pickOpt(i) {
    if (convo && convo.opts && convo.opts[i] && !convo.closing) {
      LVS.Audio.click();
      // the player's lips move as they ask (js/06g-face.js)
      if (LVS.Face && LVS.Face.speak && st.player && st.player.rig) LVS.Face.speak(st.player.rig, Math.max(0.9, String(convo.opts[i][0]).length * 0.065));
      convo.opts[i][1]();
    }
  }
  function open(R) {
    if (!R || convo) return;
    R.talk = true; R.convo = null; R.met = true;
    convo = { R: R, text: "", cam: null, t0: now() };
    lines = lines.filter(function (l) { return l.R !== R; });
    if (LVS.Brain && LVS.Brain.on()) { convo.ai = true; aiTurn(null); return; }      // 🤖 (js/06k-brain.js)
    reply(greeting(R));
  }
  function close() {
    if (!convo) return;
    convo.R.talk = false; convo.R.chatCD = now() + 8;
    var after = convo.after;
    convo = null;
    if (recog) try { recog.stop(); } catch (e) {}
    if (LVS.Brain) LVS.Brain.stopVoice();
    if (after) try { after(); } catch (e) {}
    if (window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) {}
    render();
  }
  // the close-up: over your shoulder, onto their face
  var camT = null, camL = null;
  function camHook(cam) {
    if (!convo || !convo.R.root) return false;
    var R = convo.R, p = st.player;
    var fx = R.x, fz = R.z, fy = R.y + headH(R) - 0.04;
    var dx = p.x - fx, dz = p.z - fz, dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    var sx = dz, sz = -dx;                     // to the side, so you see both of you
    if (!camT) { camT = new THREE.Vector3(); camL = new THREE.Vector3(); }
    var tx = fx + dx * 0.95 + sx * 0.32, tz = fz + dz * 0.95 + sz * 0.32, ty = fy + 0.08;
    fy -= 0.16;                                 // aim a little low: the face sits in the top half, clear of the dialogue
    if (!convo.cam) { convo.cam = true; camT.copy(cam.position); camL.set(fx, fy, fz); }
    camT.x += (tx - camT.x) * 0.12; camT.y += (ty - camT.y) * 0.12; camT.z += (tz - camT.z) * 0.12;
    camL.x += (fx - camL.x) * 0.2; camL.y += (fy - camL.y) * 0.2; camL.z += (fz - camL.z) * 0.2;
    cam.position.copy(camT); cam.lookAt(camL);
    return true;
  }

  /* ================= per frame ================= */
  function update(dt) {
    if (!st || !P) return;
    frameN++;
    if (!V) { V = new THREE.Vector3(); V2 = new THREE.Vector3(); }
    // ambient conversations near you
    scanT -= dt;
    if (scanT <= 0) { scanT = 1.2; try { scan(); } catch (e) { if (window.console) console.warn("Talk:", e.message); } }
    stepGroups(dt);
    // face parts on people who are no longer close get hidden
    for (var i = faced.length - 1; i >= 0; i--) {
      var R = faced[i];
      if (R.faceParts && R.faceParts.frame < frameN - 1) R.faceParts.g.visible = false;
    }
    // your conversation
    if (convo) {
      var p = st.player, R2 = convo.R, d = Math.hypot(R2.x - p.x, R2.z - p.z);
      var moving = st.keys.KeyW || st.keys.KeyA || st.keys.KeyS || st.keys.KeyD || st.keys.ArrowUp || st.keys.ArrowDown || st.keys.ArrowLeft || st.keys.ArrowRight || Math.hypot(st.joyX || 0, st.joyY || 0) > 0.3;
      if (moving && now() - convo.t0 > 0.4) close();
      else if (convo.leaving && !convo.closing && convo.ai && aiDone(convo)) {        // they said their piece: a few seconds for you to answer, then off they go
        if (!convo.leaving.at) convo.leaving.at = now() + 7;
        else if (now() > convo.leaving.at) { convo.after = convo.leaving.after; convo.leaving = null; convo.closing = now(); render(); }
      }
      else if (d > 4 || p.inVehicle || (convo.closing && now() > convo.closing && (!convo.ai || aiDone(convo) || now() > (convo.closeBy || convo.closing + 30))) || (R2.lie && R2.state === "stay")) close();
    }
    // the talk button
    var c = candidate();
    if (!talkBtn) {
      talkBtn = document.createElement("button");
      talkBtn.id = "btn-talk"; talkBtn.type = "button";
      talkBtn.style.cssText = "position:fixed;left:50%;bottom:62px;transform:translateX(-50%);z-index:2050;background:#c0567a;color:#fff;border:none;" +
        "border-radius:18px;padding:8px 16px;font:600 13px system-ui;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.35);display:none;";
      talkBtn.onclick = function () { if (talkBtn._R) open(talkBtn._R); };
      document.body.appendChild(talkBtn);
    }
    if (c && st.appMode === "game") {
      if (talkBtn._R !== c) { talkBtn._R = c; talkBtn.textContent = "💬 Talk to " + c.first + " (T)"; }
      talkBtn.style.display = "block";
    } else { talkBtn.style.display = "none"; talkBtn._R = null; }
    if (frameN % 2 === 0) drawBubbles();
  }

  function init(state, pop) {
    st = state; P = pop;
    st.camHook = camHook;
    window.addEventListener("keydown", function (e) {
      if (!st || st.appMode !== "game") return;
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === "KeyT") { if (convo) close(); else open(candidate()); }
      else if (convo && /^Digit[1-9]$/.test(e.code)) pickOpt(+e.code.slice(5) - 1);
      else if (convo && e.code === "Escape") close();
    });
  }

  function shout(R, text) { var d = say(R, text, false); bubble(R, text, d + 0.6); if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("say", R.name + ' shouted: "' + text + '"', R.x, R.z, { r: 22, by: R }); }
  // a speech bubble only (the line is spoken elsewhere, e.g. by an AI voice)
  function show(R, text, dur) { bubble(R, text, dur || Math.max(2, text.length * 0.065 + 1)); R.mouthUntil = now() + Math.max(1.4, text.length * 0.062 + 0.5); }
  return { init: init, update: update, face: face, shout: shout, hearVol: hearVol, show: show, heard: heard, call: call, open: open, close: close, cycleVoices: cycleVoices, voiceLabel: voiceLabel,
    _measure: measure, _convo: function () { return convo; }, _lines: function () { return lines; }, _groups: function () { return groups; } };
})();
