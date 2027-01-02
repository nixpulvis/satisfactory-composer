// What a container, a depot, a sink or a Space Elevator takes in is at most what the belt into it carries. In the game that belt is then full, and the
// machines before it make less. Each input has one belt, thus this is for each input, and the items that come on one belt share it.
import { ItemMap, type Item } from "satisfactory-engine/factory";
import { isEnough, maxBelt, mostOn } from "./belts.ts";
import { isElevator } from "./elevator.ts";
import { connect, giveWork, newId, work, type Place, type Plan, type Result, type Sources } from "./plan.ts";
import { copied } from "./saved.ts";
import { isLess, setSign, signOf } from "./signs.ts";
import { asksOf, fillsOf, isSink, shareOf, SMART } from "./sinks.ts";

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
  const max = maxBelt(plan),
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
    left = mostOn(false, maxBelt(plan)) - sum(rates.values()),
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
/** If a person can build more of it beside it. There is only one Space Elevator. */
export const canBeBeside = ({ source }: Pick<Place, "source">) => !isElevator(source);
/** Put more of a container, a depot or a sink beside it, with the same connections, until there are this many. They share its rates. This gives the new ones, or what is wrong. */
export function putBeside(plan: Plan, sources: Sources, p: Place, count: number): Place[] | string {
  const own = plan.links.filter((l) => l.to === p.id || l.from === p.id),
    at = (id: string) => plan.places.find((q) => q.id === id)!,
    part = (rates?: ItemMap) => rates && new ItemMap([...rates].map(([item, rate]) => [item, rate / count]));
  if (p.asks) p.asks = part(p.asks);
  if (p.fills) p.fills = part(p.fills);
  if (p.points) p.points /= count;
  const some: Place[] = [];
  for (let n = 1; n < count; n++) {
    const q = { ...copied({ places: [p], links: [] }).places[0], id: newId(plan.places) };
    plan.places.push(q);
    some.push(q);
    for (const l of own) {
      const [from, to] = [l.from, l.to].map((id) => (id === p.id ? q : at(id))),
        // At a Smart Splitter, it comes from the same output.
        port = from.source === SMART ? sources.get(SMART)!.piece.ports.find((o) => o.id === l.fromPort) : undefined,
        bad = connect(plan, sources, from, to, l.item, { from: port });
      if (bad) return bad;
    }
  }
  return some;
}
/** How many of it there must be, so that no belt into them is full. Each one more lets more come in, thus this tries it. */
export function neededBeside(plan: Plan, sources: Sources, p: Place): number {
  for (let count = 2, before = 0; ; count++) {
    const next = copied(plan),
      some = putBeside(
        next,
        sources,
        next.places.find((q) => q.id === p.id)!,
        count,
      );
    // Another one has no place, such as at a Conveyor Splitter with three outputs.
    if (typeof some === "string") return Math.max(2, count - 1);
    giveWork(next, sources);
    const r = work(next, sources),
      ids = [p.id, ...some.map((q) => q.id)],
      comes = next.links.reduce((sum, l) => sum + (ids.includes(l.to) ? (r.flows[l.id] ?? 0) : 0), 0);
    if (![...r.fullBelts.map((b) => b.place), ...r.problems.map((q) => q.beside)].some((id) => id && ids.includes(id))) return count;
    // One more brings nothing more.
    if (!(comes > before + 1e-6)) return Math.max(2, count - 1);
    before = comes;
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
  const isFull = (b: FullBelt) => !isLess(sum(comesIn(plan, r, b.place, b.port).values()), mostOn(false, maxBelt(plan))),
    full = belts.filter(isFull);
  if (full.length < belts.length) {
    const before = { belts, r };
    turn(full);
    if (tooMuch(plan, sources, r).length) ({ belts, r } = before);
  }
  return { ...r, fullBelts: belts.filter(isFull) };
}
