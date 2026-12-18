// rng.js — seeded randomness so a duel can be replayed from its seed (?seed=123).

/** mulberry32: tiny, fast, good enough for shuffling a deck. */
export function makeRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, n). */
export function randInt(rng, n) {
  return Math.floor(rng() * n);
}

/** Fisher–Yates shuffle, in place, driven by the seeded rng. */
export function shuffle(rng, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Pick one element at random. */
export function pick(rng, list) {
  return list[randInt(rng, list.length)];
}

/** Pick k distinct elements at random. */
export function sample(rng, list, k) {
  const pool = [...list];
  shuffle(rng, pool);
  return pool.slice(0, Math.min(k, pool.length));
}

/** Read a numeric seed from the URL, or invent one from the clock. */
export function seedFromUrl() {
  const raw = new URLSearchParams(location.search).get('seed');
  const parsed = raw === null ? NaN : Number(raw);
  return Number.isFinite(parsed) ? Math.floor(parsed) : (Date.now() % 2147483647);
}
