// The fastest belt that the person has: no row and no connection needs a faster one, and the page says where one copy alone does.
import { pieceOf } from "../src/piece.ts";
import { Belt, Item } from "satisfactory-engine/factory";
import { beltMark, mostOn } from "../src/belts.ts";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { fill, makersOf, topSpeed, work } from "../src/plan.ts";
import { marksIn, stackOf } from "../src/stack.ts";
import { waysOf } from "../src/ways.ts";
import { check, finish, looks, tidy } from "./looks.mjs";

const mk = (belt) => ({ belt, pipe: 2 }),
  all = new Map();
for (const g of EXAMPLES.filter((g) => g.full && !g.alt)) {
  const factory = exampleFactory(g.id);
  all.set(g.id, { key: g.id, name: g.name, factory, piece: pieceOf(factory) });
}
for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));

check(beltMark(100, false, mk(1)) === 1 && beltMark(100, false) === 2 && beltMark(500, true, mk(1)) === 2, "max belt: the mark of a rate");

// The rows get shorter, and each belt carries no more than the fastest one.
for (const [start, rate, belts] of [
  ["Iron Rod", 600, [2, 3, 4]],
  ["Screws", 3000, [3, 4]],
]) {
  const s = [...all.values()].find((q) => q.name.startsWith(start)),
    item = [...s.piece.net.keys()].find((i) => s.piece.net.get(i) > 0),
    end = { id: "end", source: s.key, at: [0, 0, 0], turns: 0, output: { item, rate } },
    plan = { places: [end], links: [] };
  fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
  const count = () => waysOf(plan, all, work(plan, all)).strands.length;
  tidy(plan, all, work(plan, all));
  const usual = count();
  for (const belt of belts) {
    const name = `${start} with Mk.${belt}`,
      most = mostOn(false, mk(belt));
    plan.belt = belt;
    tidy(plan, all, work(plan, all));
    const r = work(plan, all),
      found = waysOf(plan, all, r),
      used = new Map();
    for (const q of found.strands)
      if (!q.item.isFluid) for (const key of [`${q.from} ${q.fromPort} ${q.fromGate}`, `${q.to} ${q.toPort} ${q.toGate}`]) used.set(key, (used.get(key) ?? 0) + q.flow);
    const top = Math.max(...used.values());
    check(!r.problems.length && top <= most + 0.1, `${name}: ${top}/min on one belt, ${JSON.stringify(r.problems)}`);
    check(found.strands.length > usual, `${name}: needs more belts`);
    for (const p of plan.places) {
      const own = all.get(p.source),
        { copies, speed } = r.copies[p.id],
        stack = stackOf(p, own, copies);
      for (let i = 0; i < copies; i++)
        for (const port of own.piece.ports.filter((q) => !q.pipe)) {
          const each = Math.abs(own.piece.net.get(port.items[0]) ?? 0) * speed;
          check(each * stack.carries(port, i) <= most + 0.1, `${name}: ${own.name} has too much on a row`);
        }
      check(
        [...marksIn(own, stack, 0, () => 1e4, mk(belt))].every(([id, mark]) => mark <= belt || own.factory.buildings.find((b) => b.id === id).type.startsWith("Pipe")),
        `${name}: a belt is faster than Mk.${belt}`,
      );
    }
    looks(plan, all, r, name, found);
  }
}

// One copy that needs more than the fastest belt is a problem, and the usual belts have none.
{
  const wire = machineSource(machineKey(usualMachine(Item.of("Desc_IronScrew")))),
    some = new Map([[wire.key, wire]]),
    p = { id: "a", source: wire.key, at: [0, 0, 0], turns: 0, limit: 1, clock: 2.5, output: { item: Item.of("Desc_IronScrew"), rate: 100 } },
    plan = { places: [p], links: [] };
  p.output.rate = 40 * 2.5;
  check(!work(plan, some).problems.length, "max belt: no problem without it");
  plan.belt = 1;
  const { problems } = work(plan, some);
  check(problems.length === 1 && /The max belt is Mk\.1, which carries only 60\/min\.$/.test(problems[0].text), `max belt: one machine: ${JSON.stringify(problems)}`);
  check(topSpeed(wire) === 2.5 && topSpeed(wire, mk(1)) === 1.5, `max belt: the clock speed: ${topSpeed(wire, mk(1))}`);
}
// A miner gets no higher clock speed on its own than its belt can take.
{
  const key = mineKey(Item.of("Desc_OreIron"), "pure", "MinerMk2"),
    ore = mineSource(key);
  check(topSpeed(ore) === 2.5 && topSpeed(ore, mk(4)) === 2 && topSpeed(ore, mk(1)) === 1, `max belt: a miner: ${[topSpeed(ore), topSpeed(ore, mk(4))]}`);
}
// A saved plan keeps it, and a bad one goes away.
{
  const read = (belt) => readPlan(JSON.stringify({ composer: 1, places: [], links: [], belt })).belt;
  check(read(3) === 3 && [0, 7, 2.5, "3x", null].every((v) => read(v) === undefined), "max belt: a saved plan");
}
check(Belt.speeds.length === 6, "max belt: all belts of the game");
finish("No belt is faster than the one that the person set.");
