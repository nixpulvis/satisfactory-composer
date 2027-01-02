// A plan: blueprints at their places, and the connections between them. It does not know about the page or the 3D view.
import {
  Belt as ConveyorBelt,
  Lift,
  Machine,
  Network,
  type Cap,
  type Factory,
  type Output as OutputRate,
  Pipe,
  type Unlock,
  type Unlocks,
  ItemMap,
  Item,
  numberFormat,
} from "satisfactory-engine/factory";
import { type Piece, type Port, type Solution } from "./piece.ts";
import { settle, share, type Belt as Carried, type Maker, type Rest } from "./built.ts";
import { type Lock, ownOf } from "./lock.ts";
import { copied } from "./saved.ts";
import { fastest, isEnough, mostOn, tooSlow, type Fastest } from "./belts.ts";
import { lockedFor, toUnlock, unlockText } from "./unlocks.ts";
import { asksOut, gatesIn, hasMost, hasRate, solverGates, timesThrough, type Gate, type PlanNode } from "./gates.ts";
import { INPUTS, inputFor, levelAt, lowInputs, mergerProblems, portOfInput, type Priorities } from "./priority.ts";
import { pastJunctions, setSides, splitterProblems, whyFull, type Flat, type Greedy } from "./junctions.ts";
import { compare, type Order } from "./offers.ts";
import { machineOf, purposeOf } from "./machines.ts";
import { mendMixes, mixesOf } from "./mix.ts";
import { HANDFUL, pastStorage, stepsOf, type Held, type Past } from "./through.ts";
import { mineOf, RAW } from "./mines.ts";
import {
  DEPOT,
  DEPOT_NAME,
  asksForSome,
  asksOf,
  broughtIn,
  fillsOf,
  takesMore,
  withBroughtIn,
  canBeFull,
  isFull,
  isJunction,
  isOnStandby,
  waitsOnStandby,
  isSink,
  isStorage,
  passesOn,
  sinkWithRoom,
  sinksIt,
  isJoined,
  storedAt,
  waitingAt,
  comesTo,
  takesParts,
  uploadOf,
  whyNotSunk,
  PRIORITY,
  SMART,
  SINK,
} from "./sinks.ts";
import { disconnect, firstRule, OUTPUTS, lets, outputFor, portOf, sendOverflow, sideOf, smartProblems, sortSmart, whyClosed, type Output, type Rules } from "./smart.ts";
import { pipesFor } from "./wells.ts";
import { limitSinks } from "./uploads.ts";
import { fullAfter, solveWithBelts, type FullBelt } from "./full-belts.ts";
import { elevatorKey, isElevator, itemsOf, neededOf } from "./elevator.ts";
import { tradeIn } from "./power.ts";
import { isLess, numberBeside, ownSign, signOf, type Key, type Sign } from "./signs.ts";
import { filled, sizeOf, space } from "./stack.ts";
import { asOne, putOnTop } from "./stacked.ts";
import { LEAST } from "./strands.ts";
import type { Vec3 } from "./router.ts";
import { anyInputs, bundlesAt, intoOf, isOpen, outpostOf, pathTo, shownAs, tradeOf, type Level } from "./outposts.ts";

/** A blueprint that a person can use in a plan. */
export interface Source {
  key: string;
  name: string;
  factory: Factory;
  piece: Piece;
  /** The mark of all belts and pipes in the file that a person builds it from, if the blueprint here has others. */
  built?: number;
  /** The plan has only its name, until the person adds the file (missing.ts). */
  missing?: true;
}
export interface Place {
  id: string;
  /** The key of its source. */
  source: string;
  /** The middle of its first copy on the ground, and its height, in meters. */
  at: Vec3;
  /** Quarter turns, from 0 to 3. */
  turns: number;
  /** Only for a mine: the row sends its items out at its other end. The page finds which end is better. */
  back?: boolean;
  /** Only for a mine: the row sends its items out at the side that the miners look to, from its last node. The page finds this too. */
  front?: boolean;
  /** The inputs, by their ids, that take their items at the other end of the row. A person must turn their splitters in the blueprint. The page finds these too. */
  turned?: string[];
  /**
   * How its copies stand. The columns follow from the number of copies. Without it, all are in one row on the ground. auto is a choice of the
   * page, which a new layout can change.
   */
  stack?: { rows: number; floors: number; auto?: boolean };
  /** How many copies the fastest belt or pipe that the person has can serve, by the id of the opening, where it can't serve all. The page works it out. */
  most?: Record<string, number>;
  /** Only for a resource well: how many of its extractors share each pipe. The page works it out from the clock speed. */
  pipes?: number[];
  limit?: number;
  /** The person put it on standby: it makes nothing, takes nothing and needs no power, but its connections stay. */
  standby?: true;
  /** The highest clock speed, 1 for 100%. Without it, only a mine goes faster than 100%, and only if its nodes are not enough. */
  clock?: number;
  /**
   * The most that it makes in all, with what goes to the others. The end of a line makes all of it. auto is an output of the page itself, for a blueprint that feeds nothing. It goes away when the person connects it.
   * most is an end without a number: it makes as much as the limits permit, or what a clock speed needs, or one copy if there is neither. All outputs of the page have it, but
   * plans from before can have a number.
   * input is there if the person set the rate of that input. rate is then the output that it gives, because the recipe ties the two together.
   */
  output?: OutputRate & { auto?: boolean; input?: Item };
  /** How many copies there were when the person marked it as built. */
  built?: number;
  /** The corner of its card in the graph. */
  node?: [x: number, y: number];
  /** The outpost that it is in. */
  in?: string;
  /** The items that the person sent to the output of an outpost around it, each with the outermost outpost that it goes out of. */
  sends?: ItemMap<string>;
  /**
   * The items that the person gets from the input of an outpost around it, each with the outermost outpost that it comes into. An input that is for no
   * item yet has a name of its own (isAny in sinks.ts).
   */
  gets?: ItemMap<string>;
  /** The outposts that the person sent an item to where nothing takes it yet, by the item. */
  brings?: ItemMap<string[]>;
  /** Only for a sink or a storage: how much of an item it asks for in a minute. Of the others, it takes what is left over. */
  asks?: ItemMap;
  /** Only for what stores items: it is full, thus it takes in only what goes on from it. Without this, it fills: it takes all that it can. */
  full?: true;
  /** Only for a container: how much of an item it keeps in a minute to fill up, on top of what goes on. */
  fills?: ItemMap;
  /** For an input with several connections: the share that each one brings, by its id. All shares of an item together are 1 (mix.ts). */
  mix?: ItemMap<Record<string, number>>;
  /** Only for a sink: how many points it asks for in a minute (asksOf in sinks.ts). */
  points?: number;
  /** Only for a Space Elevator: in how many minutes its phase must be complete (asksOf in sinks.ts). */
  minutes?: number;
  /** Only for a Smart Splitter: what each output lets through. */
  rules?: Rules;
  /** At a Priority Merger, the priority of each input that is not low. */
  priorities?: Priorities;
  /** The outputs with a rule that the person chose in the details. The others follow from what is connected. */
  chosen?: Output[];
  /** It is locked, as if the person built it: its count stays, and it runs as in the game (lock.ts). These are the numbers of the person, which come back. */
  lock?: Lock;
  /** What the person chose for the numbers here: at most, exactly or at least (signs.ts). */
  signs?: Partial<Record<Key, Sign>>;
}
export interface Outpost {
  id: string;
  name: string;
  in?: string;
  node?: [x: number, y: number];
  /** Which one of HUES in outposts.ts it has. Only an outpost that is in no other one has it, and those in it follow. */
  hue?: number;
  /** The cards in it have their places. */
  drawn?: boolean;
  /** How far apart the blueprints in it stand, as in Plan. Each outpost has its own. */
  spread?: number;
  /** The most of an item that goes in or out in a minute, if the person set it. */
  rates?: { in?: ItemMap; out?: ItemMap };
  /** At most, exactly or at least, for these rates (signs.ts). */
  signs?: Partial<Record<Key, Sign>>;
  /** All in it is on standby, as in Place. What is on standby by itself stays that when the outpost works again. */
  standby?: true;
  /** Reflow is off for what is directly in it, as in Plan. */
  fixed?: boolean;
  /** The person asked for a new order of what is in it, and the page has not done that yet. The rest of the factory stays where it is. */
  reflow?: Reflow;
}
/** What gets a new order: only the level, where each outpost in it moves as one piece, or also all that is in those outposts. */
export type Reflow = "level" | "all";
export interface Joint {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
  item: Item;
  /** How it goes. Without this, the page takes a resource line for a mine or an outpost that is far away. */
  way?: "belt" | "resource";
}
/** A belt of the person from a container, a merger or a splitter that had nothing yet. All that comes there goes on, each item with a connection of its own. */
export interface Belt {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  /** At a Priority Merger, the input that the person chose. */
  toPort?: string;
}
export interface Plan {
  places: Place[];
  links: Joint[];
  belts?: Belt[];
  outposts?: Outpost[];
  /** The blueprints have their places, and stay there. Without this, the page puts all of them in order: at first, and when the person asks for it. */
  manual?: boolean;
  /** The person asked for a new order of the plan where some places stay, and the page has not done that yet. */
  reflow?: Reflow;
  /** Reflow is off for what is in no outpost: it stays where it is. Each outpost has its own setting. */
  fixed?: boolean;
  /** The same for the cards of the graph. */
  drawn?: boolean;
  /** How far apart the page puts the blueprints: a step of SPREAD in outposts.ts. Without it, the middle one. */
  spread?: number;
  /** How much each Dimensional Depot uploads in a minute: a step of UPLOADS in sinks.ts, by the research of the person. */
  upload?: number;
  /** Only in the solver: the sinks have what the input rates of the outposts bring as rates of their own (withBroughtIn in sinks.ts). */
  asked?: boolean;
  /** Only in the solver: the inputs whose belt is full. Their places have what it brings as the most that comes in (full-belts.ts). */
  fullBelts?: FullBelt[];
  /** The mark of the fastest belt that the person has unlocked, from 1. Without it, that is the fastest one of the game. */
  belt?: number;
  /** The person started it with New. Then it shows as a plan while it is still empty, and not as the page to start one. */
  started?: boolean;
  /** What the person has unlocked in the game. Without it, that is all. */
  unlocked?: Unlocks;
}
export type Sources = Map<string, Source>;

export const GRID = 8,
  /** The free space between two columns, and between two rows. */
  AISLE = 16,
  GAP = 8,
  /** The mines are far from the factory, one after the other. */
  AWAY = 120;
/** The highest count that a person can set. The page draws each copy, and many more than this stop the browser. */
export const MOST_COUNT = 1000;

export const newId = (used: { id: string }[]) => {
  let n = used.length + 1;
  while (used.some((u) => u.id === "p" + n)) n++;
  return "p" + n;
};

export interface Result extends Solution {
  /**
   * The copies of each place, and their speed. With a clock speed that the person set exactly or at least, they can wait for a part of the time, as in
   * the game: then efficiency is the part of the time that they work, why says what they wait for, rest is what has nowhere to go, and byOutput if that is
   * only an output that the person set. fillsLoop is for what works only until a loop after it has enough to run by itself.
   */
  copies: Record<string, { copies: number; speed: number; efficiency?: number; why?: string; byOutput?: boolean; rest?: { item: Item; rate: number }; fillsLoop?: true }>;
  power: number;
  machines: number;
  /** The machines of each place, with the power that they need, and the power that its generators make. */
  load: Record<string, { power: number; makes: number; machines: number }>;
  /**
   * sink is an item that can go to a sink, and then the problem is gone. rate is how much of it, if it is not what is left over at the place.
   * first has the connections that should go in before the others at this merger. greedy takes so much from this place that the others get too little.
   * stays is there if a machine stops because of what is left over.
   * locked has what a person has to unlock for the place.
   * apart has the items of a container or a depot that should each have one of their own, because they stop each other.
   */
  problems: {
    place?: string;
    text: string;
    sink?: Item | Item[];
    rate?: number;
    tight?: boolean;
    short?: boolean;
    first?: string[];
    greedy?: Greedy;
    apart?: Item[];
    stays?: Stays;
    locked?: Unlock[];
  }[];
  /** The outputs that limits hold back: what is possible in a minute, and the places whose limits are too low, with the copies that they need and the speed that would do with the copies that they have. */
  short: Short[];
  /** What the connections carry while nothing stops, if something does. The belts and the pipes are made for that. */
  sized?: Pick<Result, "copies" | "flows" | "full">;
  /** What each connection carries when the storage is full: what a container or a depot no longer takes goes to the sink beside it. */
  full: Record<string, number>;
  /** The rates of the outposts that hold something back, with what goes through and what is needed, and the outputs that are too low. */
  tight: (Gate & { now: number; need?: number })[];
  /** The numbers that the plan can't keep to, each with its place or outpost: too little is possible, or what it makes too much has nowhere to go. */
  unmet: { id: string; key: Key; text: string }[];
  /**
   * The locked places that run as fast as they can, and make more than the others need, as built machines do in the game: the rest goes to a container
   * or a sink.
   */
  asBuilt: string[];
  /**
   * The machines without a lock that make more than the others need, because something after them fills. It is true for those that work in full, and
   * false for those that make only what a depot uploads, or its part at a splitter.
   */
  more: Record<string, boolean>;
  /** The inputs of containers, depots and sinks whose belt is full: more would come, but the belt can't bring it. */
  fullBelts: FullBelt[];
}
/** What nothing takes, and how much of its work a machine can't do because of that. */
interface Stays {
  item: Item;
  part: number;
}
export interface Short {
  id: string;
  can: number;
  /** The rates of outposts that are too low for it. */
  gates: Gate[];
  /** The containers on the way that take too little, because of a rate that the person set. */
  stores: Held[];
  /** rate is what it must make in a minute, if its own output is what holds the output back. */
  by: { id: string; copies: number; speed: number; rate?: number }[];
}

/** The most that one of the belts or the pipes of a blueprint carries at the speed of the file. */
const fullest = ({ analysis, buildings }: Factory, pipe: boolean) =>
  Math.max(0, ...buildings.filter((b) => (pipe ? b instanceof Pipe : b instanceof ConveyorBelt || b instanceof Lift)).map((b) => Math.abs(analysis.of(b).flow?.perMinute ?? 0)));
/** The highest clock speed of a source, before one of its machines, belts or pipes is at its end. A mine is one machine. max has the fastest belt and pipe. */
export function topSpeed({ key, factory, piece }: Source, max?: Fastest): number {
  const mine = mineOf(key),
    // Each well has as many pipes as it needs.
    most = mine && !mine.nodes ? Math.max(0, ...piece.net.values()) : 0,
    // At the usual speed, what is too much for a belt is a problem that the page shows.
    top = !mine ? factory.analysis.mostSpeed(max) : most > 0 ? Math.min(Machine.maxClock, Math.max(1, mostOn(mine.item.isFluid, max) / most)) : Machine.maxClock;
  return Math.floor(top * 1e4 + 1e-6) / 1e4;
}
/**
 * How fast a place can go. Only a mine is overclocked without a word of the person, and only if its nodes are not enough for an output that is set:
 * of what comes after it, or of what brings another item to the same machines, as the water for a set rate of coal. That is no faster than its belt. A clock speed that the person set stays, and the page says if it is too much for the belts.
 */
function mostClock(plan: Plan, p: Place, sources: Sources) {
  const s = sources.get(p.source)!;
  // At most is no reason to go faster.
  const wants = (q: Place) => !!q.output && !q.output.most && ownSign(q, "output") !== "<",
    /** The connections that bring on what a set output makes. */
    set = () =>
      plan.links.filter((l) => {
        const q = plan.places.find((q) => q.id === l.from);
        return q && ((wants(q) && q.output!.item === l.item) || asksOut(plan, q, l.item));
      }),
    /** If a machine can use a set output only together with what comes from here. */
    isBeside = () => {
      const from = set(),
        uses = (id: string) => !!sources.get(plan.places.find((q) => q.id === id)?.source ?? "")?.piece.net.size,
        brings = (l: Joint) => from.some((q) => q === l || comesAfter(plan, q.to, l.from));
      return from.length > 0 && plan.links.some((o) => uses(o.to) && comesAfter(plan, p.id, o.from) && plan.links.some((l) => l.to === o.to && l.item !== o.item && brings(l)));
    },
    needed = () =>
      plan.places.some((q) => (wants(q) || [...s.piece.net.keys()].some((i) => asksOut(plan, q, i)) || asksForSome(plan, q)) && comesAfter(plan, p.id, q.id)) || isBeside(),
    /** With at least, it can go faster if all copies together are too few for what is needed. */
    more = () => (p.limit !== undefined && signOf(p, "limit") !== ">" ? Math.max(p.clock!, topSpeed(s, fastest(plan))) : Math.max(p.clock!, 1)),
    clock =
      (p.clock !== undefined && signOf(p, "clock") === ">" ? more() : p.clock) ??
      (mineOf(p.source) && p.limit !== undefined && signOf(p, "limit") !== ">" && needed() ? topSpeed(s, fastest(plan)) : 1);
  return clock > 1 ? Math.min(clock, topSpeed(s)) : clock;
}

/** What the copies of a place are. */
export const copyWord = ({ source }: Pick<Place, "source">, n: number) => {
  const mine = mineOf(source),
    one = mine ? (mine.nodes ? "well" : mine.item.key === "Desc_Water" ? "pump" : "node") : machineOf(source) ? "machine" : "";
  return one ? one + (n === 1 ? "" : "s") : n === 1 ? "copy" : "copies";
};
/** With its source, it is about the rate that the person set, and not about the count. */
export const limitText = (p: Place, s?: Source) =>
  s
    ? rateSet(p, s)!.item.rateText(rateSet(p, s)!.rate) + ` of ${rateSet(p, s)!.item.name}`
    : `${numberFormat(p.limit!)} ${copyWord(p, p.limit!)}` + (p.clock === undefined ? "" : ` at ${numberFormat(p.clock * 100)}%`);
/** How much of a place makes the output that the person set. */
export const outputRun = ({ output }: Place, s: Source) => (output && !output.most && rateOf(s, output.item) > 0 ? output.rate / rateOf(s, output.item) : undefined);
/** What one copy makes of an item in a minute, or its power in MW. Below 0 is what it needs. */
export const rateOf = ({ piece }: Source, item: Item): number => tradeIn(piece).get(item) ?? 0;

/** What one of a set output is at the item that the person set: the output itself, or the input that they set in its place. */
function perOutput({ output }: Place, s: Source): { item: Item; factor: number } {
  const { item, input } = output!,
    made = rateOf(s, item),
    need = input ? -rateOf(s, input) : 0;
  return input && need > 0 && made > 0 ? { item: input, factor: need / made } : { item, factor: 1 };
}
/** The rate that the person set: of an output, or of an input. Other rates of its output are the same number there with of. */
export function rateSet(p: Place, s: Source, of = p.output?.rate): OutputRate | undefined {
  if (!p.output) return;
  const { item, factor } = perOutput(p, s);
  // Without the small errors of the math, the number is the one that the person typed.
  return { item, rate: factor === 1 ? of! : +(of! * factor).toPrecision(10) };
}
/** The output that a place has if the person sets the rate of one of its inputs. */
export function outputFrom(s: Source, input: Item, rate: number): Place["output"] {
  const main = mainItem(s),
    item = main && rateOf(s, main) > 0 ? main : [...tradeIn(s.piece)].find(([, v]) => v > 0)?.[0];
  return item && rateOf(s, input) < 0 ? { item, rate: (rate * rateOf(s, item)) / -rateOf(s, input), input } : undefined;
}
/** Keep the number that the person set after another recipe or fuel, if that has the item too. was is what the number was before. */
export function keepRate(p: Place, s: Source, was: OutputRate | undefined) {
  if (!p.output || !was) return;
  const output = p.output.input ? outputFrom(s, was.item, was.rate) : rateOf(s, p.output.item) > 0 ? p.output : undefined;
  if (output) p.output = output;
  else delete p.output;
}

/** For the solver, power is an item as each other. */
const pieceIn = ({ piece }: Source): Piece => (piece.production > 0 ? { ...piece, net: tradeIn(piece) } : piece);
/** If a container is full, and nothing that runs takes the item of this connection from it. Then nothing comes in. */
const isKeptOut = (plan: Plan, stopped: Set<string>, l: Joint, seen: string[] = []): boolean => {
  const to = plan.places.find((p) => p.id === l.to);
  return (
    !!to &&
    isFull(to) &&
    !to.sends?.get(l.item) &&
    !plan.links.some((q) => q.from === to.id && q.item === l.item && !seen.includes(q.to) && !stopped.has(q.to) && !isKeptOut(plan, stopped, q, [...seen, to.id]))
  );
};
/** What is full takes in only what goes on. A rate that the person set for it is then no reason to bring more, and only a most still counts. */
const withFull = (plan: Plan): Plan =>
  plan.places.some((p) => isFull(p) && (p.asks || p.minutes))
    ? {
        ...plan,
        places: plan.places.map((p) =>
          isFull(p) && (p.asks || p.minutes) ? { ...p, minutes: undefined, asks: new ItemMap([...(p.asks ?? [])].filter(([item]) => signOf(p, `asks ${item}`) === "<")) } : p,
        ),
      }
    : plan;
/** The mergers and splitters in a ring of belts that nothing goes out of. Soon all belts there are full. One that leads nowhere yet is not one of them. */
function closedRings(plan: Plan): Place[] {
  const at = new Map(plan.places.filter((p) => isJunction(p.source)).map((p) => [p.id, p])),
    isClosed = (p: Place, item: Item, seen: Set<string>): boolean => {
      if (seen.has(p.id)) return true;
      seen.add(p.id);
      const out = plan.links.filter((l) => l.from === p.id && l.item === item);
      return out.length > 0 && !p.sends?.has(item) && !p.brings?.has(item) && out.every((l) => at.has(l.to) && isClosed(at.get(l.to)!, item, seen));
    };
  return [...at.values()].filter((p) => {
    const items = new Set(plan.links.filter((l) => l.to === p.id).map((l) => l.item));
    return items.size > 0 && [...items].every((item) => isClosed(p, item, new Set()));
  });
}
/**
 * The places that do not run because of a standby or a closed ring of belts: those, and those that send all that they make only to such places, or to
 * the inputs of outposts on standby, thus their belts are full. A container still fills up, until it is full.
 */
function stoppedIn(plan: Plan): Set<string> {
  const all = new Set([...plan.places.filter((p) => isOnStandby(plan, p)), ...closedRings(plan)].map((p) => p.id));
  for (let size = -1; (all.size || plan.places.some(isFull)) && size !== all.size;) {
    size = all.size;
    for (const p of plan.places) {
      const out = plan.links.filter((l) => l.from === p.id);
      if (!out.every((l) => all.has(l.to) || isKeptOut(plan, all, l)) || [...(p.sends?.keys() ?? [])].some((i) => isOpen(plan, p, i) && !waitsOnStandby(plan, p, i))) continue;
      if (!out.length && ![...(p.brings?.keys() ?? [])].some((i) => waitsOnStandby(plan, p, i))) continue;
      if (!isStorage(p.source)) all.add(p.id);
    }
  }
  return all;
}
/** The plan without the connections to places that do not run. What only they would take is no work for the others, and what else takes the item gets all of it. */
const withoutStopped = (plan: Plan, stopped: Set<string>): Plan =>
  stopped.size || plan.places.some(isFull) ? { ...plan, links: plan.links.filter((l) => !stopped.has(l.to) && !isKeptOut(plan, stopped, l)) } : plan;
/** The plan where nothing goes out of an outpost that only waits at the inputs of outposts on standby. */
const withoutWaiting = (plan: Plan): Plan => ({
  ...plan,
  places: plan.places.map((p) => {
    const some = [...(p.sends ?? [])],
      sends = some.filter(([item]) => !(isOpen(plan, p, item) && waitsOnStandby(plan, p, item)));
    return sends.length < some.length ? { ...p, sends: new ItemMap(sends) } : p;
  }),
});
/**
 * Containers, mergers and splitters on standby bring nothing on. For the solver, each is like a machine on standby that makes the items it has, thus
 * nobody fills it by hand, and the problems of what comes after it say why.
 */
function withoutPassers(plan: Plan, sources: Sources): { plan: Plan; sources: Sources } {
  const off = new Map(plan.places.filter((p) => passesOn(p.source) && isOnStandby(plan, p)).map((p) => [p.id, sources.get(p.source)!]));
  if (!off.size) return { plan, sources };
  const keyOf = (id: string) => `standby ${id}`,
    makes = ([id, s]: [string, Source]): [string, Source] => {
      const net = new ItemMap(plan.links.filter((l) => l.from === id).map((l) => [l.item, 1]));
      return [keyOf(id), { ...s, key: keyOf(id), piece: { ...s.piece, net } }];
    },
    places = plan.places.map((p): Place => {
      if (!off.has(p.id)) return p;
      const { id, at, turns, in: level, sends } = p;
      return { id, source: keyOf(id), at, turns, ...(level && { in: level }), ...(sends && { sends }), standby: true };
    });
  return { plan: { ...plan, places }, sources: new Map([...sources, ...[...off].map(makes)]) };
}
/**
 * The most that each end without a number makes while something is locked: what it makes in the plan without any lock. A lock says what machines can do
 * at most, and that is no reason for others to ask for more. Without this, the ends would take all that the locked machines can do.
 */
function mostAtEnds(plan: Plan, sources: Sources): Map<string, number> {
  if (!plan.places.some((p) => p.lock)) return new Map();
  const ends = plan.places.filter((p) => p.output && (p.output.auto || ownSign(p, "output") === "<"));
  if (!ends.length) return new Map();
  const copy = copied(plan),
    free = { ...copy, places: copy.places.map(ownOf) };
  giveWork(free, sources);
  const { runs } = work(free, sources, { stops: false });
  return new Map(ends.map((p) => [p.id, runs[p.id] ?? 0]));
}
/** The sizes of a plan and all its rates. Without stops, no machine waits because of what nothing takes: that is what the sizes are made for. */
export function work(whole: Plan, all: Sources, { stops = true }: { stops?: boolean } = {}): Result {
  const r = solveWithBelts(whole, all, (plan) => keepMost(whole, plan, workAtCounts(plan, all, stops)));
  return withFirstFill(whole, all, withRings(whole, withStarters(whole, all, r)));
}
/** What the belts and the pipes of a place can carry is kept at the place itself, also if the plan that was solved has a copy of it. */
function keepMost<T>(to: Plan, from: Plan, r: T): T {
  for (const [i, p] of to.places.entries()) {
    const q = from.places[i];
    if (q === p) continue;
    delete p.most;
    delete p.pipes;
    if (q.most) p.most = q.most;
    if (q.pipes) p.pipes = q.pipes;
  }
  return r;
}
function workAtCounts(whole: Plan, all: Sources, stops: boolean): Result {
  const r = workAsNeeded(whole, all, stops),
    limits = countsAsShown(whole, all, r);
  if (!limits.size) return r;
  const grown = { ...whole, places: whole.places.map((p) => (limits.has(p.id) ? { ...p, limit: limits.get(p.id) } : p)) };
  return keepMost(whole, grown, workAsNeeded(grown, all, stops));
}
/**
 * What works only until a loop has enough to run by itself, such as what makes the canisters that then come back. It makes nothing after that, but the
 * person builds one. So is what works only for that.
 */
function withStarters(plan: Plan, sources: Sources, r: Result): Result {
  const around = goesAround(plan, sources),
    runs = (l: Joint) => (r.flows[l.id] ?? 0) > LEAST,
    starts = new Set<string>();
  for (let size = -1; size !== starts.size;) {
    size = starts.size;
    for (const p of plan.places) {
      const out = plan.links.filter((l) => l.from === p.id && !around.has(l.id)),
        { copies } = r.copies[p.id] ?? { copies: 1 };
      if (starts.has(p.id) || copies || p.limit === 0 || takesParts(p.source) || isSink(sources.get(p.source)) || isOnStandby(plan, p)) continue;
      if (out.some((l) => starts.has(l.to) || plan.links.some((q) => q.to === l.to && q.item === l.item && around.has(q.id) && runs(q)))) starts.add(p.id);
    }
  }
  for (const id of starts) {
    const p = plan.places.find((q) => q.id === id)!,
      copies = p.limit ?? 1;
    r.copies[id] = { copies, speed: p.clock ?? 1, efficiency: 0, why: "It only fills the loop.", fillsLoop: true };
  }
  return r;
}
/**
 * A ring of containers that nothing goes into or out of. A full one has items, and they go around as fast as the belts can carry
 * them: what is on a belt leaves room for what comes back. What a container or a splitter gets goes on, the same on each of its belts.
 */
function withRings(plan: Plan, r: Result): Result {
  const placeOf = new Map(plan.places.map((p) => [p.id, p])),
    done = new Set<string>();
  for (const start of plan.places.filter((p) => isFull(p) && passesOn(p.source)))
    for (const item of new Set(plan.links.flatMap((l) => (l.from === start.id ? [l.item] : [])))) {
      const ids = new Set([start.id]);
      for (const id of ids) for (const l of plan.links) if (l.from === id && l.item === item) ids.add(l.to);
      const ring = [...ids].map((id) => placeOf.get(id)!),
        into = plan.links.filter((l) => ids.has(l.to)),
        isRing =
          !item.isFluid &&
          ring.every(
            (p) =>
              passesOn(p.source) &&
              !isOnStandby(plan, p) &&
              !p.sends?.size &&
              !p.brings?.size &&
              !p.gets?.size &&
              !p.asks?.size &&
              !p.fills?.size &&
              comesAfter(plan, p.id, start.id),
          ) &&
          into.every((l) => ids.has(l.from) && l.item === item);
      if (!isRing || done.has(start.id)) continue;
      for (const id of ids) done.add(id);
      let has = new Map(ring.map((p) => [p.id, 1]));
      const part = new Map(into.map((l) => [l.id, 1 / into.filter((q) => q.from === l.from).length]));
      // Half of it waits in each turn, so that it does not go to and fro.
      for (let turn = 0; turn < 500; turn++)
        has = new Map(ring.map(({ id }) => [id, has.get(id)! / 2 + into.reduce((sum, l) => sum + (l.to === id ? (has.get(l.from)! * part.get(l.id)!) / 2 : 0), 0)]));
      const most = Math.max(...into.map((l) => has.get(l.from)! * part.get(l.id)!));
      for (const l of into) r.flows[l.id] = r.full[l.id] = (mostOn(false, fastest(plan)) * has.get(l.from)! * part.get(l.id)!) / most;
      for (const { id } of ring) {
        r.runs[id] = 1;
        r.copies[id] = { copies: 1, speed: 1 };
      }
    }
  return r;
}
/**
 * The loops that run, but that nothing in the plan starts: each machine there waits for another one, until the person puts in the first items. An input
 * without a connection is not one of them, because its item comes from outside in any case.
 */
function withFirstFill(plan: Plan, sources: Sources, r: Result): Result {
  const works = plan.places.filter((p) => r.copies[p.id]?.copies > 0 && !isOnStandby(plan, p)),
    started = new Set<string>(),
    /** What each of them still waits for. What only passes items on waits until any of them comes. */
    waitsFor = (p: Place): Item[] => {
      const into = plan.links.filter((l) => l.to === p.id),
        items = [...new Set(into.map((l) => l.item))].filter((i) => !p.gets?.has(i)),
        missing = items.filter((i) => !into.some((l) => l.item === i && started.has(l.from)));
      return takesParts(p.source) && missing.length < items.length ? [] : missing;
    },
    start = () => {
      for (let size = -1; size !== started.size;) {
        size = started.size;
        for (const p of works) if (!waitsFor(p).length) started.add(p.id);
      }
    },
    problems: Result["problems"] = [],
    rings = closedRings(plan);
  // One warning for each ring, where something comes in.
  for (const [i, p] of rings.entries())
    if (!rings.slice(0, i).some((q) => comesAfter(plan, p.id, q.id)) && !isOnStandby(plan, p))
      problems.push({ place: p.id, text: `Nothing goes out of the loop of belts at the ${sources.get(p.source)!.name}. When it is full, what comes before it stops.` });
  for (start(); ; start()) {
    // One item is enough for a loop. Best one that a person can carry, at a machine where all others come by themselves, such as the water for the canisters.
    const waiting = works
        .filter((p) => !started.has(p.id) && !takesParts(p.source) && !isSink(sources.get(p.source)))
        .map((p) => ({ p, items: waitsFor(p), inputs: new Set(plan.links.filter((l) => l.to === p.id).map((l) => l.item)).size }))
        .filter(({ p, items }) => plan.links.some((l) => l.to === p.id && items.includes(l.item) && comesAfter(plan, p.id, l.from))),
      next = waiting.sort((a, b) => +a.items.some((i) => i.isFluid) - +b.items.some((i) => i.isFluid) || a.items.length - b.items.length || b.inputs - a.inputs)[0];
    if (!next) break;
    const { p, items } = next,
      s = sources.get(p.source)!,
      // What gets too little from its loop has a problem already, and another source starts the loop too.
      short = items.filter((i) => (r.needs[p.id]?.get(i) ?? 0) > LEAST);
    started.add(p.id);
    if (short.length < items.length)
      problems.push({
        place: p.id,
        text: `${s.name} can't start by itself, because its ${listed(items.map((i) => i.name))} ${items.length > 1 ? "come" : "comes"} only from the loop that it is in. Fill the loop by hand, or connect another source.`,
      });
  }
  return problems.length ? { ...r, problems: [...r.problems, ...problems] } : r;
}
/**
 * The counts that hold a machine with at least as the sign of its count or its clock speed. It takes all that the mines before it can bring, and a mine
 * without a count is as many as the page shows. So is another line from the same mines. What is between the mines and that machine grows with it.
 */
function countsAsShown(plan: Plan, sources: Sources, r: Result): Map<string, number> {
  const stopped = stoppedIn(plan),
    isAtLeast = (p: Place) => (p.limit === undefined ? p.clock !== undefined && signOf(p, "clock") === ">" : signOf(p, "limit") === ">"),
    growing = plan.places.filter((p) => !mineOf(p.source) && !p.lock && !stopped.has(p.id) && isAtLeast(p)),
    isBefore = (p: Place) => growing.some((q) => q !== p && comesAfter(plan, p.id, q.id)),
    isOpen = (p: Place) => p.limit === undefined && !p.lock && !stopped.has(p.id) && r.copies[p.id]?.copies > 0,
    mines = growing.length ? plan.places.filter((p) => mineOf(p.source) && isOpen(p) && (!p.output || p.output.auto) && isBefore(p)) : [];
  if (!mines.some((p) => r.copies[p.id].speed < (p.clock ?? 1) - 1e-6)) return new Map();
  const beside = plan.places.filter(
    (p) =>
      !mines.includes(p) &&
      !growing.includes(p) &&
      isOpen(p) &&
      sources.get(p.source)!.piece.net.size > 0 &&
      !isBefore(p) &&
      mines.some((m) => comesAfter(plan, m.id, p.id)) &&
      !growing.some((q) => comesAfter(plan, q.id, p.id)),
  );
  return new Map([...mines, ...beside].map((p) => [p.id, r.copies[p.id].copies]));
}
/** The same, with as many mines as the rest needs. */
function workAsNeeded(whole: Plan, all: Sources, stops: boolean): Result {
  const { plan, sources } = withoutPassers(withFull(whole), all),
    stopped = stoppedIn(plan),
    enough = mostAtEnds(whole, all),
    real = withBroughtIn(withoutWaiting(withoutStopped(plan, stopped))),
    /** What a place sends only to those that do not run, as "place item". */
    blocked = new Set(
      [
        ...plan.links.filter((l) => stopped.has(l.to) || isKeptOut(plan, stopped, l)),
        ...plan.places.flatMap((p) => [...(p.brings?.keys() ?? [])].flatMap((item) => (waitsOnStandby(plan, p, item) ? [{ from: p.id, item }] : []))),
      ]
        .filter((l) => !real.links.some((q) => q.from === l.from && q.item === l.item))
        .map((l) => `${l.from} ${l.item}`),
    ),
    flat = pastJunctions(real, sources),
    first = pastStorage(flat.plan, sources);
  // What a container asks for is all that comes to it. Thus the part that it keeps is known only after the others have theirs.
  const slow = new Map<string, OutputRate>(),
    /** How much the places do at least whose clock speed makes whole copies do more than what is needed. */
    raised = new Map<string, number>(),
    /** The places at a clock speed of the person that have to wait, because an item that they make has nowhere to go, and how much they do with that. */
    waiting = new Map<string, Waiting>(),
    /** The flows past the mergers and splitters are what the next solution needs. */
    solveIt = (ratesOnly = false) => {
      const isLast = !first.held.length,
        r = solved(real, first, flat, slow, raised, waiting, enough, stopped, blocked, { ratesOnly: ratesOnly || !isLast });
      if (isLast) return r;
      const { flows } = flat;
      // What fills another container can bring a user its items on another way. A container keeps nothing for that.
      if (first.fills.length) solved(real, first, flat, slow, raised, waiting, enough, stopped, blocked, { filling: false, ratesOnly: true });
      return solved(real, pastStorage(flat.plan, sources, flows, flat.flows), flat, slow, raised, waiting, enough, stopped, blocked, { ratesOnly });
    };
  let r = solveIt();
  // A machine that only a depot takes from makes no more than that uploads, and one for a sink in an outpost no more than comes in there, if the
  // person set no output. Where a depot gets its items on several ways, less on one of them leaves room on the others, thus it takes some turns.
  // What waits takes less too, thus what comes before it waits in the next turn.
  for (let turn = 0, more = true; more && turn < 10 + waiting.size + raised.size; turn++) {
    more = false;
    let faster = false;
    for (const p of real.places) {
      // All of its copies work at the clock speed that the person set, thus a number of copies that only follows from that is known after the others.
      if (p.clock !== undefined && !waiting.has(p.id) && !stopped.has(p.id) && signOf(p, "clock") !== "<" && (p.limit === undefined || signOf(p, "limit") !== "=")) {
        const s = sources.get(p.source),
          run = r.runs[p.id] ?? 0,
          least = s && run > 1e-6 ? r.copies[p.id].copies * Math.min(p.clock, topSpeed(s)) : 0;
        if (least > Math.max(run, raised.get(p.id) ?? 0) + 1e-6) {
          raised.set(p.id, least);
          more = faster = true;
        }
      }
      if (!p.output?.auto) continue;
      const { item } = p.output,
        over = r.over.reduce((sum, q) => sum + (q.from === p.id && q.item === item ? q.rate : 0), 0),
        // All that nobody takes, if it can't go out. An end of the plan is there for what it has left.
        goesOut = !real.links.some((l) => l.from === p.id && l.item === item) || isOpen(real, p, item) || hasRate(real, p, item),
        left = goesOut ? over : Math.max(over, r.spare[p.id]?.get(item) ?? 0);
      if (!(left > 1e-3) || (r.least[p.id] ?? 0) > r.runs[p.id] - 1e-6) continue;
      // The output does not count what ends with a rate of their own take beside it. What is too much for that reason is gone after the next turn.
      const output = slow.get(p.id)?.rate ?? rateOf(sources.get(p.source)!, item) * r.runs[p.id];
      slow.set(p.id, { item, rate: Math.max(0, output - left) });
      more = true;
    }
    // What waits is known only when the others work at the clock speed that the person set, because they can take more then.
    for (const p of faster ? [] : real.places) {
      const stuck = r.stuck[p.id];
      if (stuck) {
        const run = Math.max(0, r.runs[p.id] - stuck.part);
        if (run < (waiting.get(p.id)?.run ?? Infinity) - 1e-6) {
          waiting.set(p.id, { run, item: stuck.item });
          more = true;
        }
      }
    }
    if (more) r = solveIt();
  }
  const planned = r,
    /** What each of these did in the last turns. */
    did = new Map<string, number[]>();
  // What nothing takes stops its machine, and then what that one takes stays too, and so on. What the page shows is what then still flows, with the
  // machines as they are without that, so that each output is as much as comes in after it.
  for (let turn = 0, stays = stops ? stuckIn(r) : undefined; stays?.size && turn < 20 + 2 * real.places.length; turn++, stays = stuckIn(r)) {
    // The machines are there as they are without that, thus no other one makes more because one stops, and an end without a number does not grow.
    for (const p of turn ? [] : real.places) if (p.output?.most || (r.runs[p.id] ?? 0) > 1e-6) enough.set(p.id, Math.min(enough.get(p.id) ?? Infinity, r.runs[p.id] ?? 0));
    for (const [id, { item, part }] of stays) {
      const runs = [...(did.get(id) ?? [r.runs[id]]), Math.max(0, r.runs[id] - part)];
      did.set(id, runs);
      waiting.set(id, { run: whereItEnds(runs), item });
    }
    r = solveIt(true);
  }
  if (r !== planned) r = whileStopped(real, sources, planned, r, waiting);
  for (const l of plan.links) if (stopped.has(l.to) || isKeptOut(plan, stopped, l)) r.flows[l.id] = r.full[l.id] = 0;
  for (const id of first.fills) (delete r.flows[id], delete r.full[id]);
  // What the person puts in a container comes from outside the plan.
  for (const { id, place, item } of first.hands) {
    const rate = r.runs[id] * HANDFUL;
    if (rate > 1e-6) r.needs[place] = new ItemMap([...r.needs[place], [item, rate]]);
    for (const all of [r.runs, r.copies, r.load, r.spare, r.needs, r.reached]) delete all[id];
  }
  return r;
}
/** Around a loop, each turn can take the same part of what was left. This is where such numbers end. */
function whereItEnds(runs: number[]): number {
  const [a, b, c, d] = runs.slice(-4),
    now = runs.at(-1)!;
  if (runs.length < 4 || !(a > b && b > c && c > d)) return now;
  const part = (d - c) / (c - b);
  return part < 1 - 1e-6 && Math.abs(part - (c - b) / (b - a)) < 1e-3 ? Math.max(0, d + ((d - c) * part) / (1 - part)) : now;
}
/** The machines that do less because of what nothing takes. */
const stuckIn = (r: Result) => new Map(r.problems.flatMap(({ place, stays }) => (place && stays && stays.part > 1e-6 && r.runs[place] > 1e-6 ? [[place, stays] as const] : [])));
/** The plan with its sizes, and what each machine does while some of them wait. */
function whileStopped<R extends Result>(plan: Plan, sources: Sources, planned: R, now: R, waiting: Map<string, Waiting>): R {
  const copies = { ...now.copies },
    load = { ...now.load };
  for (const p of plan.places) {
    const was = planned.copies[p.id],
      run = now.runs[p.id] ?? 0,
      all = was ? was.copies * was.speed : 0,
      did = all * (was?.efficiency ?? 1);
    if (!was || !isLess(run, did)) continue;
    const item = waiting.get(p.id)?.item,
      rest = item && { item, rate: (did - run) * rateOf(sources.get(p.source)!, item) },
      late = [...waiting.keys()].some((id) => comesAfter(plan, id, p.id));
    copies[p.id] = {
      copies: was.copies,
      speed: was.speed,
      efficiency: run / all,
      why: rest ? `${numberFormat(rest.rate)}${rest.item.unit} of ${rest.item.name} has nowhere to go.` : late ? "Not enough comes in." : "Not all of it can go out.",
      ...(rest && { rest }),
    };
    const { power, makes, machines } = planned.load[p.id];
    load[p.id] = { power: (power * run) / did, makes: (makes * run) / did, machines };
  }
  const sum = (key: "power" | "machines") => Object.values(load).reduce((all, q) => all + q[key], 0),
    { runs, flows, full, needs, spare } = now;
  return { ...planned, sized: planned, runs, flows, full, needs, spare, copies, load, power: sum("power"), machines: sum("machines") };
}
interface Waiting {
  run: number;
  item: Item;
}
/** Solve a plan where the containers are only at the ends, and put what goes through them back. */
function solved(
  real: Plan,
  past: Past,
  flat: Flat,
  slow: Map<string, OutputRate>,
  raised: Map<string, number>,
  waiting: Map<string, Waiting>,
  /** The most that each end without a number makes, if something is locked (mostAtEnds). */
  enough: Map<string, number>,
  off: Set<string>,
  blocked: Set<string>,
  /** With ratesOnly, it does not find out why something gets too little, and its only problems are what stops a machine. That takes half as long. */
  { filling = true, ratesOnly = false }: { filling?: boolean; ratesOnly?: boolean } = {},
): Result & { over: ReturnType<typeof limitSinks>; least: Record<string, number>; stuck: Record<string, { part: number; item: Item }> } {
  let { plan } = past;
  const sources = past.sources;
  const places = plan.places.filter((p) => sources.has(p.source)),
    gates = gatesIn(plan),
    /** If a connection goes out of the outpost of a rate. */
    leavesFrom = (g: Gate, l: Joint) => l.item === g.item && !!shownAs(plan, l.from, g.outpost) && !shownAs(plan, l.to, g.outpost),
    of = (id: string) => sources.get(plan.places.find((p) => p.id === id)!.source)!,
    back = goesAround(plan, sources),
    early = goesFirst(plan, sources),
    fresh = (l: Joint) => plan.links.some((q) => q.to === l.to && q.item === l.item && !back.has(q.id)),
    clock = (p: Place) => mostClock(plan, p, sources),
    /** How much of it makes the output that the person set, and that as the most. */
    outputOf = (p: Place) => outputRun(p, sources.get(p.source)!),
    output = (p: Place) => (ownSign(p, "output") === ">" ? undefined : outputOf(p)) ?? Infinity,
    /** The copies that there can be. */
    mostOf = (p: Place) => (p.limit === undefined || signOf(p, "limit") === ">" ? Infinity : p.limit),
    count = (p: Place) => (off.has(p.id) ? 0 : mostOf(p) * (p.limit === 0 ? 1 : clock(p))),
    /** The speed that the person set, where it can also go faster. */
    usualClock = (p: Place) => Math.min(p.clock ?? Infinity, clock(p)),
    // What comes back is not enough. If nothing else brings the item, the rest comes from outside the plan.
    isLoose = (p: Place, item: Item) => plan.links.some((l) => l.to === p.id && l.item === item && comesBack(plan, sources, l) && !fresh(l)),
    extra = solverGates(
      plan,
      sources,
      (l) => toSink(plan, sources, l),
      isLoose,
      (p) => !off.has(p.id),
    ),
    /** What goes out of an outpost two times fills its rate with half as much. */
    ends = extra.stops.map((q) => {
      const g = gates.find((g) => g.id === q.id)!,
        times = Math.max(1, ...extra.links.filter((l) => l.to === q.id).map((l) => past.timesOut(l.from, g)));
      return { ...q, piece: { net: new ItemMap([...q.piece.net, [g.item, -g.rate / times]]) } };
    }),
    /** If an output with a rate says how much of its item it makes. */
    isAsked = (p: Place, item: Item) => extra.links.some((l) => l.from === p.id && l.item === item),
    /** If the outpost whose rate asks for this item has a sink for what the place makes more. */
    sinksRest = (p: Place, item: Item) =>
      extra.links.some(
        (l) =>
          l.from === p.id &&
          l.item === item &&
          plan.links.some(
            (q) =>
              q.from === p.id &&
              q.item === item &&
              toSink(plan, sources, q) &&
              !leavesFrom(
                gates.find((g) => g.id === l.to)!,
                q,
              ),
          ),
      ),
    /** All that is left of an item goes out of an outpost. */
    leaves = (p: Place, item: Item) => isOpen(plan, p, item) && !hasMost(plan, p, item),
    /** If the item of its output goes to others. Then the output is only a limit, and the ends after it say how much they need. */
    passes = (p: Place) =>
      outputOf(p) !== undefined && (isAsked(p, p.output!.item) || plan.links.some((l) => l.from === p.id && l.item === p.output!.item && !toSink(plan, sources, l))),
    /**
     * For the solver, the ends without a number grow together, each by the same number of machines. Without a count, one machine is one copy at
     * the clock speed that the person set. With a count, the clock speed is only the most that the copies do, so that a clock speed that they
     * keep to anyway changes nothing. Where the ends share what the machines before them make, the belts then part it as a splitter does
     * (shareWith), and this says only how large an end is that nothing holds back.
     */
    oneCopy = (p: Place) => (p.limit === undefined ? usualClock(p) : 1),
    aims = (p: Place): OutputRate | undefined => {
      if (off.has(p.id) || of(p.id).missing || (p.output && isAsked(p, p.output.item))) return;
      if (slow.has(p.id)) return slow.get(p.id);
      if (p.output?.most) return { ...p.output, rate: p.output.rate * oneCopy(p) };
      // At most is a limit, and then an end makes what it would make without a number.
      if (p.output && !passes(p) && ownSign(p, "output") === "<") return { item: p.output.item, rate: rateOf(sources.get(p.source)!, p.output.item) * oneCopy(p), most: true };
      if (!p.output || !passes(p)) return p.output;
      if (places.some((q) => ((q.output && !passes(q)) || asksForSome(plan, q)) && comesAfter(plan, p.id, q.id))) return;
      return { item: p.output.item, rate: rateOf(sources.get(p.source)!, p.output.item), most: true };
    },
    last = lowInputs(places, plan.links),
    /**
     * What stops a place that makes something else too, when nothing takes the rest. A low input of a Priority Merger is no reason to make less: if the
     * others fill the belt, the place stops, and its details say so.
     */
    cantStop = (p: Place) => {
      const made = [...sources.get(p.source)!.piece.net].flatMap(([i, v]) => (v > 0 ? [i] : []));
      if (made.length < 2) return;
      return made.filter((item) => {
        const own = plan.links.filter((l) => l.from === p.id && l.item === item);
        return !isOpen(plan, p, item) && !own.some((l) => takesRest(plan, sources, l) || last.some((ids) => ids.includes(l.id)));
      });
    },
    /** What it does at least, because of the output or the clock speed that the person set. */
    leastOf = (p: Place, more = raised.get(p.id) ?? 0) => {
      if (off.has(p.id) || of(p.id).missing) return 0;
      const sign = ownSign(p, "output"),
        byOutput = sign && sign !== "<" && passes(p) ? outputOf(p)! : 0,
        copies = p.limit !== undefined && signOf(p, "limit") !== "<" ? p.limit : 0,
        byClock = p.clock !== undefined && signOf(p, "clock") !== "<" ? Math.min(Math.max(more, copies * usualClock(p)), waiting.get(p.id)?.run ?? Infinity) : 0;
      return Math.max(byOutput, byClock);
    },
    least = Object.fromEntries(places.flatMap((p) => (leastOf(p) > 0 ? [[p.id, leastOf(p)]] : []))),
    mostRun = (p: Place) => Math.min(count(p), output(p), enough.get(p.id) ?? Infinity, waiting.get(p.id)?.run ?? Infinity),
    stops = places.map((p) => ({
      id: p.id,
      piece: pieceIn(sources.get(p.source)!),
      limit: mostRun(p) < Infinity ? mostRun(p) : undefined,
      least: least[p.id],
      // What there is at least sets the size of the factory, as a limit does.
      size: off.has(p.id) ? undefined : Math.max(leastOf(p, 0), mostOf(p) === Infinity ? (p.limit ?? 0) * usualClock(p) : 0) || undefined,
      // A clock speed that the person set is used, if nothing else says how large the factory is.
      full: p.clock === undefined || off.has(p.id) ? undefined : usualClock(p),
      // Without a limit, it is one copy at its highest speed.
      output: aims(p),
      open: [...sources.get(p.source)!.piece.net.keys()].filter((i) => isLoose(p, i)),
      stuck: cantStop(p),
    })),
    /** What each sink or storage asks for is an end of its own, which needs all of it. */
    asks = places.flatMap((p) => [...(asksOf(plan, p) ?? [])].map(([item, rate]) => ({ id: `ask ${p.id} ${item}`, place: p.id, item, rate }))),
    caps = [...extra.caps, ...past.caps],
    // The others share what one on standby would bring.
    mixes = mixesOf(
      places,
      plan.links.filter((l) => !off.has(l.from)),
    ),
    /** What takes what is left over, beside the rate that it asks for, or because of what goes through the rate of an outpost at least. */
    rests = plan.links.flatMap((l) => {
      const asked = asks.some((q) => q.place === l.to && q.item === l.item);
      return asked && takesRest(plan, sources, l) ? [{ ...l, id: `rest ${l.id}`, own: l }] : [];
    }),
    isRest = new Set([...rests, ...extra.rests].map((l) => l.id)),
    links = [
      ...plan.links.map((l) => ({ ...l, to: asks.find((q) => q.place === l.to && q.item === l.item)?.id ?? l.to, first: early.has(l.id) })),
      ...extra.links,
      ...rests,
      ...extra.rests,
    ],
    all: PlanNode[] = [
      ...stops,
      ...ends,
      ...extra.takers,
      ...asks.map(({ id, item, rate }) => ({
        id,
        piece: {
          net: new ItemMap([
            [item, -rate],
            [Item.of(id), rate],
          ]),
        },
        output: { item: Item.of(id), rate },
        // What something must do at least does not make it take more.
        ...((extra.caps.some((c) => c.least) || Object.keys(least).length > 0) && { limit: 1 }),
      })),
    ],
    network = new Network({ nodes: all.map(({ id, piece }) => ({ id, ...piece })), links }),
    /** The outputs and the limits for the network. Each step below solves with others. */
    asked = (some: Omit<PlanNode, "piece">[]) => ({ nodes: Object.fromEntries(some.map((q) => [q.id, q])), caps, mixes, last }),
    /** Who gets an item that a place has left over. */
    usersOf = (p: Place, item: Item) =>
      s.spare[p.id].get(item)! > 0.01 && !leaves(p, item) ? plan.links.filter((l) => l.from === p.id && l.item === item && !toSink(plan, sources, l)).map((l) => l.to) : [],
    /** What fills a container. Nobody can stop its output, thus this comes after all rates that the person set. */
    fillers = new Set(asks.filter((q) => past.fills.includes(q.place)).map((q) => q.id)),
    /** The depots at the output of a container that fills. They come before that, and get only what is there, thus they are never a problem. */
    depots = new Set(asks.filter((q) => past.before.has(`${q.place} ${q.item}`)).map((q) => q.id)),
    /** The ends without a number of the person. They grow with what is there, thus they come after what fills a container. */
    free = new Set(places.filter((p) => p.output?.most && (p.lock ?? p).limit === undefined && !slow.has(p.id)).map((p) => p.id)),
    ranked = filling && fillers.size > 0 && free.size > 0;
  // Copies that can go faster than what the person set do that only for what is needed, and not for the ends that grow by themselves.
  const faster = stops.filter((q, i) => q.limit !== undefined && places[i].limit !== undefined && usualClock(places[i]) < clock(places[i]) && signOf(places[i], "clock") === ">");
  if (faster.length) {
    // Without any output, the solver would use all limits in full.
    const any = Item.of("any"),
      { runs } = new Network({ nodes: [...all.map(({ id, piece }) => ({ id, ...piece })), { id: any.key, net: new ItemMap([[any, 1]]) }], links }).solve(
        asked([...all.map((q) => (q.output?.most ? { ...q, output: undefined } : q)), { id: any.key, output: { item: any, rate: 1 } }]),
      );
    for (const q of faster) {
      const p = places.find((o) => o.id === q.id)!;
      q.limit = Math.min(q.limit!, Math.max(p.limit! * usualClock(p), runs[q.id]));
    }
  }
  const /** Solve without the ends that come later. Those in filled get what they have there. */
    start = (later: Set<string>, filled = new Map<string, number>()) =>
      network.solve(
        asked(
          all.map((q) => {
            const run = filled.get(q.id) ?? 0;
            if (run > 1e-6) return { ...q, output: { item: Item.of(q.id), rate: q.piece.net.get(Item.of(q.id))! * run } };
            return fillers.has(q.id) || depots.has(q.id) || later.has(q.id) ? { ...q, output: undefined } : q;
          }),
        ),
      ),
    s = start(ranked ? free : new Set()),
    // Where a set output also goes to a sink, or out of an outpost, it makes all of that output, after the ends of the plan have what they get without that.
    toSinks = places.filter(
      (p) =>
        passes(p) &&
        !ownSign(p, "output") &&
        (isAsked(p, p.output!.item)
          ? sinksRest(p, p.output!.item)
          : leaves(p, p.output!.item) || plan.links.some((l) => l.from === p.id && l.item === p.output!.item && toSink(plan, sources, l))),
    );
  /** Solve again with some outputs that are as large as possible. All others stay as they are, also those in kept, and so do the runs in most. */
  /** What a stop has of an item after its connections took their part. */
  const left = ({ id, piece }: (typeof all)[number], item: Item) =>
    piece.net.get(item)! * s.runs[id] - links.reduce((sum, l) => sum + (l.from === id && l.item === item && !isRest.has(l.id) && !toSink(plan, sources, l) ? s.flows[l.id] : 0), 0);
  const again = (large: Map<string, Item>, kept: Map<string, Item>, most: Map<string, number>, more: Cap[] = [], built = new Map<string, number>()) => {
    const solving = asked(
        all.map((q) => {
          const own = large.get(q.id),
            item = own ?? q.output?.item ?? kept.get(q.id),
            limit = most.has(q.id) ? { limit: most.get(q.id) } : {};
          // What is built does what the belts bring it to, whatever is asked of it.
          if (built.has(q.id)) return { ...q, ...limit, least: built.get(q.id), output: undefined };
          return !item ? { ...q, ...limit } : { ...q, ...limit, output: own ? { item, rate: q.piece.net.get(item)!, most: true } : { item, rate: left(q, item) } };
        }),
      ),
      { runs, flows, needs, spare } = network.solve({ ...solving, caps: [...caps, ...more] });
    Object.assign(s, { runs, flows, needs, spare });
  };
  /** The same from the ends of the plan back to its start. Thus what goes to a sink does not take the parts of a set output after it. */
  const againInTurn = (items: Map<string, Item>, most = new Map<string, number>()) => {
    for (let rest = [...items]; rest.length;) {
      const last = rest.filter(([a]) => !rest.some(([b]) => comesAfter(plan, a, b) && !comesAfter(plan, b, a)));
      again(new Map(last), items, most);
      rest = rest.filter((q) => !last.includes(q));
    }
  };
  const fillNow = (some: string[]) => some.length && again(new Map(some.map((id) => [id, Item.of(id)])), new Map(), new Map(some.map((id) => [id, 1]))),
    ownerOf = (id: string) => past.ownerOf(asks.find((q) => q.id === id)!.place);
  /** Fill the containers after some of the depots. */
  const fillAll = (first: string[]) => {
    fillNow(first);
    // Of several containers in a row, the last one fills first, because the others bring that on.
    for (let rest = [...fillers].filter((id) => filling && !past.blocked.has(asks.find((q) => q.id === id)!.place)); rest.length;) {
      const last = rest.filter((a) => !rest.some((b) => comesAfter(real, ownerOf(a), ownerOf(b)) && !comesAfter(real, ownerOf(b), ownerOf(a))));
      fillNow(last);
      rest = rest.filter((id) => !last.includes(id));
    }
  };
  // A depot comes before what fills its container, but only if the ends without a number leave it that. Otherwise the container fills first, too.
  for (let first = [...depots]; ;) {
    fillAll(first);
    if (!ranked) break;
    const had = new Map(first.map((id) => [id, s.runs[id]]));
    Object.assign(s, start(new Set(), new Map([...fillers].map((id) => [id, s.runs[id]]))));
    fillNow([...depots]);
    const stay = first.filter((id) => s.runs[id] > had.get(id)! - 1e-6);
    if (stay.length === first.length) break;
    first = stay;
    Object.assign(s, start(free));
  }
  for (const id of fillers) s.reached[id] = s.runs[id];
  for (const id of depots) s.reached[id] = 1;
  const set = toSinks.map((p) => [p.id, p.output!.item] as const);
  againInTurn(new Map(set));
  // What a machine makes too much of beside its other product stops it. If something that is made from that goes to a sink, more of it is made.
  // What a place makes only because the person wants that much is no reason to make more of anything.
  const over = places.filter((p) => !least[p.id] && [...s.spare[p.id].keys()].some((i) => usersOf(p, i).length)),
    users = places.filter((q) => over.some((p) => p !== q && [...s.spare[p.id].keys()].some((i) => usersOf(p, i).some((u) => comesAfter(plan, u, q.id))))),
    sunk = new Map(users.flatMap((q) => plan.links.filter((l) => l.from === q.id && toSink(plan, sources, l)).map((l) => [q.id, l.item] as const)));
  if (sunk.size) againInTurn(new Map([...sunk, ...set]), new Map(over.map((p) => [p.id, s.runs[p.id]])));
  /**
   * A connection of the person to a container or a sink that takes all that comes, as toSink, but also if it asks for at least a rate first. Not one
   * that takes only so much: a rate of its own that is not at least, a rate to fill it, a rate of an outpost on the way that is not at least, and a
   * depot, which has its upload speed. Behind a container, a depot is fine, because the container holds the rest. Past a merger or a splitter, one
   * belt with room is enough, because it takes what the others there leave.
   */
  const hasRoom = (l: Joint, isEnd: (to: Place) => boolean = () => true, seen: string[] = []): boolean => {
    const to = real.places.find((p) => p.id === l.to);
    if (!to || isOnStandby(real, to)) return false;
    const on = isJunction(to.source) ? real.links.filter((q) => q.from === to.id && q.item === l.item) : [];
    if (on.length) return !gates.some((g) => g.item === l.item && g.sign !== ">" && timesThrough(real, g, l) > 0) && on.some((q) => !seen.includes(q.to) && hasRoom(q, isEnd, [...seen, to.id])); // prettier-ignore
    // One that leads nowhere is soon full.
    if (isJunction(to.source)) return !!to.sends?.get(l.item);
    if (!isSink(sources.get(to.source))) return false;
    const atMost = to.asks?.get(l.item) !== undefined && signOf(to, `asks ${l.item}`) === "<",
      exactly = !!asksOf(real, to)?.get(l.item) && !takesMore(real, to, l.item);
    if (atMost || exactly || to.fills?.get(l.item) !== undefined) return false;
    if (gates.some((g) => g.item === l.item && g.sign !== ">" && timesThrough(real, g, l) > 0)) return false;
    // A phase that takes at least some time takes only so much, and a depot uploads only so much.
    if (to.source === DEPOT || (to.minutes && signOf(to, "minutes") === ">")) return false;
    if (!isFull(to)) return isEnd(to);
    return real.links.some((q) => q.from === to.id && q.item === l.item && !seen.includes(q.to) && hasRoom(q, isEnd, [...seen, to.id]));
  };
  /**
   * How much storage can take on a connection in a minute if it has no room for all, also behind containers that are full: what a depot uploads, and a
   * rate that is at most, unless only what it takes in any case counts. A rate that says how much comes is not here.
   */
  const uploadsOn = (l: Joint, anyCase = false, seen: string[] = []): number => {
    const to = real.places.find((p) => p.id === l.to);
    if (!to || seen.includes(to.id) || isOnStandby(real, to) || gates.some((g) => g.item === l.item && timesThrough(real, g, l) > 0)) return 0;
    const isAtMost = (key: "asks" | "fills", item: Item) => to[key]?.get(item) !== undefined && signOf(to, `${key} ${item}`) === "<",
      most = (item: Item) => Math.min(...(["asks", "fills"] as const).map((key) => (isAtMost(key, item) ? to[key]!.get(item)! : Infinity)));
    if (to.source === DEPOT) {
      const isOpen = (item: Item) => !to.asks?.get(item) || isAtMost("asks", item) || takesMore(real, to, item),
        all = [...new Map(real.links.filter((q) => q.to === to.id && isOpen(q.item)).map((q) => [`${q.from} ${q.item}`, q])).values()];
      if (isFull(to) || !isOpen(l.item) || (anyCase && most(l.item) < Infinity)) return 0;
      const asked = [...(asksOf(real, to) ?? [])].reduce((sum, [item, rate]) => sum + (isOpen(item) ? 0 : rate), 0),
        n = all.findIndex((q) => q.from === l.from && q.item === l.item);
      return share(Math.max(0, uploadOf(real) - asked), all.map((q) => most(q.item)))[n]; // prettier-ignore
    }
    if (!isJunction(to.source) && isSink(sources.get(to.source)) && !isFull(to)) {
      const into = real.links.filter((q) => q.to === to.id && q.item === l.item);
      return !anyCase && most(l.item) < Infinity ? most(l.item) / into.length : 0;
    }
    if (!isJunction(to.source) && !isFull(to)) return 0;
    return real.links.reduce((sum, q) => sum + (q.from === to.id && q.item === l.item ? uploadsOn(q, anyCase, [...seen, to.id]) : 0), 0);
  };
  // Locked machines run as in the game: while what they make has a place to go, such as a container, they use all of their clock speed.
  const wanted = places.flatMap((p) => {
      if (!p.lock || off.has(p.id) || of(p.id).missing) return [];
      const item = [...of(p.id).piece.net.keys()].find((i) => rateOf(of(p.id), i) > 0 && real.links.some((l) => l.from === p.id && l.item === i && hasRoom(l)));
      return item === undefined ? [] : [{ id: p.id, item, run: Math.min(mostOf(p) * usualClock(p), output(p), waiting.get(p.id)?.run ?? Infinity) }];
    }),
    asBefore = new Map([...sunk, ...set]);
  const asBuilt = wanted.filter((q) => q.run > s.runs[q.id] + 1e-4).map((q) => q.id),
    /** What gets less than it asks for, because something built before it makes too little for all that take from it: the stop, and that place. */
    shared = new Map<string, string>(),
    more: Record<string, boolean> = {},
    /** What an output of a splitter should carry, by the connection that begins there, if a container or a sink beside it takes too much for that. */
    crowded = new Map<string, number>(),
    orShared = (why: string[], id: string) => (why.length || !shared.has(id) ? why : [`${of(shared.get(id)!).name} makes too little for all that take from it`]);
  /** An end without a number, which makes as much as it gets. */
  const isFree = (p: Place) => !p.lock && !off.has(p.id) && !of(p.id).missing && !!aims(p)?.most,
    /** What can be full, but is not. All others with room are no reason to make more. */
    canFill = (to: Place) => canBeFull(to),
    /** The connections of the person that take what a place makes, by its items. */
    takersOf = (p: Place) =>
      [...of(p.id).piece.net.keys()]
        .filter((i) => rateOf(of(p.id), i) > 0)
        .map((i) => real.links.filter((l) => l.from === p.id && l.item === i))
        .filter((own) => own.length),
    /** If the belt of an output parts before it comes to where this connection goes. */
    isBeside = (own: Joint[], l: Joint, seen: string[] = []): boolean => {
      if (own.length > 1 || isJunction(real.places.find((q) => q.id === l.to)?.source)) return true;
      const next = seen.includes(l.to) ? [] : real.links.filter((q) => q.from === l.to && q.item === l.item);
      return next.some((q) => isBeside(next, q, [...seen, l.to]));
    },
    /**
     * The machines without a lock that make more than what the others need, because something takes more. Before a container that fills, all copies
     * work in full, unless the person said how much comes to it, or that it is at most so much. At a splitter of the person, a container or a sink
     * takes its part, and the machines before it make that too. What a machine makes beside that must also have a place to go.
     */
    feeders = new Map(
      places.flatMap((p) => {
        if (p.lock || off.has(p.id) || of(p.id).missing || isFree(p) || slow.has(p.id) || (p.output && !passes(p) && ownSign(p, "output") !== ">")) return [];
        const made = takersOf(p),
          isWhole = made.length > 0 && made.every((own) => own.some((l) => hasRoom(l, canFill))),
          /** Where the belt parts, it takes as much as the others, up to a rate that is at most. A depot always takes what it uploads. */
          takesSome = (own: Joint[]) => own.some((l) => (isBeside(own, l) && (hasRoom(l) || uploadsOn(l) > 0)) || uploadsOn(l, true) > 0),
          // Of several items, only one can have no room for more than that. Otherwise one that can't go on stops the others.
          tight = made.filter((own) => !own.some((l) => hasRoom(l)));
        return isWhole || (made.some(takesSome) && (!tight.length || (tight.length === 1 && takesSome(tight[0])))) ? [[p.id, isWhole] as const] : [];
      }),
    ),
    /** What is left of an item beside its product goes to a container or a sink, and to others too: each belt takes as much, also if nothing makes more for that. */
    partedRests = new Set(
      places.flatMap((p) =>
        p.lock || feeders.has(p.id) || off.has(p.id) || of(p.id).missing
          ? []
          : takersOf(p).flatMap((own) => (own[0].item !== mainItem(of(p.id)) && own.some((l) => isBeside(own, l) && hasRoom(l)) ? [`${p.id} ${own[0].item}`] : [])),
      ),
    ),
    /** What takes an item that others make beside their product, with these others: they stop when it takes no more. */
    outlets = new Map<string, string[]>(),
    /** How much there is of one of these, if the others need this much. */
    sizeFor = (p: Place, asked: number) => {
      // All of a set output goes on where a container takes the rest, and so does what a rate of an outpost asks for, and what is made from something
      // that must not stay, such as the Polymer Resin of Fuel.
      const own =
          outlets.has(p.id) ||
          (p.output && ownSign(p, "output") !== "<") ||
          gates.some((g) => real.links.some((l) => l.from === p.id && l.item === g.item && timesThrough(real, g, l) > 0)),
        need = Math.max(asked, own ? s.runs[p.id] : 0),
        usual = Math.min(p.clock ?? 1, clock(p)),
        sign = signOf(p, "limit"),
        enough = Math.max(1, Math.ceil(need / usual - 1e-6)),
        copies = p.limit === undefined ? enough : sign === "=" ? p.limit : sign === ">" ? Math.max(p.limit, enough) : Math.min(p.limit, enough),
        fastest = copies * (p.clock === undefined || signOf(p, "clock") === ">" ? clock(p) : usual);
      return Math.min(feeders.get(p.id) ? Math.max(copies * usual, Math.min(need, fastest)) : Math.min(need, fastest), output(p), waiting.get(p.id)?.run ?? Infinity);
    },
    isBuilt =
      feeders.size > 0 ||
      places.some((p) => !off.has(p.id) && !of(p.id).missing && (p.lock || takersOf(p).some((own) => own.some((l) => isBeside(own, l) && (hasRoom(l) || uploadsOn(l) > 0)))));
  for (const p of places) {
    const items = off.has(p.id) || of(p.id).missing ? [] : (cantStop(p) ?? []);
    for (const l of plan.links) if (l.from === p.id && items.includes(l.item)) outlets.set(l.to, [...new Set([...(outlets.get(l.to) ?? []), p.id])]);
  }
  // What is locked is built, and parts can be short there. Then the belts share as in the game: each machine at an output gets the same, until it has
  // enough, and a container or a sink gets what is left. What is not locked is planned: it takes part as a machine that wants its planned size.
  // Ends without a number share in the same way what the others leave of what the machines before them can make: each belt gets the same, and
  // what one can't take goes to the others. Thus what is behind one belt changes nothing on the others.
  if (isBuilt || places.filter(isFree).length > 1) {
    let makers = stops.flatMap((q, i) => {
        const p = places[i];
        if (off.has(p.id) || of(p.id).missing || !q.piece.net.size) return [];
        const planned = slow.has(p.id) ? slow.get(p.id)!.rate / rateOf(of(p.id), slow.get(p.id)!.item) : Infinity;
        // With room after it, what is built does all that it can. An end with nothing after it is as large as the plan makes it. All others do
        // what those after them take.
        const isParted = !isFree(p) && [...q.piece.net.keys()].some((i) => partedRests.has(`${p.id} ${i}`)),
          end = !isParted && (isFree(p) || links.some((l) => l.from === p.id)) ? Infinity : s.runs[p.id],
          most = wanted.find((w) => w.id === p.id)?.run ?? Math.min(mostRun(p), planned, end, p.lock ? mostOf(p) * usualClock(p) : Infinity);
        return [{ id: q.id, net: q.piece.net, open: q.open, least: q.least, most }];
      }),
      made = new Set(makers.map((q) => q.id)),
      /** A merger or a splitter passes an item on. For each item it is a maker of its own, with the belts of the person before and after it. */
      passers = new Map<string, Maker>(),
      belts = new Map<string, Carried>(),
      /** The connection of the person at the start of a belt. */
      startOf = new Map<string, Joint>(),
      /** The belts that each connection of the solver goes over. */
      over = new Map<string, string[]>(),
      /** What leaves the makers, by the output where it parts from them: the connections of the solver, and those of the person that begin there. */
      leaving = new Map<string, { from: string; item: Item; evenly: boolean; links: string[]; first: Joint[]; base?: string; end?: number }>(),
      /** The connections of the person that a connection of the solver goes over. */
      known = new Set<string>(),
      placeOf = (id: string) => real.places.find((p) => p.id === id),
      /** All that a container takes in, if the person says so. */
      takesIn = (p: Place, item: Item) => (isStorage(p.source) && p.asks?.get(item) !== undefined && signOf(p, `asks ${item}`) !== ">" ? p.asks.get(item)! : Infinity),
      /** The connection of the person. One for what is over a rate has that as its own. */
      ownOfStep = (l: Joint) => (l as { own?: Joint }).own ?? l,
      /** The belts to the containers that send an item out of an outpost for a machine, by the connection of the solver for that rate. */
      outs = new Map(
        extra.links.flatMap((l) => {
          const way = past.waysOut(
            l.from,
            gates.find((g) => g.id === l.to)!,
          )[0];
          return way ? [[l.id, way.flatMap(stepsOf)] as const] : [];
        }),
      ),
      /** The items that go through a container. It passes them on as a splitter does, and keeps what nothing after it takes. */
      throughs = new Set(
        links.flatMap((l) => (outs.get(l.id) ?? stepsOf(l as Joint).slice(0, -1)).flatMap((q) => (isJunction(placeOf(q.to)?.source) ? [] : [`${q.to} ${q.item}`]))),
      );
    for (const l of links) {
      const steps = outs.get(l.id) ?? stepsOf(l as Joint),
        { item } = l,
        // Where nothing is built and nothing fills, a sink asks for nothing by itself. Then it pulls nothing through a merger or a splitter either, and only
        // gets what the plan leaves for it.
        isLeft = !isBuilt && !made.has(l.to);
      for (const step of steps) known.add(step.id);
      let from = l.from,
        part: Joint[] = [];
      steps.forEach((step, i) => {
        part.push(step);
        const last = i === steps.length - 1,
          isStore = !isLeft && throughs.has(`${step.to} ${item}`),
          passes = !isLeft && (isStore || (!last && isJunction(placeOf(step.to)?.source)));
        if (!passes && !last) return;
        const to = passes ? `${step.to} ${item}` : l.to,
          start = placeOf(part[0].from),
          overflow = start?.source === SMART && start.rules?.[sideOf(part[0].fromPort)!] === "overflow";
        if (passes && !passers.has(to)) passers.set(to, { id: to, net: new ItemMap(), most: takesIn(placeOf(step.to)!, item), passes: item });
        // What comes from something else is not known here. Then too little of it holds nothing back.
        if (from === l.from && !made.has(from)) {
          if (passes) passers.get(to)!.open = [item];
        } else if (passes || made.has(to)) {
          const id = part.map((q) => q.id).join(" ");
          // Where no merger of the person is, the page puts in a Priority Merger for what comes back around a loop. Otherwise a loop that feeds itself
          // gets less with each turn, until nothing goes around.
          belts.set(id, { id, from, to, item, overflow, priority: passes ? levelAt(placeOf(step.to)!, step.toPort) : +early.has(l.id), back: early.has(l.id) });
          over.set(l.id, [...(over.get(l.id) ?? []), id]);
          startOf.set(id, part[0]);
        } else {
          // At an output of a machine and at a usual output of a splitter, a container gets as much as each belt there. An Overflow output, and a
          // sink beside machines, get what the belts leave.
          // Each output of a splitter has its own part. What is not at one gets what the belts leave, all of it together.
          const key = `${from} ${item} ${ownOfStep(part[0]).id}`,
            old = leaving.get(key) ?? { from, item, evenly: !overflow, links: [], first: [] };
          leaving.set(key, { ...old, links: [...old.links, l.id], first: [...old.first, part[0]] });
        }
        if (isStore && last) {
          const old = leaving.get(to) ?? { from: to, item, evenly: false, links: [], first: [] };
          leaving.set(to, { ...old, links: [...old.links, l.id], first: [...old.first, step] });
        }
        from = to;
        part = [];
      });
    }
    // In a loop, what makes the output that the person set also feeds the others there. What it has beside that leaves the plan.
    for (const p of places) {
      const item =
          p.output && !p.output.auto && !off.has(p.id) && plan.links.some((l) => l.from === p.id && l.item === p.output!.item && comesAfter(plan, l.to, p.id)) && aims(p)?.item,
        end = item ? (s.spare[p.id]?.get(item) ?? 0) : 0;
      if (item && end > 1e-6) leaving.set(`${p.id} ${item} end`, { from: p.id, item, evenly: false, links: [], first: [], end });
    }
    // What a container does not keep goes on to the storage and the sinks after it. They share with the belts there, and the container keeps only the rest.
    for (const [base, { item }] of [...leaving]) {
      if (!throughs.has(base)) continue;
      const goOn = (from: string, id: string, seen: string[]) => {
        for (const l of real.links) {
          const to = `${l.to} ${item}`,
            { source, rules } = placeOf(id)!,
            overflow = source === SMART && rules?.[sideOf(l.fromPort)!] === "overflow";
          if (l.from !== id || l.item !== item) continue;
          if (isJunction(placeOf(l.to)?.source)) {
            if (seen.includes(l.to)) continue;
            if (!passers.has(to)) passers.set(to, { id: to, net: new ItemMap(), most: Infinity, passes: item });
            belts.set(l.id, { id: l.id, from, to, item, overflow, priority: levelAt(placeOf(l.to)!, l.toPort) });
            known.add(l.id);
            goOn(to, l.to, [...seen, l.to]);
          } else if (toSink(real, sources, l)) {
            known.add(l.id);
            // One with a rate is there already, with its own connection of the solver.
            if ([...leaving.values()].some((q) => q.from === from && q.item === item && q.first.some((f) => ownOfStep(f).id === l.id))) continue;
            leaving.set(`${base} ${l.id}`, { from, item, evenly: !overflow, links: [], first: [l], base });
          }
        }
      };
      goOn(base, base.slice(0, -` ${item}`.length), []);
    }
    // A rate of an outpost holds back a connection that is the only one through it. Where there are several, only the solver knows what they carry together.
    const mosts = new Map<string, number>();
    for (const g of gates) {
      const through = real.links.filter((l) => timesThrough(real, g, l) > 0);
      if (g.most < Infinity && through.length === 1 && timesThrough(real, g, through[0]) === 1) mosts.set(through[0].id, Math.min(g.most, mosts.get(through[0].id) ?? Infinity));
    }
    const mostOver = (ids: string[]) => Math.min(...ids.map((id) => mosts.get(id) ?? Infinity));
    for (const b of belts.values()) b.most = mostOver(b.id.split(" "));
    // What goes on from a container where all of it ends in storage and sinks holds nothing back, thus its belts need no part here.
    const passOn = (id: string, item: Item, seen: string[] = []) => {
      for (const l of real.links) {
        if (l.from !== id || l.item !== item || seen.includes(l.to)) continue;
        known.add(l.id);
        passOn(l.to, item, [...seen, l.to]);
      }
    };
    for (const { item, first } of leaving.values()) for (const l of first) if (passesOn(placeOf(l.to)?.source ?? "") && !isJunction(placeOf(l.to)?.source)) passOn(l.to, item);
    // The ways of the solver never go back. In the game, a belt from a splitter back to the start brings its part there again.
    for (const l of real.links) {
      const [from, to] = [l.from, l.to].map((id) => `${id} ${l.item}`);
      if (known.has(l.id) || !passers.has(from) || !passers.has(to)) continue;
      const start = placeOf(l.from)!;
      belts.set(l.id, { id: l.id, from, to, item: l.item, overflow: start.rules?.[sideOf(l.fromPort)!] === "overflow", priority: levelAt(placeOf(l.to)!, l.toPort) });
      known.add(l.id);
    }
    for (const [n, { parts }] of mixes.entries()) {
      const into = parts.map((q) => q.links.map((id) => belts.get(over.get(id)?.at(-1) ?? "")));
      if (into.flat().every((b) => b)) into.forEach((some, i) => some.forEach((b) => (b!.mix = { id: `${n} ${i}`, share: parts[i].share })));
    }
    /** If what makes this has more than the others need: it is built, it works in full, or it is an end without a number. */
    const isMore = (ids: string[], free: Set<string>) =>
        links.some(
          (l) =>
            ids.includes(l.id) &&
            places.some((p) => p.id === l.from && (p.lock || feeders.has(p.id) || partedRests.has(`${p.id} ${l.item}`) || (free.has(p.id) && aims(p)!.item === l.item))),
        ),
      /** The rate of an end that only one connection brings. The plan can bring less, because other ends come first there, but a belt knows no order. */
      rateFor = new Map(
        asks.flatMap((q) => {
          const own = links.filter((l) => l.to === q.id);
          return own.length === 1 ? [[own[0].id, q.rate] as const] : [];
        }),
      ),
      leavesFor = (free: Set<string>) => {
        const given = new Map<string, number>(),
          /** What has room takes all, and a depot what it uploads. */
          after = [...leaving].flatMap(([id, { from, item, evenly, first, base }]) => {
            if (!base || !isMore(leaving.get(base)!.links, free)) return [];
            const takes = hasRoom(first[0]) ? Infinity : uploadsOn(first[0]);
            given.set(base, (given.get(base) ?? 0) + takes);
            return [{ id, base, from, item, evenly, asked: 0, takes }];
          });
        return [
          ...after,
          ...[...leaving].flatMap(([id, { from, item, evenly, links: ids, first, base, end }]) => {
            if (base) return [];
            if (end) return [{ id, base: id, from, item, evenly, asked: end, takes: end }];
            // What the plan gives each of them, such as a rate of their own. Several connections of the solver can begin with the same one of the
            // person, and one for what is left over has that as its own.
            const asks = new Map<string, number>(),
              owns = first.map((l) => ownOfStep(l).id);
            ids.forEach((id, i) => asks.set(owns[i], (asks.get(owns[i]) ?? 0) + Math.max(s.flows[id] ?? 0, rateFor.get(id) ?? 0)));
            const asked = [...asks.values()].reduce((a, b) => a + b, 0),
              most = () => [...asks].reduce((sum, [id, rate]) => sum + (Math.max(0, ...first.flatMap((l, i) => (owns[i] === id ? [uploadsOn(l)] : []))) || rate), 0),
              takes = !isMore(ids, free) ? asked : first.some((q) => hasRoom(q)) ? Infinity : most();
            return [{ id, base: id, from, item, evenly, asked, takes: Math.min(takes < Infinity ? Math.max(0, takes - (given.get(id) ?? 0)) : takes, mostOver(owns)) }];
          }),
        ];
      },
      ends = new Set(places.filter(isFree).map((p) => p.id));
    const /** Each end is at most as large as this. */
      endsAt = (all: Maker[], most: (id: string) => number) => all.map((q) => (ends.has(q.id) ? { ...q, most: Math.min(q.most, most(q.id)) } : q)),
      /**
       * If the ends without a number share something: not each of them can do a little more than in the plan, because what the machines before
       * them make is used up. Where nothing holds them back, each is as large as the plan has it, such as one copy.
       */
      isShared = (all: Maker[], leaves: Rest[]) => {
        const more = endsAt(all, (id) => s.runs[id] * 1.01),
          { runs } = settle([...more, ...passers.values()], [...belts.values()], leaves);
        return more.some((q) => ends.has(q.id) && runs[q.id] < q.most * (1 - 1e-6) - 1e-6);
      };
    // What fills a container is as large as the others need it, in whole copies. At a splitter, they get what they need only if the container gets
    // as much. The ends without a number have their part here, and what comes before all of these grows with them.
    const placeBy = new Map(places.map((p) => [p.id, p])),
      fromFeeder = new Set(links.filter((l) => feeders.has(l.from)).map((l) => l.id)),
      /** What the others need, and what containers ask for. What only has room needs nothing. */
      needed = (free: Set<string>) =>
        leavesFor(free).map((r) => {
          const own = links.filter((l) => leaving.get(r.base)!.links.includes(l.id));
          if (r.takes < Infinity || !own.some((l) => fromFeeder.has(l.id))) return r;
          if (r.id !== r.base) return { ...r, takes: 0, isBeside: r.evenly };
          return { ...r, takes: own.reduce((sum, l) => sum + (placeBy.has(l.to) ? 0 : (s.flows[l.id] ?? 0)), 0), isBeside: r.evenly };
        }),
      /** As many as the person permits. */
      most = makers.map((q) => (feeders.has(q.id) ? { ...q, most: sizeFor(placeBy.get(q.id)!, Infinity) } : q)),
      /** An end takes what is there, and is no reason for more than a clock speed that is at least. So those run only as fast as the others need them. */
      atLeast = new Set(places.flatMap((p) => (ends.size && feeders.has(p.id) && p.clock !== undefined && signOf(p, "clock") === ">" ? [p.id] : []))),
      others = atLeast.size ? settle([...most.map((q) => (ends.has(q.id) ? { ...q, most: 0 } : q)), ...passers.values()], [...belts.values()], needed(ends)).runs : {},
      open = most.map((q) => (atLeast.has(q.id) ? { ...q, most: sizeFor(placeBy.get(q.id)!, others[q.id]) } : q)),
      // With the ends as the plan has them, the belts must bring each of them to what it does in the plan. They do not where a loop feeds
      // itself. Then the ends stay as the plan has them. Behind mergers and splitters of the person that are built, the plan is no measure,
      // because it sees them as connections for each way. There, each of their belts must be known here.
      fits = () => {
        if (passers.size || leavesFor(ends).some((r) => r.evenly && r.takes > r.asked))
          return real.links.every((l) => known.has(l.id) || ![l.from, l.to].some((id) => isJunction(placeOf(id)?.source)));
        const planned = endsAt(open, (id) => s.runs[id]),
          { runs, steady } = settle([...planned, ...passers.values()], [...belts.values()], needed(ends), 0);
        return steady && planned.every((q) => !ends.has(q.id) || !(runs[q.id] < s.runs[q.id] * (1 - 1e-6) - 1e-6));
      },
      canShare = ends.size > 0 && (ends.size > 1 || feeders.size > 0) && fits() && isShared(open, needed(ends));
    if (feeders.size) {
      const into = [...belts.values()],
        leaves: Rest[] = needed(ends),
        /** The same, but a container takes all that it can. */
        filling = leavesFor(ends).map((r, i) => (r.takes === Infinity && leaving.get(r.base)!.first.some((q) => hasRoom(q, canFill)) ? r : leaves[i])),
        solve = (some: Maker[], rests: Rest[], first?: Record<string, number>, all: Carried[] = into) =>
          settle([...some, ...passers.values()], first ? all.map((b) => ({ ...b, first: first[b.id] })) : all, rests).runs,
        /** If a merger or a splitter brings something to what takes all that comes, not only the overflow. Then its belt takes as much as the largest one beside it. */
        isGreedy = (id: string, seen: string[] = []): boolean =>
          passers.has(id) &&
          !seen.includes(id) &&
          (leaves.some((r) => r.from === id && r.evenly && (r.isBeside !== undefined || r.takes === Infinity)) ||
            into.some((b) => b.from === id && !b.overflow && isGreedy(b.to, [...seen, id]))),
        // Without a count, one that fills a container is as an end without a number: it gets its part of what there is, if that is more than the
        // others need from it. So nothing changes before it when what is beside the container goes on standby.
        growers = new Set(places.flatMap((p) => (feeders.get(p.id) && !p.output && (p.limit === undefined || signOf(p, "limit") === "<") ? [p.id] : []))),
        canGrow = growers.size > 0 && fits(),
        /** Those that would grow without an end, because nothing before them has one. They stay at whole copies. */
        endless = canGrow
          ? solve(
              open.map((q) => (growers.has(q.id) ? { ...q, most: Infinity } : q)),
              filling,
            )
          : {},
        sized = open.map((q) => (growers.has(q.id) && endless[q.id] === Infinity ? { ...q, most: Infinity, size: (need: number) => sizeFor(placeBy.get(q.id)!, need) } : q)),
        // What the others need comes first, and then all share the rest.
        first =
          canGrow && !leaves.some((r) => r.evenly && (r.takes === Infinity || r.isBeside))
            ? settle([...open.map((q) => (ends.has(q.id) ? { ...q, most: 0 } : q)), ...passers.values()], into, leaves).flows
            : undefined,
        parts = canGrow ? solve(sized, filling, first) : canShare ? solve(open, leaves) : {},
        runs = solve(
          endsAt(makers, (id) => (canShare && parts[id] < Infinity ? parts[id] : s.runs[id])).map((q) =>
            feeders.has(q.id) ? { ...q, most: Infinity, size: (need: number) => sizeFor(placeBy.get(q.id)!, need) } : q,
          ),
          leaves,
          undefined,
          into.map((b) => ({ ...b, isBeside: !b.overflow && isGreedy(b.to) })),
        );
      makers = makers.map((q) => {
        if (!feeders.has(q.id)) return q;
        const most = sizeFor(placeBy.get(q.id)!, runs[q.id]);
        // One with a count that does not work in full makes enough for those after it that grow.
        const grows = growers.has(q.id) || !feeders.get(q.id);
        return { ...q, most: canGrow && grows && endless[q.id] < Infinity ? Math.max(most, parts[q.id]) : most };
      });
    }
    const /** A little more than the number, so that a rounding error holds nothing back. */
      about = (rate: number) => rate * (1 + 1e-9) + 1e-9,
      /** The solver gives all storage and sinks the same of what is left at an output. Here each gets no more than its belt brings, and the others get the rest. */
      partLeft = (caps: Cap[]) => {
        for (const from of new Set(links.map((l) => l.from)))
          for (const item of new Set(links.flatMap((l) => (l.from === from ? [l.item] : [])))) {
            const own = links.filter((l) => l.from === from && l.item === item && toSink(plan, sources, l));
            if (own.length < 2) continue;
            const rate = own.reduce((sum, l) => sum + (s.flows[l.id] ?? 0), 0),
              most = own.map((l) =>
                Math.max(
                  0,
                  Math.min(
                    ...caps.flatMap((c) =>
                      c.links.includes(l.id) ? [c.rate - c.links.reduce((sum, id) => sum + (own.some((q) => q.id === id) ? 0 : (s.flows[id] ?? 0)), 0)] : [],
                    ),
                  ),
                ),
              ),
              got = share(rate, most),
              over = Math.max(0, rate - got.reduce((a, b) => a + b, 0));
            own.forEach((l, i) => (s.flows[l.id] = got[i] + over / own.length));
          }
      },
      /**
       * Let the belts settle, and solve again with what they give. The ends in free share what the others leave. It says if each of them came to
       * its part, and which connections are short.
       */
      shareWith = (free: Set<string>): { fine: boolean; isShort: (l: { id: string }) => boolean; crowds: (id: string) => void } => {
        const leaves = leavesFor(free),
          /** A container or a depot at a splitter takes its part, whatever the others need. */
          isParted = leaves.some((r) => r.evenly && r.takes > r.asked),
          /** The ends that do not share are as large as the plan has them. */
          sized = makers.map((q) => (ends.has(q.id) && !free.has(q.id) ? { ...q, most: Math.min(q.most, s.runs[q.id]) } : q)),
          // What has a number of its own comes first: a set output, a rate, a lock. Thus the belts settle without the ends that take what is
          // left, and then again with them, where each belt and each container first gets what it had.
          numbered =
            (free.size || feeders.size) && !isParted
              ? settle(
                  [...sized.map((q) => ((feeders.size ? ends : free).has(q.id) ? { ...q, most: 0 } : q)), ...passers.values()],
                  [...belts.values()],
                  leaves.map((r) => ({ ...r, takes: r.takes < Infinity ? r.asked : 0 })),
                )
              : undefined,
          /** What a container keeps at a rate comes before what goes on from it to an end without a number. */
          fillsFirst = (r: (typeof leaves)[number]) => r.takes < Infinity && links.some((l) => fillers.has(l.to) && leaving.get(r.id)?.links.includes(l.id)),
          settled = settle(
            [...sized, ...passers.values()],
            [...belts.values()].map((b) => ({ ...b, first: numbered?.flows[b.id] })),
            leaves.map((r) => ({ ...r, first: fillsFirst(r) ? r.takes : r.takes < Infinity ? numbered?.left.find((q) => q.id === r.id)?.kept : 0 })),
          ),
          loose = [...free].filter((id) => !(settled.runs[id] < Infinity));
        // An end that nothing holds back stays as the plan has it. Then it takes only that much from what it shares with the others.
        if (loose.length) return shareWith(new Set([...free].filter((id) => !loose.includes(id))));
        const // An end grows to its part and no more, also not by the little that is left where the belts came to rest, so that it counts no copy
          // more for that. Without a lock, all others are planned, and stay as the plan has them.
          most = new Map(
            makers.flatMap((q) =>
              settled.runs[q.id] < Infinity && (isBuilt || free.has(q.id))
                ? [[q.id, Math.min(q.most, free.has(q.id) ? Math.round(settled.runs[q.id] * 1e7) / 1e7 : about(settled.runs[q.id]))] as const]
                : [],
            ),
          ),
          rest = [...leaving].flatMap(([id, { links }]) => {
            const rate = leaves.reduce((sum, r) => sum + (r.base === id ? settled.left.find((q) => q.id === r.id)!.rate : 0), 0);
            return isBuilt && rate < Infinity ? [{ id: `left ${id}`, rate: about(rate), links }] : [];
          }),
          // The solver sees each way past mergers and splitters as a connection of its own. It may not carry more over a belt there than the belt does.
          // Where several belts bring the same to one place, it also can't take more from one because another one brings less.
          isOneOf = (b: Carried) => [...belts.values()].some((q) => q !== b && q.to === b.to && q.item === b.item),
          /** What does not come back then has to come from outside the plan. */
          isLooseAt = (b: Carried) => !!makers.find((q) => q.id === b.to)?.open?.includes(b.item),
          carried = [...belts.values()].flatMap((b) =>
            isBuilt && (passers.has(b.from) || passers.has(b.to) || isOneOf(b) || isLooseAt(b)) && settled.flows[b.id] < Infinity
              ? [{ id: `belt ${b.id}`, rate: about(settled.flows[b.id]), links: links.filter((l) => over.get(l.id)?.includes(b.id)).map((l) => l.id) }]
              : [],
          ),
          // An end without a number grows to its part. One that nothing holds back stays as the plan has it.
          grown = new Map(places.flatMap((p) => (free.has(p.id) && most.has(p.id) ? [[p.id, aims(p)!.item] as const] : []))),
          steady = settled.steady && (numbered?.steady ?? true);
        if (isBuilt || (grown.size && steady)) {
          // A belt brings a part to what the plan had nothing for, because other ends came first there.
          const late = isBuilt ? asks.filter((q) => s.runs[q.id] < 1 - 1e-6 && links.some((l) => l.to === q.id && rateFor.has(l.id))).map((q) => q.id) : [];
          again(
            new Map([...grown, ...late.map((id) => [id, Item.of(id)] as const)]),
            asBefore,
            new Map([...most, ...late.map((id) => [id, 1] as const)]),
            [...rest, ...carried],
            new Map(makers.flatMap((q) => (places.find((p) => p.id === q.id)!.lock || feeders.has(q.id) ? [[q.id, settled.runs[q.id]] as const] : []))),
          );
          for (const id of late) s.reached[id] = s.runs[id];
          partLeft([...rest, ...carried]);
        }
        return {
          fine: steady && [...grown.keys()].every((id) => s.runs[id] > most.get(id)! * (1 - 1e-6) - 1e-6),
          /** Find the outputs before this place where a container or a sink takes what something else needs. */
          crowds: (id: string) => {
            for (const b of settled.short) {
              const l = startOf.get(b),
                { from } = belts.get(b)!;
              if (l && settled.wants[b] < Infinity && leaves.some((r) => r.from === from && r.evenly && r.takes > r.asked) && comesAfter(real, l.to, id))
                crowded.set(l.id, settled.wants[b]);
            }
            // One that asks for a rate itself is not a belt to a machine.
            for (const r of leaves) {
              const got = settled.left.find((q) => q.id === r.id)?.kept ?? 0,
                step = leaving.get(r.id)?.first[0],
                l = step && real.links.find((q) => q.id === ownOfStep(step).id);
              if (!l || !r.evenly || got > r.asked * (1 - 1e-6) - 1e-6 || !comesAfter(real, l.to, id)) continue;
              if (leaves.some((q) => q !== r && q.from === r.from && q.item === r.item && q.evenly && q.takes > q.asked)) crowded.set(l.id, r.asked);
            }
          },
          isShort: (l: { id: string }) => !!over.get(l.id)?.some((id) => settled.short.includes(id)) || rest.some((c) => c.links.includes(l.id)),
        };
      },
      before = { runs: s.runs, flows: s.flows, needs: s.needs, spare: s.spare, reached: { ...s.reached } };
    /** If something is left over that stops its machine. An end does not grow when that would be the price. */
    const isLeft = (spare: typeof s.spare) => places.some((p) => cantStop(p)?.some((i) => spare[p.id].get(i)! > 0.01 && plan.links.some((l) => l.from === p.id && l.item === i)));
    let shares = canShare ? shareWith(ends) : undefined;
    // Where the solver can't bring an end to its part, the belts see something that the plan does not have. Then the ends stay as the plan has them.
    if (shares && (!shares.fine || (!isLeft(before.spare) && isLeft(s.spare)))) {
      Object.assign(s, before);
      shares = undefined;
    }
    if (!shares && isBuilt) shares = shareWith(new Set());
    // One that should work in full but can't is one of them too: then not enough comes to it.
    for (const [id, isWhole] of feeders)
      if (s.runs[id] > before.runs[id] + 1e-4 || (isWhole && s.runs[id] > 1e-4 && s.runs[id] < sizeFor(placeBy.get(id)!, s.runs[id]) - 1e-4)) more[id] = isWhole;
    // What the person asks for can get less now, and the page says so.
    for (const q of shares ? all : []) {
      if (!q.output || q.output.most || s.reached[q.id] === undefined || !(q.output.rate > 0)) continue;
      const part = Math.max(0, left(q, q.output.item) / q.output.rate);
      if (part > before.reached[q.id] - 1e-6) continue;
      s.reached[q.id] = part;
      shares!.crowds(asks.some((a) => a.id === q.id) ? ownerOf(q.id) : q.id);
      const from = links.find((l) => l.to === q.id && shares!.isShort(l))?.from;
      if (from) shared.set(q.id, from);
    }
  }
  const through = (id: string) => {
      const cap = extra.caps.find((c) => c.id === id);
      return cap ? Math.min(cap.rate, s.throughCap(cap)) : (s.reached[id] ?? 0) * gates.find((g) => g.id === id)!.rate;
    },
    now = new Map(gates.map((g) => [g.id, through(g.id)]));
  /** How much of what comes to a sink with a rate of its own is over that. */
  const beside = new Map<string, number>();
  // All that comes to one place goes on the connection of the person again.
  for (const l of [...rests, ...extra.rests]) {
    const rate = s.flows[l.id] ?? 0,
      { own } = l;
    s.flows[own.id] = (s.flows[own.id] ?? 0) + rate;
    beside.set(own.id, (beside.get(own.id) ?? 0) + rate);
    if (rate > 1e-6) s.runs[own.to] ||= 1;
    delete s.flows[l.id];
  }
  // What goes out of an outpost is left over in the plan, or goes to a sink there.
  const sent = new Map<string, number>();
  for (const l of extra.links) {
    const out = s.flows[l.id] ?? 0,
      gate = gates.find((g) => g.id === l.to)!;
    delete s.flows[l.id];
    // A container that sends the item out of this outpost does that for the machines that fill it.
    if (past.sendOut(s, l.from, gate, out)) continue;
    const sinks = plan.links.filter((q) => q.from === l.from && toSink(plan, sources, q) && leavesFrom(gate, q));
    for (const q of sinks) s.flows[q.id] = (s.flows[q.id] ?? 0) + out / sinks.length;
    if (!sinks.length && out > 1e-6) {
      s.spare[l.from].set(l.item, (s.spare[l.from].get(l.item) ?? 0) + out);
      sent.set(`${l.from} ${l.item}`, (sent.get(`${l.from} ${l.item}`) ?? 0) + out);
    }
    for (const q of sinks) if (out > 1e-6) s.runs[q.to] ||= 1;
  }
  // The solver gives all sinks the same. Those past the edge of an outpost get no more than its rate, beside what the machines there take. The rest goes
  // to the sinks at this side of it, or it is left over.
  const kept: ReturnType<typeof limitSinks> = [];
  for (const g of gates) {
    const times = (l: Joint) => timesThrough(plan, g, l),
      crossing = plan.links.filter(times),
      /** What a sink asks for is not in what is left over. */
      restOf = (l: Joint) => (toSink(plan, sources, l) ? (s.flows[l.id] ?? 0) : Math.min(beside.get(l.id) ?? 0, s.flows[l.id] ?? 0)),
      total = (some: Joint[], flow = (l: Joint) => s.flows[l.id] ?? 0) => some.reduce((sum, l) => sum + times(l) * flow(l), 0),
      sinks = crossing.filter((l) => takesRest(plan, sources, l)),
      over = total(crossing) - Math.max(g.most, total(crossing) - total(sinks, restOf)),
      // The machines that make less for this already keep what they have.
      others = sinks.filter((l) => !slow.has(l.from)),
      from = total(others, restOf) > over ? others : sinks,
      all = total(from, restOf);
    if (!(over > 1e-6)) continue;
    for (const l of from) {
      const part = (restOf(l) * over) / all,
        others = restsBeside(plan, sources, l).filter((q) => !times(q));
      if (!part) continue;
      s.flows[l.id] -= part;
      for (const q of others) s.flows[q.id] = (s.flows[q.id] ?? 0) + part / others.length;
      if (others.length) continue;
      s.spare[l.from].set(l.item, (s.spare[l.from].get(l.item) ?? 0) + part);
      kept.push({ from: l.from, item: l.item, rate: part });
    }
  }
  for (const { id, place } of asks) if (s.runs[id] > 1e-6) s.runs[place] ||= 1;
  /** What is left over because a Priority Merger takes the same from others first. Those can bring less. */
  const waits = new Set(
    plan.links.flatMap((l) => {
      const others = plan.links.filter((q) => q.to === l.to && q.item === l.item && q.from !== l.from).reduce((sum, q) => sum + (s.flows[q.id] ?? 0), 0),
        rest = s.spare[l.from]?.get(l.item) ?? 0;
      return rest > 0.01 && others > rest - 0.01 && last.some((ids) => ids.includes(l.id)) ? [`${l.from} ${l.item}`] : [];
    }),
  );
  past.fill(s);
  const unsent = limitSinks(flat.plan, sources, s);
  flat.fill(s);
  // All nodes that the person has come first, and then the clock speed.
  const copiesAt = (p: Place, run: number) => {
      const sign = signOf(p, "limit"),
        have = p.limit;
      if (have === undefined || sign === "=") return Network.copiesFor(run, { clock: clock(p), have });
      if (sign === ">") {
        const now = Network.copiesFor(run, { clock: clock(p) });
        return now.copies && now.copies < have ? Network.copiesFor(run, { clock: clock(p), have }) : now;
      }
      // With at most, they go faster than usual only if they are too few.
      const usual = p.clock === undefined || signOf(p, "clock") === ">" ? Math.max(p.clock ?? 1, 1) : p.clock,
        now = Network.copiesFor(run, { clock: Math.min(usual, clock(p)) });
      return now.copies > have ? Network.copiesFor(run, { clock: clock(p), have }) : now;
    },
    /** At a clock speed that the person set, they all have that speed, and those that can't work all the time wait. */
    atClock = (p: Place): Result["copies"][string] => {
      const run = s.runs[p.id],
        now = copiesAt(p, run);
      if (p.clock === undefined || signOf(p, "clock") === "<" || off.has(p.id) || of(p.id).missing) return now;
      const n = now.copies || (signOf(p, "limit") !== "<" && p.limit) || 0,
        all = n * usualClock(p);
      if (!n || !isLess(run, all)) return now;
      const wait = waiting.get(p.id),
        rest = wait && (all - wait.run) * rateOf(of(p.id), wait.item);
      return {
        copies: n,
        speed: usualClock(p),
        efficiency: run / all,
        ...(rest && { rest: { item: wait.item, rate: rest } }),
        ...(!rest && !isLess(run, output(p)) && { byOutput: true }),
        why: rest
          ? `${numberFormat(rest)}${wait.item.unit} of ${wait.item.name} has nowhere to go.`
          : !isLess(run, output(p))
            ? `Its ${p.output!.input ? "input" : "output"} is ${numberFormat(rateSet(p, of(p.id))!.rate)}${rateSet(p, of(p.id))!.item.unit}.`
            : [...of(p.id).piece.net.values()].some((v) => v < 0)
              ? "Not enough comes in."
              : "Not all of it can go out.",
      };
    },
    copies = Object.fromEntries(places.map((p) => [p.id, atClock(p)])),
    rates = new Map(all.map((q) => [q.id, q.output?.rate ?? 0])),
    /** How much of an output there is, and if that is less than what is set. Only these are short, thus the messages of the plan and of the page agree. */
    madeOf = (id: string) => s.reached[id] * rates.get(id)!,
    reached = Object.fromEntries(all.map((q) => [q.id, isLess(madeOf(q.id), rates.get(q.id)!) ? 0 : 1])),
    low = (ratesOnly ? [] : network.shortfalls(asked(all), { reached })).map(({ id, by }): Short & { needs: Map<string, number> } => {
      return {
        id,
        can: madeOf(id),
        needs: new Map(by.map((q) => [q.id, q.run])),
        gates: gates.filter((g) => by.some((q) => q.id === g.id)),
        stores: past.held.filter((h) => by.some((q) => q.id === h.id)),
        by: by
          // What waits says so itself.
          .filter((q) => places.some((p) => p.id === q.id) && !waiting.has(q.id))
          .map((q) => {
            const p = places.find((o) => o.id === q.id)!;
            return {
              id: q.id,
              copies: Network.copiesFor(q.run, { clock: clock(p) }).copies,
              speed: p.limit ? q.run / p.limit : Infinity,
              ...(output(p) < count(p) && { rate: q.run * rateOf(sources.get(p.source)!, p.output!.item) }),
            };
          }),
      };
    }),
    short = low.flatMap((q) => {
      const id = past.ownerOf(asks.find((a) => a.id === q.id)?.place ?? q.id);
      return places.some((p) => p.id === id) ? [{ ...q, id }] : [];
    }),
    outpostName = (g: Gate) => outpostOf(plan, g.outpost)!.name,
    /** Why something is not made: the limits that are too low, by the name of what has them. */
    reasons = ({ by, gates, stores }: Short, own?: Place) => [
      ...by.map((q) =>
        q.id === own?.id
          ? `it is limited to ${limitText(own)}`
          : off.has(q.id)
            ? `${of(q.id).name} is on standby`
            : `${of(q.id).name} is limited to ${limitText(
                plan.places.find((o) => o.id === q.id)!,
                q.rate === undefined ? undefined : of(q.id),
              )}`,
      ),
      ...gates.map((g) => `${outpostName(g)} ${g.out ? "sends out" : "takes in"} only ${numberFormat(g.rate)}${g.item.unit} of ${g.item.name}`),
      ...stores.map((h) => `${h.place === own?.id ? "it" : of(h.place).name} takes in only ${numberFormat(h.rate)}${h.item.unit} of ${h.item.name}`),
    ],
    tight = gates.flatMap((g): Result["tight"] => {
      const need = Math.max(...low.map((q) => q.needs.get(g.id) ?? 0)),
        ends = extra.stops.some((q) => q.id === g.id);
      return need > 0 ? [{ ...g, now: now.get(g.id)!, need }] : ends && isLess(s.reached[g.id] * g.rate, g.rate) ? [{ ...g, now: now.get(g.id)! }] : [];
    }),
    load: Result["load"] = {},
    problems: Result["problems"] = [];
  /**
   * Why an end of the plan does not run at all: a loop before it that nothing starts, or that uses all that it makes. That is the nearest place where
   * another source of an item makes the end run, best one that comes out of the ground. Without an item, no single source is enough.
   */
  const stoppedBy = (end: Place): { place: Place; item?: Item } | undefined => {
    if (ratesOnly || s.runs[end.id] > 1e-6 || !end.output || places.some((q) => (q.limit === 0 || off.has(q.id)) && comesAfter(plan, q.id, end.id))) return;
    const before = new Set([end.id]),
      found: { place: Place; item: Item }[] = [];
    for (const id of before) {
      const into = plan.links.filter((l) => l.to === id),
        place = places.find((q) => q.id === id);
      for (const l of into) before.add(l.from);
      if (place && !(s.runs[id] > 1e-6))
        for (const item of new Set(into.map((l) => l.item))) if (into.every((l) => l.item !== item || comesAfter(plan, id, l.from))) found.push({ place, item });
    }
    if (!found.length) return;
    found.sort((a, b) => +RAW.includes(b.item) - +RAW.includes(a.item));
    /** If the end can run when this item also comes from outside. */
    const runsWith = (more?: { place: Place; item: Item }) =>
      network.solve(
        asked(
          all.map((q) => ({
            id: q.id,
            limit: q.limit,
            open: more?.place.id === q.id ? [...(q.open ?? []), more.item] : q.open,
            output: q.id === end.id ? { ...end.output!, most: true } : undefined,
          })),
        ),
      ).runs[end.id] > 1e-6;
    return runsWith() ? undefined : (found.find(runsWith) ?? { place: found[0].place });
  };
  const inLoop = ({ item }: { item?: Item }) => `is in a loop that uses all that it makes. Connect another source ${item ? `of ${item.name} to it` : "for one of its inputs"}.`;
  let power = 0,
    machines = 0;
  for (const p of places) if (of(p.id).missing) problems.push({ place: p.id, text: `${of(p.id).name} needs its file. Add the .sbp file with this name.` });
  for (const p of places) {
    const { copies: n, speed, efficiency = 1 } = copies[p.id],
      { piece, name } = of(p.id);
    load[p.id] = {
      power: n * of(p.id).factory.analysis.powerAt(speed).consumption * efficiency,
      makes: n * speed * efficiency * piece.production,
      machines: n * piece.machines.reduce((a, g) => a + g.count, 0),
    };
    power += load[p.id].power;
    machines += load[p.id].machines;
    // An end that is locked makes what it can, and less is no fault.
    if (
      p.output &&
      !(p.lock && p.output.auto) &&
      !of(p.id).missing &&
      isLess(s.reached[p.id] * p.output.rate, p.output.rate) &&
      (!p.output.auto || places.some((q) => q.limit && comesAfter(plan, q.id, p.id)))
    ) {
      const it = short.find((q) => q.id === p.id),
        set = rateSet(p, of(p.id))!,
        now = rateSet(p, of(p.id), s.reached[p.id] * p.output.rate)!,
        why = orShared(it ? reasons(it, p) : [], p.id),
        loop = why.length ? undefined : stoppedBy(p);
      problems.push({
        place: p.id,
        text:
          `${name} ${p.output.input ? "takes" : "makes"} only ${numberBeside(now.rate, set.rate)} of ${numberBeside(set.rate, now.rate)} ${set.item === Item.power ? "MW" : `${set.item.name}/min`}` +
          (why.length ? `, because ${why.join(" and ")}.` : loop ? `, because ${loop.place === p ? "it" : of(loop.place.id).name} ${inLoop(loop)}` : "."),
        short: why.length > 0,
      });
    } else if (p.output && !of(p.id).missing) {
      const loop = stoppedBy(p);
      // A loop that makes more than it uses fills its belts, and then it stops.
      if (!loop && (slow.get(p.id)?.rate ?? 1) < 1e-6 && plan.links.some((l) => l.from === p.id && comesAfter(plan, l.to, p.id)))
        problems.push({ place: p.id, text: `${name} can't run. Nothing goes out of the loop that it is in, so all belts there are full.` });
      if (loop)
        problems.push({ place: p.id, text: loop.place === p ? `${name} can't run. It ${inLoop(loop)}` : `${name} can't run, because ${of(loop.place.id).name} ${inLoop(loop)}` });
    }
  }
  for (const { id, place, item, rate } of asks) {
    if (!isLess(s.reached[id] * rate, rate)) continue;
    const it = low.find((q) => q.id === id),
      why = orShared(it ? reasons(it) : [], id);
    // What fills a container, and what comes to one that passes its items on, follow below, from the flows in the end.
    if (past.ownerOf(place) !== place || past.held.some((h) => h.place === place && h.item === item)) continue;
    problems.push({
      place,
      text:
        `${of(place).name} gets only ${numberBeside(s.reached[id] * rate, rate)} of ${numberBeside(rate, s.reached[id] * rate)}${item.unit} of ${item.name}` +
        (why.length ? `, because ${why.join(" and ")}.` : "."),
      short: why.length > 0,
    });
  }
  for (const { from, item, rate } of unsent) {
    if (slow.has(from) || least[from] || real.places.find((p) => p.id === from)!.output?.auto) continue;
    const full = fullAfter(real, from, item),
      speed = `${numberFormat(mostOn(false, fastest(real)))}/min`;
    problems.push({
      place: from,
      text:
        `${of(from).name} has ${numberFormat(rate)}${item.unit} of ${item.name} left over, because ` +
        (full
          ? `the belt into the ${of(full).name} carries only ${speed}.`
          : real.links.some((l) => l.from === from && l.item === item && real.places.find((p) => p.id === l.to)?.source === DEPOT)
            ? `the ${DEPOT_NAME} uploads only ${numberFormat(uploadOf(real))}/min.`
            : "nothing takes it."),
      ...(item.sinkPoints && real.places.find((p) => p.id === full)?.source !== SINK && { sink: item }),
    });
  }
  for (const g of tight) {
    if (g.need !== undefined) continue;
    const it = low.find((q) => q.id === g.id),
      why = it ? reasons(it) : [];
    problems.push({
      place: g.outpost,
      text:
        `${outpostName(g)} sends out only ${numberBeside(g.now, g.rate)} of ${numberBeside(g.rate, g.now)}${g.item.unit} of ${g.item.name}` +
        (why.length ? `, because ${why.join(" and ")}.` : "."),
      short: why.length > 0,
    });
  }
  for (const p of places) {
    const { piece, name } = of(p.id),
      left = s.spare[p.id],
      net = tradeIn(piece),
      made = [...net.keys()].filter((i) => net.get(i)! > 0);
    // What comes back is less than what goes in, and nothing else brings the item. An input without a connection is not a problem: it comes from outside.
    for (const [i, rate] of s.needs[p.id]) {
      if (!(rate > 0.01) || !plan.links.some((l) => l.to === p.id && l.item === i)) continue;
      const all = -piece.net.get(i)! * s.runs[p.id];
      problems.push({
        place: p.id,
        text: `${name} needs ${numberFormat(all)}${i.unit} of ${i.name}, but only ${numberFormat(all - rate)}${i.unit} comes back to it. Connect another source for the other ${numberFormat(rate)}${i.unit}.`,
      });
    }
    // What it makes from something that must not stay can have no place to go either. Then that stays too, and stops what it comes from.
    for (const i of made.length === 1 && !least[p.id] ? made : []) {
      const before = (outlets.get(p.id) ?? []).filter((id) => s.runs[id] > 1e-6);
      if (!before.length || i === p.output?.item || !(left.get(i)! > 0.01) || leaves(p, i) || !plan.links.some((l) => l.from === p.id && l.item === i)) continue;
      const first = waits.has(`${p.id} ${i}`) ? "give it a higher priority in the Priority Merger, or " : "";
      problems.push({
        place: p.id,
        text:
          `${name} has ${numberFormat(left.get(i)!)}${i.unit} of ${i.name} left over. When that ${i.isFluid ? "pipe" : "belt"} is full, it stops, and then ` +
          `${listed(before.map((id) => of(id).name))} too, so ${first}${i.sinkPoints ? "sink the rest." : `use the rest. ${whyNotSunk(i)}`}`,
        ...(i.sinkPoints && { sink: i }),
        rate: left.get(i)!,
        stays: { item: i, part: left.get(i)! / net.get(i)! },
      });
    }
    // A machine with two products stops when one of them has no place to go.
    for (const i of made) {
      if (
        made.length < 2 ||
        i === p.output?.item ||
        least[p.id] ||
        !(left.get(i)! > 0.01) ||
        leaves(p, i) ||
        !(blocked.has(`${p.id} ${i}`) || plan.links.some((l) => l.from === p.id && l.item === i))
      )
        continue;
      const other = made.find((q) => q !== i && q !== Item.power && !(left.get(q)! > 0.01)),
        // A fluid can go to a sink as what is made from it.
        product = plan.links
          .filter((l) => !i.sinkPoints && l.from === p.id && l.item === i && sources.has(plan.places.find((q) => q.id === l.to)!.source))
          .map((l) => mainItem(of(l.to)))
          .find((o) => o && o.sinkPoints),
        first = waits.has(`${p.id} ${i}`) ? "give it a higher priority in the Priority Merger, or " : "",
        // Without what is left over, it makes this much less of its other product.
        less = other && made.length === 2 ? `${numberFormat((left.get(i)! / piece.net.get(i)!) * piece.net.get(other)!)}${other.unit}` : "some";
      problems.push({
        place: p.id,
        text:
          `${name} has ${numberFormat(left.get(i)!)}${i.unit} of ${i.name} left over. It stops when that ${i.isFluid ? "pipe" : "belt"} is full, so ${first}${product ? `make more ${product.name} from it and sink that` : i.sinkPoints ? "sink the rest" : "use the rest"}` +
          (other ? `, or get ${less} of the ${other.name} from another blueprint.` : ".") +
          (i.sinkPoints || product ? "" : " " + whyNotSunk(i)),
        ...(i.sinkPoints && { sink: i }),
        rate: left.get(i)!,
        stays: { item: i, part: left.get(i)! / net.get(i)! },
      });
    }
  }
  const unmet: Result["unmet"] = [],
    /** One of these problems for each place, because a number that is not possible often has the other one too. */
    miss = (id: string, key: Key, text: string, name: string) => {
      if (unmet.some((q) => q.id === id && q.key === key)) return;
      unmet.push({ id, key, text });
      problems.push({ place: id, text: `${name}: ${text}`, short: true });
    },
    /** What a place has left that has a connection, but no place to go. */
    stuckAt = (p: Place) =>
      [...(s.spare[p.id] ?? [])].flatMap(([item, all]) => {
        const rate = all - (sent.get(`${p.id} ${item}`) ?? 0),
          goesOut = leaves(p, item) || extra.caps.some((c) => gates.find((g) => g.id === c.id)!.out && c.rest?.some((q) => q.node === p.id && q.item === item));
        return rate > 0.01 && !goesOut && (blocked.has(`${p.id} ${item}`) || real.links.some((l) => l.from === p.id && l.item === item)) ? [{ item, rate }] : [];
      }),
    nowhere = ({ item, rate }: { item: Item; rate: number }) => `${numberFormat(rate)}${item.unit} of ${item.name} has nowhere to go.`;
  const tooMuch: Record<string, { part: number; item: Item }> = {};
  for (const p of places) {
    const low = least[p.id],
      { efficiency, byOutput, why } = copies[p.id];
    if (efficiency !== undefined && !byOutput) miss(p.id, "clock", `The efficiency is only ${numberBeside(Math.round(efficiency * 1e6) / 1e4, 100)}%. ${why}`, of(p.id).name);
    if (!low) continue;
    const sign = ownSign(p, "output"),
      left = stuckAt(p);
    // An output is how much it makes, and a clock speed is how fast it works while it does not wait.
    if (!(sign && sign !== "<" && passes(p) && outputOf(p)! > low - 1e-6)) {
      for (const { item, rate } of left) {
        const part = rate / rateOf(of(p.id), item);
        if (part > (tooMuch[p.id]?.part ?? 0)) tooMuch[p.id] = { part, item };
      }
      continue;
    }
    const perRun = rateOf(of(p.id), p.output!.item);
    if (isLess(s.runs[p.id] * perRun, low * perRun)) {
      const now = rateSet(p, of(p.id), s.runs[p.id] * perRun)!,
        least = rateSet(p, of(p.id), low * perRun)!;
      miss(p.id, "output", `Only ${numberBeside(now.rate, least.rate)}${now.item.unit} is possible.`, of(p.id).name);
    }
    for (const q of left.slice(0, 1)) miss(p.id, "output", nowhere(q), of(p.id).name);
  }
  for (const g of gates) {
    if (!g.sign || g.sign === "<" || tight.some((q) => q.id === g.id)) continue;
    const key: Key = `${g.out ? "out" : "in"} ${g.item}`,
      inside = (p: Place) => !!shownAs(plan, p.id, g.outpost);
    if (extra.caps.some((c) => c.id === g.id) && isLess(now.get(g.id)!, g.rate))
      miss(g.outpost, key, `Only ${numberBeside(now.get(g.id)!, g.rate)}${g.item.unit} is possible.`, outpostName(g));
    // What works more for this has more of its products.
    for (const q of places
      .filter((p) => !least[p.id] && inside(p) && extra.caps.some((c) => c.id === g.id && c.least))
      .flatMap(stuckAt)
      .slice(0, 1))
      miss(g.outpost, key, nowhere(q), outpostName(g));
  }
  // From here on, the containers are where they are.
  plan = real;
  /** What already stops its belt, as "place item". */
  const stuck = new Set<string>();
  for (const { place, item, rate, sign } of past.held) {
    if (sign === "<") continue;
    const byHand = past.hands.find((h) => h.place === place && h.item === item),
      comes = plan.links.reduce((sum, l) => sum + (l.to === place && l.item === item ? (s.flows[l.id] ?? 0) : 0), (byHand ? s.runs[byHand.id] : 0) * HANDFUL);
    if (!isLess(comes, rate)) continue;
    const it = low.find((q) => q.id === asks.find((a) => a.place === place && a.item === item)?.id),
      why = it ? reasons(it) : [];
    problems.push({
      place,
      text:
        `${of(place).name} gets only ${numberBeside(comes, rate)} of ${numberBeside(rate, comes)}${item.unit} of ${item.name}` +
        (why.length ? `, because ${why.join(" and ")}.` : "."),
      short: why.length > 0,
    });
  }
  for (const p of plan.places)
    for (const [item, rate] of fillsOf(p) ?? []) {
      if (!isJoined(plan, p, item)) continue;
      const flow = (id: "from" | "to") => plan.links.reduce((sum, l) => sum + (l[id] === p.id && l.item === item ? (s.flows[l.id] ?? 0) : 0), 0),
        comes = flow("to"),
        stays = comes - flow("from") - (s.spare[p.id]?.get(item) ?? 0),
        most = p.asks?.get(item),
        end = asks.find((q) => q.item === item && q.place !== p.id && past.ownerOf(q.place) === p.id),
        it = end && low.find((q) => q.id === end.id),
        why = orShared(it ? reasons(it, p) : [], p.id);
      if (!isLess(stays, rate)) continue;
      problems.push({
        place: p.id,
        text:
          end && past.blocked.has(end.place)
            ? `${of(p.id).name} can't fill with ${item.name}, because all that is left goes on from it.`
            : `${of(p.id).name} fills with only ${numberBeside(Math.max(0, stays), rate)} of ${numberBeside(rate, Math.max(0, stays))}${item.unit} of ${item.name}` +
              (why.length ? `, because ${why.join(" and ")}.` : most && !isLess(comes, most) ? `, because it takes in only ${numberFormat(most)}${item.unit}.` : "."),
        short: why.length > 0,
      });
    }
  // Each output of a container gives all of its items. With several items on one belt, one that can't go on is in the way of the others.
  for (const p of plan.places.filter((p) => passesOn(p.source) && p.source !== SMART)) {
    const items = storedAt(plan, p),
      flow = (id: "from" | "to", item: Item) => plan.links.reduce((sum, l) => sum + (l[id] === p.id && l.item === item ? (s.flows[l.id] ?? 0) : 0), 0),
      sent = new Map(items.map((i) => [i, flow("from", i) + (s.spare[p.id]?.get(i) ?? 0)]));
    if (items.length < 2 || ![...sent.values()].some((v) => v > 0.01)) continue;
    for (const [i, out] of sent) {
      // What the person wants to keep has a warning of its own below.
      const stays = flow("to", i) - out - (fillsOf(p)?.get(i) ?? 0);
      if (!(stays > 0.01)) continue;
      stuck.add(`${p.id} ${i}`);
      problems.push({
        place: p.id,
        text:
          `${numberFormat(stays)}${i.unit} of ${i.name} can't go on from the ${of(p.id).name}. All its items leave on one belt, so this one stops the others.` +
          (i.sinkPoints || isStorage(p.source) ? "" : ` ${whyNotSunk(i)}`),
        // A sink behind a container takes all that leaves it. Then that never fills.
        ...(isStorage(p.source) ? { apart: items } : i.sinkPoints && { sink: i, rate: stays }),
      });
    }
  }
  const should = { ...s.flows, ...Object.fromEntries(crowded) },
    parted = new Set([...flat.short, ...plan.links.filter((l) => crowded.has(l.id)).map((l) => `${l.from} ${l.item}`)]);
  problems.push(...smartProblems(plan, sources, should, parted, (id) => of(id).name));
  problems.push(...splitterProblems(plan, sources, should, parted, (id) => of(id).name));
  problems.push(...mergerProblems(plan, sources, s.flows));
  // Storage takes an item only until it is full. Then that item stands on the belt, and what is behind it can't go on.
  const carries = (l: Joint) => (s.flows[l.id] ?? 0) > 0.01,
    nameList = (items: Item[]) => listed(items.map((i) => i.name));
  for (const p of plan.places.filter((p) => isStorage(p.source))) {
    const into = [...new Set(plan.links.filter((l) => l.to === p.id && carries(l)).map((l) => l.item))];
    if (into.length < 2) continue;
    if (isElevator(p.source)) {
      // It has an input for each part, thus only those that come on one belt are in the way of each other.
      const ports = plan.links.filter((l) => l.to === p.id && carries(l)).map((l) => [l.toPort, l.item]);
      if (ports.some(([port, item]) => ports.some(([q, other]) => q === port && other !== item)))
        problems.push({ place: p.id, text: `When the ${of(p.id).name} has enough of one item, that item stops the others on its belt. Give each item a belt of its own.` });
      continue;
    }
    if (!passesOn(p.source)) {
      problems.push({
        place: p.id,
        text: `When the ${of(p.id).name} is full of one item, that item stops the others on its belt. Give each item a depot of its own.`,
        apart: into,
      });
      continue;
    }
    const out = plan.links.filter((l) => l.from === p.id && carries(l)),
      stops = into.filter((i) => {
        const ends = stuck.has(`${p.id} ${i}`) ? undefined : endsIn(plan, sources, p.id, i, carries);
        // What goes to the same storage is not a reason: that is full too.
        return ends && out.some((l) => l.item !== i && placesPast(plan, l).some((id) => !ends.has(id)));
      });
    if (stops.length)
      problems.push({
        place: p.id,
        text: `When the storage is full of ${nameList(stops)}, that stops the other items on the belt from the ${of(p.id).name}.`,
        apart: storedAt(plan, p),
      });
  }
  // All connections at one opening share its belt, and so do the copies. It gets the mark that it needs. If the fastest one is not enough, the
  // copies stand in more rows, thus only what is too much for one copy is a problem.
  const max = fastest(real),
    game = fastest({});
  for (const p of real.places.filter((p) => sources.has(p.source))) {
    delete p.most;
    delete p.pipes;
    // Each well has as many pipes as it needs, and shares none.
    const nodes = mineOf(p.source)?.nodes;
    if (nodes) {
      // Without copies there is no speed, but the pipe to the next blueprint still has an end here.
      p.pipes = pipesFor(nodes, copies[p.id].speed || 1);
      p.most = { out: 1 };
      continue;
    }
    for (const port of of(p.id).piece.ports) {
      const rate = rateAt(plan, p, of(p.id), port, { copies, flows: s.flows });
      if (isEnough(rate, port.pipe, max)) continue;
      const each = rate / copies[p.id].copies,
        most = Math.floor(mostOn(port.pipe, max) / each + 1e-6);
      p.most = { ...(p.most ?? {}), [port.id]: most };
      if (most) continue;
      // Several items can share the belt.
      const used = linksAt(plan, p, port).filter((l) => s.flows[l.id] > 0.01),
        items = used.length ? [...new Set(used.map((l) => l.item))] : [itemAt(plan, p, of(p.id), port)!],
        names = items.map((i) => i.name);
      problems.push({
        place: p.id,
        text: `${numberFormat(each)}${items[0].unit} of ${listed(names)} go ${port.out ? "out of" : "into"} one ${of(p.id).name}. ${tooSlow(port.pipe, max)}`,
      });
    }
    // With slower belts than those of the game, one between the machines of a blueprint can be too slow too.
    if (!copies[p.id].copies || of(p.id).missing || mineOf(p.source) || machineOf(p.source) || takesParts(p.source) || Object.values(p.most ?? {}).includes(0)) continue;
    for (const pipe of [false, true]) {
      if (pipe ? max.pipe === game.pipe : max.belt === game.belt) continue;
      const inner = fullest(of(p.id).factory, pipe) * copies[p.id].speed,
        unit = pipe ? " m³" : "";
      if (!isEnough(inner, pipe, max))
        problems.push({ place: p.id, text: `A ${pipe ? "pipe" : "belt"} in ${of(p.id).name} needs to carry ${numberFormat(inner)}${unit}/min. ${tooSlow(pipe, max)}` });
    }
  }
  // What was there before the person locked it stays.
  if (real.unlocked && !ratesOnly)
    for (const p of real.places.filter((p) => sources.has(p.source))) {
      const locked = lockedFor(real, toUnlock(of(p.id)));
      if (locked.length) problems.push({ place: p.id, text: `${of(p.id).name} is locked. It needs ${listed(locked.map(unlockText))}.`, locked });
    }
  if (!ratesOnly) problems.push(...inSameSpace(plan, sources, copies));
  return {
    ...s,
    over: [...unsent, ...kept],
    least,
    stuck: tooMuch,
    unmet,
    asBuilt,
    more,
    fullBelts: [],
    full: flat.spread(whenFull(flat.plan, sources, flat.flows), { isFull: true }),
    copies,
    power,
    machines,
    load,
    problems,
    // The others have no problem of their own, such as a limit of 0 that turns a part of the factory off.
    tight,
    short: short.filter((q) => problems.some((o) => o.short && o.place === q.id)),
  };
}

export { numberFormat };

/** The place on the grid of the game: the edges of the blueprint are on the lines of the foundations. */
export function snap(p: Place, s: Source) {
  const { w, l } = sizeOf(s),
    [a, b] = p.turns % 2 ? [l, w] : [w, l],
    to = (v: number, size: number) => Math.round((v - size / 2) / GRID) * GRID + size / 2,
    [x, y, z] = p.at;
  p.at = [to(x, a), y, to(z, b)];
  return p;
}
/** Rotate places together by a quarter turn, so that they keep their places to each other. After four times, all are where they were. */
export function rotate(places: Place[], sources: Sources, copies: Result["copies"]) {
  const boxes = places.flatMap((p) => (sources.has(p.source) ? [space(p, sources.get(p.source)!, copies[p.id]?.copies ?? 1)] : []));
  if (!boxes.length) return;
  const [cx, cz] = [0, 2].map((k) => (Math.min(...boxes.map((b) => b.min[k])) + Math.max(...boxes.map((b) => b.max[k]))) / 2),
    // Around a corner or the middle of a foundation, the lines of the foundations stay on each other. Around another point they do not.
    half = GRID / 2,
    near = (v: number) => [-1, 0, 1, 2].map((i) => (Math.floor(v / half) + i) * half),
    // Of two that are as near, it is the one at a side that turns with the places. Thus the next turn is around the same point.
    side = [...Array(((places[0].turns % 4) + 4) % 4)].reduce(([x, z]: number[]) => [z, -x], [2, 1]),
    far = ([x, z]: number[]) => (x - cx) ** 2 + (z - cz) ** 2 - 0.01 * ((x - cx) * side[0] + (z - cz) * side[1]),
    [x0, z0] = near(cx)
      .flatMap((x) => near(cz).map((z) => [x, z]))
      .filter(([x, z]) => (x - z) % GRID === 0)
      .reduce((a, b) => (far(b) < far(a) ? b : a));
  for (const p of places) Object.assign(p, { at: [x0 + p.at[2] - z0, p.at[1], z0 - p.at[0] + x0], turns: (p.turns + 1) % 4 });
}

const canCarry = (port: Port, item: Item) => port.pipe === item.isFluid && (!port.items.length || port.items.includes(item));
/** The opening for an item. An opening that has the same item comes first, then a free one, and best the one whose belts are made for it. */
export function portFor(plan: Plan, place: Place, s: Source, item: Item, out: boolean): Port | undefined {
  const ports = s.piece.ports.filter((q) => q.out === out && canCarry(q, item)),
    at = (q: Port) => plan.links.filter((l) => (out ? l.from === place.id && l.fromPort === q.id : l.to === place.id && l.toPort === q.id));
  return ports.find((q) => at(q).some((l) => l.item === item)) ?? ports.find((q) => !at(q).length && q.items[0] === item) ?? ports.find((q) => !at(q).length) ?? ports[0];
}
/** The input for an item that comes on this belt. At a Priority Merger, each belt has an input of its own: the one in wish, if that is free. */
export function inputPort(plan: Plan, place: Place, s: Source, item: Item, belt: Pick<Joint, "from" | "fromPort" | "to">, wish?: string): Port | undefined {
  // All that is on one belt goes into one input of a Space Elevator.
  const same = isElevator(place.source) && plan.links.find((l) => l.to === place.id && l.from === belt.from && l.fromPort === belt.fromPort)?.toPort,
    id = same || (place.source === PRIORITY && inputFor(plan, place, belt, wish));
  return id ? s.piece.ports.find((q) => q.id === id) : portFor(plan, place, s, item, false);
}
/** Choose the phase of a Space Elevator. The connections and the rates of parts that this phase does not need go away. */
export function setPhase(plan: Plan, p: Place, phase: number) {
  p.source = elevatorKey(phase);
  disconnect(
    plan,
    plan.links.filter((l) => l.to === p.id && !neededOf(p.source, l.item)),
  );
  const asks = [...(p.asks ?? [])].filter(([item]) => neededOf(p.source, item));
  if (asks.length) p.asks = new ItemMap(asks);
  else delete p.asks;
}
/** Join each connection again whose opening is not there any more, because the blueprint has a new version. It goes to the opening for its item. */
export function mendLinks(plan: Plan, sources: Sources) {
  const end = (id: string, port: string, item: Item, out: boolean) => {
    const p = plan.places.find((q) => q.id === id),
      s = p && sources.get(p.source);
    if (!s || s.piece.ports.some((q) => q.out === out && q.id === port)) return port;
    const side = p.source === SMART && out && outputFor(p, item);
    return side ? portOf(side) : (portFor(plan, p, s, item, out)?.id ?? port);
  };
  for (const l of plan.links) {
    l.fromPort = end(l.from, l.fromPort, l.item, true);
    l.toPort = end(l.to, l.toPort, l.item, false);
  }
  setSides(plan);
}
/** If something can come in: the blueprint needs it, or a sink takes it. */
export const takes = (s: Source, item: Item) => s.piece.net.get(item)! < 0 || sinksIt(s, item);
/** If an output of a Smart Splitter lets an item through, or can still get a rule for it. */
const comesOut = (p: Place, { id }: Port, item: Item) => p.source !== SMART || !p.rules?.[sideOf(id)!] || lets(p, sideOf(id)!, item);
/** The items that can go from one opening to the other. */
export function common(plan: Plan, sources: Sources, p: Place, from: Port, q: Place, to: Port): Item[] {
  const b = sources.get(q.source)!;
  return itemsFrom(plan, sources, p, b).filter((i) => takes(b, i) && comesOut(p, from, i) && canCarry(from, i) && canCarry(to, i));
}
/** What can come out of a place. A container without anything for the other one can still get what that one needs. */
export function itemsFrom(plan: Plan, sources: Sources, p: Place, to?: Source): Item[] {
  const { net } = sources.get(p.source)!.piece,
    has = storedAt(plan, p);
  if (passesOn(p.source)) {
    if (!to || has.some((i) => takes(to, i))) return has;
    return [...to.piece.net.keys()].filter((i) => to.piece.net.get(i)! < 0 && !i.isFluid);
  }
  return [...net.keys()].filter((i) => net.get(i)! > 0);
}
/** The item at an opening in this plan. Without a connection, it is one that no connection brings to another opening. */
export function itemAt(plan: Plan, p: Place, s: Source, port: Port): Item | undefined {
  const joined = (q: Port) => linksAt(plan, p, q)[0]?.item,
    others = s.piece.ports.filter((q) => q !== port && q.out === port.out && q.items.length > 1);
  if (joined(port) || port.items.length < 2) return joined(port) ?? port.items[0];
  const used = others.map(joined),
    left = port.items.filter((i) => !used.includes(i)),
    free = others.filter((q) => !joined(q));
  // The belts of another opening can be made for an item, and then it stays there.
  return left.find((i) => i === port.items[0]) ?? left.find((i) => !free.some((q) => q.items[0] === i)) ?? left[0];
}
/** How much goes through an opening of all copies together. Openings with the same item share it. */
export function rateAt(plan: Plan, p: Place, s: Source, port: Port, { copies, flows }: Pick<Result, "copies" | "flows">): number {
  const item = itemAt(plan, p, s, port),
    links = linksAt(plan, p, port),
    same = s.piece.ports.filter((q) => q.out === port.out && itemAt(plan, p, s, q) === item),
    used = same.filter((q) => linksAt(plan, p, q).length);
  if (!item || (used.length && !links.length)) return 0;
  const all = Math.abs(s.piece.net.get(item) ?? 0) * copies[p.id].copies * copies[p.id].speed * (copies[p.id].efficiency ?? 1);
  return Math.max(
    all / (used.length || same.length),
    links.reduce((sum, l) => sum + (flows[l.id] ?? 0), 0),
  );
}
const linksAt = (plan: Plan, p: Place, port: Port) => plan.links.filter((l) => (port.out ? l.from === p.id && l.fromPort === port.id : l.to === p.id && l.toPort === port.id));
/** Join two places. The result is what is wrong, or nothing. */
export function connect(plan: Plan, sources: Sources, from: Place, to: Place, item: Item, ports: { from?: Port; to?: Port } = {}): string | undefined {
  const [a, b] = [from, to].map((p) => sources.get(p.source)!),
    out = ports.from ?? portFor(plan, from, a, item, true);
  if (isSink(b) && !sinksIt(b, item)) return whyNotSunk(item, b);
  // The output of a Smart Splitter follows from its rules, and one without a rule gets one.
  const side = from.source === SMART ? outputFor(from, item, ports.from?.id) : undefined;
  if (from.source === SMART && !side) return whyClosed(from, item, ports.from?.id);
  if (!out) return `${a.name} has no opening where ${item.name} comes out.`;
  const old = plan.links,
    was = old.find((l) => l.from === from.id && l.to === to.id && l.item === item),
    fromPort = side ? portOf(side) : out.id,
    into = to.source === PRIORITY || !ports.to ? inputPort(plan, to, b, item, { from: from.id, fromPort, to: to.id }, ports.to?.id ?? was?.toPort) : ports.to;
  if (!into) return `${b.name} has no opening that takes ${item.name}.`;
  const link = { id: newId(old), from: from.id, fromPort, to: to.id, toPort: into.id, item };
  plan.links = [...old.filter((l) => l !== was), link];
  const full = whyFull(plan, from) ?? whyFull(plan, to);
  if (full) {
    plan.links = old;
    return full;
  }
  if (side && !from.rules?.[side]) from.rules = { ...from.rules, [side]: firstRule({ ...plan, links: old }, sources, from, item, to) };
  setSides(plan);
  sortSmart(plan, sources);
}

/** All that a blueprint makes and does not use itself. */
const itemsMade = ({ piece: { net } }: Source) => [...net.keys()].filter((i) => net.get(i)! > 0);
/** What a blueprint is for: the first product of one of its machines that it does not use itself. If there is none, it is the power. */
export function mainItem({ piece: { machines, net, production } }: Source): Item | undefined {
  return machines.map((g) => purposeOf(g.machine)).find((i) => i && net.get(i)! > 0) ?? (production > 0 ? Item.power : [...net.keys()].find((i) => net.get(i)! > 0));
}
/**
 * If a place makes something for others. What only comes back, such as water, is not what the blueprint is for. A sink takes only what is left, thus it
 * gives no work. A power plant is always the end of a line: nobody makes it larger for its waste.
 */
export const feedsOthers = (plan: Plan, sources: Sources, id: string) => {
  const s = sources.get(plan.places.find((p) => p.id === id)!.source);
  return !(s && mainItem(s) === Item.power) && plan.links.some((l) => l.from === id && !comesBack(plan, sources, l) && !toSink(plan, sources, l));
};
/** A rate of a sink or a storage goes away with its connection. One that had none yet, such as that of a copy, stays. before has the old connections. */
export function dropRates(plan: Plan, before: Joint[]) {
  const old = { links: before };
  for (const p of plan.places) {
    if (p.points && before.some((l) => l.to === p.id) && !plan.links.some((l) => l.to === p.id)) delete p.points;
    for (const key of ["asks", "fills"] as const) {
      const byHand = key === "asks",
        some = [...(p[key] ?? [])].filter(([i]) => isJoined(plan, p, i, byHand) || !isJoined(old, p, i, byHand));
      if (some.length) p[key] = new ItemMap(some);
      else delete p[key];
    }
  }
}
/** What waits at the input of an outpost goes to what takes the item from that input. */
export function joinWaiting(plan: Plan, sources: Sources) {
  for (const p of plan.places)
    for (const [item, ids] of p.brings ?? [])
      for (const q of plan.places)
        if (q !== p && intoOf(plan, q, item).some((o) => ids.includes(o.id)) && !plan.links.some((l) => l.from === p.id && l.to === q.id && l.item === item))
          connect(plan, sources, p, q, item);
}
/** Each blueprint that feeds nothing has work of its own: as much as the limits permit, until the person says how much it should make. */
export function giveWork(real: Plan, sources: Sources) {
  mendMixes(real, sources);
  const stopped = stoppedIn(real),
    plan = withoutStopped(real, stopped);
  const old = new Map(plan.places.map((p) => [p.id, p.output])),
    /** The page keeps the item, if the blueprint still makes it. A number in a plan from before stays only where the factory would change without it. */
    workOf = (p: Place, s: Source, item: Item): Place["output"] => {
      const was = old.get(p.id);
      if (was?.auto && rateOf(s, was.item) > 0) item = was.item;
      const rate = rateOf(s, item),
        held = p.clock !== undefined || plan.places.some((q) => q.limit !== undefined && comesAfter(plan, q.id, p.id));
      if (was?.auto && !was.most && rateOf(s, was.item) > 0 && (held || Math.abs(was.rate - rate) > 1e-3)) return was;
      return { item, rate, auto: true, most: true };
    };
  for (const p of plan.places) {
    const s = sources.get(p.source),
      item = s && mainItem(s),
      feeds = feedsOthers(plan, sources, p.id);
    // Without its file, nobody knows what it makes. The output waits for that.
    if (s?.missing || (p.output && !p.output.auto)) continue;
    delete p.output;
    if (item && !feeds) p.output = workOf(p, s, item);
  }
  // In a loop, each blueprint feeds another one. If there is no output behind it, and no sink or storage that asks for a rate, one in the loop is the
  // end, and not one that only brings something to it. The first that also fills a container or goes to a sink, such as Plastic, or else just the first.
  const makes = plan.places.filter((p) => sources.get(p.source) && mainItem(sources.get(p.source)!)),
    isInLoop = (p: Place) => makes.every((q) => !comesAfter(plan, p.id, q.id) || comesAfter(plan, q.id, p.id)),
    goesOut = (p: Place) => plan.links.some((l) => l.from === p.id && l.item === mainItem(sources.get(p.source)!) && toSink(plan, sources, l)),
    isOpenLoop = (p: Place) => !plan.places.some((q) => (q.output || asksForSome(plan, q) || fillsOf(q)) && comesAfter(plan, p.id, q.id));
  for (const isEnd of [goesOut, () => true])
    for (const p of makes) if (isOpenLoop(p) && isInLoop(p) && isEnd(p)) p.output = workOf(p, sources.get(p.source)!, mainItem(sources.get(p.source)!)!);
}
/** The places that only feed this one, directly or through others. One that also sends something out of its outpost is not one of them. */
export function onlyFor(plan: Plan, sources: Sources, id: string): Place[] {
  const gone = new Set([id]);
  for (let more = true; more;) {
    more = false;
    for (const p of plan.places) {
      const to = plan.links.filter((l) => l.from === p.id && !comesBack(plan, sources, l) && !toSink(plan, sources, l));
      if (gone.has(p.id) || p.sends || p.brings || !to.length || !to.every((l) => gone.has(l.to))) continue;
      gone.add(p.id);
      more = true;
    }
  }
  return plan.places.filter((p) => p.id !== id && gone.has(p.id));
}
export function remove(plan: Plan, ids: string[]) {
  plan.places = plan.places.filter((p) => !ids.includes(p.id));
  plan.links = plan.links.filter((l) => !ids.includes(l.from) && !ids.includes(l.to));
  if (plan.belts) plan.belts = plan.belts.filter((l) => !ids.includes(l.from) && !ids.includes(l.to));
}

/** Put a new place beside another one, where nothing else is. side is -1 for before it, and 1 for after it. A new mine is in front of the factory. */
export function beside(plan: Plan, sources: Sources, copies: Result["copies"], p: Place, near: Place, side: -1 | 1) {
  const s = sources.get(p.source)!,
    n = (q: Place) => copies[q.id]?.copies ?? 1,
    b = space(near, sources.get(near.source)!, n(near)),
    { w, l } = sizeOf(s),
    left = mineOf(p.source)
      ? Math.min(b.min[0], ...plan.places.filter((q) => q.in === p.in && !mineOf(q.source)).map((q) => space(q, sources.get(q.source)!, n(q)).min[0])) - AWAY
      : b.min[0] - AISLE;
  Object.assign(p, { turns: 0, at: [side < 0 ? left - w * Math.max(1, n(p)) + w / 2 : b.max[0] + AISLE + w / 2, near.at[1], b.min[2] + l / 2] });
  snap(p, s);
  toFree(plan, sources, copies, p);
}
/** Move new places to the front, all by the same, until they stand in nothing else. */
export function toFree(plan: Plan, sources: Sources, copies: Result["copies"], ...some: Place[]) {
  const boxOf = (q: Place) => space(q, sources.get(q.source)!, copies[q.id]?.copies ?? 1),
    others = plan.places.filter((q) => !some.includes(q)).map(boxOf);
  for (let i = 0; i < 500; i++) {
    const boxes = some.map(boxOf);
    if (!boxes.some((a) => others.some((o) => [0, 1, 2].every((k) => a.min[k] < o.max[k] - 0.1 && o.min[k] < a.max[k] - 0.1)))) return;
    for (const p of some) p.at = [p.at[0], p.at[1], p.at[2] + GRID];
  }
}

interface Box extends Space {
  /** The space of the buildings alone. */
  full: Space;
  p: Place;
}
function boxesOf(real: Plan, known: Sources, copies: Result["copies"]): Box[] {
  const { plan, sources } = asOne(real, known);
  return plan.places.flatMap((p) => {
    const s = sources.get(p.source);
    return s ? [{ p: real.places.find((q) => q.id === p.id)!, ...space(p, s, copies[p.id].copies), full: filled(p, s, copies[p.id].copies) }] : [];
  });
}
/** The blueprints that stand in each other, each pair as a problem. */
const inSameSpace = (plan: Plan, sources: Sources, copies: Result["copies"]): Result["problems"] =>
  overlaps(boxesOf(plan, sources, copies)).flatMap(([a, b]) => {
    const [s, t] = [a, b].map(({ p }) => sources.get(p.source)!);
    // The size of one without its file is only a guess.
    return s.missing || t.missing ? [] : [{ place: a.p.id, text: `${s.name} and ${t.name} stand in the same space. One of them must move.`, tight: true }];
  });
/** A plan as text, without what says only where things stand. No rate follows from that. */
export const withoutSpots = ({ manual, drawn, reflow, spread, fixed, ...plan }: Plan) =>
  JSON.stringify({
    ...plan,
    places: plan.places.map(({ at, turns, stack, back, front, turned, node, ...p }) => p),
    outposts: plan.outposts?.map(({ node, reflow, ...o }) => o),
  });
/** The same result after the blueprints moved, without working out the rates again. */
export const inSpots = (plan: Plan, sources: Sources, result: Result): Result => ({
  ...result,
  problems: [...result.problems.filter((q) => !q.tight), ...inSameSpace(plan, sources, result.copies)],
});
/** The pairs whose buildings stand in each other. Two blueprints can share a foundation. */
const overlaps = (boxes: Box[]) =>
  boxes.flatMap((a, i) =>
    boxes.slice(i + 1).flatMap((b) => ([0, 1, 2].every((k) => a.full.min[k] < b.full.max[k] - 0.1 && b.full.min[k] < a.full.max[k] - 0.1) ? [[a, b] as const] : [])),
  );

/**
 * Move blueprints away from the ones that they stand in. All that is behind a blueprint moves with it, so that the person's order stays, and
 * nothing comes into the space of another one. An outpost moves as one piece, unless both blueprints are in it. If before has the old spaces, only
 * those that grew since then make room.
 */
export function makeRoom(plan: Plan, sources: Sources, copies: Result["copies"], before?: Spaces) {
  const boxes = boxesOf(plan, sources, copies),
    grown = new Set(
      boxes.filter((b) => {
        const old = before?.get(b.p.id);
        // A turn makes nothing larger. The person chose it, and can turn it back.
        return old && old.turns === b.p.turns && [0, 1, 2].some((k) => sizeIn(b, k) > sizeIn(old, k) + 0.1);
      }),
    ),
    name = ([a, b]: readonly [Box, Box]) => a.p.id + " " + b.p.id,
    // What the person put in the same space stays there.
    meant = new Set(before && overlaps(boxes).filter((q) => !q.some((b) => grown.has(b))).map(name)), // prettier-ignore
    paths = new Map(boxes.map((b) => [b, pathTo(plan, b.p.in).map((o) => o.id)]));
  for (;;) {
    const pair = overlaps(boxes).find((q) => !meant.has(name(q)));
    if (!pair) return putOnTop(plan);
    // The outposts that have both stay open. Each other one is a piece, and so is a blueprint that is in none of the others.
    const [p, q] = pair.map((b) => paths.get(b)!),
      pieces = new Map<string, Box[]>();
    for (const b of boxes) {
      const id = paths.get(b)!.find((o) => !(p.includes(o) && q.includes(o))) ?? " " + b.p.id;
      pieces.set(id, [...(pieces.get(id) ?? []), b]);
    }
    const all = [...pieces.values()].map((own) => ({ own, min: [0, 1, 2].map((k) => Math.min(...own.map((b) => b.min[k]))) })),
      two = pair.map((b) => ({ b, piece: all.find((c) => c.own.includes(b))! })),
      // To the right, or to the front: the one that needs fewer metres.
      [move] = [0, 2]
        .map((k) => {
          const [a, b] = [...two].sort((c, d) => c.piece.min[k] - d.piece.min[k]);
          return { k, stays: a.piece, from: b.piece.min[k], by: Math.ceil((a.b.max[k] + (k ? GAP : AISLE) - b.b.min[k]) / GRID) * GRID };
        })
        .sort((c, d) => c.by - d.by);
    for (const piece of all) {
      if (piece === move.stays || piece.min[move.k] < move.from) continue;
      for (const b of piece.own) {
        b.p.at = b.p.at.with(move.k, b.p.at[move.k] + move.by) as Vec3;
        for (const v of [b.min, b.max, b.full.min, b.full.max]) v[move.k] += move.by;
      }
    }
  }
}
interface Space {
  min: Vec3;
  max: Vec3;
}
type Spaces = Map<string, Space & { turns: number }>;
const sizeIn = ({ min, max }: Space, k: number) => max[k] - min[k];
/** The space of each place, for makeRoom. */
export const spacesOf = (plan: Plan, sources: Sources, copies: Result["copies"]): Spaces =>
  new Map(boxesOf(plan, sources, copies).map(({ p, min, max }) => [p.id, { min, max, turns: p.turns }]));

/** The blueprints that make an item, with the best one first: it makes that item and little else, and it is the largest. */
export function makersOf(item: Item, sources: Iterable<Source>): Source[] {
  return [...sources].filter((s) => s.piece.net.get(item)! > 0).sort((a, b) => compare(makerOrder(a, item), makerOrder(b, item)));
}
/** What makes the fewest other items comes first, and then what makes the most of this one. */
export const makerOrder = ({ piece: { net } }: Source, item: Item): Order => [[...net.values()].filter((v) => v > 0).length, -net.get(item)!];

/** Add blueprints for all that a place needs, and for what those need, if there is one. A blueprint that is in the plan already is used again. */
export function fill(plan: Plan, sources: Sources, start: Place, choose: (item: Item) => Source | undefined) {
  const todo = [start],
    done = new Set<string>();
  while (todo.length) {
    const p = todo.shift()!;
    if (done.has(p.id)) continue;
    done.add(p.id);
    const { net } = sources.get(p.source)!.piece;
    for (const item of isElevator(p.source) ? itemsOf(p.source) : [...net.keys()].filter((i) => net.get(i)! < 0)) {
      if (plan.links.some((l) => l.to === p.id && l.item === item)) continue;
      // One that comes after this place gives something back, such as water. That is less than what goes in, thus another source comes first, and the
      // connection for what comes back follows below. Without another source, the page says how much is missing.
      const makers = plan.places.filter((q) => q.id !== p.id && !isOnStandby(plan, q) && (sources.get(q.source)?.piece.net.get(item) ?? 0) > 0),
        gives = makers[0] && mainItem(sources.get(makers[0].source)!) !== item;
      // One that is for the item comes before one that has it beside its product, because that can be too little.
      const before = makers.filter((q) => !comesAfter(plan, p.id, q.id));
      let from = before.find((q) => mainItem(sources.get(q.source)!) === item) ?? before[0];
      if (!from) {
        const s = choose(item);
        // A loop that makes the item only from itself, such as a Packager and one that unpacks that, can't begin. So it gets a source from outside.
        if (s && (gives ? mainItem(s) === item : !makers.some((q) => q.source === s.key))) {
          from = { id: newId(plan.places), source: s.key, at: p.at, turns: p.turns, ...(p.in && { in: p.in }) };
          plan.places.push(from);
        } else from = makers[0];
        if (!from) continue;
      }
      if (!connect(plan, sources, from, p, item)) todo.push(from);
    }
  }
  // What a machine makes beside its product stops it when nothing takes it. Thus it goes to a place that needs it, and there it goes in first.
  for (const p of plan.places) {
    if (!done.has(p.id)) continue;
    const s = sources.get(p.source)!;
    for (const [item, v] of s.piece.net) {
      if (v <= 0 || item === mainItem(s) || plan.links.some((l) => l.from === p.id && l.item === item && !toSink(plan, sources, l))) continue;
      const to = plan.places.find((q) => q !== p && done.has(q.id) && (sources.get(q.source)!.piece.net.get(item) ?? 0) < 0);
      if (to) connect(plan, sources, p, to, item);
    }
  }
}
/** Leave out what fill brought and nothing needs, because another place has enough left over. old has the places from before, which all stay. */
export function leaveIdle(plan: Plan, sources: Sources, old: Set<string>) {
  const none = idle(plan, sources, work(plan, sources, { stops: false })),
    gone = new Set<string>();
  for (let more = true; more;) {
    const next = plan.places.filter((p) => {
      const out = plan.links.filter((l) => l.from === p.id);
      return !gone.has(p.id) && !old.has(p.id) && out.length > 0 && out.every((l) => none.has(l.id) || gone.has(l.to));
    });
    for (const p of next) gone.add(p.id);
    more = next.length > 0;
  }
  remove(plan, [...gone]);
  plan.links = plan.links.filter((l) => !none.has(l.id) || (old.has(l.from) && old.has(l.to)));
}
/** The machines that a person builds in the factory. The ones at the nodes and the sinks do not count. */
const built = (plan: Plan, sources: Sources, { load }: Pick<Result, "load">) =>
  plan.places.reduce((sum, p) => sum + (mineOf(p.source) || isSink(sources.get(p.source)) ? 0 : (load[p.id]?.machines ?? 0)), 0);
/** Send what is left over of an item to a sink: one that has room, or a new one. */
function sinkFrom(plan: Plan, sources: Sources, flows: Record<string, number>, from: Place, item: Item, rate: number, sink: () => Source) {
  let to = sinkWithRoom(plan, sources, flows, from.in, rate);
  if (!to) {
    to = { id: newId(plan.places), source: sink().key, at: [from.at[0], 0, from.at[2]], turns: 0, ...(from.in && { in: from.in }) };
    plan.places.push(to);
  }
  sendOverflow(plan, sources, from, to, [item]);
}
/** A plan that can change without the one that it comes from. */
const copyOf = (plan: Plan): Plan => ({ ...plan, places: plan.places.map((q) => ({ ...q })), links: plan.links.map((l) => ({ ...l })) });
/** Take over the places and the connections of a copy. The page still has the old places in its hands, thus they stay the same objects. */
function takeOver(plan: Plan, next: Plan) {
  plan.places = next.places.map((q) => {
    const was = plan.places.find((o) => o.id === q.id);
    if (!was) return q;
    for (const key of Object.keys(was) as (keyof Place)[]) if (!(key in q)) delete was[key];
    return Object.assign(was, q);
  });
  plan.links = next.links;
}
/**
 * Give what fill brought a place for all that it makes, because a machine stops when something that it makes has nowhere to go. There are three ways:
 * what is left over goes to other machines that need it, or the other product of that machine gets a source of its own, so that it makes less, or a sink
 * takes the rest. The one with the fewest machines counts. If that is equal, it is the first of these. old has the places from before: what those have
 * left over already stays.
 */
export function useUp(plan: Plan, sources: Sources, old: Set<string>, choose: (item: Item) => Source | undefined, sink: () => Source) {
  const solved = (q: Plan) => {
      giveWork(q, sources);
      const r = work(q, sources, { stops: false });
      return { r, left: r.problems.filter((o) => o.stays), bad: r.problems.filter((o) => !o.tight).length, machines: built(q, sources, r) };
    },
    before = copyOf(plan);
  remove(before, before.places.filter((p) => !old.has(p.id)).map((p) => p.id)); // prettier-ignore
  const known = new Set(solved(before).left.map((o) => `${o.place} ${o.stays!.item}`)),
    /** The plans that can have a place for what is left over of an item at a place, in the order from above. */
    waysFor = (at: string, item: Item, flows: Record<string, number>): Plan[] => {
      const ways: Plan[] = [],
        add = (f: (next: Plan, place: (id: string) => Place) => void) => {
          const next = copyOf(plan);
          f(next, (id) => next.places.find((p) => p.id === id)!);
          ways.push(next);
        },
        // What is left over can come from a machine further up, which makes something else too.
        from = plan.places
          .filter((p) => !isSink(sources.get(p.source)) && (p.id === at || comesAfter(plan, p.id, at)))
          .map((p) => ({ p, made: itemsMade(sources.get(p.source)!) })),
        several = from.filter(({ made }) => made.length > 1);
      for (const { p, made } of several)
        for (const i of made) {
          const now = plan.links.filter((l) => l.from === p.id && l.item === i && !toSink(plan, sources, l)),
            free = now.filter((l) => !old.has(l.from) || !old.has(l.to)),
            users = plan.places.filter((q) => q !== p && (sources.get(q.source)!.piece.net.get(i) ?? 0) < 0 && !isOnStandby(plan, q));
          if (!now.length || i === mainItem(sources.get(p.source)!)) continue;
          // One connection is enough if one of them needs all of it.
          for (const q of users)
            if (free.length && !now.some((l) => l.to === q.id))
              add((next, place) => {
                disconnect(next, next.links.filter((l) => free.some((o) => o.id === l.id))); // prettier-ignore
                connect(next, sources, place(p.id), place(q.id), i);
              });
          const others = users.filter((q) => !now.some((l) => l.to === q.id));
          if (others.length)
            add((next, place) => {
              for (const q of others) connect(next, sources, place(p.id), place(q.id), i);
            });
        }
      for (const { p, made } of several)
        for (const i of made) {
          const users = plan.links.filter((l) => l.from === p.id && l.item === i && !toSink(plan, sources, l)).map((l) => l.to),
            s = users.length ? choose(i) : undefined;
          if (!s || mainItem(s) !== i || s.key === p.source) continue;
          add((next, place) => {
            const { at: spot, turns, in: level } = place(users[0]);
            let q = next.places.find((o) => o.source === s.key && !isOnStandby(next, o) && users.every((id) => o.id !== id && !comesAfter(next, id, o.id)));
            if (!q) next.places.push((q = { id: newId(next.places), source: s.key, at: spot, turns, ...(level && { in: level }) }));
            for (const id of users) connect(next, sources, q, place(id), i);
            fill(next, sources, q, choose);
          });
        }
      if (item.sinkPoints) add((next, place) => sinkFrom(next, sources, flows, place(at), item, 0, sink));
      return ways;
    };
  for (let now = solved(plan); ;) {
    const todo = now.left.filter((o) => !known.has(`${o.place} ${o.stays!.item}`));
    if (!todo.length) return;
    const better = waysFor(todo[0].place!, todo[0].stays!.item, now.r.flows)
      .map((next) => ({ next, then: solved(next) }))
      .filter(({ then }) => then.left.length < now.left.length && then.bad < now.bad && plan.places.every((q) => !q.output || then.r.runs[q.id] > now.r.runs[q.id] - 1e-6))
      .sort((a, b) => a.then.left.length - b.then.left.length || Math.round((a.then.machines - b.then.machines) * 1e6))[0];
    if (!better) return;
    takeOver(plan, better.next);
    now = solved(plan);
  }
}
/**
 * Leave out blueprints that fill brought, if what another one makes beside its product can replace them, and the factory then has fewer machines.
 * That one then makes too much of its product, which goes to a sink. old has the places from before, which all stay.
 */
export function useBeside(plan: Plan, sources: Sources, old: Set<string>, sink: () => Source) {
  const solved = (q: Plan) => {
      giveWork(q, sources);
      const r = work(q, sources, { stops: false });
      return { r, bad: r.problems.filter((o) => !o.tight).length, machines: built(q, sources, r) };
    },
    /** The plan without a place and all that only feeds it, with sinks for what is then left over. */
    without = (p: Place): Plan | undefined => {
      const item = mainItem(sources.get(p.source)!),
        users = plan.links.filter((l) => l.from === p.id);
      if (!users.length || !users.every((l) => l.item === item && plan.links.some((o) => o.to === l.to && o.item === item && o.from !== p.id))) return;
      const gone = [p, ...onlyFor(plan, sources, p.id)].map((q) => q.id);
      if (gone.some((id) => old.has(id))) return;
      const next = copyOf(plan);
      remove(next, gone);
      const { spare, flows } = solved(next).r;
      for (const q of [...next.places])
        for (const [i, rate] of spare[q.id]) {
          const at = next.links.filter((l) => l.from === q.id && l.item === i);
          if (rate < 0.01 || !at.length) continue;
          // A sink takes no fluids, but it can take what is made from one.
          const from = i.sinkPoints ? q : next.places.find((o) => at.some((l) => l.to === o.id) && mainItem(sources.get(o.source)!)?.sinkPoints);
          if (!from) return;
          const what = from === q ? i : mainItem(sources.get(from.source)!)!;
          sinkFrom(next, sources, flows, from, what, from === q ? rate : 0, sink);
        }
      return next;
    };
  for (let now = solved(plan); ;) {
    const better = plan.places
      .filter((p) => !old.has(p.id) && !mineOf(p.source) && !isSink(sources.get(p.source)))
      .flatMap((p) => {
        const next = without(p);
        if (!next) return [];
        const then = solved(next);
        return then.machines < now.machines && then.bad <= now.bad && plan.places.every((q) => !q.output || then.r.runs[q.id] > now.r.runs[q.id] - 1e-6) ? [{ next, then }] : [];
      })
      .sort((a, b) => a.then.machines - b.then.machines)[0];
    if (!better) return;
    // The page still has the old places in its hands, thus they stay the same objects.
    plan.places = better.next.places.map((q) => plan.places.find((o) => o.id === q.id) ?? q);
    plan.links = better.next.links;
    now = solved(plan);
  }
}
/** A connection that takes what is left over. One to a container does not, if something after the container needs the item. */
export const toSink = (plan: Plan, sources: Sources, l: Pick<Joint, "to" | "item">, seen: string[] = []): boolean => {
  const to = plan.places.find((p) => p.id === l.to);
  if (!to || !isSink(sources.get(to.source)) || isOnStandby(plan, to) || asksOf(plan, to)?.get(l.item) || fillsOf(to)?.get(l.item)) return false;
  return !takesParts(to.source) || !plan.links.some((q) => q.from === to.id && q.item === l.item && !seen.includes(q.to) && !toSink(plan, sources, q, [...seen, to.id]));
};
/** A connection that takes what is left over, also if it asks for a rate first. */
export const takesRest = (plan: Plan, sources: Sources, l: Pick<Joint, "to" | "item">): boolean => {
  const to = plan.places.find((p) => p.id === l.to);
  return toSink(plan, sources, l) || (!!to && isSink(sources.get(to.source)) && takesMore(plan, to, l.item));
};
/** What a number without a sign means: an output that goes to a sink or to nothing, and a rate of an outpost that only sinks take, is made in full. */
export function usualSign(plan: Plan, sources: Sources, q: Place | Outpost, key: Key): Sign {
  const on = (links: Joint[]): Sign => (!links.length || links.some((l) => toSink(plan, sources, l)) ? "=" : "<");
  if ("source" in q) return key === "output" ? on(plan.links.filter((l) => l.from === q.id && l.item === q.output?.item)) : signOf(q, key as "limit");
  const [way, of] = key.split(/ (.*)/),
    item = Item.of(of),
    own = plan.links.filter((l) => timesThrough(plan, { outpost: q.id, item, out: way === "out" }, l));
  if (way === "out") return own.every((l) => toSink(plan, sources, l)) ? "=" : "<";
  // Without a rate, it is what one would mean.
  const at = q.rates?.in?.get(item)
    ? plan
    : { ...plan, outposts: plan.outposts!.map((o) => (o.id === q.id ? { ...o, rates: { ...o.rates, in: new ItemMap([...(o.rates?.in ?? []), [item, Infinity]]) } } : o)) };
  return plan.places.some((p) => p.in && broughtIn(at, p, q.id).get(item)) ? "=" : "<";
}
/** If a connection goes to a storage, also past mergers and splitters. One of these that leads nowhere keeps the item back, as a storage does. */
const toStorage = (plan: Plan, l: Pick<Joint, "to" | "item">, seen: string[] = []): boolean => {
  const source = plan.places.find((p) => p.id === l.to)?.source;
  if (!isJunction(source) || seen.includes(l.to)) return isStorage(source);
  const on = plan.links.filter((q) => q.from === l.to && q.item === l.item);
  return !on.length || on.some((q) => toStorage(plan, q, [...seen, l.to]));
};
/** Where a connection ends, past mergers and splitters. */
const placesPast = (plan: Plan, l: Joint, seen: string[] = []): string[] =>
  !isJunction(plan.places.find((p) => p.id === l.to)?.source)
    ? [l.to]
    : seen.includes(l.to)
      ? []
      : plan.links.filter((q) => q.from === l.to && q.item === l.item).flatMap((q) => placesPast(plan, q, [...seen, l.to]));
const listed = (names: string[]) => [names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" and ");
/**
 * Where an item of a container ends in storage that takes no more of it when it is full. Nothing if none of it does, or if the rest then has another way:
 * to a sink, or out of an outpost.
 */
function endsIn(plan: Plan, sources: Sources, id: string, item: Item, carries: (l: Joint) => boolean): Set<string> | undefined {
  if (hasWayOut(plan, sources, id, item)) return;
  const all = new Set([id]);
  for (const at of all) for (const l of plan.links) if (l.from === at && l.item === item && toStorage(plan, l) && carries(l)) all.add(l.to);
  // If all of them bring on the item, it never stays. But one with a rate to fill it gets more than it brings on.
  const stays = [...all].some((q) => fillsOf(plan.places.find((p) => p.id === q)!)?.get(item) || (q !== id && !plan.links.some((l) => l.from === q && l.item === item)));
  all.delete(id);
  return stays ? all : undefined;
}
/** If an item can leave a container for a sink or out of an outpost, also through more containers. */
const hasWayOut = (plan: Plan, sources: Sources, id: string, item: Item, seen: string[] = []): boolean =>
  !seen.includes(id) &&
  (isOpen(
    plan,
    plan.places.find((q) => q.id === id)!,
    item,
  ) ||
    plan.links.some((l) => {
      const to = plan.places.find((q) => q.id === l.to)!;
      return (
        l.from === id &&
        l.item === item &&
        (takesParts(to.source) ? passesOn(to.source) && hasWayOut(plan, sources, to.id, item, [...seen, id]) : isSink(sources.get(to.source)) && !isOnStandby(plan, to))
      );
    }));
/** All connections that take what is left over of the same item at the same place, with this one. */
const restsBeside = (plan: Plan, sources: Sources, l: Joint) => plan.links.filter((q) => q.from === l.from && q.item === l.item && toSink(plan, sources, q));
/** A connection to a sink that has a storage beside it, thus it gets all when that is full. */
export const isBesideStorage = (plan: Plan, sources: Sources, l: Joint) =>
  toSink(plan, sources, l) && !toStorage(plan, l) && plan.links.some((q) => q.from === l.from && q.item === l.item && toStorage(plan, q));
/** What the connections carry when the storage is full. */
function whenFull(plan: Plan, sources: Sources, flows: Record<string, number>): Record<string, number> {
  const full = { ...flows };
  for (const l of plan.links) {
    if (!isBesideStorage(plan, sources, l)) continue;
    const beside = plan.links.filter((q) => q.from === l.from && q.item === l.item),
      sinks = beside.filter((q) => isBesideStorage(plan, sources, q)).length;
    for (const q of beside) {
      // What goes on from a container still goes on when that is full.
      if (!toStorage(plan, q) || plan.links.some((o) => o.from === q.to && o.item === q.item)) continue;
      full[l.id] = (full[l.id] ?? 0) + (flows[q.id] ?? 0) / sinks;
      full[q.id] = 0;
    }
  }
  return full;
}
/** A connection that brings back what a machine only has left, such as the water of aluminum scrap. */
function comesBack(plan: Plan, sources: Sources, l: Joint) {
  const { machines } = sources.get(plan.places.find((p) => p.id === l.from)!.source)!.piece,
    // The first product of a recipe is what it is for.
    main = machines.some((g) => purposeOf(g.machine) === l.item);
  return !main && comesAfter(plan, l.to, l.from);
}
/** The connections that go in before others with the same item: what comes back, and what a machine only has left beside its product. */
export function goesFirst(plan: Plan, sources: Sources): Set<string> {
  const back = goesAround(plan, sources),
    main = (l: Joint, seen: string[] = []): boolean => {
      const { source } = plan.places.find((p) => p.id === l.from)!;
      // What comes out of a container or a merger is what goes in.
      if (takesParts(source)) return seen.includes(l.from) || plan.links.filter((q) => q.to === l.from && q.item === l.item).every((q) => main(q, [...seen, l.from]));
      return mainItem(sources.get(source)!) === l.item;
    };
  return new Set([
    ...back,
    ...plan.links.filter((l) => !main(l) && !toSink(plan, sources, l) && plan.links.some((q) => q.to === l.to && q.item === l.item && !back.has(q.id) && main(q))).map((l) => l.id),
  ]);
}
/** The connections that close a loop, where another one brings the same item from outside the loop, or where they bring back what is left. */
export function goesAround(plan: Plan, sources: Sources): Set<string> {
  const loop = plan.links.filter((l) => comesAfter(plan, l.to, l.from));
  return new Set(loop.filter((l) => comesBack(plan, sources, l) || plan.links.some((q) => q.to === l.to && q.item === l.item && !loop.includes(q))).map((l) => l.id));
}
/**
 * The connections that carry nothing, because others bring all that is needed. One into a loop is not in the list if all the others come around
 * that loop: what comes back is there only after something else started it. One to a sink is not in it either, because it takes what is left over.
 */
export function idle(plan: Plan, sources: Sources, { flows }: Pick<Result, "flows">): Set<string> {
  const back = goesAround(plan, sources),
    runs = (l: Joint) => (flows[l.id] ?? 0) > LEAST;
  return new Set(
    plan.links.filter((l) => !runs(l) && !toSink(plan, sources, l) && plan.links.some((q) => q.to === l.to && q.item === l.item && runs(q) && !back.has(q.id))).map((l) => l.id),
  );
}
export function comesAfter(plan: Plan, from: string, id: string, seen = new Set<string>()): boolean {
  if (from === id) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return plan.links.some((l) => l.from === from && comesAfter(plan, l.to, id, seen));
}

/** What shows at a level, in columns: from the last part to the ore. */
function columnsOf(ids: string[], links: { from: string; to: string }[], last: (id: string) => boolean = () => false): string[][] {
  const column = new Map<string, number>(),
    to = new Map(ids.map((id) => [id, [...new Set(links.filter((l) => l.from === id && l.to !== id && ids.includes(l.to)).map((l) => l.to))]])),
    // The way that goes to where it came from is the one that closes a loop. It does not count for the columns.
    way = new Set<string>(),
    done = new Set<string>(),
    open = (id: string) => {
      if (done.has(id)) return;
      way.add(id);
      to.set(
        id,
        to.get(id)!.filter((q) => {
          if (!way.has(q)) open(q);
          return !way.has(q);
        }),
      );
      way.delete(id);
      done.add(id);
    },
    steps = (id: string): number => {
      if (!column.has(id)) column.set(id, Math.max(0, ...to.get(id)!.map((q) => 1 + steps(q))));
      return column.get(id)!;
    };
  // From the start of the factory, so that the loop breaks where it comes back.
  for (const id of ids) if (!links.some((l) => l.to === id && ids.includes(l.from))) open(id);
  ids.forEach(open);
  ids.forEach(steps);
  const end = Math.max(0, ...ids.filter((id) => !last(id)).map((id) => column.get(id)! + 1));
  for (const id of ids) if (last(id)) column.set(id, end);
  return Array.from({ length: Math.max(0, ...column.values()) + 1 }, (_, c) => ids.filter((id) => column.get(id) === c));
}
/** Things in their columns, each one near those that it joins, in the order in which the connections cross least. */
export function inOrder(
  ids: string[],
  links: { from: string; to: string }[],
  size: (id: string) => number,
  gap: number,
  put: (id: string, column: number, start: number) => void,
  last?: (id: string) => boolean,
  /** The space for a connection that goes past a column. Without it, there is none. */
  pass?: number,
) {
  const columns = columnsOf(ids, links, last),
    at = new Map(columns.flatMap((l, c) => l.map((id): [string, number] => [id, c]))),
    // Each connection between two columns that are side by side.
    steps: [left: string, right: string][] = [];
  for (const { from, to } of links) {
    const [a, b] = [at.get(from), at.get(to)];
    if (a === undefined || b === undefined || a <= b) continue;
    let left = from;
    for (let c = a - 1; c > b && pass !== undefined; c--) {
      const id = ["past", from, to, c].join(" ");
      if (!at.has(id)) (at.set(id, c), columns[c].push(id));
      steps.push([left, id]);
      left = id;
    }
    steps.push([left, to]);
  }
  const place = () => new Map(columns.flatMap((l) => l.map((id, i): [string, number] => [id, (i + 0.5) / l.length]))),
    beside = (id: string, k: 0 | 1) => steps.filter((s) => s[1 - k] === id).map((s) => s[k]),
    crossings = () => {
      const p = place();
      let n = 0;
      steps.forEach(([a, b], i) => {
        for (const [c, d] of steps.slice(i + 1)) if (at.get(a) === at.get(c) && at.get(b) === at.get(d) && (p.get(a)! - p.get(c)!) * (p.get(b)! - p.get(d)!) < 0) n++;
      });
      return n;
    },
    /** Put each column in the order of what it joins at one side. */
    sweep = (k: 0 | 1) => {
      for (const list of k ? columns : [...columns].reverse()) {
        const p = place(),
          wish = new Map(
            list.map((id) => {
              const l = beside(id, k);
              return [id, l.length ? l.reduce((sum, q) => sum + p.get(q)!, 0) / l.length : p.get(id)!];
            }),
          );
        list.sort((a, b) => wish.get(a)! - wish.get(b)!);
      }
    };
  let best = { n: Infinity, columns: [] as string[][] };
  for (let i = 0; i < 8 && best.n; i++) {
    sweep(i % 2 ? 0 : 1);
    const n = crossings();
    if (n < best.n) best = { n, columns: columns.map((l) => [...l]) };
  }
  const middle = new Map<string, number>();
  best.columns.forEach((list, c) => {
    const parts = list.map((id) => {
      const to = beside(id, 1).filter((q) => middle.has(q));
      return { id, h: at.has(id) && ids.includes(id) ? size(id) : pass!, wish: to.length ? to.reduce((sum, q) => sum + middle.get(q)!, 0) / to.length : undefined };
    });
    // Each one as near as possible to where its connection is straight, and then the column as a whole.
    let y = -Infinity;
    const starts = parts.map(({ h, wish }) => {
        const s = Math.max(y, wish === undefined ? (y > -Infinity ? y : 0) : wish - h / 2);
        y = s + h + gap;
        return s;
      }),
      off = parts.flatMap(({ h, wish }, i) => (wish === undefined ? [] : [wish - h / 2 - starts[i]])),
      by = off.length ? off.reduce((a, b) => a + b) / off.length : -(y - gap) / 2;
    parts.forEach(({ id, h }, i) => {
      const s = starts[i] + by;
      middle.set(id, s + h / 2);
      if (ids.includes(id)) put(id, c, s);
    });
  });
}

/** The connections at a level without those that only bring something back. */
export function forward(plan: Plan, sources: Sources) {
  const back = goesAround(plan, sources);
  return (level: Level) => bundlesAt(plan, level).filter((b) => b.sends.length || b.gets.length || b.brings.length || !b.links.every((l) => back.has(l.id)));
}
/** The size of a card in the graph. */
export const CARD = { w: 280, head: 40, row: 42, foot: 48, gap: 110, above: 24, loop: 16 };
export const rowsHeight = (ins: number, outs: number) => CARD.head + CARD.row * Math.max(1, ins, outs) + CARD.foot;
/** The items of the openings that the connections of a blueprint without its file tell about. */
export const knownItems = ({ ports }: Piece, out: boolean) => [...new Set(ports.filter((q) => q.out === out).flatMap((q) => q.items))];
/** The height of the card of a place or an outpost. */
export function cardHeight(plan: Plan, sources: Sources, result: Result, id: string) {
  const p = plan.places.find((q) => q.id === id);
  if (!p) {
    const t = tradeOf(plan, sources, result, id);
    return rowsHeight(t.in.size + anyInputs(plan, id).size, t.out.size);
  }
  // The last row is for any other item.
  if (isSink(sources.get(p.source))) {
    const waiting = waitingAt(plan, p).length,
      has = storedAt(plan, p).length + waiting;
    if (isElevator(p.source)) return rowsHeight(itemsOf(p.source).length, 0);
    if (p.source === SMART) return rowsHeight(has + 1, 3);
    if (p.source === PRIORITY) return rowsHeight(3, Math.max(1, has));
    return passesOn(p.source) ? rowsHeight(has + 1, Math.max(1, has)) : rowsHeight(comesTo(plan, p).length + waiting + 1, 0);
  }
  const { piece, missing } = sources.get(p.source)!;
  if (missing) return rowsHeight(knownItems(piece, false).length, knownItems(piece, true).length);
  const v = [...tradeIn(piece).values()],
    out = v.filter((n) => n > 0).length;
  return rowsHeight(v.length - out, out);
}
export const cardsAt = (plan: Plan, level: Level) => [...plan.places, ...(plan.outposts ?? [])].filter((q) => q.in === level);
/** The cards that bring each other what they make, and need the same from another one. They are side by side in one column, thus their loop is easy to see. */
function pairsOf(links: { from: string; to: string }[]): Map<string, string> {
  const has = (from: string, to: string) => links.some((l) => l.from === from && l.to === to),
    other = new Map<string, string>();
  for (const { from, to } of links)
    if (from !== to && !other.has(from) && !other.has(to) && has(to, from) && links.some((l) => l.to === from && l.from !== to && has(l.from, to)))
      other.set(from, to).set(to, from);
  return other;
}
/**
 * The cards of a level by name, thus the same factory looks the same, whatever the person added first. What the cards are connected to decides between
 * those with the same name.
 */
function byName(plan: Plan, sources: Sources, level: Level): (Place | Outpost)[] {
  const cards = cardsAt(plan, level),
    links = bundlesAt(plan, level),
    rankIn = (keys: Map<string, string>, compare?: (a: string, b: string) => number) => {
      const all = [...new Set(keys.values())].sort(compare);
      return new Map([...keys].map(([id, key]) => [id, all.indexOf(key)]));
    },
    text = (n = -1) => String(n + 1).padStart(6, "0");
  let rank = rankIn(new Map(cards.map((c) => [c.id, "source" in c ? sources.get(c.source)!.name : c.name])), (a, b) => a.localeCompare(b, "en", { numeric: true }));
  // Each time, it looks one connection further, until that tells no more cards apart.
  for (let known = 0, now = new Set(rank.values()).size; now > known && now < cards.length;) {
    const ends = (id: string, at: "from" | "to", other: "from" | "to") => links.filter((l) => l[at] === id).map((l) => text(rank.get(l[other])) + l.item).sort(); // prettier-ignore
    rank = rankIn(new Map(cards.map(({ id }) => [id, [text(rank.get(id)), ...ends(id, "from", "to"), "", ...ends(id, "to", "from")].join(" ")])));
    known = now;
    now = new Set(rank.values()).size;
  }
  return cards.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
}
/** The cards of a level that a belt joins which can carry nothing yet. */
export const bareAt = (plan: Plan, level: Level): { from: string; to: string }[] =>
  (plan.belts ?? []).flatMap((l) => {
    const [from, to] = [shownAs(plan, l.from, level), shownAs(plan, l.to, level)];
    return from && to && from !== to ? [{ from, to }] : [];
  });
/** Put all cards of a level in columns, all that needs nothing in the first one on the left. */
export function layout(plan: Plan, sources: Sources, result: Result, level: Level) {
  const back = goesAround(plan, sources),
    // What comes back goes over the top, thus the card that it leaves and the one that brings the rest of it are above the others.
    beside = (id: string) =>
      plan.links.some((l) => back.has(l.id) && shownAs(plan, l.from, level) === id && shownAs(plan, l.to, level) !== id) ||
      plan.links.some((l) => !back.has(l.id) && shownAs(plan, l.from, level) === id && plan.links.some((q) => back.has(q.id) && q.to === l.to && q.item === l.item)),
    cards = byName(plan, sources, level).sort((a, b) => +beside(b.id) - +beside(a.id));
  // What the outputs of a Smart Splitter go to is in the order of these, thus the connections do not cross. The same for the inputs of a Priority Merger.
  for (const p of plan.places.filter((p) => p.source === SMART || p.source === PRIORITY)) {
    const rank = (id: string) =>
        p.source === SMART
          ? OUTPUTS.findIndex(({ side }) => plan.links.some((l) => l.from === p.id && l.fromPort === portOf(side) && shownAs(plan, l.to, level) === id))
          : INPUTS.findIndex(({ side }) => plan.links.some((l) => l.to === p.id && l.toPort === portOfInput(side) && shownAs(plan, l.from, level) === id)),
      at = cards.flatMap((c, i) => (rank(c.id) < 0 ? [] : [i])),
      some = at.map((i) => cards[i]).sort((a, b) => rank(a.id) - rank(b.id));
    at.forEach((i, k) => (cards[i] = some[k]));
  }
  const turn = new Map(cards.map((c, i) => [c.id, i])),
    // The Input and the Output of an open outpost are no cards.
    at = (id: string) => turn.get(id) ?? -1,
    ahead = [...forward(plan, sources)(level), ...bareAt(plan, level)].sort((a, b) => at(a.from) - at(b.from) || at(a.to) - at(b.to)),
    pairs = pairsOf(bundlesAt(plan, level)),
    goesOn = (id: string) => ahead.some((l) => l.from === id && l.to !== pairs.get(id)),
    // The one that brings something to the rest of the factory is above, and stands for both.
    first = (id: string) => {
      const other = pairs.get(id);
      return other === undefined || goesOn(id) > goesOn(other) || (goesOn(id) === goesOn(other) && turn.get(id)! < turn.get(other)!) ? id : other;
    },
    height = (id: string) => cardHeight(plan, sources, result, id),
    /** A mine, or another card that needs nothing. */
    isSource = (id: string) => {
      const p = plan.places.find((q) => q.id === id),
        rates = p && [...sources.get(p.source)!.piece.net.values()];
      return rates ? rates.length > 0 && rates.every((v) => v >= 0) : !tradeOf(plan, sources, result, id).in.size && !anyInputs(plan, id).size;
    },
    put = (id: string, x: number, y: number) => (cards.find((q) => q.id === id)!.node = [x, Math.round(y)]);
  inOrder(
    cards.map((q) => q.id).filter((id) => first(id) === id),
    ahead.map((l) => ({ from: first(l.from), to: first(l.to) })).filter((l) => l.from !== l.to),
    (id) => height(id) + (pairs.has(id) ? CARD.loop + height(pairs.get(id)!) : 0),
    CARD.above,
    (id, c, y) => {
      const x = -c * (CARD.w + CARD.gap);
      put(id, x, y);
      if (pairs.has(id)) put(pairs.get(id)!, x, y + height(id) + CARD.loop);
    },
    isSource,
    CARD.above,
  );
}
/** Put the cards of a level in order around some of them: the middle of those stays where it is. */
export function layoutAround(plan: Plan, sources: Sources, result: Result, level: Level, kept: string[]) {
  const cards = cardsAt(plan, level),
    middle = () =>
      [0, 1].map((i) => {
        const at = cards.filter((c) => kept.includes(c.id)).map((c) => c.node![i]);
        return at.length ? (Math.min(...at) + Math.max(...at)) / 2 : 0;
      }),
    old = middle();
  layout(plan, sources, result, level);
  const [x, y] = middle().map((v, i) => Math.round(old[i] - v));
  for (const c of cards) c.node = [c.node![0] + x, c.node![1] + y];
}
/** Put a card at a point, or below it if another card is there. */
export function putCard(plan: Plan, sources: Sources, result: Result, card: Place | Outpost, x: number, y: number) {
  card.node = [x, y];
  putCards(plan, sources, result, [card]);
}
/** Move cards of one level down, all by the same, until they cover no other card. */
export function putCards(plan: Plan, sources: Sources, result: Result, some: (Place | Outpost)[]) {
  const boxOf = (q: Place | Outpost) => ({ x: q.node![0], y: q.node![1], h: cardHeight(plan, sources, result, q.id) }),
    others = cardsAt(plan, some[0].in)
      .filter((q) => !some.includes(q) && q.node)
      .map(boxOf),
    boxes = some.map(boxOf);
  let down = 0;
  const hit = () => {
    for (const b of boxes) for (const o of others) if (Math.abs(o.x - b.x) < CARD.w + 10 && b.y + down < o.y + o.h + 10 && o.y < b.y + down + b.h + 10) return o.y + o.h + 16 - b.y;
  };
  for (let d; (d = hit()) !== undefined;) down = d;
  for (const q of some) q.node = [Math.round(q.node![0]), Math.round(q.node![1] + down)];
}
/** Put the new card of a merger or a splitter between those that it joins. If there is no room, what comes after it moves on by one column. */
export function putBetween(plan: Plan, sources: Sources, result: Result, card: Place): boolean {
  const all = cardsAt(plan, card.in),
    column = CARD.w + CARD.gap,
    joined = (out: boolean) => {
      const ids = new Set(bundlesAt(plan, card.in).flatMap((b) => (out ? (b.from === card.id ? [b.to] : []) : b.to === card.id ? [b.from] : [])));
      return all.flatMap((c) => (ids.has(c.id) && c.node ? [c.node] : []));
    },
    [into, out] = [joined(false), joined(true)];
  if (!into.length || !out.length) return false;
  const before = Math.max(...into.map(([x]) => x)),
    after = Math.min(...out.map(([x]) => x));
  if (after <= before) return false;
  const missing = Math.max(0, before + 2 * column - after);
  for (const c of missing ? all : []) if (c.node && c.node[0] >= after) c.node = [c.node[0] + missing, c.node[1]];
  putCard(plan, sources, result, card, before + column, into[0][1]);
  return true;
}
/** How high the cards are, for makeRoomForCards. */
export const heightsOf = (plan: Plan, sources: Sources, result: Result) =>
  new Map([...plan.places, ...(plan.outposts ?? [])].map((c) => [c.id, cardHeight(plan, sources, result, c.id)]));
/** A card with more inputs or outputs than before is higher. What is below it makes room. before has the old heights. */
export function makeRoomForCards(plan: Plan, sources: Sources, result: Result, level: Level, before: Map<string, number>) {
  const high = heightsOf(plan, sources, result),
    cards = cardsAt(plan, level).filter((c) => c.node);
  for (const c of cards) {
    const old = before.get(c.id),
      [x, y] = c.node!;
    if (old === undefined || high.get(c.id)! <= old) continue;
    for (const q of cards.filter((q) => q !== c && Math.abs(q.node![0] - x) < CARD.w && q.node![1] >= y + old && q.node![1] < y + high.get(c.id)!)) {
      putCard(plan, sources, result, q, q.node![0], q.node![1]);
    }
  }
}
