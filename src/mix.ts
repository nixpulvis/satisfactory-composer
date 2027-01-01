// How several sources share what one input takes. Without a mix, the solver takes those that need the fewest machines.
import { ItemMap, Item } from "satisfactory-engine/plan";
import { type Mix } from "satisfactory-engine/factory";
import { goesFirst, type Joint, type Place, type Plan, type Sources } from "./plan.ts";
import { isSink } from "./sinks.ts";
import { stepsOf } from "./through.ts";

/** The connections that a person can mix at an input. Where one of them has to go first, such as water that comes back, there is nothing to choose. */
export function mixable(plan: Plan, sources: Sources, p: Place, item: Item): Joint[] {
  const links = plan.links.filter((l) => l.to === p.id && l.item === item);
  if (links.length < 2 || isSink(sources.get(p.source))) return [];
  const first = goesFirst(plan, sources);
  return links.some((l) => first.has(l.id)) ? [] : links;
}
const sumOf = (shares: Record<string, number>) => Object.values(shares).reduce((a, b) => a + b, 0);

/** Set the share of one connection. The others keep their shares of the rest. */
export function withShare(now: Record<string, number>, id: string, share: number): Record<string, number> {
  const { [id]: _, ...others } = now,
    all = sumOf(others),
    count = Object.keys(others).length;
  return { ...Object.fromEntries(Object.entries(others).map(([k, v]) => [k, (1 - share) * (all > 0 ? v / all : 1 / count)])), [id]: share };
}
/** Keep only the mixes that the connections still permit. A new connection brings nothing until the person gives it a share. */
export function mendMixes(plan: Plan, sources: Sources) {
  for (const p of plan.places) {
    const mixes = [...(p.mix ?? [])].flatMap(([item, shares]) => {
      const now = Object.fromEntries(mixable(plan, sources, p, item).map((l) => [l.id, shares[l.id] ?? 0])),
        all = sumOf(now);
      return all > 0 ? [[item, Object.fromEntries(Object.entries(now).map(([id, v]) => [id, v / all]))] as const] : [];
    });
    if (mixes.length) p.mix = new ItemMap(mixes);
    else delete p.mix;
  }
}
/**
 * The mixes for the solver. links are its own connections: one of the person can be several there, through containers and mergers. One that brings
 * nothing yet, such as that of an empty merger, has none there, and the others share what it would bring.
 */
export const mixesOf = (places: Place[], links: Joint[]): Mix[] =>
  places.flatMap((p) =>
    [...(p.mix?.values() ?? [])].flatMap((shares) => {
      const parts = Object.entries(shares)
          .map(([id, share]) => ({ share, links: links.filter((l) => l.to === p.id && stepsOf(l).at(-1)!.id === id).map((l) => l.id) }))
          .filter((q) => q.links.length),
        all = parts.reduce((sum, q) => sum + q.share, 0);
      return parts.length > 1 && all > 0 ? [{ parts: parts.map((q) => ({ ...q, share: q.share / all })) }] : [];
    }),
  );
