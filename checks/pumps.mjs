// Power plants that need more water than one pipe carries: one straight pipe goes along their rows, and the pipes of the pumps join it.
import { pieceOf } from "satisfactory-blueprint-viewer/plan";
import { exampleBlueprint } from "../src/example/index.ts";
import { fuelled } from "../src/fuels.ts";
import { machineKey, machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { SPREAD } from "../src/outposts.ts";
import { fill, work } from "../src/plan.ts";
import { POWER } from "../src/power.ts";
import { waysOf } from "../src/ways.ts";
import { check, finish, looks, near, tidy } from "./looks.mjs";

const WATER = "Desc_Water",
  blueprint = fuelled(exampleBlueprint("coal-generator")),
  plants = [{ key: "plant", name: "Coal Generator", blueprint, piece: pieceOf(blueprint) }, machineSource(machineKey("Burn GeneratorCoal Desc_Coal"))];
let straight = 0;
for (const s of plants)
  for (const rate of [900, 1050, 1500, 2850, 3000, 4200])
    // Six and more pipes on one resource line do not always find room for their lifts.
    for (const more of [{}, ...(rate < 4000 ? [{ stack: { rows: 7, floors: 1 } }] : []), { clock: 1.5 }])
      for (const spread of [SPREAD.least, SPREAD.usual, SPREAD.most]) {
        const { clock, ...rest } = more,
          all = new Map([[s.key, s]]),
          end = { id: "end", source: s.key, x: 0, y: 0, z: 0, turn: 0, goal: { item: POWER, rate }, ...rest },
          plan = { places: [end], links: [], spread },
          name = `${rate} MW of ${s.name} ${JSON.stringify(more)}, step ${spread}`;
        fill(plan, all, end, (i) => all.set(mineKey(i), mineSource(mineKey(i))).get(mineKey(i)));
        const pump = plan.places.find((p) => p.source === mineKey(WATER));
        if (clock) pump.clock = clock;
        tidy(plan, all, work(plan, all));
        const r = work(plan, all),
          found = waysOf(plan, all, r),
          water = found.strands.filter((l) => l.item === WATER),
          { copies, speed } = r.copies[pump.id];
        check(!r.problems.length, `${name}: ${JSON.stringify(r.problems)}`);
        check(copies === Math.ceil((rate * 0.6) / 120 / (clock ?? 1) - 1e-6), `${name}: ${copies} pumps at ${speed}`);
        check(
          near(
            water.reduce((sum, l) => sum + l.flow, 0),
            rate * 0.6,
          ),
          `${name}: the pipes do not carry everything`,
        );
        // One straight pipe along the rows, if some of them get their water from two pipes.
        if (new Set(water.map((l) => l.toGate)).size < water.length) {
          const line = new Set(found.splits.filter((q) => q.item === WATER).map((q) => q.at[0].toFixed(1)));
          check(line.size === 1, `${name}: the pipe along the rows is not straight: ${[...line]}`);
          straight++;
        }
        looks(plan, all, r, name, found);
      }
check(straight > 30, `only ${straight} plants have a pipe along their rows`);
finish(`${straight} large power plants get their water through one straight pipe along the rows, with no more pumps than they need.`);
