// A blueprint that a plan has only by its name. It keeps its place, its card and its connections until the person adds the file.
import type { Blueprint } from "satisfactory-blueprint-viewer/blueprint";
import { isFluid, pieceOf, type Port } from "satisfactory-blueprint-viewer/plan";
import type { Plan, Source } from "./plan.ts";
import type { Vec3 } from "./router.ts";

/** Half the side of the square that stands for it, and its height. */
const HALF = 16,
  TALL = 8;

/** plans are all that can show its connections: the plan, what is new for it, and what Undo can bring back. */
export function missingSource(key: string, name: string, plans: Pick<Plan, "places" | "links">[]): Source {
  const blueprint: Blueprint = { name, description: "", designer: [4, 4, 4], cost: [], buildings: [], gameBuild: 0 },
    ports = new Map<string, Port>();
  // Nobody knows its openings, but the connections say which ones the plan uses.
  for (const { places, links } of plans) {
    const here = new Set(places.filter((p) => p.source === key).map((p) => p.id));
    for (const l of links)
      for (const [place, id, out] of [
        [l.from, l.fromPort, true],
        [l.to, l.toPort, false],
      ] as const) {
        if (!here.has(place)) continue;
        const items = ports.get(`${out} ${id}`)?.items ?? [];
        ports.set(`${out} ${id}`, { id, out, pipe: isFluid(l.item), at: [0, 0, 0], end: ["", ""], items: [...new Set([...items, l.item])], most: Infinity });
      }
  }
  for (const out of [false, true]) {
    const side = [...ports.values()].filter((q) => q.out === out);
    side.forEach((q, i) => (q.at = [out ? HALF : -HALF, 1, ((i + 1) / (side.length + 1) - 0.5) * 2 * HALF]));
  }
  const space = { min: [-HALF, 0, -HALF] as Vec3, max: [HALF, TALL, HALF] as Vec3 };
  return { key, name, blueprint, missing: true, piece: { ...pieceOf(blueprint), ...space, tight: space, ports: [...ports.values()], notes: [] } };
}
