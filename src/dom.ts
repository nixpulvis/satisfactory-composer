// Small helpers for the elements of the page.
export type Child = Node | string;
export const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
/** An element. The texts of a file never become markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}
/**
 * Small buttons beside their name, for the ways to do the same thing. The name is a button too if it does something by itself. Otherwise it is only a text,
 * and the person has to choose.
 */
export function splitButton(name: HTMLButtonElement | string, parts: { name: string; label?: string; run(): void }[]) {
  const main = typeof name === "string" ? el("span", {}, name) : name,
    all = parts.map((p) => el("button", { type: "button", onclick: p.run, ariaLabel: p.label ?? null }, p.name));
  return { whole: el("div", { className: "split", role: "group", ariaLabel: main.textContent }, main, ...all), parts: all };
}
/** A small panel above its button. It shows while the mouse is on one of the two. After a press, it stays until a press beside it, a second one or Esc. */
export function hoverPanel(button: HTMLButtonElement, panel: HTMLElement) {
  let stays = false,
    leaving = 0;
  const isOpen = () => panel.matches(":popover-open"),
    hold = () => clearTimeout(leaving),
    // The mouse needs time to cross the space between the two.
    leave = (e: PointerEvent) => {
      hold();
      if (e.pointerType === "mouse" && !stays) leaving = window.setTimeout(() => panel.hidePopover(), 300);
    };
  button.popoverTargetElement = panel;
  button.append(svg("svg", { viewBox: "0 0 20 20", "aria-hidden": "true", class: "chevron" }));
  button.lastElementChild!.append(svg("path", { d: "M5 12.5l5-5 5 5" }));
  button.onclick = (e) => {
    // The mouse may have just left, and it must not close what this press opens.
    hold();
    // It is open because of the mouse, thus the press must not close it.
    if (isOpen() && !stays) e.preventDefault();
    stays = true;
  };
  button.onpointerenter = (e) => {
    hold();
    // Not during a drag, and not over another panel that is open.
    if (e.pointerType === "mouse" && !e.buttons && !document.querySelector(":popover-open")) panel.showPopover();
  };
  panel.onpointerenter = hold;
  button.onpointerleave = panel.onpointerleave = leave;
  // A drag in it can go outside of it. What the person changed there, they may change again.
  panel.onpointerdown = () => (stays = true);
  panel.addEventListener("beforetoggle", (e) => {
    const opens = (e as ToggleEvent).newState === "open";
    button.ariaExpanded = String(opens);
    if (!opens) return void (stays = false);
    const b = button.getBoundingClientRect();
    panel.style.setProperty("--x", `${b.left}px`);
    panel.style.bottom = `${innerHeight - b.top + 6}px`;
  });
  addEventListener("resize", () => panel.hidePopover());
}
/** A question over the page. A press beside it, or Esc, closes it without an answer. Its buttons that have a value close it with that. */
export function openDialog(title: string, ...parts: Child[]): HTMLDialogElement {
  const head = el("h2", { id: "dialog-title" }, title),
    box = el("dialog", { className: "sure" }, el("form", { method: "dialog" }, head, ...parts));
  box.setAttribute("aria-labelledby", head.id);
  box.onclick = (e) => {
    if (e.target === box) box.close();
  };
  box.addEventListener("close", () => box.remove());
  document.body.append(box);
  box.showModal();
  return box;
}
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, props: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  return e;
}

/** A padlock, for what is locked. */
export function padlock() {
  const s = svg("svg", { class: "padlock", viewBox: "0 0 20 20", role: "img", "aria-label": "Locked" });
  s.append(svg("path", { d: "M4.5 9h11v8h-11zM7 9V6a3 3 0 0 1 6 0v3" }));
  return s;
}

export const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform);
/** A press with the right button. On a Mac, Control and a click is the same. */
export const isRight = (e: PointerEvent) => e.button === 2 || (MAC && e.button === 0 && e.ctrlKey);
/**
 * A right click here is ours, so the menu of the browser stays closed. On Windows it comes only when the button goes up, and then something
 * else can be below the mouse already.
 */
export function noMenu() {
  const done = new AbortController(),
    once = { capture: true, signal: done.signal };
  addEventListener(
    "contextmenu",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      done.abort();
    },
    once,
  );
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => done.abort(), once);
}

/** Follow a pointer until the person lets go. move gets only a real move, not the small one of a press. The result stops it before that. */
export function follow(e: PointerEvent, move: (q: PointerEvent) => void, done: (q: PointerEvent, moved: boolean, stopped: boolean) => void) {
  let moved = false,
    over = false;
  const go = (q: PointerEvent) => {
      if (q.pointerId !== e.pointerId || !(moved ||= Math.hypot(q.clientX - e.clientX, q.clientY - e.clientY) > 5)) return;
      move(q);
    },
    end = (q: PointerEvent, stopped = q.type === "pointercancel") => {
      if (over || q.pointerId !== e.pointerId) return;
      over = true;
      removeEventListener("pointermove", go);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      done(q, moved, stopped);
    },
    up = (q: PointerEvent) => end(q);
  addEventListener("pointermove", go);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
  return () => end(e, true);
}

/** A line through points, with round corners. All its parts go along x or y. */
export function bent(points: [number, number][], r = 12) {
  let d = `M${points[0]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [p, [x, y], q] = points.slice(i - 1, i + 2),
      toward = ([a, b]: [number, number]) => {
        const n = Math.hypot(a - x, b - y) || 1,
          k = Math.min(r, n / 2) / n;
        return `${x + (a - x) * k} ${y + (b - y) * k}`;
      };
    d += `L${toward(p)}Q${x} ${y} ${toward(q)}`;
  }
  return d + `L${points.at(-1)}`;
}
/** A connection that has no way yet, from an output to an input. */
function elbow(x0: number, y0: number, x1: number, y1: number) {
  const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
  return bent(x1 > x0 + 28 ? [[x0, y0], [x, y0], [x, y1], [x1, y1]] : [[x0, y0], [x0 + 14, y0], [x0 + 14, y], [x1 - 14, y], [x1 - 14, y1], [x1, y1]]); // prettier-ignore
}
/** The line that follows the pointer while a person pulls a new connection. It covers the page, and out says which end stays. */
export function pullLine(x: number, y: number, out: boolean) {
  const path = svg("path"),
    s = svg("svg", { class: "pull" });
  s.append(path);
  document.body.append(s);
  return {
    to: (a: number, b: number) => path.setAttribute("d", out ? elbow(x, y, a, b) : elbow(a, b, x, y)),
    end: () => s.remove(),
  };
}
/**
 * A press in a field, or the Tab key, selects its whole text, so that what the person types takes its place. A second press puts the cursor
 * in the text, and a drag selects a part of it.
 */
export function selectFields() {
  let press: PointerEvent | undefined, fresh: HTMLInputElement | undefined;
  const forget = () => (press = fresh = undefined);
  addEventListener(
    "pointerdown",
    (e) => {
      forget();
      press = e;
    },
    true,
  );
  addEventListener("keydown", forget, true);
  addEventListener("focusin", ({ target }) => {
    if (!(target instanceof HTMLInputElement) || !/^(text|number)$/.test(target.type)) return;
    // A press in the field itself can become a drag, and the browser puts the cursor there after this. Thus it waits for the click.
    if (press?.target === target) fresh = target;
    else target.select();
  });
  addEventListener("click", (e) => {
    if (press && fresh && fresh === e.target && Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) <= 5) fresh.select();
    forget();
  });
}
