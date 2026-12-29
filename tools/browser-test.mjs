// Opens the built app in a real browser. With words after the command, only the visits with one of them in their name run.
//
//   npm run build && node tools/browser-test.mjs phone
import os from "node:os";
import path from "node:path";
import { folder, launch, open } from "./browser.mjs";

const ROOT = path.resolve(import.meta.dirname, ".."),
  files = folder(path.join(ROOT, "dist")),
  fixture = (f) => path.join(ROOT, "test/fixtures", f),
  problems = [];
const check = (what, ok) => {
  console.log(ok ? "ok:" : "PROBLEM:", what);
  if (!ok) problems.push(what);
};
/** The number of colors in the picture of a model. An empty one has one or two. */
const colors = (page, q) =>
  page.evaluate((q) => {
    const c = document.querySelector(q),
      { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
    return new Set(new Uint32Array(data.buffer)).size;
  }, q);
/** If the 3D view of the app draws a model. The picture comes a moment after the layout, and on a slow computer later. */
const drawsModel = async (page) => {
  await placed(page);
  for (let i = 0; i < 100; i++) {
    if ((await colors(page, "#view canvas")) > 20) return true;
    await page.waitForTimeout(100);
  }
  return false;
};
const browser = await launch();
const only = process.argv.slice(2);
/** Each page draws 3D without a graphics card. If too many are open at the same time, one of them can wait so long that its test gives up. */
const MOST = Math.max(2, os.availableParallelism());
let free = MOST;
const waiting = [];
const visit = async (what, address, options, f) => {
  if (only.length && !only.some((w) => what.includes(w))) return;
  if (free) free--;
  else await new Promise((go) => waiting.push(go));
  try {
    await visitNow(what, address, options, f);
  } finally {
    // The place goes to the next one.
    if (waiting.length) waiting.shift()();
    else free++;
  }
};
const visitNow = async (what, address, options, f) => {
  const s = await open(browser, files, { address: "http://site.test/" + address, ...options });
  // Only a page that hangs needs this long. The usual 30 seconds can be too few on a slow computer.
  s.page.setDefaultTimeout(90000);
  try {
    await f(s.page);
  } catch (e) {
    check(`${what}: ${String(e).split("\n")[0]}`, false);
  }
  check(`${what}: no errors ${s.errors.join(" ")}`, !s.errors.length);
  check(`${what}: asks no other site for anything ${s.blocked.join(" ")}`, !s.blocked.length);
  await s.close();
};
/** Wait until the layout is there: the page works it out beside all else. */
const placed = (page) => page.waitForSelector("#model:not([aria-busy=true])", { state: "attached", timeout: 60000 });
/** While window.held is a list, the answers of the worker wait in it. Thus a test can look at the busy page, however fast the computer is. */
const holdWorker = () => {
  const Real = window.Worker;
  window.Worker = class extends Real {
    set onmessage(f) {
      this.addEventListener("message", (e) => (window.held ? window.held.push(() => f(e)) : f(e)));
    }
  };
  window.release = () => {
    const list = window.held;
    window.held = undefined;
    list.forEach((f) => f());
  };
};
/** Wait until the page has drawn after a change of size. The views follow their size only with a frame, and a busy computer can need long for one. */
const drawn = async (page, time) => {
  await page.waitForTimeout(time);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))));
};
/** What several visits do with the page of the app. */
const toolsOf = (page) => {
  const text = (id) => page.locator(id).innerText(),
    // The numbers show on a press, and only if nothing is chosen. This reads all of them, and closes them again.
    total = async () => {
      await shut();
      await page.click("#summary");
      await page.evaluate(() => document.querySelectorAll("#total details").forEach((d) => (d.open = true)));
      const t = await text("#total");
      await shut();
      return t;
    },
    shut = async () => {
      while (await page.locator("#close").isVisible()) await page.click("#close");
      await page.waitForTimeout(100);
    },
    // Add a blueprint with the button.
    add = async (name) => {
      await page.click("#add");
      await page.keyboard.type(name);
      await page.locator(".choices b", { hasText: new RegExp(`^${name}$`) }).click();
    },
    clear = async () => {
      await page.click("#menu-button");
      await page.click("#clear");
    },
    press = (name) => page.locator(".card .name", { hasText: name }).click(),
    more = () => page.evaluate(() => document.querySelectorAll("#chosen details").forEach((d) => (d.open = true))),
    saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
    card = (name) => page.locator(".card", { hasText: name }),
    pull = async (from, x, y) => {
      // The views get another size when the details open.
      await drawn(page, 100);
      const q = await from.boundingBox();
      await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.up();
    },
    sums = async () => (await total()).split(/^(?:Belts|Blueprints to build)/m)[0].split(/^Makes$/m)[1],
    drop = async (from, to) => {
      await drawn(page, 100);
      const q = await to.boundingBox();
      await pull(from, q.x + 60, q.y + 10);
    };
  return { text, total, shut, add, clear, press, more, saved, card, pull, sums, drop };
};
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

await Promise.all([
  visit("app", "", {}, async (page) => {
    const { text, total, shut, add, clear, press, more } = toolsOf(page);
    await page.click("#add");
    await page.waitForFunction(() => document.querySelectorAll(".choices button").length > 50);
    await page.keyboard.press("Escape");
    await page.click("#example");
    await placed(page);
    await page.waitForTimeout(500);
    check("app: draws the example", await drawsModel(page));
    // Chained power is a setting of the app, thus the browser remembers it without a plan.
    const keepPicture = () =>
        page.evaluate(() => {
          const c = document.querySelector("#view canvas");
          window.kept = { size: [c.width, c.height].join(), cam: c.dataset.cam, data: c.getContext("2d").getImageData(0, 0, c.width, c.height).data };
        }),
      /** How many pixels are clearly different from the picture that the test kept, and what else changed. */
      different = () =>
        page.evaluate(() => {
          const c = document.querySelector("#view canvas"),
            { size, cam, data } = window.kept,
            now = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
          let n = 0;
          for (let i = 0; i < now.length; i += 4) if (Math.max(...[0, 1, 2].map((k) => Math.abs(now[i + k] - data[i + k]))) > 24) n++;
          return { n, text: `${n} pixels, ${size} to ${[c.width, c.height]}, ${cam} to ${c.dataset.cam}` };
        }),
      power = async () => {
        await page.click("#menu-button");
        await page.click("#chained");
        return page.evaluate(() => [document.querySelector("#chained").ariaPressed, localStorage.getItem("satisfactory-composer power")].join());
      },
      /** Wait until the picture is as it should be. A slow computer draws it later, and not all of them draw each edge the same twice. */
      until = async (good) => {
        let d = await different();
        for (let i = 0; i < 50 && !good(d.n); i++) {
          await page.waitForTimeout(100);
          d = await different();
        }
        return d;
      };
    await keepPicture();
    const on = await power(),
      without = await until((n) => n > 50);
    check(`app: chained power goes on: ${without.text}`, on === "true,chained" && without.n > 50);
    const off = await power(),
      back = await until((n) => n < without.n / 10);
    check(`app: chained power goes off again: ${back.text}`, off === "false,poles" && back.n < without.n / 10);
    const far = () => page.locator("#view canvas").evaluate((c) => +c.dataset.cam.split(",")[2]),
      d = await far();
    await page.locator("#view canvas").hover();
    await page.mouse.wheel(0, -300);
    for (let i = 0; i < 50 && (await far()) >= d; i++) await page.waitForTimeout(100);
    check("app: the wheel zooms", (await far()) < d);
    await page.click("[data-a=reset]");
    check("app: nothing covers the views at first", !(await page.locator("#details").isVisible()) && /Motor 10\/min\s+401\.7 MW/.test(await text("#summary")));
    const sum = await total();
    // The details take a part of the page, and all cards are still in sight.
    await press("Motor Assembler");
    await drawn(page, 200);
    const side = await page.locator("#details").boundingBox(),
      last = await page.locator(".card.on").boundingBox();
    check("app: the details cover nothing", last.x + last.width <= side.x && (await page.locator(".panes").boundingBox()).width <= side.x + 1);
    check(
      "app: the example has the right numbers",
      [/19 blueprints/, /Motor\s+10\/min/, /Iron Ore\s+315\/min/, /Copper Ore\s+80\/min/, /Coal\s+90\/min/, /Rotor Assembler\s+9 at 92\.6%/].every((r) => r.test(sum)),
    );
    // A limit makes less, and the page says so.
    await press("Rotor Assembler");
    await page.fill("#limit", "3");
    await page.press("#limit", "Tab");
    check("app: a limit makes less", /makes only 3\.6 of 10 Motor/.test(await total()));
    await page.click("#undo");
    check("app: undo", (await total()).includes("Iron Ore\n315/min"));
    // Remove with the keyboard, but not while the person types. And remove what only feeds a blueprint.
    const count = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]).places.length);
    await press("Stator Assembler");
    await page.focus("#limit");
    await page.keyboard.press("Delete");
    check("app: the Delete key in a field removes nothing", (await count()) === 11);
    await page.locator("#limit").blur();
    await page.keyboard.press("Delete");
    check("app: the Delete key removes one", (await count()) === 10);
    check("app: what is left has work", !/Steel Pipe Constructor x4\s+0/.test(await total()));
    await page.click("#undo");
    await press("Stator Assembler");
    await more();
    await page.click("#remove-all");
    check("app: removes what only feeds it", (await count()) === 4);
    await page.click("#undo");
    // Disconnect, and send an item to a new blueprint.
    await press("Motor Assembler");
    await page.locator("#chosen .off").first().click();
    check("app: disconnects", /Rotor\s+20\/min/.test((await total()).split("Needs from outside")[1]));
    await page.click("#undo");
    await press("Motor Assembler");
    await page.locator("[id='connect-Desc_Motor']").click();
    await page.locator(".choices button", { hasText: /^Modular Engine Manufacturer/ }).click();
    check("app: adds the next step", (await count()) === 12 && /Modular Engine/.test(await page.locator("#chosen h2").innerText()));
    await page.click("#undo");
    check("app: undo after all that", (await total()).includes("19 blueprints"));
    await page.keyboard.press("Escape");

    // The plan is still there after a reload.
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 11);
    check("app: keeps the plan", /Iron Ore\s+315\/min/.test(await total()));

    // A file of the game, two blueprints from the list, and a connection in the 3D view.
    await clear();
    await page.setInputFiles("#file", fixture("container-and-belts.sbp"));
    check("app: a blueprint without machines says so", (await page.locator(".choices button", { hasText: "container-and-belts" }).innerText()).includes("Makes nothing"));
    await page.locator(".choices button", { hasText: "container-and-belts" }).click();
    check("app: places a blueprint of the game", (await text("#chosen")).includes("container-and-belts"));
    await clear();
    await add("Iron Ingot Smelter");
    await add("Iron Plate Constructor x4");
    await page.fill("#goal", "160");
    await page.press("#goal", "Tab");
    await page.locator("[id='connect-Desc_IronIngot']").click();
    await page.locator(".choices button", { hasText: "Iron Ingot Smelter" }).first().click();
    check("app: a connection feeds the plates", /Iron Ore\s+240\/min/.test(await total()) && /Iron Ingot Smelter\s+2 at 100%/.test(await total()));
  }),
  visit("graph", "", {}, async (page) => {
    const { total, add, clear, saved, card, pull } = toolsOf(page);
    await add("Iron Ingot Smelter");
    // The dots of the graph keep their places among the cards at each size: the middle of each dot is where the view says.
    const dotsOff = () =>
        page.evaluate(() => {
          const c = document.querySelector("#graph .dots"),
            [X, Y, K] = document
              .querySelector("#graph .layer")
              .style.transform.match(/-?[\d.]+(e-?\d+)?/g)
              .map(Number),
            { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
          let gap = 28 * K,
            worst = 0,
            count = 0;
          while (gap < 28) gap *= 2;
          for (let x = X + gap * Math.ceil((4 - X) / gap); x < c.width - 4; x += gap)
            for (let y = Y + gap * Math.ceil((4 - Y) / gap); y < c.height - 4; y += gap) {
              let [m, sx, sy] = [0, 0, 0];
              for (let i = Math.round(x) - 4; i < Math.round(x) + 4; i++)
                for (let j = Math.round(y) - 4; j < Math.round(y) + 4; j++) {
                  const a = data[(j * c.width + i) * 4 + 3];
                  [m, sx, sy] = [m + a, sx + a * (i + 0.5), sy + a * (j + 0.5)];
                }
              worst = m ? Math.max(worst, Math.hypot(sx / m - x, sy / m - y)) : Infinity;
              count++;
            }
          return count > 20 ? worst : Infinity;
        }),
      offs = [];
    await page.locator("#graph").hover();
    for (const turn of [-100, -100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100]) {
      await page.mouse.wheel(0, turn);
      await page.waitForTimeout(50);
      offs.push(await dotsOff());
    }
    // Smooth edges make up to a quarter of a pixel, which depends on the computer. Dots on full pixels would be 0.7 off.
    check(`graph: the dots stay in place while zooming: ${Math.max(...offs).toFixed(2)} pixels`, Math.max(...offs) < 0.35);

    // The graph: pull an input to an empty place, choose a blueprint, and give it a limit.
    const graph = await page.locator("#graph").boundingBox();
    await clear();
    await page.locator("#empty h1").dblclick();
    await page.keyboard.type("iron plate constructor x4");
    await page.keyboard.press("Enter");
    check("graph: a double click adds a blueprint", (await card("Iron Plate Constructor x4").count()) === 1);
    await pull(page.locator(".card .end.in i"), graph.x + 60, graph.y + 60);
    check(
      "graph: offers only what fits",
      (await page.locator(".choices button").allInnerTexts()).every((t) => /Ingot/i.test(t)),
    );
    await page.locator(".choices button", { hasText: "Iron Ingot Smelter" }).click();
    let p = await saved();
    check(
      "graph: a pull to an empty place adds and connects",
      p.places.length === 2 && p.links.length === 1 && p.links[0].from === "p2" && p.places[1].node[0] < p.places[0].node[0],
    );
    const smelter = card("Iron Ingot Smelter");
    await pull(smelter.locator(".end.out i"), graph.x + graph.width / 2, graph.y + graph.height - 70);
    await page.keyboard.type("iron rod constructor x4");
    await page.keyboard.press("Enter");
    // A limit on the first blueprint makes nothing larger. On a press, all that comes after it grows until it uses all ingots.
    const before3 = await total();
    await smelter.locator("input").fill("3");
    await smelter.locator("input").press("Tab");
    check("graph: a limit makes nothing larger", (await total()) === before3);
    await smelter.locator(".name").click();
    await page.click("#use-all");
    check(
      "graph: a press uses all that a limit permits",
      /3 × at 100%/.test(await smelter.innerText()) && /Iron Rod\s+120\/min/.test(await total()) && /Iron Plate\s+160\/min/.test(await total()),
    );
    // Connect and disconnect two cards that are there.
    const plates = await card("Iron Plate Constructor x4").locator(".name").boundingBox();
    await pull(smelter.locator(".end.out i"), plates.x + 60, plates.y + 10);
    check("graph: a second pull disconnects", (await saved()).links.length === 1);
    await pull(smelter.locator(".end.out i"), plates.x + 60, plates.y + 10);
    check("graph: a pull to a card connects", (await saved()).links.length === 2);
    await page.locator(".hit").first().dispatchEvent("pointerdown", { button: 0 });
    await page.keyboard.press("Delete");
    check("graph: the Delete key removes a connection", (await saved()).links.length === 1);
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+y");
    check("graph: undo and redo with the keyboard", (await saved()).links.length === 1);
    const old = (await saved()).places[0].node;
    await pull(card("Iron Plate Constructor x4").locator(".name"), plates.x + 40, plates.y + 60);
    p = await saved();
    check("graph: moves a card", p.places[0].node.join() !== old.join() && p.drawn);
    check("graph: a drag opens no details", !(await page.locator("#chosen").isVisible()));
    await card("Iron Plate Constructor x4").locator(".name").click();
    check("graph: a click opens the details", await page.locator("#chosen").isVisible());
  }),
  visit("outposts", "", {}, async (page) => {
    const { more, saved, card, sums, drop } = toolsOf(page);
    // Outposts: group two blueprints, look inside, put one more in, and connect the outpost.
    await page.click("#example");
    await placed(page);
    const numbers = await sums(),
      inside = async () => (await saved()).places.filter((q) => q.in === "o1").length;
    await card("Steel Ingot Foundry").locator(".name").click();
    await card("Steel Pipe Constructor")
      .locator(".name")
      .click({ modifiers: ["Shift"] });
    await page.click("#group");
    await page.keyboard.type("Steel works");
    await page.keyboard.press("Enter");
    const works = page.locator(".card.outpost");
    check(
      "outposts: groups two blueprints",
      (await inside()) === 2 && (await page.locator(".card").count()) === 10 && /Steel works[^]*Coal\s+90[^]*Steel Pipe\s+60/.test(await works.innerText()),
    );
    check("outposts: change no number", (await sums()) === numbers);
    await works.locator(".name").dblclick();
    check("outposts: show what goes out", (await page.locator(".card").count()) === 4 && /Steel Pipe\s+60/.test(await page.locator(".card.gate").last().innerText()));
    await page.locator("#way button").first().click();
    await drop(card("Iron Ingot Smelter").locator(".name"), works);
    check("outposts: a drag puts a blueprint in", (await inside()) === 3 && (await sums()) === numbers);
    // The Iron Ingot connection of the outpost goes away, and comes back.
    const ingots = works.locator(".end.out", { hasText: "Iron Ingot" }).locator("i");
    await drop(ingots, card("Rotor Assembler"));
    check("outposts: a pull disconnects", (await saved()).links.length === 10);
    await drop(works.locator(".end.out", { hasText: "Iron Ingot" }).locator("i"), card("Rotor Assembler"));
    check("outposts: a pull connects", (await saved()).links.length === 11 && (await sums()) === numbers);
    await works.locator(".name").click();
    await more();
    await page.locator("#chosen button", { hasText: "Copy" }).click();
    check("outposts: copy", (await works.count()) === 2 && (await saved()).places.length === 14);
    await page.keyboard.press("Delete");
    check("outposts: the Delete key removes one with its content", (await works.count()) === 1 && (await saved()).places.length === 11 && (await sums()) === numbers);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 9);
    await works.locator(".name").click();
    await more();
    await page.locator("#chosen button", { hasText: "Take apart" }).click();
    check("outposts: take one apart", (await works.count()) === 0 && (await page.locator(".card").count()) === 11 && (await sums()) === numbers);
  }),
  visit("mines", "", {}, async (page) => {
    const { text, total, shut, add, clear, more, saved, card, sums } = toolsOf(page);
    // Mines and utility lines: the example has both. A mine changes with its node, and a connection can go on the ground.
    await page.click("#example");
    await placed(page);
    const lines = async () => [...(await total()).matchAll(/ m, (\d+) lines?/g)].reduce((sum, m) => sum + +m[1], 0);
    check("mines: the example has three", (await page.locator(".name", { hasText: / Mine$/ }).count()) === 3 && !(await sums()).includes("Needs from outside"));
    check("utility lines: join the mines", (await lines()) === 4 && /Utility lines to build[^]*Coal Mine to Steel Ingot Foundry\s+\d+ m/.test(await total()));
    await card("Iron Ore Mine").locator(".name").click();
    check("mines: count their nodes", /3 nodes at 87\.5%/.test(await text("#chosen")));
    await page.selectOption("#node", "pure");
    check("mines: a pure node makes the double", /2 nodes at 65\.6%/.test(await text("#chosen")) && (await lines()) === 4);
    await page.locator('.hit[data-wire$="Desc_Coal"]').dispatchEvent("pointerdown", { button: 0 });
    await more();
    check("utility lines: say what to build", /Foundations\s+\d+/.test(await text("#chosen")));
    await page.selectOption("#way-type", "belt");
    await placed(page);
    check("utility lines: a belt on the ground instead", !/Foundations/.test(await text("#chosen")) && (await lines()) === 3);
    await clear();
    await add("Iron Ingot Smelter");
    await shut();
    await page.click("#summary");
    await page.click("#add-mines");
    check("mines: a button adds them for the raw items", (await saved()).places[1].source === "mine:Desc_OreIron normal MinerMk2" && (await saved()).links.length === 1);
  }),
  visit("model", "", {}, async (page) => {
    const { add, saved, pull } = toolsOf(page),
      graph = await page.locator("#graph").boundingBox();
    // As in the graph: pull the blue ball of an input to an empty place.
    await add("Iron Plate Constructor x4");
    await page.click("#views [value=model]");
    await placed(page);
    await page.click("[data-a=reset]");
    await page.waitForTimeout(400);
    const found = await page.waitForFunction(() => {
        const c = document.querySelector("#view canvas"),
          { data, width, height } = c.getContext("2d").getImageData(0, 0, c.width, c.height),
          q = c.getBoundingClientRect(),
          l = [];
        for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - 111) + Math.abs(data[i + 1] - 177) + Math.abs(data[i + 2] - 255) < 30) l.push(i / 4);
        const at = l[l.length >> 1];
        return at && { x: q.left + ((at % width) / width) * q.width, y: q.top + (Math.floor(at / width) / height) * q.height };
      }),
      ball = await found.jsonValue();
    await pull({ boundingBox: async () => ({ ...ball, width: 0, height: 0 }) }, graph.x + 30, graph.y + 400);
    await page.locator(".choices button", { hasText: "Iron Ingot Smelter" }).click();
    const p = await saved();
    check("model: a pull in the 3D view adds and connects", p.places.length === 2 && p.links.length === 1 && p.links[0].from === "p2");

    // Move the plates with the mouse. The middle of the view is on the model after Reset view.
    const at = () =>
      page.evaluate(() =>
        JSON.parse(localStorage["satisfactory-composer"])
          .places.map((p) => [p.x, p.z])
          .join(" "),
      );
    const before = await at(),
      box = await page.locator("#view canvas").boundingBox();
    await page.click("[data-a=reset]");
    await page.click("[data-a=top]");
    if (await page.locator("#close").isVisible()) await page.click("#close");
    await page.waitForTimeout(300);
    for (const dy of [30, -30, 90, -90, 60, -60]) {
      if ((await at()) !== before) break;
      await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + dy);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2 + dy, { steps: 4 });
      await page.mouse.up();
    }
    check("model: moves a blueprint on the grid", (await at()) !== before);
    check("model: a drag in the 3D view opens no details", !(await page.locator("#chosen").isVisible()));
  }),
  // A long row: the belts near its opening are faster than those of the file, and the details say which ones.
  visit("row", "", {}, async (page) => {
    await page.click("#add");
    await page.waitForFunction(() => document.querySelectorAll(".choices button").length > 50);
    await page.keyboard.type("Iron Rod Constructor x4");
    await page.keyboard.press("Enter");
    const upgrades = async (copies) => {
      await page.fill("#limit", String(copies));
      await page.press("#limit", "Tab");
      await page.click("#use-all");
      await page.fill("#rows", "1");
      await page.press("#rows", "Tab");
      await placed(page);
      await page.evaluate(() => document.querySelectorAll("#chosen details").forEach((d) => (d.open = true)));
      return (await page.locator("#changes li").allInnerTexts()).join(" / ");
    };
    check(
      "row: says which belts to upgrade",
      (await upgrades(5)) ===
        "Iron Ingot in: Mk.4 in the first copy, Mk.3 in the next 2, Mk.2 in the next one / Iron Rod out: Mk.4 in the first copy, Mk.3 in the next 2, Mk.2 in the next one",
    );
    const lines = await page
      .locator("#chosen .lines li")
      .evaluateAll((l) => l.map((e) => [e.innerText.replace(/\s+/g, " "), getComputedStyle(e.querySelector(".swatch")).backgroundColor]));
    check(
      `row: lists its belts with their colors: ${JSON.stringify(lines)}`,
      lines.length === 4 && lines.every(([text], i) => new RegExp(`^Belt Mk\\.${i + 1} \\d+ m$`).test(text)) && new Set(lines.map(([, color]) => color)).size === 4,
    );
    check("row: a faster belt is no problem", !/It needs a Mk|fast enough/.test(await page.locator("#chosen").innerText()));
    // More than the fastest belt can carry: the copies stand in more rows, also if the person asks for one.
    await upgrades(30);
    const rows = await Promise.all(["#rows", "#columns", "#floors"].map((id) => page.inputValue(id))),
      says = await page.locator("#chosen").innerText();
    check(`row: too much for one belt makes more rows: ${rows}`, rows.join() === "2,15,1" && /enough for 20 copies/.test(says) && !/No belt is fast enough/.test(says));
    // Four inputs: the screws are at the opening whose belts are made for them.
    await page.keyboard.press("Escape");
    await page.click("#add");
    await page.keyboard.type("Heavy Modular Frame Manufacturer");
    await page.keyboard.press("Enter");
    check(
      "row: knows which item is on which belt",
      (await upgrades(4)) ===
        "Steel Pipe in: Mk.3 in the first copy, Mk.2 in the next 2 / Screw in: Mk.6 in the first copy, Mk.5 in the next one, Mk.4 in the next one, Mk.3 in the next one / At the machines: Mk.3",
    );
  }),
  visit("shared", "", {}, async (page) => {
    await page.click("#example");
    await page.locator(".card .name", { hasText: "Motor Assembler" }).click();
    await page.locator("#chosen input").first().fill("120");
    await page.keyboard.press("Enter");
    // The ingots leave on belts that part later: the list has the belt that carries them all, as in the model.
    await page.locator('.hit[data-wire$="Desc_IronIngot"]').dispatchEvent("pointerdown", { button: 0 });
    await placed(page);
    await page.waitForSelector("#chosen .lines li");
    const list = (await page.locator("#chosen .lines li").allInnerTexts()).map((t) => t.split(/\n/)[0].trim());
    check(`shared: a connection lists the belts of the model, each one once: ${list}`, list.includes("Belt Mk.6") && new Set(list).size === list.length);
  }),
  // Two blueprints share a belt of ingots. One of them needs few, thus its belts are slower than in its file, inside and outside.
  visit("slow", "", {}, async (page) => {
    const at = { y: 0, turn: 0 },
      link = (id, from, to, toPort) => ({ id, from, fromPort: "out ConveyorBeltMk2 16 2 6", to, toPort, item: "Desc_SteelIngot" });
    await page.evaluate(
      (text) => (localStorage["satisfactory-composer"] = text),
      JSON.stringify({
        planner: 1,
        places: [
          { id: "a", source: "example:steel-ingot", x: 0, z: 0, ...at },
          { id: "b", source: "example:steel-pipe:4", x: 80, z: -40, ...at, goal: { item: "Desc_SteelPipe", rate: 15 } },
          { id: "c", source: "example:steel-beam:4", x: 80, z: 40, ...at, goal: { item: "Desc_SteelPlate", rate: 60 } },
        ],
        links: [link("ab", "a", "b", "in ConveyorBeltMk2 -16 2 -6"), link("ac", "a", "c", "in ConveyorBeltMk3 -16 2 -6")],
      }),
    );
    await page.reload();
    await page.waitForSelector(".card");
    await placed(page);
    const lines = async () => {
        await page.waitForSelector("#chosen .lines li");
        return (await page.locator("#chosen .lines li").allInnerTexts()).map((t) => t.split(/\n/)[0].trim()).join();
      },
      inside = async (name) => {
        await page.locator(".card .name", { hasText: name }).click();
        return lines();
      };
    const pipe = await inside("Steel Pipe Constructor x4"),
      beam = await inside("Steel Beam Constructor x4");
    check(`slow: the belts in a blueprint follow its speed: ${pipe} / ${beam}`, pipe === "Belt Mk.1" && beam.includes("Belt Mk.3"));
    await page.evaluate(() => document.querySelectorAll("#chosen details").forEach((d) => (d.open = true)));
    const todo = (await page.locator("#changes li").allInnerTexts()).join(" / ");
    check(`slow: says what to change: ${todo}`, todo === "Steel Ingot in: Mk.3");
    await page.locator('.hit[data-wire="a b Desc_SteelIngot"]').dispatchEvent("pointerdown", { button: 0 });
    const outside = await lines();
    check(`slow: the belt outside is the same: ${outside}`, outside === "Belt Mk.1,Belt Mk.3");
  }),
  visit("room", "", {}, async (page) => {
    const plan = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      put = async (p) => {
        await page.evaluate((text) => (localStorage["satisfactory-composer"] = text), JSON.stringify(p));
        await page.reload();
        // The page loads the plan after its files.
        await page.waitForSelector(".card");
        await placed(page);
      },
      warned = () => page.locator(".card.warned").count();
    await page.click("#example");
    await placed(page);
    // The person moved something, thus the page keeps all places.
    await put({ ...(await plan()), manual: true });
    await page.locator(".card .name", { hasText: "Motor Assembler" }).click();
    const old = (await plan()).places;
    await page.locator("#chosen input").first().fill("60");
    await page.keyboard.press("Enter");
    await placed(page);
    const now = await plan();
    check("room: a blueprint that grows moves the others away", now.manual && !(await warned()) && now.places.some((p, i) => p.z !== old[i].z));
    // Two in the same space, as after a drag.
    const [a, b] = now.places;
    Object.assign(b, { x: a.x, z: a.z });
    await put(now);
    check("room: says that two are in the same space", (await warned()) > 0);
    await page
      .locator(".card.warned")
      .first()
      .click({ position: { x: 20, y: 10 } });
    await page.getByRole("button", { name: "Make room" }).first().click();
    await placed(page);
    check("room: one press moves them apart", !(await warned()));
  }),
  // Only Reflow, the slider and Tidy up put things in order. Nobody moved anything here, and still all of it stays.
  visit("stays", "", {}, async (page) => {
    const saved = () =>
        page.evaluate(() => {
          const { open } = JSON.parse(localStorage["satisfactory-composer plans"]);
          return JSON.parse(localStorage["satisfactory-composer" + (open && " plan " + open)]);
        }),
      spots = ({ places }, n = 11) => places.slice(0, n).map((p) => [p.id, p.x, p.y, p.z, p.turn, p.stack?.rows, p.stack?.floors].join(" ")).join("\n"), // prettier-ignore
      nodes = ({ places }, n = 11) => places.slice(0, n).map((p) => p.node.join(" ")).join("\n"), // prettier-ignore
      open = (name) => page.locator(".card .name", { hasText: name }).click(),
      put = async (id, v) => {
        await page.fill(id, String(v));
        await page.press(id, "Tab");
        await placed(page);
      },
      /** What is not where it was: in the 3D view, in the graph, or both. */
      moved = async (old, n) => {
        const now = await saved();
        return [...(spots(now, n) === spots(old, n) ? [] : ["3D view"]), ...(nodes(now, n) === nodes(old, n) ? [] : ["graph"])].join(" and ");
      };
    await page.click("#example");
    await placed(page);
    const first = await saved();
    await open("Rotor Assembler");
    await put("#limit", 3);
    check(`stays: a limit moves nothing: ${await moved(first)}`, !(await moved(first)));
    await put("#limit", "");
    await open("Motor Assembler");
    await put("#goal", 5);
    check(`stays: a lower rate moves nothing: ${await moved(first)}`, !(await moved(first)));
    await put("#goal", 10);
    check(`stays: the old rate again moves nothing: ${await moved(first)}`, !(await moved(first)));
    await page.click("#add");
    await page.keyboard.type("Computer");
    await page.locator(".choices button", { hasText: /^Computer/ }).first().click(); // prettier-ignore
    await placed(page);
    check(`stays: a new blueprint moves nothing: ${await moved(first)}`, (await saved()).places.length === 12 && !(await moved(first)));
    await page.getByRole("button", { name: "Copy" }).click();
    await placed(page);
    check("stays: a copy stands in nothing else", (await saved()).places.length === 13 && !(await page.locator(".card.warned").count()) && !(await moved(first)));
    await page.getByRole("button", { name: "Add all that it needs" }).click();
    await placed(page);
    const more = await saved();
    check(`stays: all that it needs finds a place: ${more.places.length} blueprints`, more.places.length > 13 && !(await page.locator(".card.warned").count()));
    await page.reload();
    await page.waitForSelector(".card");
    await placed(page);
    check(`stays: a reload moves nothing: ${await moved(more, 99)}`, !(await moved(more, 99)));
    await page.click("#arrange");
    await placed(page);
    const order = await saved();
    check(`stays: Reflow moves only the 3D view: ${await moved(more, 99)}`, (await moved(more, 99)) === "3D view");
    await page.click("#undo");
    await placed(page);
    check("stays: undo brings the own order back", !(await moved(more, 99)));
    await page.click("#redo");
    await placed(page);
    check("stays: redo has the order of Reflow again", !(await moved(order, 99)));
    // Fewer nodes, and another mine: the numbers of all others stay.
    await open("Coal Mine");
    await put("#limit", 1);
    await put("#clock", 250);
    check(`stays: another number of nodes moves nothing: ${await moved(order, 99)}`, !(await moved(order, 99)));
    // One more mine for the same foundry, from its input in the graph.
    await page.click("#close");
    await page.waitForTimeout(200);
    const from = await page.locator(".card", { hasText: "Steel Ingot Foundry" }).locator(".end.in", { hasText: "Coal" }).locator("i").boundingBox(); // prettier-ignore
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    // An empty place, below all cards.
    await page.mouse.move(60, 720, { steps: 5 });
    await page.mouse.up();
    await page.locator(".choices button", { hasText: "Coal Mine" }).first().click();
    await placed(page);
    const n = order.places.length,
      mines = (await saved()).places.filter((p) => p.source.startsWith("mine:Desc_Coal")).length;
    check(`stays: another mine moves nothing: ${await moved(order, n)}`, mines === 2 && !(await moved(order, n)));
    // A file has the whole layout: it comes back in an empty plan.
    const text = JSON.stringify({ planner: 1, ...(await saved()) });
    const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => document.querySelector("#save").click())]),
      file = await download.path(),
      kept = await saved();
    await page.evaluate(() => document.querySelector("#clear").click());
    await page.setInputFiles("#open", file);
    await page.waitForSelector(".card");
    await placed(page);
    check(`stays: a saved file has the layout: ${await moved(kept, 99)}`, (await saved()).places.length === kept.places.length && !(await moved(kept, 99)));
    // A file of an older version does not say that the places are fixed.
    const older = JSON.parse(text);
    delete older.manual;
    delete older.drawn;
    older.places[0].z -= 80;
    await page.setInputFiles("#open", { name: "older.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(older)) });
    await page.waitForFunction(() => document.querySelectorAll(".tab").length === 2);
    await placed(page);
    check(`stays: an older file keeps its layout: ${await moved(older, 99)}`, !(await moved(older, 99)));
    await page.click(".tab .close:visible");
    await placed(page);
    await page.click("#tidy");
    await placed(page);
    check(`stays: Tidy up moves only the graph: ${await moved(order, n)}`, (await moved(order, n)) === "graph");
  }),
  visit("layout", "", {}, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      width = (p) => Math.max(...p.places.map((q) => q.x)) - Math.min(...p.places.map((q) => q.x)),
      put = async (id, v) => {
        await page.fill(id, String(v));
        await page.press(id, "Tab");
        await placed(page);
      },
      slide = async (v) => {
        await page.locator("#spread").fill(v);
        await placed(page);
      },
      values = () => Promise.all(["#rows", "#columns", "#floors"].map((id) => page.inputValue(id)));
    check("layout: no slider without a factory", !(await page.locator("#spread").isVisible()));
    await page.click("#example");
    await placed(page);
    await page.locator(".card .name", { hasText: "Rotor Assembler" }).click();
    check(`layout: Reflow puts nine copies in rows: ${await values()}`, (await values()).join() === "3,3,1");
    await put("#rows", 3);
    check("layout: three rows", (await values()).join() === "3,3,1");
    await put("#floors", 3);
    check("layout: three floors", (await values()).join() === "3,1,3");
    await put("#rows", 1);
    await put("#columns", 5);
    check("layout: long rows need fewer floors", (await values()).join() === "1,5,2");
    await put("#floors", 1);
    await put("#columns", 5);
    check("layout: five columns are two rows", (await values()).join() === "2,5,1");
    await page.locator(".fold summary", { hasText: "How to join the rows" }).click();
    const how = await page.locator(".fold", { hasText: "How to join the rows" }).innerText();
    check("layout: says how to join the rows", /1 merger, level with the openings/.test(how) && /1 splitter/.test(how));
    const usual = await saved();
    await slide("0");
    const small = await saved();
    await slide("4");
    const large = await saved();
    check("layout: the slider moves the blueprints", small.spread === 0 && large.spread === 4 && width(small) < width(usual) && JSON.stringify(large) !== JSON.stringify(usual));
    const rotor = (p) => p.places.find((q) => q.stack && !q.stack.auto);
    check("layout: the slider keeps the rows of the person", rotor(small)?.stack.rows === 2 && rotor(large)?.stack.rows === 2);
    await slide("0");
    await page.getByText("Let Reflow choose").click();
    await placed(page);
    const [rows, , floors] = await values();
    check(`layout: compact uses rows and floors: ${rows} and ${floors}`, floors > 1 && !rotor(await saved()) && !(await page.getByText("Let Reflow choose").isVisible()));
    await slide("4");
    check("layout: one row in chains", (await values()).join() === "1,9,1");
    large.places = (await saved()).places;
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 11);
    await placed(page);
    check("layout: a reload keeps it", JSON.stringify((await saved()).places) === JSON.stringify(large.places) && (await page.inputValue("#spread")) === "4");
    await page.evaluate(() => (document.querySelector("#arrange").hidden = false));
    // Beside the graph, the 3D view has no space between the layout on the left and the camera on the right.
    await page.click("#views [value=model]");
    const [slider, reflow, top] = await Promise.all(["#spread-field", "#arrange", "[data-a=top]"].map((q) => page.locator(q).boundingBox()));
    check("layout: Reflow is next to the slider", reflow.y === slider.y && reflow.x - slider.x - slider.width < 20 && top.x - reflow.x - reflow.width > 100);
    check("layout: draws it", await drawsModel(page));
  }),
  ...[true, false].map((worker) =>
    visit(worker ? "busy" : "busy without a worker", "", { before: worker ? holdWorker : () => delete window.Worker }, async (page) => {
      const what = worker ? "busy" : "busy without a worker",
        saved = () =>
          page.evaluate(() =>
            JSON.parse(localStorage["satisfactory-composer"])
              .places.map((p) => [p.x, p.z, p.turn, p.stack])
              .join(),
          ),
        slide = (...list) =>
          page.evaluate((list) => {
            const input = document.querySelector("#spread");
            for (const v of list) {
              input.value = v;
              input.dispatchEvent(new Event("input"));
            }
          }, list);
      await page.click("#example");
      await placed(page);
      await page.click("#arrange");
      await placed(page);
      const usual = await saved();
      await page.evaluate(() =>
        new MutationObserver((_, o) => {
          if (document.querySelector("#working").hidden) return;
          window.signed = true;
          o.disconnect();
        }).observe(document.querySelector("#working"), { attributes: true }),
      );
      if (worker) await page.evaluate(() => (window.held = []));
      // Short belts take the longest. The answer waits for the test, or the page works it out itself, thus the factory can be small.
      await slide(0);
      await page.waitForFunction(() => window.signed, undefined, { timeout: 60000 });
      if (worker) {
        // The numbers and the graph still work, and the details open at once.
        await page.locator(".card .name", { hasText: "Stator Assembler" }).click();
        check("busy: the page still works", /Stator/.test(await page.locator("#chosen h2").innerText()) && (await page.locator("#working").isVisible()));
        // Something that needs the places waits for them.
        await page.getByRole("button", { name: "Turn" }).click();
        check("busy: Turn waits", await page.evaluate(() => !JSON.parse(localStorage["satisfactory-composer"]).manual));
        await page.evaluate(() => window.release());
        await page.waitForFunction(() => JSON.parse(localStorage["satisfactory-composer"]).manual, undefined, { timeout: 60000 });
        await page.click("#undo");
      }
      await placed(page);
      check(`${what}: the sign goes away`, !(await page.locator("#working").isVisible()));
      const compact = await saved();
      check(`${what}: the blueprints move`, compact !== usual);
      // Only the last one of some quick changes counts, also if the page knows its layout already.
      await slide(1, 3, 2);
      check(`${what}: goes back to a layout that it knows at once`, (await saved()) === usual && (await page.locator("#model").getAttribute("aria-busy")) === "false");
      if (worker) {
        // What the person types stays when a layout comes in.
        await slide(1);
        await page.locator(".card .name", { hasText: "Motor Assembler" }).click();
        await page.locator("#limit").pressSequentially("50");
        await placed(page);
        check("busy: a layout does not disturb the person who types", (await page.inputValue("#limit")) === "50");
        await page.locator("#limit").fill("");
      }
      await slide(4, 1, 0);
      await page.waitForTimeout(500);
      check(`${what}: an old layout does not come back`, (await saved()) === compact);
    }),
  ),
  visit(
    "preview",
    "pr-preview/pr-7/",
    { before: () => (localStorage["satisfactory-composer"] ??= JSON.stringify({ planner: 1, places: [], links: [], live: true })) },
    async (page) => {
      await page.click("#example");
      await page.waitForTimeout(300);
      const [live, own] = await page.evaluate(() => ["", "/pr-preview/pr-7/"].map((k) => JSON.parse(localStorage["satisfactory-composer" + k])));
      check("preview: does not change the plan of the live app", live.live && !live.places.length && own.places.length === 11);
    },
  ),
  visit(
    "tabs",
    "",
    {
      // A plan from before there were tabs.
      before: () => {
        if (!Object.keys(localStorage).length)
          localStorage["satisfactory-composer"] = JSON.stringify({
            planner: 1,
            places: [{ id: "p1", source: "example:motor:2", x: 40, y: 0, z: 80, turn: 1, node: [300, 200] }],
            links: [],
            manual: true,
            drawn: true,
          });
      },
    },
    async (page) => {
      const stored = (key = "") => page.evaluate((k) => localStorage["satisfactory-composer" + k], key),
        list = async () => JSON.parse(await stored(" plans")),
        second = async () => stored(" plan " + (await list()).tabs[1].id),
        names = () => page.locator(".tab .plan-name").allInnerTexts().then(String),
        cards = (n) => page.waitForFunction((n) => document.querySelectorAll(".card").length === n, n),
        tab = (name) => page.locator(".tab .plan-name", { hasText: name }).click(),
        spots = (text) => JSON.stringify(JSON.parse(text).places.map(({ x, z, turn, node }) => [x, z, turn, node]));
      await cards(1);
      await placed(page);
      const first = await stored();
      check("tabs: an old plan opens as the first one, and nothing in it moves", (await names()) === "Plan 1" && spots(first) === "[[40,80,1,[300,200]]]");

      // The layout of the example is not there yet when the person goes to the other plan, and back.
      await page.click("#new-plan");
      check("tabs: a new plan is empty", (await names()) === "Plan 1,Plan 2" && (await page.locator("#empty").isVisible()));
      await page.click("#example");
      await tab("Plan 1");
      await cards(1);
      await placed(page);
      await page.waitForTimeout(500);
      check("tabs: a layout of another plan changes nothing here", (await stored()) === first);
      await tab("Plan 2");
      await cards(11);
      check("tabs: draws the other plan", await drawsModel(page));

      // Each plan has its own steps to undo, and its own view of the graph.
      const view = () => page.locator(".card").first().boundingBox().then(JSON.stringify);
      await page.locator("#graph").hover();
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(100);
      const [before, at] = [await second(), await view()];
      await tab("Plan 1");
      await cards(1);
      check("tabs: undo is only for the plan that shows", !(await page.locator("#undo").isVisible()));
      await tab("Plan 2");
      await cards(11);
      check("tabs: the plan and its view are as before", (await second()) === before && (await view()) === at);
      await page.click("#undo");
      check("tabs: undo works after coming back", (await page.locator("#empty").isVisible()) && (await stored()) === first);
      await page.click("#redo");

      await page.locator(".tab .plan-name", { hasText: "Plan 2" }).click();
      await page.keyboard.type("Motors");
      await page.keyboard.press("Enter");
      await page.reload();
      await cards(11);
      check("tabs: a reload keeps the names and the open plan", (await names()) === "Plan 1,Motors" && (await page.locator(".tab [aria-current]").innerText()) === "Motors");

      // Close it, and take that back.
      await placed(page);
      await page.click("[aria-label='Close Motors']");
      await cards(1);
      check("tabs: closes a plan", (await names()) === "Plan 1" && !(await stored(" plan " + (await list()).tabs[1]?.id)));
      await page.click("#undo");
      await cards(11);
      check("tabs: undo brings back a closed plan", (await names()) === "Plan 1,Motors" && spots(await second()) === spots(before));
      check("tabs: undo is then for the plan again", !(await page.locator("#undo").isVisible()));

      // A file opens beside the others. One that is not a plan changes nothing.
      const file = (name, text) => page.setInputFiles("#open", { name, mimeType: "application/json", buffer: Buffer.from(text) });
      await file("bad.json", "{}");
      await page.waitForSelector("#error:visible");
      check("tabs: a bad file changes nothing", (await names()) === "Plan 1,Motors" && (await page.locator(".card").count()) === 11);
      await file("From a file.json", first);
      await cards(1);
      check("tabs: a file gets its own tab", (await names()) === "Plan 1,Motors,From a file");

      // Another window has the same plans.
      const other = await page.context().newPage();
      await other.route("**/*", (r) => r.fulfill({ body: "", contentType: "text/html" }));
      await other.goto("http://site.test/other");
      await other.evaluate(() => {
        const key = "satisfactory-composer plans",
          l = JSON.parse(localStorage[key]);
        localStorage["satisfactory-composer plan other"] = JSON.stringify({ planner: 1, places: [], links: [] });
        localStorage[key] = JSON.stringify({ ...l, tabs: [...l.tabs, { id: "other", name: "Other window" }] });
      });
      await page.waitForFunction(() => document.querySelectorAll(".tab").length === 4);
      await other.close();
      await tab("Plan 1");
      await page.waitForTimeout(200);
      check("tabs: keeps a plan of another window", (await list()).tabs.length === 4);

      // The browser has a plan that the page can't read.
      await page.evaluate(() => (localStorage["satisfactory-composer plan other"] = "broken"));
      await tab("Other window");
      await page.waitForSelector("#error:visible");
      check("tabs: a plan that can't open stays in the browser", (await stored(" plan other")) === "broken" && (await stored()) === first);
      for (let i = 4; i--;) await page.locator(".tab .close:visible").last().click();
      check("tabs: there is always one plan", (await names()) === "Plan 1" && (await page.locator("#empty").isVisible()));

      // The only plan makes place for a new one with the first name, and undo takes that back too.
      await page.click("#example");
      await cards(11);
      await page.click(".tab .close");
      check("tabs: a new Plan 1 comes after the old one", (await names()) === "Plan 1" && (await page.locator("#empty").isVisible()));
      await page.keyboard.press("Control+z");
      await cards(11);
      check("tabs: undo brings back the only plan", (await names()) === "Plan 1" && (await list()).tabs.length === 1);
    },
  ),
  visit(
    "tabs preview",
    "pr-preview/pr-8/",
    {
      before: () => {
        const plan = JSON.stringify({ planner: 1, places: [{ id: "p1", source: "example:motor:2", x: 0, y: 0, z: 0, turn: 0 }], links: [] });
        localStorage["satisfactory-composer"] ??= plan;
        localStorage["satisfactory-composer plan b"] ??= plan;
        localStorage["satisfactory-composer plans"] ??= JSON.stringify({ open: "b", tabs: [{ id: "", name: "A" }, { id: "b", name: "B" }] }); // prettier-ignore
      },
    },
    async (page) => {
      await page.waitForSelector(".card");
      await page.click("#menu-button");
      await page.click("#clear");
      const [live, own] = await page.evaluate(() => ["", "/pr-preview/pr-8/"].map((k) => JSON.parse(localStorage[`satisfactory-composer${k} plan b`]).places.length));
      check("tabs preview: has a copy of all plans", live === 1 && own === 0 && (await page.locator(".tab").count()) === 2);
    },
  ),
  visit("both views", "", { width: 1400, height: 900 }, async (page) => {
    await page.click("#example");
    await page.waitForSelector(".card");
    const both = page.locator("#views [value=both]"),
      /** How the two views stand, and if both have a good size and all cards are in sight. */
      stand = async () => {
        await drawn(page, 300);
        const [g, m] = [await page.locator("#graph").boundingBox(), await page.locator("#view canvas").boundingBox()],
          cards = await Promise.all((await page.locator(".card").all()).map((c) => c.boundingBox())),
          good =
            Math.min(g.width, g.height, m.width, m.height) > 250 && cards.every((c) => c.x >= g.x && c.x + c.width <= g.x + g.width + 1 && c.y + c.height <= g.y + g.height + 1);
        return (good ? "" : "bad ") + (g.x + g.width <= m.x + 1 ? "side" : g.y + g.height <= m.y + 1 ? "above" : "over");
      };
    check("both views: side by side in a landscape window", (await stand()) === "side" && (await fits(page)));
    await page.setViewportSize({ width: 1100, height: 1100 });
    check("both views: the graph is above in a square window", (await stand()) === "above");
    await page.setViewportSize({ width: 1100, height: 1400 });
    await page.reload();
    await page.waitForSelector(".card");
    check("both views: the graph starts above in a portrait window", (await stand()) === "above");
    await both.click();
    check("both views: a second press puts them side by side", (await stand()) === "side" && (await fits(page)));
    await page.setViewportSize({ width: 1400, height: 900 });
    check("both views: draws the model at the side", await drawsModel(page));
    await page.click("#views [value=graph]");
    check("both views: the graph alone takes all", !(await page.locator("#view").isVisible()) && (await page.locator("#graph").boundingBox()).width > 1390);
    await both.click();
    check("both views: come back as they were", (await stand()) === "side");
    // The line between the views follows the pointer, and stops before a view is too small.
    const line = page.locator("#divide"),
      graph = async () => Math.round((await page.locator("#graph").boundingBox())[(await line.getAttribute("aria-orientation")) === "vertical" ? "width" : "height"]),
      drag = async (x, y) => {
        const q = await line.boundingBox();
        await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2);
        await page.mouse.down();
        await page.mouse.move(x, y, { steps: 4 });
        await page.mouse.up();
        return graph();
      },
      usual = await graph();
    const wide = await drag(900, 400);
    check(`both views: the line follows the pointer: ${wide}`, Math.abs(wide - 900) < 3 && (await stand()) === "side");
    const small = await drag(5, 400);
    check(`both views: the graph keeps some space: ${small}`, Math.abs(small - 160) < 3);
    const large = await drag(1395, 400);
    check(`both views: the 3D view keeps some space: ${large}`, Math.abs(large - 1240) < 3);
    await line.dblclick();
    check("both views: a double click brings back the usual size", (await graph()) === usual);
    await line.press("ArrowLeft");
    check("both views: the arrow keys move the line", (await graph()) < usual - 50);
    await drag(800, 400);
    await page.reload();
    await page.waitForSelector(".card");
    check("both views: the browser remembers all of it", (await stand()) === "side" && Math.abs((await graph()) - 800) < 3);
    await both.click();
    check("both views: another press puts the graph above again", (await stand()) === "above");
    await page.reload();
    await page.waitForSelector(".card");
    check("both views: what the person chose counts more than the window", (await stand()) === "above");
    const high = await drag(700, 300),
      top = (await page.locator(".panes").boundingBox()).y;
    check(`both views: the line moves up and down too: ${high}`, Math.abs(high + top - 300) < 3);
  }),
  visit("phone", "", { width: 390, height: 844 }, async (page) => {
    await page.click("#example");
    await page.waitForTimeout(400);
    for (let i = 0; i < 5; i++) await page.click("#new-plan");
    check("phone: fits with many tabs", (await fits(page)) && (await page.locator(".tab [aria-current]").innerText()) === "Plan 6");
    for (let i = 0; i < 5; i++) await page.locator(".tab .close:visible").click();
    await page.waitForSelector(".card");
    check("phone: fits", await fits(page));
    await page.locator(".card .name", { hasText: "Stator" }).click();
    // The graph moves the card when its own size changes.
    await page.waitForTimeout(200);
    const [d, c] = [await page.locator("#details").boundingBox(), await page.locator(".card.on").boundingBox()];
    check("phone: the details do not cover the blueprint", c.y > 0 && c.y + c.height <= d.y);
    const views = await page.locator(".panes").boundingBox();
    check("phone: the details are below the views", Math.abs(views.y + views.height - d.y) < 2 && views.height > 300);
    await page.click("#close");
    check("phone: shows the graph", (await page.locator(".card").count()) === 11 && (await page.locator("#graph").isVisible()));
    // The list to add from fills the width, and has a button to close it.
    await page.click("#add");
    const size = page.viewportSize(),
      sheet = () => page.locator(".chooser").boundingBox(),
      s = await sheet();
    check("phone: the list fills the width, from the bottom", s.x === 0 && s.width === size.width && Math.abs(s.y + s.height - size.height) < 2 && s.y >= 0);
    const low = await page.locator(".chooser :is(button, summary):visible").evaluateAll((l) => l.filter((b) => b.getBoundingClientRect().height < 38).map((b) => b.innerText));
    check(`phone: all of the list is large enough for a finger ${low}`, !low.length);
    // On its side, with a keyboard, there is little space.
    await page.setViewportSize({ width: size.width, height: 170 });
    await page.fill(".chooser [type=search]", "iron");
    const [all, found] = [await sheet(), await page.locator(".choices").first().boundingBox()];
    check(`phone: results show also in a low window: ${found.height}`, all.y >= 0 && found.height > 50);
    await page.setViewportSize(size);
    await page.locator(".chooser .shut").click();
    check("phone: closes the list", !(await page.locator(".chooser").count()));
  }),
  visit("loop", "", { width: 1600, height: 900 }, async (page) => {
    await page.click("#add");
    await page.fill(".chooser [type=search]", "Aluminum Ingot");
    await page.waitForTimeout(100);
    await page.locator('.choices [data-part="Blueprints"] ~ button').first().click();
    await page.locator("#chosen .primary", { hasText: "Add all" }).click();
    await page.waitForTimeout(200);
    await page.locator("#close").click();
    await page.click("#summary");
    await page.locator("#add-mines").click();
    await page.click("#close");
    // The cards stay where they are when the mines come, thus only the tidy graph has few lines that cross.
    await page.click("#tidy");
    await page.waitForTimeout(200);
    const card = (name) => page.locator(".card", { hasText: name }).first().innerText();
    check("loop: the pump brings what does not come back", /180 m³\/min/.test(await card("Water Pump")));
    check("loop: no blueprint has a problem", !(await page.locator(".card.warned").count()));
    const behind = await page.evaluate(() =>
      [...document.querySelectorAll(".wires .hit")].some((w) => {
        const n = w.getTotalLength(),
          m = w.getScreenCTM();
        return [...Array(60)].some((_, i) => {
          const p = w.getPointAtLength((n * (i + 1)) / 61).matrixTransform(m);
          return [...document.querySelectorAll(".card")].some((c) =>
            ((q) => p.x > q.left + 20 && p.x < q.right - 20 && p.y > q.top + 4 && p.y < q.bottom - 4)(c.getBoundingClientRect()),
          );
        });
      }),
    );
    check("loop: no connection is behind a card", !behind);
    // Two connections of the same output or input can share their way.
    const meet = await page.evaluate(() => {
      const all = [...document.querySelectorAll(".wires .hit")].map((w) => ({
        ends: w.dataset.wire.split(" "),
        points: [...Array(200)].map((_, i) => w.getPointAtLength((w.getTotalLength() * i) / 199)),
      }));
      return all.flatMap((a, i) =>
        all.slice(i + 1).filter((b) => {
          const [f, t, item] = a.ends;
          if (item === b.ends[2] && (f === b.ends[0] || t === b.ends[1])) return false;
          return a.points.some((p) => b.points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 4));
        }),
      ).length;
    });
    // The coal comes from the first column. Its line can go to the machine inside the loop only across the loop.
    check("loop: only the line of the coal crosses the loop", meet <= 1);
    // A slow drag with a hand that is not steady: the connections go with the card, and do not jump.
    const lines = () =>
        page.evaluate(() =>
          Object.fromEntries(
            [...document.querySelectorAll(".wires .hit")].map((w) => [
              w.dataset.wire,
              [...Array(60)].map((_, i) => ((p) => [p.x, p.y])(w.getPointAtLength((w.getTotalLength() * i) / 59))),
            ]),
          ),
        ),
      jumped = (a, b) =>
        Object.keys(a).filter((id) => {
          const off = (p, q) => Math.max(...p.map(([x, y]) => Math.min(...q.map(([u, v]) => Math.hypot(x - u, y - v)))));
          return Math.max(off(a[id], b[id]), off(b[id], a[id])) > 25;
        }).length,
      name = await page.locator(".card", { hasText: "Aluminum Ingot Foundry" }).first().locator(".name").boundingBox();
    let old = await lines(),
      jumps = 0;
    await page.mouse.move(name.x + 30, name.y + 8);
    await page.mouse.down();
    for (let i = 1; i <= 40; i++) {
      await page.mouse.move(name.x + 30 - (i % 2), name.y + 8 + i - (i % 3));
      const now = await lines();
      jumps += jumped(old, now);
      old = now;
    }
    check("loop: the connections stay in place during a drag", jumps <= 1);
    const ways = () => page.evaluate(() => [...document.querySelectorAll(".wires .hit")].map((w) => w.dataset.wire + w.getAttribute("d")).join());
    const end = await ways();
    await page.mouse.up();
    check("loop: the end of a drag moves no connection", (await ways()) === end);
    // Away and back on another way.
    const at = await page.locator(".card", { hasText: "Aluminum Ingot Foundry" }).first().locator(".name").boundingBox(),
      [x, y] = [at.x + 30, at.y + 8];
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (const [u, v] of [[-300, 200], [100, 300], [250, -90], [0, 0]]) await page.mouse.move(x + u, y + v, { steps: 6 }); // prettier-ignore
    await page.mouse.up();
    check("loop: the connections depend only on where the cards are", (await ways()) === end);
  }),
  visit("sinks", "", { width: 1600, height: 900 }, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      card = (name) => page.locator(".card", { hasText: name }),
      add = async (name) => {
        await page.click("#add");
        await page.keyboard.type(name);
        await page
          .locator(".choices button", { hasText: new RegExp(`^${name}`) })
          .first()
          .click();
      },
      offers = async (name, item) => {
        await card(name).locator(".end.out", { hasText: item }).click();
        const all = await page.locator(".choices button").allInnerTexts();
        await page.keyboard.press("Escape");
        return all.some((t) => t.startsWith("AWESOME Sink"));
      };
    await add("Iron Ingot Smelter");
    await page.fill("#goal", "60");
    await page.press("#goal", "Tab");
    await page.locator("[id='connect-Desc_IronIngot']").click();
    await page.keyboard.type("iron plate constructor x4");
    await page.keyboard.press("Enter");
    await page.fill("#limit", "1");
    await page.press("#limit", "Tab");
    await card("Iron Ingot Smelter").locator(".name").click();
    await page.locator("#chosen button", { hasText: "Sink the other 60/min" }).click();
    const sink = page.locator(".card.sink");
    check("sinks: a button sinks what is left over", /Iron Ingot\s+60\/min\s+120 points\/min/.test(await sink.innerText()));
    // The same sink takes more, with a pull to its card.
    const plates = await card("Iron Plate Constructor x4").locator(".end.out i").boundingBox(),
      to = await sink.locator(".name").boundingBox();
    await page.mouse.move(plates.x + plates.width / 2, plates.y + plates.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 40, to.y + 10, { steps: 5 });
    await page.mouse.up();
    check("sinks: a pull to the card adds an item", (await saved()).links.length === 3 && /600 points\/min/.test(await sink.innerText()));
    await sink.locator(".name").click();
    check("sinks: tell their power and their points", /140\/min, 30 MW[^]*Iron Plate\s+80\/min, 480 points/.test(await page.locator("#chosen").innerText()));
    await page.keyboard.press("Delete");
    check("sinks: the Delete key removes one", (await saved()).places.length === 2 && (await saved()).links.length === 1);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 2);
    await add("AWESOME Sink");
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
    check("sinks: an empty one stays in the plan", /Nothing to sink/.test(await sink.innerText()));
    await add("Alumina Solution");
    check("sinks: take no fluids", (await offers("Alumina Solution", "Silica")) && !(await offers("Alumina Solution", "Alumina Solution")));
  }),
  // A blueprint opens like an outpost. It shows its machines, and nobody can change them there.
  visit("inside", "", { width: 1400, height: 900 }, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      picture = () => page.evaluate(() => document.querySelector("#view canvas").toDataURL()),
      card = (name) => page.locator(".card", { hasText: name });
    await page.click("#example");
    await placed(page);
    check("inside: only blueprints and outposts open", (await page.locator(".card .open").count()) === 8);
    const plan = JSON.stringify(await saved()),
      factory = await picture();
    await card("Motor Assembler").getByRole("button", { name: "Open" }).click();
    await drawn(page, 500);
    const texts = await page.locator(".card.part").allInnerTexts();
    check(`inside: shows both machines: ${texts}`, texts.length === 2 && texts.every((t) => /Assembler: Motor/.test(t) && /Rotor\s+10\/min/.test(t) && /100%, 15 MW/.test(t)));
    check("inside: joins them to what comes in and goes out", (await page.locator(".card.gate").count()) === 2 && (await page.locator(".wires .hit").count()) === 6);
    check("inside: the way back has its name", (await page.locator("#way").innerText()).replace(/\s+/g, " ") === "Factory Motor Assembler x2");
    const model = await picture();
    check("inside: the 3D view shows only this blueprint", model !== factory);
    await page.locator(".card.part .name").first().click();
    await drawn(page, 300);
    check("inside: a machine is chosen in both views", (await page.locator(".card.part.on").count()) === 1 && (await picture()) !== model);
    // Nothing of the plan changes here.
    await page.keyboard.press("Delete");
    await page.locator(".wires .hit").first().dispatchEvent("contextmenu");
    check("inside: the numbers of the factory do not cover the way back", !(await page.locator("#summary").isVisible()));
    check("inside: nobody can add or remove something", (await page.locator("#add").isDisabled()) && JSON.stringify(await saved()) === plan);
    await page.locator("#way button", { hasText: "Factory" }).click();
    check("inside: goes back to the factory", (await page.locator(".card").count()) === 11 && !(await page.locator("#way").isVisible()));
    const { x, y } = await card("Rotor Assembler").locator(".name").boundingBox();
    await page.mouse.dblclick(x + 30, y + 10);
    check("inside: a double-click opens it too", /Rotor Assembler/.test(await page.locator("#way").innerText()));
  }),
  visit("machines", "", { width: 1600, height: 900 }, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      card = (name) => page.locator(".card", { hasText: name }),
      chosen = () => page.locator("#chosen").innerText();
    // The list has two tabs. A search looks in both, and says which results are which.
    const tab = (name) => page.locator(".halves button", { hasText: name }),
      choice = (text) => page.locator(".choices button:visible", { hasText: text }),
      parts = async () => (await page.locator(".choices .part").allInnerTexts()).map((t) => t.replace(/\s*\d+$/, "")).join();
    await page.click("#add");
    const row = async (name) => (await choice(name).first().innerText()).replace(/\s+/g, " ");
    check(`machines: a row has the rates and the power: ${await row(/^Iron Plate/)}`, (await row(/^Iron Plate/)) === "Iron Plate 4 MW 30/min Iron Ingot → 20/min Iron Plate");
    check(
      `machines: a miner says what it stands for: ${await row(/^Iron Ore Mine/)}`,
      (await row(/^Iron Ore Mine/)) === "Iron Ore Mine 15 MW Miner Mk.2, normal node → 120/min Iron Ore",
    );
    check(`machines: the sink too: ${await row(/^AWESOME/)}`, /30 MW Up to 1,?200\/min .* → points/.test(await row(/^AWESOME/)));
    check("machines: each mine is there once", (await choice(/^Iron Ore Mine/).count()) === 1);
    check("machines: alternate recipes are not between the others", !(await choice(/Alternate|^Stitched Iron Plate/).count()));
    await tab("Alternate").click();
    check(
      `machines: they have a tab: ${await row(/Encased Industrial Pipe/)}`,
      (await row(/Encased Industrial Pipe/)) === "Encased Industrial Pipe 15 MW 24/min Steel Pipe + 20/min Concrete → 4/min Encased Industrial Beam",
    );
    check("machines: the switch is a part of the Machines tab", (await tab("Machines").getAttribute("aria-pressed")) === "true");
    await tab("Blueprints").click();
    await tab("Machines").click();
    check("machines: the tab opens where it was", (await tab("Alternate").getAttribute("aria-pressed")) === "true");
    await tab("Base").click();
    check("machines: have a tab of their own", (await choice(/^AWESOME Sink/).count()) === 1 && !(await choice(/^Iron Plate Constructor x4/).count()));
    const titles = await page.locator(".choices h3").allInnerTexts();
    check(
      `machines: stand below the name of their machine, and mines are at the top: ${titles}`,
      titles[0] === "Mines and pumps" && titles[1] === "Smelter" && titles.includes("Constructor") && titles.at(-1) === "Sinks",
    );
    const top = await page
      .locator(".choices")
      .first()
      .evaluate((list) => {
        const h = [...list.querySelectorAll("h3")].find((e) => e.textContent === "Assembler");
        list.scrollTop = h.offsetTop + 600;
        return h.getBoundingClientRect().top - list.getBoundingClientRect().top;
      });
    check(`machines: the name of the machine stays in view: ${top}`, Math.abs(top) < 2);
    await tab("Blueprints").click();
    const [files, first] = [await page.locator("#load").boundingBox(), await choice(/^Iron Plate Constructor x4/).boundingBox()];
    check(
      `machines: own files are above the list, and a blueprint has its rates: ${await row(/^Iron Plate Constructor x4/)}`,
      files.y < first.y && /Iron Ingot → 80\/min Iron Plate/.test(await row(/^Iron Plate Constructor x4/)),
    );
    check("machines: do not show beside the blueprints", (await choice(/^Iron Plate Constructor x4/).count()) === 1 && !(await choice(/^AWESOME Sink/).count()));
    check("machines: an outpost can be added from each tab", (await choice(/^New outpost/).count()) === 1);
    await page.fill(".chooser [type=search]", "iron plate");
    // The arrow keys bring no choice below a heading.
    const seen = () =>
      page.evaluate(() => {
        const e = document.activeElement,
          { left, top } = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(left + 30, top + 6));
      });
    let covered = 0;
    for (let i = 0; i < 14; i++) await page.keyboard.press("ArrowDown");
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("ArrowUp");
      covered += !(await seen());
    }
    check(`machines: no heading covers what the arrow keys choose: ${covered}`, covered === 0);
    // The order is the same from each tab.
    const order = "Machines,Machines, with alternate recipes,Blueprints";
    check(`machines: a search finds all, base recipes first: ${await parts()}`, (await parts()) === order);
    await tab("Blueprints").click();
    const [list, group] = [await page.locator(".choices").first().boundingBox(), await page.locator('.choices [data-part="Blueprints"]').boundingBox()];
    check(`machines: a press on a tab goes to its results: ${group.y - list.y}`, (await parts()) === order && Math.abs(group.y - list.y) < 2);
    await tab("Base").click();
    check(
      "machines: and back to the first ones",
      (await page
        .locator(".choices")
        .first()
        .evaluate((l) => l.scrollTop)) === 0,
    );
    await page.fill(".chooser [type=search]", "awesome sink");
    check("machines: a tab without results says so", await tab("Blueprints").isDisabled());
    await page.fill(".chooser [type=search]", "");
    await tab("Blueprints").click();
    await page.reload();
    await page.click("#add");
    check("machines: the list opens at the last tab", (await tab("Blueprints").getAttribute("aria-pressed")) === "true");
    await tab("Machines").click();
    await page
      .locator(".choices button:visible", { hasText: /^Iron Plate/ })
      .first()
      .click();
    check("machines: adds one with its recipe", /^Constructor: Iron Plate\s+1 machine at 100%/.test(await chosen()));
    await page.fill("#goal", "90");
    await page.press("#goal", "Tab");
    check("machines: as many as the rate needs", /5 machines at 90%/.test(await chosen()) && /Iron Ingot\s+135\/min/.test(await chosen()));
    // An input offers machines before blueprints.
    await card("Constructor: Iron Plate").locator(".end.in").click();
    const groups = await page.locator(".choices h3").allInnerTexts();
    check(`machines: come first for a machine: ${groups}`, groups[0] === "Machines" && groups.includes("From the example"));
    await page.keyboard.press("Enter");
    check("machines: a pull adds the next one", (await saved()).links.length === 1 && /5 × at 90%/.test(await card("Smelter: Iron Ingot").innerText()));
    // All that a machine needs comes from machines and mines.
    await page.locator("#chosen .primary", { hasText: "Add all" }).click();
    check("machines: get their ore from a mine", (await saved()).places.at(-1).source.startsWith("mine:Desc_OreIron"));
    // The purity of the node is in the details, thus the list has one mine.
    await card("Smelter: Iron Ingot").locator(".end.in").click();
    const mine = await page.locator(".choices button, .choices h3").allInnerTexts();
    check(`machines: a mine is first for its ore, and there is one: ${mine.slice(0, 2)}`, mine[0] === "From the ground" && mine.filter((t) => / Mine\b/.test(t)).length === 1);
    await page.keyboard.press("Escape");
    // Another recipe keeps the connections for its items.
    await card("Constructor: Iron Plate").locator(".name").click();
    await page.selectOption("#recipe", { label: "Iron Rod" });
    check("machines: another recipe keeps what fits", (await saved()).links.length === 2 && /Iron Rod\s+15\/min/.test(await chosen()));
    await page.selectOption("#recipe", { label: "Wire" });
    check("machines: another recipe lets go of the rest", (await saved()).links.length === 1);
    await page.click("#undo");
    // They stay after a reload.
    await page.click("#add");
    await page.keyboard.type("Assembler");
    check("machines: the search finds all recipes of one", (await page.locator(".choices button", { hasText: "/min" }).count()) > 40);
    await page.keyboard.press("Escape");
    const before = JSON.stringify((await saved()).places);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
    check("machines: a reload keeps them", JSON.stringify((await saved()).places) === before);
    check("machines: draws them", await drawsModel(page));
    // Blueprints have a blue border. Machines and mines do not.
    await page.click("#add");
    await tab("Blueprints").click();
    await choice(/^Iron Rod Constructor x4/).click();
    await page.locator("#close").click();
    const borders = await page.locator(".card").evaluateAll((l) => l.map((c) => getComputedStyle(c).boxShadow)),
      blue = borders.filter((b) => b.includes("rgb(74, 120, 168)"));
    check(`machines: only the blueprint has a blue border: ${blue.length} of ${borders.length}`, blue.length === 1 && borders.length === 4);
    await page.click("#undo");
    await page.click("#summary");
    const sum = await page.locator("#total").innerText();
    check("machines: do not count as blueprints", /Machines to build/.test(sum) && !/blueprint/i.test(sum));
  }),
]);
await browser.close();
console.log(problems.length ? `FAILED: ${problems.length} problems` : "OK");
process.exit(problems.length ? 1 : 0);
