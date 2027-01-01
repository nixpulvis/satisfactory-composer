// The rates that a person sets for what goes in and out of an outpost, as the solver of the library takes them.
import { ItemMap, Item } from "satisfactory-engine/plan";
import { type Piece } from "./piece.ts";
import { type Cap, type Link, type NodeOptions } from "satisfactory-engine/factory";
import { outOf, pathTo, placesIn, shownAs, type Level } from "./outposts.ts";
import { HANDFUL, stepsOf } from "./through.ts";
import { ownSign, type Sign } from "./signs.ts";
import type { Joint, Place, Plan, Sources } from "./plan.ts";

/** Something in the plan for the solver: what one copy of it does, and what the person asks of it. */
export interface PlanNode extends NodeOptions {
  id: string;
  piece: Pick<Piece, "net"> & Partial<Pick<Piece, "ports">>;
}
/** A rate of a person. */
export interface Gate {
  id: string;
  outpost: string;
  item: Item;
  out: boolean;
  /** In a minute. */
  rate: number;
  /** What the person chose for it (signs.ts). */
  sign?: Sign;
  /** The most that goes through: the rate, or Infinity if that is only the least. */
  most: number;
}
/** The rates in some outposts, or in all of them, those of the outer ones first. */
export const gatesIn = (plan: Plan, some = (plan.outposts ?? []).map((o) => o.id)): Gate[] =>
  (plan.outposts ?? [])
    .filter((o) => some.includes(o.id))
    .sort((a, b) => pathTo(plan, a.id).length - pathTo(plan, b.id).length)
    .flatMap((o) =>
      (["out", "in"] as const).flatMap((way) =>
        [...(o.rates?.[way] ?? [])].map(([item, rate]) => {
          const sign = ownSign(o, `${way} ${item}`);
          return { id: [way, o.id, item].join(" "), outpost: o.id, item, out: way === "out", rate, sign, most: sign === ">" ? Infinity : rate };
        }),
      ),
    );
/** Set the rate of an item, or take it away. An output with a rate goes out of the outpost, also if others in it use some of it. */
export function setRate(plan: Plan, outpost: string, item: Item, out: boolean, rate?: number) {
  const o = plan.outposts!.find((q) => q.id === outpost)!,
    way = out ? "out" : "in",
    some = new ItemMap(o.rates?.[way]),
    rates = { ...o.rates, [way]: some };
  if (rate === undefined) some.delete(item);
  else some.set(item, rate);
  for (const k of ["in", "out"] as const) if (rates[k] && !rates[k].size) delete rates[k];
  if (Object.keys(rates).length) o.rates = rates;
  else delete o.rates;
}
/** How many times a connection crosses the edge of the outpost of a rate. Past containers, a line can leave an outpost and come back. */
export const timesThrough = (plan: Plan, { outpost, item, out }: Pick<Gate, "outpost" | "item" | "out">, l: Joint) => {
  const isIn = (id: string) => !!shownAs(plan, id, outpost);
  return l.item === item ? stepsOf(l).filter((q) => (out ? isIn(q.from) && !isIn(q.to) : !isIn(q.from) && isIn(q.to))).length : 0;
};
/** If a person set a rate for what a place sends out. */
export const hasRate = (plan: Plan, p: Place, item: Item) => pathTo(plan, p.in).some((o) => o.rates?.out?.get(item) !== undefined);
/** The same, if the rate must go out, and is not only the most. */
export const asksOut = (plan: Plan, p: Place, item: Item) => pathTo(plan, p.in).some((o) => o.rates?.out?.get(item) !== undefined && ownSign(o, `out ${item}`) !== "<");
/** The same, if it is the most. */
export const hasMost = (plan: Plan, p: Place, item: Item) => pathTo(plan, p.in).some((o) => o.rates?.out?.get(item) !== undefined && ownSign(o, `out ${item}`) !== ">");

/**
 * What the rates mean for the solver. An output where nothing is connected outside is an end of its own, which needs all of its rate. Each other
 * rate is the most that its connections carry together.
 */
export function solverGates(plan: Plan, sources: Sources, toSink: (l: Joint) => boolean, isOpen: (p: Place, item: Item) => boolean, runs: (p: Place) => boolean) {
  const stops: PlanNode[] = [],
    links: Link[] = [],
    caps: Cap[] = [],
    /** For a rate that goes through at least: sinks can take what the machines there do not need. Each is a stop of its own, with its connections. */
    takers: PlanNode[] = [],
    rests: (Link & { own: Joint })[] = [],
    takersFor = (g: Gate, some: Joint[]) =>
      some.filter(toSink).flatMap((l) => {
        const id = `taker ${g.id} ${l.to}`;
        // As what comes by hand, it counts as no machine.
        if (!takers.some((q) => q.id === id)) takers.push({ id, piece: { net: new ItemMap([[g.item, -HANDFUL]]) } });
        rests.push({ id: `${id} ${l.id}`, from: l.from, to: id, item: g.item, own: l });
        return Array<string>(timesThrough(plan, g, l)).fill(`${id} ${l.id}`);
      }),
    net = (p: Place, item: Item) => sources.get(p.source)?.piece.net.get(item) ?? 0,
    /** What goes through a rate two times is there twice. */
    idsOf = (g: Gate, some: Joint[]) => some.flatMap((l) => Array<string>(timesThrough(plan, g, l)).fill(l.id));
  for (const g of gatesIn(plan)) {
    const { id, outpost, item, out, rate, sign, most } = g,
      least = sign && sign !== "<" ? rate : undefined,
      all = placesIn(plan, outpost as Level),
      own = new Set(all.map((p) => p.id)),
      // Nothing comes from a place on standby or goes to one, and that is no problem.
      crossing = plan.links.filter((l) => timesThrough(plan, g, l) && [l.from, l.to].every((id) => runs(plan.places.find((p) => p.id === id)!))),
      // The ends of the outposts around this one take from it too.
      ends = links.filter((l) => out && l.item === item && own.has(l.from));
    if (!out) {
      const rest = all.filter((p) => net(p, item) < 0 && runs(p) && (isOpen(p, item) || !plan.links.some((l) => l.to === p.id && l.item === item)));
      if (crossing.length || rest.length)
        caps.push({ id, rate: most, least, links: [...idsOf(g, crossing), ...(least ? takersFor(g, crossing) : [])], rest: rest.map((p) => ({ node: p.id, item })) });
      continue;
    }
    // Without one that runs, because of a standby, nothing goes out, and that is no problem.
    const makers = all.filter((p) => net(p, item) > 0 && runs(p));
    if (!makers.length && !crossing.length) continue;
    if (sign === "<" || ends.length || crossing.some((l) => !toSink(l))) {
      // What is left goes out too, unless a sink in here takes it.
      const rest = makers.filter((p) => !plan.links.some((l) => l.from === p.id && l.item === item && own.has(l.to) && toSink(l)));
      caps.push({
        id,
        rate: most,
        least,
        links: [...idsOf(g, crossing), ...ends.map((l) => l.id), ...(least ? takersFor(g, crossing) : [])],
        rest: rest.map((p) => ({ node: p.id, item })),
      });
      continue;
    }
    const sent = makers.filter((p) => outOf(plan, p, item).some((o) => o.id === outpost)),
      unused = makers.filter((p) => !plan.links.some((l) => l.from === p.id && l.item === item));
    stops.push({
      id,
      piece: {
        net: new ItemMap([
          [item, -rate],
          [Item.of(id), rate],
        ]),
      },
      output: { item: Item.of(id), rate },
    });
    for (const p of sent.length || unused.length ? new Set([...sent, ...unused]) : makers) links.push({ id: `${id} ${p.id}`, from: p.id, to: id, item });
  }
  return { stops, links, caps, takers, rests };
}
