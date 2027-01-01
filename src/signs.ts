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
type Signed = Partial<Place> | Partial<Outpost>;
/** If the person set the number. */
function isSet(q: Partial<Place> & Partial<Outpost>, key: Key): boolean {
  const [name, item] = key.split(/ (.*)/);
  if (name === "goal") return !!q.goal && !q.goal.auto;
  if (name === "asks" || name === "fills") return q[name]?.[item] !== undefined;
  if (name === "in" || name === "out") return q.rates?.[name]?.[item] !== undefined;
  return q[name as "limit"] !== undefined;
}
/** The sign that the person chose for a field, also if it has no number yet. */
export const chosenSign = ({ signs }: Signed, key: Key): Sign | undefined => signs?.[key];
/** The sign that the person chose for a number. Without the number, a sign does nothing. */
export const ownSign = (q: Signed, key: Key): Sign | undefined => (isSet(q, key) ? chosenSign(q, key) : undefined);
export const signOf = (q: Signed, key: Exclude<Key, "goal" | `${"in" | "out"} ${string}`>): Sign => ownSign(q, key) ?? USUAL[key.split(" ")[0]];
/** Choose a sign, or forget it. */
export function setSign(q: Signed, key: Key, sign?: Sign) {
  const rest = { ...q.signs };
  delete rest[key];
  if (sign) rest[key] = sign;
  if (Object.keys(rest).length) q.signs = rest;
  else delete q.signs;
}
/** Forget the signs for items that the place or the outpost does not have any more. The others stay for the next number. */
export function dropSigns(q: Place | Outpost, has: (item: string) => boolean) {
  for (const key of Object.keys(q.signs ?? {}) as Key[]) {
    const item = key.split(/ (.*)/)[1];
    if (item && !isSet(q, key) && !has(item)) setSign(q, key);
  }
}
