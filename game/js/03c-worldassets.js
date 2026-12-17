/* MODULE 3c: SCANNED WORLD ASSETS — swaps the procedural placeholders
   that LVS.World builds for real, CC0 photogrammetry from Poly Haven
   (polyhaven.com), vendored and downsized in assets/world/:
     - HDRI sky as the backdrop + image-based lighting for every material
     - scanned asphalt, paver-block footpaths, sand, concrete, plaster
     - scanned shade trees (with the old blob tree as the far LOD)
     - scanned AC units, roller shutters, benches, utility boxes, manholes
     - a reflective sea with scrolling wave normals
   Everything loads after the world is playable; any failure just leaves
   the procedural version in place. */
LVS.WorldAssets = (function () {
  var BASE = "assets/world/";
  // the sky image has the sun clamped out (the directional light is the
  // sun); multiplying by this restores the sky's real brightness
  var ENV_SCALE = 8.0;
  // direction of the sun in the HDRI (azimuth u=0.595, 48 deg up)
  var SUN_OFFSET = [60.6, 82, 41.1];

  var texLoader = null, maxAniso = 4;

  function texP(file, rx, ry, srgb) {
    return new Promise(function (resolve, reject) {
      texLoader.load(BASE + file, function (t) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(rx || 1, ry || rx || 1);
        t.anisotropy = maxAniso;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        resolve(t);
      }, undefined, reject);
    });
  }

  /* Apply a scanned PBR set (colour, normal, roughness) to a material.
     The maps are swapped in together only once all three have arrived:
     assigning a texture before its image loads renders it black, which on
     a slow phone connection left the whole ground black for seconds. */
  function pbr(mat, name, rx, ry, normalStrength) {
    if (!mat) return Promise.resolve();
    return Promise.all([
      texP(name + "_diff.jpg", rx, ry, true),
      texP(name + "_nor.jpg", rx, ry, false),
      texP(name + "_rough.jpg", rx, ry, false)
    ]).then(function (t) {
      if (mat.map && mat.map.dispose) mat.map.dispose();
      mat.map = t[0];
      mat.normalMap = t[1];
      var ns = normalStrength || 1;
      mat.normalScale = new THREE.Vector2(ns, ns);
      mat.roughnessMap = t[2];
      mat.roughness = 1;
      mat.color = new THREE.Color(0xffffff);
      mat.needsUpdate = true;
    }).catch(function (e) { if (window.console) console.warn("Surface " + name + " failed:", e && e.type); });
  }

  function loadGLB(file) {
    return LVS.ensureGLTFLoader().then(function () {
      return new Promise(function (resolve, reject) {
        new THREE.GLTFLoader().load(BASE + file, function (g) { resolve(g.scene); }, undefined, reject);
      });
    });
  }

  /* Several Poly Haven files hold variants side by side (clean/rusted,
     plain/graffiti): take one by node name and centre it. */
  function variant(root, name) {
    var node = null;
    root.traverse(function (o) { if (!node && o.name === name) node = o; });
    node = node || root;
    if (node.parent) node.parent.remove(node);
    node.position.set(0, 0, 0);
    node.updateMatrixWorld(true);
    return node;
  }

  /* One InstancedMesh per sub-mesh: dozens of props for a handful of
     draw calls. placements: [{x,y,z,ry,s}] */
  function instance(scene, node, placements, tag) {
    var inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
    var m = new THREE.Matrix4(), local = new THREE.Matrix4(), q = new THREE.Quaternion();
    var up = new THREE.Vector3(0, 1, 0), out = [];
    node.traverse(function (o) {
      if (!o.isMesh) return;
      local.multiplyMatrices(inv, o.matrixWorld);
      var im = new THREE.InstancedMesh(o.geometry, o.material, placements.length);
      placements.forEach(function (p, i) {
        q.setFromAxisAngle(up, p.ry || 0);
        var s = p.s || 1;
        m.compose(new THREE.Vector3(p.x, p.y || 0, p.z), q, new THREE.Vector3(s, s, s));
        im.setMatrixAt(i, m.multiply(local));
      });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true; im.receiveShadow = true;
      im.frustumCulled = false; // a row spans the whole street
      im.userData.editId = "w:" + tag + ":" + out.length;
      scene.add(im);
      out.push(im);
    });
    return out;
  }

  /* Tileable wave normal map: integer-frequency sines so it wraps. */
  function waveNormalTexture() {
    var N = 256, c = document.createElement("canvas");
    c.width = c.height = N;
    var ctx = c.getContext("2d"), img = ctx.createImageData(N, N), d = img.data;
    var waves = [[3, 1, 0.0, 1.0], [-2, 4, 1.3, 0.7], [7, -3, 2.1, 0.35], [5, 9, 0.6, 0.25], [-11, 6, 4.0, 0.16], [13, 15, 2.7, 0.1]];
    function h(x, y) {
      var v = 0;
      for (var i = 0; i < waves.length; i++) {
        var w = waves[i];
        v += Math.sin((w[0] * x + w[1] * y) * Math.PI * 2 / N + w[2]) * w[3] / Math.hypot(w[0], w[1]);
      }
      return v;
    }
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      var dx = (h(x + 1, y) - h(x - 1, y)) * 9, dy = (h(x, y + 1) - h(x, y - 1)) * 9;
      var l = Math.sqrt(dx * dx + dy * dy + 1), k = (y * N + x) * 4;
      d[k] = (-dx / l * 0.5 + 0.5) * 255;
      d[k + 1] = (dy / l * 0.5 + 0.5) * 255;
      d[k + 2] = (1 / l * 0.5 + 0.5) * 255;
      d[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(22, 55);
    return t;
  }

  function skyAndLight(scene, st, refs) {
    // visible backdrop: the full-resolution tonemapped HDRI
    var bg = texLoader.load(BASE + "sky.jpg", function () {
      scene.background = bg;
      if (refs.sky) refs.sky.visible = false;
    });
    bg.mapping = THREE.EquirectangularReflectionMapping;
    bg.colorSpace = THREE.SRGBColorSpace;

    // image-based lighting: the sun-free sky, rescaled to real brightness
    texLoader.load(BASE + "sky_env.jpg", function (t) {
      try {
        t.colorSpace = THREE.SRGBColorSpace;
        var envScene = new THREE.Scene();
        var dome = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), new THREE.MeshBasicMaterial({
          map: t, side: THREE.BackSide, color: new THREE.Color(ENV_SCALE, ENV_SCALE, ENV_SCALE)
        }));
        // sphere UVs run mirrored to three's equirect lookup
        // (u_eq = 1 - u): flip X, then turn half a revolution
        dome.scale.x = -1;
        dome.rotation.y = Math.PI;
        envScene.add(dome);
        var pm = new THREE.PMREMGenerator(st.renderer);
        var rt = pm.fromScene(envScene, 0, 0.1, 200);
        if (scene.environment && scene.environment.dispose) scene.environment.dispose();
        scene.environment = rt.texture;
        pm.dispose(); dome.geometry.dispose(); dome.material.dispose(); t.dispose();
        // the env now supplies sky light; the hemisphere fill only adds a
        // little warm ground bounce
        if (refs.hemi) refs.hemi.intensity = 0.25 * Math.PI;
        st.renderer.toneMappingExposure = 0.92;
      } catch (e) { if (window.console) console.warn("Sky lighting failed:", e.message); }
    });

    if (scene.fog) scene.fog.color.set(0xa9b0bd); // HDRI horizon haze
    if (LVS.World.setSunOffset) LVS.World.setSunOffset(SUN_OFFSET[0], SUN_OFFSET[1], SUN_OFFSET[2]);
  }

  function surfaces(refs) {
    pbr(refs.road && refs.road.material, "asphalt", 3.6, 84, 0.8);
    pbr(refs.paverMat, "pavers", 4, 262, 1);
    pbr(refs.beach && refs.beach.material, "sand", 14.5, 105, 1);
    pbr(refs.baseGround && refs.baseGround.material, "concrete", 55, 115, 0.6);
    pbr(refs.wallMat, "concrete", 1, 1, 1);
    pbr(refs.tetMat, "concrete", 1, 1, 1.2);
    pbr(refs.divMat, "concrete", 1, 1, 0.8);

    // facades: redraw the shop/window layout over the scanned plaster
    var img = new Image();
    img.onload = function () {
      refs.facades.forEach(function (f) {
        var old = f.mat.map;
        f.mat.map = LVS.World.facadeTexture(f.tint, f.floors, img);
        f.mat.needsUpdate = true;
        if (old) old.dispose();
      });
    };
    img.src = BASE + "plaster_diff.jpg";

    // sea: glassy, reflects the sky, ripples scroll in LVS.World.update
    if (refs.ocean && !refs.ocean.userData.water) {      // (js/03f-water.js has its own)
      var old = refs.ocean.material;
      refs.ocean.material = new THREE.MeshStandardMaterial({
        vertexColors: true, color: 0xffffff, roughness: 0.07, metalness: 0.05,
        normalMap: waveNormalTexture(), normalScale: new THREE.Vector2(0.45, 0.45)
      });
      old.dispose();
    }
  }

  function trees(scene, refs) {
    return loadGLB("tree.glb").then(function (root) {
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        var mt = o.material;
        if (mt.transparent || mt.alphaMode === "BLEND" || /leaves/i.test(mt.name)) {
          // alpha-clip leaves: correct sorting and leaf-shaped shadows
          mt.transparent = false; mt.alphaTest = 0.45; mt.depthWrite = true;
          mt.side = THREE.DoubleSide;
        }
      });
      var lods = [];
      refs.cityTrees.forEach(function (tg, i) {
        var lod = new THREE.LOD();
        lods.push(lod);
        lod.position.copy(tg.position);
        lod.position.y -= 0.06; // bury the scan's ground patch in the paving
        lod.userData.editId = tg.userData.editId;
        scene.remove(tg);
        tg.position.set(0, 0, 0);
        var t = root.clone();
        t.scale.setScalar(1.85 + (i % 3) * 0.15);
        t.rotation.y = i * 2.39;
        lod.addLevel(t, 0);
        tg.visible = false;          // the old blob tree is kept only as the edit handle
        lod.userData.blob = tg;
        scene.add(lod);
      });
      // far off: the same tree, simplified (shared by all), so it never turns into a green blob
      farTree(root).then(function (lo) {
        if (!lo) return;
        lods.forEach(function (lod, i) {
          var near = lod.levels[0].object, f = lo.clone();
          f.scale.copy(near.scale); f.rotation.copy(near.rotation);
          lod.addLevel(f, 70);
        });
      }).catch(function () {});
    });
  }
  /* A copy of a model with every mesh simplified to about a fifth of its triangles
     (meshoptimizer, src/three-global.js); geometry shared by every clone. */
  function farTree(root) {
    if (!window.LVSSimplifier || !THREE.BufferGeometryUtils) return Promise.resolve(null);
    return window.LVSSimplifier().then(function (S) {
      var lo = root.clone();
      lo.traverse(function (o) {
        if (!o.isMesh) return;
        var src = o.geometry, n = src.attributes.position.count, g = new THREE.BufferGeometry();
        [["position", 3], ["normal", 3], ["uv", 2]].forEach(function (an) {
          var a = src.attributes[an[0]]; if (!a) return;
          var out = new Float32Array(n * an[1]);
          for (var i = 0; i < n; i++) {
            out[i * an[1]] = a.getX(i); out[i * an[1] + 1] = a.getY(i);
            if (an[1] === 3) out[i * an[1] + 2] = a.getZ(i);
          }
          g.setAttribute(an[0], new THREE.BufferAttribute(out, an[1]));
        });
        if (src.index) g.setIndex(Array.from(src.index.array));
        var m = THREE.BufferGeometryUtils.mergeVertices(g);
        if (!m.index) return;
        var idx = new Uint32Array(m.index.array);
        var tri = S.simplify(idx, m.attributes.position.array, 3, Math.max(3, Math.floor(idx.length * 0.2 / 3) * 3), 0.03, [])[0];
        if (tri.length >= 3) m.setIndex(new THREE.BufferAttribute(tri, 1));
        m.computeBoundingSphere();
        o.geometry = m; o.castShadow = false;
      });
      return lo;
    });
  }

  function props(scene, refs) {
    var PH = LVS.Physics;
    var jobs = [];

    // split AC units on every facade (clean and rusted variants)
    jobs.push(loadGLB("exterior_aircon_unit.glb").then(function (root) {
      var clean = variant(root.clone(), "exterior_aircon_unit");
      var rusty = variant(root, "exterior_aircon_unit_rusted");
      var a = [], b = [];
      refs.acUnits.forEach(function (ac, i) {
        // back against the wall (x = -18), facing the road (+x)
        (i % 3 === 1 ? b : a).push({ x: -17.82, y: ac.position.y - 0.1, z: ac.position.z, ry: Math.PI / 2, s: 1.1 });
        ac.visible = false;
      });
      instance(scene, clean, a, "ac");
      instance(scene, rusty, b, "acr");
    }));

    // roller shutters: shuttered stalls along every shopfront, and one
    // shop in three closed for the day
    jobs.push(loadGLB("rollershutter_door.glb").then(function (root) {
      var plain = variant(root.clone(), "rollershutter_door");
      var graff = variant(root, "rollershutter_door_graffiti");
      var p = [], g = [];
      refs.shopFronts.forEach(function (sf, i) {
        var zs = (i % 3 === 2) ? [-5.4, -4.3, -3.2, -2.1, -1.0, 0.1, 1.2, 2.3, 3.4, 4.5, 5.6] : [-5.4, 5.4];
        zs.forEach(function (dz, k) {
          (k % 5 === 3 ? g : p).push({ x: -17.74, y: 0, z: sf.z + dz, ry: Math.PI / 2 });
        });
      });
      instance(scene, plain, p, "shutter");
      instance(scene, graff, g, "shutterg");
    }));

    // promenade benches facing the sea, between the palms
    jobs.push(loadGLB("painted_wooden_bench.glb").then(function (root) {
      var pl = [];
      for (var z = -168; z <= 168; z += 32) {
        if (Math.abs(z + 22) < 7) continue; // bus stop
        pl.push({ x: 14.7, y: 0.17, z: z, ry: Math.PI / 2, s: 1.15 });
        PH.addBox(14.7, z, 0.7, 1.4, null, 0.95);    // a bench: jump over it
      }
      instance(scene, variant(root, "painted_wooden_bench"), pl, "bench");
    }));

    // electrical utility boxes at the kerb on the city side
    jobs.push(loadGLB("utility_box_01.glb").then(function (root) {
      var pl = [];
      for (var z = -160; z <= 176; z += 48) {
        pl.push({ x: -9.55, y: 0.17, z: z, ry: Math.PI / 2, s: 1.1 });
        PH.addCircle(-9.55, z, 0.4, null, 1.0);
      }
      instance(scene, root, pl, "ubox");
    }));

    // manhole covers in the carriageway
    jobs.push(loadGLB("water_manhole_cover.glb").then(function (root) {
      var pl = [];
      for (var z = -175; z <= 175; z += 35) {
        pl.push({ x: (z % 70 === 0) ? -4.1 : 4.1, y: 0.0, z: z, ry: z * 0.7 });
      }
      instance(scene, root, pl, "manhole");
    }));
    return Promise.all(jobs.map(function (j) {
      return j.catch(function (e) { if (window.console) console.warn("World prop failed:", e && e.message); });
    }));
  }

  function load(scene, st) {
    var refs = st.worldRefs;
    if (!refs || !st.renderer) return Promise.resolve();
    texLoader = new THREE.TextureLoader();
    maxAniso = Math.min(8, st.renderer.capabilities.getMaxAnisotropy ? st.renderer.capabilities.getMaxAnisotropy() : 4);
    skyAndLight(scene, st, refs);
    surfaces(refs);
    // Trees and props are decoration: on a phone connection the ground,
    // sky and hero come first, so these wait until the hero is in (or 8 s).
    var t0 = Date.now();
    var heroFirst = new Promise(function (resolve) {
      (function poll() {
        var p = st.player;
        if ((p && p.customSrc && p.rig) || Date.now() - t0 > 8000) resolve();
        else setTimeout(poll, 250);
      })();
    });
    var done = heroFirst.then(function () {
      return Promise.all([
        trees(scene, refs).catch(function (e) { if (window.console) console.warn("Trees failed:", e && e.message); }),
        props(scene, refs)
      ]);
    });
    st.worldAssetsReady = done.then(function () { st.worldAssetsLoaded = true; });
    return st.worldAssetsReady;
  }

  return { load: load };
})();
