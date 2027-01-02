// A lock says that machines are built, and they run as built machines do in the game. Each rule of it has its cases here, under its name.
import assert from "node:assert/strict";
import { Item, ItemMap } from "satisfactory-engine/factory";
import { elevatorKey, elevatorSource } from "../src/elevator.ts";
import { settle, share } from "../src/built.ts";
import { lock, lockable, unlock } from "../src/lock.ts";
import { machineSource } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { placeFrom } from "../src/saved.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { junctionSource } from "../src/junctions.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { INPUTS, portOfInput, setPriority } from "../src/priority.ts";
import { DEPOT, MERGER, PRIORITY, SINK, SMART, SPLITTER, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { portOf, setRule } from "../src/smart.ts";
import { check, finish } from "./looks.mjs";

const ORE = Item.of("Desc_OreIron"),
  INGOT = Item.of("Desc_IronIngot"),
  PLATE = Item.of("Desc_IronPlate"),
  PLATING = Item.of("Desc_SpaceElevatorPart_1"),
  ROD = Item.of("Desc_IronRod"),
  SCREW = Item.of("Desc_IronScrew"),
  REINFORCED = Item.of("Desc_IronPlateReinforced"),
  MINE = mineKey(ORE, "normal", "MinerMk2"),
  [SMELTER, PLATES, RODS, PLATINGS, SCREWS, REINFORCERS] = ["IngotIron", "IronPlate", "IronRod", "SpaceElevatorPart_1", "Screw", "IronPlateReinforced"].map((r) => "machine:Recipe_" + r), // prettier-ignore
  ELEVATOR = elevatorKey(1),
  sources = new Map([
    [MINE, mineSource(MINE)],
    ...[SMELTER, PLATES, RODS, PLATINGS, SCREWS, REINFORCERS].map((k) => [k, machineSource(k)]),
    [SINK, sinkSource()],
    [STORAGE, storageSource(STORAGE)],
    [DEPOT, storageSource(DEPOT)],
    ...[MERGER, PRIORITY, SPLITTER, SMART].map((k) => [k, junctionSource(k)]),
    [ELEVATOR, elevatorSource(ELEVATOR)],
  ]),
  /** The same numbers for another place. */
  clone = (numbers) => placeFrom(JSON.parse(JSON.stringify(numbers))),
  same = (what, a, b) => check(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`);
function make(places, links, outposts) {
  const plan = {
      places: Object.entries(places).map(([id, [source, more]], i) => ({ id, source, at: [i * 100, 0, 0], turns: 0, ...more })),
      links: [],
      ...(outposts && { outposts }),
    },
    at = (id) => plan.places.find((p) => p.id === id);
  for (const l of links) {
    const [from, to, item] = l.split(" "),
      wrong = connect(plan, sources, at(from), at(to), Item.of(item));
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
    gives: (id) => +plan.links.reduce((sum, l) => sum + (l.from === id ? (r.flows[l.id] ?? 0) : 0), 0).toFixed(2),
    is: (id) => {
      const { copies, speed, efficiency = 1 } = r.copies[id];
      return `${copies} at ${+(speed * 100).toFixed(1)}%, ${+(efficiency * 100).toFixed(1)}%`;
    },
    /** All that each place does and gets, to see if something changed. */
    all: () => plan.places.map((p) => `${p.id} ${r.copies[p.id].copies} at ${+(r.copies[p.id].speed * 100).toFixed(1)}%, ${+(r.runs[p.id] ?? 0).toFixed(3)}, gets ${+plan.links.reduce((sum, l) => sum + (l.to === p.id ? (r.flows[l.id] ?? 0) : 0), 0).toFixed(2)}`).join("; "), // prettier-ignore
    /** The first outpost goes on standby, and the second one works. */
    swap: () => {
      plan.outposts[0].standby = true;
      delete plan.outposts[1].standby;
      now();
    },
    asBuilt: () => r.asBuilt,
    problems: () => r.problems.map((q) => q.text),
    red: (id) => r.unmet.filter((q) => q.id === id).map((q) => q.text),
  };
}

const ONE_AND_TWO = [{ id: "one", name: "One" }, { id: "two", name: "Two", standby: true }], // prettier-ignore
  PLATES_50 = [PLATES, { output: { item: PLATE, rate: 50 }, in: "one" }],
  own = (f) => JSON.stringify(f.plan.places.map(({ most: _, ...p }) => p));

// Rule 1. A lock means "this is built": the count is exact, and it is the one of now.
// Rule 2. All that the person set stays in force: the clock speed and the output, with their signs. Without a clock speed of the person, the machines
// keep the one that shows, and do not go to 100% by the lock. A clock speed of at least is the one of now, too, because that is the one that is built.
for (const [numbers, is, count, clock = numbers.clock] of [
  [{}, "3 at 83.3%, 100%", 3, 75 / 90],
  [{ limit: 3, clock: 2 }, "3 at 83.3%, 100%", 3],
  [{ limit: 5, signs: { limit: "<" } }, "3 at 83.3%, 100%", 3, 75 / 90],
  [{ clock: 0.5, signs: { clock: "=" } }, "5 at 50%, 100%", 5],
  [{ clock: 0.5, signs: { clock: ">" } }, "3 at 83.3%, 100%", 3, 75 / 90],
  [{ output: { item: INGOT, rate: 75 } }, "3 at 83.3%, 100%", 3, 75 / 90],
  [{ output: { item: INGOT, rate: 90 }, signs: { output: "=" } }, "3 at 100%, 100%", 3, 1],
  [{ clock: 2, output: { item: INGOT, rate: 75 }, signs: { output: ">" } }, "2 at 125%, 100%", 2],
]) {
  const name = JSON.stringify(numbers),
    f = make({ a: [SMELTER, clone(numbers)], x: [PLATES, { output: { item: PLATE, rate: 50 } }] }, [`a x ${INGOT}`]),
    before = own(f),
    all = f.all();
  same(`${name} before the lock`, f.is("a"), is);
  f.lock("a");
  const a = f.at("a");
  same(`rule 1, ${name}: the count is exact`, [a.limit, a.signs.limit], [count, "="]);
  same(
    `rule 2, ${name}: the clock speed, the output and their signs stay`,
    [+a.clock.toFixed(4), a.output?.auto ? undefined : a.output, a.signs.clock, a.signs.output],
    [+clock.toFixed(4), numbers.output, numbers.signs?.clock, numbers.signs?.output],
  );
  same(`rule 5, ${name}: the press changes no number, if no container takes more`, f.all(), all);
  // Rule 6. Unlock gives back exactly the numbers and the signs of the person. A file keeps the lock.
  const file = readPlan(JSON.stringify({ composer: 1, ...f.plan })).places.find((p) => p.id === "a");
  assert.deepEqual(file.lock, a.lock);
  unlock(a);
  f.now();
  same(`rule 6, ${name}: unlock gives back the numbers of the person`, [own(f), f.all()], [before, all]);
}
// Rule 2. A mine goes faster than 100% by itself, if its nodes are not enough. That clock speed is built then.
{
  const f = make({ m: [MINE, { limit: 1 }], a: [SMELTER, { output: { item: INGOT, rate: 240 } }] }, [`m a ${ORE}`]);
  same("one node for 240", f.is("m"), "1 at 200%, 100%");
  f.lock("m");
  same("rule 2: a mine that is overclocked has that clock speed", [f.at("m").clock, f.is("m"), f.at("m").lock], [2, "1 at 200%, 100%", { limit: 1 }]);
}

// Rule 3. A locked machine runs as a built one does in the game: at its full clock speed while what it makes has a place to go, and it makes less only if
// too little comes in or nothing takes it. One line of smelters is sized for the plates of One, and then only Two works.
for (const [name, two, is, gets] of [
  // A container takes all that comes.
  ["rule 3: a container gets all that they can make", { c: [STORAGE, { in: "two" }] }, "3 at 100%, 100%", { c: 90 }],
  ["rule 3: and so does a sink", { c: [SINK, { in: "two" }] }, "3 at 100%, 100%", { c: 90 }],
  ["rule 3: and a container before a depot", { c: [STORAGE, { in: "two" }], d: [DEPOT, { in: "two" }] }, "3 at 100%, 100%", { c: 90 }],
  // At least is a rate and all that is left.
  [
    "rule 3: and a container that asks for at least 20",
    { c: [STORAGE, { asks: new ItemMap([[INGOT, 20]]), signs: { [`asks ${INGOT}`]: ">" }, in: "two" }] },
    "3 at 100%, 100%",
    { c: 90 },
  ],
  // Exactly and at most take only so much, thus the machines wait as with a full belt.
  [
    "rule 3: a container that asks for exactly 20 gets 20",
    { c: [STORAGE, { asks: new ItemMap([[INGOT, 20]]), signs: { [`asks ${INGOT}`]: "=" }, in: "two" }] },
    "3 at 22.2%, 100%",
    { c: 20 },
  ],
  // Machines that need less: they get it, and nothing takes the rest.
  ["rule 3: less, if nothing takes it", { y: [RODS, { limit: 3, in: "two" }] }, "3 at 50%, 100%", { y: 45 }],
  // Machines that ask for more than it made get more, up to its count and its clock speed.
  ["rule 3: more for machines, up to the count and the clock speed", { y: [RODS, { limit: 9, in: "two" }] }, "3 at 100%, 100%", { y: 90 }],
  // Both: the machines come first, and the container gets the rest.
  ["rule 3: a machine comes before the container", { y: [RODS, { limit: 3, in: "two" }], c: [STORAGE, { in: "two" }] }, "3 at 100%, 100%", { y: 45, c: 45 }],
  // Nothing in Two: it stops, as a machine with a full output.
  ["rule 3: nothing, if it has no place to go", {}, "0 at 0%, 100%", {}],
]) {
  const f = make(
    { m: [MINE], a: [SMELTER, { clock: 1 }], x: PLATES_50, ...two },
    [`m a ${ORE}`, `a x ${INGOT}`, ...Object.keys(two).map((id) => (id === "d" ? `c d ${INGOT}` : `a ${id} ${INGOT}`))],
    structuredClone(ONE_AND_TWO),
  );
  f.lock("a");
  same(`${name}: three smelters for the plates`, [f.is("a"), f.to("x")], ["3 at 83.3%, 100%", 75]);
  f.swap();
  same(name, [f.is("a"), ...Object.keys(gets).map(f.to)], [is, ...Object.values(gets)]);
  same(`${name}: the count stays, and nothing is a fault`, [f.at("a").limit, f.problems(), f.red("a")], [3, [], []]);
}
// Rule 2 and 3. Smelters without a clock speed of the person are built at the 83.3% that shows. A container after them does not move them to 100%.
{
  const f = make({ a: [SMELTER], x: PLATES_50, c: [STORAGE, { in: "two" }] }, [`a x ${INGOT}`, `a c ${INGOT}`], structuredClone(ONE_AND_TWO));
  f.lock("a");
  f.swap();
  same("rule 2: the clock speed that shows is built", [f.is("a"), f.to("c"), +f.at("a").clock.toFixed(4)], ["3 at 83.3%, 100%", 75, 0.8333]);
}
// One machine for a container that asks for exactly 5 stays at 16.7% with the lock. At least 5 fills it, so the machine works in full with and
// without the lock, and the lock moves nothing.
for (const [own, sign, is, gets] of [
  [{}, "=", "1 at 16.7%, 100%", 5],
  [{ clock: 1 }, "=", "1 at 16.7%, 100%", 5],
  [{}, ">", "1 at 100%, 100%", 30],
  [{ clock: 1 }, ">", "1 at 100%, 100%", 30],
  [{ clock: 0.5 }, ">", "1 at 50%, 100%", 15],
]) {
  const f = make({ a: [SMELTER, own], c: [STORAGE, { asks: new ItemMap([[INGOT, 5]]), signs: { [`asks ${INGOT}`]: sign } }] }, [`a c ${INGOT}`]),
    name = `one smelter for ${sign} 5, ${JSON.stringify(own)}`;
  same(name, [f.is("a"), f.to("c")], [is, gets]);
  f.lock("a");
  same(`rule 2: and locked, ${name}`, [f.is("a"), f.to("c")], [is, gets]);
}
// Rule 3. The example of the person: two locked miners with a clock speed of at most 200% give a container all that they make at 200%.
// What takes only so much gets that, and the miners make no more, as with a full belt.
for (const [name, more, gets, is] of [
  ["a container", {}, 480, "2 at 200%, 100%"],
  ["a container that asks for at least 1", { asks: new ItemMap([[ORE, 1]]), signs: { [`asks ${ORE}`]: ">" } }, 480, "2 at 200%, 100%"],
  ["a container that asks for exactly 1", { asks: new ItemMap([[ORE, 1]]), signs: { [`asks ${ORE}`]: "=" } }, 1, "2 at 0.4%, 100%"],
  ["a container that takes at most 1", { asks: new ItemMap([[ORE, 1]]), signs: { [`asks ${ORE}`]: "<" } }, 1, "2 at 0.4%, 100%"],
]) {
  const f = make({ m: [MINE, { limit: 2, clock: 2 }], c: [STORAGE, more] }, [`m c ${ORE}`]);
  f.lock("m");
  same(`rule 3: two miners at 200% and ${name}`, [f.to("c"), f.is("m"), f.problems(), f.red("m")], [gets, is, [], []]);
}
// Rule 3. Less, if too little comes in. With a clock speed of at most, that is no fault. With one of exactly, the machines wait, and the page says so.
for (const [sign, is, red] of [
  [undefined, "4 at 50%, 100%", []],
  ["=", "4 at 100%, 50%", ["The efficiency is only 50%. Not enough comes in."]],
]) {
  const f = make({ m: [MINE, { limit: 1, clock: 1 }], a: [SMELTER, sign ? { clock: 1, signs: { clock: sign } } : {}], c: [STORAGE] }, [`m a ${ORE}`, `a c ${INGOT}`]);
  f.lock("a");
  f.at("m").clock = 0.5;
  f.now();
  same(`rule 3: less, if too little comes in (${sign ?? "<"})`, [f.is("a"), f.red("a")], [is, red]);
}
// Rule 3. An output that the person set stays in force, and the page says if it is not possible.
{
  const f = make({ m: [MINE, { limit: 1, clock: 1 }], a: [SMELTER, { output: { item: INGOT, rate: 120 }, signs: { output: "=" } }] }, [`m a ${ORE}`]);
  f.lock("a");
  f.at("m").clock = 0.5;
  f.now();
  same(
    "rule 3: an output of exactly 120 that gets only 60",
    [f.is("a"), f.problems()],
    ["4 at 50%, 100%", ["Smelter: Iron Ingot makes only 60 of 120 Iron Ingot/min, because Iron Ore Mine is limited to 1 node at 50%."]],
  );
}

// Rule 4. A lock never makes the plan ask for more. Machines without a number after a locked one are as large as without the lock.
{
  const f = make({ m: [MINE], a: [SMELTER] }, [`m a ${ORE}`]);
  f.lock("m");
  same("rule 4: one smelter after a locked mine", [f.is("m"), f.is("a")], ["1 at 25%, 100%", "1 at 100%, 100%"]);
  f.lock("a");
  same("rule 4: the same with both locked", [f.is("m"), f.is("a")], ["1 at 25%, 100%", "1 at 100%, 100%"]);
}
{
  // A second line without a number gets its one copy, and not all that the smelters can do.
  const f = make({ a: [SMELTER, { clock: 1 }], x: [PLATES, { output: { item: PLATE, rate: 30 } }], y: [RODS], c: [STORAGE] }, [`a x ${INGOT}`]);
  f.lock("a");
  same("two smelters for 30 plates", f.is("a"), "2 at 75%, 100%");
  for (const l of [`a y ${INGOT}`, `a c ${INGOT}`]) connect(f.plan, sources, f.at("a"), f.at(l.split(" ")[1]), INGOT);
  f.now();
  same("rule 4: one constructor for rods, and nothing for the container", [f.is("a"), f.is("y"), f.to("c")], ["2 at 100%, 100%", "1 at 100%, 100%", 0]);
}
// Rules 4 and 5 for many plans: without a container or a sink, a lock on one place, or on all of them, changes no count, no clock speed and no rate.
// With one, the locked machines fill it: nothing does less, no count changes, and no problem comes.
{
  let seed = 1,
    bad = 0,
    tried = 0;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    pick = (list) => list[Math.floor(random() * list.length)],
    sign = (key) => pick([{}, {}, { signs: { [key]: pick(["<", "=", ">"]) } }]),
    numbers = (item, ...rates) =>
      pick([
        {},
        {},
        { limit: pick([1, 2, 3]), ...sign("limit") },
        { limit: pick([1, 2, 3]), clock: pick([0.5, 1, 2]), ...sign("clock") },
        { clock: pick([0.5, 1, 2]), ...sign("clock") },
        { output: { item, rate: pick(rates) }, ...sign("output") },
        { output: { item, rate: pick(rates) }, limit: pick([1, 2]), ...sign("output") },
      ]);
  for (let n = 0; n < 500; n++) {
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
    add(0.5, "s", pick([STORAGE, STORAGE, SINK]), {}, "a", INGOT);
    add(0.3, "t", STORAGE, pick([{}, { asks: new ItemMap([[PLATE, 5]]) }]), "x", PLATE);
    const ids = Object.keys(places);
    for (const some of [ids, ...ids.map((id) => [id])]) {
      const f = make(Object.fromEntries(Object.entries(places).map(([id, [source, more]]) => [id, [source, more && clone(more)]])), links),
        before = f.all();
      // Where something is not possible, the limits can share it in another way.
      if (f.problems().length || ids.some((id) => f.red(id).length)) continue;
      tried++;
      f.lock(...some);
      const now = [f.all(), ...f.problems(), ...ids.flatMap(f.red)].join("; "),
        // Each place as its id, its count, its clock speed and how much it does.
        does = (text) => text.split("; ").filter((t) => t.includes(" at ")).map((t) => t.replace(/ at |%?, (gets )?/g, " ").split(" ")), // prettier-ignore
        was = does(before),
        fills = ids.includes("s") || ids.includes("t"),
        // What must work at a clock speed of exactly or at least makes whole copies, and more of them can be too much.
        whole = ids.some((id) => ["=", ">"].includes(places[id][1].signs?.clock)),
        fine = fills
          ? (whole || (!f.problems().length && !ids.some((id) => f.red(id).length))) &&
            does(f.all()).every(([id, count, , run], i) => "st".includes(id) || (+run >= +was[i][3] - 0.005 && (!some.includes(id) || count === was[i][1])))
          : now === before;
      if (!fine && !bad++) same(`rule 5: a lock on ${some} in ${JSON.stringify(places)} ${links}`, now, before);
    }
  }
  check(!bad, `rule 5: a lock changes ${bad} of ${tried} plans`);
  check(tried > 900, `only ${tried} plans had enough`);
}

// Rule 9. Where a built machine makes too little for all that take from it, its belts part as at a splitter in the game: each machine gets the same,
// until it has enough. A container or a sink gets what is left, because a Smart Splitter with Overflow is there.
same("share: two that want more get the same", share(100, [80, 80]), [50, 50]);
same("share: one that has enough leaves the rest", share(100, [20, 90]), [20, 80]);
same("share: and the others part the rest", share(100, [20, 90, 90]), [20, 40, 40]);
same("share: enough for all", share(100, [20, 30]), [20, 30]);
same("share: all of what has no end", share(Infinity, [20, Infinity]), [20, Infinity]);
same("share: the first turn takes what it wants, and the next one parts the rest", share(100, [30, 90, 90], [0, 1, 1]), [30, 35, 35]);
same("share: nothing is left for the next turn", share(100, [60, 90, 10], [0, 0, 1]), [50, 50, 0]);
{
  // A maker with two inputs takes them as its recipe says: too little of one leaves the other for those beside it.
  const [x, y, z, w] = [ORE, INGOT, PLATE, ROD],
    net = { a: [[x, 100]], b: [[y, 100]], both: [[x, -1], [y, -1], [z, 1]], other: [[y, -1], [w, 1]] }, // prettier-ignore
    { runs, flows, short } = settle(
      Object.entries(net).map(([id, n]) => ({ id, net: new ItemMap(n), most: { a: 0.3, b: 1, both: 50, other: 80 }[id] })),
      [
        { id: "ax", from: "a", to: "both", item: x },
        { id: "by", from: "b", to: "both", item: y },
        { id: "bo", from: "b", to: "other", item: y },
      ],
      [
        { from: "both", item: z, takes: Infinity },
        { from: "other", item: w, takes: Infinity },
      ],
    ),
    round = (all) => Object.fromEntries(Object.entries(all).map(([id, v]) => [id, +v.toFixed(4)]));
  // a makes 30 of x and b makes 100 of y. both could take 50 of each, but gets only 30 of x, thus it takes 30 of y. That leaves 70 for other,
  // which wants 80.
  same("settle: two inputs", [round(runs), round(flows), short], [{ a: 0.3, b: 1, both: 30, other: 70 }, { ax: 30, by: 30, bo: 70 }, ["ax", "bo"]]);
}
const BUILT = { limit: 2, clock: 1 },
  /** Lock all, and say what each of some gets. */
  gets = (places, links, ids, locked = Object.keys(places)) => {
    const f = make(places, links);
    f.lock(...locked);
    return [ids.map(f.to), f.problems()];
  },
  STORES = { cx: [STORAGE, {}], cy: [STORAGE, {}] },
  TO_STORES = [`x cx ${PLATE}`, `y cy ${ROD}`];
// Two smelters make 60/min. Plates and rods could each take 60/min.
same(
  "rule 9: two that want more get the same",
  gets({ a: [SMELTER, BUILT], x: [PLATES, BUILT], y: [RODS, { limit: 4, clock: 1 }], ...STORES }, [`a x ${INGOT}`, `a y ${INGOT}`, ...TO_STORES], ["x", "y"]),
  [[30, 30], []],
);
// One constructor for rods takes only 15/min, and the plates get the rest.
same(
  "rule 9: one that has enough leaves the rest",
  gets({ a: [SMELTER, BUILT], x: [PLATES, BUILT], y: [RODS, { limit: 1, clock: 1 }], ...STORES }, [`a x ${INGOT}`, `a y ${INGOT}`, ...TO_STORES], ["x", "y"]),
  [[45, 15], []],
);
same(
  "rule 9: a container gets what the machines leave",
  gets({ a: [SMELTER, BUILT], x: [PLATES, { limit: 1, clock: 1 }], c: [STORAGE, {}], ...STORES }, [`a x ${INGOT}`, `a c ${INGOT}`, `x cx ${PLATE}`], ["x", "c"]),
  [[30, 30], []],
);
same(
  "rule 9: and nothing if they leave nothing, also with a rate of at least, and the page says so",
  gets(
    { a: [SMELTER, BUILT], x: [PLATES, BUILT], c: [STORAGE, { asks: new ItemMap([[INGOT, 5]]), signs: { [`asks ${INGOT}`]: ">" } }], ...STORES },
    [`a x ${INGOT}`, `a c ${INGOT}`, `x cx ${PLATE}`],
    ["x", "c"],
  ),
  [[60, 0], ["Storage Container gets only 0 of 5/min of Iron Ingot, because Smelter: Iron Ingot makes too little for all that take from it."]],
);
// What is not locked is planned, and takes part as a machine that wants its planned size: 15/min for 10/min of plates, and 21/min for 14/min.
for (const [plates, x, problems] of [
  [10, 15, []],
  [14, 15, ["Constructor: Iron Plate makes only 10 of 14 Iron Plate/min, because Smelter: Iron Ingot makes too little for all that take from it."]],
])
  same(
    `rule 9: a planned machine for ${plates}/min beside a built one`,
    gets(
      { a: [SMELTER, { limit: 1, clock: 1 }], x: [PLATES, { output: { item: PLATE, rate: plates } }], y: [RODS, BUILT], cy: [STORAGE, {}] },
      [`a x ${INGOT}`, `a y ${INGOT}`, `y cy ${ROD}`],
      ["x", "y"],
      ["a", "y"],
    ),
    [[x, 15], problems],
  );
{
  // 90/min of ingots for plates, for rods that become screws, and for rods for a container. The assembler takes 3 plates for 6 screws, thus its rods
  // need a third of what its plates need. The plates and the other rods want more, and get the same: 2 × 38.57 + 12.86 = 90.
  const line = { s: [SMELTER, { limit: 3, clock: 1 }], pl: [PLATES, { limit: 3, clock: 1 }], r: [RODS, { limit: 4, clock: 1 }], sc: [SCREWS, { limit: 6, clock: 1 }], a: [REINFORCERS, BUILT], c: [STORAGE, {}] }, // prettier-ignore
    links = [`s pl ${INGOT}`, `s r ${INGOT}`, `r sc ${ROD}`, `pl a ${PLATE}`, `sc a ${SCREW}`, `a c ${REINFORCED}`];
  same("rule 9: two inputs, and nothing beside them", gets(line, links, ["pl", "r", "c"]), [[67.5, 22.5, 7.5], []]);
  same(
    "rule 9: two inputs, and rods beside them that want more",
    gets({ ...line, y: [RODS, { limit: 4, clock: 1 }], cy: [STORAGE, {}] }, [...links, `s y ${INGOT}`, `y cy ${ROD}`], ["pl", "r", "y", "c"]),
    [[38.57, 12.86, 38.57, 4.29], []],
  );
}
// Rule 9, with the mergers and splitters of the person. Each gives and takes as in the game: a Splitter gives each output the same, until one has
// enough, also to a container. An Overflow output of a Smart Splitter gets only what the others do not take. A merger takes the same from each
// input, until one has no more, and a Priority Merger first takes all from the input with the highest priority.
{
  const ONE = { limit: 1, clock: 1 },
    MANY = { limit: 8, clock: 1 },
    /** The machines locked, and what each of some gets. The connections in overflow leave the Smart Splitter s at its Overflow output. */
    through = (places, links, ids, overflow = []) => {
      const f = make(places, links);
      if (overflow.length) setRule(f.plan, sources, f.at("s"), "right", "overflow", true);
      for (const l of overflow) {
        const [from, to, item] = l.split(" "),
          wrong = connect(f.plan, sources, f.at(from), f.at(to), Item.of(item), { from: sources.get(SMART).piece.ports.find((q) => q.id === portOf("right")) });
        if (wrong) throw new Error(wrong);
      }
      f.now();
      f.lock(...Object.keys(places));
      return [ids.map(f.to), f.problems()];
    },
    from = (kind) => ({ a: [SMELTER, BUILT], s: [kind, {}] });
  same(
    "rule 9: a Splitter gives two machines the same",
    through({ ...from(SPLITTER), x: [PLATES, BUILT], y: [RODS, MANY], ...STORES }, [`a s ${INGOT}`, `s x ${INGOT}`, `s y ${INGOT}`, ...TO_STORES], ["x", "y"]),
    [[30, 30], []],
  );
  same(
    "rule 9: and a container as much as a machine",
    through({ ...from(SPLITTER), x: [PLATES, BUILT], c: [STORAGE, {}], ...STORES }, [`a s ${INGOT}`, `s x ${INGOT}`, `s c ${INGOT}`, `x cx ${PLATE}`], ["x", "c"]),
    [[30, 30], []],
  );
  same(
    "rule 9: the container gets more if the machine has enough",
    through({ ...from(SPLITTER), x: [PLATES, { limit: 1, clock: 0.5 }], c: [STORAGE, {}], ...STORES }, [`a s ${INGOT}`, `s x ${INGOT}`, `s c ${INGOT}`, `x cx ${PLATE}`], ["x", "c"]), // prettier-ignore
    [[15, 45], []],
  );
  same(
    "rule 9: Overflow to a machine gets nothing while the other output takes all",
    through({ ...from(SMART), x: [PLATES, BUILT], y: [RODS, MANY], ...STORES }, [`a s ${INGOT}`, `s x ${INGOT}`, ...TO_STORES], ["x", "y"], [`s y ${INGOT}`]),
    [[60, 0], []],
  );
  same(
    "rule 9: and what that one leaves",
    through({ ...from(SMART), x: [PLATES, ONE], y: [RODS, MANY], ...STORES }, [`a s ${INGOT}`, `s x ${INGOT}`, ...TO_STORES], ["x", "y"], [`s y ${INGOT}`]),
    [[30, 30], []],
  );
  same(
    "rule 9: Overflow to a container keeps the smelters at work",
    through({ ...from(SMART), x: [PLATES, ONE], c: [STORAGE, {}], ...STORES }, [`a s ${INGOT}`, `s x ${INGOT}`, `x cx ${PLATE}`], ["x", "c"], [`s c ${INGOT}`]),
    [[30, 30], []],
  );
  // Four smelters make 120/min. The first splitter gives half to the plates, and the second one parts the other half.
  same(
    "rule 9: two Splitters in a row give a half and two quarters",
    through(
      { a: [SMELTER, { limit: 4, clock: 1 }], s: [SPLITTER, {}], t: [SPLITTER, {}], x: [PLATES, MANY], y: [RODS, MANY], z: [RODS, MANY], cz: [STORAGE, {}], ...STORES },
      [`a s ${INGOT}`, `s x ${INGOT}`, `s t ${INGOT}`, `t y ${INGOT}`, `t z ${INGOT}`, ...TO_STORES, `z cz ${ROD}`],
      ["x", "y", "z"],
    ),
    [[60, 30, 30], []],
  );
  // Two smelters and one more at a merger, for plates that take 45/min.
  for (const [kind, high, a, b] of [
    [MERGER, undefined, 22.5, 22.5],
    [PRIORITY, "b", 15, 30],
    [PRIORITY, "a", 45, 0],
  ]) {
    const f = make({ a: [SMELTER, BUILT], b: [SMELTER, ONE], m: [kind, {}], x: [PLATES, { limit: 2, clock: 0.75 }], cx: [STORAGE, {}] }, [
      `a m ${INGOT}`,
      `b m ${INGOT}`,
      `m x ${INGOT}`,
      `x cx ${PLATE}`,
    ]);
    if (high) setPriority(f.at("m"), INPUTS.find((q) => portOfInput(q.side) === f.plan.links.find((l) => l.from === high).toPort).side, 2); // prettier-ignore
    f.now();
    f.lock("a", "b", "x");
    same(`rule 9: a ${kind}${high ? ` with ${high} first` : ""}`, [f.gives("a"), f.gives("b"), f.to("x"), f.problems()], [a, b, 45, []]);
  }
}
// Rule 9, with any tree of splitters after built smelters. What each end gets is known without the page: a splitter can take what its ends take
// together, and it gives each usual output the same, until one has enough. Overflow gets what those leave.
{
  let seed = Number(process.env.SEED ?? 1);
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    pick = (all) => all[Math.floor(random() * all.length)],
    sum = (all) => all.reduce((a, b) => a + b, 0),
    port = (side) => sources.get(SMART).piece.ports.find((q) => q.id === portOf(side));
  let trees = 0;
  for (let n = 0; n < Number(process.env.COUNT ?? 250); n++) {
    const places = {},
      joins = [],
      rules = [],
      /** A splitter with two or three ends, or an end: machines that take so much, or a container. */
      grow = (depth) => {
        const id = `n${Object.keys(places).length}`,
          kind = pick(depth < 2 ? [SPLITTER, SMART, SPLITTER, SMART, PLATES, RODS, STORAGE] : [PLATES, RODS, STORAGE]);
        if (kind === STORAGE) return (places[id] = [STORAGE, {}]) && { id, takes: Infinity };
        if (kind === PLATES || kind === RODS) {
          const numbers = { limit: 1 + Math.floor(random() * 4), clock: pick([0.25, 0.5, 1]) };
          places[id] = [kind, numbers];
          places[`c${id}`] = [STORAGE, {}];
          joins.push([id, `c${id}`, kind === PLATES ? PLATE : ROD]);
          return { id, takes: numbers.limit * numbers.clock * (kind === PLATES ? 30 : 15) };
        }
        places[id] = [kind, {}];
        const sides = kind === SMART ? ["left", "center", "right"].slice(0, 2 + Math.floor(random() * 2)) : Array(2 + Math.floor(random() * 2)).fill(),
          // The last output of a Smart Splitter is Overflow, two times of three.
          overflow = kind === SMART && random() < 0.67 ? sides.at(-1) : undefined,
          ends = sides.map((side) => ({ ...grow(depth + 1), side, last: !!side && side === overflow }));
        if (overflow) rules.push([id, overflow]);
        for (const end of ends) joins.push([id, end.id, INGOT, end.side]);
        return { id, ends, overflow, takes: sum(ends.map((q) => q.takes)) };
      },
      root = grow(0);
    if (!root.ends) continue;
    trees++;
    const smelters = 1 + Math.floor(random() * 6),
      f = make({ a: [SMELTER, { limit: smelters, clock: 1 }], ...places }, []),
      wanted = {},
      /** What comes to a splitter goes on to its ends, and what comes to an end is what it gets. */
      give = (node, rate) => {
        if (!node.ends) return void (wanted[node.id] = +rate.toFixed(2));
        share(rate, node.ends.map((q) => q.takes), node.ends.map((q) => +q.last)).forEach((part, i) => give(node.ends[i], part)); // prettier-ignore
      };
    for (const [id, side] of rules) setRule(f.plan, sources, f.at(id), side, "overflow", true);
    for (const [from, to, item, side] of [["a", root.id, INGOT], ...joins.reverse()]) {
      const wrong = connect(f.plan, sources, f.at(from), f.at(to), item, side ? { from: port(side) } : {});
      if (wrong) throw new Error(`tree ${n}: ${wrong}`);
    }
    f.now();
    f.lock(...f.plan.places.map((p) => p.id));
    give(root, Math.min(30 * smelters, root.takes));
    const got = Object.fromEntries(Object.keys(wanted).map((id) => [id, f.to(id)]));
    check(
      Object.keys(wanted).every((id) => Math.abs(wanted[id] - got[id]) < 0.02),
      `rule 9, tree ${n} after ${smelters} smelters: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}, ${JSON.stringify(root)}`,
    );
  }
  check(trees > 100 || process.env.COUNT, `only ${trees} trees of splitters`);
}

// Rule 7. Machines, blueprints and mines can be locked. A sink, a container, a depot and a Space Elevator have no machines to lock.
{
  const f = make({ a: [PLATES], k: [STORAGE, { asks: new ItemMap([[PLATE, 20]]) }], s: [SINK, { points: 6 }], d: [DEPOT], b: [PLATINGS], e: [ELEVATOR, { minutes: 50 }] }, [
      `a k ${PLATE}`,
      `a s ${PLATE}`,
      `k d ${PLATE}`,
      `b e ${PLATING}`,
    ]),
    before = f.all();
  f.lock("k", "s", "d", "e");
  same(
    "rule 7: nothing is locked",
    f.plan.places.map((p) => !!p.lock),
    Array(6).fill(false),
  );
  f.lock("a", "b");
  same("rule 7: the machines before them are locked, and the same comes to them", [f.plan.places.filter((p) => p.lock).map((p) => p.id), f.all()], [["a", "b"], before]);
}
// Rule 7. An outpost locks all in it that works. What is on standby has no numbers to lock.
{
  const f = make(
    { m: [MINE], a: [SMELTER, { in: "o", output: { item: INGOT, rate: 45 } }], b: [SMELTER, { in: "o", standby: true }] },
    [`m a ${ORE}`, `m b ${ORE}`],
    [{ id: "o", name: "O" }],
  );
  f.lock("o");
  same("rule 7: only what works", f.plan.places.map((p) => !!p.lock), [false, true, false]); // prettier-ignore
  same("rule 2: its output stays", f.at("a").output, { item: INGOT, rate: 45 });
}

// Files. A file that somebody changed by hand.
{
  const f = make({ a: [SMELTER], x: [PLATES, { output: { item: PLATE, rate: 50 } }] }, [`a x ${INGOT}`]),
    read = (lock) => readPlan(JSON.stringify({ composer: 1, ...f.plan, places: f.plan.places.map((p) => (p.id === "a" ? { ...p, lock } : p)) }));
  same("bad numbers", [read(3).places[0].lock, read({ clock: "x", limit: 2, x: 5 }).places[0].lock], [undefined, { limit: 2 }]);
}
finish("A lock keeps the count of now and what the person set, and the machines run as in the game.");
