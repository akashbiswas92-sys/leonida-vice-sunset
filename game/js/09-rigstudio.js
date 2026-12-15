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
  var RP_MIRROR = null; // filled from LVS.AutoRigger.ALL_MIRROR (core + hands/feet)
  var EX0 = LVS.AutoRigger.EXTRA0;   // first extra bone; 13-28 are hands, fingers, thumbs, feet, toes
  /* The automatic hand and foot bones, shown as small markers. They are
     measured from the mesh and the joint pins, so they move with the pins;
     tap one to see which part of the body it moves. */
  function lerp3(a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
  var DET_DEFS = [];
  ["L", "R"].forEach(function (S) {
    var L = S === "L";
    DET_DEFS.push(
      { bone: L ? 13 : 14, lbl: S + " Hand", pt: function (d) { return lerp3(d[S].hand.w, d[S].hand.knuck, 0.5); } },
      { bone: L ? 15 : 17, lbl: S + " Fingers", pt: function (d) { return d[S].hand.knuck; } },
      { bone: L ? 23 : 26, pt: function (d) { return d[S].hand.k2; } },
      { bone: L ? 24 : 27, pt: function (d) { return d[S].hand.k3; } },
      { bone: L ? 16 : 18, lbl: S + " Thumb", pt: function (d) { return d[S].hand.thumb; } },
      { bone: L ? 25 : 28, pt: function (d) { return d[S].hand.th2; } },
      { bone: L ? 19 : 20, pt: function (d, j) { return lerp3(j[L ? "ankL" : "ankR"], d[S].foot.ball, 0.45); } },
      { bone: L ? 21 : 22, lbl: S + " Toes", pt: function (d) { return d[S].foot.ball; } });
  });

  function create(onSave) {
    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x160c2e);
    scene.add(new THREE.HemisphereLight(0xf6eeff, 0x3b2d5e, 0.58 * Math.PI));
    var dlKey = new THREE.DirectionalLight(0xfff4ea, 1.05 * Math.PI); scene.add(dlKey);
    var dlFill = new THREE.DirectionalLight(0xffdfd0, 0.45 * Math.PI); scene.add(dlFill);
    var dlRim = new THREE.DirectionalLight(0x6be4ff, 0.55 * Math.PI); scene.add(dlRim);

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

    // brush cursor: a ring lying on the surface under the pointer
    var brushRing = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide })
    );
    var brushDot = new THREE.Mesh(new THREE.CircleGeometry(0.08, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, side: THREE.DoubleSide }));
    brushRing.add(brushDot);
    brushRing.renderOrder = 999; brushDot.renderOrder = 999;
    brushRing.visible = false; brushRing.raycast = function () {}; brushDot.raycast = function () {};
    scene.add(brushRing);
    function showBrush(hit) {
      if (!hit || step !== 1 || !paintMode) { brushRing.visible = false; return; }
      var n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 0, 1);
      brushRing.position.copy(hit.point).addScaledVector(n, 0.002);
      brushRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      brushRing.scale.setScalar(brushR);
      brushRing.material.color.set(paintMode === "erase" ? 0x7dd3fc : 0xffd34d);
      brushDot.material.color.copy(brushRing.material.color);
      brushRing.visible = true;
    }

    var camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 30);
    var step = 1, mirror = true, rpMirror = true, showParts = false;
    var paintMode = null, selBone = -1, rpSel = 4, brushR = 0.036, brushStr = 0.5, xMirror = true;
    var undoStack = [], stroke = null, meshCache = [], visPending = false;
    var poseView = true, poseGrp = null, poseSig = "", poseTimer = 0, editVer = 0;
    var srcGrp = null, cloneGrp = null, poseRig = null, charH = 1.75, charMidY = 0.88;
    var joints = LVS.AutoRigger.defaultJoints(), extraBones = [], coreImpact = {}, coreEdits = {}, restPose = {}, flipped = false;
    var ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
    var dragMode = null, dragKey = null;
    var dragPlane = new THREE.Plane(), dragOffset = new THREE.Vector3();

    function updateStudioLights() {
      var rad = nav.yaw * Math.PI / 180;
      var rKey = rad + 32 * Math.PI / 180;
      var rFill = rad - 48 * Math.PI / 180;
      var rRim = rad + Math.PI;
      dlKey.position.set(Math.sin(rKey) * 4.2, 3.6, Math.cos(rKey) * 4.2);
      dlFill.position.set(Math.sin(rFill) * 3.6, 1.5, Math.cos(rFill) * 3.6);
      dlRim.position.set(Math.sin(rRim) * 3.8, 2.8, Math.cos(rRim) * 3.8);
    }

    function updateGizmo() {
      if (step !== 1 || selBone < EX0 || !extraBones[selBone - EX0]) { gizmo.visible = false; return; }
      var eb = extraBones[selBone - EX0], rad = eb.impactRadius || 0.085;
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
      var e = halfExtents(nav.zoom);
      camera.left = -e.w; camera.right = e.w; camera.top = e.h; camera.bottom = -e.h;
      LVS.StudioNav.aim(camera, nav, charMidY, 5);
      camera.updateProjectionMatrix();
      updateStudioLights();
      var dEl = $("rig-deg");
      if (dEl) dEl.textContent = Math.round(((nav.yaw % 360) + 360) % 360) + "°" + (Math.abs(nav.pitch) > 1 ? " " + (nav.pitch > 0 ? "↓" : "↑") + Math.round(Math.abs(nav.pitch)) + "°" : "");
      projectPins();
    }

    function halfExtents(z) {
      var stg = $("rig-stage");
      var w = stg ? Math.max(100, stg.clientWidth) : 400, h = stg ? Math.max(100, stg.clientHeight) : 600;
      var halfH = (charH * 0.62) / z;
      return { w: halfH * w / h, h: halfH };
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
      // in the rest pose view only the hand/foot markers show (on the posed
      // body); the joint pins are dragged on the bind pose
      var pv = posing();
      cont.classList.toggle("posed", pv);
      var lines = "";
      if (!pv) LINKS.forEach(function (lk) {
        var a = worldToScreen(joints[lk[0]]), b = worldToScreen(joints[lk[1]]);
        lines += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="rgba(255,255,255,0.78)" stroke-width="2.5"/>';
      });
      if (!pv) extraBones.forEach(function (eb) {
        var a = worldToScreen(eb.root), b = worldToScreen(eb.tip);
        lines += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="#facc15" stroke-width="2.5" stroke-dasharray="5,4"/>';
      });
      var dj = getDetail();
      if (dj) {
        var chain = function (pts) {
          pts = pts.map(function (q) { return posedPt(q[0], q[1]); });
          for (var ci = 1; ci < pts.length; ci++) {
            var a = worldToScreen(pts[ci - 1]), b = worldToScreen(pts[ci]);
            lines += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="rgba(167,243,208,0.8)" stroke-width="1.5"/>';
          }
        };
        ["L", "R"].forEach(function (S) {
          var h = dj[S].hand, L = S === "L";
          chain([[L ? 13 : 14, h.w], [L ? 15 : 17, h.knuck], [L ? 23 : 26, h.k2], [L ? 24 : 27, h.k3], [L ? 24 : 27, h.tip]]);
          chain([[L ? 13 : 14, h.w], [L ? 16 : 18, h.thumb], [L ? 25 : 28, h.th2], [L ? 25 : 28, h.thTip]]);
          chain([[L ? 19 : 20, joints[L ? "ankL" : "ankR"]], [L ? 21 : 22, dj[S].foot.ball]]);
        });
      }
      svg.innerHTML = lines;

      cont.querySelectorAll(".rig-pin").forEach(function (el) {
        var k = el.dataset.key, ei = el.dataset.ex;
        if (el.dataset.det !== undefined) {
          if (!dj) { el.style.display = "none"; return; }
          el.style.display = "";
          var dd = DET_DEFS[+el.dataset.det], dsc = worldToScreen(posedPt(dd.bone, dd.pt(dj, joints)));
          el.style.left = dsc.x + "px"; el.style.top = dsc.y + "px";
          el.classList.toggle("on", DET_DEFS[+el.dataset.det].bone === selBone);
          return;
        }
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
      DET_DEFS.forEach(function (d, di) {
        var el = document.createElement("div");
        el.className = "rig-pin det"; el.dataset.det = di;
        el.title = LVS.AutoRigger.boneName(d.bone);
        if (d.lbl) el.innerHTML = '<span class="rig-pin-lbl' + ((d.lbl[0] === "R") !== /Thumb/.test(d.lbl) ? " lbl-left" : "") + '">' + d.lbl + "</span>";
        el.addEventListener("pointerdown", function (e) {
          e.stopPropagation();
          selBone = selBone === d.bone ? -1 : d.bone;
          syncDrawerUI(); updateVisuals(); projectPins();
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
            e.stopPropagation(); selBone = EX0 + idx;
            beginPinDrag(e, "expin", idx + ":" + end, eb[end]);
            syncDrawerUI(); updateVisuals();
          });
          cont.appendChild(el);
        });
      });
      projectPins();
    }

    // a model with its own skeleton: step 1 shows, picks and floods its own
    // skin weights (the ones step 2 and the game use), not the auto ones
    function natReg() { if (cloneGrp && srcGrp) LVS.AutoRigger.registerNative(cloneGrp, joints, extraBones, flipped, srcGrp); }

    function updateVisuals() {
      if (step === 1 && cloneGrp) {
        natReg();
        var cnt = LVS.AutoRigger.updateWeightOverlays(cloneGrp, joints, extraBones, coreImpact, coreEdits, selBone, showParts,
          selBone >= 13 && selBone < EX0 ? getDetail() : null);
        var vb = $("bone-vcount");
        if (vb) {
          vb.textContent = selBone < 0 ? "Tap part" : (cnt.toLocaleString() + " v");
          vb.className = "bone-vbadge" + (selBone >= 0 && cnt === 0 ? " empty" : "");
        }
        updateGizmo();
        if (poseView) { applyPoseVisibility(); schedulePose(); }
      } else if (step === 2 && poseRig) {
        gizmo.visible = false;
        LVS.Animator.update(poseRig, "idle", 0, restPose, null);
        LVS.AutoRigger.applySkinnedHighlight(poseRig, rpSel);
      }
    }

    // hand/foot bone positions follow the joint pins; re-measured when the
    // pins settle (not on every frame of a drag)
    var detail = null, detailSig = "", posedC = null, _pv = new THREE.Vector3();
    // a bind-space point carried by bone b, where it stands in the posed view
    function posedPt(b, p) {
      if (!posing() || !posedC || !poseGrp) return p;
      var o = b * 16, C = posedC;
      _pv.set(C[o] * p[0] + C[o + 4] * p[1] + C[o + 8] * p[2] + C[o + 12],
              C[o + 1] * p[0] + C[o + 5] * p[1] + C[o + 9] * p[2] + C[o + 13],
              C[o + 2] * p[0] + C[o + 6] * p[1] + C[o + 10] * p[2] + C[o + 14]).applyMatrix4(poseGrp.matrixWorld);
      return [_pv.x, _pv.y, _pv.z];
    }
    function getDetail() {
      if (!srcGrp || !LVS.AutoRigger.detailPoints) return null;
      if (detail && dragMode) return detail;
      var sig = JSON.stringify(joints) + flipped;
      if (sig !== detailSig) {
        detailSig = sig;
        try { detail = LVS.AutoRigger.detailPoints(srcGrp, joints, flipped); } catch (err) { detail = null; }
      }
      return detail;
    }

    function activeIdx0() { return selBone >= 0 ? selBone : 0; }
    function syncDrawerUI() {
      var dr = $("bone-edit-drawer"); if (!dr) return;
      if (step !== 1) { dr.style.display = "none"; gizmo.visible = false; requestAnimationFrame(updateFrustum); return; }
      dr.style.display = "block";
      var tabs = $("bone-tabs"); tabs.innerHTML = "";
      // painting works on the 13 core bones and extras; hands and feet are
      // split off the forearm and shin automatically when the rig is built
      var paintable = [];
      for (var pi = 0; pi < 13; pi++) paintable.push(pi);
      for (var pe = 0; pe < extraBones.length; pe++) paintable.push(EX0 + pe);
      if (selBone >= 13 && selBone < EX0) paintable.push(selBone);   // a hand/foot marker was tapped
      paintable.forEach(function (i) {
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "tbtn" + (i === selBone ? " on" : "");
        btn.textContent = boneName(i);
        btn.onclick = (function (idx) {
          return function (e) {
            e.stopPropagation();
            selBone = (selBone === idx) ? -1 : idx;
            syncDrawerUI(); updateVisuals();
          };
        })(i);
        tabs.appendChild(btn);
      });
      // while painting, the joint pins step aside so strokes reach the body
      var pc = $("rig-pins"); if (pc) pc.classList.toggle("painting", !!paintMode);
      var tb = $("bone-tool-badge");
      if (tb) {
        tb.style.display = paintMode ? "inline-block" : "none";
        if (paintMode) tb.textContent = (selBone >= 13 && selBone < EX0) ? "auto: " + boneName(selBone) + " follows " + boneName(LVS.AutoRigger.coreOf(selBone))
          : (paintMode === "paint" ? "🖌 " : "🧹 ") + boneName(activeIdx0());
      }
      var activeIdx = selBone >= 0 ? selBone : 0;
      var isEx = activeIdx >= EX0 && extraBones[activeIdx - EX0];
      $("be-paint").className = "tbtn" + (paintMode === "paint" ? " on" : "");
      $("be-paint").textContent = "🖌 Paint: " + (paintMode === "paint" ? "ON" : "OFF");
      $("be-erase").className = "tbtn" + (paintMode === "erase" ? " on" : "");
      $("be-erase").textContent = "🧹 Erase: " + (paintMode === "erase" ? "ON" : "OFF");
      $("be-del").style.display = isEx ? "inline-block" : "none";
      $("be-sway-wrap").style.display = isEx ? "flex" : "none";
      var sl = $("be-imp");
      if (isEx) {
        var eb = extraBones[activeIdx - EX0];
        sl.min = 0.02; sl.max = 0.24; sl.step = 0.005; sl.value = eb.impactRadius;
        $("be-imp-val").textContent = eb.impactRadius.toFixed(3) + "m";
        $("be-sway").value = eb.sway; $("be-sway-val").textContent = Math.round(eb.sway * 100) + "%";
      } else {
        var v = coreImpact[LVS.AutoRigger.coreOf ? LVS.AutoRigger.coreOf(activeIdx) : activeIdx] || 1.0;
        sl.min = 0.35; sl.max = 1.80; sl.step = 0.05; sl.value = v;
        $("be-imp-val").textContent = Math.round(v * 100) + "%";
      }
      $("be-brush").value = brushR; $("be-brush-val").textContent = brushR.toFixed(2) + "m";
      requestAnimationFrame(updateFrustum);
    }

    function syncRestPoseUI() {
      var bar = $("rp-parts-bar"); if (!bar) return;
      bar.innerHTML = "";
      var total = EX0 + extraBones.length;
      for (var i = 0; i < total; i++) {
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "tbtn" + (i === rpSel ? " on" : "");
        btn.textContent = boneName(i);
        btn.onclick = (function (idx) { return function () { rpSel = idx; syncRestPoseUI(); updateVisuals(); }; })(i);
        bar.appendChild(btn);
      }
      var rp = restPose[rpSel] && restPose[rpSel].m === 2 ? restPose[rpSel] : { rx: 0, ry: 0, rz: 0 };
      var hint = $("rp-hint");
      if (hint) hint.textContent = restPose[rpSel] && restPose[rpSel].m !== 2
        ? "This part was set with the old fixed axes; moving a slider starts it again in its own axes."
        : "Bend + = towards the front · Side + = outwards (up, for an arm held out) · Twist = about the part itself";
      $("rp-rx").value = rp.rx; $("rp-rx-val").textContent = rp.rx + "°";
      $("rp-ry").value = rp.ry; $("rp-ry-val").textContent = rp.ry + "°";
      $("rp-rz").value = rp.rz; $("rp-rz-val").textContent = rp.rz + "°";
    }

    function setStep(s) {
      step = s;
      brushRing.visible = false;
      $("rig-tab-1").className = "stab" + (s === 1 ? " active" : "");
      $("rig-tab-2").className = "stab" + (s === 2 ? " active" : "");
      $("rig-step1-tools").style.display = s === 1 ? "flex" : "none";
      $("rp-panel").style.display = s === 2 ? "flex" : "none";
      $("rig-next").textContent = s === 1 ? "🦴 FIX BONES → REST POSE" : "✔ SAVE & PLAY";
      if (cloneGrp) cloneGrp.visible = (s === 1);
      if (s !== 1 && poseGrp) poseGrp.visible = false;
      if (poseRig) { scene.remove(poseRig.root); LVS.Character.disposeObject(poseRig.root); poseRig = null; }
      if (s === 2 && srcGrp) {
        poseRig = LVS.AutoRigger.buildRiggedCharacter(srcGrp, joints, extraBones, coreImpact, flipped, coreEdits);
        poseRig.native = null;   // the studio shows the rest pose, not the model's own clips
        scene.add(poseRig.root);
        syncRestPoseUI();
      }
      syncDrawerUI(); updateVisuals(); requestAnimationFrame(updateFrustum);
      if (s === 1) schedulePose(true);
    }


    /* ---- Rest Pose View: weights are painted on the model standing in the
       rest pose from step 2 (arms down, legs as set), so underarms, the
       crotch and the shoulders can be reached and the deformation is seen
       while painting. The bind meshes (cloneGrp) still hold the weights and
       the overlay colours; posed copies share those colours and are what
       is shown, picked and painted on. Hits map back to the bind mesh. */
    function srcMeshes() {
      var list = [];
      if (cloneGrp) cloneGrp.traverse(function (o) {
        if (o.isMesh && o.geometry && o.geometry.attributes.position && !o.userData.isWeightOverlay) list.push(o);
      });
      return list;
    }
    function poseSignature() {
      return editVer + "|" + JSON.stringify([joints, coreImpact, flipped, restPose,
        extraBones.map(function (eb) { return [eb.root, eb.tip, eb.parentBone, eb.impactRadius]; })]);
    }
    function computePose() {
      var list = srcMeshes();
      if (!list.length || !srcGrp) return null;
      var rig = LVS.AutoRigger.buildRiggedCharacter(srcGrp, joints, extraBones, coreImpact, flipped, coreEdits);
      rig.native = null;
      if (rig.skinnedMeshes.length !== list.length) { LVS.Character.disposeObject(rig.root); return null; }
      LVS.Animator.update(rig, "idle", 0, restPose, null);
      rig.root.updateMatrixWorld(true);
      var out = [], M = new THREE.Matrix4(), T = new THREE.Matrix4();
      for (var k = 0; k < list.length; k++) {
        var sm = rig.skinnedMeshes[k], g = sm.geometry, pos = g.attributes.position, nrm = g.attributes.normal;
        if (pos.count !== list[k].geometry.attributes.position.count) { out = null; break; }
        sm.skeleton.update();
        var bm = sm.skeleton.boneMatrices, nb = sm.skeleton.bones.length, C = new Float32Array(nb * 16);
        for (var b = 0; b < nb; b++) {
          T.fromArray(bm, b * 16);
          M.copy(sm.matrixWorld).multiply(sm.bindMatrixInverse).multiply(T).multiply(sm.bindMatrix);
          C.set(M.elements, b * 16);
        }
        if (k === 0) posedC = C;   // to place the hand/foot markers on the posed body
        var si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, n = pos.count;
        var P = new Float32Array(n * 3), N = new Float32Array(n * 3), pa = pos.array, na = nrm ? nrm.array : null;
        var e = new Float32Array(12);
        for (var i = 0; i < n; i++) {
          e.fill(0);
          for (var q = 0; q < 4; q++) {
            var w = sw[i * 4 + q]; if (!w) continue;
            var o16 = si[i * 4 + q] * 16;
            e[0] += w * C[o16]; e[1] += w * C[o16 + 1]; e[2] += w * C[o16 + 2];
            e[3] += w * C[o16 + 4]; e[4] += w * C[o16 + 5]; e[5] += w * C[o16 + 6];
            e[6] += w * C[o16 + 8]; e[7] += w * C[o16 + 9]; e[8] += w * C[o16 + 10];
            e[9] += w * C[o16 + 12]; e[10] += w * C[o16 + 13]; e[11] += w * C[o16 + 14];
          }
          var x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2];
          P[i * 3] = e[0] * x + e[3] * y + e[6] * z + e[9];
          P[i * 3 + 1] = e[1] * x + e[4] * y + e[7] * z + e[10];
          P[i * 3 + 2] = e[2] * x + e[5] * y + e[8] * z + e[11];
          if (na) {
            var nx = na[i * 3], ny = na[i * 3 + 1], nz = na[i * 3 + 2];
            var ax = e[0] * nx + e[3] * ny + e[6] * nz, ay = e[1] * nx + e[4] * ny + e[7] * nz, az = e[2] * nx + e[5] * ny + e[8] * nz;
            var l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
            N[i * 3] = ax / l; N[i * 3 + 1] = ay / l; N[i * 3 + 2] = az / l;
          }
        }
        out.push({ P: P, N: na ? N : null });
      }
      LVS.Character.disposeObject(rig.root);
      return out;
    }
    function clearPoseGrp() {
      if (!poseGrp) return;
      scene.remove(poseGrp);
      poseGrp.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      poseGrp = null; poseSig = "";
    }
    function rebuildPose() {
      poseTimer = 0;
      if (!poseView || step !== 1 || !cloneGrp) return;
      var sig = poseSignature();
      if (poseGrp && sig === poseSig) return;
      var t0 = performance.now();
      var res = computePose(), list = srcMeshes();
      if (!res) { clearPoseGrp(); applyPoseVisibility(); return; }
      natReg();
      LVS.AutoRigger.updateWeightOverlays(cloneGrp, joints, extraBones, coreImpact, coreEdits, selBone, showParts,
        selBone >= 13 && selBone < EX0 ? getDetail() : null);
      if (!poseGrp || poseGrp.children.length !== list.length) {
        clearPoseGrp();
        poseGrp = new THREE.Group(); poseGrp.name = "rig-pose-view";
        list.forEach(function (o, k) {
          var g = new THREE.BufferGeometry();
          g.index = o.geometry.index;
          Object.keys(o.geometry.attributes).forEach(function (nm) {
            if (nm === "position" || nm === "normal" || nm.charAt(0) === "_") return;
            g.setAttribute(nm, o.geometry.attributes[nm]);
          });
          g.setAttribute("position", new THREE.BufferAttribute(res[k].P, 3));
          if (res[k].N) g.setAttribute("normal", new THREE.BufferAttribute(res[k].N, 3));
          var mesh = new THREE.Mesh(g, o.material);
          mesh.userData.src = o;
          var ov = o.userData.weightOverlay;
          if (ov) {
            var og = new THREE.BufferGeometry();
            og.index = o.geometry.index;
            og.setAttribute("position", g.attributes.position);
            og.setAttribute("aWeightCol", ov.geometry.attributes.aWeightCol);
            var om = new THREE.Mesh(og, ov.material);
            om.frustumCulled = false; om.raycast = function () {};
            om.userData.isWeightOverlay = true; om.userData.ovSrc = ov;
            mesh.add(om);
          }
          poseGrp.add(mesh);
        });
        scene.add(poseGrp);
      } else {
        poseGrp.children.forEach(function (mesh, k) {
          var g = mesh.geometry;
          g.attributes.position.array.set(res[k].P); g.attributes.position.needsUpdate = true;
          if (res[k].N && g.attributes.normal) { g.attributes.normal.array.set(res[k].N); g.attributes.normal.needsUpdate = true; }
        });
      }
      poseGrp.children.forEach(function (mesh) { mesh.geometry.computeBoundingSphere(); mesh.geometry.computeBoundingBox(); });
      poseSig = sig;
      buildMeshCache();
      applyPoseVisibility();
      poseGrp.userData.ms = Math.round(performance.now() - t0);
    }
    function schedulePose(now) {
      if (!poseView || step !== 1) return;
      if (stroke) return;                       // the shape updates when the stroke ends
      if (poseGrp && poseSignature() === poseSig) return;
      if (poseTimer) clearTimeout(poseTimer);
      if (now) rebuildPose(); else poseTimer = setTimeout(rebuildPose, 180);
    }
    function posing() { return !!(poseView && step === 1 && poseGrp); }
    function applyPoseVisibility() {
      var on = posing();
      if (cloneGrp) cloneGrp.visible = step === 1 && !on;
      if (poseGrp) {
        poseGrp.visible = on;
        poseGrp.children.forEach(function (mesh) {
          mesh.children.forEach(function (om) { if (om.userData.ovSrc) om.visible = om.userData.ovSrc.visible; });
        });
      }
      var pins = $("rig-pins"), svg = $("rig-svg");
      if (on) gizmo.visible = false;
      projectPins();
    }
    /* A hit on the posed copy, as the same spot on the bind mesh. */
    function toBindHit(h) {
      if (!h || !h.object || !h.object.userData.src || !h.face) return h;
      var o = h.object.userData.src, pp = h.object.geometry.attributes.position, bp = o.geometry.attributes.position;
      var a = new THREE.Vector3().fromBufferAttribute(pp, h.face.a), b = new THREE.Vector3().fromBufferAttribute(pp, h.face.b), c = new THREE.Vector3().fromBufferAttribute(pp, h.face.c);
      var bc = new THREE.Vector3(); THREE.Triangle.getBarycoord(h.point, a, b, c, bc);
      o.updateMatrixWorld(true);
      var A = new THREE.Vector3().fromBufferAttribute(bp, h.face.a).applyMatrix4(o.matrixWorld);
      var B = new THREE.Vector3().fromBufferAttribute(bp, h.face.b).applyMatrix4(o.matrixWorld);
      var Cc = new THREE.Vector3().fromBufferAttribute(bp, h.face.c).applyMatrix4(o.matrixWorld);
      var pt = A.multiplyScalar(bc.x).addScaledVector(B, bc.y).addScaledVector(Cc, bc.z);
      return { object: o, face: h.face, faceIndex: h.faceIndex, point: pt, distance: h.distance };
    }
    /* Mirror a posed brush point through the bind pose (left arm <-> right arm). */
    function mirrorPosed(p) {
      var best = -1, bm = -1, bd = 1e9, i, m, wp, bw, d;
      for (m = 0; m < meshCache.length; m++) {
        wp = meshCache[m].wp;
        for (i = 0; i < wp.length; i += 3) {
          d = (wp[i] - p.x) * (wp[i] - p.x) + (wp[i + 1] - p.y) * (wp[i + 1] - p.y) + (wp[i + 2] - p.z) * (wp[i + 2] - p.z);
          if (d < bd) { bd = d; best = i; bm = m; }
        }
      }
      if (best < 0) return null;
      bw = meshCache[bm].bw;
      var tx = -bw[best], ty = bw[best + 1], tz = bw[best + 2], b2 = -1, m2 = -1;
      bd = 1e9;
      for (m = 0; m < meshCache.length; m++) {
        bw = meshCache[m].bw;
        for (i = 0; i < bw.length; i += 3) {
          d = (bw[i] - tx) * (bw[i] - tx) + (bw[i + 1] - ty) * (bw[i + 1] - ty) + (bw[i + 2] - tz) * (bw[i + 2] - tz);
          if (d < bd) { bd = d; b2 = i; m2 = m; }
        }
      }
      wp = meshCache[m2].wp;
      return { x: wp[b2], y: wp[b2 + 1], z: wp[b2 + 2], bindX: -tx };
    }

    /* World positions + weld keys of every body vertex, so a brush dab
       doesn't redo the matrix maths for the whole mesh. */
    function buildMeshCache() {
      meshCache = [];
      if (!cloneGrp) return;
      cloneGrp.updateMatrixWorld(true);
      var v = new THREE.Vector3(), list = srcMeshes(), posed = posing() && poseGrp.children.length === list.length;
      list.forEach(function (o, k) {
        var pos = o.geometry.attributes.position, bw = new Float32Array(pos.count * 3), keys = new Array(pos.count);
        for (var i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          bw[i * 3] = v.x; bw[i * 3 + 1] = v.y; bw[i * 3 + 2] = v.z;
          keys[i] = LVS.AutoRigger.weldKey(v.x, v.y, v.z);
        }
        // the brush measures distance where the vertex is shown
        var wp = posed ? poseGrp.children[k].geometry.attributes.position.array : bw;
        meshCache.push({ wp: wp, bw: bw, keys: keys });
      });
    }

    function editTarget(b) {
      if (b >= 13 && b < EX0) return null;   // hands/feet are not painted
      if (b >= EX0) {
        var eb = extraBones[b - EX0];
        if (!eb) return null;
        if (!eb.amt) eb.amt = new Map();
        return eb;
      }
      if (!coreEdits[b]) coreEdits[b] = LVS.AutoRigger.newEdit();
      if (!coreEdits[b].amt) coreEdits[b].amt = new Map();
      return coreEdits[b];
    }

    // ---- undo: snapshots of every bone's painted edits ----
    function snapshot() {
      var AR = LVS.AutoRigger, core = {};
      Object.keys(coreEdits).forEach(function (k) { core[k] = AR.copyEdit(coreEdits[k]); });
      return {
        core: core, impact: Object.assign({}, coreImpact),
        extras: extraBones.map(function (eb) { return AR.copyEdit(eb); })
      };
    }
    function pushUndo() {
      editVer++;
      undoStack.push(snapshot());
      if (undoStack.length > 30) undoStack.shift();
      syncUndoBtn();
    }
    function undo() {
      editVer++;
      var sn = undoStack.pop();
      if (!sn) return;
      coreEdits = sn.core; coreImpact = sn.impact;
      sn.extras.forEach(function (ed, i) {
        var eb = extraBones[i];
        if (eb) { eb.paintedKeys = ed.paintedKeys; eb.erasedKeys = ed.erasedKeys; eb.amt = ed.amt; }
      });
      syncUndoBtn(); syncDrawerUI(); updateVisuals();
    }
    function syncUndoBtn() {
      var b = $("be-undo");
      if (b) { b.disabled = !undoStack.length; b.style.opacity = undoStack.length ? "1" : "0.45"; }
    }

    /* Soft brush. Within one stroke each vertex keeps the strongest dab it
       got (no build-up from going over the same spot), so Strength sets
       how far the stroke moves the weight: 100% at the centre owns the
       vertex outright, 50% moves it half way. With "Paint both sides" the
       same stroke lands on the mirror bone at the mirrored spot. */
    function beginStroke() {
      if (selBone < 0) selBone = 0;
      pushUndo();
      stroke = { mode: paintMode, state: new Map() };
    }
    function endStroke() { if (stroke) { stroke = null; editVer++; schedulePose(); } }

    function dab(cx, cy, cz, b) {
      var ed = editTarget(b);
      if (!ed) return;
      var st = stroke.state.get(ed);
      if (!st) { st = { base: new Map(), max: new Map() }; stroke.state.set(ed, st); }
      var AR = LVS.AutoRigger, r = brushR, r2 = r * r, erase = stroke.mode === "erase";
      for (var m = 0; m < meshCache.length; m++) {
        var wp = meshCache[m].wp, keys = meshCache[m].keys, n = keys.length;
        for (var i = 0; i < n; i++) {
          var dx = wp[i * 3] - cx, dy = wp[i * 3 + 1] - cy, dz = wp[i * 3 + 2] - cz;
          var d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > r2) continue;
          var t = 1 - d2 / r2, f = t * t * brushStr;
          var k = keys[i];
          if (!st.base.has(k)) st.base.set(k, AR.editAmt(ed, k));
          var prev = st.max.get(k) || 0;
          if (f <= prev) continue;
          st.max.set(k, f);
          var base = st.base.get(k), a;
          if (erase) { var bn = Math.min(base, 0); a = bn - f * (1 + bn); }
          else { var bp = Math.max(base, 0); a = bp + f * (1 - bp); }
          AR.setAmt(ed, k, a);
        }
      }
    }

    function paintAt(hit) {
      if (!hit || !cloneGrp || !paintMode || !stroke) return;
      var p = hit.point;
      dab(p.x, p.y, p.z, selBone);
      if (xMirror) {
        var mb = selBone < EX0 && LVS.AutoRigger.ALL_MIRROR[selBone] !== undefined ? LVS.AutoRigger.ALL_MIRROR[selBone] : selBone;
        if (posing()) {
          var mp = mirrorPosed(p);
          if (mp && Math.abs(mp.bindX) > brushR * 0.5) dab(mp.x, mp.y, mp.z, mb);
        } else if (Math.abs(p.x) > brushR * 0.5) dab(-p.x, p.y, p.z, mb);
      }
      requestVisuals();
    }
    function requestVisuals() {
      if (visPending) return;
      visPending = true;
      requestAnimationFrame(function () { visPending = false; updateVisuals(); });
    }

    function raycastStage(clientX, clientY) {
      var stg = $("rig-stage"), rc = stg.getBoundingClientRect();
      ptr.x = ((clientX - rc.left) / rc.width) * 2 - 1;
      ptr.y = -((clientY - rc.top) / rc.height) * 2 + 1;
      ray.setFromCamera(ptr, camera);
      var tgt = (step === 1 && cloneGrp) ? (posing() ? poseGrp : cloneGrp) : (poseRig ? poseRig.root : null);
      if (!tgt) return null;
      var hits = ray.intersectObject(tgt, true);
      for (var i = 0; i < hits.length; i++) if (!hits[i].object.userData.isWeightOverlay) return hits[i];
      return null;
    }

    var stg = $("rig-stage");
    var nav = LVS.StudioNav.create(stg, {
      yaw: 0, zoomMin: 0.5, zoomMax: 8,
      isActive: function () { return LVS.State.state.appMode === "rig"; },
      ignore: ".stage-bar-l,.stage-bar-r,.rig-pin",
      halfExtents: halfExtents,
      onChange: function () { updateFrustum(); syncViewBtns(); },
      // a press on the body with Paint/Erase on paints instead of orbiting
      claim: function (e) {
        if (step !== 1 || !paintMode) return false;
        var h = raycastStage(e.clientX, e.clientY);
        if (!h) return false;
        dragMode = "paint"; beginStroke(); paintAt(h); showBrush(h);
        return true;
      },
      onClaimCancel: function () { if (dragMode === "paint") { dragMode = null; endStroke(); brushRing.visible = false; } },
      onHover: function (e) {
        if (step === 1 && paintMode && !dragMode && e.pointerType === "mouse") showBrush(raycastStage(e.clientX, e.clientY));
      },
      onTap: function (e) {
        var h = raycastStage(e.clientX, e.clientY);
        if (!h) return;
        if (step === 1) {
          selBone = LVS.AutoRigger.pickBoneAtHit(toBindHit(h), joints, extraBones, coreImpact, coreEdits);
          syncDrawerUI(); updateVisuals();
        } else if (step === 2) {
          var b = LVS.AutoRigger.pickSkinnedBone(h);
          if (b >= 0) { rpSel = b; syncRestPoseUI(); updateVisuals(); }
        }
      }
    });
    function syncViewBtns() {
      document.querySelectorAll("[data-rv]").forEach(function (x) {
        var p = x.dataset.rp ? +x.dataset.rp : 0;
        x.classList.toggle("on", Math.abs(((nav.yaw - +x.dataset.rv) % 360 + 360) % 360) < 0.5 && Math.abs(nav.pitch - p) < 0.5);
      });
      var mv = $("rig-move"); if (mv) mv.classList.toggle("on", nav.move);
    }
    if (stg) {
      var hint = document.createElement("div");
      hint.className = "stage-hint";
      hint.textContent = "Drag: turn · Two fingers: zoom & move · Tap: pick part";
      stg.appendChild(hint);
      window.addEventListener("pointermove", function (e) {
        if (!dragMode || LVS.State.state.appMode !== "rig") return;
        if (dragMode === "paint") {
          var h = raycastStage(e.clientX, e.clientY);
          if (h) { paintAt(h); showBrush(h); }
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
            if (eb) {
              eb[sp[1]] = [pt.x, ny, pt.z];
              // a chain keeps its links joined: a tip carries its children's
              // roots, a chained root carries its parent's tip
              var ei2 = +sp[0];
              if (sp[1] === "tip") extraBones.forEach(function (c) { if (c.parentBone === EX0 + ei2) c.root = [pt.x, ny, pt.z]; });
              else if (eb.parentBone >= EX0 && extraBones[eb.parentBone - EX0]) {
                var pe = extraBones[eb.parentBone - EX0]; pe.tip = [pt.x, ny, pt.z];
                extraBones.forEach(function (c) { if (c !== eb && c.parentBone === eb.parentBone) c.root = [pt.x, ny, pt.z]; });
              }
            }
          }
          projectPins(); requestVisuals();
        }
      });
      window.addEventListener("pointerup", function (e) {
        if (dragMode === "paint") { endStroke(); if (e.pointerType !== "mouse") brushRing.visible = false; }
        dragMode = null; dragKey = null;
      });
      window.addEventListener("keydown", function (e) {
        if (LVS.State.state.appMode !== "rig") return;
        if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) { e.preventDefault(); undo(); }
      });
    }

    on("rig-tab-1", "click", function () { setStep(1); });
    on("rig-tab-2", "click", function () { setStep(2); });
    document.querySelectorAll("[data-rv]").forEach(function (b) {
      b.addEventListener("click", function () { nav.setView(+b.dataset.rv, b.dataset.rp ? +b.dataset.rp : 0); });
    });
    on("rig-zin", "click", function () { nav.zoomBy(1.25); });
    on("rig-zout", "click", function () { nav.zoomBy(1 / 1.25); });
    on("rig-zfit", "click", function () { nav.fit(); });
    on("rig-move", "click", function () {
      nav.move = !nav.move; syncViewBtns();
      if (nav.move && paintMode) { paintMode = null; brushRing.visible = false; syncDrawerUI(); }
    });
    on("rig-flip", "click", function () {
      flipped = !flipped;
      if (cloneGrp) { cloneGrp.rotation.y = flipped ? Math.PI : 0; cloneGrp.updateMatrixWorld(true); }
      buildMeshCache(); projectPins(); updateVisuals();
    });
    on("rig-auto", "click", function () { if (cloneGrp) { joints = LVS.AutoRigger.autoDetectJoints(cloneGrp); rebuildPins(); updateVisuals(); } });
    on("rig-mirror", "click", function () { mirror = !mirror; $("rig-mirror").className = "tbtn" + (mirror ? " on" : ""); $("rig-mirror").textContent = "🪞 Mirror L/R: " + (mirror ? "ON" : "OFF"); });
    on("rig-poseview", "click", function () {
      poseView = !poseView;
      $("rig-poseview").className = "tbtn" + (poseView ? " on" : "");
      $("rig-poseview").textContent = "🧍 Rest Pose View: " + (poseView ? "ON" : "OFF");
      if (!poseView) { if (poseTimer) { clearTimeout(poseTimer); poseTimer = 0; } if (poseGrp) poseGrp.visible = false; }
      applyPoseVisibility(); buildMeshCache(); projectPins(); updateVisuals();
      if (poseView) schedulePose(true);
      if (window.showToast) window.showToast(poseView ? "Painting on the rest pose · turn it off to move joints" : "Bind pose · drag the joint pins", 2200);
    });
    on("rig-show-parts", "click", function () { showParts = !showParts; $("rig-show-parts").className = "tbtn" + (showParts ? " on" : ""); $("rig-show-parts").textContent = "🎨 Show Parts: " + (showParts ? "ON" : "OFF"); updateVisuals(); });

    on("bone-drawer-toggle", "click", function (e) {
      e.stopPropagation();
      var col = $("bone-edit-drawer").classList.toggle("collapsed");
      $("bone-drawer-toggle").textContent = col ? "▲" : "▼";
      requestAnimationFrame(updateFrustum);
    });
    function setPaint(m) {
      if (selBone < 0) selBone = 0;
      paintMode = paintMode === m ? null : m;
      if (paintMode) { nav.move = false; syncViewBtns(); }
      brushRing.visible = false;
      syncDrawerUI(); updateVisuals();
      if (paintMode) window.showToast && window.showToast((paintMode === "paint" ? "Painting " : "Erasing ") + boneName(selBone) + " · drag on the body, two fingers to move the view");
    }
    function boneName(b) { return LVS.AutoRigger.boneName(b); }
    function boneOp(fn) {
      if (selBone < 0) selBone = 0;
      if (!cloneGrp) return;
      pushUndo();
      LVS.AutoRigger[fn](cloneGrp, selBone, joints, extraBones, coreImpact, coreEdits);
      updateVisuals();
    }
    on("be-paint", "click", function () { setPaint("paint"); });
    on("be-erase", "click", function () { setPaint("erase"); });
    on("be-flood", "click", function () { boneOp("floodBone"); });
    on("be-grow", "click", function () { boneOp("growBone"); });
    on("be-shrink", "click", function () { boneOp("shrinkBone"); });
    on("be-undo", "click", undo);
    on("be-xmirror", "click", function () {
      xMirror = !xMirror;
      $("be-xmirror").className = "tbtn" + (xMirror ? " on" : "");
      $("be-xmirror").textContent = "⇋ Paint both sides: " + (xMirror ? "ON" : "OFF");
    });
    on("be-str", "input", function (e) { brushStr = +e.target.value; $("be-str-val").textContent = Math.round(brushStr * 100) + "%"; });
    on("be-clear", "click", function () { if (selBone >= 0) { pushUndo(); LVS.AutoRigger.clearBone(selBone, extraBones, coreEdits); updateVisuals(); } });
    on("be-mirror", "click", function () {
      if (selBone < 0) return;
      pushUndo();
      selBone = LVS.AutoRigger.mirrorBone(selBone, extraBones, coreImpact, coreEdits);
      rebuildPins(); syncDrawerUI(); updateVisuals();
    });
    on("be-del", "click", function () {
      if (selBone >= EX0) {
        var gone = selBone, gp = extraBones[selBone - EX0].parentBone;
        extraBones.splice(selBone - EX0, 1);
        // links of a chain move up to the deleted bone's parent
        extraBones.forEach(function (c) {
          if (c.parentBone === gone) c.parentBone = gp;
          else if (c.parentBone > gone) c.parentBone--;
        });
        selBone = selBone - 1 >= EX0 ? selBone - 1 : -1;
        rebuildPins(); syncDrawerUI(); updateVisuals();
      }
    });
    function setDrawerImpact(v) {
      if (selBone < 0) selBone = 0;
      if (selBone >= EX0 && extraBones[selBone - EX0]) extraBones[selBone - EX0].impactRadius = Math.max(0.02, Math.min(0.24, v));
      else if (selBone < 13) coreImpact[selBone] = Math.max(0.35, Math.min(1.80, v));
      syncDrawerUI(); updateVisuals();
    }
    on("be-imp", "input", function (e) { setDrawerImpact(+e.target.value); });
    on("be-imp-minus", "click", function () { setDrawerImpact(+$("be-imp").value - (+$("be-imp").step)); });
    on("be-imp-plus", "click", function () { setDrawerImpact(+$("be-imp").value + (+$("be-imp").step)); });
    on("be-brush", "input", function (e) { brushR = +e.target.value; $("be-brush-val").textContent = brushR.toFixed(2) + "m"; if (brushRing.visible) brushRing.scale.setScalar(brushR); });
    on("be-sway", "input", function (e) {
      if (selBone >= EX0 && extraBones[selBone - EX0]) {
        extraBones[selBone - EX0].sway = +e.target.value;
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
      var pBone = (selBone >= 0 && selBone < 13) ? selBone : 0, par = selBone >= EX0 ? extraBones[selBone - EX0] : null;
      if (par) {
        // an extra bone is selected: the new one carries on from its tip,
        // the next link of a chain (bending the first moves the rest)
        var dx = par.tip[0] - par.root[0], dy = par.tip[1] - par.root[1], dz = par.tip[2] - par.root[2];
        var dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.12, k = Math.max(0.05, dl * 0.8) / dl;
        r = par.tip.slice(); t = [r[0] + dx * k, r[1] + dy * k, r[2] + dz * k];
        pBone = selBone;
      }
      extraBones.push({
        root: r, tip: t, parentBone: pBone,
        impactRadius: par ? par.impactRadius : 0.085, brushRadius: 0.036, sway: par ? par.sway : 0.35,
        paintedKeys: new Set(), erasedKeys: new Set(), amt: new Map()
      });
      selBone = EX0 + extraBones.length - 1;
      $("bone-edit-drawer").classList.remove("collapsed");
      $("bone-drawer-toggle").textContent = "▼";
      rebuildPins(); syncDrawerUI(); updateVisuals();
    });

    // sliders work in each part's own axes (bend / twist / side, m: 2); a
    // part saved with the old fixed axes starts again from zero when edited
    function rpEntry(k) {
      var e = restPose[k];
      if (!e || e.m !== 2) e = restPose[k] = { rx: 0, ry: 0, rz: 0, m: 2 };
      return e;
    }
    function setRP(axis, val) {
      rpEntry(rpSel)[axis] = val;
      RP_MIRROR = RP_MIRROR || LVS.AutoRigger.ALL_MIRROR;
      if (rpMirror && RP_MIRROR[rpSel] !== undefined) {
        // bend and side are measured outwards/forwards on both sides, so they
        // copy across; a twist turns the other way on the other side
        rpEntry(RP_MIRROR[rpSel])[axis] = axis === "ry" ? -val : val;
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
      clearPoseGrp();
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
          paintedKeys: new Set(eb.paintedKeys || []), erasedKeys: new Set(eb.erasedKeys || []),
          amt: new Map(eb.amt || [])
        };
      }) : [];
      coreImpact = existing && existing.coreImpact ? Object.assign({}, existing.coreImpact) : {};
      coreEdits = {};
      if (existing && existing.coreEdits) {
        Object.keys(existing.coreEdits).forEach(function (k) {
          var ed = existing.coreEdits[k];
          if (ed) coreEdits[k] = LVS.AutoRigger.copyEdit(ed);
        });
      }
      restPose = existing && existing.restPose ? JSON.parse(JSON.stringify(existing.restPose)) : {};
      flipped = !!(existing && existing.flipped);
      cloneGrp.rotation.y = flipped ? Math.PI : 0;
      selBone = -1; paintMode = null; undoStack = []; stroke = null;
      cloneGrp.updateMatrixWorld(true);
      natReg(); buildMeshCache(); syncUndoBtn();
      nav.yaw = 0; nav.pitch = 0; nav.move = false; nav.zoom = 1; nav.panX = 0; nav.panY = 0;
      LVS.State.setMode("rig");
      syncViewBtns();
      rebuildPins();
      setStep(startStep || 1);
    }

    return { scene: scene, camera: camera, open: open, updateFrustum: updateFrustum, release: release };
  }

  return { create: create };
})();
  
