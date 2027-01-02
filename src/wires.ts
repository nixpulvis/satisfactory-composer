// Finds the lines of the connections in the graph: around the cards, and apart from each other.
export type Vec2 = [x: number, y: number];

export interface Run {
  id: string;
  /** The output and the input that it joins. Two lines at the same one can share their way. */
  out: string;
  into: string;
  from: Vec2;
  to: Vec2;
  /** It brings nothing now, and is dashed. No other line hides it. */
  idle?: boolean;
  /** The width of its text, if it shows one. */
  wide?: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The first and the last part, straight out of a card. The distance to a card, the least one in a narrow place, and the distance between two lines. */
const STUB = 24,
  CLEAR = 24,
  LEAST = 10,
  /** Nearer than this is too near to a card. It is a little less than the full distance, thus a line that has that distance does not jump when the hand shakes. */
  FREE = CLEAR - 2,
  ROOM = 14,
  /** The price of a corner, and of a card that a line goes through. */
  TURN = 24,
  THROUGH = 1e5,
  /** The price of each unit that is nearer to a card than it should be, and on another line or on a card that covers one of its ends. */
  NEAR = 1,
  COVERED = 4,
  /** The price of each unit around the box that two lines of one output or input draw, if they part and then cross. */
  BOX = 0.1;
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

/** If a part of a line comes too near to a card. */
const hits = ([ax, ay]: Vec2, [bx, by]: Vec2, { x, y, w, h }: Box, clear = LEAST) =>
  Math.min(ax, bx) < x + w + clear && Math.max(ax, bx) > x - clear && Math.min(ay, by) < y + h + clear && Math.max(ay, by) > y - clear;

/** Two lines at the same output or input share their way there. */
const related = (a: Run, b: Run) => (a.out === b.out || a.into === b.into) && !!a.idle === !!b.idle;
/** How much of a part of a line is on a card. */
const onCard = ([ax, ay]: Vec2, [bx, by]: Vec2, { x, y, w, h }: Box, clear = 0): number =>
  clear
    ? onCard([ax, ay], [bx, by], { x: x - clear, y: y - clear, w: w + 2 * clear, h: h + 2 * clear })
    : Math.max(0, Math.min(Math.max(ax, bx), x + w) - Math.max(Math.min(ax, bx), x)) * (ay > y && ay < y + h ? 1 : 0) +
      Math.max(0, Math.min(Math.max(ay, by), y + h) - Math.max(Math.min(ay, by), y)) * (ax > x && ax < x + w ? 1 : 0);

/** How far from the output or the input that two lines share they cross again. */
const boxOf = (one: Vec2[], other: Vec2[], [x, y]: Vec2) => {
  const [p, q] = [cornersOnly(one), cornersOnly(other)];
  let far = 0;
  const inside = (v: number, a: number, b: number) => v > Math.min(a, b) && v < Math.max(a, b);
  for (let i = 1; i < p.length; i++)
    for (let j = 1; j < q.length; j++)
      for (const [a, b, c, d] of [
        [p[i - 1], p[i], q[j - 1], q[j]],
        [q[j - 1], q[j], p[i - 1], p[i]],
      ])
        // prettier-ignore
        if (a[1] === b[1] && c[0] === d[0] && inside(c[0], a[0], b[0]) && inside(a[1], c[1], d[1])) far = Math.max(far, Math.abs(c[0] - x) + Math.abs(a[1] - y));
  return far;
};

/**
 * The way of each line. It depends only on where the cards are now.
 * A line goes up or down right after its output and right before its input. Its only choice is the height of the part between the two.
 */
export function wiresOf(runs: Run[], boxes: Box[]): Map<string, Vec2[]> {
  const lines: { run: Run; path: Vec2[] }[] = [];
  // Of the lines of one output, the shortest first. The others then go with it, without a box between them.
  const long = (r: Run) => Math.abs(r.to[0] - r.from[0]);
  for (const r of runs.flatMap((r, i) => (runs.findIndex((o) => o.out === r.out) === i ? runs.filter((o) => o.out === r.out).sort((a, b) => long(a) - long(b)) : []))) {
    const [[x0, y0], [x1, y1]] = [r.from, r.to],
      [splits, joins] = [runs.some((o) => o !== r && o.out === r.out), runs.some((o) => o !== r && o.into === r.into)],
      // Where lines share an output, each one has its text at its input, and the other way round.
      home = (splits && !joins) || x1 < x0 ? y1 : y0;
    // No line can go around a card that covers its output or its input. It leaves that one by the shortest way.
    const covers = boxes.filter((c) => hits([x0 + STUB, y0], [x0 + STUB, y0], c) || hits([x1 - STUB, y1], [x1 - STUB, y1], c)),
      others = boxes.filter((c) => !covers.includes(c));
    /** The places in one direction where the line can go up or down from an output or an input to this height: with the full distance to the cards, or the least one. */
    const beside = (x0: number, from: number, to: number, side: 1 | -1) => [
      ...new Set(
        [CLEAR, LEAST].flatMap((clear) =>
          (covers.length ? [others, boxes] : [boxes]).map((cards) => {
            let x = x0;
            for (let c; (c = cards.find((c) => hits([x, from], [x, to], c, Math.min(clear, FREE))));) x = side > 0 ? c.x + c.w + clear : c.x - clear;
            return x;
          }),
        ),
      ),
    ];
    /** How long a level part would lie on one of another line. Nothing can move two lines apart that are at the height of their outputs and inputs. */
    const hides = (y: number, a: number, b: number) =>
      lines.reduce((n, { run: o, path: [, , p, q] }) => {
        const fixed = [r, o].some(({ from, to }, i) => [from[1], to[1]].includes(i ? p[1] : y));
        if (!fixed || Math.abs(p[1] - y) >= ROOM / 2) return n;
        return n + Math.max(0, Math.min(Math.max(a, b), Math.max(p[0], q[0])) - Math.max(Math.min(a, b), Math.min(p[0], q[0])));
      }, 0);
    const same = lines.filter(({ run: o }) => o.out === r.out || o.into === r.into);
    let path: Vec2[] = [],
      least = Infinity;
    for (const y of [y0, y1, ...boxes.flatMap((c) => [CLEAR, LEAST].flatMap((d) => [c.y - d, c.y + c.h + d]))]) {
      // No way at this height can be shorter than this, so most heights need no more work.
      const shortest = Math.abs(x1 - x0) + Math.abs(y - y0) + Math.abs(y1 - y) + (x1 < x0 ? 1 : 0.01) * Math.abs(y - home) + (y !== y0 ? TURN : 0) + (y !== y1 ? TURN : 0);
      if (shortest >= least + 1e-6) continue;
      for (let a of beside(x0 + STUB, y0, y, 1))
        for (let b of beside(x1 - STUB, y, y1, -1)) {
          // Between two cards that almost touch, there is only one place.
          if (x1 > x0 && x1 - x0 < 2 * STUB) a = b = (x0 + x1) / 2;
          const p: Vec2[] = [r.from, [a, y0], [a, y], [b, y], [b, y1], r.to];
          let price =
            p.slice(1).reduce((n, q, i) => n + Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1]), 0) +
            (x1 < x0 ? 1 : 0.01) * Math.abs(y - home) +
            (y !== y0 ? TURN : 0) +
            (y !== y1 ? TURN : 0);
          // Most ways are already too long. The rest takes more time to work out.
          if (price >= least) continue;
          for (const i of [0, 1, 2, 3, 4]) for (const c of covers) price += COVERED * onCard(p[i], p[i + 1], c);
          for (const i of [1, 2, 3]) for (const c of others) price += hits(p[i], p[i + 1], c) ? THROUGH : NEAR * onCard(p[i], p[i + 1], c, FREE);
          if (price >= least) continue;
          price += COVERED * hides(y, a, b);
          for (const { run: o, path: q } of same) price += BOX * boxOf(p, q, o.out === r.out ? r.from : r.to);
          if (price < least) [path, least] = [p, price];
        }
    }
    lines.push({ run: r, path });
  }
  lines.sort((a, b) => runs.indexOf(a.run) - runs.indexOf(b.run));
  spread(lines, boxes);
  return new Map(lines.map(({ run, path }) => [run.id, cornersOnly(path)]));
}

/** The place of a part of a line, on the axis on which it can move, and how far it can go. Lines that leave an output together, or come to an input together, share one. */
interface Place {
  at: number;
  /** With the full distance to the cards, and with the least one. */
  limits: [min: number, max: number][];
}
interface Part {
  run: Run;
  path: Vec2[];
  /** Its number in the line. */
  i: number;
  place: Place;
  /** Where it begins and ends on the other axis, and if the line goes on to the larger side there. */
  low: number;
  high: number;
  lowUp: boolean;
  highUp: boolean;
}
/** Moves the lines that are in one place away from each other. For each two, the order in which they cross less wins. */
function spread(lines: { run: Run; path: Vec2[] }[], boxes: Box[]) {
  for (const k of [0, 1] as const) {
    const shared = new Map<string, Place>(),
      parts = lines.flatMap(({ run, path }) =>
        (k ? [2] : [1, 3]).flatMap((i): Part[] => {
          const [p, q] = [path[i], path[i + 1]],
            j = 1 - k,
            up = p[j] < q[j],
            at = p[k];
          if (p[j] === q[j]) return [];
          const [low, high] = up ? [p[j], q[j]] : [q[j], p[j]],
            [before, after] = [path[i - 1][k] > at, path[i + 2][k] > at],
            limits = [CLEAR, LEAST].map((clear): [number, number] => {
              // The height of an output or an input stays.
              if (k && (at === run.from[1] || at === run.to[1])) return [at, at];
              let [min, max] = [!k && i === 1 ? at - STUB + clear : -Infinity, !k && i === 3 ? at + STUB - clear : Infinity];
              for (const { x, y, w, h } of boxes) {
                const [from, to] = k ? [y, y + h] : [x, x + w],
                  [l, r] = k ? [x, x + w] : [y, y + h];
                if (r + clear <= low || l - clear >= high) continue;
                if (to <= at) min = Math.max(min, Math.min(at, to + clear));
                else if (from >= at) max = Math.min(max, Math.max(at, from - clear));
              }
              // In a narrow gap, two lines beside each other are better than the least distance to the cards.
              return clear === LEAST && max - min < ROOM ? [min - LEAST / 2, max + LEAST / 2] : [min, max];
            }),
            key = k ? "" : [i, i === 1 ? run.out : run.into, !!run.idle, at].join(),
            place = shared.get(key) ?? { at, limits };
          if (key) shared.set(key, place);
          place.limits = place.limits.map(([min, max], n) => [Math.max(min, limits[n][0]), Math.min(max, limits[n][1])]);
          return [{ run, path, i, place, low, high, lowUp: up ? before : after, highUp: up ? after : before }];
        }),
      );
    const pairs = parts.flatMap((a, n) =>
      parts.slice(n + 1).flatMap((b) => {
        if (a.path === b.path || a.place === b.place || related(a.run, b.run) || a.low >= b.high + ROOM / 2 || b.low >= a.high + ROOM / 2) return [];
        const on = (v: number, o: Part) => (v > o.low && v < o.high ? 1 : 0),
          /** If the end of the first one would lie beside an end of the other one, too near to tell which is which. */
          beside = (v: number, up: boolean, q: Part) => (up && !q.lowUp && Math.abs(v - q.low) < ROOM ? 1 : 0) + (up && !q.highUp && Math.abs(v - q.high) < ROOM ? 1 : 0),
          /** How often they cross or lie beside each other if the first one has the lower place. */
          crossings = (p: Part, q: Part) =>
            beside(p.low, p.lowUp, q) +
            beside(p.high, p.highUp, q) +
            (p.lowUp ? on(p.low, q) : 0) +
            (p.highUp ? on(p.high, q) : 0) +
            (q.lowUp ? 0 : on(q.low, p)) +
            (q.highUp ? 0 : on(q.high, p)),
          far = a.place.at - b.place.at,
          more = Math.abs(far) < 2 * ROOM ? crossings(a, b) - crossings(b, a) : 0;
        return [{ pair: (more || far) <= 0 ? [a.place, b.place] : [b.place, a.place], more: Math.abs(more) }];
      }),
    );
    // No line can be before and after another one. Where the orders go in a circle, those that save the most crossings win.
    const after = new Map(parts.map((p) => [p.place, [] as Place[]])),
      leads = (p: Place, q: Place, seen = new Set([p])): boolean => p === q || after.get(p)!.some((o) => !seen.has(o) && !!seen.add(o) && leads(o, q, seen));
    for (const { pair } of pairs.sort((p, q) => q.more - p.more)) {
      if (leads(pair[1], pair[0])) pair.reverse();
      after.get(pair[0])!.push(pair[1]);
    }
    // They come nearer to the cards only if there is no other room.
    for (const n of [0, 1])
      for (let t = 0; t < 40; t++)
        for (const { pair } of pairs) {
          const [a, b] = pair,
            need = ROOM - (b.at - a.at);
          if (need <= 0.01) continue;
          a.at = Math.min(a.at, Math.max(a.limits[n][0], a.at - need / 2));
          b.at = Math.max(b.at, Math.min(b.limits[n][1], b.at + need / 2));
        }
    for (const { path, i, place } of parts) for (const j of [i, i + 1]) path[j] = k ? [path[j][0], place.at] : [place.at, path[j][1]];
  }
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
