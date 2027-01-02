// Random factories with lines of containers and depots in outposts, as people build them: a machine, its container, the depot after that, and some of it on
// standby. Each rule here compares two plans that must give the same, or looks at what no plan may do. For more: COUNT=5000 SEED=2 node checks/stores.mjs
import { Item, ItemMap } from "satisfactory-engine/factory";
import { lock, lockable, unlock } from "../src/lock.ts";
import { machineSource } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { copied } from "../src/saved.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { dissolve } from "../src/outposts.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { signOf } from "../src/signs.ts";
import { DEPOT, INDUSTRIAL, isOnStandby, SINK, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const COUNT = +(process.env.COUNT ?? 150),
  [ORE, INGOT, PLATE, ROD, SCREW] = ["OreIron", "IronIngot", "IronPlate", "IronRod", "IronScrew"].map((i) => Item.of("Desc_" + i)),
  MINE = mineKey(ORE),
  // What each item is made from.
  MAKERS = { [INGOT]: [("machine:Recipe_IngotIron"), ORE], [PLATE]: [("machine:Recipe_IronPlate"), INGOT], [ROD]: [("machine:Recipe_IronRod"), INGOT], [SCREW]: [("machine:Recipe_Screw"), ROD] }, // prettier-ignore
  sources = new Map([
    [MINE, mineSource(MINE)],
    ...Object.values(MAKERS).map(([k]) => [k, machineSource(k)]),
    ...[STORAGE, INDUSTRIAL, DEPOT].map((k) => [k, storageSource(k)]),
    [SINK, sinkSource()],
  ]);
let seed = +(process.env.SEED ?? 1) * 7919,
  /** How many pairs of belts the rule for splitters looked at. */
  evenly = 0;
/** The same numbers in each run (mulberry32). */
function random() {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (list) => list[Math.floor(random() * list.length)],
  maybe = (part) => random() < part,
  copy = copied;

function factory() {
  const p = {
      places: [],
      links: [],
      outposts: [
        { id: "works", name: "Works" },
        { id: "extra", name: "Extra" },
      ],
      upload: pick([15, 60]),
    },
    put = (source, more) => {
      const q = { id: `p${p.places.length}`, source, at: [p.places.length * 100, 0, 0], turns: 0, ...more };
      p.places.push(q);
      return q;
    },
    join = (a, b, item) => {
      const wrong = connect(p, sources, a, b, item);
      if (wrong) throw new Error(wrong);
    },
    /** What the person set at a machine. */
    numbers = () => {
      const signs = {};
      if (maybe(0.3)) signs.clock = pick(["<", "<", "=", ">"]);
      return { ...(maybe(0.4) && { limit: pick([1, 2, 5]) }), ...(signs.clock && { clock: pick([0.5, 1, 1.5]), signs }) };
    },
    first = put(MINE, maybe(0.3) ? numbers() : {}),
    at = { [ORE]: first };
  for (const item of [INGOT, PLATE, ROD, SCREW]) {
    const [source, from] = MAKERS[item];
    if (!at[from] || (item !== INGOT && maybe(0.25))) continue;
    at[item] = put(source, { ...numbers(), ...(maybe(0.6) && { in: "works" }) });
    join(at[from], at[item], from);
  }
  // A storage outpost for some of the items: a container, and mostly a depot after it.
  for (const item of Object.keys(at).map((key) => Item.of(key))) {
    if (maybe(0.35)) continue;
    const id = `store ${item}`,
      home = pick(["extra", "extra", undefined]);
    p.outposts.push({ id, name: "Storage", ...(home && { in: home }) });
    const box = put(pick([STORAGE, STORAGE, INDUSTRIAL]), { in: id });
    join(at[item], box, item);
    if (maybe(0.2)) ((box.fills = new ItemMap([[item, pick([2, 10])]])), (box.signs = { [`fills ${item}`]: pick(["<", "=", ">"]) }));
    let last = box;
    if (maybe(0.2)) join(box, (last = put(STORAGE, { in: id })), item);
    if (maybe(0.75)) {
      const depot = put(DEPOT, { in: id });
      join(last, depot, item);
      if (maybe(0.2)) ((depot.asks = new ItemMap([[item, pick([5, 12])]])), (depot.signs = { [`asks ${item}`]: pick(["<", "=", ">"]) }));
    }
    if (item !== ORE && maybe(0.15)) join(last, put(SINK, { in: id }), item);
  }
  if (maybe(0.3)) pick(p.outposts).standby = true;
  return p;
}
const solve = (p) => (giveWork(p, sources), work(p, sources)),
  near = (a, b) => Math.abs(a - b) <= 0.01 + 0.0005 * Math.abs(a),
  /** What each place does, and what each connection carries, by names that stay. */
  numbersOf = (p, r, ids) => ({
    ...Object.fromEntries(p.places.filter((q) => !ids || ids.has(q.id)).map((q) => [q.id, r.runs[q.id] ?? 0])),
    ...Object.fromEntries(p.links.filter((l) => !ids || (ids.has(l.from) && ids.has(l.to))).map((l) => [`${l.from} > ${l.to}`, r.flows[l.id] ?? 0])),
  }),
  wrong = new Map();
for (let n = 0; n < COUNT; n++) {
  const made = factory(),
    faults = new Map(),
    fault = (what, more = "") => faults.set(what, more);
  try {
    const p = copy(made),
      r = solve(p),
      now = numbersOf(p, r),
      source = (id) => p.places.find((q) => q.id === id).source,
      total = (end, id) => p.links.reduce((sum, l) => sum + (l[end] === id ? (r.flows[l.id] ?? 0) : 0), 0),
      isStore = (id) => [STORAGE, INDUSTRIAL].includes(source(id)),
      /** Compares it with another plan, by the places that both have. */
      same = (what, q, s = solve(q)) => {
        const then = numbersOf(q, s),
          other = Object.keys(now).find((k) => k in then && !near(now[k], then[k]));
        if (other) fault(what, `${other}: ${now[other]} and then ${then[other]}`);
      };
    for (const q of p.places) {
      const comes = total("to", q.id),
        goes = total("from", q.id),
        on = p.links.filter((l) => l.from === q.id),
        item = p.links.find((l) => l.to === q.id)?.item;
      if (isOnStandby(p, q) && comes + goes > 0.01) fault("something moves at what is on standby", q.id);
      if (q.source === DEPOT && comes > p.upload + 0.01) fault("a depot gets more than it uploads", q.id);
      if (!isStore(q.id)) continue;
      const stays = comes - goes,
        fill = q.fills?.get(item),
        least = fill && signOf(q, `fills ${item}`) !== "<" ? fill : 0;
      if (stays < -0.01) fault("a container gives more than it gets", q.id);
      if (fill && signOf(q, `fills ${item}`) !== ">" && stays > fill + 0.01) fault("a container keeps more than it may", q.id);
      // All that it does not have to keep goes on, if something after it has room.
      for (const l of on) {
        const to = p.places.find((u) => u.id === l.to);
        if (to.source !== DEPOT || isOnStandby(p, to)) continue;
        const most = Math.min(p.upload, to.asks && signOf(to, `asks ${item}`) !== ">" ? to.asks.get(item) : Infinity);
        if (stays > least + 0.05 && (r.flows[l.id] ?? 0) < most - 0.05)
          fault("a container keeps what its depot has room for", `${q.id} keeps ${stays}, ${to.id} gets ${r.flows[l.id]}`);
      }
    }
    // What stands in an outpost gives the same as without the outpost, if it has no rates.
    {
      const q = copy(made);
      for (const o of made.outposts) if (!o.standby) dissolve(q, o.id);
      same("an outpost changes something", q);
    }
    // What is on standby is the same as what is not there.
    {
      const q = copy(made),
        off = new Set(q.places.filter((u) => isOnStandby(q, u)).map((u) => u.id));
      if (off.size) {
        q.places = q.places.filter((u) => !off.has(u.id));
        q.links = q.links.filter((l) => !off.has(l.from) && !off.has(l.to));
        // Without what it feeds, a machine would be an end of its own. Without what feeds it, a person would fill a container by hand.
        const ends = made.places.some((u) => !off.has(u.id) && ["from", "to"].some((way) => made.links.some((l) => l[way] === u.id) && !q.links.some((l) => l[way] === u.id)));
        if (!ends) same("standby is not the same as not there", q);
      }
    }
    // Standby and back.
    for (const o of made.outposts) {
      if (o.standby) continue;
      const q = copy(p),
        there = q.outposts.find((u) => u.id === o.id);
      there.standby = true;
      solve(q);
      delete there.standby;
      same("standby and back changes something", q);
    }
    // One more full container on the way changes nothing, if no machine makes more than the others need, for a clock speed or for a sink. That would fill it, and so would
    // all that a mine gives if no machine is the end of the plan.
    const isEnd = (q) => sources.get(q.source).piece.net.size && !p.links.some((l) => l.from === q.id) && r.runs[q.id];
    for (const l of !p.places.some(isEnd) || made.places.some((q) => q.source === SINK || (q.clock && signOf(q, "clock") !== "<")) ? [] : made.links) {
      const q = copy(made),
        [a, b] = [l.from, l.to].map((id) => q.places.find((u) => u.id === id));
      // At a container without an own number, what stays could be in either of them. Before something on standby, it fills.
      if (!sources.get(b.source).piece.net.size || isOnStandby(q, b) || !r.runs[b.id]) continue;
      q.links = q.links.filter((u) => u.id !== l.id);
      const box = { id: "box", source: STORAGE, at: [0, 0, 500], turns: 0, full: true, ...(b.in && { in: b.in }) };
      q.places.push(box);
      connect(q, sources, a, box, l.item);
      connect(q, sources, box, b, l.item);
      same("one more container changes something", q);
    }
    // A lock on all, or on one outpost. Without the lock, all is as it was.
    for (const some of [p.places, ...p.outposts.map((o) => [o])]) {
      const q = copy(p),
        s = solve(q),
        own = copy(q);
      for (const u of lockable(q, sources, s, some.map((u) => q.places.find((v) => v.id === u.id) ?? q.outposts.find((v) => v.id === u.id)))) lock(q, sources, s, u); // prettier-ignore
      // What is locked stands as it was built. Only what it makes can be another number, because others can get more or less.
      const held = solve(q);
      for (const u of q.places) {
        if (!u.lock) continue;
        const { copies, speed } = held.copies[u.id];
        if (copies && copies !== s.copies[u.id].copies) fault("a lock changes a count", `${u.id}: ${s.copies[u.id].copies} and then ${copies}`);
        if (
          (speed > u.clock * 1.0005 && signOf(u, "clock") !== ">") ||
          (u.lock.clock && signOf({ clock: 1, signs: u.lock.signs }, "clock") === "<" && !near(u.clock, u.lock.clock))
        )
          fault("a lock changes the clock speed that is available", `${u.id}: ${u.clock}, ${speed}`);
      }
      // It asks for nothing more, and nothing makes less. Where there is too little, the belts share it as splitters do, and a machine can get less
      // than in the plan: then one that fills a container does not get all of its clock speed.
      const says = (o, u) => o.unmet.some((m) => m.id === u.id) || o.problems.some((m) => m.place === u.id),
        full = (u) => held.copies[u.id].speed * (held.copies[u.id].efficiency ?? 1) > u.clock * 0.9995,
        short =
          s.unmet.length > 0 ||
          q.places.some((u) => u.fills && (q.links.some((l) => l.from === u.id) || r.problems.some((o) => o.place === u.id))) ||
          q.places.some((u) => held.asBuilt.includes(u.id) && !full(u));
      // They fill the containers at their full clock speed, as in the game, thus some machines do more. An end without an output of the person
      // makes what it gets, and that is less beside a built machine that takes its part. All others say so when they get less.
      for (const u of short ? [] : q.places.filter((u) => !u.output?.auto))
        if (![STORAGE, INDUSTRIAL, DEPOT, SINK].includes(u.source) && !held.asBuilt.includes(u.id) && !says(held, u) && held.runs[u.id] < (s.runs[u.id] ?? 0) * 0.9995 - 0.01)
          fault("a lock makes a machine do less", `${u.id}: ${s.runs[u.id]} and then ${held.runs[u.id]}`);
      // A built machine shares what it makes as a splitter does: of two machines after it, one gets less only if it has enough. That can be seen
      // where the one with less has only this input, is locked, and fills a container or a sink: then it has all of its clock speed.
      for (const u of q.places.filter((u) => u.lock))
        for (const a of q.links.filter((l) => l.from === u.id))
          for (const b of q.links.filter((l) => l.from === u.id && l.item === a.item && l.id !== a.id)) {
            const [to, other] = [a, b].map((l) => q.places.find((v) => v.id === l.to)),
              inputs = [...sources.get(to.source).piece.net.values()].filter((v) => v < 0).length;
            if (inputs !== 1 || !sources.get(other.source).piece.net.size || !held.asBuilt.includes(to.id)) continue;
            evenly++;
            if ((held.flows[a.id] ?? 0) < (held.flows[b.id] ?? 0) - 0.01 && !full(to))
              fault("a splitter gives a machine less that wants more", `${a.id}: ${held.flows[a.id]}, ${b.id}: ${held.flows[b.id]}`);
          }
      // And only as fast as the containers take it: nothing that a locked machine makes has nowhere to go.
      const left = (o, u) =>
        Math.max(
          0,
          ...[...sources.get(u.source).piece.net].map(([item, rate]) => {
            const own = q.links.filter((l) => l.from === u.id && l.item === item);
            return rate > 0 && own.length ? (o.runs[u.id] ?? 0) * rate - own.reduce((sum, l) => sum + (o.flows[l.id] ?? 0), 0) : 0;
          }),
        );
      for (const u of q.places)
        if (u.lock && signOf(u, "clock") === "<" && left(held, u) > left(s, u) + 0.05)
          fault("a locked machine makes what has nowhere to go", `${u.id}: ${left(s, u)} and then ${left(held, u)}`);
      q.places.forEach(unlock);
      same("lock and unlock changes something", q);
      for (const u of [...q.places, ...own.places]) delete u.most;
      if (JSON.stringify(q.places.map((u) => Object.entries(u).sort())) !== JSON.stringify(own.places.map((u) => Object.entries(u).sort())))
        fault("unlock does not give back the numbers");
    }
    same("a saved plan gives something else", readPlan(JSON.stringify({ composer: 1, ...copy(p) })));
    // The order in which a person adds things says nothing.
    {
      const q = copy(made);
      q.places.reverse();
      q.links.reverse();
      same("the order changes something", q);
    }
  } catch (e) {
    fault(process.env.SHOW ? e.stack.slice(0, 400) : String(e));
  }
  for (const [f, more] of faults) wrong.set(f, [...(wrong.get(f) ?? []), [n, more, made]]);
}
for (const [f, l] of wrong)
  check(
    false,
    `${f}: ${l.length} of ${COUNT} random factories, such as number ${l[0][0]}, ${l[0][1]}${process.env.SHOW ? "\n" + JSON.stringify(l.sort((a, b) => a[2].places.length - b[2].places.length)[0]) : ""}`,
  );
if (process.env.SHOW) console.log(`${evenly} pairs of belts at a built machine`);
finish("Containers and depots give the same, however they stand in outposts");
