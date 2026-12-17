/* One-off asset step: Naina (her 40s) and Zara (her 20s), two women made with a "SmartRig"
   skeleton, into the game's people (assets/people/women).

   node tools/prepare-women.mjs <folder with the *_lite_v3.glb files>

   - Bones: Bone_000 … Bone_052 get the Mixamo names the game reads (Hips, Spine, LeftArm,
     LeftHandIndex1 …), so the native-skeleton path (js/08c-nativeanim.js) binds the body, its
     own skin weights and its 75 clips, and the Rig / Rest / Key / Action studios see the bones.
   - Every bone of the body's rig is kept (the 53 Bone_ bones, Pelvis and the 17 SKC_ controller
     bones). Only the genital rig under the pelvis is not taken (it is not offered for posing):
     its skin weights go to the nearest kept bone (the hips), so the body looks the same at rest.
     The genital anatomy itself is kept as part of the body, at rest ("SkinGenital", covered with
     "SkinGroin" whenever she wears a bottom); its shape keys (VA_*) are not taken.
   - Shape keys: the face's 59 (expressions, visemes, blinks) and the eyes' 4 stay. They move
     only the head, so the skin is split: the head's part carries the keys (a separate "Face"
     mesh), "Breath" also has the chest's part ("Chest", that one key), the rest of the body none
     (a morph texture for the whole body would not fit a phone). The clips' key tracks follow.
   - Hair: each hairstyle (bun, ponytail, open) becomes its own small file, skinned to the same
     bones, put on at run time (js/05h-women.js).
   - Textures: 2048 px at most (1024 for hair), WebP. */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune, textureCompress, sparse } from "@gltf-transform/functions";
import sharp from "sharp";

const SRC = process.argv[2];
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../assets/people/women");
fs.mkdirSync(OUT, { recursive: true });

// SmartRig bone -> Mixamo name (the same skeleton in both models; the model faces +z, so its
// left side is +x: checked below)
const NAMES = {
  Bone_000: "Hips", Bone_004: "LowerSpine", Bone_003: "Spine", Bone_002: "Spine1", Bone_001: "Spine2",
  Bone_022: "Neck", Bone_021: "Head",
  Bone_020: "LeftShoulder", Bone_019: "LeftArm", Bone_018: "LeftForeArm", Bone_017: "LeftHand",
  Bone_016: "RightShoulder", Bone_015: "RightArm", Bone_014: "RightForeArm", Bone_013: "RightHand",
  Bone_008: "LeftUpLeg", Bone_007: "LeftLeg", Bone_006: "LeftFoot", Bone_005: "LeftToeBase",
  Bone_012: "RightUpLeg", Bone_011: "RightLeg", Bone_010: "RightFoot", Bone_009: "RightToeBase"
};
function fingers(first, hand) {      // five chains of three, in the file's order: middle, index, ring, little, thumb
  ["Middle", "Index", "Ring", "Pinky", "Thumb"].forEach((f, c) => {
    for (let k = 0; k < 3; k++) NAMES["Bone_" + String(first + c * 3 + (2 - k)).padStart(3, "0")] = hand + "Hand" + f + (k + 1);
  });
}
fingers(23, "Right"); fingers(38, "Left");

const DROP_KEYS = (n) => /^VA_/.test(n);
const KEEP_BONE = (n) => /^(Bone_\d{3}|SKC_\d+|Pelvis)$/.test(n.getName());

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const quiet = { debug() {}, info() {}, warn() {}, error: console.error };

function worldPos(node) { const m = node.getWorldMatrix(); return [m[12], m[13], m[14]]; }

// fold every joint not kept into its nearest kept ancestor; rebuild the skin with the kept ones
function foldSkin(doc, skin, keep) {
  const joints = skin.listJoints(), ibm = skin.getInverseBindMatrices().getArray();
  const keptNodes = joints.filter(keep), newIdx = new Map(keptNodes.map((n, i) => [n, i]));
  const remap = joints.map((n) => {
    let p = n; while (p && !newIdx.has(p)) p = p.getParentNode();
    if (!p) throw new Error("no kept ancestor for " + n.getName());
    return newIdx.get(p);
  });
  const newIbm = new Float32Array(keptNodes.length * 16);
  keptNodes.forEach((n, i) => { const o = joints.indexOf(n); newIbm.set(ibm.subarray(o * 16, o * 16 + 16), i * 16); });
  doc.getRoot().listMeshes().forEach((mesh) => mesh.listPrimitives().forEach((prim) => {
    const J = prim.getAttribute("JOINTS_0"), W = prim.getAttribute("WEIGHTS_0"); if (!J || !W) return;
    if (prim.getAttribute("JOINTS_1")) throw new Error("JOINTS_1 not handled");
    const ja = J.getArray(), wa = W.getArray(), wn = W.getNormalized(), wmax = wa instanceof Uint8Array ? 255 : wa instanceof Uint16Array ? 65535 : 1;
    const n = J.getCount(), NJ = new Uint16Array(n * 4), NW = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) {
      const acc = new Map();
      for (let k = 0; k < 4; k++) { const w = wa[v * 4 + k] / (wn ? wmax : 1); if (w > 0) { const g = remap[ja[v * 4 + k]]; acc.set(g, (acc.get(g) || 0) + w); } }
      const ks = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4); let tot = 0; ks.forEach((e) => { tot += e[1]; });
      if (!ks.length) { ks.push([0, 1]); tot = 1; }
      ks.forEach((e, s) => { NJ[v * 4 + s] = e[0]; NW[v * 4 + s] = e[1] / tot; });
    }
    J.setArray(NJ); W.setArray(NW).setNormalized(false);
  }));
  joints.forEach((n) => { if (!newIdx.has(n)) skin.removeJoint(n); });
  skin.getInverseBindMatrices().setArray(newIbm);
}

function rename(doc) {
  doc.getRoot().listNodes().forEach((n) => { const m = NAMES[n.getName()]; if (m) n.setName(m); });
}
// the pelvis' anatomical helpers and the shape-key controller bones go (after their weights moved)
function dropHelpers(doc) {
  const root = doc.getRoot(), gone = new Set();
  root.listNodes().forEach((n) => {
    if (n.getName() === "Pelvis") n.listChildren().forEach((ch) => ch.traverse((c) => gone.add(c)));
  });
  root.listAnimations().forEach((a) => a.listChannels().forEach((ch) => {
    if (gone.has(ch.getTargetNode())) { const s = ch.getSampler(); ch.dispose(); if (s && !s.listParents().some((p) => p.propertyType === "AnimationChannel")) s.dispose(); }
  }));
  gone.forEach((n) => n.dispose());
  return gone;
}

function copyAttr(doc, buf, src, verts) {
  const ia = src.getArray(), sz = src.getElementSize(), out = new ia.constructor(verts.length * sz);
  verts.forEach((v, i) => { for (let k = 0; k < sz; k++) out[i * sz + k] = ia[v * sz + k]; });
  return doc.createAccessor().setType(src.getType()).setArray(out).setNormalized(src.getNormalized()).setBuffer(buf);
}
// a primitive's triangles where `pick` holds for some corner, as a new primitive (with its targets)
function subPrim(doc, buf, prim, triPick, withTargets, keepT) {
  const idx = prim.getIndices().getArray(), map = new Map(), verts = [], ni = [];
  for (let t = 0; t < idx.length; t += 3) {
    if (!triPick(idx[t], idx[t + 1], idx[t + 2])) continue;
    for (let k = 0; k < 3; k++) { const v = idx[t + k]; let m = map.get(v); if (m === undefined) { m = verts.length; map.set(v, m); verts.push(v); } ni.push(m); }
  }
  if (!ni.length) return null;
  const p = doc.createPrimitive().setMaterial(prim.getMaterial()).setMode(prim.getMode())
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(verts.length > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)).setBuffer(buf));
  prim.listSemantics().forEach((s) => p.setAttribute(s, copyAttr(doc, buf, prim.getAttribute(s), verts)));
  if (withTargets) prim.listTargets().forEach((t, ti) => {
    if (!keepT[ti]) return;
    const nt = doc.createPrimitiveTarget();
    t.listSemantics().forEach((s) => nt.setAttribute(s, copyAttr(doc, buf, t.getAttribute(s), verts)));
    p.addTarget(nt);
  });
  return p;
}

async function body(file, who) {
  const doc = await io.read(file); doc.setLogger(quiet);
  const root = doc.getRoot(), buf = root.listBuffers()[0], skin = root.listSkins()[0];
  foldSkin(doc, skin, KEEP_BONE);
  rename(doc);
  dropHelpers(doc);
  // sides: the model faces +z, its left hand at +x
  const byName = Object.fromEntries(root.listNodes().map((n) => [n.getName(), n]));
  const L = worldPos(byName.LeftHand), R = worldPos(byName.RightHand), Lf = worldPos(byName.LeftFoot), I = worldPos(byName.LeftHandIndex1), P = worldPos(byName.LeftHandPinky1);
  if (!(L[0] > 0.2 && R[0] < -0.2 && Lf[0] > 0)) throw new Error(who + ": sides are not as expected");
  if (!(I[2] > P[2])) throw new Error(who + ": finger order is not as expected");

  // the body (the genital anatomy kept at rest, in "SkinGenital"): split the skin into head (with the face keys) and the rest
  const bodyNode = root.listNodes().find((n) => n.getMesh() && n.getMesh().getName() === "Body");
  const bmesh = bodyNode.getMesh(), names = (bmesh.getExtras().targetNames || []).slice();
  const keepT = names.map((n) => !DROP_KEYS(n)), faceNames = names.filter((n, i) => keepT[i]);
  const breathI = names.indexOf("Breath"), faceRegionT = keepT.map((k, i) => k && i !== breathI);
  const chestMesh = doc.createMesh("Chest").setExtras({ targetNames: ["Breath"] }).setWeights([0]);
  const faceMesh = doc.createMesh("Face").setExtras({ targetNames: faceNames }).setWeights(faceNames.map(() => 0));
  const restMesh = doc.createMesh("Body");
  bmesh.listPrimitives().forEach((prim) => {
    const mat = prim.getMaterial() ? prim.getMaterial().getName() : "";
    const nv = prim.getAttribute("POSITION").getCount(), moved = new Uint8Array(nv), breath = new Uint8Array(nv);
    prim.listTargets().forEach((t, ti) => {
      if (!keepT[ti]) return;
      const d = t.getAttribute("POSITION").getArray(), into = ti === breathI ? breath : moved;
      for (let v = 0; v < nv; v++) if (Math.abs(d[v * 3]) > 1e-6 || Math.abs(d[v * 3 + 1]) > 1e-6 || Math.abs(d[v * 3 + 2]) > 1e-6) into[v] = 1;
    });
    const any = (a, b, c) => moved[a] || moved[b] || moved[c], br = (a, b, c) => breath[a] || breath[b] || breath[c];
    const onlyB = names.map((n, i) => i === breathI);
    const f = subPrim(doc, buf, prim, any, true, keepT);
    const c = breathI >= 0 ? subPrim(doc, buf, prim, (a, b, cc) => !any(a, b, cc) && br(a, b, cc), true, onlyB) : null;
    const r = subPrim(doc, buf, prim, (a, b, cc) => !any(a, b, cc) && !(breathI >= 0 && br(a, b, cc)), false, keepT);
    if (f) faceMesh.addPrimitive(f);
    if (c) chestMesh.addPrimitive(c);
    if (r) restMesh.addPrimitive(r);
  });
  bodyNode.setMesh(restMesh);
  // the game's names for the materials: the body's skin is "Skin" (the wardrobe dresses it, the
  // crowd tints it), the head's part of it its own copy "SkinFace" (tinted alike), the groin "SkinGroin"
  const skinM = restMesh.listPrimitives().map((p) => p.getMaterial()).find((m) => m && m.getName() === "model");
  if (skinM) {
    const faceSkin = skinM.clone().setName("SkinFace");
    faceMesh.listPrimitives().forEach((p) => { if (p.getMaterial() === skinM) p.setMaterial(faceSkin); });
    const chestSkin = skinM.clone().setName("SkinChest");
    chestMesh.listPrimitives().forEach((p) => { if (p.getMaterial() === skinM) p.setMaterial(chestSkin); });
    skinM.setName("Skin");
  }
  root.listMaterials().forEach((m) => { if (m.getName() === "groin_skin") m.setName("SkinGroin"); if (m.getName() === "genital_va") m.setName("SkinGenital"); if (m.getName() === "face_parts") m.setName("FaceParts"); });
  const faceNode = doc.createNode("Face").setMesh(faceMesh).setSkin(skin).setTranslation(bodyNode.getTranslation()).setRotation(bodyNode.getRotation()).setScale(bodyNode.getScale());
  const chestNode = doc.createNode("Chest").setMesh(chestMesh).setSkin(skin).setTranslation(bodyNode.getTranslation()).setRotation(bodyNode.getRotation()).setScale(bodyNode.getScale());
  [faceNode, chestNode].forEach((nd) => { bodyNode.getParentNode() ? bodyNode.getParentNode().addChild(nd) : root.listScenes()[0].addChild(nd); });
  // the clips' shape-key tracks: from the old body to the face, the kept keys only
  root.listAnimations().forEach((a) => a.listChannels().forEach((ch) => {
    if (ch.getTargetNode() !== bodyNode || ch.getTargetPath() !== "weights") return;
    const s = ch.getSampler(), o = s.getOutput(), oa = o.getArray(), nk = names.length, frames = oa.length / nk;
    const na = new Float32Array(frames * faceNames.length);
    for (let fr = 0; fr < frames; fr++) { let c = 0; for (let k = 0; k < nk; k++) if (keepT[k]) na[fr * faceNames.length + c++] = oa[fr * nk + k]; }
    s.setOutput(doc.createAccessor().setType("SCALAR").setArray(na).setBuffer(buf));
    ch.setTargetNode(faceNode);
    if (breathI >= 0 && chestMesh.listPrimitives().length) {     // the chest's one key, Breath, on its own track
      const nb = new Float32Array(frames); for (let fr = 0; fr < frames; fr++) nb[fr] = oa[fr * nk + breathI];
      const s2 = doc.createAnimationSampler().setInput(s.getInput()).setInterpolation(s.getInterpolation())
        .setOutput(doc.createAccessor().setType("SCALAR").setArray(nb).setBuffer(buf));
      a.addSampler(s2).addChannel(doc.createAnimationChannel().setTargetNode(chestNode).setTargetPath("weights").setSampler(s2));
    }
  }));
  bmesh.dispose();
  // hair is its own file
  await doc.transform(prune({ keepLeaves: false }), sparse({ ratio: 1 / 3 }),
    textureCompress({ encoder: sharp, targetFormat: "webp", quality: 88, resize: [2048, 2048] }));
  const out = path.join(OUT, who + ".glb");
  await io.write(out, doc);
  const nb = root.listSkins()[0].listJoints().length;
  console.log(who + ": " + nb + " bones, " + faceNames.length + " keys on the face (incl. Breath), chest " + chestMesh.listPrimitives().length + " parts, " + root.listAnimations().length + " clips -> " + (fs.statSync(out).size / 1048576).toFixed(1) + " MB");
}

async function hair(file, who, style) {
  const doc = await io.read(file); doc.setLogger(quiet);
  const root = doc.getRoot(), skin = root.listSkins()[0];
  foldSkin(doc, skin, KEEP_BONE);
  rename(doc);
  dropHelpers(doc);
  root.listAnimations().forEach((a) => a.dispose());
  root.listNodes().forEach((n) => { const m = n.getMesh(); if (m && !/^Hair/.test(m.getName())) { n.setMesh(null); m.dispose(); } });
  root.listMaterials().forEach((m) => { if (/^hair_tie/.test(m.getName())) m.setName("HairTie"); else if (/^hair/.test(m.getName())) m.setName("Hair"); });
  await doc.transform(prune({ keepLeaves: false }), textureCompress({ encoder: sharp, targetFormat: "webp", quality: 88, resize: [1024, 1024] }));
  const out = path.join(OUT, who + "_hair_" + style + ".glb");
  await io.write(out, doc);
  console.log("  " + path.basename(out) + " " + (fs.statSync(out).size / 1048576).toFixed(2) + " MB");
}

const files = fs.readdirSync(SRC).filter((f) => /_lite_v3\.glb$/.test(f));
for (const who of ["Naina", "Zara"]) {
  const mine = files.filter((f) => f.includes(who + "_"));
  const bald = mine.find((f) => /_bald_/.test(f));
  await body(path.join(SRC, bald), who.toLowerCase());
  for (const [style, re] of [["bun", /_bun_/], ["ponytail", /_ponytail_/], ["open", /_open_hair_/]]) {
    const f = mine.find((x) => re.test(x)); if (f) await hair(path.join(SRC, f), who.toLowerCase(), style);
  }
}
