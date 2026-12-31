// The search of the lists: what a person typed, or if nothing has it, what is closest to it.

export interface Found<T> {
  /** The best ones first. */
  found: T[];
  /** Nothing has the text as the person typed it, so these are only close to it. */
  close: boolean;
}

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** If the letters begin one word after the other, with maybe more letters of each: "rip" and "reinfplate" are Reinforced Iron Plate. */
function shortens(letters: string, words: string[]) {
  const from = (i: number, w: number, at: number): boolean => {
    if (i === letters.length) return true;
    const word = words[w],
      next = word.indexOf(letters[i], at);
    return (next >= 0 && from(i + 1, w, next + 1)) || words.slice(w + 1).some((o, n) => o[0] === letters[i] && from(i + 1, w + 1 + n, 1));
  };
  return words.some((o, w) => o[0] === letters[0] && from(1, w, 1));
}

/** How many letters are wrong, missing, too many or swapped with the next one, against the start of a word. */
function typos(typed: string, word: string) {
  let before: number[] = [],
    row = Array.from({ length: word.length + 1 }, (_, i) => i);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + +(typed[i - 1] !== word[j - 1]));
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    [before, row] = [row, next];
  }
  return Math.min(...row);
}
/** One wrong letter from four letters on, and two from eight on. In a shorter text, almost all would fit. */
const allowed = (typed: string) => (typed.length < 4 ? 0 : typed.length < 8 ? 1 : 2);

/** How far one typed word is from a text, or nothing if it is too far. */
function distance(typed: string, lines: string[][]) {
  if (lines.some((l) => l.some((w) => w.includes(typed)))) return 0;
  if (lines.some((l) => shortens(typed, l))) return 1;
  const least = Math.min(...lines.flatMap((l) => l.map((w) => typos(typed, w))));
  return least <= allowed(typed) ? 1 + least : undefined;
}

/** What has the text. If nothing has it, what has its words in another order. If nothing has those, short forms and words with a typo. */
export function search<T extends { name: string; words?: string }>(all: T[], text: string): Found<T> {
  const typed = text.toLowerCase().split(/\s+/).filter(Boolean),
    phrase = typed.join(" "),
    best = (rate: (o: T) => number | undefined) =>
      all
        .map((o) => ({ o, rate: rate(o) }))
        .filter((r): r is { o: T; rate: number } => r.rate !== undefined)
        .sort((a, b) => a.rate - b.rate)
        .map((r) => r.o);
  if (!typed.length) return { found: all, close: false };
  const texts = new Map(all.map((o) => [o, `${o.name}\n${o.words ?? ""}`.toLowerCase()])),
    exact = best((o) => {
      const name = o.name.toLowerCase();
      if (texts.get(o)!.includes(phrase)) return name.startsWith(phrase) ? 0 : name.includes(phrase) ? 1 : 2;
    });
  if (exact.length) return { found: exact, close: false };
  const mixed = best((o) => {
    const name = o.name.toLowerCase();
    if (typed.every((t) => texts.get(o)!.includes(t))) return typed.every((t) => name.includes(t)) ? 0 : 1;
  });
  if (mixed.length) return { found: mixed, close: true };
  const parts = wordsOf(text);
  if (!parts.length) return { found: [], close: false };
  const found = best((o) => {
    const name = [wordsOf(o.name)],
      whole = [...name, ...(o.words ?? "").split("\n").map(wordsOf)];
    let sum = 0;
    for (const t of parts) {
      const inName = distance(t, name),
        inAll = distance(t, whole);
      if (inAll === undefined) return;
      // The same in the name is better.
      sum += inName === inAll ? inAll : inAll + 0.5;
    }
    return sum;
  });
  return { found, close: found.length > 0 };
}
