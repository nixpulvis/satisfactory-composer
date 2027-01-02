// Only for a test on an iPhone, not to be merged: shows each event of a tap on the page, to see why one finger does not open the link of a preview.
import fs from "node:fs";

const page = new URL("../dist/index.html", import.meta.url),
  html = fs.readFileSync(page, "utf8");

/** It runs in the page, before the scripts of the app. */
function log() {
  const lines = [],
    box = document.createElement("pre"),
    low = document.createElement("a"),
    show = (text) => {
      lines.push(text);
      box.textContent = lines.slice(-26).join("\n");
    },
    name = (e) => (e?.id ? "#" + e.id : (e?.tagName?.toLowerCase() ?? "page"));
  box.style.cssText =
    "position:fixed;left:8px;right:8px;top:250px;z-index:98;pointer-events:none;margin:0;padding:6px;background:#000d;color:#7fdc92;font:11px/14px ui-monospace,monospace;white-space:pre-wrap";
  low.id = "low-link";
  low.href = document.querySelector("#preview-branch").href;
  low.textContent = "The same link, lower";
  low.setAttribute("onclick", "");
  low.style.cssText = "position:fixed;left:25%;right:25%;top:200px;height:16px;z-index:98;background:#8771de;color:#000;text-align:center;font:600 10px/16px system-ui";
  document.body.append(low, box);
  let start = 0;
  for (const type of ["touchstart", "touchend", "touchcancel", "pointerdown", "pointerup", "pointercancel", "mousemove", "mousedown", "click"])
    addEventListener(
      type,
      (e) => {
        if (type === "touchstart" && e.touches.length === 1) {
          start = e.timeStamp;
          show("--");
        }
        const at = e.changedTouches?.[0] ?? e;
        show(
          `${Math.round(e.timeStamp - start)} ms ${type} ${name(e.target)} ${Math.round(at.clientX)},${Math.round(at.clientY)}${e.touches ? ` fingers ${e.touches.length}` : ""}`,
        );
      },
      { capture: true, passive: true },
    );
  // The last one to hear of a click. It says if the link would open, and then stays on the page.
  addEventListener("click", (e) => {
    const a = e.target.closest?.("a");
    if (!a) return;
    show(`=> ${name(a)}: ${e.defaultPrevented ? "the app stopped it" : "opens"}, target ${a.target || "none"}`);
    e.preventDefault();
  });
  show(`page ${innerWidth} x ${innerHeight}, seen ${Math.round(visualViewport.height)} from ${Math.round(visualViewport.offsetTop)}, zoom ${visualViewport.scale}`);
  show(navigator.userAgent.replace(/^.*?\(/, "("));
}

fs.writeFileSync(
  page,
  html.replace("</body>", () => `<script>(${log})()</script>\n</body>`),
);
