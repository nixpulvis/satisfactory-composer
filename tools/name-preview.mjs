// Writes the name of a branch at the top of the built page, with a link to its pull request, for the preview of it. Only .github/workflows/preview.yml runs it, after
// the build, so the live app has nothing of this.
//   BRANCH=lock-nodes PULL_REQUEST=https://github.com/nixpulvis/satisfactory-composer/pull/7 node tools/name-preview.mjs
import fs from "node:fs";
import { HUES, colorOf } from "../src/outposts.ts";

const { BRANCH: branch, PULL_REQUEST: address } = process.env;
if (!branch || !address) throw new Error("Give the name of the branch in BRANCH, and the address of the pull request in PULL_REQUEST.");

const page = new URL("../dist/index.html", import.meta.url),
  html = fs.readFileSync(page, "utf8"),
  // A branch can have characters such as < and & in its name.
  name = branch.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`),
  // Each branch always has the same one of the colors that the outposts have. FNV-1a makes a number of its name.
  hash = [...Buffer.from(branch)].reduce((h, byte) => Math.imul(h ^ byte, 0x01000193) >>> 0, 0x811c9dc5),
  hue = hash % HUES.length,
  color = colorOf({ outposts: [{ id: "branch", hue }] }, "branch"),
  // The text is easy to read on the bright colors and on the dark ones.
  text = HUES[hue].light > 0.5 ? "#000" : "#fff",
  // It takes no room in the page.
  style =
    "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:99;max-width:90vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" +
    `padding:2px 10px;border-radius:0 0 6px 6px;background:${color};color:${text};text-decoration:none;font:600 10px/12px system-ui,sans-serif`,
  banner = `<a id="preview-branch" href="${address}" target="_blank" rel="noopener" title="Open the pull request" onclick="" style="${style}">${name} #${address.split("/").pop()}</a>\n`;

if (!html.includes("</body>")) throw new Error("dist/index.html has no </body>.");
// A function, because $ has a meaning in the text of a replacement.
fs.writeFileSync(
  page,
  html.replace("</body>", () => `${banner}</body>`),
);
