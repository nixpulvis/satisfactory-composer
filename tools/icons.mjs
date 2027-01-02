// Makes src/icons.webp and src/icons.json: the icons of all items and of the buildings in the lists, in one picture, and the order that they have there. They come from
// the official wiki. Run it again when the library has new items.
//
//   node tools/icons.mjs <folder>
//
// The folder keeps each icon as a file with the name of its item or building, such as "Iron Plate.png". Those that are there already are not loaded again, because
// the wiki stops for some minutes after many requests.
import fs from "node:fs";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { Item, Recipe, kindOf } from "satisfactory-engine/factory";
import { COLUMNS, SIZE } from "../src/icons.ts";
import { MACHINES } from "../src/machines.ts";
import { launch } from "./browser.mjs";

const WIKI = "https://satisfactory.wiki.gg/api.php?format=json&formatversion=2&action=query&prop=imageinfo&iiprop=url&iiurlwidth=" + SIZE,
  SRC = path.join(import.meta.dirname, "../src"),
  /** The pixels that stay free on each side of an icon. Most of the pictures go from edge to edge. */
  ROOM = 5,
  items = [...new Set(Recipe.all.flatMap((r) => [...r.in, ...r.out].map(([item]) => item)))].sort((a, b) => (a.key < b.key ? -1 : 1)),
  /** What a row or a heading of a list can be. */
  buildings = [
    ...MACHINES.map(({ type }) => type),
    "MinerMk1",
    "ResourceSink",
    "StorageContainerMk1",
    "StorageContainerMk2",
    "CentralStorage",
    "ConveyorAttachmentMerger",
    "ConveyorAttachmentMergerPriority",
    "ConveyorAttachmentSplitter",
    "ConveyorAttachmentSplitterSmart",
    "SpaceElevator",
    // What else the lists of the details often have.
    "MinerMk2",
    "MinerMk3",
    "OilPump",
    "WaterPump",
    "FrackingSmasher",
    "FrackingExtractor",
    "ConveyorAttachmentSplitterProgrammable",
    ...[1, 2, 3, 4, 5, 6].map((mark) => `ConveyorLiftMk${mark}`),
    "PipelineJunction_Cross",
    "PipeHyper",
    "PowerPoleMk1",
    "PowerLine",
    "FoundationPassthrough_Lift",
    "FoundationPassthrough_Pipe",
    "Foundation_8x1_01",
  ],
  /** No recipe has it, but the list of boosters does. */
  SOMERSLOOP = Item.of("Desc_WAT1"),
  all = [
    ...[...items, SOMERSLOOP].map(({ key, name }) => ({ key, name })),
    ...buildings.map((key) => ({ key, name: key === "Foundation_8x1_01" ? "Foundation 1m (FICSIT)" : kindOf(key).name })),
    { key: Item.power.key, name: "ResIcon Power" },
  ],
  folder = process.argv[2],
  fileOf = ({ name }) => path.join(folder, name + ".png"),
  get = async (url) => {
    await setTimeout(1500);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} for ${url}`);
    return r;
  };
if (!folder) throw new Error("Name a folder for the icons.");
fs.mkdirSync(folder, { recursive: true });
const waiting = all.filter((one) => !fs.existsSync(fileOf(one))),
  /** Where the pictures are, by name. The wiki answers for 50 of them at a time. */
  urls = new Map();
// Some are only there under another name, such as that of the Screw. But for others, such as the Converter, the other name is a picture of a question mark.
for (const more of ["", "&redirects=1"]) {
  const names = waiting.map(({ name }) => name).filter((name) => !urls.has(name));
  for (let i = 0; i < names.length; i += 50) {
    const titles = names.slice(i, i + 50).map((name) => `File:${name}.png`),
      { query } = await (await get(`${WIKI}&titles=${encodeURIComponent(titles.join("|"))}${more}`)).json(),
      from = new Map((query.redirects ?? []).map((r) => [r.to, r.from]));
    for (const { title, imageinfo } of query.pages) if (imageinfo) urls.set((from.get(title) ?? title).slice(5, -4), imageinfo[0].thumburl);
  }
}
const without = waiting.filter(({ name }) => !urls.has(name));
if (without.length) throw new Error(`The wiki has no icon for ${without.map(({ name }) => name).join(", ")}.`);
for (const one of waiting) fs.writeFileSync(fileOf(one), Buffer.from(await (await get(urls.get(one.name))).arrayBuffer()));
const pictures = all.map((one) => fs.readFileSync(fileOf(one)).toString("base64"));

const browser = await launch(),
  page = await browser.newPage(),
  webp = await page.evaluate(
    async ([pictures, SIZE, COLUMNS, ROOM]) => {
      const c = document.createElement("canvas");
      c.width = SIZE * COLUMNS;
      c.height = SIZE * Math.ceil(pictures.length / COLUMNS);
      for (const [i, data] of pictures.entries()) {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        c.getContext("2d").drawImage(image, (i % COLUMNS) * SIZE + ROOM, Math.floor(i / COLUMNS) * SIZE + ROOM, SIZE - 2 * ROOM, SIZE - 2 * ROOM);
      }
      return c.toDataURL("image/webp", 0.85).split(",")[1];
    },
    [pictures, SIZE, COLUMNS, ROOM],
  );
await browser.close();
fs.writeFileSync(path.join(SRC, "icons.webp"), Buffer.from(webp, "base64"));
fs.writeFileSync(
  path.join(SRC, "icons.json"),
  JSON.stringify(
    all.map(({ key }) => key),
    null,
    2,
  ) + "\n",
);
console.log(`${all.length} icons`);
