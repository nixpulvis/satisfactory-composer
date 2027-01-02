// Which style rules a screenshot shows. Both functions run in the page.

/** Give each rule a mark of its own, which an element then has if the rule holds for it. This returns the texts of all rules. */
export function markRules() {
  const marked = (window.markedRules = []),
    look = (rules, around) => {
      for (const r of rules) {
        if (r.type === CSSRule.KEYFRAMES_RULE) continue;
        if (r.selectorText) {
          r.style.setProperty(`--rule-${marked.length}`, "1");
          marked.push({ selector: r.selectorText, hides: r.style.display === "none", text: [...around, r.selectorText].join(" { ") });
        } else if (r.cssRules) look(r.cssRules, [...around, r.cssText.slice(0, r.cssText.indexOf("{")).trim()]);
      }
    };
  for (const sheet of document.styleSheets) look(sheet.cssRules, []);
  return marked.map((r) => r.text);
}

/** The texts of the rules that hold for something in sight, or that hide something. */
export function rulesNow() {
  const inSight = (e) => {
      if (!e.checkVisibility({ visibilityProperty: true })) return false;
      let { left, top, right, bottom } = e.getBoundingClientRect();
      // What an element with a scrollbar hides is not on the screenshot.
      for (let p = e.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflow === "visible") continue;
        const q = p.getBoundingClientRect();
        [left, top, right, bottom] = [Math.max(left, q.left), Math.max(top, q.top), Math.min(right, q.right), Math.min(bottom, q.bottom)];
      }
      return Math.min(right, innerWidth) > Math.max(left, 0) && Math.min(bottom, innerHeight) > Math.max(top, 0);
    },
    /** A selector without "::before" and the like, and a list of these. */
    parts = (s) => [s.replace(/(^|[\s,])::[\w-]+/g, "$1*").replace(/::[\w-]+/g, ""), [null, ...(s.match(/::[\w-]+/g) ?? [])]];
  return window.markedRules
    .filter(({ selector, hides }, i) => {
      const [base, pseudos] = parts(selector);
      return [...document.querySelectorAll(base)].some(
        // The browser does not tell the style of its own parts of a field.
        (e) => pseudos.some((q) => q?.startsWith("::-webkit") || getComputedStyle(e, q).getPropertyValue(`--rule-${i}`)) && (hides || inSight(e)),
      );
    })
    .map((r) => r.text);
}
