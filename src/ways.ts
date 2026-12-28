// The belts and the pipes between the blueprints: on the ground, or on a skyway. A skyway is a deck on legs, for places that are far apart.
// The connections between the same two places share one, three on each deck.
import { beltParts, cornersOf } from "satisfactory-blueprint-viewer/model";
import { isFluid, type Port } from "satisfactory-blueprint-viewer/plan";
import { mineOf } from "./mines.ts";
import { pathTo, placesIn, shownAs } from "./outposts.ts";
import { findWay, meets, type Area, type Other, type Shared, type Vec2, type Vec3 } from "./router.ts";
import { portAt, space } from "./stack.ts";
import { goesFirst, toSink, type Joint, type Place, type Plan, type Result, type Sources } from "./plan.ts";

export interface Way {
  /** The parts of the belt that are level. */
  flat: Vec3[][];
  lifts: { x: number; z: number; from: number; to: number; along: "x" | "z" }[];
  /** The part that says best where the belt is. */
  main: Vec3[];
  /** All its points, from one opening to the other. */
  path: Vec3[];
  length: number;
  sky?: Skyway;
}
export interface Skyway {
  /** The two places that it joins: a blueprint or an outpost. */
  from: string;
  to: string;
  links: string[];
  /** The middle of the deck on the ground. */
  path: Vec2[];
  decks: number;
  /** The height of the lowest deck. */
  y: number;
  legs: { at: Vec2; along: "x" | "z" }[];
  length: number;
}

export const DECK = { y: 16, up: 4, wide: 8, lanes: [-2, 0, 2] };
const LEG = 64,
  /** The space between two places that gets a skyway by itself, and the shortest skyway. */
  FAR = 64,
  LEAST = 24,
  ROOM = 12,
  /** How far a belt goes straight out of a blueprint, and the lines where it can go along one. */
  OUT = 3,
  BESIDE = [OUT, OUT + 2.5, OUT + 5];
type End = ReturnType<typeof portAt>;

/** Where something with priority goes in before the rest: a Priority Merger, or a pipe that comes in below the others. */
export interface Join {
  at: Vec3;
  pipe: boolean;
  /** The connections that go in first, and the others. */
  first: string[];
  rest: string[];
}
/** Where a Smart Splitter sends only what is left over to a sink. */
export interface Overflow {
  at: Vec3;
  item: string;
  /** The connection to the sink. */
  link: string;
}
/** Where the belts or the pipes of one opening part or come together, with a splitter, a merger or a junction. */
export interface Split {
  at: Vec3;
  item: string;
  /** They come together in front of an input. */
  merges: boolean;
  links: string[];
}
/** The last point that two ways share, from their start. All parts go along x, y or z. */
function parting(a: Vec3[], b: Vec3[]): Vec3 {
  for (let i = 1; ; i++) {
    const [s, p, q] = [a[i - 1], a[i], b[i]];
    if (!p || !q) return s;
    if (p.every((v, k) => Math.abs(v - q[k]) < 0.05)) continue;
    // The same direction: the shorter part is the one that ends first.
    const [d, e] = [p, q].map((o) => o.map((v, k) => v - s[k])),
      along = d.reduce((sum, v, k) => sum + v * e[k], 0),
      [m, n] = [Math.hypot(...d), Math.hypot(...e)];
    return along > 0.99 * m * n ? (m < n ? p : q) : s;
  }
}
/** How much higher the other pipes come in, and a pipe goes over something. There it is still below a belt on the second level. The lowest one goes first in the game. */
export const ABOVE = 2.5;
/** How far to the side of a Priority Merger a belt comes in. */
const ASIDE = 4;
/** From the middle of a splitter to the middle of a lift: half of each one. */
const PART = 3;

const far = (p: Vec2[]) => p.slice(1).reduce((sum, q, i) => sum + Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1]), 0);
export const long3 = (l: Vec3[]) => l.slice(1).reduce((sum, q, i) => sum + q.reduce((a, v, k) => a + Math.abs(v - l[i][k]), 0), 0);
/** A way from all its points: the level parts, and the lifts between them. */
function wayOf(points: Vec3[], sky?: Skyway): Way {
  const path = cornersOf(points),
    { level, lifts } = beltParts(path),
    main = level.reduce((a, b) => ((sky ? b[0][1] > a[0][1] : long3(b) > long3(a)) ? b : a), level[0] ?? path);
  return { flat: level, lifts, main, path, length: long3(path), ...(sky && { sky }) };
}
/** If a lift at a point comes too near to another belt. */
const lifted = (o: Other, p: Vec2, y0: number, y1: number) =>
  y1 > Math.min(o.from[1], o.to[1]) - o.over &&
  y0 < Math.max(o.from[1], o.to[1]) + o.over &&
  [0, 1].every((k) => p[k] > Math.min(o.from[k * 2], o.to[k * 2]) - o.room && p[k] < Math.max(o.from[k * 2], o.to[k * 2]) + o.room);
/** A path beside another one, for the belts next to each other. All parts go along x or z. */
function beside(path: Vec2[], by: number): Vec2[] {
  const dir = path.slice(1).map((q, i): Vec2 => [Math.sign(q[0] - path[i][0]), Math.sign(q[1] - path[i][1])]);
  return path.map(([x, z], i) => {
    const a = dir[i - 1],
      b = dir[i];
    // The side of a direction is a quarter turn from it. A corner moves to both sides.
    let [dx, dz] = [0, 0];
    for (const d of a && b && a.join() !== b.join() ? [a, b] : [(a ?? b)!]) ((dx -= d[1] * by), (dz += d[0] * by));
    return [x + dx, z + dz];
  });
}

/** The belts and the pipes from one splitter, merger or opening to the next, each one once, with all connections that go through it. */
export function stretches(ways: Map<string, Way>, nodes: Vec3[]) {
  const all = new Map<string, { path: Vec3[]; links: string[] }>();
  for (const [id, { path }] of ways) {
    const add = (part: Vec3[]) => {
      if (part.length < 2) return;
      const key = part.map((p) => p.map((v) => Math.round(v * 10)).join()).join(" "),
        known = all.get(key);
      if (known) known.links.push(id);
      else all.set(key, { path: part, links: [id] });
    };
    let part = [path[0]];
    path.slice(1).forEach((q, i) => {
      const p = path[i],
        length = long3([p, q]),
        on = nodes.filter((n) => Math.abs(long3([p, n]) + long3([n, q]) - length) < 0.05 && long3([p, n]) > 0.05).sort((a, b) => long3([p, a]) - long3([p, b]));
      for (const n of on) {
        add([...part, n]);
        part = [n];
      }
      if (long3([part.at(-1)!, q]) > 0.05) part.push(q);
    });
    add(part);
  }
  return [...all.values()];
}

/** How many times a belt or a pipe goes through a blueprint, or through another belt where it had no other way. */
export function tangled(plan: Plan, sources: Sources, result: Result, ways: Map<string, Way>) {
  const boxes = plan.places.map((p) => space(p, sources.get(p.source)!, result.copies[p.id].copies)),
    all = plan.links.flatMap((link) => {
      const way = ways.get(link.id);
      return way ? [{ link, way, parts: way.path.slice(1).map((q, i): [Vec3, Vec3] => [way.path[i], q]) }] : [];
    }),
    wide = (l: Joint) => (isFluid(l.item) ? 0.65 : 1);
  let n = 0;
  all.forEach(({ link: a, way, parts }, i) => {
    // The first and the last part are at the openings.
    if (!way.sky)
      for (const [p, q] of parts.slice(1, -1)) if (boxes.some((b) => [0, 1, 2].every((k) => Math.min(p[k], q[k]) < b.max[k] - 0.1 && Math.max(p[k], q[k]) > b.min[k] + 0.1))) n++;
    for (const { link: b, parts: others } of all.slice(i + 1)) {
      if ((a.from === b.from && a.fromPort === b.fromPort) || (a.to === b.to && a.toPort === b.toPort)) continue;
      const near = { room: wide(a) + wide(b), over: 1.5 };
      for (const [p, q] of parts)
        for (const [s, t] of others) if ((p[1] === q[1] ? meets(p, q, { ...near, from: s, to: t }) : s[1] === t[1] ? meets(s, t, { ...near, from: p, to: q }) : 0) > 0.2) n++;
    }
  });
  return n;
}

/** Each mine sends its items out at the end of the row that gives the shorter belts. The usual end stays if there is almost no difference. */
export function chooseEnds(plan: Plan, sources: Sources, result: Result) {
  for (const p of plan.places) {
    delete p.back;
    const links = plan.links.filter((l) => l.from === p.id);
    if (!links.length || !mineOf(p.source)) continue;
    const length = () => [...waysOf({ ...plan, links }, sources, result).ways.values()].reduce((sum, w) => sum + w.length, 0),
      usual = length();
    p.back = true;
    if (length() > usual - 4) delete p.back;
  }
}

export function waysOf(plan: Plan, sources: Sources, result: Result): { ways: Map<string, Way>; skyways: Skyway[]; joins: Join[]; overflows: Overflow[]; splits: Split[] } {
  const ways = new Map<string, Way>(),
    skyways: Skyway[] = [],
    joins: Join[] = [],
    early = goesFirst(plan, sources),
    shares = (l: Joint, o: Joint) => l.to === o.to && l.toPort === o.toPort,
    /** The connection shares its opening with one that comes back, or it is that one. */
    special = (l: Joint) => {
      const all = plan.links.filter((o) => shares(l, o));
      return all.some((o) => early.has(o.id)) && all.some((o) => !early.has(o.id));
    },
    /** A pipe that comes in from above, because another one goes first. */
    raised = (l: Joint) => isFluid(l.item) && !early.has(l.id) && special(l),
    /** A belt that comes back goes in at the side of the merger. */
    sideways = (l: Joint) => !isFluid(l.item) && early.has(l.id) && special(l),
    place = new Map(plan.places.map((p) => [p.id, p])),
    copies = (p: Place) => result.copies[p.id].copies,
    boxes = plan.places.map((p) => space(p, sources.get(p.source)!, copies(p))),
    ends = (l: Joint) => {
      const [a, b] = [place.get(l.from)!, place.get(l.to)!],
        [s, t] = [sources.get(a.source)!, sources.get(b.source)!],
        [p, q] = [s.piece.ports.find((o) => o.id === l.fromPort), t.piece.ports.find((o) => o.id === l.toPort)];
      return p && q && { from: portAt(a, s, p as Port, copies(a)), to: portAt(b, t, q as Port, copies(b)) };
    },
    // The belts that have a way already, and the first metres of all others. They stay apart, except where they use the same opening.
    laid: { link: Joint; from: Vec3; to: Vec3 }[] = [],
    lay = (link: Joint, way: Vec3[]) => way.slice(1).forEach((q, i) => laid.push({ link, from: way[i], to: q })),
    /** The lifts of the skyways. Two connections of the same opening share their first metres, but each one has a lift of its own. */
    risers: { link: Joint; from: Vec3; to: Vec3 }[] = [],
    wide = (l: Joint) => (isFluid(l.item) ? 0.65 : 1),
    /** The two connections share an opening, thus also the way in front of it. */
    joined = (l: Joint, o: Joint) => o !== l && ((o.from === l.from && o.fromPort === l.fromPort) || (shares(l, o) && raised(l) === raised(o))),
    /** What a new belt has to stay away from. A pipe is not as wide as a belt. */
    others = (l: Joint): Other[] => [
      ...laid
        .filter(({ link: o }) => o !== l && !joined(l, o))
        .map(({ link: o, from, to }) => ({ from, to, room: wide(o) + wide(l), over: isFluid(o.item) || isFluid(l.item) ? 1.6 : 2 })),
      ...risers.filter(({ link: o }) => joined(l, o)).map(({ from, to }) => ({ from, to, room: PART, over: 1.6 })),
    ],
    /** The belts that it can share its way with, because they use the same opening. */
    trunk = (l: Joint, back = false): Shared[] =>
      laid
        .filter(({ link: o }) => joined(l, o))
        .map(({ link: o, from, to }) => ({ from, to, room: PART, over: 1.6, begins: (o.from === l.from && o.fromPort === l.fromPort) !== back })),
    /** back: the way goes from the end of the connection to its beginning. */
    walk = (l: Joint, from: Vec2, to: Vec2, [ya, yb]: [number, number], before?: Vec2, after?: Vec2, back = false) => {
      const same = Math.abs(ya - yb) <= 0.3;
      const way = findWay({
        from,
        to,
        before,
        after,
        // Over or under what is in the way, if it can't go beside it.
        levels: [ya, Math.max(ya, yb) + (isFluid(l.item) ? ABOVE : 3), ...(same ? [ya] : [yb])],
        areas: boxes.map((b) => ({ min: [b.min[0], b.min[2]], max: [b.max[0], b.max[2]], low: b.min[1] - 1, high: b.max[1] + 1 })),
        price: () => 20,
        clear: 2,
        beside: BESIDE,
        corner: 4,
        others: others(l),
        shared: trunk(l, back),
      });
      lay(l, way);
      return way;
    },
    /** The point in front of an opening, out of its own blueprint. */
    front = (id: string, { at, out }: End, most = Infinity): Vec2 => {
      const b = boxes[plan.places.findIndex((p) => p.id === id)],
        k = out[0] ? 0 : 1,
        rest = out[k] > 0 ? b.max[k * 2] - at[k * 2] : at[k * 2] - b.min[k * 2],
        by = Math.min(most, OUT + Math.max(0, rest));
      return [at[0] + out[0] * by, at[2] + out[1] * by];
    },
    /** The points in front of the two openings of a connection. */
    fronts = (l: Joint, { from: a, to: b }: { from: End; to: End }): [Vec2, Vec2] => {
      const k = a.out[0] ? 0 : 1,
        [s, t]: Vec2[] = [[a.at[0], a.at[2]], [b.at[0], b.at[2]]], // prettier-ignore
        gap = (t[k] - s[k]) * a.out[k],
        facing = a.out[0] === -b.out[0] && a.out[1] === -b.out[1] && gap > 0,
        // Two openings that look at each other share the space between them.
        most = facing ? gap / 2 : Infinity,
        [p, q] = [front(l.from, a, most), front(l.to, b, most)];
      if (facing) {
        // The same line, without the small errors of the numbers.
        if (Math.abs(p[k] - q[k]) < 0.05) q[k] = p[k];
        if (Math.abs(p[1 - k] - q[1 - k]) < 0.05) q[1 - k] = p[1 - k];
      }
      return [p, q];
    },
    /** The way to the point in front of an opening. What shares it with something with priority arrives from above or from the side. */
    arrive = (l: Joint, from: Vec2, front: Vec2, y: number, { at, out }: End, before?: Vec2): Vec3[] => {
      const into: Vec2 = [-out[0], -out[1]],
        end: Vec3 = [front[0], at[1], front[1]];
      if (raised(l)) return [...walk(l, from, front, [y, at[1] + ABOVE], before), end];
      if (!sideways(l)) return walk(l, from, front, [y, at[1]], before, into);
      const k = out[0] ? 1 : 0,
        side: Vec2 = [0, 0];
      side[k] = from[k] < front[k] ? -1 : 1;
      return [...walk(l, from, [front[0] + side[0] * ASIDE, front[1] + side[1] * ASIDE], [y, at[1]], before, [-side[0], -side[1]]), end];
    },
    ground = (l: Joint) => {
      const e = ends(l);
      if (!e) return;
      const { from: a, to: b } = e,
        [p, q] = fronts(l, e);
      const way = wayOf([a.at, ...arrive(l, p, q, a.at[1], b, a.out), b.at]);
      ways.set(l.id, way);
      for (const { x, z, from, to } of way.lifts) risers.push({ link: l, from: [x, from, z], to: [x, to, z] });
    };
  for (const l of plan.links) {
    const e = ends(l);
    if (!e) continue;
    const [p, q] = fronts(l, e);
    lay(l, [e.from.at, [p[0], e.from.at[1], p[1]]]);
    if (!raised(l)) lay(l, [e.to.at, [q[0], e.to.at[1], q[1]]]);
    if (!early.has(l.id) || !special(l) || joins.some((j) => j.first.includes(l.id))) continue;
    const all = plan.links.filter((o) => shares(l, o)),
      ids = (first: boolean) => all.filter((o) => early.has(o.id) === first).map((o) => o.id);
    joins.push({ at: [q[0], e.to.at[1], q[1]], pipe: isFluid(l.item), first: ids(true), rest: ids(false) });
  }
  // What the two ends belong to where their ways part: a blueprint, or the outpost that has it.
  const groups = new Map<string, Joint[]>();
  for (const l of plan.links) {
    const [a, b] = [place.get(l.from)!, place.get(l.to)!],
      up = pathTo(plan, a.in).filter((o) => pathTo(plan, b.in).includes(o)).at(-1)?.id, // prettier-ignore
      key = [shownAs(plan, a.id, up), shownAs(plan, b.id, up)].join("\n");
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  const area = (id: string) => {
      const l = place.has(id) ? [place.get(id)!] : placesIn(plan, id),
        b = l.map((p) => space(p, sources.get(p.source)!, copies(p)));
      return [0, 2].map((k) => [Math.min(...b.map((q) => q.min[k])), Math.max(...b.map((q) => q.max[k]))]);
    },
    // The deck starts in front of the side where the first belt comes out. It is on the grid.
    gate = (id: string, { at, out: [dx, dz] }: End): Vec2 => {
      const [x, z] = area(id),
        grid = (v: number) => Math.round((v - 4) / 8) * 8 + 4,
        point = (by: number): Vec2 => [dx ? (dx > 0 ? x[1] + ROOM : x[0] - ROOM) : grid(at[0]) + by, dz ? (dz > 0 ? z[1] + ROOM : z[0] - ROOM) : grid(at[2]) + by],
        isFree = (p: Vec2) => !boxes.some((b) => [0, 1].every((k) => p[k] > b.min[k * 2] - 4 && p[k] < b.max[k * 2] + 4));
      // The lifts need a place that is not in a blueprint, thus the deck moves along the side of the first one until there is one.
      return [0, 1, 2, 3, 4, 5, 6].flatMap((n) => [point(8 * n), point(-8 * n)]).find(isFree) ?? point(0);
    };
  const low: Joint[] = [],
    asks: { from: string; to: string; links: Joint[] }[] = [];
  for (const [key, all] of groups) {
    const [from, to] = key.split("\n"),
      apart = !!mineOf(place.get(from)?.source ?? "") || !place.has(from) || !place.has(to),
      links = all.filter((l) => l.way !== "belt" && (l.way === "skyway" || apart) && ends(l)),
      rest = all.filter((l) => !links.includes(l));
    if (links.length) asks.push({ from, to, links });
    low.push(...rest);
  }
  // The lifts of a skyway stand at its two ends, thus the others do not go there.
  const gates = asks.map(({ from, to, links }) => gatesOf(from, to, links[0]));
  asks.forEach(({ from, to, links }, i) => {
    const near = gates.filter((_, k) => k !== i).flat();
    if (!skyway(from, to, links, near)) low.push(...links);
  });
  // The lifts of a skyway have their place, and the belts on the ground go around them.
  low.forEach(ground);
  // The belts of an opening part where its Smart Splitter is.
  const overflows = plan.links.flatMap((l): Overflow[] => {
    const own = ways.get(l.id)?.path,
      others = plan.links.filter((o) => o.from === l.from && o.fromPort === l.fromPort && !toSink(plan, sources, o) && ways.has(o.id));
    if (!own || !others.length || !toSink(plan, sources, l)) return [];
    const far = (p: Vec3) => p.reduce((sum, v, k) => sum + Math.abs(v - own[0][k]), 0),
      points = others.map((o) => parting(own, ways.get(o.id)!.path)).sort((a, b) => far(b) - far(a));
    return [{ at: points[0], item: l.item, link: l.id }];
  });
  const splits: Split[] = [];
  for (const merges of [false, true])
    plan.links.forEach((l, i) => {
      for (const o of plan.links.slice(i + 1)) {
        if (!(merges ? shares(l, o) && raised(l) === raised(o) : o.from === l.from && o.fromPort === l.fromPort)) continue;
        const [a, b] = [l, o].map((q) => ways.get(q.id)?.path);
        if (!a || !b) continue;
        const at = merges ? parting([...a].reverse(), [...b].reverse()) : parting(a, b),
          same = (p: Vec3) => p.every((v, k) => Math.abs(v - at[k]) < 0.05);
        // The one for priority and the one for a sink are there already.
        if (joins.some((j) => same(j.at)) || overflows.some((q) => same(q.at))) continue;
        const known = splits.find((q) => q.merges === merges && same(q.at));
        if (known) known.links = [...new Set([...known.links, l.id, o.id])];
        else splits.push({ at, item: l.item, merges, links: [l.id, o.id] });
      }
    });
  return { ways, skyways, joins, overflows, splits };

  /** The two ends of the deck. A step that is smaller than the deck is not a corner. */
  function gatesOf(from: string, to: string, first: Joint): [Vec2, Vec2] {
    const e = ends(first)!,
      [p, q] = [gate(from, e.from), gate(to, e.to)];
    for (const k of [0, 1] as const) if (Math.abs(p[k] - q[k]) <= DECK.wide) q[k] = p[k];
    return [p, q];
  }
  function skyway(from: string, to: string, links: Joint[], stands: Vec2[]): Skyway | undefined {
    const [p, q] = gatesOf(from, to, links[0]);
    // The space between the two places.
    const [a, b] = [area(from), area(to)],
      space2 = [0, 1].reduce((sum, k) => sum + Math.max(0, a[k][0] - b[k][1], b[k][0] - a[k][1]), 0);
    if (far([p, q]) < LEAST || (space2 < FAR && !links.some((l) => l.way === "skyway"))) return;
    const base = Math.max(0, ...links.flatMap((l) => [ends(l)!.from.at[1], ends(l)!.to.at[1]])),
      low0 = Math.max(DECK.y, Math.ceil((base + 8) / 4) * 4),
      // Around the blueprints if that is not much longer. A high one can't be below the deck.
      area2 = (b: (typeof boxes)[number]): Area => ({ min: [b.min[0], b.min[2]], max: [b.max[0], b.max[2]] }),
      high = boxes.filter((o) => o.max[1] > low0 - 2).map(area2),
      path = findWay({
        from: p,
        to: q,
        areas: [...high, ...boxes.filter((o) => o.max[1] <= low0 - 2).map(area2)],
        price: (o) => (high.includes(o) ? 20 : 1),
        clear: DECK.wide / 2,
        beside: [ROOM],
        corner: 16,
        others: stands.filter((g) => [p, q].every((e) => far([g, e]) > DECK.wide)).map(([x, z]) => ({ from: [x, 0, z], to: [x, 0, z], room: DECK.wide / 2 + 2, over: 1 })),
        grid: (v, away) => (away > 0 ? Math.ceil((v - 4) / 8) : Math.floor((v - 4) / 8)) * 8 + 4,
      }).map(([x, , z]): Vec2 => [x, z]),
      long = far(path),
      legs: Skyway["legs"] = [];
    path.slice(1).forEach((e, i) => {
      const s = path[i],
        along = e[0] === s[0] ? "z" : "x",
        k = along === "x" ? 0 : 1,
        n = Math.max(1, Math.ceil(Math.abs(e[k] - s[k]) / LEG));
      for (let j = i ? 1 : 0; j <= n; j++) {
        // The lifts are at the two ends of the deck, thus the legs stand a little before them.
        const size = Math.abs(e[k] - s[k]),
          by = Math.min(Math.max((size * j) / n, i ? 0 : 4), size - (i === path.length - 2 ? 4 : 0)) / size,
          at: Vec2 = [s[0] + (e[0] - s[0]) * by, s[1] + (e[1] - s[1]) * by];
        // A leg can't stand in a blueprint.
        if (!boxes.some((b) => at[0] + 4 > b.min[0] && at[0] - 4 < b.max[0] && at[1] + 4 > b.min[2] && at[1] - 4 < b.max[2])) legs.push({ at, along });
      }
    });
    // Two skyways that cross or share their way are one above the other.
    const decks = Math.ceil(links.length / 3),
      parts = (l: Vec2[]) => l.slice(1).map((e, i) => [0, 1].map((k) => [Math.min(e[k], l[i][k]) - 4, Math.max(e[k], l[i][k]) + 4])),
      mine = parts(path);
    const cross = (list: number[][][]) => list.some((a) => mine.some((b) => [0, 1].every((k) => a[k][0] < b[k][1] && b[k][0] < a[k][1]))),
      // The lifts of another skyway go from the ground to its deck, thus a deck can't be lower there.
      lifts = (o: Skyway) => o.links.flatMap((id) => ways.get(id)!.lifts.map(({ x, z }) => [[x - 1, x + 1], [z - 1, z + 1]])), // prettier-ignore
      above = (o: Skyway) => o.y + o.decks * DECK.up;
    let y = low0;
    for (let hit; (hit = skyways.find((o) => y < above(o) && ((o.y < y + decks * DECK.up && cross(parts(o.path))) || cross(lifts(o)))));) y = above(hit);
    const sky: Skyway = { from, to, links: links.map((l) => l.id), path, decks, y, legs, length: long };
    skyways.push(sky);
    const free = Array.from({ length: decks }, () => [...DECK.lanes]);
    links.forEach((l, i) => {
      const e = ends(l)!,
        deck = Math.floor(i / 3),
        top = y + deck * DECK.up + 1,
        // What shares an opening with it is in the way of a lift too, because the lift can't stand on that belt.
        near = [...others(l), ...trunk(l)],
        toward = (a: Vec2, b: Vec2, by: number): Vec2 => [a[0] + Math.sign(b[0] - a[0]) * by, a[1] + Math.sign(b[1] - a[1]) * by];
      /** Where the lift stands at an end of the deck: as near to it as the decks and the lifts of the others permit. */
      const stand = (a: Vec2, b: Vec2, bottom: number) => {
        // A little beyond the end comes first, because the belts of a lower deck are on the other side.
        const all = [0, -3, -6, 3, 6, 9, 12, 15, 18, -9].filter((by) => by < far([a, b]) / 2 && !near.some((o) => lifted(o, toward(a, b, by), bottom, top)));
        // Not in a blueprint, and not between the lines in front of a stack.
        return all.find((by) => ((p) => !boxes.some((o) => [0, 1].every((k) => p[k] > o.min[k * 2] - 1 && p[k] < o.max[k * 2] + 1)))(toward(a, b, by))) ?? all[0];
      };
      // The lane with the lifts nearest to the ends of the deck. Two lifts side by side are easy to build.
      const choices = free[deck].map((side) => {
          const lane = beside(path, side),
            [first, last] = [stand(lane[0], lane[1], e.from.at[1]), stand(lane.at(-1)!, lane.at(-2)!, e.to.at[1])];
          return { side, lane, first: first ?? 0, last: last ?? 0, price: [first, last].reduce<number>((sum, by) => sum + (by === undefined ? 1000 : Math.abs(by)), 0) };
        }),
        { side, lane, first, last } = choices.reduce((a, b) => (b.price < a.price ? b : a)),
        n = lane.length;
      free[deck] = free[deck].filter((v) => v !== side);
      [lane[0], lane[n - 1]] = [toward(lane[0], lane[1], first), toward(lane[n - 1], lane[n - 2], last)];
      const [s, t] = [lane[0], lane[n - 1]],
        low = (id: string, a: End, b: Vec2): Vec3[] => [a.at, ...walk(l, front(id, a), b, [a.at[1], a.at[1]], a.out, undefined, a === e.to)],
        up = low(l.from, e.from, s),
        // The way down goes from the opening to the deck, thus the last part turns around.
        down = raised(l)
          ? [
              e.to.at,
              [front(l.to, e.to)[0], e.to.at[1], front(l.to, e.to)[1]] as Vec3,
              ...walk(l, front(l.to, e.to), t, [e.to.at[1] + ABOVE, e.to.at[1]], undefined, undefined, true),
            ].reverse()
          : low(l.to, e.to, t).reverse(),
        deckWay = lane.map(([x, z]): Vec3 => [x, top, z]);
      lay(l, deckWay);
      for (const [from, to] of [
        [up.at(-1)!, deckWay[0]],
        [down[0], deckWay.at(-1)!],
      ]) {
        lay(l, [from, to]);
        risers.push({ link: l, from, to });
      }
      ways.set(l.id, wayOf([...up, ...deckWay, ...down], sky));
    });
    return sky;
  }
}
