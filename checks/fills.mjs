// A container fills: it takes all that its belt brings, as in the game, and the machines before it work in full. One that is full takes in only what
// goes out again. The answers here are worked out without the page. For more random trees: COUNT=2000 SEED=2 node checks/fills.mjs
import { Item, ItemMap } from "satisfactory-engine/factory";
import { lock, lockable } from "../src/lock.ts";
import { machineSource } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { elevatorKey, elevatorSource } from "../src/elevator.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { junctionSource } from "../src/junctions.ts";
import { sendOverflow } from "../src/smart.ts";
import { canBeFull, DEPOT, INDUSTRIAL, MERGER, SINK, SPLITTER, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const ORE = Item.of("Desc_OreIron"),
  INGOT = Item.of("Desc_IronIngot"),
  PLATE = Item.of("Desc_IronPlate"),
  MINE = mineKey(ORE, "normal", "MinerMk2"),
  SMELTER = "machine:Recipe_IngotIron",
  PLATES = "machine:Recipe_IronPlate",
  sources = new Map([
    [MINE, mineSource(MINE)],
    ...[SMELTER, PLATES].map((k) => [k, machineSource(k)]),
    ...[STORAGE, INDUSTRIAL, DEPOT].map((k) => [k, storageSource(k)]),
    ...[MERGER, SPLITTER].map((k) => [k, junctionSource(k)]),
    [SINK, sinkSource()],
  ]),
  MAKES = { [MINE]: ORE, [SMELTER]: INGOT, [PLATES]: PLATE },
  FULL = { full: true },
  near = (a, b) => Math.abs(a - b) < 0.01 + 1e-4 * Math.abs(b),
  sum = (list) => list.reduce((a, b) => a + b, 0),
  /** Smelters that make this much, which is also what they take. */
  ingots = (rate) => ({ output: { item: INGOT, rate } });
/** places: by their ids, the source and the numbers. links: "from to". */
function plan(places, links, more = {}) {
  const p = { places: Object.entries(places).map(([id, [source, q]], i) => ({ id, source, at: [i * 100, 0, 0], turns: 0, ...q })), links: [], ...more },
    at = (id) => p.places.find((q) => q.id === id),
    itemOf = (q) => MAKES[q.source] ?? p.links.find((l) => l.to === q.id).item;
  for (const l of links) {
    const [a, b] = l.split(" "),
      wrong = connect(p, sources, at(a), at(b), itemOf(at(a)));
    if (wrong) throw new Error(`${l}: ${wrong}`);
  }
  giveWork(p, sources);
  return p;
}
const comes = (p, r, id) => sum(p.links.filter((l) => l.to === id).map((l) => r.flows[l.id] ?? 0)),
  rounded = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(2)])));
/** What comes to some places, and how many copies of others work. Then the same with a lock on all that can have one: a container is no reason for a change. */
function gives(name, p, wanted, runs = {}, text) {
  const look = (what, r) => {
    const now = Object.fromEntries(Object.keys(wanted).map((id) => [id, comes(p, r, id)])),
      copies = Object.fromEntries(Object.keys(runs).map((id) => [id, r.runs[id] ?? 0]));
    check(
      Object.keys(wanted).every((id) => near(now[id], wanted[id])),
      `${name}${what}: ${rounded(now)}, not ${rounded(wanted)}`,
    );
    check(
      Object.keys(runs).every((id) => near(copies[id], runs[id])),
      `${name}${what}: copies ${rounded(copies)}, not ${rounded(runs)}`,
    );
  };
  const r = work(p, sources),
    texts = r.problems.filter((q) => !q.tight).map((q) => q.text);
  look("", r);
  check(text ? texts.some((t) => text.test(t)) : !texts.length, `${name}: ${texts}`);
  for (const q of lockable(p, sources, r, p.places)) lock(p, sources, r, q);
  look(", locked", work(p, sources));
}

// A sink that gets only the overflow behind a container is no reason to make more, however many containers are before it.
for (const chain of [["c"], ["c", "e"]])
  for (const from of chain) {
    const last = chain.at(-1),
      places = { m: [MINE], s: [SMELTER], ...Object.fromEntries(chain.map((id) => [id, [STORAGE]])), u: [PLATES, { output: { item: PLATE, rate: 20 } }], k: [SINK] },
      p = plan(places, ["m s", "s c", ...(chain.length > 1 ? ["c e"] : []), `${last} u`]),
      at = (id) => p.places.find((q) => q.id === id),
      wrong = sendOverflow(p, sources, at(from), at("k"), [INGOT]);
    check(!wrong, `overflow behind ${from} of ${chain}: ${wrong}`);
    giveWork(p, sources);
    gives(`overflow behind ${from} of ${chain}`, p, { s: 30, c: 30, u: 30, k: 0 });
  }
// A mine without a count is as many as the page shows. A machine with at least takes all that these bring, and nothing else grows with it.
for (const [sign, q] of [
  ["count", { limit: 1, signs: { limit: ">" } }],
  ["clock", { clock: 1, signs: { clock: ">" } }],
])
  for (const end of [SINK, STORAGE]) {
    const line = (q) => plan({ m: [MINE], s: [SMELTER], u: [PLATES, q], k: [end] }, ["m s", "s u", "u k"]);
    gives(`a ${sign} of at least before ${end}`, line(q), { s: 120, u: 120, k: 80 }, { m: 1 });
    gives(`no number before ${end}`, line({}), { s: 30, u: 30, k: 20 }, { m: 0.25 });
    gives(`exactly one before ${end}`, line({ limit: 1 }), { s: 30, u: 30, k: 20 }, { m: 0.25 });
    gives(
      `a ${sign} of at least, with a mine at half its speed`,
      plan({ m: [MINE, { clock: 0.5 }], s: [SMELTER], u: [PLATES, q], k: [end] }, ["m s", "s u", "u k"]),
      { u: 60 },
      { m: 0.5 },
    );
    gives(
      `a ${sign} of at least beside a line without a number`,
      plan({ m: [MINE], s: [SMELTER], u: [PLATES, q], k: [end], t: [SMELTER] }, ["m s", "s u", "u k", "m t"]),
      { s: 90, u: 90, t: 30 },
      { m: 1 },
    );
    gives(`a ${sign} of at least for ${end} with a rate`, plan({ m: [MINE], s: [SMELTER], u: [PLATES, q], k: [end, { asks: new ItemMap([[PLATE, 40]]) }] }, ["m s", "s u", "u k"]), { k: 40 }, { m: 0.5 }); // prettier-ignore
  }
// When the storage is full, the sink behind the Smart Splitter gets all.
{
  const p = plan({ s: [SMELTER, ingots(30)], d: [DEPOT], k: [SINK] }, ["s d"], { upload: 240 }),
    at = (id) => p.places.find((q) => q.id === id);
  sendOverflow(p, sources, at("s"), at("k"), [INGOT]);
  giveWork(p, sources);
  const r = work(p, sources),
    into = (flows, id) => sum(p.links.filter((l) => l.to === id).map((l) => flows[l.id]));
  check(
    [into(r.flows, "d"), into(r.flows, "k"), into(r.full, "d"), into(r.full, "k")].map(Math.round).join() === "30,0,0,30",
    `a full depot before the overflow: ${JSON.stringify([r.flows, r.full])}`,
  );
}
// A mine makes 120/min.
const beside = (m, s, c, kind = STORAGE) => plan({ m: [MINE, m], s: [SMELTER, s], c: [kind, c] }, ["m s", "m c"]);
gives("a mine alone", plan({ m: [MINE], c: [STORAGE] }, ["m c"]), { c: 120 }, { m: 1 });
gives("two mines at 50%", plan({ m: [MINE, { limit: 2, clock: 0.5 }], c: [STORAGE] }, ["m c"]), { c: 120 }, { m: 1 });
gives("a full container takes nothing", plan({ m: [MINE], c: [STORAGE, FULL] }, ["m c"]), { c: 0 }, { m: 0 });
for (const kind of [STORAGE, INDUSTRIAL]) {
  gives(`${kind} beside a smelter`, beside({}, ingots(30), {}, kind), { s: 30, c: 90 }, { m: 1 });
  gives(`${kind} beside a smelter, and full`, beside({}, ingots(30), FULL, kind), { s: 30, c: 0 }, { m: 0.25 });
}
gives("as many mines as the smelters need, in full", beside({}, ingots(150), {}), { s: 150, c: 210 }, { m: 3 });
gives("two mines", beside({ limit: 2 }, ingots(30), {}), { s: 30, c: 210 }, { m: 2 });
gives("four mines at most", beside({ limit: 4, signs: { limit: "<" } }, ingots(150), {}), { s: 150, c: 210 }, { m: 3 });
gives("a clock speed of the person", beside({ clock: 0.5 }, ingots(30), {}), { s: 30, c: 30 }, { m: 0.5 });
// An output or a rate of its own says how much comes.
gives("an output of the mine", beside({ output: { item: ORE, rate: 70 } }, ingots(30), {}), { s: 30, c: 40 });
gives("a rate of the container", beside({}, ingots(30), { asks: new ItemMap([[ORE, 20]]) }), { s: 30, c: 20 });
gives("a rate to fill it", beside({}, ingots(30), { fills: new ItemMap([[ORE, 20]]) }), { s: 30, c: 20 });
// At least is that much, and then all that the game would bring.
gives("a rate of at least", beside({}, ingots(30), { asks: new ItemMap([[ORE, 20]]), signs: { [`asks ${ORE}`]: ">" } }), { s: 30, c: 90 });
// A sink takes as much as each connection beside it, as at a splitter.
gives("a sink", beside({}, ingots(30), {}, SINK), { s: 30, c: 30 }, { m: 0.5 });
// What is full ignores a rate to fill it, and a rate of its own is only the most that comes.
gives("full, with a rate to fill it", beside({}, ingots(30), { ...FULL, fills: new ItemMap([[ORE, 20]]) }), { s: 30, c: 0 });
gives("full, with a rate", beside({}, ingots(30), { ...FULL, asks: new ItemMap([[ORE, 20]]) }), { s: 30, c: 0 });
// Between two machines: what stays is what the next one leaves. Full: what comes in goes out.
const between = (c, more = {}, links = []) => plan({ m: [MINE], c: [STORAGE, c], s: [SMELTER, ingots(30)], ...more }, ["m c", "c s", ...links]);
gives("between two machines", between({}), { c: 120, s: 30 }, { m: 1 });
gives("between two machines, and full", between(FULL), { c: 30, s: 30 }, { m: 0.25 });
gives("full, with a sink after it", between(FULL, { k: [SINK] }, ["c k"]), { c: 60, s: 30, k: 30 }, { m: 0.5 });
gives("full before one that fills", between(FULL, { d: [STORAGE] }, ["c d"]), { c: 120, s: 30, d: 90 }, { m: 1 });
gives("full before one that is full", between(FULL, { d: [STORAGE, FULL] }, ["c d"]), { c: 30, s: 30, d: 0 }, { m: 0.25 });
gives("full before one on standby", plan({ m: [MINE], c: [STORAGE, FULL], s: [SMELTER, { standby: true }] }, ["m c", "c s"]), { c: 0, s: 0 }, { m: 0 });
// At a splitter of the person, each output gets the same.
const parted = (rate, c, kind = STORAGE) => plan({ m: [MINE], j: [SPLITTER], s: [SMELTER, ingots(rate)], c: [kind, c] }, ["m j", "j s", "j c"]);
gives("a splitter", parted(30, {}), { s: 30, c: 90 }, { m: 1 });
gives("a splitter, where the container needs as much as the smelters", parted(90, {}), { s: 90, c: 150 }, { m: 2 });
gives("a splitter, and full", parted(90, FULL), { s: 90, c: 0 }, { m: 0.75 });
gives("a splitter and a sink", parted(30, {}, SINK), { s: 30, c: 30 }, { m: 0.5 });
gives(
  "a splitter after one mine",
  plan({ m: [MINE, { limit: 1, clock: 1 }], j: [SPLITTER], s: [SMELTER, ingots(90)], c: [STORAGE] }, ["m j", "j s", "j c"]),
  { s: 60, c: 60 },
  { m: 1 },
  /Storage Container takes too much, so Smelter: Iron Ingot does not get its 90\/min\./,
);
// A Dimensional Depot takes what it uploads, here 15/min for all its items, and the machines before it make that too. It is not in the way of more.
gives("a depot alone", plan({ m: [MINE], d: [DEPOT] }, ["m d"]), { d: 15 }, { m: 0.125 });
gives("a depot beside a smelter", beside({}, ingots(30), {}, DEPOT), { s: 30, c: 15 }, { m: 0.375 });
gives("a full depot", beside({}, ingots(30), FULL, DEPOT), { s: 30, c: 0 }, { m: 0.25 });
gives("a full depot with a rate", beside({}, ingots(30), { ...FULL, asks: new ItemMap([[ORE, 5]]) }, DEPOT), { s: 30, c: 0 }, { m: 0.25 });
gives("a depot with a rate", beside({}, ingots(30), { asks: new ItemMap([[ORE, 5]]) }, DEPOT), { s: 30, c: 5 });
gives("a depot with a rate of at least", beside({}, ingots(30), { asks: new ItemMap([[ORE, 5]]), signs: { [`asks ${ORE}`]: ">" } }, DEPOT), { s: 30, c: 15 });
gives("a faster upload", { ...beside({}, ingots(30), {}, DEPOT), upload: 60 }, { s: 30, c: 60 }, { m: 0.75 });
gives("a depot and a container", plan({ m: [MINE], s: [SMELTER, ingots(30)], c: [STORAGE], d: [DEPOT] }, ["m s", "m c", "m d"]), { s: 30, c: 75, d: 15 }, { m: 1 });
gives("a depot behind a container", between({}, { d: [DEPOT] }, ["c d"]), { c: 120, s: 30, d: 15 }, { m: 1 });
gives("a depot behind a full container", between(FULL, { d: [DEPOT] }, ["c d"]), { c: 45, s: 30, d: 15 }, { m: 0.375 });
gives("a depot at a splitter", parted(30, {}, DEPOT), { s: 30, c: 15 }, { m: 0.375 });
gives("a full depot at a splitter", parted(30, FULL, DEPOT), { s: 30, c: 0 }, { m: 0.25 });
gives("two depots", plan({ m: [MINE], s: [SMELTER, ingots(30)], c: [DEPOT], d: [DEPOT] }, ["m s", "m c", "m d"]), { s: 30, c: 15, d: 15 }, { m: 0.5 });
gives("one depot for two items", plan({ m: [MINE], s: [SMELTER, {}], p: [PLATES, { output: { item: PLATE, rate: 20 } }], k: [SINK], d: [DEPOT] }, ["m s", "s p", "p k", "m d", "s d"]), { p: 30, s: 37.5, d: 15 }, {}, /Give each item a depot of its own/); // prettier-ignore
// A Space Elevator takes all parts of its phase that come, until it is full. Phase 1 needs 50 Smart Plating, and one Assembler makes 2/min.
{
  const PLATING = Item.of("Desc_SpaceElevatorPart_1"),
    ASSEMBLER = "machine:Recipe_SpaceElevatorPart_1",
    TOWER = elevatorKey(1);
  sources.set(ASSEMBLER, machineSource(ASSEMBLER)).set(TOWER, elevatorSource(TOWER));
  MAKES[ASSEMBLER] = PLATING;
  const tower = (e, c = { asks: new ItemMap([[PLATING, 0.5]]) }) => plan({ a: [ASSEMBLER], e: [TOWER, e], c: [STORAGE, c] }, ["a e", "a c"]);
  gives("a Space Elevator", tower({}), { e: 1.5, c: 0.5 }, { a: 1 });
  gives("a full Space Elevator", tower(FULL), { e: 0, c: 0.5 }, { a: 0.25 });
  gives("a full Space Elevator with a time", tower({ ...FULL, minutes: 50 }), { e: 0, c: 0.5 }, { a: 0.25 });
  gives("a Space Elevator with a time", tower({ minutes: 50 }), { e: 1, c: 0.5 }, { a: 0.75 });
  gives("a Space Elevator with a time of at most", tower({ minutes: 50, signs: { minutes: "<" } }), { e: 1.5, c: 0.5 }, { a: 1 });
  gives("only a full Space Elevator", plan({ a: [ASSEMBLER], e: [TOWER, FULL] }, ["a e"]), { e: 0 }, { a: 0 });
}
{
  // It stays with the plan, and a container that is not full says nothing. Only containers can be full.
  const p = readPlan(JSON.stringify({ composer: 1, ...beside({}, {}, FULL) }));
  check(p.places[2].full === true, "a saved plan keeps what is full");
  check(!("full" in readPlan(JSON.stringify({ composer: 1, ...beside({}, {}, { full: "yes" }) })).places[2]), "anything else is not full");
  check([STORAGE, INDUSTRIAL, DEPOT, SINK, SPLITTER, SMELTER].map((source) => canBeFull({ source })).join() === "true,true,true,false,false,false", "what can be full");
}

// Random trees of splitters behind smelters without a count. What has a rate gets it, and a container at a splitter gets as much as the largest belt
// beside it. So the least that a splitter needs follows from what is after it, and the smelters before it are whole copies in full.
let seed = +(process.env.SEED ?? 1);
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed / 2147483648),
  pick = (list) => list[Math.floor(random() * list.length)],
  COUNT = +(process.env.COUNT ?? 150);
/** What each gets of a rate: all the same, until one has enough. */
function even(rate, wants) {
  const got = wants.map(() => 0),
    order = wants.map((_, i) => i).sort((a, b) => wants[a] - wants[b]);
  order.forEach((i, n) => {
    got[i] = Math.min(wants[i], rate / (order.length - n));
    rate -= got[i];
  });
  return got;
}
let bad = 0,
  filled = 0;
for (let n = 0; n < COUNT; n++) {
  const places = { m: [MINE], a: [SMELTER, {}], k: [SINK] },
    links = ["m a"],
    add = (from, kind, more) => {
      const id = `${kind[0]}${Object.keys(places).length}`;
      places[id] = [kind, more];
      links.push(`${from} ${id}`);
      return id;
    },
    /** Each has what it takes at most, and what it must get. */
    user = (from) => {
      const plates = pick([5, 10, 20, 30, 50]),
        id = add(from, PLATES, { output: { item: PLATE, rate: plates } });
      links.push(`${id} k`);
      return { id, wants: plates * 1.5, needs: plates * 1.5 };
    },
    store = (from) => {
      const full = random() < 0.3,
        id = add(from, STORAGE, full ? FULL : {});
      return { id, wants: full ? 0 : Infinity, needs: 0 };
    },
    splitter = (from, deep) => {
      const id = add(from, SPLITTER, {}),
        below = [user(id), ...Array.from({ length: pick([1, 2]) }, () => (deep < 2 && random() < 0.35 ? splitter(id, deep + 1) : random() < 0.5 ? store(id) : user(id)))],
        largest = Math.max(...below.map((q) => q.needs));
      return { id, below, wants: sum(below.map((q) => q.wants)), needs: sum(below.map((q) => (q.wants === Infinity ? largest : q.needs))) };
    },
    top = splitter("a", 0),
    isFilling = top.wants === Infinity,
    makes = isFilling ? 30 * Math.ceil(top.needs / 30 - 1e-9) : top.needs,
    wanted = new Map(),
    give = (rate, some) =>
      even(
        rate,
        some.map((q) => q.wants),
      ).forEach((v, i) => {
        wanted.set(some[i].id, v);
        if (some[i].below) give(v, some[i].below);
      });
  give(makes, [top]);
  if (isFilling) filled++;
  const p = plan(places, links),
    r = work(p, sources),
    ids = [...wanted.keys()],
    now = ids.map((id) => comes(p, r, id)),
    faults = r.problems.filter((q) => !q.tight);
  if ((now.every((v, i) => near(v, wanted.get(ids[i]))) && !faults.length) || bad++) continue;
  check(false, `tree ${n} with SEED=${process.env.SEED ?? 1}: ${JSON.stringify(places)} ${links}: ${ids.map((id, i) => `${id} ${now[i].toFixed(2)}, not ${wanted.get(id)}`)} ${faults.map((q) => q.text)}`); // prettier-ignore
}
check(!bad, `${bad} of ${COUNT} trees fill in another way`);
check(filled > COUNT / 3, `only ${filled} of ${COUNT} trees have a container that fills`);
finish("A container takes all that its belt brings, and a full one only what goes out again");
