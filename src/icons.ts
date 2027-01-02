// The icons of the items and the buildings, as the game shows them. They are all in one picture, which tools/icons.mjs makes.
import { el, type Child } from "./dom.ts";
import order from "./icons.json" with { type: "json" };

/** The pixels of one icon in the picture, and how many are in a row there. */
export const SIZE = 64,
  COLUMNS = 16;
const spots = new Map(order.map((key, i): [string, [number, number]] => [key, [i % COLUMNS, Math.floor(i / COLUMNS)]])),
  rows = Math.ceil(order.length / COLUMNS);

/** If there is an icon for the key of an item, or for the type of a building. */
export const hasIcon = (key: string) => spots.has(key);
/** The icon of an item or a building, or nothing for what has none, such as power. Its name is always beside it, thus a screen reader does not need it. */
export function iconOf(key?: string): HTMLElement | undefined {
  const spot = key && spots.get(key);
  if (!spot) return;
  const icon = el("div", { className: "item-icon", ariaHidden: "true" });
  icon.style.backgroundPosition = `${(spot[0] / (COLUMNS - 1)) * 100}% ${(spot[1] / (rows - 1)) * 100}%`;
  icon.style.backgroundSize = `${COLUMNS * 100}% ${rows * 100}%`;
  return icon;
}

/** A text with its icon in front of it, or without one if there is none. */
export function pictured(key: string | undefined, ...text: Child[]): HTMLElement {
  const icon = iconOf(key);
  return el("span", { className: icon ? "named" : "" }, ...(icon ? [icon] : []), ...text);
}
