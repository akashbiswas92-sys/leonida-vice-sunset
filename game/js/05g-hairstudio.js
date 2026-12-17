/* =====================================================================
   MODULE 5g: 💇 HAIR STUDIO — fix, trim, recolour and add hair
   (🎛 Studios → 💇 Hair Studio; for the character you play)
   ---------------------------------------------------------------------
   - The hair of the body: whatever is skinned to the head bone (hair
     meshes, and hair that is part of the body mesh — common in
     Mixamo/Meshy models). Two sliders reshape it around the head:
       Bun & hair beyond the head: 0 takes a bun (or a ponytail, a high
         top) right back to the scalp, 1 is as it was, more makes it bigger
       Volume: the whole head of hair, fuller or flatter
     "Only the back and top" (on by default) leaves the face and fringe.
   - Hairstyle: a body that comes with several (Naina, Zara) wears one of
     them, Bald, Bun, Ponytail or Open, changed any time (a bun at first).
   - Hair meshes (by name or material: hair, bun, ponytail, braid, fringe):
     show or hide each one, and tint them a colour.
   - 📌 Fix: a hair mesh that isn't skinned (it floats, or stays behind when
     the head turns) is pinned to the head bone, where it is now.
   - ➕ Load hair (or any object: a clip, flowers, a cap, glasses…) from a
     .glb/.gltf file and attach it to ANY bone — head, neck, spine, hips,
     a hand, an arm, a foot — then move, turn and size it.
   Saved on this device per character (lvs-hair-<who>, files in IndexedDB).
   ===================================================================== */
window.LVS = window.LVS || {};

LVS.HairStudio = (function () {
  var st = null, panel = null, open = false, rigSeen = null, sel = null;
  var HAIR_RX = /hair|bun|pony|braid|fringe|bang|plait|wig/i;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 1800); }
  function player() { return st && st.player; }
  function rig() { var p = player(); return p && p.rig && !p.rig.isProcedural && p.rig.skeleton ? p.rig : null; }
  function who() { var p = player(); if (!p) return "none"; if (p.resident) return "res:" + p.resident.id; return "cast:" + (LVS.Cast && LVS.Cast.active ? LVS.Cast.active() : "hero"); }
  function blank() { return { k: 1, vol: 1, backOnly: true, hide: {}, tint: null, tintAmt: 0, pins: {}, items: [], style: "bun" }; }
  /* a body that comes with several hair styles (Naina, Zara: js/06c-cast.js): one is worn */
  var STYLE_LBL = [["bald", "🧑‍🦲 Bald"], ["bun", "🍡 Bun"], ["ponytail", "🎀 Ponytail"], ["open", "💁 Open"]];
  function styleOf(m) { var q = [].concat(m.material || [])[0]; return q && q.userData && q.userData.hairStyle; }
  function stylesOn(r) { var o = {}; meshes(r).forEach(function (m) { var k = styleOf(m); if (k) o[k] = 1; }); return o; }
  function cfg() { try { var c = JSON.parse(localStorage.getItem("lvs-hair-" + who()) || "null"); if (c) { var b = blank(); for (var k in b) if (c[k] === undefined) c[k] = b[k]; return c; } } catch (e) {} return blank(); }
  function save(c) { try { localStorage.setItem("lvs-hair-" + who(), JSON.stringify(c)); } catch (e) { toast("Couldn't save: storage full"); } }

  /* ---------------- files (IndexedDB) ---------------- */
  function db() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open("lvs-hair", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "id" }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function putFile(rec) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("files", "readwrite"); t.objectStore("files").put(rec); t.oncomplete = res; t.onerror = function () { rej(t.error); }; }); }); }
  function getFile(id) { return db().then(function (d) { return new Promise(function (res, rej) { var q = d.transaction("files", "readonly").objectStore("files").get(id); q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); }); }

  /* ---------------- the head ---------------- */
  function bonesOf(r) { return r.skeleton.bones; }
  function headIndex(r) {
    var B = bonesOf(r), best = -1;
    for (var i = 0; i < B.length; i++) { var n = B[i].name.toLowerCase(); if (/head/.test(n) && !/top|end|nub/.test(n)) { best = i; break; } }
    return best;
  }
  function meshes(r) { var out = []; r.root.traverse(function (o) { if ((o.isMesh || o.isSkinnedMesh) && o.geometry && o.geometry.attributes.position && !o.userData.hairItem) out.push(o); }); return out; }
  function isHairMesh(m) { var mn = (m.name || "") + " " + [].concat(m.material || []).map(function (q) { return q && q.name || ""; }).join(" "); return HAIR_RX.test(mn); }
  // the head's centre in a skinned mesh's geometry space, and which way is front
  function headInfo(m, hi) {
    var sk = m.skeleton, bi = sk.bones.indexOf(rig().skeleton.bones[hi]);
    if (bi < 0) bi = sk.bones.map(function (b) { return b.name; }).indexOf(rig().skeleton.bones[hi].name);
    if (bi < 0) return null;
    var hb = new THREE.Matrix4().copy(sk.boneInverses[bi]); hb = hb.invert ? hb.invert() : new THREE.Matrix4().getInverse(sk.boneInverses[bi]);
    var bind = new THREE.Matrix4().copy(m.bindMatrix); var bInv = bind.invert ? bind.clone().invert() : new THREE.Matrix4().getInverse(bind);
    var c = new THREE.Vector3().setFromMatrixPosition(hb).applyMatrix4(bInv);
    return { bi: bi, c: c };
  }
  // the vertices that belong to the head (skinned mostly to it), with their original positions
  function headVerts(m, bi) {
    var g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, out = [];
    if (!si || !sw) return out;
    for (var i = 0; i < si.count; i++) {
      var w = 0;
      for (var k = 0; k < 4; k++) if (si.getComponent ? si.getComponent(i, k) === bi : [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)][k] === bi) w += [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)][k];
      if (w >= 0.5) out.push(i);
    }
    return out;
  }
  function own(m) {
    if (m.userData.hairOwn) return;
    m.geometry = m.geometry.clone();
    m.userData.hairOwn = true;
    m.userData.hairOrig = Float32Array.from(m.geometry.attributes.position.array);
  }
  // reshape: beyond the scalp radius, take the hair in (k < 1) or out (k > 1); volume scales it all
  function reshape(m, c) {
    var r = rig(), hi = headIndex(r); if (hi < 0 || !m.isSkinnedMesh) return false;
    var H = headInfo(m, hi); if (!H) return false;
    var idx = m.userData.hairIdx || (m.userData.hairIdx = headVerts(m, H.bi));
    if (!idx.length) return false;
    if ((c.k === 1 && c.vol === 1) && !m.userData.hairOwn) return true;
    own(m);
    var o = m.userData.hairOrig, pos = m.geometry.attributes.position, C = H.c;
    // the scalp: most of the head's skin is within this distance of its centre
    var ds = idx.map(function (i) { return Math.hypot(o[i * 3] - C.x, o[i * 3 + 1] - C.y, o[i * 3 + 2] - C.z); }).sort(function (a, b) { return a - b; });
    var R0 = ds[Math.floor(ds.length * 0.6)] * 1.08;
    // front: the face is where the head's skin reaches furthest at eye height (front = +z or -z)
    var fz = 0, nf = 0; idx.forEach(function (i) { if (Math.abs(o[i * 3 + 1] - C.y) < R0 * 0.35) { fz += o[i * 3 + 2] - C.z; nf++; } });
    var front = nf && fz < 0 ? -1 : 1;
    pos.array.set(o);
    idx.forEach(function (i) {
      var x = o[i * 3] - C.x, y = o[i * 3 + 1] - C.y, z = o[i * 3 + 2] - C.z, d = Math.hypot(x, y, z); if (d < 1e-6) return;
      var nd = d * c.vol;
      var backTop = z * front < R0 * 0.15 || y > R0 * 0.55;
      if (d > R0 && (!c.backOnly || backTop)) nd = (R0 + (d - R0) * c.k) * c.vol;
      var s = nd / d;
      pos.array[i * 3] = C.x + x * s; pos.array[i * 3 + 1] = C.y + y * s; pos.array[i * 3 + 2] = C.z + z * s;
    });
    pos.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
    return true;
  }

  /* ---------------- applying a character's hair ---------------- */
  var tintCache = new WeakMap();
  function applyAll() {
    var r = rig(); if (!r) return;
    var c = cfg(), hi = headIndex(r), head = hi >= 0 ? bonesOf(r)[hi] : null, any = false;
    meshes(r).forEach(function (m) {
      var key = meshKey(m);
      if (m.isSkinnedMesh && !m.userData.isCloth) any = reshape(m, c) || any;
      if (styleOf(m)) m.visible = styleOf(m) === c.style && !c.hide[key];
      else if (isHairMesh(m)) m.visible = !c.hide[key];
      if (isHairMesh(m) || styleOf(m)) {
        var mats = [].concat(m.material || []);
        mats.forEach(function (q, j) {
          if (!q || !q.color) return;
          if (!tintCache.has(q)) tintCache.set(q, q.color.clone());
          var base = tintCache.get(q);
          if (c.tint && c.tintAmt > 0) q.color.copy(base).lerp(new THREE.Color(c.tint), c.tintAmt); else q.color.copy(base);
        });
      }
      // 📌 pinned to the head where it is now
      if (c.pins[key] && head && m.parent !== head && !m.isSkinnedMesh) { head.attach ? head.attach(m) : head.add(m); }
    });
    applyItems(r, c);
    return any;
  }
  function meshKey(m) { var path = [], o = m; while (o && o !== rig().root) { path.unshift((o.name || "") + "#" + (o.parent ? o.parent.children.indexOf(o) : 0)); o = o.parent; } return path.join("/"); }

  /* ---------------- objects on bones ---------------- */
  var placed = [];       // { item, obj }
  function applyItems(r, c) {
    placed.forEach(function (p) { if (p.obj.parent) p.obj.parent.remove(p.obj); });
    placed = [];
    c.items.forEach(function (it) { spawn(r, it); });
  }
  var glbCache = {};
  function loadGlb(id) {
    if (!glbCache[id]) glbCache[id] = Promise.all([LVS.ensureGLTFLoader(), getFile(id)]).then(function (a) {
      var rec = a[1]; if (!rec) throw new Error("the file is gone");
      return new Promise(function (res, rej) { new THREE.GLTFLoader().parse(rec.buf, "", function (g) { res(g.scene || g.scenes[0]); }, rej); });
    });
    return glbCache[id];
  }
  function boneByName(r, name) { var B = bonesOf(r); for (var i = 0; i < B.length; i++) if (B[i].name === name) return B[i]; return null; }
  function spawn(r, it) {
    var bone = boneByName(r, it.bone) || bonesOf(r)[Math.max(0, headIndex(r))], rec = { item: it, obj: new THREE.Group() };
    rec.obj.userData.hairItem = true; rec.obj.name = "hair-item-" + it.id;
    bone.add(rec.obj); placed.push(rec);
    place(rec, bone);
    loadGlb(it.file).then(function (scene) {
      if (!rec.obj.parent) return;
      var s = scene.clone(true);
      s.traverse(function (o) { o.userData.hairItem = true; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      // size it so its longest side is about 25 cm before your own size
      var box = new THREE.Box3().setFromObject(s), sz = box.getSize(new THREE.Vector3()), m = Math.max(sz.x, sz.y, sz.z) || 1;
      var ctr = box.getCenter(new THREE.Vector3());
      var inner = new THREE.Group(); inner.add(s); s.position.sub(ctr); inner.scale.setScalar(0.25 / m);
      rec.obj.add(inner);
    }).catch(function (e) { toast("💇 Couldn't load " + it.name + ": " + (e && e.message ? e.message : e)); });
  }
  // the item's offset, turn and size in metres and degrees, whatever the bone's own scale
  function place(rec, bone) {
    var it = rec.item, ws = new THREE.Vector3(); bone.getWorldScale(ws); var s = 1 / (ws.x || 1);
    rec.obj.position.set(it.pos[0] * s, it.pos[1] * s, it.pos[2] * s);
    rec.obj.rotation.set(it.rot[0] * Math.PI / 180, it.rot[1] * Math.PI / 180, it.rot[2] * Math.PI / 180);
    rec.obj.scale.setScalar(it.s * s);
  }
  function friendly(n) {
    var l = n.replace(/^mixamorig:?/i, "").replace(/_/g, " ");
    return l;
  }
  function boneList(r) {
    return bonesOf(r).filter(function (b) { return /head|neck|spine|chest|hips|pelvis|shoulder|arm|hand|leg|foot|thigh|calf|knee/i.test(b.name) && !/finger|thumb|index|middle|ring|pinky|toe_end|nub|end$/i.test(b.name); });
  }

  /* ---------------- the panel ---------------- */
  var BTN = "margin:2px;padding:5px 8px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:rgba(60,56,84,0.9);color:#fff;font:600 12px system-ui;cursor:pointer;";
  function css() {
    var narrow = window.innerWidth < 700;
    return (narrow ? "position:fixed;left:6px;right:6px;top:6px;max-height:40vh;" : "position:fixed;right:8px;top:8px;bottom:8px;width:330px;") +
      "z-index:4005;overflow:auto;padding:10px 12px 14px;border-radius:16px;background:rgba(18,16,28,0.95);border:1px solid rgba(255,255,255,0.18);color:#fff;font:13px system-ui;box-shadow:0 8px 24px rgba(0,0,0,0.5);";
  }
  function sl(k, label, v, a, b, s, extra) {
    return '<label style="display:block;font-size:12px;margin-top:4px">' + label + ' <b>' + (+v).toFixed(2) + '</b><input type="range" data-k="' + k + '"' + (extra || "") + ' min="' + a + '" max="' + b + '" step="' + s + '" value="' + v + '" style="width:100%"></label>';
  }
  function render() {
    if (!panel || !open) return;
    var r = rig(), h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:15px">💇 Hair Studio</b><button data-a="close" style="' + BTN + '">✕</button></div>';
    if (!r) { panel.innerHTML = h + '<div style="opacity:.8">Play a rigged character first.</div>'; return; }
    var c = cfg(), hi = headIndex(r), hm = meshes(r).filter(function (m) { return isHairMesh(m) && !styleOf(m); });
    if (hi < 0) h += '<div style="color:#ffb3b3;font-size:12px">This skeleton has no head bone the studio can find: trimming is off, but you can still add hair to any bone.</div>';
    h += '<div style="opacity:.75;font-size:11px;margin-bottom:4px">The hair of the body is whatever moves with the head. Take a bun or a ponytail in, or make it all fuller.</div>' +
      sl("k", "Bun & hair beyond the head (0 = gone)", c.k, 0, 1.6, 0.02) + sl("vol", "Volume", c.vol, 0.8, 1.25, 0.01) +
      '<label style="font-size:12px"><input type="checkbox" data-k="backOnly"' + (c.backOnly ? " checked" : "") + '> Only the back and top (keep the face and fringe)</label>' +
      '<div><button data-a="nobun" style="' + BTN + '">✂ Remove the bun</button><button data-a="reset" style="' + BTN + '">↺ As it was</button></div>';
    var so = stylesOn(r);
    if (Object.keys(so).length) {
      h += '<div style="margin-top:8px"><b>Hairstyle</b> <span style="opacity:.6;font-size:11px">(change it any time)</span></div><div>' + STYLE_LBL.filter(function (L) { return L[0] === "bald" || so[L[0]]; }).map(function (L) {
        return '<button data-a="style" data-s="' + L[0] + '" style="' + BTN + (c.style === L[0] ? "background:rgba(224,69,123,0.9);" : "") + '">' + L[1] + '</button>';
      }).join("") + '</div>' + (so.open ? '<div style="opacity:.6;font-size:11px">Open hair is heavy (73k vertices): slower on phones.</div>' : '');
    }
    h += '<div style="margin-top:8px"><b>Hair meshes</b></div>';
    if (!hm.length) h += '<div style="opacity:.7;font-size:12px">None by name: the hair is part of the body (the sliders above still work).</div>';
    hm.forEach(function (m) {
      var key = meshKey(m), nm = m.name || ([].concat(m.material)[0] || {}).name || "hair";
      h += '<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;margin:2px 0"><span>' + esc(nm) + (m.isSkinnedMesh ? "" : ' <span style="opacity:.6">(not skinned)</span>') + '</span><span>' +
        '<button data-a="hide" data-m="' + esc(key) + '" style="' + BTN + '">' + (c.hide[key] ? "🙈 Hidden" : "👁 Shown") + '</button>' +
        (!m.isSkinnedMesh ? '<button data-a="pin" data-m="' + esc(key) + '" style="' + BTN + (c.pins[key] ? "background:rgba(39,120,90,0.95);" : "") + '" title="Pin it to the head so it turns with it">📌 Fix</button>' : '') + '</span></div>';
    });
    if (hm.length) h += '<div style="font-size:12px;margin-top:4px">Colour <input type="color" data-k="tint" value="' + (c.tint || "#2a1a12") + '"> ' + sl("tintAmt", "How much", c.tintAmt, 0, 1, 0.05) + '</div>';
    h += '<div style="margin-top:10px"><b>Hair & things on the body</b> <span style="opacity:.6;font-size:11px">(.glb / .gltf)</span></div>' +
      '<button data-a="load" style="' + BTN + 'background:#5ce1ff;color:#111;border:none">➕ Load hair or an object</button>';
    var bl = boneList(r);
    c.items.forEach(function (it) {
      var open1 = sel === it.id;
      h += '<div style="margin-top:6px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,0.06)"><div style="display:flex;justify-content:space-between;align-items:center">' +
        '<b style="font-size:12px">' + esc(it.name) + '</b><span><button data-a="isel" data-i="' + it.id + '" style="' + BTN + '">' + (open1 ? "▴" : "✏️") + '</button><button data-a="idel" data-i="' + it.id + '" style="' + BTN + '">🗑</button></span></div>';
      if (open1) {
        h += '<div style="font-size:12px">On <select data-i="' + it.id + '" data-k="bone">' + bl.map(function (b) { return '<option value="' + esc(b.name) + '"' + (b.name === it.bone ? " selected" : "") + '>' + esc(friendly(b.name)) + '</option>'; }).join("") + '</select></div>' +
          ["x", "y", "z"].map(function (ax, j) { return sl("pos" + j, "Move " + ax.toUpperCase() + " (m)", it.pos[j], -0.5, 0.5, 0.005, ' data-i="' + it.id + '"'); }).join("") +
          ["x", "y", "z"].map(function (ax, j) { return sl("rot" + j, "Turn " + ax.toUpperCase() + " (°)", it.rot[j], -180, 180, 1, ' data-i="' + it.id + '"'); }).join("") +
          sl("s", "Size", it.s, 0.1, 4, 0.02, ' data-i="' + it.id + '"');
      }
      h += '</div>';
    });
    h += '<div style="margin-top:8px;font-size:11px;opacity:.6">Saved for this character on this device.</div>';
    panel.innerHTML = h;
  }
  function edit(fn, rerender) { var c = cfg(); fn(c); save(c); applyAll(); if (rerender) render(); }
  function onClick(e) {
    var b = e.target.closest("button"); if (!b) return;
    var a = b.dataset.a;
    if (a === "close") { toggle(false); return; }
    if (a === "nobun") { edit(function (c) { c.k = 0; c.backOnly = true; }, true); toast("✂ The bun is taken in to the scalp"); return; }
    if (a === "reset") { edit(function (c) { c.k = 1; c.vol = 1; c.tintAmt = 0; c.hide = {}; }, true); return; }
    if (a === "style") {
      var sty = b.dataset.s;
      edit(function (c) { c.style = sty; }, true);
      // the body she walks about in when you play someone else wears it too
      var p = player(), src = p && p.customSrc;
      if (src) src.traverse(function (o) { if (o.isMesh && styleOf(o)) o.visible = styleOf(o) === sty; });
      return;
    }
    if (a === "hide") { edit(function (c) { c.hide[b.dataset.m] = !c.hide[b.dataset.m]; }, true); return; }
    if (a === "pin") { edit(function (c) { c.pins[b.dataset.m] = !c.pins[b.dataset.m]; }, true); toast("📌 Pinned to the head"); return; }
    if (a === "load") { pickFile(); return; }
    if (a === "isel") { sel = sel === b.dataset.i ? null : b.dataset.i; render(); return; }
    if (a === "idel") { edit(function (c) { c.items = c.items.filter(function (x) { return x.id !== b.dataset.i; }); }, true); return; }
  }
  function onInput(e) {
    var t = e.target, k = t.dataset.k; if (!k) return;
    var live = e.type === "input";
    if (t.dataset.i) {
      var id = t.dataset.i, c = cfg(), it = c.items.filter(function (x) { return x.id === id; })[0]; if (!it) return;
      if (k === "bone") it.bone = t.value;
      else if (/^pos/.test(k)) it.pos[+k.slice(3)] = +t.value;
      else if (/^rot/.test(k)) it.rot[+k.slice(3)] = +t.value;
      else if (k === "s") it.s = +t.value;
      save(c);
      var rec = placed.filter(function (p) { return p.item.id === id; })[0], r = rig();
      if (rec && k !== "bone") { rec.item = it; place(rec, rec.obj.parent); }
      else applyAll();
      var lb = t.parentNode && t.parentNode.querySelector("b"); if (lb && t.type === "range") lb.textContent = (+t.value).toFixed(2);
      return;
    }
    if (k === "backOnly") { edit(function (c) { c.backOnly = t.checked; }); return; }
    if (k === "tint") { edit(function (c) { c.tint = t.value; if (!c.tintAmt) c.tintAmt = 0.6; }, !live); return; }
    var lb2 = t.parentNode && t.parentNode.querySelector("b"); if (lb2) lb2.textContent = (+t.value).toFixed(2);
    if (live && (k === "k" || k === "vol")) { clearTimeout(onInput.t); onInput.t = setTimeout(function () { edit(function (c) { c[k] = +t.value; }); }, 60); return; }
    edit(function (c) { c[k] = +t.value; });
  }
  var fileInp = null;
  function pickFile() {
    if (!fileInp) {
      fileInp = document.createElement("input"); fileInp.type = "file"; fileInp.accept = ".glb,.gltf"; fileInp.style.display = "none";
      document.body.appendChild(fileInp);
      fileInp.onchange = function () { var f = fileInp.files && fileInp.files[0]; fileInp.value = ""; if (f) addFile(f); };
    }
    fileInp.click();
  }
  function addFile(f) {
    var r = rig(); if (!r) return Promise.resolve(null);
    var hi = headIndex(r), bone = hi >= 0 ? bonesOf(r)[hi].name : bonesOf(r)[0].name;
    return f.arrayBuffer().then(function (buf) {
      var id = "h" + Date.now().toString(36);
      return putFile({ id: id, name: f.name, buf: buf }).then(function () {
        var it = { id: id, file: id, name: f.name.replace(/\.(glb|gltf)$/i, ""), bone: bone, pos: [0, 0.1, -0.02], rot: [0, 0, 0], s: 1 };
        edit(function (c) { c.items.push(it); }); sel = id; render();
        toast("💇 " + it.name + " is on the head — move it, or pick another bone");
        return it;
      });
    }).catch(function (e) { toast("Couldn't keep the file: " + (e && e.message ? e.message : e)); });
  }
  function toggle(on) {
    open = on === undefined ? !open : !!on;
    if (open && !panel) {
      panel = document.createElement("div"); panel.id = "hair-studio";
      panel.addEventListener("click", onClick); panel.addEventListener("input", onInput); panel.addEventListener("change", onInput);
      ["pointerdown", "touchstart", "keydown", "keyup", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      document.body.appendChild(panel);
    }
    if (panel) { panel.style.cssText = css(); panel.style.display = open ? "block" : "none"; }
    if (open) render();
  }
  // a new body (another character, a costume change): its hair settings come back
  function update() {
    var r = rig(); if (!r || r === rigSeen) return;
    rigSeen = r; placed = [];
    setTimeout(function () { try { applyAll(); } catch (e) { if (window.console) console.warn("Hair:", e); } if (open) render(); }, 300);
  }
  function init(state) { st = state; setInterval(update, 1500); }
  return { init: init, toggle: toggle, isOpen: function () { return open; }, apply: applyAll, addFile: addFile, cfg: cfg, _placed: function () { return placed; }, _headIndex: function () { var r = rig(); return r ? headIndex(r) : -1; } };
})();
