// Seeded randomness for Emberline Grand Prix. Every die roll in the game —
// track decor, AI jitter, smoke — flows from one mulberry32 stream, so a
// fixed seed always builds the same world and the same race.
export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let mix = Math.imul(state ^ (state >>> 15), 1 | state);
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
    return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
  };
}

export function between(rng, low, high) {
  return low + rng() * (high - low);
}
