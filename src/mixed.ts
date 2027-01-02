// Belts that carry more than one item, because they start at one opening. Where they part, a Smart Splitter sends each item on its way.
import type { Vec3 } from "./router.ts";
import { GENERAL, isGeneral, type Rule } from "./sinks.ts";
import { sameStart, type Strand } from "./strands.ts";
import type { Ways } from "./ways.ts";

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
/** The Smart Splitters: where belts with several items part. */
export function sortersOf({ strands, ways, splits }: Pick<Ways, "strands" | "ways" | "splits">): Sorter[] {
  const byId = new Map(strands.map((l) => [l.id, l])),
    // Belts of several items can part at the same point.
    nodes = splits
      .filter((q) => !q.merges && !q.item.isFluid)
      .map(({ at, links }) => ({ at, start: byId.get(links[0])! }))
      .filter(({ at }, i, all) => all.findIndex((o) => o.at.every((v, k) => near(v, at[k]))) === i);
  return nodes.flatMap(({ at, start }): Sorter[] => {
    const sides = new Map<string, Strand[]>();
    for (const l of strands) {
      const way = sameStart(start, l) && ways.get(l.id),
        side = way && onward(way.path, at);
      if (side) sides.set(side, [...(sides.get(side) ?? []), l]);
    }
    if (sides.size < 2) return [];
    const itemsIn = (list: Strand[]) => [...new Set(list.map((l) => l.item))].sort(),
      all = [...sides.values()].map((side) => {
        const others = [...sides.values()].filter((o) => o !== side).flat();
        return { links: side.map((l) => l.id), items: itemsIn(side), others: itemsIn(others) };
      }),
      count = itemsIn([...sides.values()].flat()).length,
      takesAll = (s: (typeof all)[number]) => s.items.length === count,
      // One side can take all that no other one has a rule for.
      wide = all.filter((s) => !takesAll(s) && s.items.length > 1),
      rulesOf = (s: (typeof all)[number]): Rule[] => {
        if (takesAll(s)) return ["any"];
        if (wide.length === 1 && wide[0] === s && !s.items.some((i) => s.others.includes(i))) return ["undefined"];
        return s.items;
      },
      branches = all.map((s): Branch => ({ links: s.links, rules: rulesOf(s) }));
    // A splitter that sorts nothing does this too.
    if (branches.every(({ rules: [r] }) => r === "any")) return [];
    return [{ at, type: typeOf(branches), branches }];
  });
}
/** What a person sets at an output, in the words of the game. */
export const rulesText = ({ rules }: Branch) => rules.map((r) => (r === "any" ? "Any" : isGeneral(r) ? GENERAL[r] : r.name)).join(", ");
