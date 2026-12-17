/* MODULE 11b: IN-GAME MODEL EDITOR
   Toggle Edit mode, tap any model (building, tree, stall, car, person…)
   and move / rotate / scale / recolor / delete / replace it. Edits persist
   in localStorage and are re-applied on every load.
   - Static scene objects: full transform + color + delete + replace.
   - The city's furniture and street props (benches, sofas, stalls, kerb
     boxes…), one at a time: move, turn, size, delete, replace, solid or
     walk-through (for one, or for every one of that kind).
   - What you built in 🏗 World Studio: the same, saved into World Studio.
   - People (the player, residents) and cars: size, colour, and people turn;
     the game drives where they are. 🔁 for a person is the Cast's Swap. */
LVS.Editor = (function () {
  var st = null, on = false, sel = null, selKey = null, selDynamic = false;
  var mode = "move", helper = null, dragging = false, lastX = 0, lastY = 0;
  var ray = null, ndc = null, plane = null, hit = null;
  var STORE = "lvs-edits-v1";

  function edits() {
    try { return JSON.parse(localStorage.getItem(STORE) || "{}"); } catch (e) { return {}; }
  }
  function saveEdit(key, patch) {
    var all = edits();
    var e = all[key] || {};
    for (var k in patch) e[k] = patch[k];
    all[key] = e;
    localStorage.setItem(STORE, JSON.stringify(all));
  }

  /* Stable ids: every direct scene child gets one right after the world
     is built (same build order every load); dynamic objects are keyed by
     their index in the game's own lists. */
  function tagScene() {
    st.scene.children.forEach(function (o, i) {
      if (o.userData.editId === undefined) o.userData.editId = "s" + i;
    });
  }
  function keyFor(obj) {
    for (var i = 0; i < st.cars.length; i++) if (st.cars[i].mesh === obj) return "car" + i;
    for (var j = 0; j < st.peds.length; j++) if (st.peds[j].mesh === obj) return "ped" + j;
    var R = residentOf(obj); if (R) return "res" + R.id;      // city residents, by who they are
    if (st.player.root === obj) return "player";
    return obj.userData.editId || null;
  }
  function isDynamicKey(k) { return /^(car|ped|player|res)/.test(k || ""); }
  function isPerson(k) { return /^(ped|player|res)/.test(k || ""); }
  function residents() { return LVS.Population && LVS.Population.all ? LVS.Population.all() : []; }
  function residentOf(obj) { var l = residents(); for (var i = 0; i < l.length; i++) if (l[i].root === obj) return l[i]; return null; }

  function resolveKey(k) {
    if (!k) return null;
    var m = /^car(\d+)$/.exec(k);
    if (m) return st.cars[+m[1]] ? st.cars[+m[1]].mesh : null;
    m = /^ped(\d+)$/.exec(k);
    if (m) return st.peds[+m[1]] ? st.peds[+m[1]].mesh : null;
    if (k === "player") return st.player.root;
    m = /^res(.+)$/.exec(k);
    if (m) { var R = residents().filter(function (x) { return x.id === m[1]; })[0]; return R && R.root ? R.root : null; }
    var found = null;
    st.scene.children.some(function (o) { if (o.userData.editId === k) { found = o; return true; } });
    return found;
  }

  function tintObject(obj, hex) {
    obj.traverse(function (o) {
      if (!(o.isMesh || o.isSkinnedMesh) || !o.material) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      var cloned = mats.map(function (m) {
        // clone shared materials once so recoloring one clone can't
        // recolor every other copy in the scene
        if (!m.userData.editorOwn) { m = m.clone(); m.userData.editorOwn = true; }
        if (m.color) m.color.setHex(hex);
        return m;
      });
      o.material = Array.isArray(o.material) ? cloned : cloned[0];
    });
  }

  function applyOne(key, e) {
    var C = LVS.City, mp = /^prop:(.+):(\d+)$/.exec(key), mt = /^ptype:(.+)$/.exec(key);
    if (mp) return !!(C && C.propSet && C.propSet(mp[1], +mp[2], e));
    if (/^inst:/.test(key)) return applyInstSaved(key, e);
    if (mt) { var g0 = C && C.propGet && C.propGet(mt[1], 0); if (!g0) return false; for (var pi = 0; C.propGet(mt[1], pi); pi++) C.propSet(mt[1], pi, { walk: !!e.walk }); return true; }
    var obj = resolveKey(key);
    if (!obj) return false;
    if (e.del && !isDynamicKey(key)) { st.scene.remove(obj); return true; }
    if (!isDynamicKey(key)) {
      if (e.p) obj.position.fromArray(e.p);
      if (e.r) obj.rotation.fromArray(e.r);
    }
    if (e.s) obj.scale.fromArray(e.s);
    if (e.c !== undefined && e.c !== null) tintObject(obj, e.c);
    return true;
  }

  /* Re-apply saved edits; pedestrians finish upgrading to skinned humans
     a few seconds after boot, so retry until everything resolves. */
  function applySaved() {
    var all = edits(), pending = Object.keys(all);
    if (!pending.length) return;
    var tries = 0;
    var t = setInterval(function () {
      pending = pending.filter(function (k) { return !applyOne(k, all[k]); });
      if (!pending.length || ++tries > 60) clearInterval(t);     // the islands' plants can take a while to grow
    }, 1500);
    pending = pending.filter(function (k) { return !applyOne(k, all[k]); });
  }

  /* ---------- picking ---------- */
  function pick(ev) {
    var cv = st.renderer.domElement, r = cv.getBoundingClientRect();
    ndc.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ndc, st.camera);
    var hits = ray.intersectObjects(st.scene.children, true), blockD = Infinity;
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      if (hits[i].distance > blockD + 3) break;     // behind the ground or a hill you tapped: not that

      if (o === proxy) return proxy;
      // one piece of the city's furniture or street props
      if (o.isInstancedMesh && o.userData.propType && LVS.City && LVS.City.propOf) {
        var pr = LVS.City.propOf(o, hits[i].instanceId);
        if (pr && proxy && proxy.parent && proxy.userData.prop.type === pr.type && proxy.userData.prop.i === pr.i) return proxy;
        if (pr) return makeProxy(pr);
      }
      // one tree, palm, bush or roadside thing out of a big shared (instanced) set
      if (o.isInstancedMesh && hits[i].instanceId !== undefined && !o.userData.propType && (function () { for (var q0 = o; q0; q0 = q0.parent) if (!q0.visible) return false; return true; })()) {
        var ip = instProxy(o, hits[i].instanceId);
        if (ip) return ip;
      }
      // something you built in World Studio
      for (var w = o; w; w = w.parent) if (w.userData && w.userData.ws) return w;
      if (o === helper || (helper && helper.children.indexOf(o) >= 0)) continue;
      var shown = true; for (var q = o; q; q = q.parent) if (!q.visible) { shown = false; break; }
      if (!shown) continue;                 // hidden (a resident indoors, a lifted roof)
      // climb to the direct scene child
      while (o.parent && o.parent !== st.scene) o = o.parent;
      if (o === helper || o.userData.noEdit) continue;
      // skip the ground / road / sea / sky (anything enormous)
      var box = new THREE.Box3().setFromObject(o);
      var size = box.getSize(new THREE.Vector3());
      if (Math.max(size.x, size.z) > 80) { var fl = o.name === "far-sea" || /sky/i.test(o.name || ""); if (!fl) blockD = Math.min(blockD, hits[i].distance); continue; }
      return o;
    }
    return null;
  }

  /* a stand-in box for one prop: you move it, the prop follows when you let go */
  var proxy = null;
  function makeProxy(pr) {
    var g = LVS.City.propGet(pr.type, pr.i); if (!g) return null;
    if (proxy && proxy.parent) proxy.parent.remove(proxy);
    var sz = g.size, geo = new THREE.BoxGeometry(Math.max(0.2, sz[0]), Math.max(0.2, sz[1]), Math.max(0.2, sz[2]));
    geo.translate(g.ctr[0], sz[1] / 2, g.ctr[2]);
    proxy = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.5 }));
    proxy.position.set(g.x, g.y, g.z); proxy.rotation.y = g.yaw; proxy.scale.setScalar(g.s);
    proxy.userData.prop = pr; proxy.userData.noEdit = true;
    st.scene.add(proxy);
    return proxy;
  }
  /* ---------- one instance of an InstancedMesh (island trees and plants, roadside rows) ----------
     A tree is drawn by several instanced meshes at once (near and far versions, one per part):
     its "members" are every instance in the same set standing on the same spot (island life) or
     with the same index in the same row (roadside props). A box stands in for it; on release the
     members follow, the trunk's collider moves too, and the edit is saved by where it first stood. */
  var instRec = {};          // key -> { key, fam, x0, z0, members: [{ im, idx, base }], D: Matrix4, col, colR }
  var _m1 = new THREE.Matrix4(), _v1 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _s1 = new THREE.Vector3();
  function famOf(im) {
    for (var a = im; a; a = a.parent) if (a.name === "island-life") return { fam: "il", root: a };
    var m = /^w:(.+):\d+$/.exec(im.userData.editId || ""); if (m) return { fam: "w:" + m[1], root: st.scene, tag: m[1] };
    return null;
  }
  function instPos(im, idx) { im.getMatrixAt(idx, _m1); return _v1.setFromMatrixPosition(_m1).clone(); }
  function findMembers(F, x0, z0, idx0) {
    var out = [];
    if (F.fam === "il") {
      F.root.traverse(function (o) {
        if (!o.isInstancedMesh) return;
        var a = o.instanceMatrix.array;
        for (var k = 0; k < o.count; k++) {
          var dx = a[k * 16 + 12] - x0, dz = a[k * 16 + 14] - z0;
          if (dx * dx + dz * dz < 0.0004) { var mm = new THREE.Matrix4(); o.getMatrixAt(k, mm); out.push({ im: o, idx: k, base: mm }); }
        }
      });
    } else {
      st.scene.children.forEach(function (o) {
        if (!o.isInstancedMesh || (o.userData.editId || "").indexOf("w:" + F.tag + ":") !== 0 || idx0 >= o.count) return;
        var mm = new THREE.Matrix4(); o.getMatrixAt(idx0, mm); out.push({ im: o, idx: idx0, base: mm });
      });
    }
    return out;
  }
  function instKey(F, x0, z0, idx) { return "inst:" + F.fam + ":" + (F.fam === "il" ? x0.toFixed(2) + "," + z0.toFixed(2) : idx); }
  function recFor(im, idx) {
    for (var k in instRec) { var R = instRec[k]; for (var j = 0; j < R.members.length; j++) if (R.members[j].im === im && R.members[j].idx === idx) return R; }
    return null;
  }
  function makeRec(F, x0, z0, idx) {
    var key = instKey(F, x0, z0, idx);
    if (instRec[key]) return instRec[key];
    var mem = findMembers(F, x0, z0, idx); if (!mem.length) return null;
    var R = { key: key, fam: F.fam, x0: x0, z0: z0, idx: idx, members: mem, D: new THREE.Matrix4() };
    if (F.fam === "il" && LVS.Physics.circleNear) { R.col = LVS.Physics.circleNear(x0, z0, 0.6, "tree"); if (R.col) R.colR = R.col.r; }
    instRec[key] = R;
    return R;
  }
  function applyInst(R, D, del, hex) {
    if (D) R.D.copy(D);
    R.del = !!del;
    // moved somewhere the ground is higher or lower (the promenade, the sloping sand): it sits on it, never floats
    var Ph = LVS.Physics;
    if (!R.del && Ph && Ph.groundY) {
      var at = new THREE.Vector3(R.x0, 0, R.z0).applyMatrix4(R.D.clone().setPosition(R.D.elements[12], 0, R.D.elements[14]));
      if (Math.hypot(at.x - R.x0, at.z - R.z0) > 0.05) R.D.elements[13] = Ph.groundY(at.x, at.z, 0) - Ph.groundY(R.x0, R.z0, 0);
    }
    R.members.forEach(function (m) {
      if (R.del) _m1.makeScale(0, 0, 0); else _m1.multiplyMatrices(R.D, m.base);
      m.im.setMatrixAt(m.idx, _m1); m.im.instanceMatrix.needsUpdate = true;
      if (hex !== undefined && hex !== null && m.im.instanceColor) { m.im.setColorAt(m.idx, new THREE.Color(hex)); m.im.instanceColor.needsUpdate = true; }
      m.im.boundingSphere = null; m.im.boundingBox = null;          // three.js works them out again (raycasts, culling)
    });
    if (R.col !== undefined || R.fam === "il") {
      if (R.col) { LVS.Physics.remove(R.col); R.col = null; }
      if (!R.del && R.colR) {
        R.D.decompose(_v1, _q1, _s1);
        var p = new THREE.Vector3(R.x0, 0, R.z0).applyMatrix4(R.D);
        R.col = LVS.Physics.addCircle(p.x, p.z, R.colR * _s1.x, "tree");
      }
    }
  }
  function instProxy(im, idx) {
    var F = famOf(im); if (!F) return null;
    var R = recFor(im, idx);
    if (!R) { var p0 = instPos(im, idx); R = makeRec(F, p0.x, p0.z, idx); }
    if (!R) return null;
    if (proxy && proxy.parent && proxy.userData.inst === R) return proxy;
    if (proxy && proxy.parent) proxy.parent.remove(proxy);
    // the box: the members' shape where they stand now, measured about the original spot
    var bb = new THREE.Box3(), gb = new THREE.Box3(), T0 = new THREE.Matrix4().makeTranslation(-R.x0, 0, -R.z0);
    R.members.forEach(function (m) {
      if (!m.im.geometry.boundingBox) m.im.geometry.computeBoundingBox();
      gb.copy(m.im.geometry.boundingBox).applyMatrix4(_m1.multiplyMatrices(T0, m.base)); bb.union(gb);
    });
    var sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    if (Math.max(sz.x, sz.z) > 60) return null;                   // not one thing after all
    var geo = new THREE.BoxGeometry(Math.max(0.3, sz.x), Math.max(0.3, sz.y), Math.max(0.3, sz.z));
    geo.translate(c.x, c.y, c.z);
    proxy = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.6 }));
    _m1.multiplyMatrices(R.D, new THREE.Matrix4().makeTranslation(R.x0, 0, R.z0));
    _m1.decompose(proxy.position, proxy.quaternion, proxy.scale);
    proxy.userData.inst = R; proxy.userData.noEdit = true;
    st.scene.add(proxy);
    return proxy;
  }
  // the editor's box → the members' new transform
  function instFromProxy(R) {
    proxy.updateMatrix();
    return new THREE.Matrix4().multiplyMatrices(proxy.matrix, new THREE.Matrix4().makeTranslation(-R.x0, 0, -R.z0));
  }
  function applyInstSaved(key, e) {
    var m = /^inst:(il|w:.+):(-?[\d.]+),(-?[\d.]+)$/.exec(key), mw = /^inst:(w:.+):(\d+)$/.exec(key), F = null, R = null;
    if (m && m[1] === "il") {
      var il = st.scene.getObjectByName("island-life"); if (!il) return false;
      R = makeRec({ fam: "il", root: il }, +m[2], +m[3], -1);
    } else if (mw) {
      F = { fam: mw[1], root: st.scene, tag: mw[1].slice(2) };
      var probe = st.scene.children.filter(function (o) { return o.isInstancedMesh && (o.userData.editId || "").indexOf("w:" + F.tag + ":") === 0; })[0];
      if (!probe) return false;
      var p0 = instPos(probe, +mw[2]); R = makeRec(F, p0.x, p0.z, +mw[2]);
    }
    if (!R) return false;
    applyInst(R, e.m ? new THREE.Matrix4().fromArray(e.m) : null, e.del, e.c);
    return true;
  }
  function kindOf(obj) { return !obj ? null : obj.userData.inst ? "inst" : obj.userData.prop ? "prop" : obj.userData.ws ? "ws" : "scene"; }
  var selKind = null, s0 = 1;
  function select(obj) {
    if (proxy && obj !== proxy) { if (proxy.parent) proxy.parent.remove(proxy); proxy = null; }
    sel = obj;
    selKind = kindOf(obj);
    selKey = !obj ? null : selKind === "inst" ? obj.userData.inst.key : selKind === "prop" ? "prop:" + obj.userData.prop.type + ":" + obj.userData.prop.i : selKind === "ws" ? "ws:" + obj.userData.ws : keyFor(obj);
    selDynamic = isDynamicKey(selKey);
    s0 = obj ? obj.scale.x : 1;
    if (helper) { st.scene.remove(helper); helper = null; }
    if (sel && selKind !== "prop" && selKind !== "inst") {
      helper = new THREE.BoxHelper(sel, 0x00ffcc);
      st.scene.add(helper);
    }
    refreshPanel();
  }

  /* ---------- gestures ---------- */
  function onDown(ev) {
    if (!on || st.appMode !== "game") return;
    if (ev.target !== st.renderer.domElement) return; // panel & HUD stay live
    ev.preventDefault(); ev.stopPropagation();
    var p = pick(ev);
    if (p !== sel) { select(p); dragging = false; if (!p) return; }      // touch a thing and drag it straight away
    if (sel) {
      dragging = true; moved = false; downX = lastX = ev.clientX; downY = lastY = ev.clientY; grabOff = null;
      if (mode === "move" && !selDynamic && groundHit(ev, sel.position.y) && hitNear()) grabOff = new THREE.Vector3(hit.x - sel.position.x, 0, hit.z - sel.position.z);
    }
  }
  var grabOff = null, moved = false, downX = 0, downY = 0, undo = [];
  // a ground point the finger can really mean: not out by the horizon, where a pixel is metres
  function hitNear() {
    var c = st.camera.position, dObj = c.distanceTo(sel.position);
    return Math.hypot(hit.x - c.x, hit.z - c.z) < Math.max(30, dObj * 2.2);
  }
  function snapshot() { return { p: sel.position.clone(), r: sel.rotation.clone(), s: sel.scale.clone(), R: residentOf(sel), y: residentOf(sel) ? residentOf(sel).yaw : st.player.yaw,
    ws: sel.userData.ws && LVS.WorldStudio.item(sel.userData.ws) ? LVS.WorldStudio.item(sel.userData.ws).scale || 1 : 1 }; }
  function groundHit(ev, y) {
    var cv = st.renderer.domElement, r = cv.getBoundingClientRect();
    ndc.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ndc, st.camera);
    plane.set(new THREE.Vector3(0, 1, 0), -y);
    return ray.ray.intersectPlane(plane, hit);
  }
  function onMove(ev) {
    if (!on || !dragging || !sel) return;
    ev.preventDefault(); ev.stopPropagation();
    // a tap, or a finger that wobbles a little, changes nothing: only a real drag does
    if (!moved) {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) < 6) return;
      moved = true; undo.push({ o: sel, key: selKey, kind: selKind, t: snapshot() }); if (undo.length > 20) undo.shift();
      if (!grabOff && mode === "move" && !selDynamic && groundHit({ clientX: downX, clientY: downY }, sel.position.y) && hitNear()) grabOff = new THREE.Vector3(hit.x - sel.position.x, 0, hit.z - sel.position.z);
      lastX = downX; lastY = downY;               // the first few pixels count too: no jump when it starts
    }
    var dx = ev.clientX - lastX, dy = ev.clientY - lastY;
    lastX = ev.clientX; lastY = ev.clientY;
    if (mode === "move" && !selDynamic) {
      if (grabOff && groundHit(ev, sel.position.y) && hitNear()) {          // the spot you grabbed stays under your finger
        var gx = hit.x - grabOff.x, gz = hit.z - grabOff.z, mx = gx - sel.position.x, mz = gz - sel.position.z, ml = Math.hypot(mx, mz);
        if (ml > 20) { mx *= 20 / ml; mz *= 20 / ml; }                   // never a leap off to the horizon in one step
        sel.position.set(sel.position.x + mx, sel.position.y, sel.position.z + mz);
      } else {
        // the finger is over the sky or far away: slide it across the ground with the finger, at the
        // speed things at its distance move on the screen
        var cam = st.camera, k = 2 * Math.tan((cam.fov || 50) * Math.PI / 360) * cam.position.distanceTo(sel.position) / Math.max(1, st.renderer.domElement.clientHeight);
        var fw = new THREE.Vector3(); cam.getWorldDirection(fw); fw.y = 0; if (fw.lengthSq() < 1e-6) fw.set(0, 0, -1); fw.normalize();
        var rt = new THREE.Vector3(-fw.z, 0, fw.x);
        sel.position.x += (rt.x * dx - fw.x * dy) * k; sel.position.z += (rt.z * dx - fw.z * dy) * k;
      }
    } else if (mode === "rotate" && !selDynamic) {
      sel.rotation.y += dx * 0.01;
    } else if (mode === "rotate" && isPerson(selKey)) {          // people: turn them where they face
      var R = residentOf(sel);
      if (R) { R.yaw = (R.yaw || 0) + dx * 0.01; if (R.face !== undefined) R.face = R.yaw; }
      else if (selKey === "player") st.player.yaw += dx * 0.01;
    } else if (mode === "scale") {
      var f = Math.max(0.05, Math.min(20, sel.scale.x * (1 - dy * 0.005)));
      sel.scale.setScalar(f);
    }
    if (helper) helper.update();
  }
  function onUp(ev) {
    if (!on || !dragging || !sel) { dragging = false; return; }
    dragging = false;
    if (moved) persistTransform();          // a plain tap doesn't rebuild or re-save anything
  }
  function persistTransform() {
    if (!sel || !selKey) return;
    if (selKind === "prop") {
      var pr = sel.userData.prop, e = { x: sel.position.x, z: sel.position.z, y: sel.position.y, yaw: sel.rotation.y, s: sel.scale.x };
      LVS.City.propSet(pr.type, pr.i, e); saveEdit(selKey, e); return;
    }
    if (selKind === "inst") {
      var R = sel.userData.inst, D = instFromProxy(R);
      applyInst(R, D, false); saveEdit(selKey, { m: D.toArray(), del: false }); return;
    }
    if (selKind === "ws") {
      var g = LVS.WorldStudio.fromEditor(sel.userData.ws, { x: sel.position.x, z: sel.position.z, yaw: sel.rotation.y, scaleBy: sel.scale.x / (s0 || 1) });
      if (g) select(g); return;
    }
    saveEdit(selKey, selDynamic
      ? { s: sel.scale.toArray() }
      : { p: sel.position.toArray(), r: [sel.rotation.x, sel.rotation.y, sel.rotation.z], s: sel.scale.toArray() });
  }

  /* ---------- UI ---------- */
  var panel = null, toggleBtn = null;
  function mkBtn(label, cb) {
    var b = document.createElement("button");
    b.type = "button"; b.textContent = label;
    b.style.cssText = "background:rgba(27,30,39,0.9);color:#fff;border:1px solid rgba(255,255,255,0.25);" +
      "border-radius:14px;padding:6px 11px;font:600 12px system-ui;cursor:pointer;";
    b.onclick = cb;
    return b;
  }
  function buildPanel() {
    panel = document.createElement("div");
    panel.id = "editor-panel";
    panel.style.cssText = "position:fixed;left:50%;bottom:92px;transform:translateX(-50%);z-index:2000;flex-wrap:wrap;justify-content:center;max-width:94vw;" +
      "display:none;gap:6px;align-items:center;background:rgba(10,12,18,0.72);padding:8px 10px;border-radius:20px;";
    var modes = { move: mkBtn("✥ Move", function () { setMode("move"); }),
                  rotate: mkBtn("↻ Rotate", function () { setMode("rotate"); }),
                  scale: mkBtn("⤢ Scale", function () { setMode("scale"); }) };
    panel._modes = modes;
    panel.appendChild(modes.move); panel.appendChild(modes.rotate); panel.appendChild(modes.scale);
    var color = document.createElement("input");
    color.type = "color"; color.value = "#8899aa";
    color.style.cssText = "width:34px;height:30px;border:none;border-radius:8px;background:none;cursor:pointer;";
    color.oninput = function () {
      if (!sel || !selKey) return;
      var hex = parseInt(color.value.slice(1), 16);
      if (selKind === "inst") { var R = sel.userData.inst; applyInst(R, null, R.del, hex); saveEdit(selKey, { c: hex }); return; }
      if (selKind === "prop") return;               // the box only stands in for it
      tintObject(sel, hex);
      saveEdit(selKey, { c: hex });
    };
    panel.appendChild(color);
    panel.appendChild(mkBtn("🗑 Delete", function () {
      if (!sel || !selKey || selDynamic) return;
      remove();
      select(null);
    }));
    // 🧱 collision is the object's own: this one, or every one like it
    var solid = mkBtn("🧱 Solid", function () {
      if (selKind === "prop") { var pr = sel.userData.prop, w = !LVS.City.propGet(pr.type, pr.i).walk; LVS.City.propSet(pr.type, pr.i, { walk: w }); saveEdit(selKey, { walk: w }); }
      else if (selKind === "ws") { var it = LVS.WorldStudio.item(sel.userData.ws); if (it) { var g = LVS.WorldStudio.fromEditor(it.id, { solid: it.solid === false }); if (g) select(g); } }
      refreshPanel();
    });
    var allLike = mkBtn("↔ All like it", function () {
      if (selKind !== "prop") return;
      var pr = sel.userData.prop, w = LVS.City.propGet(pr.type, pr.i).walk;
      for (var i = 0; LVS.City.propGet(pr.type, i); i++) LVS.City.propSet(pr.type, i, { walk: w });
      saveEdit("ptype:" + pr.type, { walk: w });
      if (window.showToast) window.showToast("Every " + pr.type + " is " + (w ? "walk-through" : "solid") + " now", 1800);
    });
    panel._solid = solid; panel._all = allLike;
    panel.appendChild(solid); panel.appendChild(allLike);
    // 🔁 put something else in its place
    var rp = document.createElement("select");
    rp.style.cssText = "max-width:130px;padding:5px;border-radius:10px;background:rgba(27,30,39,0.9);color:#fff;border:1px solid rgba(255,255,255,0.25);font:600 12px system-ui";
    rp.onfocus = function () {
      var L = LVS.WorldStudio && LVS.WorldStudio.library ? LVS.WorldStudio.library() : [];
      rp.innerHTML = '<option value="">🔁 Replace with…</option>' + L.map(function (x) { return '<option value="' + x.id + '">' + x.name.replace(/</g, "&lt;") + "</option>"; }).join("");
    };
    rp.onchange = function () {
      var id = rp.value; rp.value = ""; if (!id || !sel) return;
      if (isPerson(selKey)) { if (window.showToast) window.showToast("For a person: 👥 Cast → their row → 🔁 Swap", 2200); return; }
      if (selDynamic) return;
      var x = sel.position.x, z = sel.position.z, yaw = sel.rotation.y, sc = selKind === "ws" ? ((LVS.WorldStudio.item(sel.userData.ws) || {}).scale || 1) : 1;
      remove();
      var it = LVS.WorldStudio.placeAt(id, x, z, yaw, sc);
      select(null);
      if (window.showToast) window.showToast(it ? "Replaced — it's in 🏗 World Studio's list too" : "Couldn't place that", 2000);
    };
    rp.innerHTML = '<option value="">🔁 Replace with…</option>';
    panel._rp = rp; panel.appendChild(rp);
    panel.appendChild(mkBtn("↶ Undo", function () {
      var u = undo.pop(); if (!u) { if (window.showToast) window.showToast("Nothing to undo", 1400); return; }
      var o = u.kind === "ws" ? (LVS.WorldStudio.item(u.o.userData.ws) || {})._g || u.o : u.o;
      if (!o.parent && (o.userData.prop || o.userData.inst)) { if (proxy && proxy.parent) proxy.parent.remove(proxy); proxy = o; st.scene.add(o); }   // its stand-in box, back
      if (sel !== o) select(o);
      if (!sel) return;
      if (u.kind === "ws") {                  // World Studio rebuilt it: put the record back where it was
        var it = LVS.WorldStudio.item(sel.userData.ws); if (!it) return;
        var g = LVS.WorldStudio.fromEditor(it.id, { x: u.t.p.x, z: u.t.p.z, yaw: u.t.r.y, scaleBy: (u.t.ws || 1) / (it.scale || 1) });
        if (g) select(g);
        return;
      }
      sel.position.copy(u.t.p); sel.rotation.copy(u.t.r); sel.scale.copy(u.t.s);
      if (u.t.R) { u.t.R.yaw = u.t.y; if (u.t.R.face !== undefined) u.t.R.face = u.t.y; } else if (selKey === "player") st.player.yaw = u.t.y;
      if (helper) helper.update();
      persistTransform();
    }));
    panel.appendChild(mkBtn("⟲ Reset", function () {
      if (!selKey) return;
      var all = edits(); delete all[selKey];
      localStorage.setItem(STORE, JSON.stringify(all));
      if (window.showToast) window.showToast("Edit cleared — reload to restore the original", 2200);
    }));
    panel.appendChild(mkBtn("✕", function () { select(null); }));
    document.body.appendChild(panel);
  }
  function remove() {
    if (selKind === "prop") { var pr = sel.userData.prop; LVS.City.propSet(pr.type, pr.i, { del: true }); saveEdit(selKey, { del: true }); }
    else if (selKind === "inst") { applyInst(sel.userData.inst, null, true); saveEdit(selKey, { del: true }); }
    else if (selKind === "ws") LVS.WorldStudio.fromEditor(sel.userData.ws, { del: true });
    else { saveEdit(selKey, { del: true }); st.scene.remove(sel); }
  }
  function setMode(m) {
    mode = m;
    for (var k in panel._modes) panel._modes[k].style.outline = (k === m) ? "2px solid #27e2c3" : "none";
  }
  function refreshPanel() {
    if (!panel) return;
    panel.style.display = sel ? "flex" : "none";
    if (sel) {
      var person = isPerson(selKey);
      panel._modes.move.style.display = selDynamic ? "none" : "inline-block";
      panel._modes.rotate.style.display = selDynamic && !person ? "none" : "inline-block";
      setMode(selDynamic && !(person && mode === "rotate") ? "scale" : mode);
      var solidable = selKind === "prop" || selKind === "ws";
      panel._solid.style.display = solidable ? "inline-block" : "none";
      panel._all.style.display = selKind === "prop" ? "inline-block" : "none";
      panel._rp.style.display = selDynamic && !person ? "none" : "inline-block";
      if (selKind === "prop") { var pr = sel.userData.prop; panel._solid.textContent = LVS.City.propGet(pr.type, pr.i).walk ? "👻 Walk-through" : "🧱 Solid"; }
      if (selKind === "ws") { var it = LVS.WorldStudio.item(sel.userData.ws); panel._solid.textContent = it && it.solid === false ? "👻 Walk-through" : "🧱 Solid"; }
    }
  }
  function setOn(v) {
    on = v;
    toggleBtn.textContent = on ? "🛠 Edit: ON" : "🛠 Edit";
    toggleBtn.style.background = on ? "rgba(21,92,78,0.92)" : "rgba(27,30,39,0.85)";
    if (!on) select(null);
    else if (window.showToast) window.showToast("Edit mode: tap any model. Drag to move, use the panel below.", 2600);
  }

  function init(state) {
    st = state;
    ray = new THREE.Raycaster();
    ndc = new THREE.Vector2();
    plane = new THREE.Plane();
    hit = new THREE.Vector3();
    tagScene();
    buildPanel();
    toggleBtn = document.createElement("button");
    toggleBtn.id = "btn-editor";
    toggleBtn.type = "button";
    toggleBtn.style.cssText = "position:fixed;top:188px;right:12px;z-index:2000;" +
      "background:rgba(27,30,39,0.85);color:#fff;border:1px solid rgba(255,255,255,0.25);" +
      "border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    toggleBtn.onclick = function () { setOn(!on); };
    LVS.State.sideButton(toggleBtn, 2);
    setOn(false);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointermove", onMove, true);
    document.addEventListener("pointerup", onUp, true);
    applySaved();
  }

  /* a resident's body was (re)made: put their saved edit back on it */
  function reapply(key) {
    if (!st) return;
    var e = edits()[key]; if (e) applyOne(key, e);
  }
  return { init: init, reapply: reapply, on: function () { return on; }, selected: function () { return sel; } };
})();
