/* MODULE 6c: THE CAST — Zia and Ria, playable characters who live in the
   crowd. Each is a bare base body (assets/zia.glb, assets/ria.glb, built from
   the user's own scans), auto-rigged at load like "Load 3D", dressed by the
   wardrobe, and walking the city with a mind (js/06b-minds.js) like everyone
   else. "👥 Cast" swaps who you play: the character you leave keeps walking
   as an NPC where you left her, in her own clothes.
   "➕ Put your character in the city" takes any .glb/.gltf/.obj, auto-rigs it
   and swaps it in for the nearest crowd NPC (it takes over that person's
   place and mind). Added characters are kept in IndexedDB and come back on
   the next visit. */
LVS.Cast = (function () {
  var DEFS = [
    // heights in metres, including the hair bun (models are normalised to 1.75)
    { id: "zia", name: "Zia", file: "assets/zia.glb", height: 1.57, outfit: "Campus", at: [-12.2, 34], dir: -1 },
    { id: "ria", name: "Ria", file: "assets/ria.glb", height: 1.66, outfit: "Linen day", at: [12.0, 18], dir: 1 },
    { id: "anya", name: "Anya", file: "assets/anya.glb", height: 1.63, outfit: "Silk saree", at: [-12.0, -24], dir: 1, nails: true }
  ];
  var HERO = { id: "hero", name: "Hero" };
  var st = null, recs = {}, order = [], active = "hero", btn = null, panel = null, started = false;

  function base() { return location.origin + location.pathname.replace(/[^\/]*$/, ""); }

  /* What makes a character the player's (st.player keeps these). */
  var KEYS = ["customSrc", "rig", "root", "joints", "extraBones", "coreImpact", "coreEdits", "restPose", "flipped"];
  function snapshot(p) { var s = {}; KEYS.forEach(function (k) { s[k] = p[k]; }); return s; }

  function makePed(rec, snap, x, z, yaw) {
    var p = rec.ped;
    if (!p) {
      p = rec.ped = { kind: "walk", dir: 1, spd: 1.3, phase: 0, r: 0.28, role: "adult", entryG: "f",
        cast: rec.id, castName: rec.name, animT: Math.random() * 3 };
      st.peds.push(p);
    }
    p.cast = rec.id; p.castName = rec.name;
    if (p.mind) p.mind.name = rec.name;
    p.mesh = snap.root; p.cust = snap; p.off = false;
    p.x = x; p.z = z; p.vx = 0; p.vz = 0;
    p.dir = Math.cos(yaw) >= 0 ? 1 : -1;
    snap.root.position.set(x, LVS.Physics.groundY(x, z), z);
    snap.root.rotation.y = yaw;
    snap.root.visible = true;
    if (p.mind) { p.mind.state = "plan"; p.mind.path = []; p.mind.face = yaw; }
    return p;
  }

  function load(def) {
    return (def.src ? Promise.resolve(def.src) : def.buf ? loadBuf(def) : LVS.Character.loadFromUrl(base() + def.file)).then(function (src) {
      if (def.bare !== false) src.userData.baseBody = true;
      src.userData.charId = def.id;
      if (def.outfit) src.userData.defaultOutfit = def.outfit;
      src.userData.heroScale = def.height / 1.75;
      // the character's saved Rig Studio settings, or a fresh auto-rig
      var d = LVS.Main.buildSavedRig(src), rig = d.rig;
      LVS.Main.prepCustomRig(rig, d.joints, src);
      rig._charId = def.id;
      if (def.nails && LVS.Wardrobe.paintNails) LVS.Wardrobe.paintNails(rig);     // red polish on her toe and finger nails
      var snap = { customSrc: src, rig: rig, root: rig.root, joints: d.joints, extraBones: d.extraBones, coreImpact: d.coreImpact,
        coreEdits: d.coreEdits, restPose: d.restPose, flipped: d.flipped };
      var rec = recs[def.id] = { id: def.id, name: def.name, def: def, added: !!def.added };
      order.push(def.id);
      st.scene.add(rig.root);
      var into = def.added && takeOverNearest(def);
      if (into) { rec.ped = into; snap.root.rotation.y = into.mesh ? into.mesh.rotation.y : 0; retire(into); makePed(rec, snap, into.x, into.z, snap.root.rotation.y); }
      else makePed(rec, snap, def.at[0], def.at[1], def.dir > 0 ? 0 : Math.PI);
      renderPanel();
      return rec;
    });
  }

  /* ---- your own characters in the crowd ---- */
  function loadBuf(def) {
    var file = new File([def.buf], def.fileName || (def.id + ".glb"));
    var url = URL.createObjectURL(file);
    return LVS.Character.loadFile({ file: file, blobUrl: url }).finally(function () { URL.revokeObjectURL(url); });
  }
  // the crowd NPC nearest to (x,z) whose body is a ready-made avatar
  function takeOverNearest(def) {
    var best = null, bd = 1e9, x = def.at[0], z = def.at[1];
    st.peds.forEach(function (q) {
      if (q.cast || q.off || q.kind !== "walk" || q.role === "kid" || q.role === "police") return;
      var d = Math.hypot(q.x - x, q.z - z);
      if (d < bd) { bd = d; best = q; }
    });
    return best;
  }
  // remove a crowd NPC's own body; its mind (memories, trust) stays
  function retire(q) {
    var was = q.mind && q.mind.name;
    if (q.mesh && q.mesh.parent) q.mesh.parent.remove(q.mesh);
    q.human = null; q.rig = null;
    q.cast = q.cast || "x"; q.animT = 0; q.entryG = "f";
    return was;
  }
  function makeId() { return "c" + Date.now().toString(36); }
  function dbOpen() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error("no IndexedDB"));
      var r = indexedDB.open("lvs-cast", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("chars", { keyPath: "id" }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function dbDo(mode, fn) {
    return dbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction("chars", mode), os = tx.objectStore("chars"), out = fn(os);
        tx.oncomplete = function () { res(out && out.result); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function addCharacter(file, name, height, bare) {
    if (!file) return Promise.reject(new Error("no file"));
    var p = st.player, a = p.yaw || 0;
    // nearest NPC to a spot just ahead of you
    var at = [p.x - Math.sin(a) * 3, p.z - Math.cos(a) * 3];
    return file.arrayBuffer().then(function (buf) {
      var def = { id: makeId(), name: name || "Guest", height: height || 1.65, bare: bare, outfit: bare ? "Street denim" : null,
        at: at, dir: 1, added: true, buf: buf, fileName: file.name };
      return load(def).then(function (rec) {
        dbDo("readwrite", function (os) { return os.put({ id: def.id, name: def.name, height: def.height, bare: bare, fileName: file.name, buf: buf }); })
          .catch(function () { if (window.showToast) window.showToast("Couldn't save " + def.name + " for next time", 2200); });
        return rec;
      });
    });
  }
  function removeCharacter(id) {
    var r = recs[id];
    if (!r || !r.added || id === active) return;
    if (r.ped) { if (r.ped.mesh && r.ped.mesh.parent) r.ped.mesh.parent.remove(r.ped.mesh); r.ped.off = true; r.ped.cust = null; r.ped.mesh = null; }
    delete recs[id]; order = order.filter(function (o) { return o !== id; });
    localStorage.removeItem("lvs-outfit-name-" + id); localStorage.removeItem("lvs-rig-" + id); localStorage.removeItem("lvs-outfit-name-custom-" + id);
    dbDo("readwrite", function (os) { return os.delete(id); }).catch(function () {});
    renderPanel();
  }
  function loadSaved() {
    return dbDo("readonly", function (os) { return os.getAll(); }).then(function (list) {
      return (list || []).reduce(function (chain, c) {
        return chain.then(function () {
          return load({ id: c.id, name: c.name, height: c.height, bare: c.bare, outfit: c.bare ? "Street denim" : null,
            at: [0, 0], dir: 1, added: true, buf: c.buf, fileName: c.fileName });
        }).catch(function (e) { if (window.console) console.warn("Cast: saved " + c.name + " failed:", e && e.message ? e.message : e); });
      }, Promise.resolve());
    }).catch(function () {});
  }

  /* Starts once the hero is rigged, so the cast never slows her down. */
  function start(state) {
    if (started) return;
    started = true; st = state;
    recs.hero = { id: "hero", name: HERO.name };
    order.push("hero");
    var wait = setInterval(function () {
      var p = st.player;
      if (!(p.customSrc && p.rig && !p.rig.isProcedural && p.joints && st.peds)) return;
      clearInterval(wait);
      makeButton();
      DEFS.forEach(function (def) { status[def.id] = "waiting"; });
      DEFS.reduce(function (chain, def) {
        return chain.then(function () { return tryLoad(def); });
      }, Promise.resolve()).then(loadSaved).then(function () {
        var want = localStorage.getItem("lvs-active-char");
        if (want && want !== "hero" && recs[want] && recs[want].ped) playAs(want, true);
      });
    }, 500);
  }

  // each built-in cast member's state, shown in the panel until she arrives
  var status = {};
  function tryLoad(def) {
    status[def.id] = "loading"; renderPanel();
    return load(def).then(function () { delete status[def.id]; renderPanel(); }).catch(function (e) {
      var tg = e && e.target, msg = e && e.message ? e.message
        : tg && tg.status ? "download failed (HTTP " + tg.status + ")" : "download failed (network)";
      status[def.id] = "failed: " + msg.slice(0, 60);
      if (window.console) console.warn("Cast: " + def.name + " failed to load:", msg);
      renderPanel();
    });
  }

  /* Swap who the player controls. */
  function playAs(id, quiet) {
    var p = st.player, to = recs[id];
    if (!to || id === active) return false;
    if (p.inVehicle) { if (window.showToast) window.showToast("Get out of the vehicle first", 1800); return false; }
    if (!to.ped || to.ped.off || !to.ped.cust) return false;
    if (!(p.rig && !p.rig.isProcedural)) return false;
    var from = recs[active] || (recs[active] = { id: active, name: active });
    // the character we leave becomes an NPC where we stood
    var leave = snapshot(p);
    makePed(from, leave, p.x, p.z, p.yaw);
    // the chosen one becomes the player where she stood
    var tp = to.ped, take = tp.cust;
    tp.off = true; tp.cust = null; tp.mesh = null;
    p.x = tp.x; p.z = tp.z; p.y = LVS.Physics.groundY(p.x, p.z); p.vy = 0; p.onGround = true;
    p.yaw = take.root.rotation.y;
    KEYS.forEach(function (k) { p[k] = take[k]; });
    p.humanRig = null;
    p.root.position.set(p.x, p.y, p.z);
    active = id;
    localStorage.setItem("lvs-active-char", id);
    LVS.Main.playerChanged();
    renderPanel();
    if (!quiet && window.showToast) window.showToast("You are now " + to.name, 1800);
    return true;
  }

  /* Pedestrians call this for cast NPCs: the same animator as the player. */
  function animate(p, dt, moving, speed) {
    var c = p.cust;
    if (!c || !c.rig) return;
    p.animT += dt * (moving ? Math.max(0.6, Math.min(1.5, speed / 1.3)) : 1);
    LVS.Animator.update(c.rig, moving ? "walk" : "idle", p.animT, c.restPose, null);
    // blinking and the odd smile, close to the player only
    var pl = LVS.State.state.player, m = p.mesh;
    if (LVS.Face && m && pl && (m.position.x - pl.x) * (m.position.x - pl.x) + (m.position.z - pl.z) * (m.position.z - pl.z) < 400) LVS.Face.updateNpc(c.rig, dt, p);
  }

  var busy = false;
  function addFromPanel() {
    var f = panel.querySelector("#cast-file"), file = f && f.files && f.files[0];
    if (!file) { window.showToast("Pick a .glb, .gltf or .obj first", 1800); return; }
    var name = (panel.querySelector("#cast-name").value || "").trim() || file.name.replace(/\.[^.]+$/, "").slice(0, 20);
    var h = Math.max(1.2, Math.min(2.1, parseFloat(panel.querySelector("#cast-h").value) || 1.65));
    var bare = panel.querySelector("#cast-bare").checked;
    busy = true; renderPanel();
    addCharacter(file, name, h, bare).then(function (rec) {
      window.showToast(rec.name + " is in the city now", 2200);
    }).catch(function (e) {
      window.showError ? window.showError("Couldn't add " + name + ": " + (e && e.message ? e.message : e), false) : 0;
    }).finally(function () { busy = false; renderPanel(); });
  }

  /* ---- UI: floating "👥 Cast" button and panel (game screen only) ---- */
  var panelTimer = 0;
  function makeButton() {
    if (btn) return;
    btn = document.createElement("button");
    btn.id = "btn-cast"; btn.type = "button"; btn.textContent = "👥 Cast";
    btn.style.cssText = "position:fixed;top:192px;right:12px;z-index:2000;background:rgba(27,30,39,0.85);color:#fff;" +
      "border:1px solid rgba(255,255,255,0.25);border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    btn.onclick = function () {
      if (!panel) {
        panel = document.createElement("div");
        panel.id = "cast-panel";
        panel.style.cssText = "position:fixed;top:12px;right:12px;width:min(300px,88vw);z-index:2002;background:rgba(18,16,28,0.94);" +
          "color:#fff;border:1px solid rgba(255,255,255,0.18);border-radius:16px;padding:12px;font:13px system-ui;display:none;";
        document.body.appendChild(panel);
        panel.addEventListener("click", function (e) {
          var b = e.target.closest("[data-c]"); if (!b) return;
          if (b.dataset.c === "close") { panel.style.display = "none"; return; }
          if (b.dataset.c === "add") { addFromPanel(); return; }
          if (b.dataset.retry) { var dd = DEFS.filter(function (x) { return x.id === b.dataset.retry; })[0]; if (dd) tryLoad(dd); return; }
          if (b.dataset.rm) { if (confirm("Remove " + recs[b.dataset.rm].name + " from the city?")) removeCharacter(b.dataset.rm); return; }
          if (playAs(b.dataset.c)) panel.style.display = "none";
        });
      }
      panel.style.display = panel.style.display === "none" ? "block" : "none";
      renderPanel();
      // distances and loading progress stay current while the panel is open
      if (!panelTimer) panelTimer = setInterval(function () {
        if (!panel || panel.style.display === "none") { clearInterval(panelTimer); panelTimer = 0; return; }
        renderPanel();
      }, 1000);
    };
    LVS.State.sideButton(btn, 3);
  }
  function renderPanel() {
    if (!panel || panel.style.display === "none") return;
    var p = st.player, h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
      '<b style="font-size:15px">👥 Cast</b><button type="button" data-c="close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>' +
      '<div style="opacity:.7;margin-bottom:8px;font-size:11px">Play as anyone here. The one you leave walks on in the city, in her own clothes.</div>';
    order.forEach(function (id) {
      var r = recs[id]; if (!r) return;
      var me = id === active, ped = r.ped;
      var where = me ? "you" : (ped && !ped.off ? Math.round(Math.hypot(ped.x - p.x, ped.z - p.z)) + " m away" : "…");
      h += '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-top:1px solid rgba(255,255,255,.08)">' +
        '<span><b>' + r.name + '</b> <span style="opacity:.6">' + where + '</span></span>' +
        (me ? '<span style="color:#5ce1ff;font-weight:700">Playing</span>'
          : '<span>' + (r.added ? '<button type="button" data-rm="' + id + '" data-c="rm" title="Remove" style="margin-right:6px;padding:6px 9px;border-radius:14px;border:1px solid rgba(255,255,255,.25);background:none;color:#fff;font:12px system-ui;cursor:pointer">🗑</button>' : '') +
            '<button type="button" data-c="' + id + '" style="padding:6px 12px;border-radius:14px;border:none;background:linear-gradient(90deg,#ff3e8a,#ff8a3d);color:#fff;font:600 12px system-ui;cursor:pointer">Play</button></span>') +
        '</div>';
    });
    DEFS.forEach(function (def) {
      var stt = status[def.id]; if (!stt || recs[def.id]) return;
      var failed = stt.indexOf("failed") === 0;
      h += '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-top:1px solid rgba(255,255,255,.08)">' +
        '<span><b>' + def.name + '</b> <span style="opacity:.6;font-size:11px">' + (failed ? "⚠ couldn't load" : stt === "loading" ? "⏳ loading…" : "waiting…") + '</span></span>' +
        (failed ? '<button type="button" data-retry="' + def.id + '" data-c="retry" style="padding:6px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.3);background:none;color:#fff;font:600 12px system-ui;cursor:pointer">Retry</button>' : '') +
        '</div>' + (failed ? '<div style="opacity:.55;font-size:10px;margin:-2px 0 4px">' + stt.slice(8).replace(/</g, "&lt;") + '</div>' : '');
    });
    var list = panel.querySelector("#cast-list");
    if (list) { list.innerHTML = h; var ab = panel.querySelector("[data-c=add]"); ab.disabled = busy; ab.textContent = busy ? "Rigging…" : "Swap in for the nearest NPC"; return; }
    h = '<div id="cast-list">' + h + '</div>';
    var inp = 'style="width:100%;box-sizing:border-box;margin:3px 0;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:12px system-ui"';
    h += '<div style="border-top:1px solid rgba(255,255,255,.15);margin-top:8px;padding-top:8px">' +
      '<b>➕ Put your character in the city</b>' +
      '<div style="opacity:.7;font-size:11px;margin:3px 0 5px">Your model takes the place (and the mind) of the nearest person in the crowd. You can then play as them.</div>' +
      '<input id="cast-file" type="file" accept=".glb,.gltf,.obj" ' + inp + '>' +
      '<input id="cast-name" placeholder="Name" maxlength="20" ' + inp + '>' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:12px;margin:3px 0">Height <input id="cast-h" type="number" min="1.2" max="2.1" step="0.01" value="1.65" style="width:70px;padding:4px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff"> m</label>' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:12px;margin:3px 0"><input id="cast-bare" type="checkbox" checked> Bare body: the wardrobe dresses them</label>' +
      '<button type="button" data-c="add" ' + (busy ? "disabled" : "") + ' style="margin-top:4px;width:100%;padding:8px;border-radius:14px;border:none;background:#5ce1ff;color:#111;font:700 12px system-ui;cursor:pointer">' + (busy ? "Rigging…" : "Swap in for the nearest NPC") + '</button></div>';
    panel.innerHTML = h;
  }

  return { start: start, playAs: playAs, addCharacter: addCharacter, removeCharacter: removeCharacter, animate: animate, active: function () { return active; }, recs: recs };
})();
