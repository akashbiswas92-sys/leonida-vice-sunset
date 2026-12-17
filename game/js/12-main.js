LVS.Main = (function () {
  var rigStudio = null, mocapStudio = null, booted = false, stepT = 0;

  function ensureRigStudio() {
    if (!rigStudio) rigStudio = LVS.RigStudio.create(function (data) {
      installRig(data);
      saveRig(LVS.State.state.player.customSrc, data);
    });
    return rigStudio;
  }
  function ensureMoCapStudio() {
    if (!mocapStudio) mocapStudio = LVS.MoCapStudio.create();
    return mocapStudio;
  }

  function installRig(data) {
    var st = LVS.State.state, p = st.player;
    if (p.root) { st.scene.remove(p.root); LVS.Character.disposeObject(p.root); }
    p.humanRig = null;
    p.rig = data.rig; p.root = data.rig.root;
    p.joints = data.joints; p.extraBones = data.extraBones || [];
    p.coreImpact = data.coreImpact || {}; p.coreEdits = data.coreEdits || {};
    p.restPose = data.restPose || {}; p.flipped = !!data.flipped;
    var isCustom = !p.rig.isProcedural;
    // Every install path (first load, Re-Rig, Rest Pose, Flip, Rig Studio
    // save) hands us a freshly built rig: repair leg weights, dress it in
    // the current outfit and restore the character's height each time.
    if (isCustom && p.joints) prepCustomRig(p.rig, p.joints, p.customSrc);
    else prepShadows(p.root);
    p.root.position.set(p.x, p.y, p.z);
    st.scene.add(p.root);
    if (LVS.Cast && LVS.Cast.playerRebuilt) LVS.Cast.playerRebuilt();   // a resident you play keeps the new body
    ["btn-rerig", "btn-restpose"].forEach(function (id) {
      var el = LVS.State.$(id); if (el) el.style.display = isCustom ? "inline-block" : "none";
    });
    updateOutfitButton();
  }

  /* Rig Studio results (joints, rest pose, painted weights, extra bones)
     are saved per character, so the hero, Zia, Ria and added characters
     keep them across visits. A model loaded with "Load 3D" isn't stored,
     so neither is its rig. */
  function rigKey(src) {
    if (!src) return null;
    if (src.userData.charId) return "lvs-rig-" + src.userData.charId;
    return src.userData.baseBody ? "lvs-rig-hero" : null;
  }
  function packEdit(ed) {
    return { p: ed && ed.paintedKeys ? Array.from(ed.paintedKeys) : [], e: ed && ed.erasedKeys ? Array.from(ed.erasedKeys) : [],
      a: ed && ed.amt ? Array.from(ed.amt.entries()) : [] };
  }
  function unpackEdit(o, into) {
    into = into || {};
    into.paintedKeys = new Set(o.p || []); into.erasedKeys = new Set(o.e || []); into.amt = new Map(o.a || []);
    return into;
  }
  function saveRig(src, d) {
    var key = rigKey(src); if (!key) return;
    var ce = {};
    Object.keys(d.coreEdits || {}).forEach(function (k) { if (d.coreEdits[k]) ce[k] = packEdit(d.coreEdits[k]); });
    var out = { v: 3, joints: d.joints, restPose: d.restPose || {}, coreImpact: d.coreImpact || {}, flipped: !!d.flipped, coreEdits: ce,
      extraBones: (d.extraBones || []).map(function (eb) {
        var o = packEdit(eb);
        o.root = eb.root; o.tip = eb.tip; o.parentBone = eb.parentBone; o.impactRadius = eb.impactRadius; o.brushRadius = eb.brushRadius; o.sway = eb.sway;
        return o;
      }) };
    try { localStorage.setItem(key, JSON.stringify(out)); }
    catch (e) { window.showToast("Rig too big to save for next time", 2200); }
  }
  function loadRig(src) {
    var key = rigKey(src); if (!key) return null;
    try {
      var o = JSON.parse(localStorage.getItem(key) || "null");
      if (!o || !o.joints) return null;
      var ce = {};
      Object.keys(o.coreEdits || {}).forEach(function (k) { ce[k] = unpackEdit(o.coreEdits[k], LVS.AutoRigger.copyEdit(null)); });
      // v1 rigs numbered extra bones from 13; hands and feet now sit at 13-22
      var rp = o.restPose || {};
      if (!(o.v >= 2)) {
        var rp2 = {};
        Object.keys(rp).forEach(function (k) { var n = +k; rp2[n >= 13 ? n + 10 : n] = rp[k]; });
        rp = rp2;
        (o.extraBones || []).forEach(function (eb) { if (eb.parentBone >= 13) eb.parentBone += 10; });
      }
      // v2 rigs numbered extra bones from 23; the finger joints now sit at 23-28
      if (!(o.v >= 3)) {
        var rp3 = {};
        Object.keys(rp).forEach(function (k) { var n = +k; rp3[n >= 23 ? n + 6 : n] = rp[k]; });
        rp = rp3;
      }
      return { joints: o.joints, restPose: rp, coreImpact: o.coreImpact || {}, flipped: !!o.flipped, coreEdits: ce,
        extraBones: (o.extraBones || []).map(function (eb) {
          return unpackEdit(eb, { root: eb.root, tip: eb.tip, parentBone: eb.parentBone, impactRadius: eb.impactRadius, brushRadius: eb.brushRadius, sway: eb.sway });
        }) };
    } catch (e) { return null; }
  }
  // build a character's rig: from its saved Rig Studio settings if any
  function buildSavedRig(src) {
    var d = loadRig(src);
    if (!d) d = { joints: LVS.AutoRigger.autoDetectJoints(src), extraBones: [], coreImpact: {}, coreEdits: {}, restPose: {}, flipped: false };
    // a model with its own skeleton: its joints are where that skeleton has them
    if (src.userData.nativeAnim && LVS.NativeAnim) {
      var nj = LVS.NativeAnim.joints(src.userData.nativeAnim, d.flipped);
      // a rest pose made for the guessed joints doesn't fit the model's own;
      // one saved with them (joints.native) is kept
      if (nj) { if (!(d.joints && d.joints.native)) d.restPose = {}; d.joints = nj; }
    }
    try { d.rig = LVS.AutoRigger.buildRiggedCharacter(src, d.joints, d.extraBones, d.coreImpact, d.flipped, d.coreEdits); }
    catch (e) {
      if (window.console) console.warn("Saved rig failed, auto-rigging:", e.message);
      d = { joints: LVS.AutoRigger.autoDetectJoints(src), extraBones: [], coreImpact: {}, coreEdits: {}, restPose: {}, flipped: false };
      d.rig = LVS.AutoRigger.buildRiggedCharacter(src, d.joints, [], {}, false, {});
    }
    return d;
  }

  /* Shared by the player and the playable cast (js/06c-cast.js). */
  function prepCustomRig(rig, joints, src) {
    fixLegWeights(rig, joints); // clothes share these attributes, so fix first
    if (src && src.userData.onPrep) src.userData.onPrep(rig);   // a resident's own skin and hair colours
    var o = currentOutfit(src);
    if (o) dressHero(rig, joints, o);
    var sc = src && src.userData.heroScale, bd = src && src.userData.heroBuild;
    if (sc) rig.root.scale.setScalar(sc);
    if (sc && bd) { rig.root.scale.x *= bd; rig.root.scale.z *= bd; }
    prepShadows(rig.root);
  }
  function prepShadows(root) {
    root.traverse(function (o) {
      if (o.isMesh || o.isSkinnedMesh) o.castShadow = true;
      // hair: dark, fine strands barely mirror the sky
      var mt = o.material;
      if (mt && !Array.isArray(mt) && /^Hair/.test(mt.name || "")) mt.envMapIntensity = 0.3;
    });
  }
  /* The player now controls another character (Cast switch). */
  function playerChanged() {
    var p = LVS.State.state.player, isCustom = !!(p.rig && !p.rig.isProcedural);
    ["btn-rerig", "btn-restpose"].forEach(function (id) {
      var el = LVS.State.$(id); if (el) el.style.display = isCustom ? "inline-block" : "none";
    });
    updateOutfitButton();
    renderWardrobe();
  }

  /* Swap the default hero for a realistic civilian from the loaded pool.
     A custom character the player loaded always takes priority. */
  function upgradeHero() {
    var st = LVS.State.state, p = st.player;
    if (p.customSrc) return;
    if (p.rig && !p.rig.isProcedural) return;
    var h = LVS.Pedestrians.cloneHero();
    if (p.root) st.scene.remove(p.root);
    p.rig = null;
    p.root = h.root;
    p.humanRig = h;
    if (h.actions.idle) { h.actions.idle.play(); h.current = "idle"; }
    p.root.position.set(p.x, p.y, p.z);
    p.root.rotation.y = p.yaw;
    p.root.visible = !p.inVehicle;
    st.scene.add(p.root);
    LVS.Pedestrians.groundFeet(h);
  }

  /* The title screen shows ▶ ENTER VICE CITY only once the whole game is in: the hero, the
     residents, the islands, the vehicles and every model and texture that was on its way
     (and nothing new asked for over the last 1.5 s). */
  function waitForWorld() {
    var st = LVS.State.state, btn = LVS.State.$("btn-enter"), t0 = performance.now(), calm = 0, filesOnly = 0;
    var iv = setInterval(function () {
      var p = st.player, busy = window.LVSLoading ? window.LVSLoading() : 0, todo = [];
      if (!(p.root && p.rig)) todo.push("the hero");
      if (LVS.Population && !LVS.Population.ready()) todo.push("the residents");
      if (LVS.Islands && LVS.Islands.ready && !LVS.Islands.ready()) todo.push("the islands");
      if (LVS.Autos && LVS.Autos.autos && !LVS.Autos.autos().length) todo.push("the autos");
      if (busy) todo.push(busy + " model" + (busy > 1 ? "s" : ""));
      calm = todo.length ? 0 : calm + 1;
      // only models still downloading (a slow phone connection): after 12 s of that, let the player in;
      // the rest streams in while they play (the thin green strip at the top)
      if (todo.length && todo.every(function (t) { return / models?$/.test(t); })) filesOnly = filesOnly || performance.now(); else filesOnly = 0;
      // the green bar: each part that's ready fills its share; files loading fill the rest as they arrive
      if (window.LVSBar) {
        var dt = window._lvsLoadDT, files = dt && dt[1] ? dt[0] / dt[1] : (busy ? 0.5 : 1);
        var f = 0.08 + (p.root && p.rig ? 0.12 : 0) + (!LVS.Population || LVS.Population.ready() ? 0.22 : 0) +
          (!LVS.Islands || !LVS.Islands.ready || LVS.Islands.ready() ? 0.14 : 0) + (todo.indexOf("the autos") < 0 ? 0.04 : 0) + 0.3 * files;
        window.LVSBar(Math.min(calm ? 0.97 + calm * 0.01 : 0.96, f));
      }
      var late = performance.now() - t0 > 150000 || (filesOnly && performance.now() - filesOnly > 12000);          // never stuck on the title screen for ever
      if (calm >= 3 || late) {
        clearInterval(iv);
        window._worldReady = true;
        if (window.LVSBar) window.LVSBar(1);
        // the bar full, then it gives way to the button
        setTimeout(function () { var lb = LVS.State.$("load-bar"); if (lb) lb.style.display = "none"; if (btn) btn.style.display = ""; }, 650);
        return;
      }
    }, 500);
  }
  function enterGame() { LVS.State.setMode("game"); LVS.Audio.click(); }
  function openMoCap(rm) { ensureMoCapStudio().open(rm || "game"); }

  /* One "🎛 Studios" button in the game's side column opens every studio:
     Re-Rig, Rest Pose, MoCap, Fashion and Face. */
  var studiosBtn = null, studiosMenu = null;
  function closeSideStudios() {
    if (LVS.FashionStudio && LVS.FashionStudio.isOpen()) LVS.FashionStudio.toggle(false);
    if (LVS.FaceStudio && LVS.FaceStudio.isOpen()) LVS.FaceStudio.toggle(false);
    if (LVS.WorldStudio && LVS.WorldStudio.isOpen()) LVS.WorldStudio.toggle(false);
    if (LVS.SoftBody && LVS.SoftBody.isOpen()) LVS.SoftBody.toggle(false);
    if (LVS.HairStudio && LVS.HairStudio.isOpen()) LVS.HairStudio.toggle(false);
    if (LVS.KeyStudio && LVS.KeyStudio.isOpen()) LVS.KeyStudio.toggle(false);
    if (LVS.Collide && LVS.Collide.isOpen()) LVS.Collide.toggle(false);
    if (LVS.ActionStudio && LVS.ActionStudio.isOpen()) LVS.ActionStudio.toggle(false);
    if (LVS.AnimSet && LVS.AnimSet.isOpen()) LVS.AnimSet.toggle(false);
  }
  var STUDIOS = [
    { id: "rerig", label: "🦴 Re-Rig", note: "fix bones & weights", need: "custom",
      go: function () { closeSideStudios(); var p = LVS.State.state.player; ensureRigStudio().open(p.customSrc, p, 1); } },
    { id: "rest", label: "🧍 Rest Pose", note: "standing posture", need: "custom",
      go: function () { closeSideStudios(); var p = LVS.State.state.player; ensureRigStudio().open(p.customSrc, p, 2); } },
    { id: "soft", label: "🫧 Soft Body", note: "soft, bouncy, stiff, curvable parts", need: "rig",
      go: function () { var on = LVS.SoftBody.isOpen(); closeSideStudios(); if (!on) LVS.SoftBody.toggle(true); },
      on: function () { return LVS.SoftBody && LVS.SoftBody.isOpen(); } },
    { id: "hair", label: "💇 Hair Studio", note: "trim buns, volume, colour, add hair to any bone", need: "rig",
      go: function () { var on = LVS.HairStudio.isOpen(); closeSideStudios(); if (!on) LVS.HairStudio.toggle(true); },
      on: function () { return LVS.HairStudio && LVS.HairStudio.isOpen(); } },
    { id: "actions", label: "🤝 Action Studio", note: "moves that pick up, grab, react", need: "rig",
      go: function () { var on = LVS.ActionStudio.isOpen(); closeSideStudios(); if (!on) LVS.ActionStudio.toggle(true); },
      on: function () { return LVS.ActionStudio && LVS.ActionStudio.isOpen(); } },
    { id: "keys", label: "🎞 Keyframe Studio", note: "pose by hand, keys on a timeline, elastic stretch", need: "rig",
      go: function () { var on = LVS.KeyStudio.isOpen(); closeSideStudios(); if (!on) LVS.KeyStudio.toggle(true); },
      on: function () { return LVS.KeyStudio && LVS.KeyStudio.isOpen(); } },
    { id: "anims", label: "🎞 Animations", note: "set each resident's and character's animations",
      go: function () { var on = LVS.AnimSet.isOpen(); closeSideStudios(); if (!on) LVS.AnimSet.toggle(true); },
      on: function () { return LVS.AnimSet && LVS.AnimSet.isOpen(); } },
    { id: "quality", label: function () { return "⚙ Graphics: " + LVS.Quality.label(); }, note: "tap to change: Auto, Low, Medium, High",
      go: function () { var l = LVS.Quality.cycle(); if (window.showToast) window.showToast("⚙ Graphics: " + l, 1800); } },
    { id: "mocap", label: "🎬 MoCap", note: "moves from a video",
      go: function () { closeSideStudios(); openMoCap("game"); } },
    { id: "fashion", label: "👠 Fashion Studio", note: "clothes, nails, makeup", need: "rig",
      go: function () { if (LVS.FaceStudio && LVS.FaceStudio.isOpen()) LVS.FaceStudio.toggle(false); LVS.FashionStudio.toggle(); },
      on: function () { return LVS.FashionStudio && LVS.FashionStudio.isOpen(); } },
    { id: "world", label: "🏗 World Studio", note: "build: trees, houses, towers, your own models",
      go: function () { var on = LVS.WorldStudio.isOpen(); closeSideStudios(); if (!on) LVS.WorldStudio.toggle(true); },
      on: function () { return LVS.WorldStudio && LVS.WorldStudio.isOpen(); } },
    { id: "collide", label: "🧱 Collisions", note: "solid, strength, see-through",
      go: function () { var on = LVS.Collide.isOpen(); closeSideStudios(); if (!on) LVS.Collide.toggle(true); },
      on: function () { return LVS.Collide && LVS.Collide.isOpen(); } },
    { id: "face", label: "🎭 Face Studio", note: "eyes, mouth, expressions", need: "rig",
      go: function () { if (LVS.FashionStudio && LVS.FashionStudio.isOpen()) LVS.FashionStudio.toggle(false); LVS.FaceStudio.toggle(); },
      on: function () { return LVS.FaceStudio && LVS.FaceStudio.isOpen(); } }
  ];
  function studioOk(s) {
    var p = LVS.State.state.player;
    if (p.resident && s.need) return !!(p.rig && !p.rig.isProcedural);    // they get a body of their own first
    if (s.need === "custom") return !!(p.customSrc && p.rig && !p.rig.isProcedural);
    if (s.need === "rig") return !!(p.rig && !p.rig.isProcedural);
    return true;
  }
  function renderStudiosMenu() {
    if (!studiosMenu) return;
    studiosMenu.innerHTML = "";
    STUDIOS.forEach(function (s) {
      if (s.id === "fashion" && !LVS.FashionStudio) return;
      if (s.id === "face" && !LVS.FaceStudio) return;
      if (s.id === "world" && !LVS.WorldStudio) return;
      if (s.id === "quality" && !LVS.Quality) return;
      var ok = studioOk(s), on = s.on && s.on(), p = LVS.State.state.player;
      var b = document.createElement("button");
      b.type = "button"; b.dataset.studio = s.id;
      b.style.cssText = "display:flex;flex-direction:column;align-items:flex-start;width:100%;text-align:left;margin:0 0 6px;padding:8px 12px;" +
        "border-radius:12px;border:1px solid " + (on ? "rgba(224,69,123,0.9)" : "rgba(255,255,255,0.18)") + ";" +
        "background:" + (on ? "rgba(224,69,123,0.35)" : "rgba(40,36,58,0.9)") + ";color:#fff;font:600 14px system-ui;cursor:pointer;" + (ok ? "" : "opacity:.45;");
      b.innerHTML = (typeof s.label === "function" ? s.label() : s.label) + (on ? " ✓" : "") + '<span style="font:400 11px system-ui;opacity:.7;margin-top:2px">' +
        (ok ? (on ? "open, tap to close" : s.note) : (s.need === "custom" ? "needs a loaded 3D character" : "play as a character first")) + "</span>";
      b.onclick = function () {
        if (!studioOk(s)) return;
        studiosMenu.style.display = "none";
        var go = function () { s.go(); syncStudiosBtn(); };
        if (s.need && LVS.Cast && LVS.Cast.needsOwnBody && LVS.Cast.needsOwnBody()) LVS.Cast.ensureOwnBody(go); else go();
      };
      studiosMenu.appendChild(b);
    });
  }
  function syncStudiosBtn() {
    if (!studiosBtn) return;
    var anyOn = STUDIOS.some(function (s) { return s.on && s.on(); });
    studiosBtn.style.background = anyOn ? "rgba(224,69,123,0.9)" : "rgba(27,30,39,0.85)";
  }
  function makeStudiosMenu() {
    if (studiosBtn) return;
    studiosBtn = document.createElement("button");
    studiosBtn.id = "btn-studios"; studiosBtn.type = "button"; studiosBtn.textContent = "🎛 Studios";
    studiosBtn.style.cssText = "background:rgba(27,30,39,0.85);color:#fff;border:1px solid rgba(255,255,255,0.25);border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    studiosMenu = document.createElement("div");
    studiosMenu.id = "studios-menu";
    studiosMenu.style.cssText = "position:fixed;right:12px;z-index:2003;width:min(240px,80vw);padding:8px 8px 2px;border-radius:16px;" +
      "background:rgba(18,16,28,0.96);border:1px solid rgba(255,255,255,0.18);box-shadow:0 8px 24px rgba(0,0,0,0.45);display:none;";
    document.body.appendChild(studiosMenu);
    studiosBtn.onclick = function (e) {
      e.stopPropagation();
      var show = studiosMenu.style.display === "none";
      if (show) {
        renderStudiosMenu();
        var r = studiosBtn.getBoundingClientRect();
        studiosMenu.style.top = Math.round(r.bottom + 6) + "px";
        studiosMenu.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 18) + "px";     // scrolls on a short screen
        studiosMenu.style.overflowY = "auto";
      }
      studiosMenu.style.display = show ? "block" : "none";
    };
    document.addEventListener("pointerdown", function (e) {
      if (studiosMenu.style.display !== "none" && !studiosMenu.contains(e.target) && e.target !== studiosBtn) studiosMenu.style.display = "none";
    }, true);
    LVS.State.sideButton(studiosBtn, 0);
    setInterval(syncStudiosBtn, 700);
  }

  function releaseBeforeLoad() {
    if (rigStudio && typeof rigStudio.release === "function") rigStudio.release();
    if (mocapStudio && typeof mocapStudio.release === "function") mocapStudio.release();
  }

  /* Wardrobe (js/05b-wardrobe.js builds the garments). The choice is
     stored by name; outfits made from photos are kept in localStorage. */
  function customOutfits() {
    try { return JSON.parse(localStorage.getItem("lvs-custom-outfits") || "[]") || []; } catch (e) { return []; }
  }
  function saveCustomOutfits(list) { localStorage.setItem("lvs-custom-outfits", JSON.stringify(list.slice(-12))); }
  function allOutfits() { return LVS.Wardrobe.OUTFITS.concat(customOutfits()); }
  /* Zia and Ria have their own wardrobes (outfits tagged who: "zia"/"ria");
     the hero and characters you add share the original set. Outfits made
     from photos are open to everyone. */
  function outfitsFor(src) {
    src = playerSrc(src);
    var id = src && src.userData.charId;
    var own = LVS.Wardrobe.OUTFITS.filter(function (o) { return o.who && o.who === id; });
    return own.length ? own : LVS.Wardrobe.OUTFITS.filter(function (o) { return !o.who; });
  }

  /* The bundled hero is a bare base body: she starts dressed, and "None"
     is part of her wardrobe. A model the player loads keeps its own
     clothes until they pick an outfit ("Original"). */
  function playerSrc(src) { return src === undefined ? LVS.State.state.player.customSrc : src; }
  function isBaseBody(src) {
    src = playerSrc(src);
    return !!(src && src.userData.baseBody);
  }
  // each bare-bodied character (hero, Zia, Ria) keeps her own outfit
  function outfitKey(src) {
    src = playerSrc(src);
    if (!isBaseBody(src)) return "lvs-outfit-name-custom" + (src && src.userData.charId ? "-" + src.userData.charId : "");
    return "lvs-outfit-name" + (src.userData.charId ? "-" + src.userData.charId : "");
  }
  function outfitByName(n, src) {
    var own = outfitsFor(src);                // her own first: residents' outfits share names
    for (var j = 0; j < own.length; j++) if (own[j].name === n) return own[j];
    var all = allOutfits();
    for (var i = 0; i < all.length; i++) if (all[i].name === n) return all[i];
    return null;
  }
  function defaultOutfit(src) {
    return (src && src.userData.defaultOutfit && outfitByName(src.userData.defaultOutfit, src)) || outfitsFor(src)[0];
  }
  function currentOutfit(src) {
    src = playerSrc(src);
    var base = isBaseBody(src), raw = localStorage.getItem(outfitKey(src));
    if (raw === null) return base ? defaultOutfit(src) : null;
    if (raw === "") return null;
    var o = outfitByName(raw, src);
    // an outfit from someone else's wardrobe (saved before the split) → her default
    if (o && o.pieces && o.who && LVS.Wardrobe.OUTFITS.indexOf(o) >= 0 && outfitsFor(src).indexOf(o) < 0) o = null;
    return o || (base ? defaultOutfit(src) : null);
  }
  function removeCloth(rig) { LVS.Wardrobe.removeCloth(rig); }
  function dressHero(rig, j, outfit) { LVS.Wardrobe.dress(rig, j, outfit); }

  // a body someone else is living in (a swap) gets its clothes back: what it had on, or its default
  function isBare(o) { return !o || !!(LVS.Brain && LVS.Brain.bareOutfit && LVS.Brain.bareOutfit(o)); }
  // something proper to put on, always: the body's default, else the first real outfit it (or anyone) has
  function anyOutfit(src) {
    var d = defaultOutfit(src); if (!isBare(d)) return d;
    var own = outfitsFor(src).filter(function (o) { return !isBare(o); })[0]; if (own) return own;
    return LVS.Wardrobe.OUTFITS.filter(function (o) { return !o.who && !isBare(o); })[0] || null;
  }
  // put o (or something proper) on a body that isn't the one you play, and remember it for that body
  // (one that won't go on this body is skipped for the next: the asked one, her default, the rest
  //  of her own wardrobe, then the shared outfits — never left bare while anything fits)
  function dressSnap(src, rig, joints, o) {
    if (!src || !rig || !joints) return null;
    var tries = [], add = function (x) { if (x && !isBare(x) && tries.indexOf(x) < 0) tries.push(x); };
    add(o); add(defaultOutfit(src));
    outfitsFor(src).forEach(add);
    LVS.Wardrobe.OUTFITS.forEach(function (x) { if (!x.who) add(x); });
    for (var i = 0; i < tries.length; i++) {
      try { dressHero(rig, joints, tries[i]); } catch (e) { if (window.console) console.warn("Dress " + tries[i].name + ":", e.message); continue; }
      try { localStorage.setItem(outfitKey(src), tries[i].name); } catch (e) {}
      return tries[i];
    }
    return null;
  }
  function redressBody(snap) {
    var src = snap && snap.customSrc; if (!src || !snap.rig || !snap.joints) return null;
    if (!isBaseBody(src) && localStorage.getItem(outfitKey(src)) === null) return { name: "own clothes" };   // a loaded model in its own clothes
    var o = currentOutfit(src);
    if (isBare(o)) o = defaultOutfit(src);
    return dressSnap(src, snap.rig, snap.joints, o);
  }
  function wearOutfit(o) {
    var p = LVS.State.state.player;
    if (!p.rig || p.rig.isProcedural || !p.joints) return;
    // a child always stays dressed
    if (p.resident && p.resident.role === "kid" && (!o || (LVS.Brain && LVS.Brain.bareOutfit && LVS.Brain.bareOutfit(o)))) {
      if (window.showToast) window.showToast("Children stay dressed", 1600);
      return;
    }
    localStorage.setItem(outfitKey(), o ? o.name : "");
    if (!o) removeCloth(p.rig); else dressHero(p.rig, p.joints, o);
    renderWardrobe();
  }

  /* Floating wardrobe button + panel (their own layer, game screen only). */
  var wardrobeEl = null;
  function updateOutfitButton() {
    var p = LVS.State.state.player;
    var dressable = !!(p.rig && !p.rig.isProcedural && p.joints);
    var btn = document.getElementById("btn-outfit");
    if (!btn) {
      if (!dressable) return;
      btn = document.createElement("button");
      btn.id = "btn-outfit";
      btn.type = "button";
      btn.textContent = "👗 Outfit";
      btn.style.cssText = "position:fixed;top:150px;right:12px;z-index:2000;" +
        "background:rgba(27,30,39,0.85);color:#fff;border:1px solid rgba(255,255,255,0.25);" +
        "border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
      btn.onclick = toggleWardrobe;
      LVS.State.sideButton(btn, 1);
    }
    btn.style.display = dressable ? "" : "none";
  }
  function toggleWardrobe() {
    // a resident first gets a body of their own (theirs is shared with others)
    if (LVS.Cast && LVS.Cast.needsOwnBody && LVS.Cast.needsOwnBody()) { LVS.Cast.ensureOwnBody(toggleWardrobe); return; }
    if (!wardrobeEl) {
      wardrobeEl = document.createElement("div");
      wardrobeEl.id = "wardrobe-panel";
      wardrobeEl.style.cssText = "position:fixed;top:12px;right:12px;width:min(320px,88vw);max-height:calc(100vh - 24px);overflow:auto;z-index:2002;" +
        "background:rgba(18,16,28,0.94);color:#fff;border:1px solid rgba(255,255,255,0.18);border-radius:16px;padding:12px;font:13px system-ui;display:none;";
      document.body.appendChild(wardrobeEl);
      wardrobeEl.addEventListener("click", onWardrobeClick);
    }
    var show = wardrobeEl.style.display === "none";
    wardrobeEl.style.display = show ? "block" : "none";
    if (show) renderWardrobe();
  }
  function chip(label, data, on, extra) {
    return '<button type="button" data-w="' + data + '" style="margin:3px;padding:7px 11px;border-radius:14px;border:1px solid ' +
      (on ? "#5ce1ff" : "rgba(255,255,255,0.2)") + ";background:" + (on ? "rgba(56,224,255,0.22)" : "rgba(255,255,255,0.06)") +
      ';color:#fff;font:600 12px system-ui;cursor:pointer;' + (extra || "") + '">' + label + "</button>";
  }
  function swatch(o) {
    // a dot per piece in its colour; 3D clothes (js/05e-fashionstudio.js) have a tint, or none (their own texture: grey)
    var cols = (o.pieces || []).filter(function (p) { return p.kind !== "shoes" && p.part !== "shoes"; }).map(function (p) {
      var v = p.color !== undefined && p.color !== null ? p.color : p.tint;
      var c = typeof v === "string" ? v : typeof v === "number" ? "#" + ("000000" + (v >>> 0).toString(16)).slice(-6) : "#8a8a8a";
      return '<span style="display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:2px;background:' + c + '"></span>';
    });
    return cols.join("");
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function renderWardrobe() {
    if (!wardrobeEl || wardrobeEl.style.display === "none") return;
    var cur = currentOutfit(), h = "";
    h += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><b style="font-size:15px;">👗 Wardrobe</b>' +
      '<button type="button" data-w="close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer;">✕</button></div>';
    LVS.Wardrobe.OUTFITS.forEach(function (o, i) { if (outfitsFor().indexOf(o) >= 0) h += chip(swatch(o) + " " + esc(o.name), "o" + i, cur === o); });
    h += chip(isBaseBody() ? "None" : "Original", "none", !cur);
    var cs = customOutfits();
    if (cs.length) {
      h += '<div style="margin:10px 0 4px;opacity:.75;font-weight:700;">From your photos</div>';
      cs.forEach(function (o, i) { h += chip(swatch(o) + " " + esc(o.name), "c" + i, cur && cur.name === o.name) + chip("✕", "d" + i, false, "padding:7px 8px;"); });
    }
    h += '<div style="margin-top:10px;border-top:1px solid rgba(255,255,255,0.12);padding-top:10px;">' +
      chip("📷 Outfit from a photo…", "photo", false, "background:linear-gradient(90deg,#ff3e8a,#ff8a3d);border:none;") +
      '<div id="wardrobe-status" style="opacity:.75;margin:6px 3px 0;font-size:11px;">A full-body photo works best: the AI finds the top, bottoms and shoes, their colours, fabric and cut.</div></div>';
    wardrobeEl.innerHTML = h;
  }
  function onWardrobeClick(e) {
    var b = e.target.closest("[data-w]"); if (!b) return;
    var w = b.dataset.w;
    if (w === "close") { wardrobeEl.style.display = "none"; return; }
    if (w === "none") { wearOutfit(null); return; }
    if (w[0] === "o") { wearOutfit(LVS.Wardrobe.OUTFITS[+w.slice(1)]); return; }
    if (w[0] === "c") { wearOutfit(customOutfits()[+w.slice(1)]); return; }
    if (w[0] === "d") { var l = customOutfits(); l.splice(+w.slice(1), 1); saveCustomOutfits(l); renderWardrobe(); return; }
    if (w === "photo") pickPhoto();
  }
  function pickPhoto() {
    var inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.onchange = function () {
      var f = inp.files && inp.files[0]; if (!f) return;
      var st = document.getElementById("wardrobe-status");
      function say(t) { if (st) st.textContent = t; }
      say("Reading the photo…");
      LVS.OutfitPhoto.fromFile(f, say).then(function (o) {
        var l = customOutfits(); o.name = "Photo " + (l.length + 1) + " · " + o.label; l.push(o); saveCustomOutfits(l);
        wearOutfit(o);
        if (window.showToast) window.showToast("New outfit: " + o.label, 2200);
      }).catch(function (err) { say("Couldn't read an outfit: " + (err && err.message || err)); });
    };
    inp.click();
  }

  /* The auto-rigger lets inner-thigh vertices catch the OPPOSITE leg's
     bones when the legs stand close together, which tears the mesh as
     soon as the legs scissor. Clamp leg weights to the leg's own side.
     Bone order: 9/10 = +x thigh/shin, 11/12 = −x thigh/shin. */
  function fixLegWeights(rig, j) {
    if (rig.nativeWeights) return;   // the model's own weights need no fixing
    rig.root.traverse(function (o) {
      if (!o.isSkinnedMesh || o.userData.isCloth) return;
      var pos = o.geometry.attributes.position;
      var si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
      if (!si || !sw) return;
      var legY = j.hips[1] + 0.05;
      var getW = [sw.getX.bind(sw), sw.getY.bind(sw), sw.getZ.bind(sw), sw.getW.bind(sw)];
      var setWf = [sw.setX.bind(sw), sw.setY.bind(sw), sw.setZ.bind(sw), sw.setW.bind(sw)];
      var getI = [si.getX.bind(si), si.getY.bind(si), si.getZ.bind(si), si.getW.bind(si)];
      for (var i = 0; i < pos.count; i++) {
        if (pos.getY(i) > legY) continue;
        var x = pos.getX(i);
        var a, b;
        var c, d;   // the other leg's foot and toes
        if (x > 0.015) { a = 11; b = 12; c = 20; d = 22; }
        else if (x < -0.015) { a = 9; b = 10; c = 19; d = 21; }
        else continue;
        var tot = 0, k, bi;
        for (k = 0; k < 4; k++) {
          bi = getI[k](i);
          if (bi === a || bi === b || bi === c || bi === d) setWf[k](i, 0);
          tot += getW[k](i);
        }
        if (tot < 1e-5) { si.setX(i, 0); setWf[0](i, 1); tot = 1; }
        for (k = 0; k < 4; k++) setWf[k](i, getW[k](i) / tot);
      }
      si.needsUpdate = true; sw.needsUpdate = true;
    });
  }

  /* A thin green strip (no text) fed by three's default loading manager
     (every texture, GLB and FBX goes through it). It hides itself when the
     queue empties and comes back if more assets start loading. */
  function loadingPill() {
    // models still streaming in: a thin green strip along the top edge filling up (no text);
    // on the title screen the big green bar shows it instead (waitForWorld)
    var mgr = THREE.DefaultLoadingManager, el = null, hideT = 0;
    function show(done, total) {
      window._lvsLoadDT = [done, total];
      if (window.LVSOnTitle && window.LVSOnTitle()) return;
      if (!el) { el = document.createElement("div"); el.id = "load-strip"; document.body.appendChild(el); }
      clearTimeout(hideT);
      el.style.opacity = "1";
      el.style.width = (total ? Math.round(done / total * 100) : 0) + "%";
    }
    mgr.onStart = function (u, done, total) { show(done, total); };
    mgr.onProgress = function (u, done, total) { show(done, total); };
    mgr.onLoad = function () {
      window._lvsLoadDT = null;
      if (!el) return;
      el.style.width = "100%";
      hideT = setTimeout(function () { el.style.opacity = "0"; el.style.width = "0"; }, 600);
    };
  }

  /* The bundled hero (assets/hero.glb): an unclothed woman built from
     MakeHuman's CC0 base mesh, auto-rigged headlessly through the same
     pipeline as "Load 3D" and dressed by the wardrobe. */
  function loadDefaultHero() {
    var st = LVS.State.state;
    var heroUrl = location.origin + location.pathname.replace(/[^\/]*$/, "") + "assets/hero.glb";
    LVS.Character.loadFromUrl(heroUrl).then(function (src) {
      var p = st.player;
      if (p.customSrc) { LVS.Character.disposeObject(src); return; } // user already loaded their own
      p.customSrc = src;
      src.userData.baseBody = true;   // unclothed base body: the wardrobe dresses her
      src.userData.heroScale = 0.943; // normalised 1.75 (with hair) → ~1.65 m, like the women in the crowd
      // installRig fixes leg weights, dresses and scales every rig it gets
      installRig(buildSavedRig(src));
    }).catch(function (err) {
      if (window.console) console.warn("Default hero failed:", err && err.message ? err.message : err);
    });
  }

  /* "Load 3D" (title screen, or a link): the Cast's load window reads the
     model, shows its animations and adds it to the city (js/06c-cast.js). */
  function loadCharFile(payload) {
    if (LVS.State.state.appMode === "title") enterGame();
    LVS.Cast.openLoad(payload);
  }
  function loadCharFromUrl(url) {
    if (LVS.State.state.appMode === "title") enterGame();
    LVS.Cast.openLoad({ url: url });
  }

  function autoStep(st, p, aw, dt) {
    var R = aw.R, P = LVS.Population;
    if (!R || R.x == null || R.played || p.inVehicle) { st.autoWalk = null; return null; }
    var dR = Math.hypot(R.x - p.x, R.z - p.z);
    if (dR < 1.3) { st.autoWalk = null; p.yaw = Math.atan2(R.x - p.x, R.z - p.z); if (window.showToast) window.showToast("You're next to " + R.first + " (T to talk)", 1800); return null; }
    aw.plan -= dt;
    var end = aw.pts && aw.pts[aw.pts.length - 1];
    if (!aw.pts || aw.plan <= 0 && end && Math.hypot(end.x - R.x, end.z - R.z) > 2.5) {
      aw.pts = P && P.approachPath ? P.approachPath(p.x, p.z, R) : [{ x: R.x, z: R.z }]; aw.i = 0; aw.plan = 2;
    }
    var q = aw.pts[Math.min(aw.i, aw.pts.length - 1)];
    while (aw.i < aw.pts.length - 1 && Math.hypot(q.x - p.x, q.z - p.z) < 0.6) { aw.i++; q = aw.pts[aw.i]; }
    if (aw.i >= aw.pts.length - 1) q = { x: R.x, z: R.z };
    // stuck against something: hop to the next point on the way
    aw.t += dt;
    if (aw.t > 1.5) { var mv = Math.hypot(p.x - aw.lx, p.z - aw.lz); aw.lx = p.x; aw.lz = p.z; aw.t = 0; if (mv < 0.5) { aw.stuck++; if (aw.stuck >= 2) { p.x = q.x; p.z = q.z; aw.stuck = 0; if (aw.i < aw.pts.length - 1) aw.i++; } } else aw.stuck = 0; }
    // look a step ahead: a pole, a stall or a tree in the way, turn a little until the way is clear
    var dir = Math.atan2(q.x - p.x, q.z - p.z), PH = LVS.Physics, gy0 = PH.groundY(p.x, p.z, p.lv, p.y);
    var free = function (d) { var ax = p.x + Math.sin(d) * 0.7, az = p.z + Math.cos(d) * 0.7, r = PH.resolveCircle(ax, az, 0.35, p.y - gy0, p.lv); return !r.hit; };
    if (!free(dir)) {
      var side = aw.side || 1, turns = [0.5, 1, 1.5, 2.1];
      for (var ti = 0; ti < turns.length * 2; ti++) { var tr = turns[ti >> 1] * (ti & 1 ? -side : side); if (free(dir + tr)) { dir += tr; aw.side = tr > 0 ? 1 : -1; break; } }
    }
    var a = dir - st.camYaw;
    st.sprintAuto = dR > 40;
    return { ix: Math.sin(a), iz: Math.cos(a), mag: 1 };
  }
  /* Safety net: if anything (a shove, a knock-back, a bad animation frame) leaves you somewhere
     you could never walk to (open sea, NaN, far off the map), you're put back where you last stood. */
  var safeP = null;
  function keepSafe(st, p) {
    var bad = !isFinite(p.x) || !isFinite(p.z) || !isFinite(p.y) || Math.abs(p.x) > 5000 || Math.abs(p.z) > 5000 || p.y < -20;
    // off the land: on the ferry's deck (js/03n-ferry.js), or in the sea, swimming (js/03o-swim.js)
    if (!bad && LVS.Islands && LVS.Islands.stand && !LVS.Islands.stand(p.x, p.z) && !p.ferry && !p.swim &&
      !(LVS.Swim && LVS.Islands.sea && LVS.Islands.sea(p.x, p.z) && LVS.Swim.begin(st, p))) bad = true;
    if (bad) {
      p.ferry = null; p.swim = null;
      // where you last stood, if that's near (a shove that went too far); else the nearest land
      var near = safeP && isFinite(p.x) && isFinite(p.z) && Math.hypot(p.x - safeP.x, p.z - safeP.z) < 60;
      var land = !near && isFinite(p.x) && isFinite(p.z) ? nearestLand(p.x, p.z) : null;
      if (land) { p.x = land.x; p.z = land.z; p.lv = 0; p.y = LVS.Physics.groundY(p.x, p.z); }
      else if (safeP) { p.x = safeP.x; p.z = safeP.z; p.y = safeP.y; p.lv = safeP.lv; }
      else { p.x = 0; p.z = 0; p.y = LVS.Physics.groundY(0, 0); p.lv = 0; }
      p.vy = 0; p.onGround = true;
      if (p.root) { p.root.position.set(p.x, p.y, p.z); p.root.visible = !st.instructor; }
      return;
    }
    if (p.onGround && !p.swim && !p.ferry) safeP = { x: p.x, z: p.z, y: p.y, lv: p.lv || 0 };
    // ...and your body never just vanishes: still in the scene, shown, and never frustum-culled
    // (a skinned body's bounds are worked out once; a hit, a fall or a clip that moves the hips
    // can carry the body outside them, and three.js then skips drawing it)
    if (p.root && (++visCheck % 30) === 0) {
      if (!p.root.parent && st.scene) st.scene.add(p.root);
      if (!st.instructor && !p.root.visible && st.appMode === "game") p.root.visible = true;
      if (p.root !== culledFor) { culledFor = p.root; p.root.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) o.frustumCulled = false; }); }
    }
  }
  var visCheck = 0, culledFor = null;
  // the closest spot you can stand on, searching outward in rings (null if none within 240 m)
  function nearestLand(x, z) {
    var I = LVS.Islands;
    for (var r = 2; r <= 240; r += 2) {
      var n = Math.max(8, Math.round(r * 1.6));
      for (var k = 0; k < n; k++) {
        var a = k / n * Math.PI * 2, tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
        if (I.stand(tx, tz) && !LVS.Physics.resolveCircle(tx, tz, 0.4, 0, 0).hit) return { x: tx, z: tz };
      }
    }
    return null;
  }
  function updatePlayer(dt) {
    var st = LVS.State.state, p = st.player;
    if (p.inVehicle) return;
    keepSafe(st, p);
    var ix = (st.keys["KeyD"] || st.keys["ArrowRight"] ? 1 : 0) - (st.keys["KeyA"] || st.keys["ArrowLeft"] ? 1 : 0) + st.joyX;
    var iz = (st.keys["KeyS"] || st.keys["ArrowDown"] ? 1 : 0) - (st.keys["KeyW"] || st.keys["ArrowUp"] ? 1 : 0) + st.joyY;
    var mag = Math.min(1, Math.hypot(ix, iz));
    // 🚶 walking yourself over to someone (👥 Cast → Approach); any input of yours takes over
    var aw = st.autoWalk, auto = null;
    if (aw && mag > 0.08) { st.autoWalk = aw = null; }
    if (aw) auto = autoStep(st, p, aw, dt);
    if (auto) { ix = auto.ix; iz = auto.iz; mag = auto.mag; }
    // a punch or kick slows you down but you keep walking (js/06f-fight.js); a hit or a fall stops you
    if (st.fightLock && !st.fightSlow) mag = 0; else if (st.fightSlow) mag *= 0.55; else if (st.blocking) mag = Math.min(mag, 0.35);
    var sprint = st.sprinting || st.keys["ShiftLeft"] || st.keys["ShiftRight"] || (auto && st.sprintAuto);
    var spd = mag > 0.08 ? (sprint ? 8.8 : 4.4) * mag : 0;
    // in the sea: the water moves and poses you (js/03o-swim.js); on the ferry's deck: it carries you (js/03n-ferry.js)
    if (p.swim && LVS.Swim && LVS.Swim.player(st, p, dt, ix, iz, mag, sprint)) return;
    if (LVS.Climb && LVS.Climb.player(st, p, dt, ix, iz, mag)) return;            // 🧗 on a wall, a tree, over a fence (js/11e-climb.js)
    var aboard = !!(p.ferry && LVS.Ferry && LVS.Ferry.walk(st, p, dt, ix, iz, mag, spd));

    if (mag > 0.08 && !aboard) {
      var moveYaw = Math.atan2(ix, iz) + st.camYaw;
      p.yaw = moveYaw;
      var ox0 = p.x, oz0 = p.z;
      p.x += Math.sin(moveYaw) * spd * dt;
      p.z += Math.cos(moveYaw) * spd * dt;
      if (LVS.Islands) {
        var tx0 = p.x, tz0 = p.z, stp = LVS.Islands.step(ox0, oz0, p.x, p.z, p.y); p.x = stp.x; p.z = stp.z;   // the wider world (js/03d-islands.js)
        if (!stp.ok && LVS.Ferry && LVS.Ferry.board(st, p, tx0, tz0)) return;        // over the ramp onto the ferry (js/03n-ferry.js)
        if (!stp.ok && LVS.Swim && LVS.Swim.wade(st, p, tx0, tz0)) return;           // off the shore or a pier into the sea (js/03o-swim.js)
      }
      else { p.x = Math.max(-150.4, Math.min(54, p.x)); p.z = Math.max(-195, Math.min(195, p.z)); }
      // solid world: slide along buildings, walls, stalls, trees, vehicles
      var rc = LVS.Physics.resolveCircle(p.x, p.z, 0.35, p.y - LVS.Physics.groundY(p.x, p.z, p.lv, p.y), p.lv);   // in the air you clear low things; upstairs only that storey's walls (js/03m-storeys.js)
      p.x = rc.x; p.z = rc.z;
      stepT += dt * (sprint ? 3.2 : 2.1);
      if (stepT > 1 && p.onGround) { stepT = 0; LVS.Audio.step(); }
    }

    if (st.camMode === 4 && mag <= 0.08 && !st.focus && !st.fightLock) p.yaw = st.camYaw + Math.PI;   // 📷 first person: you face where you look
    var gy = LVS.Physics.groundY(p.x, p.z, p.lv, p.y);
    if (aboard) { /* the deck holds you up */ }
    else if (!p.onGround || p.vy > 0) {
      p.vy -= 18 * dt; p.y += p.vy * dt;
      if (p.y <= gy) { p.y = gy; p.vy = 0; p.onGround = true; }
    } else {
      p.y += (gy - p.y) * Math.min(1, dt * 14); // step up/down the kerb smoothly
    }
    if (st.emoteTimer > 0) st.emoteTimer -= dt;
    p.airT = p.onGround ? 0 : (p.airT || 0) + dt;      // a model's own jump clip plays from take-off

    var mode = !p.onGround ? "jump" : (st.emoteTimer > 0 ? "emote" : (spd > 6 ? "sprint" : (spd > 0.3 ? "walk" : "idle")));
    if (p.root) {
      p.root.position.set(p.x, p.y, p.z); p.root.rotation.y = p.yaw;
      // never left upside down: a half-turn roll or pitch only comes from a rotation written as
      // (π, π − yaw, π) (see posedBody in js/05d-glbcloth.js); a fight's lean is far smaller
      var rr = p.root.rotation;
      if (Math.abs(rr.z) > 2.5 || Math.abs(rr.x) > 2.5) rr.set(0, p.yaw, 0);
    }
    // 🪜 climbing the ferry's ladder or stairs (js/03n-ferry.js)
    if (p.climbing && p.ferry && p.rig && !p.humanRig && LVS.Ferry && LVS.Ferry.climbClip) { LVS.Animator.update(p.rig, "pose", st.elapsed, p.restPose, LVS.Ferry.climbClip()); return; }
    if (p.humanRig) {
      var hr = p.humanRig;
      var tgt = p.climbing ? "walk" : mode === "sprint" ? "run" : (mode === "walk" ? "walk" : "idle");
      if (!hr.actions[tgt]) tgt = "idle";
      if (hr.current !== tgt) {
        var prevA = hr.current && hr.actions[hr.current];
        var nextA = hr.actions[tgt];
        if (prevA) prevA.fadeOut(0.22);
        if (nextA) { nextA.reset(); nextA.fadeIn(0.22); nextA.play(); }
        hr.current = tgt;
      }
      hr.mixer.update(dt);
    } else if (p.rig) {
      var fa = LVS.Fight && LVS.Fight.playerAnim(mode);    // punches, guard, block, knocked down
      var moving = mode !== "idle";
      var xa = !fa && LVS.ActionStudio ? LVS.ActionStudio.playerAnim(moving) : null;   // 🤝 your own actions (js/06n-actionstudio.js)
      var ac = !fa && !xa && LVS.Actions ? LVS.Actions.current(moving) : null;          // 🎬 the model's extra actions
      var rp = !fa && !ac && LVS.Cast ? LVS.Cast.playerPose(moving) : null;      // a resident's day: sitting, cooking, asleep
      var ua = null;                                                                   // 🎞 Animations tab
      var ks = LVS.KeyStudio && LVS.KeyStudio.pose ? LVS.KeyStudio.pose() : null;     // 🎞 posing in the Keyframe Studio (js/10b-keystudio.js)
      if (ks) LVS.Animator.update(p.rig, "pose", ks.t, p.restPose, { pose: ks.clip });
      else if (fa && fa.native && LVS.Animator.playNative(p.rig, fa.native, fa.t, p.restPose)) { /* its own punch, kick, block */ }
      else if (fa && fa.clips && moving && mode !== "jump" && fa.clips.pose) LVS.Animator.update(p.rig, "pose", 0, p.restPose, LVS.Animator.withLegs(fa.clips.pose, fa.t, st.elapsed, mode === "sprint"));
      else if (fa && fa.clips) LVS.Animator.update(p.rig, "pose", fa.t, p.restPose, fa.clips);
      else if (fa) LVS.Animator.update(p.rig, mode, st.elapsed, p.restPose, st.mocapClips);
      else if (xa && xa.native && LVS.Animator.playNative(p.rig, xa.native, xa.t, p.restPose)) { /* 🎞 the model's own clip as your action */ }
      else if (xa && xa.native) LVS.Animator.update(p.rig, mode, st.elapsed, p.restPose, st.mocapClips);
      else if (xa && moving && mode !== "jump" && !xa.held) LVS.Animator.update(p.rig, "pose", 0, p.restPose, LVS.Animator.withLegs(xa.clips.pose, xa.t, st.elapsed, mode === "sprint"));
      else if (xa) LVS.Animator.update(p.rig, "pose", xa.t, p.restPose, xa.clips);
      else if (ac && LVS.Animator.playNative(p.rig, ac.name, ac.t, p.restPose)) { /* played */ }
      else if (rp && rp.clips) LVS.Animator.update(p.rig, "pose", st.elapsed, p.restPose, rp.clips);
      else if ((ua = LVS.AnimSet ? LVS.AnimSet.forPlayer(mode, mode === "jump" ? p.airT : st.elapsed) : null) && ua.native && LVS.Animator.playNative(p.rig, ua.native, ua.t, p.restPose)) { /* 🎞 your choice (js/06w-animset.js) */ }
      else if (ua && ua.frames) LVS.Animator.update(p.rig, "pose", ua.t, p.restPose, { pose: ua.frames });
      else LVS.Animator.update(p.rig, mode, mode === "jump" ? p.airT : st.elapsed, p.restPose, st.mocapClips);
      if (rp && rp.lie && p.root) { p.root.rotation.x = -Math.PI / 2; p.root.position.y += rp.lie + 0.1 * p.root.scale.y / 0.97; p._lying = true; }
      else if (p._lying && p.root) { p.root.rotation.x = 0; p._lying = false; }
      if (LVS.Face) LVS.Face.updatePlayer(st, dt, mode);   // expressions (js/06g-face.js)
    }
  }

  LVS.__updatePlayer = updatePlayer;      // (for the headless tests)
  function updateCamera() {
    var st = LVS.State.state, p = st.player;
    if (st.studioCam && st.studioCam(st.camera)) return;   // the Fashion Studio (js/05e-fashionstudio.js)
    if (st.camHook && st.camHook(st.camera)) return;   // a conversation close-up (js/06e-talk.js)
    var tx = p.inVehicle ? p.inVehicle.mesh.position.x : p.x;
    var tz = p.inVehicle ? p.inVehicle.mesh.position.z : p.z;
    var ty = (p.inVehicle ? p.inVehicle.mesh.position.y + 1.4 : p.y + 1.45);
    if (st.focus) { tx = st.focus.x; tz = st.focus.z; ty = st.focus.y + 1.45; }   // 👁 watching a resident (js/06c-cast.js)
    var M = st.camMode || 0, zoom = st.camZoom || 1, tilt = st.camTilt || 0, PH = LVS.Physics;
    var dist = (M === 1 ? 8.5 : (p.inVehicle ? 7.2 : 4.6)) * zoom;
    var ang = M === 2 ? p.yaw : (st.camYaw + Math.PI);
    var up = M === 1 ? 2.4 : 1.3;
    var indoor = !!(((LVS.City && LVS.City.indoor()) || (LVS.Civic && LVS.Civic.indoor()) || (LVS.Blocks && LVS.Blocks.indoor())) && (!p.inVehicle || st.focus));
    // 📷 First person: from your eyes, looking where the camera points (drag to look round and up or down)
    if (M === 4 && !st.focus && !p.inVehicle) {
      st.camIndoor = 0;
      var L = st.camYaw + Math.PI, hs = p.root ? p.root.scale.y / 0.97 : 1, ey = p.y + 1.58 * hs;
      st.camera.position.set(p.x + Math.sin(L) * 0.22, ey, p.z + Math.cos(L) * 0.22);
      st.camera.lookAt(p.x + Math.sin(L) * 3, ey - tilt * 2.2 - 0.25, p.z + Math.cos(L) * 3);
      return;
    }
    // 📷 Top: straight down from above (indoors that's the roof lifted off)
    var topT = M === 3 ? 1 : 0;
    st.camIndoor = (st.camIndoor || 0) + (topT - (st.camIndoor || 0)) * 0.08;
    if (st.camIndoor > 0.01) {
      var th = (indoor ? 7 : 16) * zoom;
      dist += ((indoor ? 1.6 : 3) * zoom - dist) * st.camIndoor; up += (th - up) * st.camIndoor;
    }
    if (LVS.Temple && LVS.Temple.camera(st.camera, tx, ty, tz, ang)) return;    // inside the temple's passages and hall
    // drag up or down (Page Up / Down) tilts the camera over you or down low
    var pit = Math.max(-0.5, Math.min(1.25, tilt)) * (1 - st.camIndoor), hd = dist * Math.cos(pit), vu = up + dist * Math.sin(pit);
    // indoors, the chase, wide and front views come in close and stay this side of the walls
    if (indoor && st.camIndoor < 0.5) {
      hd = Math.min(hd, 2.4 * zoom); vu = Math.min(vu, 1.1 + hd * Math.sin(Math.max(0, pit)));
      var k = 1, n = 12;
      for (var si = 1; si <= n; si++) { var f = si / n, sx = tx - Math.sin(ang) * hd * f, sz = tz - Math.cos(ang) * hd * f; if (PH.resolveCircle(sx, sz, 0.18, 0, st.player.lv).hit) { k = Math.max(0.12, (si - 1) / n); break; } }
      hd *= k;
    }
    // in an island road tunnel (js/03d-islands.js) the camera stays under the vault and inside the bore
    var IS = LVS.Islands, tr0 = !indoor && IS && IS.roadAt ? IS.roadAt(p.x, p.z) : null;
    if (tr0 && tr0.kind === "tun" && Math.abs(p.y - tr0.y) < 2.5) {
      vu = Math.min(vu, Math.max(0.6, tr0.y + 3.7 - ty));
      for (var tk = 0; tk < 8; tk++) { var cr = IS.roadAt(tx - Math.sin(ang) * hd, tz - Math.cos(ang) * hd, 4.4); if (cr && Math.abs(cr.y - tr0.y) < 3) break; hd *= 0.75; }
    }
    // 🤿 diving (js/03o-swim.js): the camera follows you down under the surface
    var dv = !st.focus && p.swim && (p.swim.diveY || 0) < -0.4;
    if (dv) { ty = p.y + 0.5; vu = Math.min(vu, 0.8); hd = Math.min(hd, 3.6 * zoom); }
    st.camera.position.set(tx - Math.sin(ang) * hd, ty + vu, tz - Math.cos(ang) * hd);
    if (dv) st.camera.position.y = Math.min(st.camera.position.y, -0.35);
    if (st.camIndoor > 0.6) st.camera.position.y = Math.max(st.camera.position.y, ty + 1);
    // a face close-up after tapping a person (js/06g-face.js)
    var now = performance.now(), cdt = Math.min(0.1, (now - (st._camT || now)) / 1000); st._camT = now;
    if (LVS.Face && LVS.Face.camera(st.camera, st.camera.position.clone(), new THREE.Vector3(tx, ty, tz), cdt)) return;
    st.camera.lookAt(tx, ty, tz);
  }

  function renderToStage(renderer, stageEl, scene, cam) {
    if (!renderer || !stageEl || !scene || !cam) return;
    var rc = stageEl.getBoundingClientRect();
    var left = Math.max(0, Math.floor(rc.left));
    var bottom = Math.max(0, Math.floor(window.innerHeight - rc.bottom));
    var width = Math.max(1, Math.floor(rc.width));
    var height = Math.max(1, Math.floor(rc.height));
    renderer.setScissorTest(true);
    renderer.setViewport(left, bottom, width, height);
    renderer.setScissor(left, bottom, width, height);
    renderer.render(scene, cam);
  }

  function boot() {
    if (booted) return;
    window._lvsBootStarted = true;
    var req = ["State","Audio","Physics","World","Vehicles","Character","Pedestrians","AutoRigger","Animator","RigStudio","MoCapStudio","Controls","Main"];
    var miss = req.filter(function (k) { return !LVS[k]; });
    if (miss.length) { window.showError("Missing module(s): " + miss.join(", "), true); return; }

    var st = LVS.State.state;
    var cv = LVS.State.$("webgl-canvas");
    try {
      st.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: "high-performance" });
      st.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    } catch (err) {
      st.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false });
      st.renderer.setPixelRatio(1);
    }
    st.renderer.setSize(window.innerWidth, window.innerHeight);
    st.renderer.outputColorSpace = THREE.SRGBColorSpace;
    st.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    st.renderer.toneMappingExposure = 1.05;
    st.renderer.shadowMap.enabled = true;
    st.renderer.shadowMap.type = THREE.PCFShadowMap;      // r187: PCF is the soft one now (PCFSoftShadowMap was removed)

    st.scene = new THREE.Scene();
    st.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 3200);

    loadingPill();
    LVS.World.build(st.scene, st);
    if (LVS.Quality) LVS.Quality.init(st);                // ⚙ graphics by device: shadows, resolution, draw distance (js/01b-quality.js)
    if (LVS.Islands) LVS.Islands.build(st.scene, st);      // the islands, the sea link, the outskirts
    if (LVS.Temple) LVS.Temple.build(st.scene, st);        // Shri Jagannath Mandir
    if (LVS.Water) LVS.Water.init(st.scene, st);           // the sea, lakes and rivers (js/03f-water.js)
    if (LVS.IslandLife) LVS.IslandLife.init(st.scene, st); // the islands' trees, towns and villages (js/03g-islandlife.js)
    if (LVS.Settlements) LVS.Settlements.init(st.scene, st); // their buildings and people (js/03h-settlements.js)
    if (LVS.WorldStudio) LVS.WorldStudio.init(st);
    if (LVS.SoftBody) LVS.SoftBody.init(st);                // soft, bouncy body parts (js/05f-softbody.js)
    if (LVS.HairStudio) LVS.HairStudio.init(st);
    if (LVS.AnimSet) LVS.AnimSet.init(st);                 // 🎞 Animations tab (js/06w-animset.js)
    if (LVS.KeyStudio) LVS.KeyStudio.init(st);              // 🎞 animations by hand (js/10b-keystudio.js)            // 💇 trim, recolour, add hair (js/05g-hairstudio.js)
    if (LVS.Collide) LVS.Collide.init(st);
    if (LVS.Doors) LVS.Doors.init(st);
    if (LVS.Ferry) LVS.Ferry.init(st);                      // ⛴ the ferry across the bay (js/03n-ferry.js)
    if (LVS.Swim) LVS.Swim.init(st);                        // 🌊 swimming and drowning (js/03o-swim.js)
    if (LVS.Food) LVS.Food.init(st);                        // 🍛 plates of food and glasses of water (js/03q-food.js)
    if (LVS.Civic) LVS.Civic.init(st);                      // 🏛 the bank, restaurant, cinema… inside and out (js/03p-civic.js)
    if (LVS.Storeys) LVS.Storeys.init(st);                  // 🏢 storeys, stairs and lifts in the blocks of flats (js/03m-storeys.js)
    if (LVS.Reflect) LVS.Reflect.init(st);           // 🪞 reflective glass and mirrors (js/03l-reflect.js)              // 🚪 doors and windows that open, shut and lock (js/03k-doors.js)
    if (LVS.Relations) LVS.Relations.init(st);              // 💞 how two people feel about each other (js/06o-relations.js)
    if (LVS.Society) LVS.Society.init(st);                  // 🏛 jobs, money, needs, the years, instructor mode (js/06p-society.js)
    if (LVS.ActionStudio) LVS.ActionStudio.init(st);        // your own actions with objects and people (js/06n-actionstudio.js)
    try { var mcs = JSON.parse(localStorage.getItem("lvs-mocap-clips") || "{}"); Object.keys(mcs).forEach(function (k) { if (mcs[k] && mcs[k].frames) st.mocapClips[k] = mcs[k]; }); } catch (e) {}   // MoCap captures survive a reload                  // what's solid, how hard it hits, see-through (js/03j-collide.js)          // what you build yourself (js/11d-worldstudio.js)
    if (LVS.WorldAssets) LVS.WorldAssets.load(st.scene, st); // scanned sky/ground/props, async
    LVS.Vehicles.build(st.scene, st);
    if (LVS.Autos) LVS.Autos.build(st.scene, st);          // auto-rickshaws with drivers and passengers
    if (LVS.Traffic) LVS.Traffic.init(st);                  // 🚗🚌 owners and drivers, the whole road network, bus lines (js/04d-traffic.js)
    if (LVS.WorldMap) LVS.WorldMap.init(st);               // tap the minimap: the whole world, routes, tracking
    LVS.Pedestrians.build(st.scene, st);
    installRig({ rig: LVS.Character.createDefaultHero(), joints: null, extraBones: [], coreImpact: {}, coreEdits: {}, restPose: {}, flipped: false });

    // the character pool upgrade (LVS.Pedestrians) calls upgradeHero()
    // once realistic civilians are loaded; the bundled scanned hero
    // takes priority over both once it finishes rigging
    loadDefaultHero();
    if (LVS.Cast) LVS.Cast.start(st);    // the 3D characters you can be, and the residents (js/06c-cast.js)
    if (LVS.FightPad) LVS.FightPad.init(st); // 🎮 A B X Y fight buttons (js/06j-fightpad.js)
    if (LVS.Brain) LVS.Brain.init(st);       // 🤖 Gemini personalities for the residents (optional, your own key)
    if (LVS.Gestures) LVS.Gestures.init(st); // 🎭 moves: wave, hug, dance … and new ones the AI learns
    if (LVS.React) LVS.React.init(st);       // 👀 people react to what they see you do (naked, knocked out, chased, speeding)
    if (LVS.Actions) LVS.Actions.init(st);   // a loaded character's extra animations
    if (LVS.Population) LVS.Population.init(st); // the families living in the city district
    if (LVS.Editor) LVS.Editor.init(st); // in-game model editor + saved edits
    if (LVS.Face) LVS.Face.init();
    if (LVS.FaceStudio) LVS.FaceStudio.init();
    if (LVS.FashionStudio) LVS.FashionStudio.init();
    makeStudiosMenu();
    if (LVS.Minds) LVS.Minds.init(st);   // needs, goals and learning for the crowd

    LVS.Controls.init({
      onOpenUrl: function () { window.openUrlModal(); },
      onReRig: function (step) { if (st.player.customSrc) ensureRigStudio().open(st.player.customSrc, st.player, step); },
      onFlip: function () {
        if (!st.player.customSrc) return;
        st.player.flipped = !st.player.flipped;
        var rig = LVS.AutoRigger.buildRiggedCharacter(st.player.customSrc, st.player.joints, st.player.extraBones, st.player.coreImpact, st.player.flipped, st.player.coreEdits);
        installRig({ rig: rig, joints: st.player.joints, extraBones: st.player.extraBones, coreImpact: st.player.coreImpact, coreEdits: st.player.coreEdits, restPose: st.player.restPose, flipped: st.player.flipped });
      },
      onMoCap: function () { openMoCap("game"); }
    });

    LVS.State.on("url-cancel", "click", function () { LVS.State.$("url-modal").style.display = "none"; });
    LVS.State.on("url-go", "click", function () {
      var u = (LVS.State.$("url-input").value || "").trim();
      LVS.State.$("url-modal").style.display = "none";
      if (u) loadCharFromUrl(u);
    });

    var onResize = function () {
      st.renderer.setSize(window.innerWidth, window.innerHeight);
      st.camera.aspect = window.innerWidth / window.innerHeight;
      st.camera.updateProjectionMatrix();
      if (st.appMode === "rig" && rigStudio) rigStudio.updateFrustum();
      if (st.appMode === "mocap" && mocapStudio) mocapStudio.updateMcCamera();
    };
    window.addEventListener("resize", onResize);
    if (typeof ResizeObserver !== "undefined") {
      var ro = new ResizeObserver(onResize);
      ["rig-stage", "mocap-stage"].forEach(function (id) { var el = LVS.State.$(id); if (el) ro.observe(el); });
    }
    window.addEventListener("pagehide", function () {
      releaseBeforeLoad();
      if (st.player.customSrc) { LVS.Character.disposeObject(st.player.customSrc); st.player.customSrc = null; }
      if (st.renderer && typeof st.renderer.dispose === "function") { try { st.renderer.dispose(); } catch (e) {} }
    });

    booted = true;
    window._engineReady = true;
    waitForWorld();

    if (window._pendingAction) {
      var act = window._pendingAction; window._pendingAction = null;
      if (act.type === "game") enterGame();
      else if (act.type === "mocap") openMoCap("title");
      else if (act.type === "file" && act.payload) loadCharFile(act.payload);
    }

    var lastT = performance.now();
    function animate(now) {
      requestAnimationFrame(animate);
      var dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;
      st.elapsed += dt;

      if (st.appMode === "rig" && rigStudio) {
        renderToStage(st.renderer, LVS.State.$("rig-stage"), rigStudio.scene, rigStudio.camera);
      } else if (st.appMode === "mocap" && mocapStudio) {
        mocapStudio.update(dt);
        renderToStage(st.renderer, LVS.State.$("mocap-stage"), mocapStudio.scene, mocapStudio.camera);
      } else {
        st.renderer.setScissorTest(false);
        st.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
        if (st.appMode === "game") {
          if (LVS.Ferry) LVS.Ferry.update(dt);   // first: she carries you, your car and her passengers
          updatePlayer(dt);
          if (LVS.Swim) LVS.Swim.update(dt);
          LVS.Vehicles.update(dt, st);
          if (LVS.Autos) LVS.Autos.update(dt);
          if (LVS.Traffic) LVS.Traffic.update(dt);
          if (LVS.WorldMap) LVS.WorldMap.update(dt);
          LVS.Pedestrians.update(dt, st);
          if (LVS.Population) LVS.Population.update(dt);
          if (LVS.Minds) LVS.Minds.update(dt);
          if (LVS.Cast) LVS.Cast.update(dt);
          LVS.World.update(dt, st);
          if (LVS.Temple) LVS.Temple.update(dt);
          if (LVS.Water) LVS.Water.update(dt);
          if (LVS.IslandLife) LVS.IslandLife.update(dt);
          if (LVS.Settlements) LVS.Settlements.update(dt);
          if (LVS.WorldStudio) LVS.WorldStudio.update(dt);
          if (LVS.ActionStudio) LVS.ActionStudio.update(dt);
          if (LVS.Relations) LVS.Relations.update(dt);
          if (LVS.Society) LVS.Society.update(dt);
          if (LVS.Civic) LVS.Civic.update(dt);         // 🏛 the big buildings: which storey shows, ✋ USE, staff (js/03p-civic.js)
          if (LVS.Food) LVS.Food.update(dt);
          if (LVS.Storeys) LVS.Storeys.update(dt);     // 🏢 which storey you're on, the lift (js/03m-storeys.js)
          if (LVS.Blocks) LVS.Blocks.update(dt);       // 🏢 the real buildings: near storeys or the far shape (js/03t-blocks.js)
          if (LVS.Collide) LVS.Collide.update(dt);
          if (LVS.Doors) LVS.Doors.update(dt);
          if (LVS.Reflect) LVS.Reflect.update(dt);
          if (LVS.SoftBody) LVS.SoftBody.update(dt);
          updateCamera();
          LVS.Controls.renderMinimap();
        } else {
          st.camera.position.set(Math.sin(st.elapsed * 0.15) * 14, 7, Math.cos(st.elapsed * 0.15) * 22);
          st.camera.lookAt(0, 3, 0);
        }
        st.renderer.render(st.scene, st.camera);
      }
    }
    requestAnimationFrame(animate);
  }

  return { boot: boot, enterGame: enterGame, loadCharFile: loadCharFile, loadCharFromUrl: loadCharFromUrl, openMoCap: openMoCap, upgradeHero: upgradeHero,
    wearOutfit: wearOutfit, currentOutfit: currentOutfit, redressBody: redressBody, dressSnap: dressSnap, anyOutfit: anyOutfit, prepCustomRig: prepCustomRig, buildSavedRig: buildSavedRig, fixLegWeights: fixLegWeights, prepShadows: prepShadows, playerChanged: playerChanged, loadRig: loadRig };
})();

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", function () { window._bootThree(); });
} else {
  window._bootThree();
}
  
