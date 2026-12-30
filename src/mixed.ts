// Belts that carry more than one item, because they start at one opening. Where they part, a Smart Splitter sends each item on its way.
import { isFluid, itemName } from "satisfactory-blueprint-viewer/plan";
import type { Vec3 } from "./router.ts";
import { sameStart, type Strand } from "./strands.ts";
import type { Ways } from "./ways.ts";

/** What an output of a Smart Splitter lets through: all, one item, all that has no other rule, or only what no other output can take. */
export type Rule = { type: "any" | "undefined" | "overflow" } | { type: "item"; item: string };
export interface Branch {
  /** The belts that go on there. */
  links: string[];
  rules: Rule[];
}
export interface Sorter {
  at: Vec3;
  /** An output of a Smart Splitter has one rule. If an output needs more of them, it is a Programmable Splitter. */
  type: "Smart Splitter" | "Programmable Splitter";
  branches: Branch[];
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
const typeOf = (branches: Branch[]): Sorter["type"] => (branches.some((b) => b.rules.length > 1) ? "Programmable Splitter" : "Smart Splitter");
/** Where a way goes on from a point that it passes, as the direction of its next metres. Nothing if it does not go on there. */
function onward(path: Vec3[], at: Vec3): string | undefined {
  for (let i = 1; i < path.length; i++) {
    const [p, q] = [path[i - 1], path[i]];
    if (![0, 1, 2].every((k) => at[k] > Math.min(p[k], q[k]) - 0.05 && at[k] < Math.max(p[k], q[k]) + 0.05) || q.every((v, k) => near(v, at[k]))) continue;
    return q.map((v, k) => (near(v, at[k]) ? 0 : Math.sign(v - at[k]))).join();
  }
}
/** The Smart Splitters: where belts with several items part, and in front of what only takes what is left over. turnOf says who gets an item first: 0 is what needs it. */
export function sortersOf({ strands, ways, splits, overflows }: Pick<Ways, "strands" | "ways" | "splits" | "overflows">, turnOf: (l: Strand) => number): Sorter[] {
  const byId = new Map(strands.map((l) => [l.id, l])),
    isRest = (l: Strand) => turnOf(l) > 0,
    /** Who comes first of some, for an item. */
    first = (list: Strand[], item: string) => Math.min(...list.filter((l) => l.item === item).map(turnOf)),
    nodes = [
      ...splits.filter((q) => !q.merges && !isFluid(q.item)).map(({ at, links }) => ({ at, start: byId.get(links[0])! })),
      ...overflows.map(({ at, link }) => ({ at, start: byId.get(link)! })),
      // Belts of several items can part at the same point.
    ].filter(({ at }, i, all) => all.findIndex((o) => o.at.every((v, k) => near(v, at[k]))) === i);
  const sorters = nodes.flatMap(({ at, start }): Sorter[] => {
    const sides = new Map<string, Strand[]>();
    for (const l of strands) {
      const way = sameStart(start, l) && ways.get(l.id),
        side = way && onward(way.path, at);
      if (side) sides.set(side, [...(sides.get(side) ?? []), l]);
    }
    if (sides.size < 2) return [];
    const itemsIn = (list: Strand[]) => [...new Set(list.map((l) => l.item))].sort(),
      all = [...sides.values()].map((side) => {
        const others = [...sides.values()].filter((o) => o !== side).flat(),
          // Of these, it gets only what another side leaves over.
          rests = itemsIn(side).filter((i) => first(side, i) > first(others, i));
        return { links: side.map((l) => l.id), rests, items: itemsIn(side).filter((i) => !rests.includes(i)), others: itemsIn(others) };
      }),
      count = itemsIn([...sides.values()].flat()).length,
      takesAll = (s: (typeof all)[number]) => s.items.length === count,
      // One side can take all that no other one has a rule for.
      wide = all.filter((s) => !takesAll(s) && !s.rests.length && s.items.length > 1),
      rulesOf = (s: (typeof all)[number]): Rule[] => {
        if (takesAll(s)) return [{ type: "any" }];
        if (wide.length === 1 && wide[0] === s && !s.items.some((i) => s.others.includes(i))) return [{ type: "undefined" }];
        return [...s.items.map((item): Rule => ({ type: "item", item })), ...(s.rests.length ? [{ type: "overflow" } as const] : [])];
      },
      branches = all.map((s): Branch => ({ links: s.links, rules: rulesOf(s) }));
    // A splitter that sorts nothing does this too.
    if (branches.every(({ rules: [r] }) => r.type === "any")) return [];
    return [{ at, type: typeOf(branches), branches }];
  });
  // Overflow also lets other items through that can't go on. Behind it, the way to what takes the rest must take them too, or they block the belt.
  const size = (s: Sorter) => s.branches.reduce((sum, b) => sum + b.links.length, 0),
    open = (b: Branch) => b.rules.some((r) => r.type !== "item"),
    strays: string[][] = [];
  for (const s of sorters.sort((a, b) => size(b) - size(a))) {
    const behind = strays.some((l) => s.branches.every((b) => b.links.every((id) => l.includes(id))));
    if (behind && !s.branches.some(open)) {
      const itemsOf = (b: Branch) => b.links.map((id) => byId.get(id)!.item),
        ends = s.branches.filter((b) => b.links.some((id) => isRest(byId.get(id)!))),
        // It can take all that has no rule, if no other output takes its items too.
        alone = ends.find((b) => s.branches.every((o) => o === b || !itemsOf(o).some((i) => itemsOf(b).includes(i))));
      if (alone) alone.rules = [{ type: "undefined" }];
      else ends[0]?.rules.push({ type: "overflow" });
      s.type = typeOf(s.branches);
    }
    for (const b of s.branches) if (b.rules.some((r) => r.type === "overflow") || (behind && open(b))) strays.push(b.links);
  }
  return sorters;
}
/** What a person sets at an output, in the words of the game. */
export const rulesText = ({ rules }: Branch) =>
  rules.map((r) => (r.type === "item" ? itemName(r.item) : { any: "Any", undefined: "Any Undefined", overflow: "Overflow" }[r.type])).join(", ");
