// What the person has unlocked: nothing that is locked is added, what is there already stays and says what it needs, and the belts and pipes follow.
import fs from "node:fs";
import { GAME_DATA, Item, Machine, Recipe, Unlock, Unlocks } from "satisfactory-engine/factory";
import { fastest } from "../src/belts.ts";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { machineKey, machineSource, MACHINES, usualMachine } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { MINERS, mineKey, mineSource, wellKey } from "../src/mines.ts";
import { pieceOf } from "../src/piece.ts";
import { topSpeed, work } from "../src/plan.ts";
import { planIn } from "../src/saved.ts";
import { DEPOT, INDUSTRIAL, SINK, sinkSource, SMART, STORAGE, storageSource } from "../src/sinks.ts";
import { junctionSource } from "../src/junctions.ts";
import { allUnlocks, canUse, isAlways, lockedFor, readUnlocked, setUnlocked, toUnlock, unlockedIn, unlockText } from "../src/unlocks.ts";
import { check, finish } from "./looks.mjs";

const /** A plan with only some unlocked. */
  having = (test) => {
    const plan = {};
    setUnlocked(plan, allUnlocks(), false);
    return { unlocked: new Unlocks([...plan.unlocked, ...allUnlocks().filter(test)]) };
  },
  none = having(() => false),
  all = {},
  /** All milestones up to a tier. */
  tier = (n) => having((u) => u.tier <= n),
  sources = [
    ...MACHINES.flatMap(({ choices }) => choices.map((m) => machineSource(machineKey(m)))),
    ...MINERS.map((m) => mineSource(mineKey(Item.of("Desc_OreIron"), "normal", m))),
    mineSource(wellKey(Item.of("Desc_NitrogenGas"))),
    ...[STORAGE, INDUSTRIAL, DEPOT].map(storageSource),
    sinkSource(),
    junctionSource(SMART),
    ...EXAMPLES.map(({ id, name }) => {
      const factory = exampleFactory(id);
      return { key: "example:" + id, name, factory, piece: pieceOf(factory) };
    }),
  ],
  needs = (plan, s) => lockedFor(plan, toUnlock(s)).map(unlockText),
  of = (key) => sources.find((s) => s.key === key);

// All or none. With none, there is still Tier 0.
const first = new Set(["SmelterMk1", "ConstructorMk1", "GeneratorBiomass_Automated", "MinerMk1", "StorageContainerMk1", "SpaceElevator"]),
  atFirst = [];
for (const s of sources) {
  check(!needs(all, s).length, `unlocks: ${s.name} is locked at first`);
  const locked = lockedFor(none, toUnlock(s)),
    plan = { ...none };
  if (!locked.length) {
    atFirst.push(s.name);
    check(
      toUnlock(s).some((t) => first.has(t.type ?? t)),
      `unlocks: ${s.name} is there with none`,
    );
  }
  // What it says is enough.
  setUnlocked(plan, locked, true);
  check(canUse(plan, ...toUnlock(s)), `unlocks: ${s.name} needs more than ${locked.map(unlockText)}`);
}
for (const name of ["Smelter: Iron Ingot", "Constructor: Iron Plate", "Iron Ore Mine", "Storage Container"]) check(atFirst.includes(name), `unlocks: ${name} is locked with none`);
check(unlockedIn(all).size === allUnlocks().length && [...unlockedIn(none)].every(isAlways) && unlockedIn(none).size === 6, "unlocks: all, and none");

// Only what changes something here is in the list.
{
  const has = (key) => allUnlocks().includes(Unlock.of(key));
  for (const key of ["Tier 2 - Jump Pads", "Tier 4 - Hypertubes", "Tier 4 - FICSIT Blueprints", "Quartz Research - The Explorer"])
    check(Unlock.of(key) && !has(key), `unlocks: ${key} changes nothing here`);
  for (const key of [
    "Tier 0 - HUB Upgrade 4",
    "Tier 1 - Base Building",
    "Tier 1 - Field Research",
    "Tier 6 - Railway Signalling",
    "Caterium Research - Power Switch",
    "Tier 2 - Logistics Mk.2",
    "Tier 6 - Pipeline Engineering Mk.2",
    "Alien Technology Research - Dimensional Depot",
    "Quartz Research - Material Resonance Screening",
  ])
    check(has(key), `unlocks: ${key} is missing`);
  check(allUnlocks().filter((u) => u.kind === "alternate").length === Unlock.all.filter((u) => u.kind === "alternate").length, "unlocks: an alternate recipe is missing");
}

// A generator also needs a way to make its fuel, if nobody finds that in the world.
{
  const fuels = (type, plan) =>
      MACHINES.find((m) => m.type === type)
        .choices.filter((m) => canUse(plan, m))
        .map((m) => m.fuel.name)
        .join(),
    burner = "GeneratorBiomass_Automated";
  check(fuels(burner, none) === "Biomass,Leaves,Mycelia,Wood", `unlocks: fuel at first: ${fuels(burner, none)}`);
  check(fuels(burner, tier(2)) === "Biomass,Leaves,Mycelia,Solid Biofuel,Wood", `unlocks: fuel with Tier 2: ${fuels(burner, tier(2))}`);
  check(fuels("GeneratorCoal", tier(3)) === "Coal", `unlocks: fuel with Tier 3: ${fuels("GeneratorCoal", tier(3))}`);
  check(fuels(burner, all).includes("Packaged Liquid Biofuel"), "unlocks: all fuel");
}

// Each kind of source.
for (const [s, plan, text] of [
  [of(SINK), none, "Resource Sink Bonus Program (Tier 2)"],
  [of(DEPOT), tier(9), "Dimensional Depot (Alien Technology Research)"],
  [of(INDUSTRIAL), tier(3), "Logistics Mk.3 (Tier 4)"],
  [of(SMART), tier(9), "Smart Splitter (Caterium Research)"],
  [of(mineKey(Item.of("Desc_OreIron"), "normal", "MinerMk2")), tier(3), "Advanced Steel Production (Tier 4)"],
  [of(wellKey(Item.of("Desc_NitrogenGas"))), tier(7), "Advanced Aluminum Production (Tier 8)"],
  [of(machineKey(new Machine("ConstructorMk1", { recipe: Recipe.of("Recipe_Alternate_Screw") }))), tier(9), "Cast Screws (alternate recipe)"],
  [of(machineKey(usualMachine(Item.of("Desc_Plastic")))), tier(4), "Oil Processing (Tier 5)"],
])
  check(needs(plan, s).join() === text, `unlocks: ${s.name}: ${needs(plan, s)}`);

// A milestone brings all of the phases before it, but not the others of its own phase, and no research.
{
  const plan = { ...none },
    got = () =>
      [...plan.unlocked]
        .filter((u) => !isAlways(u))
        .map((u) => u.key)
        .join();
  setUnlocked(plan, [Unlock.of("Tier 1 - Logistics")], true);
  check(got() === "Tier 1 - Logistics", `unlocks: a milestone before Phase 1: ${got()}`);
  setUnlocked(plan, [Unlock.of("Quartz Research - Silica")], true);
  check(got() === "Tier 1 - Field Research,Tier 1 - Logistics,Quartz Research - Silica", `unlocks: research needs only the MAM: ${got()}`);
  const silica = Unlock.of("Quartz Research - Silica");
  setUnlocked(plan, [Unlock.of("Tier 1 - Field Research")], false);
  check(got() === "Tier 1 - Logistics" && !readUnlocked([silica.key]).has(silica), `unlocks: no research without the MAM: ${got()}`);
  setUnlocked(plan, [silica], true);
  setUnlocked(plan, [Unlock.of("Tier 5 - Logistics Mk.4")], true);
  check(
    got() === [...allUnlocks().filter((u) => u.tier <= 4 && !isAlways(u)), "Tier 5 - Logistics Mk.4", "Quartz Research - Silica"].join(),
    `unlocks: the phases before: ${got()}`,
  );
  setUnlocked(plan, [Unlock.of("Tier 3 - Coal Power")], false);
  check(!got().includes("Coal Power") && got().includes("Logistics Mk.4"), "unlocks: to lock one changes only that");
}

// The machine for an item is one that is unlocked.
{
  const usual = (item, plan) => usualMachine(Item.of(item), (m) => canUse(plan, m));
  check(usual("Desc_IronPlate", none) && !usual("Desc_IronPlateReinforced", none) && usual("Desc_IronPlateReinforced", tier(2)), "unlocks: the usual machine");
  check(!usual("Desc_Plastic", tier(4)) && usual("Desc_Plastic", tier(5)) === usualMachine(Item.of("Desc_Plastic")), "unlocks: the usual machine of Tier 5");
}

// Belts and pipes.
{
  const marks = (plan) => Object.values(fastest(plan)).join();
  check(marks(all) === "6,2" && marks(none) === "1,1" && marks(tier(4)) === "3,1" && marks(tier(6)) === "4,2", "unlocks: the fastest belt and pipe");
  check(marks({ ...tier(4), belt: 2 }) === "2,1" && marks({ ...tier(4), belt: 5 }) === "3,1", "unlocks: Max belt");
  const pump = mineSource(mineKey(Item.of("Desc_LiquidOil"), "pure")),
    p = { id: "a", source: pump.key, at: [0, 0, 0], turns: 0, limit: 1, clock: 2.5, output: { item: Item.of("Desc_LiquidOil"), rate: 600 } },
    texts = (plan) => work({ places: [{ ...p }], links: [], ...plan }, new Map([[pump.key, pump]])).problems.map((q) => q.text);
  check(topSpeed(pump) === 2.5 && topSpeed(pump, fastest(tier(5))) === 1.25, `unlocks: an oil pump on a slow pipe: ${topSpeed(pump, fastest(tier(5)))}`);
  check(!texts(all).length && /The max pipe is Mk\.1, which carries only 300 m³\/min\.$/.test(texts(tier(5))[0]), `unlocks: a slow pipe: ${texts(tier(5))}`);
}

// What is in the plan stays, and says what it needs.
{
  const s = of(machineKey(usualMachine(Item.of("Desc_Plastic")))),
    plan = { places: [{ id: "a", source: s.key, at: [0, 0, 0], turns: 0 }], links: [], ...tier(4) },
    locked = () => work(plan, new Map([[s.key, s]])).problems.filter((q) => q.locked),
    [problem] = locked();
  check(problem?.place === "a" && / is locked\. It needs Oil Processing \(Tier 5\)\.$/.test(problem.text), `unlocks: a locked machine: ${problem?.text}`);
  setUnlocked(plan, problem.locked, true);
  check(!locked().length, "unlocks: a press unlocks it");
  setUnlocked(plan, allUnlocks(), true);
  check(!("unlocked" in plan), "unlocks: a plan with all has no list");
  setUnlocked(plan, [Unlock.of("Tier 9 - Peak Efficiency")], false);
  check(unlockedIn(plan).size === allUnlocks().length - 1 && fastest(plan).belt === 5, "unlocks: lock one of all");
}

// A saved plan keeps it, and what nobody knows goes away.
{
  const read = (unlocked) => readPlan(JSON.stringify({ composer: 1, places: [], links: [], unlocked })).unlocked;
  check(read([]).size === none.unlocked.size && read(undefined) === undefined && read("x") === undefined, "unlocks: a saved plan");
  check([...read(["Tier 3 - Coal Power", "No such thing", 3])].filter((u) => !isAlways(u)).join() === "Tier 3 - Coal Power", "unlocks: a bad key in a saved plan");
  check(planIn(JSON.stringify({ places: [], links: [], ...tier(1) })).unlocked.size === tier(1).unlocked.size, "unlocks: undo keeps it");
}
// The README names the version of the game.
check(fs.readFileSync(new URL("../README.md", import.meta.url), "utf8").includes(`game version ${GAME_DATA.version}.`), "unlocks: the version in the README");
finish("Only what the person has unlocked is added.");
