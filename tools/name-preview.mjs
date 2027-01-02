// Writes the name of a branch at the top of the built page, with a link to its pull request, for the preview of it. Only .github/workflows/preview.yml runs it, after
// the build, so the live app has nothing of this.
//   BRANCH=lock-nodes PULL_REQUEST=https://github.com/nixpulvis/satisfactory-composer/pull/7 node tools/name-preview.mjs
import fs from "node:fs";

const { BRANCH: branch, PULL_REQUEST: address } = process.env;
if (!branch || !address) throw new Error("Give the name of the branch in BRANCH, and the address of the pull request in PULL_REQUEST.");

const page = new URL("../dist/index.html", import.meta.url),
  html = fs.readFileSync(page, "utf8"),
  // A branch can have characters such as < and & in its name.
  name = branch.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`),
  // It takes no room in the page.
  style =
    "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:99;max-width:90vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" +
    "padding:0 8px;border-radius:0 0 6px 6px;background:#7b2fbe;color:#fff;text-decoration:none;font:600 10px/12px system-ui,sans-serif;opacity:.9",
  banner = `<a id="preview-branch" href="${address}" target="_blank" rel="noopener" title="Open the pull request" onclick="" style="${style}">${name} #${address.split("/").pop()}</a>\n`;

if (!html.includes("</body>")) throw new Error("dist/index.html has no </body>.");
// A function, because $ has a meaning in the text of a replacement.
fs.writeFileSync(
  page,
  html.replace("</body>", () => `${banner}</body>`),
);
