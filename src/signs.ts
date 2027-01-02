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

/** How much the solver can be off, because it calculates with decimals. Nothing else is ignored. */
const SAME = 1e-6;
/** If there is less, or more, than the number of the person. */
export const isLess = (now: number, set: number) => now < set * (1 - SAME);
export const isMore = (now: number, set: number) => now > set * (1 + SAME);
/**
 * A number as text, beside one that is not the same. If both look the same in the usual way, it has more digits, such as 4.166 beside 4.17. The digits
 * after those are cut off, because a person who types a number that is possible must get it.
 */
export function numberBeside(v: number, other: number): string {
  const usual = numberFormat(v);
  if (usual !== numberFormat(other) || !(isLess(v, other) || isMore(v, other))) return usual;
  for (let digits = 3; digits < 7; digits++) {
    const cut = (n: number) => Math.floor(n * 10 ** digits * (1 + 1e-9)) / 10 ** digits;
    if (cut(v) !== cut(other)) return cut(v).toLocaleString("en-US", { maximumFractionDigits: digits });
  }
  return usual;
}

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
