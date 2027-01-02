// Each item of a recipe has an icon. If one is missing, the library has new items: run tools/icons.mjs again.
import { Recipe } from "satisfactory-engine/factory";
import order from "../src/icons.json" with { type: "json" };
import { check, finish } from "./looks.mjs";

const keys = new Set(Recipe.all.flatMap((r) => [...r.in, ...r.out].map(([item]) => item.key))),
  missing = [...keys].filter((key) => !order.includes(key));
check(!missing.length, `no icon for ${missing}`);
finish(`${keys.size} items have an icon.`);
