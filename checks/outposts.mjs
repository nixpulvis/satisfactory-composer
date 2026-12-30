// Reflow in an outpost: only what is in it moves, it does not stand in the way of the others, and each outpost has its own step of the slider.
import fs from "node:fs";
import { pieceOf } from "satisfactory-blueprint-viewer/plan";
import { arrangeIn } from "../src/arrange.ts";
import { EXAMPLES, exampleBlueprint } from "../src/example/index.ts";
import { SPREAD, TONES, addOutpost, placesIn, toneOf } from "../src/outposts.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { fill, giveWork, makersOf, work } from "../src/plan.ts";
import { space } from "../src/stack.ts";
import { reflow } from "../src/reflow.ts";
import { check, finish, looks } from "./looks.mjs";

const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, piece: pieceOf(exampleBlueprint(g.id)) }]));
for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
const end = { id: "end", source: makersOf("Desc_Motor", all.values())[0].key, x: 0, y: 0, z: 0, turn: 0, goal: { item: "Desc_Motor", rate: 20 } },
  plan = { places: [end], links: [], spread: 1 };
fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
giveWork(plan, all);
// The rotors, with the iron and its mine in an outpost of their own in there, and the stators with what goes in them.
const r = work(plan, all),
  makes = (p, ...items) => items.some((i) => all.get(p.source).piece.net[i] > 0),
  outer = addOutpost(plan, undefined),
  inner = addOutpost(plan, outer.id),
  other = addOutpost(plan, undefined);
check([outer, inner, other].map((o) => o.spread).join() === "1,1,1", "a new outpost has the step of where it is");
check(toneOf(plan, outer.id) === toneOf(plan, other.id) && toneOf(plan, inner.id) !== toneOf(plan, outer.id), "each level of outposts has its color");
// The styles have the same colors as the 3D view.
const css = fs.readFileSync(new URL("../src/page.css", import.meta.url), "utf8");
TONES.forEach((c, i) => check(new RegExp(`\\.tone-${i} \\{\\s*--tone: #${c.toString(16)};`).test(css), `page.css has another color for outposts of level ${i + 1}`));
for (const p of plan.places)
  if (makes(p, "Desc_Rotor")) p.in = outer.id;
  else if (makes(p, "Desc_IronIngot", "Desc_OreIron")) p.in = inner.id;
  else if (makes(p, "Desc_Stator", "Desc_SteelPipe", "Desc_Wire")) p.in = other.id;
for (const o of [outer, inner, other]) check(placesIn(plan, o.id).length > 1, `${o.id} has only ${placesIn(plan, o.id).length}`);

const run = () => {
    const { spots } = reflow({ key: "", plan, sources: all, result: r });
    plan.manual = true;
    for (const o of plan.outposts) delete o.reflow;
    return spots;
  },
  spots = () => new Map(plan.places.map(({ id, x, y, z, turn, stack }) => [id, JSON.stringify([x, y, z, turn, stack])])),
  boxOf = (places) => {
    const boxes = places.map((p) => space(p, all.get(p.source), r.copies[p.id].copies));
    return [0, 2].map((k) => [Math.min(...boxes.map((b) => b.min[k])), Math.max(...boxes.map((b) => b.max[k]))]);
  },
  /** If nothing stands in the space around an outpost. */
  alone = (id) => {
    const own = placesIn(plan, id),
      box = boxOf(own);
    return plan.places.every((p) => own.includes(p) || boxOf([p]).some(([a, b], k) => a >= box[k][1] - 0.1 || b <= box[k][0] + 0.1));
  };
run();
const first = spots();
for (const o of [outer, inner, other]) {
  o.reflow = true;
  run();
  check(JSON.stringify([...spots()]) === JSON.stringify([...first]), `${o.id}: Reflow moves what is in order already`);
}
for (const o of [inner, other, outer, inner])
  for (const spread of [4, 0, 3, 2, 1]) {
    const name = `${o.id}, step ${spread}`,
      own = new Set(placesIn(plan, o.id).map((p) => p.id)),
      old = spots(),
      others = plan.outposts.filter((q) => q !== o).map((q) => q.spread);
    Object.assign(o, { spread, reflow: true });
    run();
    const now = spots();
    check(
      [...old].every(([id, v]) => own.has(id) || now.get(id) === v),
      `${name}: something outside moved`,
    );
    check([...own].some((id) => old.get(id) !== now.get(id)) || own.size < 3, `${name}: nothing changed in it`);
    check(plan.outposts.filter((q) => q !== o).every((q, i) => q.spread === others[i]), `${name}: another outpost got another step`); // prettier-ignore
    check(alone(o.id), `${name}: something else stands in it`);
    check(!work(plan, all).problems.some((q) => q.tight), `${name}: two are in the same space`);
    looks(plan, all, r, name);
  }
// The slider to and fro: with enough space around, the outpost is where it was.
{
  for (const p of plan.places) if (!placesIn(plan, other.id).includes(p)) p.x -= 4000;
  other.reflow = true;
  run();
  const start = JSON.stringify([...spots()]);
  for (let i = 0; i < 3; i++)
    for (const spread of [SPREAD.most, SPREAD.least, 1]) {
      Object.assign(other, { spread, reflow: true });
      run();
    }
  check(JSON.stringify([...spots()]) === start, "the outpost creeps away");
}
// Reflow of the factory gives each outpost its own step.
{
  Object.assign(outer, { spread: 4 });
  Object.assign(other, { spread: 0 });
  delete plan.manual;
  run();
  const sizes = () => boxOf(placesIn(plan, other.id)).map(([a, b]) => Math.round(b - a)).join(), // prettier-ignore
    size = sizes(),
    place = JSON.stringify([...spots()]);
  arrangeIn(plan, all, r, other.id);
  check(sizes() === size && JSON.stringify([...spots()]) === place, "Reflow in the factory and in the outpost give another order");
  check(!work(plan, all).problems.some((q) => q.tight), "Reflow of the factory: two are in the same space");
}
finish("Outposts: Reflow in one moves nothing else.");
