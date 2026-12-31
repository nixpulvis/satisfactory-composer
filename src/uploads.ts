// The Dimensional Depots: each one uploads only so much in a minute. What is more goes to the others that take what is left over, or it stays where it is.
import type { Solution } from "satisfactory-blueprint-viewer/plan";
import { hasRate } from "./gates.ts";
import { isOpen, shownAs } from "./outposts.ts";
import { toSink, type Joint, type Plan, type Sources } from "./plan.ts";
import { asksOf, DEPOT, takesParts, shareOf, uploadOf } from "./sinks.ts";

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

/** Change the flows, so that no depot gets more than it uploads. This gives what then has no place to go, by the machines that make it. */
export function limitDepots(plan: Plan, sources: Sources, s: Solution): { from: string; item: string; rate: number }[] {
  const at = new Map(plan.places.map((p) => [p.id, p])),
    speed = uploadOf(plan),
    into = (id: string) => sum(plan.links.filter((l) => l.to === id).map((l) => s.flows[l.id] ?? 0)),
    isDepot = (id: string) => at.get(id)?.source === DEPOT,
    /** A connection through a rate of an outpost has what that rate permits, thus it gets no more. */
    isGated = (l: Joint) =>
      (plan.outposts ?? []).some(({ id, rates }) => {
        const [a, b] = [!!shownAs(plan, l.from, id), !!shownAs(plan, l.to, id)];
        return (rates?.out?.[l.item] !== undefined && a && !b) || (rates?.in?.[l.item] !== undefined && b && !a);
      }),
    add = (l: Joint, rate: number) => (s.flows[l.id] = (s.flows[l.id] ?? 0) + rate),
    left: { from: string; item: string; rate: number }[] = [];
  /** Give some of an item to the others that take what is left over: to the depots with room, then to the containers, and then to the sinks. */
  const give = (from: string, item: string, rate: number, seen: string[] = []) => {
    const takers = plan.links.filter((l) => l.from === from && l.item === item && !seen.includes(l.to) && toSink(plan, sources, l) && !isGated(l)),
      containers = takers.filter((l) => takesParts(at.get(l.to)!.source) && !isDepot(l.to)),
      sinks = takers.filter((l) => !takesParts(at.get(l.to)!.source));
    // The ones with the least room come first, thus the others share what those can't take.
    const depots = takers
      .filter((l) => isDepot(l.to))
      .map((l) => ({ l, room: Math.max(0, speed - into(l.to)) }))
      .sort((a, b) => a.room - b.room);
    depots.forEach(({ l }, i) => {
      const part = Math.min(rate / (depots.length - i), Math.max(0, speed - into(l.to)));
      add(l, part);
      rate -= part;
    });
    if (rate < 1e-6) return;
    const rest = containers.length ? containers : sinks;
    for (const l of rest) {
      add(l, rate / rest.length);
      s.runs[l.to] ||= 1;
      if (containers.length) give(l.to, item, rate / rest.length, [...seen, from]);
    }
    if (rest.length) return;
    const p = at.get(from)!,
      goesOut = isOpen(plan, p, item) && !hasRate(plan, p, item);
    // What a container can't bring on stays in it.
    if (takesParts(p.source) && !goesOut) return;
    s.spare[from] = { ...s.spare[from], [item]: (s.spare[from]?.[item] ?? 0) + rate };
    if (!goesOut) left.push({ from, item, rate });
  };
  const more: Parameters<typeof give>[] = [];
  for (const p of plan.places) {
    if (p.source !== DEPOT || !(into(p.id) - speed > 1e-6)) continue;
    const asks = asksOf(plan, p),
      rests = plan.links.filter((l) => l.to === p.id && !asks?.[l.item]),
      comes: Record<string, number> = {};
    for (const l of rests) comes[l.item] = (comes[l.item] ?? 0) + (s.flows[l.id] ?? 0);
    const gets = shareOf(comes, speed - (into(p.id) - sum(Object.values(comes))));
    for (const l of rests) {
      // One that carries nothing can be without a flow.
      if (!(comes[l.item] > 0)) continue;
      const part = (s.flows[l.id] ?? 0) * (1 - gets[l.item] / comes[l.item]);
      add(l, -part);
      if (part > 1e-6) more.push([l.from, l.item, part]);
    }
  }
  for (const q of more) give(...q);
  return left;
}
