// The start of a factory: a miner on a node, an oil well or a water pump. The game does not permit these in a blueprint, thus the planner has
// its own. One copy is one node. The copies stand in a row, and one belt or pipe takes everything to the end of the row.
import { withMark, type Blueprint, type Building } from "satisfactory-blueprint-viewer/blueprint";
import { BELTS, ORES, PIPES, PURITIES, extraction, itemName, pieceOf, type Purity } from "satisfactory-blueprint-viewer/plan";
import type { Source } from "./plan";

export interface Mine {
  item: string;
  machine: string;
  purity: Purity;
}
const OIL = "Desc_LiquidOil",
  WATER = "Desc_Water";
/** Everything that comes out of the ground. */
export const RAW = [...ORES, OIL, WATER];
export const MINERS = ["MinerMk1", "MinerMk2", "MinerMk3"];
export const purities = (item: string) => (item === WATER ? (["normal"] as Purity[]) : (Object.keys(PURITIES) as Purity[]));

export const mineKey = (item: string, purity: Purity = "normal", machine = "MinerMk2") =>
  ["mine:" + item, purity, item === OIL ? "OilPump" : item === WATER ? "WaterPump" : machine].join(" ");
/** What the key of a source says, if it is a mine. */
export function mineOf(key: string): Mine | undefined {
  if (!key.startsWith("mine:")) return;
  const [item, purity, machine] = key.slice(5).split(" ");
  return RAW.includes(item) && purity in PURITIES && key === mineKey(item, purity as Purity, machine) && /^(MinerMk[123]|OilPump|WaterPump)$/.test(machine)
    ? { item, purity: purity as Purity, machine }
    : undefined;
}
export const mineName = (item: string) => itemName(item) + (item === OIL ? " Well" : item === WATER ? " Pump" : " Mine");

export function mineSource(key: string): Source | undefined {
  const m = mineOf(key);
  if (!m) return;
  const pipe = !ORES.includes(m.item),
    // The size of the place, and the line where the belt or the pipe goes along the row.
    [W, L, line] = { OilPump: [16, 24, 20], WaterPump: [24, 24, 21] }[m.machine] ?? [16, 32, 26],
    // The heights of the game: a belt is 1 m above the foundation, and a pipe 1.75 m.
    y = pipe ? 2.75 : 2,
    buildings: Building[] = [],
    add = (type: string, position: [number, number, number], more: Partial<Building> = {}) => {
      const b: Building = { id: type + " " + buildings.length, type, position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...more };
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
  const miner = add(m.machine, [W / 2, 1, m.item === WATER ? 6 : 9], { recipeClass: extraction(m.machine, m.item, m.purity) }),
    out = way([W / 2, 17], [W / 2, line - (pipe ? 0 : 2)]),
    joint = add(pipe ? "PipelineJunction_Cross" : "ConveyorAttachmentMerger", [W / 2, y, line]),
    before = way([0, line], [W / 2 - (pipe ? 1 : 2), line]),
    after = way([W / 2 + (pipe ? 1 : 2), line], [W, line]);
  if (!pipe) add("PowerLine", [0, 0, 0], { wire: [add("PowerPoleMk1", [2, 1, 22]).id, miner.id] });
  // Join them, as in a file of the game.
  const end = (b: Building, name: string, to?: [Building, string]) => (b.ends ??= []).push({ name, pipe, ...(to && { to: [to[0].id, to[1]] as [string, string] }) }),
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
  const blueprint: Blueprint = { name: mineName(m.item), description: "", designer: [W / 8, L / 8, 3], cost: [], buildings, gameBuild: 0 },
    piece = pieceOf(blueprint);
  return {
    key,
    name: blueprint.name,
    blueprint,
    piece: {
      ...piece,
      min: [0, 0, 0],
      max: [W, 20, L],
      // Only the end of the row is free. The belt gets the level that it needs.
      ports: piece.ports.filter((p) => p.out && p.at[0] > W / 2).map((p) => ({ ...p, id: "out", most: (pipe ? PIPES : BELTS).at(-1)! })),
    },
  };
}

/** The model of a mine with the belts or the pipes of this mark. The first node of the row has no belt from one before it. back is for a row that sends its items out at the other end. */
export function mineShape(blueprint: Blueprint, mark: number, { first = false, back = false } = {}): Blueprint {
  const W = blueprint.designer[0] * 8,
    /** The row goes along x, and what is on it: the belts or the pipes, and the merger or the junction. */
    onRow = (b: Building) => b.path?.at(-1)![2] === 0,
    isJoint = (b: Building) => /^(ConveyorAttachment|PipelineJunction)/.test(b.type);
  return {
    ...blueprint,
    buildings: blueprint.buildings
      .filter((b) => !(first && onRow(b) && b.position[0] === 0))
      .map((b) => (b.path ? { ...b, type: withMark(b.type, mark) } : b))
      .map((b) => {
        const [x, y, z] = b.position;
        // The merger is in the middle, thus it only turns. All its sides but one are inputs, so the belt of the miner still goes into one.
        if (back && isJoint(b)) return { ...b, rotation: [0, 1, 0, 0] };
        return back && onRow(b) ? { ...b, position: [W - x, y, z], path: b.path!.map(([dx, dy, dz]) => [-dx, dy, dz]) } : b;
      }),
  };
}
