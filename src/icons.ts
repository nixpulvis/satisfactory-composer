// The icons of the items, as the game shows them. They are all in one picture, which tools/icons.mjs makes.
import type { Item } from "satisfactory-engine/factory";
import { el } from "./dom.ts";
import order from "./icons.json" with { type: "json" };

/** The pixels of one icon in the picture, and how many are in a row there. */
export const SIZE = 64,
  COLUMNS = 16;
const spots = new Map(order.map((key, i): [string, [number, number]] => [key, [i % COLUMNS, Math.floor(i / COLUMNS)]])),
  rows = Math.ceil(order.length / COLUMNS);

/** The icon of an item, or nothing for what has none, such as power. Its name is always beside it, thus a screen reader does not need it. */
export function iconOf(item?: Item): HTMLElement | undefined {
  const spot = item && spots.get(item.key);
  if (!spot) return;
  const icon = el("div", { className: "item-icon", ariaHidden: "true" });
  icon.style.backgroundPosition = `${(spot[0] / (COLUMNS - 1)) * 100}% ${(spot[1] / (rows - 1)) * 100}%`;
  icon.style.backgroundSize = `${COLUMNS * 100}% ${rows * 100}%`;
  return icon;
}
