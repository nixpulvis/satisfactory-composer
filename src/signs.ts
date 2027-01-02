// Whether a number of the person is the most, the least, or exactly what they want.
import { Item, numberFormat } from "satisfactory-engine/factory";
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

/**
 * If there is less than the number of the person. A clock speed has only so many digits, and people type a rate as the page shows it, such as 4.17 for
 * 25/6, so what looks the same is the same.
 */
export const isLess = (now: number, set: number) => now < set * 0.9995 && numberFormat(now) !== numberFormat(set);

/** A number with a sign. One for an item has that after its name, such as "asks Desc_IronIngot". in and out are the rates of an outpost. */
export type Key = "output" | "limit" | "clock" | "points" | "minutes" | `${"asks" | "fills" | "in" | "out"} ${string}`;
/** What the numbers mean if the person chose no sign. output, in and out are not here: what they mean depends on what is connected (usualSign in plan.ts). */
const USUAL: Record<string, Sign> = { limit: "=", clock: "<", points: "=", minutes: "=", asks: "=", fills: ">" };
type Signed = Partial<Place> | Partial<Outpost>;
/** If the person set the number. */
function isSet(q: Partial<Place> & Partial<Outpost>, key: Key): boolean {
  const [name, of] = key.split(/ (.*)/),
    item = Item.of(of);
  if (name === "output") return !!q.output && !q.output.auto;
  if (name === "asks" || name === "fills") return q[name]?.get(item) !== undefined;
  if (name === "in" || name === "out") return q.rates?.[name]?.get(item) !== undefined;
  return q[name as "limit"] !== undefined;
}
/** The sign that the person chose for a number. */
export const ownSign = (q: Signed, key: Key): Sign | undefined => (isSet(q, key) ? q.signs?.[key] : undefined);
export const signOf = (q: Signed, key: Exclude<Key, "output" | `${"in" | "out"} ${string}`>): Sign => ownSign(q, key) ?? USUAL[key.split(" ")[0]];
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
  for (const key of Object.keys(q.signs ?? {}) as Key[]) if (!isSet(q, key)) setSign(q, key);
}
