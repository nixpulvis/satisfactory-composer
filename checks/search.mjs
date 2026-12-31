// The search of the lists, with all recipes of the game.
import { RECIPES } from "satisfactory-blueprint-viewer/plan";
import { MACHINES } from "../src/machines.ts";
import { search } from "../src/search.ts";
import { check, finish } from "./looks.mjs";

const all = MACHINES.flatMap(({ name, recipes }) => recipes.map((r) => ({ name: RECIPES[r].name, words: name }))),
  /** What is close must be among the first ones, but others can be as close. */
  finds = (text, name, within = 1) => {
    const r = search(all, text),
      names = r.map((o) => o.name);
    check(names.slice(0, within).includes(name), `"${text}" finds ${names.length}: ${names.slice(0, 6).join(", ")}, and not ${name}`);
  };
check(search(all, "  ").length === all.length, "without a text, all show");
finds("iron plate", "Iron Plate");
finds("IRON  plate", "Iron Plate");
finds("plate iron", "Iron Plate", 9);
finds("constructor plate", "Iron Plate", 99);
finds("iorn plate", "Iron Plate");
finds("irno plate", "Iron Plate");
finds("irn plate", "Iron Plate");
finds("copper shete", "Copper Sheet");
finds("reinforcd", "Reinforced Iron Plate", 9);
finds("computr", "Computer", 4);
finds("rip", "Reinforced Iron Plate", 9);
finds("hmf", "Heavy Modular Frame", 9);
finds("irpl", "Iron Plate", 9);
finds("cnstrctr", "Iron Plate", 99);
for (const text of ["qqqq", "zzz", "xyzzy", "...", "nathan"]) check(!search(all, text).length, `"${text}" finds ${search(all, text).map((o) => o.name)}`);
// What has the text as typed hides what is only close.
check(
  search(all, "wire").every((o) => /wire/i.test(o.name + o.words)),
  "wire finds something without it",
);
// The whole name of a blueprint finds only that, and not also a machine that has all of its words.
{
  const blueprint = { name: "Iron Plate Constructor" };
  check(
    search([...all, blueprint], blueprint.name).every((o) => o === blueprint),
    "the name of a blueprint finds more than that",
  );
}
// Each name finds itself, also with one letter missing.
for (const { name } of all) {
  check(
    search(all, name).some((o) => o.name === name),
    `${name} does not find itself`,
  );
  for (const word of name.split(" ").filter((w) => /^\p{L}{5,}$/u.test(w)))
    for (let i = 0; i < word.length; i++) {
      const typed = name.replace(word, word.slice(0, i) + word.slice(i + 1)),
        r = search(all, typed);
      // "Package Water" is a part of "Unpackage Water".
      check(
        r.every((o) => (o.name + "\n" + o.words).toLowerCase().includes(typed.toLowerCase())) || r.slice(0, 40).some((o) => o.name === name),
        `"${typed}" does not find ${name}`,
      );
    }
}
finish("The search finds things also with typos and short forms");
