// The tabs with the plans, and where the browser keeps them. It knows nothing about what is in a plan.
import { el } from "./dom";

interface Tab<Visit> {
  id: string;
  name: string;
  /** All that the page had when the person left the tab. Without it, the tab comes from the storage. */
  visit?: Visit;
  /** The page can't read it. The person can still close it. */
  bad?: boolean;
}
type Names = { id: string; name: string }[];
export interface TabActions<Visit> {
  /** All that the page needs to come back to the plan. The page then shows another one. */
  leave(): Visit;
  /** Show a plan: as the person left it, from its text, or a new one. */
  enter(visit?: Visit, text?: string): Promise<void>;
  text(): string;
  empty(): boolean;
  /** If a plan that does not show has nothing in it. */
  emptyText(text: string): boolean;
  fail(message: string): void;
  /** Undo can take back a close now, or not any more. */
  undoes(): void;
}

/** key is the storage of this page. With from, the page starts with a copy of what another page has there. */
export function createTabs<Visit>(box: HTMLElement, key: string, from: string, page: TabActions<Visit>) {
  let tabs: Tab<Visit>[] = [],
    now: Tab<Visit> | undefined,
    /** The plan that the person closed, if they did nothing else after that. Undo brings it back. */
    gone: { t: Tab<Visit>; at: number; text: string | null; fresh?: Tab<Visit> } | undefined,
    renaming = false,
    /** The browser did not keep the plan, and the person knows it. */
    told = false;

  // ---- The storage ----
  // The first plan has the key that it had before there were tabs.
  const nameOf = (base: string, id: string) => (id ? `${base} plan ${id}` : base),
    listOf = (base: string) => base + " plans",
    get = (k: string) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    keep = (k: string, text: string) => {
      try {
        localStorage.setItem(k, text);
        told = false;
      } catch (e) {
        // Where the storage is not permitted, the person chose that. But they don't know that it is full.
        if (!told && e instanceof DOMException && e.name === "QuotaExceededError")
          page.fail("The browser has no space left for your plans. Save this one as a file, from the menu.");
        told = true;
      }
    },
    drop = (id: string) => {
      try {
        localStorage.removeItem(nameOf(key, id));
      } catch {
        // Then there is nothing to remove.
      }
    },
    textOf = (id: string) => get(nameOf(key, id)) ?? get(nameOf(from, id)) ?? (id ? null : get("satisfactory-planner")),
    readList = (text: string | null): { open?: string; tabs: Names } => {
      try {
        const { open, tabs } = JSON.parse(text ?? "{}");
        return {
          open,
          tabs: Array.isArray(tabs) ? tabs.filter((t) => typeof t?.id === "string" && typeof t.name === "string").map(({ id, name }) => ({ id, name })) : [],
        };
      } catch {
        return { tabs: [] };
      }
    },
    save = () => now && keep(nameOf(key, now.id), page.text()),
    saveList = () => {
      keep(listOf(key), JSON.stringify({ open: now?.id, tabs: tabs.map(({ id, name }) => ({ id, name })) }));
      show();
    };

  // Another window can have the same plans.
  addEventListener("storage", (e) => {
    if (!now) return;
    if (e.key === listOf(key) && e.newValue) {
      const known = tabs;
      tabs = readList(e.newValue).tabs.map((t) => Object.assign(known.find((k) => k.id === t.id) ?? { id: t.id }, { name: t.name }));
      // The plan that shows here stays, also if the other window closed it.
      if (!tabs.includes(now)) tabs.push(now);
      show();
    }
    for (const t of tabs) if (t !== now && e.key === nameOf(key, t.id)) delete t.visit;
  });

  // ---- The plans ----
  /** Show another plan. If it can't open, the old one stays. */
  async function open(to: Tab<Visit>, text = textOf(to.id) ?? undefined) {
    const old = now;
    page.fail("");
    if (old) {
      save();
      old.visit = page.leave();
    }
    now = to;
    try {
      await page.enter(to.visit, text);
    } catch (e) {
      console.error(e);
      now = old;
      if (old) await page.enter(old.visit);
      return false;
    }
    delete to.visit;
    gone = undefined;
    return true;
  }
  const make = (name?: string, others = tabs): Tab<Visit> => {
      let id: string,
        n = 1;
      do id = Math.random().toString(36).slice(2, 10);
      while (tabs.some((t) => t.id === id));
      while (others.some((t) => t.name === "Plan " + n)) n++;
      return { id, name: name || "Plan " + n };
    },
    cannot = (t: Tab<Visit>) => {
      t.bad = true;
      show();
      page.fail(`${t.name} can't open. The browser still has it.`);
    };

  /** A new plan in its own tab, or one from a file. That one takes the place of an empty plan. */
  async function add(name?: string, text?: string) {
    const old = now,
      bare = text !== undefined && page.empty(),
      t = make(name);
    if (!old) return false;
    if (bare) t.id = old.id;
    if (!(await open(t, text))) return false;
    if (bare) tabs[tabs.indexOf(old)] = t;
    else tabs.push(t);
    saveList();
    return true;
  }
  async function choose(t: Tab<Visit>) {
    if (!now || t === now) return;
    if (await open(t)) saveList();
    else cannot(t);
  }
  /** Nothing is lost with an empty plan. All others close only when the person says so. */
  async function close(t: Tab<Visit>) {
    const text = textOf(t.id),
      bare = t === now ? page.empty() : !text || page.emptyText(text);
    if (!now || (!bare && !(await sure(t.name)))) return;
    // Another window can close the plan while the question is open.
    if (!tabs.includes(t)) return;
    const at = tabs.indexOf(t),
      rest = tabs.filter((q) => q !== t);
    let fresh: Tab<Visit> | undefined;
    if (t === now) {
      const next = [...rest.slice(at), ...rest.slice(0, at).reverse()].find((q) => !q.bad);
      if (!next || !(await open(next))) {
        fresh = make(undefined, rest);
        await open(fresh);
        rest.splice(at, 0, fresh);
      }
    }
    tabs = rest;
    gone = bare ? undefined : { t, at, text: textOf(t.id), fresh };
    drop(t.id);
    saveList();
    page.undoes();
    current()?.focus();
  }
  /** Ask before a plan closes. */
  function sure(name: string) {
    const title = el("h2", { id: "sure-title" }, `Close ${name}?`),
      form = el(
        "form",
        { method: "dialog" },
        title,
        el("p", {}, "This removes the plan from your browser. Undo can bring it back only right after."),
        el("div", { className: "row" }, el("button", { value: "", autofocus: true }, "Cancel"), el("button", { value: "close", className: "primary" }, "Close plan")),
      ),
      ask = el("dialog", { className: "sure" }, form);
    ask.setAttribute("aria-labelledby", title.id);
    // A press beside the question is a no.
    ask.onclick = (e) => {
      if (e.target === ask) ask.close();
    };
    document.body.append(ask);
    ask.showModal();
    return new Promise<boolean>((done) => {
      ask.onclose = () => {
        ask.remove();
        done(ask.returnValue === "close");
      };
    });
  }
  /** Bring back the plan that the person just closed. */
  async function unclose() {
    if (!now || !gone) return;
    const { t, at, text, fresh } = gone;
    if (text !== null) keep(nameOf(key, t.id), text);
    if (!t.bad && !(await open(t))) return cannot(t);
    gone = undefined;
    // The new plan that came in its place is still empty.
    if (fresh) {
      tabs = tabs.filter((q) => q !== fresh);
      drop(fresh.id);
    }
    tabs.splice(at, 0, t);
    saveList();
    page.undoes();
  }

  // ---- What shows ----
  const nodes = new Map<string, HTMLElement>(),
    more = el("button", { type: "button", id: "new-plan", className: "icon", title: "New plan", ariaLabel: "New plan", onclick: () => add() });
  more.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>';
  const current = () => now && nodes.get(now.id)?.querySelector<HTMLElement>(".plan-name");
  function nodeOf(t: Tab<Visit>) {
    let n = nodes.get(t.id);
    if (!n) {
      const x = el("button", { type: "button", className: "icon close" });
      x.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8"/></svg>';
      n = el("div", { className: "tab" }, el("button", { type: "button", className: "plan-name" }), x);
      nodes.set(t.id, n);
    }
    return n;
  }
  function show() {
    if (renaming) return;
    const list = [...tabs.map(nodeOf), more];
    // The elements stay, so that a press that also ends a rename still finds its button.
    if (list.length !== box.children.length || list.some((n, i) => n !== box.children[i])) box.replaceChildren(...list);
    for (const id of nodes.keys()) if (!tabs.some((t) => t.id === id)) nodes.delete(id);
    for (const t of tabs) {
      const [name, x] = nodeOf(t).children as unknown as [HTMLButtonElement, HTMLButtonElement],
        on = t === now;
      name.textContent = t.name;
      name.title = on ? "Rename" : "";
      name.ariaCurrent = on ? "true" : null;
      name.onclick = () => (t === now ? rename(t) : choose(t));
      x.onclick = () => close(t);
      x.title = x.ariaLabel = "Close " + t.name;
    }
    if (now) nodes.get(now.id)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function rename(t: Tab<Visit>) {
    if (renaming) return;
    const name = nodeOf(t).querySelector<HTMLElement>(".plan-name")!,
      input = el("input", { value: t.name, maxLength: 60, ariaLabel: "Name of the plan" }),
      done = (ok: boolean, focus: boolean) => {
        if (!renaming) return;
        renaming = false;
        if (ok && input.value.trim()) t.name = input.value.trim();
        input.replaceWith(name);
        saveList();
        if (focus) name.focus();
      };
    renaming = true;
    name.replaceWith(input);
    input.select();
    input.onblur = () => done(true, false);
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Enter" || e.key === "Escape") done(e.key === "Enter", true);
    };
  }

  // A page that starts with a copy has no list of its own yet.
  const list = readList(get(listOf(key)) ?? (get(key) === null ? get(listOf(from)) : null));
  tabs = list.tabs.length ? list.tabs : [{ id: "", name: "Plan 1" }];
  show();

  return {
    add,
    save,
    /** The plan that shows. */
    id: () => now?.id,
    name: () => now?.name ?? "",
    canUnclose: () => !!gone,
    unclose,
    /** The person changed the plan, thus Undo is for that now. */
    edited: () => (gone = undefined),
    /** Show the plan that was open the last time. Until then, the page keeps nothing, thus it can't lose a plan. */
    async start() {
      const t = tabs.find((t) => t.id === list.open) ?? tabs[0];
      if (await open(t)) return saveList();
      const other = make();
      await open(other);
      tabs.push(other);
      saveList();
      cannot(t);
    },
  };
}
