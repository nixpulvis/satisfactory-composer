// A Priority Merger of the person. Each of its three inputs has a priority. What it passes on comes from the input with the highest one, and the others
// bring only what is missing. Inputs with the same priority share, as those of a merger do.
import type { Blueprint } from "satisfactory-blueprint-viewer/blueprint";
import { itemName } from "satisfactory-blueprint-viewer/plan";
import { allBeltsAt, beltsAt, junctionSource, sidesOf } from "./junctions.ts";
import { mainItem, toSink, type Belt, type Joint, type Place, type Plan, type Source, type Sources } from "./plan.ts";
import { PRIORITY, isMerger, takesParts } from "./sinks.ts";
import { stepsOf } from "./through.ts";

export type Input = "left" | "center" | "right";
/** 1 is medium and 2 is high. An input without a number is low, as at a new one in the game. */
export type Priorities = Partial<Record<Input, number>>;
/** The names of the game. */
export const LEVELS = ["Low", "Medium", "High"];
/** The inputs from left to right, as somebody sees them who looks along the belt, with their places in the building and in the blueprint. */
export const INPUTS: { side: Input; name: string; at: [x: number, z: number] }[] = [
  { side: "left", name: "Left", at: [4, 0] },
  { side: "center", name: "Center", at: [0, 4] },
  { side: "right", name: "Right", at: [4, 8] },
];
let ports: Record<Input, string> | undefined;
/** The opening of an input. */
export function portOfInput(side: Input): string {
  ports ??= Object.fromEntries(
    INPUTS.map(({ side, at: [x, z] }) => [side, junctionSource(PRIORITY).piece.ports.find((q) => !q.out && q.at[0] === x && q.at[2] === z)!.id]),
  ) as Record<Input, string>;
  return ports[side];
}
export const inputOf = (port: string) => INPUTS.find(({ side }) => portOfInput(side) === port)?.side;
/** The priority of an opening. At any other place, all are the same. */
export function levelAt(p: Place, port: string): number {
  const side = p.source === PRIORITY && inputOf(port);
  return (side && p.priorities?.[side]) || 0;
}
export function setPriority(p: Place, side: Input, level: number) {
  p.priorities = { ...p.priorities, [side]: level };
  if (!level) delete p.priorities[side];
  if (!Object.keys(p.priorities).length) delete p.priorities;
}
/**
 * The opening for a belt. One that has an opening keeps it, unless the person wants another one: then it goes there, and a belt that is there takes
 * the old one. A new belt gets the one that the person wants, if it is free, or else the first free one.
 */
export function inputFor(plan: Plan, p: Place, { from, fromPort, to }: Pick<Belt, "from" | "fromPort" | "to">, wish?: string): string {
  const all = allBeltsAt({ ...plan, belts: [...(plan.belts ?? []), { id: "", from, fromPort, to }] }, p),
    own = all.find((belt) => belt.some((l) => !l.id))!.filter((l) => l.id),
    others = all.filter((belt) => belt.every((l) => l.id)),
    at = (port: string) => others.find((belt) => belt[0].toPort === port),
    now = own[0]?.toPort,
    put = (belt: (Joint | Belt)[], port: string) => belt.forEach((l) => (l.toPort = port));
  if (now && (!wish || wish === now)) return now;
  if (now && wish) {
    put(at(wish) ?? [], now);
    put(own, wish);
    return wish;
  }
  const order = INPUTS.map((q) => portOfInput(q.side));
  return wish && !at(wish) ? wish : (order.find((port) => !at(port)) ?? sidesOf(PRIORITY).at(-1)!);
}
/** The connections into the inputs that have a lower priority than another one, for the solver: the lowest first. */
export function lowInputs(places: Place[], links: Joint[]): string[][] {
  return places
    .filter((p) => p.source === PRIORITY)
    .flatMap((p) => {
      const into = links.flatMap((l) => stepsOf(l).flatMap((q) => (q.to === p.id ? [{ id: l.id, level: levelAt(p, q.toPort) }] : []))),
        levels = [...new Set(into.map((l) => l.level))].sort((a, b) => a - b);
      return levels.slice(0, -1).map((level) => into.filter((l) => l.level === level).map((l) => l.id));
    });
}
/** The blueprint with the priorities, which the model shows as lines at the inputs. */
export const withPriorities = (blueprint: Blueprint, all: Priorities = {}): Blueprint => ({
  ...blueprint,
  buildings: blueprint.buildings.map((b) =>
    // The game counts them from Input1 to Input3.
    b.type !== "ConveyorAttachmentMergerPriority" ? b : { ...b, priorities: [all.center ?? 0, all.right ?? 0, all.left ?? 0] },
  ),
});
/**
 * The mergers where something that a machine only has left beside its product comes in together with what others make for this place. If the others fill
 * the belt, it has to wait, and then its machine stops. first has the connections that should go in first.
 */
export function mergerProblems(plan: Plan, sources: Sources, flows: Record<string, number>): { place: string; text: string; first: string[] }[] {
  const place = (id: string) => plan.places.find((p) => p.id === id)!,
    /** The places that make what comes on a connection, also behind containers, mergers and splitters. */
    makers = (l: Joint, seen: string[] = []): { p: Place; s: Source }[] => {
      const p = place(l.from),
        s = sources.get(p.source);
      if (!takesParts(p.source)) return s && !s.missing ? [{ p, s }] : [];
      return seen.includes(p.id) ? [] : plan.links.filter((q) => q.to === p.id && q.item === l.item && flows[q.id] > 0.01).flatMap((q) => makers(q, [...seen, p.id]));
    };
  return plan.places
    .filter((p) => isMerger(p.source))
    .flatMap((p) => {
      const belts = beltsAt(plan, p);
      for (const item of new Set(plan.links.flatMap((l) => (l.to === p.id ? [l.item] : [])))) {
        const goes = plan.links.filter((l) => l.from === p.id && l.item === item);
        // A sink takes all that comes, so nothing waits.
        if (!goes.length || goes.every((l) => toSink(plan, sources, l))) continue;
        const into = belts.flatMap((links) => {
            const own = links.filter((l) => l.item === item && flows[l.id] > 0.01),
              from = own.flatMap((l) => makers(l)),
              left = from.filter(({ p, s }) => mainItem(s) !== item && p.goal?.item !== item);
            return from.length ? [{ links, left, onlyLeft: left.length === from.length, level: levelAt(p, links[0].toPort) }] : [];
          }),
          fresh = into.filter((b) => !b.onlyLeft),
          late = into.filter((b) => b.onlyLeft && fresh.some((q) => q.level >= b.level));
        if (!late.length) continue;
        const { name } = late[0].left[0].s;
        return [
          {
            place: p.id,
            text: `${name} has ${itemName(item)} left over. If the other ${itemName(item)} fills the belt, this has to wait, and then ${name} stops. ${
              p.source === PRIORITY ? "Give it a higher priority than the others." : "A Priority Merger can let it in first."
            }`,
            first: into.filter((b) => b.onlyLeft).flatMap((b) => b.links.map((l) => l.id)),
          },
        ];
      }
      return [];
    });
}
/** Make it a Priority Merger where these connections go in before all others. */
export function putFirst(plan: Plan, p: Place, first: string[]) {
  if (p.source !== PRIORITY) {
    p.source = PRIORITY;
    delete p.priorities;
    // The belts that come later wait for an input of their own too.
    const belts = allBeltsAt(plan, p);
    belts.forEach((belt, i) => belt.forEach((l) => (l.toPort = portOfInput(INPUTS[Math.min(i, INPUTS.length - 1)].side))));
  }
  for (const belt of allBeltsAt(plan, p)) {
    const side = inputOf(belt[0].toPort ?? "");
    if (side) setPriority(p, side, belt.some((l) => first.includes(l.id)) ? 2 : Math.min(levelAt(p, belt[0].toPort ?? ""), 1));
  }
}
