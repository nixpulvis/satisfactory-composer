// Finds the lines of the connections in the graph: around the cards, and apart from each other. They have the router of the belts.
import { findWay, type Area, type Other, type Vec2 } from "./router.ts";

export interface Run {
  id: string;
  /** The output and the input that it joins. Two lines at the same one can share their way. */
  out: string;
  into: string;
  from: Vec2;
  to: Vec2;
  /** The width of its text, if it shows one. */
  wide?: number;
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
  ROOM = 9,
  /** A bend starts this far before its corner. */
  CORNER = 12;
/** The height of a text, how far the square of an input or an output stands out of its card, and the least space around a text. */
const TEXT = 21,
  SQUARE = 9,
  AIR = 3;
/** About the width of a text in the graph. */
export const wideOf = (text: string) => 14 + 8 * text.length;

/** The way of each line. Those in kept stay where they are. */
export function wiresOf(runs: Run[], boxes: Box[], kept = new Map<string, Vec2[]>()): Map<string, Vec2[]> {
  const areas = boxes.map(({ x, y, w, h }): Area => ({ min: [x, y], max: [x + w, y + h] })),
    laid: { run: Run; other: Other }[] = [],
    lay = (run: Run, path: Vec2[]) => path.slice(1).forEach(([x, y], i) => laid.push({ run, other: { from: [path[i][0], 0, path[i][1]], to: [x, 0, y], room: ROOM, over: 1 } })),
    // Where lines share an output, each one has its text at its input, and the other way round. The line is straight there, as long as the text needs.
    ends = (r: Run): [Vec2, Vec2] => {
      const long = r.wide ? SQUARE + r.wide + 2 * AIR + CORNER : STUB,
        [splits, joins] = [runs.some((o) => o !== r && o.out === r.out), runs.some((o) => o !== r && o.into === r.into)],
        free = (x0: number, x1: number, y: number) => !boxes.some((b) => b.x < x1 + CLEAR && b.x + b.w > x0 - CLEAR && b.y < y + CLEAR && b.y + b.h > y - CLEAR),
        [[x0, y0], [x1, y1]] = [r.from, r.to];
      let [a, b] = [STUB, STUB];
      if (splits && x1 - x0 >= long + 2 * STUB && free(x1 - long, x1 - CLEAR - 1, y1)) b = long;
      if (joins && x1 - x0 >= b + long + STUB && free(x0 + CLEAR + 1, x0 + long, y0)) a = long;
      return [
        [x0 + a, y0],
        [x1 - b, y1],
      ];
    },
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

/** The middle of the text of each line: on the line, away from the cards, the other texts and the other lines. Near the middle of a long part, if that is free. */
export function labelsOf(paths: Map<string, Vec2[]>, wide: Map<string, number>, boxes: Box[]): Map<string, Vec2> {
  const at = new Map<string, Vec2>(),
    parts = [...paths].flatMap(([id, path]) =>
      path.slice(1).map((q, i) => ({ id, x0: Math.min(path[i][0], q[0]), x1: Math.max(path[i][0], q[0]), y0: Math.min(path[i][1], q[1]), y1: Math.max(path[i][1], q[1]) })),
    );
  for (const [id, w] of wide) {
    const others = parts.filter((p) => p.id !== id);
    /** How much a text at this point covers. Nothing hides a text, thus two in one place are the worst. */
    const covers = ([x, y]: Vec2) => {
      const hits = (x0: number, y0: number, x1: number, y1: number, air = AIR) =>
        x0 < x + w / 2 + air && x1 > x - w / 2 - air && y0 < y + TEXT / 2 + air && y1 > y - TEXT / 2 - air;
      let v = 0;
      for (const [o, [ox, oy]] of at) if (hits(ox - wide.get(o)! / 2, oy - TEXT / 2, ox + wide.get(o)! / 2, oy + TEXT / 2)) v += 1e5;
      for (const b of boxes) if (hits(b.x - SQUARE, b.y, b.x + b.w + SQUARE, b.y + b.h)) v += 1e4;
      // On a part that another line shares, nobody can tell whose text it is.
      if (others.some((p) => x > p.x0 - 6 && x < p.x1 + 6 && y > p.y0 - 6 && y < p.y1 + 6)) v += 1e4;
      else if (others.some((p) => hits(p.x0, p.y0, p.x1, p.y1, 0))) v += 1e3;
      return v;
    };
    let best = Infinity,
      spot: Vec2 = [0, 0];
    for (const p of parts.filter((p) => p.id === id)) {
      const long = p.x1 - p.x0 + p.y1 - p.y0,
        steps = Math.max(2, 2 * Math.ceil(long / 8));
      for (let i = 0; i <= steps; i++) {
        const q: Vec2 = [p.x0 + ((p.x1 - p.x0) * i) / steps, p.y0 + ((p.y1 - p.y0) * i) / steps],
          price = Math.abs(i / steps - 0.5) * long - long / 2;
        // The cheap test first.
        if (price >= best) continue;
        const v = price + covers(q);
        if (v < best) [best, spot] = [v, q];
      }
    }
    at.set(id, spot);
  }
  return at;
}
