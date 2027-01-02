// A Map has no error for `map[key]` or `Object.keys(map)`: both are just empty. A check that reads a Map this way looks at nothing and never fails,
// so this stops it with an error instead. looks.mjs brings it to all checks.
const wrong = (what) => {
  throw new Error(`${what} finds nothing in a Map or a Set. Use get, has, size or keys().`);
};
for (const { prototype } of [Map, Set]) {
  const base = Object.getPrototypeOf(prototype);
  Object.setPrototypeOf(
    prototype,
    // JSON.stringify looks for toJSON, and await for then. Node looks for some more when it prints one.
    new Proxy(base, { get: (o, key, self) => (typeof key === "symbol" || key in o || ["toJSON", "then"].includes(key) ? Reflect.get(o, key, self) : wrong(`"${key}"`)) }),
  );
}
for (const name of ["keys", "values", "entries"]) {
  const real = Object[name];
  Object[name] = (o) => (o instanceof Map || o instanceof Set ? wrong(`Object.${name}`) : real(o));
}

/** Two results are equal if this text is. JSON.stringify alone writes each Map as {}, whatever is in it. */
export const textOf = (o) => JSON.stringify(o, (_, v) => (v instanceof Map ? Object.fromEntries(v) : v));
