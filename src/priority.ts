// A Priority Merger of the person. Each of its three inputs has a priority. What it passes on comes from the input with the highest one, and the others
// bring only what is missing. Inputs with the same priority share, as those of a merger do.
import type { Blueprint } from "satisfactory-blueprint-viewer/blueprint";
import { allBeltsAt, junctionSource, sidesOf } from "./junctions.ts";
import type { Belt, Joint, Place, Plan } from "./plan.ts";
import { PRIORITY } from "./sinks.ts";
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
