// What machines do when parts are short, as the belts of the game settle. The solver of the plan is linear, and a splitter is not: it gives each of
// its belts the same, until one has enough, and how much a machine takes depends on its other inputs. Thus this goes over all belts, again and
// again, until nothing changes. Mergers and splitters take part as makers that only pass an item on.
import { ItemMap, type Item } from "satisfactory-engine/factory";

/** Something that makes or takes items. */
export interface Maker {
  id: string;
  /** What one copy makes (more than 0) and takes (less than 0) of each item in a minute. */
  net: ReadonlyMap<Item, number>;
  /** The most that it does: 1.5 is one and a half copies. Infinity if it grows with what the others ask for. */
  most: number;
  /** What it does in any case, if its inputs bring enough, also when nobody takes all of that. */
  least?: number;
  /** Items that also come from outside, thus too little of them does not hold it back. */
  open?: Item[];
  /** The item that a merger or a splitter passes on. It makes nothing, and net is empty. */
  passes?: Item;
}
/** A belt or a pipe from one maker to another. */
export interface Belt {
  id: string;
  from: string;
  to: string;
  item: Item;
  /** It leaves at an Overflow output of a Smart Splitter: it gets only what the other belts there do not take. */
  overflow?: boolean;
  /** Its input at a Priority Merger. The one with the higher number gives all that it can first. */
  priority?: number;
  /** What it gets before the belts beside it share the rest, because something with a number of its own needs it. */
  first?: number;
}
/** What leaves the makers at one output, such as to a container or a sink. It gets only what the makers there do not take. */
export interface Rest {
  /** To find it in what is left. */
  id?: string;
  from: string;
  item: Item;
  /** How much it takes in a minute. Infinity if it has room for all. */
  takes: number;
  /** It is at a usual output of a splitter: it gets as much as each belt there, until it has enough. */
  evenly?: boolean;
  /** What it gets before the others there share the rest. */
  first?: number;
}
export interface Settled {
  /** How much each maker does. Infinity if nothing holds it back. */
  runs: Record<string, number>;
  /** What each belt carries in a minute. */
  flows: Record<string, number>;
  /** What is left at each output with a rest, after the makers took their part, and how much of it the rest takes. */
  left: (Pick<Rest, "id" | "from" | "item"> & { rate: number; kept: number })[];
  /** The belts that carry less than what is asked of them, because their item is short. */
  short: string[];
  /** If the numbers came to rest. In a loop that feeds itself they can go on without an end. */
  steady: boolean;
}

const PASSES = 400,
  SAME = 1e-10;

/**
 * Share a rate between some that each want a part: all get the same, until one has enough. The rest is for the others. With turns, those with a
 * lower number come first, and the others part what they leave.
 */
export function share(rate: number, wants: number[], turns?: number[]): number[] {
  const got = wants.map(() => 0);
  let left = rate;
  for (const turn of turns ? [...new Set(turns)].sort((a, b) => a - b) : [0]) {
    const order = wants.flatMap((_, i) => (!turns || turns[i] === turn ? [i] : [])).sort((a, b) => wants[a] - wants[b]);
    order.forEach((i, n) => {
      const part = Math.min(wants[i], left / (order.length - n));
      got[i] = part;
      // Infinity minus infinity is not a number. What is left of all is still all.
      if (left !== Infinity) left = Math.max(0, left - part);
    });
  }
  return got;
}

/**
 * What all do when each output shares its items evenly between its belts, and each maker does as much as its inputs, its own size and those
 * after it permit. A maker with several items to make does as much as the one that is asked for the most, and the rest of the others is left over.
 */
export function settle(makers: Maker[], belts: Belt[], all: Rest[]): Settled {
  const ids = new Set(makers.map((q) => q.id)),
    known = belts.filter((l) => ids.has(l.from) && ids.has(l.to)),
    into = new Map<string, Belt[]>(),
    out = new Map<string, Belt[]>(),
    rests = new Map<string, Rest[]>(),
    key = (id: string, item: Item) => `${id} ${item}`,
    at = (all: Map<string, Belt[]>, id: string, item: Item) => all.get(key(id, item)) ?? [];
  for (const l of known) {
    into.set(key(l.to, l.item), [...at(into, l.to, l.item), l]);
    out.set(key(l.from, l.item), [...at(out, l.from, l.item), l]);
  }
  for (const q of all) rests.set(key(q.from, q.item), [...(rests.get(key(q.from, q.item)) ?? []), q]);
  const parts = makers.map((q) => ({
      ...q,
      // What only passes an item on takes one and gives one.
      inputs: [...(q.passes ? new ItemMap([[q.passes, -1]]) : q.net)].flatMap(([item, v]) =>
        v < 0 && at(into, q.id, item).length ? [{ item, need: -v, belts: at(into, q.id, item), open: !!q.open?.includes(item) }] : [],
      ),
      outputs: [...(q.passes ? new ItemMap([[q.passes, 1]]) : q.net)].flatMap(([item, v]) => {
        const belts = at(out, q.id, item),
          rest = rests.get(key(q.id, item)) ?? [];
        // An Overflow output, and what is not at a splitter, come after the others.
        return v > 0 && belts.length + rest.length ? [{ item, rate: v, belts, rest, turns: [...belts.map((l) => +!!l.overflow), ...rest.map((r) => +!r.evenly)] }] : [];
      }),
    })),
    /** What each belt is asked to carry, and what each maker can do with its inputs. */
    wants = new Map(known.map((l) => [l.id, 0])),
    can = new Map(makers.map((q) => [q.id, q.most])),
    flows = new Map<string, number>(),
    offers = new Map<string, number>(),
    /** What each rest gets, in the order of its output. */
    kept = new Map<string, number[]>(),
    want = (l: Belt) => wants.get(l.id)!,
    sum = (rates: number[]) => rates.reduce((a, b) => a + b, 0),
    /** What those after it take, as a part of what it can do. */
    room = (q: (typeof parts)[number]) =>
      q.outputs.length ? Math.max(q.least ?? 0, ...q.outputs.map((o) => sum([...o.belts.map(want), ...o.rest.map((r) => r.takes)]) / o.rate)) : Infinity,
    /** Halfway to the new number, so that numbers that depend on each other come to rest. */
    step = (old: number, next: number) => (old === Infinity || next === Infinity ? next : (old + next) / 2),
    far = (old: number, next: number) => (old === next ? 0 : old === Infinity || next === Infinity ? Infinity : Math.abs(old - next) / Math.max(1, old, next)),
    /** Those with a part that comes first get that, and all share the rest. If that is too much, they share what there is. */
    parted = (rate: number, asked: number[], turns: number[], first: number[]) => {
      const base = first.map((f, i) => Math.min(f, asked[i]));
      if (!(sum(base) > 0)) return share(rate, asked, turns);
      if (sum(base) >= rate) return share(rate, base, turns);
      const more = share(
        rate - sum(base),
        asked.map((w, i) => w - base[i]),
        turns,
      );
      return base.map((b, i) => b + more[i]);
    },
    sendOut = () => {
      for (const q of parts)
        for (const o of q.outputs) {
          const rate = o.rate * can.get(q.id)!,
            asked = [...o.belts.map(want), ...o.rest.map((r) => r.takes)],
            first = [...o.belts, ...o.rest].map((l) => l.first ?? 0),
            got = parted(rate, asked, o.turns, first);
          o.belts.forEach((l, i) => flows.set(l.id, got[i]));
          kept.set(key(q.id, o.item), got.slice(o.belts.length));
          // What a belt could get if its end took all that comes: this says how much the item holds that end back.
          o.belts.forEach((l, i) =>
            offers.set(
              l.id,
              parted(
                rate,
                asked.map((w, k) => (k === i ? Infinity : w)),
                o.turns,
                first,
              )[i],
            ),
          );
        }
    };
  let steady = false;
  for (let pass = 0; pass < PASSES && !steady; pass++) {
    sendOut();
    let moved = 0;
    const next: [Map<string, number>, string, number][] = [];
    for (const q of parts) {
      const comes = q.inputs.map((i) => (i.open ? Infinity : sum(i.belts.map((l) => offers.get(l.id)!)) / i.need)),
        after = room(q);
      next.push([can, q.id, Math.min(q.most, ...comes)]);
      q.inputs.forEach((i, n) => {
        const all = i.need * Math.min(q.most, after, ...comes.filter((_, k) => k !== n)),
          offered = i.belts.map((l) => offers.get(l.id)!),
          // Several belts with the same item come in through a merger: it takes the same from each, until one has no more. A Priority Merger
          // first takes all from the input with the highest priority.
          taken = i.belts.length > 1 && sum(offered) > all ? share(all, offered, i.belts.map((l) => -(l.priority ?? 0))) : offered.map(() => all); // prettier-ignore
        i.belts.forEach((l, k) => next.push([wants, l.id, taken[k]]));
      });
    }
    for (const [numbers, id, value] of next) {
      const old = numbers.get(id)!,
        now = step(old, value);
      moved = Math.max(moved, far(old, now));
      numbers.set(id, now);
    }
    steady = moved < SAME;
  }
  sendOut();
  return {
    runs: Object.fromEntries(parts.map((q) => [q.id, Math.min(can.get(q.id)!, room(q))])),
    flows: Object.fromEntries(flows),
    left: parts.flatMap((q) =>
      q.outputs.flatMap((o) => {
        const got = kept.get(key(q.id, o.item))!,
          // What is not at a splitter gets all that the others leave.
          others = sum(o.belts.map((l) => flows.get(l.id)!)) + sum(got.filter((_, i) => o.rest[i].evenly)),
          most = o.rate * can.get(q.id)!;
        return o.rest.map((r, i) => ({ id: r.id, from: q.id, item: o.item, rate: most === Infinity ? Infinity : r.evenly ? got[i] : Math.max(0, most - others), kept: got[i] }));
      }),
    ),
    short: known.filter((l) => flows.get(l.id)! < want(l) * (1 - 1e-6) - 1e-6).map((l) => l.id),
    steady,
  };
}
