// All that takes long after a change: where the blueprints stand, and the way of each belt and pipe. It knows nothing about the page, because it runs
// in a worker (background.ts).
import { Item } from "satisfactory-engine/factory";
import { arrange, arrangeIn } from "./arrange.ts";
import { isPlaced, someFixed, spreadOf, waitingIn } from "./outposts.ts";
import type { Joint, Place, Plan, Result, Source, Sources } from "./plan.ts";
import { picksSides } from "./sinks.ts";
import { copied, planIn } from "./saved.ts";
import { asOne } from "./stacked.ts";
import { chooseEnds, type Ways } from "./ways.ts";

export interface Ask {
  /** The same text for two plans that need the same answer. */
  key: string;
  plan: Plan;
  /** The blueprints without their buildings, which nothing here needs. */
  sources: Map<string, Omit<Source, "factory">>;
  result: Pick<Result, "copies" | "flows">;
}
export type Spot = Pick<Place, "id" | "at" | "turns" | "stack" | "back" | "front" | "turned">;
export interface Answer extends Ways {
  key: string;
  spots: Spot[];
  /** Which openings of the mergers and splitters each connection uses. */
  sides: Pick<Joint, "id" | "fromPort" | "toPort">[];
}

/** The key of the answer for a plan. edition is another number after a blueprint got another content. */
export function keyOf(plan: Plan, result: Result, edition: number): string {
  const { places, links, outposts, manual, reflow } = plan,
    { copies } = result,
    { flows } = result.sized ?? result,
    // The steps of the slider only matter for a new order.
    joints = new Set(places.filter((p) => picksSides(p.source)).map((p) => p.id)),
    step = (level?: string) => (isPlaced(plan) ? undefined : spreadOf(plan, level));
  return JSON.stringify([
    // Where the page puts the plan in order, the old places do not count.
    places.map(({ id, source, most, standby, in: level, at, turns, stack }) => [
      id,
      source,
      most,
      level,
      standby,
      manual || someFixed(plan) ? [...at, turns, stack] : stack?.auto ? undefined : stack,
    ]),
    // The answer says which openings these connections use.
    links.map((l) => ({ ...l, ...(joints.has(l.from) && { fromPort: "" }), ...(joints.has(l.to) && { toPort: "" }) })),
    outposts?.map((o) => [o.id, o.in, step(o.id), o.reflow, !!o.fixed, !!o.standby]),
    [manual, reflow, step(), !!plan.fixed, edition],
    [copies, flows],
  ]);
}
/** What a plan needs from here. */
export function askOf(real: Plan, known: Sources, result: Result, edition: number): Ask {
  // A depot on its container is not a thing of its own there.
  const { plan, sources } = asOne(real, known),
    { copies } = result,
    { flows } = result.sized ?? result,
    used = new Set(plan.places.map((p) => p.source));
  return {
    key: keyOf(real, result, edition),
    // The person can change the plan before the worker gets this.
    plan: copied(plan),
    sources: new Map([...sources].flatMap(([key, { name, piece }]) => (used.has(key) ? [[key, { key, name, piece }]] : []))),
    result: { copies, flows },
  };
}
/** A question as text, for the worker. It has only what the layout needs of a blueprint. */
export const packed = ({ sources, ...ask }: Ask): string =>
  JSON.stringify({
    ...ask,
    plan: JSON.stringify(ask.plan),
    sources: [...sources.values()].map(({ key, name, piece }) => ({ key, name, piece: { ...piece, net: [...piece.net], machines: [] } })),
  });
export function unpacked(text: string): Ask {
  const { plan, sources, ...ask } = JSON.parse(text);
  return {
    ...ask,
    plan: planIn(plan),
    sources: new Map(
      (sources as { key: string; name: string; piece: { net: [string, number][]; ports: { items: string[] }[] } }[]).map(({ key, name, piece }) => [
        key,
        {
          key,
          name,
          piece: { ...piece, net: new Map(piece.net.map(([item, rate]) => [Item.of(item), rate])), ports: piece.ports.map((p) => ({ ...p, items: p.items.map(Item.of) })) },
        },
      ]),
    ),
  } as Ask;
}
/** What comes back from the worker is plain data. */
export const received = (answer: Answer): Answer => {
  const withItem = <T extends { item: Item }>(v: T): T => ({ ...v, item: Item.of(v.item.key) });
  return { ...answer, strands: answer.strands.map(withItem), splits: answer.splits.map(withItem) };
};
/** Arrange the plan, unless it has its places, or only the outposts that wait for it, and lay its belts and pipes. */
export function reflow({ key, plan, sources: known, result: some }: Ask): Answer {
  const sources = known as Sources,
    result = some as Result;
  if (!plan.manual) arrange(plan, sources, result);
  else {
    for (const o of waitingIn(plan)) arrangeIn(plan, sources, result, o.id, o.reflow!);
    if (plan.reflow) arrange(plan, sources, result, undefined, plan.reflow);
  }
  const ways = chooseEnds(plan, sources, result),
    joints = new Set(plan.places.filter((p) => picksSides(p.source)).map((p) => p.id)),
    sides = plan.links.filter((l) => joints.has(l.from) || joints.has(l.to)).map(({ id, fromPort, toPort }) => ({ id, fromPort, toPort }));
  return { key, sides, spots: plan.places.map(({ id, at, turns, stack, back, front, turned }) => ({ id, at, turns, stack, back, front, turned })), ...ways };
}
