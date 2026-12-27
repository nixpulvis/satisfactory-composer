// Makes the example of the app from the blueprint guide (https://github.com/nixpulvis/satisfactory-guide):
//
//   npm run example -- ../satisfactory-guide
//
// src/example/blueprints.json has all blueprints of the guide, with the buildings and the ends that a file of the game has. The app reads them
// the same way as a file: it does not know about the guide. checks/guide.json has the numbers of the guide, and checks/composer.mjs compares
// what the app finds with them. The guide needs its packages (npm install), because its data uses them.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { smooth } from "satisfactory-blueprint-viewer/model";
import { markFor, pieceOf } from "satisfactory-blueprint-viewer/plan";

const GUIDE_DIR = path.resolve(process.argv[2] ?? "../satisfactory-guide"),
  data = (f) => import(pathToFileURL(path.join(GUIDE_DIR, "src/guide/data", f)).href),
  { BLUEPRINTS, HIGH, MACHINE, SIZES, wide } = await data("1-blueprints.js"),
  { isFluid, recipeClass } = await data("2-recipes.js"),
  { ITEMS, clock, sized } = await data("3-items.js"),
  { ALTS, itemOf } = await data("35-alternates.js"),
  { flow, hasUpper, lanesOf, partsOf } = await data("4-lanes.js"),
  { DESIGNS, PLAN, needs } = await data("5-designs.js"),
  { blueprintName } = await data("93-folders.js");

// The size of each machine if it is not turned.
const WIDE = { n: 18, r: 10, b: 18 },
  TURNED = [0, Math.SQRT1_2, 0, Math.SQRT1_2],
  STRAIGHT = [0, 0, 0, 1];

/** A blueprint of the guide, with the buildings and the ends that a file of the game has. */
function toBlueprint(it) {
  const c = BLUEPRINTS[it.c],
    Q = c.size || 32,
    W = wide(it.c),
    // The general blueprint has parts that not every recipe uses.
    parts = partsOf(it),
    buildings = [],
    // What a belt can join: a box on the ground, on a deck.
    solid = [],
    // The ends of the belts, the lifts and the pipes.
    ends = [];
  const add = (type, position, more = {}) => {
    const b = { id: type + " " + buildings.length, type, position, rotation: STRAIGHT, scale: [1, 1, 1], ...more };
    buildings.push(b);
    return b;
  };
  const floor = (x0, x1, z0, z1, y) => {
    for (let x = x0; x < x1; x += 8) for (let z = z0; z < z1; z += 8) add("Foundation_8x1_01", [x + 4, y, z + 4]);
  };
  floor(0, W, 0, Q, 0.5);
  if (hasUpper(parts)) floor(0, W, c.deck[0], c.deck[1], 11.5);
  for (const m of parts.m) {
    const at = [m.x, HIGH[m.d], m.z];
    if (m.k === "p") {
      add("PowerPoleMk1", at);
      continue;
    }
    const joint = m.k === "s" || m.k === "m",
      b = joint
        ? add(m.k === "s" ? "ConveyorAttachmentSplitter" : "ConveyorAttachmentMerger", [m.x, at[1] + 1, m.z])
        : add(MACHINE[m.k], at, {
            rotation: WIDE[m.k] && m.w !== WIDE[m.k] ? TURNED : STRAIGHT,
            recipeClass: recipeClass(it.s[m.id][0]),
            recipe: it.s[m.id][0],
            clock: clock(it.s[m.id]),
          });
    b.ends = [];
    solid.push({ b, joint, d: m.d, x: m.x, z: m.z, w: m.w / 2, l: m.l / 2 });
  }
  const line = (type, position, more, pipe, a, z) => {
    const b = add(type, position, { ...more, ends: [] });
    [a, z].forEach(([x, q, d, r = 0], i) => {
      const e = { name: (pipe ? "PipelineConnection" : "ConveyorAny") + i, pipe };
      b.ends.push(e);
      ends.push({ b, e, x, z: q, d, r, last: !!i });
    });
    return b;
  };
  const pipes = [];
  // A pipe turns with a junction, because that is the only exact corner of 90° in the game.
  const corner = (x, z, d, [a, n], [b, m]) => {
    const j = add("PipelineJunction_Cross", [x, HIGH[d] + 1.1, z], { ends: [] });
    [
      [a, n],
      [b, m],
    ].forEach(([o, e], i) => {
      j.ends.push({ name: "Connection" + i, pipe: true, to: [o.id, e.name] });
      e.to = [j.id, "Connection" + i];
    });
  };
  parts.b.forEach(([[d, ...q], flow]) => {
    const pipe = q.at(-1) === "pipe",
      at = [0, HIGH[d] + 1.1, 0];
    if (!pipe) {
      line("ConveyorBeltMk" + markFor(flow), at, { path: smooth(q).map(([x, z]) => [x, 0, z]) }, false, [...q[0], d], [...q.at(-1), d]);
      return;
    }
    const p = q.slice(0, -1);
    let before;
    p.slice(1).forEach((to, k) => {
      const part = [p[k], to],
        b = line("Pipeline", at, { path: part.map(([x, z]) => [x, 0, z]) }, true, [...part[0], d], [...to, d]);
      if (before) corner(...p[k], d, [before, before.ends[1]], [b, b.ends[0]]);
      pipes.push({ b, d, p: part });
      before = b;
    });
  });
  parts.l.forEach(([[x, z, a = 0, d = 1, pipe], flow]) => {
    const up = HIGH[d] - HIGH[a];
    if (pipe)
      line("Pipeline", [x, HIGH[a] + 1.1, z], { path: [[0, 0, 0], [0, up, 0]] }, true, [x, z, a, 1], [x, z, d, 1]); // prettier-ignore
    else line("ConveyorLiftMk" + markFor(flow), [x, HIGH[a] + 1.1, z], { top: [0, up, 0] }, false, [x, z, a, 1], [x, z, d, 1]);
  });
  // Join the ends. Two ends that touch are one connection. An end that touches a machine, a splitter or a merger gets an end there.
  const join = (e, other, name) => {
    e.e.to = [other.id, name];
  };
  const gap = (e, s) => Math.max(Math.abs(e.x - s.x) - s.w - e.r, Math.abs(e.z - s.z) - s.l - e.r);
  for (const e of ends) {
    if (e.e.to) continue;
    const mate = ends.find(
      (o) =>
        o.b !== e.b && !o.e.to && o.e.pipe === e.e.pipe && o.d === e.d && (e.e.pipe || o.last !== e.last) && Math.max(Math.abs(o.x - e.x), Math.abs(o.z - e.z)) <= o.r + e.r + 0.05,
    );
    // The guide leaves the room for a junction where a pipe goes up.
    if (mate && e.e.pipe) {
      const up = e.r ? e : mate;
      corner(up.x, up.z, up.d, [e.b, e.e], [mate.b, mate.e]);
      continue;
    }
    if (mate) {
      join(e, mate.b, mate.e.name);
      join(mate, e.b, e.e.name);
      continue;
    }
    // A pipe that starts at the side of the blueprint comes from outside, also if it is next to a machine.
    if (e.e.pipe && (e.x === 0 || e.x === W)) continue;
    const near = solid.filter((s) => s.d === e.d && !(e.e.pipe && s.joint) && gap(e, s) <= 0.05).sort((a, b) => gap(e, a) - gap(e, b))[0];
    if (!near) continue;
    // The paths of the guide go with the flow. Thus the start of a belt or a pipe is at an output.
    const out = !e.last,
      name = (out ? (e.e.pipe ? "PipeOutput" : "Output") : e.e.pipe ? "PipeInput" : "Input") + near.b.ends.length;
    near.b.ends.push({ name, pipe: e.e.pipe, to: [e.b.id, e.e.name] });
    join(e, near.b, name);
  }
  // A pipe can have a branch in its middle. The game has a junction there.
  const touches = ({ p }, x, z, room) =>
    p.slice(1).some(([x1, z1], i) => {
      const [x0, z0] = p[i];
      return x >= Math.min(x0, x1) - 0.05 && x <= Math.max(x0, x1) + 0.05 && z >= Math.min(z0, z1) - room && z <= Math.max(z0, z1) + room;
    });
  const junction = (a, b, x, z, d) => {
    const j = add("PipelineJunction_Cross", [x, HIGH[d] + 1.1, z], { ends: [] });
    j.ends.push({ name: "Connection0", pipe: true, to: [a.id, "Branch"] }, { name: "Connection1", pipe: true, to: [b.id, "Branch"] });
    a.ends.push({ name: "Branch", pipe: true, to: [j.id, "Connection0"] });
    b.ends.push({ name: "Branch", pipe: true, to: [j.id, "Connection1"] });
  };
  for (const e of ends) {
    if (!e.e.pipe || e.e.to) continue;
    const o = pipes.find((q) => q.b !== e.b && q.d === e.d && touches(q, e.x, e.z, 0.05));
    if (!o) continue;
    junction(o.b, e.b, e.x, e.z, e.d);
    // The junction joined this end, thus it is not free.
    e.e.to = [o.b.id, "Branch"];
  }
  // A lane can start at a splitter, without a belt in front of it, or end at a merger.
  for (const { b, joint } of solid) {
    const free = b.type.endsWith("Splitter") ? "Input" : "Output";
    if (joint && !b.ends.some((e) => e.name.startsWith(free))) b.ends.push({ name: free + "1", pipe: false });
  }
  return { name: blueprintName(it), description: "", designer: [Q / 8, Q / 8, Q / 8], cost: [], buildings, gameBuild: 0 };
}

/** All blueprints of the guide: the standard ones, their smaller sizes, and the alternates. */
const GUIDE = [
  ...ITEMS.flatMap((it) =>
    (SIZES[it.c] ? SIZES[it.c].map((_, i) => i + 1) : [0])
      .filter((n) => !n || n <= Object.keys(it.s).length)
      .map((n) => ({ id: n ? `${it.id}:${n}` : it.id, item: n ? sized(it, n) : it, full: !n || n === Object.keys(it.s).length })),
  ),
  ...ALTS.map((it) => ({ id: it.id, item: it, full: true, alt: true })),
].map((e) => ({ ...e, name: blueprintName(e.item), blueprint: toBlueprint(e.item) }));

/** The buildings without what is the same for almost all of them. The place in the list is the id. */
function small(buildings) {
  const at = new Map(buildings.map((b, i) => [b.id, i])),
    round = (v) => (typeof v === "number" ? +v.toFixed(4) : Array.isArray(v) ? v.map(round) : v);
  return buildings.map(({ id, rotation, scale, ends, ...b }) => ({
    ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, k === "clock" ? v : round(v)])),
    ...(rotation === STRAIGHT ? {} : { rotation }),
    ...(ends && { ends: ends.map(({ name, pipe, to }) => ({ name, ...(pipe && { pipe }), ...(to && { to: [at.get(to[0]), to[1]] }) })) }),
  }));
}
const write = (file, lines) => {
  const to = path.join(import.meta.dirname, "..", file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, lines);
  console.log(`${file}: ${Math.round(lines.length / 1000)} kB`);
};
write(
  "src/example/blueprints.json",
  "[\n" +
    GUIDE.map(({ id, name, full, alt, blueprint: b }) =>
      JSON.stringify({ id, name, ...(full && { full }), ...(alt && { alt }), designer: b.designer, buildings: small(b.buildings) }),
    ).join(",\n") +
    "\n]\n",
);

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
  const want = JSON.stringify(toBlueprint(itemOf(k)).buildings),
    e = GUIDE.find((g) => (g.id === k || g.id.startsWith(k + ":")) && JSON.stringify(g.blueprint.buildings) === want);
  if (!e) throw new Error(`${k} is not in the list of blueprints`);
  return e;
};
const designs = Object.entries(DESIGNS).flatMap(([id, list]) =>
  list.map((step) => {
    const want = needs(id, step),
      { net } = pieceOf(idOf(id).blueprint);
    return {
      name: `${id} ${step.n}`,
      end: idOf(id).id,
      item: Object.keys(net).find((i) => net[i] > 0),
      rate: step.rate,
      makes: Object.fromEntries([...PLAN[id].rows, id].map((k) => [idOf(k).id, want[k]])),
    };
  }),
);
const rows = (l) => "[\n" + l.map((v) => "    " + JSON.stringify(v)).join(",\n") + "\n  ]";
write("checks/guide.json", `{\n  "blueprints": ${rows(blueprints)},\n  "designs": ${rows(designs)}\n}\n`);
