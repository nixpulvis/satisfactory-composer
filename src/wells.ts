// A resource well: a pressurizer in the middle, and an extractor on each of its sub-nodes. All extractors have the clock speed of the pressurizer,
// which has all of the power. The places of the sub-nodes are different for each well of the game, thus here they stand in a row. A large well
// makes more than one pipe can carry, and has more pipes then.
import { Building, Extractor, Factory, Machine, Pipe, PowerLine, Stack, type BuildingPort, type Gate } from "satisfactory-engine/factory";
import { Item, type Purity } from "satisfactory-engine/plan";
import { facing, floorOf, openingAt } from "./blocks.ts";
import { type Piece, type Port } from "./keyed.ts";
import type { Vec3 } from "./router.ts";

export const PRESSURIZER = "FrackingSmasher";
/** The number of sub-nodes of each purity, in the order of Extractor.purities. */
export type Nodes = number[];
/** Without a word of the person. */
export const USUAL: Nodes = [0, 6, 0];
/** The most sub-nodes of one purity. The wells of the game have fewer. */
export const MOST_NODES = 20;

const KINDS = Object.keys(Extractor.purities) as Purity[],
  EXTRACTOR = "FrackingExtractor",
  /** What an extractor takes from a normal sub-node in a minute. */
  RATE = 60,
  STEP = 8,
  /** The middle of the pressurizer, the extractors, and the first pipe along them, from the back to the front. */
  [MIDDLE, ROW, LINE] = [11, 26, 32],
  /** From one pipe to the next. */
  BESIDE = 4,
  /** A pipe is 1.75 m above the foundation. */
  Y = 2.75;

export const isNodes = (n: Nodes) => n.length === KINDS.length && n.every((v) => Number.isInteger(v) && v >= 0 && v <= MOST_NODES) && n.some((v) => v > 0);
const purities = (nodes: Nodes) => nodes.flatMap((n, i) => Array<Purity>(n).fill(KINDS[i])),
  ratesIn = (nodes: Nodes) => purities(nodes).map((p) => RATE * Extractor.purities[p]);
/** Such as "2 impure and 4 normal nodes". */
export function nodesText(nodes: Nodes) {
  const parts = nodes.flatMap((n, i) => (n ? [`${n} ${KINDS[i]}`] : [])),
    last = parts.pop();
  return [parts.join(", "), last].filter(Boolean).join(" and ") + (nodes.reduce((a, b) => a + b, 0) === 1 ? " node" : " nodes");
}
/** How many extractors share each pipe at a clock speed, from one end of the row to the other. */
export function pipesFor(nodes: Nodes, speed: number): number[] {
  const list: number[] = [];
  let left = 0;
  for (const rate of ratesIn(nodes)) {
    if (rate * speed > left + 1e-6) {
      list.push(0);
      left = Pipe.speeds.at(-1)!;
    }
    list[list.length - 1]++;
    left -= rate * speed;
  }
  return list;
}
export function sizeOfWell(nodes: Nodes, most: number): Vec3 {
  return [STEP * Math.max(3, purities(nodes).length), 24, STEP * Math.ceil((LINE + BESIDE * pipesFor(nodes, most).length) / STEP)];
}
/** Where the well gives its fluid: at the end of its first pipe. */
export const outletOf = ([W]: Vec3): Vec3 => [W, Y, LINE];
/** The pipe of the extractors that are farthest from the outlets is the farthest one from the row, so that no two pipes cross. */
const lineOf = (i: number, pipes: number[], back: boolean) => LINE + BESIDE * (back ? i : pipes.length - 1 - i);

/** The buildings of a well. pipes is how many extractors share each pipe. With a speed, each part of a pipe has the mark that it needs. back is for outlets at the other end. */
export function wellFactory(
  name: string,
  item: string,
  nodes: Nodes,
  [W, L]: Vec3,
  { pipes, speed = 0, back = false }: { pipes?: number[]; speed?: number; back?: boolean } = {},
): Factory {
  const /** A pipe in the direction of the fluid. */
    pipe = (from: BuildingPort, to: BuildingPort | Vec3, rate: number) => new Pipe([from, to], { mark: speed ? Pipe.markFor(rate * speed) || Pipe.speeds.length : 1 }),
    well = new Machine(PRESSURIZER, { at: [W / 2, 1, MIDDLE] }),
    pole = new Building("PowerPoleMk1", { at: [W / 2 + 11, 1, 3] }),
    buildings: Building[] = [...floorOf(W, L), well, pole, new PowerLine(pole, well)],
    all = purities(nodes),
    rates = ratesIn(nodes),
    way = back ? -1 : 1,
    exit = back ? 0 : W;
  let first = 0;
  for (const [i, count] of (pipes ?? [all.length]).entries()) {
    const z = lineOf(i, pipes ?? [all.length], back),
      own = Array.from({ length: count }, (_, k) => first + k);
    first += count;
    if (back) own.reverse();
    const at = own.map((n) => W / 2 + (n - (all.length - 1) / 2) * STEP),
      joints = at.map((x) => new Building("PipelineJunction_Cross", { at: [x, Y, z] }));
    let sum = 0;
    for (const [k, n] of own.entries()) {
      const extractor = new Extractor(EXTRACTOR, { at: [at[k], 1, ROW], item: Item.of(item), purity: all[n] }),
        next = joints[k + 1];
      sum += rates[n];
      buildings.push(
        extractor,
        joints[k],
        pipe(openingAt(extractor, "FGPipeConnectionFactory", [at[k], Y, ROW + 2], [0, 0, 1], true), facing(joints[k], [0, 0, -1]), rates[n]),
        pipe(facing(joints[k], [way, 0, 0]), next ? facing(next, [-way, 0, 0]) : [exit, Y, z], sum),
      );
    }
  }
  return new Factory({ name, designer: [W / 8, L / 8, 3], buildings });
}

/** Wells one behind the other. Each one has pipes of its own. */
export class WellStack extends Stack<Port> {
  private readonly pipes: number[];
  private readonly shares: number[];
  private readonly wells: number;
  private readonly left: boolean;
  constructor(
    piece: Piece,
    pipes: number[],
    shares: number[],
    { copies, at, turns, back }: Pick<ConstructorParameters<typeof Stack>[1], "copies" | "at" | "turns"> & { back: boolean },
  ) {
    super(piece, { copies, at, turns, back, rows: Math.max(1, copies), floors: 1, most: { [piece.ports[0].id]: 1 } });
    this.pipes = pipes;
    this.shares = shares;
    this.wells = Math.max(1, copies);
    this.left = back;
  }
  override gates(): Gate[] {
    const { min, max } = this.factory.space,
      port = this.factory.ports[0],
      { out } = super.gate(port);
    return Array.from({ length: this.wells }, (_, w) =>
      this.pipes.map((_, i): Gate => ({
        at: this.toWorld([this.left ? min[0] : max[0], port.at[1], lineOf(i, this.pipes, this.left)], this.spot(w)),
        out,
        copies: this.shares[i],
      })),
    ).flat();
  }
  override gate() {
    return this.gates()[0];
  }
}
/** The part of the fluid that goes through each pipe. */
export function sharesOf(nodes: Nodes, pipes: number[]): number[] {
  const rates = ratesIn(nodes),
    all = rates.reduce((a, b) => a + b, 0);
  let first = 0;
  return pipes.map((n) => rates.slice(first, (first += n)).reduce((a, b) => a + b, 0) / all);
}
