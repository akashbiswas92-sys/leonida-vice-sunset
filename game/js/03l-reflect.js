/* =====================================================================
   🪞 Reflections: glass that shows the street, and real mirrors.
   - Reflective glass (🏗 World Studio → ✨ Glass & mirrors: Off / Soft /
     Sharp): a cube camera near you photographs the surroundings every few
     frames and every glass surface (the city's windows and shopfronts, the
     window panes of js/03k-doors.js, glass towers, and anything you mark
     🪞 Reflective) shows it. Off costs nothing; Sharp costs most.
   - Mirrors: a 🪞 Wall mirror or 🪞 Tall mirror placed in World Studio is a
     true planar mirror. It renders the scene from the mirror image of the
     camera, only while it is near you and facing you.
   ===================================================================== */
LVS.Reflect = (function () {
  var st = null, mode = "off", cube = null, cubeRT = null, frame = 0, mats = [], mirrors = [], scanT = 0;
  var MODES = { off: { size: 0 }, soft: { size: 128, every: 12 }, sharp: { size: 256, every: 4 } };
  try { mode = localStorage.getItem("lvs-reflect") || "off"; } catch (e) {}
  if (!MODES[mode]) mode = "off";

  function isGlass(m) {
    if (!m || !m.isMaterial) return false;
    if (m.userData && m.userData.reflect) return true;
    var n = (m.name || "").toLowerCase();
    return /glass|window|mirror|chrome/.test(n) || (m.transparent && m.opacity < 0.75 && (m.metalness || 0) > 0.3);
  }
  // every glass material in the world gets the street to reflect
  function scan() {
    if (!st || !st.scene) return;
    var seen = new Set(mats);
    st.scene.traverse(function (o) {
      if (!o.isMesh) return;
      var list = Array.isArray(o.material) ? o.material : [o.material];
      list.forEach(function (m) {
        if (!m || seen.has(m)) return;
        if (o.userData.glass || isGlass(m) || (m.userData && m.userData.mk === "glass")) { seen.add(m); mats.push(m); m.userData.envWas = m.envMap || null; apply(m); }
      });
    });
  }
  function apply(m) {
    var on = mode !== "off" && cubeRT;
    m.envMap = on ? cubeRT.texture : (m.userData.envWas || null);
    if (on) { m.envMapIntensity = m.userData.reflect ? 1.6 : 1.15; if (m.roughness !== undefined) m.roughness = Math.min(m.roughness, m.userData.reflect ? 0.02 : 0.08); }
    m.needsUpdate = true;
  }
  function setMode(m) {
    if (!MODES[m]) return;
    mode = m; try { localStorage.setItem("lvs-reflect", m); } catch (e) {}
    if (cubeRT) { cubeRT.dispose(); cubeRT = null; cube = null; }
    if (m !== "off") {
      cubeRT = new THREE.WebGLCubeRenderTarget(MODES[m].size, { format: THREE.RGBFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      if (THREE.sRGBEncoding) cubeRT.texture.encoding = THREE.sRGBEncoding;
      cube = new THREE.CubeCamera(0.5, 600, cubeRT);
      st.scene.add(cube);
      frame = 0;
    }
    scan(); mats.forEach(apply);
  }
  // 🪞 mark one object's materials as a mirror-like reflector (World Studio "Reflective")
  function markReflective(obj, on) {
    obj.traverse(function (o) {
      if (!o.isMesh) return;
      var list = Array.isArray(o.material) ? o.material : [o.material];
      var out = list.map(function (m) {
        if (!m) return m;
        if (on && !m.userData.reflectCopy) { m = m.clone(); m.userData = Object.assign({}, m.userData, { reflect: true, reflectCopy: true }); m.metalness = 0.9; m.roughness = 0.04; }
        else if (!on && m.userData.reflectCopy) { m.userData.reflect = false; m.metalness = 0.1; m.roughness = 0.6; m.envMap = null; m.needsUpdate = true; }
        return m;
      });
      o.material = Array.isArray(o.material) ? out : out[0];
    });
    mats = mats.filter(function (m) { return m.userData && (m.userData.reflect || !m.userData.reflectCopy); });
    scan();
  }

  /* ---------- planar mirrors (the classic reflector) ---------- */
  var VS = "uniform mat4 tMat; varying vec4 vUv; void main(){ vUv = tMat * vec4(position,1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }";
  var FS = "uniform sampler2D tex; uniform vec3 tint; varying vec4 vUv; void main(){ vec4 c = texture2DProj(tex, vUv); gl_FragColor = vec4(c.rgb * tint, 1.0); }";
  function makeMirror(w, h) {
    var rt = new THREE.WebGLRenderTarget(512, 512 * h / w | 0 || 512);
    var mat = new THREE.ShaderMaterial({ uniforms: { tex: { value: rt.texture }, tMat: { value: new THREE.Matrix4() }, tint: { value: new THREE.Color(0.92, 0.95, 0.97) } }, vertexShader: VS, fragmentShader: FS });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.userData.mirror = { rt: rt, cam: new THREE.PerspectiveCamera() };
    mirrors.push(mesh);
    return mesh;
  }
  var N, P, C, V, T, Q, plane, clipP, q4, tmpM, rot;
  function renderMirror(mesh) {
    var md = mesh.userData.mirror, cam = st.camera, R = st.renderer;
    if (!N) { N = new THREE.Vector3(); P = new THREE.Vector3(); C = new THREE.Vector3(); V = new THREE.Vector3(); T = new THREE.Vector3(); Q = new THREE.Vector3(); plane = new THREE.Plane(); clipP = new THREE.Vector4(); q4 = new THREE.Vector4(); tmpM = new THREE.Matrix4(); rot = new THREE.Matrix4(); }
    P.setFromMatrixPosition(mesh.matrixWorld); C.setFromMatrixPosition(cam.matrixWorld);
    rot.extractRotation(mesh.matrixWorld); N.set(0, 0, 1).applyMatrix4(rot);
    V.subVectors(P, C); if (V.dot(N) > 0) return;                 // seen from behind
    V.reflect(N).negate().add(P);
    rot.extractRotation(cam.matrixWorld); Q.set(0, 0, -1).applyMatrix4(rot).add(C);
    T.subVectors(P, Q).reflect(N).negate().add(P);
    var vc = md.cam;
    vc.position.copy(V); vc.up.set(0, 1, 0).applyMatrix4(rot).reflect(N); vc.lookAt(T);
    vc.far = cam.far; vc.near = cam.near; vc.fov = cam.fov; vc.aspect = cam.aspect;
    vc.updateMatrixWorld(); vc.projectionMatrix.copy(cam.projectionMatrix);
    mesh.material.uniforms.tMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse).multiply(mesh.matrixWorld);
    // an oblique near plane: nothing behind the mirror shows in it
    plane.setFromNormalAndCoplanarPoint(N, P); plane.applyMatrix4(vc.matrixWorldInverse);
    clipP.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    var pm = vc.projectionMatrix, e = pm.elements;
    q4.x = (Math.sign(clipP.x) + e[8]) / e[0]; q4.y = (Math.sign(clipP.y) + e[9]) / e[5]; q4.z = -1; q4.w = (1 + e[10]) / e[14];
    clipP.multiplyScalar(2 / clipP.dot(q4));
    e[2] = clipP.x; e[6] = clipP.y; e[10] = clipP.z + 1; e[14] = clipP.w;
    mesh.visible = false;
    var was = R.getRenderTarget(), xr = R.xr && R.xr.enabled, sh = R.shadowMap.autoUpdate;
    if (R.xr) R.xr.enabled = false; R.shadowMap.autoUpdate = false;
    R.setRenderTarget(md.rt); R.state.buffers.depth.setMask(true); if (R.autoClear === false) R.clear();
    R.render(st.scene, vc);
    if (R.xr) R.xr.enabled = xr; R.shadowMap.autoUpdate = sh; R.setRenderTarget(was);
    mesh.visible = true;
  }

  function update(dt) {
    if (!st || !st.scene) return;
    scanT -= dt; if (scanT <= 0 && mode !== "off") { scanT = 4; scan(); }
    var p = st.player, cx = st.camera ? st.camera.position.x : p.x, cz = st.camera ? st.camera.position.z : p.z;
    if (cube && mode !== "off" && ++frame % MODES[mode].every === 1) {
      cube.position.set(cx, (p.y || 0) + 2.2, cz);
      // the glass doesn't photograph itself
      var hid = []; mirrors.forEach(function (m) { if (m.visible) { m.visible = false; hid.push(m); } });
      cube.update(st.renderer, st.scene);
      hid.forEach(function (m) { m.visible = true; });
    }
    // mirrors near you
    mirrors = mirrors.filter(function (m) { return !!m.parent; });
    mirrors.forEach(function (m) {
      if (!m.visible) return;
      m.getWorldPosition(m.userData.mirror.cam.position);
      var d = m.userData.mirror.cam.position.distanceTo(st.camera.position);
      if (d < 30) renderMirror(m);
    });
  }
  function init(state) { st = state; if (mode !== "off") setTimeout(function () { setMode(mode); }, 1500); }
  return { init: init, update: update, setMode: setMode, mode: function () { return mode; }, MODES: MODES, makeMirror: makeMirror, markReflective: markReflective, scan: scan };
})();
