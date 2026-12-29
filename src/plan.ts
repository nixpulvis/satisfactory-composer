// A plan: blueprints at their places, and the connections between them. It does not know about the page or the 3D view.
import type { Blueprint } from "satisfactory-blueprint-viewer/blueprint";
import {
  BELTS,
  MOST_CLOCK,
  PIPES,
  RECIPES,
  copiesOf,
  isFluid,
  itemName,
  markFor,
  number,
  piecePower,
  sinkPoints,
  solve,
  unit,
  type Piece,
  type Port,
  type Solution,
} from "satisfactory-blueprint-viewer/plan";
import { mineOf } from "./mines.ts";
import { isSink, sunkAt, whyNotSunk } from "./sinks.ts";
import { sizeOf, space } from "./stack.ts";
import type { Vec3 } from "./router.ts";
import { bundlesAt, outpostOf, shownAs, tradeOf, type Bundle, type Level } from "./outposts.ts";

/** A blueprint that a person can use in a plan. */
export interface Source {
  key: string;
  name: string;
  blueprint: Blueprint;
  piece: Piece;
  /** The mark of all belts and pipes in the file that a person builds it from, if the blueprint here has others. */
  built?: number;
}
export interface Place {
  id: string;
  /** The key of its source. */
  source: string;
  /** The middle of its first copy on the ground, and its height. */
  x: number;
  y: number;
  z: number;
  /** Quarter turns. */
  turn: number;
  /** Only for a mine: the row sends its items out at its other end. The page finds which end is better. */
  back?: boolean;
  /**
   * How its copies stand. The columns follow from the number of copies. Without it, all are in one row on the ground. auto is a choice of the
   * page, which a new layout can change.
   */
  stack?: { rows: number; floors: number; auto?: boolean };
  /** How many copies the fastest belt or pipe can serve, by the id of the opening, where it can't serve all. The page works it out. */
  most?: Record<string, number>;
  limit?: number;
  /** Only for a mine: its highest clock speed, 1 for 100%. Without it, a mine goes faster than 100% only if its nodes are not enough. */
  clock?: number;
  /** What it must make. auto is a goal of the page itself, for a blueprint that feeds nothing. It goes away when the person connects it. */
  goal?: { item: string; rate: number; auto?: boolean };
  /** The corner of its card in the graph. */
  node?: [x: number, y: number];
  /** The outpost that it is in. */
  in?: string;
}
export interface Outpost {
  id: string;
  name: string;
  in?: string;
  node?: [x: number, y: number];
  /** The cards in it have their places. */
  drawn?: boolean;
}
export interface Joint {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
  item: string;
  /** How it goes. Without this, the page takes a utility line for a mine or an outpost that is far away. */
  way?: "belt" | "utility";
}
export interface Plan {
  places: Place[];
  links: Joint[];
  outposts?: Outpost[];
  /** The blueprints have their places, and stay there. Without this, the page puts all of them in order: at first, and when the person asks for it. */
  manual?: boolean;
  /** The same for the cards of the graph. */
  drawn?: boolean;
  /** How far apart the page puts the blueprints: a step of SPREAD in arrange.ts. Without it, the middle one. */
  spread?: number;
}
export type Sources = Map<string, Source>;

export const GRID = 8,
  /** The free space between two columns, and between two rows. */
  AISLE = 16,
  GAP = 8,
  /** The mines are far from the factory, one after the other. */
  AWAY = 120;

export const newId = (used: { id: string }[]) => {
  let n = used.length + 1;
  while (used.some((u) => u.id === "p" + n)) n++;
  return "p" + n;
};

export interface Result extends Solution {
  /** The copies of each place, and their speed. */
  copies: Record<string, { copies: number; speed: number }>;
  power: number;
  machines: number;
  /** The machines of each place, with the power that they need, and the power that its generators make. */
  load: Record<string, { power: number; makes: number; machines: number }>;
  /** sink is an item that can go to a sink, and then the problem is gone. */
  problems: { place?: string; text: string; sink?: string; tight?: boolean }[];
}

/** How fast a place can go. Only mines go faster than 100%. */
const mostClock = (p: Place) => (mineOf(p.source) ? (p.clock ?? (p.limit === undefined ? 1 : MOST_CLOCK)) : 1);
/** The copies to build for a run, and the speed of each. All nodes that the person has come first, and then the clock speed. */
function sizeFor(p: Place, run: number): Result["copies"][string] {
  const clock = mostClock(p),
    usual = copiesOf(run);
  if (clock === 1 || !usual.copies) return usual;
  const copies = p.limit === undefined ? copiesOf(run / clock).copies : Math.min(usual.copies, Math.max(1, Math.ceil(p.limit)));
  return { copies, speed: run / copies };
}

export function work(plan: Plan, sources: Sources): Result {
  const places = plan.places.filter((p) => sources.has(p.source)),
    of = (id: string) => sources.get(plan.places.find((p) => p.id === id)!.source)!,
    back = goesAround(plan, sources),
    early = goesFirst(plan, sources),
    fresh = (l: Joint) => plan.links.some((q) => q.to === l.to && q.item === l.item && !back.has(q.id)),
    s = solve(
      places.map((p) => ({
        id: p.id,
        piece: sources.get(p.source)!.piece,
        limit: p.limit === undefined ? undefined : p.limit * mostClock(p),
        goal: p.goal,
        // What comes back is not enough. If nothing else brings the item, the rest comes from outside the plan.
        open: plan.links.filter((l) => l.to === p.id && comesBack(plan, sources, l) && !fresh(l)).map((l) => l.item),
      })),
      plan.links.map((l) => ({ ...l, first: early.has(l.id) })),
    ),
    copies = Object.fromEntries(places.map((p) => [p.id, sizeFor(p, s.runs[p.id])])),
    load: Result["load"] = {},
    problems: Result["problems"] = [];
  let power = 0,
    machines = 0;
  for (const p of places) {
    const { copies: n, speed } = copies[p.id],
      { piece, name } = of(p.id);
    load[p.id] = { power: n * piecePower(piece, speed), makes: n * speed * piece.makes, machines: n * piece.machines.reduce((a, g) => a + g.count, 0) };
    power += load[p.id].power;
    machines += load[p.id].machines;
    if (p.goal && s.reached[p.id] < 0.999 && (!p.goal.auto || places.some((q) => q.limit && comesAfter(plan, q.id, p.id)))) {
      const can = s.reached[p.id] * p.goal.rate;
      problems.push({ place: p.id, text: `${name} makes only ${number(can)} of ${number(p.goal.rate)} ${itemName(p.goal.item)}/min, because of a limit.` });
    }
  }
  for (const p of places) {
    const { piece, name } = of(p.id),
      left = s.spare[p.id],
      made = Object.keys(piece.net).filter((i) => piece.net[i] > 0),
      inLoop = plan.links.some((l) => l.to === p.id && comesAfter(plan, p.id, l.from));
    if (p.goal?.auto && inLoop && s.reached[p.id] < 0.001 && !places.some((q) => q.limit === 0))
      problems.push({ place: p.id, text: `${name} is in a loop that uses more than it makes, so it can't run. Connect another source for one of its inputs.` });
    // A machine with two products stops when one of them has no place to go.
    for (const i of made) {
      if (made.length < 2 || i === p.goal?.item || !(left[i] > 0.01) || !plan.links.some((l) => l.from === p.id && l.item === i)) continue;
      const other = made.find((q) => q !== i && !(left[q] > 0.01));
      problems.push({
        place: p.id,
        text:
          `${name} has ${number(left[i])}${unit(i)} of ${itemName(i)} left over. It stops when that ${isFluid(i) ? "pipe" : "belt"} is full, so ${sinkPoints(i) ? "sink" : "use"} the rest` +
          (other ? `, or get some of the ${itemName(other)} from another blueprint.` : ".") +
          (sinkPoints(i) ? "" : " " + whyNotSunk(i)),
        ...(sinkPoints(i) && { sink: i }),
      });
    }
  }
  // All connections at one opening share its belt, and so do the copies. It gets the mark that it needs. If the fastest one is not enough, the
  // copies stand in more rows, thus only what is too much for one copy is a problem.
  for (const p of places) {
    delete p.most;
    for (const port of of(p.id).piece.ports) {
      const rate = rateAt(plan, p, of(p.id), port, { copies, flows: s.flows });
      if (markFor(rate, port.pipe)) continue;
      const each = rate / copies[p.id].copies,
        most = Math.floor((port.pipe ? PIPES : BELTS).at(-1)! / each + 1e-6);
      p.most = { ...(p.most ?? {}), [port.id]: most };
      if (most) continue;
      const item = itemAt(plan, p, of(p.id), port)!;
      problems.push({
        place: p.id,
        text: `${number(each)}${unit(item)} of ${itemName(item)} go ${port.out ? "out of" : "into"} one ${of(p.id).name}. No ${port.pipe ? "pipe" : "belt"} is fast enough for that.`,
      });
    }
  }
  for (const [a, b] of overlaps(boxesOf(plan, sources, copies)))
    problems.push({ place: a.p.id, text: `${of(a.p.id).name} and ${of(b.p.id).name} stand in the same space. One of them must move.`, tight: true });
  return { ...s, copies, power, machines, load, problems };
}

export { number, unit };

/** The place on the grid of the game: the edges of the blueprint are on the lines of the foundations. */
export function snap(p: Place, s: Source) {
  const { w, l } = sizeOf(s),
    [a, b] = p.turn % 2 ? [l, w] : [w, l],
    to = (v: number, size: number) => Math.round((v - size / 2) / GRID) * GRID + size / 2;
  p.x = to(p.x, a);
  p.z = to(p.z, b);
  return p;
}

const canCarry = (port: Port, item: string) => port.pipe === isFluid(item) && (!port.items.length || port.items.includes(item));
/** The opening for an item. An opening that has the same item comes first, then a free one, and best the one whose belts are made for it. */
export function portFor(plan: Plan, place: Place, s: Source, item: string, out: boolean): Port | undefined {
  const ports = s.piece.ports.filter((q) => q.out === out && canCarry(q, item)),
    at = (q: Port) => plan.links.filter((l) => (out ? l.from === place.id && l.fromPort === q.id : l.to === place.id && l.toPort === q.id));
  return ports.find((q) => at(q).some((l) => l.item === item)) ?? ports.find((q) => !at(q).length && q.items[0] === item) ?? ports.find((q) => !at(q).length) ?? ports[0];
}
/** Join each connection again whose opening is not there any more, because the blueprint has a new version. It goes to the opening for its item. */
export function mendLinks(plan: Plan, sources: Sources) {
  const end = (id: string, port: string, item: string, out: boolean) => {
    const p = plan.places.find((q) => q.id === id),
      s = p && sources.get(p.source);
    return !s || s.piece.ports.some((q) => q.out === out && q.id === port) ? port : (portFor(plan, p, s, item, out)?.id ?? port);
  };
  for (const l of plan.links) {
    l.fromPort = end(l.from, l.fromPort, l.item, true);
    l.toPort = end(l.to, l.toPort, l.item, false);
  }
}
/** If something can come in: the blueprint needs it, or a sink takes it. */
export const takes = (s: Source, item: string) => s.piece.net[item] < 0 || (isSink(s) && sinkPoints(item) > 0);
/** The items that can go from one opening to the other. */
export function common(a: Source, from: Port, b: Source, to: Port): string[] {
  return Object.keys(a.piece.net).filter((i) => a.piece.net[i] > 0 && takes(b, i) && canCarry(from, i) && canCarry(to, i));
}
/** The item at an opening in this plan. Without a connection, it is one that no connection brings to another opening. */
export function itemAt(plan: Plan, p: Place, s: Source, port: Port): string | undefined {
  const joined = (q: Port) => linksAt(plan, p, q)[0]?.item,
    others = s.piece.ports.filter((q) => q !== port && q.out === port.out && q.items.length > 1);
  if (joined(port) || port.items.length < 2) return joined(port) ?? port.items[0];
  const used = others.map(joined),
    left = port.items.filter((i) => !used.includes(i)),
    free = others.filter((q) => !joined(q));
  // The belts of another opening can be made for an item, and then it stays there.
  return left.find((i) => i === port.items[0]) ?? left.find((i) => !free.some((q) => q.items[0] === i)) ?? left[0];
}
/** How much goes through an opening of all copies together. Openings with the same item share it. */
export function rateAt(plan: Plan, p: Place, s: Source, port: Port, { copies, flows }: Pick<Result, "copies" | "flows">): number {
  const item = itemAt(plan, p, s, port),
    links = linksAt(plan, p, port),
    same = s.piece.ports.filter((q) => q.out === port.out && itemAt(plan, p, s, q) === item),
    used = same.filter((q) => linksAt(plan, p, q).length);
  if (!item || (used.length && !links.length)) return 0;
  const all = Math.abs(s.piece.net[item] ?? 0) * copies[p.id].copies * copies[p.id].speed;
  return Math.max(
    all / (used.length || same.length),
    links.reduce((sum, l) => sum + (flows[l.id] ?? 0), 0),
  );
}
const linksAt = (plan: Plan, p: Place, port: Port) => plan.links.filter((l) => (port.out ? l.from === p.id && l.fromPort === port.id : l.to === p.id && l.toPort === port.id));
/** Join two places. The result is what is wrong, or nothing. */
export function connect(plan: Plan, sources: Sources, from: Place, to: Place, item: string, ports: { from?: Port; to?: Port } = {}): string | undefined {
  const [a, b] = [from, to].map((p) => sources.get(p.source)!),
    out = ports.from ?? portFor(plan, from, a, item, true),
    into = ports.to ?? portFor(plan, to, b, item, false);
  if (isSink(b) && !sinkPoints(item)) return whyNotSunk(item);
  if (!out) return `${a.name} has no opening where ${itemName(item)} comes out.`;
  if (!into) return `${b.name} has no opening that takes ${itemName(item)}.`;
  plan.links = plan.links.filter((l) => !(l.from === from.id && l.to === to.id && l.item === item));
  plan.links.push({ id: newId(plan.links), from: from.id, fromPort: out.id, to: to.id, toPort: into.id, item });
}

/** What a blueprint is for: the first product of one of its machines that it does not use itself. */
export function mainItem({ piece: { machines, net } }: Source): string | undefined {
  return machines.map((g) => RECIPES[g.recipe].out[0][0]).find((i) => net[i] > 0) ?? Object.keys(net).find((i) => net[i] > 0);
}
/**
 * Each blueprint that feeds nothing has work of its own: one copy, until the person says how much it should make. It then keeps that work. A limit
 * makes nothing larger, because then one change would change the whole factory (useAll).
 */
export function giveWork(plan: Plan, sources: Sources) {
  const old = new Map(plan.places.map((p) => [p.id, p.goal])),
    /** What the page chose before, if the blueprint still makes it. */
    workOf = (p: Place, s: Source, item: string): Place["goal"] => {
      const was = old.get(p.id);
      return was?.auto && was.item === item ? was : { item, rate: s.piece.net[item], auto: true };
    };
  for (const p of plan.places) {
    const s = sources.get(p.source),
      item = s && mainItem(s),
      // What only comes back, such as water, is not what the blueprint is for.
      // A sink takes only what is left, thus it gives no work.
      feeds = plan.links.some((l) => l.from === p.id && !comesBack(plan, sources, l) && !toSink(plan, sources, l));
    if (p.goal && !p.goal.auto) continue;
    delete p.goal;
    if (item && !feeds) p.goal = workOf(p, s, item);
  }
  // In a loop, each blueprint feeds another one. The first one that has no goal behind it is then the end.
  for (const p of plan.places) {
    const s = sources.get(p.source),
      item = s && mainItem(s);
    if (item && !plan.places.some((q) => q.goal && comesAfter(plan, p.id, q.id))) p.goal = workOf(p, s, item);
  }
}
/** How much larger all that comes after a place with a limit can be, until it uses all of it. Without a value, the place is in use, or the person chose what to make. */
export function restOf(plan: Plan, { runs }: Pick<Result, "runs">, { id, limit }: Place): number | undefined {
  const ends = plan.places.filter((p) => p.goal && comesAfter(plan, id, p.id));
  if (limit && runs[id] > 1e-6 && runs[id] < limit * 0.999 && ends.every((p) => p.goal!.auto)) return limit / runs[id];
}
/** Make as much as a place with a limit permits. All that it feeds grows by the same part. */
export function useAll(plan: Plan, result: Pick<Result, "runs">, place: Place) {
  const by = restOf(plan, result, place);
  if (by) for (const p of plan.places) if (p.goal && comesAfter(plan, place.id, p.id)) p.goal.rate = Math.floor(p.goal.rate * by * 1e4 + 1e-3) / 1e4;
}

/** The places that only feed this one, directly or through others. A place with a goal of the person has a use of its own. */
export function onlyFor(plan: Plan, sources: Sources, id: string): Place[] {
  const gone = new Set([id]);
  for (let more = true; more;) {
    more = false;
    for (const p of plan.places) {
      const to = plan.links.filter((l) => l.from === p.id && !comesBack(plan, sources, l) && !toSink(plan, sources, l));
      if (gone.has(p.id) || !to.length || (p.goal && !p.goal.auto) || !to.every((l) => gone.has(l.to))) continue;
      gone.add(p.id);
      more = true;
    }
  }
  return plan.places.filter((p) => p.id !== id && gone.has(p.id));
}
export function remove(plan: Plan, ids: string[]) {
  plan.places = plan.places.filter((p) => !ids.includes(p.id));
  plan.links = plan.links.filter((l) => !ids.includes(l.from) && !ids.includes(l.to));
}

/** Put a new place beside another one, where nothing else is. side is -1 for before it, and 1 for after it. A new mine is in front of the factory. */
export function beside(plan: Plan, sources: Sources, copies: Result["copies"], p: Place, near: Place, side: -1 | 1) {
  const s = sources.get(p.source)!,
    n = (q: Place) => copies[q.id]?.copies ?? 1,
    b = space(near, sources.get(near.source)!, n(near)),
    { w, l } = sizeOf(s),
    left = mineOf(p.source)
      ? Math.min(b.min[0], ...plan.places.filter((q) => q.in === p.in && !mineOf(q.source)).map((q) => space(q, sources.get(q.source)!, n(q)).min[0])) - AWAY
      : b.min[0] - AISLE;
  Object.assign(p, { turn: 0, y: near.y, x: side < 0 ? left - w * Math.max(1, n(p)) + w / 2 : b.max[0] + AISLE + w / 2, z: b.min[2] + l / 2 });
  snap(p, s);
  toFree(plan, sources, copies, p);
}
/** Move a new place to the front until it stands in nothing else. */
export function toFree(plan: Plan, sources: Sources, copies: Result["copies"], p: Place) {
  const s = sources.get(p.source)!,
    n = (q: Place) => copies[q.id]?.copies ?? 1,
    others = plan.places.filter((q) => q !== p).map((q) => space(q, sources.get(q.source)!, n(q)));
  for (let i = 0; i < 500; i++) {
    const a = space(p, s, n(p));
    if (!others.some((o) => [0, 1, 2].every((k) => a.min[k] < o.max[k] - 0.1 && o.min[k] < a.max[k] - 0.1))) return;
    p.z += GRID;
  }
}

interface Box {
  min: Vec3;
  max: Vec3;
  p: Place;
}
const boxesOf = (plan: Plan, sources: Sources, copies: Result["copies"]): Box[] =>
  plan.places.flatMap((p) => (sources.has(p.source) ? [{ p, ...space(p, sources.get(p.source)!, copies[p.id].copies) }] : []));
/** The pairs that stand in each other. */
const overlaps = (boxes: Box[]) =>
  boxes.flatMap((a, i) => boxes.slice(i + 1).flatMap((b) => ([0, 1, 2].every((k) => a.min[k] < b.max[k] - 0.1 && b.min[k] < a.max[k] - 0.1) ? [[a, b] as const] : [])));

/**
 * Move blueprints away from the ones that they stand in. All that is behind a blueprint moves with it, so that the person's order stays, and
 * nothing comes into the space of another one. If before has the old spaces, only those that grew since then make room.
 */
export function makeRoom(plan: Plan, sources: Sources, copies: Result["copies"], before?: Spaces) {
  const boxes = boxesOf(plan, sources, copies),
    grown = new Set(
      boxes.filter((b) => {
        const old = before?.get(b.p.id);
        // A turn makes nothing larger. The person chose it, and can turn it back.
        return old && old.turn === b.p.turn && [0, 1, 2].some((k) => sizeIn(b, k) > sizeIn(old, k) + 0.1);
      }),
    );
  for (;;) {
    const pair = overlaps(boxes).find((q) => !before || q.some((b) => grown.has(b)));
    if (!pair) return;
    // To the right, or to the front: the one that needs fewer metres.
    const [move] = [0, 2]
      .map((k) => {
        const [a, b] = [...pair].sort((p, q) => p.min[k] - q.min[k]);
        return { k, a, from: b.min[k], by: Math.ceil((a.max[k] + (k ? GAP : AISLE) - b.min[k]) / GRID) * GRID };
      })
      .sort((p, q) => p.by - q.by);
    for (const b of boxes) {
      if (b === move.a || b.min[move.k] < move.from) continue;
      b.p[move.k ? "z" : "x"] += move.by;
      b.min[move.k] += move.by;
      b.max[move.k] += move.by;
    }
  }
}
type Space = Pick<Box, "min" | "max">;
type Spaces = Map<string, Space & { turn: number }>;
const sizeIn = ({ min, max }: Space, k: number) => max[k] - min[k];
/** The space of each place, for makeRoom. */
export const spacesOf = (plan: Plan, sources: Sources, copies: Result["copies"]): Spaces =>
  new Map(boxesOf(plan, sources, copies).map(({ p, min, max }) => [p.id, { min, max, turn: p.turn }]));

/** The blueprints that make an item, with the best one first: it makes that item and little else, and it is the largest. */
export function makersOf(item: string, sources: Iterable<Source>): Source[] {
  return [...sources]
    .filter((s) => s.piece.net[item] > 0)
    .sort((a, b) => {
      const extra = (s: Source) => Object.values(s.piece.net).filter((v) => v > 0).length;
      return extra(a) - extra(b) || b.piece.net[item] - a.piece.net[item];
    });
}

/** Add blueprints for all that a place needs, and for what those need, if there is one. A blueprint that is in the plan already is used again. */
export function fill(plan: Plan, sources: Sources, start: Place, choose: (item: string) => Source | undefined) {
  const todo = [start],
    done = new Set<string>();
  while (todo.length) {
    const p = todo.shift()!;
    if (done.has(p.id)) continue;
    done.add(p.id);
    for (const [item, v] of Object.entries(sources.get(p.source)!.piece.net)) {
      if (v >= 0 || plan.links.some((l) => l.to === p.id && l.item === item)) continue;
      // One that comes after this place gives something back, such as water. It is the last choice, and the rest then comes from outside.
      const makers = plan.places.filter((q) => q.id !== p.id && (sources.get(q.source)?.piece.net[item] ?? 0) > 0);
      let from = makers.find((q) => !comesAfter(plan, p.id, q.id)) ?? makers[0];
      if (!from) {
        const s = choose(item);
        if (!s) continue;
        from = { id: newId(plan.places), source: s.key, x: p.x, y: p.y, z: p.z, turn: p.turn, ...(p.in && { in: p.in }) };
        plan.places.push(from);
      }
      if (!connect(plan, sources, from, p, item)) todo.push(from);
    }
  }
  // What a machine makes beside its product stops it when nothing takes it. Thus it goes to a place that needs it, and there it goes in first.
  for (const p of plan.places) {
    if (!done.has(p.id)) continue;
    const s = sources.get(p.source)!;
    for (const [item, v] of Object.entries(s.piece.net)) {
      if (v <= 0 || item === mainItem(s) || plan.links.some((l) => l.from === p.id && l.item === item && !toSink(plan, sources, l))) continue;
      const to = plan.places.find((q) => q !== p && done.has(q.id) && (sources.get(q.source)!.piece.net[item] ?? 0) < 0);
      if (to) connect(plan, sources, p, to, item);
    }
  }
}
/** A connection that takes what is left over. */
export const toSink = (plan: Plan, sources: Sources, l: Joint) => isSink(sources.get(plan.places.find((p) => p.id === l.to)?.source ?? ""));
/** A connection that brings back what a machine only has left, such as the water of aluminum scrap. */
function comesBack(plan: Plan, sources: Sources, l: Joint) {
  const { machines } = sources.get(plan.places.find((p) => p.id === l.from)!.source)!.piece,
    // The first product of a recipe is what it is for.
    main = machines.some((g) => RECIPES[g.recipe].out[0][0] === l.item);
  return !main && comesAfter(plan, l.to, l.from);
}
/** The connections that go in before others with the same item: what comes back, and what a machine only has left beside its product. */
export function goesFirst(plan: Plan, sources: Sources): Set<string> {
  const back = goesAround(plan, sources),
    main = (l: Joint) => mainItem(sources.get(plan.places.find((p) => p.id === l.from)!.source)!) === l.item;
  return new Set([
    ...back,
    ...plan.links.filter((l) => !main(l) && !toSink(plan, sources, l) && plan.links.some((q) => q.to === l.to && q.item === l.item && !back.has(q.id) && main(q))).map((l) => l.id),
  ]);
}
/** The connections that close a loop, where another one brings the same item from outside the loop, or where they bring back what is left. */
export function goesAround(plan: Plan, sources: Sources): Set<string> {
  const loop = plan.links.filter((l) => comesAfter(plan, l.to, l.from));
  return new Set(loop.filter((l) => comesBack(plan, sources, l) || plan.links.some((q) => q.to === l.to && q.item === l.item && !loop.includes(q))).map((l) => l.id));
}
function comesAfter(plan: Plan, from: string, id: string, seen = new Set<string>()): boolean {
  if (from === id) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return plan.links.some((l) => l.from === from && comesAfter(plan, l.to, id, seen));
}

/** What shows at a level, in columns: from the last part to the ore. */
function columnsOf(ids: string[], links: { from: string; to: string }[], last: (id: string) => boolean = () => false): string[][] {
  const column = new Map<string, number>(),
    to = new Map(ids.map((id) => [id, [...new Set(links.filter((l) => l.from === id && l.to !== id && ids.includes(l.to)).map((l) => l.to))]])),
    // The way that goes to where it came from is the one that closes a loop. It does not count for the columns.
    way = new Set<string>(),
    done = new Set<string>(),
    open = (id: string) => {
      if (done.has(id)) return;
      way.add(id);
      to.set(
        id,
        to.get(id)!.filter((q) => {
          if (!way.has(q)) open(q);
          return !way.has(q);
        }),
      );
      way.delete(id);
      done.add(id);
    },
    steps = (id: string): number => {
      if (!column.has(id)) column.set(id, Math.max(0, ...to.get(id)!.map((q) => 1 + steps(q))));
      return column.get(id)!;
    };
  // From the start of the factory, so that the loop breaks where it comes back.
  for (const id of ids) if (!links.some((l) => l.to === id && ids.includes(l.from))) open(id);
  ids.forEach(open);
  ids.forEach(steps);
  const end = Math.max(0, ...ids.filter((id) => !last(id)).map((id) => column.get(id)! + 1));
  for (const id of ids) if (last(id)) column.set(id, end);
  return Array.from({ length: Math.max(0, ...column.values()) + 1 }, (_, c) => ids.filter((id) => column.get(id) === c));
}
/** Things in their columns, each one near those that it joins, in the order in which the connections cross least. */
export function inOrder(
  ids: string[],
  links: { from: string; to: string }[],
  size: (id: string) => number,
  gap: number,
  put: (id: string, column: number, start: number) => void,
  last?: (id: string) => boolean,
  /** The space for a connection that goes past a column. Without it, there is none. */
  pass?: number,
) {
  const columns = columnsOf(ids, links, last),
    at = new Map(columns.flatMap((l, c) => l.map((id): [string, number] => [id, c]))),
    // Each connection between two columns that are side by side.
    steps: [left: string, right: string][] = [];
  for (const { from, to } of links) {
    const [a, b] = [at.get(from), at.get(to)];
    if (a === undefined || b === undefined || a <= b) continue;
    let left = from;
    for (let c = a - 1; c > b && pass !== undefined; c--) {
      const id = ["past", from, to, c].join(" ");
      if (!at.has(id)) (at.set(id, c), columns[c].push(id));
      steps.push([left, id]);
      left = id;
    }
    steps.push([left, to]);
  }
  const place = () => new Map(columns.flatMap((l) => l.map((id, i): [string, number] => [id, (i + 0.5) / l.length]))),
    beside = (id: string, k: 0 | 1) => steps.filter((s) => s[1 - k] === id).map((s) => s[k]),
    crossings = () => {
      const p = place();
      let n = 0;
      steps.forEach(([a, b], i) => {
        for (const [c, d] of steps.slice(i + 1)) if (at.get(a) === at.get(c) && at.get(b) === at.get(d) && (p.get(a)! - p.get(c)!) * (p.get(b)! - p.get(d)!) < 0) n++;
      });
      return n;
    },
    /** Put each column in the order of what it joins at one side. */
    sweep = (k: 0 | 1) => {
      for (const list of k ? columns : [...columns].reverse()) {
        const p = place(),
          wish = new Map(
            list.map((id) => {
              const l = beside(id, k);
              return [id, l.length ? l.reduce((sum, q) => sum + p.get(q)!, 0) / l.length : p.get(id)!];
            }),
          );
        list.sort((a, b) => wish.get(a)! - wish.get(b)!);
      }
    };
  let best = { n: Infinity, columns: [] as string[][] };
  for (let i = 0; i < 8 && best.n; i++) {
    sweep(i % 2 ? 0 : 1);
    const n = crossings();
    if (n < best.n) best = { n, columns: columns.map((l) => [...l]) };
  }
  const middle = new Map<string, number>();
  best.columns.forEach((list, c) => {
    const parts = list.map((id) => {
      const to = beside(id, 1).filter((q) => middle.has(q));
      return { id, h: at.has(id) && ids.includes(id) ? size(id) : pass!, wish: to.length ? to.reduce((sum, q) => sum + middle.get(q)!, 0) / to.length : undefined };
    });
    // Each one as near as possible to where its connection is straight, and then the column as a whole.
    let y = -Infinity;
    const starts = parts.map(({ h, wish }) => {
        const s = Math.max(y, wish === undefined ? (y > -Infinity ? y : 0) : wish - h / 2);
        y = s + h + gap;
        return s;
      }),
      off = parts.flatMap(({ h, wish }, i) => (wish === undefined ? [] : [wish - h / 2 - starts[i]])),
      by = off.length ? off.reduce((a, b) => a + b) / off.length : -(y - gap) / 2;
    parts.forEach(({ id, h }, i) => {
      const s = starts[i] + by;
      middle.set(id, s + h / 2);
      if (ids.includes(id)) put(id, c, s);
    });
  });
}

/** The connections at a level without those that only bring something back. */
export function forward(plan: Plan, sources: Sources) {
  const back = goesAround(plan, sources);
  return (level: Level) => bundlesAt(plan, level).filter((b) => !b.links.every((l) => back.has(l.id)));
}
/** The size of a card in the graph. */
export const CARD = { w: 280, head: 40, row: 42, foot: 48, gap: 110, above: 24, loop: 16 };
export const rowsHeight = (ins: number, outs: number) => CARD.head + CARD.row * Math.max(1, ins, outs) + CARD.foot;
/** The height of the card of a place or an outpost. */
export function cardHeight(plan: Plan, sources: Sources, result: Result, id: string) {
  const p = plan.places.find((q) => q.id === id);
  if (!p) {
    const t = tradeOf(plan, sources, result, id);
    return rowsHeight(t.in.size, t.out.size);
  }
  if (isSink(sources.get(p.source))) return rowsHeight(sunkAt(plan, id).length, 0);
  const v = Object.values(sources.get(p.source)!.piece.net),
    out = v.filter((n) => n > 0).length;
  return rowsHeight(v.length - out, out);
}
export const cardsAt = (plan: Plan, level: Level) => [...plan.places, ...(plan.outposts ?? [])].filter((q) => q.in === level);
/** The inputs or outputs of a card in the order of what is at their other ends. Thus the connections cross less. */
export function rowsOf(plan: Plan, bundles: Bundle[], id: string, out: boolean, items: string[]): string[] {
  const middle = (id: string) => (plan.places.find((p) => p.id === id) ?? outpostOf(plan, id))?.node,
    [from, to] = out ? (["from", "to"] as const) : (["to", "from"] as const),
    here = middle(id),
    at = new Map(
      items.map((item) => {
        const there = bundles.filter((b) => b[from] === id && b.item === item).flatMap((b) => ((n) => (n ? [n] : []))(middle(b[to])));
        if (!here || !there.length) return [item, Infinity];
        // What goes back goes around the cards, over the top. A card in the same column is above or below.
        if (there.every((n) => (out ? here[0] - n[0] : n[0] - here[0]) >= CARD.w)) return [item, -1e6];
        return [item, there.reduce((sum, n) => sum + n[1], 0) / there.length];
      }),
    );
  return [...items].sort((a, b) => (at.get(a) === at.get(b) ? 0 : at.get(a)! - at.get(b)!));
}
/** The cards that bring each other what they make, and need the same from another one. They are side by side in one column, thus their loop is easy to see. */
function pairsOf(links: { from: string; to: string }[]): Map<string, string> {
  const has = (from: string, to: string) => links.some((l) => l.from === from && l.to === to),
    other = new Map<string, string>();
  for (const { from, to } of links)
    if (from !== to && !other.has(from) && !other.has(to) && has(to, from) && links.some((l) => l.to === from && l.from !== to && has(l.from, to)))
      other.set(from, to).set(to, from);
  return other;
}
/** Put all cards of a level in columns, all that needs nothing in the first one on the left. */
export function layout(plan: Plan, sources: Sources, result: Result, level: Level) {
  const back = goesAround(plan, sources),
    // What comes back arrives over the top, thus what brings the rest of it is above the others.
    beside = (id: string) =>
      plan.links.some((l) => !back.has(l.id) && shownAs(plan, l.from, level) === id && plan.links.some((q) => back.has(q.id) && q.to === l.to && q.item === l.item)),
    cards = cardsAt(plan, level).sort((a, b) => +beside(b.id) - +beside(a.id));
  const ahead = forward(plan, sources)(level),
    pairs = pairsOf(bundlesAt(plan, level)),
    goesOn = (id: string) => ahead.some((l) => l.from === id && l.to !== pairs.get(id)),
    // The one that brings something to the rest of the factory is above, and stands for both.
    first = (id: string) => {
      const other = pairs.get(id);
      return other === undefined || goesOn(id) > goesOn(other) || (goesOn(id) === goesOn(other) && id < other) ? id : other;
    },
    height = (id: string) => cardHeight(plan, sources, result, id),
    /** A mine, or another card that needs nothing. */
    isSource = (id: string) => {
      const p = plan.places.find((q) => q.id === id),
        rates = p && Object.values(sources.get(p.source)!.piece.net);
      return rates ? rates.length > 0 && rates.every((v) => v >= 0) : !tradeOf(plan, sources, result, id).in.size;
    },
    put = (id: string, x: number, y: number) => (cards.find((q) => q.id === id)!.node = [x, Math.round(y)]);
  inOrder(
    cards.map((q) => q.id).filter((id) => first(id) === id),
    ahead.map((l) => ({ from: first(l.from), to: first(l.to) })).filter((l) => l.from !== l.to),
    (id) => height(id) + (pairs.has(id) ? CARD.loop + height(pairs.get(id)!) : 0),
    CARD.above,
    (id, c, y) => {
      const x = -c * (CARD.w + CARD.gap);
      put(id, x, y);
      if (pairs.has(id)) put(pairs.get(id)!, x, y + height(id) + CARD.loop);
    },
    isSource,
    CARD.above,
  );
}
/** Put a card at a point, or below it if another card is there. */
export function putCard(plan: Plan, sources: Sources, result: Result, card: Place | Outpost, x: number, y: number) {
  const height = (id: string) => cardHeight(plan, sources, result, id),
    h = height(card.id),
    others = cardsAt(plan, card.in)
      .filter((q) => q !== card && q.node)
      .map((q) => ({ x: q.node![0], y: q.node![1], h: height(q.id) }));
  for (let hit; (hit = others.find((o) => Math.abs(o.x - x) < CARD.w + 10 && y < o.y + o.h + 10 && o.y < y + h + 10));) y = hit.y + hit.h + 16;
  card.node = [Math.round(x), Math.round(y)];
}
/** How high the cards are, for makeRoomForCards. */
export const heightsOf = (plan: Plan, sources: Sources, result: Result) =>
  new Map([...plan.places, ...(plan.outposts ?? [])].map((c) => [c.id, cardHeight(plan, sources, result, c.id)]));
/** A card with more inputs or outputs than before is higher. What is below it makes room. before has the old heights. */
export function makeRoomForCards(plan: Plan, sources: Sources, result: Result, level: Level, before: Map<string, number>) {
  const high = heightsOf(plan, sources, result),
    cards = cardsAt(plan, level).filter((c) => c.node);
  for (const c of cards) {
    const old = before.get(c.id),
      [x, y] = c.node!;
    if (old === undefined || high.get(c.id)! <= old) continue;
    for (const q of cards.filter((q) => q !== c && Math.abs(q.node![0] - x) < CARD.w && q.node![1] >= y + old && q.node![1] < y + high.get(c.id)!)) {
      putCard(plan, sources, result, q, q.node![0], q.node![1]);
    }
  }
}
