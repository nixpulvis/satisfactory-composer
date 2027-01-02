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
  /** How much is built for something that asks for this much, such as whole copies at full speed. Without it, that is just as much. */
  size?: (need: number) => number;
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
  /** It brings back around a loop what its maker has beside its product. That is no reason to make more, or a loop would run only for itself. */
  back?: boolean;
  /** Where the person set how much of an item comes from where: which of these it is part of, and how much of the item that brings, 1 for all. */
  mix?: { id: string; share: number };
  /** What it gets before the belts beside it share the rest, because something with a number of its own needs it. */
  first?: number;
  /** The most that it carries in a minute, because a rate of an outpost says so. */
  most?: number;
  /** As for a rest: it leads to something that takes all that comes. */
  isBeside?: boolean;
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
  /** To find out how much a maker needs: at a splitter, this gets at least as much as the largest belt beside it, because nothing there stops it. */
  isBeside?: boolean;
}
export interface Settled {
  /** How much each maker does. Infinity if nothing holds it back. */
  runs: Record<string, number>;
  /** What each belt carries in a minute. */
  flows: Record<string, number>;
  /** What each belt is asked to carry. */
  wants: Record<string, number>;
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

/** What each of some would get from share if it took all that comes, and the others want what they want. This sorts them one time for all. */
function shareAlone(rate: number, wants: number[], turns: number[]): number[] {
  const order = wants.map((_, i) => i).sort((a, b) => turns[a] - turns[b] || (wants[a] === wants[b] ? 0 : wants[a] - wants[b])),
    sizes = new Map<number, number>();
  for (const turn of turns) sizes.set(turn, (sizes.get(turn) ?? 0) + 1);
  return wants.map((_, own) => {
    let left = rate,
      turn = NaN,
      others = 0;
    for (const i of order) {
      if (turns[i] > turns[own]) break;
      if (turns[i] !== turn) others = sizes.get((turn = turns[i]))!;
      if (i === own) continue;
      const part = Math.min(wants[i], left / others--);
      if (left !== Infinity) left = Math.max(0, left - part);
    }
    return left;
  });
}

/**
 * What all do when each output shares its items evenly between its belts, and each maker does as much as its inputs, its own size and those
 * after it permit. A maker with several items to make does as much as the one that is asked for the most, and the rest of the others is left over.
 * At first each belt is asked for all that it can bring, because the belts of the game are empty then, and nothing holds back a loop that feeds
 * itself, such as one of canisters. With start at 0, such a loop never begins.
 */
export function settle(makers: Maker[], belts: Belt[], all: Rest[], start = Infinity): Settled {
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
  /** The belts that bring an item, by their part of it. Without a mix, all of them together bring all of it. */
  const groupsOf = (some: Belt[]) =>
    some.every((l) => l.mix)
      ? [...new Map(some.map((l) => [l.mix!.id, l.mix!.share]))].map(([id, share]) => ({ share, belts: some.filter((l) => l.mix!.id === id) }))
      : [{ share: 1, belts: some }];
  // This goes over all belts hundreds of times, thus each belt and each maker has a number, and the rates are in lists by that number.
  const numberOf = new Map(known.map((l, i) => [l, i])),
    sum = (rates: number[]) => {
      let all = 0;
      for (const rate of rates) all += rate;
      return all;
    },
    parts = makers.map((q) => ({
      ...q,
      // What only passes an item on takes one and gives one.
      inputs: [...(q.passes ? new ItemMap([[q.passes, -1]]) : q.net)].flatMap(([item, v]) => {
        const belts = at(into, q.id, item);
        if (!(v < 0 && belts.length)) return [];
        const groups = groupsOf(belts).map((g) => ({ share: g.share, belts: g.belts.map((l) => numberOf.get(l)!), turns: g.belts.map((l) => -(l.priority ?? 0)) }));
        return [{ item, need: -v, groups, open: !!q.open?.includes(item) }];
      }),
      outputs: [...(q.passes ? new ItemMap([[q.passes, 1]]) : q.net)].flatMap(([item, v]) => {
        const belts = at(out, q.id, item),
          rest = rests.get(key(q.id, item)) ?? [],
          both = [...belts, ...rest];
        if (!(v > 0 && both.length)) return [];
        return [
          {
            item,
            rate: v,
            belts,
            numbers: belts.map((l) => numberOf.get(l)!),
            rest,
            // An Overflow output, and what is not at a splitter, come after the others.
            turns: [...belts.map((l) => +!!l.overflow), ...rest.map((r) => +!r.evenly)],
            first: both.map((l) => l.first ?? 0),
            isFirst: both.some((l) => l.first),
            beside: both.some((l) => l.isBeside) ? both.map((l) => !!l.isBeside) : undefined,
            onlyBack: belts.length > 0 && belts.every((l) => l.back),
            /** What each rest gets, in their order. */
            kept: [] as number[],
          },
        ];
      }),
    })),
    takes = new Set(parts.flatMap((q) => q.inputs.map((i) => key(q.id, i.item)))),
    /** What each belt is asked to carry, and what each maker can do with its inputs. Nobody asks for an item that the end of its belt does not take. */
    wants = known.map((l) => (takes.has(key(l.to, l.item)) ? start : 0)),
    can = makers.map((q) => q.most),
    flows = known.map(() => 0),
    offers = known.map(() => 0),
    most = known.map((l) => l.most ?? Infinity),
    /** What is asked of each belt and each rest of an output. */
    askedOf = (o: (typeof parts)[number]["outputs"][number]) => {
      const asked = [...o.numbers.map((i) => wants[i]), ...o.rest.map((r) => r.takes)];
      if (!o.beside) return asked;
      // The first ones are at a splitter, and those with another turn are not.
      const largest = Math.max(0, ...asked.filter((_, i) => !o.turns[i]));
      return asked.map((rate, i) => (o.beside![i] ? largest : rate));
    },
    /** What those after it take, as a part of what it can do. */
    room = (q: (typeof parts)[number]) => {
      if (!q.outputs.length) return Infinity;
      let need = q.least ?? 0;
      for (const o of q.outputs) {
        // Most outputs have one belt, and that needs no lists.
        if (o.turns.length === 1 && o.belts.length && !o.beside && q.outputs.length === 1) {
          need = Math.max(need, wants[o.numbers[0]] / o.rate);
          continue;
        }
        const asked = askedOf(o);
        need = Math.max(need, sum(q.outputs.length > 1 ? asked.filter((_, i) => !o.belts[i]?.back) : asked) / o.rate);
      }
      return q.size ? q.size(need) : need;
    },
    /** How many copies the belts of one part of an input are enough for. */
    bringsFor = (i: (typeof parts)[number]["inputs"][number], g: (typeof i.groups)[number]) =>
      i.open || !(g.share > 0) ? Infinity : (g.belts.length === 1 ? offers[g.belts[0]] : sum(g.belts.map((l) => offers[l]))) / (i.need * g.share),
    /** Halfway to the new number, so that numbers that depend on each other come to rest. */
    step = (old: number, next: number) => (old === Infinity || next === Infinity ? next : (old + next) / 2),
    far = (old: number, next: number) => (old === next ? 0 : old === Infinity || next === Infinity ? Infinity : Math.abs(old - next) / Math.max(1, old, next)),
    /** All share the rate, and nobody gets less than its part that comes first. If that is too much, they share what there is. */
    parted = (rate: number, asked: number[], turns: number[], first: number[]) => {
      // One alone gets what it can take.
      if (asked.length === 1) return [Math.min(asked[0], rate)];
      const base = first.map((f, i) => Math.min(f, asked[i]));
      if (!(sum(base) > 0)) return share(rate, asked, turns);
      if (sum(base) >= rate) return share(rate, base, turns);
      // Those that would get less than their part get just that, and the others share what they leave.
      for (const held = new Set<number>(); ;) {
        const got = share(
            rate - sum([...held].map((i) => base[i])),
            asked.map((w, i) => (held.has(i) ? 0 : w)),
            turns,
          ),
          less = got.flatMap((v, i) => (!held.has(i) && v < base[i] * (1 - 1e-12) ? [i] : []));
        if (!less.length) return got.map((v, i) => (held.has(i) ? base[i] : v));
        for (const i of less) held.add(i);
      }
    },
    sendOut = () => {
      for (const [n, q] of parts.entries())
        for (const o of q.outputs) {
          // What its maker has beside its product is only as much as that product needs.
          const rate = o.rate * (q.outputs.length > 1 && o.onlyBack ? Math.min(can[n], room(q)) : can[n]);
          if (o.turns.length === 1 && o.belts.length && !o.beside) {
            const l = o.numbers[0];
            flows[l] = Math.min(wants[l], rate);
            offers[l] = Math.min(most[l], rate);
            continue;
          }
          const asked = askedOf(o),
            got = parted(rate, asked, o.turns, o.first);
          // What a belt could get if its end took all that comes: this says how much the item holds that end back.
          const alone = o.isFirst ? undefined : shareAlone(rate, asked, o.turns);
          for (const [i, l] of o.numbers.entries()) {
            flows[l] = got[i];
            const own = asked[i];
            if (!alone) asked[i] = Infinity;
            offers[l] = Math.min(most[l], alone ? alone[i] : parted(rate, asked, o.turns, o.first)[i]);
            asked[i] = own;
          }
          o.kept = got.slice(o.numbers.length);
        }
    };
  let steady = false;
  const nextCan = [...can],
    nextWants = [...wants];
  for (let pass = 0; pass < PASSES && !steady; pass++) {
    sendOut();
    for (const [n, q] of parts.entries()) {
      const comes = q.inputs.map((i) => (i.groups.length === 1 ? bringsFor(i, i.groups[0]) : Math.min(...i.groups.map((g) => bringsFor(i, g))))),
        after = q.inputs.length ? room(q) : Infinity;
      nextCan[n] = Math.min(q.most, ...comes);
      for (const [k, i] of q.inputs.entries()) {
        let others = Math.min(q.most, after);
        for (const [j, c] of comes.entries()) if (j !== k) others = Math.min(others, c);
        for (const g of i.groups) {
          // With a mix, too little of one part also holds back the others.
          const { share: part, belts } = g,
            all = part > 0 ? i.need * part * (i.groups.length > 1 ? Math.min(others, ...i.groups.filter((o) => o !== g).map((o) => bringsFor(i, o))) : others) : 0,
            offered = belts.length > 1 ? belts.map((l) => offers[l]) : undefined,
            // Several belts with the same item come in through a merger: it takes the same from each, until one has no more. A Priority Merger
            // first takes all from the input with the highest priority.
            taken = offered && sum(offered) > all ? share(all, offered, g.turns) : undefined;
          for (const [j, l] of belts.entries()) nextWants[l] = Math.min(most[l], taken ? taken[j] : all);
        }
      }
    }
    let moved = 0;
    for (const [numbers, next] of [
      [can, nextCan],
      [wants, nextWants],
    ])
      for (const [i, old] of numbers.entries()) {
        const now = step(old, next[i]);
        moved = Math.max(moved, far(old, now));
        numbers[i] = now;
      }
    steady = moved < SAME;
  }
  sendOut();
  const byId = (rates: number[]) => Object.fromEntries(known.map((l, i) => [l.id, rates[i]]));
  return {
    runs: Object.fromEntries(parts.map((q, n) => [q.id, Math.min(can[n], room(q))])),
    flows: byId(flows),
    wants: byId(wants),
    left: parts.flatMap((q, n) =>
      q.outputs.flatMap((o) => {
        const got = o.kept,
          // What is not at a splitter gets all that the others leave.
          others = sum(o.numbers.map((l) => flows[l])) + sum(got.filter((_, i) => o.rest[i].evenly)),
          all = o.rate * can[n];
        return o.rest.map((r, i) => ({ id: r.id, from: q.id, item: o.item, rate: all === Infinity ? Infinity : r.evenly ? got[i] : Math.max(0, all - others), kept: got[i] }));
      }),
    ),
    short: known.filter((_, i) => flows[i] < wants[i] * (1 - 1e-6) - 1e-6).map((l) => l.id),
    steady,
  };
}
