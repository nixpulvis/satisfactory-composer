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
  CLEAR = 10,
  ROOM = 10,
  /** The price of a corner, and of a place where two lines cross. */
  TURN = 24,
  CROSS = 800,
  /** Parts of two lines that are as near as this can change sides, and how far the end of a line goes on into its card. */
  REACH = 2 * ROOM,
  DEEP = 50,
  /** A bend starts this far before its corner. */
  CORNER = 12;
/** The height of a text, how far the square of an input or an output stands out of its card, and the least space around a text. */
const TEXT = 21,
  SQUARE = 9,
  AIR = 3;
/** About the width of a text in the graph. */
export const wideOf = (text: string) => 14 + 8 * text.length;

/** Without the points at which the line goes straight on. */
const cornersOnly = (path: Vec2[]) => {
  const l: Vec2[] = [];
  for (const p of path) {
    if (l.length && l.at(-1)![0] === p[0] && l.at(-1)![1] === p[1]) continue;
    const [a, b] = l.slice(-2);
    if (b && ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1]))) l.pop();
    l.push(p);
  }
  return l;
};
/** The parts of a line, for the router. */
const lay = (path: Vec2[]) => path.slice(1).map((q, i): Other => ({ from: [path[i][0], 0, path[i][1]], to: [q[0], 0, q[1]], room: ROOM, over: 1 }));

/** The line with all parts that can move a little to one side. The first and the last part keep their least length. */
const aside = (path: Vec2[], [from, to]: [Vec2, Vec2], dx: number, dy: number) => {
  const n = path.length - 1;
  return path.map(([x, y], i): Vec2 => {
    if (!i || i === n) return [x, y];
    let at = x + dx;
    if (i < 3) at = Math.max(at, Math.min(x, from[0]));
    if (i > n - 3) at = Math.min(at, Math.max(x, to[0]));
    return [at, i === 1 || i === n - 1 ? y : y + dy];
  });
};
/** How far a part of a line can move to the side: up to the next cards, and to the ends of the line. */
function limits(path: Vec2[], i: number, areas: Area[], [from, to]: [Vec2, Vec2]) {
  const [p, q] = [path[i], path[i + 1]],
    k = p[0] === q[0] ? 0 : 1,
    [low, high] = [Math.min(p[1 - k], q[1 - k]), Math.max(p[1 - k], q[1 - k])];
  let [min, max] = [-Infinity, Infinity];
  for (const c of areas) {
    if (c.max[1 - k] + CLEAR <= low || c.min[1 - k] - CLEAR >= high) continue;
    if (c.max[k] <= p[k]) min = Math.max(min, Math.min(p[k], c.max[k] + CLEAR));
    else if (c.min[k] >= p[k]) max = Math.min(max, Math.max(p[k], c.min[k] - CLEAR));
  }
  if (!k && i === 1) min = Math.max(min, Math.min(p[k], from[0]));
  if (!k && i === path.length - 3) max = Math.min(max, Math.max(p[k], to[0]));
  return [min, max];
}

/** The places of the parts of a line, one after the other: x and y by turns. Before and after them are its two ends. Each part goes from the place before it to the place after it. */
interface Way {
  at: number[];
  min: number[];
  max: number[];
}
/** The ends go on into the cards, because no line can go around them there. */
function wayOf(path: Vec2[], ends: [Vec2, Vec2], areas: Area[]): Way {
  const n = path.length,
    at = [path[0][0] - DEEP, ...path.slice(1).map((q, i) => q[i % 2 ? 0 : 1]), path[n - 1][0] + DEEP],
    all = at.map((v, i) => (i < 2 || i > n - 2 ? [v, v] : limits(path, i - 1, areas, ends)));
  return { at, min: all.map((l) => l[0]), max: all.map((l) => l[1]) };
}
/** A part that is only an end of a line, as long as its way is not known. */
const endOf = (x0: number, x1: number, y: number): Way => ({ at: [x0, y, x1], min: [x0, y, x1], max: [x0, y, x1] });

/**
 * On which side of each other the parts of two lines go, so that the lines cross as rarely as possible. Only parts that are almost in one place can change sides.
 * If it makes no difference, they stay on the side where they are. before says if a part of the first line has the lower place.
 */
function sidesOf(a: Way, b: Way) {
  const [n, m] = [a.at.length, b.at.length],
    before = new Uint8Array(n * m),
    free: { key: number; far: number }[] = [];
  for (let i = 0; i < n; i++)
    for (let j = i % 2; j < m; j += 2) {
      const d = a.at[i] - b.at[j],
        key = i * m + j;
      before[key] = d < 0 ? 1 : 0;
      if (Math.abs(d) > REACH || !i || !j || i === n - 1 || j === m - 1) continue;
      if (Math.max(a.at[i - 1], a.at[i + 1]) + ROOM <= Math.min(b.at[j - 1], b.at[j + 1]) || Math.max(b.at[j - 1], b.at[j + 1]) + ROOM <= Math.min(a.at[i - 1], a.at[i + 1]))
        continue;
      const [first, second] = [a.min[i] + ROOM / 2 <= b.max[j], b.min[j] + ROOM / 2 <= a.max[i]];
      if (first && second) free.push({ key, far: Math.abs(d) });
      else if (first || second) before[key] = first ? 1 : 0;
    }
  const count = () => {
    let v = 0;
    for (let i = 1; i < n - 1; i++)
      for (let j = 1 + (i % 2); j < m - 1; j += 2) if (before[i * m + j - 1] !== before[i * m + j + 1] && before[(i - 1) * m + j] !== before[(i + 1) * m + j]) v++;
    return v;
  };
  // The nearest ones first. More than these are never in one place.
  free.sort((p, q) => p.far - q.far).splice(6);
  const start = free.map(({ key }) => before[key]),
    set = (k: number) => free.forEach(({ key }, i) => (before[key] = k & (1 << i) ? 1 - start[i] : start[i]));
  let [best, crossings, least] = [0, count(), Infinity];
  if (crossings) {
    for (let k = 0; k < 1 << free.length; k++) {
      set(k);
      const now = count(),
        far = free.reduce((v, f, i) => v + (k & (1 << i) ? f.far + 1 : 0), 0);
      if (now < crossings || (now === crossings && far < least)) [best, crossings, least] = [k, now, far];
    }
    set(best);
  }
  /** How many more times they cross if these two change sides. */
  const worth = (i: number, j: number) => {
    const key = i * m + j;
    before[key] = 1 - before[key];
    const v = count() - crossings;
    before[key] = 1 - before[key];
    return v;
  };
  return { crossings, before: (i: number, j: number) => before[i * m + j] === 1, worth };
}

/**
 * The way of each line. It depends only on where the cards are now, and not on how they came there.
 * Thus a small move of a card must not change which way is the best one: no two ways have the same price, and the lines always come in the same order.
 */
export function wiresOf(runs: Run[], boxes: Box[]): Map<string, Vec2[]> {
  // With whole numbers, no rounding decides between two ways, and no two places are almost the same.
  const whole = ([x, y]: Vec2): Vec2 => [Math.round(x), Math.round(y)],
    areas = boxes.map(({ x, y, w, h }): Area => ({ min: whole([x, y]), max: whole([x + w, y + h]) })),
    /** What no other line should cross. */
    solid = new Map<Run, Way[]>(),
    paths = new Map<Run, Vec2[]>(),
    lines = runs.map((r): Run => ({ ...r, from: whole(r.from), to: whole(r.to) })),
    // Where lines share an output, each one has its text at its input, and the other way round. The line is straight there, as long as the text needs.
    endsOf = (r: Run): [Vec2, Vec2] => {
      const long = r.wide ? SQUARE + r.wide + 2 * AIR + CORNER : STUB,
        [splits, joins] = [runs.some((o) => o.id !== r.id && o.out === r.out), runs.some((o) => o.id !== r.id && o.into === r.into)],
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
    allEnds = new Map(lines.map((r) => [r, endsOf(r)])),
    ends = (r: Run) => allEnds.get(r)!,
    far = (r: Run) => Math.abs(r.to[0] - r.from[0]) + Math.abs(r.to[1] - r.from[1]) + (r.to[0] < r.from[0] ? 1e5 : 0),
    strange = (r: Run) => lines.filter((o) => o !== r && o.out !== r.out && o.into !== r.into),
    route = (r: Run, others: Other[]) => {
      const [from, to] = ends(r),
        gap = r.to[0] - r.from[0];
      // Between two cards that almost touch, there is only one place.
      if (gap > 0 && gap <= 2 * STUB) {
        const x = Math.round((r.from[0] + r.to[0]) / 2);
        return [r.from, [x, r.from[1]], [x, r.to[1]], r.to] as Vec2[];
      }
      const center = whole([(r.from[0] + r.to[0]) / 2, (r.from[1] + r.to[1]) / 2]);
      return [
        r.from,
        ...findWay({
          ...{ from, to, before: [1, 0], after: [1, 0] },
          areas,
          price: () => 40,
          clear: CLEAR,
          beside: [STUB, STUB + ROOM, STUB + 2 * ROOM, STUB + 3 * ROOM],
          corner: TURN,
          apart: 40,
          others,
          center,
        }).map(([x, , y]): Vec2 => [x, y]),
        r.to,
      ];
    };
  for (const r of lines) {
    const [a, b] = ends(r);
    solid.set(r, [endOf(r.from[0] - DEEP, a[0] - 0.5, a[1]), endOf(b[0] + 0.5, r.to[0] + DEEP, b[1])]);
  }
  // The short ones first, because the long ones have more ways to go. What goes back comes last.
  for (const r of [...lines].sort((a, b) => far(a) - far(b))) {
    const others = strange(r),
      crossings = (p: Vec2[]) => {
        const way = wayOf(p, ends(r), areas);
        return others.reduce((n, o) => n + solid.get(o)!.reduce((m, q) => m + sidesOf(way, q).crossings, 0), 0);
      },
      price = (p: Vec2[]) => p.slice(1).reduce((n, q, i) => n + Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1]) + TURN, CROSS * crossings(p));
    const seen = new Set<string>();
    let path: Vec2[] = [],
      least = Infinity;
    // First without a look at the others, then around them. They can still move a little, thus the way around them is not the same on each side.
    const around = (x: number, y: number) =>
      others.flatMap((o) => (paths.has(o) ? lay(aside(paths.get(o)!, ends(o), x, y).map(whole)) : [lay([o.from, ends(o)[0]]), lay([ends(o)[1], o.to])].flat()));
    for (const o of [[], around(-ROOM, -ROOM), around(-ROOM, ROOM), around(ROOM, -ROOM), around(ROOM, ROOM)]) {
      let p = cornersOnly(route(r, o));
      if (seen.has(p.join(" "))) continue;
      seen.add(p.join(" "));
      let v = price(p);
      // Each part goes as near to the middle as it can without a longer way or one more crossing. Thus the same way always has its parts in the same places.
      for (let i = 1; i < p.length - 2; i++) {
        const k = p[i][0] === p[i + 1][0] ? 0 : 1,
          [min, max] = limits(p, i, areas, ends(r)),
          middle = Math.max(min, Math.min(max, Math.round((r.from[k] + r.to[k]) / 2))),
          moved = p.map((q, j): Vec2 => (j === i || j === i + 1 ? (k ? [q[0], middle] : [middle, q[1]]) : q)),
          now = price(moved);
        if (now <= v + 0.01) [p, v] = [moved, now];
      }
      if (v < least - 0.01) [path, least] = [cornersOnly(p), v];
      // Without a crossing, no other way is much better.
      if (!crossings(p)) break;
    }
    paths.set(r, path);
    solid.set(r, [wayOf(path, ends(r), areas)]);
  }
  return spread(
    lines.map((r) => ({ run: r, path: paths.get(r)!, ends: ends(r) })),
    areas,
  );
}

/** A part of a line that can move to the side. k is the axis on which it moves. */
interface Part {
  line: number;
  run: Run;
  /** Its number in the line. */
  i: number;
  /** Its place without the other lines, its place now, and the limits for it. */
  ideal: number;
  at: number;
  min: number;
  max: number;
  /** Where it begins and ends on the other axis. */
  low: number;
  high: number;
  fixed: boolean;
}
/**
 * Moves the parts of lines that are in one place away from each other, each one as little as possible. Where they are then changes only a little when a card moves a little.
 * Which one goes to which side depends on where they cross less.
 */
function spread(lines: { run: Run; path: Vec2[]; ends: [Vec2, Vec2] }[], areas: Area[]): Map<string, Vec2[]> {
  const ways = lines.map(({ path, ends }) => wayOf(path, ends, areas)),
    known = new Map<number, ReturnType<typeof sidesOf>>(),
    sides = (a: number, b: number) => {
      const key = a * lines.length + b;
      if (!known.has(key)) known.set(key, sidesOf(ways[a], ways[b]));
      return known.get(key)!;
    };
  for (const k of [0, 1] as const) {
    const parts = lines.flatMap(({ run, path, ends }, line) =>
      path.slice(1).flatMap((q, i): Part[] => {
        const p = path[i];
        if (i % 2 === k) return [];
        const last = path.length - 2,
          [a, b] = [p[1 - k], q[1 - k]],
          [min, max] = limits(path, i, areas, ends);
        return [{ line, run, i, ideal: p[k], at: p[k], min, max, low: Math.min(a, b), high: Math.max(a, b), fixed: !i || i === last }];
      }),
    );
    const pairs: { a: Part; b: Part; room: number; weight: number }[] = [];
    parts.forEach((a, n) => {
      for (const b of parts.slice(n + 1)) {
        // The parts of one line keep their order, thus it never turns back.
        if (a.line === b.line && b.i - a.i === 2) {
          const [p, q] = a.ideal <= b.ideal ? [a, b] : [b, a];
          pairs.push({ a: p, b: q, room: Math.min(ROOM, q.ideal - p.ideal), weight: 9 });
        }
        if (a.run.out === b.run.out || a.run.into === b.run.into || (a.fixed && b.fixed)) continue;
        if (a.low >= b.high + ROOM || b.low >= a.high + ROOM) continue;
        const s = sides(a.line, b.line);
        pairs.push({ ...(s.before(a.i + 1, b.i + 1) ? { a, b } : { a: b, b: a }), room: ROOM, weight: s.worth(a.i + 1, b.i + 1) });
      }
    });
    // Where not all orders are possible together, those that save the most crossings win.
    const after = new Map<Part, Part[]>(),
      leads = (p: Part, q: Part, seen = new Set<Part>()): boolean => p === q || (!seen.has(p) && !!seen.add(p) && (after.get(p) ?? []).some((o) => leads(o, q, seen)));
    for (const pair of pairs.sort((p, q) => q.weight - p.weight)) {
      if (leads(pair.b, pair.a)) [pair.a, pair.b] = [pair.b, pair.a];
      after.set(pair.a, [...(after.get(pair.a) ?? []), pair.b]);
    }
    for (let n = 0; n < 40; n++) {
      let most = 0;
      for (const { a, b, room } of pairs) {
        if (a.fixed && b.fixed) continue;
        const need = room - (b.at - a.at);
        if (need <= 0.01) continue;
        most = Math.max(most, need);
        const half = a.fixed ? 0 : b.fixed ? 1 : 0.5;
        a.at -= need * half;
        b.at += need * (1 - half);
      }
      for (const p of parts) if (!p.fixed) p.at = Math.max(p.min, Math.min(p.max, p.at));
      if (!most) break;
    }
    for (const p of parts) for (const q of [p.i, p.i + 1]) lines[p.line].path[q] = k ? [lines[p.line].path[q][0], p.at] : [p.at, lines[p.line].path[q][1]];
  }
  return new Map(lines.map(({ run, path }) => [run.id, cornersOnly(path)]));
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
