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
class LVSGLTFLoader extends GLTFLoader {
  constructor(manager) { super(manager); this.setMeshoptDecoder(MeshoptDecoder); }
}

const THREE = Object.assign({}, THREE_MODULE);
THREE.GLTFLoader = LVSGLTFLoader;
THREE.SkeletonUtils = SkeletonUtils;
THREE.BufferGeometryUtils = BufferGeometryUtils;
THREE.ColorManagement.enabled = false;
window.THREE = THREE;
