// What a container, a depot, a sink or a Space Elevator takes in is at most what the belt into it carries. In the game that belt is then full, and the
// machines before it make less. Each input has one belt, thus this is for each input, and the items that come on one belt share it.
import { ItemMap, type Item } from "satisfactory-engine/factory";
import { isEnough, fastest, mostOn } from "./belts.ts";
import type { Place, Plan, Result, Sources } from "./plan.ts";
import { isLess, setSign, signOf } from "./signs.ts";
import { asksOf, fillsOf, isSink, shareOf } from "./sinks.ts";

/** An input whose belt can't bring more, with the most of each item that comes in there. */
export interface FullBelt {
  place: string;
  /** The opening. */
  port: string;
  most: ItemMap;
}
type Solver = (plan: Plan) => Result;

const sum = (rates: Iterable<number>) => [...rates].reduce((a, b) => a + b, 0),
  isSame = (a: FullBelt, b: FullBelt) => a.place === b.place && a.port === b.port;

/** What comes in at an input in a minute. */
function comesIn(plan: Plan, { flows }: Result, place: string, port: string): ItemMap {
  const all = new ItemMap();
  for (const l of plan.links) if (l.to === place && l.toPort === port) all.set(l.item, (all.get(l.item) ?? 0) + (flows[l.id] ?? 0));
  return all;
}
/** How much the person wants of an item there in any case, whatever belt brings it. */
const wantedAt = (plan: Plan, p: Place, item: Item) => asksOf(plan, p)?.get(item) ?? fillsOf(p)?.get(item) ?? 0;

/** The inputs that get more than one belt carries. Not those where the person wants more than that: then the page says that no belt is fast enough. */
function tooMuch(plan: Plan, sources: Sources, r: Result): FullBelt[] {
  const max = fastest(plan),
    most = mostOn(false, max);
  return plan.places
    .filter((p) => isSink(sources.get(p.source)))
    .flatMap((p) =>
      [...new Set(plan.links.flatMap((l) => (l.to === p.id ? [l.toPort] : [])))].flatMap((port): FullBelt[] => {
        const rates = comesIn(plan, r, p.id, port);
        if (isEnough(sum(rates.values()), false, max)) return [];
        // What the person wants has its place first, and the rest of the belt is for what else comes.
        const wanted = new ItemMap([...rates].map(([item, rate]) => [item, Math.min(rate, wantedAt(plan, p, item))])),
          left = most - sum(wanted.values());
        if (!(left > 1e-6)) return [];
        const more = shareOf(new ItemMap([...rates].map(([item, rate]) => [item, rate - wanted.get(item)!])), left);
        return [{ place: p.id, port, most: new ItemMap([...rates.keys()].map((item) => [item, wanted.get(item)! + more.get(item)!])) }];
      }),
    );
}
/** The same belt, where the items that could be more get what the others there do not use. */
function shared(plan: Plan, r: Result, belt: FullBelt): FullBelt {
  const rates = comesIn(plan, r, belt.place, belt.port),
    left = mostOn(false, fastest(plan)) - sum(rates.values()),
    held = [...rates].filter(([item, rate]) => !isLess(rate, belt.most.get(item)!));
  if (!(left > 1e-3) || !held.length || held.length === rates.size) return belt;
  return { ...belt, most: new ItemMap([...belt.most].map(([item, most]) => [item, held.some(([i]) => i === item) ? most + left / held.length : most])) };
}
/** The plan where each of these inputs has the rate of its belt as the most that comes in, as if the person had set that. */
function withMost(plan: Plan, belts: FullBelt[]): Plan {
  if (!belts.length) return plan;
  return {
    ...plan,
    fullBelts: belts,
    places: plan.places.map((p) => {
      const own = belts.filter((b) => b.place === p.id).flatMap((b) => [...b.most]);
      if (!own.length) return p;
      const q = { ...p, asks: new ItemMap([...(p.asks ?? []), ...own]) };
      // What is asked for stays so. There is more than that, thus all of the belt is used.
      for (const [item] of own) if (signOf(p, `asks ${item}`) !== "=" || !p.asks?.get(item)) setSign(q, `asks ${item}`, asksOf(plan, p)?.get(item) ? "=" : "<");
      return q;
    }),
  };
}
/** The place with a full belt where an item goes from here, also past others, if there is one. The nearest one comes first. */
export function fullAfter({ links, fullBelts = [] }: Pick<Plan, "links" | "fullBelts">, from: string, item: Item): string | undefined {
  // The list grows while it goes on.
  const ids = new Set([from]);
  for (const id of ids) {
    if (id !== from && fullBelts.some((b) => b.place === id && b.most.has(item))) return id;
    for (const l of links) if (l.from === id && l.item === item) ids.add(l.to);
  }
}
/** Solve a plan so that no input of a container or a sink gets more than its belt carries. What one can't take goes to the others, and that can fill their belts too. */
export function solveWithBelts(plan: Plan, sources: Sources, solve: Solver): Result {
  let belts: FullBelt[] = [],
    r = solve(plan);
  const turn = (next: FullBelt[]) => ((belts = next), (r = solve(withMost(plan, belts))));
  for (let left = 1 + 2 * plan.places.length; left > 0; left--) {
    const more = tooMuch(plan, sources, r),
      next = [...belts.filter((b) => !more.some((q) => isSame(b, q))).map((b) => shared(plan, r, b)), ...more];
    if (next.length === belts.length && next.every((b) => belts.includes(b))) break;
    turn(next);
  }
  // Where less comes now, because another belt is full before it, the belt is not what holds it back.
  const isFull = (b: FullBelt) => !isLess(sum(comesIn(plan, r, b.place, b.port).values()), mostOn(false, fastest(plan))),
    full = belts.filter(isFull);
  if (full.length < belts.length) {
    const before = { belts, r };
    turn(full);
    if (tooMuch(plan, sources, r).length) ({ belts, r } = before);
  }
  return { ...r, fullBelts: belts.filter(isFull) };
}
