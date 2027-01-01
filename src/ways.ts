// The belts and the pipes between the blueprints: on the ground, or on a resource line. A resource line is a deck on legs, for places that are far apart.
// The connections between the same two places share one, three on each deck.
import { beltParts, cornersOf } from "satisfactory-engine/model";
import type { Gate } from "satisfactory-engine/factory";
import { Item, clashes } from "satisfactory-engine/plan";
import type { Port } from "./keyed.ts";
import { choicesOf } from "./junctions.ts";
import { mineOf } from "./mines.ts";
import { EDGE, pathTo, placesIn, shownAs } from "./outposts.ts";
import { findWay, meets, within, type Area, type Node, type Other, type Shared, type Vec2, type Vec3 } from "./router.ts";
import { MERGER, picksSides } from "./sinks.ts";
import { hasRoom, oneRow, space, stackOf } from "./stack.ts";
import { sameEnd, sameStart, strandsOf, type Strand } from "./strands.ts";
import { goesFirst, idle, toSink, turnOf, type Joint, type Outpost, type Place, type Plan, type Result, type Source, type Sources } from "./plan.ts";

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
/** How many layouts, or changes of one, the page looks at if there are many belts: this many belts in all, but never fewer of them than the second number. */
export const LOOKS = 100,
  FEWEST = 6;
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
  /** The price of a metre through what a line has to go around, and of one that a belt on the ground goes on in the outpost that it leaves or comes to. */
  AROUND = 20,
  WITHIN = 1,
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
/** An end of a resource line, with the direction away from its blueprint or its outpost. */
interface Stop {
  at: Vec2;
  out: Vec2;
}
/** The two ends of a resource line, and how far it is from one place to the other, around the outposts. */
interface Span {
  p: Stop;
  q: Stop;
  long: number;
}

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
/** The end of a belt or a pipe that joins a straight one along the rows: where it comes in, and its points from there to its row. */
interface Header {
  entry: Vec2;
  /** The direction away from the blueprint. */
  out: Vec2;
  tail: Vec3[];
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
/** How far a point of a way is from its start, along the way. */
function along(path: Vec3[], at: Vec3): number {
  let sum = 0;
  for (let i = 1; i < path.length; i++) {
    const [p, q] = [path[i - 1], path[i]];
    if (Math.abs(long3([p, at]) + long3([at, q]) - long3([p, q])) < 0.05) return sum + long3([p, at]);
    sum += long3([p, q]);
  }
  return sum;
}
/** The parts of a way from there on. */
function behind(path: Vec3[], from: number): [Vec3, Vec3][] {
  let sum = 0;
  return path.slice(1).flatMap((q, i): [Vec3, Vec3][] => {
    const p = path[i],
      size = long3([p, q]),
      by = Math.max(0, from - sum) / size;
    sum += size;
    return by < 1 ? [[p.map((v, k) => v + (q[k] - v) * by) as Vec3, q]] : [];
  });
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
export const tangled = (plan: Plan, sources: Sources, result: Result, found: Pick<Ways, "ways" | "strands" | "tight">) =>
  found.tight + knotsOf(plan, sources, result, found).length;
/** The same as a list, with the belts and the pipes of each one. */
function knotsOf(plan: Plan, sources: Sources, result: Result, { ways, strands }: Pick<Ways, "ways" | "strands">): Strand[][] {
  const boxes = plan.places.map((p) => space(p, sources.get(p.source)!, result.copies[p.id].copies)),
    all = strands.flatMap((link) => {
      const way = ways.get(link.id);
      return way ? [{ link, way, parts: way.path.slice(1).map((q, i): [Vec3, Vec3] => [way.path[i], q]) }] : [];
    }),
    wide = (l: Joint) => (Item.of(l.item).isFluid ? 0.65 : 1);
  const knots: Strand[][] = [];
  all.forEach(({ link: a, way, parts }, i) => {
    // The first and the last part are at the openings.
    if (!way.resourceLine)
      for (const [p, q] of parts.slice(1, -1))
        if (boxes.some((b) => [0, 1, 2].every((k) => Math.min(p[k], q[k]) < b.max[k] - 0.1 && Math.max(p[k], q[k]) > b.min[k] + 0.1))) knots.push([a]);
    for (const { link: b, parts: others } of all.slice(i + 1)) {
      if (sameStart(a, b) || sameEnd(a, b)) continue;
      const near = { room: wide(a) + wide(b), over: 1.5 };
      for (const [p, q] of parts)
        for (const [s, t] of others)
          if ((p[1] === q[1] ? meets(p, q, { ...near, from: s, to: t }) : s[1] === t[1] ? meets(s, t, { ...near, from: p, to: q }) : 0) > 0.2) knots.push([a, b]);
    }
  });
  return knots;
}

/**
 * Each mine sends its items out where that gives the shortest belts: at one of the ends of its row, or at the front of its last node. An input
 * takes them at the other end of its row if that is shorter.
 * It returns the ways of all belts and pipes.
 */
export function chooseEnds(plan: Plan, sources: Sources, result: Result): Ways {
  // Which end is shorter does not need the belts that got out of the way of others.
  const length = (links: Joint[]) => [...waysOf({ ...plan, links }, sources, result, 0).ways.values()].reduce((sum, w) => sum + w.length, 0);
  for (const p of plan.places) {
    p.back = p.front = p.turned = undefined;
    const links = plan.links.filter((l) => l.from === p.id);
    if (!links.length || !mineOf(p.source)) continue;
    // Only one row can send its items out at the front, because the next row would stand there.
    const choices = !mineOf(p.source)!.nodes && oneRow(p, result.copies[p.id].copies) ? [{}, { back: true }, { front: true }, { back: true, front: true }] : [{}, { back: true }],
      set = ({ back, front }: Pick<Place, "back" | "front">) => Object.assign(p, { back, front });
    let [best, least] = [choices[0], Infinity];
    for (const c of choices) {
      set(c);
      const l = length(links);
      if (l < least - 0.01) [best, least] = [c, l];
    }
    set(best);
  }
  // A merger or a splitter has three openings to choose from. The best choice is the one with the shortest belts that are not in the way of each other.
  for (const p of plan.places) {
    if (!picksSides(p.source)) continue;
    const links = plan.links.filter((l) => l.from === p.id || l.to === p.id),
      port = p.source === MERGER ? "toPort" : "fromPort",
      set = (ports?: Map<string, string>) => links.forEach((l) => ports?.has(l.id) && (l[port] = ports.get(l.id)!));
    let best: { ports: Map<string, string>; bad: number; length: number } | undefined;
    for (const ports of choicesOf(plan, p)) {
      set(ports);
      const own = { ...plan, links },
        found = waysOf(own, sources, result, 0),
        bad = tangled(own, sources, result, found),
        length = [...found.ways.values()].reduce((sum, w) => sum + w.length, 0);
      if (!best || bad < best.bad || (bad === best.bad && length < best.length - 0.01)) best = { ports, bad, length };
    }
    set(best?.ports);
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
  let ways = waysOf(plan, sources, result);
  if (!turned.length || !tangled(plan, sources, result, ways)) return ways;
  const quick = () => waysOf(plan, sources, result, 0),
    first = quick(),
    all = knotsOf(plan, sources, result, first),
    inKnots = ([p, id]: (typeof turned)[number]) => all.filter((links) => links.some((l) => l.to === p.id && l.toPort === id)).length;
  // Each test takes a moment if there are many belts, thus only those that are the most in the way get one.
  const tests = turned
      .map((it) => ({ it, n: inKnots(it) }))
      .filter(({ n }) => n)
      .sort((a, b) => b.n - a.n)
      .slice(0, Math.max(FEWEST, Math.ceil(LOOKS / ways.strands.length))),
    was = turned.map(([p]) => [p, p.turned] as const);
  let knots = first.tight + all.length,
    changed = false;
  for (const {
    it: [p, id],
  } of tests) {
    if (!knots) break;
    const old = p.turned,
      rest = old!.filter((o) => o !== id);
    p.turned = rest.length ? rest : undefined;
    const left = tangled(plan, sources, result, quick());
    if (left < knots) [knots, changed] = [left, true];
    else p.turned = old;
  }
  if (!changed) return ways;
  const other = waysOf(plan, sources, result);
  if (tangled(plan, sources, result, other) < tangled(plan, sources, result, ways)) ways = other;
  else for (const [p, ids] of was) p.turned = ids;
  return ways;
}

/** tries is how many belts get another way at most, if some are in the way of each other. */
export function waysOf(plan: Plan, sources: Sources, result: Result, tries = TRIES): Ways {
  const ways = new Map<string, Way>(),
    resourceLines: ResourceLine[] = [],
    joins: Join[] = [],
    none = idle(plan, sources, result),
    /** A pipe with nothing in it only stands in the way of the others. */
    whole = strandsOf(plan, sources, result).filter((l) => !Item.of(l.item).isFluid || !none.has(l.of)),
    first = goesFirst(plan, sources),
    /** Several items from one opening to another one are on the same belt all the way. The first one stands for all of them. */
    leads = new Map<Strand, Strand>(),
    strands = whole.filter((l, i) => {
      const lead = whole.slice(0, i).find((o) => sameStart(l, o) && sameEnd(l, o) && first.has(l.of) === first.has(o.of));
      if (lead) leads.set(l, leads.get(lead) ?? lead);
      return !lead;
    }),
    /** Some connections have more than one belt. */
    split = whole.length > plan.links.length,
    early = new Set(strands.filter((l) => first.has(l.of)).map((l) => l.id)),
    /** The connection shares its opening with one that comes back, or it is that one. */
    special = (l: Strand) => {
      const all = strands.filter((o) => sameEnd(l, o));
      return all.some((o) => early.has(o.id)) && all.some((o) => !early.has(o.id));
    },
    /** A pipe that comes in from above, because another one goes first. */
    raised = (l: Strand) => Item.of(l.item).isFluid && !early.has(l.id) && special(l),
    /** A belt that comes back goes in at the side of the merger. */
    sideways = (l: Strand) => !Item.of(l.item).isFluid && early.has(l.id) && special(l),
    /** Two belts that meet in a Priority Merger. Each one has an input of its own there, thus they do not come together before it. */
    ranked = (l: Strand, o: Strand) => !Item.of(l.item).isFluid && sameEnd(l, o) && !sameStart(l, o) && early.has(l.id) !== early.has(o.id),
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
    /** The ground of an outpost, up to its edge. An empty one has none. */
    grounds = new Map(
      (plan.outposts ?? []).flatMap((o): [string, Area][] => {
        const own = placesIn(plan, o.id).map((p) => boxes[plan.places.indexOf(p)]);
        if (!own.length) return [];
        const [min, max] = [own.map((b) => b.min), own.map((b) => b.max)].map(
          (l, i) => [0, 2].map((k) => (i ? Math.max(...l.map((v) => v[k])) + EDGE : Math.min(...l.map((v) => v[k])) - EDGE)) as Vec2,
        );
        return [[o.id, { min, max }]];
      }),
    ),
    /** The blueprints, for a belt on the ground. */
    solids = boxes.map((b): Area => ({ min: [b.min[0], b.min[2]], max: [b.max[0], b.max[2]], low: b.min[1] - 1, high: b.max[1] + 1 })),
    /** The outposts that have one of two places and not the other, and the others that have none of them. An outpost in one of the others is not in the list. */
    outpostsBy = (l: Pick<Joint, "from" | "to">) => {
      const [a, b] = [l.from, l.to].map((id) => pathTo(plan, place.get(id)!.in).map((o) => o.id)),
        holds = (id?: string) => !id || a.includes(id) || b.includes(id),
        areas = (is: (o: Outpost) => boolean) => (plan.outposts ?? []).filter(is).flatMap((o) => grounds.get(o.id) ?? []);
      return { own: areas((o) => a.includes(o.id) !== b.includes(o.id)), others: areas((o) => !holds(o.id) && holds(o.in)) };
    },
    // The belts that have a way already, and the first metres of all others. They stay apart, except where they use the same opening.
    laid: { link: Strand; from: Vec3; to: Vec3; start?: boolean }[] = [],
    lay = (link: Strand, way: Vec3[], start?: boolean) => way.slice(1).forEach((q, i) => laid.push({ link, from: way[i], to: q, start })),
    /** The lifts of the resource lines. Two connections of the same opening share their first metres, but each one has a lift of its own. */
    risers: { link: Strand; from: Vec3; to: Vec3; start?: boolean }[] = [],
    /** Where each belt can turn first. No lift of a resource line stands beside it. */
    turns: (Other & { link: Strand })[] = [],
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
    wide = (l: Strand) => (Item.of(l.item).isFluid ? 0.65 : 1),
    /** The two connections share an opening, thus also the way in front of it. */
    joined = (l: Strand, o: Strand) => o !== l && (sameStart(l, o) || (sameEnd(l, o) && raised(l) === raised(o))),
    /** For a sink with a storage beside it: the belts to the storage, and those to what needs the same item. */
    rivals = new Map(
      strands.flatMap((l): [Strand, { needs: Strand[]; stores: Strand[] }][] => {
        const turn = (o: Strand) => turnOf(plan, sources, o),
          own = Item.of(l.item).isFluid ? [] : whole.filter((o) => (o === l || leads.get(o) === l) && turn(o) === 2),
          [needs, stores] = [0, 1].map((n) => {
            const all = own.flatMap((o) => whole.filter((q) => q.item === o.item && sameStart(o, q) && turn(q) === n));
            return [...new Set(all.map((q) => leads.get(q) ?? q))].filter((q) => q !== l);
          });
        return needs.length && stores.length ? [[l, { needs, stores }]] : [];
      }),
    ),
    before = (l: Strand) => rivals.get(l),
    /**
     * A sink gets only what the storage does not take. Thus its belt parts from that of the storage, and not from one that goes only to what needs
     * the item. This is what comes behind that point.
     */
    keepOut = (l: Strand): Other[] => {
      const { needs = [], stores = [] } = before(l) ?? {};
      return needs.flatMap((u) => {
        const path = ways.get(u.id)?.path,
          shared = stores.flatMap((o) => (path && ways.has(o.id) ? [along(path, parting(path, ways.get(o.id)!.path))] : []));
        return path ? behind(path, Math.max(0, ...shared)).map(([from, to]) => ({ from, to, room: 2, over: 1.6 })) : [];
      });
    },
    /** The part of a belt that is not in the space of its Priority Merger, where the others come in. */
    beyond = (l: Strand, from: Vec3, to: Vec3): [Vec3, Vec3][] => {
      const [, q] = fronts(l, ends(l)!),
        level = from[1] === to[1],
        k = from[0] === to[0] ? 2 : 0,
        by = [q[0] - from[0], q[1] - from[2]];
      // Only a part that is in line with the merger goes into it.
      if (!level || Math.abs(from[1] - ends(l)!.to.at[1]) > 0.3 || Math.abs(by[k ? 0 : 1]) > 0.05) return [[from, to]];
      const at = q[k / 2],
        [a, b] = [Math.min(from[k], to[k]), Math.max(from[k], to[k])],
        part = (v: number, w: number): [Vec3, Vec3][] => {
          const [p, r] = [[...from], [...from]] as [Vec3, Vec3];
          [p[k], r[k]] = [v, w];
          return w > v + 0.05 ? [[p, r]] : [];
        };
      return [...part(a, Math.min(b, at - 2)), ...part(Math.max(a, at + 2), b)];
    },
    /** What a new belt has to stay away from. A pipe is not as wide as a belt. */
    others = (l: Strand): Other[] => [
      ...laid
        .filter(({ link: o }) => o !== l && !joined(l, o))
        .map(({ link: o, from, to }) => ({ from, to, room: wide(o) + wide(l), over: Item.of(o.item).isFluid || Item.of(l.item).isFluid ? 1.6 : 2 })),
      ...laid.filter(({ link: o, start }) => !start && ranked(l, o)).flatMap(({ link: o, from, to }) => beyond(o, from, to).map(([from, to]) => ({ from, to, room: 2, over: 2 }))),
      ...risers.filter(({ link: o }) => (joined(l, o) && !siblings(l).includes(o)) || (o !== l && sameEnd(l, o))).map(({ from, to }) => ({ from, to, room: PART, over: 1.6 })),
    ],
    /** The belts that it can share its way with, because they use the same opening. */
    trunk = (l: Strand, back = false): Shared[] =>
      laid
        .filter(({ link: o, start }) => joined(l, o) && (start || !ranked(l, o)) && !siblings(l).includes(o) && !before(l)?.needs.includes(o))
        .map(({ link: o, from, to }) => ({
          from,
          to,
          room: PART,
          over: 1.6,
          begins: sameStart(l, o) !== back,
          // Connections to one opening are on one belt as early as they can. What goes in first has a belt of its own up to there.
          free: !Item.of(l.item).isFluid && l.of !== o.of && sameEnd(l, o) && early.has(l.id) === early.has(o.id),
        })),
    /** The sink does not part from the others where the storage does, because one splitter can't say who comes first of three. */
    nodesFor = (l: Strand) => {
      const { needs = [], stores = [] } = before(l) ?? {};
      return nodes.map((n) => (n.links.some((o) => needs.includes(o)) && n.links.some((o) => stores.includes(o)) ? { ...n, merges: !n.merges } : n));
    },
    /** The end of a pipe whose junction is farther from the opening. Its own way does not go across that. */
    tail = (l: Strand): Other[] => {
      const { to } = ends(l)!,
        by = ahead(l, to) - 2 * wide(l) - 0.1;
      return by > OUT ? [{ from: to.at, to: [to.at[0] + to.out[0] * by, to.at[1], to.at[2] + to.out[1] * by], room: 2 * wide(l), over: 1.6 }] : [];
    },
    /** back: the way goes from the end of the connection to its beginning. */
    walk = (l: Strand, from: Vec2, to: Vec2, [ya, yb]: [number, number], before?: Vec2, after?: Vec2, back = false) => {
      const same = Math.abs(ya - yb) <= 0.3,
        // It goes around the outposts that it has nothing to do with, and takes a short way out of its own ones.
        { own, others: closed } = outpostsBy(l);
      const way = findWay({
        from,
        to,
        before,
        after,
        // Over or under what is in the way, if it can't go beside it.
        levels: [ya, ...(higher ? [1, 2] : [1]).map((n) => Math.max(ya, yb) + n * (Item.of(l.item).isFluid ? ABOVE : 3)), ...(same ? [ya] : [yb])],
        areas: [...solids, ...closed, ...own],
        price: (a) => (own.includes(a) ? WITHIN : AROUND),
        clear: CLEAR,
        beside: split ? MORE : BESIDE,
        corner: 4,
        others: [...others(l), ...tail(l), ...keepOut(l)],
        nodes: nodesFor(l),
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
     * How far in front of an input its pipe junction stands. If another opening is right above the pipe, the pipe that comes in from above would hit
     * what goes in there. Then the junction is behind the place where that one turns.
     */
    ahead = (l: Strand, e: End) => {
      const { at, out } = e,
        half = halfway(l.to, e),
        usual = Math.min(OUT, half),
        p = place.get(l.to)!,
        s = sources.get(p.source)!,
        k = out[0] ? 2 : 0;
      if (!Item.of(l.item).isFluid || !special(l)) return usual;
      const under = s.piece.ports.some(
        (port) =>
          port.id !== l.toPort &&
          strands.some((o) => (o.to === p.id && o.toPort === port.id) || (o.from === p.id && o.fromPort === port.id)) &&
          gatesAt(p, s, port).some((g) => g.out.join() === out.join() && Math.abs(g.at[k] - at[k]) < 1.65 && g.at[1] > at[1] && g.at[1] < at[1] + ABOVE + 1.6),
      );
      return under || beltsAlong.some((b) => b.to === l.to && b.out.join() === out.join()) ? Math.max(usual, Math.min(OUT + PART, 2 * half - CLEAR)) : usual;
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
      // Not where one of the others comes in.
      const taken = (by: number) =>
          strands.some((o) => {
            const path = ranked(l, o) && ways.get(o.id)?.path;
            return path && path.slice(1).some((q, i) => meets(path[i], q, { from: beside(by), to: beside(by), room: 0.5, over: 0.5 }) > 0);
          }),
        beside = (by: number): Vec3 => [front[0] + (k ? 0 : by), at[1], front[1] + (k ? by : 0)];
      if (taken(side[k] * 2) && !taken(-side[k] * 2)) side[k] *= -1;
      const way = walk(l, from, [front[0] + side[0] * ASIDE, front[1] + side[1] * ASIDE], [y, at[1]], before, [-side[0], -side[1]]);
      lay(l, [way.at(-1)!, end]);
      return [...way, end];
    },
    /** The places with a straight belt along their rows, and its side. */
    beltsAlong: { to: string; out: Vec2 }[] = [],
    /** The straight lines along rows that get their items from more than one belt or pipe, by strand. */
    headers = new Map<string, Header>(),
    /** All that comes through the same belt or pipe as this one, up to such a line. */
    siblings = (l: Strand) => (headers.has(l.id) ? strands.filter((o) => sameStart(l, o)) : [l]),
    ground = (l: Strand) => {
      const e = ends(l);
      if (!e) return;
      const header = headers.get(l.id);
      if (header) {
        const [p] = fronts(l, e),
          { entry, out } = header,
          way = [e.from.at, ...walk(l, p, entry, [e.from.at[1], e.to.at[1]], e.from.out, [-out[0], -out[1]])];
        for (const o of siblings(l)) put(o, wayOf([...way, ...headers.get(o.id)!.tail]));
        for (const { x, z, from, to } of ways.get(l.id)!.lifts) risers.push({ link: l, from: [x, from, z], to: [x, to, z] });
        return;
      }
      const { from: a, to: b } = e,
        [p, q] = fronts(l, e);
      const way = wayOf([a.at, ...arrive(l, p, q, a.at[1], b, a.out), b.at]);
      put(l, way);
      for (const { x, z, from, to } of way.lifts) risers.push({ link: l, from: [x, from, z], to: [x, to, z] });
    };
  // Belts are above the pipes, and what comes down to a pipe keeps away from them.
  for (const l of strands) if (!Item.of(l.item).isFluid && !headers.has(l.id)) header(l);
  // Each priority junction has its place before all other pipes, with the room above it. What comes later goes around it.
  const shares = (l: Strand) => strands.some((o) => o.of === l.of && special(o));
  for (const l of strands) if (Item.of(l.item).isFluid && shares(l) && !headers.has(l.id)) header(l);
  for (const l of strands) {
    const e = raised(l) && !headers.has(l.id) && ends(l);
    if (!e) continue;
    const [, q] = fronts(l, e),
      top = summit(l, q, e.to),
      y = e.to.at[1];
    lay(l, top === q ? [[q[0], y + ABOVE, q[1]], [q[0], y, q[1]]] : [[top[0], y + ABOVE, top[1]], ...drop(q, top, y)], true); // prettier-ignore
  }
  for (const l of strands) if (Item.of(l.item).isFluid && !headers.has(l.id)) header(l);
  for (const l of strands) {
    const e = ends(l);
    if (!e) continue;
    const [p, q] = fronts(l, e);
    lay(l, [e.from.at, [p[0], e.from.at[1], p[1]]], true);
    // The line along the rows and what comes down to a junction have their places already.
    if (!headers.has(l.id) && !raised(l)) lay(l, [e.to.at, [q[0], e.to.at[1], q[1]]], true);
    turns.push({ link: l, from: [p[0], e.from.at[1], p[1]], to: [p[0], e.from.at[1], p[1]], room: PART, over: 1.6 });
    // The first place where the belts of an opening can part or come together.
    if (split) {
      if (strands.some((o) => o !== l && sameStart(l, o))) nodes.push({ links: [], at: [p[0], e.from.at[1], p[1]], merges: false });
      if (!headers.has(l.id) && strands.some((o) => o !== l && sameEnd(l, o)) && !raised(l)) nodes.push({ links: [], at: [q[0], e.to.at[1], q[1]], merges: true });
    }
    if (!early.has(l.id) || !special(l) || joins.some((j) => j.first.includes(l.id))) continue;
    const all = strands.filter((o) => sameEnd(l, o)),
      ids = (first: boolean) => all.filter((o) => early.has(o.id) === first).map((o) => o.id);
    joins.push({ at: [q[0], e.to.at[1], q[1]], pipe: Item.of(l.item).isFluid, first: ids(true), rest: ids(false) });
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
    onGrid = (v: number) => Math.round((v - 4) / 8) * 8 + 4,
    /** If a deck can end at a point: not in a blueprint, and not in one of the outposts, or right beside it. */
    isFree = (p: Vec2, closed: Area[]) => ![...solids, ...closed].some((a) => [0, 1].every((k) => p[k] > a.min[k] - 4 && p[k] < a.max[k] + 4)),
    /** If a deck that comes to one end has to pass the lifts at another one. */
    inFront = ({ at, out }: Stop, p: Vec2) => within(at, [at[0] + out[0] * DECK.wide, at[1] + out[1] * DECK.wide], p, p, DECK.wide - 0.1) > 0,
    apart = (s: Stop, taken: Stop[]) => !taken.some((t) => inFront(s, t.at) || inFront(t, s.at)),
    /** The lifts need a place that is free, thus the end of a deck moves along its side until there is one. The first test is better than the next one. */
    slide = (all: Stop[], ...tests: ((s: Stop) => boolean)[]): Stop => {
      const list = [0, 1, 2, 3, 4, 5, 6]
        .flatMap((n) => [8 * n, -8 * n])
        .flatMap((by) => all.map(({ at, out }): Stop => ({ at: [at[0] + (out[0] ? 0 : by), at[1] + (out[1] ? 0 : by)], out })));
      for (const ok of tests) {
        const found = list.find(ok);
        if (found) return found;
      }
      return all[0];
    },
    // At a blueprint, the deck starts in front of the side where the first belt comes out. It is on the grid, and nearer to the blueprint if an outpost is there.
    gate = (id: string, { at, out }: End, more: number, closed: Area[], taken: Stop[]): Stop => {
      const sides = area(id),
        // More of it where belts part.
        room = (split ? ROOM + SPLIT : ROOM) + more,
        free = (s: Stop) => isFree(s.at, closed);
      return slide(
        (closed.length ? [0, 4, 8, 12, 16].filter((v) => room - v >= 4) : [0]).map((less) => ({
          at: [0, 1].map((k) => (out[k] ? (out[k] > 0 ? sides[k][1] + room - less : sides[k][0] - room + less) : onGrid(at[k * 2]))) as Vec2,
          out,
        })),
        (s) => free(s) && apart(s, taken),
        free,
      );
    },
    /** At an outpost, it can start at each of the four edges, straight ahead of one of the openings. The ends of two resource lines are not in one place. */
    gatesAround = (id: string, points: Vec2[], closed: Area[], taken: Stop[]): Stop[] => {
      const { min, max } = grounds.get(id)!,
        all = new Map<string, Stop>();
      for (const out of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as Vec2[])
        // prettier-ignore
        for (const p of points) {
          const free = (q: Stop) => isFree(q.at, closed),
            ahead = ({ at }: Stop) => isFree([at[0] + out[0] * DECK.wide, at[1] + out[1] * DECK.wide], closed),
            s = slide(
              [{ at: [0, 1].map((k) => (out[k] > 0 ? max[k] : out[k] < 0 ? min[k] : onGrid(p[k]))) as Vec2, out }],
              (q) => free(q) && ahead(q) && apart(q, taken),
              (q) => free(q) && apart(q, taken),
              free,
            );
          all.set([s.at, out].join(), s);
        }
      return [...all.values()];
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
  const gates: Span[] = [];
  asks.forEach(({ from, to, links }, i) => {
    // The belts of a line part in front of its end, to all rows. The next line to the same side ends behind them.
    const side = (l: Strand) => ends(l)!.to.out.join(),
      before = asks.slice(0, i).filter((o) => o.to === to && side(o.links[0]) === side(links[0]) && o.links.length > 1);
    gates.push(gatesOf(from, to, links, before.length * BEHIND));
  });
  asks.forEach(({ from, to, links }, i) => {
    const near = gates.filter((_, k) => k !== i).flatMap(({ p, q }) => [p.at, q.at]);
    if (!resourceLine(from, to, links, near, gates[i])) low.push(...links);
  });
  // The lifts of a resource line have their place, and the belts on the ground go around them.
  // A belt to a sink parts from the one to a storage, thus that one comes first.
  for (const l of [...low].sort((a, b) => +!!before(a) - +!!before(b))) {
    if (!ways.has(l.id)) ground(l);
    again.set(l, () => ground(l));
  }
  const tight = mend();
  for (const [l, lead] of leads) {
    if (ways.has(lead.id)) ways.set(l.id, ways.get(lead.id)!);
    for (const list of [...resourceLines.map((r) => r.links), ...joins.flatMap((j) => [j.first, j.rest])]) if (list.includes(lead.id)) list.push(l.id);
  }
  return { ways, resourceLines, joins, ...meetings(whole), strands: whole, tight };

  /**
   * From N lines to M rows: where a row gets its items from more than one belt or pipe, one straight line goes along all rows. Each supply parts on
   * it, and comes together with the next one in front of a row. If something is in the way, each of them finds its own way.
   */
  function header(first: Strand) {
    const all = [first];
    for (const l of all) all.push(...strands.filter((o) => !all.includes(o) && o.of === l.of && (sameStart(l, o) || sameEnd(l, o))));
    const rows = new Map<number, Strand[]>(),
      supplies = new Map<number, Strand[]>();
    for (const l of all) {
      rows.set(l.toGate, [...(rows.get(l.toGate) ?? []), l]);
      supplies.set(l.fromGate, [...(supplies.get(l.fromGate) ?? []), l]);
    }
    // What comes back has a line of its own. In front of the row that also needs more, the rest comes down from above.
    const shared = Item.of(first.item).isFluid ? all.filter(special) : [];
    if (rows.size < 2 || (supplies.size < 2 && !shared.length) || all.some((l) => !ends(l))) return;
    if (strands.some((o) => !all.includes(o) && all.some((l) => sameStart(l, o) || (sameEnd(l, o) && !(shared.includes(l) && raised(l) !== raised(o)))))) return;
    const gates = new Map(all.map((l) => [l.toGate, ends(l)!.to])),
      [{ at, out }] = gates.values(),
      k = out[0] ? 0 : 1,
      y = at[1];
    if ([...gates.values()].some((g) => g.out.join() !== out.join() || Math.abs(g.at[1] - y) > 0.05)) return;
    const most = all.map((l) => front(l.to, ends(l)!.to, Infinity, ahead(l, ends(l)!.to))[k]).reduce((a, b) => (out[k] > 0 ? Math.max(a, b) : Math.min(a, b))),
      // The junction with the pipe from above is between the line and the row, because it has no arm to its side.
      line = most + (shared.length ? out[k] * PART : 0),
      s = 2 - 2 * k,
      side = (gate: number) => gates.get(gate)!.at[s],
      /** A point on the line, or in front of it. */
      point = (v: number, more = 0): Vec3 => (k ? [v, y, line + out[1] * more] : [line + out[0] * more, y, v]),
      sides = [...gates.keys()].map(side).sort((a, b) => a - b),
      flat = ([x, , z]: Vec3): Vec2 => [x, z],
      // What comes in opposite a row would touch a pipe that comes down there.
      drops = strands.filter((o) => o.to === first.to && raised(o) && !all.includes(o)).map((o) => ends(o)!.to.at[s]),
      under = (gate: number) => drops.some((v) => Math.abs(v - side(gate)) < 2 * PART),
      down = shared.find(raised),
      /** Where the line goes up beside the row that gets only the rest from it. All other rows are on the same side of that one. */
      rise = down && side(down.toGate) + (side(down.toGate) === sides[0] ? PART : -PART),
      /** The points from the line to a row. */
      into = (gate: number): Vec3[] => {
        const g = gates.get(gate)!.at;
        if (gate !== down?.toGate) return [point(side(gate)), g];
        const [low, end] = [point(rise!, -PART), point(side(gate), -PART)],
          up = ([x, , z]: Vec3): Vec3 => [x, y + ABOVE, z];
        return [point(rise!), up(point(rise!)), up(low), up(end), end, g];
      },
      free = (p: Vec3, q: Vec3) =>
        solids.every((a) => y < a.low! || y > a.high! || !within(flat(p), flat(q), a.min, a.max, CLEAR - 0.1)) &&
        !laid.some((o) => meets(p, q, { ...o, room: wide(o.link) + wide(first), over: Item.of(o.link.item).isFluid || Item.of(first.item).isFluid ? 1.6 : 2 })),
      // A supply comes in opposite a row that has no other one. If it shares all of its rows, it parts between two of them, thus nothing parts and
      // comes together in one place.
      entries = new Map(
        [...supplies].map(([gate, list]) => {
          const alone =
              list.filter((l) => l !== down && rows.get(l.toGate)!.length === 1 && !(list.length > 1 && under(l.toGate))).sort((a, b) => b.flow - a.flow)[0] ??
              (list.length === 1 && list[0] !== down ? list[0] : undefined),
            [a, b] = list.map((l) => side(l.toGate)).sort((a, b) => a - b);
          return [gate, alone ? side(alone.toGate) : (a + b) / 2];
        }),
      ),
      along = sides.map((v) => (down && v === side(down.toGate) ? rise! : v)),
      stops = [...new Set([...along, ...entries.values()])].sort((a, b) => a - b);
    // Two that come down to one row, or rows on both sides of it.
    if (down && (shared.length > 1 || (side(down.toGate) !== sides[0] && side(down.toGate) !== sides.at(-1)))) return;
    if (new Set(entries.values()).size < entries.size || stops.some((v, i) => i && v - stops[i - 1] < 4) || !free(point(along[0]), point(along.at(-1)!))) return;
    if ([...entries.values()].some((v) => !free(point(v), point(v, PART)))) return;
    // No strand has these gates, thus all others keep away from it.
    const own: Strand = { ...first, id: first.of + " header", fromGate: -1, toGate: -1 };
    lay(own, [point(along[0]), point(along.at(-1)!)], true);
    for (const gate of gates.keys()) lay(own, into(gate), true);
    if (!Item.of(first.item).isFluid) beltsAlong.push({ to: first.to, out });
    for (const v of stops) nodes.push({ links: [], at: point(v), merges: sides.includes(v) });
    for (const [gate, list] of supplies) {
      const v = entries.get(gate)!;
      lay(own, [point(v, PART), point(v)], true);
      for (const l of list) {
        headers.set(l.id, { entry: flat(point(v, PART)), out, tail: [...(side(l.toGate) === v ? [] : [point(v)]), ...into(l.toGate)] });
      }
    }
  }
  /** The splitters and mergers of all ways. */
  function meetings(strands: Strand[]): Pick<Ways, "overflows" | "splits"> {
    // The belts of an opening part where its Smart Splitter is.
    const rests = strands.flatMap((l): Overflow[] => {
        const own = ways.get(l.id)?.path,
          others = strands.filter((o) => sameStart(l, o) && !sameEnd(l, o) && o.item === l.item && !toSink(plan, sources, o) && ways.has(o.id));
        if (!own || !others.length || !toSink(plan, sources, l)) return [];
        const far = (p: Vec3) => p.reduce((sum, v, k) => sum + Math.abs(v - own[0][k]), 0),
          points = others.map((o) => parting(own, ways.get(o.id)!.path)).sort((a, b) => far(b) - far(a));
        return [{ at: points[0], item: l.item, link: l.id }];
      }),
      // Several items, or several sinks, can part from the others at the same point. That is one splitter.
      overflows = rests.filter(({ at }, i) => rests.findIndex((o) => o.at.every((v, k) => Math.abs(v - at[k]) < 0.05)) === i);
    const splits: Split[] = [];
    for (const merges of [false, true])
      strands.forEach((l, i) => {
        for (const o of strands.slice(i + 1)) {
          if ((sameStart(l, o) && sameEnd(l, o)) || !(merges ? sameEnd(l, o) && raised(l) === raised(o) : sameStart(l, o))) continue;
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
  /** Where a belt or a pipe on the ground comes back to a place where it was, or makes a very small step to its side. Others that go another way can give it room. */
  function curls(): Vec3[] {
    return [...ways.values()].flatMap(({ path, resourceLine }) => {
      const parts = resourceLine ? [] : path.slice(1).map((q, i): [Vec3, Vec3] => [path[i], q]);
      return parts.flatMap(([p, q], i) =>
        parts.slice(i + 2).flatMap(([s, t]) => (p[1] === q[1] && s[1] === t[1] && meets(p, q, { from: s, to: t, room: 0.5, over: 0.5 }) >= 0.2 ? [s] : [])),
      );
    });
  }
  /** Where a sink gets an item before the storage beside it. */
  function hasty(): Vec3[] {
    return strands.flatMap((l) => {
      const { needs = [], stores = [] } = before(l) ?? {},
        path = ways.get(l.id)?.path;
      if (!path) return [];
      return stores.flatMap((o) =>
        needs.flatMap((u) => {
          const [store, need] = [ways.get(o.id)?.path, ways.get(u.id)?.path];
          if (!store || !need) return [];
          const at = parting(path, store),
            [a, b, c] = [along(path, at), along(path, parting(path, need)), along(store, parting(store, need))];
          return a > b + 0.05 || (Math.abs(a - b) <= 0.05 && c > a + 0.05) ? [] : [at];
        }),
      );
    });
  }
  /** Where something is in the way of something else. */
  function faults(): Vec3[] {
    const { overflows, splits } = meetings(strands),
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
      pathsOf = (pipe: boolean) => lines.filter((l) => Item.of(item(l.links[0])).isFluid === pipe).map((l) => l.path),
      nodesOf = (pipe: boolean) => all.filter((n) => Item.of(item(n.links[0])).isFluid === pipe).map((n) => n.at);
    return [
      ...crossings(),
      ...curls(),
      ...hasty(),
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
    const keep = <T>(list: T[], those: T[]) => void list.splice(0, list.length, ...those),
      /** Those that go through a place with a fault. What comes through one belt counts once. */
      near = () =>
        strands.filter((l) => {
          const path = ways.get(l.id)?.path;
          return again.has(l) && siblings(l)[0] === l && path?.slice(1).some((q, i) => now.some((at) => reaches(path[i], q, at)));
        }),
      /** Take some of them away, and lay them again one after the other. */
      better = (list: Strand[]) => {
        const own = list.flatMap(siblings),
          old = { laid: [...laid], risers: [...risers], nodes: [...nodes], ways: own.map((l) => ways.get(l.id)!) };
        keep(laid, laid.filter((o) => !own.includes(o.link) || o.start)); // prettier-ignore
        keep(risers, risers.filter((o) => !own.includes(o.link) || o.start)); // prettier-ignore
        keep(nodes, nodes.filter((o) => !o.links.some((l) => own.includes(l)))); // prettier-ignore
        for (const l of own) ways.delete(l.id);
        for (const l of list) again.get(l)!();
        const then = faults();
        if (then.length < now.length) {
          now = then;
          return true;
        }
        (keep(laid, old.laid), keep(risers, old.risers), keep(nodes, old.nodes));
        own.forEach((l, i) => ways.set(l.id, old.ways[i]));
        return false;
      };
    let now = faults(),
      tried = new Set<Strand>(),
      n = 0;
    for (; n < tries && now.length; n++) {
      const next = near().find((l) => !tried.has(l));
      if (!next) break;
      tried.add(next);
      if (better([next])) tried = new Set([next]);
    }
    // Two that are in the way of each other: the one that came later goes first.
    for (let found = true; found && n < tries && now.length;) {
      const list = near();
      found = list.some((a, i) => list.slice(0, i).some((b) => n++ < tries && better([a, b])));
    }
    return now.length;
  }

  /** What a deck goes around: the outposts, also the two that it joins, and what is higher than it. It can go over a low blueprint if that is much shorter. */
  function deckAreas(l: Strand, low: number) {
    const { own, others: closed } = outpostsBy(l),
      // The whole deck stays out of an outpost.
      outposts = [...own, ...closed].map((a): Area => ({ ...a, beside: [DECK.wide / 2, ROOM] })),
      [high, rest] = [true, false].map((is) => boxes.filter((o) => o.max[1] > low - 2 === is).map((b): Area => ({ min: [b.min[0], b.min[2]], max: [b.max[0], b.max[2]] }))),
      strict = new Set([...outposts, ...high]);
    return { areas: [...outposts, ...high, ...rest], price: (a: Area) => (strict.has(a) ? AROUND : 1) };
  }
  /** The height of the lowest deck, above all openings. */
  function deckHeight(links: Strand[]) {
    const base = Math.max(0, ...links.flatMap((l) => [ends(l)!.from.at[1], ends(l)!.to.at[1]]));
    return Math.max(DECK.y, Math.ceil((base + 8) / 4) * 4);
  }
  /** The middle of a deck between its two ends. */
  function deckWay(links: Strand[], { at: p, out }: Stop, q: Stop, stands: Vec2[]): Vec2[] {
    const { wide } = DECK;
    return findWay({
      from: p,
      to: q.at,
      before: out,
      after: [-q.out[0], -q.out[1]],
      ...deckAreas(links[0], deckHeight(links)),
      clear: wide / 2,
      beside: [ROOM],
      corner: 16,
      others: stands.filter((g) => [p, q.at].every((e) => far([g, e]) > wide)).map(([x, z]) => ({ from: [x, 0, z], to: [x, 0, z], room: wide / 2 + 2, over: 1 })),
      grid: (v, away) => (away > 0 ? Math.ceil((v - 4) / 8) : Math.floor((v - 4) / 8)) * 8 + 4,
    }).map(([x, , z]): Vec2 => [x, z]);
  }
  /**
   * Where a resource line starts and ends. At an outpost, that is at one of its edges: the belts go there on the ground, and the line goes on from
   * there around all outposts. The edges are those with the shortest belts from opening to opening.
   */
  function gatesOf(from: string, to: string, links: Strand[], more: number): Span {
    const all = links.map((l) => ({ l, e: ends(l)! })),
      [{ l: l0, e: e0 }] = all,
      { own, others: closed } = outpostsBy(l0),
      // The ends at outposts so far.
      taken = gates.flatMap(({ p, q }, i) => [...(place.has(asks[i].from) ? [] : [p]), ...(place.has(asks[i].to) ? [] : [q])]),
      points = { from: all.map(({ l, e }) => front(l.from, e.from)), to: all.map(({ l, e }) => front(l.to, e.to)) },
      starts = place.has(from) ? [gate(from, e0.from, 0, [...own, ...closed], taken)] : gatesAround(from, points.from, closed, taken),
      stops = place.has(to) ? [gate(to, e0.to, more, [...own, ...closed], taken)] : gatesAround(to, points.to, closed, taken),
      straight = (list: Vec2[], s: Stop) => list.reduce((sum, p) => sum + far([p, s.at]), 0),
      known = new Map<Stop, number>(),
      /** How long the belts on the ground are at one end, around the blueprints. */
      ground = (side: "from" | "to", s: Stop) => {
        if (!known.has(s))
          known.set(
            s,
            points[side].reduce((sum, from, i) => {
              const way = findWay({
                from,
                to: s.at,
                before: all[i].e[side].out,
                levels: [all[i].e[side].at[1]],
                areas: solids,
                price: () => AROUND,
                clear: CLEAR,
                beside: BESIDE,
                corner: 4,
              });
              return sum + long3(way);
            }, 0),
          );
        return known.get(s)!;
      };
    let best: (Span & { v: number }) | undefined;
    // The straight way is never longer than the real one, thus most of them need no search.
    for (const { p, q, least } of starts
      .flatMap((p) => stops.map((q) => ({ p, q, least: straight(points.from, p) + straight(points.to, q) + all.length * far([p.at, q.at]) })))
      .sort((a, b) => a.least - b.least)) {
      if (best && least > best.v - 0.1) break;
      // A step that is smaller than the deck is not a corner. An end at an outpost only moves along its edge.
      const end: Stop = { ...q, at: [...q.at] };
      for (const k of [0, 1] as const) if (Math.abs(p.at[k] - q.at[k]) <= DECK.wide && ((place.has(from) && place.has(to)) || !q.out[k])) end.at[k] = p.at[k];
      const long = far(deckWay(links, p, end, [])),
        v = ground("from", p) + ground("to", q) + all.length * long;
      if (!best || v < best.v - 0.1) best = { p, q: end, long, v };
    }
    // At a blueprint, the deck starts a little in front of it. An outpost starts at its edge.
    const { p, q, long } = best!;
    return { p, q, long: long + [from, to].filter((id) => place.has(id)).length * ROOM };
  }
  function resourceLine(from: string, to: string, links: Strand[], stands: Vec2[], { p, q, long: way }: Span): ResourceLine | undefined {
    // What leaves one opening for the same place goes on one belt, and parts behind the deck: a connection with several belts, or several items.
    const lines: Strand[][] = [];
    for (const l of links) {
      const known = lines.find(([o]) => sameStart(l, o) && (l.of === o.of || l.item !== o.item));
      if (known) known.push(l);
      else lines.push([l]);
    }
    // What goes into one opening comes together in front of the deck, and needs only one belt from there on.
    for (let i = 0; i < lines.length; i++) {
      const [l] = lines[i],
        joins = ([o]: Strand[]) => sameEnd(l, o) && !special(o) && !headers.has(o.id);
      if (lines[i].length > 1 || Item.of(l.item).isFluid || !joins(lines[i])) continue;
      for (let k = lines.length - 1; k > i; k--) if (lines[k].length === 1 && joins(lines[k])) lines[i].push(...lines.splice(k, 1)[0]);
    }
    const apart = lines.some((l) => l.length > 1),
      { wide } = DECK,
      // A splitter is 4 m wide, thus only two fit side by side behind the lifts. The other belts go on one more deck.
      each = apart ? 2 : 3,
      decks = Math.ceil(lines.length / each),
      // One belt or pipe is in the middle of its deck, and two are at the sides.
      sides = (deck: number) => DECK.lanes[Math.min(each, lines.length - each * deck) - 1];
    // The space between two blueprints. From or to an outpost, it is the way from edge to edge.
    const [a, b] = [area(from), area(to)],
      space2 = place.has(from) && place.has(to) ? [0, 1].reduce((sum, k) => sum + Math.max(0, a[k][0] - b[k][1], b[k][0] - a[k][1]), 0) : way;
    if (far([p.at, q.at]) < LEAST || (space2 < FAR && !links.some((l) => l.way === "resource"))) return;
    const low0 = deckHeight(links),
      path = deckWay(links, p, q, stands),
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
    const parts = (l: Vec2[], by = wide / 2) => l.slice(1).map((e, i) => [0, 1].map((k) => [Math.min(e[k], l[i][k]) - by, Math.max(e[k], l[i][k]) + by])),
      // The lifts of each higher deck stand farther beyond the end of the lowest one, and its belts go there.
      longer = path.map((p, i): Vec2 => {
        const next = path[i ? i - 1 : 1],
          by = 6 * (decks - 1);
        return i && i < path.length - 1 ? p : [p[0] + Math.sign(p[0] - next[0]) * by, p[1] + Math.sign(p[1] - next[1]) * by];
      }),
      mine = parts(longer);
    const cross = (list: number[][][]) => list.some((a) => mine.some((b) => [0, 1].every((k) => a[k][0] < b[k][1] && b[k][0] < a[k][1]))),
      // The lifts of another resource line go from the ground to its deck, thus a deck can't be lower there.
      lifts = (o: ResourceLine) => o.links.flatMap((id) => ways.get(id)!.lifts.map(({ x, z }) => [[x - 1, x + 1], [z - 1, z + 1]])), // prettier-ignore
      // A belt can go on beyond the end of its deck, to its lift.
      lanes = (o: ResourceLine) => o.links.flatMap((id) => (ways.has(id) ? parts(ways.get(id)!.main.map(([x, , z]): Vec2 => [x, z]), 1) : [])), // prettier-ignore
      // The hypertube on the top deck needs the room of one more.
      above = (o: ResourceLine) => o.y + (o.decks + 1) * DECK.up;
    let y = low0;
    for (let hit; (hit = resourceLines.find((o) => y < above(o) && ((o.y < y + (decks + 1) * DECK.up && cross([...parts(o.path), ...lanes(o)])) || cross(lifts(o)))));)
      y = above(hit);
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
    const lands: (() => void)[] = [],
      // The straight ways to the line along the rows. No lift stands in them, or the others would have to go around it.
      straight = links.flatMap((l): Other[] => {
        const h = headers.get(l.id);
        if (!h) return [];
        const y = ends(l)!.to.at[1],
          k = h.out[0] ? 0 : 1,
          [from, to] = [h.entry, [...h.entry] as Vec2];
        to[k] = h.out[k] * Math.max(h.out[k] * from[k], h.out[k] * q.at[k] + DECK.wide / 2);
        return [{ from: [from[0], y, from[1]], to: [to[0], y, to[1]], room: Item.of(l.item).isFluid ? 1.3 : 2, over: 1.6 }];
      });
    lines.forEach((every, i) => {
      const [l] = every,
        e = ends(l)!,
        /** They come together in front of the deck. Otherwise, more than one belt parts behind it. */
        merges = every.length > 1 && !sameStart(l, every[1]),
        deck = Math.floor(i / each),
        top = y + deck * DECK.up + 1,
        // What shares an opening with it is in the way of a lift too, because the lift can't stand on that belt.
        near = [
          ...others(l),
          ...trunk(l),
          ...straight,
          ...turns.filter((o) => o.link !== l && !joined(l, o.link)),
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
        // A little beyond the end comes first, because the belts of a lower deck are on the other side. The places between come last, for many pipes.
        const all = [0, -3, -6, 3, 6, 9, 12, 15, 18, -9, -12, -15, 21, 24, 27, 30, 33, 36, 39, 42, 1.5, -1.5, 4.5, -4.5, 7.5, 10.5].filter(
          (by) => by < far([a, b]) / 2 && parts(by) && !near.some((o) => lifted(o, toward(a, b, by), bottom, top)),
        );
        // Not in a blueprint, and not between the lines in front of a stack.
        return all.find((by) => ((p) => !boxes.some((o) => [0, 1].every((k) => p[k] > o.min[k * 2] - 1 && p[k] < o.max[k * 2] + 1)))(toward(a, b, by))) ?? all[0];
      };
      // The lane with the lifts nearest to the ends of the deck. Two lifts side by side are easy to build.
      const choices = free[deck].map((side) => {
          const lane = beside(path, side),
            [first, last] = [
              stand(lane[0], lane[1], e.from.at[1], merges ? p.out : undefined),
              stand(lane.at(-1)!, lane.at(-2)!, e.to.at[1], every.length > 1 && !merges && !headers.has(l.id) ? q.out : undefined),
            ];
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
        foot: Vec3 = [s[0], e.from.at[1], s[1]],
        up = merges ? [foot] : [e.from.at, ...walk(l, front(l.from, e.from), s, [e.from.at[1], e.from.at[1]], e.from.out)],
        onDeck = lane.map(([x, z]): Vec3 => [x, top, z]),
        feet: Vec3[] = [foot, [t[0], e.to.at[1], t[1]]],
        /** Where the merger stands, on the side of the blueprints. */
        meet: Vec2 = [s[0] - p.out[0] * PART, s[1] - p.out[1] * PART],
        // The splitter stands beside the lift, on the side of the blueprint.
        header = headers.get(l.id),
        parts = every.length > 1 && !merges && !header,
        part: Vec2 = parts ? [t[0] - q.out[0] * PART, t[1] - q.out[1] * PART] : t,
        low = feet[1][1];
      if (merges) for (const o of every) lay(o, [[meet[0], foot[1], meet[1]], foot], true);
      if (parts) for (const o of every) lay(o, [feet[1], [part[0], low, part[1]]], true);
      // The next lift of the belt can't stand right beside the one from the deck.
      else nodes.push({ links: [], at: feet[1], merges: false });
      for (const o of laid) if (o.link === l) o.start = true;
      /** The way from the deck to the opening, where all of them are on one belt. */
      let after: Vec3[] | undefined;
      const land = (o: Strand) => {
        if (merges) {
          if (!after) {
            after = [e.to.at, ...walk(l, front(l.to, e.to, Infinity, ahead(l, e.to)), t, [e.to.at[1], low], e.to.out, undefined, true)].reverse();
            for (const { x, z, from, to } of wayOf(after).lifts) risers.push({ link: l, from: [x, from, z], to: [x, to, z], start: true });
            for (const part of laid) if (part.link === l) part.start = true;
          }
          const { from } = ends(o)!,
            rise = [from.at, ...walk(o, front(o.from, from), meet, [from.at[1], foot[1]], from.out, p.out), foot];
          put(o, wayOf([...rise, ...onDeck, ...after], built));
          for (const { x, z, from, to } of wayOf(rise).lifts) risers.push({ link: o, from: [x, from, z], to: [x, to, z] });
          return;
        }
        if (header) {
          const down = walk(o, header.entry, t, [e.to.at[1], low], header.out, undefined, true).reverse();
          for (const s of every) put(s, wayOf([...up, ...onDeck, ...down, ...headers.get(s.id)!.tail], built));
          for (const { x, z, from, to } of wayOf(down).lifts) risers.push({ link: o, from: [x, from, z], to: [x, to, z] });
          return;
        }
        const { to } = ends(o)!,
          y = to.at[1],
          first = front(o.to, to, Infinity, ahead(o, to)),
          peak = summit(o, first, to),
          // The way down goes from the opening to the deck, thus the last part turns around.
          down: Vec3[] = [
            to.at,
            ...(raised(o)
              ? [...drop(first, peak, y).reverse(), ...walk(o, peak, part, [y + ABOVE, low], undefined, parts ? q.out : undefined, true)]
              : walk(o, first, part, [y, low], to.out, parts ? q.out : undefined, true)),
            ...(parts ? [feet[1]] : []),
          ].reverse();
        put(o, wayOf([...up, ...onDeck, ...down], built));
        if (parts) for (const { x, z, from, to } of wayOf(down).lifts) risers.push({ link: o, from: [x, from, z], to: [x, to, z] });
      };
      for (const o of every) {
        lay(o, onDeck, true);
        feet.forEach((from, k) => {
          const to = k ? onDeck.at(-1)! : onDeck[0];
          lay(o, [from, to], true);
          risers.push({ link: o, from, to, start: true });
        });
        if (!header || o === l) lands.push(() => land(o));
        again.set(o, () => land(o));
      }
    });
    // All lifts have their places first, and then the belts go around them.
    for (const go of lands) go();
    return built;
  }
}
