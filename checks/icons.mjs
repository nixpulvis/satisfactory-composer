// Each item of a recipe and each machine has an icon. If one is missing, the library has new ones: run tools/icons.mjs again.
import { Recipe } from "satisfactory-engine/factory";
import { MACHINES } from "../src/machines.ts";
import order from "../src/icons.json" with { type: "json" };
import { check, finish } from "./looks.mjs";

const keys = new Set([...Recipe.all.flatMap((r) => [...r.in, ...r.out].map(([item]) => item.key)), ...MACHINES.map(({ type }) => type)]),
  missing = [...keys].filter((key) => !order.includes(key));
check(!missing.length, `no icon for ${missing}`);
finish(`${keys.size} items and machines have an icon.`);
