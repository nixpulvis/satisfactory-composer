// Opens a folder of static files, or a single page, in a real browser without a server.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
// TODO: take this out with tools/touches.mjs, once https://github.com/nixpulvis/satisfactory-composer/issues/163 is solved.
import { recordTouches } from "./touches.mjs";

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".sbp": "application/octet-stream",
  ".sbpcfg": "application/octet-stream",
};

// GitHub runs the tests on Linux without a graphics card, thus SwiftShader draws there with the processor. A Mac has Metal, which draws the
// same pages several times faster.
export const launch = (...more) =>
  chromium.launch({
    args: [...(process.platform === "darwin" ? ["--use-angle=metal"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]), ...more],
  });

/**
 * Chromium does not zoom on a double tap as Safari does, so this makes an error for each child of the body without an onclick. It runs in the page.
 */
const noZoom = () =>
  addEventListener("DOMContentLoaded", () => {
    const look = () => {
      for (const e of document.body.children)
        if (!e.onclick && e.tagName !== "SCRIPT" && getComputedStyle(e).pointerEvents !== "none")
          throw new Error(`A double tap on <${e.tagName.toLowerCase()} class="${e.getAttribute("class") ?? ""}"> zooms the page on an iPhone. Give it an onclick, see page.css.`);
    };
    new MutationObserver(look).observe(document.body, { childList: true });
    look();
  });

/**
 * files: a function from an address to the path of a file, or nothing. All other requests fail, and their addresses go in the list `blocked`.
 * late: how many milliseconds each script after the first one waits, as on a slow computer. Then this does not wait for the page to be ready.
 * timeout: how many milliseconds the page and each step on it can take, from the first load on.
 */
export async function open(browser, files, { address = "http://site.test/", width = 1280, height = 900, before, late, timeout = 30000, ...context } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", ...context });
  ctx.setDefaultTimeout(timeout);
  const page = await ctx.newPage(),
    errors = [],
    blocked = [];
  let scripts = 0;
  await page.addInitScript(noZoom);
  // TODO: take this out with tools/touches.mjs, once https://github.com/nixpulvis/satisfactory-composer/issues/163 is solved.
  const touches = context.hasTouch ? await recordTouches(page) : undefined;
  if (before) await page.addInitScript(before);
  // A test can open more windows of the same browser.
  ctx.on("weberror", (e) => errors.push(String(e.error()?.stack || e.error())));
  await ctx.route("**/*", async (r) => {
    const url = new URL(r.request().url()),
      file = files(url);
    if (!file || !fs.existsSync(file)) {
      blocked.push(url.href);
      return r.abort();
    }
    if (late && file.endsWith(".js") && scripts++) await new Promise((go) => setTimeout(go, late));
    return r.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || "application/octet-stream" });
  });
  await page.goto(address, { waitUntil: late ? "domcontentloaded" : "load" });
  if (!late) await page.waitForTimeout(300);
  // TODO: take touches out with tools/touches.mjs, once https://github.com/nixpulvis/satisfactory-composer/issues/163 is solved.
  return { page, errors, blocked, touches, close: () => ctx.close() };
}

/** The files of a built site. The preview of a pull request has the same ones in its own folder. */
export const folder = (dir) => (url) =>
  url.hostname === "site.test" ? path.join(dir, decodeURIComponent(url.pathname.replace(/^\/pr-preview\/pr-\d+/, "")).replace(/\/$/, "/index.html")) : null;
