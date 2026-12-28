// Makes the example of the app from the blueprint guide (https://github.com/nixpulvis/satisfactory-guide):
//
//   npm run example -- ../satisfactory-guide
//
// src/example/blueprints.json has all blueprints of the guide, as they are in its files for the game. The app reads them the same way as a file:
// it does not know about the guide. checks/guide.json has the numbers of the guide, and checks/composer.mjs compares
// what the app finds with them. The guide needs its packages (npm install), because its data uses them.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { pieceOf } from "satisfactory-blueprint-viewer/plan";

const GUIDE_DIR = path.resolve(process.argv[2] ?? "../satisfactory-guide"),
  load = (f) => import(pathToFileURL(path.join(GUIDE_DIR, f)).href),
  data = (f) => load("src/guide/data/" + f),
  { BLUEPRINTS, SIZES } = await data("1-blueprints.js"),
  { isFluid } = await data("2-recipes.js"),
  { ITEMS, sized } = await data("3-items.js"),
  { ALTS, itemOf } = await data("35-alternates.js"),
  { flow, lanesOf } = await data("4-lanes.js"),
  { DESIGNS, PLAN, needs } = await data("5-designs.js"),
  { blueprintName } = await data("93-folders.js"),
  // The files of the guide, with the recipes of each item. pack has each building once, because most of them are in many blueprints.
  { pack } = await load("tools/factory.mjs"),
  { buildings, files } = pack();

/** All blueprints of the guide: the standard ones, their smaller sizes, and the alternates. */
const GUIDE = [
  ...ITEMS.flatMap((it) =>
    (SIZES[it.c] ? SIZES[it.c].map((_, i) => i + 1) : [0])
      .filter((n) => !n || n <= Object.keys(it.s).length)
      .map((n) => ({ id: n ? `${it.id}:${n}` : it.id, item: n ? sized(it, n) : it, full: !n || n === Object.keys(it.s).length })),
  ),
  ...ALTS.map((it) => ({ id: it.id, item: it, full: true, alt: true })),
].map((e) => ({ ...e, name: blueprintName(e.item), size: (BLUEPRINTS[e.item.c].size ?? 32) / 8 }));

const write = (file, lines) => {
  const to = path.join(import.meta.dirname, "..", file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, lines);
  console.log(`${file}: ${Math.round(lines.length / 1000)} kB`);
};
const rows = (l) => "[\n" + l.map((v) => "    " + JSON.stringify(v)).join(",\n") + "\n  ]";
/** The number of each building that the example uses. */
const numbers = new Map(),
  numberOf = (i) => {
    if (!numbers.has(i)) numbers.set(i, numbers.size);
    return numbers.get(i);
  };
const examples = GUIDE.map(({ id, name, full, alt, size }) => ({ id, name, ...(full && { full }), ...(alt && { alt }), size, buildings: files[name].map(numberOf) }));
write("src/example/blueprints.json", `{\n  "buildings": ${rows([...numbers.keys()].map((i) => buildings[i]))},\n  "examples": ${rows(examples)}\n}\n`);

// The numbers of the guide.
const blueprints = GUIDE.map(({ id, item }) => {
  const lanes = lanesOf(item),
    { i, out } = flow(item),
    count = (way) => [false, true].map((pipe) => lanes.filter((l) => l.way === way && isFluid(l.item) === pipe).length);
  // An item that a machine gives back counts only once in the app: what goes in, less what comes out.
  if (item.by && i[item.by[0]]) i[item.by[0]] -= item.by[1];
  return {
    id,
    // How many belts and pipes.
    in: count("In"),
    out: count("Out"),
    // The Manufacturer and the Blender have lanes that some items do not use. Those are free belts too, and any item can go on them.
    ...(["maker", "blend"].includes(item.c) && { more: true }),
    needs: Object.values(i).sort((x, y) => x - y),
    makes: out,
  };
});
const idOf = (k) => {
  const name = blueprintName(itemOf(k)),
    e = GUIDE.find((g) => g.name === name);
  if (!e) throw new Error(`${k} is not in the list of blueprints`);
  return e;
};
/** What one blueprint makes and uses. */
const netOf = ({ name, size }) =>
  pieceOf({
    ...{ name, description: "", designer: [size, size, size], cost: [], gameBuild: 0 },
    buildings: files[name].map((i) => ({ rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...buildings[i] })),
  }).net;
const designs = Object.entries(DESIGNS).flatMap(([id, list]) =>
  list.map((step) => {
    const want = needs(id, step),
      net = netOf(idOf(id));
    return {
      name: `${id} ${step.n}`,
      end: idOf(id).id,
      item: Object.keys(net).find((i) => net[i] > 0),
      rate: step.rate,
      makes: Object.fromEntries([...PLAN[id].rows, id].map((k) => [idOf(k).id, want[k]])),
    };
  }),
);
write("checks/guide.json", `{\n  "blueprints": ${rows(blueprints)},\n  "designs": ${rows(designs)}\n}\n`);
