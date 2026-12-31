// The ways that blueprint files come into the page. Each one is a loader, and the page does the same with what any of them brings.
import { BlueprintError, type Added } from "satisfactory-engine/blueprint";
import { Factory } from "satisfactory-engine/factory";

/** A blueprint file as text, as a plan has it. */
export interface OwnFile {
  name: string;
  main: string;
  config?: string;
}
export interface Loaded {
  blueprints: { file: OwnFile; factory: Factory }[];
  /** What the page could not read, for the person. */
  problems: string[];
  /** The files with these problems. */
  bad: OwnFile[];
}
export interface BlueprintLoader {
  load(): Promise<Loaded>;
}

const toText = (b: ArrayBuffer) => {
    let s = "";
    for (const c of new Uint8Array(b)) s += String.fromCharCode(c);
    return btoa(s);
  },
  toBuffer = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

/** Read all files, and go on after one that is not a blueprint. */
function readAll(files: OwnFile[]): Loaded {
  const all: Loaded = { blueprints: [], problems: [], bad: [] };
  for (const file of files)
    try {
      all.blueprints.push({ file, factory: Factory.read(file.name, toBuffer(file.main), file.config ? toBuffer(file.config) : undefined) });
    } catch (e) {
      // One bad file must not stop the others.
      if (!(e instanceof BlueprintError)) console.error(e);
      all.problems.push(`${file.name}: ${e instanceof BlueprintError ? e.message : "This file is damaged."}`);
      all.bad.push(file);
    }
  return all;
}

/** The files that a plan has in it. */
export class PlanFiles implements BlueprintLoader {
  private readonly files: OwnFile[];
  constructor(files: OwnFile[]) {
    this.files = files;
  }
  async load() {
    return readAll(this.files);
  }
}

/** The .sbp files that a person chose or dropped, each with its .sbpcfg if that is there too. */
export class PickedFiles implements BlueprintLoader {
  private readonly added: Added[];
  constructor(added: Added[]) {
    this.added = added;
  }
  async load() {
    const stem = (p: string) => p.replace(/\.sbp(cfg)?$/i, ""),
      configs = new Map(this.added.filter((a) => /\.sbpcfg$/i.test(a.path)).map((a) => [stem(a.path), a.file])),
      files = await Promise.all(
        this.added
          .filter((a) => /\.sbp$/i.test(a.path))
          .map(async ({ path, file }): Promise<OwnFile> => {
            const config = await configs.get(stem(path))?.arrayBuffer();
            return { name: stem(path).split("/").at(-1)!, main: toText(await file.arrayBuffer()), ...(config && { config: toText(config) }) };
          }),
      ),
      all = readAll(files);
    if (!files.length) all.problems.push("Choose files that end in .sbp. The game makes one for each blueprint.");
    return all;
  }
}

/** Two file names that a person takes for the same. */
export const sameName = (a: string, b: string) => a.normalize().trim().toLowerCase() === b.normalize().trim().toLowerCase();
