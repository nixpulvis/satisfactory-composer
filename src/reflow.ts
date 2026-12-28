// All that takes long after a change: where the blueprints stand, and the way of each belt and pipe. It knows nothing about the page, because it runs
// in a worker (background.ts).
import { arrange, spreadOf } from "./arrange.ts";
import type { Place, Plan, Result, Source, Sources } from "./plan.ts";
import { chooseEnds, waysOf, type Ways } from "./ways.ts";

export interface Ask {
  /** The same text for two plans that need the same answer. */
  key: string;
  plan: Plan;
  /** The blueprints without their buildings, which nothing here needs. */
  sources: Map<string, Omit<Source, "blueprint">>;
  result: Pick<Result, "copies" | "flows">;
}
export type Spot = Pick<Place, "id" | "x" | "y" | "z" | "turn" | "stack" | "back">;
export interface Answer extends Ways {
  key: string;
  spots: Spot[];
}

/** What a plan needs from here. edition is another number after a blueprint got another content. */
export function askOf(plan: Plan, sources: Sources, { copies, flows }: Result, edition: number): Ask {
  const { places, links, outposts, manual } = plan,
    used = new Set(plan.places.map((p) => p.source));
  return {
    key: JSON.stringify([
      // Where the page keeps the plan in order, the old places do not count.
      places.map(({ id, source, most, in: level, x, y, z, turn, stack }) => [id, source, most, level, manual ? [x, y, z, turn, stack] : stack?.auto ? undefined : stack]),
      links,
      outposts?.map((o) => [o.id, o.in]),
      [manual, spreadOf(plan), edition],
      [copies, flows],
    ]),
    // The person can change the plan before the worker gets this.
    plan: structuredClone(plan),
    sources: new Map([...sources].flatMap(([key, { name, piece }]) => (used.has(key) ? [[key, { key, name, piece }]] : []))),
    result: { copies, flows },
  };
}
/** Arrange the plan, unless the person did it, and lay its belts and pipes. */
export function reflow({ key, plan, sources: known, result: some }: Ask): Answer {
  const sources = known as Sources,
    result = some as Result;
  if (!plan.manual) arrange(plan, sources, result);
  chooseEnds(plan, sources, result);
  return { key, spots: plan.places.map(({ id, x, y, z, turn, stack, back }) => ({ id, x, y, z, turn, stack, back })), ...waysOf(plan, sources, result) };
}
