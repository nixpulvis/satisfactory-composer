// The outposts that a person made, in all of their plans, so that they can add a copy of one, as they add a blueprint.
import { Item } from "satisfactory-engine/factory";
import { readPlan } from "./mend.ts";
import { colorOf, copyOf, mendOutposts, pathTo, placesIn, tradeOf, type Clip } from "./outposts.ts";
import { isAny } from "./sinks.ts";
import { baseOf } from "./fuels.ts";
import type { Outpost, Place, Plan, Result, Sources } from "./plan.ts";

/** What a row says about an outpost. The browser keeps it beside the plan, because it takes time to work out a plan that does not show. */
export interface OutpostRow {
  id: string;
  name: string;
  /** The names of the outposts that it is in, from the factory. */
  path: string[];
  /** The outermost outpost that it is in, or its own id. */
  root: string;
  /** As in the graph. */
  color: string;
  /** What goes in (below 0) and out, by the keys of the items. Without it, nobody has worked out the plan yet. The rows show no rates, because a copy has its own. */
  net?: [string, number][];
  /** The blueprints and machines in it. Without any, it is empty. */
  sources: string[];
}
/**
 * What an outpost makes above all: the item that brings the most points in an AWESOME Sink with its rate. Without one that a sink takes, it is the fluid or
 * the item with the highest rate, and power only if nothing else comes out.
 */
export function mainOutput(net: ReadonlyMap<Item, number>): Item | undefined {
  const rank = (item: Item) => (item === Item.power ? 0 : item.sinkPoints ? 2 : 1),
    value = (item: Item) => net.get(item)! * (item.sinkPoints || 1);
  return [...net.keys()].filter((i) => net.get(i)! > 0).sort((a, b) => rank(b) - rank(a) || value(b) - value(a))[0];
}
/** The outposts of a plan by their paths, thus each one comes right before those in it. */
function byPath(plan: Plan): { o: Outpost; path: string[]; root: string }[] {
  const compare = (a: Outpost[], b: Outpost[]) => {
    const i = a.findIndex((o, n) => o !== b[n]);
    if (i < 0 || !b[i]) return a.length - b.length;
    // Two with the same name keep their own outposts together.
    return a[i].name.localeCompare(b[i].name, "en", { numeric: true }) || plan.outposts!.indexOf(a[i]) - plan.outposts!.indexOf(b[i]);
  };
  return (plan.outposts ?? [])
    .map((o) => pathTo(plan, o.id))
    .sort(compare)
    .map((all) => ({ o: all.at(-1)!, path: all.slice(0, -1).map((o) => o.name), root: all[0].id }));
}
/** The outposts of a plan that has its numbers. */
export const rowsOf = (plan: Plan, sources: Sources, result: Result, production: (places: Place[]) => number): OutpostRow[] =>
  byPath(plan).map(({ o, path, root }) => {
    const places = placesIn(plan, o.id),
      { in: needs, out } = tradeOf(plan, sources, result, o.id),
      net = new Map<Item, number>(),
      made = production(places);
    if (made) net.set(Item.power, made);
    for (const [item, v] of out) net.set(item, (net.get(item) ?? 0) + v);
    for (const [item, v] of needs) net.set(item, (net.get(item) ?? 0) - v);
    return {
      id: o.id,
      name: o.name,
      path,
      root,
      color: colorOf(plan, o.id),
      net: [...net].filter(([item, v]) => !isAny(item) && Math.abs(v) > 1e-6).map(([item, v]): [string, number] => [item.key, v]),
      sources: [...new Set(places.map((p) => p.source))],
    };
  });
/** The same for a plan that the browser keeps, from its text. kept is what the page knew about them when the plan showed the last time. */
export function keptRows(text: string, kept: string | null): OutpostRow[] {
  try {
    const plan = readPlan(text);
    mendOutposts(plan);
    let known: OutpostRow[] = [];
    try {
      known = JSON.parse(kept ?? "[]");
    } catch {
      // Then the rows have no rates.
    }
    return byPath(plan).map(({ o, path, root }) => {
      const { net } = (Array.isArray(known) && known.find((k) => k?.id === o.id)) || ({} as Partial<OutpostRow>);
      return { id: o.id, name: o.name, path, root, color: colorOf(plan, o.id), net, sources: [...new Set(placesIn(plan, o.id).map((p) => p.source))] };
    });
  } catch {
    // The page can't read that plan. Its tab says so.
    return [];
  }
}
/** An outpost of a kept plan, with the files of its blueprints. */
export function clipFrom(text: string, id: string): Clip & { files: ReturnType<typeof readPlan>["files"] } {
  const plan = readPlan(text);
  mendOutposts(plan);
  const clip = copyOf(plan, [id]),
    used = new Set(clip.places.map((p) => baseOf(p.source)));
  return { ...clip, files: (plan.files ?? []).filter((f) => used.has("file:" + f.name)) };
}
