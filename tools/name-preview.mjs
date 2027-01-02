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
  // A strip of its own above the top bar. The app is shorter by its height, so nothing is below it.
  height = 16,
  style = `display:block;height:${height}px;padding:0 10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;background:${color};color:${text};text-decoration:none;font:600 10px/${height}px system-ui,sans-serif`,
  // On a phone, the details can be as large as the page. They leave the strip free too.
  css = `.stage{height:calc(100dvh - ${height}px)}@media(max-width:700px){[data-size="most"] .details{top:${height}px}}`,
  // Safari on an iPhone makes no click of a tap with one finger at the top edge of the page, but the page gets the touch, so that opens the link.
  // Where the browser would make a click, preventDefault stops it, so the link never opens twice.
  tap = `const t = event.changedTouches; if (t.length === 1 && !event.touches.length && t[0].clientY < ${height}) { event.preventDefault(); window.open(this.href) || (location.href = this.href); }`,
  banner = `<a id="preview-branch" href="${address}" target="_blank" rel="noopener" title="Open the pull request" onclick="" ontouchend="${tap}" style="${style}">${name} #${address.split("/").pop()}</a>`;

for (const tag of ["</head>", "<body>"]) if (!html.includes(tag)) throw new Error(`dist/index.html has no ${tag}.`);
// Functions, because $ has a meaning in the text of a replacement.
fs.writeFileSync(
  page,
  html.replace("</head>", () => `<style>${css}</style>\n</head>`).replace("<body>", () => `<body>\n${banner}`),
);
