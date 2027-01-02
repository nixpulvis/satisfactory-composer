// The most that a sink or a storage takes of what is left over: what a Dimensional Depot uploads in a minute, and what the person set as at most. What
// is more goes to the others that take what is left over, or it stays where it is.
import { ItemMap, Item } from "satisfactory-engine/factory";
import type { Solution } from "./piece.ts";
import { gatesIn, hasMost, timesThrough } from "./gates.ts";
import { needsOf } from "./elevator.ts";
import { isOpen } from "./outposts.ts";
import { takesRest, type Joint, type Place, type Plan, type Sources } from "./plan.ts";
import { signOf } from "./signs.ts";
import { asksOf, DEPOT, isJoined, sunkAt, takesParts, shareOf, uploadOf } from "./sinks.ts";

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

/** The most of some items together. */
interface Limit {
  items: Item[];
  most: number;
  /** How much one of an item counts, if that is not 1. */
  worth?: (item: Item) => number;
  /** It holds also for what the place asks for. */
  strict?: boolean;
}
/** What a place takes at most. stays is how much of an item goes on from it. */
function limitsAt(plan: Plan, p: Place, sent: (item: Item) => number): Limit[] {
  const items = sunkAt(plan, p.id),
    free = items.filter((i) => !p.asks?.get(i)),
    limits: Limit[] = items.filter((i) => p.asks?.get(i) && signOf(p, `asks ${i}`) !== ">").map((i) => ({ items: [i], most: p.asks!.get(i)! }));
  if (p.source === DEPOT) limits.push({ items, most: uploadOf(plan) });
  if (p.points && signOf(p, "points") === "<") limits.push({ items, most: p.points, worth: (i) => i.sinkPoints });
  if (p.minutes && signOf(p, "minutes") === ">") for (const [i, count] of needsOf(p.source)) if (free.includes(i)) limits.push({ items: [i], most: count / p.minutes });
  for (const [i, rate] of p.fills ?? []) if (signOf(p, `fills ${i}`) !== ">" && isJoined(plan, p, i)) limits.push({ items: [i], most: rate + sent(i), strict: true });
  return limits;
}

/** Change the flows, so that no place gets more than it takes. This gives what then has no place to go, by the machines that make it. */
export function limitSinks(plan: Plan, sources: Sources, s: Solution): { from: string; item: Item; rate: number }[] {
  const at = new Map(plan.places.map((p) => [p.id, p])),
    speed = uploadOf(plan),
    into = (id: string) => sum(plan.links.filter((l) => l.to === id).map((l) => s.flows[l.id] ?? 0)),
    isDepot = (id: string) => at.get(id)?.source === DEPOT,
    flow = (id: string, item: Item, end: "from" | "to") => sum(plan.links.filter((l) => l[end] === id && l.item === item).map((l) => s.flows[l.id] ?? 0)),
    limitsOf = (id: string) => limitsAt(plan, at.get(id)!, (item) => flow(id, item, "from")),
    comesIn = (id: string, { items, worth = () => 1 }: Limit) => sum(items.map((i) => worth(i) * flow(id, i, "to"))),
    /** How much more fits in the place itself, and through the rates of the outposts. An output rate has all that it permits already. */
    room = (l: Joint) =>
      Math.max(
        0,
        Math.min(
          ...gatesIn(plan)
            .filter((g) => timesThrough(plan, g, l))
            .filter((g) => g.most < Infinity)
            .map((g) => (g.out ? 0 : g.rate - sum(plan.links.map((q) => timesThrough(plan, g, q) * (s.flows[q.id] ?? 0))))),
          ...limitsOf(l.to)
            .filter((q) => q.items.includes(l.item))
            .map((q) => (q.most - comesIn(l.to, q)) / (q.worth?.(l.item) ?? 1)),
          Infinity,
        ),
      ),
    add = (l: Joint, rate: number) => (s.flows[l.id] = (s.flows[l.id] ?? 0) + rate),
    left: { from: string; item: Item; rate: number }[] = [];
  /** Give some of an item to the others that take what is left over: to the depots with room, then to the containers, and then to the sinks. */
  const give = (from: string, item: Item, rate: number, seen: string[] = []) => {
    const takers = plan.links.filter((l) => l.from === from && l.item === item && !seen.includes(l.to) && takesRest(plan, sources, l) && room(l) > 1e-6),
      containers = takers.filter((l) => takesParts(at.get(l.to)!.source) && !isDepot(l.to)),
      sinks = takers.filter((l) => !takesParts(at.get(l.to)!.source));
    // The ones with the least room come first, thus the others share what those can't take.
    const depots = takers
      .filter((l) => isDepot(l.to))
      .map((l) => ({ l, room: Math.max(0, speed - into(l.to)) }))
      .sort((a, b) => a.room - b.room);
    depots.forEach(({ l }, i) => {
      const part = Math.min(rate / (depots.length - i), Math.max(0, speed - into(l.to)), room(l));
      add(l, part);
      rate -= part;
    });
    // The sinks get what the containers have no room for.
    for (const some of [containers, sinks])
      some
        .sort((a, b) => room(a) - room(b) || 0)
        .forEach((l, i) => {
          const part = Math.min(rate / (some.length - i), room(l));
          if (part < 1e-6) return;
          add(l, part);
          rate -= part;
          s.runs[l.to] ||= 1;
          if (some === containers) give(l.to, item, part, [...seen, from]);
        });
    if (rate < 1e-6) return;
    const p = at.get(from)!,
      goesOut = isOpen(plan, p, item) && !hasMost(plan, p, item);
    // What a container can't bring on stays in it.
    if (takesParts(p.source) && !goesOut) return;
    s.spare[from] = new ItemMap([...s.spare[from], [item, (s.spare[from]?.get(item) ?? 0) + rate]]);
    if (!goesOut) left.push({ from, item, rate });
  };
  /** Take away what is too much for a place, and say from where that came. */
  const takeBack = () => {
    const more: Parameters<typeof give>[] = [];
    for (const p of plan.places) {
      // What came back to it in this round goes to others after it first.
      if (more.some(([from]) => from === p.id)) continue;
      for (const limit of limitsOf(p.id)) {
        const { items, most, worth = () => 1, strict } = limit;
        if (!(comesIn(p.id, limit) - most > 1e-6)) continue;
        const asks = asksOf(plan, p),
          /** What it asks for stays. */
          kept = (i: Item) => (strict ? 0 : Math.min(flow(p.id, i, "to"), asks?.get(i) ?? 0)),
          comes = new ItemMap(items.map((i) => [i, worth(i) * (flow(p.id, i, "to") - kept(i))])),
          gets = shareOf(comes, most - sum(items.map((i) => worth(i) * kept(i))));
        for (const i of items) {
          const over = (comes.get(i)! - gets.get(i)!) / worth(i),
            all = flow(p.id, i, "to");
          // One that carries nothing can be without a flow.
          if (!(over > 1e-6)) continue;
          for (const l of plan.links.filter((l) => l.to === p.id && l.item === i)) {
            const part = ((s.flows[l.id] ?? 0) * over) / all;
            add(l, -part);
            if (part > 1e-6) more.push([l.from, l.item, part]);
          }
        }
      }
    }
    return more;
  };
  // What one in a line can't take comes back to the one before it, and that can be too much for this one. Each round goes one place back.
  for (let i = 0; i <= plan.places.length; i++) {
    const more = takeBack();
    if (!more.length) break;
    for (const q of more) give(...q);
  }
  return left;
}
