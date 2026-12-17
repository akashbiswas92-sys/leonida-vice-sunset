LVS.Character = (function () {
  function disposeObject(obj) {
    if (!obj) return;
    var geos = new Set(), mats = new Set(), texs = new Set();
    obj.traverse(function (o) {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) {
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) {
          if (!m) return;
          mats.add(m);
          ["map","normalMap","roughnessMap","metalnessMap","emissiveMap","bumpMap"].forEach(function (k) {
            if (m[k]) texs.add(m[k]);
          });
        });
      }
    });
    texs.forEach(function (t) { try { t.dispose(); } catch (e) {} });
    mats.forEach(function (m) { try { m.dispose(); } catch (e) {} });
    geos.forEach(function (g) { try { g.dispose(); } catch (e) {} });
  }

  function downscaleTexture(tex, maxDim, isColorMap) {
    if (!tex || !tex.image) return;
    var img = tex.image;
    var w = img.width || img.naturalWidth || 0;
    var h = img.height || img.naturalHeight || 0;
    if (w && h && (w > maxDim || h > maxDim)) {
      var sc = maxDim / Math.max(w, h);
      var nw = Math.max(16, Math.round(w * sc)), nh = Math.max(16, Math.round(h * sc));
      var c = document.createElement("canvas");
      c.width = nw; c.height = nh;
      c.getContext("2d").drawImage(img, 0, 0, nw, nh);
      tex.image = c;
    }
    if (isColorMap) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
  }

  function createDefaultHero() {
    // Realism pass: rounded anatomy (cylinders + sphere joints), hair, hands,
    // sneakers, skin/fabric roughness tuned for the sunset env-map, shadows on.
    var root = new THREE.Group();
    var skin = new THREE.MeshStandardMaterial({ color: 0xd99a71, roughness: 0.55, metalness: 0.02 });
    var shirt = new THREE.MeshStandardMaterial({ color: 0x18b6d8, roughness: 0.6, metalness: 0.05 });
    var pants = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.75, metalness: 0.02 });
    var hair = new THREE.MeshStandardMaterial({ color: 0x1b1426, roughness: 0.85, metalness: 0.0 });
    var shoe = new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.5, metalness: 0.05 });

    function part(geo, mat, y) {
      var m = new THREE.Mesh(geo, mat);
      m.position.y = y;
      m.castShadow = true;
      return m;
    }

    var hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
    // pelvis
    hips.add(part(new THREE.CylinderGeometry(0.15, 0.13, 0.16, 10), pants, 0.02));
    // torso with chest taper + shoulders
    var torso = part(new THREE.CylinderGeometry(0.17, 0.14, 0.46, 10), shirt, 0.32);
    hips.add(torso);
    var shoulders = part(new THREE.SphereGeometry(0.16, 10, 8), shirt, 0.55);
    shoulders.scale.set(1.35, 0.6, 0.85);
    hips.add(shoulders);

    // head: neck + skull + jaw + hair cap
    var head = new THREE.Group(); head.position.y = 0.62; hips.add(head);
    head.add(part(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 8), skin, 0.02));
    var skull = part(new THREE.SphereGeometry(0.115, 12, 10), skin, 0.15);
    skull.scale.set(0.92, 1.05, 0.98);
    head.add(skull);
    var hairCap = part(new THREE.SphereGeometry(0.118, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), hair, 0.165);
    head.add(hairCap);

    function limb(x, y, matU, matL, lenU, lenL, rad, endMat, endLen) {
      var u = new THREE.Group(); u.position.set(x, y, 0);
      u.add(part(new THREE.SphereGeometry(rad * 1.1, 8, 6), matU, 0));
      u.add(part(new THREE.CylinderGeometry(rad, rad * 0.85, lenU, 8), matU, -lenU / 2));
      var l = new THREE.Group(); l.position.y = -lenU; u.add(l);
      l.add(part(new THREE.SphereGeometry(rad * 0.9, 8, 6), matL, 0));
      l.add(part(new THREE.CylinderGeometry(rad * 0.82, rad * 0.68, lenL, 8), matL, -lenL / 2));
      if (endMat) {
        var end = part(new THREE.SphereGeometry(rad * 0.95, 8, 6), endMat, -lenL - endLen * 0.3);
        end.scale.set(1, endLen, 1.6);
        l.add(end);
      }
      return { u: u, l: l };
    }
    var armL = limb(0.29, 0.50, shirt, skin, 0.30, 0.28, 0.058, skin, 0.7); hips.add(armL.u);
    var armR = limb(-0.29, 0.50, shirt, skin, 0.30, 0.28, 0.058, skin, 0.7); hips.add(armR.u);
    var legL = limb(0.11, 0, pants, pants, 0.45, 0.45, 0.075, shoe, 0.55); hips.add(legL.u);
    var legR = limb(-0.11, 0, pants, pants, 0.45, 0.45, 0.075, shoe, 0.55); hips.add(legR.u);

    return {
      root: root, isProcedural: true,
      parts: { hips: hips, torso: torso, head: head, uArmL: armL.u, fArmL: armL.l, uArmR: armR.u, fArmR: armR.l, thighL: legL.u, shinL: legL.l, thighR: legR.u, shinR: legR.l }
    };
  }

  function parseOBJ(text) {
    var pos = [], uvs = [], nrm = [], outP = [], outU = [], outN = [];
    var lines = text.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim(); if (!l || l[0] === "#") continue;
      var p = l.split(/\s+/);
      if (p[0] === "v") pos.push([+p[1], +p[2], +p[3]]);
      else if (p[0] === "vt") uvs.push([+p[1], +p[2]]);
      else if (p[0] === "vn") nrm.push([+p[1], +p[2], +p[3]]);
      else if (p[0] === "f" && p.length >= 4) {
        var fv = [];
        for (var k = 1; k < p.length; k++) {
          var idx = p[k].split("/");
          fv.push([parseInt(idx[0], 10) - 1, idx[1] ? parseInt(idx[1], 10) - 1 : -1, idx[2] ? parseInt(idx[2], 10) - 1 : -1]);
        }
        for (var t = 1; t < fv.length - 1; t++) {
          [fv[0], fv[t], fv[t + 1]].forEach(function (v) {
            var vp = pos[v[0]] || [0, 0, 0]; outP.push(vp[0], vp[1], vp[2]);
            var vu = v[1] >= 0 && uvs[v[1]] ? uvs[v[1]] : [0, 0]; outU.push(vu[0], vu[1]);
            var vn = v[2] >= 0 && nrm[v[2]] ? nrm[v[2]] : [0, 1, 0]; outN.push(vn[0], vn[1], vn[2]);
          });
        }
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(outP, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(outU, 2));
    if (nrm.length) geo.setAttribute("normal", new THREE.Float32BufferAttribute(outN, 3));
    else geo.computeVertexNormals();
    var mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe6c8b8, roughness: 0.65, metalness: 0.05 }));
    var grp = new THREE.Group(); grp.add(mesh); return grp;
  }

  function sanitizeMaterial(m) {
    var c = (m && typeof m.clone === "function")
      ? m.clone()
      : new THREE.MeshStandardMaterial({ color: 0xd4cce2, roughness: 0.72, metalness: 0.05 });
    if (c.map) {
      downscaleTexture(c.map, 1024, true);
      if (c.color && (c.color.r + c.color.g + c.color.b) < 0.15) c.color.setHex(0xffffff);
    }
    if (c.emissiveMap) downscaleTexture(c.emissiveMap, 1024, true);
    ["normalMap", "roughnessMap", "bumpMap"].forEach(function (k) {
      if (c[k]) downscaleTexture(c[k], 512, false);
    });
    if ("metalness" in c) c.metalness = Math.min(c.metalness || 0, 0.15);
    if ("metalnessMap" in c) c.metalnessMap = null;
    if ("roughness" in c) c.roughness = Math.max(c.roughness !== undefined ? c.roughness : 0.70, 0.55);
    c.side = THREE.DoubleSide;
    c.skinning = false;
    c.vertexColors = false;
    c.needsUpdate = true;
    return c;
  }

  /* Vertices split at a UV seam get separate normals from
     computeVertexNormals, which shows as a hard line across the skin.
     Average the normals of vertices sharing a position. */
  function weldNormals(g) {
    var pos = g.attributes.position, nrm = g.attributes.normal;
    if (!pos || !nrm) return;
    var acc = {}, keys = new Array(pos.count), i, k, a;
    for (i = 0; i < pos.count; i++) {
      k = Math.round(pos.getX(i) * 1e4) + "," + Math.round(pos.getY(i) * 1e4) + "," + Math.round(pos.getZ(i) * 1e4);
      keys[i] = k;
      a = acc[k] || (acc[k] = [0, 0, 0]);
      a[0] += nrm.getX(i); a[1] += nrm.getY(i); a[2] += nrm.getZ(i);
    }
    for (i = 0; i < pos.count; i++) {
      a = acc[keys[i]];
      var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
      nrm.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
    }
    nrm.needsUpdate = true;
  }

  /* Packed ("interleaved") vertex buffers hold position, normal and uv
     side by side, and quantised ones store them as scaled integers. The rigger, weight painter and Rig Studio's pose view
     read attr.array as plain x,y,z triples, so a packed model came out
     scrambled. Unpack every attribute into its own plain array. */
  function deinterleave(g) {
    Object.keys(g.attributes).forEach(function (nm) {
      var a = g.attributes[nm];
      // quantised (normalised integer) positions/normals/uvs need the same
      var quant = a.normalized && /^(position|normal|uv)$/.test(nm);
      if (!a.isInterleavedBufferAttribute && !quant) return;
      var n = a.count, k = a.itemSize, out = new Float32Array(n * k);
      var get = ["getX", "getY", "getZ", "getW"];
      for (var i = 0; i < n; i++) for (var c = 0; c < k; c++) out[i * k + c] = a[get[c]](i);
      g.setAttribute(nm, new THREE.BufferAttribute(out, k, false));
    });
    return g;
  }

  /* Shape keys (a face's expressions, breathing ...). Kept on the meshes
     that have them, named from the file, positions only (normals follow
     the base), as plain arrays, turned and scaled with the mesh. A model
     with very many keys over many vertices keeps none (a phone could not
     hold them). */
  var MORPH_BUDGET = 3e6;
  function keepMorphs(g, child) {
    var mp = g.morphAttributes && g.morphAttributes.position;
    g.morphAttributes = {};
    if (!mp || !mp.length || mp[0].count * mp.length > MORPH_BUDGET) return;
    var dict = child.morphTargetDictionary || {}, nameOf = [];
    Object.keys(dict).forEach(function (k) { nameOf[dict[k]] = k; });
    var get = ["getX", "getY", "getZ"];
    g.morphAttributes.position = mp.map(function (a, ti) {
      var n = a.count, out = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) for (var c = 0; c < 3; c++) out[i * 3 + c] = a[get[c]](i);
      var b = new THREE.BufferAttribute(out, 3);
      b.name = a.name || nameOf[ti] || ("key" + ti);
      return b;
    });
    g.morphTargetsRelative = child.geometry.morphTargetsRelative !== false;
    var m3 = new THREE.Matrix3().setFromMatrix4(child.matrixWorld);
    morphXform(g, m3, 1);
  }
  /* turn (3x3, or null) and scale the shape keys' offsets as the mesh was */
  function morphXform(g, m3, sc) {
    var mp = g.morphAttributes && g.morphAttributes.position;
    if (!mp) return;
    var v3 = new THREE.Vector3();
    mp.forEach(function (a) {
      var arr = a.array;
      for (var i = 0; i < arr.length; i += 3) {
        v3.set(arr[i], arr[i + 1], arr[i + 2]);
        if (m3) v3.applyMatrix3(m3);
        arr[i] = v3.x * sc; arr[i + 1] = v3.y * sc; arr[i + 2] = v3.z * sc;
      }
      a.needsUpdate = true;
    });
  }

  /* A body and its parts in other files (hair ...), all skinned to the same
     bones by name: the parts move onto the body's skeleton, so the rig
     builder takes their weights with the body's. */
  function loadParts(bodyUrl, partUrls, tags) {
    return LVS.ensureGLTFLoader().then(function () {
      var get = function (u) {
        return new Promise(function (res, rej) { new THREE.GLTFLoader().load(u, res, undefined, rej); });
      };
      return Promise.all([get(bodyUrl)].concat((partUrls || []).map(get)));
    }).then(function (all) {
      var body = all[0], scene = body.scene || body.scenes[0], sk = null, host = null;
      scene.traverse(function (o) { if (!sk && o.isSkinnedMesh && o.skeleton && o.skeleton.bones.length > 10) { sk = o.skeleton; host = o; } });
      if (sk) {
        var byName = {}; sk.bones.forEach(function (b, i) { byName[b.name] = i; });
        all.slice(1).forEach(function (part, pi) {
          var ps = part.scene || part.scenes[0], meshes = [], tag = tags && tags[pi];
          ps.traverse(function (o) { if (o.isSkinnedMesh && o.geometry.attributes.skinIndex) meshes.push(o); });
          meshes.forEach(function (m) {
            var map = m.skeleton.bones.map(function (b) { var i = byName[b.name]; return i === undefined ? 0 : i; });
            var si = m.geometry.attributes.skinIndex, n = si.count, out = new Uint16Array(n * 4);
            for (var v = 0; v < n; v++) { out[v * 4] = map[si.getX(v)]; out[v * 4 + 1] = map[si.getY(v)]; out[v * 4 + 2] = map[si.getZ(v)]; out[v * 4 + 3] = map[si.getW(v)]; }
            m.geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(out, 4));
            // a hair style: its materials say which (the Hair Studio picks one to wear)
            if (tag) [].concat(m.material).forEach(function (q) { if (q) q.userData.hairStyle = tag; });
            var bm = m.bindMatrix.clone();
            host.parent.add(m);
            m.position.copy(host.position); m.quaternion.copy(host.quaternion); m.scale.copy(host.scale);
            m.bind(sk, bm);
          });
        });
      }
      return normalizeModel(scene, body.animations);
    });
  }

  function normalizeModel(loadedScene, clips) {
    window.showToast("Processing geometry…", 2000);
    loadedScene.updateMatrixWorld(true);
    var baked = [];
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
    var v = new THREE.Vector3();

    loadedScene.traverse(function (child) {
      if (!child.isMesh || !child.geometry || !child.geometry.attributes.position) return;
      // Always clone before baking the world matrix: the previous code mutated the
      // first user of a shared geometry in place, double-transforming later users.
      var g = deinterleave(child.geometry.clone());
      g.applyMatrix4(child.matrixWorld);
      keepMorphs(g, child);
      ["skinIndex", "skinWeight", "tangent", "uv2", "uv1"].forEach(function (attr) {
        if (g.attributes[attr]) g.deleteAttribute(attr);
      });
      var pos = g.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
        if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
      }
      var cleanMat = Array.isArray(child.material)
        ? child.material.map(sanitizeMaterial)
        : sanitizeMaterial(child.material);
      baked.push({ geo: g, mat: cleanMat });
    });

    if (!baked.length) throw new Error("No 3D meshes found in model.");
    var rawH = Math.max(1e-4, maxY - minY);
    var scale = 1.75 / rawH;
    var tMinY = minY + 0.45 * rawH, tMaxY = minY + 0.80 * rawH;
    var sx = 0, sz = 0, scnt = 0;
    baked.forEach(function (item) {
      var pos = item.geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var py = pos.getY(i);
        if (py >= tMinY && py <= tMaxY) { sx += pos.getX(i); sz += pos.getZ(i); scnt++; }
      }
    });
    var cx = scnt > 0 ? sx / scnt : (minX + maxX) * 0.5;
    var cz = scnt > 0 ? sz / scnt : (minZ + maxZ) * 0.5;
    // Second pass on the torso core only. Arms and hands hanging in this
    // height band (A-pose, hands in front of the thighs) are dense with
    // finger geometry and dragged the centre forwards, so every bone landed
    // in front of the body and the rigger bound the limbs to the spine.
    var core = 0.09 * rawH, sx2 = 0, sz2 = 0, n2 = 0;
    baked.forEach(function (item) {
      var pos = item.geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var py = pos.getY(i);
        if (py >= tMinY && py <= tMaxY && Math.abs(pos.getX(i) - cx) < core) { sx2 += pos.getX(i); sz2 += pos.getZ(i); n2++; }
      }
    });
    if (n2 > 50) { cx = sx2 / n2; cz = sz2 / n2; }

    var rawGroup = new THREE.Group();
    baked.forEach(function (item) {
      var g = item.geo, pos = g.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        pos.setXYZ(
          i,
          (pos.getX(i) - cx) * scale,
          (pos.getY(i) - minY) * scale,
          (pos.getZ(i) - cz) * scale
        );
      }
      pos.needsUpdate = true;
      morphXform(g, null, scale);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      g.computeVertexNormals();
      weldNormals(g);
      rawGroup.add(new THREE.Mesh(g, item.mat));
    });
    rawGroup.userData.height = 1.75;
    // a model with its own skeleton (Mixamo, Meshy ...): keep its bones,
    // skin weights and clips to build and drive the rig
    if (LVS.NativeAnim) {
      try { rawGroup.userData.nativeAnim = LVS.NativeAnim.capture(loadedScene, clips, { cx: cx, minY: minY, cz: cz, scale: scale }); }
      catch (e) { if (window.console) console.warn("Native clips skipped:", e.message); }
    }
    return rawGroup;
  }

  function withTimeout(promise, ms, label) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var tid = setTimeout(function () {
        if (done) return; done = true;
        reject(new Error((label || "Model load") + " timed out after " + Math.round(ms / 1000) + "s."));
      }, ms);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(tid); resolve(v); } },
        function (e) { if (!done) { done = true; clearTimeout(tid); reject(e); } });
    });
  }

  function readBufferFallback(file) {
    if (typeof file.arrayBuffer === "function") {
      return file.arrayBuffer().catch(function () {
        return new Promise(function (res, rej) {
          var fr = new FileReader();
          fr.onload = function () { res(fr.result); };
          fr.onerror = function () { rej(fr.error || new Error("FileReader failed")); };
          fr.readAsArrayBuffer(file);
        });
      });
    }
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = function () { rej(fr.error || new Error("FileReader failed")); };
      fr.readAsArrayBuffer(file);
    });
  }

  function loadFile(payload) {
    var file = payload.file, blobUrl = payload.blobUrl;
    var name = (file.name || "").toLowerCase();
    if (name.endsWith(".obj")) {
      window.showToast("Reading model…", 3000);
      return withTimeout(
        fetch(blobUrl).then(function (r) { if (!r.ok) throw new Error("OBJ read failed"); return r.text(); })
          .catch(function () { return file.text(); })
          .then(function (txt) { return normalizeModel(parseOBJ(txt)); }),
        20000, "OBJ load"
      );
    }
    if (name.endsWith(".fbx")) {
      window.showToast("Reading FBX model…", 4000);
      return withTimeout(
        LVS.ensureFBXLoader().then(function () { return readBufferFallback(file); }).then(function (buf) {
          var obj = new THREE.FBXLoader().parse(buf, "");
          return normalizeModel(obj, obj.animations);
        }),
        120000, "FBX load"
      );
    }
    window.showToast("Loading GLB loader…", 3000);
    return withTimeout(
      LVS.ensureGLTFLoader().then(function () {
        window.showToast("Reading model…", 4000);
        return new Promise(function (resolve, reject) {
          var loader = new THREE.GLTFLoader();
          loader.load(blobUrl, function (gltf) {
            try { resolve(normalizeModel(gltf.scene || gltf.scenes[0], gltf.animations)); }
            catch (e) { reject(e); }
          }, undefined, function (err1) {
            // Automatic fallback: ArrayBuffer -> loader.parse
            readBufferFallback(file).then(function (buf) {
              if (!buf || !buf.byteLength) { reject(err1 || new Error("Empty file")); return; }
              loader.parse(buf, "", function (gltf2) {
                buf = null;
                try { resolve(normalizeModel(gltf2.scene || gltf2.scenes[0], gltf2.animations)); }
                catch (e2) { reject(e2); }
              }, function (err2) { buf = null; reject(err2 || err1); });
            }).catch(function (err2) { reject(err2 || err1); });
          });
        });
      }),
      120000, "GLB load"
    );
  }

  function loadFromUrl(url) {
    var cleanUrl = String(url || "").trim();
    if (!/^https?:\/\//i.test(cleanUrl)) return Promise.reject(new Error("URL must start with http:// or https://"));
    var ext = cleanUrl.split("?")[0].toLowerCase().split(".").pop();
    if (ext === "obj") {
      window.showToast("Reading model…", 3000);
      return withTimeout(
        fetch(cleanUrl).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
          .then(function (txt) { return normalizeModel(parseOBJ(txt)); }),
        90000, "URL OBJ load"
      );
    }
    if (ext === "fbx") {
      window.showToast("Reading FBX model…", 4000);
      return withTimeout(
        LVS.ensureFBXLoader().then(function () {
          return new Promise(function (resolve, reject) {
            new THREE.FBXLoader().load(cleanUrl, function (obj) {
              try { resolve(normalizeModel(obj, obj.animations)); } catch (e) { reject(e); }
            }, undefined, reject);
          });
        }),
        120000, "URL FBX load"
      );
    }
    window.showToast("Loading GLB loader…", 3000);
    return withTimeout(
      LVS.ensureGLTFLoader().then(function () {
        window.showToast("Reading model…", 4000);
        return new Promise(function (resolve, reject) {
          new THREE.GLTFLoader().load(cleanUrl, function (gltf) {
            try { resolve(normalizeModel(gltf.scene || gltf.scenes[0], gltf.animations)); }
            catch (e) { reject(e); }
          }, undefined, reject);
        });
      }),
      90000, "URL GLB load"
    );
  }

  return { createDefaultHero: createDefaultHero, loadFile: loadFile, loadFromUrl: loadFromUrl, loadParts: loadParts, morphXform: morphXform, disposeObject: disposeObject, normalizeModel: normalizeModel };
})();
  
