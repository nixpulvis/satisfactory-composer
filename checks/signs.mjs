// At most, exactly and at least: what each number of the person does with each sign, and what happens with what is then too much. Then random
// factories with all of them. For more of these: COUNT=10000 SEED=2 node checks/signs.mjs
import assert from "node:assert/strict";
import { Item, ItemMap } from "satisfactory-engine/factory";
import { lock, lockable, unlock } from "../src/lock.ts";
import { elevatorKey, elevatorSource } from "../src/elevator.ts";
import { gatesIn, timesThrough } from "../src/gates.ts";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { outpostFrom, placeFrom } from "../src/saved.ts";
import { numberBeside, signOf } from "../src/signs.ts";
import { DEPOT, MERGER, SINK, SPLITTER, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { junctionSource } from "../src/junctions.ts";
import { check, finish } from "./looks.mjs";

const ORE = Item.of("Desc_OreCopper"),
  INGOT = Item.of("Desc_CopperIngot"),
  WIRE = Item.of("Desc_Wire"),
  MINE = mineKey(ORE, "normal", "MinerMk2"),
  SMELTER = "machine:Recipe_IngotCopper",
  WIRES = "machine:Recipe_Wire",
  sources = new Map([
    [MINE, mineSource(MINE)],
    ...[SMELTER, WIRES].map((k) => [k, machineSource(k)]),
    ...[STORAGE, DEPOT].map((k) => [k, storageSource(k)]),
    ...[MERGER, SPLITTER].map((k) => [k, junctionSource(k)]),
    [SINK, sinkSource()],
  ]);
const round = (v) => Math.round(v * 100) / 100;
/** places: by their ids, the source and the numbers. links: "from to item". The result has what comes to each place, and what does not work. */
function run(places, links, more = {}) {
  const plan = { places: Object.entries(places).map(([id, [source, q]], i) => ({ id, source, at: [i * 100, 0, 0], turns: 0, ...q })), links: [], ...more },
    at = (id) => plan.places.find((p) => p.id === id);
  for (const l of links) {
    const [a, b, item] = l.split(" "),
      wrong = connect(plan, sources, at(a), at(b), Item.of(item));
    if (wrong) throw new Error(wrong);
  }
  giveWork(plan, sources);
  const r = work(plan, sources);
  return {
    plan,
    r,
    to: (id) => round(plan.links.reduce((sum, l) => sum + (l.to === id ? (r.flows[l.id] ?? 0) : 0), 0)),
    at: (id) => `${r.copies[id].copies} at ${round(r.copies[id].speed * 100)}%`,
    unmet: r.unmet.map((q) => `${q.id} ${q.key}: ${q.text}`).join(" "),
    waits: Object.entries(r.copies)
      .flatMap(([id, { efficiency, why }]) => (efficiency === undefined ? [] : [`${id} ${round(efficiency * 100)}%: ${why}`]))
      .join(" "),
  };
}
const same = (what, now, wanted) => check(JSON.stringify(now) === JSON.stringify(wanted), `${what}: ${JSON.stringify(now)}, not ${JSON.stringify(wanted)}`),
  signs = (o) => ({ signs: o }),
  output = (rate, sign, item = ORE) => ({ output: { item, rate }, ...(sign && signs({ output: sign })) }),
  LINE = [`m s ${ORE}`, `m c ${ORE}`],
  /** A mine with a smelter and a container. */
  mine = (m, s = { limit: 1 }, c = {}) => run({ m: [MINE, m], s: [SMELTER, s], c: [STORAGE, c] }, LINE),
  both = (f) => [f.to("s"), f.to("c")],
  off = { limit: 1, standby: true };

// Ends without an output share what comes as a splitter does: each belt gets the same. A clock speed is only the most that the copies of one do,
// with a count and without one. What one end can't take goes to the other.
for (const [what, a, gets, is] of [
  ["three smelters beside one", { limit: 3 }, [30, 30], "3 at 33.33%"],
  ["and with the clock speed that they have", { limit: 3, clock: 1 / 3 }, [30, 30], "3 at 33.33%"],
  ["and with one that they do not reach", { limit: 3, clock: 0.5 }, [30, 30], "3 at 33.33%"],
  ["and with one that holds them back", { limit: 3, clock: 0.25 }, [22.5, 37.5], "3 at 25%"],
  ["without a count, a clock speed holds nothing back", { clock: 0.5 }, [30, 30], "2 at 50%"],
]) {
  const f = run({ m: [MINE, { limit: 1, clock: 0.5 }], a: [SMELTER, a], b: [SMELTER, {}], ca: [STORAGE, {}], cb: [STORAGE, {}] }, [
    `m a ${ORE}`,
    `m b ${ORE}`,
    `a ca ${INGOT}`,
    `b cb ${INGOT}`,
  ]);
  same(`ends share evenly: ${what}`, [[f.to("a"), f.to("b")], f.at("a")], [gets, is]);
}
// The output and the clock speed of a mine that can make 120.
for (const [what, m, on, standby] of [
  ["a clock of at most 100%", { limit: 1, clock: 1 }, [30, 90], [0, 120]],
  ["a clock of exactly 100%", { limit: 1, clock: 1, ...signs({ clock: "=" }) }, [30, 90], [0, 120]],
  ["a clock of exactly 250%", { limit: 1, clock: 2.5, ...signs({ clock: "=" }) }, [30, 270], [0, 300]],
  ["a clock of exactly 50% without a count", { clock: 0.5, ...signs({ clock: "=" }) }, [30, 30], [0, 60]],
  ["a clock of at least 50%", { limit: 1, clock: 0.5, ...signs({ clock: ">" }) }, [30, 30], [0, 60]],
  ["an output of at least 60", output(60, ">"), [30, 90], [0, 120]],
  ["an output of exactly 60", output(60, "="), [30, 30], [0, 60]],
  ["an output of at most 60", output(60, "<"), [30, 30], [0, 60]],
  ["an output without a sign", output(60), [30, 30], [0, 60]],
]) {
  const [a, b] = [mine(m), mine(m, off)];
  same(what, both(a), on);
  same(`${what}, with the smelter on standby`, both(b), standby);
  check(!a.unmet && !b.unmet, `${what}: ${a.unmet}${b.unmet}`);
}
// At least is less than what is needed. The container gets as much as the smelters, and the nodes are whole.
same("at least 60 where 90 is needed", both(mine(output(60, ">"), { limit: 3, output: { item: INGOT, rate: 90 } })), [90, 150]);
same("at most 60 where 90 is needed", both(mine(output(60, "<"), { limit: 3, output: { item: INGOT, rate: 90 } })), [30, 30]);
same(
  "at least 25%, and the nodes go as fast as they must",
  mine({ limit: 1, clock: 0.25, ...signs({ clock: ">" }) }, { output: { item: INGOT, rate: 240 } }, { full: true }).at("m"),
  "1 at 200%",
);
// The end of a line without a number grows until a set number is in use, as it always did. Then nothing is left over.
same("an end and a container share what the clock speed makes", both(mine({ limit: 1, clock: 1, ...signs({ clock: "=" }) }, {})), [60, 60]);
same("an end takes what the output is at least", both(mine(output(60, ">"), {})), [60, 60]);
same("an end does not make a node faster", mine({ limit: 1, clock: 0.5, ...signs({ clock: ">" }) }, {}).at("m"), "1 at 50%");

// The count is how many there are, and not how much they do. Before a container that fills, all of them work in full.
const count = (limit, sign, rate, c = { full: true }) => mine({ limit, ...signs({ limit: sign }) }, { output: { item: INGOT, rate } }, c).at("m");
same("exactly 4 nodes", count(4, "=", 60), "4 at 12.5%");
same("at most 4 nodes", count(4, "<", 60), "1 at 50%");
same("at least 4 nodes", count(4, ">", 60), "4 at 12.5%");
same("exactly 4 nodes before a container that fills", count(4, "=", 60, {}), "4 at 100%");
same("at most 4 nodes before a container that fills", count(4, "<", 60, {}), "1 at 100%");
same("at least 4 nodes before a container that fills", count(4, ">", 60, {}), "4 at 100%");
same("at least 1 node", count(1, ">", 240), "2 at 100%");
same("at most 1 node", mine({ limit: 1, clock: 1, ...signs({ limit: "<" }) }, { output: { item: INGOT, rate: 240 } }).at("m"), "1 at 100%");
same("as many nodes at exactly 50% as needed", mine({ clock: 0.5, ...signs({ clock: "=" }) }, { output: { item: INGOT, rate: 130 } }, { full: true }).at("m"), "3 at 50%");

// What a container does with what is left over.
const FULL = { limit: 1, clock: 1, ...signs({ clock: "=" }) },
  asks = (rate, sign) => ({ asks: new ItemMap([[ORE, rate]]), ...signs({ [`asks ${ORE}`]: sign }) });
for (const [sign, some, all] of [
  ["<", 15, 15],
  ["=", 15, 15],
  [">", 90, 90],
]) {
  same(`a container with ${sign} 15 beside a smelter`, both(mine({ limit: 1 }, undefined, asks(15, sign))), [30, some]);
  const f = mine(FULL, undefined, asks(15, sign));
  same(`a container with ${sign} 15, and 90 left over`, both(f), [30, all]);
  same(`a container with ${sign} 15 says what has no place`, f.waits, sign === ">" ? "" : `m 37.5%: 75/min of Copper Ore has nowhere to go.`);
}
// A container that passes the item on counts all that comes in.
for (const [sign, m, wanted] of [
  ["<", {}, [30, 30]],
  ["=", {}, [40, 30]],
  [">", {}, [120, 30]],
  ["<", FULL, [40, 30]],
  ["=", FULL, [40, 30]],
  [">", FULL, [120, 30]],
]) {
  const f = run({ m: [MINE, m], c: [STORAGE, asks(40, sign)], s: [SMELTER, { limit: 1 }] }, [`m c ${ORE}`, `c s ${ORE}`]);
  same(`a container with ${sign} 40 before a smelter${m === FULL ? ", and a mine in full" : ""}`, [f.to("c"), f.to("s")], wanted);
}
for (const [sign, m, wanted] of [
  ["<", {}, 30],
  ["=", {}, 45],
  [">", {}, 45],
  ["<", FULL, 45],
  ["=", FULL, 45],
  [">", FULL, 120],
]) {
  const f = run({ m: [MINE, m], c: [STORAGE, { fills: new ItemMap([[ORE, 15]]), ...signs({ [`fills ${ORE}`]: sign }) }], s: [SMELTER, { limit: 1 }] }, [
    `m c ${ORE}`,
    `c s ${ORE}`,
  ]);
  same(`a container that fills with ${sign} 15${m === FULL ? ", and a mine in full" : ""}`, [f.to("c"), f.to("s")], [wanted, 30]);
}
// Two containers share what is left, and one that is at its most leaves the rest to the other.
{
  const f = run({ m: [MINE, FULL], c: [STORAGE, asks(15, "<")], d: [STORAGE] }, [`m c ${ORE}`, `m d ${ORE}`]);
  same("one container is at its most", [f.to("c"), f.to("d"), f.unmet], [15, 105, ""]);
}
// The points of a sink, and the time of a Space Elevator, where less is more.
{
  const sink = (sign, m) => run({ m: [SMELTER, m], k: [SINK, { points: 60, ...signs({ points: sign }) }], w: [WIRES, { limit: 1 }] }, [`m k ${INGOT}`, `m w ${INGOT}`]).to("k"),
    all = { limit: 2, clock: 1, ...signs({ clock: "=" }) };
  same("60 points from ingots of 6", ["<", "=", ">"].map((s) => sink(s, {})), [10, 10, 15]); // prettier-ignore
  same("60 points, and more is left over", ["<", "=", ">"].map((s) => sink(s, all)), [10, 10, 45]); // prettier-ignore
  const PLATING = Item.of("Desc_SpaceElevatorPart_1"),
    key = elevatorKey(1),
    maker = "machine:Recipe_SpaceElevatorPart_1";
  sources.set(key, elevatorSource(key)).set(maker, machineSource(maker));
  const time = (sign, m) => run({ m: [maker, m], e: [key, { minutes: 50, ...signs({ minutes: sign }) }] }, [`m e ${PLATING}`]).to("e");
  same("50 parts in 50 minutes", ["<", "=", ">"].map((s) => time(s, {})), [2, 1, 1]); // prettier-ignore
  same("50 parts in 50 minutes, and more is left over", ["<", "=", ">"].map((s) => time(s, all)), [4, 1, 1]); // prettier-ignore
}
// The rates of an outpost.
{
  const site = (way, item, rate, sign) => ({
      outposts: [{ id: "o", name: "Site", rates: { [way]: new ItemMap([[item, rate]]) }, ...(sign && signs({ [`${way} ${item}`]: sign })) }],
    }),
    come = (sign, c) => {
      const f = run({ m: [MINE], s: [SMELTER, { limit: 1, in: "o" }], ...(c && { c: [STORAGE, { in: "o" }] }) }, c ? LINE : LINE.slice(0, 1), site("in", ORE, 50, sign));
      return [f.to("s"), ...(c ? [f.to("c")] : []), f.unmet];
    };
  same("at most 50 comes in", come("<", true), [30, 0, ""]);
  same("exactly 50 comes in", come("=", true), [30, 20, ""]);
  same("at least 50 comes in", come(">", true), [30, 90, ""]);
  same("exactly 50 can't come in", come("=", false), [30, "o in Desc_OreCopper: Only 30/min is possible."]);
  const go = (sign, limit) => {
    const f = run({ s: [SMELTER, { in: "o" }], w: [WIRES, { limit }], c: [STORAGE] }, [`s w ${INGOT}`, `s c ${INGOT}`], site("out", INGOT, 50, sign));
    return [f.to("w"), f.to("c")];
  };
  same("at most 50 goes out", [go("<", 1), go("<", 4)], [[15, 0], [50, 0]]); // prettier-ignore
  same("exactly 50 goes out", [go("=", 1), go("=", 4)], [[15, 35], [50, 0]]); // prettier-ignore
  same("at least 50 goes out", [go(">", 1), go(">", 4)], [[15, 45], [60, 60]]); // prettier-ignore
  const all = (sign) => run({ m: [MINE], c: [STORAGE, { in: "o" }] }, [`m c ${ORE}`], site("in", ORE, 50, sign)).to("c");
  same("what comes in where only a container is", [undefined, "<", "=", ">"].map(all), [50, 50, 50, 120]); // prettier-ignore
}
// What can't be.
same("a mine can't make 200", mine({ limit: 1, clock: 1, ...output(200, ">") }).unmet, "m output: Only 120/min is possible.");
same("nothing takes the rest", run({ m: [MINE, output(60, ">")], s: [SMELTER, { limit: 1 }] }, LINE.slice(0, 1)).unmet, "m output: 30/min of Copper Ore has nowhere to go.");
same("nothing is wrong with at most", run({ m: [MINE, output(60, "<")], s: [SMELTER, { limit: 1 }] }, LINE.slice(0, 1)).unmet, "");
{
  // A merger and a splitter on the way change nothing.
  const f = run({ m: [MINE, FULL], j: [SPLITTER], s: [SMELTER, { limit: 1 }], c: [STORAGE] }, [`m j ${ORE}`, `j s ${ORE}`, `j c ${ORE}`]);
  same("past a splitter", both(f), [30, 90]);
}
// Just over what is possible is too much too, and the limit says so.
for (const [rate, short] of [
  [1200, 0],
  [1200.1, 1],
  [1201, 1],
  [1202, 1],
]) {
  const { r } = run({ m: [MINE, { limit: 10, clock: 1 }], s: [SMELTER, output(rate, "=", INGOT)] }, LINE.slice(0, 1));
  same(`${rate} of 1,200`, [r.short.length, r.short[0]?.by.map((b) => b.id) ?? [], r.problems.filter((q) => q.place === "s").length], short ? [1, ["m"], 1] : [0, [], 0]);
}
for (const [rate, short] of [
  [25 / 6, 0],
  [4.17, 1],
]) {
  const { r } = run({ m: [MINE, output(25 / 6)], c: [STORAGE, { asks: new ItemMap([[ORE, rate]]) }] }, [`m c ${ORE}`]);
  same(`${rate} of 25/6`, r.problems.length, short);
}
same("numbers that look the same get more digits", [[25 / 6, 4.17], [4.17, 25 / 6], [1200, 1200.1], [1200.1, 1200], [20, 30], [99.99, 100]].map((q) => numberBeside(...q)), ["4.166", "4.17", "1,200", "1,200.1", "20", "99.99"]); // prettier-ignore
// Found in a review.
same("at most 4 nodes, and 2 are enough", count(4, "<", 240), "2 at 100%");
same("at most 1 node, and it must go faster", count(1, "<", 240), "1 at 200%");
{
  const says = ({ r }) => [r.problems.map((q) => q.text), r.short.length];
  // Less than one copy at the end of a line is no problem with at most.
  const f = run({ s: [SMELTER, output(20, "<", INGOT)], c: [STORAGE] }, [`s c ${INGOT}`]);
  same("at most 20 from a smelter that can make 30", [f.to("c"), ...says(f)], [20, [], 0]);
  // At most is no reason to make a mine faster than usual.
  const g = run({ m: [MINE, { limit: 1 }], s: [SMELTER, output(200, "<", INGOT)] }, LINE.slice(0, 1));
  same("at most 200, and a mine that makes 120", [g.at("m"), ...says(g)], ["1 at 100%", [], 0]);
  // An outpost on standby has nothing that could keep to its rates.
  const site = (way, item, sign) => ({ outposts: [{ id: "o", name: "Site", standby: true, rates: { [way]: new ItemMap([[item, 50]]) }, ...signs({ [`${way} ${item}`]: sign }) }] });
  for (const sign of ["=", ">"]) {
    const a = run({ m: [MINE], s: [SMELTER, { in: "o" }] }, LINE.slice(0, 1), site("in", ORE, sign)),
      b = run({ s: [SMELTER, { in: "o" }], w: [WIRES] }, [`s w ${INGOT}`], site("out", INGOT, sign)),
      c = run({ m: [MINE], s: [SMELTER, { in: "o" }], c: [STORAGE, { in: "o" }], d: [STORAGE] }, [...LINE, `m d ${ORE}`], site("in", ORE, sign));
    // The same, where only what is in it is on standby.
    const only = (o) => ({ outposts: o.outposts.map(({ standby: _, ...rest }) => rest) }),
      d = run({ m: [MINE], s: [SMELTER, { in: "o", standby: true }] }, LINE.slice(0, 1), only(site("in", ORE, sign))),
      e = run({ s: [SMELTER, { in: "o", standby: true }], w: [WIRES] }, [`s w ${INGOT}`], only(site("out", INGOT, sign)));
    same(
      `an outpost on standby with ${sign}`,
      [a, b, c, d, e].map((q) => q.unmet),
      ["", "", "", "", ""],
    );
  }
  // At most in an outpost asks for no part of its rate.
  const h = run({ m: [MINE], c: [STORAGE, { in: "o", ...asks(15, "<") }], d: [STORAGE, { in: "o" }] }, [`m c ${ORE}`, `m d ${ORE}`], {
    outposts: [{ id: "o", name: "Site", rates: { in: new ItemMap([[ORE, 50]]) } }],
  });
  same("50 comes in for two containers", h.to("c") + h.to("d"), 50);
  // What the second container refuses must not stay in the first one.
  const k = run({ m: [MINE, FULL], a: [STORAGE, { fills: new ItemMap([[ORE, 10]]), ...signs({ [`fills ${ORE}`]: "<" }) }], b: [STORAGE, asks(15, "<")] }, [
    `m a ${ORE}`,
    `a b ${ORE}`,
  ]);
  same("two containers in a line", [k.to("a"), k.to("b"), k.waits], [25, 15, "m 20.83%: 95/min of Copper Ore has nowhere to go."]);
}

// ---- Random factories ----
const COUNT = +(process.env.COUNT ?? 1500);
let seed = +(process.env.SEED ?? 1) * 7919;
/** The same numbers in each run (mulberry32). */
function random() {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (list) => list[Math.floor(random() * list.length)],
  maybe = (part) => random() < part,
  sign = () => pick(["<", "=", ">"]);
function numbers(item, rates) {
  const q = { signs: {} };
  if (maybe(0.35)) ((q.output = { item, rate: pick(rates) }), (q.signs.output = sign()));
  if (maybe(0.35)) ((q.limit = pick([1, 2, 4])), (q.signs.limit = sign()));
  if (maybe(0.35)) ((q.clock = pick([0.5, 0.8, 1, 1.5])), (q.signs.clock = sign()));
  return q;
}
function factory() {
  const site = maybe(0.3),
    places = {},
    links = new Set(),
    put = (id, source, q = {}) => ((places[id] = [source, { ...q, ...(site && maybe(0.5) && { in: "o" }) }]), id),
    store = (id, item) => {
      const q = { signs: {} },
        source = pick([STORAGE, STORAGE, DEPOT, ...(item === ORE ? [] : [SINK])]);
      if (maybe(0.5)) ((q.asks = new ItemMap([[item, pick([5, 15, 50])]])), (q.signs[`asks ${item}`] = sign()));
      else if (source === SINK && maybe(0.5)) ((q.points = pick([20, 100])), (q.signs.points = sign()));
      return put(id, source, q);
    },
    mines = [put("m0", MINE, numbers(ORE, [30, 60, 200])), ...(maybe(0.3) ? [put("m1", MINE, numbers(ORE, [30, 60, 200]))] : [])],
    smelters = [put("s0", SMELTER, numbers(INGOT, [20, 60, 150])), ...(maybe(0.4) ? [put("s1", SMELTER, numbers(INGOT, [20, 60]))] : [])],
    wires = maybe(0.6) ? [put("w", WIRES, numbers(WIRE, [20, 60, 150]))] : [];
  for (const s of smelters) links.add(`${pick(mines)} ${s} ${ORE}`);
  for (const m of mines) if (maybe(0.5)) links.add(`${m} ${store(`c${m}`, ORE)} ${ORE}`);
  for (const w of wires) links.add(`${pick(smelters)} ${w} ${INGOT}`);
  for (const s of smelters) if (maybe(0.5)) links.add(`${s} ${store(`c${s}`, INGOT)} ${INGOT}`);
  // A container on the way.
  if (wires.length && maybe(0.3)) {
    const q = { signs: {} };
    if (maybe(0.5)) ((q.fills = new ItemMap([[INGOT, pick([5, 20])]])), (q.signs[`fills ${INGOT}`] = sign()));
    if (maybe(0.4)) ((q.asks = new ItemMap([[INGOT, pick([25, 60])]])), (q.signs[`asks ${INGOT}`] = sign()));
    put("box", STORAGE, q);
    links.add(`s0 box ${INGOT}`).add(`box w ${INGOT}`);
  }
  const rates = { in: new ItemMap(), out: new ItemMap() },
    own = {};
  for (const [way, item] of [["in", ORE], ["in", INGOT], ["out", INGOT]]) if (maybe(0.3)) ((rates[way].set(item, pick([15, 50, 100]))), (own[`${way} ${item}`] = sign())); // prettier-ignore
  return [places, [...links], site ? { outposts: [{ id: "o", name: "Site", rates, signs: own }] } : {}];
}
const wrong = new Map();
let bad = 0;
for (let n = 0; n < COUNT; n++) {
  const made = factory(),
    faults = new Set();
  try {
    const { plan, r } = run(...made),
      LESS = (a, b) => a <= b * 1.0005 + 0.01,
      flow = (id, item, end) => plan.links.reduce((sum, l) => sum + (l[end] === id && l.item === item ? (r.flows[l.id] ?? 0) : 0), 0),
      says = (id) => r.problems.some((q) => q.place === id) || r.unmet.some((q) => q.id === id);
    for (const l of plan.links) if (!((r.flows[l.id] ?? 0) > -1e-6)) faults.add("a flow is no number or less than nothing");
    for (const p of plan.places) {
      const { net } = sources.get(p.source).piece,
        s = (key) => signOf(p, key),
        { copies, speed, efficiency = 1 } = r.copies[p.id];
      if (net.size && Math.abs(copies * speed * efficiency - r.runs[p.id]) > 0.01) faults.add("the copies, the speed and the efficiency are not what it makes");
      for (const [item, v] of net) {
        const moved = flow(p.id, item, v > 0 ? "from" : "to"),
          rest = r[v > 0 ? "spare" : "needs"][p.id]?.get(item) ?? 0;
        if (Math.abs(moved + rest - Math.abs(v) * r.runs[p.id]) > 0.02) faults.add(`${v > 0 ? "what it makes" : "what it needs"} is not what moves`);
      }
      if (net.size) {
        const out = p.output && !p.output.auto ? [net.get(p.output.item) * r.runs[p.id], p.output.rate, p.signs?.output] : undefined;
        if (out && out[2] !== ">" && !LESS(out[0], out[1])) faults.add("more than the output");
        if (out && out[2] !== "<" && !LESS(out[1], out[0]) && !says(p.id)) faults.add("less than the output, and it does not say so");
        if (p.limit && s("limit") !== ">" && copies > p.limit) faults.add("more than the count");
        if (p.limit && copies && s("limit") !== "<" && copies < p.limit) faults.add("less than the count");
        if (p.clock && s("clock") !== ">" && !LESS(speed, p.clock)) faults.add("faster than the clock");
        if (p.clock && copies && s("clock") !== "<" && !LESS(p.clock, speed) && !says(p.id)) faults.add("slower than the clock, and it does not say so");
        if (r.least[p.id] && [...r.spare[p.id].keys()].some((i) => r.spare[p.id].get(i) > 0.05 && plan.links.some((l) => l.from === p.id && l.item === i)) && !p.in && !says(p.id))
          faults.add("something is left over, and it does not say so");
      }
      for (const [item, rate] of p.asks ?? []) {
        const comes = flow(p.id, item, "to");
        if (s(`asks ${item}`) !== ">" && !LESS(comes, rate)) faults.add("more than a container takes");
        if (s(`asks ${item}`) !== "<" && !LESS(Math.min(rate, p.source === DEPOT ? 15 : rate), comes) && !says(p.id))
          faults.add("less than a container asks for, and it does not say so");
      }
      for (const [item, rate] of p.fills ?? []) {
        const stays = flow(p.id, item, "to") - flow(p.id, item, "from");
        if (s(`fills ${item}`) !== ">" && !LESS(stays, rate)) faults.add("more than a container fills with");
        if (s(`fills ${item}`) !== "<" && !LESS(rate, stays) && !says(p.id)) faults.add("less than a container fills with, and it does not say so");
      }
      if (p.points && s("points") !== ">" && !LESS(flow(p.id, INGOT, "to") * 6, p.points)) faults.add("more than the points");
      if (p.source === DEPOT && !LESS(flow(p.id, ORE, "to") + flow(p.id, INGOT, "to"), 15)) faults.add("more than a depot uploads");
    }
    for (const g of gatesIn(plan)) {
      const through = plan.links.reduce((sum, l) => sum + timesThrough(plan, g, l) * (r.flows[l.id] ?? 0), 0);
      if (g.sign !== ">" && !LESS(through, g.rate)) faults.add("more than the rate of an outpost");
    }
    // A lock on all of it keeps the counts and the clock speeds that are available, and without the lock, each number of the person is there again.
    const before = JSON.parse(JSON.stringify(plan));
    for (const p of lockable(plan, sources, r, plan.places)) lock(plan, sources, r, p);
    giveWork(plan, sources);
    const held = work(plan, sources);
    for (const p of plan.places)
      if (p.lock && held.copies[p.id].copies && (r.copies[p.id].copies !== held.copies[p.id].copies || (signOf(p, "clock") !== ">" && !LESS(held.copies[p.id].speed, p.clock))))
        faults.add(`a lock changes a ${p.source}`);
    // Each end gets as much as before. Only what containers and sinks get is another number, because the locked machines fill them. Where something is not possible, the limits share it in another way, and so do two that make the same for one.
    const fine =
        !r.problems.some((q) => !q.tight) &&
        !plan.places.some((p) => p.asks && plan.links.some((l) => l.from === p.id)) &&
        !plan.links.some((l) => (r.spare[l.from].get(l.item) ?? 0) > 0.05 && !plan.places.find((p) => p.id === l.from).in),
      ends = plan.places.filter((p) => !plan.links.some((l) => l.from === p.id)),
      comes = (o, p) => plan.links.reduce((sum, l) => sum + (l.to === p.id ? (o.flows[l.id] ?? 0) : 0), 0),
      // One that takes at most a rate asks for nothing before the lock, and then the locked machines fill it up to that. The others get less, if there is no more.
      fillsUp = plan.places.some((p) => p.asks && [...p.asks.keys()].some((i) => signOf(p, `asks ${i}`) === "<") && comes(held, p) > comes(r, p) + 0.01);
    for (const p of fine && !fillsUp ? ends : [])
      if (![SINK, STORAGE, DEPOT].includes(p.source) && Math.abs(comes(r, p) - comes(held, p)) > 0.01 + 0.0005 * comes(r, p))
        faults.add(`a lock changes what comes to a ${p.source}`);
    plan.places.forEach(unlock);
    giveWork(plan, sources);
    // The page works these out.
    for (const p of [...plan.places, ...before.places]) delete p.most;
    assert.deepEqual(JSON.parse(JSON.stringify(plan)), before);
  } catch (e) {
    faults.add(process.env.SHOW ? e.stack.slice(0, 500) : String(e));
  }
  if (faults.size) bad++;
  for (const f of faults) wrong.set(f, [...(wrong.get(f) ?? []), made]);
}
if (process.env.SHOW) for (const [f, [first]] of wrong) console.log(f, JSON.stringify(first));
check(!bad, `${bad} of ${COUNT} random factories: ${[...wrong].map(([f, l]) => `${f} (${l.length})`).join(", ")}`);
finish("Each number is the most, the least or exactly what the person wants");
if (process.env.CASE) {
  const [places, links, more] = JSON.parse(process.env.CASE),
    { plan, r } = run(Object.fromEntries(Object.entries(places).map(([id, [source, q]]) => [id, [source, placeFrom(q)]])), links, {
      ...more,
      ...(more.outposts && { outposts: more.outposts.map(outpostFrom) }),
    });
  if (process.env.LOCK) {
    for (const p of lockable(plan, sources, r, plan.places)) lock(plan, sources, r, p);
    giveWork(plan, sources);
    Object.assign(r, work(plan, sources));
  }
  console.log(
    plan.links.map((l) => `${l.from}>${l.to} ${round(r.flows[l.id] ?? 0)}`).join(", "),
    JSON.stringify(r.copies),
    JSON.stringify(r.least),
    JSON.stringify(r.unmet),
    r.problems.map((q) => q.place + ": " + q.text),
    JSON.stringify(r.spare),
  );
}
