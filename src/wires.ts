// Finds the lines of the connections in the graph: around the cards, and apart from each other. They have the router of the belts.
import { findWay, type Area, type Other, type Vec2 } from "./router.ts";

export interface Run {
  id: string;
  /** The output and the input that it joins. Two lines at the same one can share their way. */
  out: string;
  into: string;
  from: Vec2;
  to: Vec2;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The first and the last part, straight out of a card, the distance to a card, and the distance between two lines. */
const STUB = 14,
  CLEAR = 9,
  ROOM = 9;

/** The way of each line. Those in kept stay where they are. */
export function wiresOf(runs: Run[], boxes: Box[], kept = new Map<string, Vec2[]>()): Map<string, Vec2[]> {
  const areas = boxes.map(({ x, y, w, h }): Area => ({ min: [x, y], max: [x + w, y + h] })),
    laid: { run: Run; other: Other }[] = [],
    lay = (run: Run, path: Vec2[]) => path.slice(1).forEach(([x, y], i) => laid.push({ run, other: { from: [path[i][0], 0, path[i][1]], to: [x, 0, y], room: ROOM, over: 1 } })),
    ends = (r: Run): [Vec2, Vec2] => [
      [r.from[0] + STUB, r.from[1]],
      [r.to[0] - STUB, r.to[1]],
    ],
    far = (r: Run) => Math.abs(r.to[0] - r.from[0]) + Math.abs(r.to[1] - r.from[1]) + (r.to[0] < r.from[0] ? 1e5 : 0),
    all = new Map(kept);
  for (const r of runs) {
    if (kept.has(r.id)) {
      lay(r, kept.get(r.id)!);
      continue;
    }
    const [a, b] = ends(r);
    lay(r, [r.from, a]);
    lay(r, [b, r.to]);
  }
  // The short ones first, because the long ones have more ways to go. What goes back comes last.
  for (const r of runs.filter((r) => !kept.has(r.id)).sort((a, b) => far(a) - far(b))) {
    const [from, to] = ends(r),
      way = findWay({
        ...{ from, to, before: [1, 0], after: [1, 0] },
        areas,
        price: () => 40,
        clear: CLEAR,
        beside: [STUB, STUB + 12, STUB + 24, STUB + 36],
        corner: 24,
        apart: 40,
        others: laid.filter(({ run: o }) => o !== r && o.out !== r.out && o.into !== r.into).map((l) => l.other),
      }).map(([x, , y]): Vec2 => [x, y]);
    lay(r, way);
    // The first and the last part belong to the line, thus a corner there is a corner of it.
    const path = [r.from, ...way, r.to];
    all.set(
      r.id,
      path.filter(([x, y], i) => {
        const [p, q] = [path[i - 1], path[i + 1]];
        return !p || !q || !((p[0] === x && q[0] === x) || (p[1] === y && q[1] === y));
      }),
    );
  }
  return all;
}

/** Where the text of each line goes: on a long part of it that no other line shares, away from the other texts. */
export function labelsOf(paths: Map<string, Vec2[]>, ids: string[]): Map<string, Vec2> {
  const at = new Map<string, Vec2>(),
    on = ([x, y]: Vec2, path: Vec2[]) =>
      path.slice(1).some(([x1, y1], i) => {
        const [x0, y0] = path[i];
        return x > Math.min(x0, x1) - 6 && x < Math.max(x0, x1) + 6 && y > Math.min(y0, y1) - 6 && y < Math.max(y0, y1) + 6;
      });
  for (const id of ids) {
    const path = paths.get(id)!,
      parts = path
        .slice(1)
        .map((q, i) => ({ mid: [(q[0] + path[i][0]) / 2, (q[1] + path[i][1]) / 2] as Vec2, long: Math.abs(q[0] - path[i][0]) + Math.abs(q[1] - path[i][1]) }))
        .sort((a, b) => b.long - a.long),
      free = parts.find(
        ({ mid }) => ![...paths].some(([o, p]) => o !== id && on(mid, p)) && ![...at.values()].some((o) => Math.abs(o[0] - mid[0]) < 50 && Math.abs(o[1] - mid[1]) < 22),
      );
    at.set(id, (free ?? parts[0]).mid);
  }
  return at;
}
