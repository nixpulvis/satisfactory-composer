// Reflow in an outpost: only what is in it moves, it does not stand in the way of the others, and each outpost has its own step of the slider.
import { pieceOf } from "satisfactory-blueprint-viewer/plan";
import { arrangeIn } from "../src/arrange.ts";
import { EXAMPLES, exampleBlueprint } from "../src/example/index.ts";
import { HUES, SPREAD, addOutpost, colorOf, copyOf, giveHues, moveInto, paste, pathTo, placesIn } from "../src/outposts.ts";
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
{
  // A copy: a later change of the one around it does not change it.
  const p = { places: [], links: [], spread: 3 },
    a = addOutpost(p, undefined);
  a.spread = 0;
  const b = addOutpost(p, a.id);
  a.spread = 4;
  a.fixed = true;
  const c = addOutpost(p, a.id);
  delete a.fixed;
  check(c.fixed && !b.fixed && !addOutpost(p, a.id).fixed, "a new outpost does not copy if Reflow is off");
  // One that comes from the clipboard has its own settings.
  a.fixed = true;
  const [d] = paste(p, copyOf(p, [b.id]), a.id, () => "x");
  check(d.in === a.id && !d.fixed && d.spread === 0, "a pasted outpost gets the settings of where it comes to");
  check([p, a, b].map((o) => o.spread).join() === "3,4,0", `a new outpost has not the step of the outpost around it, but ${b.spread}`);
}
// Colors: each outpost in the factory has a hue of its own, keeps it, and gives it to those in it, a little turned. None of them is blue.
const small = { places: [], links: [] },
  top = HUES.map(() => addOutpost(small, undefined)),
  color = (o) => colorOf(small, o.id),
  hueIn = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
      most = Math.max(r, g, b),
      wide = most - Math.min(r, g, b);
    return (60 * (most === r ? (g - b) / wide + 6 : most === g ? (b - r) / wide + 2 : (r - g) / wide + 4)) % 360;
  };
giveHues(small);
check(new Set(top.map(color)).size === HUES.length, "two outposts have the same color");
for (const o of top) {
  let at = o;
  for (let i = 0; i < 5; i++) {
    const next = addOutpost(small, at.id),
      [a, b] = [at, next].map((q) => hueIn(color(q))),
      far = Math.abs(((a - b + 540) % 360) - 180);
    check(color(at) !== color(next) && far < 60, `level ${i + 2} of ${o.id}: from ${color(at)} to ${color(next)}`);
    check(b < 190 || b > 250, `level ${i + 2} of ${o.id} is blue: ${color(next)}`);
    at = next;
  }
}
giveHues(small);
const kept = color(top[2]);
small.outposts = small.outposts.filter((o) => !pathTo(small, o.id).includes(top[1]));
giveHues(small);
check(color(top[2]) === kept, "an outpost gets another color when one goes away");
const fresh = addOutpost(small, undefined);
giveHues(small);
check(fresh.hue === 1, `a new outpost does not take the free hue, but ${fresh.hue}`);
moveInto(small, [fresh.id], top[0].id);
giveHues(small);
check(fresh.hue === undefined && Math.abs(hueIn(color(fresh)) - hueIn(color(top[0]))) < 40, "an outpost keeps its old hue in another one");
for (const p of plan.places)
  if (makes(p, "Desc_Rotor")) p.in = outer.id;
  else if (makes(p, "Desc_IronIngot", "Desc_OreIron")) p.in = inner.id;
  else if (makes(p, "Desc_Stator", "Desc_SteelPipe", "Desc_Wire")) p.in = other.id;
for (const o of [outer, inner, other]) check(placesIn(plan, o.id).length > 1, `${o.id} has only ${placesIn(plan, o.id).length}`);

const run = () => {
    const { spots } = reflow({ key: "", plan, sources: all, result: r });
    plan.manual = true;
    delete plan.reflow;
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
  o.reflow = "all";
  run();
  check(JSON.stringify([...spots()]) === JSON.stringify([...first]), `${o.id}: Reflow moves what is in order already`);
}
for (const o of [inner, other, outer, inner])
  for (const spread of [4, 0, 3, 2, 1]) {
    const name = `${o.id}, step ${spread}`,
      own = new Set(placesIn(plan, o.id).map((p) => p.id)),
      old = spots(),
      others = plan.outposts.filter((q) => q !== o).map((q) => q.spread);
    Object.assign(o, { spread, reflow: spread % 2 ? "level" : "all" });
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
  other.reflow = "level";
  run();
  const start = JSON.stringify([...spots()]);
  for (let i = 0; i < 3; i++)
    for (const spread of [SPREAD.most, SPREAD.least, 1]) {
      Object.assign(other, { spread, reflow: "level" });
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
  arrangeIn(plan, all, r, other.id, "all");
  check(sizes() === size && JSON.stringify([...spots()]) === place, "Reflow in the factory and in the outpost give another order");
  check(!work(plan, all).problems.some((q) => q.tight), "Reflow of the factory: two are in the same space");
}
// What the person arranged in an outpost stays when the level around it gets a new order, in the factory and in an outpost with another one in it.
{
  const shape = (o) => {
      const own = placesIn(plan, o.id),
        [a] = own;
      return JSON.stringify(own.map((p) => [p.x - a.x, p.y, p.z - a.z, p.turn, p.stack]));
    },
    byHand = (o) => {
      const [a] = placesIn(plan, o.id);
      a.z += 400;
      a.turn = (a.turn + 1) % 4;
    };
  byHand(inner);
  byHand(other);
  for (const [level, kept] of [
    [plan, [outer, inner, other]],
    [outer, [inner, other]],
  ])
    for (const spread of [4, 0, 2, 1]) {
      const name = `${level.id ?? "the factory"} around what is arranged by hand, step ${spread}`,
        was = kept.map(shape);
      Object.assign(level, { spread, reflow: "level" });
      run();
      check(kept.every((o, i) => shape(o) === was[i]), `${name}: an outpost changed inside`); // prettier-ignore
      check(!work(plan, all).problems.some((q) => q.tight), `${name}: two are in the same space`);
      looks(plan, all, r, name);
      const once = JSON.stringify([...spots()]);
      level.reflow = "level";
      run();
      check(JSON.stringify([...spots()]) === once, `${name}: another order the second time`);
    }
  const was = shape(other);
  delete plan.manual;
  run();
  check(shape(other) !== was, "Reflow all leaves what is in an outpost");
}
finish("Outposts: Reflow in one moves nothing else.");
