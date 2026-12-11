/* MODULE 6c: THE CAST — Zia and Ria, playable characters who live in the
   crowd. Each is a bare base body (assets/zia.glb, assets/ria.glb, built from
   the user's own scans), auto-rigged at load like "Load 3D", dressed by the
   wardrobe, and walking the city with a mind (js/06b-minds.js) like everyone
   else. "👥 Cast" swaps who you play: the character you leave keeps walking
   as an NPC where you left her, in her own clothes. */
LVS.Cast = (function () {
  var DEFS = [
    // heights in metres, including the hair bun (models are normalised to 1.75)
    { id: "zia", name: "Zia", file: "assets/zia.glb", height: 1.57, outfit: "Street denim", at: [-12.2, 34], dir: -1 },
    { id: "ria", name: "Ria", file: "assets/ria.glb", height: 1.66, outfit: "Office chic", at: [12.0, 18], dir: 1 }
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
    return LVS.Character.loadFromUrl(base() + def.file).then(function (src) {
      src.userData.baseBody = true;
      src.userData.charId = def.id;
      src.userData.defaultOutfit = def.outfit;
      src.userData.heroScale = def.height / 1.75;
      var joints = LVS.AutoRigger.autoDetectJoints(src);
      var rig = LVS.AutoRigger.buildRiggedCharacter(src, joints, [], {}, false, {});
      LVS.Main.prepCustomRig(rig, joints, src);
      var snap = { customSrc: src, rig: rig, root: rig.root, joints: joints, extraBones: [], coreImpact: {}, coreEdits: {}, restPose: {}, flipped: false };
      var rec = recs[def.id] = { id: def.id, name: def.name, def: def };
      order.push(def.id);
      st.scene.add(rig.root);
      makePed(rec, snap, def.at[0], def.at[1], def.dir > 0 ? 0 : Math.PI);
      renderPanel();
    });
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
      DEFS.reduce(function (chain, def) {
        return chain.then(function () { return load(def); }).catch(function (e) {
          if (window.console) console.warn("Cast: " + def.name + " failed to load:", e && e.message ? e.message : e);
        });
      }, Promise.resolve()).then(function () {
        var want = localStorage.getItem("lvs-active-char");
        if (want && want !== "hero" && recs[want] && recs[want].ped) playAs(want, true);
      });
    }, 500);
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
  }

  /* ---- UI: floating "👥 Cast" button and panel (game screen only) ---- */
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
          if (playAs(b.dataset.c)) panel.style.display = "none";
        });
      }
      panel.style.display = panel.style.display === "none" ? "block" : "none";
      renderPanel();
    };
    document.body.appendChild(btn);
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
          : '<button type="button" data-c="' + id + '" style="padding:6px 12px;border-radius:14px;border:none;background:linear-gradient(90deg,#ff3e8a,#ff8a3d);color:#fff;font:600 12px system-ui;cursor:pointer">Play</button>') +
        '</div>';
    });
    if (order.length < DEFS.length + 1) h += '<div style="opacity:.6;font-size:11px;margin-top:6px">Loading the rest of the cast…</div>';
    panel.innerHTML = h;
  }

  return { start: start, playAs: playAs, animate: animate, active: function () { return active; }, recs: recs };
})();
