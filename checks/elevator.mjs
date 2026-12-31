// The Space Elevator: what it takes in each phase, how long that takes, and the belts to its inputs.
import { PHASES } from "satisfactory-engine/plan";
import { elevatorKey, elevatorSource, itemsFor, phaseFor, phaseText, timeText } from "../src/elevator.ts";
import { junctionSource } from "../src/junctions.ts";
import { machineKey, machineSource, usualRecipe } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { connect, giveWork, isOverflow, work } from "../src/plan.ts";
import { MERGER, SINK, STORAGE, sinkSource, sinksIt, storageSource } from "../src/sinks.ts";
import { check, finish, looks, tidy } from "./looks.mjs";

const PLATING = "Desc_SpaceElevatorPart_1",
  FRAMEWORK = "Desc_SpaceElevatorPart_2",
  sources = new Map([[SINK, sinkSource()], [STORAGE, storageSource()], [MERGER, junctionSource(MERGER)], ...PHASES.map((_, i) => [elevatorKey(i + 1), elevatorSource(elevatorKey(i + 1))])]), // prettier-ignore
  place = (id, source, more) => ({ id, source, x: 0, y: 0, z: 0, turn: 0, ...more }),
  /** A machine for an item, with an output of its own if there is a rate. */
  maker = (item, rate) => {
    const s = machineSource(machineKey(usualRecipe(item)));
    sources.set(s.key, s);
    return place(item, s.key, rate && { goal: { item, rate } });
  },
  join = (plan, from, to, item) => connect(plan, sources, ...[from, to].map((id) => plan.places.find((p) => p.id === id)), item),
  same = (have, want, what) => check(JSON.stringify(have) === JSON.stringify(want), `${what}: ${JSON.stringify(have)} and not ${JSON.stringify(want)}`),
  rates = (plan, r) => Object.fromEntries(plan.links.filter((l) => l.to === "e").map((l) => [l.item, r.flows[l.id]]));

same([0.2, 25, 60, 999.5, 1000, 6000].map(timeText), ["1 min", "25 min", "1 h", "16 h 40 min", "16 h 40 min", "100 h"], "the text of a time");
same([PLATING, FRAMEWORK, "Desc_SpaceElevatorPart_9", "Desc_IronPlate"].map(phaseFor), [1, 2, 4, undefined], "the first phase of an item");

// Each part of a phase has an input of its own, and the belts to all of them have room.
for (const [i, { needs }] of PHASES.entries()) {
  const key = elevatorKey(i + 1),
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
  const plan = { places: [maker(PLATING, 10), maker(FRAMEWORK, 5), maker("Desc_IronPlate", 5), place("e", elevatorKey(2)), place("s", SINK)], links: [] },
    now = () => (giveWork(plan, sources), work(plan, sources));
  check(/Phase 2 .* doesn't need Iron Plate/.test(join(plan, "Desc_IronPlate", "e", "Desc_IronPlate")), "it refuses what is not in its phase");
  check(!sinksIt(sources.get(elevatorKey(1)), FRAMEWORK) && sinksIt(sources.get(elevatorKey(2)), FRAMEWORK), "each phase takes its own parts");
  join(plan, PLATING, "e", PLATING);
  join(plan, FRAMEWORK, "e", FRAMEWORK);
  same(phaseText(elevatorKey(2), rates(plan, now())), "2 of 3 parts come in", "one part is missing");
  same(phaseText(elevatorKey(2), {}), "Nothing comes in", "all parts are missing");
  // A sink beside it gets only what the elevator does not take.
  join(plan, PLATING, "s", PLATING);
  let r = now();
  same([rates(plan, r)[PLATING], r.flows[plan.links.at(-1).id], isOverflow(plan, sources, plan.links.at(-1))], [10, 0, true], "a sink beside it");
  plan.links.pop();
  // In another phase, the connections stay, but nothing goes there. The machines stay as they are.
  const links = structuredClone(plan.links),
    runs = r.runs[FRAMEWORK],
    e = plan.places.find((p) => p.id === "e");
  e.source = elevatorKey(1);
  r = now();
  same([rates(plan, r)[PLATING], rates(plan, r)[FRAMEWORK], r.runs[FRAMEWORK]], [10, 0, runs], "a part that Phase 1 does not need");
  check(
    r.problems.some((q) => q.place === "e" && q.text === "Phase 1 of the Space Elevator doesn't need Versatile Framework. The belt stops."),
    `the problem of that: ${r.problems.map((q) => q.text)}`,
  );
  same(itemsFor(plan, e), [PLATING, FRAMEWORK], "its items");
  e.source = elevatorKey(2);
  r = now();
  same([plan.links, rates(plan, r)[FRAMEWORK]], [links, 5], "back in the first phase");
  // A rate of the person makes the machine larger, as at a container.
  delete plan.places[0].goal;
  e.asks = { [PLATING]: 20 };
  r = now();
  same(Math.round(rates(plan, r)[PLATING] * 1e6) / 1e6, 20, "a rate that it asks for");
  same(readPlan(JSON.stringify({ composer: 1, ...plan })).places.find((p) => p.id === "e").source, elevatorKey(2), "a saved plan keeps the phase");
}
// Several parts on one belt go into one input, and the page says that one of them can stop the others.
{
  const plan = { places: [maker(PLATING, 10), maker(FRAMEWORK, 5), place("m", MERGER), place("e", elevatorKey(2))], links: [] };
  for (const item of [PLATING, FRAMEWORK]) join(plan, item, "m", item);
  for (const item of [PLATING, FRAMEWORK]) join(plan, "m", "e", item);
  giveWork(plan, sources);
  const r = work(plan, sources);
  same(new Set(plan.links.filter((l) => l.to === "e").map((l) => l.toPort)).size, 1, "one belt has one input");
  same(rates(plan, r), { [PLATING]: 10, [FRAMEWORK]: 5 }, "what comes on one belt");
  check(r.problems.some((q) => q.place === "e" && /Give each item a belt of its own/.test(q.text)), "one belt with two parts has a warning"); // prettier-ignore
}
finish("The Space Elevator takes the parts of its phase, each at an input of its own");
