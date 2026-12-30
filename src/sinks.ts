// AWESOME Sinks, and the storage, which works the same way in a plan. The app has one of its own, and a blueprint of the person can have one too. A sink gets only what the other connections leave
// over, thus it changes no other number.
import type { Blueprint, Building } from "satisfactory-blueprint-viewer/blueprint";
import { BELTS, RECIPES, isFluid, itemName, pieceOf, sinkPoints } from "satisfactory-blueprint-viewer/plan";
import type { Place, Plan, Source } from "./plan";

export const SINK = "sink";
export const SINK_NAME = "AWESOME Sink";
/** A place to keep what is left over. A plan counts it as a sink that takes all parts, but it needs no power and gives no points. */
export const STORAGE = "storage";
export const STORAGE_NAME = "Storage Container";
export const DEPOT = "depot";
export const DEPOT_NAME = "Dimensional Depot";
/** A container with a Dimensional Depot Uploader on top. Its name is short, so that a card has room for it. */
export const STACK = "storage depot";
export const STACK_NAME = "Container with Depot";
const STORAGES = [STORAGE, DEPOT, STACK];
export const isStorage = (key?: string) => STORAGES.includes(key ?? "");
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
 * On a container, one lift brings the uploader what comes out of the container.
 */
export function storageSource(key = STORAGE): Source {
  const TURNED: Building["rotation"] = [0, Math.SQRT1_2, 0, Math.SQRT1_2],
    BACK: Building["rotation"] = [0, -Math.SQRT1_2, 0, Math.SQRT1_2],
    MARK = BELTS.length,
    buildings: Building[] = [],
    add = (type: string, position: Building["position"], more: Partial<Building> = {}) =>
      buildings.push({ id: String(buildings.length), type, position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...more }),
    input = { name: "Input0", pipe: false, to: ["1", "ConveyorAny1"] as [string, string] };
  // The input of an uploader is at its other end.
  if (key === DEPOT) add("CentralStorage", [7.9, 1, 4], { rotation: BACK, ends: [input] });
  else add("StorageContainerMk1", [8, 1, 4], { rotation: TURNED, ends: [input, { name: "Output1", pipe: false, ...(key === STACK && { to: ["2", "ConveyorAny0"] }) }] });
  add("ConveyorBeltMk" + MARK, [0, 2, 4], {
    path: [
      [0, 0, 0],
      [4, 0, 0],
    ],
    ends: [
      { name: "ConveyorAny0", pipe: false },
      { name: "ConveyorAny1", pipe: false, to: ["0", "Input0"] },
    ],
  });
  if (key === STACK) {
    // The container is 4 m high, thus the two openings are 4 m apart. Both ends of the lift look to them.
    add("ConveyorLiftMk" + MARK, [14, 2, 4], {
      rotation: [0, 1, 0, 0],
      top: [0, 4, 0],
      ends: [
        { name: "ConveyorAny0", pipe: false, to: ["0", "Output1"] },
        { name: "ConveyorAny1", pipe: false, to: ["3", "Input0"] },
      ],
    });
    add("CentralStorage", [8, 5, 4], { rotation: TURNED, ends: [{ name: "Input0", pipe: false, to: ["2", "ConveyorAny1"] }] });
  }
  for (const x of [4, 12]) add("Foundation_8x1_01", [x, 0.5, 4]);
  const name = key === DEPOT ? DEPOT_NAME : key === STACK ? STACK_NAME : STORAGE_NAME,
    blueprint: Blueprint = { name, description: "", designer: [2, 1, key === STACK ? 2 : 1], cost: [], buildings, gameBuild: 0 },
    piece = pieceOf(blueprint),
    // The library does not know how high an uploader is: 4.4 m.
    top = Math.max(piece.max[1], ...buildings.map((b) => (b.type === "CentralStorage" ? b.position[1] + 4.4 : 0))),
    max: Source["piece"]["max"] = [piece.max[0], top, piece.max[2]];
  // Only what comes in from outside is an opening.
  return { key, name, blueprint, piece: { ...piece, max, ports: piece.ports.filter((q) => !q.out).map((q) => ({ ...q, sink: true, stores: true })) } };
}
/** If this sink or this storage takes an item. */
export const sinksIt = (s: Source, item: string) => isSink(s) && (isStorage(s.key) ? !isFluid(item) : sinkPoints(item) > 0);

/** The items that come to a sink, each one once. */
export const sunkAt = (plan: Plan, id: string) => [...new Set(plan.links.filter((l) => l.to === id).map((l) => l.item))];
/**
 * How much of each item a sink or a storage asks for in a minute: the rates that the person set. If the person set points, the items without a rate
 * bring the rest of them, all with the same rate.
 */
export function asksOf(plan: Plan, { id, asks, points }: Place): Record<string, number> | undefined {
  if (!points) return asks;
  const free = sunkAt(plan, id).filter((i) => !asks?.[i] && sinkPoints(i) > 0),
    rest = points - Object.entries(asks ?? {}).reduce((sum, [i, rate]) => sum + rate * sinkPoints(i), 0),
    each = rest / free.reduce((sum, i) => sum + sinkPoints(i), 0);
  return rest > 1e-6 && free.length ? { ...asks, ...Object.fromEntries(free.map((i) => [i, each])) } : asks;
}
/** What the person can do with an item that a sink does not take. */
export function whyNotSunk(item: string, s?: Source): string {
  if (isStorage(s?.key)) return `A ${s!.name} takes no fluids.`;
  if (!isFluid(item)) return `An ${SINK_NAME} doesn't take ${itemName(item)}.`;
  const packed = Object.values(RECIPES).find((r) => r.machine === "Packager" && r.in.some(([i]) => i === item) && sinkPoints(r.out[0][0]));
  return `An ${SINK_NAME} takes no fluids.` + (packed ? ` It does take ${itemName(packed.out[0][0])}.` : "");
}
/** The sink that is best for more items: one at the same level that has room on its belt, and no rate of the person. */
export function sinkWithRoom(plan: Plan, sources: Map<string, Source>, flows: Record<string, number>, level: Place["in"], rate: number): Place | undefined {
  const most = BELTS.at(-1)!;
  return plan.places.find(
    (p) =>
      p.in === level &&
      !p.asks &&
      !p.points &&
      !isStorage(p.source) &&
      isSink(sources.get(p.source)) &&
      plan.links.reduce((sum, l) => sum + (l.to === p.id ? (flows[l.id] ?? 0) : 0), rate) <= most,
  );
}
