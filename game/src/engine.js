// Tidebound Duel — core rules engine.
// Pure logic with a seeded RNG: no DOM, no clock, no Math.random, so the same
// seed always deals the same duel. The browser UI and the Node balance
// simulator both drive this module.

export const MAX_HP = 30;
export const HAND_LIMIT = 7;
export const START_HAND = 4;
export const ENERGY_CAP = 7;
export const COMBO_BONUS = 2;

export const SUITS = ['Ember', 'Tide', 'Leaf', 'Stone'];

// Card templates. kind: strike (damage), shield (block), mend (heal), draw.
// rarity is shown on the card face and tracks how far above the curve it sits.
export const CARD_POOL = [
  { name: 'Ember Spark', suit: 'Ember', kind: 'strike', cost: 1, power: 3, rarity: 'Common' },
  { name: 'Flame Jab', suit: 'Ember', kind: 'strike', cost: 2, power: 5, rarity: 'Common' },
  { name: 'Cinder Wave', suit: 'Ember', kind: 'strike', cost: 3, power: 8, rarity: 'Rare' },
  { name: 'Pyre Judgment', suit: 'Ember', kind: 'strike', cost: 5, power: 14, rarity: 'Epic' },
  { name: 'Warm Ashes', suit: 'Ember', kind: 'mend', cost: 2, power: 5, rarity: 'Common' },
  { name: 'Tide Splash', suit: 'Tide', kind: 'strike', cost: 1, power: 3, rarity: 'Common' },
  { name: 'Undertow', suit: 'Tide', kind: 'strike', cost: 2, power: 5, rarity: 'Common' },
  { name: 'Riptide Surge', suit: 'Tide', kind: 'strike', cost: 4, power: 10, rarity: 'Rare' },
  { name: 'Deep Current', suit: 'Tide', kind: 'draw', cost: 1, power: 2, rarity: 'Common' },
  { name: 'Tidal Renewal', suit: 'Tide', kind: 'mend', cost: 3, power: 8, rarity: 'Rare' },
  { name: 'Leaf Dart', suit: 'Leaf', kind: 'strike', cost: 1, power: 3, rarity: 'Common' },
  { name: 'Thorn Lash', suit: 'Leaf', kind: 'strike', cost: 2, power: 6, rarity: 'Common' },
  { name: 'Canopy Ambush', suit: 'Leaf', kind: 'strike', cost: 3, power: 8, rarity: 'Rare' },
  { name: 'Verdant Bloom', suit: 'Leaf', kind: 'mend', cost: 2, power: 6, rarity: 'Common' },
  { name: 'Root Shelter', suit: 'Leaf', kind: 'shield', cost: 2, power: 6, rarity: 'Common' },
  { name: 'Stone Chip', suit: 'Stone', kind: 'strike', cost: 1, power: 2, rarity: 'Common' },
  { name: 'Boulder Toss', suit: 'Stone', kind: 'strike', cost: 3, power: 7, rarity: 'Common' },
  { name: 'Granite Wall', suit: 'Stone', kind: 'shield', cost: 2, power: 7, rarity: 'Common' },
  { name: 'Aegis of Peaks', suit: 'Stone', kind: 'shield', cost: 4, power: 12, rarity: 'Rare' },
  { name: 'Quarry Insight', suit: 'Stone', kind: 'draw', cost: 2, power: 3, rarity: 'Rare' },
];

// How many copies of each template go into a 24-card deck, by rarity.
const COPIES = { Common: 2, Rare: 1, Epic: 1 };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildDeck(rng) {
  const deck = [];
  for (const tpl of CARD_POOL) {
    const n = COPIES[tpl.rarity] ?? 1;
    for (let i = 0; i < n; i++) deck.push({ ...tpl });
  }
  // Fisher-Yates with the seeded RNG.
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function makeSide(name, rng) {
  return {
    name,
    hp: MAX_HP,
    shield: 0,
    energy: 0,
    deck: buildDeck(rng),
    hand: [],
    discard: [],
    suitsPlayed: [],
  };
}

export function newGame(seed) {
  const rng = mulberry32(seed);
  const state = {
    seed,
    rng,
    round: 1,
    turn: 'player',
    over: false,
    winner: null,
    log: [],
    player: makeSide('You', rng),
    keeper: makeSide('The Keeper', rng),
  };
  drawCards(state, state.player, START_HAND);
  // The Keeper moves second, so it starts one card up to offset the
  // first-move advantage (balance-checked by AI-vs-AI simulation).
  drawCards(state, state.keeper, START_HAND + 1);
  startTurn(state, state.player);
  log(state, 'The duel begins. Round 1 — your move.');
  return state;
}

export function log(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.shift();
}

export function drawCards(state, side, count) {
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (side.deck.length === 0) {
      if (side.discard.length === 0) break;
      side.deck = side.discard.splice(0);
      // Reshuffle the discard pile back in with the seeded RNG.
      for (let k = side.deck.length - 1; k > 0; k--) {
        const j = Math.floor(state.rng() * (k + 1));
        [side.deck[k], side.deck[j]] = [side.deck[j], side.deck[k]];
      }
      log(state, `${side.name} reshuffles the discard pile.`);
    }
    if (side.hand.length >= HAND_LIMIT) break;
    side.hand.push(side.deck.pop());
    drawn++;
  }
  return drawn;
}

export function startTurn(state, side) {
  side.energy = Math.min(state.round, ENERGY_CAP);
  side.suitsPlayed = [];
  // Shields fade: half of what is left carries into the new turn.
  side.shield = Math.floor(side.shield / 2);
}

export function comboBonus(side, card) {
  return side.suitsPlayed.includes(card.suit) ? COMBO_BONUS : 0;
}

export function canPlay(side, card) {
  return card.cost <= side.energy;
}

function dealDamage(state, target, amount, sourceName) {
  const blocked = Math.min(target.shield, amount);
  target.shield -= blocked;
  const through = amount - blocked;
  target.hp -= through;
  if (blocked > 0 && through > 0) {
    log(state, `${sourceName} hits for ${amount}: ${blocked} blocked, ${through} through.`);
  } else if (blocked > 0) {
    log(state, `${sourceName} hits for ${amount}: fully blocked by the shield.`);
  } else {
    log(state, `${sourceName} hits for ${amount}.`);
  }
  if (target.hp <= 0) {
    target.hp = 0;
    state.over = true;
    state.winner = target === state.player ? 'keeper' : 'player';
    log(state, target === state.player ? 'Your light fades. The Keeper prevails.' : 'The Keeper falls. The tide is yours!');
  }
}

// Plays hand[index] for `side` against `foe`. Returns true when the card was played.
export function playCard(state, side, foe, index) {
  if (state.over) return false;
  const card = side.hand[index];
  if (!card || !canPlay(side, card)) return false;
  side.hand.splice(index, 1);
  side.discard.push(card);
  side.energy -= card.cost;
  const bonus = comboBonus(side, card);
  const power = card.power + bonus;
  const comboNote = bonus > 0 ? ` (combo +${bonus})` : '';
  log(state, `${side.name} plays ${card.name}${comboNote}.`);
  side.suitsPlayed.push(card.suit);
  if (card.kind === 'strike') {
    dealDamage(state, foe, power, card.name);
  } else if (card.kind === 'shield') {
    side.shield += power;
    log(state, `${side.name} raises a shield of ${power} (total ${side.shield}).`);
  } else if (card.kind === 'mend') {
    const healed = Math.min(MAX_HP - side.hp, power);
    side.hp += healed;
    log(state, `${side.name} mends ${healed} HP (now ${side.hp}).`);
  } else if (card.kind === 'draw') {
    const drawn = drawCards(state, side, power);
    log(state, `${side.name} draws ${drawn} card${drawn === 1 ? '' : 's'}.`);
  }
  return true;
}

export function endTurn(state) {
  if (state.over) return;
  if (state.turn === 'player') {
    state.turn = 'keeper';
    startTurn(state, state.keeper);
    drawCards(state, state.keeper, 1);
    log(state, `Round ${state.round} — The Keeper stirs.`);
  } else {
    state.round += 1;
    state.turn = 'player';
    startTurn(state, state.player);
    drawCards(state, state.player, 1);
    log(state, `Round ${state.round} — your move.`);
  }
}
