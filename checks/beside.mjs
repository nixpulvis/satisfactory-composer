// A set output of one mine is used in full: what brings the other items to the same machines gets a higher clock speed for it, as it does for a set
// output of the machines.
import { Item } from "satisfactory-engine/factory";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { STORAGE, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const COAL = Item.of("Desc_Coal"),
  WATER = Item.of("Desc_Water"),
  ORE = Item.of("Desc_OreIron"),
  MINE = mineKey(COAL, "normal", "MinerMk2"),
  PUMP = mineKey(WATER),
  IRON = mineKey(ORE, "normal", "MinerMk2"),
  GENERATOR = "machine:Burn GeneratorCoal Desc_Coal",
  STEEL = "machine:Recipe_IngotSteel",
  sources = new Map([...[MINE, PUMP, IRON].map((k) => [k, mineSource(k)]), ...[GENERATOR, STEEL].map((k) => [k, machineSource(k)]), [STORAGE, storageSource(STORAGE)]]);
/** places: by their ids, the source and the numbers. links: "from to item". wanted: the rates of some links, and the clock speeds of some places in %. */
function gives(name, places, links, wanted) {
  const plan = { places: Object.entries(places).map(([id, [source, q]], i) => ({ id, source, at: [i * 100, 0, 0], turns: 0, ...q })), links: [] },
    at = (id) => plan.places.find((p) => p.id === id);
  for (const l of links) {
    const [a, b, item] = l.split(" "),
      wrong = connect(plan, sources, at(a), at(b), Item.of(item));
    if (wrong) throw new Error(`${l}: ${wrong}`);
  }
  giveWork(plan, sources);
  const r = work(plan, sources);
  for (const [key, v] of Object.entries(wanted)) {
    const [a, b] = key.split(" "),
      now = b ? r.flows[plan.links.find((l) => l.from === a && l.to === b).id] : r.copies[a].speed * 100;
    check(Math.abs(now - v) < 0.06, `${name}: ${key} is ${now}, not ${v}`);
  }
  return r;
}
const output = (item, rate, sign) => ({ output: { item, rate }, ...(sign && { signs: { output: sign } }) }),
  plant = (mine, pump, generator) => [
    { mine: [MINE, { limit: 2, ...mine }], pump: [PUMP, { limit: 9, ...pump }], plant: [GENERATOR, { limit: 11, clock: 2.5, ...generator }] },
    [`mine plant ${COAL}`, `pump plant ${WATER}`],
  ],
  all = { "mine plant": 400, "pump plant": 1200, mine: 166.7, pump: 111.1, plant: 242.4 };

// The same power plant, whichever of its rates the person sets.
for (const [name, ...numbers] of [
  ["coal exactly", output(COAL, 400, "=")],
  ["coal without a sign", output(COAL, 400)],
  ["water", {}, output(WATER, 1200, "=")],
  ["power", {}, {}, { ...output(Item.power, 2000), limit: undefined }],
]) {
  const r = gives(name, ...plant(...numbers), all);
  check(!r.unmet.length && !r.problems.length, `${name}: nothing is wrong, but the page says ${JSON.stringify([r.unmet, r.problems])}`);
}
gives("a clock speed of the person stays", ...plant(output(COAL, 400, "="), { clock: 1 }), { "mine plant": 360, pump: 100 });
gives("at most is no reason to go faster", ...plant(output(COAL, 400, "<")), { "mine plant": 240, mine: 100, pump: 66.7 });
gives("too few pumps do all that they can", ...plant(output(COAL, 400, "="), { limit: 3 }), { "mine plant": 300, pump: 250 });

const steel = (rate) => ({ coal: [MINE, { limit: 2, ...output(COAL, rate, "=") }], iron: [IRON, { limit: 2 }], box: [STORAGE, {}] }),
  INTO = [`coal steel ${COAL}`, `iron steel ${ORE}`];
gives("a container between them", { ...steel(300), steel: [STEEL, {}] }, [`coal box ${COAL}`, `box steel ${COAL}`, INTO[1]], { "box steel": 300, iron: 125 });
gives("a container beside does not ask for more", { ...steel(100), steel: [STEEL, {}] }, [...INTO, `iron box ${ORE}`], { "iron steel": 100, iron: 100 });
gives("nor does one that both fill", steel(300), [`coal box ${COAL}`, `iron box ${ORE}`], { "coal box": 300, iron: 100 });
finish("A set output is used in full by what comes beside it");
