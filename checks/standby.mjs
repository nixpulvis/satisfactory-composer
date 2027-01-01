// What is on standby: it makes nothing and takes nothing, its connections stay, and the rest of the plan works as the game does around it.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { readPlan } from "../src/mend.ts";
import { copyOf } from "../src/outposts.ts";
import { connect, fill, giveWork, newId, work } from "../src/plan.ts";
import { lock } from "../src/lock.ts";
import { elevatorKey, elevatorSource } from "../src/elevator.ts";
import { copied } from "../src/saved.ts";
import { asksOf, DEPOT, MERGER, SINK, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { junctionSource } from "../src/junctions.ts";
import { check, finish } from "./looks.mjs";

const ORE = Item.of("Desc_OreIron"),
  INGOT = Item.of("Desc_IronIngot"),
  PLATE = Item.of("Desc_IronPlate"),
  PLATING = Item.of("Desc_SpaceElevatorPart_1"),
  ELEVATOR = elevatorKey(1),
  MINE = mineKey(ORE),
  SMELTER = "machine:Recipe_IngotIron",
  PLATES = "machine:Recipe_IronPlate",
  ITEM = { [MINE]: ORE, [SMELTER]: INGOT, [PLATES]: PLATE },
  sources = new Map([
    [MINE, mineSource(MINE)],
    [SMELTER, machineSource(SMELTER)],
    [PLATES, machineSource(PLATES)],
    [SINK, sinkSource()],
    [STORAGE, storageSource(STORAGE)],
    [DEPOT, storageSource(DEPOT)],
    [MERGER, junctionSource(MERGER)],
    [ELEVATOR, elevatorSource(ELEVATOR)],
  ]),
  near = (a, b) => Math.abs((a ?? 0) - b) < 1e-3;

/** places has the source of each one, with more about it. lines are "a > b item". */
function plan(places, lines, outposts) {
  const p = {
      places: Object.entries(places).map(([id, [source, more]], i) => ({ id, source, at: [100 * i, 0, 0], turns: 0, ...more })),
      links: [],
      ...(outposts && { outposts }),
    },
    at = (id) => p.places.find((q) => q.id === id);
  for (const line of lines) {
    const [a, b, item] = line.split(/ > | /),
      wrong = connect(p, sources, at(a), at(b), item ? Item.of(item) : ITEM[at(a).source]);
    check(!wrong, `${line}: ${wrong}`);
  }
  giveWork(p, sources);
  return p;
}
/** Solve it, and compare how many machines run. */
function runs(name, p, wish, problem) {
  const r = work(p, sources),
    texts = r.problems.filter((q) => !q.tight).map((q) => q.text);
  for (const [id, n] of Object.entries(wish)) check(near(r.runs[id], n), `${name}: ${id} runs ${r.runs[id]}, not ${n}`);
  check(problem ? texts.some((t) => problem.test(t)) : !texts.length, `${name}: the problems are ${JSON.stringify(texts)}`);
  return r;
}
/** How many machines of one run while nothing is on standby. */
function whileOn(p, id) {
  const on = copied(p);
  for (const q of [...on.places, ...(on.outposts ?? [])]) delete q.standby;
  giveWork(on, sources);
  return work(on, sources).runs[id];
}
const off = { standby: true },
  rate = (item, n) => ({ output: { item, rate: n } });

// One of two smelters: the other one does all of the work.
const two = (more, end) => plan({ m: [MINE], a: [SMELTER, more], b: [SMELTER], c: [PLATES, end] }, ["m > a", "m > b", "a > c", "b > c"]);
runs("one of two", two(off, rate(PLATE, 40)), { a: 0, b: 2, c: 2 });
// Without another one, the machines after it stop, and so do those before it.
const line = (a, c, m) => plan({ m: [MINE, m], a: [SMELTER, a], c: [PLATES, c] }, ["m > a", "a > c"]);
runs("the line", line(), { a: 1, c: 1 });
runs("in the middle", line(off), { m: 0, a: 0, c: 0 });
runs("in the middle, with a rate at the end", line(off, rate(PLATE, 40)), { m: 0, a: 0, c: 0 }, /makes only 0 of 40 Iron Plate\/min, because .* is on standby\.$/);
runs("the end", line({}, off), { m: 0, a: 0, c: 0 });
// Its own numbers count for nothing while it is on standby, and they stay.
for (const more of [{ limit: 3 }, { clock: 2 }, rate(PLATE, 90), { limit: 3, clock: 2, ...rate(PLATE, 90) }]) {
  const name = `with ${JSON.stringify(more)}`,
    r = runs(name, line({}, { ...more, ...off }), { m: 0, a: 0, c: 0 });
  check(r.copies.c.copies === 0 && r.power === 0, `${name}: it has ${r.copies.c.copies} copies and ${r.power} MW`);
}
runs("a clock speed on standby does not size the rest", two({ clock: 2.5, ...off }), { a: 0, b: 1, c: 1 });
{
  // Off it again, all is as before.
  const p = line({}, rate(PLATE, 40)),
    a = p.places[1],
    before = JSON.stringify(work(p, sources));
  a.standby = true;
  giveWork(p, sources);
  check(JSON.stringify(work(p, sources)) !== before, "standby changes nothing");
  delete a.standby;
  giveWork(p, sources);
  check(JSON.stringify(work(p, sources)) === before, "off standby, the plan is another one");
}
{
  // The others share what it brings to a mix.
  const p = two({}, rate(PLATE, 40)),
    into = (id) => p.links.find((l) => l.from === id).id;
  p.places[3].mix = new ItemMap([[INGOT, { [into("a")]: 0.5, [into("b")]: 0.5 }]]);
  runs("a mix", p, { a: 1, b: 1, c: 2 });
  p.places[1].standby = true;
  giveWork(p, sources);
  runs("a mix with one on standby", p, { a: 0, b: 2, c: 2 });
  check(p.places[3].mix.get(INGOT)[into("a")] === 0.5, "the mix forgets its shares");
}
// A sink on standby takes nothing, thus the belt before it is full.
const sunk = (a, k) => plan({ m: [MINE], a: [SMELTER, a], k: [SINK, k] }, ["m > a", "a > k"]);
runs("a sink", sunk(), { a: 1 });
for (const a of [{}, rate(INGOT, 90)])
  for (const k of [{}, { points: 100 }, { asks: new ItemMap([[INGOT, 60]]) }]) {
    const r = runs(`a sink on standby with ${JSON.stringify([a, k])}`, sunk(a, { ...k, ...off }), { m: 0, a: 0 });
    check(r.power === 0, `a sink on standby needs ${r.power} MW`);
  }
{
  const beside = (k) => plan({ m: [MINE], a: [SMELTER, rate(INGOT, 90)], c: [PLATES, rate(PLATE, 20)], k: [SINK, k] }, ["m > a", "a > c", "a > k"]);
  runs("a sink beside another user", beside(), { a: 3, c: 1 });
  runs("a sink on standby beside another user", beside(off), { a: 1, c: 1 });
}
// The Space Elevator too, with its own numbers and in an outpost. They stay, and count again when it works.
{
  const ASSEMBLER = "machine:Recipe_SpaceElevatorPart_1";
  sources.set(ASSEMBLER, machineSource(ASSEMBLER));
  for (const more of [{}, { minutes: 5 }, { minutes: 5, signs: { minutes: ">" } }, { asks: new ItemMap([[PLATING, 10]]) }])
    for (const outposts of [undefined, [{ id: "o", name: "O", ...off }]]) {
      const name = `the Space Elevator with ${JSON.stringify([more, outposts])}`,
        standby = outposts ? { in: "o" } : off,
        p = plan({ a: [ASSEMBLER], e: [ELEVATOR, { ...more, ...standby }] }, [`a > e ${PLATING}`], outposts),
        kept = JSON.stringify(p.places[1]),
        r = runs(name, p, { a: 0 });
      check(!r.flows[p.links[0].id] && !asksOf(p, p.places[1]), `${name}: it takes ${r.flows[p.links[0].id]}`);
      check(r.power === 0 && JSON.stringify(p.places[1]) === kept, `${name}: ${r.power} MW, ${JSON.stringify(p.places[1])}`);
      if (outposts) delete outposts[0].standby;
      else delete p.places[1].standby;
      giveWork(p, sources);
      check(work(p, sources).runs.a > 0, `${name}: it does not work again`);
    }
  // A container beside it gets what the Space Elevator took: the machine goes no faster.
  const beside = plan({ a: [ASSEMBLER, { limit: 1, clock: 1 }], e: [ELEVATOR, { minutes: 50, ...off }], s: [STORAGE] }, [`a > e ${PLATING}`, `a > s ${PLATING}`]),
    r = runs("a container beside the Space Elevator", beside, { a: 0.5 });
  check(near(whileOn(beside, "a"), 0.5), `beside the Space Elevator, it runs ${whileOn(beside, "a")} while all is on`);
  check(r.flows[beside.links[1].id] > 0 && !r.flows[beside.links[0].id], `the container gets ${r.flows[beside.links[1].id]}`);
}
// What else takes the item gets it. As in the game, the mine goes no faster because the smelter stops: a container or a sink gets the 30/min that
// the smelter took. A rate still gets what it asks for.
for (const [name, store, take, most] of [
  ["a container", STORAGE, {}, 0.25],
  ["a sink", SINK, {}, 0.25],
  ["a container with a rate", STORAGE, { asks: new ItemMap([[ORE, 120]]) }, 1],
]) {
  const beside = (more, lines) => plan({ m: [MINE], a: [SMELTER, more], c: [PLATES, rate(PLATE, 40)], s: [store, take] }, ["m > s", ...lines]),
    alone = work(beside({}, []), sources).runs.m;
  check(alone > 0, `${name}: the mine alone runs ${alone}`);
  runs(`${name} beside one on standby`, plan({ m: [MINE], a: [SMELTER, off], s: [store, take] }, ["m > a", "m > s"]), { m: Math.min(alone, most), a: 0 });
  // Also if the line stops later: after another machine, or after a merger.
  runs(`${name} beside a line that stops`, plan({ m: [MINE], a: [SMELTER], c: [PLATES, off], s: [store, take] }, ["m > a", "a > c", "m > s"]), {
    m: Math.min(alone, most),
    a: 0,
    c: 0,
  });
  runs(`${name} beside a merger that stops`, plan({ m: [MINE], g: [MERGER], a: [SMELTER, off], s: [store, take] }, ["m > g", `g > a ${ORE}`, "m > s"]), {
    m: Math.min(alone, most),
    a: 0,
  });
}
// A container before it still fills up.
runs("a container before one on standby", plan({ m: [MINE], s: [STORAGE], a: [SMELTER, off] }, ["m > s", `s > a ${ORE}`]), { m: 1, a: 0 });
{
  // A machine with two products still says that the one for a machine on standby stops it.
  const PLASTIC = "machine:Recipe_Plastic",
    FUEL = "machine:Recipe_ResidualFuel",
    RESIDUE = Item.of("Desc_HeavyOilResidue");
  for (const key of [PLASTIC, FUEL]) sources.set(key, machineSource(key));
  const p = plan({ r: [PLASTIC], f: [FUEL, off], k: [STORAGE] }, [`r > f ${RESIDUE}`, "r > k Desc_Plastic"]);
  // It is as large as the machine on standby needs it.
  runs("a product for one on standby", p, { r: 6, f: 0 }, /of Heavy Oil Residue left over/);
  check(near(whileOn(p, "r"), 6), `a product for one on standby: it runs ${whileOn(p, "r")} while all is on`);
}
{
  // A machine goes no faster because the next one is on standby, and thus it takes nothing from the others: two smelters make 40/min, 30/min
  // for the plates and 10/min for the rods that the screws need. Without the screws, the rods go to the container, and the plates stay.
  const RODS = "machine:Recipe_IronRod",
    SCREWS = "machine:Recipe_Screw",
    ROD = Item.of("Desc_IronRod");
  for (const key of [RODS, SCREWS]) sources.set(key, machineSource(key));
  Object.assign(ITEM, { [RODS]: ROD, [SCREWS]: Item.of("Desc_IronScrew") });
  for (const locked of [[], ["a"], ["a", "r"], ["a", "r", "c"]]) {
    const p = plan({ m: [MINE], a: [SMELTER, { limit: 2, clock: 2 / 3 }], c: [PLATES], r: [RODS], w: [SCREWS, { limit: 1 }], k: [STORAGE] }, [
        "m > a",
        "a > c",
        "a > r",
        "r > w",
        "r > k",
        "c > k",
        "w > k",
      ]),
      at = (id) => p.places.find((q) => q.id === id),
      name = `screws on standby, with a lock on ${JSON.stringify(locked)}`,
      before = runs(`before ${name}`, p, { a: 4 / 3, c: 1, r: 2 / 3, w: 1 });
    for (const id of locked) lock(p, sources, before, at(id));
    runs(`a lock before ${name}`, p, { a: 4 / 3, c: 1, r: 2 / 3, w: 1 });
    at("w").standby = true;
    giveWork(p, sources);
    const r = runs(name, p, { m: 1 / 3, a: 4 / 3, c: 1, r: 2 / 3, w: 0 }),
      to = (a, b) => r.flows[p.links.find((l) => l.from === a && l.to === b).id] ?? 0;
    check(near(to("a", "c"), 30) && near(to("r", "k"), 10) && near(to("c", "k"), 20), `${name}: ${[to("a", "c"), to("r", "k"), to("c", "k")]}`);
  }
}
// An outpost has nothing to send then, and its rate is no problem.
runs(
  "the rate of an outpost before one on standby",
  plan({ m: [MINE, { in: "o", sends: new ItemMap([[ORE, "o"]]) }], a: [SMELTER, off] }, ["m > a"], [{ id: "o", name: "O", rates: { out: new ItemMap([[ORE, 60]]) } }]),
  { m: 0, a: 0 },
);
// What only waits at the input of an outpost on standby is not needed, also if it goes out of an outpost on the way there.
{
  const outposts = (o) => [
    { id: "o", name: "O", ...o },
    { id: "i", name: "I", in: "o" },
    { id: "s", name: "S" },
  ];
  for (const to of ["o", "i"])
    for (const more of [{}, { in: "s", sends: new ItemMap([[INGOT, "s"]]) }]) {
      const waits = (ids, o, lines = ["m > a"]) => plan({ m: [MINE], a: [SMELTER, { ...more, brings: new ItemMap([[INGOT, ids]]) }], c: [PLATES, off] }, lines, outposts(o)),
        name = `waiting at ${to} with ${JSON.stringify(more)}`;
      runs(name, waits([to]), { a: 1 });
      runs(`${name} on standby`, waits([to], off), { m: 0, a: 0 });
      runs(`${name} on standby, and at another one`, waits([to, "x"], off), { a: 1 });
      runs(`${name} on standby, beside a machine on standby`, waits([to], off, ["m > a", "a > c"]), { m: 0, a: 0 });
    }
}
{
  // The other product still stops a machine.
  const PLASTIC = "machine:Recipe_Plastic",
    RESIDUE = Item.of("Desc_HeavyOilResidue"),
    p = (o) =>
      plan(
        { r: [PLASTIC, { in: "s", sends: new ItemMap([[RESIDUE, "s"]]), brings: new ItemMap([[RESIDUE, ["o"]]]) }], k: [STORAGE] },
        ["r > k Desc_Plastic"],
        [
          { id: "o", name: "O", ...o },
          { id: "s", name: "S" },
        ],
      );
  runs("a product that waits", p(), { r: 1 });
  runs("a product that waits at one on standby", p(off), { r: 1 }, /of Heavy Oil Residue left over/);
}
// Containers, depots and mergers stop with the outpost around them, and by themselves they have no standby.
{
  const o = (more = off) => [
      { id: "o", name: "O", ...more },
      { id: "i", name: "I", in: "o" },
    ],
    past = (type, more) => plan({ m: [MINE], a: [SMELTER], s: [type, { in: "i", ...off }], c: [PLATES, rate(PLATE, 20)] }, ["m > a", `a > s`, `s > c ${INGOT}`], o(more));
  for (const type of [STORAGE, MERGER]) {
    runs(`past a ${type}`, past(type, {}), { a: 1, c: 1 });
    const r = runs(`past a ${type} on standby`, past(type), { m: 0, a: 0, c: 0 }, /makes only 0 of 20 Iron Plate\/min, because .* is on standby\.$/);
    check(Object.values(r.flows).every((v) => !v) && !Object.keys(r.needs.s ?? {}).length, `past a ${type} on standby: ${JSON.stringify([r.flows, r.needs])}`);
  }
  // With rates of their own, in a row, and with another user beside them.
  for (const more of [{}, { asks: new ItemMap([[INGOT, 30]]) }, { fills: new ItemMap([[INGOT, 15]]) }]) {
    const stores = (now, lines = []) =>
        plan(
          { m: [MINE], a: [SMELTER], s: [STORAGE, { in: "i", ...more }], d: [DEPOT, { in: "i" }], c: [PLATES, rate(PLATE, 20)] },
          ["m > a", "a > s", `s > d ${INGOT}`, ...lines],
          o(now),
        ),
      name = `a container and a depot with ${JSON.stringify(more)}`;
    check(work(stores({}), sources).runs.a > 0, `${name}: they get nothing without standby`);
    runs(`${name} on standby`, stores(), { m: 0, a: 0 });
    runs(`${name} on standby, beside another user`, stores(off, ["a > c"]), { a: 1, c: 1 });
  }
}
{
  // All in an outpost, also in the outposts in it.
  const outposts = [
      { id: "o", name: "O", standby: true },
      { id: "i", name: "I", in: "o" },
    ],
    p = plan({ m: [MINE, { in: "i" }], a: [SMELTER, { in: "o", ...off }], b: [SMELTER, { in: "o" }], c: [PLATES] }, ["m > a", "m > b", "a > c", "b > c"], outposts);
  runs("an outpost", p, { m: 0, a: 0, b: 0, c: 0 });
  delete outposts[0].standby;
  giveWork(p, sources);
  runs("an outpost that works again", p, { a: 0, b: 1, c: 1 });
  outposts[1].standby = true;
  giveWork(p, sources);
  runs("an outpost in another one", p, { m: 0, b: 0, c: 0 });
  // The rates at its edges are no problem then.
  const edge = (more) => plan({ m: [MINE], a: [SMELTER, { in: "o" }], k: [SINK, { in: "o" }] }, ["m > a", "a > k"], [{ id: "o", name: "O", ...off, ...more }]);
  for (const rates of [{ out: new ItemMap([[INGOT, 60]]) }, { in: new ItemMap([[ORE, 60]]) }]) runs(`an outpost with ${JSON.stringify(rates)}`, edge({ rates }), { m: 0, a: 0 });
  // An input rate goes to the sinks that work.
  const sinks = plan({ m: [MINE], k: [SINK, { in: "o" }], l: [SINK, { in: "o", ...off }] }, ["m > k", "m > l"], [{ id: "o", name: "O", rates: { in: new ItemMap([[ORE, 90]]) } }]);
  const r = runs("an input rate with one sink on standby", sinks, { l: 0 });
  check(near(r.flows[sinks.links[0].id], 90), `the sink that works gets ${r.flows[sinks.links[0].id]}, not 90`);
}
{
  // Add automatically does not count on a machine that is on standby.
  const p = plan({ a: [SMELTER, off], c: [PLATES] }, []);
  fill(p, sources, p.places[1], (item) => (item === INGOT ? sources.get(SMELTER) : undefined));
  check(p.places.length === 3 && p.links[0].from === newId(plan({ a: [SMELTER], c: [PLATES] }, []).places), `it adds ${JSON.stringify(p.links)}`);
}
{
  // It goes with the plan and with a copy, and a bad value goes away.
  const read = (standby) =>
    readPlan(JSON.stringify({ composer: 1, places: [{ id: "a", source: SMELTER, at: [0, 0, 0], turns: 0, standby }], links: [], outposts: [{ id: "o", name: "O", standby }] }));
  for (const v of [true, false, 1, "x", null]) {
    const { places, outposts } = read(v);
    check(
      [places[0], outposts[0]].every((q) => q.standby === (v === true ? true : undefined)),
      `standby ${JSON.stringify(v)} gives ${JSON.stringify([places, outposts])}`,
    );
  }
  check(copyOf(read(true), ["a"]).places[0].standby, "a copy works again");
}
finish("Standby: what is off makes and takes nothing, and the rest follows.");
