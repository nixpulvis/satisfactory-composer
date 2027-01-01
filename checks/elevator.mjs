// The Space Elevator: what it takes in each phase, how long that takes, and the belts to its inputs.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { itemsOf, needsOf, timeInput, elevatorKey, elevatorSource, minutesIn, phaseFor, phaseText, timeText } from "../src/elevator.ts";
import { junctionSource } from "../src/junctions.ts";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { readPlan } from "../src/mend.ts";
import { connect, giveWork, fill, giveTime, isOverflow, leaveIdle, setPhase, useBeside, work } from "../src/plan.ts";
import { MERGER, SINK, STORAGE, sinkSource, sinksIt, storageSource } from "../src/sinks.ts";
import { check, finish, looks, tidy } from "./looks.mjs";

const PHASES = [1, 2, 3, 4, 5].map(elevatorKey),
  PLATING = Item.of("Desc_SpaceElevatorPart_1"),
  FRAMEWORK = Item.of("Desc_SpaceElevatorPart_2"),
  sources = new Map([[SINK, sinkSource()], [STORAGE, storageSource()], [MERGER, junctionSource(MERGER)], ...PHASES.map((key) => [key, elevatorSource(key)])]), // prettier-ignore
  place = (id, source, more) => ({ id, source, x: 0, y: 0, z: 0, turn: 0, ...more }),
  /** A machine for an item, with an output of its own if there is a rate. */
  maker = (item, rate) => {
    const s = machineSource(machineKey(usualMachine(item)));
    sources.set(s.key, s);
    return place(item.key, s.key, rate && { output: { item, rate } });
  },
  join = (plan, from, to, item) => connect(plan, sources, ...[from, to].map((id) => plan.places.find((p) => p.id === String(id))), item),
  same = (have, want, what) => check(JSON.stringify(have) === JSON.stringify(want), `${what}: ${JSON.stringify(have)} and not ${JSON.stringify(want)}`),
  rates = (plan, r) => new ItemMap(plan.links.filter((l) => l.to === "e").map((l) => [l.item, r.flows[l.id]]));

same([0.2, 25, 60, 999.5, 1000, 6000].map(timeText), ["12 s", "25 min", "1 h", "16 h 39 min 30 s", "16 h 40 min", "100 h"], "the text of a time");
same([25, 485, 485.5, 6000].map(timeInput), ["0:25", "8:05", "8:05:30", "100:00"], "the time in its field");
same(["8:20:30", "0:00:30", "8:20:60", "8:20", "0:05", "8", "2.5", ".5", "0", "0:00", "8:60", "8:5", "8 h", "-1", ""].map((t) => minutesIn(t) ?? null), [500.5, 0.5, null, 500, 5, 480, 150, 30, 0, 0, null, null, null, null, null], "the times that a person writes"); // prettier-ignore
same([PLATING, FRAMEWORK, Item.of("Desc_SpaceElevatorPart_9"), Item.of("Desc_IronPlate")].map(phaseFor), [1, 2, 4, undefined], "the first phase of an item");

// Each part of a phase has an input of its own, and the belts to all of them have room.
for (const [i, key] of PHASES.entries()) {
  const needs = needsOf(key),
    name = `phase ${i + 1}`,
    plan = { places: [...needs.map(([item, count]) => maker(item, count / 100)), place("e", key)], links: [] };
  for (const [item] of needs) check(!join(plan, item, "e", item), `${name}: takes ${item}`);
  giveWork(plan, sources);
  const r = work(plan, sources);
  same(phaseText(key, rates(plan, r)), "1 h 40 min", `${name}: the time`);
  same(new Set(plan.links.map((l) => l.toPort)).size, needs.length, `${name}: the inputs`);
  same(r.problems.filter((q) => !q.tight).map((q) => q.text), [], `${name}: the problems`); // prettier-ignore
  same([r.load.e.power, r.copies.e.copies], [0, 1], `${name}: the power and the count`);
  tidy(plan, sources, r);
  looks(plan, sources, work(plan, sources), name);
}
{
  const plan = { places: [maker(PLATING, 10), maker(FRAMEWORK, 5), maker(Item.of("Desc_IronPlate"), 5), place("e", elevatorKey(2)), place("s", SINK)], links: [] },
    now = () => (giveWork(plan, sources), work(plan, sources));
  check(/Phase 2 .* doesn't need Iron Plate/.test(join(plan, Item.of("Desc_IronPlate"), "e", Item.of("Desc_IronPlate"))), "it refuses what is not in its phase");
  check(!sinksIt(sources.get(elevatorKey(1)), FRAMEWORK) && sinksIt(sources.get(elevatorKey(2)), FRAMEWORK), "each phase takes its own parts");
  join(plan, PLATING, "e", PLATING);
  join(plan, FRAMEWORK, "e", FRAMEWORK);
  same(phaseText(elevatorKey(2), rates(plan, now())), "2 of 3 parts come in", "one part is missing");
  same(phaseText(elevatorKey(2), new ItemMap()), "Nothing comes in", "all parts are missing");
  // A sink beside it gets only what the elevator does not take.
  join(plan, PLATING, "s", PLATING);
  let r = now();
  same([rates(plan, r).get(PLATING), r.flows[plan.links.at(-1).id], isOverflow(plan, sources, plan.links.at(-1))], [10, 0, true], "a sink beside it");
  plan.links.pop();
  // In another phase, the connections and the rates of parts that it does not need go away. The machines stay as they are.
  const runs = r.runs[FRAMEWORK],
    old = JSON.parse(JSON.stringify(plan)),
    e = plan.places.find((p) => p.id === "e");
  e.asks = new ItemMap([
    [PLATING, 5],
    [FRAMEWORK, 5],
  ]);
  setPhase(plan, e, 1);
  r = now();
  same([plan.links.map((l) => l.item), rates(plan, r), r.runs[FRAMEWORK]], [[PLATING], new ItemMap([[PLATING, 5]]), runs], "a part that Phase 1 does not need");
  same([e.source, e.asks], [elevatorKey(1), new ItemMap([[PLATING, 5]])], "its rates");
  setPhase(plan, e, 5);
  same([plan.links, e.asks], [[], undefined], "a phase that needs none of them");
  // A damaged file can still have them.
  old.places.find((p) => p.id === "e").source = elevatorKey(1);
  same(readPlan(JSON.stringify({ composer: 1, ...old })).links.map((l) => l.item), [PLATING], "a saved plan with a part that the phase does not need"); // prettier-ignore
  setPhase(plan, e, 2);
  join(plan, PLATING, "e", PLATING);
  // A rate of the person makes the machine larger, as at a container.
  delete plan.places[0].output;
  e.asks = new ItemMap([[PLATING, 20]]);
  r = now();
  same(Math.round(rates(plan, r).get(PLATING) * 1e6) / 1e6, 20, "a rate that it asks for");
  same(readPlan(JSON.stringify({ composer: 1, ...plan })).places.find((p) => p.id === "e").source, elevatorKey(2), "a saved plan keeps the phase");
}
// The person sets the time, and the machines get the size for it.
{
  const ITEMS = itemsOf(PHASES[1]),
    plan = { places: [...ITEMS.map((item) => maker(item)), place("e", elevatorKey(2), { minutes: 100 })], links: [] },
    e = plan.places.at(-1),
    now = () => (giveWork(plan, sources), work(plan, sources)),
    near = (o) => new ItemMap([...o].map(([k, v]) => [k, Math.round(v * 1e6) / 1e6])),
    [first, second, third] = ITEMS;
  now();
  same(e.minutes, 100, "the time stays while nothing is connected");
  for (const item of ITEMS) join(plan, item, "e", item);
  let r = now();
  same(
    near(rates(plan, r)),
    new ItemMap([
      [first, 10],
      [second, 10],
      [third, 1],
    ]),
    "each part comes just fast enough",
  );
  same(phaseText(e.source, rates(plan, r)), "1 h 40 min", "the time that it takes");
  tidy(plan, sources, r);
  looks(plan, sources, work(plan, sources), "a set time");
  // A rate of the person comes first, and the others keep the time.
  e.asks = new ItemMap([[first, 5]]);
  r = now();
  same(
    near(rates(plan, r)),
    new ItemMap([
      [first, 5],
      [second, 10],
      [third, 1],
    ]),
    "a rate beside the time",
  );
  delete e.asks;
  // A machine with a limit can be too slow.
  plan.places[0].limit = 1;
  r = now();
  check(rates(plan, r).get(first) < 10 && r.short.length > 0, `a limit is too low for the time: ${JSON.stringify(rates(plan, r))}`);
  same(readPlan(JSON.stringify({ composer: 1, ...plan })).places.find((p) => p.id === "e").minutes, 100, "a saved plan keeps the time");
}
// "Add automatically" brings the machines for all parts of each phase.
for (const [i, key] of PHASES.entries()) {
  const needs = needsOf(key),
    all = new Map(sources),
    choose = (item) => {
      const s = RAW.includes(item) ? mineSource(mineKey(item)) : usualMachine(item) && machineSource(machineKey(usualMachine(item)));
      if (s && !all.has(s.key)) all.set(s.key, s);
      return s && all.get(s.key);
    },
    e = place("e", elevatorKey(i + 1)),
    plan = { places: [e], links: [] };
  fill(plan, all, e, choose);
  useBeside(plan, all, new Set(["e"]), () => all.get(SINK));
  giveWork(plan, all);
  giveTime(plan, all, e);
  leaveIdle(plan, all, new Set(["e"]));
  giveWork(plan, all);
  const r = work(plan, all),
    come = rates(plan, r);
  check(needs.every(([item]) => come.get(item) > 0), `all for Phase ${i + 1}: ${JSON.stringify(come)}`); // prettier-ignore
  // Only in Phase 5 is a part in another one: Nuclear Pasta is in the Ballistic Warp Drive.
  check(!!e.minutes === (i === 4), `all for Phase ${i + 1} sets the time ${e.minutes}`);
  // The page never chooses how to make Ficsite Ingots.
  check(
    Object.values(r.needs).every((some) => [...some.keys()].every((item) => item === Item.of("Desc_FicsiteIngot") || some.get(item) < 1e-6)),
    `all for Phase ${i + 1} leaves out ${JSON.stringify(r.needs)}`,
  );
}
// Several parts on one belt go into one input, and the page says that one of them can stop the others.
{
  const plan = { places: [maker(PLATING, 10), maker(FRAMEWORK, 5), place("m", MERGER), place("e", elevatorKey(2))], links: [] };
  for (const item of [PLATING, FRAMEWORK]) join(plan, item, "m", item);
  for (const item of [PLATING, FRAMEWORK]) join(plan, "m", "e", item);
  giveWork(plan, sources);
  const r = work(plan, sources);
  same(new Set(plan.links.filter((l) => l.to === "e").map((l) => l.toPort)).size, 1, "one belt has one input");
  same(
    rates(plan, r),
    new ItemMap([
      [PLATING, 10],
      [FRAMEWORK, 5],
    ]),
    "what comes on one belt",
  );
  check(r.problems.some((q) => q.place === "e" && /Give each item a belt of its own/.test(q.text)), "one belt with two parts has a warning"); // prettier-ignore
  setPhase(plan, plan.places.at(-1), 3);
  same(plan.links.filter((l) => l.to === "e").map((l) => l.item), [FRAMEWORK], "what stays of that belt in Phase 3"); // prettier-ignore
}
finish("The Space Elevator takes the parts of its phase, each at an input of its own");
