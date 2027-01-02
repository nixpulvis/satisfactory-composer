// Random factories with containers that fill, depots, sinks and outposts with rates: nothing comes from nowhere or gets lost, no depot takes more than it
// uploads, and what fills a container takes nothing from the rates that are set. For more of them: COUNT=10000 SEED=2 node checks/filling.mjs
import { Item, ItemMap } from "satisfactory-engine/factory";
import { sendOut } from "../src/outposts.ts";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { planIn } from "../src/saved.ts";
import { mixable } from "../src/mix.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { DEPOT, SINK, STORAGE, UPLOADS, sinkSource, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const COUNT = +(process.env.COUNT ?? 1000),
  /** Factories where a container that fills keeps what a machine behind it needs: issue 134. */
  KNOWN = [340, 644, 705, 747],
  kept = [],
  INGOT = Item.of("Desc_IronIngot"),
  COPPER = Item.of("Desc_CopperIngot"),
  users = new ItemMap([
    [INGOT, Item.of("Desc_IronPlate")],
    [COPPER, Item.of("Desc_Wire")],
  ]),
  sources = new Map([...[STORAGE, DEPOT].map((k) => [k, storageSource(k)]), [SINK, sinkSource()]]);
for (const item of [INGOT, COPPER, ...users.values()]) sources.set(item.key, { ...machineSource(machineKey(usualMachine(item))), key: item.key });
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
  many = (n) => Math.floor(random() * n);

/** If the person set nothing at the end of a line. */
const isFree = (q) => q.output?.most && q.limit === undefined;

function factory() {
  const items = maybe(0.4) ? [INGOT, COPPER] : [INGOT],
    site = maybe(0.25),
    p = {
      places: [],
      links: [],
      upload: pick(UPLOADS),
      ...(site && {
        outposts: [
          {
            id: "o",
            name: "Site",
            rates: { ...(maybe(0.4) && { out: new ItemMap([[INGOT, pick([20, 50])]]) }), ...(maybe(0.5) && { in: new ItemMap([[pick(items), pick([15, 40, 100])]]) }) },
          },
        ],
      }),
    },
    put = (source, more) => {
      const q = { id: `p${p.places.length}`, source, at: [p.places.length * 100, 0, 0], turns: 0, ...more, ...(site && maybe(0.5) && { in: "o" }) };
      p.places.push(q);
      return q;
    },
    list = (n, make) => Array.from({ length: n }, make),
    output = (item, rates) => maybe(0.5) && { output: { item, rate: pick(rates) } },
    boxes = list(1 + many(3), () => put(STORAGE)),
    rests = [...list(many(3), () => put(DEPOT)), ...list(+maybe(0.3), () => put(SINK))];
  for (const item of items) {
    const makers = list(1 + +maybe(0.25), () => put(item.key, { ...output(item, [30, 60, 90, 180]), ...(maybe(0.3) && { limit: pick([1, 2, 3.5, 6]) }) })),
      ends = [...rests, ...list(many(3), () => put(users.get(item).key, output(users.get(item), [10, 20, 40, 80])))],
      join = (a, b) => b && a !== b && connect(p, sources, a, b, item);
    for (const m of makers) {
      join(m, pick(boxes));
      if (maybe(0.3)) join(m, pick([...boxes, ...ends]));
    }
    // Most containers bring on to later ones. Some make a loop.
    boxes.forEach((c, i) => list(many(3), () => join(c, pick([...boxes.filter((_, k) => k > i || maybe(0.1)), ...ends]))));
    for (const c of boxes) {
      if (maybe(0.5)) (c.fills ??= new ItemMap()).set(item, pick([5, 20, 60]));
      if (maybe(0.12)) (c.asks ??= new ItemMap()).set(item, pick([60, 100]));
      if (c.in && maybe(0.3) && p.links.some((l) => l.to === c.id && l.item === item)) sendOut(p, c, item, "o");
    }
    for (const d of rests) if (d.source === DEPOT && maybe(0.2)) (d.asks ??= new ItemMap()).set(item, pick([5, 20, 45]));
  }
  giveWork(p, sources);
  // Some have a mix of their sources.
  for (const q of p.places)
    for (const item of items) {
      const links = maybe(0.3) ? mixable(p, sources, q, item) : [];
      if (links.length) q.mix = new ItemMap([[item, Object.fromEntries(links.map((l) => [l.id, 1 / links.length]))]]);
    }
  giveWork(p, sources);
  return { p, items };
}
for (let n = 0; n < COUNT; n++) {
  const { p, items } = factory(),
    text = JSON.stringify(p),
    r = work(p, sources),
    say = (ok, what) => check(ok, `factory ${n}, ${what}: ${text}`),
    sum = (end, id, item) => p.links.reduce((all, l) => all + (l[end] === id && (!item || l.item === item) ? (r.flows[l.id] ?? 0) : 0), 0),
    out = (q, item) => sum("from", q.id, item) + (r.spare[q.id]?.get(item) ?? 0),
    /** The ingot that a smelter makes. */
    madeBy = (q) => items.find((i) => i.key === q.source),
    /** If a machine brings the item, also through containers. Without one, it comes from outside the plan. */
    isFed = (id, item, seen = []) =>
      p.links.some((l) => {
        if (l.to !== id || l.item !== item || seen.includes(l.from)) return false;
        return p.places.find((q) => q.id === l.from).source !== STORAGE || isFed(l.from, item, [...seen, id]);
      });
  say(
    [...Object.values(r.flows), ...Object.values(r.full)].every((v) => v > -1e-6 && v < Infinity),
    "a rate that is no number",
  );
  say(
    [r.flows, r.full].every((q) => Object.keys(q).every((id) => p.links.some((l) => l.id === id))),
    "a connection that nobody made",
  );
  // No more goes in or out of an outpost than its rates permit, and a machine makes nothing that the person did not ask for and nobody can take.
  for (const o of p.outposts ?? []) {
    const isIn = (id) => p.places.find((q) => q.id === id).in === o.id,
      cross = (item, out) => p.links.reduce((all, l) => all + (l.item === item && isIn(out ? l.from : l.to) && !isIn(out ? l.to : l.from) ? (r.flows[l.id] ?? 0) : 0), 0);
    for (const way of ["in", "out"])
      for (const [item, rate] of o.rates[way] ?? []) {
        const now = cross(item, way === "out");
        say(now < rate + 0.01, `${now} of ${item} go ${way}, and only ${rate} can`);
      }
    for (const q of p.places)
      if (madeBy(q) && q.output?.auto && !q.sends && !(q.in && o.rates.out?.has(madeBy(q))))
        say(!(r.spare[q.id]?.get(madeBy(q)) > 0.01), `${q.id} makes ${r.spare[q.id]?.get(madeBy(q))} for nothing`);
  }
  for (const q of p.places) {
    // Both ends of a connection have the same rate. If nothing fills a container, the person does that by hand, and only there.
    const item = items.find((i) => users.get(i).key === q.source);
    if (item && p.links.some((l) => l.to === q.id)) {
      say(Math.abs(sum("to", q.id) + sources.get(q.source).piece.net.get(item) * r.runs[q.id]) < 0.01, `${q.id} uses something else than what comes in`);
      say(!(r.needs[q.id].get(item) > 0.01), `${q.id} needs more from outside`);
    }
    for (const shares of q.mix?.values() ?? [])
      for (const [id, share] of Object.entries(shares)) say(Math.abs(r.flows[id] - share * sum("to", q.id)) < 0.01, `${q.id} does not keep its mix`);
    if (q.source === STORAGE) for (const i of items) say(!(r.needs[q.id]?.get(i) > 0.01) || !isFed(q.id, i), `${q.id} is filled by hand, too`);
    if (q.source === DEPOT) say(sum("to", q.id) < p.upload + 1e-3, `${q.id} takes too much`);
    if (madeBy(q)) {
      const made = 30 * r.runs[q.id];
      say(Math.abs(made - out(q, madeBy(q))) < 0.01, `${q.id} loses something`);
      say(made < Math.min(30 * (q.limit ?? Infinity), q.output && !q.output.auto ? q.output.rate : Infinity) + 0.01, `${q.id} makes too much`);
    }
    for (const [item, rate] of (q.source === STORAGE && q.asks) || []) {
      const less = isFed(q.id, item) && sum("to", q.id, item) < rate - 0.1;
      if (less)
        say(
          r.problems.some((o) => o.place === q.id && o.text.includes(item === INGOT ? "Iron" : "Copper")),
          `${q.id} says nothing about its Input rate`,
        );
    }
    if (q.source !== STORAGE) continue;
    for (const item of items) {
      const stays = sum("to", q.id, item) - out(q, item),
        fill = q.fills?.get(item);
      if (!isFed(q.id, item)) continue;
      say(stays > -0.01, `${q.id} gives more than it gets`);
      if (!fill || Math.abs(stays - fill) < 0.1) continue;
      const told = r.problems.some((o) => o.place === q.id && /fills with only|can't fill/.test(o.text) && o.text.includes(item === INGOT ? "Iron" : "Copper"));
      say(told === stays < fill, `${q.id} ${told ? "has a warning for nothing" : "says nothing"}`);
    }
  }
  if (!p.places.some((q) => q.fills)) continue;
  // A machine without a number gets only what the containers leave that it takes from.
  for (const q of p.places)
    for (const [item, rate] of q.fills ?? []) {
      if (!isFed(q.id, item) || sum("to", q.id, item) - out(q, item) > rate - 0.1) continue;
      if (r.problems.some((o) => o.place === q.id && o.text.includes("can't fill"))) continue;
      const free = p.links.find((l) => l.from === q.id && l.item === item && r.flows[l.id] > 0.1 && isFree(p.places.find((u) => u.id === l.to)));
      say(!free, `${free?.to} takes what should fill ${q.id}`);
    }
  const plain = planIn(text);
  for (const q of plain.places) delete q.fills;
  giveWork(plain, sources);
  const before = work(plain, sources);
  // Where there is too little for the set rates of the containers, those can share it in another way.
  if (before.problems.length && p.places.some((q) => q.asks)) continue;
  // A container keeps only what the machines behind it leave, if they have a number. Beside it, they get an even part: fills.mjs looks at that.
  for (const q of p.places)
    for (const item of q.fills?.keys() ?? []) {
      if (sum("to", q.id, item) - out(q, item) < 0.1) continue;
      const short = p.links
        .filter((l) => l.from === q.id && l.item === item)
        .map((l) => p.places.find((u) => u.id === l.to))
        .find((u) => u.source === users.get(item).key && !isFree(u) && r.runs[u.id] < before.runs[u.id] - 1e-3);
      if (short) kept.push(n);
      say(!short || KNOWN.includes(n), `${q.id} keeps what ${short?.id} needs: it runs ${r.runs[short?.id]} and not ${before.runs[short?.id]}`);
    }
}
if (COUNT >= 1000 && !process.env.SEED)
  check(
    KNOWN.every((n) => kept.includes(n)),
    `KNOWN has a factory that is right now: only ${kept} are wrong`,
  );
finish(`${COUNT} random factories fill their containers with an even part`);
