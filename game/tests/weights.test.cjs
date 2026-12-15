/* Regression test for LVS.AutoRigger.computeCoreWeights.
   Run with: node tests/weights.test.js (from the game/ folder)
   Samples vertices on a normalized 1.75 m humanoid in a T-pose and in an
   arms-down pose and asserts each lands on the anatomically correct bone. */
"use strict";
var fs = require("fs");
var path = require("path");

global.LVS = {};
global.THREE = {}; // the pure-math weight functions never touch THREE
/* eslint-disable no-eval */
eval(fs.readFileSync(path.join(__dirname, "..", "js", "07-autorigger.js"), "utf8"));

var AR = LVS.AutoRigger;
var NAMES = AR.BONE_NAMES;

function dominant(w) {
  var bi = 0;
  for (var i = 1; i < 13; i++) if (w[i] > w[bi]) bi = i;
  return bi;
}

var fails = 0;
function check(label, joints, p, expected) {
  var res = AR.computeCoreWeights(p[0], p[1], p[2], joints, null);
  var d = dominant(res.w);
  var ok = expected.indexOf(d) >= 0;
  if (!ok) fails++;
  console.log(
    (ok ? "PASS " : "FAIL ") + label.padEnd(36) +
    " dominant=" + NAMES[d].padEnd(10) +
    " expected=" + expected.map(function (i) { return NAMES[i]; }).join("|")
  );
}

// ---- T-pose (the default joint layout) ----
var T = AR.defaultJoints();
check("T: mid torso", T, [0.00, 1.15, 0.06], [1, 0]);
check("T: head", T, [0.00, 1.60, 0.00], [2]);
check("T: upper arm L", T, [0.30, 1.30, 0.00], [4]);
check("T: forearm L", T, [0.43, 0.95, 0.00], [5]);
check("T: upper arm R", T, [-0.30, 1.30, 0.00], [7]);
check("T: thigh L", T, [0.12, 0.70, 0.03], [9]);
check("T: shin R", T, [-0.11, 0.28, 0.02], [12]);
check("T: wide outer thigh/glute L", T, [0.19, 0.80, -0.04], [9]);
check("T: wide outer thigh/glute R", T, [-0.19, 0.80, -0.04], [11]);

// ---- Arms-down pose (joints as a user would drag them, or A-pose model) ----
var D = AR.defaultJoints();
D.elbL = [0.24, 1.11, 0.02]; D.wrsL = [0.26, 0.87, 0.04];
D.elbR = [-0.24, 1.11, 0.02]; D.wrsR = [-0.26, 0.87, 0.04];
check("D: upper arm L (hangs by chest)", D, [0.25, 1.25, 0.01], [4]);
check("D: forearm L (beside waist)", D, [0.29, 0.98, 0.03], [5]);
check("D: hand L (below hip line)", D, [0.29, 0.76, 0.06], [5]);
check("D: upper arm R", D, [-0.25, 1.25, 0.01], [7]);
check("D: hand R (below hip line)", D, [-0.29, 0.76, 0.06], [8]);
check("D: thigh L still a leg", D, [0.10, 0.68, 0.02], [9]);
check("D: mid torso still torso", D, [0.00, 1.15, 0.06], [1, 0]);
check("D: shin L", D, [0.11, 0.28, 0.02], [10]);

// ---- Slim model, arms tight against the body (common on scanned/stylized
// characters): the forearm sits inside the old hip "X wall" ----
var S = AR.defaultJoints();
S.shL = [0.15, 1.39, 0]; S.elbL = [0.17, 1.11, 0.02]; S.wrsL = [0.18, 0.88, 0.05];
S.shR = [-0.15, 1.39, 0]; S.elbR = [-0.17, 1.11, 0.02]; S.wrsR = [-0.18, 0.88, 0.05];
check("S: forearm L tight to body", S, [0.16, 0.98, 0.04], [5]);
check("S: forearm R tight to body", S, [-0.16, 0.98, 0.04], [8]);
check("S: upper arm L tight to body", S, [0.19, 1.26, 0.01], [4]);
check("S: hand L below hip line", S, [0.19, 0.80, 0.06], [5]);
check("S: chest centre stays torso", S, [0.00, 1.20, 0.07], [1]);
check("S: ribcage near arm stays torso", S, [0.08, 1.15, 0.05], [1, 0]);
check("S: thigh L stays leg", S, [0.11, 0.70, 0.02], [9]);

console.log(fails ? ("\n" + fails + " FAILURE(S)") : "\nALL PASS");
process.exit(fails ? 1 : 0);
