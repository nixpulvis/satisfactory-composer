// A Dimensional Depot on its container. In the plan they are two places with a connection. If the container has only one item, and it brings that to
// one depot which nothing else fills, the depot stands on the container, and one lift joins them. A container has only one output. If it also
// fills something else, it must be an industrial one, whose upper output goes to the depot.
import { ItemMap } from "satisfactory-engine/factory";
import { setSides } from "./junctions.ts";
import type { Place, Plan, Source, Sources } from "./plan.ts";
import { DEPOT, INDUSTRIAL, INDUSTRIAL_STACK, STACK, isJunction, passesOn, storageSource, storedAt } from "./sinks.ts";

/** The depots that stand on a container, each with that container. */
export function stacked(plan: Plan): Map<Place, Place> {
  const found = new Map<Place, Place>(),
    // A belt that carries nothing yet counts too, thus the depot stands there from the start.
    lines = [...plan.links, ...(plan.belts ?? [])],
    isDepot = new Set(plan.places.filter((p) => p.source === DEPOT).map((p) => p.id));
  for (const depot of plan.places) {
    if (depot.source !== DEPOT) continue;
    const container = plan.places.find((p) => p.id === lines.find((l) => l.to === depot.id)?.from);
    if (!container || !passesOn(container.source) || isJunction(container.source) || container.in !== depot.in || storedAt(plan, container).length > 1) continue;
    const others = lines.filter((l) => l.from === container.id && l.to !== depot.id);
    if (lines.some((l) => l.to === depot.id && l.from !== container.id) || others.some((l) => isDepot.has(l.to))) continue;
    if (container.source === INDUSTRIAL || (!others.length && !container.sends)) found.set(depot, container);
  }
  return found;
}
/** The outputs of an industrial container, the lower one first. */
let outputs: string[] | undefined;
/**
 * The output for each connection of the industrial containers. The upper one brings the items to the depot on top. Each output gives all items of the
 * container, thus with several items, one belt with a Smart Splitter is enough.
 */
export function setOutputs(plan: Plan) {
  outputs ??= storageSource(INDUSTRIAL)
    .piece.ports.filter((q) => q.out)
    .sort((a, b) => a.at[1] - b.at[1])
    .map((q) => q.id);
  const [lower, upper] = outputs,
    stacks = new Map([...stacked(plan)].map(([depot, container]) => [container.id, depot.id]));
  for (const p of plan.places) {
    if (p.source !== INDUSTRIAL) continue;
    const depot = stacks.get(p.id);
    if (!depot && storedAt(plan, p).length < 2) continue;
    for (const l of plan.links) if (l.from === p.id) l.fromPort = l.to === depot ? upper : lower;
  }
}
const both = new Map<string, Source>();
/** The same plan, where each container with its depot is one thing. This is what needs space, and what the belts go to. */
export function asOne(plan: Plan, sources: Sources): { plan: Plan; sources: Sources } {
  const stacks = stacked(plan);
  if (!stacks.size) return { plan, sources };
  const depotOn = new Map([...stacks].map(([depot, container]) => [container, depot]));
  if (!both.size) for (const key of [STACK, INDUSTRIAL_STACK]) both.set(key, storageSource(key));
  return {
    plan: {
      ...plan,
      places: plan.places
        .filter((p) => !stacks.has(p))
        .map((p) => {
          const depot = depotOn.get(p),
            asks = new ItemMap([...(depot?.asks ?? []), ...(p.asks ?? [])]);
          return depot ? { ...p, source: p.source === INDUSTRIAL ? INDUSTRIAL_STACK : STACK, ...(asks.size && { asks }) } : p;
        }),
      links: plan.links.filter((l) => ![...stacks.keys()].some((depot) => depot.id === l.to)),
    },
    sources: new Map([...sources, ...both]),
  };
}
/** Put each depot where its container is, with the belts at the right outputs, also at the splitters and mergers. */
export function putOnTop(plan: Plan) {
  setOutputs(plan);
  setSides(plan);
  for (const [depot, { x, y, z, turn }] of stacked(plan)) Object.assign(depot, { x, y, z, turn });
}
