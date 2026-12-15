/* three.js comes from npm now (bundled with the game, no CDN at start-up).
   The game's modules use the global THREE, as they always have: a copy of
   the three.js module (the module itself can't be added to) with the
   GLTF loader and SkeletonUtils on it. The FBX loader is fetched only when
   a .fbx file is opened (LVS.ensureFBXLoader in src/main.js). */
import * as THREE_MODULE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SkeletonUtils } from "three/examples/jsm/utils/SkeletonUtils.js";

const THREE = Object.assign({}, THREE_MODULE);
THREE.GLTFLoader = GLTFLoader;
THREE.SkeletonUtils = SkeletonUtils;
window.THREE = THREE;
