// Reproducible random numbers keep every challenge repeatable.

// Hashes a string seed into an unsigned 32 bit state.
export function hashSeed(value) {
  const text = String(value);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Builds a mulberry32 generator with a stable sequence.
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// Creates a generator directly from a textual seed.
export function seededRandom(seed) {
  return mulberry32(hashSeed(seed));
}

// Returns a deterministic number in an inclusive-looking range.
export function randomBetween(random, minimum, maximum) {
  return minimum + random() * (maximum - minimum);
}

// Picks one stable element from a list.
export function randomChoice(random, choices) {
  if (choices.length === 0) return undefined;
  return choices[Math.floor(random() * choices.length)];
}
