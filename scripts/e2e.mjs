#!/usr/bin/env node
// Headless end-to-end check of the real page, driven without a human:
// loads the call, joins text-only, sends a typed line, and asserts that a reply
// arrives, the avatar renders, and the console stayed clean.
//
// Usage: node scripts/e2e.mjs [baseUrl] [outDir]
// Prints one JSON line per assertion and exits non-zero on failure.

import { createRequire } from "node:module";
import { mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const project = resolve(here, "..");
const requireFromShoot = createRequire(resolve(project, ".agents/tmp/shoot/package.json"));
const puppeteer = requireFromShoot("puppeteer-core");

const baseUrl = process.argv[2] || "http://127.0.0.1:8760";
const outDir = resolve(project, process.argv[3] || ".agents/tmp/e2e");
const CHROME = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => existsSync(p));
if (!CHROME) throw new Error("no Chrome found to drive");
mkdirSync(outDir, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(JSON.stringify({ check: name, ok, detail }));
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--enable-gpu", "--use-angle=metal", "--enable-unsafe-swiftshader", "--hide-scrollbars",
    "--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream"]
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
  const errors = [];
  const badResponses = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) badResponses.push(response.status() + " " + response.url());
  });

  await page.goto(`${baseUrl}/?t=devtoken`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const button = document.getElementById("gate-start");
    return button && !button.disabled && button.textContent.includes("Join");
  }, { timeout: 20000 });
  check("gate ready", true, await page.$eval("#gate-checks", (el) => el.textContent.replace(/\s+/g, " ").trim()));

  await page.click("#gate-textonly");
  await page.waitForFunction(() => document.getElementById("gate").classList.contains("is-gone"), { timeout: 20000 });
  check("joined text-only", true, "");

  await page.waitForFunction(() => document.querySelectorAll("#transcript li").length >= 1, { timeout: 45000 });
  const greeting = await page.$$eval("#transcript li", (items) => items.map((item) => item.textContent.replace(/\s+/g, " ").trim()));
  check("greeting arrived", greeting.length >= 1, greeting[0] || "");

  await page.waitForFunction(() => document.body.dataset.state === "listening", { timeout: 45000 });
  await page.type("#typebox", "Say something short about the ocean.");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll("#transcript li.avatar").length >= 2, { timeout: 60000 });
  const turns = await page.$$eval("#transcript li", (items) => items.map((item) => item.textContent.replace(/\s+/g, " ").trim()));
  const replies = await page.$$eval("#transcript li.avatar", (items) => items.length);
  check("typed turn answered", replies >= 2, turns[turns.length - 1] || "");

  await page.waitForFunction(() => document.body.dataset.state === "listening", { timeout: 60000 });
  const stats = await page.evaluate(() => ({
    fps: document.getElementById("s-fps").textContent,
    frame: document.getElementById("s-frame").textContent,
    audio: document.getElementById("s-audio").textContent,
    canvas: (() => { const c = document.getElementById("avatar"); return { w: c.width, h: c.height }; })(),
    mode: document.body.dataset.mode
  }));
  check("avatar rendered at size", stats.canvas.w > 0 && stats.canvas.h > 0, JSON.stringify(stats));
  check("no console errors", errors.length === 0, errors.slice(0, 4).join(" | "));
  check("no failed responses", badResponses.length === 0, badResponses.slice(0, 5).join(" | "));

  await page.screenshot({ path: resolve(outDir, "call.png"), fullPage: false });
  console.log(JSON.stringify({ screenshot: resolve(outDir, "call.png") }));
} finally {
  await browser.close();
}

const failed = results.filter((result) => !result.ok);
if (failed.length) {
  console.error(JSON.stringify({ failed: failed.map((result) => result.name) }));
  process.exit(1);
}
