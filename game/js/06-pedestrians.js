/* MODULE 6: LIFE-LIKE PEDESTRIANS — articulated Indian city crowd.
   Women in bright sarees with pallu and hair bun, men in shirts and kurtas,
   varied Indian skin tones, textured faces, knee/elbow articulation, market
   vendors at the stalls. Everyone collides with the world and the player. */
LVS.Pedestrians = (function () {
  var geoCache = null;

  /* Face painted onto the head sphere. SphereGeometry(u=0.25) faces +z,
     which is the walker's forward, so features are centred at 25% width. */
  function faceTexture(skinHex, female) {
    var c = document.createElement("canvas");
    c.width = 128; c.height = 64;
    var ctx = c.getContext("2d");
    var col = "#" + ("000000" + skinHex.toString(16)).slice(-6);
    ctx.fillStyle = col; ctx.fillRect(0, 0, 128, 64);
    var cx = 32; // u = 0.25
    // subtle cheek shading
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    ctx.beginPath(); ctx.ellipse(cx - 11, 36, 4, 6, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 11, 36, 4, 6, 0, 0, 7); ctx.fill();
    // brows
    ctx.strokeStyle = "#241510"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 11, 24); ctx.lineTo(cx - 4, 23); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 4, 23); ctx.lineTo(cx + 11, 24); ctx.stroke();
    // eyes
    ctx.fillStyle = "#f4ede2";
    ctx.beginPath(); ctx.ellipse(cx - 7, 29, 3.4, 2.2, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 7, 29, 3.4, 2.2, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#1d1410";
    ctx.beginPath(); ctx.arc(cx - 7, 29, 1.6, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 7, 29, 1.6, 0, 7); ctx.fill();
    // nose hint + lips
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath(); ctx.moveTo(cx, 30); ctx.lineTo(cx - 1, 38); ctx.stroke();
    ctx.fillStyle = "#6e3028";
    ctx.beginPath(); ctx.ellipse(cx, 45, 4.5, 1.8, 0, 0, 7); ctx.fill();
    if (female) { // bindi
      ctx.fillStyle = "#b01020";
      ctx.beginPath(); ctx.arc(cx, 20, 1.8, 0, 7); ctx.fill();
    }
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function mat(color, rough) {
    return new THREE.MeshStandardMaterial({ color: color, roughness: rough || 0.8 });
  }

  function geos() {
    if (geoCache) return geoCache;
    geoCache = {
      head: new THREE.SphereGeometry(0.115, 14, 12),
      hairM: new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      bun: new THREE.SphereGeometry(0.06, 8, 6),
      neck: new THREE.CylinderGeometry(0.045, 0.05, 0.09, 8),
      torsoM: new THREE.CylinderGeometry(0.155, 0.17, 0.52, 10),
      torsoF: new THREE.CylinderGeometry(0.135, 0.15, 0.46, 10),
      hipsM: new THREE.CylinderGeometry(0.165, 0.15, 0.18, 10),
      skirt: new THREE.CylinderGeometry(0.16, 0.31, 0.84, 12),
      skirtTrim: new THREE.CylinderGeometry(0.305, 0.315, 0.06, 12),
      pallu: new THREE.PlaneGeometry(0.26, 0.62),
      thigh: new THREE.CylinderGeometry(0.062, 0.052, 0.42, 7),
      calf: new THREE.CylinderGeometry(0.05, 0.038, 0.42, 7),
      upArm: new THREE.CylinderGeometry(0.042, 0.037, 0.3, 6),
      loArm: new THREE.CylinderGeometry(0.035, 0.028, 0.28, 6),
      foot: new THREE.BoxGeometry(0.09, 0.05, 0.2)
    };
    return geoCache;
  }

  /* Build one articulated human. opts: {female, skin, top, bottom, hair} */
  function makeHuman(opts) {
    var G = geos();
    var g = new THREE.Group();
    var skinMat = mat(opts.skin, 0.65);
    var faceMat = new THREE.MeshStandardMaterial({ map: faceTexture(opts.skin, opts.female), roughness: 0.65 });
    var topMat = mat(opts.top, 0.8);
    var botMat = mat(opts.bottom, 0.85);
    var hairMat = mat(opts.hair, 0.95);

    // torso + hips
    var torso = new THREE.Mesh(opts.female ? G.torsoF : G.torsoM, topMat);
    torso.position.y = opts.female ? 1.17 : 1.16;
    torso.castShadow = true; g.add(torso);
    if (opts.female) {
      var skirt = new THREE.Mesh(G.skirt, botMat);
      skirt.position.y = 0.48; skirt.castShadow = true; g.add(skirt);
      var trim = new THREE.Mesh(G.skirtTrim, mat(0xc8a028, 0.5));
      trim.position.y = 0.09; g.add(trim);
      var pallu = new THREE.Mesh(G.pallu, botMat);
      pallu.position.set(0.05, 1.18, 0.16);
      pallu.rotation.z = 0.55; pallu.rotation.y = 0.12;
      g.add(pallu);
    } else {
      var hips = new THREE.Mesh(G.hipsM, botMat);
      hips.position.y = 0.88; g.add(hips);
      if (opts.kurta) { torso.scale.set(1, 1.35, 1); torso.position.y = 1.08; }
    }

    // head
    var neck = new THREE.Mesh(G.neck, skinMat);
    neck.position.y = 1.46; g.add(neck);
    var head = new THREE.Mesh(G.head, faceMat);
    head.position.y = 1.58; head.castShadow = true; g.add(head);
    var hair = new THREE.Mesh(G.hairM, hairMat);
    hair.position.y = 1.595; hair.rotation.x = -0.12; g.add(hair);
    if (opts.female) {
      var bun = new THREE.Mesh(G.bun, hairMat);
      bun.position.set(0, 1.58, -0.11); g.add(bun);
    }

    // legs: hip pivot -> thigh, knee pivot -> calf + foot
    function makeLeg(sx) {
      var hip = new THREE.Group(); hip.position.set(sx, 0.88, 0); g.add(hip);
      var thigh = new THREE.Mesh(G.thigh, opts.female ? skinMat : botMat);
      thigh.position.y = -0.21; thigh.castShadow = true; hip.add(thigh);
      var knee = new THREE.Group(); knee.position.y = -0.43; hip.add(knee);
      var calf = new THREE.Mesh(G.calf, opts.female ? skinMat : botMat);
      calf.position.y = -0.2; calf.castShadow = true; knee.add(calf);
      var foot = new THREE.Mesh(G.foot, mat(0x30261c, 0.9));
      foot.position.set(0, -0.42, 0.05); knee.add(foot);
      return { hip: hip, knee: knee };
    }
    // arms: shoulder pivot -> upper arm, elbow pivot -> forearm
    function makeArm(sx) {
      var sh = new THREE.Group(); sh.position.set(sx, 1.4, 0); g.add(sh);
      var up = new THREE.Mesh(G.upArm, opts.shortSleeve ? skinMat : topMat);
      up.position.y = -0.15; sh.add(up);
      var el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
      var lo = new THREE.Mesh(G.loArm, skinMat);
      lo.position.y = -0.14; el.add(lo);
      return { sh: sh, el: el };
    }
    var legL = makeLeg(0.09), legR = makeLeg(-0.09);
    var armL = makeArm(0.21), armR = makeArm(-0.21);
    return { group: g, legL: legL, legR: legR, armL: armL, armR: armR, female: !!opts.female };
  }

  /* ===== Realistic crowd: a pool of distinct rigged humans =====
     soldier (adult man) + Michelle (young woman) + HVGirl (woman) +
     CesiumMan (worker in overalls). Michelle & HVGirl share the Mixamo
     skeleton, so the soldier's Walk/Idle/Run clips drive them after a
     hips-position rescale. Kids/elderly come from whole-body + head-bone
     scaling; body width varies per person. */

  function findBone(root, re) {
    var b = null;
    root.traverse(function (o) { if (!b && o.isBone && re.test(o.name)) b = o; });
    return b;
  }

  function soldierEntry() {
    return { key: "soldier", gltf: LVS._humanGLTF, flip: true, names: { walk: "Walk", idle: "Idle", run: "Run" } };
  }

  /* ===== Microsoft RocketBox cast (MIT licence) — vendored under
     assets/people with downscaled textures. All avatars share one Bip01
     skeleton, so the library's own walk/run/idle clips bind directly. */
  var PEOPLE_BASE = "assets/people/";
  var ROSTER = [
    { key: "male1",   dir: "Male_Adult_01",   g: "m", h: 1.78 },
    { key: "male4",   dir: "Male_Adult_04",   g: "m", h: 1.73 },
    { key: "male7",   dir: "Male_Adult_07",   g: "m", h: 1.80 },
    { key: "female1", dir: "Female_Adult_01", g: "f", h: 1.64 },
    { key: "female4", dir: "Female_Adult_04", g: "f", h: 1.60 },
    { key: "female8", dir: "Female_Adult_08", g: "f", h: 1.68 },
    { key: "boy",     dir: "Male_Child_01",   g: "m", h: 1.24, kid: true },
    { key: "girl",    dir: "Female_Child_02", g: "f", h: 1.18, kid: true },
    { key: "copm",    dir: "Police_Male_01", g: "m", h: 1.82, police: true },
    { key: "cop2",    dir: "Police_Male_05", g: "m", h: 1.79, police: true }
  ];
  var ANIM_FILES = {
    // rotation-only clips converted from the RocketBox FBX animations to
    // three.js JSON (tiny once the server gzips them)
    m: { walk: "m_walk_neutral.json", run: "m_walk_fast_01.json", idle: "m_idle_breathe_01.json" },
    f: { walk: "f_walk_neutral.json", run: "f_walk_fast_01.json", idle: "f_idle_breathe_01.json" }
  };

  function loadFbxUrl(url) {
    return new Promise(function (resolve, reject) {
      new THREE.FBXLoader().load(url, resolve, undefined, reject);
    });
  }

  /* Keep only rotation tracks that target real skeleton bones; root
     translation and helper nodes (Footsteps) are dropped so the clip
     plays in place and can never distort body proportions. */
  function prepClip(clip, boneSet, name) {
    var tracks = [];
    clip.tracks.forEach(function (tr) {
      if (!/\.quaternion$/.test(tr.name)) return;
      var bn = tr.name.split(".")[0];
      if (!boneSet[bn] || /footsteps/i.test(bn)) return;
      tracks.push(tr);
    });
    return new THREE.AnimationClip(name, clip.duration, tracks);
  }

  /* Assign the vendored textures (body.jpg / head.jpg / opacity.png)
     by material name and soften the Phong response. */
  function prepRocketboxAvatar(group, def) {
    var texLoader = new THREE.TextureLoader();
    function tex(file, cb) {
      texLoader.load(PEOPLE_BASE + def.dir + "/" + file, function (t) {
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; cb(t);
      }, undefined, function () {});
    }
    var strip = [];
    group.traverse(function (o) {
      // The FBX files embed a studio AmbientLight; one per clone bleached
      // the whole scene flat. Strip lights and cameras from the avatars.
      if (o.isLight || o.isCamera) { strip.push(o); return; }
      // Children ship with a "Bip02" skeleton; unify to "Bip01" so the
      // shared clips bind (r128 binds unmatched tracks to the ROOT, which
      // spins the whole model and flattens it to the ground otherwise).
      if (o.isBone && /^Bip\d+/.test(o.name)) o.name = o.name.replace(/^Bip\d+/, "Bip01");
      if (!(o.isMesh || o.isSkinnedMesh) || !o.material) return;
      // FBX gives Phong materials, which ignore the sky's image-based light;
      // once the sky loads the fill light drops to 0.25 and the crowd went
      // dark. Standard materials are lit by the sky like the hero.
      var arr = Array.isArray(o.material);
      var mats = (arr ? o.material : [o.material]).map(function (pm) {
        var sm = new THREE.MeshStandardMaterial({ name: pm.name, color: 0xffffff, roughness: 0.78, metalness: 0,
          envMapIntensity: 0.9 });
        pm.dispose();
        return sm;
      });
      o.material = arr ? mats : mats[0];
      mats.forEach(function (m) {
        if (/head/i.test(m.name)) m.roughness = 0.62; // a little sheen on skin
        if (/pistol|shotgun|machinegun|rifle|weapon/i.test(m.name)) {
          m.visible = false; // police carry no drawn weapons in the city
        } else if (/opacity/i.test(m.name)) {
          m.transparent = true; m.alphaTest = 0.45; m.side = THREE.DoubleSide; m.depthWrite = false;
          tex("opacity.png", function (t) { m.map = t; m.needsUpdate = true; });
        } else if (/helmet/i.test(m.name)) {
          tex("helmet.jpg", function (t) { m.map = t; m.needsUpdate = true; });
        } else if (/equipment/i.test(m.name)) {
          tex("equipment.jpg", function (t) { m.map = t; m.needsUpdate = true; });
        } else if (/head/i.test(m.name)) {
          tex("head.jpg", function (t) { m.map = t; m.needsUpdate = true; });
        } else {
          tex("body.jpg", function (t) { m.map = t; m.needsUpdate = true; });
        }
        m.needsUpdate = true;
      });
    });
    strip.forEach(function (o) { if (o.parent) o.parent.remove(o); });
  }

  /* 👥 Cheaper crowd people.
     packGroups: a crowd model comes in 8-14 pieces (one draw call each) over 2-4 materials; its
     triangles are put in material order so there's one piece per material.
     makeLod: a simpler version (about a quarter of the triangles, same skeleton and skin
     weights), worn from 22 m away; made in the background once the simplifier is there. */
  function packGroups(g) {
    if (g.index || g.groups.length < 2) return;
    var total = g.attributes.position.count, sum = 0;
    g.groups.forEach(function (gr) { sum += gr.count; });
    if (sum !== total) return;
    var order = g.groups.slice().sort(function (a, b) { return a.materialIndex - b.materialIndex || a.start - b.start; });
    Object.keys(g.attributes).forEach(function (k) {
      var a = g.attributes[k], n = a.itemSize, src = a.array, dst = new src.constructor(src.length), w = 0;
      order.forEach(function (gr) { dst.set(src.subarray(gr.start * n, (gr.start + gr.count) * n), w); w += gr.count * n; });
      g.setAttribute(k, new THREE.BufferAttribute(dst, n, a.normalized));
    });
    g.clearGroups();
    var at = 0;
    order.forEach(function (gr) {
      var last = g.groups[g.groups.length - 1];
      if (last && last.materialIndex === gr.materialIndex) last.count += gr.count; else g.addGroup(at, gr.count, gr.materialIndex);
      at += gr.count;
    });
  }
  var LOD_OF = new WeakMap(), LOD_SET = new WeakSet(), LOD_WIP = new WeakSet();
  function makeLod(g) {
    if (!window.LVSSimplifier || !THREE.BufferGeometryUtils || LOD_OF.has(g) || LOD_WIP.has(g)) return;
    var pa = g.attributes.position;
    if (!pa || pa.isInterleavedBufferAttribute || !(pa.array instanceof Float32Array)) return;
    LOD_WIP.add(g);
    window.LVSSimplifier().then(function (S) {
      var m;
      if (g.index) {                     // indexed (a 3D character): share every vertex attribute, only the triangles differ
        m = new THREE.BufferGeometry();
        Object.keys(g.attributes).forEach(function (k) { m.setAttribute(k, g.attributes[k]); });
        m.morphAttributes = g.morphAttributes; m.morphTargetsRelative = g.morphTargetsRelative;
        g.groups.forEach(function (gr) { m.addGroup(gr.start, gr.count, gr.materialIndex); });
      } else m = THREE.BufferGeometryUtils.mergeVertices(g);      // a crowd model: weld it first
      var src = g.index || m.index, idx = src.array, pos = m.attributes.position.array;
      var parts = m.groups.length ? m.groups : [{ start: 0, count: idx.length, materialIndex: 0 }], out = [], groups = [], at = 0;
      parts.forEach(function (gr) {
        var part = new Uint32Array(idx.subarray(gr.start, gr.start + Math.min(gr.count, idx.length - gr.start)));
        var tri = part.length > 900 ? S.simplify(part, pos, 3, Math.max(3, Math.floor(part.length * 0.25 / 3) * 3), 0.01, ["LockBorder"])[0] : part;
        if (tri.length < 3) tri = part;
        out.push(tri); groups.push({ start: at, count: tri.length, materialIndex: gr.materialIndex }); at += tri.length;
      });
      var all = new Uint32Array(at), w = 0; out.forEach(function (t) { all.set(t, w); w += t.length; });
      m.setIndex(new THREE.BufferAttribute(all, 1));
      m.clearGroups(); if (g.groups.length) groups.forEach(function (gr) { m.addGroup(gr.start, gr.count, gr.materialIndex); });
      if (!g.boundingSphere) g.computeBoundingSphere();
      m.boundingSphere = g.boundingSphere; m.boundingBox = g.boundingBox;
      LOD_OF.set(g, m); LOD_SET.add(m);
    }).catch(function (e) { if (window.console) console.warn("Crowd LOD:", e && e.message); }).then(function () { LOD_WIP.delete(g); });
  }
  /* wear the near or the far version of each skinned piece. Something else may swap a piece's
     geometry meanwhile (an outfit change, a soft-body edit): that one is left alone. */
  function lodSwap(p, far) {
    if (p.lodFar === far && !far) return;
    p.mesh.traverse(function (o) {
      if (!o.isSkinnedMesh) return;
      var ud = o.userData;
      if (far) {
        if (LOD_SET.has(o.geometry)) return;
        var cnt = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
        if (cnt < 9000) return;                                  // small already
        var lg = LOD_OF.get(o.geometry);
        if (!lg) { makeLod(o.geometry); return; }
        ud.fullG = o.geometry; ud.lodG = lg; o.geometry = lg;
      } else if (ud.lodG) {
        if (o.geometry === ud.lodG) o.geometry = ud.fullG;
        ud.lodG = ud.fullG = null;
      }
    });
    p.lodFar = far;
  }

  /* Load the vendored cast plus its shared animation clips. */
  function loadPool() {
    if (LVS._poolPromise) return LVS._poolPromise;
    LVS._poolPromise = Promise.all([LVS.ensureFBXLoader(), LVS.ensureSkeletonUtils()]).then(function () {
      return Promise.all(ROSTER.map(function (def) {
        return loadFbxUrl(PEOPLE_BASE + def.dir + "/" + def.dir + ".fbx").then(function (g) {
          prepRocketboxAvatar(g, def);
          g.traverse(function (o) { if (o.isSkinnedMesh) { packGroups(o.geometry); makeLod(o.geometry); } });
          def.gltf = { scene: g, animations: [] };
          return def;
        }).catch(function () { return null; });
      }));
    }).then(function (arr) {
      var pool = arr.filter(function (e) { return !!e; });
      if (!pool.length) {
        return LVS.ensureHumanModel().then(function () { return [soldierEntry()]; });
      }
      var boneSet = {};
      pool[0].gltf.scene.traverse(function (o) { if (o.isBone) boneSet[o.name] = 1; });
      var names = ["walk", "run", "idle"], genders = ["m", "f"];
      return Promise.all(genders.map(function (g) {
        return Promise.all(names.map(function (n) {
          return fetch(PEOPLE_BASE + "anims/" + ANIM_FILES[g][n]).then(function (r) {
            if (!r.ok) throw new Error(r.status);
            return r.json();
          }).then(function (j) {
            return prepClip(THREE.AnimationClip.parse(j), boneSet, g + "_" + n);
          }).catch(function () { return null; });
        }));
      })).then(function (res) {
        var clips = { m: {}, f: {} };
        genders.forEach(function (g, gi) {
          names.forEach(function (n, ni) { clips[g][n] = res[gi][ni]; });
        });
        pool.forEach(function (e) { e.clips = clips[e.g] || clips.m; });
        return pool;
      });
    });
    return LVS._poolPromise;
  }

  function clipFor(entry, which) {
    if (entry.clips) return entry.clips[which] || null;
    if (!entry.gltf.animations) return null;
    var byName = {}, i;
    for (i = 0; i < entry.gltf.animations.length; i++) byName[entry.gltf.animations[i].name] = entry.gltf.animations[i];
    return (entry.names && byName[entry.names[which]]) || (entry.extra && entry.extra[which]) || null;
  }

  /* Clone one pool character: normalised height, +Z forward, optional
     clothing tint, head scale (kids) and its own AnimationMixer. */
  function cloneFromEntry(entry, tint, scaleMul, headScale) {
    var model = THREE.SkeletonUtils.clone(entry.gltf.scene);
    var wrapper = new THREE.Group();
    // Game forward is +Z. RocketBox avatars already face +Z; the Soldier
    // fallback faces -Z and needs the 180° flip.
    model.rotation.y = entry.flip ? Math.PI : 0;
    wrapper.add(model);
    model.updateMatrixWorld(true);
    var box = new THREE.Box3().setFromObject(model);
    var hgt = box.max.y - box.min.y, minY = box.min.y;
    if (!(hgt > 0.4 && hgt < 50)) {
      // bind-pose box is degenerate (bone-carried scale): measure the skeleton
      var tmp = new THREE.Vector3(), mn = Infinity, mx = -Infinity;
      model.traverse(function (o) { if (o.isBone) { o.getWorldPosition(tmp); mn = Math.min(mn, tmp.y); mx = Math.max(mx, tmp.y); } });
      hgt = (mx - mn) * 1.12 || 1.7; minY = mn;
    }
    var s = ((entry.h || 1.72) / hgt) * (scaleMul || 1);
    model.scale.multiplyScalar(s);
    model.position.y = -minY * s;
    if (headScale) { var hb = findBone(model, /Head$/i); if (hb) hb.scale.setScalar(headScale); }
    model.traverse(function (o) {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true;
        if (tint && tint !== 0xffffff && o.material && o.material.color) {
          o.material = o.material.clone();
          o.material.color = new THREE.Color(tint);
        }
      }
    });
    var mixer = new THREE.AnimationMixer(model);
    var actions = {};
    ["walk", "idle", "run"].forEach(function (w) {
      var c = clipFor(entry, w);
      if (c) actions[w] = mixer.clipAction(c);
    });
    return { root: wrapper, mixer: mixer, actions: actions, current: null };
  }

  /* After the pose is applied, shift the model so its lowest bone (toe)
     sits on the ground — fixes floating/sunken characters of any build. */
  function groundFeet(h) {
    h.mixer.update(0.016);
    h.root.updateMatrixWorld(true);
    var v = new THREE.Vector3(), min = Infinity;
    h.root.traverse(function (o) { if (o.isBone) { o.getWorldPosition(v); if (v.y < min) min = v.y; } });
    if (isFinite(min) && h.root.children[0]) {
      h.root.children[0].position.y -= (min - h.root.position.y) - 0.015;
    }
  }

  /* Fallback figure (offline): the soldier. */
  function cloneHuman(tint, scaleMul) {
    return cloneFromEntry(soldierEntry(), tint, scaleMul, 0);
  }

  /* Player figure: an adult civilian from the pool once it loads. */
  function cloneHero() {
    var pool = LVS._pool || [];
    var pick = null;
    ["male4", "male1", "male7"].some(function (k) {
      pool.some(function (e) { if (e.key === k) pick = e; return !!pick; });
      return !!pick;
    });
    if (!pick) pool.some(function (e) { if (!e.kid && !e.police) pick = e; return !!pick; });
    return cloneFromEntry(pick || soldierEntry(), 0, 1.0, 0);
  }

  /* Swap every procedural ped for a distinct realistic human:
     different person, sex, age (kids, elderly), height and build. */
  function upgradeCrowd(scene, st) {
    loadPool().then(function (pool) {
      LVS._pool = pool;
      var adults = pool.filter(function (e) { return !e.kid && !e.police; });
      var kids = pool.filter(function (e) { return e.kid; });
      var police = pool.filter(function (e) { return e.police; });
      if (!adults.length) adults = pool;
      st.peds.forEach(function (p, i) {
        if (p.cast) return; // Zia, Ria & co. keep their own bodies
        var cop = p.kind === "walk" && police.length && (i === 6 || i === 13);
        var kid = p.kind === "walk" && !cop && kids.length && i % 5 === 2;
        var old = p.kind === "walk" && !cop && !kid && i % 7 === 3;
        var entry = cop ? police[i === 6 ? 0 : 1 % police.length]
          : kid ? kids[i % kids.length] : adults[i % adults.length];
        var scale = kid || cop ? 1.0 : (old ? 0.95 : 0.97 + (i % 4) * 0.025);
        if (cop) p.spd = 0.9; // patrol pace
        p.role = cop ? "police" : kid ? "kid" : old ? "elder" : (p.kind === "vendor" ? "vendor" : "adult");
        p.entryG = entry.g;
        var h = cloneFromEntry(entry, 0, scale, 0);
        h.root.scale.x = h.root.scale.z = 0.97 + ((i * 7) % 5) * 0.015; // body build
        if (kid) p.spd = 1.0 + (i % 3) * 0.2;
        if (old) p.spd = 0.75;
        h.root.position.copy(p.mesh.position);
        h.root.rotation.y = p.mesh.rotation.y;
        scene.remove(p.mesh);
        scene.add(h.root);
        p.mesh = h.root; p.rig = null; p.human = h;
        var act = p.kind === "walk" ? (h.actions.walk || h.actions.idle) : (h.actions.idle || h.actions.walk);
        if (act) {
          if (p.kind === "walk") act.timeScale = p.spd / (kid ? 1.0 : 1.4);
          act.play();
          act.time = Math.random() * act.getClip().duration;
          h.current = act === h.actions.walk ? "walk" : "idle";
        }
        groundFeet(h);
      });
      // upgrade the player's figure to a civilian too
      if (LVS.Main && typeof LVS.Main.upgradeHero === "function") LVS.Main.upgradeHero();
    }).catch(function (err) {
      // offline: procedural crowd remains — but say why in the console
      if (window.console) console.warn("Crowd upgrade failed:", err && err.message ? err.message : err);
    });
  }

  var SKINS = [0x6e4428, 0x7c4e2c, 0x95603a, 0xa86f42, 0xc08a5c];
  var SAREES = [
    { top: 0xb01228, bottom: 0xc01830 },  // red (image 5)
    { top: 0xc01830, bottom: 0xa00f24 },
    { top: 0x1e3fa0, bottom: 0x16307e },
    { top: 0xb01e6e, bottom: 0x8f1657 },
    { top: 0x1f7a3c, bottom: 0x176030 },
    { top: 0xd4581a, bottom: 0xb84512 }
  ];
  var SHIRTS = [0xf0ede4, 0x9fc4e0, 0x5d7f9e, 0xd8cfa8, 0x7a8e6a, 0xe8e2d2];
  var PANTS = [0x2a2d34, 0x4a4f58, 0x6a6049, 0x3a3630];
  var HAIRS = [0x120d0a, 0x1a120c, 0x241812];

  function build(scene, st) {
    st.peds = [];
    var i, h, female, opts;

    // 14 walkers on the two footpaths
    for (i = 0; i < 14; i++) {
      female = i % 3 !== 0;
      opts = {
        female: female,
        skin: SKINS[i % SKINS.length],
        hair: HAIRS[i % HAIRS.length],
        shortSleeve: !female && i % 2 === 0,
        kurta: !female && i % 4 === 2
      };
      if (female) {
        var s = SAREES[i % SAREES.length];
        opts.top = s.top; opts.bottom = s.bottom;
      } else {
        opts.top = SHIRTS[i % SHIRTS.length];
        opts.bottom = PANTS[i % PANTS.length];
      }
      h = makeHuman(opts);
      var west = i % 2 === 0;
      var x = west ? -12.4 + (i % 3) * 0.7 : 11.6 + (i % 3) * 0.6;
      var dir = i % 4 < 2 ? 1 : -1;
      h.group.position.set(x, 0, -150 + i * 22);
      h.group.rotation.y = dir > 0 ? 0 : Math.PI;
      scene.add(h.group);
      st.peds.push({
        mesh: h.group, rig: h, kind: "walk",
        x: x, z: h.group.position.z, dir: dir,
        spd: (female ? 1.25 : 1.5) + (i % 3) * 0.25,
        phase: i * 1.7, r: 0.28
      });
    }

    // vendors standing at the market stalls (stalls sit at x≈-13.4, every 60 z)
    for (i = 0; i < 4; i++) {
      female = i % 2 === 0;
      var sv = SAREES[(i + 1) % SAREES.length];
      h = makeHuman({
        female: female,
        skin: SKINS[(i + 2) % SKINS.length],
        hair: HAIRS[(i + 1) % HAIRS.length],
        top: female ? sv.top : SHIRTS[(i + 3) % SHIRTS.length],
        bottom: female ? sv.bottom : PANTS[(i + 1) % PANTS.length],
        shortSleeve: !female
      });
      var vz = -90 + i * 60;
      // behind the stall counter (stall collider spans x −14.6…−12.2)
      h.group.position.set(-14.95, 0.17, vz);
      h.group.rotation.y = Math.PI / 2; // face the road
      scene.add(h.group);
      st.peds.push({
        mesh: h.group, rig: h, kind: "vendor",
        x: -14.95, z: vz, dir: 0, spd: 0, phase: i * 2.3, r: 0.28
      });
    }

    // replace the whole crowd with realistic skinned humans once loaded
    upgradeCrowd(scene, st);
  }

  /* Blend between idle / walk / run, keeping the stride matched to speed. */
  function setAnim(h, name, speed) {
    var a = h.actions[name] || h.actions.walk || h.actions.idle;
    if (!a) return;
    if (h.current !== name) {
      var prev = h.current ? h.actions[h.current] : null;
      a.reset(); a.play();
      if (prev && prev !== a) a.crossFadeFrom(prev, 0.3, false);
      h.current = name;
    }
    if (name === "walk") a.timeScale = Math.max(0.5, Math.min(1.6, speed / 1.4));
    else if (name === "run") a.timeScale = Math.max(0.7, Math.min(1.4, speed / 3.0));
    else a.timeScale = 1;
  }

  function update(dt, st) {
    var PH = LVS.Physics;
    var inCar = !!st.player.inVehicle;
    var px = inCar ? st.player.inVehicle.mesh.position.x : st.player.x;
    var pz = inCar ? st.player.inVehicle.mesh.position.z : st.player.z;
    var pr = inCar ? 1.6 : 0.35;
    var i, j, p, t, s;

    for (i = 0; i < st.peds.length; i++) {
      p = st.peds[i];
      if (p.off) continue; // a cast member the player is controlling

      if (p.kind === "walk") {
        // a mind (LVS.Minds) decides where to go; otherwise pace the footpath
        // the cast's 3D characters (js/06c-cast.js) have no mind: they just roam
        var roam = !!(p.cast && p.cust && LVS.Cast && LVS.Cast.wander(p, dt));
        var minded = !roam && !!(LVS.Minds && LVS.Minds.think(p, i, dt));
        if (roam) {
          p.x += p.vx * dt; p.z += p.vz * dt;
          p.x = Math.max(-150, Math.min(54, p.x));
          p.z = Math.max(-190, Math.min(190, p.z));
        } else if (minded) {
          p.x += p.vx * dt; p.z += p.vz * dt;
          p.x = Math.max(-15.4, Math.min(50, p.x));
          p.z = Math.max(-165, Math.min(165, p.z));
        } else {
          p.z += p.dir * p.spd * dt;
          if (p.z > 162) { p.z = 162; p.dir = -1; }
          if (p.z < -162) { p.z = -162; p.dir = 1; }
        }

        // collide with the world (stalls, trees, bus stop, walls…)
        var rs = PH.resolveCircle(p.x, p.z, p.r);
        p.x = rs.x; p.z = rs.z;
        // give way to the player / player's car
        var sp = st.instructor ? null : PH.separate(p.x, p.z, p.r, px, pz, pr);   // 🎓 unseen: nothing to bump into
        if (sp) { p.x = sp.x; p.z = sp.z; }
        // and to the traffic
        for (j = 0; j < st.cars.length; j++) {
          var cp = st.cars[j].mesh.position;
          var sv = PH.separate(p.x, p.z, p.r, cp.x, cp.z, st.cars[j].radius || 1.5);
          if (sv) { p.x = sv.x; p.z = sv.z; }
        }
        // don't walk through each other
        for (j = 0; j < st.peds.length; j++) {
          if (j === i) continue;
          var q = st.peds[j];
          if (q.off) continue;
          var so = PH.separate(p.x, p.z, p.r, q.x, q.z, q.r);
          if (so) { p.x = so.x; p.z = so.z; }
        }
        // drift back to the footpath after being pushed (mindless pacing only)
        if (!minded && !roam) {
          var home = p.x < 0 ? -12.2 : 12.0;
          p.x += (home - p.x) * dt * 0.25;
        }

        var gy = PH.groundY(p.x, p.z);
        p.mesh.position.x = p.x;
        p.mesh.position.y = gy;
        p.mesh.position.z = p.z;
        if (minded || roam) {
          // turn smoothly toward where the mind (or the stroll) is looking
          var dy = (roam ? p.wface : p.mind.face) - p.mesh.rotation.y;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          p.mesh.rotation.y += dy * Math.min(1, dt * 8);
          if (p.human) setAnim(p.human, p.mind.anim, Math.hypot(p.vx, p.vz));
        } else {
          p.mesh.rotation.y = p.dir > 0 ? 0 : Math.PI;
        }

        if (p.cust && LVS.Cast) {
          var cspd = minded || roam ? Math.hypot(p.vx, p.vz) : p.spd;
          LVS.Cast.animate(p, dt, cspd > 0.2, cspd);
        }
        if (p.rig && (!minded || p.vx * p.vx + p.vz * p.vz > 0.04)) {
          // fallback procedural walk cycle with knee/elbow articulation
          t = st.elapsed * p.spd * 3.8 + p.phase;
          s = Math.sin(t);
          var amp = p.rig.female ? 0.38 : 0.52;
          p.rig.legL.hip.rotation.x = -s * amp;
          p.rig.legR.hip.rotation.x = s * amp;
          p.rig.legL.knee.rotation.x = Math.max(0.1, s * amp * 1.4);
          p.rig.legR.knee.rotation.x = Math.max(0.1, -s * amp * 1.4);
          var armAmp = p.rig.female ? 0.2 : 0.4;
          p.rig.armL.sh.rotation.x = s * armAmp;
          p.rig.armR.sh.rotation.x = -s * armAmp;
          p.rig.armL.el.rotation.x = -0.35;
          p.rig.armR.el.rotation.x = -0.35;
          p.mesh.position.y = gy + Math.abs(Math.cos(t)) * 0.03;
        }
      } else {
        // vendor: stand, sway toward customers
        t = st.elapsed * 1.1 + p.phase;
        p.mesh.rotation.y = Math.PI / 2 + Math.sin(t * 0.4) * 0.25;
        if (p.rig) {
          p.rig.armL.sh.rotation.x = -0.5 + Math.sin(t) * 0.15;
          p.rig.armL.el.rotation.x = -0.6;
          p.rig.armR.sh.rotation.x = -0.25;
          p.rig.armR.el.rotation.x = -0.5 + Math.cos(t * 0.8) * 0.1;
          p.mesh.position.y = 0.17 + Math.sin(t * 0.7) * 0.008;
        }
      }
      // 👥 cheap far people: past the drawing distance (⚙ Graphics) they aren't drawn and their
      // animation waits; past 30 m they cast no shadow. The 3D characters are seen from further.
      var fx = st.focus ? st.focus.x : px, fz = st.focus ? st.focus.z : pz, dd = Math.hypot(p.x - fx, p.z - fz);
      var show = dd < farPeople * (p.cast ? 1.6 : 1);
      if (!show && p.mesh.visible) { p.mesh.visible = false; p.farHid = true; }
      else if (show && p.farHid) { p.mesh.visible = true; p.farHid = false; }
      if (show && (p.human || p.cast) && (p.lodT = (p.lodT || 0) - dt) <= 0) { p.lodT = 0.5; lodSwap(p, dd > 22); }
      var shd = dd < 30;
      if (shd !== p.shd) { p.shd = shd; p.mesh.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) o.castShadow = shd; }); }
      if (p.human) {
        p.animDt = (p.animDt || 0) + dt;
        if (show || p.animDt > 1) { p.human.mixer.update(p.animDt); p.animDt = 0; }
      }
    }
  }
  var farPeople = 80;
  function setFar() { farPeople = 80 * (LVS.Quality ? Math.max(0.55, LVS.Quality.draw()) : 1); }
  setTimeout(function () { setFar(); if (LVS.Quality && LVS.Quality.onChange) LVS.Quality.onChange(setFar); }, 0);

  /* One realistic adult from the crowd's pool (for the islands' townsfolk,
     js/03h-settlements.js): resolves with { root, mixer, actions } or null. */
  function clonePerson(i, female, tint) {
    return loadPool().then(function (pool) {
      LVS._pool = pool;
      var adults = pool.filter(function (e) { return !e.kid && !e.police && (female === undefined || (e.g === "f") === !!female); });
      if (!adults.length) adults = pool;
      var e = adults[Math.abs(i) % adults.length];
      return e ? cloneFromEntry(e, tint || 0, 0.96 + (Math.abs(i * 37) % 9) / 100, 0) : null;
    }).catch(function () { return null; });
  }
  return { build: build, update: update, fullDetail: function (p) { if (p && p.mesh) lodSwap(p, false); }, cloneHuman: cloneHuman, cloneHero: cloneHero, groundFeet: groundFeet, clonePerson: clonePerson };
})();
