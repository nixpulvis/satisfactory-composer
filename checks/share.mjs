// Plans that come from somebody else: damaged ones, ones without their blueprint files, and what the page does with them.
import { Item } from "satisfactory-engine/factory";
import { PlanFiles } from "../src/loaders.ts";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { mendParts, readPlan } from "../src/mend.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { missingSource } from "../src/missing.ts";
import { mendOutposts, tradeOf } from "../src/outposts.ts";
import { connect, makeRoom, spacesOf, work } from "../src/plan.ts";
import { STORAGE, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const same = (a, b, text) => check(JSON.stringify(a) === JSON.stringify(b), `${text}: ${JSON.stringify(a)}, and not ${JSON.stringify(b)}`),
  text = (data) => JSON.stringify({ composer: 1, places: [], links: [], ...data }),
  place = (id, more) => ({ id, source: "storage", at: [0, 0, 0], turns: 0, ...more });

// A good plan comes back as it was.
{
  const places = [
      place("a", { at: [-12.5, 4, 88], turns: 3, limit: 0, clock: 2.5, built: 2, node: [-40, 12.5], in: "o", output: { item: "Desc_Wire", rate: 0.5, most: true }, stack: { rows: 2, floors: 3, auto: true }, back: true, most: { x: 2 } }), // prettier-ignore
      place("b", { limit: 1.5 }),
    ],
    links = [{ id: "a", from: "a", fromPort: "1", to: "b", toPort: "", item: "Desc_Wire", way: "belt" }],
    outposts = [{ id: "o", name: "<b>", node: [1, 2], drawn: true, spread: 1 }],
    files = [{ name: "A/B", sbp: "AAAA", sbpcfg: "AA" }],
    plan = readPlan(text({ places, links, outposts, files, manual: true, drawn: true, spread: 3 }));
  for (const [k, v] of Object.entries({ places, links, outposts, files, manual: true, drawn: true, spread: 3 })) {
    const sorted = (o) => (o && typeof o === "object" && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).sort().map(([n, w]) => [n, sorted(w)])) : Array.isArray(o) ? o.map(sorted) : o); // prettier-ignore
    same(sorted(JSON.parse(JSON.stringify(plan[k]))), sorted(v), `a good plan keeps its ${k}`);
  }
}
// In older plans, the output is the goal.
same(readPlan(text({ places: [place("a", { goal: { item: "Desc_Wire", rate: 30 }, signs: { goal: "<" } })] })).places[0], { ...place("a"), signs: { output: "<" }, output: { item: "Desc_Wire", rate: 30 } }, "a plan with a goal"); // prettier-ignore
// In older plans, all outposts have the step of the factory.
for (const spread of [undefined, 4]) same(readPlan(text({ places: [], outposts: [{ id: "o", name: "O" }], spread })).outposts[0].spread, spread ?? 2, "the step of an old outpost");
// Bad values go, and the rest stays.
{
  const bad = [NaN, null, "5", {}, [], -Infinity, 1e300, -3, true],
    clean = JSON.stringify(place("a"));
  for (const k of ["limit", "clock", "output", "stack", "node", "built"])
    for (const v of bad) {
      const [p] = readPlan(text({ places: [place("a", { [k]: v })] })).places;
      // The page can have any clock speed and any mark for what is built. A count that is too high becomes the highest one.
      check(JSON.stringify(p) === clean || (v === 1e300 && p[k] === (k === "limit" ? 1000 : v)), `${k} ${JSON.stringify(v)} gives ${JSON.stringify(p)}`);
    }
  for (const k of [0, 1, 2]) for (const v of [NaN, "5", {}, 1e12]) same(readPlan(text({ places: [place("a", { at: [0, 0, 0].with(k, v) })] })).places[0].at[k], 0, `at ${k} ${v}`);
  for (const at of [undefined, 5, "abc", []]) same(readPlan(text({ places: [place("a", { at })] })).places[0].at, [0, 0, 0], `at ${JSON.stringify(at)}`);
  same([-1, 7, 1.5, "x"].map((turns) => readPlan(text({ places: [place("a", { turns })] })).places[0].turns), [3, 3, 0, 0], "turns"); // prettier-ignore
  // Plans from before have x, y, z and turn, and other names for the two files.
  {
    const { at, turns, ...old } = place("a"),
      plan = readPlan(text({ places: [{ ...old, x: 8, y: 4, z: -16, turn: 5 }], files: [{ name: "A", main: "AAAA", config: "AA" }] }));
    same(plan.places[0], { ...old, at: [8, 4, -16], turns: 1 }, "a place from before");
    same(plan.files, [{ name: "A", sbp: "AAAA", sbpcfg: "AA" }], "files from before");
  }
  same(readPlan(text({ places: [place("a"), null, place("a"), place(""), place("__proto__"), place(5), { id: "z" }, place("b")] })).places.map((p) => p.id), ["a", "b"], "places without a good id or source"); // prettier-ignore
  same(readPlan(text({ places: [], links: [null, 5, { id: "l", from: "a", to: "b", item: "x" }, { id: "l", from: "a", to: "b", item: "y" }, { id: "m", from: "a", to: "b", item: "z", way: "skyway" }, { id: "n", from: 1 }] })).links.map(({ id, item, fromPort, way }) => [id, item, fromPort, way]), [["l", "x", "", undefined], ["m", "z", "", "resource"]], "connections"); // prettier-ignore
  same(mendParts({ places: 5, links: null, outposts: {}, files: "abc" }), { places: [], links: [], outposts: [], files: [] }, "lists that are none");
  const loop = readPlan(text({ places: [place("a", { in: "p" }), place("b", { in: "?" })], outposts: [{ id: "p", name: 5, in: "q" }, { id: "q", name: "Q", in: "p" }, null] })); // prettier-ignore
  mendOutposts(loop);
  same([loop.outposts.filter((o) => o.in).length, loop.outposts[0].name, loop.places.map((p) => p.in)], [1, "Outpost", ["p", undefined]], "outposts in each other");
  for (const t of ["", "5", "null", "{}", text({ composer: 2 }), text({ places: {} }), text({ places: [null, { id: "z" }] })]) {
    let ok = false;
    try {
      readPlan(t);
    } catch {
      ok = true;
    }
    check(ok, `${t} is not a plan`);
  }
}
// A file that can't be read is not lost, and it does not stop the others.
{
  const { error } = console;
  console.error = () => {};
  const { blueprints, problems, bad } = await new PlanFiles([
    { name: "x", sbp: "%%%" },
    { name: "y", sbp: "AAAA" },
  ]).load();
  console.error = error;
  same([blueprints.length, problems.length, bad.map((f) => f.name)], [0, 2, ["x", "y"]], "files that can't be read");
}
// Without its file, a blueprint keeps the openings of each plan that has it, also if two plans use the same ids.
{
  const link = (id, from, fromPort, to, toPort, item) => ({ id, from, fromPort, to, toPort, item }),
    key = "file:Own",
    own = (id) => place(id, { source: key }),
    a = { places: [own("p1"), place("p2")], links: [link("l", "p1", "o1", "p2", "", Item.of("Desc_Wire"))] },
    b = { places: [own("p2"), place("p1")], links: [link("l", "p1", "", "p2", "i1", Item.of("Desc_Water"))] },
    ports = (...plans) => missingSource(key, "Own", plans).piece.ports.map((q) => [q.id, q.out, q.pipe, q.items].join(" "));
  same(ports(a), ["o1 true false Desc_Wire"], "openings in one plan");
  same(ports(a, b), ["o1 true false Desc_Wire", "i1 false true Desc_Water"], "openings in two plans");

  const sources = new Map([
      [key, missingSource(key, "Own", [a])],
      [STORAGE, storageSource()],
    ]),
    plan = { ...a, places: [{ ...a.places[0], in: "o" }, a.places[1]], outposts: [{ id: "o", name: "O" }] },
    trade = tradeOf(plan, sources, work(plan, sources), "o");
  same([[...trade.in.keys()], [...trade.out.keys()]], [[], [Item.of("Desc_Wire")]], "an outpost shows what goes to a blueprint without its file");
}
// The buildings of a mine take all of its space, thus the page sees when something stands in it.
for (const i of RAW) {
  const { space, built } = mineSource(mineKey(i)).piece;
  same(built, space, `the space of ${i}`);
}
// Two blueprints can share a foundation. One that gets larger moves only what is in its way.
{
  const own = machineSource(machineKey(usualMachine(Item.of("Desc_IronIngot")))),
    small = { ...own, key: "small", piece: { ...own.piece, space: { min: [-8, 0, -8], max: [8, 8, 8] }, built: { min: [-6, 0, -6], max: [6, 8, 6] } } },
    sources = new Map([
      ["small", small],
      [own.key, own],
    ]),
    plan = {
      places: [place("a", { source: "small" }), place("b", { source: "small", at: [12, 0, 0] }), place("c", { source: own.key, at: [0, 0, 200], limit: 1 })],
      links: [],
      manual: true,
    },
    copies = (n) => ({ a: { copies: 1, speed: 1 }, b: { copies: 1, speed: 1 }, c: { copies: n, speed: 1 } }),
    before = spacesOf(plan, sources, copies(1));
  check(!work(plan, sources).problems.some((q) => q.tight), "blueprints that share a foundation have no warning");
  makeRoom(plan, sources, copies(6), before);
  same(plan.places.map((p) => [p.at[0], p.at[2]]), [[0, 0], [12, 0], [0, 200]], "nothing moves that is not in the way"); // prettier-ignore
  // The same two, and now one of them is what gets larger.
  const old = spacesOf(plan, sources, copies(1));
  makeRoom(plan, sources, { ...copies(1), a: { copies: 3, speed: 1 } }, old);
  check(plan.places[1].at[0] > 12 || plan.places[1].at[2] > 0, "what is in the way makes room");
}
{
  // One that gets larger to the other side still shares its foundation.
  const one = machineSource(machineKey(usualMachine(Item.of("Desc_IronIngot")))),
    small = { ...one, key: "small", piece: { ...one.piece, space: { min: [-8, 0, -8], max: [8, 8, 8] }, built: { min: [-6, 0, -6], max: [6, 8, 6] } } },
    sources = new Map([["small", small]]),
    copies = (n) => ({ a: { copies: n, speed: 1 }, b: { copies: 1, speed: 1 } });
  for (const [k, by] of [
    ["x", -12],
    ["z", -12],
  ]) {
    // prettier-ignore
    const plan = { places: [place("a", { source: "small" }), place("b", { source: "small", at: k === "x" ? [by, 0, 0] : [0, 0, by] })], links: [], manual: true };
    makeRoom(plan, sources, copies(3), spacesOf(plan, sources, copies(1)));
    same(plan.places.map((p) => [p.at[0], p.at[2]]), [[0, 0], k === "x" ? [-12, 0] : [0, -12]], `a neighbour on the other side stays (${k})`); // prettier-ignore
  }
}
finish("Plans from somebody else are safe to open");
