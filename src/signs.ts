// Whether a number of the person is the most, the least, or exactly what they want.
import type { Outpost, Place } from "./plan.ts";

/** "<" is at most, "=" is exactly, and ">" is at least. */
export type Sign = "<" | "=" | ">";
/** In the order of the menu, with what the page shows. */
export const SIGNS: { sign: Sign; mark: string; text: string }[] = [
  { sign: "<", mark: "≤", text: "At most" },
  { sign: "=", mark: "=", text: "Exactly" },
  { sign: ">", mark: "≥", text: "At least" },
];
export const symbolOf = (sign: Sign) => SIGNS.find((q) => q.sign === sign)!.mark;
export const isSign = (v: unknown): v is Sign => SIGNS.some((q) => q.sign === v);

/** A number with a sign. One for an item has that after its name, such as "asks Desc_IronIngot". in and out are the rates of an outpost. */
export type Key = "goal" | "limit" | "clock" | "points" | "minutes" | `${"asks" | "fills" | "in" | "out"} ${string}`;
/** What the numbers mean if the person chose no sign. goal, in and out are not here: what they mean depends on what is connected (usualSign in plan.ts). */
const USUAL: Record<string, Sign> = { limit: "=", clock: "<", points: "=", minutes: "=", asks: "=", fills: ">" };
type Signed = Pick<Place | Outpost, "signs">;
/** The sign that the person chose. */
export const ownSign = ({ signs }: Signed, key: Key): Sign | undefined => signs?.[key];
export const signOf = (q: Signed, key: Exclude<Key, "goal" | `${"in" | "out"} ${string}`>): Sign => ownSign(q, key) ?? USUAL[key.split(" ")[0]];
/** Choose a sign, or forget it. */
export function setSign(q: Signed, key: Key, sign?: Sign) {
  const rest = { ...q.signs };
  delete rest[key];
  if (sign) rest[key] = sign;
  if (Object.keys(rest).length) q.signs = rest;
  else delete q.signs;
}
/** Forget the signs of the numbers that are not there any more. */
export function dropSigns(q: Place | Outpost) {
  const has = (key: string) => {
    const [name, item] = key.split(/ (.*)/);
    if ("source" in q) return name === "goal" ? !!q.goal && !q.goal.auto : name === "asks" || name === "fills" ? q[name]?.[item] !== undefined : q[name as "limit"] !== undefined;
    return q.rates?.[name as "in" | "out"]?.[item] !== undefined;
  };
  for (const key of Object.keys(q.signs ?? {})) if (!has(key)) setSign(q, key as Key);
}
