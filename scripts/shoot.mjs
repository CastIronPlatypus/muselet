#!/usr/bin/env node
// Headless rig capture: renders the avatar offscreen in a real browser and
// writes one PNG per viseme (plus expression and framing shots) so the look can
// be checked without a human sitting in front of the call.
//
// Usage:
//   node scripts/shoot.mjs [baseUrl] [outDir]
//   baseUrl defaults to http://127.0.0.1:8760 (scripts/harness.py)
//   outDir  defaults to .agents/tmp/shots
//
// Requires puppeteer-core (installed under .agents/tmp/shoot) and a local Chrome.

import { createRequire } from "node:module";
import { mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const project = resolve(here, "..");
const requireFromShoot = createRequire(resolve(project, ".agents/tmp/shoot/package.json"));
const puppeteer = requireFromShoot("puppeteer-core");

const baseUrl = process.argv[2] || "http://127.0.0.1:8760";
const outDir = resolve(project, process.argv[3] || ".agents/tmp/shots");

const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium"
];
const executablePath = CHROME_CANDIDATES.find((path) => existsSync(path));
if (!executablePath) {
  throw new Error("no Chrome or Chromium found to drive; install Google Chrome");
}
mkdirSync(outDir, { recursive: true });

const VISEMES = ["rest", "AA", "E", "I", "O", "U", "MBP", "FV", "L"];
const EXPRESSIONS = ["listening", "warm", "delighted", "curious", "thinking", "surprised"];

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: [
    "--enable-gpu",
    "--use-angle=metal",
    "--enable-unsafe-swiftshader",
    "--hide-scrollbars",
    "--force-color-profile=srgb",
    "--no-first-run",
    "--no-default-browser-check"
  ]
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 560, height: 630, deviceScaleFactor: 2 });
  await page.setContent(
    '<style>html,body{margin:0;background:#141019}canvas{display:block;width:560px;height:630px}</style>' +
    '<canvas id="c" width="560" height="630"></canvas>'
  );
  await page.addScriptTag({ url: `${baseUrl}/web/vendor/three.min.js` });
  await page.addScriptTag({ url: `${baseUrl}/web/avatar.js` });

  const booted = await page.evaluate(() => {
    if (!window.THREE || !window.MuseletRig) return "three or MuseletRig missing";
    window.rig = new window.MuseletRig.Rig(document.getElementById("c"), { palette: "amber" });
    return "ok:" + (window.rig.mouthPatches ? Object.keys(window.rig.mouthPatches).length : 0);
  });
  console.log("boot", booted);

  async function settle(expression, viseme, audio, frames = 42) {
    await page.evaluate((expression, viseme, audio, frames) => {
      window.rig.setExpression(expression);
      window.rig.setMouth(viseme);
      window.rig.audio = audio;
      for (let i = 0; i < frames; i += 1) window.rig.update(1 / 60);
      window.rig.draw();
    }, expression, viseme, audio, frames);
  }

  for (const expression of EXPRESSIONS) {
    await settle(expression, "rest", 0);
    await page.screenshot({ path: resolve(outDir, `face-${expression}.png`) });
  }

  for (const viseme of VISEMES) {
    await settle("warm", viseme, 0.4);
    await page.screenshot({ path: resolve(outDir, `mouth-${viseme}.png`) });
  }

  // Full-body framing, plus one gesture pose, for silhouette checks.
  await page.evaluate(() => { document.body.dataset.mode = "full"; });
  await settle("warm", "rest", 0, 60);
  await page.screenshot({ path: resolve(outDir, "body-full.png") });

  await page.evaluate(() => { document.body.dataset.mode = "beside"; window.rig.playGesture("wave"); });
  await settle("delighted", "AA", 0.5, 26);
  await page.screenshot({ path: resolve(outDir, "gesture-wave.png") });

  console.log("wrote", outDir);
} finally {
  await browser.close();
}
