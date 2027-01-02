// What a plan costs: each building that Composer can place has a cost, and a line costs what its length needs.
import { Item, kindOf } from "satisfactory-engine/factory";
import { addCosts, costsOfFactory, costsOfLine, costsOfType, noCosts } from "../src/cost.ts";
import { elevatorKey, elevatorSource } from "../src/elevator.ts";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { junctionSource } from "../src/junctions.ts";
import { MACHINES, machineKey, machineSource } from "../src/machines.ts";
import { RAW, mineKey, mineSource, wellKey } from "../src/mines.ts";
import { DEPOT, INDUSTRIAL, MERGER, PRIORITY, SMART, SPLITTER, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const textOf = ({ items }) =>
    [...items]
      .map(([item, n]) => `${n} ${item.name}`)
      .sort()
      .join(", "),
  same = (name, costs, text) => check(textOf(costs) === text, `${name}: ${textOf(costs)}, not ${text}`);

const all = [
  ...EXAMPLES.map((e) => exampleFactory(e.id)),
  ...MACHINES.flatMap((m) => m.choices.map((c) => machineSource(machineKey(c)).factory)),
  ...RAW.flatMap((item) => mineSource(mineKey(item))?.factory ?? []),
  ...["MinerMk1", "MinerMk2", "MinerMk3"].map((m) => mineSource(mineKey(Item.of("Desc_OreIron"), "normal", m)).factory),
  mineSource(wellKey(Item.of("Desc_Water"), [1, 2, 0])).factory,
  ...[STORAGE, INDUSTRIAL, DEPOT].map((k) => storageSource(k).factory),
  ...[MERGER, SPLITTER, SMART, PRIORITY].map((k) => junctionSource(k).factory),
  sinkSource().factory,
  elevatorSource(elevatorKey(1)).factory,
];
for (const f of all) {
  const { items, unknown } = costsOfFactory(f);
  check(!unknown.size && items.size, `${f.name}: nobody knows the cost of ${[...unknown]}`);
  check(
    [...items].every(([item, n]) => n > 0 && !/^(Desc|BP)_/.test(item.name)),
    `${f.name}: ${textOf({ items })}`,
  );
}
// What the page adds by hand.
for (const type of ["Foundation_8x1_01", "FoundationPassthrough_Pipe", "PowerPoleMk1", "PipelineJunction_Cross", "ConveyorAttachmentSplitterProgrammable"])
  check(costsOfType(type).items.size > 0, `no cost for ${kindOf(type).name}`);

// The game counts a belt for each 2 m, and a lift costs two times as much as a belt of its length.
same("a belt", costsOfLine(false, 1, [[0, 1, 0], [0, 1, 20]]), "10 Iron Plate"); // prettier-ignore
same("a belt with a lift", costsOfLine(false, 1, [[0, 1, 0], [0, 1, 20], [0, 9, 20], [0, 9, 30]]), "23 Iron Plate"); // prettier-ignore
same("a pipe that goes up", costsOfLine(true, 1, [[0, 1, 0], [0, 1, 20], [0, 9, 20]]), "7 Copper Sheet"); // prettier-ignore
same("nothing", costsOfLine(false, 1, [[0, 1, 0]]), "");

const two = noCosts();
addCosts(two, costsOfType("Foundation_8x1_01"), 2);
same("two foundations", two, "10 Concrete");
// Power Shards are in a list of their own.
{
  const m = MACHINES[0].choices[0],
    { factory } = machineSource(machineKey(m)),
    fast = factory.withSettings(() => ({ clock: 2.5 }));
  same("a machine with Power Shards", costsOfFactory(fast), textOf(costsOfFactory(factory)));
}
finish(`${all.length} blueprints, machines and mines have a cost`);
