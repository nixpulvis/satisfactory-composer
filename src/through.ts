// What goes through the containers. The solver knows only machines and ends. Thus it gets a plan where each connection that leaves a container
// starts at the machines that fill it, and the container only takes what is left over. Then all goes back on the connections of the person.
import { type Cap, Item, ItemMap } from "satisfactory-engine/factory";
import type { Solution } from "./piece.ts";
import { hasMost, hasRate, timesThrough, type Gate } from "./gates.ts";
import { isOpen, outOf, shownAs } from "./outposts.ts";
import { isOverflow, storageFirst, takesRest, toSink, type Joint, type Place, type Plan, type Source, type Sources } from "./plan.ts";
import { ownSign, signOf, type Sign } from "./signs.ts";
import { isJoined, asksOf, fillsOf, isFull, DEPOT, passesOn, STORAGE, storageSource, takesParts, uploadOf } from "./sinks.ts";

/** A connection past one container or more. */
export interface Via extends Joint {
  /** The connections of the person that it stands for, in their order. */
  by: Joint[];
}
/** The connections that one of the solver stands for. */
export const stepsOf = (l: Joint): Joint[] => (l as Partial<Via>).by?.flatMap(stepsOf) ?? [l];
/** All that a container takes of an item, if the person set it. */
export interface Held {
  id: string;
  place: string;
  item: Item;
  rate: number;
  sign: Sign;
}
/** What the person puts in a container by hand: a place of the solver that has as much of the item as the ones after it need. */
export interface ByHand {
  id: string;
  place: string;
  item: Item;
}
export interface Past {
  plan: Plan;
  /** With those that only the solver has. */
  sources: Sources;
  hands: ByHand[];
  /** The place of the person that a place of the solver stands for. */
  ownerOf(id: string): string;
  /** The ends that only the solver has, for what fills the containers, and their connections. */
  fills: string[];
  /** Those of them that get nothing, because something at the output of the container takes all that is left. */
  blocked: Set<string>;
  /** The depots at the output of a container that fills, as "place item". They take all that they can upload, before the container fills. */
  before: Set<string>;
  caps: Cap[];
  held: Held[];
  /** Send some of what a place makes out of the outpost of a rate, if a container does that. */
  sendOut(s: Solution, from: string, gate: Gate, rate: number): boolean;
  /** How many times what a place sends out through a rate goes through it on its way. */
  timesOut(from: string, gate: Gate): number;
  /** Put the flows back on the connections of the person. */
  fill(s: Solution): void;
}
/** How many of an item one copy of what the person puts in counts as. It is so many that this counts as no machine where the solver takes the fewest. */
export const HANDFUL = 10000;
/** An item from the person. It has no size, no power and no openings. */
function handSource(item: Item): Source {
  const s = storageSource(STORAGE);
  return { ...s, key: `hand ${item}`, name: "By hand", piece: { ...s.piece, net: new ItemMap([[item, HANDFUL]]), ports: [] } };
}
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

/** What a container keeps to fill up is an end after it, which asks for that rate. The id of the end is also that of its connection. */
function withFills(plan: Plan, sources: Sources): { plan: Plan; owner: Map<string, string>; blocked: Set<string>; before: Set<string>; rooms: Map<string, number> } {
  const owner = new Map<string, string>(),
    blocked = new Set<string>(),
    before = new Set<string>(),
    uploads = new Map<string, ItemMap>(),
    /** What each of these depots uploads of all its items without a rate. */
    rooms = new Map<string, number>(),
    links: Joint[] = [],
    ends: Place[] = [],
    places = plan.places.map((p) => {
      if (!p.fills || !passesOn(p.source)) return p;
      const { fills: _all, ...rest } = p,
        fills = new ItemMap([...(fillsOf(p) ?? [])].filter(([item]) => isJoined(plan, p, item))),
        { asks: _, sends: __, ...bare } = rest;
      for (const [item, rate] of fills) {
        const id = `fill ${p.id} ${item}`,
          depots = plan.links.filter((l) => l.from === p.id && l.item === item && toSink(plan, sources, l)).map((l) => plan.places.find((q) => q.id === l.to)!);
        if (depots.some((q) => q.source !== DEPOT) || (isOpen(plan, p, item) && !hasMost(plan, p, item))) blocked.add(id);
        else
          for (const q of depots) {
            const asks = asksOf(plan, q) ?? new ItemMap(),
              room = uploadOf(plan) - sum([...asks.values()]);
            if (!(room > 1e-6)) continue;
            before.add(`${q.id} ${item}`);
            rooms.set(q.id, room);
            uploads.set(q.id, new ItemMap([...(uploads.get(q.id) ?? []), [item, room]]));
          }
        owner.set(id, p.id);
        ends.push({ ...bare, id, asks: new ItemMap([[item, rate]]) });
        links.push({ id, from: p.id, fromPort: "", to: id, toPort: "", item });
      }
      return rest;
    });
  if (!owner.size) return { plan, owner, blocked, before, rooms };
  // From here on, the rates are what a depot can upload. For several items together, that is a cap.
  const all = places.map((p) =>
    p.source === DEPOT && (p.asks || uploads.has(p.id)) ? { ...p, asks: new ItemMap([...(asksOf(plan, p) ?? []), ...(uploads.get(p.id) ?? [])]) } : p,
  );
  return { plan: { ...plan, upload: Infinity, places: [...all, ...ends], links: [...plan.links, ...links] }, owner, blocked, before, rooms };
}
/** flows are those of the plan with the containers, from the solution before, if there is one. Those in bare are without what fills containers. */
export function pastStorage(real: Plan, sources: Sources, flows?: Record<string, number>, bare = flows): Past {
  const { plan, owner, blocked, before, rooms } = withFills(real, sources),
    ownerOf = (id: string) => owner.get(id) ?? id,
    stores = plan.places.filter((p) => takesParts(p.source)),
    isStore = new Set(stores.map((p) => p.id)),
    outOfStore = plan.links.filter((l) => isStore.has(l.from)),
    sending = stores.filter((p) => p.sends);
  if (!outOfStore.length && !sending.length)
    return { plan, sources, hands: [], ownerOf, fills: [], blocked, before, caps: [], held: [], sendOut: () => false, timesOut: () => 1, fill: () => {} };
  const rests = new Set(outOfStore.filter((l) => toSink(plan, sources, l)).map((l) => l.id)),
    /** Those, and the ones that also ask for a rate. */
    takers = new Set(outOfStore.filter((l) => takesRest(plan, sources, l)).map((l) => l.id)),
    into = (id: string, item: Item) => plan.links.filter((l) => l.to === id && l.item === item),
    outFrom = (id: string, item: Item) => plan.links.filter((l) => l.from === id && l.item === item),
    /** The ways from the machines to the start of a connection, through the containers. */
    waysTo = (l: Joint, seen: string[] = []): Joint[][] =>
      !isStore.has(l.from) ? [[l]] : seen.includes(l.from) ? [] : into(l.from, l.item).flatMap((q) => waysTo(q, [...seen, l.from]).map((way) => [...way, l])),
    users = outOfStore
      .filter(
        (l) =>
          !rests.has(l.id) &&
          (!isStore.has(l.to) ||
            asksOf(
              plan,
              plan.places.find((p) => p.id === l.to)!,
            )?.get(l.item)),
      )
      .map((l) => ({ l, ways: waysTo(l) })),
    // Two ways can start with the same connection and end with the same one. They stay two.
    viaOf = (by: Joint[], from: string): Via => ({ ...by.at(-1)!, id: ["via", ...by.map((q) => q.id)].join(" "), from, fromPort: by[0].fromPort, by }),
    /** The ways from the containers that nothing fills. Containers that only fill each other count as one of those, too. */
    unfilled = (l: Joint, seen: string[] = []): Joint[][] => {
      const before = into(l.from, l.item).filter((q) => !seen.includes(q.from));
      return before.length ? before.flatMap((q) => unfilled(q, [...seen, l.from]).map((way) => [...way, l])) : [[l]];
    },
    // If no machine brings an item to a user, the person puts it in the first container by hand.
    isFed = (to: string, item: Item) => into(to, item).some((l) => !isStore.has(l.from)) || users.some((u) => u.l.to === to && u.l.item === item && u.ways.length),
    // Each source of a mix has a share of its own, thus one machine does not do the work of another one there.
    isMixed = (l: Joint) => !!plan.places.find((p) => p.id === l.to)?.mix?.get(l.item),
    byHand = users.filter(({ l, ways }) => (isMixed(l) ? !ways.length : !isFed(l.to, l.item))).flatMap(({ l }) => unfilled(l)),
    // A rate of a container that nothing fills is what the person puts in.
    handRates = stores.flatMap((p) =>
      [...((passesOn(p.source) && p.asks?.keys()) || [])]
        .filter((item) => signOf(p, `asks ${item}`) !== "<" && !into(p.id, item).length && outFrom(p.id, item).length)
        .map((item) => ({ from: p.id, item })),
    ),
    handIn = handRates.map(({ from, item }): Joint => ({ id: `into ${from} ${item}`, from: `hand ${from} ${item}`, fromPort: "", to: from, toPort: "", item })),
    hands = [
      ...new Map(
        [...byHand.map(([l]) => l), ...handRates].map(({ from, item }): [string, ByHand] => [`hand ${from} ${item}`, { id: `hand ${from} ${item}`, place: from, item }]),
      ).values(),
    ],
    vias = [...users.flatMap((u) => u.ways.map((by) => viaOf(by, by[0].from))), ...byHand.map((by) => viaOf(by, `hand ${by[0].from} ${by[0].item}`))],
    held = stores.flatMap((p) =>
      [...(p.asks ?? [])]
        .filter(([item]) => vias.some((v) => v.item === item && v.by.some((q) => q.from === p.id)))
        .map(([item, rate]): Held => ({ id: `most ${p.id} ${item}`, place: p.id, item, rate, sign: signOf(p, `asks ${item}`) })),
    ),
    /** What a container keeps of an item that it asks for, or sends to where all that is left goes. */
    keeps = new Map(
      held.map((h) => {
        const on = (some?: Record<string, number>) => sum(outFrom(h.place, h.item).filter((l) => !rests.has(l.id)).map((l) => some?.[l.id] ?? 0)); // prettier-ignore
        // At most asks for nothing, and how much is left for the others is known only after the first solution.
        return [h, h.sign === "<" || (h.sign === ">" && !flows) ? 0 : Math.max(0, h.rate - Math.max(on(flows), on(bare)))];
      }),
    ),
    /** The ones that keep nothing. Those that are not exact still take what is left over. */
    full = held.filter((h) => (!flows && h.sign === "=") || keeps.get(h)! < 1e-6),
    /** The containers that send an item of a place out of an outpost, with the ways to them. */
    sendersOf = (from: string, item: Item, outpost: string) =>
      sending
        .filter((c) => outOf(plan, c, item).some((o) => o.id === outpost))
        .flatMap((c) => into(c.id, item).flatMap((l) => waysTo(l)))
        .filter((way) => way[0].from === from),
    places = plan.places.map((p): Place => {
      const mine = held.filter((h) => h.place === p.id);
      if (mine.length)
        return {
          ...p,
          asks: new ItemMap(
            [...p.asks!].flatMap(([item, rate]) => {
              const h = mine.find((q) => q.item === item);
              return h && full.includes(h) ? [] : [[item, h ? keeps.get(h)! : rate]];
            }),
          ),
        };
      if (isStore.has(p.id)) return p;
      // Where an output has a rate, what a container sends out comes from the machines.
      const sends = sending.flatMap((c) =>
        [...c.sends!]
          .filter(([item, to]) => hasRate(plan, c, item) && shownAs(plan, p.id, to) && sendersOf(p.id, item, to).length)
          .filter(([item]) => (sources.get(p.source)?.piece.net.get(item) ?? 0) > 0),
      );
      return sends.length ? { ...p, sends: new ItemMap([...new ItemMap(sends), ...(p.sends ?? [])]) } : p;
    }),
    /** If it goes to a container that is full, and nothing after that takes what is left over. Then only the ways through it carry something. */
    isShut = (l: Joint, seen: string[] = []): boolean => {
      const to = plan.places.find((p) => p.id === l.to);
      return !!to && isFull(to) && !to.sends?.get(l.item) && !outFrom(to.id, l.item).some((q) => takers.has(q.id) || (isStore.has(q.to) && !seen.includes(q.to) && !isShut(q, [...seen, to.id]))); // prettier-ignore
    },
    past: Plan = {
      ...plan,
      places: [
        ...places,
        ...hands.map(({ id, place, item }): Place => {
          const { at, turns, in: level } = plan.places.find((p) => p.id === place)!;
          return { id, source: `hand ${item}`, at, turns, ...(level && { in: level }) };
        }),
      ],
      links: [...plan.links.filter((l) => !isStore.has(l.from) && !isShut(l)), ...vias, ...handIn].filter(
        (l) => !full.some((h) => h.sign === "=" && h.place === l.to && h.item === l.item),
      ),
    },
    /** The ones of an outpost with a rate for this item, that a connection or an output goes out of. */
    limited = (item: Item, leaves: (outpost: string) => boolean) =>
      (plan.outposts ?? []).some((o) => o.rates?.out?.get(item) !== undefined && ownSign(o, `out ${item}`) !== ">" && leaves(o.id)),
    leavesFrom = (l: Joint, outpost: string) => !!shownAs(plan, l.from, outpost) && !shownAs(plan, l.to, outpost),
    /** How much more an outpost with a rate lets in on a connection. */
    room = (s: Solution, l: Joint) => {
      const enters = (q: Joint, o: string) => q.item === l.item && !shownAs(plan, q.from, o) && !!shownAs(plan, q.to, o),
        rooms = (plan.outposts ?? [])
          .filter((o) => o.rates?.in?.get(l.item) !== undefined && ownSign(o, `in ${l.item}`) !== ">" && enters(l, o.id))
          .map((o) => o.rates!.in!.get(l.item)! - sum(plan.links.filter((q) => enters(q, o.id)).map((q) => s.flows[q.id] ?? 0)));
      return Math.max(0, Math.min(Infinity, ...rooms));
    },
    add = (s: Solution, id: string, rate: number) => (s.flows[id] = (s.flows[id] ?? 0) + rate),
    addSpare = (s: Solution, id: string, item: Item, rate: number) => (s.spare[id] = new ItemMap([...s.spare[id], [item, (s.spare[id]?.get(item) ?? 0) + rate]]));
  /** The ways of what a place sends out through a rate. They share it. times is how often one goes through it, on average. */
  const waysOut = (from: string, gate: Gate) => {
    const { item, outpost } = gate,
      toSinks = outOfStore
        .filter((l) => rests.has(l.id) && l.item === item && !isStore.has(l.to) && leavesFrom(l, outpost))
        .flatMap((l) => waysTo(l))
        .filter((way) => way[0].from === from),
      ways = toSinks.length ? toSinks : sendersOf(from, item, outpost),
      // The last step out of a container with nothing connected there is no connection.
      last = toSinks.length ? 0 : 1,
      all = sum(ways.flat().map((l) => timesThrough(plan, gate, l)));
    return { ways, times: ways.length ? Math.max(1, last + all / ways.length) : 1 };
  };
  /** What the containers got for the rates of the outposts. It goes on to the output, or to the sinks outside. */
  const sent: { way: Joint[]; gate: Gate; rate: number }[] = [];
  return {
    plan: past,
    sources: hands.length ? new Map([...sources, ...hands.map(({ item }) => handSource(item)).map((s) => [s.key, s] as const)]) : sources,
    hands,
    ownerOf,
    fills: [...owner.keys()],
    blocked,
    before,
    caps: [
      ...held
        .filter((h) => h.sign !== ">")
        .map((h) => ({ id: h.id, rate: h.rate, links: vias.filter((v) => v.item === h.item && v.by.some((q) => q.from === h.place)).map((v) => v.id), rest: [] })),
      ...[...rooms].map(([id, rate]) => ({ id: `upload ${id}`, rate, links: past.links.filter((l) => l.to === id && before.has(`${id} ${l.item}`)).map((l) => l.id), rest: [] })),
    ],
    held,
    sendOut(_, from, gate, rate) {
      const { ways } = waysOut(from, gate);
      for (const way of ways) sent.push({ way, gate, rate: rate / ways.length });
      return ways.length > 0;
    },
    timesOut: (from, gate) => waysOut(from, gate).times,
    fill(s) {
      // What each container gets that nothing after it needs.
      const rest = new Map<string, number>(),
        left = (id: string, item: Item) => rest.get(id + " " + item) ?? 0,
        put = (id: string, item: Item, rate: number) => rest.set(id + " " + item, left(id, item) + rate);
      for (const l of past.links) if (isStore.has(l.to) && !(l as Partial<Via>).by) put(l.to, l.item, s.flows[l.id] ?? 0);
      for (const { id } of handIn) delete s.flows[id];
      for (const { id, by } of vias) {
        const flow = s.flows[id] ?? 0;
        delete s.flows[id];
        for (const q of by) add(s, q.id, flow);
        if (isStore.has(by.at(-1)!.to)) put(by.at(-1)!.to, by[0].item, flow);
      }
      // Another solution of the same plan starts without them.
      for (const { way, gate, rate } of sent.splice(0)) {
        for (const q of way) add(s, q.id, rate);
        const end = way.at(-1)!.to;
        if (isStore.has(end)) addSpare(s, end, gate.item, rate);
      }
      // What is left goes on, through one container after the other.
      for (const item of new Set(plan.links.filter((l) => isStore.has(l.to)).map((l) => l.item))) {
        const done = new Set<string>(),
          ready = (c: Place) => !done.has(c.id) && into(c.id, item).every((l) => !isStore.has(l.from) || !takers.has(l.id) || done.has(l.from));
        for (let c; (c = stores.find(ready) ?? stores.find((p) => !done.has(p.id)));) {
          done.add(c.id);
          let have = left(c.id, item);
          const all = outFrom(c.id, item).filter((l) => takers.has(l.id) && !done.has(l.to) && !limited(item, (o) => leavesFrom(l, o))),
            to = storageFirst(plan, all),
            goesOut = isOpen(plan, c, item) && !limited(item, (id) => outOf(plan, c, item).some((o) => o.id === id)),
            ends = to.length + +goesOut;
          to.forEach((l, i) => {
            const part = Math.min(have / (ends - i), room(s, l));
            add(s, l.id, part);
            if (isStore.has(l.to)) put(l.to, item, part);
            have -= part;
          });
          if (goesOut) addSpare(s, c.id, item, have);
          // A sink gets what the storage beside it does not take.
          else
            all
              .filter((l) => !to.includes(l))
              .forEach((l, i, sinks) => {
                const part = Math.min(have / (sinks.length - i), room(s, l));
                add(s, l.id, part);
                have -= part;
              });
        }
      }
      for (const l of plan.links) s.flows[l.id] ??= 0;
      // A sink that gets nothing yet is there for when the storage is full.
      for (const l of outOfStore) if (isOverflow(plan, sources, l)) s.runs[l.to] ||= 1;
      for (const l of plan.links) if ((isStore.has(l.from) || isStore.has(l.to)) && s.flows[l.id] > 1e-6) for (const id of [l.from, l.to]) s.runs[id] ||= 1;
    },
  };
}
