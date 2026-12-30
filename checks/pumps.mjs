// Power plants that need more water than one pipe carries: each of their rows gets its water from one pipe, with pumps enough for it.
import { pieceOf } from "satisfactory-blueprint-viewer/plan";
import { exampleBlueprint } from "../src/example/index.ts";
import { fuelled } from "../src/fuels.ts";
import { machineKey, machineSource } from "../src/machines.ts";
import { WATER, mineKey, mineSource } from "../src/mines.ts";
import { SPREAD } from "../src/outposts.ts";
import { fill, work } from "../src/plan.ts";
import { POWER } from "../src/power.ts";
import { stackOf } from "../src/stack.ts";
import { waysOf } from "../src/ways.ts";
import { check, finish, looks, near, tidy } from "./looks.mjs";

const blueprint = fuelled(exampleBlueprint("coal-generator")),
  plants = [{ key: "plant", name: "Coal Generator", blueprint, piece: pieceOf(blueprint) }, machineSource(machineKey("Burn GeneratorCoal Desc_Coal"))];
let pipes = 0;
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
          { copies, speed } = r.copies[pump.id],
          gates = stackOf(pump, all.get(pump.source), copies).gates(all.get(pump.source).piece.ports[0]);
        check(!r.problems.length, `${name}: ${JSON.stringify(r.problems)}`);
        check(new Set(water.map((l) => l.toGate)).size === water.length, `${name}: a row gets its water from two pipes`);
        check(
          near(
            water.reduce((sum, l) => sum + l.flow, 0),
            rate * 0.6,
          ),
          `${name}: the pipes do not carry everything`,
        );
        check(speed <= (clock ?? 1) + 1e-6, `${name}: the pumps are at ${speed}`);
        gates.forEach((g, i) => {
          const flow = water.filter((l) => l.fromGate === i).reduce((sum, l) => sum + l.flow, 0);
          check(flow > 0 && flow < 600.1 && flow < g.copies * speed * 120 + 0.1, `${name}: ${g.copies} pumps at ${speed} give ${flow} m³/min`);
        });
        pipes += gates.length;
        looks(plan, all, r, name, found);
      }
check(pipes > 200, `only ${pipes} pipes`);
finish(`${pipes} pipes of water pumps, and no row needs two of them.`);
