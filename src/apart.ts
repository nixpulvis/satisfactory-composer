// A container or a depot with several items becomes one for each item. Thus each of them can fill, and none stops the others.
import type { Item } from "satisfactory-engine/factory";
import { newId, type Place, type Plan } from "./plan.ts";

/** Give each item a container or a depot of its own, with its connections and its numbers. The first item keeps the old one. It says which are new. */
export function setApart(plan: Plan, p: Place, items: Item[]): Place[] {
  return items.slice(1).map((item) => {
    const q: Place = { id: newId(plan.places), source: p.source, at: [...p.at], turns: p.turns };
    for (const key of ["in", "full", "standby", "node"] as const) if (p[key] !== undefined) Object.assign(q, { [key]: structuredClone(p[key]) });
    for (const key of ["sends", "gets", "brings", "asks", "fills", "mix"] as const) {
      const all = p[key],
        value = all?.get(item);
      if (!all || value === undefined) continue;
      Object.assign(q, { [key]: new (all.constructor as new (entries: unknown[]) => unknown)([[item, value]]) });
      all.delete(item);
      if (!all.size) delete p[key];
    }
    for (const key of ["asks", "fills"] as const) {
      const sign = p.signs?.[`${key} ${item}`];
      if (!sign) continue;
      q.signs = { ...q.signs, [`${key} ${item}`]: sign };
      delete p.signs![`${key} ${item}`];
    }
    plan.places.push(q);
    for (const l of plan.links) {
      if (l.item !== item) continue;
      if (l.to === p.id) l.to = q.id;
      if (l.from === p.id) l.from = q.id;
    }
    return q;
  });
}
