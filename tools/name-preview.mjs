// Writes the name of a branch at the top of the built page, for the preview of a pull request. Only .github/workflows/preview.yml runs it, after
// the build, so the live app has nothing of this.
//   BRANCH=lock-nodes node tools/name-preview.mjs
import fs from "node:fs";

const branch = process.env.BRANCH;
if (!branch) throw new Error("Give the name of the branch in BRANCH.");

const page = new URL("../dist/index.html", import.meta.url),
  html = fs.readFileSync(page, "utf8"),
  // A branch can have characters such as < and & in its name.
  name = branch.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`),
  // It takes no room, and each press goes through it to what is below.
  style =
    "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:99;pointer-events:none;max-width:90vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" +
    "padding:0 8px;border-radius:0 0 6px 6px;background:#7b2fbe;color:#fff;font:600 10px/12px system-ui,sans-serif;opacity:.9",
  banner = `<div id="preview-branch" aria-hidden="true" style="${style}">${name}</div>\n`;

if (!html.includes("</body>")) throw new Error("dist/index.html has no </body>.");
// A function, because $ has a meaning in the text of a replacement.
fs.writeFileSync(
  page,
  html.replace("</body>", () => `${banner}</body>`),
);
