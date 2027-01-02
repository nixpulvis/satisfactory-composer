// Writes down the touches that a test sends, and those that the page gets. Sometimes one gets lost on GitHub, and nobody knows why yet. This changes nothing
// for the page and repeats nothing: if a check fails, its log then shows where the touch was last seen.

/** The time that the log goes back before a check that failed, in milliseconds. */
const BEFORE = 15000,
  /** And how long it goes on after it: a touch that comes late is not lost. */
  AFTER = 1000;

/** Runs in the page, before all of its own code. */
const listen = () => {
  const got = (window.gotTouches = []);
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "click"])
    addEventListener(
      type,
      (e) => {
        const at = e.target instanceof Element ? e.target : document.documentElement,
          merged = e.getCoalescedEvents?.().length ?? 0;
        got.push({
          at: Date.now(),
          text: `${type} ${e.pointerId} at ${Math.round(e.clientX)},${Math.round(e.clientY)} on ${at.id ? "#" + at.id : at.tagName.toLowerCase() + "." + (at.getAttribute("class") ?? "")}, ${Math.round(performance.now() - e.timeStamp)} ms old${merged > 1 ? `, ${merged} in one` : ""}`,
        });
      },
      { capture: true, passive: true },
    );
};

/** Call this before the page loads. The result gives the log around the times when checks failed. */
export async function recordTouches(page) {
  const sent = [],
    /** Write down when something went out, and how long the browser took to answer. */
    log = async (text, send) => {
      const entry = { at: Date.now(), text: `${text}, no answer` };
      sent.push(entry);
      try {
        const answer = await send();
        entry.text = `${text}, answer after ${Date.now() - entry.at} ms`;
        return answer;
      } catch (e) {
        entry.text = `${text}, ${String(e).split("\n")[0]}`;
        throw e;
      }
    },
    context = page.context(),
    newSession = context.newCDPSession.bind(context),
    tap = page.tap.bind(page),
    tapAt = page.touchscreen.tap.bind(page.touchscreen);
  context.newCDPSession = async (of) => {
    const session = await newSession(of),
      send = session.send.bind(session);
    session.send = (method, params) =>
      method === "Input.dispatchTouchEvent"
        ? log([params.type, ...params.touchPoints.map((p) => `${p.id ?? 0} at ${Math.round(p.x)},${Math.round(p.y)}`)].join(" "), () => send(method, params))
        : send(method, params);
    return session;
  };
  page.tap = (where, options) => log(`tap on ${where}`, () => tap(where, options));
  page.touchscreen.tap = (x, y) => log(`tap at ${Math.round(x)},${Math.round(y)}`, () => tapAt(x, y));
  await page.addInitScript(listen);

  return async (failures) => {
    const got = await page.evaluate(() => window.gotTouches).catch(() => [{ at: 0, text: "The page does not answer." }]);
    return failures.map(({ what, at }) => {
      const lines = [...sent.map((t) => ({ ...t, who: "test sends" })), ...got.map((t) => ({ ...t, who: "page gets " }))]
        .filter((t) => !t.at || (t.at > at - BEFORE && t.at < at + AFTER))
        .sort((a, b) => a.at - b.at);
      return [`Touches around "${what}":`, ...lines.map((t) => `  ${t.at ? t.at - at : "?"} ms, ${t.who}: ${t.text}`)].join("\n");
    });
  };
}
