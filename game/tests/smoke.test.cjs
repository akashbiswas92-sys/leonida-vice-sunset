/* Smoke test: the BUILT game (dist/, served by `vite preview`) boots, enters
   the city, the world and its people load, you can walk, and every studio
   panel opens and closes, all without a single page error.
   Run: npm run build && npm run preview & node tests/smoke.test.cjs
   (URL: SMOKE_URL, default http://localhost:4173/). Exit code 1 on failure. */
"use strict";
const { chromium } = require("playwright");

const URL = process.env.SMOKE_URL || "http://localhost:4173/";
// messages that are not the game's fault: software GPU warnings, the service worker in a test browser,
// old FBX textures with no TGA loader, and remote extras that may be offline
const BENIGN = /GL Driver Message|GPU stall|Service Worker|TGA loader not found|Failed to load resource|net::ERR_|favicon/i;

(async () => {
  const t0 = Date.now(), errs = [];
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const page = await (await browser.newContext({ viewport: { width: 900, height: 600 }, serviceWorkers: "block" })).newPage();
  page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !BENIGN.test(m.text())) errs.push("console: " + m.text().slice(0, 300)); });
  let ok = false, res = null;
  try {
    await page.goto(URL);
    await page.waitForFunction(() => window.THREE && window.enterViceCity && window._engineReady, null, { timeout: 120000 });
    await page.evaluate(() => window.enterViceCity());
    await page.waitForFunction(() => LVS.Islands.ready() && LVS.Temple.ready() && LVS.Population.ready(), null, { timeout: 600000 });
    res = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = { opened: [], bad: [] };
      out.three = THREE.REVISION;
      await LVS.ensureFBXLoader(); out.fbx = !!THREE.FBXLoader;
      const st = LVS.State.state, x0 = st.player.x, z0 = st.player.z;
      st.keys.KeyW = true; await wait(4000); st.keys.KeyW = false;
      out.walked = +Math.hypot(st.player.x - x0, st.player.z - z0).toFixed(2);
      for (const k of Object.keys(LVS)) {
        const m = LVS[k];
        if (m && typeof m.toggle === "function" && typeof m.isOpen === "function") {
          try { m.toggle(true); await wait(300); m.toggle(false); out.opened.push(k); } catch (e) { out.bad.push(k + ": " + e.message); }
        }
      }
      out.people = LVS.Population.residents ? LVS.Population.residents().length : 0;
      out.storeys = LVS.City && LVS.City.storeys ? LVS.City.storeys().length : 0;
      return out;
    });
    await page.waitForTimeout(3000);
    ok = res.people > 0 && res.walked > 0.3 && res.bad.length === 0 && res.opened.length >= 6 && res.fbx && res.storeys > 0;
  } catch (e) { errs.push("test: " + e.message); }
  await browser.close();
  console.log("result", JSON.stringify(res), "in", Math.round((Date.now() - t0) / 1000) + "s");
  if (errs.length) console.log("errors:\n  " + errs.slice(0, 20).join("\n  "));
  if (!ok || errs.length) { console.log("SMOKE FAIL"); process.exit(1); }
  console.log("SMOKE PASS");
})();
