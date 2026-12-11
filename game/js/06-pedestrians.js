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
    t.encoding = THREE.sRGBEncoding;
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

  /* Retarget the donor's mixamo clips onto another mixamo rig. Non-root
     bone rotations transfer as-is (same hierarchy), but the Hips root bone
     lives in the armature node's space, and armature orientations differ
     between exports — so hips tracks are mapped through the relative
     armature rotation R and rescaled to the target's units. */
  function mixamoRetarget(entry, donorGltf) {
    if (entry.extra) return;
    entry.extra = {};
    var dHips = findBone(donorGltf.scene, /Hips$/i);
    var tHips = findBone(entry.gltf.scene, /Hips$/i);
    if (!dHips || !tHips) return;
    donorGltf.scene.updateMatrixWorld(true);
    entry.gltf.scene.updateMatrixWorld(true);
    var dP = new THREE.Quaternion(), tP = new THREE.Quaternion();
    dHips.parent.getWorldQuaternion(dP);
    tHips.parent.getWorldQuaternion(tP);
    var R = tP.clone().invert().multiply(dP); // donor armature space -> target armature space
    var ratio = tHips.position.length() / Math.max(1e-6, dHips.position.length());
    var restD = dHips.position, restT = tHips.position;
    var tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
    donorGltf.animations.forEach(function (clip) {
      var n = clip.name.toLowerCase();
      if (n !== "walk" && n !== "idle" && n !== "run") return;
      var tracks = [];
      clip.tracks.forEach(function (tr) {
        var times = Array.prototype.slice.call(tr.times), k;
        if (/Hips\.position$/.test(tr.name)) {
          var pv = [];
          for (k = 0; k < tr.values.length; k += 3) {
            tmpV.set(tr.values[k] - restD.x, tr.values[k + 1] - restD.y, tr.values[k + 2] - restD.z)
              .applyQuaternion(R).multiplyScalar(ratio).add(restT);
            pv.push(tmpV.x, tmpV.y, tmpV.z);
          }
          tracks.push(new THREE.VectorKeyframeTrack(tr.name, times, pv));
        } else if (/Hips\.quaternion$/.test(tr.name)) {
          var qv = [];
          for (k = 0; k < tr.values.length; k += 4) {
            tmpQ.set(tr.values[k], tr.values[k + 1], tr.values[k + 2], tr.values[k + 3]).premultiply(R);
            qv.push(tmpQ.x, tmpQ.y, tmpQ.z, tmpQ.w);
          }
          tracks.push(new THREE.QuaternionKeyframeTrack(tr.name, times, qv));
        } else if (/\.(position|scale)$/.test(tr.name)) {
          // drop: foreign bone offsets would force the donor's limb
          // proportions onto this body (stretched legs, floating feet)
        } else tracks.push(tr);
      });
      entry.extra[n] = new THREE.AnimationClip("rt_" + clip.name, clip.duration, tracks);
    });
  }

  function soldierEntry() {
    return { key: "soldier", gltf: LVS._humanGLTF, names: { walk: "Walk", idle: "Idle", run: "Run" } };
  }

  var CHAR_BASE = "https://cdn.jsdelivr.net/gh/nginetechnologies/pack-zoo-mixamo.nplugin@HEAD/Assets/Characters/";
  var TEX_BASE = "https://media.githubusercontent.com/media/nginetechnologies/pack-zoo-mixamo.nplugin/HEAD/Assets/Characters/";

  /* Prepare a loaded Mixamo-library FBX: restore mixamorig bone names so the
     donor clips bind, assign LFS-hosted diffuse textures by material name,
     hide textureless eyelash planes, and soften the Phong response. */
  function prepFbxCharacter(group, def) {
    group.traverse(function (o) {
      if (o.isBone && o.name !== "Root" && o.name.indexOf("mixamorig") !== 0) {
        o.name = "mixamorig" + o.name;
      }
    });
    var texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin("anonymous");
    group.traverse(function (o) {
      if (!(o.isMesh || o.isSkinnedMesh) || !o.material) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m) {
        if (/eyelash|lash/i.test(m.name)) { m.transparent = true; m.opacity = 0; m.needsUpdate = true; return; }
        var file = def.tex[0][1];
        for (var ti = 0; ti < def.tex.length; ti++) {
          if (def.tex[ti][0].test(m.name)) { file = def.tex[ti][1]; break; }
        }
        var t = texLoader.load(TEX_BASE + def.dir + "/textures/" + file);
        t.encoding = THREE.sRGBEncoding;
        m.map = t;
        if (m.shininess !== undefined) { m.shininess = 10; if (m.specular) m.specular.setHex(0x1a1a1a); }
        m.needsUpdate = true;
      });
    });
  }

  /* Load the whole character pool; tolerate individual failures.
     Realistic civilians from the Mixamo library (FBX + LFS textures),
     plus Michelle (GLB) and CesiumMan. */
  function loadPool() {
    if (LVS._poolPromise) return LVS._poolPromise;
    var gltfDefs = [
      { key: "michelle", mixamo: true, names: {}, urls: [
        "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/Michelle.glb",
        "https://threejs.org/examples/models/gltf/Michelle.glb"] },
      { key: "cesium", names: { walk: "animation_0" }, urls: [
        "https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Models@master/2.0/CesiumMan/glTF-Binary/CesiumMan.glb"] }
    ];
    var fbxDefs = [
      // note: the library's "Steve" is a WWII soldier — deliberately excluded
      { key: "kachujin", dir: "Kachujin", tex: [[/fringe/i, "T_Kachujin_D.png"], [/./, "T_Kachujin_Body_D.png"]] },
      { key: "kaya", dir: "Kaya", kid: true, tex: [[/./, "T_Kaya_D.jpg"]] },
      { key: "abe", dir: "Abe", tex: [[/./, "T_Abe_D.png"]] },
      { key: "shannon", dir: "Shannon", tex: [[/_1/, "T_Shannon_1_D.png"], [/_2/, "T_Shannon_2_D.png"]] }
    ];
    function loadGltf(def) {
      return new Promise(function (resolve) {
        var li = 0;
        (function tryNext() {
          if (li >= def.urls.length) { resolve(null); return; }
          new THREE.GLTFLoader().load(def.urls[li++], function (g) {
            def.gltf = g; resolve(def);
          }, undefined, tryNext);
        })();
      });
    }
    function loadFbx(def) {
      return new Promise(function (resolve) {
        new THREE.FBXLoader().load(CHAR_BASE + def.dir + "/SK_" + def.dir + ".fbx", function (g) {
          try {
            prepFbxCharacter(g, def);
            def.mixamo = true; def.names = {};
            def.gltf = { scene: g, animations: g.animations || [] };
            resolve(def);
          } catch (e) { resolve(null); }
        }, undefined, function () { resolve(null); });
      });
    }
    LVS._poolPromise = LVS.ensureHumanModel().then(function (donor) {
      var fbxReady = LVS.ensureFBXLoader().then(function () {
        return Promise.all(fbxDefs.map(loadFbx));
      }).catch(function () { return []; });
      return Promise.all([Promise.all(gltfDefs.map(loadGltf)), fbxReady]).then(function (res) {
        var pool = [];
        res[0].concat(res[1]).forEach(function (e) {
          if (!e) return;
          if (e.mixamo) mixamoRetarget(e, donor);
          pool.push(e);
        });
        if (!pool.length) pool.push(soldierEntry());
        return pool;
      });
    });
    return LVS._poolPromise;
  }

  function clipFor(entry, which) {
    var byName = {}, i;
    for (i = 0; i < entry.gltf.animations.length; i++) byName[entry.gltf.animations[i].name] = entry.gltf.animations[i];
    return byName[entry.names[which]] || (entry.extra && entry.extra[which]) || null;
  }

  /* Clone one pool character: normalised height, +Z forward, optional
     clothing tint, head scale (kids) and its own AnimationMixer. */
  function cloneFromEntry(entry, tint, scaleMul, headScale) {
    var model = THREE.SkeletonUtils.clone(entry.gltf.scene);
    var wrapper = new THREE.Group();
    model.rotation.y = Math.PI; // these models face -Z; game forward is +Z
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
    var s = (1.72 / hgt) * (scaleMul || 1);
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

  /* Player figure: a casual civilian from the pool once it loads. */
  function cloneHero() {
    var pool = LVS._pool || [];
    var pick = null;
    ["abe", "michelle"].some(function (k) {
      pool.some(function (e) { if (e.key === k) pick = e; return !!pick; });
      return !!pick;
    });
    return cloneFromEntry(pick || soldierEntry(), 0, 1.0, 0);
  }

  /* Swap every procedural ped for a distinct realistic human:
     different person, sex, age (kids, elderly), height and build. */
  function upgradeCrowd(scene, st) {
    loadPool().then(function (pool) {
      LVS._pool = pool;
      var idlers = pool.filter(function (e) { return !!(e.names.idle || (e.extra && e.extra.idle)); });
      if (!idlers.length) idlers = pool;
      var kidSafe = pool.filter(function (e) { return e.kid; });
      st.peds.forEach(function (p, i) {
        var kid = p.kind === "walk" && kidSafe.length && i % 5 === 2;
        var old = p.kind === "walk" && !kid && i % 7 === 3;
        var entry = kid ? kidSafe[i % kidSafe.length]
          : p.kind === "walk" ? pool[i % pool.length] : idlers[i % idlers.length];
        var scale = kid ? 0.58 + (i % 3) * 0.04 : (old ? 0.92 : 0.95 + (i % 4) * 0.04);
        var h = cloneFromEntry(entry, 0, scale, kid ? 1.18 : 0);
        h.root.scale.x = h.root.scale.z = 0.95 + ((i * 7) % 5) * 0.03; // body build
        if (kid) p.spd = 1.1 + (i % 3) * 0.2;
        if (old) p.spd = 0.8;
        h.root.position.copy(p.mesh.position);
        h.root.rotation.y = p.mesh.rotation.y;
        scene.remove(p.mesh);
        scene.add(h.root);
        p.mesh = h.root; p.rig = null; p.human = h;
        var act = p.kind === "walk" ? (h.actions.walk || h.actions.idle) : (h.actions.idle || h.actions.walk);
        if (act) {
          if (p.kind === "walk") act.timeScale = p.spd / (1.45 * (kid ? 0.75 : 1));
          act.play();
          act.time = Math.random() * act.getClip().duration;
        }
        groundFeet(h);
      });
      // upgrade the player's figure to a civilian too
      if (LVS.Main && typeof LVS.Main.upgradeHero === "function") LVS.Main.upgradeHero();
    }).catch(function () { /* offline: procedural crowd remains */ });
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
      h.group.position.set(-12.55, 0, vz);
      h.group.rotation.y = Math.PI / 2; // face the road
      scene.add(h.group);
      st.peds.push({
        mesh: h.group, rig: h, kind: "vendor",
        x: -12.55, z: vz, dir: 0, spd: 0, phase: i * 2.3, r: 0.28
      });
    }

    // replace the whole crowd with realistic skinned humans once loaded
    upgradeCrowd(scene, st);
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

      if (p.kind === "walk") {
        p.z += p.dir * p.spd * dt;
        if (p.z > 162) { p.z = 162; p.dir = -1; }
        if (p.z < -162) { p.z = -162; p.dir = 1; }

        // collide with the world (stalls, trees, bus stop, walls…)
        var rs = PH.resolveCircle(p.x, p.z, p.r);
        p.x = rs.x; p.z = rs.z;
        // give way to the player / player's car
        var sp = PH.separate(p.x, p.z, p.r, px, pz, pr);
        if (sp) { p.x = sp.x; p.z = sp.z; }
        // don't walk through each other
        for (j = 0; j < st.peds.length; j++) {
          if (j === i) continue;
          var q = st.peds[j];
          var so = PH.separate(p.x, p.z, p.r, q.x, q.z, q.r);
          if (so) { p.x = so.x; p.z = so.z; }
        }
        // drift back to the footpath after being pushed
        var home = p.x < 0 ? -12.2 : 12.0;
        p.x += (home - p.x) * dt * 0.25;

        p.mesh.position.x = p.x;
        p.mesh.position.z = p.z;
        p.mesh.rotation.y = p.dir > 0 ? 0 : Math.PI;

        if (p.rig) {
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
          p.mesh.position.y = Math.abs(Math.cos(t)) * 0.03;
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
          p.mesh.position.y = Math.sin(t * 0.7) * 0.008;
        }
      }
      if (p.human) p.human.mixer.update(dt);
    }
  }

  return { build: build, update: update, cloneHuman: cloneHuman, cloneHero: cloneHero, groundFeet: groundFeet };
})();
