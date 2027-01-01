// What machines do when parts are short, as the belts of the game settle. The solver of the plan is linear, and a splitter is not: it gives each of
// its belts the same, until one has enough, and how much a machine takes depends on its other inputs. Thus this goes over all belts, again and
// again, until nothing changes.

/** Something that makes or takes items. */
export interface Maker {
  id: string;
  /** What one copy makes (more than 0) and takes (less than 0) of each item in a minute. */
  net: Record<string, number>;
  /** The most that it does: 1.5 is one and a half copies. Infinity if it grows with what the others ask for. */
  most: number;
  /** What it does in any case, if its inputs bring enough, also when nobody takes all of that. */
  least?: number;
  /** Items that also come from outside, thus too little of them does not hold it back. */
  open?: string[];
}
/** A belt or a pipe from one maker to another. */
export interface Belt {
  id: string;
  from: string;
  to: string;
  item: string;
}
/** What leaves the makers at one output, such as to a container or a sink. It gets only what the makers there do not take. */
export interface Rest {
  from: string;
  item: string;
  /** How much it takes in a minute. Infinity if it has room for all. */
  takes: number;
}
export interface Settled {
  /** How much each maker does. Infinity if nothing holds it back. */
  runs: Record<string, number>;
  /** What each belt carries in a minute. */
  flows: Record<string, number>;
  /** What is left at each output with a rest, after the makers took their part. */
  left: (Pick<Rest, "from" | "item"> & { rate: number })[];
  /** The belts that carry less than what is asked of them, because their item is short. */
  short: string[];
}

const PASSES = 400,
  SAME = 1e-10;

/** Share a rate between some that each want a part: all get the same, until one has enough. The rest is for the others. */
export function share(rate: number, wants: number[]): number[] {
  const got = wants.map(() => 0),
    order = wants.map((_, i) => i).sort((a, b) => wants[a] - wants[b]);
  let left = rate;
  order.forEach((i, n) => {
    const part = Math.min(wants[i], left / (order.length - n));
    got[i] = part;
    // Infinity minus infinity is not a number. What is left of all is still all.
    if (left !== Infinity) left = Math.max(0, left - part);
  });
  return got;
}

/**
 * What all do when each output shares its items evenly between its belts, and each maker does as much as its inputs, its own size and those
 * after it permit. A maker with several items to make does as much as the one that is asked for the most, and the rest of the others is left over.
 */
export function settle(makers: Maker[], belts: Belt[], rests: Rest[]): Settled {
  const ids = new Set(makers.map((q) => q.id)),
    known = belts.filter((l) => ids.has(l.from) && ids.has(l.to)),
    into = new Map<string, Belt[]>(),
    out = new Map<string, Belt[]>(),
    takes = new Map<string, number>(),
    key = (id: string, item: string) => `${id} ${item}`,
    at = (all: Map<string, Belt[]>, id: string, item: string) => all.get(key(id, item)) ?? [];
  for (const l of known) {
    into.set(key(l.to, l.item), [...at(into, l.to, l.item), l]);
    out.set(key(l.from, l.item), [...at(out, l.from, l.item), l]);
  }
  for (const q of rests) takes.set(key(q.from, q.item), (takes.get(key(q.from, q.item)) ?? 0) + q.takes);
  const parts = makers.map((q) => ({
      ...q,
      inputs: Object.entries(q.net).flatMap(([item, v]) =>
        v < 0 && at(into, q.id, item).length ? [{ item, need: -v, belts: at(into, q.id, item), open: !!q.open?.includes(item) }] : [],
      ),
      outputs: Object.entries(q.net).flatMap(([item, v]) => {
        const rest = takes.get(key(q.id, item));
        return v > 0 && (at(out, q.id, item).length || rest !== undefined) ? [{ item, rate: v, belts: at(out, q.id, item), rest }] : [];
      }),
    })),
    /** What each belt is asked to carry, and what each maker can do with its inputs. */
    wants = new Map(known.map((l) => [l.id, Infinity])),
    can = new Map(makers.map((q) => [q.id, q.most])),
    flows = new Map<string, number>(),
    offers = new Map<string, number>(),
    want = (l: Belt) => wants.get(l.id)!,
    /** What those after it take, as a part of what it can do. */
    room = (q: (typeof parts)[number]) =>
      q.outputs.length ? Math.max(q.least ?? 0, ...q.outputs.map((o) => (o.belts.reduce((sum, l) => sum + want(l), 0) + (o.rest ?? 0)) / o.rate)) : Infinity,
    /** Halfway to the new number, so that numbers that depend on each other come to rest. */
    step = (old: number, next: number) => (old === Infinity || next === Infinity ? next : (old + next) / 2),
    far = (old: number, next: number) => (old === next ? 0 : old === Infinity || next === Infinity ? Infinity : Math.abs(old - next) / Math.max(1, old, next)),
    sendOut = () => {
      for (const q of parts)
        for (const o of q.outputs) {
          const all = o.rate * can.get(q.id)!,
            asked = o.belts.map(want);
          share(all, asked).forEach((rate, i) => flows.set(o.belts[i].id, rate));
          // What a belt could get if its end took all that comes: this says how much the item holds that end back.
          o.belts.forEach((l, i) =>
            offers.set(
              l.id,
              share(
                all,
                asked.map((w, k) => (k === i ? Infinity : w)),
              )[i],
            ),
          );
        }
    };
  for (let pass = 0; pass < PASSES; pass++) {
    sendOut();
    let moved = 0;
    const next: [Map<string, number>, string, number][] = [];
    for (const q of parts) {
      const comes = q.inputs.map((i) => (i.open ? Infinity : i.belts.reduce((sum, l) => sum + offers.get(l.id)!, 0) / i.need)),
        after = room(q);
      next.push([can, q.id, Math.min(q.most, ...comes)]);
      q.inputs.forEach((i, n) => {
        const all = i.need * Math.min(q.most, after, ...comes.filter((_, k) => k !== n)),
          offered = i.belts.reduce((sum, l) => sum + offers.get(l.id)!, 0);
        // Several belts with the same item bring it as they can: each its part of what they offer together.
        for (const l of i.belts) next.push([wants, l.id, i.belts.length > 1 && offered > all && offered < Infinity ? (all * offers.get(l.id)!) / offered : all]);
      });
    }
    for (const [all, id, value] of next) {
      const old = all.get(id)!,
        now = step(old, value);
      moved = Math.max(moved, far(old, now));
      all.set(id, now);
    }
    if (moved < SAME) break;
  }
  sendOut();
  const carried = (o: (typeof parts)[number]["outputs"][number]) => o.belts.reduce((sum, l) => sum + flows.get(l.id)!, 0);
  return {
    runs: Object.fromEntries(parts.map((q) => [q.id, Math.min(can.get(q.id)!, room(q))])),
    flows: Object.fromEntries(flows),
    left: parts.flatMap((q) =>
      q.outputs.flatMap((o) =>
        o.rest === undefined ? [] : [{ from: q.id, item: o.item, rate: can.get(q.id) === Infinity ? Infinity : Math.max(0, o.rate * can.get(q.id)! - carried(o)) }],
      ),
    ),
    short: known.filter((l) => flows.get(l.id)! < want(l) * (1 - 1e-6) - 1e-6).map((l) => l.id),
  };
}
