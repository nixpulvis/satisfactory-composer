// What the person has unlocked in the game. The setting is for the whole plan, as Max belt is. What is locked is in no list, and what is in the plan already stays.
import { Belt, Extractor, Generator, Item, Machine, Pipe, Recipe, Unlock } from "satisfactory-engine/factory";
import { MACHINES, machineOf } from "./machines.ts";
import { MINERS, mineOf, RAW } from "./mines.ts";
import type { Plan, Source } from "./plan";

/** A recipe, the type of a building, or a fuel. */
export type Unlockable = Recipe | Item | string;
/** The marks of the fastest belt and the fastest pipe. */
export interface Fastest {
  belt: number;
  pipe: number;
}
type Setting = Pick<Plan, "unlocked">;

const PACKAGER = "Packager",
  PIPES = ["Pipeline", "PipelineMK2"],
  ALL: Fastest = { belt: Belt.speeds.length, pipe: Pipe.speeds.length },
  known = new WeakMap<string[], { set: ReadonlySet<Unlock>; fastest: Fastest }>();

const ways = new Map<Item, Unlockable[][]>();
/**
 * The ways to make an item, the usual recipes first. It has none if a player finds the item in the world, such as Wood or Coal. To unpackage something is no
 * way to make it, and who packages it must be able to make it.
 */
function waysToMake(item: Item): Unlockable[][] {
  let some = ways.get(item);
  if (!some) {
    const all = RAW.includes(item) ? [] : Recipe.all.filter((r) => r.out.some(([made]) => made === item) && !(r.machine === PACKAGER && r.out.length > 1));
    all.sort((a, b) => +a.isAlternate - +b.isAlternate);
    ways.set(item, (some = all.map((r) => [r, r.machine!, ...(r.machine === PACKAGER ? r.in.map(([i]) => i) : [])])));
  }
  return some;
}
/** If a part is unlocked. A player has a fuel as soon as they can make it. */
function has(set: ReadonlySet<Unlock>, p: Unlockable): boolean {
  if (!(p instanceof Item)) return Unlock.has(set, p);
  const all = waysToMake(p);
  return !all.length || all.some((way) => way.every((q) => has(set, q)));
}
/** What is still to unlock for a part. Of several ways, it is the one that needs the least. */
function missingFor(set: ReadonlySet<Unlock>, p: Unlockable): Unlock[] {
  if (has(set, p)) return [];
  const all = p instanceof Item ? waysToMake(p).map((way) => [...new Set(way.flatMap((q) => missingFor(set, q)))]) : Unlock.waysTo(p).map((way) => way.filter((u) => !set.has(u)));
  return all.sort((a, b) => a.length - b.length)[0] ?? [];
}

/** The belt of a mark, as a part to unlock. */
export const beltOf = (mark: number): Unlockable => `ConveyorBeltMk${mark}`;
/** What nobody can lock: Tier 0, so that a new plan has something to build and the first belt, and the foundations below the machines. */
const ALWAYS = [...[2, 3, 4, 5, 6].map((n) => `Tier 0 - HUB Upgrade ${n}`), "Tier 1 - Base Building"],
  /** It brings the MAM. Without it, no research counts. */
  MAM = "Tier 1 - Field Research",
  /** Composer does not use them yet. Each of them has an issue on GitHub. */
  LATER = [
    "Tier 3 - Vehicular Transport",
    "Tier 4 - Expanded Power Infrastructure",
    "Tier 6 - Monorail Train Technology",
    "Tier 6 - Railway Signalling",
    "Tier 8 - Aeronautical Engineering",
    "Alien Technology Research - Power Augmenter",
    "Caterium Research - Geothermal Generator",
    "Caterium Research - Power Poles Mk.2",
    "Caterium Research - Power Poles Mk.3",
    "Caterium Research - Power Switch",
    "Caterium Research - Priority Power Switch",
    "Caterium Research - Programmable Splitter",
    "Quartz Research - Radar Technology",
  ];
export const isAlways = ({ key }: Unlock) => ALWAYS.includes(key);
export const isLater = ({ key }: Unlock) => LATER.includes(key);
let shown: Unlock[] | undefined;
/**
 * The unlocks that the page shows: those that change something here, such as a machine, a recipe, a belt or a pipe, those that others need, and those that
 * Composer will use later. The others bring only things that it does not plan, such as Jump Pads.
 */
export const allUnlocks = (): Unlock[] => {
  if (!shown) {
    const parts: Unlockable[] = [
        ...usedTypes(),
        ...MACHINES.flatMap(({ choices }) => choices.flatMap(ofMachine)),
        ...Belt.speeds.slice(1).map((_, i) => beltOf(i + 2)),
        ...PIPES.slice(1),
      ],
      some = new Set(parts.flatMap((p) => (p instanceof Item ? [] : Unlock.waysTo(p).flat())));
    shown = Unlock.all.filter((u) => some.has(u) || isAlways(u) || isLater(u) || u.key === MAM);
  }
  return shown;
};
let used: Set<string> | undefined;
/** The types of the buildings that a person can add here. In a blueprint, only these count, and not its walls or its power poles. */
const usedTypes = () =>
  (used ??= new Set([
    ...MACHINES.map(({ type }) => type),
    ...MINERS,
    "OilPump",
    "WaterPump",
    "FrackingSmasher",
    "FrackingExtractor",
    "StorageContainerMk1",
    "StorageContainerMk2",
    "CentralStorage",
    "ResourceSink",
    "SpaceElevator",
    "ConveyorAttachmentMerger",
    "ConveyorAttachmentMergerPriority",
    "ConveyorAttachmentSplitter",
    "ConveyorAttachmentSplitterSmart",
  ]));
function read(keys: string[]) {
  let own = known.get(keys);
  if (!own) {
    const hasMam = keys.includes(MAM),
      set = new Set([...ALWAYS, ...keys].flatMap((key) => Unlock.of(key) ?? []).filter((u) => hasMam || u.kind !== "mam")),
      // Without a belt or a pipe, the page still needs one to draw: the first one.
      last = (types: Unlockable[]) => Math.max(1, types.findLastIndex((t) => has(set, t)) + 1);
    known.set(keys, (own = { set, fastest: { belt: last(Belt.speeds.map((_, i) => beltOf(i + 1))), pipe: last(PIPES) } }));
  }
  return own;
}
/** What is unlocked in a plan. Without a word of the person, it is all. */
export const unlockedIn = ({ unlocked }: Setting): ReadonlySet<Unlock> => (unlocked ? read(unlocked).set : new Set(allUnlocks()));
/** The fastest belt and the fastest pipe that are unlocked. */
export const fastestIn = ({ unlocked }: Setting): Fastest => (unlocked ? read(unlocked).fastest : ALL);
/** If all of some parts are unlocked. */
export const canUse = ({ unlocked }: Setting, ...parts: Unlockable[]) => !unlocked || parts.every((p) => has(read(unlocked).set, p));

const partsIn = new WeakMap<Source, Unlockable[]>();
/** What a machine needs: itself, and its recipe or its fuel. */
export const ofMachine = (m: Machine): Unlockable[] => [m.type, ...(m.recipe ? [m.recipe] : []), ...(m instanceof Generator && m.fuel ? [m.fuel] : [])];
/** What a person has to unlock for a source. Its belts and pipes do not count, because they get the marks that the plan permits. */
export function toUnlock(s: Source): Unlockable[] {
  let parts = partsIn.get(s);
  if (!parts) {
    const machine = machineOf(s.key),
      mine = mineOf(s.key);
    parts = machine
      ? ofMachine(machine)
      : mine
        ? [...new Set(s.factory.buildings.filter((b) => b instanceof Extractor).map((b) => b.type)), mine.machine]
        : [...new Set(s.factory.buildings.filter((b) => usedTypes().has(b.type)).flatMap((b): Unlockable[] => (b instanceof Machine ? ofMachine(b) : [b.type])))];
    partsIn.set(s, parts);
  }
  return parts;
}
/** What is still to unlock for some parts. Of several ways to unlock a part, it is the one that needs the least. */
export function lockedFor(plan: Setting, parts: Unlockable[]): Unlock[] {
  if (canUse(plan, ...parts)) return [];
  const { set } = read(plan.unlocked!);
  return [...new Set(parts.flatMap((p) => missingFor(set, p)))];
}
/** What an unlock is and where it comes from, such as "Oil Processing (Tier 5)". */
export const unlockText = ({ kind, name, group }: Unlock) => `${name} (${kind === "alternate" ? "alternate recipe" : group})`;
/** The phase in which a player can get a milestone: Tiers 0 to 2 in Phase 1, and the next two tiers after each phase that is complete. */
export const phaseOf = ({ phase }: Unlock) => (phase ?? 0) + 1;
/**
 * Unlock some more in a plan, or lock it. A milestone also unlocks all milestones of the phases before it, because a player can't get it without them: the
 * Space Elevator opens the tiers in order. Research unlocks the MAM too, and without the MAM, all research is locked. If all is unlocked, the plan needs no list.
 */
export function setUnlocked(plan: Setting, some: Unlock[], on: boolean) {
  const set = new Set(unlockedIn(plan));
  for (const u of some) set[on ? "add" : "delete"](u);
  const mam = Unlock.of(MAM)!;
  if (!on && some.includes(mam)) for (const u of allUnlocks()) if (u.kind === "mam") set.delete(u);
  if (on) {
    if (some.some((u) => u.kind === "mam")) set.add(mam);
    const last = Math.max(0, ...[...some].map(phaseOf));
    for (const u of allUnlocks()) if (u.kind === "milestone" && phaseOf(u) < last) set.add(u);
  }
  if (set.size === allUnlocks().length) delete plan.unlocked;
  // A new list each time: what the page knows about the old one stays right.
  else
    plan.unlocked = allUnlocks()
      .filter((u) => set.has(u) && !isAlways(u))
      .map((u) => u.key);
}
/** The list in a saved plan, if it is one. What this version does not know goes away. */
export const readUnlocked = (data: unknown): string[] | undefined =>
  Array.isArray(data)
    ? allUnlocks()
        .filter((u) => data.includes(u.key))
        .map((u) => u.key)
    : undefined;
