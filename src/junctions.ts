// A splitter or a merger that a person puts between others. In a plan it is a container that keeps nothing: what comes in goes on, and what can't go
// on stays where it comes from. A merger has three inputs and one output, and a splitter has one input and three outputs.
import { Belt as ConveyorBelt, Factory, Merger, PriorityMerger, SmartSplitter, Splitter, Item, numberFormat } from "satisfactory-engine/factory";
import { floorOf } from "./blocks.ts";
import { pieceOf } from "./piece.ts";
import { toSink, type Belt, type Joint, type Place, type Plan, type Result, type Source, type Sources } from "./plan.ts";
import { DEPOT, MERGER, PRIORITY, SMART, SPLITTER, isJunction, isMerger, isStorage, picksSides, storedAt, uploadOf } from "./sinks.ts";
import { LEVELS, levelAt } from "./priority.ts";
import { settle } from "./settle.ts";
import { sideOf } from "./smart.ts";
import type { Via } from "./through.ts";

const CLASSES = { [MERGER]: Merger, [SPLITTER]: Splitter, [SMART]: SmartSplitter, [PRIORITY]: PriorityMerger },
  /** The most belts at the side that has more than one. */
  MOST = 3;

/** The building in the middle of a foundation, with a belt from each opening to the edge. */
export function junctionSource(key: string): Source {
  const body = new CLASSES[key as keyof typeof CLASSES]({ id: "0", at: [4, 2, 4] }),
    belts = [body.inputs, body.outputs]
      .flatMap((ports) => ports.sort((a, b) => a.name.localeCompare(b.name)))
      .map((port, i) => {
        const edge = port.way.map((v, k) => (k === 1 ? 2 : 4 + 4 * Math.round(v))) as [number, number, number];
        return new ConveyorBelt(port.out ? [port, edge] : [edge, port], { id: String(i + 1), mark: ConveyorBelt.speeds.length });
      }),
    factory = new Factory({ name: body.name, designer: [1, 1, 1], buildings: [body, ...belts, ...floorOf(8, 8)] }),
    piece = pieceOf(factory);
  return { key, name: factory.name, factory, piece: { ...piece, ports: piece.ports.map(({ turns: _, ...q }) => (q.out ? q : { ...q, sink: true, stores: true })) } };
}

/** The openings at the side with three of them, by the kind of the building. */
const sides = new Map<string, string[]>();
export function sidesOf(key: string): string[] {
  if (!sides.has(key)) sides.set(key, junctionSource(key).piece.ports.flatMap((q) => (q.out === !isMerger(key) ? [q.id] : []))); // prettier-ignore
  return sides.get(key)!;
}
/** The same for all connections that are on one belt at the side with three openings: what comes from one output, or goes to one place. */
function beltOf(plan: Plan, { source }: Place, { from, fromPort, to }: Joint | Belt) {
  if (!isMerger(source)) return to;
  // The page can turn a splitter, so its output says nothing. It has only one belt to each place.
  return picksSides(plan.places.find((q) => q.id === from)?.source) ? from : `${from} ${fromPort}`;
}
const group = <T extends Joint | Belt>(plan: Plan, p: Place, links: T[]): T[][] => {
  const all = new Map<string, T[]>();
  for (const l of links) {
    if ((isMerger(p.source) ? l.to : l.from) !== p.id) continue;
    const key = beltOf(plan, p, l);
    all.set(key, [...(all.get(key) ?? []), l]);
  }
  return [...all.values()];
};
/** The connections that share an opening there. */
export const beltsAt = (plan: Plan, p: Place) => group(plan, p, plan.links);
/** The same with the belts that have nothing to carry yet. These come first, because they have only their opening to go by. */
export const allBeltsAt = (plan: Plan, p: Place) => group<Joint | Belt>(plan, p, [...(plan.belts ?? []), ...plan.links]);
/** Why a merger or a splitter has no opening for one more belt. */
export function whyFull(plan: Plan, p: Place) {
  if (!isJunction(p.source) || p.source === SMART) return;
  return allBeltsAt(plan, p).length > MOST ? `A ${junctionSource(p.source).name} has only three ${isMerger(p.source) ? "inputs" : "outputs"}. Add another one.` : undefined;
}
/** Give each belt an opening of its own. One that has a good one keeps it. */
export function setSides(plan: Plan) {
  for (const p of plan.places) {
    if (!isJunction(p.source) || p.source === SMART) continue;
    const port = isMerger(p.source) ? "toPort" : "fromPort",
      free = new Set(sidesOf(p.source)),
      wait: (Joint | Belt)[][] = [];
    // At a Priority Merger, a belt that carries nothing yet has its input too.
    for (const belt of p.source === PRIORITY ? allBeltsAt(plan, p) : beltsAt(plan, p)) {
      const now = belt[0][port];
      if (!now || !free.delete(now)) wait.push(belt);
      else for (const l of belt) l[port] = now;
    }
    for (const belt of wait) {
      // A plan from outside can have more belts than openings.
      const next = [...free][0] ?? sidesOf(p.source).at(-1)!;
      free.delete(next);
      for (const l of belt) l[port] = next;
    }
  }
}
/** All ways to give the belts of a merger or a splitter their openings. Each one is the opening for each connection, by its id. */
export function choicesOf(plan: Plan, p: Place): Map<string, string>[] {
  const belts = beltsAt(plan, p);
  if (belts.length > MOST) return [];
  const orders = (left: string[], n: number): string[][] => (n ? left.flatMap((q) => orders(left.filter((o) => o !== q), n - 1).map((o) => [q, ...o])) : [[]]); // prettier-ignore
  return orders(sidesOf(p.source), belts.length).map((ports) => new Map(belts.flatMap((belt, i) => belt.map((l) => [l.id, ports[i]] as const))));
}

export interface Flat {
  plan: Plan;
  /** The flows of that plan, after fill. */
  flows: Record<string, number>;
  /** What the connections of the person carry, from what those of that plan do. With `isFull`, no storage takes more than these flows say. */
  spread(flows: Record<string, number>, options?: { isFull?: boolean }): Record<string, number>;
  /** Put the flows back on the connections of the person. */
  fill(s: Pick<Result, "flows" | "runs">): void;
  /** The mergers and splitters where something does not get its part, because a sink there takes too much. */
  short: Set<string>;
}
/**
 * The same plan where the connections go past the mergers and splitters, from what makes an item to what takes it. Thus these change no number. One
 * from which an item goes nowhere yet, or out of an outpost, stays for that item, as a container.
 */
export function pastJunctions(plan: Plan, sources: Sources): Flat {
  const joints = new Map(plan.places.filter((p) => isJunction(p.source)).map((p) => [p.id, p])),
    flat: Flat = { plan, flows: {}, short: new Set(), spread: (flows) => flows, fill: (s) => void (flat.flows = s.flows) };
  if (!joints.size) return flat;
  const outs = (id: string, item: Item) => plan.links.filter((l) => l.from === id && l.item === item),
    isOpen = (id: string, item: Item) => !!joints.get(id)!.sends?.get(item) || !outs(id, item).length,
    /** If an item gets somewhere from there. */
    leads = (id: string, item: Item, seen: string[] = []): boolean =>
      outs(id, item).some((l) => !joints.has(l.to) || isOpen(l.to, item) || (!seen.includes(l.to) && leads(l.to, item, [...seen, l.to]))),
    passes = (id: string, item: Item) => joints.has(id) && !isOpen(id, item) && leads(id, item, [id]),
    ways = (l: Joint, seen: string[] = []): Joint[][] =>
      !passes(l.to, l.item) ? [[l]] : seen.includes(l.to) ? [] : outs(l.to, l.item).flatMap((q) => ways(q, [...seen, l.to]).map((way) => [l, ...way])),
    links = plan.links
      .filter((l) => !passes(l.from, l.item))
      .flatMap((l) => ways(l))
      .map((by): Joint | Via => {
        if (by.length === 1) return by[0];
        const { to, toPort } = by.at(-1)!;
        return { ...by[0], id: ["past", ...by.map((q) => q.id)].join(" "), to, toPort, by };
      });
  /** A sink where nothing goes on takes all that comes. */
  const takesAll = (l: Joint) => toSink(plan, sources, l) && !plan.links.some((q) => q.from === l.to) && !(plan.outposts ?? []).some((o) => o.rates),
    /** Overflow is only for what the other outputs do not take. */
    gives = (l: Joint) => {
      const p = joints.get(l.from)!,
        side = p.source === SMART && sideOf(l.fromPort);
      return +(!!side && p.rules?.[side] === "overflow");
    },
    /** A Priority Merger first takes from the input with the highest priority. */
    takes = (l: Joint) => LEVELS.length - levelAt(joints.get(l.to)!, l.toPort),
    settleItem = (item: Item, all: Record<string, number>, isFull: boolean) => {
      const own = plan.links.filter((l) => l.item === item),
        on = (id: string) => passes(id, item),
        nodes = [...joints.keys()].filter(on),
        parts = {
          starts: own.filter((l) => !on(l.from) && on(l.to)),
          ends: own.filter((l) => on(l.from) && !on(l.to)),
          inside: own.filter((l) => on(l.from) && on(l.to)),
        },
        free = parts.ends.filter((l) => takesAll(l) && !(isFull && isStorage(plan.places.find((p) => p.id === l.to)!.source))),
        /** A depot takes no more than it uploads. */
        most = Object.fromEntries(free.map((l) => [l.id, plan.places.find((p) => p.id === l.to)!.source === DEPOT ? uploadOf(plan) : Infinity])),
        found = settle(nodes, parts, all, takes, gives, most);
      if (found) return void Object.assign(all, Object.fromEntries([...parts.inside, ...parts.ends].map((l) => [l.id, found[l.id]])));
      if (free.length && !isFull) for (const n of nodes) flat.short.add(`${n} ${item}`);
      const even = free.length && settle(nodes, parts, all, takes, gives);
      if (even) Object.assign(all, Object.fromEntries(parts.inside.map((l) => [l.id, even[l.id]])));
    };
  flat.plan = { ...plan, links };
  flat.spread = (flows, { isFull = false } = {}) => {
    const all = Object.fromEntries(plan.links.map((l) => [l.id, 0]));
    for (const l of links) for (const q of "by" in l ? l.by : [l]) all[q.id] += flows[l.id] ?? 0;
    if (!isFull) flat.short.clear();
    for (const item of new Set(plan.links.filter((l) => joints.has(l.from) && (joints.has(l.to) || toSink(plan, sources, l))).map((l) => l.item))) settleItem(item, all, isFull);
    return all;
  };
  flat.fill = (s) => {
    flat.flows = s.flows;
    s.flows = flat.spread(s.flows);
    for (const l of plan.links) if (s.flows[l.id] > 1e-6) for (const id of [l.from, l.to]) if (joints.has(id)) s.runs[id] ||= 1;
  };
  return flat;
}

/** If a connection takes all that it can get, also behind other mergers and splitters. */
export const takesAll = (plan: Plan, sources: Sources, l: Joint, seen: string[] = []): boolean =>
  toSink(plan, sources, l) ||
  (!seen.includes(l.to) &&
    isJunction(plan.places.find((p) => p.id === l.to)?.source) &&
    plan.links.some((q) => q.from === l.to && q.item === l.item && takesAll(plan, sources, q, [...seen, l.to])));
/** What takes so much that others get too little, and the items that it takes. */
export interface Greedy {
  to: string;
  items: Item[];
}
/** What a belt that parts can't do, because it sends all its items to each output, and the same to each until one has enough. */
export function splitterProblems(
  plan: Plan,
  sources: Sources,
  flows: Record<string, number>,
  short: Flat["short"],
  nameOf: (id: string) => string,
): { place: string; text: string; greedy?: Greedy }[] {
  const rates = (links: Joint[]) => links.reduce((sum, l) => sum + (flows[l.id] ?? 0), 0),
    /** What takes too much from a place, if something else there gets too little. */
    tooMuch = (place: string, belts: Joint[][], items: Item[]) => {
      const all = belts.map((links) => ({ links, to: links[0].to, flow: rates(links) })),
        greedy = all.filter((b) => b.links.some((l) => takesAll(plan, sources, l))).sort((a, b) => a.flow - b.flow)[0],
        most = [...all].sort((a, b) => b.flow - a.flow)[0];
      if (!greedy || most.flow <= greedy.flow + 0.01 || !items.some((i) => short.has(`${place} ${i}`))) return [];
      return [
        {
          place,
          text: `${nameOf(greedy.to)} takes too much, so ${nameOf(most.to)} does not get its ${numberFormat(most.flow)}${items[0].unit}.`,
          greedy: { to: greedy.to, items },
        },
      ];
    };
  return plan.places.flatMap((p) => {
    // At an output of anything else, a Conveyor Splitter stands where the belt parts.
    if (!isJunction(p.source))
      return [...new Set(plan.links.filter((l) => l.from === p.id).map((l) => l.item))].flatMap((item) => {
        const own = plan.links.filter((l) => l.from === p.id && l.item === item);
        return own.length > 1 ? tooMuch(p.id, own.map((l) => [l]), [item]) : []; // prettier-ignore
      });
    if (p.source !== SPLITTER) return [];
    const belts = beltsAt(plan, p),
      items = storedAt(plan, p).filter((i) => plan.links.some((l) => (l.from === p.id || l.to === p.id) && l.item === i && flows[l.id] > 0.01));
    if (belts.length < 2) return [];
    for (const links of belts) {
      const other = items.find((i) => !links.some((l) => l.item === i));
      if (other) return [{ place: p.id, text: `${other.name} can block ${nameOf(links[0].to)}. Use a Smart Splitter.` }];
    }
    return tooMuch(p.id, belts, items);
  });
}
