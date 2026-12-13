/* MODULE 5e: FASHION STUDIO: a wardrobe studio for 3D clothes, shoes, nail
   polish and makeup, on whichever character you are playing.

   - A clean grey studio around her (the city is hidden while it is open) and
     a 360° camera: drag to turn, pinch or wheel to zoom, two fingers or right
     drag to move, with Front / Side / Back / Top / Bottom views, close-ups of
     the face and the feet, and a slow turntable.
   - 👗 Clothes: separate 3D items (built in, or your own .glb files uploaded
     from the device) worn on top of her outfit. An item only replaces the
     part of her outfit it covers (a top replaces her top, shoes her shoes),
     so taking it off always gives the outfit back.
     Each worn item can be fixed by hand. Clothes: off the skin (mm), tight or
     loose, up or down, hem length, which piece of a two-piece. Shoes: size,
     toe length, closed toe box, straps up the leg. Both: colour and sequin
     glitter.
   - 💅 Nails: polish colour and gloss, fingers and toes each on or off.
   - 💄 Makeup: lipstick, blush, eyeshadow and eyeliner, with colours,
     amounts and presets.
   - 💾 Save keeps the look for that character on this device. It becomes
     her outfit "✨ Studio look" in 👗 Outfit, and her nails and makeup stay
     whatever she wears. Closing without saving puts back the saved look.
   Files you upload stay on the device (IndexedDB) and are listed for every
   character. */
LVS.FashionStudio = (function () {
  var BUILTIN = [
    { id: "b-seq-top", name: "Sequin tank top (wine)", kind: "garment", src: "assets/clothes/burgundy_outfit.glb", p: { only: "top", tint: "#86525c", sequins: 1 } },
    { id: "b-seq-skirt", name: "Sequin mini skirt (wine)", kind: "garment", src: "assets/clothes/burgundy_outfit.glb", p: { only: "bottom", tint: "#86525c", sequins: 1 } },
    { id: "b-pumps", name: "Pointed pumps (wine sequin)", kind: "shoes", src: "assets/clothes/burgundy_heels.glb", p: { lenK: 1.3, toeBox: true, tint: "#d8c0c4", sequins: 1 } },
    { id: "b-laceup", name: "Lace-up block heels (red)", kind: "shoes", src: "assets/clothes/red_laceup_heels.glb", p: {} }
  ];
  var LIP_PRESETS = { "Natural": { lip: { color: "#b5545c", a: 0.45 }, blush: { color: "#e08a8a", a: 0.35 }, shadow: { color: "#9c7a6a", a: 0.3 }, liner: 0.3 },
    "Evening": { lip: { color: "#7a1426", a: 0.85 }, blush: { color: "#c86a6a", a: 0.45 }, shadow: { color: "#4a2a3a", a: 0.65 }, liner: 0.85 },
    "Bold red": { lip: { color: "#c0101c", a: 1 }, blush: { color: "#d97a7a", a: 0.3 }, shadow: { color: "#6a4a42", a: 0.35 }, liner: 1 },
    "Nude": { lip: { color: "#c08070", a: 0.6 }, blush: { color: "#d99a88", a: 0.3 }, shadow: { color: "#b08a78", a: 0.35 }, liner: 0.4 } };
  var NAIL_SW = ["#8c0a1e", "#c0101c", "#5a0a22", "#e0457b", "#f0a8b0", "#d9a58c", "#f2e4dc", "#111111", "#e86a3c", "#6a2a8a"];

  var st = function () { return LVS.State.state; };
  var open = false, panel = null, stage = null, btn = null, nav = null, tab = "clothes", spin = false, frame = "full";
  var look = null, saved = null, baseOutfit = null, keep = null, backdrop = null, hidden = [], expanded = null, files = [], pending = 0;

  /* ---------- the files you upload: IndexedDB ---------- */
  var dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error("no IndexedDB"));
      var r = indexedDB.open("lvs-fashion", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "id" }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
    return dbP;
  }
  function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("files", mode), s = t.objectStore("files"), q = fn(s); t.oncomplete = function () { res(q && q.result); }; t.onerror = function () { rej(t.error); }; }); }); }
  var urls = {};
  function fileUrl(id) {
    if (urls[id]) return Promise.resolve(urls[id]);
    return tx("readonly", function (s) { return s.get(id); }).then(function (rec) {
      if (!rec) throw new Error("uploaded file " + id + " is no longer on this device");
      return (urls[id] = URL.createObjectURL(rec.blob));
    });
  }
  function listFiles() {
    try { files = JSON.parse(localStorage.getItem("lvs-fashion-items") || "[]") || []; } catch (e) { files = []; }
    return files;
  }
  function saveFiles() { localStorage.setItem("lvs-fashion-items", JSON.stringify(files)); }
  function catalogue() { return BUILTIN.concat(listFiles().map(function (f) { return { id: f.id, name: f.name, kind: f.kind, src: "idb:" + f.id, p: {}, mine: true }; })); }
  function itemById(id) { var c = catalogue(); for (var i = 0; i < c.length; i++) if (c[i].id === id) return c[i]; return null; }

  /* ---------- whose look ---------- */
  function rig() { var p = st().player; return p && p.rig && !p.rig.isProcedural && p.joints ? p.rig : null; }
  function keyOf(r) { return r && (r._charId || (r === (st().player || {}).rig ? ((st().player.customSrc && st().player.customSrc.userData.charId) || "hero") : null)); }
  function loadLook(k) { try { return JSON.parse(localStorage.getItem("lvs-look-" + k) || "null"); } catch (e) { return null; } }
  function clone(o) { return JSON.parse(JSON.stringify(o === undefined ? null : o)); }
  function blankLook() { return { items: [], nails: null, makeup: {}, basePieces: null, baseName: null }; }

  /* ---------- an outfit from a look ---------- */
  // which parts of her a piece covers
  function slots(pc) {
    if (pc.kind === "glb") return pc.part === "shoes" ? ["shoes"] : pc.only === "top" ? ["top"] : pc.only === "bottom" ? ["bottom"] : ["top", "bottom"];
    if (pc.kind === "top" || pc.kind === "bikiniTop" || pc.kind === "sash") return ["top"];
    if (pc.kind === "bottom" || pc.kind === "skirt" || pc.kind === "bikiniBottom") return ["bottom"];
    if (pc.kind === "shoes") return ["shoes"];
    return [];
  }
  function itemPiece(it, w) {
    var p = Object.assign({}, it.p, w.p || {}), pc = { kind: "glb", src: it.src, part: it.kind === "shoes" ? "shoes" : "garment", _item: it.id };
    ["only", "lenK", "toeBox", "climb", "size", "ease", "loose", "dy", "len", "sequins"].forEach(function (k) { if (p[k] !== undefined && p[k] !== "" && p[k] !== "whole") pc[k] = p[k]; });
    if (p.tint) pc.tint = parseInt(String(p.tint).replace("#", ""), 16);
    if (p.sequins === false || p.sequins === 0) delete pc.sequins;
    return pc;
  }
  function outfitOf(L, k) {
    var items = (L.items || []).map(function (w) { var it = itemById(w.id); return it ? itemPiece(it, w) : null; }).filter(Boolean);
    var covered = {}; items.forEach(function (pc) { slots(pc).forEach(function (s) { covered[s] = 1; }); });
    // a piece of her outfit goes only if everything it covered is covered again: never less dressed
    var base = (L.basePieces || []).filter(function (pc) { var s = slots(pc); return !s.length || s.some(function (x) { return !covered[x]; }); });
    return { name: "✨ Studio look" + (k && k !== "hero" ? " (" + k + ")" : ""), who: k && k !== "hero" ? k : undefined, studio: true, pieces: clone(base).concat(items) };
  }
  function register(k, L) {
    var o = outfitOf(L, k), list = LVS.Wardrobe.OUTFITS;
    for (var i = 0; i < list.length; i++) if (list[i].name === o.name) { list[i].pieces = o.pieces; return list[i]; }
    list.push(o); return o;
  }
  // saved looks are outfits from the start, so a reload finds them by name
  (function () {
    if (!LVS.Wardrobe) return;
    for (var i = 0; i < localStorage.length; i++) { var kk = localStorage.key(i); if (kk && kk.indexOf("lvs-look-") === 0) { var L = loadLook(kk.slice(9)); if (L && L.items && L.items.length) register(kk.slice(9), L); } }
  })();

  /* ---------- nails and makeup on a body ---------- */
  function cosmetics(r, L, tries) {
    if (!r) return;
    var body = LVS.Wardrobe.bodyOf(r); if (!body) return;
    L = L || loadLook(keyOf(r));
    if (!L && !body.userData.lvsLook) return;
    L = L || {};
    var g = body.geometry;
    if (L.nails && (L.nails.fingers !== false || L.nails.toes !== false) && !g.attributes.aNail) LVS.Wardrobe.paintNails(r, body);
    var F = r._face || (open && LVS.Face ? LVS.Face.ensure(r) : null);
    LVS.Wardrobe.setLook(body, L, F);
    // makeup needs her face measured: try again once the face module has done it
    var M = L.makeup || {};
    if (!F && ((M.lip && M.lip.a) || (M.blush && M.blush.a) || (M.shadow && M.shadow.a) || M.liner) && (tries || 0) < 20)
      setTimeout(function () { cosmetics(r, null, (tries || 0) + 1); }, 1000);
  }
  function onDress(r) { if (open && r === rig()) return; cosmetics(r); }

  /* ---------- the studio stage ---------- */
  function playerRoot() { if (st().player.root) return st().player.root; var r = rig(), b = r && LVS.Wardrobe.bodyOf(r), o = b; while (o && o.parent && o.parent !== st().scene) o = o.parent; return o; }
  function buildBackdrop() {
    var g = new THREE.Group(), p = st().player;
    var sg = new THREE.SphereGeometry(7, 32, 16), cols = [];
    for (var i = 0; i < sg.attributes.position.count; i++) { var y = sg.attributes.position.getY(i) / 7, c = 0.62 + 0.22 * Math.max(0, y); cols.push(c, c, c * 1.02); }
    sg.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    g.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
    // the floor: seen from above only, so the bottom view looks up through it
    var fl = new THREE.Mesh(new THREE.CircleGeometry(6.5, 48), new THREE.MeshStandardMaterial({ color: 0x9a9a9e, roughness: 0.9 }));
    fl.rotation.x = -Math.PI / 2; fl.position.y = 0.002; fl.receiveShadow = true; g.add(fl);
    var hl = new THREE.HemisphereLight(0xffffff, 0x777777, 0.55); g.add(hl);
    var key = new THREE.DirectionalLight(0xffffff, 0.5); key.position.set(1.5, 3, 2.5); g.add(key); g.add(key.target);
    g.position.set(p.x, p.y || 0, p.z); g.userData.studio = true;
    return g;
  }
  function showStage(on) {
    var sc = st().scene;
    if (on) {
      var keepO = playerRoot(); hidden = [];
      sc.children.forEach(function (c) { if (c === keepO || c.isLight || !c.visible) return; hidden.push(c); c.visible = false; });
      backdrop = buildBackdrop(); sc.add(backdrop);
      hidden.fog = sc.fog; sc.fog = null;
    } else {
      hidden.forEach(function (c) { c.visible = true; });
      if (hidden.fog !== undefined) sc.fog = hidden.fog;
      hidden = [];
      if (backdrop) { sc.remove(backdrop); backdrop = null; }
    }
  }
  var FR = { full: { y: 0.88, d: 3.1 }, face: { y: 1.52, d: 0.75 }, top: { y: 1.25, d: 1.5 }, feet: { y: 0.16, d: 1.0 } };
  var _v = null;
  function camHook(cam) {
    var p = st().player; if (!open || !keep) return false;
    // she stands still while you dress her
    p.x = keep.x; p.z = keep.z; p.yaw = keep.yaw; if (p.vx !== undefined) { p.vx = 0; p.vz = 0; }
    if (spin) nav.yaw += 0.35;
    var hs = (p.customSrc && p.customSrc.userData.heroScale) || 1, f = FR[frame] || FR.full, ty = (p.y || 0) + f.y * hs;
    // close-ups aim at her own head / chest / feet
    var r = rig(), B = r && r.bones, v = _v || (_v = new THREE.Vector3()), wy = function (i) { return B[i] ? B[i].getWorldPosition(v).y : null; };
    if (B) {
      var head = wy(2), hips = wy(0), fl = wy(19), fr = wy(20);
      if (frame === "face" && head !== null) ty = head + 0.15 * hs;
      else if (frame === "top" && head !== null && hips !== null) ty = 0.4 * head + 0.6 * hips + 0.1 * hs;
      else if (frame === "feet" && fl !== null && fr !== null) ty = (fl + fr) / 2 - 0.02 * hs;
      else if (frame === "full" && head !== null && fl !== null) ty = (head + 0.12 * hs + Math.min(fl, fr) - 0.08) / 2;
    }
    LVS.StudioNav.aim(cam, nav, ty, f.d * hs / nav.zoom);
    // the panel covers the lower part of the screen: lift her into the space above it
    var up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), lift = panel ? Math.min(0.45, panel.offsetHeight / Math.max(1, innerHeight)) : 0;
    cam.position.addScaledVector(up, -lift * Math.tan(cam.fov * Math.PI / 360) * f.d * hs / nav.zoom);
    cam.position.x += p.x; cam.position.z += p.z;
    cam.updateMatrixWorld(true);
    return true;
  }

  /* ---------- live preview ---------- */
  var dressT = 0;
  function redress(now) {
    clearTimeout(dressT);
    dressT = setTimeout(function () {
      var r = rig(), p = st().player; if (!r) return;
      var o = outfitOf(look, keyOf(r));
      pending++; render();
      LVS.Wardrobe.dress(r, p.joints, o);
      setTimeout(function () { pending = Math.max(0, pending - 1); render(); }, 2500);
    }, now ? 0 : 350);
  }
  function liveCosmetics() { cosmetics(rig(), look); }
  function tintLive(w) {
    var r = rig(); if (!r || !r._cloth) return;
    r._cloth.forEach(function (c) { if (c.userData.glbCloth && c.userData.item === w.id && c.material && w.p && w.p.tint) c.material.color = new THREE.Color(w.p.tint); });
  }

  /* ---------- the panel ---------- */
  var CSS = "position:fixed;left:50%;bottom:8px;transform:translateX(-50%);width:min(460px,96vw);max-height:42vh;overflow:auto;z-index:2200;" +
    "background:rgba(18,16,28,0.94);color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:14px;padding:10px 12px;font:12px/1.35 system-ui;";
  function el(tag, css, html) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (html !== undefined) e.innerHTML = html; return e; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function button(txt, on, fn, title) {
    var b = el("button", "background:" + (on ? "#e0457b" : "rgba(255,255,255,.1)") + ";color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:10px;padding:5px 9px;font:600 12px system-ui;cursor:pointer;margin:2px;", txt);
    b.type = "button"; b.onclick = fn; if (title) b.title = title; return b;
  }
  function slider(label, val, min, max, step, fn, fmt, onEnd) {
    var row = el("div", "display:flex;align-items:center;gap:8px;margin:3px 0;");
    var l = el("span", "flex:0 0 112px;opacity:.85", label), v = el("span", "flex:0 0 46px;text-align:right;opacity:.7");
    var r = el("input"); r.type = "range"; r.min = min; r.max = max; r.step = step; r.value = val; r.style.cssText = "flex:1;min-width:0;";
    var show = function () { v.textContent = fmt ? fmt(+r.value) : (+r.value).toFixed(2); };
    r.oninput = function () { show(); fn(+r.value); };
    if (onEnd) r.onchange = function () { onEnd(+r.value); };
    show(); row.appendChild(l); row.appendChild(r); row.appendChild(v);
    return row;
  }
  function check(label, on, fn) {
    var row = el("label", "display:inline-flex;align-items:center;gap:6px;margin:3px 8px 3px 0;cursor:pointer;");
    var c = el("input"); c.type = "checkbox"; c.checked = on; c.onchange = function () { fn(c.checked); };
    row.appendChild(c); row.appendChild(el("span", "", label)); return row;
  }
  function color(label, val, fn) {
    var row = el("div", "display:flex;align-items:center;gap:8px;margin:3px 0;");
    row.appendChild(el("span", "flex:0 0 112px;opacity:.85", label));
    var c = el("input"); c.type = "color"; c.value = val; c.oninput = function () { fn(c.value); };
    row.appendChild(c); return row;
  }
  function sub(t) { return el("div", "font-weight:600;margin:8px 0 2px", t); }

  function worn(id) { for (var i = 0; i < look.items.length; i++) if (look.items[i].id === id) return look.items[i]; return null; }
  function wear(it, on) {
    if (on) {
      // one item per part: new shoes replace the shoes you had on, a top the top...
      var pc = itemPiece(it, { p: {} }), mine = slots(pc);
      look.items = look.items.filter(function (w) { var o = itemById(w.id); if (!o) return false; var s = slots(itemPiece(o, w)); return !s.some(function (x) { return mine.indexOf(x) >= 0; }); });
      look.items.push({ id: it.id, p: {} }); expanded = it.id;
    } else look.items = look.items.filter(function (w) { return w.id !== it.id; });
    redress(true); render();
  }
  function fitControls(box, it, w) {
    var P = w.p = w.p || {}, d = it.p || {}, get = function (k, def) { return P[k] !== undefined ? P[k] : (d[k] !== undefined ? d[k] : def); };
    var setR = function (k) { return function (v) { P[k] = v; }; }, apply = function () { redress(); };
    if (it.kind === "shoes") {
      box.appendChild(slider("Size", get("size", 1), 0.85, 1.2, 0.01, setR("size"), function (v) { return Math.round(v * 100) + "%"; }, apply));
      box.appendChild(slider("Toe length", get("lenK", 1), 1, 1.5, 0.01, setR("lenK"), function (v) { return "+" + Math.round((v - 1) * 100) + "%"; }, apply));
      var cr = el("div");
      cr.appendChild(check("Closed toe (grow over her toes)", !!get("toeBox", false), function (on) { P.toeBox = on; apply(); }));
      cr.appendChild(check("Straps up the leg to the knee", get("climb", true) !== false, function (on) { P.climb = on; apply(); }));
      box.appendChild(cr);
    } else {
      var pr = el("div", "margin:2px 0;"); pr.appendChild(el("span", "opacity:.85;margin-right:6px", "Piece:"));
      [["whole", "Whole"], ["top", "Top only"], ["bottom", "Bottom only"]].forEach(function (o) { pr.appendChild(button(o[1], (get("only", "whole") || "whole") === o[0], function () { P.only = o[0]; redress(true); render(); })); });
      box.appendChild(pr);
      box.appendChild(slider("Off the skin", get("ease", 5), 1, 15, 0.5, setR("ease"), function (v) { return v.toFixed(1) + "mm"; }, apply));
      box.appendChild(slider("Tight ↔ loose", get("loose", 0), 0, 1, 0.01, setR("loose"), function (v) { return Math.round(v * 100) + "%"; }, apply));
      box.appendChild(slider("Down ↕ up", get("dy", 0), -40, 40, 1, setR("dy"), function (v) { return v.toFixed(0) + "mm"; }, apply));
      box.appendChild(slider("Hem length", get("len", 1), 0.6, 1.6, 0.01, setR("len"), function (v) { return Math.round(v * 100) + "%"; }, apply));
    }
    box.appendChild(color("Colour", get("tint", "#ffffff"), function (c) { P.tint = c; tintLive(w); }));
    var gl = el("div"); gl.appendChild(check("Sequin glitter", !!get("sequins", 0), function (on) { P.sequins = on ? 1 : 0; apply(); }));
    gl.appendChild(button("Reset fit", false, function () { w.p = it.p.only ? { only: it.p.only } : {}; redress(true); render(); }));
    box.appendChild(gl);
  }
  function renderClothes(body) {
    var r = rig();
    body.appendChild(el("div", "opacity:.8;margin-bottom:4px", "Worn over: <b>" + esc(look.baseName || "her outfit") + "</b>. An item replaces only the part it covers." + (pending ? " <span style='color:#ffb3cf'>Fitting…</span>" : "")));
    var cat = catalogue();
    [["garment", "Clothes"], ["shoes", "Shoes"]].forEach(function (grp) {
      body.appendChild(sub(grp[0] === "shoes" ? "👠 " + grp[1] : "👗 " + grp[1]));
      cat.filter(function (it) { return it.kind === grp[0]; }).forEach(function (it) {
        var w = worn(it.id), row = el("div", "display:flex;align-items:center;gap:4px;padding:3px 0;border-top:1px solid rgba(255,255,255,.07);");
        row.appendChild(el("span", "flex:1;" + (w ? "color:#ffb3cf;font-weight:600" : ""), esc(it.name) + (it.mine ? " <span style='opacity:.55'>(yours)</span>" : "")));
        row.appendChild(button(w ? "Take off" : "Wear", !!w, function () { wear(it, !w); }));
        if (w) row.appendChild(button(expanded === it.id ? "Fit ▴" : "Fit ▾", false, function () { expanded = expanded === it.id ? null : it.id; render(); }));
        if (it.mine) row.appendChild(button("🗑", false, function () { if (!confirm("Delete " + it.name + " from this device?")) return; removeFile(it.id); }, "Delete"));
        body.appendChild(row);
        if (w && expanded === it.id) { var box = el("div", "margin:2px 0 6px 10px;padding:6px;border-radius:10px;background:rgba(255,255,255,.06)"); fitControls(box, it, w); body.appendChild(box); }
      });
    });
    // your own files
    var up = el("div", "margin-top:8px;padding:6px;border-radius:10px;background:rgba(255,255,255,.06)");
    up.appendChild(el("div", "font-weight:600;margin-bottom:3px", "⬆ Add your own (.glb)"));
    var kind = el("select", "background:#2a2638;color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:8px;padding:3px;margin-right:6px");
    kind.innerHTML = "<option value='garment'>Clothes</option><option value='shoes'>Shoes (a pair, side by side)</option>";
    var fi = el("input"); fi.type = "file"; fi.accept = ".glb,model/gltf-binary"; fi.style.cssText = "max-width:190px";
    fi.onchange = function () { if (fi.files && fi.files[0]) addFile(fi.files[0], kind.value); };
    up.appendChild(kind); up.appendChild(fi);
    up.appendChild(el("div", "opacity:.6;margin-top:3px", "A plain mesh (no bones needed), standing upright, front facing +Z. It is fitted to her body, then fix it with Fit."));
    body.appendChild(up);
    if (!r) body.appendChild(el("div", "opacity:.8", "Play as a character to dress her."));
  }
  function renderNails(body) {
    var N = look.nails = look.nails || { color: "#8c0a1e", fingers: true, toes: true, gloss: 0.6 };
    var on = el("div"); on.appendChild(check("Finger nails", N.fingers !== false, function (v) { N.fingers = v; liveCosmetics(); }));
    on.appendChild(check("Toe nails", N.toes !== false, function (v) { N.toes = v; liveCosmetics(); }));
    body.appendChild(on);
    var sw = el("div", "margin:4px 0;");
    NAIL_SW.forEach(function (c) { var b = el("button", "width:26px;height:26px;border-radius:50%;margin:2px;cursor:pointer;background:" + c + ";border:2px solid " + (N.color === c ? "#fff" : "rgba(255,255,255,.25)")); b.type = "button"; b.onclick = function () { N.color = c; liveCosmetics(); render(); }; sw.appendChild(b); });
    body.appendChild(sw);
    body.appendChild(color("Any colour", N.color || "#8c0a1e", function (c) { N.color = c; liveCosmetics(); }));
    body.appendChild(slider("Gloss", N.gloss !== undefined ? N.gloss : 0.6, 0, 1, 0.01, function (v) { N.gloss = v; liveCosmetics(); }));
    var vb = el("div"); vb.appendChild(button("👀 Look at the hands", false, function () { frame = "top"; nav.setView(st().player.yaw * 180 / Math.PI + 35, -10); }));
    vb.appendChild(button("👀 Look at the feet", false, function () { frame = "feet"; nav.setView(st().player.yaw * 180 / Math.PI, 18); }));
    body.appendChild(vb);
  }
  function renderMakeup(body) {
    var M = look.makeup = look.makeup || {};
    var part = function (k, label, defC, max) {
      var o = M[k] = M[k] || { color: defC, a: 0 };
      body.appendChild(sub(label));
      body.appendChild(color("Colour", o.color, function (c) { o.color = c; liveCosmetics(); }));
      body.appendChild(slider("Amount", o.a, 0, max || 1, 0.01, function (v) { o.a = v; liveCosmetics(); }, function (v) { return Math.round(v * 100) + "%"; }));
    };
    var pr = el("div"); pr.appendChild(el("span", "opacity:.85;margin-right:4px", "Presets:"));
    Object.keys(LIP_PRESETS).forEach(function (n) { pr.appendChild(button(n, false, function () { var keepS = M.lipSize; look.makeup = clone(LIP_PRESETS[n]); look.makeup.lipSize = keepS; liveCosmetics(); render(); })); });
    pr.appendChild(button("None", false, function () { look.makeup = {}; liveCosmetics(); render(); }));
    body.appendChild(pr);
    part("lip", "💋 Lipstick", "#a0142a");
    body.appendChild(slider("Lip size", M.lipSize || 1, 0.7, 1.3, 0.01, function (v) { M.lipSize = v; liveCosmetics(); }));
    part("blush", "🌸 Blush", "#e07a80");
    part("shadow", "👁 Eyeshadow", "#5a3a4a");
    body.appendChild(sub("✒ Eyeliner"));
    body.appendChild(slider("Amount", M.liner || 0, 0, 1, 0.01, function (v) { M.liner = v; liveCosmetics(); }, function (v) { return Math.round(v * 100) + "%"; }));
    var vb = el("div"); vb.appendChild(button("👀 Look at the face", false, function () { frame = "face"; nav.setView(st().player.yaw * 180 / Math.PI, 0); }));
    body.appendChild(vb);
    if (!rig() || !rig()._face) body.appendChild(el("div", "opacity:.7;margin-top:4px", "Makeup needs a face the game can read (Face Studio)."));
  }
  function render() {
    if (!panel || !open) return;
    var sc = panel.scrollTop;
    panel.innerHTML = "";
    var head = el("div", "display:flex;align-items:center;gap:6px;margin-bottom:6px;");
    head.appendChild(el("b", "font-size:13px;flex:1", "👗 Fashion Studio"));
    head.appendChild(button("✕", false, function () { toggle(false); }, "Close (unsaved changes are put back)"));
    panel.appendChild(head);
    // views
    var vw = el("div", "margin-bottom:4px;"), y0 = st().player.yaw * 180 / Math.PI;
    [["Front", 0, 0], ["Side", 90, 0], ["Back", 180, 0], ["Top", 0, 89], ["Bottom", 0, -89]].forEach(function (v) { vw.appendChild(button(v[0], false, function () { frame = "full"; nav.zoom = 1; nav.panX = 0; nav.panY = 0; nav.setView(y0 + v[1], v[2]); })); });
    vw.appendChild(button("Face", frame === "face", function () { frame = "face"; nav.setView(y0, 0); render(); }));
    vw.appendChild(button("Feet", frame === "feet", function () { frame = "feet"; nav.setView(y0 + 30, 15); render(); }));
    vw.appendChild(button(spin ? "⏸ Turn" : "🔄 Turn", spin, function () { spin = !spin; render(); }));
    panel.appendChild(vw);
    var tabs = el("div", "margin-bottom:6px;");
    [["clothes", "👗 Clothes"], ["nails", "💅 Nails"], ["makeup", "💄 Makeup"]].forEach(function (t) { tabs.appendChild(button(t[1], tab === t[0], function () { tab = t[0]; render(); })); });
    panel.appendChild(tabs);
    var body = el("div"); panel.appendChild(body);
    if (tab === "clothes") renderClothes(body); else if (tab === "nails") renderNails(body); else renderMakeup(body);
    var foot = el("div", "margin-top:8px;border-top:1px solid rgba(255,255,255,.15);padding-top:6px;");
    foot.appendChild(button("💾 Save look", false, save));
    foot.appendChild(button("Undo changes", false, function () { look = clone(saved) || startLook(); redress(true); liveCosmetics(); render(); }));
    foot.appendChild(button("Take all off", false, function () { look.items = []; redress(true); render(); }));
    panel.appendChild(foot);
    panel.scrollTop = sc;
  }
  function toast(t) { if (window.showToast) window.showToast(t, 1600); }

  /* ---------- files ---------- */
  function addFile(file, kind) {
    if (!/\.glb$/i.test(file.name) && file.type !== "model/gltf-binary") { toast("That isn't a .glb file"); return; }
    var id = "u" + Date.now().toString(36), name = file.name.replace(/\.glb$/i, "").replace(/[_-]+/g, " ").slice(0, 40);
    tx("readwrite", function (s) { return s.put({ id: id, blob: file }); }).then(function () {
      listFiles(); files.push({ id: id, name: name, kind: kind }); saveFiles();
      toast("Added " + name + ". Fitting it on her…");
      wear(itemById(id), true);
    }).catch(function (e) { toast("Could not keep the file on this device: " + (e && e.message || e)); });
  }
  function removeFile(id) {
    tx("readwrite", function (s) { return s.delete(id); }).catch(function () {});
    listFiles(); files = files.filter(function (f) { return f.id !== id; }); saveFiles();
    if (worn(id)) wear({ id: id }, false); else render();
  }

  /* ---------- open, close, save ---------- */
  function currentBase(r) {
    // what she is wearing now (the studio look's own base when she wears one)
    var prev = loadLook(keyOf(r));
    var o = r._outfit;
    if (o && o.studio && prev && prev.basePieces) return { name: prev.baseName, pieces: prev.basePieces };
    return o ? { name: o.name, pieces: o.pieces || [] } : { name: null, pieces: [] };
  }
  function startLook() {
    var r = rig(), L = clone(loadLook(keyOf(r))) || blankLook(), b = currentBase(r);
    if (!L.basePieces || !(r._outfit && r._outfit.studio)) { L.basePieces = clone(b.pieces); L.baseName = b.name; }
    return L;
  }
  function save() {
    var r = rig(); if (!r) return;
    var k = keyOf(r), L = clone(look);
    localStorage.setItem("lvs-look-" + k, JSON.stringify(L));
    saved = clone(L);
    var o = register(k, L);
    if (LVS.Main.wearOutfit) LVS.Main.wearOutfit(o);
    if (keep) keep.outfit = r._outfit;
    toast("Look saved: " + o.name);
  }
  function toggle(on) {
    open = on === undefined ? !open : on;
    var r = rig();
    if (open && !r) { open = false; toast("Play as a character to use the Fashion Studio"); return; }
    if (open) {
      if (LVS.FaceStudio && LVS.FaceStudio.isOpen()) LVS.FaceStudio.toggle(false);
      var p = st().player;
      keep = { x: p.x, z: p.z, yaw: p.yaw, outfit: r._outfit };
      look = startLook(); saved = clone(loadLook(keyOf(r)));
      if (LVS.Face) LVS.Face.ensure(r);
      if (!stage) {
        stage = el("div", "position:fixed;inset:0;z-index:2150;touch-action:none;background:transparent;display:none;"); stage.id = "fashion-stage";
        document.body.appendChild(stage);
        nav = LVS.StudioNav.create(stage, { zoomMin: 0.5, zoomMax: 5, isActive: function () { return open; }, halfExtents: function (z) { return { w: 1.2 / z, h: 1.6 / z }; } });
      }
      nav.yaw = p.yaw * 180 / Math.PI; nav.pitch = 4; nav.zoom = 1; nav.panX = 0; nav.panY = 0; frame = "full"; spin = false;
      if (!panel) { panel = el("div", CSS); panel.id = "fashion-studio"; document.body.appendChild(panel); }
      if (!document.getElementById("fashion-css")) { var css = el("style"); css.id = "fashion-css";
        css.textContent = "body.lvs-fashion-on > *:not(#webgl-canvas):not(#fashion-stage):not(#fashion-studio):not(#toast):not(script):not(style){visibility:hidden!important}"; document.head.appendChild(css); }
      document.body.classList.add("lvs-fashion-on");
      stage.style.display = "block"; panel.style.display = "block";
      showStage(true);
      st().studioCam = camHook;
      liveCosmetics();
      render();
    } else {
      if (stage) stage.style.display = "none";
      if (panel) panel.style.display = "none";
      document.body.classList.remove("lvs-fashion-on");
      showStage(false);
      st().studioCam = null;
      spin = false;
      // put back what was saved (or what she wore before)
      var L0 = saved, now = JSON.stringify(look), was = JSON.stringify(L0 || null);
      look = null;
      if (r) {
        if (now !== was && keep) LVS.Wardrobe.dress(r, st().player.joints, keep.outfit && keep.outfit.studio && L0 ? register(keyOf(r), L0) : keep.outfit);
        cosmetics(r, L0 || {});
      }
      keep = null;
    }
    if (btn) btn.style.background = open ? "rgba(224,69,123,0.9)" : "rgba(27,30,39,0.85)";
  }
  function init() {
    if (btn) return;
    btn = document.createElement("button");
    btn.id = "btn-fashion-studio"; btn.type = "button"; btn.textContent = "👠 Fashion Studio";
    btn.style.cssText = "background:rgba(27,30,39,0.85);color:#fff;border:1px solid rgba(255,255,255,0.25);border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    btn.onclick = function () { toggle(); };
    LVS.State.sideButton(btn, 2);
  }
  return { init: init, toggle: toggle, isOpen: function () { return open; }, fileUrl: fileUrl, onDress: onDress, cosmetics: cosmetics, outfitOf: outfitOf, _look: function () { return look; } };
})();
