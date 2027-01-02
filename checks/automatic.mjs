// "Add automatically" builds what runs as it is: nothing that a machine makes is left over at a connection, because that would stop the machine.
import { Item } from "satisfactory-engine/factory";
import { elevatorKey, elevatorSource } from "../src/elevator.ts";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { MACHINES, machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { pieceOf } from "../src/piece.ts";
import { connect, fill, giveWork, leaveIdle, makersOf, useBeside, useUp, work } from "../src/plan.ts";
import { SINK, sinkSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const WASTE = Item.of("Desc_NuclearWaste"),
  blueprints = new Map(
    EXAMPLES.filter((g) => g.full).map((g) => {
      const factory = exampleFactory(g.id);
      return ["example:" + g.id, { key: "example:" + g.id, name: g.id, alt: g.alt, factory, piece: pieceOf(factory) }];
    }),
  ),
  usual = [...blueprints.values()].filter((s) => !s.alt),
  /** What the button does, as on the page. start can have more places. */
  build = (key, start = { places: [], links: [] }) => {
    const all = new Map([[SINK, sinkSource()]]),
      get = (key) => {
        if (!key) return;
        if (!all.has(key)) all.set(key, blueprints.get(key) ?? (key.startsWith("machine:") ? machineSource(key) : (mineSource(key) ?? elevatorSource(key))));
        return all.get(key);
      },
      choose = (item) => {
        if (RAW.includes(item)) return get(mineKey(item));
        if (blueprints.has(key)) return get(makersOf(item, usual)[0]?.key);
        const machine = usualMachine(item);
        return machine && get(machineKey(machine));
      },
      end = { id: "end", source: key, at: [0, 0, 0], turns: 0 },
      plan = { places: [end, ...start.places], links: [] };
    for (const p of plan.places) get(p.source);
    for (const [from, to, item] of start.links) connect(plan, all, ...[from, to].map((id) => plan.places.find((p) => p.id === id)), item);
    const old = new Set(plan.places.map((p) => p.id)),
      sink = () => get(SINK);
    fill(plan, all, end, choose);
    useUp(plan, all, old, choose, sink);
    useBeside(plan, all, old, sink);
    giveWork(plan, all);
    leaveIdle(plan, all, old);
    giveWork(plan, all);
    return { plan, all, r: work(plan, all), made: (item) => plan.places.filter((p) => usualMachine(item) && p.source === machineKey(usualMachine(item))).length };
  };

const keys = new Set([...[1, 2, 3, 4, 5].map(elevatorKey), ...MACHINES.flatMap((m) => m.choices).map(machineKey), ...blueprints.keys()]);
let several = 0;
for (const key of keys) {
  const { plan, all, r } = build(key),
    // Nobody makes a power plant larger for its waste.
    isShort = plan.links.some((l) => l.item === WASTE);
  for (const q of r.problems) if (!q.tight && !(isShort && /Uranium Waste/.test(q.text)) && !/No belt is fast enough/.test(q.text)) check(false, `${key}: ${q.text}`);
  if (!isShort) check(key.startsWith("elevator") || r.runs.end > 1 - 1e-6, `${key} runs at ${r.runs.end}`);
  for (const p of plan.places) {
    const { efficiency = 1, fillsLoop, why } = r.copies[p.id];
    check(fillsLoop || efficiency > 1 - 1e-6 || isShort, `${key}: ${all.get(p.source).name} has an efficiency of ${efficiency}. ${why}`);
  }
  several += plan.places.length > 20;
}
check(several > 50, `only ${several} of them are large`);
// Silica from Alumina Solution is not enough for the batteries, and more of it would leave Alumina Solution over. So some comes from Raw Quartz.
check(build("machine:Recipe_Battery").made(Item.of("Desc_Silica")) === 1, "the batteries get Silica of their own");
// What was left over before stays as the person has it.
{
  const PLASTIC = Item.of("Desc_Plastic"),
    CANISTER = Item.of("Desc_FluidCanister"),
    place = (id, source) => ({ id, source, at: [0, 0, 0], turns: 0 }),
    own = {
      places: [place("plastic", machineKey(usualMachine(PLASTIC))), place("canisters", machineKey(usualMachine(CANISTER))), place("packager", "machine:Recipe_PackagedOilResidue")],
      links: [["plastic", "canisters", PLASTIC], ["plastic", "packager", Item.of("Desc_HeavyOilResidue")], ["canisters", "packager", CANISTER]], // prettier-ignore
    },
    { plan, all } = build("machine:Recipe_IronPlateReinforced", own),
    isOwn = (id) => own.places.some((p) => p.id === id);
  check(plan.links.filter((l) => isOwn(l.from) || isOwn(l.to)).length === 3, "the connections of the person stay");
  check(
    work(plan, all).problems.some((q) => q.place === "canisters" && q.stays),
    "and so does the warning about them",
  );
}
finish(`What "Add automatically" builds for ${keys.size} machines, blueprints and phases runs as it is`);
