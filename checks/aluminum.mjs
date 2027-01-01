// Large aluminum lines: the water that the scrap gives back goes in before the water of the pumps, and both need more than one pipe.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { pieceOf } from "../src/piece.ts";
import { exampleFactory } from "../src/example/index.ts";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { RAW, mineKey, mineOf, mineSource } from "../src/mines.ts";
import { SPREAD } from "../src/outposts.ts";
import { fill, giveWork, work } from "../src/plan.ts";
import { waysOf } from "../src/ways.ts";
import { check, finish, looks, near, tidy } from "./looks.mjs";

const WATER = Item.of("Desc_Water"),
  BLUEPRINTS = new ItemMap([
    [Item.of("Desc_AluminaSolution"), "alumina-solution"],
    [Item.of("Desc_AluminumScrap"), "aluminum-scrap"],
    [Item.of("Desc_AluminumIngot"), "aluminum-ingot"],
  ]);
let joined = 0;
for (const own of [false, true])
  for (const rate of [660, 900, 1500, 1800, 2700])
    for (const spread of [SPREAD.least, SPREAD.usual, SPREAD.most]) {
      // These two take long. Each has one step where lines got in the way of each other.
      if ((rate === 1500 && !(own && spread === SPREAD.most)) || (rate === 2700 && !(own && spread === SPREAD.usual))) continue;
      const all = new Map(),
        get = (item) => {
          const key = BLUEPRINTS.get(item),
            s = RAW.includes(item)
              ? mineSource(mineKey(item))
              : own && key
                ? { key, name: key, factory: exampleFactory(key), piece: pieceOf(exampleFactory(key)) }
                : usualMachine(item) && machineSource(machineKey(usualMachine(item)));
          if (s) all.set(s.key, s);
          return s;
        },
        item = Item.of("Desc_AluminumIngot"),
        end = { id: "end", source: get(item).key, x: 0, y: 0, z: 0, turn: 0, output: { item, rate } },
        plan = { places: [end], links: [], spread },
        name = `${rate} aluminum ingots from ${own ? "blueprints" : "machines"}, step ${spread}`;
      fill(plan, all, end, get);
      giveWork(plan, all);
      tidy(plan, all, work(plan, all));
      const r = work(plan, all),
        found = waysOf(plan, all, r),
        water = found.strands.filter((l) => l.item === WATER),
        sum = (list) => list.reduce((v, l) => v + l.flow, 0),
        isPump = (l) => !!mineOf(plan.places.find((p) => p.id === l.from).source),
        [pumps, back] = [true, false].map((is) => water.filter((l) => isPump(l) === is)),
        rows = Map.groupBy(water, (l) => l.toGate);
      check(!r.problems.length, `${name}: ${JSON.stringify(r.problems)}`);
      // 60 ingots need 90 m³ of water, and 30 of it come back.
      check(near(sum(pumps), rate) && near(sum(back), rate / 2), `${name}: ${sum(pumps)} m³/min from the pumps, and ${sum(back)} come back`);
      for (const [key, list] of [...Map.groupBy(water, (l) => `into row ${l.toGate}`), ...Map.groupBy(water, (l) => `out of ${l.from} ${l.fromGate}`)])
        check(sum(list) < 600.1, `${name}: ${sum(list)} m³/min ${key}`);
      // Only one row gets both, and the water that comes back goes in first there.
      const both = [...rows.values()].filter((list) => new Set(list.map(isPump)).size > 1);
      check(both.length <= 1, `${name}: ${both.length} rows get water from the pumps and from the scrap`);
      for (const list of both) {
        const join = found.joins.find((j) => list.every((l) => [...j.first, ...j.rest].includes(l.id)));
        check(join && list.every((l) => (isPump(l) ? join.rest : join.first).includes(l.id)), `${name}: the water that comes back does not go in first`);
        joined++;
      }
      looks(plan, all, r, name, found);
    }
check(joined > 10, `only ${joined} lines have a row with both`);
finish(`${joined} aluminum lines use the water that comes back first, also with several pipes of pumps.`);
