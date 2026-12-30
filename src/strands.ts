// The belts and the pipes of each connection. One is enough, if it can carry everything. If not, the copies stand in more rows or floors, each
// with an opening of its own (stackOf), and the connection has a strand for each one. Water pumps need no nodes, thus each of their pipes has pumps
// enough for the rows that it goes to, and no row gets its water from two pipes.
import type { Joint, Place, Plan, Result, Sources } from "./plan.ts";
import type { Vec3 } from "./router.ts";
import { PIPES } from "satisfactory-blueprint-viewer/plan";
import { WATER, mineOf } from "./mines.ts";
import { stackOf } from "./stack.ts";

/** One belt or one pipe of a connection. Its id is the one of the connection, if there is only one. */
export interface Strand extends Joint {
  /** The connection. */
  of: string;
  /** Which of the openings of its port it uses, in the order of Stack.gates. */
  fromGate: number;
  toGate: number;
  flow: number;
}
/** If two of them start or end at the same opening. */
export const sameStart = (a: Strand, b: Strand) => a.from === b.from && a.fromPort === b.fromPort && a.fromGate === b.fromGate;
export const sameEnd = (a: Strand, b: Strand) => a.to === b.to && a.toPort === b.toPort && a.toGate === b.toGate;

/** A part of what a connection carries, at one of the openings. */
interface Piece {
  gate: number;
  flow: number;
}
/** Less than this, for each minute, needs no belt of its own. */
const LEAST = 0.01;

/** The water that one opening takes from a connection, and where it is. */
interface Need extends Piece {
  link: string;
  at: Vec3;
}
/** The rows of the pumps of a place, if one pipe is not enough for its water. Each row has a pipe of its own. */
export interface PumpRows {
  /** What each row gives, the row with the most first. */
  rows: { needs: Need[]; flow: number; pumps: number }[];
  /** The pumps of a full row, and of all rows. Only the last row can be shorter. */
  most: number;
  copies: number;
  /** The clock speed that is enough for each row. */
  speed: number;
}
/**
 * All water for an opening comes in one pipe, and one pipe goes to as many of them as it can. It is undefined where the person set the number of
 * pumps, or where something else gives water to the same opening. planned is for a plan where the page can still choose the rows of the others.
 */
export function pumpRows(plan: Plan, sources: Sources, { copies, flows }: Pick<Result, "copies" | "flows">, p: Place, planned = false): PumpRows | undefined {
  if (!p.most || p.limit !== undefined || p.goal || mineOf(p.source)?.item !== WATER) return;
  const needs: Need[] = [],
    /** What one pump gives at its highest speed. */
    each = sources.get(p.source)!.piece.net[WATER] * (p.clock ?? 1);
  for (const l of plan.links.filter((o) => o.from === p.id && flows[o.id] > LEAST)) {
    const q = plan.places.find((o) => o.id === l.to)!,
      s = sources.get(q.source),
      port = s?.piece.ports.find((o) => o.id === l.toPort);
    if (!s || !port || plan.links.some((o) => o !== l && o.to === l.to && o.toPort === l.toPort)) return;
    const gates = stackOf(planned && q.stack?.auto ? { ...q, stack: undefined } : q, s, copies[q.id].copies).gates(port),
      count = gates.reduce((sum, g) => sum + g.copies, 0);
    gates.forEach((g, gate) => needs.push({ link: l.id, gate, at: g.at, flow: (flows[l.id] * g.copies) / count }));
  }
  const pipe = PIPES.at(-1)! + LEAST,
    rows: Omit<PumpRows["rows"][0], "pumps">[] = [];
  if (!(each > 0) || !needs.length || needs.some((n) => n.flow > pipe)) return;
  for (const n of needs.sort((a, b) => b.flow - a.flow)) {
    const row = rows.find((r) => r.flow + n.flow <= pipe);
    if (row) (row.needs.push(n), (row.flow += n.flow));
    else rows.push({ needs: [n], flow: n.flow });
  }
  const all = rows.map((r) => ({ ...r, pumps: Math.ceil(r.flow / each - 1e-6) })).sort((a, b) => b.pumps - a.pumps),
    most = all[0].pumps,
    // A last row that is much shorter would make all the others shorter too.
    last = (all.at(-1)!.pumps = Math.max(all.at(-1)!.pumps, most - all.length + 1));
  return {
    rows: all,
    most,
    copies: most * (all.length - 1) + last,
    speed: (p.clock ?? 1) * Math.max(...all.map((r, i) => r.flow / each / (i < all.length - 1 ? most : last))),
  };
}

export function strandsOf(plan: Plan, sources: Sources, { copies, flows }: Pick<Result, "copies" | "flows">): Strand[] {
  const place = new Map(plan.places.map((p) => [p.id, p])),
    many = (p?: Place) => !!p?.most && sources.has(p.source),
    /** For each connection at an opening, the gates that it uses. */
    known = new Map<string, Map<string, Piece[]>>(),
    /** For each connection of a water pump, the pipes of its rows. */
    pipes = new Map<string, Pipe[]>(),
    share = (p: Place, port: string, out: boolean) => {
      const key = [p.id, port, out].join("\n"),
        old = known.get(key);
      if (old) return old;
      const s = sources.get(p.source)!,
        o = s.piece.ports.find((q) => q.id === port),
        gates = o ? stackOf(p, s, copies[p.id].copies).gates(o) : [],
        links = plan.links.filter((l) => (out ? l.from === p.id && l.fromPort === port : l.to === p.id && l.toPort === port)),
        all = links.reduce((sum, l) => sum + (flows[l.id] ?? 0), 0),
        count = gates.reduce((sum, g) => sum + g.copies, 0),
        // The openings from one side to the other, and the connections in the same order, so that the belts do not cross.
        k = gates[0]?.out[0] ? 2 : 0,
        side = ({ at }: { at: Vec3 }) => at[k] + at[1] / 1000,
        other = (l: Joint) => ((q) => (k ? q?.z : q?.x) ?? 0)(place.get(out ? l.to : l.from)),
        rest = gates.map((g, gate) => ({ gate, at: g.at, flow: (all * g.copies) / count })).sort((a, b) => side(a) - side(b)),
        found = new Map<string, Piece[]>();
      for (const l of [...links].sort((a, b) => other(a) - other(b))) {
        const list: Piece[] = [];
        let flow = flows[l.id] ?? 0;
        while (flow > LEAST && rest.length) {
          const part = Math.min(flow, rest[0].flow);
          if (part > LEAST) list.push({ gate: rest[0].gate, flow: part });
          flow -= part;
          rest[0].flow -= part;
          if (rest[0].flow <= LEAST) rest.shift();
        }
        found.set(l.id, list);
      }
      known.set(key, found);
      return found;
    };
  for (const p of plan.places) for (const [id, list] of many(p) ? pipesOf(plan, sources, { copies, flows }, p) : []) pipes.set(id, list);
  return plan.links.flatMap((l): Strand[] => {
    const [a, b] = [place.get(l.from), place.get(l.to)],
      flow = flows[l.id] ?? 0,
      one = { ...l, of: l.id, fromGate: 0, toGate: 0, flow };
    if (!many(a) && !many(b)) return [one];
    if (pipes.has(l.id)) return pipes.get(l.id)!.map((q, i) => ({ ...one, ...q, id: i ? `${l.id}/${i + 1}` : l.id }));
    const whole = [{ gate: 0, flow }],
      from = (many(a) ? share(a!, l.fromPort, true).get(l.id)! : whole).map((q) => ({ ...q })),
      to = (many(b) ? share(b!, l.toPort, false).get(l.id)! : whole).map((q) => ({ ...q })),
      list: Strand[] = [];
    // What leaves the first opening goes to the first one, until one of the two is full.
    while (from.length && to.length) {
      const part = Math.min(from[0].flow, to[0].flow);
      if (part > LEAST) list.push({ ...one, id: list.length ? `${l.id}/${list.length + 1}` : l.id, fromGate: from[0].gate, toGate: to[0].gate, flow: part });
      for (const q of [from, to]) if ((q[0].flow -= part) <= LEAST) q.shift();
    }
    return list.length ? list : [one];
  });
}

type Pipe = Pick<Strand, "fromGate" | "toGate" | "flow">;
/** Which row of the pumps goes to which opening, by connection. It is empty if the pumps do not stand as the openings need it. */
function pipesOf(plan: Plan, sources: Sources, result: Pick<Result, "copies" | "flows">, p: Place): Map<string, Pipe[]> {
  const found = pumpRows(plan, sources, result, p),
    s = sources.get(p.source)!,
    pipes = new Map<string, Pipe[]>();
  if (!found) return pipes;
  const gates = stackOf(p, s, result.copies[p.id].copies).gates(s.piece.ports[0]),
    k = gates[0].out[0] ? 2 : 0,
    // Both in the order from one side to the other, so that the pipes do not cross.
    list = gates.map((g, gate) => ({ ...g, gate })).sort((a, b) => a.at[k] - b.at[k]),
    middle = ({ needs }: PumpRows["rows"][0]) => needs.reduce((sum, n) => sum + n.at[k], 0) / needs.length,
    rows = [...found.rows].sort((a, b) => middle(a) - middle(b)),
    fits = () => rows.length === list.length && rows.every((r, i) => r.pumps <= list[i].copies);
  // The row with the least goes to the one that is not full.
  if (!fits()) {
    const short = list.reduce((a, b, i) => (b.copies < list[a].copies ? i : a), 0);
    rows.splice(rows.indexOf(found.rows.at(-1)!), 1);
    rows.splice(short, 0, found.rows.at(-1)!);
    if (!fits()) return pipes;
  }
  rows.forEach(({ needs }, i) => {
    for (const { link, gate, flow } of needs) pipes.set(link, [...(pipes.get(link) ?? []), { fromGate: list[i].gate, toGate: gate, flow }]);
  });
  return pipes;
}
