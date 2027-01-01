// The rates that a person sets for what goes in and out of an outpost, as the solver of the library takes them.
import type { Cap, Link, Stop } from "satisfactory-engine/plan";
import { outOf, pathTo, placesIn, shownAs, type Level } from "./outposts.ts";
import { stepsOf } from "./through.ts";
import type { Joint, Place, Plan, Sources } from "./plan.ts";

/** A rate of a person. */
export interface Gate {
  id: string;
  outpost: string;
  item: string;
  out: boolean;
  /** The most in a minute. */
  rate: number;
}
/** The rates in some outposts, or in all of them, those of the outer ones first. */
export const gatesIn = (plan: Plan, some = (plan.outposts ?? []).map((o) => o.id)): Gate[] =>
  (plan.outposts ?? [])
    .filter((o) => some.includes(o.id))
    .sort((a, b) => pathTo(plan, a.id).length - pathTo(plan, b.id).length)
    .flatMap((o) =>
      (["out", "in"] as const).flatMap((way) =>
        Object.entries(o.rates?.[way] ?? {}).map(([item, rate]) => ({ id: [way, o.id, item].join(" "), outpost: o.id, item, out: way === "out", rate })),
      ),
    );
/** Set the rate of an item, or take it away. An output with a rate goes out of the outpost, also if others in it use some of it. */
export function setRate(plan: Plan, outpost: string, item: string, out: boolean, rate?: number) {
  const o = plan.outposts!.find((q) => q.id === outpost)!,
    way = out ? "out" : "in",
    { [item]: _, ...rest } = o.rates?.[way] ?? {},
    rates = { ...o.rates, [way]: rate === undefined ? rest : { ...rest, [item]: rate } };
  for (const k of ["in", "out"] as const) if (rates[k] && !Object.keys(rates[k]).length) delete rates[k];
  if (Object.keys(rates).length) o.rates = rates;
  else delete o.rates;
}
/** How many times a connection crosses the edge of the outpost of a rate. Past containers, a line can leave an outpost and come back. */
export const timesThrough = (plan: Plan, { outpost, item, out }: Pick<Gate, "outpost" | "item" | "out">, l: Joint) => {
  const isIn = (id: string) => !!shownAs(plan, id, outpost);
  return l.item === item ? stepsOf(l).filter((q) => (out ? isIn(q.from) && !isIn(q.to) : !isIn(q.from) && isIn(q.to))).length : 0;
};
/** If a person set a rate for what a place sends out. */
export const hasRate = (plan: Plan, p: Place, item: string) => pathTo(plan, p.in).some((o) => o.rates?.out?.[item] !== undefined);

/**
 * What the rates mean for the solver. An output where nothing is connected outside is an end of its own, which needs all of its rate. Each other
 * rate is the most that its connections carry together.
 */
export function solverGates(plan: Plan, sources: Sources, toSink: (l: Joint) => boolean, isOpen: (p: Place, item: string) => boolean, runs: (p: Place) => boolean) {
  const stops: Stop[] = [],
    links: Link[] = [],
    caps: Cap[] = [],
    net = (p: Place, item: string) => sources.get(p.source)?.piece.net[item] ?? 0,
    /** What goes through a rate two times is there twice. */
    idsOf = (g: Gate, some: Joint[]) => some.flatMap((l) => Array<string>(timesThrough(plan, g, l)).fill(l.id));
  for (const g of gatesIn(plan)) {
    const { id, outpost, item, out, rate } = g,
      all = placesIn(plan, outpost as Level),
      own = new Set(all.map((p) => p.id)),
      crossing = plan.links.filter((l) => timesThrough(plan, g, l)),
      // The ends of the outposts around this one take from it too.
      ends = links.filter((l) => out && l.item === item && own.has(l.from));
    if (!out) {
      const rest = all.filter((p) => net(p, item) < 0 && (isOpen(p, item) || !plan.links.some((l) => l.to === p.id && l.item === item)));
      if (crossing.length || rest.length) caps.push({ id, rate, links: idsOf(g, crossing), rest: rest.map((p) => ({ stop: p.id, item })) });
      continue;
    }
    // Without one that runs, because of a standby, nothing goes out, and that is no problem.
    const makers = all.filter((p) => net(p, item) > 0 && runs(p));
    if (!makers.length && !crossing.length) continue;
    if (ends.length || crossing.some((l) => !toSink(l))) {
      // What is left goes out too, unless a sink in here takes it.
      const rest = makers.filter((p) => !plan.links.some((l) => l.from === p.id && l.item === item && own.has(l.to) && toSink(l)));
      caps.push({ id, rate, links: [...idsOf(g, crossing), ...ends.map((l) => l.id)], rest: rest.map((p) => ({ stop: p.id, item })) });
      continue;
    }
    const sent = makers.filter((p) => outOf(plan, p, item).some((o) => o.id === outpost)),
      unused = makers.filter((p) => !plan.links.some((l) => l.from === p.id && l.item === item));
    stops.push({ id, piece: { net: { [item]: -rate, [id]: rate } }, goal: { item: id, rate } });
    for (const p of sent.length || unused.length ? new Set([...sent, ...unused]) : makers) links.push({ id: `${id} ${p.id}`, from: p.id, to: id, item });
  }
  return { stops, links, caps };
}
