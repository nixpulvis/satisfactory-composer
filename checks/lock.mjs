// A lock: the numbers of now stay when something else changes, and the numbers of the person come back after it.
import assert from "node:assert/strict";
import { elevatorKey, elevatorSource } from "../src/elevator.ts";
import { lock, lockable, unlock } from "../src/lock.ts";
import { machineKey, machineSource } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { DEPOT, SINK, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const ORE = "Desc_OreIron",
  INGOT = "Desc_IronIngot",
  PLATE = "Desc_IronPlate",
  PLATING = "Desc_SpaceElevatorPart_1",
  MINE = mineKey(ORE),
  [SMELTER, PLATES, RODS, PLATINGS] = ["IngotIron", "IronPlate", "IronRod", "SpaceElevatorPart_1"].map((r) => machineKey("Recipe_" + r)),
  ELEVATOR = elevatorKey(1),
  sources = new Map([
    [MINE, mineSource(MINE)],
    ...[SMELTER, PLATES, RODS, PLATINGS].map((k) => [k, machineSource(k)]),
    [SINK, sinkSource()],
    [STORAGE, storageSource(STORAGE)],
    [DEPOT, storageSource(DEPOT)],
    [ELEVATOR, elevatorSource(ELEVATOR)],
  ]),
  same = (what, a, b) => check(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`);
function make(places, links, outposts) {
  const plan = {
      places: Object.entries(places).map(([id, [source, more]], i) => ({ id, source, x: i * 100, y: 0, z: 0, turn: 0, ...more })),
      links: [],
      ...(outposts && { outposts }),
    },
    at = (id) => plan.places.find((p) => p.id === id);
  for (const l of links) {
    const [from, to, item] = l.split(" "),
      wrong = connect(plan, sources, at(from), at(to), item);
    if (wrong) throw new Error(wrong);
  }
  let r;
  const now = () => (giveWork(plan, sources), (r = work(plan, sources)));
  now();
  return {
    plan,
    at,
    now,
    lock: (...ids) => {
      for (const p of lockable(plan, sources, r, ids.map((id) => at(id) ?? plan.outposts.find((o) => o.id === id)))) lock(plan, sources, r, p); // prettier-ignore
      now();
    },
    to: (id) => +plan.links.reduce((sum, l) => sum + (l.to === id ? (r.flows[l.id] ?? 0) : 0), 0).toFixed(2),
    is: (id) => {
      const { copies, speed, efficiency = 1 } = r.copies[id];
      return `${copies} at ${+(speed * 100).toFixed(1)}%, ${+(efficiency * 100).toFixed(1)}%`;
    },
    problems: () => r.problems.map((q) => q.text),
    red: (id) => r.unmet.filter((q) => q.id === id).map((q) => q.text),
  };
}

// One line for two outposts. The first one sets its size, and the second one gets the same.
for (const rods of [undefined, { limit: 3 }, { limit: 9 }]) {
  const f = make(
    { m: [MINE], a: [SMELTER, { clock: 1 }], x: [PLATES, { goal: { item: PLATE, rate: 50 }, in: "one" }], y: rods ? [RODS, { ...rods, in: "two" }] : [STORAGE, { in: "two" }] },
    [`m a ${ORE}`, `a x ${INGOT}`, `a y ${INGOT}`],
    [{ id: "one", name: "One" }, { id: "two", name: "Two", standby: true }], // prettier-ignore
  );
  const own = JSON.stringify(f.plan.places.map(({ most: _, ...p }) => p));
  f.lock("a");
  same("a lock changes nothing", [f.is("a"), f.is("m"), f.to("x")], ["3 at 83.3%, 100%", "1 at 62.5%, 100%", 75]);
  same("it has the numbers of the person", f.at("a").lock, { clock: 1 });
  f.plan.outposts[0].standby = true;
  delete f.plan.outposts[1].standby;
  f.now();
  if (!rods) same("a container gets all that they can make", [f.to("y"), f.is("a")], [90, "3 at 100%, 100%"]);
  else if (rods.limit === 3) same("rods take 45 of 75, and the smelters go slower", [f.to("y"), f.is("a"), f.is("m")], [45, "3 at 50%, 100%", "1 at 37.5%, 100%"]);
  else same("more rods get no more than 3 smelters make", [f.to("y"), f.is("a")], [90, "3 at 100%, 100%"]);
  same("the count is exact, and the clock speed is the one of the person", [f.at("a").limit, f.at("a").clock, f.at("a").signs], [3, 1, { limit: "=", clock: "<" }]);
  // The plan goes in a file and comes back.
  const back = readPlan(JSON.stringify({ composer: 1, ...f.plan }));
  assert.deepEqual(back.places.find((p) => p.id === "a").lock, { clock: 1 });
  f.plan.places.forEach(unlock);
  f.plan.outposts[0].standby = undefined;
  f.plan.outposts[1].standby = true;
  f.now();
  same("the numbers of the person are back", JSON.stringify(f.plan.places.map(({ most: _, ...p }) => p)), own);
}
// The same without a lock, with numbers that the person set exactly.
{
  const f = make({ m: [MINE, { limit: 1, clock: 0.5, signs: { clock: "=" } }], a: [SMELTER, { limit: 3, clock: 1, signs: { clock: "=" } }] }, [`m a ${ORE}`]);
  same("too little comes in", [f.is("a"), f.red("a")], ["3 at 100%, 66.7%", ["The efficiency is only 66.7%. Not enough comes in."]]);
  f.lock("a");
  same("the same with a lock", [f.is("a"), f.red("a")], ["3 at 100%, 66.7%", ["The efficiency is only 66.7%. Not enough comes in."]]);
}
// A line where each one waits for the next one.
{
  const exact = { limit: 2, clock: 1, signs: { clock: "=" } },
    f = make({ m: [MINE, { ...exact, limit: 1 }], a: [SMELTER, exact], x: [PLATES, { limit: 1, clock: 1, signs: { clock: "=" } }] }, [`m a ${ORE}`, `a x ${INGOT}`]);
  same("all of them wait", [f.is("m"), f.is("a"), f.is("x")], ["1 at 100%, 25%", "2 at 100%, 50%", "1 at 100%, 100%"]);
}
// An output of the person is no fault.
{
  const f = make({ a: [SMELTER, { goal: { item: INGOT, rate: 20 }, limit: 1, clock: 1, signs: { clock: "=" } }] }, []);
  same("an output of 20", [f.is("a"), f.red("a")], ["1 at 100%, 66.7%", []]);
}
// The clock speed that is available: the one of the person, or the one that makes the output of the person, or 100%.
for (const [own, clock] of [
  [{ clock: 2, limit: 3 }, 2],
  [{ goal: { item: INGOT, rate: 75 } }, 0.8333],
  [{}, 1],
  [{ clock: 2, goal: { item: INGOT, rate: 75 } }, 2],
]) {
  const f = make({ a: [SMELTER, own], x: [PLATES, { goal: { item: PLATE, rate: 50 } }] }, [`a x ${INGOT}`]),
    before = f.is("a");
  f.lock("a");
  same(`${JSON.stringify(own)} has`, [+f.at("a").clock.toFixed(4), f.is("a")], [clock, before]);
}
// Two lines from the same smelters, and then only the second one. Its container gets all that the smelters can make, and a machine there comes before it.
for (const [more, left] of [
  [{}, 90],
  [{ x2: [RODS, { limit: 2, in: "two" }] }, 60],
]) {
  const f = make(
    { a: [SMELTER, {}], x: [PLATES, { goal: { item: PLATE, rate: 50 }, in: "one" }], y: [STORAGE, { in: "two" }], z: [DEPOT, { in: "two" }], ...more },
    [`a x ${INGOT}`, `a y ${INGOT}`, `y z ${INGOT}`, ...(more.x2 ? [`a x2 ${INGOT}`] : [])],
    [{ id: "one", name: "One" }, { id: "two", name: "Two", standby: true }], // prettier-ignore
  );
  f.lock("a");
  f.plan.outposts[0].standby = true;
  delete f.plan.outposts[1].standby;
  f.now();
  same("the container of the other line", [f.to("y"), f.is("a")], [left, "3 at 100%, 100%"]);
}
// The end of a line, in a file and back.
{
  const f = make({ m: [MINE, {}], a: [SMELTER, {}] }, [`m a ${ORE}`]);
  f.lock("m", "a");
  same("one smelter, and the mine for it", [f.is("m"), f.is("a")], ["1 at 25%, 100%", "1 at 100%, 100%"]);
  const back = readPlan(JSON.stringify({ composer: 1, ...f.plan }));
  assert.deepEqual(back.places.map((p) => p.lock), f.plan.places.map((p) => p.lock)); // prettier-ignore
}
// A lock asks for nothing more: without containers, a lock on one of them or on all changes no count and no clock speed, if there is enough for all.
{
  let seed = 1,
    bad = 0,
    tried = 0;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    pick = (list) => list[Math.floor(random() * list.length)],
    numbers = (item, ...rates) =>
      pick([{}, {}, { limit: pick([1, 2, 3]) }, { limit: pick([1, 2, 3]), clock: pick([0.5, 1, 2]) }, { clock: pick([0.5, 1, 2]) }, { goal: { item, rate: pick(rates) } }, { goal: { item, rate: pick(rates) }, limit: pick([1, 2]) }]); // prettier-ignore
  for (let n = 0; n < 400; n++) {
    const places = { a: [SMELTER, numbers(INGOT, 20, 75, 90)] },
      links = [],
      add = (part, id, source, more, from, item) => {
        if (random() >= part || !places[from]) return;
        places[id] = [source, more];
        links.push(`${from} ${id} ${item}`);
      };
    if (random() < 0.5) ((places.m = [MINE, pick([{}, { limit: 1 }, { limit: 1, clock: 0.5 }])]), links.push(`m a ${ORE}`));
    add(0.7, "x", PLATES, numbers(PLATE, 10, 50), "a", INGOT);
    add(0.5, "y", RODS, numbers("Desc_IronRod", 10, 40), "a", INGOT);
    add(0.5, "s", STORAGE, {}, "a", INGOT);
    add(0.3, "t", STORAGE, {}, "x", PLATE);
    const ids = Object.keys(places);
    for (const some of [ids, ...ids.map((id) => [id])]) {
      const f = make(structuredClone(places), links),
        all = () => ids.map((id) => `${id} ${f.is(id)}`).join(", "),
        before = all();
      if (f.problems().length || ids.some((id) => f.red(id).length)) continue;
      tried++;
      f.lock(...some);
      // Locked machines fill a container at their full clock speed. Then those before them can do more, but nothing does less or has another count.
      const does = (text) => text.split(", ").filter((t) => t.includes(" at ")).map((t) => t.split(" ")), // prettier-ignore
        was = does(before),
        fills = ids.includes("s") || ids.includes("t"),
        fine = fills
          ? does(all()).every(
              ([id, n, , speed], i) =>
                "st".includes(id) ||
                (n * parseFloat(speed) >= was[i][1] * parseFloat(was[i][3]) - 0.5 &&
                  (!some.includes(id) || n === was[i][1]) &&
                  (some.includes(id) || "am".includes(id) || speed === was[i][3])),
            )
          : all() === before;
      if (!fine && !bad++) same(`a lock on ${some} in ${JSON.stringify(places)}`, all(), before);
    }
  }
  check(!bad, `a lock changes ${bad} of ${tried} plans`);
  check(tried > 500, `only ${tried} plans had enough`);
}
// What always had to work still does, thus the lock changes nothing.
for (const [name, own, is] of [
  ["a clock speed of exactly 50%", { limit: 2, clock: 0.5, signs: { clock: "=" } }, "2 at 50%, 100%"],
  ["a clock speed of at least 50%", { limit: 2, clock: 0.5, signs: { clock: ">" } }, "2 at 50%, 100%"],
  ["an output of exactly 45", { limit: 2, goal: { item: INGOT, rate: 45 }, signs: { goal: "=" } }, "2 at 75%, 100%"],
  ["an output of at least 45", { limit: 2, goal: { item: INGOT, rate: 45 }, signs: { goal: ">" } }, "2 at 75%, 100%"],
]) {
  const f = make({ a: [SMELTER, own], x: [PLATES, { goal: { item: PLATE, rate: 10 } }], c: [STORAGE] }, [`a x ${INGOT}`, `a c ${INGOT}`]),
    before = [f.is("a"), f.to("x"), f.to("c")];
  same(name, before[0], is);
  f.lock("a");
  // The lock keeps the sign of the person.
  same(`${name} with a lock`, [f.is("a"), f.to("x"), f.to("c"), f.at("a").signs.clock], [...before, Object.values(own.signs)[0]]);
}
// A sink, a container, a depot and a Space Elevator have no machines to lock.
{
  const f = make({ a: [PLATES], k: [STORAGE, { asks: { [PLATE]: 20 } }], s: [SINK, { points: 6 }], d: [DEPOT], b: [PLATINGS], e: [ELEVATOR, { minutes: 50 }] }, [
      `a k ${PLATE}`,
      `a s ${PLATE}`,
      `k d ${PLATE}`,
      `b e ${PLATING}`,
    ]),
    before = ["k", "s", "d", "e"].map(f.to);
  f.lock("k", "s", "d", "e");
  same(
    "nothing is locked",
    f.plan.places.map((p) => !!p.lock),
    Array(6).fill(false),
  );
  f.lock("a", "b");
  same("the same comes to them", ["k", "s", "d", "e"].map(f.to), before);
}
// An outpost locks all in it that works. Nothing else has numbers to lock.
{
  const f = make(
    { m: [MINE], a: [SMELTER, { in: "o", goal: { item: INGOT, rate: 45 } }], b: [SMELTER, { in: "o", standby: true }] },
    [`m a ${ORE}`, `m b ${ORE}`],
    [{ id: "o", name: "O" }],
  );
  f.lock("o");
  same("only what works", f.plan.places.map((p) => !!p.lock), [false, true, false]); // prettier-ignore
  same("its output is there again", (unlock(f.at("a")), f.at("a").goal), { item: INGOT, rate: 45 });
}
// The clock speed is only the most, thus less is no fault.
{
  const f = make({ m: [MINE, { limit: 1, clock: 1 }], a: [SMELTER], x: [PLATES, { clock: 1 }] }, [`m a ${ORE}`, `a x ${INGOT}`]);
  f.lock("a", "x");
  f.at("m").clock = 0.5;
  f.now();
  same("half of it", [f.is("a"), f.is("x"), f.problems()], ["4 at 50%, 100%", "4 at 50%, 100%", []]);
}
// A file that somebody changed by hand.
{
  const f = make({ a: [SMELTER] }, []),
    bad = (lock) => readPlan(JSON.stringify({ composer: 1, ...f.plan, places: [{ ...f.plan.places[0], lock }] })).places[0].lock;
  same("bad numbers", [bad(3), bad({ clock: "x", limit: 2, x: 5 })], [undefined, { limit: 2 }]);
}
finish("A lock keeps the count and the clock speed of now, and gives back the ones of the person.");
