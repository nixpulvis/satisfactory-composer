// A splitter or a merger that a person puts between others. In a plan it is a container that keeps nothing: what comes in goes on, and what can't go
// on stays where it comes from. A merger has three inputs and one output, and a splitter has one input and three outputs.
import type { Blueprint, Building } from "satisfactory-blueprint-viewer/blueprint";
import { BELTS, itemName, number, pieceOf } from "satisfactory-blueprint-viewer/plan";
import { toSink, type Joint, type Place, type Plan, type Result, type Source, type Sources } from "./plan.ts";
import { unit } from "./power.ts";
import { MERGER, SMART, SPLITTER, isJunction, picksSides, storedAt } from "./sinks.ts";
import type { Via } from "./through.ts";

const NAMES: Record<string, string> = { [MERGER]: "Conveyor Merger", [SPLITTER]: "Conveyor Splitter", [SMART]: "Smart Splitter" },
  /** The most belts at the side that has more than one. */
  MOST = 3,
  /** The sides of the building, in the order in which they get their belts: the back or the front first. */
  SIDES: [out: string, into: string, x: number, z: number][] = [
    ["Output1", "Input1", 1, 0],
    ["Output2", "Input2", 0, 1],
    ["Output3", "Input3", 0, -1],
  ];

/** The building in the middle of a foundation, with a belt from each opening to the edge. */
export function junctionSource(key: string): Source {
  const merges = key === MERGER,
    buildings: Building[] = [],
    add = (type: string, position: Building["position"], more: Partial<Building> = {}) => {
      const b: Building = { id: String(buildings.length), type, position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...more };
      buildings.push(b);
      return b;
    },
    body = add(merges ? "ConveyorAttachmentMerger" : key === SMART ? "ConveyorAttachmentSplitterSmart" : "ConveyorAttachmentSplitter", [4, 2, 4], { ends: [] }),
    /** A belt between the edge and an opening. It begins where the items come from. */
    belt = (name: string, x: number, z: number, out: boolean) => {
      const near = [4 + x, 4 + z],
        far = [4 + 4 * x, 4 + 4 * z],
        [a, b] = out ? [near, far] : [far, near],
        joined = { name: out ? "ConveyorAny0" : "ConveyorAny1", pipe: false, to: [body.id, name] as [string, string] },
        open = { name: out ? "ConveyorAny1" : "ConveyorAny0", pipe: false },
        it = add("ConveyorBeltMk" + BELTS.length, [a[0], 2, a[1]], {
          path: [
            [0, 0, 0],
            [b[0] - a[0], 0, b[1] - a[1]],
          ],
          ends: out ? [joined, open] : [open, joined],
        });
      body.ends!.push({ name, pipe: false, to: [it.id, joined.name] });
    };
  if (merges) {
    for (const [, name, x, z] of SIDES) belt(name, -x, z, false);
    belt("Output1", 1, 0, true);
  } else {
    belt("Input1", -1, 0, false);
    for (const [name, , x, z] of SIDES) belt(name, x, z, true);
  }
  add("Foundation_8x1_01", [4, 0.5, 4]);
  const blueprint: Blueprint = { name: NAMES[key], description: "", designer: [1, 1, 1], cost: [], buildings, gameBuild: 0 },
    piece = pieceOf(blueprint);
  return { key, name: blueprint.name, blueprint, piece: { ...piece, ports: piece.ports.map(({ turns: _, ...q }) => (q.out ? q : { ...q, sink: true, stores: true })) } };
}

/** The openings at the side with three of them, by the kind of the building. */
const sides = new Map<string, string[]>();
export function sidesOf(key: string): string[] {
  if (!sides.has(key)) sides.set(key, junctionSource(key).piece.ports.flatMap((q) => (q.out === (key !== MERGER) ? [q.id] : []))); // prettier-ignore
  return sides.get(key)!;
}
/** The connections that share an opening there: what comes from one output, or goes to one place, is on one belt. */
export function beltsAt(plan: Plan, { id, source }: Place): Joint[][] {
  const all = new Map<string, Joint[]>();
  for (const l of plan.links) {
    if ((source === MERGER ? l.to : l.from) !== id) continue;
    const key = source === MERGER ? `${l.from} ${l.fromPort}` : l.to;
    all.set(key, [...(all.get(key) ?? []), l]);
  }
  return [...all.values()];
}
/** Why a merger or a splitter has no opening for one more belt. */
export function whyFull(plan: Plan, p: Place) {
  if (!picksSides(p.source)) return;
  const merges = p.source === MERGER,
    used = [...plan.links, ...(plan.belts ?? [])].filter((l) => (merges ? l.to : l.from) === p.id).map((l) => (merges ? `${l.from} ${l.fromPort}` : l.to));
  return new Set(used).size > MOST ? `A ${NAMES[p.source]} has only three ${merges ? "inputs" : "outputs"}. Add another one.` : undefined;
}
/** Give each belt an opening of its own. One that has a good one keeps it. */
export function setSides(plan: Plan) {
  for (const p of plan.places) {
    if (!picksSides(p.source)) continue;
    const port = p.source === MERGER ? "toPort" : "fromPort",
      free = new Set(sidesOf(p.source)),
      wait: Joint[][] = [];
    for (const belt of beltsAt(plan, p)) {
      const now = belt[0][port];
      if (!free.delete(now)) wait.push(belt);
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
  /** What the connections of the person carry, from what those of that plan do. */
  spread(flows: Record<string, number>): Record<string, number>;
  /** Put the flows back on the connections of the person. */
  fill(s: Pick<Result, "flows" | "runs">): void;
}
/**
 * The same plan where the connections go past the mergers and splitters, from what makes an item to what takes it. Thus these change no number. One
 * from which an item goes nowhere yet, or out of an outpost, stays for that item, as a container.
 */
export function pastJunctions(plan: Plan): Flat {
  const joints = new Map(plan.places.filter((p) => isJunction(p.source)).map((p) => [p.id, p])),
    flat: Flat = { plan, flows: {}, spread: (flows) => flows, fill: (s) => void (flat.flows = s.flows) };
  if (!joints.size) return flat;
  const outs = (id: string, item: string) => plan.links.filter((l) => l.from === id && l.item === item),
    isOpen = (id: string, item: string) => !!joints.get(id)!.sends?.[item] || !outs(id, item).length,
    /** If an item gets somewhere from there. */
    leads = (id: string, item: string, seen: string[] = []): boolean =>
      outs(id, item).some((l) => !joints.has(l.to) || isOpen(l.to, item) || (!seen.includes(l.to) && leads(l.to, item, [...seen, l.to]))),
    passes = (id: string, item: string) => joints.has(id) && !isOpen(id, item) && leads(id, item, [id]),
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
  flat.plan = { ...plan, links };
  flat.spread = (flows) => {
    const all = Object.fromEntries(plan.links.map((l) => [l.id, 0]));
    for (const l of links) for (const q of "by" in l ? l.by : [l]) all[q.id] += flows[l.id] ?? 0;
    return all;
  };
  flat.fill = (s) => {
    flat.flows = s.flows;
    s.flows = flat.spread(s.flows);
    for (const l of plan.links) if (s.flows[l.id] > 1e-6) for (const id of [l.from, l.to]) if (joints.has(id)) s.runs[id] ||= 1;
  };
  return flat;
}

/** What a splitter can't do, because it sends all its items to each output, and the same to each until one has enough. */
export function splitterProblems(plan: Plan, sources: Sources, flows: Record<string, number>, nameOf: (id: string) => string): { place: string; text: string }[] {
  /** If a connection takes all that it can get, also behind other splitters and mergers. */
  const takesAll = (l: Joint, seen: string[] = []): boolean =>
      toSink(plan, sources, l) || (!seen.includes(l.to) && joinedAt(l.to) && plan.links.some((q) => q.from === l.to && q.item === l.item && takesAll(q, [...seen, l.to]))),
    joinedAt = (id: string) => isJunction(plan.places.find((p) => p.id === id)?.source);
  return plan.places
    .filter((p) => p.source === SPLITTER)
    .flatMap((p) => {
      const belts = beltsAt(plan, p).map((links) => ({ links, to: links[0].to, flow: links.reduce((sum, l) => sum + (flows[l.id] ?? 0), 0) })),
        items = storedAt(plan, p).filter((i) => plan.links.some((l) => (l.from === p.id || l.to === p.id) && l.item === i && flows[l.id] > 0.01));
      if (belts.length < 2) return [];
      for (const { links, to } of belts) {
        const other = items.find((i) => !links.some((l) => l.item === i));
        if (other)
          return [
            {
              place: p.id,
              text: `A ${NAMES[SPLITTER]} sends all its items to each output, but ${nameOf(to)} does not get ${itemName(other)} here, so that stops its belt. Use a Smart Splitter to sort them.`,
            },
          ];
      }
      const greedy = belts.filter((b) => b.links.some((l) => takesAll(l))).sort((a, b) => a.flow - b.flow)[0],
        most = [...belts].sort((a, b) => b.flow - a.flow)[0];
      if (!greedy || most.flow <= greedy.flow + 0.01) return [];
      const rate = (v: number) => `${number(v)}${unit(items[0])}`;
      return [
        {
          place: p.id,
          text: `A ${NAMES[SPLITTER]} sends the same to each output, until one has enough. ${nameOf(greedy.to)} takes all that it gets, so ${nameOf(most.to)} does not get its ${rate(most.flow)}. Use a Smart Splitter, with Overflow for ${nameOf(greedy.to)}. Then that gets only the rest.`,
        },
      ];
    });
}
