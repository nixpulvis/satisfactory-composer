// AWESOME Sinks, and the storage, which works the same way in a plan. The app has one of its own, and a blueprint of the person can have one too. A sink gets only what the other connections leave
// over, thus it changes no other number.
import type { Blueprint, Building } from "satisfactory-engine/blueprint";
import { BELTS, RECIPES, isFluid, itemName, pieceOf, sinkPoints } from "satisfactory-engine/plan";
import { maxBelt, mostOn } from "./belts.ts";
import { isElevator, neededOf, phaseOf, whyNotInPhase } from "./elevator.ts";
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
export function shareOf(rates: Record<string, number>, most: number): Record<string, number> {
  const some = Object.entries(rates).sort(([, a], [, b]) => a - b);
  return Object.fromEntries(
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
/** The rules of its outputs that are for no item of their own, in the words of the game. */
export const GENERAL: Record<string, string> = { any: "Any item", undefined: "Any Undefined", overflow: "Overflow" };
export const isGeneral = (rule?: string) => !!rule && Object.hasOwn(GENERAL, rule);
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
export const isSink = (s?: Source) => !!s && !Object.keys(s.piece.net).length && s.piece.ports.some((p) => p.sink);

/** A sink on its foundations. Its input is at the side where the items of a factory come from. */
export function sinkSource(): Source {
  const TURNED: Building["rotation"] = [0, Math.SQRT1_2, 0, Math.SQRT1_2],
    buildings: Building[] = [],
    add = (type: string, position: Building["position"], more: Partial<Building> = {}) =>
      buildings.push({ id: String(buildings.length), type, position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...more });
  add("ResourceSink", [9, 1, 6], { rotation: TURNED, ends: [{ name: "Input0", pipe: false, to: ["1", "ConveyorAny1"] }] });
  add("ConveyorBeltMk" + BELTS.length, [0, 2, 6], {
    path: [
      [0, 0, 0],
      [4, 0, 0],
    ],
    ends: [
      { name: "ConveyorAny0", pipe: false },
      { name: "ConveyorAny1", pipe: false, to: ["0", "Input0"] },
    ],
  });
  add("PowerPoleMk1", [1, 1, 1]);
  add("PowerLine", [0, 0, 0], { wire: ["2", "0"] });
  for (const x of [4, 12]) for (const z of [4, 12]) add("Foundation_8x1_01", [x, 0.5, z]);
  const blueprint: Blueprint = { name: SINK_NAME, description: "", designer: [2, 2, 3], cost: [], buildings, gameBuild: 0 };
  return { key: SINK, name: SINK_NAME, blueprint, piece: pieceOf(blueprint) };
}

/**
 * A container, a Dimensional Depot Uploader, or the one with the other on top, on its foundations. The input is at the same side as that of a sink.
 * On a container, one lift brings the uploader what comes out of the container, and on an industrial one, what comes out of its upper output.
 */
export function storageSource(key = STORAGE): Source {
  const TURNED: Building["rotation"] = [0, Math.SQRT1_2, 0, Math.SQRT1_2],
    BACK: Building["rotation"] = [0, -Math.SQRT1_2, 0, Math.SQRT1_2],
    MARK = BELTS.length,
    industrial = key === INDUSTRIAL || key === INDUSTRIAL_STACK,
    withDepot = key === STACK || key === INDUSTRIAL_STACK,
    buildings: Building[] = [],
    add = (type: string, position: Building["position"], more: Partial<Building> = {}) =>
      buildings.push({ id: String(buildings.length), type, position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...more }),
    /** The openings of the container, each with the height of its belt. */
    outputs = industrial ? ["Output2", "Output3"] : ["Output1"],
    inputs = industrial ? ["Input0", "Input1"] : ["Input0"],
    heights = [2, 6],
    // The building comes first, then a belt for each input, and then what is at each output.
    joined = [
      ...inputs.map((name, i) => ({ name, pipe: false, to: [String(1 + i), "ConveyorAny1"] as [string, string] })),
      ...outputs.map((name, i) => ({ name, pipe: false, to: [String(1 + inputs.length + i), "ConveyorAny0"] as [string, string] })),
    ],
    belt = (x: number, y: number, ends: Building["ends"]) =>
      add("ConveyorBeltMk" + MARK, [x, y, 4], {
        path: [
          [0, 0, 0],
          [4, 0, 0],
        ],
        ends,
      });
  // The input of an uploader is at its other end.
  if (key === DEPOT) add("CentralStorage", [7.9, 1, 4], { rotation: BACK, ends: [joined[0]] });
  else add(industrial ? "StorageContainerMk2" : "StorageContainerMk1", [8, 1, 4], { rotation: TURNED, ends: joined });
  inputs.forEach((name, i) =>
    belt(0, heights[i], [
      { name: "ConveyorAny0", pipe: false },
      { name: "ConveyorAny1", pipe: false, to: ["0", name] },
    ]),
  );
  if (key !== DEPOT)
    outputs.forEach((name, i) => {
      const from = { name: "ConveyorAny0", pipe: false, to: ["0", name] as [string, string] };
      if (!withDepot || i < outputs.length - 1) return belt(12, heights[i], [from, { name: "ConveyorAny1", pipe: false }]);
      // From the highest output of a container, it is 4 m to the input of what stands on it. Both ends of the lift look to them.
      const lift = String(buildings.length);
      add("ConveyorLiftMk" + MARK, [14, heights[i], 4], {
        rotation: [0, 1, 0, 0],
        top: [0, 4, 0],
        ends: [from, { name: "ConveyorAny1", pipe: false, to: [String(buildings.length + 1), "Input0"] }],
      });
      add("CentralStorage", [8, industrial ? ON_INDUSTRIAL : ON_TOP, 4], { rotation: TURNED, ends: [{ name: "Input0", pipe: false, to: [lift, "ConveyorAny1"] }] });
    });
  for (const x of [4, 12]) add("Foundation_8x1_01", [x, 0.5, 4]);
  const name = key === DEPOT ? DEPOT_NAME : industrial ? INDUSTRIAL_NAME : STORAGE_NAME,
    blueprint: Blueprint = { name, description: "", designer: [2, 1, 1 + Number(industrial) + Number(withDepot)], cost: [], buildings, gameBuild: 0 },
    piece = pieceOf(blueprint),
    // The library does not know how high these are.
    tall: Record<string, number> = { CentralStorage: 4.4, StorageContainerMk2: 8 },
    top = Math.max(piece.max[1], ...buildings.map((b) => b.position[1] + (tall[b.type] ?? 0))),
    raised = ([x, , z]: Source["piece"]["max"]): Source["piece"]["max"] => [x, top, z],
    max = raised(piece.max),
    tight = { ...piece.tight, max: raised(piece.tight.max) };
  return { key, name, blueprint, piece: { ...piece, max, tight, ports: piece.ports.map((q) => (q.out ? q : { ...q, sink: true, stores: true })) } };
}
/** The container of a stack, with the lift to what is on it, or the uploader on it. All openings of the container are still there. */
export function stackPart(key: typeof BELOW | typeof INDUSTRIAL_BELOW | typeof ONTOP): Source {
  const { blueprint, piece } = storageSource(key === INDUSTRIAL_BELOW ? INDUSTRIAL_STACK : STACK),
    { name, piece: own } = storageSource(key === BELOW ? STORAGE : key === ONTOP ? DEPOT : INDUSTRIAL),
    isTop = (b: Building) => b.type === "CentralStorage",
    buildings = blueprint.buildings
      .filter((b) => isTop(b) === (key === ONTOP))
      .map((b) => (isTop(b) ? { ...b, position: [b.position[0], 0, b.position[2]] as Building["position"] } : b));
  return {
    key,
    name,
    blueprint: { ...blueprint, name, buildings },
    piece:
      key !== ONTOP
        ? { ...own, max: [own.max[0], key === BELOW ? ON_TOP : ON_INDUSTRIAL, own.max[2]] }
        : {
            ...piece,
            max: [piece.max[0], piece.max[1] - ON_TOP, piece.max[2]],
            tight: { min: piece.min, max: [piece.max[0], piece.max[1] - ON_TOP, piece.max[2]] },
            ports: [],
            slab: 0,
          },
  };
}
/** If this sink or this storage takes an item. */
export const sinksIt = (s: Source, item: string) => isSink(s) && (isElevator(s.key) ? neededOf(s.key, item) > 0 : takesParts(s.key) ? !isFluid(item) : sinkPoints(item) > 0);

/** The items that come to a sink, each one once. */
export const sunkAt = (plan: Plan, id: string) => [...new Set(plan.links.filter((l) => l.to === id).map((l) => l.item))];
/** An input of an outpost that is for no item yet has one of these in place of an item, such as "any 1". Places with the same one share that input. */
export const isAny = (item?: string) => !!item?.startsWith("any ");
/** The items that come to a place, also those that only its outpost waits for. */
export const comesTo = (plan: Plan, { id, gets }: Pick<Place, "id" | "gets">) => [...new Set([...sunkAt(plan, id), ...Object.keys(gets ?? {}).filter((i) => !isAny(i))])];
/** The items that a container has: what comes in, and what goes out, also if nothing brings it yet. */
export function storedAt(plan: Plan, { id, source, sends, gets, rules }: Place): string[] {
  if (!passesOn(source)) return [];
  return [
    ...new Set([
      ...comesTo(plan, { id, gets }),
      ...plan.links.filter((l) => l.from === id).map((l) => l.item),
      ...Object.keys(sends ?? {}),
      ...Object.values(rules ?? {}).filter((r) => !isGeneral(r)),
    ]),
  ];
}
/** If an item comes to a sink or a storage. What nothing brings to a container, the person puts in by hand, if it goes on from there. */
export const isJoined = ({ links }: Pick<Plan, "links">, { id, source }: Pick<Place, "id" | "source">, item: string, byHand = false) =>
  links.some((l) => l.item === item && (l.to === id || (byHand && passesOn(source) && l.from === id)));
/** The items with a rate that nothing is connected for, such as those of a copy. The rates wait for a connection. */
export const waitingAt = (plan: Pick<Plan, "links">, p: Place) => [...new Set(Object.keys({ ...p.asks, ...p.fills }))].filter((i) => !isJoined(plan, p, i, true) && !p.gets?.[i]);
/** If an outpost has a place in it, also in another outpost in there. */
function holds(plan: Pick<Plan, "outposts">, outpost: string, level: Place["in"]): boolean {
  for (let at = level; at; at = plan.outposts?.find((o) => o.id === at)?.in) if (at === outpost) return true;
  return false;
}
/** If a person can put it on standby by itself. Containers, depots, mergers and splitters stop only with an outpost around them. */
export const canStandBy = ({ source }: Pick<Place, "source">) => !takesParts(source) || isElevator(source);
/** If a place is on standby, by itself or with an outpost around it. */
export const isOnStandby = (plan: Pick<Plan, "outposts">, p: Place) => (canStandBy(p) && !!p.standby) || !!plan.outposts?.some((o) => o.standby && holds(plan, o.id, p.in));
/** If an item of a place waits at the inputs of outposts, where nothing is connected to it yet, and all of them are on standby. */
export const waitsOnStandby = (plan: Pick<Plan, "outposts">, p: Place, item: string) => {
  const ids = p.brings?.[item] ?? [];
  return ids.length > 0 && ids.every((id) => plan.outposts?.some((o) => o.standby && holds(plan, o.id, id)));
};
/**
 * What the input rates of outposts bring to a sink. Where all that comes in of an item goes to sinks, also past containers, mergers and splitters, they
 * ask for the rate, as a machine there would use all of it, and those without a rate of their own share it. Nothing for an item that a machine takes too.
 */
export function broughtIn(plan: Plan, p: Place, only?: string): Record<string, number> {
  const rated = (plan.outposts ?? []).filter((o) => o.rates?.in && (!only || o.id === only));
  if (!rated.length || plan.asked) return {};
  const placeOf = (id: string) => plan.places.find((q) => q.id === id),
    isEnd = (q?: Place) => !!q && (q.source === SINK || isStorage(q.source)),
    /**
     * The sinks that get all of an item that comes in, and how many times it comes in on the way there: past a container outside, that can be twice.
     * Nothing if something else has a part in it.
     */
    endsIn = (outpost: string, item: string): Map<Place, number> | undefined => {
      const runs = (id: string) => !placeOf(id) || !isOnStandby(plan, placeOf(id)!),
        own = plan.links.filter((l) => l.item === item && runs(l.from) && runs(l.to)),
        enters = (l: Plan["links"][number]) => !holds(plan, outpost, placeOf(l.from)?.in) && holds(plan, outpost, placeOf(l.to)?.in),
        reached = new Set(own.filter(enters).map((l) => l.to)),
        ends: Place[] = [];
      for (const id of reached) {
        const q = placeOf(id),
          on = own.filter((l) => l.from === id);
        if (!q || (on.length ? !passesOn(q.source) || q.asks?.[item] || q.fills?.[item] : !isEnd(q)) || q.sends?.[item]) return;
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
  return Object.fromEntries(
    sunkAt(plan, p.id).flatMap((item) => {
      const parts = rated.flatMap((o) => {
        // At most asks for nothing.
        const rate = ownSign(o, `in ${item}`) === "<" ? 0 : o.rates!.in![item],
          ends = rate ? endsIn(o.id, item) : undefined;
        if (!ends) return [];
        const all = [...ends],
          free = all.filter(([q]) => !q.asks?.[item] && !q.points && !q.minutes),
          left = rate - all.reduce((sum, [q, times]) => sum + times * (signOf(q, `asks ${item}`) === "<" ? 0 : (q.asks?.[item] ?? 0)), 0);
        return free.some(([q]) => q.id === p.id) && left > 1e-6 ? [left / free.reduce((sum, [, times]) => sum + times, 0)] : [];
      });
      return parts.length ? [[item, Math.min(...parts)]] : [];
    }),
  );
}
/** The same plan, where the sinks have what the input rates bring to them as rates of their own. The solver takes containers away, and then nobody can tell. */
export function withBroughtIn(plan: Plan): Plan {
  if (!plan.outposts?.some((o) => o.rates?.in)) return plan;
  const placed = plan.places.map((p) => {
    const more = p.points || p.minutes ? {} : broughtIn(plan, p);
    if (!Object.keys(more).length) return p;
    const q = { ...p, asks: { ...more, ...p.asks } };
    // Where more can come in than the rate, the sinks take that too.
    for (const item of Object.keys(more))
      if (!p.asks?.[item] && plan.outposts!.filter((o) => o.rates?.in?.[item] && holds(plan, o.id, p.in)).every((o) => ownSign(o, `in ${item}`) === ">"))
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
export function asksOf(plan: Plan, p: Place): Record<string, number> | undefined {
  if (isOnStandby(plan, p)) return;
  const { id, source } = p,
    // At most is no reason to bring anything.
    points = signOf(p, "points") === "<" ? undefined : p.points,
    minutes = signOf(p, "minutes") === ">" ? undefined : p.minutes,
    some = Object.entries(p.asks ?? {}).filter(([i]) => signOf(p, `asks ${i}`) !== "<" && isJoined(plan, p, i, true)),
    all = { ...(!p.points && !p.minutes && broughtIn(plan, p)), ...Object.fromEntries(some) },
    asks = Object.keys(all).length ? all : undefined;
  // It can't ask for more than it uploads.
  if (source === DEPOT && asks) return shareOf(asks, uploadOf(plan));
  if (minutes && isElevator(source)) {
    const parts = phaseOf(source).needs.filter(([i]) => !p.asks?.[i] && isJoined(plan, p, i));
    return parts.length ? { ...asks, ...Object.fromEntries(parts.map(([i, count]) => [i, count / minutes])) } : asks;
  }
  if (!points) return asks;
  const free = sunkAt(plan, id).filter((i) => !p.asks?.[i] && sinkPoints(i) > 0),
    rest = points - Object.entries(asks ?? {}).reduce((sum, [i, rate]) => sum + rate * sinkPoints(i), 0),
    each = rest / free.reduce((sum, i) => sum + sinkPoints(i), 0);
  return rest > 1e-6 && free.length ? { ...asks, ...Object.fromEntries(free.map((i) => [i, each])) } : asks;
}
/** The sign of what it asks for of an item. A shorter time is a higher rate. */
function askSign(p: Place, item: string): Sign {
  if (p.asks?.[item]) return signOf(p, `asks ${item}`);
  if (p.minutes) return ({ "<": ">", "=": "=", ">": "<" } as const)[signOf(p, "minutes")];
  return p.points ? signOf(p, "points") : "=";
}
/** If it asks for a rate of an item, and also takes what is left over. */
export const takesMore = (plan: Plan, p: Place, item: string) => askSign(p, item) === ">" && !!asksOf(plan, p)?.[item];
/** What a container keeps of each item to fill up. At most is no reason to bring anything. */
export function fillsOf(p: Place): Record<string, number> | undefined {
  const some = Object.entries(p.fills ?? {}).filter(([i]) => signOf(p, `fills ${i}`) !== "<");
  return some.length ? Object.fromEntries(some) : undefined;
}
/** If a sink or a storage asks for a rate of something, in any way. */
export const asksForSome = (plan: Plan, p: Place) => !!(asksOf(plan, p) || (p.points && signOf(p, "points") !== "<" && !isOnStandby(plan, p)));
/** What the person can do with an item that a sink does not take. */
export function whyNotSunk(item: string, s?: Source): string {
  if (s && isElevator(s.key)) return whyNotInPhase(s.key, item);
  if (takesParts(s?.key)) return `A ${s!.name} takes no fluids.`;
  if (!isFluid(item)) return `An ${SINK_NAME} doesn't take ${itemName(item)}.`;
  const packed = Object.values(RECIPES).find((r) => r.machine === "Packager" && r.in.some(([i]) => i === item) && sinkPoints(r.out[0][0]));
  return `An ${SINK_NAME} takes no fluids.` + (packed ? ` It does take ${itemName(packed.out[0][0])}.` : "");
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
