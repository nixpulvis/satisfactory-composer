// AWESOME Sinks, and the storage, which works the same way in a plan. The app has one of its own, and a blueprint of the person can have one too. A sink gets only what the other connections leave
// over, thus it changes no other number.
import { Belt, Building, Factory, Lift, Machine, PowerLine, type BuildingPort, type BuildingData, type SplitterFilter, ItemMap, Item } from "satisfactory-engine/factory";
import { floorOf } from "./blocks.ts";
import { pieceOf } from "./piece.ts";
import { maxBelt, mostOn } from "./belts.ts";
import { needsOf, isElevator, neededOf, whyNotInPhase } from "./elevator.ts";
import type { Place, Plan, Source } from "./plan";
import { ownSign, setSign, signOf, type Sign } from "./signs.ts";

export const SINK = "sink";
export const SINK_NAME = "AWESOME Sink";
/** A place to keep what is left over. A plan counts it as a sink that takes all parts, but it needs no power and gives no points. */
export const STORAGE = "storage";
export const STORAGE_NAME = "Storage Container";
/** The larger container. It has two inputs and two outputs, one above the other. */
export const INDUSTRIAL = "storage industrial";
export const INDUSTRIAL_NAME = "Industrial Storage Container";
export const DEPOT = "depot";
export const DEPOT_NAME = "Dimensional Depot";
/** How much a depot uploads in a minute, from the wiki: without research, and with each of the four upgrades. */
export const UPLOADS = [15, 30, 60, 120, 240];
/** The research counts for all depots of a game. Without a word of the person, it is that of a new game. */
export const uploadOf = (plan: Pick<Plan, "upload">) => plan.upload ?? UPLOADS[0];
/** What each item gets of a full belt. A merger takes from its inputs in turn, thus all get the same, and what one of them does not need goes to the others. */
export function shareOf(rates: ItemMap, most: number): ItemMap {
  const some = [...rates].sort(([, a], [, b]) => a - b);
  return new ItemMap(
    some.map(([item, rate], i) => {
      const part = Math.min(rate, Math.max(0, most) / (some.length - i));
      most -= part;
      return [item, part];
    }),
  );
}
/** Each container with a Dimensional Depot Uploader on top. No place in a plan has it, but the layout counts the two as one (stacked.ts). */
export const STACK = "storage depot";
export const INDUSTRIAL_STACK = "storage industrial depot";
/** The parts of it, as the 3D view shows them: the container with the lift, and the uploader alone. */
export const BELOW = "storage below";
export const INDUSTRIAL_BELOW = "storage industrial below";
export const ONTOP = "depot on top";
/** The height of the top of the container. */
export const ON_TOP = 5;
export const ON_INDUSTRIAL = 9;
/** A merger or a splitter of the person (junctions.ts). It works as a container that keeps nothing. */
export const MERGER = "merger";
export const SPLITTER = "splitter";
/** A splitter whose outputs each have a rule of the person (smart.ts). */
export const SMART = "smart splitter";
/** A merger whose inputs each have a priority of the person (priority.ts). */
export const PRIORITY = "priority merger";
export const isMerger = (key?: string) => key === MERGER || key === PRIORITY;
export const isJunction = (key?: string) => isMerger(key) || key === SPLITTER || key === SMART;
/** The rules of its outputs that are for no item of their own. */
export type General = Exclude<SplitterFilter, Item | "none">;
/** What an output lets through. */
export type Rule = Item | General;
/** Their names in the game. */
export const GENERAL: Record<General, string> = { any: "Any item", undefined: "Any Undefined", overflow: "Overflow" };
export const isGeneral = (rule?: Rule): rule is General => typeof rule === "string";
/** The rule that a text means. */
export const ruleOf = (text: string): Rule => (text in GENERAL ? (text as General) : Item.of(text));
/** One where the page chooses the opening of each belt. At a Smart Splitter and a Priority Merger, the person does. */
export const picksSides = (key?: string) => key === MERGER || key === SPLITTER;
/** A Space Elevator is one too: it keeps what comes, and stops an item that it has enough of. */
const STORAGES = [STORAGE, INDUSTRIAL, DEPOT, STACK, INDUSTRIAL_STACK, BELOW, INDUSTRIAL_BELOW, ONTOP];
export const isStorage = (key?: string) => STORAGES.includes(key ?? "") || isElevator(key);
/** It takes any part and gives no points for it: a storage, a merger or a splitter. */
export const takesParts = (key?: string) => isStorage(key) || isJunction(key);
/** A container brings on what comes to it, and so do a merger and a splitter. From a depot, nothing comes back. */
export const passesOn = (key?: string) => key === STORAGE || key === INDUSTRIAL || isJunction(key);
/** All that this source does is to take what is left over. */
export const isSink = (s?: Source) => !!s && !s.piece.net.size && s.piece.ports.some((p) => p.sink);

/** A sink on its foundations. Its input is at the side where the items of a factory come from. */
export function sinkSource(): Source {
  const sink = new Building("ResourceSink", { id: "0", at: [9, 1, 6], turns: -1 }),
    belt = new Belt([[0, 2, 6], sink.inputs[0]], { id: "1", mark: Belt.speeds.length }),
    pole = new Building("PowerPoleMk1", { id: "2", at: [1, 1, 1] }),
    factory = new Factory({ name: SINK_NAME, designer: [2, 2, 3], buildings: [sink, belt, pole, new PowerLine(pole, sink, { id: "3" }), ...floorOf(16, 16)] });
  return { key: SINK, name: SINK_NAME, factory, piece: pieceOf(factory) };
}

/** Openings from the lowest to the highest one. */
const upwards = (ports: BuildingPort[]) => [...ports].sort((a, b) => a.at[1] - b.at[1]);

/**
 * A container, a Dimensional Depot Uploader, or the one with the other on top, on its foundations. The input is at the same side as that of a sink.
 * On a container, one lift brings the uploader what comes out of the container, and on an industrial one, what comes out of its upper output.
 */
export function storageSource(key = STORAGE): Source {
  const mark = Belt.speeds.length,
    industrial = key === INDUSTRIAL || key === INDUSTRIAL_STACK,
    withDepot = key === STACK || key === INDUSTRIAL_STACK,
    // The input of an uploader is at its other end.
    body =
      key === DEPOT
        ? new Building("CentralStorage", { id: "0", at: [7.9, 1, 4], turns: -1 })
        : new Building(industrial ? "StorageContainerMk2" : "StorageContainerMk1", { id: "0", at: [8, 1, 4], turns: 1 }),
    belts = upwards(body.inputs).map((input, i) => new Belt([[0, input.at[1], 4], input], { id: String(1 + i), mark })),
    buildings: Building[] = [body, ...belts];
  for (const [i, output] of upwards(body.outputs).entries()) {
    const id = String(buildings.length),
      above = String(buildings.length + 1);
    if (!withDepot || i < body.outputs.length - 1) {
      buildings.push(new Belt([output, [16, output.at[1], 4]], { id, mark }));
      continue;
    }
    // From the highest output of a container, it is 4 m to the input of what stands on it. Both ends of the lift look to them.
    const ends = [body.id, above].map((to, k) => ({ name: `ConveyorAny${k}`, pipe: false, to: [to, k ? "Input0" : output.name] as [string, string] }));
    buildings.push(
      new Lift({ id, at: [14, output.at[1], 4], height: 4, turns: 2, mark, ends }),
      new Building("CentralStorage", { id: above, at: [8, industrial ? ON_INDUSTRIAL : ON_TOP, 4], turns: 1 }),
    );
  }
  buildings.push(...floorOf(16, 8));
  const name = key === DEPOT ? DEPOT_NAME : industrial ? INDUSTRIAL_NAME : STORAGE_NAME,
    factory = new Factory({ name, designer: [2, 1, 1 + Number(industrial) + Number(withDepot)], buildings }),
    piece = pieceOf(factory);
  return {
    key,
    name,
    factory,
    piece: { ...piece, ports: piece.ports.map((q) => (q.out ? q : { ...q, sink: true, stores: true })) },
  };
}
/** The container of a stack, with the lift to what is on it, or the uploader on it. All openings of the container are still there. */
export function stackPart(key: typeof BELOW | typeof INDUSTRIAL_BELOW | typeof ONTOP): Source {
  const { factory, piece } = storageSource(key === INDUSTRIAL_BELOW ? INDUSTRIAL_STACK : STACK),
    { name, piece: own } = storageSource(key === BELOW ? STORAGE : key === ONTOP ? DEPOT : INDUSTRIAL),
    space = { ...piece.space, max: piece.space.max.map((v, i) => (i === 1 ? v - ON_TOP : v)) as BuildingData["position"] },
    isTop = (b: BuildingData) => b.type === "CentralStorage",
    buildings = factory.buildings
      .filter((b) => isTop(b) === (key === ONTOP))
      .map((b) => (isTop(b) ? { ...b, position: [b.position[0], 0, b.position[2]] as BuildingData["position"] } : b));
  return {
    key,
    name,
    factory: factory.with({ name, buildings }),
    piece:
      key !== ONTOP
        ? { ...own, space: { min: own.space.min, max: [own.space.max[0], key === BELOW ? ON_TOP : ON_INDUSTRIAL, own.space.max[2]] } }
        : {
            ...piece,
            space,
            built: space,
            ports: [],
            floorBelow: 0,
          },
  };
}
/** If this sink or this storage takes an item. */
export const sinksIt = (s: Source, item: Item) => isSink(s) && (isElevator(s.key) ? neededOf(s.key, item) > 0 : takesParts(s.key) ? !item.isFluid : item.sinkPoints > 0);

/** The items that come to a sink, each one once. */
export const sunkAt = (plan: Plan, id: string) => [...new Set(plan.links.filter((l) => l.to === id).map((l) => l.item))];
/** An input of an outpost that is for no item yet has one of these in place of an item, such as "any 1". Places with the same one share that input. */
export const isAny = (item?: Item) => !!item?.key.startsWith("any ");
/** The same, if a row of a card is for such an input: then that is its port. */
export const anyOf = (port?: string) => (port?.startsWith("any ") ? Item.of(port) : undefined);
/** The items that come to a place, also those that only its outpost waits for. */
export const comesTo = (plan: Plan, { id, gets }: Pick<Place, "id" | "gets">) => [...new Set([...sunkAt(plan, id), ...[...(gets?.keys() ?? [])].filter((i) => !isAny(i))])];
/** The items that a container has: what comes in, and what goes out, also if nothing brings it yet. */
export function storedAt(plan: Plan, { id, source, sends, gets, rules }: Place): Item[] {
  if (!passesOn(source)) return [];
  return [
    ...new Set([
      ...comesTo(plan, { id, gets }),
      ...plan.links.filter((l) => l.from === id).map((l) => l.item),
      ...(sends?.keys() ?? []),
      ...Object.values(rules ?? {}).filter((r): r is Item => !isGeneral(r)),
    ]),
  ];
}
/** If an item comes to a sink or a storage. What nothing brings to a container, the person puts in by hand, if it goes on from there. */
export const isJoined = ({ links }: Pick<Plan, "links">, { id, source }: Pick<Place, "id" | "source">, item: Item, byHand = false) =>
  links.some((l) => l.item === item && (l.to === id || (byHand && passesOn(source) && l.from === id)));
/** The items with a rate that nothing is connected for, such as those of a copy. The rates wait for a connection. */
export const waitingAt = (plan: Pick<Plan, "links">, p: Place) =>
  [...new Set([...(p.asks?.keys() ?? []), ...(p.fills?.keys() ?? [])])].filter((i) => !isJoined(plan, p, i, true) && !p.gets?.get(i));
/** If an outpost has a place in it, also in another outpost in there. */
function holds(plan: Pick<Plan, "outposts">, outpost: string, level: Place["in"]): boolean {
  for (let at = level; at; at = plan.outposts?.find((o) => o.id === at)?.in) if (at === outpost) return true;
  return false;
}
/** If a person can put it on standby by itself. Containers, depots, mergers and splitters stop only with an outpost around them. */
export const canStandBy = ({ source }: Pick<Place, "source">) => !takesParts(source) || isElevator(source);
/** If a place is on standby, by itself or with an outpost around it. */
export const isOnStandby = (plan: Pick<Plan, "outposts">, p: Place) => (canStandBy(p) && !!p.standby) || !!plan.outposts?.some((o) => o.standby && holds(plan, o.id, p.in));
/** What stores items can be full: a container, a depot and a Space Elevator. */
export const canBeFull = ({ source }: Pick<Place, "source">) => isStorage(source);
/** If the person said that it is full. Then it takes in only what goes on from it. */
export const isFull = (p: Pick<Place, "source" | "full">) => canBeFull(p) && !!p.full;
/** If an item of a place waits at the inputs of outposts, where nothing is connected to it yet, and all of them are on standby. */
export const waitsOnStandby = (plan: Pick<Plan, "outposts">, p: Place, item: Item) => {
  const ids = p.brings?.get(item) ?? [];
  return ids.length > 0 && ids.every((id) => plan.outposts?.some((o) => o.standby && holds(plan, o.id, id)));
};
/**
 * What the input rates of outposts bring to a sink. Where all that comes in of an item goes to sinks, also past containers, mergers and splitters, they
 * ask for the rate, as a machine there would use all of it, and those without a rate of their own share it. Nothing for an item that a machine takes too.
 */
export function broughtIn(plan: Plan, p: Place, only?: string): ItemMap {
  const rated = (plan.outposts ?? []).filter((o) => o.rates?.in && (!only || o.id === only));
  if (!rated.length || plan.asked) return new ItemMap();
  const placeOf = (id: string) => plan.places.find((q) => q.id === id),
    isEnd = (q?: Place) => !!q && (q.source === SINK || isStorage(q.source)),
    /**
     * The sinks that get all of an item that comes in, and how many times it comes in on the way there: past a container outside, that can be twice.
     * Nothing if something else has a part in it.
     */
    endsIn = (outpost: string, item: Item): Map<Place, number> | undefined => {
      const runs = (id: string) => !placeOf(id) || !isOnStandby(plan, placeOf(id)!),
        own = plan.links.filter((l) => l.item === item && runs(l.from) && runs(l.to)),
        enters = (l: Plan["links"][number]) => !holds(plan, outpost, placeOf(l.from)?.in) && holds(plan, outpost, placeOf(l.to)?.in),
        reached = new Set(own.filter(enters).map((l) => l.to)),
        ends: Place[] = [];
      for (const id of reached) {
        const q = placeOf(id),
          on = own.filter((l) => l.from === id);
        if (!q || (on.length ? !passesOn(q.source) || q.asks?.get(item) || q.fills?.get(item) : !isEnd(q)) || q.sends?.get(item)) return;
        if (!on.length) ends.push(q);
        for (const l of on) reached.add(l.to);
      }
      // What something else brings there too is not in the rate.
      if (!own.every((l) => !reached.has(l.to) || reached.has(l.from) || enters(l))) return;
      /** Not a number if there are ways that differ, or a loop. */
      const timesTo = (id: string, seen: string[] = []): number => {
        if (seen.includes(id)) return NaN;
        const ways = own.filter((l) => l.to === id).map((l) => +enters(l) + (reached.has(l.from) ? timesTo(l.from, [...seen, id]) : 0));
        return ways.every((n) => n === ways[0]) ? ways[0] : NaN;
      };
      const times = new Map(ends.map((q) => [q, timesTo(q.id)]));
      return [...times.values()].every((n) => n > 0) ? times : undefined;
    };
  return new ItemMap(
    sunkAt(plan, p.id).flatMap((item) => {
      const parts = rated.flatMap((o) => {
        // At most asks for nothing.
        const rate = ownSign(o, `in ${item}`) === "<" ? 0 : (o.rates!.in!.get(item) ?? 0),
          ends = rate ? endsIn(o.id, item) : undefined;
        if (!ends) return [];
        const all = [...ends],
          free = all.filter(([q]) => !q.asks?.get(item) && !q.points && !q.minutes),
          left = rate - all.reduce((sum, [q, times]) => sum + times * (signOf(q, `asks ${item}`) === "<" ? 0 : (q.asks?.get(item) ?? 0)), 0);
        return free.some(([q]) => q.id === p.id) && left > 1e-6 ? [left / free.reduce((sum, [, times]) => sum + times, 0)] : [];
      });
      return parts.length ? [[item, Math.min(...parts)] as const] : [];
    }),
  );
}
/** The same plan, where the sinks have what the input rates bring to them as rates of their own. The solver takes containers away, and then nobody can tell. */
export function withBroughtIn(plan: Plan): Plan {
  if (!plan.outposts?.some((o) => o.rates?.in)) return plan;
  const placed = plan.places.map((p) => {
    const more = p.points || p.minutes ? new ItemMap() : broughtIn(plan, p);
    if (!more.size) return p;
    const q = { ...p, asks: new ItemMap([...more, ...(p.asks ?? [])]) };
    // Where more can come in than the rate, the sinks take that too.
    for (const item of more.keys())
      if (!p.asks?.get(item) && plan.outposts!.filter((o) => o.rates?.in?.get(item) && holds(plan, o.id, p.in)).every((o) => ownSign(o, `in ${item}`) === ">"))
        setSign(q, `asks ${item}`, ">");
    return q;
  });
  return { ...plan, places: placed, asked: true };
}
/**
 * How much of each item a sink or a storage asks for in a minute: the rates that the person set. If the person set points, the items without a rate
 * bring the rest of them, all with the same rate. If the person set a time for a Space Elevator, the parts without a rate come just fast enough for it.
 * A rate counts only with a connection. The input rate of an outpost can ask for more items.
 */
export function asksOf(plan: Plan, p: Place): ItemMap | undefined {
  if (isOnStandby(plan, p)) return;
  const { id, source } = p,
    // At most is no reason to bring anything.
    points = signOf(p, "points") === "<" ? undefined : p.points,
    minutes = signOf(p, "minutes") === ">" ? undefined : p.minutes,
    some = [...(p.asks ?? [])].filter(([i]) => signOf(p, `asks ${i}`) !== "<" && isJoined(plan, p, i, true)),
    all = new ItemMap([...((!p.points && !p.minutes && broughtIn(plan, p)) || []), ...some]),
    asks = all.size ? all : undefined;
  // It can't ask for more than it uploads.
  if (source === DEPOT && asks) return shareOf(asks, uploadOf(plan));
  if (minutes && isElevator(source)) {
    const parts = needsOf(source).filter(([i]) => !p.asks?.get(i) && isJoined(plan, p, i));
    return parts.length ? new ItemMap([...(asks ?? []), ...parts.map(([i, count]): [Item, number] => [i, count / minutes])]) : asks;
  }
  if (!points) return asks;
  const free = sunkAt(plan, id).filter((i) => !p.asks?.get(i) && i.sinkPoints > 0),
    rest = points - [...(asks ?? [])].reduce((sum, [i, rate]) => sum + rate * i.sinkPoints, 0),
    each = rest / free.reduce((sum, i) => sum + i.sinkPoints, 0);
  return rest > 1e-6 && free.length ? new ItemMap([...(asks ?? []), ...free.map((i): [Item, number] => [i, each])]) : asks;
}
/** The sign of what it asks for of an item. A shorter time is a higher rate. */
function askSign(p: Place, item: Item): Sign {
  if (p.asks?.get(item)) return signOf(p, `asks ${item}`);
  if (p.minutes) return ({ "<": ">", "=": "=", ">": "<" } as const)[signOf(p, "minutes")];
  return p.points ? signOf(p, "points") : "=";
}
/** If it asks for a rate of an item, and also takes what is left over. */
export const takesMore = (plan: Plan, p: Place, item: Item) => askSign(p, item) === ">" && !!asksOf(plan, p)?.get(item);
/** What a container keeps of each item to fill up. At most is no reason to bring anything. */
export function fillsOf(p: Place): ItemMap | undefined {
  // What is full keeps nothing more.
  const some = isFull(p) ? [] : [...(p.fills ?? [])].filter(([i]) => signOf(p, `fills ${i}`) !== "<");
  return some.length ? new ItemMap(some) : undefined;
}
/** If a sink or a storage asks for a rate of something, in any way. */
export const asksForSome = (plan: Plan, p: Place) => !!(asksOf(plan, p) || (p.points && signOf(p, "points") !== "<" && !isOnStandby(plan, p)));
/** What the person can do with an item that a sink does not take. */
export function whyNotSunk(item: Item, s?: Source): string {
  if (s && isElevator(s.key)) return whyNotInPhase(s.key, item);
  if (takesParts(s?.key)) return `A ${s!.name} takes no fluids.`;
  if (!item.isFluid) return `An ${SINK_NAME} doesn't take ${item.name}.`;
  const packed = new Machine("Packager").recipes.find((r) => r.in.some(([i]) => i === item) && r.out[0][0].sinkPoints);
  return `An ${SINK_NAME} takes no fluids.` + (packed ? ` It does take ${packed.out[0][0].name}.` : "");
}
/** The sink that is best for more items: one at the same level that has room on its belt, and no rate of the person. */
export function sinkWithRoom(plan: Plan, sources: Map<string, Source>, flows: Record<string, number>, level: Place["in"], rate: number): Place | undefined {
  const most = mostOn(false, maxBelt(plan));
  return plan.places.find(
    (p) =>
      p.in === level &&
      !p.asks &&
      !p.points &&
      !isOnStandby(plan, p) &&
      !takesParts(p.source) &&
      isSink(sources.get(p.source)) &&
      plan.links.reduce((sum, l) => sum + (l.to === p.id ? (flows[l.id] ?? 0) : 0), rate) <= most,
  );
}
