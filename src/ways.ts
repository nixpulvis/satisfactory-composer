// The belts and the pipes between the blueprints: on the ground, or on a resource line. A resource line is a deck on legs, for places that are far apart.
// The connections between the same two places share one, three on each deck.
import { beltParts, cornersOf } from "satisfactory-blueprint-viewer/model";
import { clashes, isFluid, type Gate, type Port } from "satisfactory-blueprint-viewer/plan";
import { mineOf } from "./mines.ts";
import { pathTo, placesIn, shownAs } from "./outposts.ts";
import { findWay, meets, type Area, type Node, type Other, type Shared, type Vec2, type Vec3 } from "./router.ts";
import { hasRoom, oneRow, space, stackOf } from "./stack.ts";
import { sameEnd, sameStart, strandsOf, type Strand } from "./strands.ts";
import { goesFirst, toSink, type Joint, type Place, type Plan, type Result, type Source, type Sources } from "./plan.ts";

export interface Way {
  /** The parts of the belt that are level. */
  flat: Vec3[][];
  lifts: { x: number; z: number; from: number; to: number; along: "x" | "z" }[];
  /** The part that says best where the belt is. */
  main: Vec3[];
  /** All its points, from one opening to the other. */
  path: Vec3[];
  length: number;
  resourceLine?: ResourceLine;
}
export interface ResourceLine {
  /** The two places that it joins: a blueprint or an outpost. */
  from: string;
  to: string;
  links: string[];
  /** How many belts and pipes are on it. */
  lines: number;
  /** The middle of the deck on the ground. */
  path: Vec2[];
  decks: number;
  /** The height of the lowest deck. */
  y: number;
  legs: { at: Vec2; along: "x" | "z" }[];
  length: number;
}

/** How many belts get another way at most, if some are in the way of each other. */
export const TRIES = 16;
export const DECK = { y: 16, up: 4, wide: 8, lanes: [[0], [-2, 2], [-2, 0, 2]], tube: 5.3 };
const LEG = 64,
  /** The space between two places that gets a resource line by itself, and the shortest resource line. */
  FAR = 64,
  LEAST = 24,
  ROOM = 12,
  /** More of that space where belts part behind a resource line. */
  SPLIT = 8,
  /** How far behind the end of a resource line the next one to the same side ends. */
  BEHIND = 16,
  /** What it costs to use another lane than the one in the order of the openings, in metres. */
  AWRY = 10,
  /** The same for a lane where one or two belts normally do not go. It is only for a lift that has no room. */
  UNEVEN = 200,
  /** The least distance from the middle of a belt to a place. */
  CLEAR = 2,
  /** How far a belt goes straight out of a blueprint, and the lines where it can go along one. */
  OUT = 3,
  BESIDE = [OUT, OUT + 2.5, OUT + 5],
  /** The same where connections have more than one belt. */
  MORE = [...BESIDE, OUT + 9, OUT + 13];
type End = Pick<Gate, "at" | "out">;
type Ends = { from: End; to: End };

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
/** All lines between the places. The ids are those of the strands: one for each belt and each pipe. */
export interface Ways {
  strands: Strand[];
  ways: Map<string, Way>;
  resourceLines: ResourceLine[];
  joins: Join[];
  overflows: Overflow[];
  splits: Split[];
  /** How many times a belt, a splitter or a lift has no room. */
  tight: number;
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
function wayOf(points: Vec3[], resourceLine?: ResourceLine): Way {
  const path = cornersOf(points),
    { level, lifts } = beltParts(path),
    main = level.reduce((a, b) => ((resourceLine ? b[0][1] > a[0][1] : long3(b) > long3(a)) ? b : a), level[0] ?? path);
  return { flat: level, lifts, main, path, length: long3(path), ...(resourceLine && { resourceLine }) };
}
/** If a lift at a point comes too near to another belt. */
const lifted = (o: Other, p: Vec2, y0: number, y1: number) =>
  y1 > Math.min(o.from[1], o.to[1]) - o.over &&
  y0 < Math.max(o.from[1], o.to[1]) + o.over &&
  [0, 1].every((k) => p[k] > Math.min(o.from[k * 2], o.to[k * 2]) - o.room && p[k] < Math.max(o.from[k * 2], o.to[k * 2]) + o.room);
/** If a part of a way comes near to a point. */
const reaches = (p: Vec3, q: Vec3, at: Vec3) => at.every((v, k) => v > Math.min(p[k], q[k]) - PART && v < Math.max(p[k], q[k]) + PART);
/** All orders of a short list. */
const orders = <T>(list: T[]): T[][] => (list.length < 2 ? [list] : list.flatMap((v, i) => orders(list.filter((_, k) => k !== i)).map((o) => [v, ...o])));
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
export function tangled(plan: Plan, sources: Sources, result: Result, { ways, strands, tight }: Pick<Ways, "ways" | "strands" | "tight">) {
  const boxes = plan.places.map((p) => space(p, sources.get(p.source)!, result.copies[p.id].copies)),
    all = strands.flatMap((link) => {
      const way = ways.get(link.id);
      return way ? [{ link, way, parts: way.path.slice(1).map((q, i): [Vec3, Vec3] => [way.path[i], q]) }] : [];
    }),
    wide = (l: Joint) => (isFluid(l.item) ? 0.65 : 1);
  let n = tight;
  all.forEach(({ link: a, way, parts }, i) => {
    // The first and the last part are at the openings.
    if (!way.resourceLine)
      for (const [p, q] of parts.slice(1, -1)) if (boxes.some((b) => [0, 1, 2].every((k) => Math.min(p[k], q[k]) < b.max[k] - 0.1 && Math.max(p[k], q[k]) > b.min[k] + 0.1))) n++;
    for (const { link: b, parts: others } of all.slice(i + 1)) {
      if (sameStart(a, b) || sameEnd(a, b)) continue;
      const near = { room: wide(a) + wide(b), over: 1.5 };
      for (const [p, q] of parts)
        for (const [s, t] of others) if ((p[1] === q[1] ? meets(p, q, { ...near, from: s, to: t }) : s[1] === t[1] ? meets(s, t, { ...near, from: p, to: q }) : 0) > 0.2) n++;
    }
  });
  return n;
}

/**
 * Each mine sends its items out where that gives the shortest belts: at one of the ends of its row, or at the front of its last node. An input
 * takes them at the other end of its row if that is shorter.
 * It returns the ways of all belts and pipes.
 */
export function chooseEnds(plan: Plan, sources: Sources, result: Result): Ways {
  const length = (links: Joint[]) => [...waysOf({ ...plan, links }, sources, result).ways.values()].reduce((sum, w) => sum + w.length, 0);
  for (const p of plan.places) {
    p.back = p.front = p.turned = undefined;
    const links = plan.links.filter((l) => l.from === p.id);
    if (!links.length || !mineOf(p.source)) continue;
    // Only one row can send its items out at the front, because the next row would stand there.
    const choices = oneRow(p, result.copies[p.id].copies) ? [{}, { back: true }, { front: true }, { back: true, front: true }] : [{}, { back: true }],
      set = ({ back, front }: Pick<Place, "back" | "front">) => Object.assign(p, { back, front });
    let [best, least] = [choices[0], Infinity];
    for (const c of choices) {
      set(c);
      const l = length(links);
      if (l < least - 0.01) [best, least] = [c, l];
    }
    set(best);
  }
  // The inputs come after all mines, because these need no turned splitters.
  for (const p of plan.places)
    for (const port of sources.get(p.source)!.piece.ports) {
      const links = plan.links.filter((l) => l.to === p.id && l.toPort === port.id);
      if (!port.turns || !links.length) continue;
      const usual = p.turned,
        least = length(links);
      p.turned = [...(usual ?? []), port.id];
      if (!hasRoom(stackOf(p, sources.get(p.source)!, result.copies[p.id].copies)) || length(links) > least - 0.01) p.turned = usual;
    }
  // Alone, each of these inputs is better there. One that is in the way of others goes back to the usual end.
  const turned = plan.places.flatMap((p) => (p.turned ?? []).map((id) => [p, id] as const));
  let ways = waysOf(plan, sources, result),
    knots = turned.length && tangled(plan, sources, result, ways);
  for (const [p, id] of turned) {
    if (!knots) break;
    const old = p.turned,
      rest = old!.filter((o) => o !== id);
    p.turned = rest.length ? rest : undefined;
    const other = waysOf(plan, sources, result),
      left = tangled(plan, sources, result, other);
    if (left < knots) [ways, knots] = [other, left];
    else p.turned = old;
  }
  return ways;
}

/** tries is how many belts get another way at most, if some are in the way of each other. */
export function waysOf(plan: Plan, sources: Sources, result: Result, tries = TRIES): Ways {
  const ways = new Map<string, Way>(),
    resourceLines: ResourceLine[] = [],
    joins: Join[] = [],
    strands = strandsOf(plan, sources, result),
    /** Some connections have more than one belt. */
    split = strands.length > plan.links.length,
    first = goesFirst(plan, sources),
    early = new Set(strands.filter((l) => first.has(l.of)).map((l) => l.id)),
    /** The connection shares its opening with one that comes back, or it is that one. */
    special = (l: Strand) => {
      const all = strands.filter((o) => sameEnd(l, o));
      return all.some((o) => early.has(o.id)) && all.some((o) => !early.has(o.id));
    },
    /** A pipe that comes in from above, because another one goes first. */
    raised = (l: Strand) => isFluid(l.item) && !early.has(l.id) && special(l),
    /** A belt that comes back goes in at the side of the merger. */
    sideways = (l: Strand) => !isFluid(l.item) && early.has(l.id) && special(l),
    place = new Map(plan.places.map((p) => [p.id, p])),
    copies = (p: Place) => result.copies[p.id].copies,
    boxes = plan.places.map((p) => space(p, sources.get(p.source)!, copies(p))),
    openings = new Map<string, End[]>(),
    gatesAt = (p: Place, s: Source, port: Port) => {
      const key = [p.id, port.id].join("\n"),
        list = openings.get(key) ?? stackOf(p, s, copies(p)).gates(port);
      openings.set(key, list);
      return list;
    },
    ends = (l: Strand) => {
      const [a, b] = [place.get(l.from)!, place.get(l.to)!],
        [s, t] = [sources.get(a.source)!, sources.get(b.source)!],
        [p, q] = [s.piece.ports.find((o) => o.id === l.fromPort), t.piece.ports.find((o) => o.id === l.toPort)];
      return p && q && { from: gatesAt(a, s, p)[l.fromGate], to: gatesAt(b, t, q)[l.toGate] };
    },
    // The belts that have a way already, and the first metres of all others. They stay apart, except where they use the same opening.
    laid: { link: Strand; from: Vec3; to: Vec3; start?: boolean }[] = [],
    lay = (link: Strand, way: Vec3[], start?: boolean) => way.slice(1).forEach((q, i) => laid.push({ link, from: way[i], to: q, start })),
    /** The lifts of the resource lines. Two connections of the same opening share their first metres, but each one has a lift of its own. */
    risers: { link: Strand; from: Vec3; to: Vec3; start?: boolean }[] = [],
    /** What finds a new way for a belt, or for its part behind a resource line. The parts with start stay. */
    again = new Map<Strand, () => void>(),
    /** The splitters and mergers so far. */
    nodes: (Node & { links: Strand[] })[] = [],
    put = (l: Strand, way: Way) => {
      for (const o of strands) {
        const other = ways.get(o.id);
        if (!other || !joined(l, o)) continue;
        if (sameStart(l, o)) nodes.push({ links: [l, o], at: parting(way.path, other.path), merges: false });
        if (sameEnd(l, o) && raised(l) === raised(o)) nodes.push({ links: [l, o], at: parting([...way.path].reverse(), [...other.path].reverse()), merges: true });
      }
      ways.set(l.id, way);
    },
    wide = (l: Strand) => (isFluid(l.item) ? 0.65 : 1),
    /** The two connections share an opening, thus also the way in front of it. */
    joined = (l: Strand, o: Strand) => o !== l && (sameStart(l, o) || (sameEnd(l, o) && raised(l) === raised(o))),
    /** What a new belt has to stay away from. A pipe is not as wide as a belt. */
    others = (l: Strand): Other[] => [
      ...laid
        .filter(({ link: o }) => o !== l && !joined(l, o))
        .map(({ link: o, from, to }) => ({ from, to, room: wide(o) + wide(l), over: isFluid(o.item) || isFluid(l.item) ? 1.6 : 2 })),
      ...risers.filter(({ link: o }) => joined(l, o) || (o !== l && sameEnd(l, o))).map(({ from, to }) => ({ from, to, room: PART, over: 1.6 })),
    ],
    /** The belts that it can share its way with, because they use the same opening. */
    trunk = (l: Strand, back = false): Shared[] =>
      laid.filter(({ link: o }) => joined(l, o)).map(({ link: o, from, to }) => ({ from, to, room: PART, over: 1.6, begins: sameStart(l, o) !== back })),
    /** The end of a pipe whose junction is farther from the opening. Its own way does not go across that. */
    tail = (l: Strand): Other[] => {
      const { to } = ends(l)!,
        by = ahead(l, to) - 2 * wide(l) - 0.1;
      return by > OUT ? [{ from: to.at, to: [to.at[0] + to.out[0] * by, to.at[1], to.at[2] + to.out[1] * by], room: 2 * wide(l), over: 1.6 }] : [];
    },
    /** back: the way goes from the end of the connection to its beginning. */
    walk = (l: Strand, from: Vec2, to: Vec2, [ya, yb]: [number, number], before?: Vec2, after?: Vec2, back = false) => {
      const same = Math.abs(ya - yb) <= 0.3;
      const way = findWay({
        from,
        to,
        before,
        after,
        // Over or under what is in the way, if it can't go beside it.
        levels: [ya, ...(higher ? [1, 2] : [1]).map((n) => Math.max(ya, yb) + n * (isFluid(l.item) ? ABOVE : 3)), ...(same ? [ya] : [yb])],
        areas: boxes.map((b) => ({ min: [b.min[0], b.min[2]], max: [b.max[0], b.max[2]], low: b.min[1] - 1, high: b.max[1] + 1 })),
        price: () => 20,
        clear: CLEAR,
        beside: split ? MORE : BESIDE,
        corner: 4,
        others: [...others(l), ...tail(l)],
        nodes,
        shared: trunk(l, back),
      });
      lay(l, way);
      return way;
    },
    boxOf = (id: string) => boxes[plan.places.findIndex((p) => p.id === id)],
    /** How far a line is in front of the side of a place, along the direction of an opening. */
    aheadOf = (id: string, { out }: End, line: number) => {
      const b = boxOf(id);
      return out[0] + out[1] > 0 ? line - (out[0] ? b.max[0] : b.max[2]) : (out[0] ? b.min[0] : b.min[2]) - line;
    },
    /** Half of the space between a place and the nearest other one in front of its opening. A belt goes along the middle there. */
    halfway = (id: string, e: End) => {
      const [k, side] = e.out[0] ? [0, 2] : [2, 0],
        near = e.out[0] + e.out[1] > 0 ? "min" : "max",
        spaces = boxes
          .filter((b) => b !== boxOf(id) && e.at[side] > b.min[side] - CLEAR - 0.05 && e.at[side] < b.max[side] + CLEAR + 0.05 && e.at[1] > b.min[1] - 1 && e.at[1] < b.max[1] + 1)
          .map((b) => aheadOf(id, e, b[near][k]))
          .filter((v) => v > -0.05);
      return Math.max(0, Math.min(...spaces)) / 2;
    },
    /** If the two openings look at each other, with a space between them, or none at all. */
    facing = (l: Strand, { from: a, to: b }: Ends) => a.out[0] === -b.out[0] && a.out[1] === -b.out[1] && between(l, a) > -0.05,
    /** The space between two places, along the direction of the opening at the first one. */
    between = (l: Strand, a: End) => aheadOf(l.from, a, boxOf(l.to)[a.out[0] + a.out[1] > 0 ? "min" : "max"][a.out[0] ? 0 : 2]),
    /**
     * How far in front of an input its pipe junction stands. If the opening of a belt is right above the pipe, the pipe that comes in from above
     * would hit that belt. Then the junction is behind the place where the belt turns.
     */
    ahead = (l: Strand, e: End) => {
      const { at, out } = e,
        half = halfway(l.to, e),
        usual = Math.min(OUT, half),
        p = place.get(l.to)!,
        s = sources.get(p.source)!,
        k = out[0] ? 2 : 0;
      if (!isFluid(l.item) || !special(l)) return usual;
      const under = s.piece.ports.some(
        (port) =>
          !port.pipe &&
          strands.some((o) => (o.to === p.id && o.toPort === port.id) || (o.from === p.id && o.fromPort === port.id)) &&
          gatesAt(p, s, port).some((g) => g.out.join() === out.join() && Math.abs(g.at[k] - at[k]) < 1.65 && g.at[1] > at[1] && g.at[1] < at[1] + ABOVE + 1.6),
      );
      return under ? Math.max(usual, Math.min(OUT + PART, 2 * half - CLEAR)) : usual;
    },
    /**
     * How far a belt can go straight on in front of its two openings. Two that look at each other share the space between them. Where the lines
     * of two openings meet at a right angle, the belt turns there, and does not go past that place and back.
     */
    limits = (l: Strand): [number, number] => {
      const e = ends(l);
      if (!e) return [Infinity, Infinity];
      const { from: a, to: b } = e;
      if (facing(l, e)) {
        const room = Math.max(0, between(l, a)),
          stop = Math.max(room / 2, Math.min(ahead(l, b), room - CLEAR));
        return [room - stop, stop];
      }
      const corner = [aheadOf(l.from, a, b.at[a.out[0] ? 0 : 2]), aheadOf(l.to, b, a.at[b.out[0] ? 0 : 2])].map((v) => (Math.abs(v) < 0.05 ? 0 : v)),
        square = !(a.out[0] * b.out[0] + a.out[1] * b.out[1]);
      // A lift between two heights needs the room.
      return square && Math.abs(a.at[1] - b.at[1]) <= 0.3 && corner.every((v) => v >= 0) ? [corner[0], corner[1]] : [Infinity, Infinity];
    },
    /**
     * The point in front of an opening, out of its own blueprint. All connections that share the opening have the same one, or one would go past
     * the place where they part and come back to it.
     */
    front = (id: string, e: End, most = Infinity, first = Math.min(OUT, halfway(id, e))): Vec2 => {
      const { at, out } = e,
        // A row that is not full ends before the others. Its belt goes on to the edge.
        rest = -aheadOf(id, e, out[0] ? at[0] : at[2]),
        by = Math.max(0, rest) + Math.min(first, most);
      return [at[0] + out[0] * by, at[2] + out[1] * by];
    },
    /** The points in front of the two openings of a connection. */
    fronts = (l: Strand, e: Ends): [Vec2, Vec2] => {
      const k = e.from.out[0] ? 0 : 1,
        starts = strands.filter((o) => o === l || sameStart(l, o)).map((o) => limits(o)[0]),
        stops = strands.filter((o) => o === l || sameEnd(l, o)).map((o) => limits(o)[1]),
        [p, q] = [front(l.from, e.from, Math.min(...starts)), front(l.to, e.to, Math.min(...stops), ahead(l, e.to))];
      if (facing(l, e)) {
        // The same line, without the small errors of the numbers.
        if (Math.abs(p[k] - q[k]) < 0.05) q[k] = p[k];
        if (Math.abs(p[1 - k] - q[1 - k]) < 0.05) q[1 - k] = p[1 - k];
      }
      return [p, q];
    },
    /** Where the way of a pipe that comes in from above ends. If there are more of them, they come together before they go down. */
    summit = (l: Strand, front: Vec2, { out }: End): Vec2 =>
      strands.some((o) => o !== l && sameEnd(l, o) && raised(o)) ? [front[0] + out[0] * PART, front[1] + out[1] * PART] : front,
    /** From there down to the point in front of the opening. */
    drop = (front: Vec2, top: Vec2, y: number): Vec3[] => [...(top === front ? [] : [[front[0], y + ABOVE, front[1]] as Vec3]), [front[0], y, front[1]]],
    /** The way to the point in front of an opening. What shares it with something with priority arrives from above or from the side. */
    arrive = (l: Strand, from: Vec2, front: Vec2, y: number, { at, out }: End, before?: Vec2): Vec3[] => {
      const into: Vec2 = [-out[0], -out[1]],
        end: Vec3 = [front[0], at[1], front[1]];
      if (raised(l)) {
        const top = summit(l, front, { at, out });
        return [...walk(l, from, top, [y, at[1] + ABOVE], before), ...drop(front, top, at[1])];
      }
      if (!sideways(l)) return walk(l, from, front, [y, at[1]], before, into);
      const k = out[0] ? 1 : 0,
        side: Vec2 = [0, 0];
      side[k] = from[k] < front[k] ? -1 : 1;
      return [...walk(l, from, [front[0] + side[0] * ASIDE, front[1] + side[1] * ASIDE], [y, at[1]], before, [-side[0], -side[1]]), end];
    },
    ground = (l: Strand) => {
      const e = ends(l);
      if (!e) return;
      const { from: a, to: b } = e,
        [p, q] = fronts(l, e);
      const way = wayOf([a.at, ...arrive(l, p, q, a.at[1], b, a.out), b.at]);
      put(l, way);
      for (const { x, z, from, to } of way.lifts) risers.push({ link: l, from: [x, from, z], to: [x, to, z] });
    };
  for (const l of strands) {
    const e = ends(l);
    if (!e) continue;
    const [p, q] = fronts(l, e);
    lay(l, [e.from.at, [p[0], e.from.at[1], p[1]]], true);
    const top = summit(l, q, e.to);
    if (!raised(l)) lay(l, [e.to.at, [q[0], e.to.at[1], q[1]]], true);
    else if (top !== q) lay(l, [[top[0], e.to.at[1] + ABOVE, top[1]], ...drop(q, top, e.to.at[1])], true);
    // The first place where the belts of an opening can part or come together.
    if (split) {
      if (strands.some((o) => o !== l && sameStart(l, o))) nodes.push({ links: [], at: [p[0], e.from.at[1], p[1]], merges: false });
      if (strands.some((o) => o !== l && sameEnd(l, o)) && !raised(l)) nodes.push({ links: [], at: [q[0], e.to.at[1], q[1]], merges: true });
    }
    if (!early.has(l.id) || !special(l) || joins.some((j) => j.first.includes(l.id))) continue;
    const all = strands.filter((o) => sameEnd(l, o)),
      ids = (first: boolean) => all.filter((o) => early.has(o.id) === first).map((o) => o.id);
    joins.push({ at: [q[0], e.to.at[1], q[1]], pipe: isFluid(l.item), first: ids(true), rest: ids(false) });
  }
  // What the two ends belong to where their ways part: a blueprint, or the outpost that has it.
  const groups = new Map<string, Strand[]>();
  for (const l of strands) {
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
    gate = (id: string, { at, out: [dx, dz] }: End, more: number): Vec2 => {
      const [x, z] = area(id),
        // More of it where belts part.
        room = (split ? ROOM + SPLIT : ROOM) + more,
        grid = (v: number) => Math.round((v - 4) / 8) * 8 + 4,
        point = (by: number): Vec2 => [dx ? (dx > 0 ? x[1] + room : x[0] - room) : grid(at[0]) + by, dz ? (dz > 0 ? z[1] + room : z[0] - room) : grid(at[2]) + by],
        isFree = (p: Vec2) => !boxes.some((b) => [0, 1].every((k) => p[k] > b.min[k * 2] - 4 && p[k] < b.max[k * 2] + 4));
      // The lifts need a place that is not in a blueprint, thus the deck moves along the side of the first one until there is one.
      return [0, 1, 2, 3, 4, 5, 6].flatMap((n) => [point(8 * n), point(-8 * n)]).find(isFree) ?? point(0);
    };
  /** A belt that gets another way can also go over two others that are one above the other. */
  let higher = false;
  const low: Strand[] = [],
    asks: { from: string; to: string; links: Strand[] }[] = [];
  for (const [key, all] of groups) {
    const [from, to] = key.split("\n"),
      apart = !!mineOf(place.get(from)?.source ?? "") || !place.has(from) || !place.has(to),
      links = all.filter((l) => l.way !== "belt" && (l.way === "resource" || apart) && ends(l)),
      rest = all.filter((l) => !links.includes(l));
    if (links.length) asks.push({ from, to, links });
    low.push(...rest);
  }
  // The lifts of a resource line stand at its two ends, thus the others do not go there.
  const gates = asks.map(({ from, to, links }, i) => {
    // The belts of a line part in front of its end, to all rows. The next line to the same side ends behind them.
    const side = (l: Strand) => ends(l)!.to.out.join(),
      before = asks.slice(0, i).filter((o) => o.to === to && side(o.links[0]) === side(links[0]) && o.links.length > 1);
    return gatesOf(from, to, links, before.length * BEHIND);
  });
  asks.forEach(({ from, to, links }, i) => {
    const near = gates.filter((_, k) => k !== i).flat();
    if (!resourceLine(from, to, links, near, gates[i])) low.push(...links);
  });
  // The lifts of a resource line have their place, and the belts on the ground go around them.
  for (const l of low) {
    ground(l);
    again.set(l, () => ground(l));
  }
  const tight = mend();
  return { ways, resourceLines, joins, ...meetings(), strands, tight };

  /** The splitters and mergers of all ways. */
  function meetings(): Pick<Ways, "overflows" | "splits"> {
    // The belts of an opening part where its Smart Splitter is.
    const overflows = strands.flatMap((l): Overflow[] => {
      const own = ways.get(l.id)?.path,
        others = strands.filter((o) => sameStart(l, o) && !toSink(plan, sources, o) && ways.has(o.id));
      if (!own || !others.length || !toSink(plan, sources, l)) return [];
      const far = (p: Vec3) => p.reduce((sum, v, k) => sum + Math.abs(v - own[0][k]), 0),
        points = others.map((o) => parting(own, ways.get(o.id)!.path)).sort((a, b) => far(b) - far(a));
      return [{ at: points[0], item: l.item, link: l.id }];
    });
    const splits: Split[] = [];
    for (const merges of [false, true])
      strands.forEach((l, i) => {
        for (const o of strands.slice(i + 1)) {
          if (!(merges ? sameEnd(l, o) && raised(l) === raised(o) : sameStart(l, o))) continue;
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
    return { overflows, splits };
  }
  /** Where a belt or a pipe goes through another one, and the two have no opening in common. */
  function crossings(): Vec3[] {
    const all = strands.flatMap((link) => {
        const path = ways.get(link.id)?.path;
        return path ? [{ link, parts: path.slice(1).map((q, i): [Vec3, Vec3] => [path[i], q]) }] : [];
      }),
      found: Vec3[] = [];
    all.forEach(({ link: a, parts }, i) => {
      for (const { link: b, parts: others } of all.slice(i + 1)) {
        if (sameStart(a, b) || sameEnd(a, b)) continue;
        const near = { room: wide(a) + wide(b), over: 1.5 };
        for (const [p, q] of parts)
          for (const [s, t] of others)
            if ((p[1] === q[1] ? meets(p, q, { ...near, from: s, to: t }) : s[1] === t[1] ? meets(s, t, { ...near, from: p, to: q }) : 0) > 0.2)
              // The point of the first one that is the nearest to the middle of the second one.
              found.push(p.map((v, k) => Math.min(Math.max((s[k] + t[k]) / 2, Math.min(v, q[k])), Math.max(v, q[k]))) as Vec3);
      }
    });
    return found;
  }
  /** Where something is in the way of something else. */
  function faults(): Vec3[] {
    const { overflows, splits } = meetings(),
      item = (id: string) => strands.find((l) => l.id === id)!.item,
      all = [
        ...splits.map(({ at, links }) => ({ at, links })),
        ...overflows.map(({ at, link }) => ({ at, links: [link] })),
        ...joins.map(({ at, first, rest }) => ({ at, links: [...first, ...rest] })),
      ],
      lines = stretches(
        ways,
        all.map((n) => n.at),
      ),
      pathsOf = (pipe: boolean) => lines.filter((l) => isFluid(item(l.links[0])) === pipe).map((l) => l.path),
      nodesOf = (pipe: boolean) => all.filter((n) => isFluid(item(n.links[0])) === pipe).map((n) => n.at);
    return [
      ...crossings(),
      ...clashes({ belts: pathsOf(false), pipes: pathsOf(true), splitters: nodesOf(false), junctions: nodesOf(true) }).map((c) => c.at),
      ...splits.flatMap(({ at, links }) =>
        links.flatMap((id) =>
          ways
            .get(id)!
            .lifts.filter((l) => at[1] > l.from - 1 && at[1] < l.to + 1 && Math.max(Math.abs(at[0] - l.x), Math.abs(at[2] - l.z)) < PART - 0.1)
            .map(() => at),
        ),
      ),
    ];
  }
  /** Give some belts another way, now that all the others have theirs. A new one stays only if it is better. */
  function mend(): number {
    higher = true;
    let now = faults(),
      tried = new Set<Strand>();
    for (let n = 0; n < tries && now.length; n++) {
      const next = strands.find(
        (l) =>
          again.has(l) &&
          !tried.has(l) &&
          ways
            .get(l.id)
            ?.path.slice(1)
            .some((q, i, path) => now.some((at) => reaches(i ? path[i - 1] : ways.get(l.id)!.path[0], q, at))),
      );
      if (!next) break;
      tried.add(next);
      const old = { laid: [...laid], risers: [...risers], nodes: [...nodes], way: ways.get(next.id)! },
        keep = <T>(list: T[], those: T[]) => void list.splice(0, list.length, ...those);
      keep(laid, laid.filter((o) => o.link !== next || o.start)); // prettier-ignore
      keep(risers, risers.filter((o) => o.link !== next || o.start)); // prettier-ignore
      keep(nodes, nodes.filter((o) => !o.links.includes(next))); // prettier-ignore
      ways.delete(next.id);
      again.get(next)!();
      const then = faults();
      if (then.length < now.length) {
        now = then;
        tried = new Set([next]);
        continue;
      }
      (keep(laid, old.laid), keep(risers, old.risers), keep(nodes, old.nodes));
      ways.set(next.id, old.way);
    }
    return now.length;
  }

  /** The two ends of the deck. A step that is smaller than the deck is not a corner. */
  /**
   * Where a resource line starts and ends. At an outpost, it can go on over what is there, up to the blueprint that it is for, or stay at the edge.
   * The belts and the pipes on it are then as short as possible, from opening to opening.
   */
  function gatesOf(from: string, to: string, links: Strand[], more: number): [Vec2, Vec2] {
    const all = links.map((l) => ({ l, e: ends(l)! })),
      [first] = all,
      starts = [...(place.has(from) ? [] : all.map(({ l, e }) => gate(l.from, e.from, 0))), gate(from, first.e.from, 0)],
      stops = [...(place.has(to) ? [] : all.map(({ l, e }) => gate(l.to, e.to, more))), gate(to, first.e.to, more)],
      length = (p: Vec2, q: Vec2) => all.reduce((sum, { l, e }) => sum + far([front(l.from, e.from), p]) + far([p, q]) + far([q, front(l.to, e.to)]), 0);
    const [p, q] = starts
      .flatMap((p) => stops.map((q): [Vec2, Vec2] => [p, [...q]]))
      .map((g) => ({ g, v: length(...g) }))
      .reduce((a, b) => (b.v < a.v - 0.1 ? b : a)).g;
    for (const k of [0, 1] as const) if (Math.abs(p[k] - q[k]) <= DECK.wide) q[k] = p[k];
    return [p, q];
  }
  function resourceLine(from: string, to: string, links: Strand[], stands: Vec2[], gate2: [Vec2, Vec2]): ResourceLine | undefined {
    // What leaves one opening for the same place goes on one belt, and parts behind the deck.
    const lines: Strand[][] = [];
    for (const l of links) {
      const known = lines.find(([o]) => sameStart(l, o) && l.of === o.of);
      if (known) known.push(l);
      else lines.push([l]);
    }
    const apart = lines.some((l) => l.length > 1),
      { wide } = DECK,
      // A splitter is 4 m wide, thus only two fit side by side behind the lifts. The other belts go on one more deck.
      each = apart ? 2 : 3,
      decks = Math.ceil(lines.length / each),
      // One belt or pipe is in the middle of its deck, and two are at the sides.
      sides = (deck: number) => DECK.lanes[Math.min(each, lines.length - each * deck) - 1],
      [p, q] = gate2;
    // The space between the two places.
    const [a, b] = [area(from), area(to)],
      space2 = [0, 1].reduce((sum, k) => sum + Math.max(0, a[k][0] - b[k][1], b[k][0] - a[k][1]), 0);
    if (far([p, q]) < LEAST || (space2 < FAR && !links.some((l) => l.way === "resource"))) return;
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
        clear: wide / 2,
        beside: [ROOM],
        corner: 16,
        others: stands.filter((g) => [p, q].every((e) => far([g, e]) > wide)).map(([x, z]) => ({ from: [x, 0, z], to: [x, 0, z], room: wide / 2 + 2, over: 1 })),
        grid: (v, away) => (away > 0 ? Math.ceil((v - 4) / 8) : Math.floor((v - 4) / 8)) * 8 + 4,
      }).map(([x, , z]): Vec2 => [x, z]),
      long = far(path),
      legs: ResourceLine["legs"] = [];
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
    // Two resource lines that cross or share their way are one above the other.
    const parts = (l: Vec2[]) => l.slice(1).map((e, i) => [0, 1].map((k) => [Math.min(e[k], l[i][k]) - wide / 2, Math.max(e[k], l[i][k]) + wide / 2])),
      mine = parts(path);
    const cross = (list: number[][][]) => list.some((a) => mine.some((b) => [0, 1].every((k) => a[k][0] < b[k][1] && b[k][0] < a[k][1]))),
      // The lifts of another resource line go from the ground to its deck, thus a deck can't be lower there.
      lifts = (o: ResourceLine) => o.links.flatMap((id) => ways.get(id)!.lifts.map(({ x, z }) => [[x - 1, x + 1], [z - 1, z + 1]])), // prettier-ignore
      // The hypertube on the top deck needs the room of one more.
      above = (o: ResourceLine) => o.y + (o.decks + 1) * DECK.up;
    let y = low0;
    for (let hit; (hit = resourceLines.find((o) => y < above(o) && ((o.y < y + (decks + 1) * DECK.up && cross(parts(o.path))) || cross(lifts(o)))));) y = above(hit);
    const built: ResourceLine = { from, to, links: links.map((l) => l.id), lines: lines.length, path, decks, y, legs, length: long };
    resourceLines.push(built);
    const free = Array.from({ length: decks }, () => [...DECK.lanes[2]]),
      // The lanes in the order of the openings at both ends, so that the belts to the lifts do not cross.
      best = Array.from({ length: decks }, (_, d) => {
        const own = lines.slice(each * d, each * d + each).map(([l]) => l),
          from = (l: Strand, side: number) => {
            const lane = beside(path, side),
              e = ends(l)!;
            return far([front(l.from, e.from), lane[0]]) ** 2 + far([front(l.to, e.to), lane.at(-1)!]) ** 2;
          };
        return orders([...sides(d)])
          .map((lanes) => ({ lanes, v: own.reduce((sum, l, i) => sum + from(l, lanes[i]), 0) }))
          .reduce((a, b) => (b.v < a.v - 0.1 ? b : a)).lanes;
      });
    const lands: (() => void)[] = [];
    lines.forEach((every, i) => {
      const [l] = every,
        e = ends(l)!,
        deck = Math.floor(i / each),
        top = y + deck * DECK.up + 1,
        // What shares an opening with it is in the way of a lift too, because the lift can't stand on that belt.
        near = [
          ...others(l),
          ...trunk(l),
          // A pipe that comes in from above keeps the same distance from the one that goes first.
          ...laid.filter(({ link: o }) => o !== l && sameEnd(l, o) && !joined(l, o)).map(({ from, to }) => ({ from, to, room: PART, over: 1.6 })),
        ],
        toward = (a: Vec2, b: Vec2, by: number): Vec2 => [a[0] + Math.sign(b[0] - a[0]) * by, a[1] + Math.sign(b[1] - a[1]) * by];
      /** Where the lift stands at an end of the deck: as near to it as the decks and the lifts of the others permit. */
      const stand = (a: Vec2, b: Vec2, bottom: number, out?: Vec2) => {
        /** If there is room for the splitter behind the lift. */
        const parts = (by: number) => {
          if (!out) return true;
          const [x, z] = toward(a, b, by),
            p: Vec2 = [x - out[0] * PART, z - out[1] * PART];
          return (
            !near.some((o) => lifted(o, p, bottom, bottom + 0.5)) &&
            !nodes.some(({ at }) => Math.abs(at[1] - bottom) < 2 && Math.abs(at[0] - p[0]) < 4 && Math.abs(at[2] - p[1]) < 4)
          );
        };
        // A little beyond the end comes first, because the belts of a lower deck are on the other side.
        const all = [0, -3, -6, 3, 6, 9, 12, 15, 18, -9, -12, -15, 21, 24, 27, 30, 33, 36, 39, 42].filter(
          (by) => by < far([a, b]) / 2 && parts(by) && !near.some((o) => lifted(o, toward(a, b, by), bottom, top)),
        );
        // Not in a blueprint, and not between the lines in front of a stack.
        return all.find((by) => ((p) => !boxes.some((o) => [0, 1].every((k) => p[k] > o.min[k * 2] - 1 && p[k] < o.max[k * 2] + 1)))(toward(a, b, by))) ?? all[0];
      };
      // The lane with the lifts nearest to the ends of the deck. Two lifts side by side are easy to build.
      const choices = free[deck].map((side) => {
          const lane = beside(path, side),
            [first, last] = [stand(lane[0], lane[1], e.from.at[1]), stand(lane.at(-1)!, lane.at(-2)!, e.to.at[1], every.length > 1 ? e.to.out : undefined)];
          return {
            side,
            lane,
            first: first ?? 0,
            last: last ?? 0,
            price:
              (side === best[deck][i % each] ? 0 : sides(deck).includes(side) ? AWRY : UNEVEN) +
              [first, last].reduce<number>((sum, by) => sum + (by === undefined ? 1000 : Math.abs(by)), 0),
          };
        }),
        { side, lane, first, last } = choices.reduce((a, b) => (b.price < a.price ? b : a)),
        n = lane.length;
      free[deck] = free[deck].filter((v) => v !== side);
      [lane[0], lane[n - 1]] = [toward(lane[0], lane[1], first), toward(lane[n - 1], lane[n - 2], last)];
      const [s, t] = [lane[0], lane[n - 1]],
        up = [e.from.at, ...walk(l, front(l.from, e.from), s, [e.from.at[1], e.from.at[1]], e.from.out)],
        deckWay = lane.map(([x, z]): Vec3 => [x, top, z]),
        feet: Vec3[] = [up.at(-1)!, [t[0], e.to.at[1], t[1]]],
        // The splitter stands beside the lift, on the side of the blueprint.
        parts = every.length > 1,
        part: Vec2 = parts ? [t[0] - e.to.out[0] * PART, t[1] - e.to.out[1] * PART] : t,
        low = feet[1][1];
      if (parts) for (const o of every) lay(o, [feet[1], [part[0], low, part[1]]], true);
      // The next lift of the belt can't stand right beside the one from the deck.
      else nodes.push({ links: [], at: feet[1], merges: false });
      for (const o of laid) if (o.link === l) o.start = true;
      const land = (o: Strand) => {
        const { to } = ends(o)!,
          y = to.at[1],
          first = front(o.to, to, Infinity, ahead(o, to)),
          peak = summit(o, first, to),
          // The way down goes from the opening to the deck, thus the last part turns around.
          down: Vec3[] = [
            to.at,
            ...(raised(o)
              ? [...drop(first, peak, y).reverse(), ...walk(o, peak, part, [y + ABOVE, low], undefined, parts ? to.out : undefined, true)]
              : walk(o, first, part, [y, low], to.out, parts ? to.out : undefined, true)),
            ...(parts ? [feet[1]] : []),
          ].reverse();
        put(o, wayOf([...up, ...deckWay, ...down], built));
        if (parts) for (const { x, z, from, to } of wayOf(down).lifts) risers.push({ link: o, from: [x, from, z], to: [x, to, z] });
      };
      for (const o of every) {
        lay(o, deckWay, true);
        feet.forEach((from, k) => {
          const to = k ? deckWay.at(-1)! : deckWay[0];
          lay(o, [from, to], true);
          risers.push({ link: o, from, to, start: true });
        });
        lands.push(() => land(o));
        again.set(o, () => land(o));
      }
    });
    // All lifts have their places first, and then the belts go around them.
    for (const go of lands) go();
    return built;
  }
}
