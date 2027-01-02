// What is inside a blueprint: its machines, and which of them bring items to which. It is a small plan of its own, thus the graph shows it as
// it shows an outpost. Belts, splitters and containers only pass items on, so they are part of the connections and not cards.
import { Machine, type Building, ItemMap } from "satisfactory-engine/factory";
import { pieceOf } from "./piece.ts";
import { layout, type Plan, type Result, type Source, type Sources } from "./plan.ts";

/** The level of the machines. What comes from outside and goes there is not at this level, so the graph shows it as gates. */
export const INSIDE = "inside";
const [FROM, TO] = ["outside in", "outside out"];
export interface Part {
  building: Building;
  /** What it is, and what it makes. */
  name: string;
  /** Its clock speed, with the time that it waits. Nothing for a sink, or for a machine without a recipe. */
  speed?: number;
  /** In MW. */
  needs: number;
  makes: number;
  /** The items in a minute: above 0 is what it makes. */
  net: ItemMap;
}
export interface Inside {
  plan: Plan;
  sources: Sources;
  result: Result;
  parts: Map<string, Part>;
}

const known = new WeakMap<Source, Inside>();
/** The cards keep their places until the page closes. */
export function insideOf(source: Source): Inside {
  let inside = known.get(source);
  if (!inside) known.set(source, (inside = look(source)));
  return inside;
}

function look({ factory }: Source): Inside {
  const { buildings, analysis } = factory,
    piece = pieceOf(factory),
    parts = new Map<string, Part>();
  for (const b of buildings) {
    const sink = b.type === "ResourceSink";
    if (!sink && !(b instanceof Machine)) continue;
    const { name, recipe } = analysis.describe(b),
      work = analysis.of(b),
      net: Part["net"] = new ItemMap(work.out);
    for (const [item, v] of work.in) net.set(item, (net.get(item) ?? 0) - v);
    // One belt can bring more than one item to a sink. Then only their sum is known.
    if (sink) for (const { items } of work.branches) for (const item of items) if (!net.has(item)) net.set(item, 0);
    const machine = b instanceof Machine ? b : undefined,
      made = recipe?.name ?? machine?.recipe?.name;
    parts.set(b.id, {
      building: b,
      name: made ? `${name}: ${made}` : name,
      ...(!sink && net.size && { speed: (machine?.clock ?? 1) * work.efficiency }),
      needs: work.consumption,
      makes: work.production,
      net,
    });
  }

  const nets = new Map([...[...parts].map(([id, p]) => [id, p.net] as const), [FROM, piece.net], [TO, piece.net]]),
    plan: Plan = {
      places: [...nets.keys()].map((id) => ({ id, source: id, at: [0, 0, 0], turns: 0, ...(parts.has(id) && { in: INSIDE }) })),
      // The library follows the belts and the pipes, for the flows of the 3D model too.
      links: analysis.routes.map(({ from: { id: from } = { id: FROM }, to: { id: to } = { id: TO }, item }) => ({
        id: [from, to, item].join(" "),
        from,
        fromPort: "",
        to,
        toPort: "",
        item,
      })),
    },
    sources: Sources = new Map([...nets].map(([id, net]) => [id, { key: id, name: parts.get(id)?.name ?? "", factory, piece: { ...piece, net, ports: [] } }])),
    result: Result = {
      runs: {},
      flows: {},
      needs: {},
      spare: {},
      reached: {},
      copies: {},
      power: 0,
      machines: 0,
      load: {},
      problems: [],
      short: [],
      tight: [],
      unmet: [],
      asBuilt: [],
      more: {},
      fullBelts: [],
      full: {},
      most: {},
      grown: {},
    };
  layout(plan, sources, result, INSIDE);
  return { plan, sources, result, parts };
}
