// The list that opens where a person lets go of a connection: the blueprints and the machines that fit there.
import { el } from "./dom";

export interface Choice {
  name: string;
  sub?: string;
  /** More words to find it with, such as its items. */
  words?: string;
  run(): void;
}
export interface Group {
  /** What the group is a part of. The groups of one part follow each other, below its name. */
  part?: string;
  /** Without a title, the choices show without a heading. */
  title: string;
  choices: Choice[];
  /** Only the title shows until a person presses it. */
  folded?: boolean;
}

let shut: (() => void) | undefined;
/** Open the list at a point of the window. find gives the groups for what the person typed. foot shows below the list. */
export function openChooser(title: string, x: number, y: number, find: (text: string) => Group[], closed: () => void = () => {}, foot?: HTMLElement) {
  shut?.();
  const back = document.activeElement as HTMLElement | null,
    input = el("input", { type: "search", placeholder: "Name or item", ariaLabel: "Find a blueprint or a machine", autocomplete: "off" }),
    list = el("div", { className: "choices" }),
    box = el("div", { className: "chooser", role: "dialog", ariaLabel: title }, el("h2", {}, title), input, list, ...(foot ? [foot] : [])),
    home = foot?.parentElement,
    close = () => {
      if (!shut) return;
      shut = undefined;
      removeEventListener("pointerdown", outside, true);
      if (foot) home!.append(foot);
      box.remove();
      if (back?.isConnected) back.focus({ preventScroll: true });
      closed();
    },
    outside = (e: Event) => box.contains(e.target as Node) || close(),
    fill = () => {
      const groups = find(input.value.trim().toLowerCase()).filter((g) => g.choices.length);
      list.replaceChildren(
        ...groups.flatMap((g, i): Node[] => {
          const part = g.part && g.part !== groups[i - 1]?.part ? [el("h3", { className: "part" }, g.part)] : [];
          const choices = g.choices.map((c) => {
            const b = el("button", { type: "button", onclick: () => (close(), c.run()) }, c.name);
            if (c.sub) b.append(el("small", {}, c.sub));
            return b;
          });
          if (g.folded) return [...part, el("details", {}, el("summary", {}, g.title, el("small", {}, String(choices.length))), ...choices)];
          return [...part, ...(g.title ? [el("h3", {}, g.title)] : []), ...choices];
        }),
      );
      if (!groups.length) list.append(el("p", { className: "soft" }, input.value ? "Nothing with this name." : "Nothing here fits."));
    },
    // The list keeps its place in the window when a group opens.
    put = () => {
      const { width, height } = box.getBoundingClientRect();
      box.style.left = Math.max(8, Math.min(innerWidth - width - 8, x)) + "px";
      box.style.top = Math.max(8, Math.min(innerHeight - height - 8, y - 20)) + "px";
    };
  input.oninput = () => (fill(), put());
  list.addEventListener(
    "toggle",
    (e) => {
      put();
      // A group that opens shows its first choices.
      const group = e.target as HTMLDetailsElement;
      if (group.open) list.scrollTop += group.getBoundingClientRect().top - list.getBoundingClientRect().top;
    },
    true,
  );
  box.onkeydown = (e) => {
    const buttons = [...list.querySelectorAll<HTMLElement>("button, summary")].filter((b) => b.checkVisibility()),
      i = buttons.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && i < 0) buttons[0]?.click();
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
  // On a phone, the keyboard would cover the list.
  if (!matchMedia("(pointer: coarse)").matches) input.focus({ preventScroll: true });
}
