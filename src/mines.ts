// The start of a factory: a miner on a node, an oil well, a water pump or a resource well (wells.ts). The game does not permit these in a blueprint, thus Composer has
// its own. One copy is one node. The copies stand in a row, and one belt or pipe takes everything to the end of the row.
import { kindOf, type BuildingData } from "satisfactory-engine/blueprint";
import { Factory, Line, Machine, Belt, Pipe } from "satisfactory-engine/factory";
import { Item, Recipe, type Purity } from "satisfactory-engine/plan";
import { extraction, pieceOf } from "./keyed.ts";
import type { Source } from "./plan";
import { PRESSURIZER, USUAL, isNodes, nodesText, outletOf, sizeOfWell, wellFactory, type Nodes } from "./wells.ts";

type Vec3 = BuildingData["position"];

export interface Mine {
  item: string;
  machine: string;
  purity: Purity;
  /** Only for a resource well: its sub-nodes. */
  nodes?: Nodes;
}
const OIL = "Desc_LiquidOil",
  WATER = "Desc_Water",
  GAS = "Desc_NitrogenGas";
/** What a miner takes. */
const ORES = [...new Set(new Machine("MinerMk1").recipes.map((r) => r.out[0][0].key))];
/** Everything that comes out of the ground. */
export const RAW = [...ORES, OIL, WATER, GAS];
/** What a resource well gives. Gas comes from nothing else. */
export const inWells = (item: string) => [OIL, WATER, GAS].includes(item);
export const MINERS = ["MinerMk1", "MinerMk2", "MinerMk3"];
export const purities = ({ item }: Pick<Mine, "item">) => (item === WATER ? (["normal"] as Purity[]) : (Object.keys(Recipe.purities) as Purity[]));

export const wellKey = (item: string, nodes: Nodes = USUAL) => ["mine:" + item, nodes.join("-"), PRESSURIZER].join(" ");
/** The key of a mine as a list offers it. */
export const mineKey = (item: string, purity: Purity = "normal", machine = "MinerMk2") =>
  item === GAS ? wellKey(item) : ["mine:" + item, purity, item === OIL ? "OilPump" : item === WATER ? "WaterPump" : machine].join(" ");
/** What the key of a source says, if it is a mine. */
export function mineOf(key: string): Mine | undefined {
  if (!key.startsWith("mine:")) return;
  const [item, purity, machine] = key.slice(5).split(" ");
  if (machine === PRESSURIZER) {
    const nodes = purity.split("-").map(Number);
    return inWells(item) && isNodes(nodes) && key === wellKey(item, nodes) ? { item, purity: "normal", machine, nodes } : undefined;
  }
  return item !== GAS && RAW.includes(item) && purity in Recipe.purities && key === mineKey(item, purity as Purity, machine) && /^(MinerMk[123]|OilPump|WaterPump)$/.test(machine)
    ? { item, purity: purity as Purity, machine }
    : undefined;
}
export const mineName = ({ item, nodes }: Pick<Mine, "item" | "nodes">) =>
  Item.of(item).name + (nodes ? " Resource Well" : item === OIL ? " Well" : item === WATER ? " Pump" : " Mine");
/** What stands on the ground, such as "Miner Mk.2, normal node". */
export const groundOf = (m: Mine) => kindOf(m.machine).name + (m.nodes ? `, ${nodesText(m.nodes)}` : m.item === WATER ? "" : `, ${m.purity} node`);

function wellSource(key: string, { item, nodes }: Mine): Source {
  const max = sizeOfWell(nodes!, Machine.maxClock),
    name = mineName({ item, nodes }),
    factory = wellFactory(name, item, nodes!, max),
    piece = pieceOf(factory),
    min: Vec3 = [0, 0, 0],
    [port] = piece.ports;
  return { key, name, factory, piece: { ...piece, min, max, tight: { min, max }, ports: [{ ...port, id: "out", at: outletOf(max), most: PIPES.at(-1)! }] } };
}

export function mineSource(key: string): Source | undefined {
  const m = mineOf(key);
  if (!m) return;
  if (m.nodes) return wellSource(key, m);
  const pipe = !ORES.includes(m.item),
    // The size of the place, and the line where the belt or the pipe goes along the row.
    [W, L, line] = { OilPump: [16, 24, 20], WaterPump: [24, 24, 21] }[m.machine] ?? [16, 32, 26],
    // The heights of the game: a belt is 1 m above the foundation, and a pipe 1.75 m.
    y = pipe ? 2.75 : 2,
    buildings: BuildingData[] = [],
    add = (type: string, position: [number, number, number], more: Partial<BuildingData> = {}) => {
      const b: BuildingData = { id: type + " " + buildings.length, type, position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...more };
      buildings.push(b);
      return b;
    },
    // A belt or a pipe between two points on the ground.
    way = (from: [number, number], to: [number, number]) =>
      add(pipe ? "Pipeline" : "ConveyorBeltMk4", [from[0], y, from[1]], {
        path: [
          [0, 0, 0],
          [to[0] - from[0], 0, to[1] - from[1]],
        ],
      });
  if (m.item !== WATER) for (let x = 4; x < W; x += 8) for (let z = 4; z < L; z += 8) add("Foundation_8x1_01", [x, 0.5, z]);
  const miner = add(m.machine, [W / 2, 1, m.item === WATER ? 6 : 9], { recipe: extraction(m.machine, m.item, m.purity) }),
    out = way([W / 2, 17], [W / 2, line - (pipe ? 0 : 2)]),
    joint = add(pipe ? "PipelineJunction_Cross" : "ConveyorAttachmentMerger", [W / 2, y, line]),
    before = way([0, line], [W / 2 - (pipe ? 1 : 2), line]),
    after = way([W / 2 + (pipe ? 1 : 2), line], [W, line]);
  if (!pipe) add("PowerLine", [0, 0, 0], { wire: [add("PowerPoleMk1", [2, 1, 22]).id, miner.id] });
  // Join them, as in a file of the game.
  const end = (b: BuildingData, name: string, to?: [BuildingData, string]) => (b.ends ??= []).push({ name, pipe, ...(to && { to: [to[0].id, to[1]] as [string, string] }) }),
    [a, z] = pipe ? ["PipelineConnection0", "PipelineConnection1"] : ["ConveyorAny0", "ConveyorAny1"],
    into = pipe ? ["Connection0", "Connection1", "Connection2"] : ["Input1", "Input2", "Output1"];
  end(miner, pipe ? "PipeOutput0" : "Output0", [out, a]);
  end(out, a, [miner, pipe ? "PipeOutput0" : "Output0"]);
  end(out, z, [joint, into[0]]);
  end(joint, into[0], [out, z]);
  end(before, a);
  end(before, z, [joint, into[1]]);
  end(joint, into[1], [before, z]);
  end(joint, into[2], [after, a]);
  end(after, a, [joint, into[2]]);
  end(after, z);
  const factory = new Factory({ name: mineName(m), designer: [W / 8, L / 8, 3], buildings }),
    piece = pieceOf(factory);
  return {
    key,
    name: factory.name,
    factory,
    piece: {
      ...piece,
      min: [0, 0, 0],
      max: [W, 20, L],
      // The miner or the pump takes all of it.
      tight: { min: [0, 0, 0], max: [W, 20, L] },
      // Only the end of the row is free. The belt gets the level that it needs.
      ports: piece.ports.filter((p) => p.out && p.at[0] > W / 2).map((p) => ({ ...p, id: "out", most: (pipe ? PIPES : BELTS).at(-1)! })),
    },
  };
}

/** A merger with only one belt into it has nothing to do. The belt turns there and goes on instead, as the one that left the merger. */
export function withoutLoneMergers(buildings: BuildingData[]): BuildingData[] {
  let list = buildings;
  for (const joint of buildings.filter((b) => b.type === "ConveyorAttachmentMerger")) {
    const at = (way: RegExp) => (joint.ends ?? []).filter((e) => way.test(e.name)).flatMap((e) => list.filter((b) => b.id === e.to?.[0])),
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
