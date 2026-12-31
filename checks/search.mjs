// The search of the lists, with all recipes of the game.
import { RECIPES } from "satisfactory-blueprint-viewer/plan";
import { MACHINES } from "../src/machines.ts";
import { search } from "../src/search.ts";
import { check, finish } from "./looks.mjs";

const all = MACHINES.flatMap(({ name, recipes }) => recipes.map((r) => ({ name: RECIPES[r].name, words: name }))),
  /** What is close must be among the first ones, but others can be as close. */
  finds = (text, name, close, within = 1) => {
    const r = search(all, text),
      names = r.found.map((o) => o.name);
    check(r.close === close && names.slice(0, within).includes(name), `"${text}" finds ${names.length}, close ${r.close}: ${names.slice(0, 6).join(", ")}, and not ${name}`);
  };
check(search(all, "  ").found.length === all.length, "without a text, all show");
finds("iron plate", "Iron Plate", false);
finds("IRON  plate", "Iron Plate", false);
finds("plate iron", "Iron Plate", true, 9);
finds("constructor plate", "Iron Plate", true, 99);
finds("iorn plate", "Iron Plate", true);
finds("irno plate", "Iron Plate", true);
finds("irn plate", "Iron Plate", true);
finds("copper shete", "Copper Sheet", true);
finds("reinforcd", "Reinforced Iron Plate", true, 9);
finds("computr", "Computer", true, 4);
finds("rip", "Reinforced Iron Plate", true, 9);
finds("hmf", "Heavy Modular Frame", true, 9);
finds("irpl", "Iron Plate", true, 9);
finds("cnstrctr", "Iron Plate", true, 99);
for (const text of ["qqqq", "zzz", "xyzzy", "...", "nathan"]) check(!search(all, text).found.length, `"${text}" finds ${search(all, text).found.map((o) => o.name)}`);
// What has the text as typed hides what is only close.
check(
  search(all, "wire").found.every((o) => /wire/i.test(o.name + o.words)),
  "wire finds something without it",
);
// The whole name of a blueprint finds only that, and not also a machine that has all of its words.
{
  const blueprint = { name: "Iron Plate Constructor" };
  check(
    search([...all, blueprint], blueprint.name).found.every((o) => o === blueprint),
    "the name of a blueprint finds more than that",
  );
}
// Each name finds itself, also with one letter missing.
for (const { name } of all) {
  check(
    search(all, name).found.some((o) => o.name === name),
    `${name} does not find itself`,
  );
  for (const word of name.split(" ").filter((w) => /^\p{L}{5,}$/u.test(w)))
    for (let i = 0; i < word.length; i++) {
      const typed = name.replace(word, word.slice(0, i) + word.slice(i + 1)),
        r = search(all, typed);
      // "Package Water" is a part of "Unpackage Water".
      check(!r.close || r.found.slice(0, 40).some((o) => o.name === name), `"${typed}" does not find ${name}`);
    }
}
finish("The search finds things also with typos and short forms");
