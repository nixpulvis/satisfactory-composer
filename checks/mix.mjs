// The mix of several sources at one input: each brings its share, also through containers, and it goes with the plan.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { machineSource } from "../src/machines.ts";
import { junctionSource } from "../src/junctions.ts";
import { readPlan } from "../src/mend.ts";
import { mixable, withShare } from "../src/mix.ts";
import { addOutpost, paste } from "../src/outposts.ts";
import { connect, giveWork, newId, work } from "../src/plan.ts";
import { MERGER, PRIORITY, SPLITTER, STORAGE, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const BIOMASS = Item.of("Desc_GenericBiomass"),
  FUEL = Item.of("Desc_Biofuel"),
  WOOD = Item.of("Desc_Wood"),
  LEAVES = Item.of("Desc_Leaves"),
  sources = new Map([[STORAGE, storageSource(STORAGE)]]),
  machine = (recipe) => {
    const key = "machine:" + recipe;
    if (!sources.has(key)) sources.set(key, machineSource(key));
    return key;
  },
  near = (a, b) => Math.abs((a ?? 0) - b) < 1e-3;

/** Biomass from wood and from leaves for 100/min of Solid Biofuel, each from a container that the person fills by hand. */
function biofuel(more = {}) {
  const p = { places: [], links: [] },
    put = (id, source) => p.places.push({ id, source, x: p.places.length * 100, y: 0, z: 0, turn: 0, ...more[id] });
  put("woodBox", STORAGE);
  put("leafBox", STORAGE);
  put("wood", machine("Recipe_Biomass_Wood"));
  put("leaves", machine("Recipe_Biomass_Leaves"));
  put("fuel", machine("Recipe_Biofuel"));
  at(p, "fuel").output ??= { item: FUEL, rate: 100 };
  join(p, "woodBox", "wood", WOOD);
  join(p, "leafBox", "leaves", LEAVES);
  join(p, "wood", "fuel", BIOMASS);
  join(p, "leaves", "fuel", BIOMASS);
  giveWork(p, sources);
  return p;
}
function at(p, id) {
  return p.places.find((q) => q.id === id);
}
function join(p, from, to, item) {
  const wrong = connect(p, sources, at(p, from), at(p, to), item);
  check(!wrong, `${from} > ${to}: ${wrong}`);
}
const linkOf = (p, from) => p.links.find((l) => l.from === from).id;
function mix(p, share) {
  at(p, "fuel").mix = new ItemMap([[BIOMASS, { [linkOf(p, "wood")]: 1 - share, [linkOf(p, "leaves")]: share }]]);
  giveWork(p, sources);
  return p;
}
/** What the person has to collect. */
function collects(name, p, wood, leaves) {
  const r = work(p, sources);
  check(
    near(r.needs.woodBox?.get(WOOD), wood) && near(r.needs.leafBox?.get(LEAVES), leaves),
    `${name}: ${r.needs.woodBox?.get(WOOD)} wood and ${r.needs.leafBox?.get(LEAVES)} leaves, not ${wood} and ${leaves}`,
  );
  return r;
}
collects("without a mix", biofuel(), 40, 0);
for (const share of [0, 0.25, 0.5, 0.75, 1]) collects(`${share} of leaves`, mix(biofuel(), share), 40 * (1 - share), 400 * share);
{
  const r = collects("a mix with a limit", mix(biofuel({ leaves: { limit: 1 } }), 0.5), 12, 120);
  check(
    r.problems.some((q) => q.place === "fuel" && q.text.includes("because Constructor: Biomass (Leaves) is limited to")),
    `why a mix makes less: ${r.problems.map((q) => q.text)}`,
  );
}
{
  // Both sources can be containers. One that a machine fills and one that the person fills then share the work.
  const p = biofuel();
  p.links = p.links.filter((l) => l.to !== "fuel");
  p.places.push({ ...at(p, "woodBox"), id: "a" }, { ...at(p, "woodBox"), id: "b" });
  join(p, "wood", "a", BIOMASS);
  for (const id of ["a", "b"]) join(p, id, "fuel", BIOMASS);
  check(near(work(p, sources).needs.b?.get(BIOMASS), 0), "a machine comes before the hand");
  at(p, "fuel").mix = new ItemMap([[BIOMASS, { [linkOf(p, "a")]: 0.25, [linkOf(p, "b")]: 0.75 }]]);
  giveWork(p, sources);
  const r = work(p, sources);
  check(near(r.needs.b?.get(BIOMASS), 150) && near(r.flows[linkOf(p, "a")], 50), `a mix of containers: ${JSON.stringify(r.flows)}`);
}
{
  // The mix follows the connections.
  const p = mix(biofuel(), 0.25);
  p.places.push({ ...at(p, "wood"), id: "more" });
  join(p, "more", "fuel", BIOMASS);
  giveWork(p, sources);
  const shares = () => at(p, "fuel").mix?.get(BIOMASS);
  check(shares()[linkOf(p, "more")] === 0 && near(shares()[linkOf(p, "leaves")], 0.25), "a new connection has no share yet");
  const third = withShare(shares(), linkOf(p, "more"), 0.2);
  check(near(third[linkOf(p, "wood")], 0.6) && near(third[linkOf(p, "leaves")], 0.2), "the others keep their shares of the rest");
  at(p, "fuel").mix = new ItemMap([[BIOMASS, third]]);
  p.links = p.links.filter((l) => l.from !== "wood");
  giveWork(p, sources);
  check(near(shares()[linkOf(p, "leaves")], 0.5), "without a connection, the others share all");
  p.links = p.links.filter((l) => l.from !== "more");
  giveWork(p, sources);
  check(!at(p, "fuel").mix, "one connection has no mix");
}
{
  const p = mix(biofuel(), 0.5),
    old = new Set(p.places.map((q) => q.id));
  paste(p, { places: p.places, links: p.links, outposts: [] }, addOutpost(p).id, newId);
  giveWork(p, sources);
  const copy = p.places.find((q) => !old.has(q.id) && q.output?.item === FUEL),
    r = work(p, sources);
  check(
    p.links.filter((l) => l.to === copy.id).every((l) => near(r.flows[l.id], 100)),
    `a copy keeps the mix: ${JSON.stringify(copy.mix)}`,
  );
  const saved = readPlan(JSON.stringify({ composer: 1, ...mix(biofuel(), 0.5) }));
  collects("a saved plan", saved, 20, 200);
  const bad = readPlan(JSON.stringify({ composer: 1, ...biofuel({ fuel: { mix: new ItemMap([[BIOMASS, { x: "much" }]]) } }) }));
  check(!at(bad, "fuel").mix, "a mix that is no number");
}
{
  // What the person can put in is a rate of the container.
  const p = biofuel();
  at(p, "woodBox").asks = new ItemMap([[WOOD, 10]]);
  giveWork(p, sources);
  check(at(p, "woodBox").asks?.get(WOOD) === 10, "a container that nothing fills keeps its rate");
  const r = collects("with less wood, leaves bring the rest", p, 10, 300);
  check(!r.problems.some((q) => !q.tight), `with less wood: ${r.problems.map((q) => q.text)}`);
  check(
    Object.keys(r.flows).every((id) => p.links.some((l) => l.id === id)),
    "with less wood: a connection that nobody made",
  );
}
// A share stays the same through mergers and splitters: two machines for the leaves come together, and one box sends wood to a splitter.
{
  for (const key of [MERGER, SPLITTER, PRIORITY]) sources.set(key, junctionSource(key));
  for (const merger of [MERGER, PRIORITY]) {
    const p = biofuel();
    for (const [id, source] of Object.entries({ merger, more: machine("Recipe_Biomass_Leaves"), splitter: SPLITTER }))
      p.places.push({ id, source, x: p.places.length * 100, y: 0, z: 0, turn: 0 });
    p.links = p.links.filter((l) => l.from !== "leaves" && l.from !== "woodBox");
    join(p, "leafBox", "more", LEAVES);
    join(p, "leaves", "merger", BIOMASS);
    join(p, "more", "merger", BIOMASS);
    join(p, "merger", "fuel", BIOMASS);
    join(p, "woodBox", "splitter", WOOD);
    join(p, "splitter", "wood", WOOD);
    for (const share of [0.25, 0.5]) {
      at(p, "fuel").mix = new ItemMap([[BIOMASS, { [linkOf(p, "wood")]: 1 - share, [linkOf(p, "merger")]: share }]]);
      giveWork(p, sources);
      const r = collects(`a mix behind a ${merger}, ${share}`, p, 40 * (1 - share), 400 * share);
      check(near(r.flows[linkOf(p, "merger")], 200 * share), `a mix behind a ${merger}: ${r.flows[linkOf(p, "merger")]}`);
    }
  }
}
// Water that comes back goes first, thus nobody can mix it.
{
  const p = { places: [], links: [] };
  for (const [id, recipe] of Object.entries({ alumina: "Recipe_AluminaSolution", scrap: "Recipe_AluminumScrap" }))
    p.places.push({ id, source: machine(recipe), x: p.places.length * 100, y: 0, z: 0, turn: 0 });
  p.places.push({ ...p.places[1], id: "other" });
  join(p, "alumina", "scrap", Item.of("Desc_AluminaSolution"));
  for (const id of ["scrap", "other"]) join(p, id, "alumina", Item.of("Desc_Water"));
  check(!mixable(p, sources, at(p, "alumina"), Item.of("Desc_Water")).length, "water that comes back is no mix");
}
finish("Sources share an input as the person wants");
