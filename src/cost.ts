// What a plan costs to build. The library knows the cost of each building, and this adds them up. Power Shards and Somersloops do not count here, because
// the page lists them on their own.
import { Belt, Building, type Factory, Hypertube, Item, ItemMap, Lift, Pipe } from "satisfactory-engine/factory";
import type { Vec3 } from "./router.ts";

const SLOTS = [Item.of("Desc_CrystalShard"), Item.of("Desc_WAT1")],
  known = new Map<string, Costs>();
/** What some buildings cost together, and the names of those with a cost that nobody knows, such as from a mod. */
export interface Costs {
  items: ItemMap;
  unknown: Set<string>;
}
export const noCosts = (): Costs => ({ items: new ItemMap(), unknown: new Set() });

/** Add n times a cost. */
export function addCosts(to: Costs, { items, unknown }: Costs, n = 1) {
  for (const [item, count] of items) to.items.set(item, (to.items.get(item) ?? 0) + n * count);
  for (const name of unknown) to.unknown.add(name);
}
const costsOf = (...some: Pick<Building, "cost" | "name">[]): Costs => {
  const all = noCosts();
  for (const { cost, name } of some) addCosts(all, { items: new ItemMap(cost), unknown: new Set(cost ? [] : [name]) });
  return all;
};
function remembered(key: string, make: () => Costs): Costs {
  if (!known.has(key)) known.set(key, make());
  return known.get(key)!;
}
export const costsOfType = (type: string) => remembered(type, () => costsOf(Building.from({ id: type, type, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] })));
/** Without what is in the slots of its machines. */
export function costsOfFactory(factory: Factory): Costs {
  const items = new ItemMap(factory.cost);
  for (const m of factory.machines)
    for (const [item, n] of m.cost ?? [])
      if (SLOTS.includes(item)) {
        const rest = (items.get(item) ?? 0) - n;
        if (rest > 0) items.set(item, rest);
        else items.delete(item);
      }
  return { items, unknown: new Set(factory.buildings.filter((b) => !b.cost).map((b) => b.name)) };
}
export const costsOfTube = (length: number) => costsOf(new Hypertube([[0, 0, 0], [length, 0, 0]])); // prettier-ignore
/** A belt or a pipe along a path. Where a belt goes straight up or down, it is a lift, which costs more. */
export function costsOfLine(pipe: boolean, mark: number, path: Vec3[]): Costs {
  const runs: { up: boolean; length: number }[] = [];
  path.slice(1).forEach((to, i) => {
    const from = path[i],
      length = Math.hypot(...to.map((v, k) => v - from[k])),
      up = !pipe && Math.hypot(to[0] - from[0], to[2] - from[2]) < 0.01,
      last = runs.at(-1);
    if (length < 0.01) return;
    if (last?.up === up) last.length += length;
    else runs.push({ up, length });
  });
  const Line = pipe ? Pipe : Belt;
  return costsOf(...runs.map(({ up, length }) => (up ? new Lift({ height: length, mark }) : new Line([[0, 0, 0], [length, 0, 0]], { mark })))); // prettier-ignore
}
