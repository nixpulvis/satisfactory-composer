// The belts and the pipes of each connection. One is enough, if it can carry everything. If not, the copies stand in more rows or floors, each
// with an opening of its own (stackOf), and the connection has a strand for each one.
import type { Joint, Place, Plan, Result, Sources } from "./plan.ts";
import type { Vec3 } from "./router.ts";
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
export const LEAST = 0.01;

export function strandsOf(plan: Plan, sources: Sources, { copies, flows }: Pick<Result, "copies" | "flows">): Strand[] {
  const place = new Map(plan.places.map((p) => [p.id, p])),
    many = (p?: Place) => !!p?.most && sources.has(p.source),
    /** For each connection at an opening, the gates that it uses. */
    known = new Map<string, Map<string, Piece[]>>(),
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
  return plan.links.flatMap((l): Strand[] => {
    const [a, b] = [place.get(l.from), place.get(l.to)],
      flow = flows[l.id] ?? 0,
      one = { ...l, of: l.id, fromGate: 0, toGate: 0, flow };
    if (!many(a) && !many(b)) return [one];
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
