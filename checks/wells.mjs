// Resource wells: their numbers, their pipes in 3D, and the lines from them. A large well needs more than one pipe.
import { clashes, linesIn, piecePower, pieceShards } from "satisfactory-blueprint-viewer/plan";
import { machineKey, machineSource, usualRecipe } from "../src/machines.ts";
import { RAW, mineKey, mineOf, mineSource, wellKey } from "../src/mines.ts";
import { SPREAD } from "../src/outposts.ts";
import { fill, giveWork, topSpeed, work } from "../src/plan.ts";
import { stackOf } from "../src/stack.ts";
import { pipesFor, wellBlueprint } from "../src/wells.ts";
import { check, finish, looks, near, tidy } from "./looks.mjs";

const GAS = "Desc_NitrogenGas",
  WATER = "Desc_Water",
  OIL = "Desc_LiquidOil";

// The numbers of the wiki: 30, 60 and 120 m³/min, and 150 MW for the pressurizer.
const mixed = mineSource(wellKey(GAS, [2, 3, 1]));
check(near(mixed.piece.net[GAS], 2 * 30 + 3 * 60 + 120), `a mixed well gives ${mixed.piece.net[GAS]}`);
check(near(piecePower(mixed.piece), 150) && near(piecePower(mixed.piece, 2.5), 503.66), `a well needs ${piecePower(mixed.piece)} and ${piecePower(mixed.piece, 2.5)} MW`);
check(pieceShards(mixed.piece, 2.5) === 3, `a well needs ${pieceShards(mixed.piece, 2.5)} Power Shards`);
check(topSpeed(mixed) === 2.5, "a well can't go to 250%");
check(mineKey(GAS) === wellKey(GAS) && mineOf(mineKey(OIL)).machine === "OilPump", "a list offers another extractor");
for (const bad of [
  "mine:Desc_NitrogenGas 0-0-0 FrackingSmasher",
  "mine:Desc_NitrogenGas 0-6 FrackingSmasher",
  "mine:Desc_NitrogenGas 0-1.5-0 FrackingSmasher",
  "mine:Desc_NitrogenGas 0-999-0 FrackingSmasher",
  "mine:Desc_OreIron 0-6-0 FrackingSmasher",
  "mine:Desc_NitrogenGas normal MinerMk2",
  "mine:Desc_NitrogenGas normal OilPump",
])
  check(!mineOf(bad) && !mineSource(bad), `${bad} is a mine`);

// Each pipe has room for its extractors, and nothing in a well stands in something else.
for (const nodes of [
  [0, 1, 0],
  [0, 6, 0],
  [2, 3, 1],
  [0, 0, 8],
  [5, 5, 5],
])
  for (const speed of [0.3, 1, 2.5])
    for (const back of [false, true]) {
      const s = mineSource(wellKey(GAS, nodes)),
        pipes = pipesFor(nodes, speed),
        name = `well ${nodes} at ${speed}${back ? ", back" : ""}`,
        shape = wellBlueprint(s.name, GAS, nodes, s.piece.max, { pipes, speed, back }),
        p = { id: "a", source: s.key, x: 0, y: 0, z: 0, turn: 0, back, pipes },
        gates = stackOf(p, s, 2).gates(s.piece.ports[0]),
        open = shape.buildings.filter((b) => b.ends?.some((e) => !e.to));
      check(pipes.reduce((a, b) => a + b, 0) === nodes.reduce((a, b) => a + b, 0), `${name}: pipes ${pipes}`);
      check(gates.length === 2 * pipes.length && open.length === pipes.length, `${name}: ${gates.length} openings, ${open.length} pipes`);
      check(
        near(
          gates.slice(0, pipes.length).reduce((sum, g) => sum + g.copies, 0),
          1,
        ),
        `${name}: the openings give another rate`,
      );
      for (const g of gates) check(g.copies * s.piece.net[GAS] * speed <= 600.01, `${name}: ${g.copies * s.piece.net[GAS] * speed} in one pipe`);
      // The openings of the first copy are where its pipes end.
      const [W, , L] = s.piece.max;
      for (const [i, b] of open.entries()) {
        const at = b.position.map((v, k) => v + b.path.at(-1)[k]),
          g = gates[i].at;
        check(near(at[0] - W / 2, g[0]) && near(at[1], g[1]) && near(at[2] - L / 2, g[2]), `${name}: opening ${i} is at ${g}, and its pipe ends at ${at}`);
      }
      const lines = linesIn(shape.buildings);
      check(!clashes(lines).length, `${name}: ${JSON.stringify(clashes(lines)[0])}`);
    }

// Whole lines, from small to more than one well with several pipes.
let several = 0;
const all = new Map(),
  get = (key) => {
    const s = all.get(key) ?? mineSource(key) ?? machineSource(key);
    if (s) all.set(key, s);
    return s;
  },
  choose = (well) => (i) => (i === well[0] ? get(wellKey(...well)) : RAW.includes(i) ? get(mineKey(i)) : usualRecipe(i) && get(machineKey(usualRecipe(i))));
for (const [item, rate, ...well] of [
  ["Desc_NitricAcid", 60, GAS],
  ["Desc_NitricAcid", 300, GAS, [0, 0, 8]],
  ["Desc_ModularFrameFused", 3, GAS, [2, 3, 1]],
  ["Desc_Plastic", 400, OIL, [2, 4, 0]],
  ["Desc_AluminaSolution", 960, WATER, [0, 4, 4]],
])
  for (const spread of [SPREAD.least, SPREAD.usual, SPREAD.most]) {
    const end = { id: "end", source: get(machineKey(usualRecipe(item))).key, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate } },
      plan = { places: [end], links: [], spread },
      name = `${rate} ${item} from a well, step ${spread}`;
    fill(plan, all, end, choose(well));
    giveWork(plan, all);
    tidy(plan, all, work(plan, all));
    const r = work(plan, all),
      p = plan.places.find((q) => mineOf(q.source)?.nodes);
    check(near(r.reached.end, 1), `${name}: makes ${r.reached.end} of its goal`);
    check(!r.problems.some((q) => !q.sink), `${name}: ${JSON.stringify(r.problems)}`);
    check(!!p, `${name}: has no well`);
    several += +(p.pipes.length * r.copies[p.id].copies > 1);
    looks(plan, all, r, name);
  }
check(several > 5, `only ${several} lines need more than one pipe of a well`);
finish(`Resource wells give what the wiki says, ${several} lines with several pipes.`);
