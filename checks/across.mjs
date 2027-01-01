// A resource line to or from an outpost ends at the edge that is best for the blueprint that it is for. It never goes past that one to the far edge,
// with a belt all the way back. The outpost is on each side of the others, and turned each way.
import { Item } from "satisfactory-engine/factory";
import { pieceOf } from "../src/piece.ts";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { addOutpost, keepPlaces, moveInto, placesIn } from "../src/outposts.ts";
import { fill, giveWork, makersOf, onlyFor, rotate, work } from "../src/plan.ts";
import { reflow } from "../src/reflow.ts";
import { check, finish, looks } from "./looks.mjs";

/** The most that a belt can be longer than the straight way, in metres: its lifts, and the way around blueprints and outposts. */
const MOST = 140;
const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]));
for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
const end = { id: "end", source: makersOf(Item.of("Desc_Motor"), all.values())[0].key, x: 0, y: 0, z: 0, turn: 0 },
  plan = { places: [end], links: [], spread: 1 };
fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
const { from } = plan.links.find((l) => l.item === Item.of("Desc_SteelPipe")),
  steel = addOutpost(plan, undefined);
moveInto(plan, [from, ...onlyFor(plan, all, from).map((p) => p.id)], steel.id);
giveWork(plan, all);
const r = work(plan, all),
  own = placesIn(plan, steel.id),
  lay = () => reflow({ key: "", plan, sources: all, result: r });
lay();
keepPlaces(plan);
let lines = 0,
  longest = 0;
for (let turn = 0; turn < 4; turn++) {
  for (const [dx, dz] of [
    [0, 0],
    [-600, 0],
    [600, 0],
    [0, -600],
    [0, 600],
  ]) {
    // prettier-ignore
    for (const p of own) Object.assign(p, { x: p.x + dx, z: p.z + dz });
    // Turned in its place, it can stand in the others.
    const apart = !work(plan, all).problems.some((q) => q.tight),
      found = apart && lay(),
      name = `the outpost ${turn * 90}° turned and ${dx}, ${dz} m away`;
    for (const [id, { path, length, resourceLine }] of found.ways ?? []) {
      if (![resourceLine?.from, resourceLine?.to].includes(steel.id)) continue;
      const more = length - [0, 2].reduce((sum, k) => sum + Math.abs(path[0][k] - path.at(-1)[k]), 0);
      lines++;
      longest = Math.max(longest, more);
      check(more < MOST, `${name}: ${id} is ${Math.round(more)} m longer than the straight way`);
    }
    if (found) looks(plan, all, r, name, found);
    for (const p of own) Object.assign(p, { x: p.x - dx, z: p.z - dz });
  }
  rotate(own, all, r.copies);
}
check(lines >= 32, `only ${lines} resource lines to or from the outpost`);
finish(`${lines} resource lines end at the right edge of an outpost, with ${Math.round(longest)} m of lifts and turns at the most.`);
