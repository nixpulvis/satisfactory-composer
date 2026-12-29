import { productionLines } from "./lines.mjs";
const base = process.env.B ? (await import("/tmp/base/src/wires.ts")).wiresOf : null;
const { wiresOf } = base ? { wiresOf: base } : await import("../src/wires.ts");
const P = { lane: +(process.env.LN ?? 0), shift: +(process.env.S ?? 4), rounds: +(process.env.N ?? 1), far: !!process.env.F, par: !!process.env.P };
const samp = (p) => p.slice(1).flatMap((e, i) => [0, 0.25, 0.5, 0.75, 1].map((t) => [p[i][0] + (e[0] - p[i][0]) * t, p[i][1] + (e[1] - p[i][1]) * t]));
const off = (p, q) =>
  Math.max(
    ...samp(p).map(([x, y]) =>
      Math.min(
        ...q.slice(1).map((f, k) => {
          const g = q[k];
          return Math.hypot(x - Math.max(Math.min(f[0], g[0]), Math.min(Math.max(f[0], g[0]), x)), y - Math.max(Math.min(f[1], g[1]), Math.min(Math.max(f[1], g[1]), y)));
        }),
      ),
    ),
  );
const cross = (runs, m) => {
  let n = 0;
  const seg = runs.map((r) => {
    const p = m.get(r.id);
    return p.slice(1).map((q, i) => [Math.min(q[0], p[i][0]), Math.max(q[0], p[i][0]), Math.min(q[1], p[i][1]), Math.max(q[1], p[i][1])]);
  });
  runs.forEach((r, i) =>
    runs.slice(i + 1).forEach((o, j) => {
      if (r.out === o.out || r.into === o.into) return;
      if (seg[i].some((a) => seg[i + 1 + j].some((b) => a[0] < b[1] + 3 && a[1] > b[0] - 3 && a[2] < b[3] + 3 && a[3] > b[2] - 3))) n++;
    }),
  );
  return n;
};
let steps = 0,
  jumps = 0,
  frames = 0,
  jf = 0,
  back = 0,
  X = 0,
  X0 = 0,
  time = 0,
  worst = 0,
  len = 0;
const sel = process.env.L?.split(",").map(Number);
productionLines().forEach(({ runs, boxes, places, links }, li) => {
  if (sel && !sel.includes(li)) return;
  const m0 = wiresOf(runs, boxes, undefined);
  X0 += cross(runs, m0);
  places.forEach((id, n) => {
    const [dx, dy] = [
      [1, 0],
      [0, 1],
      [-1, 0.6],
      [0.3, -1],
    ][n % 4];
    let old = null,
      old2 = null;
    for (let k = 0; k <= 80; k += 1) {
      const mx = Math.round((dx * k + (k % 2)) / 0.87),
        my = Math.round((dy * k - (k % 3)) / 0.87),
        s = ([x, y]) => [x + mx, y + my];
      const R = runs.map((r, i) => ({ ...r, from: links[i].from === id ? s(r.from) : r.from, to: links[i].to === id ? s(r.to) : r.to })),
        B = boxes.map((b, i) => (i === n ? { ...b, x: b.x + mx, y: b.y + my } : b));
      const t = performance.now(),
        m = wiresOf(R, B, undefined),
        d = performance.now() - t;
      time += d;
      worst = Math.max(worst, d);
      frames++;
      if (k % 10 === 0) X += cross(R, m);
      for (const p of m.values()) for (let i = 1; i < p.length; i++) len += Math.abs(p[i][0] - p[i - 1][0]) + Math.abs(p[i][1] - p[i - 1][1]);
      if (old) {
        let j = 0;
        const who = [];
        for (const r of runs) {
          steps++;
          if (off(old.get(r.id), m.get(r.id)) > 12 || off(m.get(r.id), old.get(r.id)) > 12) {
            j++;
            who.push(r.id);
            if (old2 && off(old2.get(r.id), m.get(r.id)) < 12) back++;
          }
        }
        jumps += j;
        if (j) jf++;
        if (process.env.V && j) console.log(li, id, k, j, JSON.stringify(who.slice(0, 2).map((w) => [w, old.get(w).join(" "), m.get(w).join(" ")])));
      }
      old2 = old;
      old = m;
    }
  });
});
console.log(JSON.stringify(process.env.T ?? ""), { steps, jumps, frames, jf, back, X0, X, ms: (time / frames).toFixed(2), worst: worst.toFixed(0), len: Math.round(len / frames) });
