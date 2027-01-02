// The start of a factory: a miner on a node, an oil well, a water pump or a resource well (wells.ts). The game does not permit these in a blueprint, thus Composer has
// its own. One copy is one node. The copies stand in a row, and one belt or pipe takes everything to the end of the row.
import {
  Belt,
  Building,
  Extractor,
  Factory,
  Line,
  Machine,
  Merger,
  Pipe,
  PowerLine,
  type BuildingPort,
  kindOf,
  type BuildingData,
  Item,
  type ExtractorType,
  type Purity,
} from "satisfactory-engine/factory";
import { facing, floorOf, openingAt } from "./blocks.ts";
import { pieceOf } from "./piece.ts";
import type { Source } from "./plan";
import { PRESSURIZER, USUAL, isNodes, nodesText, outletOf, sizeOfWell, wellFactory, type Nodes } from "./wells.ts";

type Vec3 = BuildingData["position"];

export interface Mine {
  item: Item;
  machine: string;
  purity: Purity;
  /** Only for a resource well: its sub-nodes. */
  nodes?: Nodes;
}
const OIL = Item.of("Desc_LiquidOil"),
  WATER = Item.of("Desc_Water"),
  GAS = Item.of("Desc_NitrogenGas");
/** What a miner takes. */
const ORES = new Extractor("MinerMk1").items;
/** Everything that comes out of the ground. */
export const RAW = [...ORES, OIL, WATER, GAS];
/** What a resource well gives. Gas comes from nothing else. */
export const inWells = (item: Item) => [OIL, WATER, GAS].includes(item);
export const MINERS = ["MinerMk1", "MinerMk2", "MinerMk3"];
export const purities = ({ item }: Pick<Mine, "item">) => (item === WATER ? (["normal"] as Purity[]) : (Object.keys(Extractor.purities) as Purity[]));

export const wellKey = (item: Item, nodes: Nodes = USUAL) => ["mine:" + item, nodes.join("-"), PRESSURIZER].join(" ");
/** The key of a mine as a list offers it: with the first miner, Mk.1. */
export const mineKey = (item: Item, purity: Purity = "normal", machine = "MinerMk1") =>
  item === GAS ? wellKey(item) : ["mine:" + item, purity, item === OIL ? "OilPump" : item === WATER ? "WaterPump" : machine].join(" ");
/** What the key of a source says, if it is a mine. */
export function mineOf(key: string): Mine | undefined {
  if (!key.startsWith("mine:")) return;
  const [name, purity, machine] = key.slice(5).split(" "),
    item = Item.of(name);
  if (machine === PRESSURIZER) {
    const nodes = purity.split("-").map(Number);
    return inWells(item) && isNodes(nodes) && key === wellKey(item, nodes) ? { item, purity: "normal", machine, nodes } : undefined;
  }
  return item !== GAS &&
    RAW.includes(item) &&
    purity in Extractor.purities &&
    key === mineKey(item, purity as Purity, machine) &&
    /^(MinerMk[123]|OilPump|WaterPump)$/.test(machine)
    ? { item, purity: purity as Purity, machine }
    : undefined;
}
export const mineName = ({ item, nodes }: Pick<Mine, "item" | "nodes">) => item.name + (nodes ? " Resource Well" : item === OIL ? " Well" : item === WATER ? " Pump" : " Mine");
/** What stands on the ground, such as "Miner Mk.2, normal node". */
export const groundOf = (m: Mine) => kindOf(m.machine).name + (m.nodes ? `, ${nodesText(m.nodes)}` : m.item === WATER ? "" : `, ${m.purity} node`);

function wellSource(key: string, { item, nodes }: Mine): Source {
  const max = sizeOfWell(nodes!, Machine.maxClock),
    name = mineName({ item, nodes }),
    factory = wellFactory(name, item, nodes!, max),
    piece = pieceOf(factory),
    space = { min: [0, 0, 0] as Vec3, max },
    [port] = piece.ports;
  // The page draws as many pipes as the well needs, and fast enough ones. So no note says that the one pipe here is too slow.
  return { key, name, factory, piece: { ...piece, space, built: space, notes: [], ports: [{ ...port, id: "out", at: outletOf(max), most: Pipe.speeds.at(-1)! }] } };
}

export function mineSource(key: string): Source | undefined {
  const m = mineOf(key);
  if (!m) return;
  if (m.nodes) return wellSource(key, m);
  const pipe = !ORES.includes(m.item),
    // The size of the place, and the line where the belt or the pipe goes along the row.
    [W, L, row] = { OilPump: [16, 24, 20], WaterPump: [24, 24, 21] }[m.machine] ?? [16, 32, 26],
    // The heights of the game: a belt is 1 m above the foundation, and a pipe 1.75 m.
    y = pipe ? 2.75 : 2,
    // A belt or a pipe along the ground.
    line = (id: string, ...ends: [Vec3 | BuildingPort, Vec3 | BuildingPort]) => (pipe ? new Pipe(ends, { id }) : new Belt(ends, { id, mark: 4 })),
    miner = new Extractor(m.machine as ExtractorType, { at: [W / 2, 1, m.item === WATER ? 6 : 9], turns: m.item === WATER ? 2 : 0, item: m.item, purity: m.purity }),
    joint = pipe ? new Building("PipelineJunction_Cross", { at: [W / 2, y, row] }) : new Merger({ at: [W / 2, y, row] }),
    pole = new Building("PowerPoleMk1", { at: [2, 1, 22] }),
    buildings = [
      ...(m.item === WATER ? [] : floorOf(W, L)),
      miner,
      joint,
      line("miner", miner.outputs[0] ?? openingAt(miner, pipe ? "PipeOutput0" : "Output0", [W / 2, y, 17], [0, 0, 1], pipe), facing(joint, [0, 0, -1])),
      line("before", [0, y, row], facing(joint, [-1, 0, 0])),
      line("after", facing(joint, [1, 0, 0]), [W, y, row]),
      ...(pipe ? [] : [pole, new PowerLine(pole, miner)]),
    ],
    factory = new Factory({ name: mineName(m), designer: [W / 8, L / 8, 3], buildings }),
    piece = pieceOf(factory),
    space = { min: [0, 0, 0] as Vec3, max: [W, piece.space.max[1], L] as Vec3 };
  return {
    key,
    name: factory.name,
    factory,
    piece: {
      ...piece,
      // The miner or the pump takes all of it.
      space,
      built: space,
      // Only the end of the row is free. The belt gets the level that it needs.
      ports: piece.ports.filter((p) => p.out && p.at[0] > W / 2).map((p) => ({ ...p, id: "out", most: (pipe ? Pipe : Belt).speeds.at(-1)! })),
    },
  };
}

/** A merger with only one belt into it has nothing to do. The belt turns there and goes on instead, as the one that left the merger. */
export function withoutLoneMergers(buildings: BuildingData[]): BuildingData[] {
  let list = buildings;
  for (const joint of buildings.filter((b) => b.type === "ConveyorAttachmentMerger")) {
    const at = (way: RegExp) => list.filter((b) => b.ends?.some(({ to }) => to?.[0] === joint.id && way.test(to[1]))),
      [into, out] = [at(/^Input/), at(/^Output/)];
    if (into.length !== 1 || out.length !== 1) continue;
    const [a, b] = [into[0], out[0]],
      points = (q: BuildingData) => q.path!.map((p) => p.map((v, k) => v + q.position[k]) as Vec3),
      path = [...points(a).slice(0, -1), joint.position, points(b).at(-1)!].map((p) => p.map((v, k) => v - a.position[k]) as Vec3),
      ends = [...a.ends!.filter((e) => e.to?.[0] !== joint.id), ...b.ends!.filter((e) => e.to?.[0] !== joint.id)],
      one: BuildingData = { ...b, position: a.position, path, ends };
    list = list
      .filter((q) => q !== joint && q !== a)
      .map((q) => (q === b ? one : { ...q, ends: q.ends?.map((e) => (e.to?.[0] === a.id ? { ...e, to: [b.id, e.to[1]] as [string, string] } : e)) }));
  }
  return list;
}

/**
 * The model of a mine with the belts or the pipes of this mark. The first node of the row has no belt from one before it, and no merger. back is
 * for a row that sends its items out at the other end, and front for the last node of a row that sends them out in front of it.
 */
export function mineShape(factory: Factory, mark: number, { first = false, back = false, front = false } = {}): Factory {
  const [W, L] = factory.designer!.map((v) => v * 8),
    joint = factory.buildings.find((b) => /^(ConveyorAttachmentMerger|PipelineJunction)/.test(b.type))!,
    [x, y, z] = joint.position,
    /** The belts or the pipes along the row: to the merger or the junction, and from there. */
    [before, after] = [true, false].map((is) => factory.buildings.find((b) => b instanceof Line && b.path.at(-1)![2] === 0 && b.position[0] < x === is)!),
    [enter, exit]: Vec3[] = [[back ? W : 0, y, z], front ? [x, y, L] : [back ? 0 : W, y, z]],
    /** Where they touch the merger, on the side of a point. */
    side = (p: Vec3) => joint.position.map((v, k) => v + Math.sign(p[k] - v) * (after.position[0] - x)) as Vec3,
    line = (b: BuildingData, from: Vec3, to: Vec3): BuildingData => ({ ...b, position: from, path: [[0, 0, 0], to.map((v, k) => v - from[k]) as Vec3] }),
    // The output of a merger is at its +x. All other sides are inputs, so the belt of the miner always goes into one.
    rotation: BuildingData["rotation"] = front ? [0, -Math.SQRT1_2, 0, Math.SQRT1_2] : back ? [0, 1, 0, 0] : joint.rotation,
    place = (b: BuildingData) => (b === joint ? { ...b, rotation } : b === before ? line(b, enter, side(enter)) : b === after ? line(b, side(exit), exit) : b);
  return factory
    .with({
      buildings: withoutLoneMergers(factory.buildings.filter((b) => !(first && b === before)).map(place)),
    })
    .withMarks((b) => b instanceof Line && mark, { exact: true });
}
