LVS.Main = (function () {
  var rigStudio = null, mocapStudio = null, booted = false, stepT = 0;

  function ensureRigStudio() {
    if (!rigStudio) rigStudio = LVS.RigStudio.create(installRig);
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
    // the current outfit and restore the hero's height each time.
    if (isCustom && p.joints) {
      fixLegWeights(p.rig, p.joints); // clothes share these attributes, so fix first
      var o = currentOutfit();
      if (o) dressHero(p.rig, p.joints, o);
      var sc = p.customSrc && p.customSrc.userData.heroScale;
      if (sc) p.rig.root.scale.setScalar(sc);
    }
    p.root.position.set(p.x, p.y, p.z);
    p.root.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) o.castShadow = true; });
    st.scene.add(p.root);
    ["btn-rerig", "btn-restpose", "btn-flip"].forEach(function (id) {
      var el = LVS.State.$(id); if (el) el.style.display = isCustom ? "inline-block" : "none";
    });
    updateOutfitButton();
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

  function enterGame() { LVS.State.setMode("game"); LVS.Audio.click(); }
  function openMoCap(rm) { ensureMoCapStudio().open(rm || "game"); }

  function releaseBeforeLoad() {
    if (rigStudio && typeof rigStudio.release === "function") rigStudio.release();
    if (mocapStudio && typeof mocapStudio.release === "function") mocapStudio.release();
  }

  /* Wardrobe. Each outfit regenerates the cloth layers, so the cut
     (sleeve length, shorts vs trousers, skirt hem) changes too.
     skirt.hem: 0 = at the knee, 1 = at the hips (negative = below knee). */
  var OUTFITS = [
    { name: "Blue casual",  shirt: 0x3b6ea5, pants: 0x32394a, shoes: 0x27221e, sleeve: 0.16, pantLen: 1.0 },
    { name: "Summer dress", shirt: 0xd9a23a, pants: 0xb7832c, shoes: 0x9a6a3e, sleeve: 0.05, pantLen: 0.12,
      skirt: { color: 0xd9a23a, hem: -0.08, flare: 1.35 } },
    { name: "Kurti",        shirt: 0x8c2a4a, pants: 0xe9e2d0, shoes: 0x6e4a2e, sleeve: 0.22, pantLen: 1.0,
      skirt: { color: 0x8c2a4a, hem: 0.35, flare: 1.15 } },
    { name: "Sport",        shirt: 0xe8e4da, pants: 0x23272c, shoes: 0xd8d6ce, sleeve: 0.09, pantLen: 0.45 },
    { name: "All black",    shirt: 0x191a1e, pants: 0x111216, shoes: 0x0d0e10, sleeve: 0.30, pantLen: 1.0 },
    { name: "Sunset",       shirt: 0xc4503a, pants: 0xd9d4c8, shoes: 0x8a5a34, sleeve: 0.16, pantLen: 1.0 }
  ];

  /* The bundled hero is a bare base body: she starts dressed, and "No
     outfit" (index -1) is part of her cycle. A model the player loads
     keeps its own clothes until they pick an outfit ("Original" is -1). */
  function isBaseBody() {
    var src = LVS.State.state.player.customSrc;
    return !!(src && src.userData.baseBody);
  }
  function outfitKey() { return isBaseBody() ? "lvs-outfit" : "lvs-outfit-custom"; }
  function outfitIndex() {
    var raw = localStorage.getItem(outfitKey());
    var i = raw === null ? (isBaseBody() ? 0 : -1) : parseInt(raw, 10);
    if (isNaN(i) || i >= OUTFITS.length || i < -1) i = isBaseBody() ? 0 : -1;
    return i;
  }
  function currentOutfit() { var i = outfitIndex(); return i >= 0 ? OUTFITS[i] : null; }

  function removeCloth(rig) {
    if (!rig._cloth) { rig._cloth = []; return; }
    rig._cloth.forEach(function (c) {
      if (c.parent) c.parent.remove(c);
      c.geometry.dispose(); c.material.dispose();
    });
    rig._cloth = [];
  }

  /* The bundled hero is an unclothed base body: dress her in clothing
     cloned from its own skinned surface (same weights, puffed out along
     the normals) so the clothes deform with every step. */
  function dressHero(rig, j, outfit) {
    outfit = outfit || OUTFITS[0];
    var body = null;
    rig.root.traverse(function (o) {
      if (o.isSkinnedMesh && !o.userData.isCloth && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o;
    });
    if (!body) return;
    removeCloth(rig);
    var geo = body.geometry;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    var pos = geo.attributes.position, nrm = geo.attributes.normal;
    var hipsY = j.hips[1], neckY = j.neck[1], ankY = j.ankL[1], shX = Math.abs(j.shL[0]);
    var pantBottom = (ankY + 0.02) + (hipsY - ankY) * (1 - outfit.pantLen);
    function shirt(x, y) { return y >= hipsY + 0.10 && y <= neckY - 0.02 && Math.abs(x) <= shX + outfit.sleeve; }
    function pants(x, y) { return y >= pantBottom && y < hipsY + 0.16 && Math.abs(x) <= shX + 0.18; }
    function shoes(x, y) { return y < ankY + 0.03; }
    function layer(test, color, puff) {
      var idx = geo.index ? geo.index.array : null;
      var triCount = idx ? idx.length / 3 : pos.count / 3;
      var keep = [];
      for (var t = 0; t < triCount; t++) {
        var a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
        if (test(pos.getX(a), pos.getY(a)) && test(pos.getX(b), pos.getY(b)) && test(pos.getX(c), pos.getY(c))) keep.push(a, b, c);
      }
      if (!keep.length) return;
      var puffed = new Float32Array(pos.count * 3);
      for (var i = 0; i < pos.count; i++) {
        // expand mostly sideways so the fabric hangs loose instead of
        // inflating the silhouette up/down (painted-on look)
        puffed[i * 3] = pos.getX(i) + nrm.getX(i) * puff;
        puffed[i * 3 + 1] = pos.getY(i) + nrm.getY(i) * puff * 0.35;
        puffed[i * 3 + 2] = pos.getZ(i) + nrm.getZ(i) * puff;
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(puffed, 3));
      g.setAttribute("normal", nrm);
      g.setAttribute("skinIndex", geo.attributes.skinIndex);
      g.setAttribute("skinWeight", geo.attributes.skinWeight);
      g.setIndex(keep);
      var m = new THREE.MeshStandardMaterial({ color: color, roughness: 0.88 });
      m.skinning = true;
      var cloth = new THREE.SkinnedMesh(g, m);
      cloth.userData.isCloth = true;
      cloth.castShadow = true;
      cloth.frustumCulled = false;
      body.parent.add(cloth);
      cloth.bind(body.skeleton, body.bindMatrix);
      rig._cloth.push(cloth);
    }
    layer(shirt, outfit.shirt, 0.034); // top, loose fit
    if (outfit.pants !== undefined && outfit.pantLen > 0) layer(pants, outfit.pants, 0.022); // bottoms
    layer(shoes, outfit.shoes, 0.014); // shoes
    if (outfit.skirt) skirtLayer(outfit.skirt);

    /* A skirt can't be cloned from the body surface (it would split
       around each leg), so build a flared lathe from waist to hem and
       skin it: the waist follows the hips, the hem follows each thigh
       by side, so it swings with the stride instead of the legs poking
       through. */
    function skirtLayer(sk) {
      var cx = j.hips[0], cz = j.hips[2];
      var waistY = hipsY + 0.12, kneeY = (j.knL[1] + j.knR[1]) * 0.5;
      var hemY = kneeY + (hipsY - kneeY) * sk.hem;
      // measure the body around the hips so the waistband hugs it
      var rx = 0.12, rz = 0.09;
      for (var i = 0; i < pos.count; i++) {
        var y = pos.getY(i);
        if (y < hipsY - 0.10 || y > waistY + 0.02) continue;
        var dx = Math.abs(pos.getX(i) - cx), dz = Math.abs(pos.getZ(i) - cz);
        if (dx > 0.35 || dz > 0.30) continue; // skip hands hanging alongside
        if (dx > rx) rx = dx;
        if (dz > rz) rz = dz;
      }
      rx += 0.02; rz += 0.025;
      var rings = 10, segs = 32, P = [], SI = [], SW = [], I = [];
      for (var r = 0; r <= rings; r++) {
        var t = r / rings, y2 = waistY + (hemY - waistY) * t;
        var grow = 1 + (sk.flare - 1) * t * t; // bell-shaped flare
        for (var s2 = 0; s2 <= segs; s2++) {
          var a = (s2 / segs) * Math.PI * 2, sx = Math.cos(a), sz = Math.sin(a);
          P.push(cx + sx * rx * grow, y2, cz + sz * rz * grow);
          // waist → hips bone; lower down blend into the thigh on that side
          var thigh = sx >= 0 ? 9 : 11, side = Math.min(1, Math.abs(sx) * 1.6);
          var wl = t * t * 0.85 * side;
          SI.push(0, thigh, 0, 0); SW.push(1 - wl, wl, 0, 0);
        }
      }
      for (var r2 = 0; r2 < rings; r2++) for (var s3 = 0; s3 < segs; s3++) {
        var a0 = r2 * (segs + 1) + s3, b0 = a0 + segs + 1;
        I.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(SI, 4));
      g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(SW, 4));
      g.setIndex(I);
      g.computeVertexNormals();
      var m = new THREE.MeshStandardMaterial({ color: sk.color, roughness: 0.82, side: THREE.DoubleSide });
      m.skinning = true;
      var cloth = new THREE.SkinnedMesh(g, m);
      cloth.userData.isCloth = true;
      cloth.castShadow = true;
      cloth.frustumCulled = false;
      body.parent.add(cloth);
      cloth.bind(body.skeleton, body.bindMatrix);
      rig._cloth.push(cloth);
    }
  }

  /* Floating wardrobe button (its own layer — the HUD rows are covered
     by an invisible Rig Studio tab that swallows clicks). It always acts
     on the rig that is live at click time, so a Re-Rig / Rest Pose /
     Flip never leaves it pointing at a discarded rig. */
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
      btn.onclick = cycleOutfit;
      document.body.appendChild(btn);
    }
    btn.style.display = dressable ? "" : "none";
  }

  function cycleOutfit() {
    var p = LVS.State.state.player;
    if (!p.rig || p.rig.isProcedural || !p.joints) return;
    var n = OUTFITS.length + 1;
    var i = ((outfitIndex() + 1 + 1) % n) - 1;
    localStorage.setItem(outfitKey(), String(i));
    if (i < 0) removeCloth(p.rig); else dressHero(p.rig, p.joints, OUTFITS[i]);
    if (window.showToast) window.showToast("Outfit: " + (i < 0 ? (isBaseBody() ? "None" : "Original") : OUTFITS[i].name), 1400);
  }

  /* The auto-rigger lets inner-thigh vertices catch the OPPOSITE leg's
     bones when the legs stand close together, which tears the mesh as
     soon as the legs scissor. Clamp leg weights to the leg's own side.
     Bone order: 9/10 = +x thigh/shin, 11/12 = −x thigh/shin. */
  function fixLegWeights(rig, j) {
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
        if (x > 0.015) { a = 11; b = 12; }
        else if (x < -0.015) { a = 9; b = 10; }
        else continue;
        var tot = 0, k, bi;
        for (k = 0; k < 4; k++) {
          bi = getI[k](i);
          if (bi === a || bi === b) setWf[k](i, 0);
          tot += getW[k](i);
        }
        if (tot < 1e-5) { si.setX(i, 0); setWf[0](i, 1); tot = 1; }
        for (k = 0; k < 4; k++) setWf[k](i, getW[k](i) / tot);
      }
      si.needsUpdate = true; sw.needsUpdate = true;
    });
  }

  /* A small "Loading 12/31" pill fed by three's default loading manager
     (every texture, GLB and FBX goes through it). It hides itself when the
     queue empties and comes back if more assets start loading. */
  function loadingPill() {
    var mgr = THREE.DefaultLoadingManager, el = null, hideT = 0;
    function show(done, total) {
      if (!el) {
        el = document.createElement("div");
        el.id = "load-pill";
        el.style.cssText = "position:fixed;left:50%;bottom:58px;transform:translateX(-50%);z-index:2100;" +
          "background:rgba(27,30,39,0.82);color:#fff;border-radius:16px;padding:6px 14px;" +
          "font:600 12px system-ui;pointer-events:none;transition:opacity .4s;";
        document.body.appendChild(el);
      }
      clearTimeout(hideT);
      el.style.opacity = "1";
      el.textContent = "Loading city " + done + "/" + total;
    }
    mgr.onStart = function (u, done, total) { show(done, total); };
    mgr.onProgress = function (u, done, total) { show(done, total); };
    mgr.onLoad = function () {
      if (!el) return;
      el.textContent = "Ready";
      hideT = setTimeout(function () { el.style.opacity = "0"; }, 700);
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
      var joints = LVS.AutoRigger.autoDetectJoints(src);
      src.userData.baseBody = true;   // unclothed base body: the wardrobe dresses her
      src.userData.heroScale = 0.943; // normalised 1.75 (with hair) → ~1.65 m, like the women in the crowd
      var rig = LVS.AutoRigger.buildRiggedCharacter(src, joints, [], {}, false, {});
      // installRig fixes leg weights, dresses and scales every rig it gets
      installRig({ rig: rig, joints: joints, extraBones: [], coreImpact: {}, coreEdits: {}, restPose: {}, flipped: false });
    }).catch(function (err) {
      if (window.console) console.warn("Default hero failed:", err && err.message ? err.message : err);
    });
  }

  function loadCharFile(payload) {
    releaseBeforeLoad();
    LVS.Character.loadFile(payload).then(function (src) {
      window.showToast("Opening Rig Studio…", 1800);
      var prev = LVS.State.state.player.customSrc;
      LVS.State.state.player.customSrc = src;
      if (prev && prev !== src) LVS.Character.disposeObject(prev);
      ensureRigStudio().open(src, null, 1);
    }).catch(function (err) {
      var msg = (err && (err.message || String(err))) || "Unknown error";
      window.showError("Failed to load " + payload.file.name + ": " + msg, false);
    }).finally(function () {
      try { if (payload.blobUrl) URL.revokeObjectURL(payload.blobUrl); } catch (e) {}
      try { if (payload.inputEl) payload.inputEl.value = ""; } catch (e) {}
    });
  }

  function loadCharFromUrl(url) {
    releaseBeforeLoad();
    LVS.Character.loadFromUrl(url).then(function (src) {
      window.showToast("Opening Rig Studio…", 1800);
      var prev = LVS.State.state.player.customSrc;
      LVS.State.state.player.customSrc = src;
      if (prev && prev !== src) LVS.Character.disposeObject(prev);
      ensureRigStudio().open(src, null, 1);
    }).catch(function (err) {
      window.showError("Failed to load URL: " + ((err && (err.message || String(err))) || "Unknown error"), false);
    });
  }

  function updatePlayer(dt) {
    var st = LVS.State.state, p = st.player;
    if (p.inVehicle) return;
    var ix = (st.keys["KeyD"] || st.keys["ArrowRight"] ? 1 : 0) - (st.keys["KeyA"] || st.keys["ArrowLeft"] ? 1 : 0) + st.joyX;
    var iz = (st.keys["KeyS"] || st.keys["ArrowDown"] ? 1 : 0) - (st.keys["KeyW"] || st.keys["ArrowUp"] ? 1 : 0) + st.joyY;
    var mag = Math.min(1, Math.hypot(ix, iz));
    var sprint = st.sprinting || st.keys["ShiftLeft"] || st.keys["ShiftRight"];
    var spd = mag > 0.08 ? (sprint ? 8.8 : 4.4) * mag : 0;

    if (mag > 0.08) {
      var moveYaw = Math.atan2(ix, iz) + st.camYaw;
      p.yaw = moveYaw;
      p.x += Math.sin(moveYaw) * spd * dt;
      p.z += Math.cos(moveYaw) * spd * dt;
      p.x = Math.max(-16, Math.min(54, p.x));
      p.z = Math.max(-195, Math.min(195, p.z));
      // solid world: slide along buildings, walls, stalls, trees, vehicles
      var rc = LVS.Physics.resolveCircle(p.x, p.z, 0.35);
      p.x = rc.x; p.z = rc.z;
      for (var ci = 0; ci < st.cars.length; ci++) {
        var cm = st.cars[ci].mesh.position;
        var sep = LVS.Physics.separate(p.x, p.z, 0.35, cm.x, cm.z, st.cars[ci].radius || 1.5);
        if (sep) { p.x = sep.x; p.z = sep.z; }
      }
      stepT += dt * (sprint ? 3.2 : 2.1);
      if (stepT > 1 && p.onGround) { stepT = 0; LVS.Audio.step(); }
    }

    var gy = LVS.Physics.groundY(p.x, p.z);
    if (!p.onGround || p.vy > 0) {
      p.vy -= 18 * dt; p.y += p.vy * dt;
      if (p.y <= gy) { p.y = gy; p.vy = 0; p.onGround = true; }
    } else {
      p.y += (gy - p.y) * Math.min(1, dt * 14); // step up/down the kerb smoothly
    }
    if (st.emoteTimer > 0) st.emoteTimer -= dt;

    var mode = !p.onGround ? "jump" : (st.emoteTimer > 0 ? "emote" : (spd > 6 ? "sprint" : (spd > 0.3 ? "walk" : "idle")));
    if (p.root) { p.root.position.set(p.x, p.y, p.z); p.root.rotation.y = p.yaw; }
    if (p.humanRig) {
      var hr = p.humanRig;
      var tgt = mode === "sprint" ? "run" : (mode === "walk" ? "walk" : "idle");
      if (!hr.actions[tgt]) tgt = "idle";
      if (hr.current !== tgt) {
        var prevA = hr.current && hr.actions[hr.current];
        var nextA = hr.actions[tgt];
        if (prevA) prevA.fadeOut(0.22);
        if (nextA) { nextA.reset(); nextA.fadeIn(0.22); nextA.play(); }
        hr.current = tgt;
      }
      hr.mixer.update(dt);
    } else if (p.rig) LVS.Animator.update(p.rig, mode, st.elapsed, p.restPose, st.mocapClips);
  }

  function updateCamera() {
    var st = LVS.State.state, p = st.player;
    var tx = p.inVehicle ? p.inVehicle.mesh.position.x : p.x;
    var tz = p.inVehicle ? p.inVehicle.mesh.position.z : p.z;
    var ty = (p.inVehicle ? 1.4 : p.y + 1.45);
    var dist = st.camMode === 1 ? 8.5 : (p.inVehicle ? 7.2 : 4.6);
    var ang = st.camMode === 2 ? p.yaw : (st.camYaw + Math.PI);
    st.camera.position.set(tx - Math.sin(ang) * dist, ty + (st.camMode === 1 ? 2.4 : 1.3), tz - Math.cos(ang) * dist);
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
    st.renderer.outputEncoding = THREE.sRGBEncoding;
    st.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    st.renderer.toneMappingExposure = 1.05;
    st.renderer.shadowMap.enabled = true;
    st.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    st.scene = new THREE.Scene();
    st.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 400);

    loadingPill();
    LVS.World.build(st.scene, st);
    if (LVS.WorldAssets) LVS.WorldAssets.load(st.scene, st); // scanned sky/ground/props, async
    LVS.Vehicles.build(st.scene, st);
    LVS.Pedestrians.build(st.scene, st);
    installRig({ rig: LVS.Character.createDefaultHero(), joints: null, extraBones: [], coreImpact: {}, coreEdits: {}, restPose: {}, flipped: false });

    // the character pool upgrade (LVS.Pedestrians) calls upgradeHero()
    // once realistic civilians are loaded; the bundled scanned hero
    // takes priority over both once it finishes rigging
    loadDefaultHero();
    if (LVS.Editor) LVS.Editor.init(st); // in-game model editor + saved edits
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
    var pill = LVS.State.$("engine-status");
    if (pill) { pill.className = "status-pill ready"; pill.textContent = "✅ Engine Ready"; }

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
          updatePlayer(dt);
          LVS.Vehicles.update(dt, st);
          LVS.Pedestrians.update(dt, st);
          if (LVS.Minds) LVS.Minds.update(dt);
          LVS.World.update(dt, st);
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

  return { boot: boot, enterGame: enterGame, loadCharFile: loadCharFile, loadCharFromUrl: loadCharFromUrl, openMoCap: openMoCap, upgradeHero: upgradeHero };
})();

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", function () { window._bootThree(); });
} else {
  window._bootThree();
}
  
