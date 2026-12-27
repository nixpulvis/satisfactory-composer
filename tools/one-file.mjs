// Makes dist-one/index.html: the whole app in one file, for a place that takes only one.
import fs from "node:fs";
import path from "node:path";
import { build } from "vite";

const ROOT = path.join(import.meta.dirname, ".."),
  OUT = path.join(ROOT, "dist-one"),
  read = (f) => fs.readFileSync(path.join(OUT, f), "utf8");
await build({
  root: ROOT,
  logLevel: "error",
  build: { outDir: OUT, emptyOutDir: true, assetsInlineLimit: 1e8, modulePreload: false, rollupOptions: { output: { codeSplitting: false } } },
});
let js = "";
const html = read("index.html")
  .replace(/<script type="module"[^>]*src="\.\/([^"]+)"><\/script>/g, (_, f) => ((js += read(f).replaceAll("</script", "<\\/script")), ""))
  .replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)">/g, (_, f) => `<style>${read(f)}</style>`)
  .replace(/<link rel="icon"[^>]*>/, "")
  .replace("</body>", () => `<script type="module">${js}</script></body>`);
fs.rmSync(OUT, { recursive: true });
fs.mkdirSync(OUT);
fs.writeFileSync(path.join(OUT, "index.html"), html);
console.log(`dist-one/index.html: ${Math.round(html.length / 1000)} kB`);
