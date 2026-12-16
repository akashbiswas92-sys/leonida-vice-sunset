/* three.js comes from npm (bundled with the game, no CDN at start-up).
   The game's modules use the global THREE, as they always have: a copy of
   the three.js module (the module itself can't be added to) with the
   GLTF loader and SkeletonUtils on it. The FBX loader is fetched only when
   a .fbx file is opened (LVS.ensureFBXLoader in src/main.js).

   Upgraded from r128 to r187. What changed for the game:
   - textures: .encoding = sRGBEncoding  ->  .colorSpace = SRGBColorSpace
   - lights are in physical units: every intensity is × π (same look as before)
   - colours given as hex (material.color, vertex colours) stay as they were
     in r128: ColorManagement is off, the game converts where it means to
   - SkinnedMesh.boneTransform -> applyBoneTransform */
import * as THREE_MODULE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import * as BufferGeometryUtils from "three/addons/utils/BufferGeometryUtils.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

/* Every GLTF loader in the game reads meshopt-compressed models (the build
   compresses assets/*.glb, tools/compress-assets.mjs) as well as plain ones. */
/* A model asked for twice (the city's trees and the seafront's trees are the same
   tree.glb) is downloaded once: the file is kept for a minute after the last ask,
   and each ask gets its own copy parsed from it. */
const shared = new Map();
const KEEP_MS = 60000;
class LVSGLTFLoader extends GLTFLoader {
  constructor(manager) { super(manager); this.setMeshoptDecoder(MeshoptDecoder); }
  load(url, onLoad, onProgress, onError) {
    if (typeof url !== "string" || /^(blob|data):/.test(url) || this.path || typeof fetch !== "function") return super.load(url, onLoad, onProgress, onError);
    const abs = new URL(url, document.baseURI).href;
    let e = shared.get(abs);
    if (!e) {
      e = { p: fetch(abs).then((r) => { if (!r.ok) throw new Error(r.status + " " + url); return r.arrayBuffer(); }) };
      shared.set(abs, e);
    }
    clearTimeout(e.timer);
    e.timer = setTimeout(() => shared.delete(abs), KEEP_MS);
    const dir = this.resourcePath || abs.slice(0, abs.lastIndexOf("/") + 1);
    const fail = (err) => { if (onError) onError(err); else console.error(err); };
    this.manager.itemStart(abs);
    e.p.then((buf) => {
      try { this.parse(buf, dir, (g) => { onLoad(g); this.manager.itemEnd(abs); }, (err) => { fail(err); this.manager.itemError(abs); this.manager.itemEnd(abs); }); }
      catch (err) { fail(err); this.manager.itemError(abs); this.manager.itemEnd(abs); }
    }, (err) => { shared.delete(abs); fail(err); this.manager.itemError(abs); this.manager.itemEnd(abs); });
  }
}

/* How many models and textures are still on their way (the title screen waits for none, js/12-main.js) */
let busyLoads = 0;
{
  const LM = THREE_MODULE.DefaultLoadingManager, start = LM.itemStart, end = LM.itemEnd;
  LM.itemStart = function (u) { busyLoads++; return start.call(LM, u); };
  LM.itemEnd = function (u) { busyLoads = Math.max(0, busyLoads - 1); return end.call(LM, u); };
}
window.LVSLoading = () => busyLoads;

const THREE = Object.assign({}, THREE_MODULE);
THREE.GLTFLoader = LVSGLTFLoader;
THREE.SkeletonUtils = SkeletonUtils;
THREE.BufferGeometryUtils = BufferGeometryUtils;
THREE.ColorManagement.enabled = false;
window.THREE = THREE;

/* The mesh simplifier (meshoptimizer), fetched only when it's first wanted: it makes the
   simpler far-away versions of the crowd's people (js/06-pedestrians.js). */
let simp = null;
window.LVSSimplifier = function () {
  if (!simp) simp = import("meshoptimizer/simplifier").then((m) => m.MeshoptSimplifier.ready.then(() => m.MeshoptSimplifier));
  return simp;
};

