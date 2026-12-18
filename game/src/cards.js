// Card catalogue for Tidebound Duel.
// Four suits, each with its own job: Ember burns, Tide flows (draws),
// Leaf mends, Stone guards. A card's `power` is its headline number;
// the engine turns it into damage, shield, healing or card draw.

export const SUITS = {
  ember: { name: 'Ember', icon: '🔥', blurb: 'Direct damage' },
  tide: { name: 'Tide', icon: '🌊', blurb: 'Damage and draw' },
  leaf: { name: 'Leaf', icon: '🍃', blurb: 'Heal and shield' },
  stone: { name: 'Stone', icon: '🪨', blurb: 'Shield and strike' },
};

// kind: 'damage' | 'shield' | 'heal' | 'draw' | 'damage-draw' | 'shield-damage' | 'heal-shield'
// rarity: 'common' | 'rare' | 'epic' — shown on the card face, drives the AI's holding logic.
export const CARD_TYPES = [
  { id: 'spark', rarity: 'common', suit: 'ember', name: 'Spark Jab', cost: 1, kind: 'damage', power: 4, text: 'Deal 4 damage.' },
  { id: 'flare', rarity: 'common', suit: 'ember', name: 'Flare Strike', cost: 2, kind: 'damage', power: 7, text: 'Deal 7 damage.' },
  { id: 'inferno', rarity: 'rare', suit: 'ember', name: 'Inferno Blow', cost: 3, kind: 'damage', power: 11, text: 'Deal 11 damage.' },
  { id: 'pyre', rarity: 'epic', suit: 'ember', name: 'Pyre Nova', cost: 4, kind: 'damage', power: 15, text: 'Deal 15 damage.' },
  { id: 'ripple', rarity: 'common', suit: 'tide', name: 'Ripple', cost: 1, kind: 'damage-draw', power: 3, text: 'Deal 3 damage. Draw 1 card.' },
  { id: 'surge', rarity: 'common', suit: 'tide', name: 'Surge', cost: 2, kind: 'damage-draw', power: 5, text: 'Deal 5 damage. Draw 1 card.' },
  { id: 'undertow', rarity: 'rare', suit: 'tide', name: 'Undertow', cost: 3, kind: 'damage-draw', power: 8, text: 'Deal 8 damage. Draw 1 card.' },
  { id: 'spring', rarity: 'common', suit: 'leaf', name: 'Spring Mend', cost: 1, kind: 'heal', power: 5, text: 'Restore 5 health.' },
  { id: 'grove', rarity: 'rare', suit: 'leaf', name: 'Grove Ward', cost: 2, kind: 'heal-shield', power: 4, text: 'Restore 4 health. Gain 5 shield.' },
  { id: 'bloom', rarity: 'epic', suit: 'leaf', name: 'Bloom Renewal', cost: 3, kind: 'heal', power: 10, text: 'Restore 10 health.' },
  { id: 'pebble', rarity: 'common', suit: 'stone', name: 'Pebble Guard', cost: 1, kind: 'shield', power: 6, text: 'Gain 6 shield.' },
  { id: 'bulwark', rarity: 'rare', suit: 'stone', name: 'Bulwark', cost: 2, kind: 'shield', power: 10, text: 'Gain 10 shield.' },
  { id: 'slam', rarity: 'rare', suit: 'stone', name: 'Stone Slam', cost: 3, kind: 'shield-damage', power: 7, text: 'Gain 7 shield. Deal 5 damage.' },
  { id: 'quake', rarity: 'epic', suit: 'stone', name: 'Quake', cost: 4, kind: 'shield-damage', power: 10, text: 'Gain 10 shield. Deal 8 damage.' },
];

const COPIES = {
  spark: 3, flare: 3, inferno: 2, pyre: 1,
  ripple: 3, surge: 3, undertow: 2,
  spring: 2, grove: 2, bloom: 1,
  pebble: 3, bulwark: 2, slam: 2, quake: 1,
};

export const DECK_SIZE = Object.values(COPIES).reduce((a, b) => a + b, 0);

let uid = 0;
export function buildDeck(rng) {
  const deck = [];
  for (const type of CARD_TYPES) {
    for (let i = 0; i < (COPIES[type.id] || 1); i += 1) {
      deck.push({ ...type, uid: ++uid });
    }
  }
  shuffle(deck, rng);
  return deck;
}

export function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Seeded RNG so screenshot staging and tests are reproducible.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
