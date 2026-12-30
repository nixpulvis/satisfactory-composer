// A link that has a whole plan in it. The plan is after the #, which a browser never sends to a server.

/** The number is the version of the format. */
const START = "#plan1=",
  /** A small link must not fill the memory. */
  MOST = 50e6;

export interface Shared {
  name: string;
  /** The plan, as in a file. */
  text: string;
}

async function through(bytes: Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream) {
  const reader = new Blob([bytes]).stream().pipeThrough(by).getReader(),
    parts: BlobPart[] = [];
  let size = 0;
  for (let q; !(q = await reader.read()).done;) {
    parts.push(q.value);
    if ((size += q.value.length) > MOST) throw new Error("the plan is too large");
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** page is the address of the app. */
export async function linkTo(page: string, { name, text }: Shared): Promise<string> {
  const packed = await through(new TextEncoder().encode(JSON.stringify([name, text])), new CompressionStream("deflate-raw"));
  let s = "";
  for (const c of packed) s += String.fromCharCode(c);
  return page.split("#")[0] + START + btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
export const hasPlan = (hash: string) => hash.startsWith("#plan");
/** The plan in the part of an address after the #. It fails if a part of the link is gone. */
export async function planIn(hash: string): Promise<Shared> {
  if (!hash.startsWith(START)) throw new Error("another version");
  const packed = Uint8Array.from(atob(hash.slice(START.length).replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)),
    [name, text] = JSON.parse(new TextDecoder().decode(await through(packed, new DecompressionStream("deflate-raw"))));
  if (typeof name !== "string" || typeof text !== "string") throw new Error("not a plan");
  return { name: name.slice(0, 60), text };
}
