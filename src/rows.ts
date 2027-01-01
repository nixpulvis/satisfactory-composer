// The order of the inputs and the outputs on the cards of the graph, in which the connections cross least. It depends only on the cards and on
// where they are, thus the same factory always looks the same.
import { Item } from "satisfactory-engine/factory";
import { CARD } from "./plan.ts";

interface Row {
  /** None is an input or an output for any item. */
  item?: Item;
  name: string;
  /** An input or an output with a place of its own, such as those of a Smart Splitter, stays there. */
  port?: string;
}
interface Rows {
  id: string;
  x: number;
  y: number;
  /** The height of the title. Without it, that of all cards. */
  head?: number;
  inputs: Row[];
  outputs: Row[];
}
interface Line {
  from: string;
  to: string;
  item?: Item;
  port?: string;
  toPort?: string;
}

/** Puts the inputs and the outputs of all cards in order. What is not connected comes last. */
export function orderRows(cards: Rows[], lines: Line[]) {
  const byId = new Map(cards.map((c) => [c.id, c])),
    rowOf = (rows: Row[], item?: Item, port?: string) => rows.find((r) => (port ? r.port === port : r.item === item)),
    ends = lines.flatMap(({ from, to, item, port, toPort }) => {
      const [a, b] = [byId.get(from), byId.get(to)],
        [out, into] = [a && rowOf(a.outputs, item, port), b && rowOf(b.inputs, item, toPort)];
      // What goes back goes around the cards, over the top.
      return a && b && out && into ? [{ from: a, to: b, out, into, back: a.x - b.x >= CARD.w }] : [];
    }),
    top = (c: Rows) => c.y + (c.head ?? CARD.head),
    /** The height of each input and output. */
    at = new Map<Row, number>(),
    place = (c: Rows, rows: Row[]) => rows.forEach((r, i) => at.set(r, top(c) + CARD.row * (i + 0.5)));
  type End = (typeof ends)[number];

  const sides = cards.flatMap((c) =>
    (["inputs", "outputs"] as const).map((key) => {
      const own = new Map<Row, End[]>(c[key].map((r) => [r, []]));
      for (const e of ends) own.get(key === "inputs" ? e.into : e.out)?.push(e);
      const free = c[key].filter((r) => r.item && !r.port),
        joined = free.filter((r) => own.get(r)!.length),
        rest = c[key].filter((r) => !joined.includes(r)),
        wish = new Map(
          joined.map((r) => {
            const all = own.get(r)!;
            return [r, all.every((e) => e.back) ? -Infinity : all.reduce((sum, e) => sum + top(key === "inputs" ? e.from : e.to), 0) / all.length];
          }),
        );
      // First by where the other cards are. Those that go to the same card are in the order of their names, at both ends.
      joined.sort((a, b) => (wish.get(a) === wish.get(b) ? a.name.localeCompare(b.name, "en", { numeric: true }) : wish.get(a)! - wish.get(b)!));
      const put = (rows: Row[]) => place(c, (c[key] = [...rows, ...rest]));
      put(joined);
      return { key, rows: joined, put, ends: new Set([...own.values()].flat()) };
    }),
  );

  /** If two connections at one card cross. */
  const cross = (p: End, q: End) => {
      const [out, into] = [at.get(p.out)! - at.get(q.out)!, at.get(p.into)! - at.get(q.into)!];
      if (p.back === q.back) return (!p.back || (p.from === q.from && p.to === q.to)) && out * into < 0;
      // The one that goes back is above the other one, where both are at one card.
      const up = p.back ? -1 : 1;
      return (p.from === q.from && out * up < 0) || (p.to === q.to && into * up < 0);
    },
    pairs = ends.flatMap((p, i) => ends.slice(i + 1).flatMap((q) => (p.from === q.from || p.to === q.to ? [[p, q] as const] : [])));
  // Then they move to where fewer connections cross, until none can: one at a time, or two that change places at both ends of their connections.
  type Side = (typeof sides)[number];
  const moveOf = (some: Side[], ways: () => Row[][][]) => {
      const near = pairs.filter(([p, q]) => some.some((s) => s.ends.has(p) || s.ends.has(q))),
        put = (rows: Row[][]) => some.forEach((s, i) => s.put((s.rows = rows[i]))),
        crossings = () => near.filter(([p, q]) => cross(p, q)).length;
      return () => {
        const before = crossings();
        let best = { n: before, rows: some.map((s) => s.rows) };
        if (!before) return false;
        for (const rows of ways()) {
          put(rows);
          const n = crossings();
          if (n < best.n) best = { n, rows };
        }
        put(best.rows);
        return best.n < before;
      };
    },
    swapped = (rows: Row[], a: Row, b: Row) => rows.map((r) => (r === a ? b : r === b ? a : r)),
    one = sides.filter((s) => s.rows.length > 1).map((s) => moveOf([s], () => s.rows.flatMap((r) => s.rows.map((_, i) => [s.rows.filter((q) => q !== r).toSpliced(i, 0, r)])))),
    both = sides.flatMap((s) =>
      sides.flatMap((o) => {
        const joint = s.key === "outputs" && o.key === "inputs" ? [...s.ends].filter((e) => o.ends.has(e)) : [];
        if (joint.length < 2) return [];
        return [moveOf([s, o], () => joint.flatMap((p, i) => joint.slice(i + 1).map((q) => [swapped(s.rows, p.out, q.out), swapped(o.rows, p.into, q.into)])))];
      }),
    ),
    // Each move counts, thus no some().
    any = (moves: (() => boolean)[]) => moves.filter((move) => move()).length > 0;
  while (any(one) || any(both));
}
