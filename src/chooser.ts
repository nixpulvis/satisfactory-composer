// The list that opens where a person lets go of a connection: the blueprints and the machines that fit there.
import { el, svg } from "./dom";

/** What a row says about its choice, in as few words as possible. */
export interface Facts {
  /** At the right side of the name, such as what it makes in a minute. */
  rate?: string;
  /** Below the name, such as what it needs. */
  sub?: string;
  /** At the right side of that. */
  power?: string;
}
export interface Choice {
  name: string;
  /** Only the choices that show ask for them, because it takes time to read a blueprint. */
  facts?: () => Facts;
  /** More words to find it with, such as its items. */
  words?: string;
  run(): void;
}
export interface Group {
  /** What the group is a part of. In a search, the groups of one part follow each other, below its name. */
  part?: string;
  /** Without a title, the choices show without a heading. */
  title: string;
  choices: Choice[];
}

function cross() {
  const s = svg("svg", { viewBox: "0 0 20 20", "aria-hidden": "true" });
  s.append(svg("path", { d: "M5 5l10 10M15 5L5 15" }));
  return s;
}

/** Tabs above the list. A search looks in all of them. */
export interface Tabs {
  /** A tab with more than one part has a button for each, with a short name. A press on its title opens the one that was open last. */
  list: { title: string; parts: { part: string; name: string }[] }[];
  open: string;
  /** The person opened another one. */
  opened(part: string): void;
  /** What shows above the list of a part. */
  head: { part: string; element: HTMLElement };
}

let shut: (() => void) | undefined;
/**
 * Open the list at a point of the window. On a phone, it comes up from the bottom of the window.
 * find gives the groups for what the person typed. With tabs, a group whose part has no tab stays below the list.
 */
export function openChooser(title: string, x: number, y: number, find: (text: string) => Group[], closed: () => void = () => {}, tabs?: Tabs) {
  shut?.();
  const back = document.activeElement as HTMLElement | null,
    input = el("input", { type: "search", placeholder: "Name or item", ariaLabel: "Find a blueprint or a machine", autocomplete: "off" }),
    list = el("div", { className: "choices" }),
    rest = el("div", { className: "choices rest" }),
    head = tabs?.head.element,
    home = head?.parentElement,
    known = (tabs?.list ?? []).flatMap((t) => t.parts.map((p) => p.part)),
    go = (part: string) => ((open = part), tabs!.opened(part), fill(), put(), (list.scrollTop = 0)),
    halves = (tabs?.list ?? []).map(({ title, parts }) => {
      let last = parts[0].part;
      const main = el("button", { type: "button", onclick: () => go(last) }, title),
        some = parts.length > 1 ? parts.map(({ part, name }) => ({ part, b: el("button", { type: "button", onclick: () => go(part) }, name) })) : [],
        whole = some.length ? el("div", { className: "split", role: "group", ariaLabel: title }, main, ...some.map((s) => s.b)) : main;
      return {
        whole,
        /** Without an open part, a search shows all of them, and found has those with results. */
        mark(at: string | undefined, found: (part: string) => boolean) {
          const here = parts.some((p) => p.part === at);
          if (here) last = at!;
          main.ariaPressed = String(here);
          main.disabled = !at && !parts.some((p) => found(p.part));
          whole.classList.toggle("open", here);
          for (const { part, b } of some) {
            b.ariaPressed = String(part === at);
            b.disabled = !at && !found(part);
          }
        },
      };
    }),
    box = el(
      "div",
      { className: tabs ? "chooser tabbed" : "chooser", role: "dialog", ariaLabel: title },
      el("h2", {}, title),
      el("button", { type: "button", className: "icon shut", ariaLabel: "Close", onclick: () => close() }, cross()),
      input,
      ...(tabs ? [el("div", { className: "halves", role: "group", ariaLabel: "What to add" }, ...halves.map((h) => h.whole)), head!] : []),
      list,
      ...(tabs ? [rest] : []),
    ),
    close = () => {
      if (!shut) return;
      shut = undefined;
      removeEventListener("pointerdown", outside, true);
      visualViewport?.removeEventListener("resize", put);
      visualViewport?.removeEventListener("scroll", put);
      if (head) home!.append(head);
      box.remove();
      if (back?.isConnected) back.focus({ preventScroll: true });
      closed();
    },
    outside = (e: Event) => box.contains(e.target as Node) || close(),
    button = (c: Choice) => {
      const { rate, sub, power } = c.facts?.() ?? {},
        line = (left: Node, right?: string) => el("span", { className: "line" }, left, ...(right ? [el("small", {}, right)] : [])),
        b = el("button", { type: "button", onclick: () => (close(), c.run()) }, line(el("b", {}, c.name), rate));
      if (sub || power) b.append(line(el("small", {}, sub ?? ""), power));
      return b;
    },
    show = (g: Group): Node[] => {
      const choices = g.choices.map(button);
      return [...(g.title ? [el("h3", {}, g.title)] : []), ...choices];
    },
    fill = () => {
      const text = input.value.trim().toLowerCase(),
        groups = find(text).filter((g) => g.choices.length),
        /** The open tab, the other ones, and then what has no tab. */
        rank = (g: Group) => (g.part === open ? 0 : known.includes(g.part!) ? 1 : 2),
        // Without a search, only the open tab shows.
        shown = !tabs ? groups : text ? groups.sort((a, b) => rank(a) - rank(b)) : groups.filter((g) => !rank(g));
      list.replaceChildren(
        ...shown.flatMap((g, i) => {
          if (!text || !g.part || g.part === shown[i - 1]?.part) return show(g);
          const n = shown.reduce((sum, o) => sum + (o.part === g.part ? o.choices.length : 0), 0);
          return [el("h3", { className: "part" }, g.part, el("small", {}, String(n))), ...show(g)];
        }),
      );
      if (!shown.length) list.append(el("p", { className: "soft" }, text ? "Nothing with this name." : "Nothing here fits."));
      if (!tabs) return;
      rest.replaceChildren(...(text ? [] : groups.filter((g) => rank(g) === 2).flatMap(show)));
      rest.hidden = !!text;
      head!.hidden = !!text || open !== tabs.head.part;
      // A search shows all parts, so none is the open one. A press on one puts it first.
      for (const h of halves) h.mark(text ? undefined : open, (part) => groups.some((g) => g.part === part));
    },
    // The list keeps its place in the window when its size changes. On a phone, it stays above the keyboard.
    put = () => {
      const { width, height } = box.getBoundingClientRect(),
        seen = visualViewport;
      box.style.left = Math.max(8, Math.min(innerWidth - width - 8, x)) + "px";
      box.style.top = Math.max(8, Math.min(innerHeight - height - 8, y - 20)) + "px";
      if (!seen) return;
      box.style.setProperty("--room", seen.height + "px");
      box.style.setProperty("--under", Math.max(0, innerHeight - seen.offsetTop - seen.height) + "px");
    };
  let open = tabs?.open;
  input.oninput = () => (fill(), put(), (list.scrollTop = 0));
  box.onkeydown = (e) => {
    const buttons = [...box.querySelectorAll<HTMLElement>(".choices button")],
      i = buttons.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && document.activeElement === input) buttons[0]?.click();
    else if (e.key === "ArrowDown") buttons[Math.min(i + 1, buttons.length - 1)]?.focus();
    else if (e.key === "ArrowUp") (buttons[i - 1] ?? input).focus();
    else return e.stopPropagation();
    e.preventDefault();
    e.stopPropagation();
  };
  fill();
  document.body.append(box);
  put();
  shut = close;
  addEventListener("pointerdown", outside, true);
  visualViewport?.addEventListener("resize", put);
  visualViewport?.addEventListener("scroll", put);
  // On a phone, the keyboard would cover the list.
  if (!matchMedia("(pointer: coarse)").matches) input.focus({ preventScroll: true });
}
