// The list that opens where a person lets go of a connection: the blueprints and the machines that fit there.
import { el, splitButton, svg } from "./dom";
import { iconOf } from "./icons";
import { search } from "./search";

/** What a row says about its choice, in as few words as possible. */
export interface Facts {
  /** At the right side of the name. */
  power?: string;
  /** Below the name: what goes in, and after an arrow, what comes out. */
  needs?: string;
  makes?: string;
}
export interface Choice {
  name: string;
  /** What it is in, from the outside. It stands before the name. */
  path?: string[];
  /** Only the choices that show ask for them, because it takes time to read a blueprint. */
  facts?: () => Facts;
  /** The item or the building of its icon. Only the choices that show ask for it, as for the facts. */
  icon?: () => string | undefined;
  /** The color of an outpost. It stands behind the icon, or alone. */
  tone?: string;
  /** A line goes through the icons of those that have the same one here and stand one after the other. */
  line?: string;
  /** More words to find it with, such as its items. */
  words?: string;
  run(): void;
}
export interface Group {
  /** What the group is a part of. In a search, the groups of one part follow each other, below its name. */
  part?: string;
  /** Without a title, the choices show without a heading. */
  title: string;
  /** The building of its icon. */
  icon?: string;
  choices: Choice[];
  /** It stands above the tabs, and shows whichever one is open. */
  above?: boolean;
}

function cross() {
  const s = svg("svg", { viewBox: "0 0 20 20", "aria-hidden": "true" });
  s.append(svg("path", { d: "M5 5l10 10M15 5L5 15" }));
  return s;
}

/** Tabs above the list. A search looks in all of them. Nobody can open one without choices. */
export interface Tabs {
  /**
   * A tab with more than one part has a button for each, with a short name. A press on its title opens the one that was open last. Without a visible title,
   * the tab has only those buttons, which stand together as one group.
   */
  list: { title: string; hidden?: boolean; parts: { part: string; name: string }[] }[];
  open: string;
  /** The person opened another one. */
  opened(part: string): void;
  /** What shows above the list of a part. Its tab opens without choices too. */
  head?: { part: string; element: HTMLElement };
  /** The list stands on this button, as one shape with it. A second press on it closes the list. */
  button?: HTMLElement;
  /** A line below the list, with a button that closes the list and goes somewhere else. It is no choice, thus the search and the arrow keys leave it out. */
  note?: { text: string; button: string; run(): void };
}

let shut: (() => void) | undefined;
export const closeChooser = () => shut?.();
/**
 * Open the list at a point of the window. On a phone, it comes up from the bottom of the window.
 * all gives the groups with all their choices, and the list searches in them. It hears if there is a search. With tabs, a group whose part has no tab stays below the list.
 */
export function openChooser(title: string, x: number, y: number, all: (searching: boolean) => Group[], closed: () => void = () => {}, tabs?: Tabs) {
  shut?.();
  const back = document.activeElement as HTMLElement | null,
    // Safari offers the contacts of the person in a field with the word "name" in its texts or its id, whatever autocomplete says.
    input = el("input", { type: "search", placeholder: "Search", ariaLabel: "Search", autocomplete: "off" }),
    // Not each browser has one of its own in the field.
    clear = el(
      "button",
      { type: "button", className: "icon clear", ariaLabel: "Clear the search", hidden: true, onclick: () => ((input.value = ""), again(), input.focus({ preventScroll: true })) },
      cross(),
    ),
    list = el("div", { className: "choices" }),
    above = el("div", { className: "choices above" }),
    rest = el("div", { className: "choices rest" }),
    head = tabs?.head?.element,
    foot = tabs?.button,
    note = tabs?.note,
    home = head?.parentElement,
    known = (tabs?.list ?? []).flatMap((t) => t.parts.map((p) => p.part)),
    go = (part: string) => {
      open = part;
      tabs!.opened(part);
      fill();
      put();
      list.scrollTop = 0;
      // A search shows all parts, in one order. This goes to the one of the tab.
      const top = [...list.querySelectorAll<HTMLElement>(".part")].find((h) => h.dataset.part === part);
      if (top) list.scrollTop = top.getBoundingClientRect().top - list.getBoundingClientRect().top;
    },
    halves = (tabs?.list ?? []).map(({ title, hidden, parts }) => {
      let last = parts[0].part;
      const ways = parts.length > 1 ? parts : [],
        main = el("button", { type: "button", onclick: () => go(full(last) ? last : parts.find((p) => full(p.part))!.part) }, title),
        split = splitButton(
          hidden ? title : main,
          ways.map(({ part, name }) => ({ name, run: () => go(part) })),
        ),
        some = ways.map(({ part }, i) => ({ part, b: split.parts[i] })),
        whole = some.length ? split.whole : main;
      if (hidden) whole.classList.add("untitled");
      return {
        whole,
        /** Without an open part, a search shows all of them. */
        mark(at?: string) {
          const here = parts.some((p) => p.part === at);
          if (here) last = at!;
          main.ariaPressed = String(here);
          main.disabled = !parts.some((p) => full(p.part));
          whole.classList.toggle("open", here);
          for (const { part, b } of some) {
            b.ariaPressed = String(part === at);
            b.disabled = !full(part);
          }
        },
      };
    }),
    box = el(
      "div",
      // A press on a heading or between the choices leaves the focus in the list, so that the keys still work there.
      { className: "chooser" + (tabs ? " tabbed" : "") + (foot ? " joined" : ""), role: "dialog", onclick: () => {}, ariaLabel: title, tabIndex: -1 },
      el("h2", {}, title),
      el("button", { type: "button", className: "icon shut", ariaLabel: "Close", onclick: () => close() }, cross()),
      el("div", { className: "find" }, input, clear),
      ...(tabs ? [above, el("div", { className: "halves", role: "group", ariaLabel: "What to add" }, ...halves.map((h) => h.whole)), ...(head ? [head] : [])] : []),
      list,
      ...(tabs ? [rest] : []),
      ...(note ? [el("p", { className: "under" }, note.text, " ", el("button", { type: "button", onclick: () => (close(), note.run()) }, note.button))] : []),
    ),
    close = () => {
      if (!shut) return;
      shut = undefined;
      removeEventListener("pointerdown", outside, true);
      visualViewport?.removeEventListener("resize", put);
      visualViewport?.removeEventListener("scroll", put);
      if (head) home!.append(head);
      foot?.removeAttribute("aria-expanded");
      box.remove();
      if (back?.isConnected) back.focus({ preventScroll: true });
      closed();
    },
    outside = (e: Event) => box.contains(e.target as Node) || foot?.contains(e.target as Node) || close(),
    button = (c: Choice) => {
      const { power, needs, makes } = c.facts?.() ?? {},
        path = c.path?.length ? [el("span", { className: "path" }, c.path.map((name) => name + " / ").join(""))] : [],
        name = el("span", { className: "line" }, el("span", {}, ...path, el("b", {}, c.name)), ...(power ? [el("small", {}, power)] : [])),
        icon = iconOf(c.icon?.()) ?? (c.tone ? el("div", { className: "item-icon none", ariaHidden: "true" }) : undefined),
        b = el("button", { type: "button", className: icon ? "pictured" : "", onclick: () => (close(), c.run()) }, ...(icon ? [icon] : []), name);
      if (c.tone) b.style.setProperty("--tone", c.tone);
      if (needs || makes) b.append(el("small", {}, needs ?? "", ...(makes ? [needs ? " → " : "→ ", el("span", { className: "makes" }, makes)] : [])));
      return b;
    },
    /** A group that is all of its tab needs no heading with the name of that tab. */
    show = (g: Group, _: number, all: Group[]): Node[] => {
      const named = g.title && !(tabs && g.title === g.part && all.filter((o) => o.part === g.part).length === 1);
      const icon = iconOf(g.icon);
      const rows = g.choices.map(button);
      g.choices.slice(1).forEach(({ line, tone }, i) => {
        if (!line || line !== g.choices[i].line) return;
        rows[i].classList.add("down");
        rows[i].style.setProperty("--next", tone ?? "");
        rows[i + 1].classList.add("up");
      });
      // The name leaves with the last choice of its group, so that no two names stand on each other.
      return [el("section", {}, ...(named ? [el("h3", {}, ...(icon ? [icon] : []), g.title)] : []), ...rows)];
    },
    fill = () => {
      const text = input.value.trim(),
        every = all(!!text),
        found = search(
          every.flatMap((g) => g.choices),
          text,
        ),
        place = new Map(found.map((c, i) => [c, i])),
        // The groups keep their order. In each of them, the best ones are first.
        groups = every.map((g) => ({ ...g, choices: g.choices.filter((c) => place.has(c)).sort((a, b) => place.get(a)! - place.get(b)!) })).filter((g) => g.choices.length),
        tabbed = (g: Group) => known.includes(g.part!),
        /** The order of the tabs, and then what has no tab. */
        rank = (g: Group) => (tabbed(g) ? known.indexOf(g.part!) : known.length),
        onTop = tabs ? groups.filter((g) => g.above) : [],
        below = groups.filter((g) => !onTop.includes(g));
      full = (part) => groups.some((g) => g.part === part) || (!text && part === tabs?.head?.part);
      // The tab that was open last can have nothing that fits here.
      const at = open && !full(open) ? (known.find(full) ?? open) : open,
        // Without a search, only the open tab shows.
        shown = !tabs ? groups : text ? below.sort((a, b) => rank(a) - rank(b)) : below.filter((g) => g.part === at);
      list.replaceChildren(
        ...shown.flatMap((g, i) => {
          if (!tabs || !text || !g.part || g.part === shown[i - 1]?.part) return show(g, i, shown);
          const n = shown.reduce((sum, o) => sum + (o.part === g.part ? o.choices.length : 0), 0);
          const heading = el("h3", { className: "part" }, g.part, el("small", {}, String(n)));
          heading.dataset.part = g.part;
          return [heading, ...show(g, i, shown)];
        }),
      );
      if (!shown.length && !onTop.length) list.append(el("p", { className: "soft" }, "Nothing found."));
      if (!tabs) return;
      above.replaceChildren(...onTop.flatMap(show));
      above.hidden = !onTop.length;
      rest.replaceChildren(...(text ? [] : below.filter((g) => !tabbed(g)).flatMap(show)));
      rest.hidden = !rest.childElementCount;
      if (head) head.hidden = !!text || at !== tabs.head!.part;
      // A search shows all parts, so none is the open one.
      for (const h of halves) h.mark(text ? undefined : at);
    },
    // The list keeps its place in the window when its size changes. On a phone, it stays above the keyboard.
    put = () => {
      const base = foot?.getBoundingClientRect();
      if (base) box.style.setProperty("--above", base.top - 7 + "px");
      const { width, height } = box.getBoundingClientRect(),
        seen = visualViewport;
      box.style.left = (base?.left ?? Math.max(8, Math.min(innerWidth - width - 8, x))) + "px";
      // It covers the line at the top of its button.
      box.style.top = (base ? base.top + 1 - height : Math.max(8, Math.min(innerHeight - height - 8, y - 20))) + "px";
      if (seen) {
        box.style.setProperty("--room", seen.height + "px");
        box.style.setProperty("--under", Math.max(0, innerHeight - seen.offsetTop - seen.height) + "px");
      }
      // Each list starts on a whole pixel. Else its choices show in a part of a pixel above the heading that stays in view.
      for (const one of box.querySelectorAll<HTMLElement>(".choices")) {
        one.style.marginTop = "";
        const { top } = one.getBoundingClientRect();
        one.style.marginTop = parseFloat(getComputedStyle(one).marginTop) + Math.ceil(top) - top + "px";
      }
    };
  let open = tabs?.open,
    /** If a part has choices now. */
    full = (_part: string) => false;
  const again = (input.oninput = () => {
    clear.hidden = !input.value;
    fill();
    put();
    list.scrollTop = 0;
  });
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
  if (foot) foot.ariaExpanded = "true";
  addEventListener("pointerdown", outside, true);
  visualViewport?.addEventListener("resize", put);
  visualViewport?.addEventListener("scroll", put);
  // On a phone, the keyboard would cover the list.
  if (!matchMedia("(pointer: coarse)").matches) input.focus({ preventScroll: true });
}
