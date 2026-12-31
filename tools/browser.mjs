// Opens a folder of static files, or a single page, in a real browser without a server.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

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

export const launch = () => chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

/**
 * files: a function from an address to the path of a file, or nothing. All other requests fail, and their addresses go in the list `blocked`.
 * late: how many milliseconds each script after the first one waits, as on a slow computer. Then this does not wait for the page to be ready.
 */
export async function open(browser, files, { address = "http://site.test/", width = 1280, height = 900, before, late, ...context } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", ...context }),
    page = await ctx.newPage(),
    errors = [],
    blocked = [];
  let scripts = 0;
  if (before) await page.addInitScript(before);
  page.on("pageerror", (e) => errors.push(String(e.stack || e)));
  await page.route("**/*", async (r) => {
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
  return { page, errors, blocked, close: () => ctx.close() };
}

/** The files of a built site. The preview of a pull request has the same ones in its own folder. */
export const folder = (dir) => (url) =>
  url.hostname === "site.test" ? path.join(dir, decodeURIComponent(url.pathname.replace(/^\/pr-preview\/pr-\d+/, "")).replace(/\/$/, "/index.html")) : null;
