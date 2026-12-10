LVS.RigStudio = (function () {
  var $ = LVS.State.$, on = LVS.State.on;
  var PIN_DEFS = [
    { k: "hips", lbl: "Hips", col: "#ffd166", bone: 0 }, { k: "neck", lbl: "Neck", col: "#5ce1ff", bone: 2 },
    { k: "shL", lbl: "L Sh", col: "#ff5ca8", bone: 4 }, { k: "elbL", lbl: "L Elb", col: "#ff9f43", bone: 5 }, { k: "wrsL", lbl: "L Wrs", col: "#2ed573", bone: 5 },
    { k: "shR", lbl: "R Sh", col: "#ff5ca8", left: true, bone: 7 }, { k: "elbR", lbl: "R Elb", col: "#ff9f43", left: true, bone: 8 }, { k: "wrsR", lbl: "R Wrs", col: "#2ed573", left: true, bone: 8 },
    { k: "knL", lbl: "L Kn", col: "#38bdf8", bone: 9 }, { k: "ankL", lbl: "L Ank", col: "#fb7185", bone: 10 },
    { k: "knR", lbl: "R Kn", col: "#38bdf8", left: true, bone: 11 }, { k: "ankR", lbl: "R Ank", col: "#fb7185", left: true, bone: 12 }
  ];
  var LINKS = [["hips","neck"],["neck","shL"],["shL","elbL"],["elbL","wrsL"],["neck","shR"],["shR","elbR"],["elbR","wrsR"],["hips","knL"],["knL","ankL"],["hips","knR"],["knR","ankR"]];
  var MIRROR_PAIR = { shL:"shR", shR:"shL", elbL:"elbR", elbR:"elbL", wrsL:"wrsR", wrsR:"wrsL", knL:"knR", knR:"knL", ankL:"ankR", ankR:"ankL" };
  var RP_MIRROR = { 3:6, 6:3, 4:7, 7:4, 5:8, 8:5, 9:11, 11:9, 10:12, 12:10 };

  function create(onSave) {
    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x160c2e);
    scene.add(new THREE.HemisphereLight(0xf6eeff, 0x3b2d5e, 0.58));
    var dlKey = new THREE.DirectionalLight(0xfff4ea, 1.05); scene.add(dlKey);
    var dlFill = new THREE.DirectionalLight(0xffdfd0, 0.45); scene.add(dlFill);
    var dlRim = new THREE.DirectionalLight(0x6be4ff, 0.55); scene.add(dlRim);

    var floorDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.68, 48),
      new THREE.MeshStandardMaterial({ color: 0x221642, roughness: 0.85, metalness: 0.08 })
    );
    floorDisc.rotation.x = -Math.PI / 2;
    scene.add(floorDisc);
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.51, 44), new THREE.MeshBasicMaterial({ color: 0x5ce1ff, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.005; scene.add(ring);

    // Three.js r128-safe 3D Extra Bone Impact Capsule Gizmo (Cylinder + 2 Spheres)
    var gizmo = new THREE.Group(); gizmo.visible = false;
    var gWireMat = new THREE.MeshBasicMaterial({ color: 0xffe633, wireframe: true, transparent: true, opacity: 0.85 });
    var gFillMat = new THREE.MeshBasicMaterial({ color: 0xffd000, transparent: true, opacity: 0.18, depthWrite: false });
    var gCylW = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), gWireMat);
    var gCapAW = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), gWireMat);
    var gCapBW = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), gWireMat);
    var gCylF = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), gFillMat);
    var gCapAF = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), gFillMat);
    var gCapBF = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), gFillMat);
    [gCylW, gCapAW, gCapBW, gCylF, gCapAF, gCapBF].forEach(function (m) { m.raycast = function () {}; gizmo.add(m); });
    scene.add(gizmo);

    var camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 30);
    var step = 1, yaw = 0, zoom = 1.0, mirror = true, rpMirror = true, showParts = false;
    var paintMode = null, selBone = -1, rpSel = 4, brushR = 0.036;
    var srcGrp = null, cloneGrp = null, poseRig = null, charH = 1.75, charMidY = 0.88;
    var joints = LVS.AutoRigger.defaultJoints(), extraBones = [], coreImpact = {}, coreEdits = {}, restPose = {}, flipped = false;
    var ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
    var dragMode = null, dragKey = null, lastX = 0, pinchD = 0;
    var dragPlane = new THREE.Plane(), dragOffset = new THREE.Vector3();

    function updateStudioLights() {
      var rad = yaw * Math.PI / 180;
      var rKey = rad + 32 * Math.PI / 180;
      var rFill = rad - 48 * Math.PI / 180;
      var rRim = rad + Math.PI;
      dlKey.position.set(Math.sin(rKey) * 4.2, 3.6, Math.cos(rKey) * 4.2);
      dlFill.position.set(Math.sin(rFill) * 3.6, 1.5, Math.cos(rFill) * 3.6);
      dlRim.position.set(Math.sin(rRim) * 3.8, 2.8, Math.cos(rRim) * 3.8);
    }

    function updateGizmo() {
      if (step !== 1 || selBone < 13 || !extraBones[selBone - 13]) { gizmo.visible = false; return; }
      var eb = extraBones[selBone - 13], rad = eb.impactRadius || 0.085;
      var a = new THREE.Vector3(eb.root[0], eb.root[1], eb.root[2]);
      var b = new THREE.Vector3(eb.tip[0], eb.tip[1], eb.tip[2]);
      var dir = new THREE.Vector3().subVectors(b, a);
      var len = Math.max(0.01, dir.length());
      var mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      var quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      [gCylW, gCylF].forEach(function (m) { m.position.copy(mid); m.quaternion.copy(quat); m.scale.set(rad, len, rad); });
      [gCapAW, gCapAF].forEach(function (m) { m.position.copy(a); m.scale.setScalar(rad); });
      [gCapBW, gCapBF].forEach(function (m) { m.position.copy(b); m.scale.setScalar(rad); });
      gizmo.visible = true;
    }

    function updateFrustum() {
      var stg = $("rig-stage"); if (!stg) return;
      var w = Math.max(100, stg.clientWidth), h = Math.max(100, stg.clientHeight);
      var aspect = w / h, halfH = ((charH * 0.62) / zoom), halfW = halfH * aspect;
      camera.left = -halfW; camera.right = halfW; camera.top = halfH; camera.bottom = -halfH;
      var rad = yaw * Math.PI / 180;
      camera.position.set(Math.sin(rad) * 5, charMidY, Math.cos(rad) * 5);
      camera.lookAt(0, charMidY, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      updateStudioLights();
      var dEl = $("rig-deg"); if (dEl) dEl.textContent = Math.round(((yaw % 360) + 360) % 360) + "°";
      projectPins();
    }

    function worldToScreen(pt) {
      var stg = $("rig-stage"); if (!stg) return { x: 0, y: 0 };
      var v = new THREE.Vector3(pt[0], pt[1], pt[2]).project(camera);
      return { x: (v.x * 0.5 + 0.5) * stg.clientWidth, y: (-v.y * 0.5 + 0.5) * stg.clientHeight };
    }

    function beginPinDrag(e, mode, key, pt) {
      var stg = $("rig-stage"); if (!stg) return;
      dragMode = mode; dragKey = key;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
      var wStart = new THREE.Vector3(pt[0], pt[1], pt[2]);
      dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), wStart);
      var rc = stg.getBoundingClientRect();
      ptr.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
      var hitPt = new THREE.Vector3();
      if (ray.ray.intersectPlane(dragPlane, hitPt)) dragOffset.subVectors(wStart, hitPt);
      else dragOffset.set(0, 0, 0);
    }

    function projectPins() {
      var svg = $("rig-svg"), cont = $("rig-pins");
      if (!svg || !cont) return;
      if (step !== 1) { svg.innerHTML = ""; cont.style.display = "none"; return; }
      cont.style.display = "block";
      var lines = "";
      LINKS.forEach(function (lk) {
        var a = worldToScreen(joints[lk[0]]), b = worldToScreen(joints[lk[1]]);
        lines += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="rgba(255,255,255,0.78)" stroke-width="2.5"/>';
      });
      extraBones.forEach(function (eb) {
        var a = worldToScreen(eb.root), b = worldToScreen(eb.tip);
        lines += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="#facc15" stroke-width="2.5" stroke-dasharray="5,4"/>';
      });
      svg.innerHTML = lines;

      cont.querySelectorAll(".rig-pin").forEach(function (el) {
        var k = el.dataset.key, ei = el.dataset.ex;
        var pt = k ? joints[k] : (el.dataset.end === "root" ? extraBones[ei].root : extraBones[ei].tip);
        if (!pt) return;
        var sc = worldToScreen(pt);
        el.style.left = sc.x + "px"; el.style.top = sc.y + "px";
      });
    }

    function rebuildPins() {
      var cont = $("rig-pins"); if (!cont) return;
      cont.innerHTML = "";
      PIN_DEFS.forEach(function (d) {
        var el = document.createElement("div");
        el.className = "rig-pin"; el.style.setProperty("--pcol", d.col); el.dataset.key = d.k;
        el.innerHTML = '<span class="rig-pin-lbl' + (d.left ? " lbl-left" : "") + '">' + d.lbl + "</span>";
        el.addEventListener("pointerdown", function (e) {
          e.stopPropagation();
          selBone = d.bone;
          beginPinDrag(e, "pin", d.k, joints[d.k]);
          syncDrawerUI(); updateVisuals();
        });
        cont.appendChild(el);
      });
      extraBones.forEach(function (eb, idx) {
        ["root", "tip"].forEach(function (end) {
          var el = document.createElement("div");
          el.className = "rig-pin " + (end === "root" ? "ex-root" : "ex-tip");
          el.dataset.ex = idx; el.dataset.end = end;
          el.innerHTML = '<span class="rig-pin-lbl">Ex' + (idx + 1) + (end === "root" ? " R" : " T") + "</span>";
          el.addEventListener("pointerdown", function (e) {
            e.stopPropagation(); selBone = 13 + idx;
            beginPinDrag(e, "expin", idx + ":" + end, eb[end]);
            syncDrawerUI(); updateVisuals();
          });
          cont.appendChild(el);
        });
      });
      projectPins();
    }

    function updateVisuals() {
      if (step === 1 && cloneGrp) {
        var cnt = LVS.AutoRigger.updateWeightOverlays(cloneGrp, joints, extraBones, coreImpact, coreEdits, selBone, showParts);
        var vb = $("bone-vcount");
        if (vb) {
          vb.textContent = selBone < 0 ? "Tap part" : (cnt.toLocaleString() + " v");
          vb.className = "bone-vbadge" + (selBone >= 0 && cnt === 0 ? " empty" : "");
        }
        updateGizmo();
      } else if (step === 2 && poseRig) {
        gizmo.visible = false;
        LVS.Animator.update(poseRig, "idle", 0, restPose, null);
        LVS.AutoRigger.applySkinnedHighlight(poseRig, rpSel);
      }
    }

    function syncDrawerUI() {
      var dr = $("bone-edit-drawer"); if (!dr) return;
      if (step !== 1) { dr.style.display = "none"; gizmo.visible = false; requestAnimationFrame(updateFrustum); return; }
      dr.style.display = "block";
      var tabs = $("bone-tabs"); tabs.innerHTML = "";
      var total = 13 + extraBones.length;
      for (var i = 0; i < total; i++) {
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "tbtn" + (i === selBone ? " on" : "");
        btn.textContent = i < 13 ? LVS.AutoRigger.BONE_NAMES[i] : ("Extra " + (i - 12));
        btn.onclick = (function (idx) {
          return function (e) {
            e.stopPropagation();
            selBone = (selBone === idx) ? -1 : idx;
            syncDrawerUI(); updateVisuals();
          };
        })(i);
        tabs.appendChild(btn);
      }
      var tb = $("bone-tool-badge");
      if (tb) {
        tb.style.display = paintMode ? "inline-block" : "none";
        if (paintMode) tb.textContent = paintMode === "paint" ? "🖌 Paint" : "🧹 Erase";
      }
      var activeIdx = selBone >= 0 ? selBone : 0;
      var isEx = activeIdx >= 13 && extraBones[activeIdx - 13];
      $("be-paint").className = "tbtn" + (paintMode === "paint" ? " on" : "");
      $("be-paint").textContent = "🖌 Paint: " + (paintMode === "paint" ? "ON" : "OFF");
      $("be-erase").className = "tbtn" + (paintMode === "erase" ? " on" : "");
      $("be-erase").textContent = "🧹 Erase: " + (paintMode === "erase" ? "ON" : "OFF");
      $("be-del").style.display = isEx ? "inline-block" : "none";
      $("be-sway-wrap").style.display = isEx ? "flex" : "none";
      var sl = $("be-imp");
      if (isEx) {
        var eb = extraBones[activeIdx - 13];
        sl.min = 0.02; sl.max = 0.24; sl.step = 0.005; sl.value = eb.impactRadius;
        $("be-imp-val").textContent = eb.impactRadius.toFixed(3) + "m";
        $("be-sway").value = eb.sway; $("be-sway-val").textContent = Math.round(eb.sway * 100) + "%";
      } else {
        var v = coreImpact[activeIdx] || 1.0;
        sl.min = 0.35; sl.max = 1.80; sl.step = 0.05; sl.value = v;
        $("be-imp-val").textContent = Math.round(v * 100) + "%";
      }
      $("be-brush").value = brushR; $("be-brush-val").textContent = brushR.toFixed(2) + "m";
      requestAnimationFrame(updateFrustum);
    }

    function syncRestPoseUI() {
      var bar = $("rp-parts-bar"); if (!bar) return;
      bar.innerHTML = "";
      var total = 13 + extraBones.length;
      for (var i = 0; i < total; i++) {
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "tbtn" + (i === rpSel ? " on" : "");
        btn.textContent = i < 13 ? LVS.AutoRigger.BONE_NAMES[i] : ("Extra " + (i - 12));
        btn.onclick = (function (idx) { return function () { rpSel = idx; syncRestPoseUI(); updateVisuals(); }; })(i);
        bar.appendChild(btn);
      }
      var rp = restPose[rpSel] || { rx: 0, ry: 0, rz: 0 };
      $("rp-rx").value = rp.rx; $("rp-rx-val").textContent = rp.rx + "°";
      $("rp-ry").value = rp.ry; $("rp-ry-val").textContent = rp.ry + "°";
      $("rp-rz").value = rp.rz; $("rp-rz-val").textContent = rp.rz + "°";
    }

    function setStep(s) {
      step = s;
      $("rig-tab-1").className = "stab" + (s === 1 ? " active" : "");
      $("rig-tab-2").className = "stab" + (s === 2 ? " active" : "");
      $("rig-step1-tools").style.display = s === 1 ? "flex" : "none";
      $("rp-panel").style.display = s === 2 ? "flex" : "none";
      $("rig-next").textContent = s === 1 ? "🦴 FIX BONES → REST POSE" : "✔ SAVE & PLAY";
      if (cloneGrp) cloneGrp.visible = (s === 1);
      if (poseRig) { scene.remove(poseRig.root); LVS.Character.disposeObject(poseRig.root); poseRig = null; }
      if (s === 2 && srcGrp) {
        poseRig = LVS.AutoRigger.buildRiggedCharacter(srcGrp, joints, extraBones, coreImpact, flipped, coreEdits);
        scene.add(poseRig.root);
        syncRestPoseUI();
      }
      syncDrawerUI(); updateVisuals(); requestAnimationFrame(updateFrustum);
    }

    function paintAt(hit) {
      if (!hit || !cloneGrp || !paintMode) return;
      if (selBone < 0) selBone = 0;
      var br2 = brushR * brushR, p = hit.point, v = new THREE.Vector3();
      var isEx = selBone >= 13 && extraBones[selBone - 13];
      var tgt = isEx ? extraBones[selBone - 13] : (coreEdits[selBone] = coreEdits[selBone] || { paintedKeys: new Set(), erasedKeys: new Set() });
      cloneGrp.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.isWeightOverlay) return;
        var pos = o.geometry.attributes.position;
        for (var i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          var dx = v.x - p.x, dy = v.y - p.y, dz = v.z - p.z;
          if (dx * dx + dy * dy + dz * dz <= br2) {
            var k = LVS.AutoRigger.weldKey(v.x, v.y, v.z);
            if (paintMode === "paint") { tgt.paintedKeys.add(k); tgt.erasedKeys.delete(k); }
            else { tgt.erasedKeys.add(k); tgt.paintedKeys.delete(k); }
          }
        }
      });
      updateVisuals();
    }

    function raycastStage(clientX, clientY) {
      var stg = $("rig-stage"), rc = stg.getBoundingClientRect();
      ptr.x = ((clientX - rc.left) / rc.width) * 2 - 1;
      ptr.y = -((clientY - rc.top) / rc.height) * 2 + 1;
      ray.setFromCamera(ptr, camera);
      var tgt = (step === 1 && cloneGrp) ? cloneGrp : (poseRig ? poseRig.root : null);
      if (!tgt) return null;
      var hits = ray.intersectObject(tgt, true);
      for (var i = 0; i < hits.length; i++) if (!hits[i].object.userData.isWeightOverlay) return hits[i];
      return null;
    }

    var stg = $("rig-stage");
    if (stg) {
      var downX = 0, downY = 0;
      stg.addEventListener("pointerdown", function (e) {
        if (e.target.closest(".stage-bar-l,.stage-bar-r")) return;
        downX = lastX = e.clientX; downY = e.clientY;
        if (step === 1 && paintMode) {
          var h = raycastStage(e.clientX, e.clientY);
          if (h) { dragMode = "paint"; paintAt(h); return; }
        }
        dragMode = "orbit";
      });
      window.addEventListener("pointermove", function (e) {
        if (!dragMode || LVS.State.state.appMode !== "rig") return;
        if (dragMode === "orbit") {
          yaw -= (e.clientX - lastX) * 0.55; lastX = e.clientX; updateFrustum();
        } else if (dragMode === "paint") {
          var h = raycastStage(e.clientX, e.clientY); if (h) paintAt(h);
        } else if (dragMode === "pin" || dragMode === "expin") {
          var rc = stg.getBoundingClientRect();
          ptr.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
          ray.setFromCamera(ptr, camera);
          var pt = new THREE.Vector3();
          if (!ray.ray.intersectPlane(dragPlane, pt)) return;
          pt.add(dragOffset);
          var ny = Math.max(0.02, Math.min(1.85, pt.y));
          if (dragMode === "pin" && joints[dragKey]) {
            joints[dragKey] = [pt.x, ny, pt.z];
            if (mirror && MIRROR_PAIR[dragKey]) joints[MIRROR_PAIR[dragKey]] = [-pt.x, ny, pt.z];
          } else if (dragMode === "expin") {
            var sp = dragKey.split(":"), eb = extraBones[+sp[0]];
            if (eb) eb[sp[1]] = [pt.x, ny, pt.z];
          }
          projectPins(); updateVisuals();
        }
      });
      window.addEventListener("pointerup", function (e) {
        if (dragMode === "orbit" && Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
          var h = raycastStage(e.clientX, e.clientY);
          if (h) {
            if (step === 1) {
              selBone = LVS.AutoRigger.computeCoreWeights(h.point.x, h.point.y, h.point.z, joints, coreImpact).owner;
              syncDrawerUI(); updateVisuals();
            } else if (step === 2) {
              var b = LVS.AutoRigger.pickSkinnedBone(h);
              if (b >= 0) { rpSel = b; syncRestPoseUI(); updateVisuals(); }
            }
          }
        }
        dragMode = null; dragKey = null;
      });
      stg.addEventListener("touchmove", function (e) {
        if (e.touches.length === 2) {
          var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
          if (pinchD > 0) { zoom = Math.max(0.6, Math.min(3.0, zoom * (d / pinchD))); updateFrustum(); }
          pinchD = d;
        }
      }, { passive: true });
      stg.addEventListener("touchend", function () { pinchD = 0; });
    }

    on("rig-tab-1", "click", function () { setStep(1); });
    on("rig-tab-2", "click", function () { setStep(2); });
    document.querySelectorAll("[data-rv]").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll("[data-rv]").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on"); yaw = +b.dataset.rv; updateFrustum();
      });
    });
    on("rig-zin", "click", function () { zoom = Math.min(3.0, zoom * 1.2); updateFrustum(); });
    on("rig-zout", "click", function () { zoom = Math.max(0.6, zoom / 1.2); updateFrustum(); });
    on("rig-zfit", "click", function () { zoom = 1.0; updateFrustum(); });
    on("rig-flip", "click", function () {
      flipped = !flipped;
      if (cloneGrp) { cloneGrp.rotation.y = flipped ? Math.PI : 0; cloneGrp.updateMatrixWorld(true); }
      projectPins(); updateVisuals();
    });
    on("rig-auto", "click", function () { if (cloneGrp) { joints = LVS.AutoRigger.autoDetectJoints(cloneGrp); rebuildPins(); updateVisuals(); } });
    on("rig-mirror", "click", function () { mirror = !mirror; $("rig-mirror").className = "tbtn" + (mirror ? " on" : ""); $("rig-mirror").textContent = "🪞 Mirror L/R: " + (mirror ? "ON" : "OFF"); });
    on("rig-show-parts", "click", function () { showParts = !showParts; $("rig-show-parts").className = "tbtn" + (showParts ? " on" : ""); $("rig-show-parts").textContent = "🎨 Show Parts: " + (showParts ? "ON" : "OFF"); updateVisuals(); });

    on("bone-drawer-toggle", "click", function (e) {
      e.stopPropagation();
      var col = $("bone-edit-drawer").classList.toggle("collapsed");
      $("bone-drawer-toggle").textContent = col ? "▲" : "▼";
      requestAnimationFrame(updateFrustum);
    });
    on("be-paint", "click", function () { if (selBone < 0) selBone = 0; paintMode = paintMode === "paint" ? null : "paint"; syncDrawerUI(); updateVisuals(); });
    on("be-erase", "click", function () { if (selBone < 0) selBone = 0; paintMode = paintMode === "erase" ? null : "erase"; syncDrawerUI(); updateVisuals(); });
    on("be-flood", "click", function () { if (selBone < 0) selBone = 0; if (cloneGrp) { LVS.AutoRigger.floodBone(cloneGrp, selBone, joints, extraBones, coreImpact, coreEdits); updateVisuals(); } });
    on("be-grow", "click", function () { if (selBone < 0) selBone = 0; if (cloneGrp) { LVS.AutoRigger.growBone(cloneGrp, selBone, joints, extraBones, coreImpact, coreEdits); updateVisuals(); } });
    on("be-shrink", "click", function () { if (selBone < 0) selBone = 0; if (cloneGrp) { LVS.AutoRigger.shrinkBone(cloneGrp, selBone, joints, extraBones, coreImpact, coreEdits); updateVisuals(); } });
    on("be-clear", "click", function () { if (selBone >= 0) { LVS.AutoRigger.clearBone(selBone, extraBones, coreEdits); updateVisuals(); } });
    on("be-mirror", "click", function () {
      if (selBone < 0) return;
      selBone = LVS.AutoRigger.mirrorBone(selBone, extraBones, coreImpact, coreEdits);
      rebuildPins(); syncDrawerUI(); updateVisuals();
    });
    on("be-del", "click", function () {
      if (selBone >= 13) {
        extraBones.splice(selBone - 13, 1);
        selBone = Math.max(-1, selBone - 1);
        rebuildPins(); syncDrawerUI(); updateVisuals();
      }
    });
    function setDrawerImpact(v) {
      if (selBone < 0) selBone = 0;
      if (selBone >= 13 && extraBones[selBone - 13]) extraBones[selBone - 13].impactRadius = Math.max(0.02, Math.min(0.24, v));
      else coreImpact[selBone] = Math.max(0.35, Math.min(1.80, v));
      syncDrawerUI(); updateVisuals();
    }
    on("be-imp", "input", function (e) { setDrawerImpact(+e.target.value); });
    on("be-imp-minus", "click", function () { setDrawerImpact(+$("be-imp").value - (+$("be-imp").step)); });
    on("be-imp-plus", "click", function () { setDrawerImpact(+$("be-imp").value + (+$("be-imp").step)); });
    on("be-brush", "input", function (e) { brushR = +e.target.value; $("be-brush-val").textContent = brushR.toFixed(2) + "m"; });
    on("be-sway", "input", function (e) {
      if (selBone >= 13 && extraBones[selBone - 13]) {
        extraBones[selBone - 13].sway = +e.target.value;
        $("be-sway-val").textContent = Math.round(+e.target.value * 100) + "%";
      }
    });

    on("rig-add-extra", "click", function () {
      var r = [0, joints.hips[1], 0.12], t = [0, joints.hips[1], 0.24];
      if (cloneGrp) {
        var rayC = new THREE.Raycaster();
        rayC.set(new THREE.Vector3(0, joints.hips[1], 0.8), new THREE.Vector3(0, 0, -1));
        var hits = rayC.intersectObject(cloneGrp, true);
        for (var i = 0; i < hits.length; i++) {
          if (!hits[i].object.userData.isWeightOverlay) {
            var hp = hits[i].point;
            r = [hp.x, hp.y, hp.z]; t = [hp.x, hp.y, hp.z + 0.12];
            break;
          }
        }
      }
      extraBones.push({
        root: r, tip: t, parentBone: (selBone >= 0 && selBone < 13) ? selBone : 0,
        impactRadius: 0.085, brushRadius: 0.036, sway: 0.35,
        paintedKeys: new Set(), erasedKeys: new Set()
      });
      selBone = 13 + extraBones.length - 1;
      $("bone-edit-drawer").classList.remove("collapsed");
      $("bone-drawer-toggle").textContent = "▼";
      rebuildPins(); syncDrawerUI(); updateVisuals();
    });

    function setRP(axis, val) {
      if (!restPose[rpSel]) restPose[rpSel] = { rx: 0, ry: 0, rz: 0 };
      restPose[rpSel][axis] = val;
      if (rpMirror && RP_MIRROR[rpSel] !== undefined) {
        var m = RP_MIRROR[rpSel];
        if (!restPose[m]) restPose[m] = { rx: 0, ry: 0, rz: 0 };
        restPose[m][axis] = (axis === "rx") ? val : -val;
      }
      syncRestPoseUI(); updateVisuals();
    }
    on("rp-rx", "input", function (e) { setRP("rx", +e.target.value); });
    on("rp-ry", "input", function (e) { setRP("ry", +e.target.value); });
    on("rp-rz", "input", function (e) { setRP("rz", +e.target.value); });
    on("rp-mirror", "click", function () { rpMirror = !rpMirror; $("rp-mirror").className = "tbtn" + (rpMirror ? " on" : ""); $("rp-mirror").textContent = "🪞 Mirror L↔R: " + (rpMirror ? "ON" : "OFF"); });
    on("rp-reset-part", "click", function () { delete restPose[rpSel]; syncRestPoseUI(); updateVisuals(); });
    on("rp-reset-all", "click", function () { restPose = {}; syncRestPoseUI(); updateVisuals(); });

    function saveAndPlay() {
      var rig = LVS.AutoRigger.buildRiggedCharacter(srcGrp, joints, extraBones, coreImpact, flipped, coreEdits);
      onSave({ rig: rig, joints: joints, extraBones: extraBones, coreImpact: coreImpact, coreEdits: coreEdits, restPose: restPose, flipped: flipped });
      LVS.State.setMode("game");
      window.showToast("Rig & Rest Pose saved!");
    }
    on("rig-cancel", "click", function () { LVS.State.setMode("game"); });
    on("rig-quick", "click", saveAndPlay);
    on("rig-next", "click", function () { if (step === 1) setStep(2); else saveAndPlay(); });

    function release() {
      gizmo.visible = false;
      if (cloneGrp) { scene.remove(cloneGrp); LVS.Character.disposeObject(cloneGrp); cloneGrp = null; }
      if (poseRig) { scene.remove(poseRig.root); LVS.Character.disposeObject(poseRig.root); poseRig = null; }
    }

    function open(src, existing, startStep) {
      release();
      srcGrp = src;
      cloneGrp = src.clone(true);
      cloneGrp.traverse(function (o) {
        if (!o.isMesh) return;
        o.userData.origMat = Array.isArray(o.material)
          ? o.material.map(function (m) { var c = m.clone(); c.needsUpdate = true; return c; })
          : (function () { var c = o.material.clone(); c.needsUpdate = true; return c; })();
        o.material = o.userData.origMat;
      });
      scene.add(cloneGrp);
      cloneGrp.updateMatrixWorld(true);
      var box = new THREE.Box3().setFromObject(cloneGrp);
      charH = Math.max(0.8, box.max.y - box.min.y);
      charMidY = (box.min.y + box.max.y) * 0.5;
      floorDisc.position.y = box.min.y;
      ring.position.y = box.min.y + 0.005;
      // Deep-copy everything from the live player rig config: the previous code
      // shared extraBones/coreEdits references, so edits leaked into the running
      // game even when the user pressed Cancel.
      joints = existing && existing.joints ? JSON.parse(JSON.stringify(existing.joints)) : LVS.AutoRigger.autoDetectJoints(cloneGrp);
      extraBones = existing && existing.extraBones ? existing.extraBones.map(function (eb) {
        return {
          root: eb.root.slice(), tip: eb.tip.slice(), parentBone: eb.parentBone,
          impactRadius: eb.impactRadius, brushRadius: eb.brushRadius, sway: eb.sway,
          paintedKeys: new Set(eb.paintedKeys || []), erasedKeys: new Set(eb.erasedKeys || [])
        };
      }) : [];
      coreImpact = existing && existing.coreImpact ? Object.assign({}, existing.coreImpact) : {};
      coreEdits = {};
      if (existing && existing.coreEdits) {
        Object.keys(existing.coreEdits).forEach(function (k) {
          var ed = existing.coreEdits[k];
          if (ed) coreEdits[k] = { paintedKeys: new Set(ed.paintedKeys || []), erasedKeys: new Set(ed.erasedKeys || []) };
        });
      }
      restPose = existing && existing.restPose ? JSON.parse(JSON.stringify(existing.restPose)) : {};
      flipped = !!(existing && existing.flipped);
      cloneGrp.rotation.y = flipped ? Math.PI : 0;
      selBone = -1; paintMode = null;
      LVS.State.setMode("rig");
      rebuildPins();
      setStep(startStep || 1);
    }

    return { scene: scene, camera: camera, open: open, updateFrustum: updateFrustum, release: release };
  }

  return { create: create };
})();
  
