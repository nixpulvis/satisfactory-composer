// Puts the blueprints of a plan at their places on the ground. The person chooses between two ends: each chain in a lane of its own, or the least
// area with short belts. In the middle, the blueprints stand in columns.
import { mineOf } from "./mines.ts";
import { EDGE, SPREAD, isFixed, pathTo, placesIn, shownAs, spreadOf, type Level } from "./outposts.ts";
import { AISLE, AWAY, GAP, GRID, forward, inOrder, type Place, type Plan, type Reflow, type Result, type Source, type Sources } from "./plan.ts";
import { canStack, portAt, space, stackOf } from "./stack.ts";
import { span, type Vec2 } from "./router.ts";
import { strandsOf } from "./strands.ts";
import { TRIES, long3, tangled, waysOf } from "./ways.ts";

/** The space around an outpost. The deck of a resource line has room between the edges of two of them, and it is on the grid. */
const APART = [EDGE + GRID, 24, 32, 32, 48],
  /** Between a blueprint and the next one of its chain, and between two chains. */
  LANES: Record<number, { aisle: number; gap: number }> = { 3: { aisle: 24, gap: 24 }, 4: { aisle: 40, gap: 56 } },
  /**
   * How to pack. flush: sides without an opening can touch. metre: how many square metres of ground a metre of belt is worth.
   */
  PACKS: Record<number, { flush: boolean; metre: number }> = { 0: { flush: true, metre: 8 }, 1: { flush: false, metre: 20 } },
  /**
   * How the copies of a blueprint can stand: the most floors, and how many square metres of ground a metre of belt in front of the rows is
   * worth. Where each chain has a lane of its own, they are always in one row, because it shows best how the items go.
   */
  STACKS: Record<number, { floors: number; metre: number }> = { 0: { floors: 4, metre: 8 }, 1: { floors: 2, metre: 20 }, 2: { floors: 1, metre: 20 } },
  /** What a belt costs that goes through something. A layout without one always wins. */
  TANGLE = 1e9,
  /** The free space in front of an opening. If the belts have no room, the wider one. */
  FRONTS = [8, 16],
  /** How many belts the search for the least area can lay, if connections have more than one, and the fewest layouts that it looks at. */
  LOOKS = 100,
  FEWEST = 6,
  /** For how many of them the belts that are in the way of each other get another way. */
  MENDED = 3;

const up = (v: number) => Math.ceil(v / GRID - 0.01) * GRID,
  onGrid = (v: number) => Math.round(v / GRID) * GRID,
  sized = (w: number, l: number) => ({ w, l, wide: up(w), long: up(l) });

/** A blueprint with its copies, or an outpost, at one of its turns. All is measured from its corner. */
interface Shape {
  turn: number;
  stack?: Place["stack"];
  w: number;
  l: number;
  /** The same on the grid. */
  wide: number;
  long: number;
  /** Where the connections start and end, and the direction away from it. */
  ends: Map<string, { at: Vec2; out: Vec2 }>;
  /** The sides that have an opening: left, right, top, bottom. */
  open: [boolean, boolean, boolean, boolean];
}
interface Part {
  id: string;
  mine: boolean;
  /** The first one is without a turn. */
  shapes: Shape[];
  /** The same part with the stack that is best for a step to less space. */
  at(spread: number): Part;
  put(x: number, z: number, shape: Shape): void;
}
interface Spot {
  x: number;
  z: number;
  shape: Shape;
}
type Spots = Map<string, Spot>;
interface Box {
  x0: number;
  z0: number;
  w: number;
  l: number;
}
interface Task {
  parts: Map<string, Part>;
  /** The connections between two of the parts. */
  links: { id: string; from: string; to: string }[];
  /** The space that a connection with more than one belt needs in front of the openings. */
  wider: number;
}

function boxOf(spots: Iterable<Spot>): Box {
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, z, shape } of spots) [x0, z0, x1, z1] = [Math.min(x0, x), Math.min(z0, z), Math.max(x1, x + shape.w), Math.max(z1, z + shape.l)];
  return x0 === Infinity ? { x0: 0, z0: 0, w: 0, l: 0 } : { x0, z0, w: x1 - x0, l: z1 - z0 };
}

/** The price of the ground. Half of it is for the square with the same outline, because a long strip is not a small factory. */
const groundOf = ({ w, l }: Pick<Box, "w" | "l">) => ground(w, l),
  ground = (w: number, l: number) => (w * l + ((w + l) / 2) ** 2) / 2;

/** The stack with the least ground and short belts in front of its rows. The choice of the person stays. */
export function stackFor(p: Place, s: Source, copies: number, spread: number): Place["stack"] {
  if (p.stack && !p.stack.auto) return p.stack;
  const rule = STACKS[spread];
  if (!rule || copies < 2 || !canStack(s)) return;
  // Where one pipe is not enough, there are as few rows as the pipes permit. Thus the page knows how many pumps each pipe needs.
  if (s.piece.ports.some((o) => o.pipe && p.most?.[o.id])) {
    const { rows } = stackOf({ ...p, stack: undefined }, s, copies);
    return rows > 1 ? { rows, floors: 1, auto: true } : undefined;
  }
  // A fluid needs a pump to reach a higher floor, thus it stays on the ground.
  const most = s.piece.ports.some((o) => o.pipe) ? 1 : rule.floors,
    known = new Set<string>();
  let best: { v: number; stack: Place["stack"] } | undefined;
  for (let floors = 1; floors <= Math.min(most, copies); floors++)
    for (let rows = 1; rows * floors <= copies; rows++) {
      const q = { ...p, x: 0, y: 0, z: 0, turn: 0, stack: { rows, floors, auto: true } },
        stack = stackOf(q, s, copies),
        name = [stack.rows, stack.columns, stack.floors].join();
      if (known.has(name)) continue;
      known.add(name);
      const { min, max } = stack.space,
        belts = stack.feeds.flatMap((f) => f.parts).reduce((sum, { path }) => sum + long3(path), 0),
        v = groundOf({ w: max[0] - min[0] + GAP, l: max[2] - min[2] + GAP }) + rule.metre * belts;
      if (!best || v < best.v - 1) best = { v, stack: stack.lines > 1 ? { rows: stack.rows, floors: stack.floors, auto: true } : undefined };
    }
  return best?.stack;
}

const found = new Map<string, Pick<Place, "id" | "x" | "y" | "z" | "turn" | "stack">[]>();
/**
 * Put all places on the ground, or only those in an outpost. An outpost in it stands apart. What is in that one gets an order by itself, with its own
 * step, or it stays as it is. Where Reflow is off, only the outposts get an order, each at its place.
 */
export function arrange(plan: Plan, sources: Sources, result: Pick<Result, "copies" | "flows">, id?: Level, what: Reflow = "all") {
  if (isFixed(plan, id)) {
    if (what === "all") for (const o of plan.outposts ?? []) if (o.in === id) arrangeIn(plan, sources, result, o.id, what, true);
    return;
  }
  const { copies, flows } = result,
    places = placesIn(plan, id),
    // Without a place that stays, the old ones say nothing.
    fresh = what === "all" && !places.some((p) => pathTo(plan, p.in).some((o) => o.fixed)),
    spread = spreadOf(plan, id),
    // The search takes a moment, and most changes, such as another name, need no new one.
    all = JSON.stringify([
      plan.places.map((p) => [p.id, p.source, p.in, copies[p.id]?.copies, p.stack?.auto ? 0 : p.stack, sources.get(p.source)?.piece.min, sources.get(p.source)?.piece.max, p.most]),
      // How much they carry says something only where one belt is not enough.
      plan.links.map((l) => [l.id, l.from, l.fromPort, l.to, l.toPort, l.way, plan.places.some((p) => p.most && (p.id === l.from || p.id === l.to)) && flows[l.id]]),
      plan.outposts?.map((o) => [o.id, o.in, spreadOf(plan, o.id), !!o.fixed]),
      fresh || places.filter((p) => p.in !== id).map((p) => [p.id, p.x, p.y, p.z, p.turn, p.stack]),
    ]),
    key = [spread, id, what, all].join(),
    old = found.get(key);
  if (old) return void places.forEach((p, i) => Object.assign(p, old[i]));
  for (const p of places) p.back = p.front = p.turned = undefined;
  level(plan, sources, result, spread, id, what, id ? undefined : all);
  if (found.size > 20) found.delete(found.keys().next().value!);
  found.set(key, places.map(({ id, x, y, z, turn, stack }) => ({ id, x, y, z, turn, stack }))); // prettier-ignore
}

/** The space of some places, if one of them has its blueprint. */
function spaceOf(places: Place[], sources: Sources, { copies }: Pick<Result, "copies">): Box | undefined {
  const all = places.flatMap((p) => (sources.has(p.source) ? [space(p, sources.get(p.source)!, Math.max(1, copies[p.id]?.copies ?? 1))] : []));
  if (!all.length) return;
  const [x0, z0] = [0, 2].map((k) => Math.min(...all.map((b) => b.min[k]))),
    [x1, z1] = [0, 2].map((k) => Math.max(...all.map((b) => b.max[k])));
  return { x0, z0, w: x1 - x0, l: z1 - z0 };
}
/** Arrange only what is in an outpost. Nothing else moves. The outpost keeps its corner, and if it has no room there, all of it goes to the nearest place that is free. beside is for one that only its own level can be in the way of. */
export function arrangeIn(plan: Plan, sources: Sources, result: Pick<Result, "copies" | "flows">, id: string, what: Reflow, beside = false) {
  const inside = placesIn(plan, id),
    old = spaceOf(inside, sources, result),
    spots = () => inside.map((p) => [p.x, p.z, p.turn, p.stack]),
    was = JSON.stringify(spots());
  if (!old) return;
  arrange(plan, sources, result, id, what);
  // Where all stays, nothing needs more room than before.
  if (isFixed(plan, id) && JSON.stringify(spots()) === was) return;
  const now = spaceOf(inside, sources, result)!,
    // The same foundation as before. Thus it does not creep away when the person moves the slider to and fro.
    corner = (a: number, b: number) => (Math.floor(a / GRID + 0.01) - Math.floor(b / GRID + 0.01)) * GRID,
    start: Vec2 = isFixed(plan, id) ? [0, 0] : [corner(old.x0, now.x0), corner(old.z0, now.z0)],
    path = pathTo(plan, id).slice(beside ? -1 : 0),
    // What stands beside it, and beside each outpost that it is in.
    others = path.flatMap(({ id: own, in: level }) => [
      ...plan.places.filter((p) => p.in === level).map((p) => [p]),
      ...plan.outposts!.filter((o) => o.in === level && o.id !== own).map((o) => placesIn(plan, o.id)),
    ]).flatMap((l) => spaceOf(l, sources, result) ?? []), // prettier-ignore
    free = ([dx, dz]: Vec2) =>
      others.every(
        (b) => now.x0 + dx >= b.x0 + b.w + GAP - 0.1 || now.x0 + dx + now.w + GAP <= b.x0 + 0.1 || now.z0 + dz >= b.z0 + b.l + GAP - 0.1 || now.z0 + dz + now.l + GAP <= b.z0 + 0.1,
      ),
    far = ([dx, dz]: Vec2) => Math.abs(dx - start[0]) + Math.abs(dz - start[1]);
  let best = start;
  if (!free(start)) {
    // The nearest free place touches the space of others, or it is in line with the old one.
    const xs = [start[0], ...others.flatMap((b) => [up(b.x0 + b.w + GAP - now.x0), -up(now.x0 + now.w + GAP - b.x0)])],
      zs = [start[1], ...others.flatMap((b) => [up(b.z0 + b.l + GAP - now.z0), -up(now.z0 + now.l + GAP - b.z0)])];
    let least = Infinity;
    for (const x of xs)
      for (const z of zs) {
        const v = far([x, z]);
        if (v < least && free([x, z])) [best, least] = [[x, z], v];
      }
  }
  for (const p of inside) ((p.x += best[0]), (p.z += best[1]));
}

/** The layout that the search found one step before the least area, and the plan that it is for. Who moves the slider step by step needs it again. */
let before: { of: string; spots: Spots } | undefined;
/** Arrange a level. The result is the space of it. all is a text for the plan, if this is the whole factory. */
function level(plan: Plan, sources: Sources, work: Pick<Result, "copies" | "flows">, spread: number, id: Level, what: Reflow, all?: string): Box {
  const { copies, flows } = work,
    parts = new Map<string, Part>(),
    mines = (q: string) => !!parts.get(q)?.mine,
    copiesAt = (p: Place) => Math.max(1, copies[p.id]?.copies ?? 1),
    /** Where the connections of some places start and end. */
    endsOf = (places: Place[], x0: number, z0: number) => {
      const ends: Shape["ends"] = new Map();
      for (const p of places) {
        const s = sources.get(p.source)!;
        for (const l of plan.links) {
          if (l.from !== p.id && l.to !== p.id) continue;
          const port = s.piece.ports.find((o) => o.id === (l.from === p.id ? l.fromPort : l.toPort));
          if (!port) continue;
          const { at, out } = portAt(p, s, port, copiesAt(p));
          ends.set(l.id, { at: [at[0] - x0, at[2] - z0], out });
        }
      }
      return ends;
    };
  for (const p of plan.places) {
    const s = sources.get(p.source);
    if (p.in !== id || !s) continue;
    const mine = !!mineOf(p.source),
      own = { ...p },
      shapesOf = (stack: Place["stack"]) =>
        (mine ? [0] : [0, 1, 2, 3]).map((turn): Shape => {
          const q = { ...p, x: 0, y: 0, z: 0, turn, stack },
            { min, max } = space(q, s, copiesAt(p)),
            outs = s.piece.ports.map((o) => portAt(q, s, o, copiesAt(p)).out);
          return {
            turn,
            stack,
            ...sized(max[0] - min[0], max[2] - min[2]),
            ends: endsOf([q], min[0], min[2]),
            open: [outs.some(([x]) => x < 0), outs.some(([x]) => x > 0), outs.some(([, z]) => z < 0), outs.some(([, z]) => z > 0)],
          };
        });
    const at = (step: number): Part => ({
      id: p.id,
      mine,
      shapes: shapesOf(stackFor(own, s, copiesAt(p), step)),
      at,
      put(x, z, { turn, stack }) {
        const { min } = space(Object.assign(p, { x: 0, y: 0, z: 0, turn, stack }), s, copiesAt(p));
        ((p.x = x - min[0]), (p.z = z - min[2]));
      },
    });
    parts.set(p.id, at(Math.max(spread, SPREAD.usual)));
  }
  for (const o of plan.outposts ?? []) {
    const inside = placesIn(plan, o.id);
    if (o.in !== id || !inside.length) continue;
    const alone = what === "all" && !isFixed(plan, o.id);
    if (what === "all" && !alone) arrange(plan, sources, work, o.id, what);
    const box = alone ? level(plan, sources, work, spreadOf(plan, o.id), o.id, what) : (spaceOf(inside, sources, work) ?? boxOf([])),
      by = APART[spread],
      [x0, z0] = [box.x0 - by, box.z0 - by],
      at = inside.map((p): Vec2 => [p.x, p.z]);
    const part: Part = {
      id: o.id,
      mine: false,
      shapes: [{ turn: 0, ...sized(box.w + 2 * by, box.l + 2 * by), ends: endsOf(inside.filter((p) => sources.has(p.source)), x0, z0), open: [false, false, false, false] }], // prettier-ignore
      at: () => part,
      put(x, z) {
        inside.forEach((p, i) => ((p.x = at[i][0] + onGrid(x - x0)), (p.z = at[i][1] + onGrid(z - z0))));
      },
    };
    parts.set(o.id, part);
  }
  const links = plan.links.flatMap((l) => {
      const [from, to] = [l.from, l.to].map((q) => shownAs(plan, q, id));
      return from && to && from !== to ? [{ id: l.id, from, to }] : [];
    }),
    ahead = forward(plan, sources)(id).filter((b) => parts.has(b.from) && parts.has(b.to)),
    counts = new Map<string, number>(),
    task = { parts, links, wider: 0 },
    put = (spots: Spots) => {
      for (const [q, { x, z, shape }] of spots) parts.get(q)!.put(x, z, shape);
      return boxOf(spots.values());
    };
  const strands = strandsOf(plan, sources, work);
  for (const { of } of strands) counts.set(of, (counts.get(of) ?? 0) + 1);
  task.wider = up(4 * Math.max(0, ...links.map((l) => counts.get(l.id)! - 1)));
  if (LANES[spread]) return put(inLanes(task, ahead, { ...LANES[spread], aisle: LANES[spread].aisle + task.wider }, mines));
  const steps = (step: number): Task => ({ parts: new Map([...parts].map(([q, p]) => [q, p.at(step)])), links, wider: task.wider }),
    /** The factory without its mines. */
    factory = (spots: Spots) => boxOf([...spots].flatMap(([q, s]) => (mines(q) ? [] : [s]))),
    // The columns with one row of each blueprint, or with more rows if that takes less ground.
    columns = [steps(SPREAD.most), task].map((t) => inColumns(t, ahead, mines)).reduce((a, b) => (groundOf(factory(b)) < groundOf(factory(a)) ? b : a));
  if (!PACKS[spread]) return put(columns);

  // The least area. The real belts decide in the end, because they have to go around the blueprints and around each other.
  const between = new Set(links.map((l) => l.id)),
    part: Plan = { ...plan, places: placesIn(plan, id).filter((p) => sources.has(p.source)), links: plan.links.filter((l) => between.has(l.id)) },
    result = { copies: Object.fromEntries(part.places.map((p) => [p.id, { copies: copiesAt(p), speed: 1 }])), flows } as Result,
    area = (spots: Spots) => ((b) => b.w * b.l)(factory(spots)),
    known = new Map<string, { spots: Spots; length: number; bad: number }>(),
    /** The belts of the layout that the places have now. */
    belts = (tries?: number) => {
      const lines = waysOf(part, sources, result, tries);
      return { length: [...lines.ways.values()].reduce((sum, way) => sum + way.length, 0), bad: tangled(part, sources, result, lines) };
    },
    cost = (spots: Spots, metre: number, { length, bad }: { length: number; bad: number }) => groundOf(factory(spots)) + metre * length + TANGLE * bad,
    /** What a layout costs, in square metres. */
    price = (spots: Spots, metre: number) => {
      const name = [...spots].map(([q, s]) => [q, s.x, s.z, s.shape.turn, s.shape.stack?.rows, s.shape.stack?.floors].join(" ")).sort().join("\n"); // prettier-ignore
      let v = known.get(name);
      if (!v) {
        put(spots);
        known.set(name, (v = { spots, ...belts(0) }));
      }
      return cost(spots, metre, v);
    };
  let best = columns,
    // Many belts take a moment, thus the page looks at fewer layouts then.
    left = task.wider ? Math.max(FEWEST, Math.ceil(LOOKS / strands.length)) : Infinity;
  // The step before is a choice too, so that a step to less space never makes the factory larger. If the page can look at only a few layouts, all
  // of them are for the step that the person chose.
  for (let step = task.wider ? spread : SPREAD.usual - 1; step >= spread; step--) {
    // An outpost has another size at each step, thus a layout around it is only good for its own step.
    const keep = !task.wider && !plan.outposts?.length && step === SPREAD.usual - 1 ? all : undefined;
    if (keep && before?.of === keep) {
      best = before.spots;
      continue;
    }
    const most = area(best),
      { metre } = PACKS[step],
      at = steps(step);
    for (const front of task.wider ? [...FRONTS, FRONTS[1] + task.wider] : FRONTS) {
      let clean = 0;
      // The best guesses come first, thus one or two good ones are enough.
      for (const s of packed(at, { ...PACKS[step], front })) {
        if (left <= 0 || area(s) > most || clean === (parts.size > 15 ? 1 : 2)) continue;
        left--;
        if (price(s, metre) < TANGLE) clean++;
        if (price(s, metre) < price(best, metre)) best = s;
      }
      if (clean) break;
    }
    if (keep) before = { of: keep, spots: best };
  }
  // Belts that are in the way of each other can often go another way. That takes longer, thus only the best layouts get it, until one is clean. One with more faults than tries can't become clean.
  if (task.wider && price(best, PACKS[spread].metre) >= TANGLE) {
    const { metre } = PACKS[spread];
    let least = Infinity;
    for (const { spots } of [...known.values()]
      .filter((l) => l.bad <= TRIES)
      .sort((a, b) => cost(a.spots, metre, a) - cost(b.spots, metre, b))
      .slice(0, MENDED)) {
      put(spots);
      const v = cost(spots, metre, belts());
      if (v < least) [best, least] = [spots, v];
      if (v < TANGLE) break;
    }
  }
  return put(best);
}

type Ahead = { from: string; to: string }[];
/** Columns from the ore to the last part. Each row ends at the aisle in front of the next column. */
function inColumns({ parts, wider }: Task, ahead: Ahead, isMine: (id: string) => boolean): Spots {
  const rows: { id: string; c: number; z: number }[] = [],
    spots: Spots = new Map();
  inOrder([...parts.keys()], ahead, (q) => parts.get(q)!.shapes[0].l, GAP, (q, c, z) => rows.push({ id: q, c, z: onGrid(z) }), isMine); // prettier-ignore
  let right = 0,
    left = 0,
    column = 0;
  for (const { id, c, z } of rows) {
    if (c > column) [right, column] = [left - (isMine(id) ? AWAY : AISLE + wider), c];
    const [shape] = parts.get(id)!.shapes;
    spots.set(id, { x: right - shape.w, z, shape });
    left = Math.min(left, right - shape.w);
  }
  return spots;
}

/** Each chain in a lane of its own. The longest one is in the middle, and what joins it is beside it, at the side where it goes in. */
function inLanes({ parts, links }: Task, ahead: Ahead, { aisle, gap }: { aisle: number; gap: number }, isMine: (id: string) => boolean): Spots {
  const next = (id: string, k: "from" | "to") => [...new Set(ahead.filter((l) => l[k === "to" ? "from" : "to"] === id && l.from !== l.to).map((l) => l[k]))],
    lengths = { from: new Map<string, number>(), to: new Map<string, number>() },
    /** How many blueprints are before or after this one, on the longest way. */
    steps = (id: string, k: "from" | "to"): number => {
      const known = lengths[k];
      if (!known.has(id)) {
        // For a loop: the way back counts nothing.
        known.set(id, 0);
        known.set(id, Math.max(0, ...next(id, k).map((q) => 1 + steps(q, k))));
      }
      return known.get(id)!;
    },
    used = new Set<string>(),
    /** The longest way from here, over what has no lane yet. */
    chain = (id: string, k: "from" | "to") => {
      const list: string[] = [];
      for (let at: string | undefined = id; at !== undefined;) {
        list.push(at);
        used.add(at);
        at = next(at, k).filter((q) => !used.has(q)).sort((a, b) => steps(b, k) - steps(a, k))[0]; // prettier-ignore
      }
      return list;
    },
    /** If a connection between the two is at the far side of the first one. */
    below = (id: string, other: string) => {
      const [shape] = parts.get(id)!.shapes,
        at = links.filter((l) => (l.from === id && l.to === other) || (l.to === id && l.from === other)).map((l) => shape.ends.get(l.id)?.at[1] ?? 0);
      return at.reduce((a, b) => a + b, 0) > (at.length * shape.l) / 2;
    },
    /** A chain, from its end to its start, with the lanes of all that joins it. What joins it near its start is next to it, so that no belt crosses a lane. */
    lanes = (list: string[]): string[][] => {
      let all = [list];
      for (const k of ["from", "to"] as const)
        for (const id of k === "from" ? [...list].reverse() : list)
          for (const q of next(id, k).sort((a, b) => steps(b, k) - steps(a, k))) {
            if (used.has(q)) continue;
            const l = chain(q, k),
              more = lanes(k === "from" ? l : l.reverse());
            all = below(id, q) ? [...all, ...more] : [...more, ...all];
          }
      return all;
    },
    ids = [...parts.keys()].sort((a, b) => steps(b, "from") - steps(a, "from")),
    all: string[][] = [];
  for (const only of [true, false]) for (const id of ids) if (!used.has(id) && (!only || !next(id, "to").length)) all.push(...lanes(chain(id, "from")));

  const spots: Spots = new Map(),
    lane = new Map(all.flatMap((l, i) => l.map((id): [string, number] => [id, i])));
  let z = 0;
  for (const list of all) {
    for (const id of list) spots.set(id, { x: NaN, z, shape: parts.get(id)!.shapes[0] });
    z += up(Math.max(...list.map((id) => parts.get(id)!.shapes[0].l))) + gap;
  }
  // Each one ends in front of the first one that it feeds.
  const put = (id: string): number => {
    const s = spots.get(id)!;
    if (!Number.isNaN(s.x)) return s.x;
    s.x = 0;
    s.x = Math.min(0, ...next(id, "to").map((q) => put(q) - (isMine(id) ? AWAY : aisle))) - up(s.shape.w);
    return s.x;
  };
  ids.forEach(put);
  // What has its own lane at the end of others, such as a sink, is right after them.
  for (const id of ids) {
    const before = next(id, "from");
    if (next(id, "to").length || !before.length || before.some((q) => lane.get(q) === lane.get(id))) continue;
    spots.get(id)!.x = Math.max(...before.map((q) => spots.get(q)!.x + up(spots.get(q)!.shape.w))) + aisle;
  }
  // In a loop, none is in front of all that it feeds. Two that got the same place in a lane stand one after the other.
  for (const list of all) {
    let left = Infinity;
    for (const s of list.map((id) => spots.get(id)!).sort((a, b) => b.x - a.x)) {
      if (s.x + s.shape.w > left) s.x = left - aisle - up(s.shape.w);
      left = s.x;
    }
  }
  return spots;
}

/** The same numbers each time, so that a plan always looks the same. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
/** Some of the best ways to put everything on little ground, with short belts. It guesses the way of a belt, thus the caller looks at the real ones. */
function packed({ parts, links }: Task, { flush, metre, front }: { flush: boolean; metre: number; front: number }): Spots[] {
  const all = [...parts.values()].filter((p) => !p.mine),
    n = all.length,
    random = dice(n),
    joins = new Map(all.map((p) => [p.id, links.filter((l) => l.from === p.id || l.to === p.id)])),
    room = (s: Shape, side: number) => (s.open[side] ? front : flush ? 0 : GAP),
    /** The space between two that are beside each other. */
    space = (a: Shape, side: number, b: Shape) => Math.max(room(a, side), room(b, side ^ 1)),
    free = (a: Spot, b: Spot) =>
      b.x >= a.x + a.shape.wide + space(a.shape, 1, b.shape) ||
      a.x >= b.x + b.shape.wide + space(b.shape, 1, a.shape) ||
      b.z >= a.z + a.shape.long + space(a.shape, 3, b.shape) ||
      a.z >= b.z + b.shape.long + space(b.shape, 3, a.shape),
    /** The point in front of an opening. */
    before = ({ x, z, shape }: Spot, link: string): Vec2 | undefined => {
      const e = shape.ends.get(link);
      return e && [x + e.at[0] + e.out[0] * 3, z + e.at[1] + e.out[1] * 3];
    },
    /** About how long a belt is. What it goes through counts again, because it has to go around that. */
    length = (link: string, a: Spot, b: Spot, spots: Spots, own: Spot) => {
      const [p, q] = [before(a, link), before(b, link)];
      if (!p || !q) return 0;
      // The two ways with one corner: first along z, or first along x.
      let [one, two] = [0, 0];
      const hit = ({ x, z, shape: { w, l } }: Spot) => {
        one += span(p[0], p[1], p[0], q[1], x, z, x + w, z + l, 1);
        one += span(p[0], q[1], q[0], q[1], x, z, x + w, z + l, 1);
        two += span(p[0], p[1], q[0], p[1], x, z, x + w, z + l, 1);
        two += span(q[0], p[1], q[0], q[1], x, z, x + w, z + l, 1);
      };
      for (const s of spots.values()) hit(s);
      hit(own);
      return 6 + Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.min(one, two);
    },
    /** The belts of one part, and how far its belts from the mines go through the factory. The mines are on the left. */
    belts = (id: string, own: Spot, spots: Spots, left: number, most: number) => {
      let v = 0;
      for (const l of joins.get(id)!) {
        const other = l.from === id ? l.to : l.from,
          spot = spots.get(other);
        if (spot) v += l.from === id ? length(l.id, own, spot, spots, own) : length(l.id, spot, own, spots, own);
        else if (parts.get(other)!.mine) {
          const e = own.shape.ends.get(l.id);
          if (e) v += own.x + e.at[0] - left + (e.out[0] > 0 ? own.shape.w : 0);
        }
        if (v > most) break;
      }
      return v;
    },
    /** Put one where it costs least. */
    insert = (part: Part, spots: Spots) => {
      if (!spots.size) return void spots.set(part.id, { x: 0, z: 0, shape: part.shapes[Math.floor(random() * part.shapes.length)] });
      const box = boxOf(spots.values()),
        [x1, z1] = [box.x0 + box.w, box.z0 + box.l],
        there = [...spots.values()];
      let best: { v: number; spot: Spot } | undefined;
      for (const shape of part.shapes) {
        const [xs, zs] = [new Set<number>(), new Set<number>()],
          { wide: w, long: l } = shape;
        for (const s of there) {
          const { wide: sw, long: sl } = s.shape;
          for (const x of [s.x + sw + space(s.shape, 1, shape), s.x - space(shape, 1, s.shape) - w, s.x, s.x + sw - w]) xs.add(x);
          for (const z of [s.z + sl + space(s.shape, 3, shape), s.z - space(shape, 3, s.shape) - l, s.z, s.z + sl - l]) zs.add(z);
        }
        // Where an opening is in line with the one that it joins, or beside that line.
        for (const k of joins.get(part.id)!) {
          const other = spots.get(k.from === part.id ? k.to : k.from),
            [a, b] = [shape.ends.get(k.id), other?.shape.ends.get(k.id)];
          if (!other || !a || !b) continue;
          for (const f of [Math.floor, Math.ceil]) {
            xs.add(f((other.x + b.at[0] - a.at[0]) / GRID) * GRID);
            zs.add(f((other.z + b.at[1] - a.at[1]) / GRID) * GRID);
          }
        }
        for (const x of xs)
          for (const z of zs) {
            const x0 = Math.min(box.x0, x),
              v = ground(Math.max(x1, x + shape.w) - x0, Math.max(z1, z + shape.l) - Math.min(box.z0, z));
            if (best && v >= best.v) continue;
            const spot = { x, z, shape };
            if (!there.every((s) => free(s, spot))) continue;
            const most = best ? (best.v - v) / metre : Infinity,
              long = belts(part.id, spot, spots, x0, most);
            if (long < most) best = { v: v + metre * long, spot };
          }
      }
      spots.set(part.id, best!.spot);
    },
    total = (spots: Spots) => {
      const box = boxOf(spots.values());
      let v = groundOf(box);
      const seen: Spots = new Map(spots);
      // Each belt counts once: at the part that is taken away first.
      for (const [id, s] of spots) (seen.delete(id), (v += metre * belts(id, s, seen, box.x0, Infinity)));
      return v;
    };
  if (n < 2) return [];
  const list: { v: number; spots: Spots }[] = [];
  for (let i = Math.max(2, Math.min(24, Math.round(700 / n ** 1.8))); i > 0; i--) {
    let spots: Spots = new Map();
    const rest = [...all];
    while (rest.length) {
      // Something that joins what is there comes next.
      const near = rest.filter((p) => joins.get(p.id)!.some((l) => spots.has(l.from) || spots.has(l.to))),
        from = near.length ? near : rest,
        p = from[Math.floor(random() * from.length)];
      rest.splice(rest.indexOf(p), 1);
      insert(p, spots);
    }
    // Take each one out, and put it where it is better.
    let v = total(spots);
    for (let better = true, round = 0; better && round < 4; round++) {
      better = false;
      for (const p of all) {
        const other = new Map(spots);
        other.delete(p.id);
        insert(p, other);
        const w = total(other);
        if (w < v - 1) [spots, v, better] = [other, w, true];
      }
    }
    list.push({ v, spots });
  }
  list.sort((a, b) => a.v - b.v);
  return list
    .filter((a, i) => !i || a.v > list[i - 1].v + 1)
    .slice(0, 4)
    .map(({ spots }) => withMines(links, parts, spots));
}
/** The mines stand in front of the factory, each one near what it feeds. */
function withMines(links: Task["links"], parts: Task["parts"], spots: Spots): Spots {
  const { x0 } = boxOf(spots.values()),
    mines = [...parts.values()]
      .filter((p) => p.mine)
      .map(({ id, shapes: [shape] }) => {
        const wish = links.flatMap((l) => {
          const [to, own] = [spots.get(l.to), shape.ends.get(l.id)],
            e = to?.shape.ends.get(l.id);
          return l.from === id && to && e && own ? [to.z + e.at[1] - own.at[1]] : [];
        });
        return { id, shape, wish: wish.length ? wish.reduce((a, b) => a + b) / wish.length : 0 };
      })
      .sort((a, b) => a.wish - b.wish),
    size = mines.reduce((sum, m) => sum + up(m.shape.l) + GAP, -GAP),
    middle = mines.reduce((sum, m) => sum + m.wish + m.shape.l / 2, 0) / (mines.length || 1);
  let z = onGrid(middle - size / 2);
  for (const { id, shape } of mines) {
    spots.set(id, { x: x0 - AWAY - up(shape.w), z, shape });
    z += up(shape.l) + GAP;
  }
  return spots;
}
