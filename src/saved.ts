// A plan as text: in the browser, for Undo, on the clipboard, and on its way to the worker. There, each item is its key. Here they become objects again.
// It does not look if the values are good: mend.ts does that for what comes from outside.
import { Item, ItemMap, Unlocks } from "satisfactory-engine/factory";
import type { Clip } from "./outposts.ts";
import type { Joint, Outpost, Place, Plan } from "./plan.ts";
import { ruleOf } from "./sinks.ts";

const /** Older plans have another key for the power. */
  itemOf = (v: unknown) => (v instanceof Item ? v : v === "power" ? Item.power : Item.of(String(v))),
  mapOf = <Value>(v: object): ItemMap<Value> => new ItemMap<Value>((v instanceof Map ? [...v] : Object.entries(v)).map(([k, value]) => [itemOf(k), value])),
  /** The same object with other values for some of its keys, if it has them. */
  withValues = <T extends object>(data: T, change: { [K in keyof T]?: (v: NonNullable<T[K]>) => unknown }): T => {
    const all = { ...data };
    for (const key in change) if (all[key]) all[key] = change[key]!(all[key]!) as T[typeof key];
    return all;
  },
  withItem = <T extends { item: Item }>(v: T): T => ({ ...v, item: itemOf(v.item) });

export const jointFrom: (data: Joint) => Joint = withItem;
export const placeFrom = (data: Place): Place =>
  withValues(data, {
    output: (v) => withValues(withItem(v), { input: itemOf }),
    rules: (v) => Object.fromEntries(Object.entries(v).map(([side, rule]) => [side, typeof rule === "string" ? ruleOf(rule) : rule])),
    asks: mapOf,
    fills: mapOf,
    sends: mapOf,
    gets: mapOf,
    brings: mapOf,
    mix: mapOf,
  });
export const outpostFrom = (data: Outpost): Outpost => withValues(data, { rates: (v) => withValues(v, { in: mapOf, out: mapOf }) });
/** A plan, or a part of one, from what JSON.parse gives. */
export const planFrom = <T extends Plan | Clip>(data: T): T => ({
  ...data,
  places: data.places.map(placeFrom),
  links: data.links.map(jointFrom),
  ...("unlocked" in data && data.unlocked && { unlocked: Unlocks.from([...data.unlocked].map(String)) }),
  ...(data.outposts && { outposts: data.outposts.map(outpostFrom) }),
});
/** The plan in a text of this page. */
export const planIn = (text: string): Plan => planFrom(JSON.parse(text));
/** A copy of a plan or of a part of it. A change of one does not change the other. */
export const copied = <T extends Plan | Clip>(data: T): T => planFrom(JSON.parse(JSON.stringify(data)));
