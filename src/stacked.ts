// A Dimensional Depot on its container. In the plan they are two places with a connection. If the container brings its items only to that depot,
// and nothing else fills the depot, the depot stands on the container, and one lift joins them.
import type { Place, Plan, Source, Sources } from "./plan.ts";
import { DEPOT, STACK, STORAGE, storageSource } from "./sinks.ts";

/** The depots that stand on a container, each with that container. */
export function stacked(plan: Plan): Map<Place, Place> {
  const found = new Map<Place, Place>();
  for (const depot of plan.places) {
    if (depot.source !== DEPOT) continue;
    const container = plan.places.find((p) => p.id === plan.links.find((l) => l.to === depot.id)?.from);
    if (container?.source !== STORAGE || container.in !== depot.in || container.sends) continue;
    if (plan.links.every((l) => (l.to === depot.id) === (l.from === container.id))) found.set(depot, container);
  }
  return found;
}
let both: Source | undefined;
/** The same plan, where each container with its depot is one thing. This is what needs space, and what the belts go to. */
export function asOne(plan: Plan, sources: Sources): { plan: Plan; sources: Sources } {
  const stacks = stacked(plan);
  if (!stacks.size) return { plan, sources };
  const depotOn = new Map([...stacks].map(([depot, container]) => [container, depot]));
  both ??= storageSource(STACK);
  return {
    plan: {
      ...plan,
      places: plan.places
        .filter((p) => !stacks.has(p))
        .map((p) => {
          const depot = depotOn.get(p),
            asks = { ...depot?.asks, ...p.asks };
          return depot ? { ...p, source: STACK, ...(Object.keys(asks).length && { asks }) } : p;
        }),
      links: plan.links.filter((l) => ![...stacks.keys()].some((depot) => depot.id === l.to)),
    },
    sources: new Map([...sources, [STACK, both]]),
  };
}
/** Put each depot where its container is. */
export function putOnTop(plan: Plan) {
  for (const [depot, { x, y, z, turn }] of stacked(plan)) Object.assign(depot, { x, y, z, turn });
}
