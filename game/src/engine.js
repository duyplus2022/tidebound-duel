// Duel engine: pure game state and rules for Tidebound Duel.
// The UI renders this state; the AI picks moves with chooseAiMove().

import { buildDeck, shuffle } from './cards.js';

export const MAX_HP = 30;
export const HAND_LIMIT = 7;
export const COMBO_BONUS = 2;

export function newFighter(name, rng) {
  return {
    name,
    hp: MAX_HP,
    shield: 0,
    energy: 0,
    maxEnergy: 3,
    deck: buildDeck(rng),
    hand: [],
    discard: [],
    suitsPlayedThisTurn: [],
  };
}

export function newDuel(rng) {
  const player = newFighter('You', rng);
  const keeper = newFighter('The Keeper', rng);
  drawCards(player, 4, rng);
  drawCards(keeper, 4, rng);
  const state = {
    player,
    keeper,
    round: 1,
    turn: 'player',
    over: false,
    winner: null,
    log: [],
    lastPlayed: [],
    rng,
  };
  beginTurn(state, player);
  pushLog(state, 'The duel begins. Bring the Keeper to 0 health before it brings you there.', 'good');
  return state;
}

export function maxEnergyForRound(round) {
  return Math.min(6, 3 + Math.floor((round - 1) / 2));
}

export function beginTurn(state, fighter) {
  fighter.maxEnergy = maxEnergyForRound(state.round);
  fighter.energy = fighter.maxEnergy;
  fighter.suitsPlayedThisTurn = [];
  fighter.shield = Math.floor(fighter.shield / 2); // shield fades between turns
  drawCards(fighter, 2, state.rng);
}

export function drawCards(fighter, count, rng) {
  const drawn = [];
  for (let i = 0; i < count; i += 1) {
    if (fighter.hand.length >= HAND_LIMIT) break;
    if (fighter.deck.length === 0) {
      fighter.deck = shuffle(fighter.discard.splice(0), rng);
      if (fighter.deck.length === 0) break;
    }
    const card = fighter.deck.pop();
    fighter.hand.push(card);
    drawn.push(card);
  }
  return drawn;
}

export function canAfford(fighter, card) {
  return card.cost <= fighter.energy;
}

export function legalMoves(fighter) {
  return fighter.hand.filter((c) => canAfford(fighter, c));
}

// Total damage a fighter could deal this turn if it spent all energy on
// damage cards — the UI uses it for the "lethal in hand" hint.
export function damageInHand(fighter) {
  let energy = fighter.energy;
  let total = 0;
  const suitsSeen = new Set(fighter.suitsPlayedThisTurn);
  const sorted = [...fighter.hand].sort((a, b) => b.power / b.cost - a.power / a.cost);
  for (const card of sorted) {
    if (card.cost > energy || !card.kind.includes('damage')) continue;
    energy -= card.cost;
    total += card.power + (suitsSeen.has(card.suit) ? COMBO_BONUS : 0);
    suitsSeen.add(card.suit);
  }
  return total;
}

export function comboApplies(fighter, card) {
  return fighter.suitsPlayedThisTurn.includes(card.suit);
}

function dealDamage(state, target, amount, events) {
  const absorbed = Math.min(target.shield, amount);
  target.shield -= absorbed;
  const through = amount - absorbed;
  target.hp = Math.max(0, target.hp - through);
  events.push({ type: 'damage', target: target.name, amount: through, absorbed });
  if (target.hp <= 0 && !state.over) {
    state.over = true;
    state.winner = target === state.keeper ? 'player' : 'keeper';
  }
}

function gainShield(fighter, amount, events) {
  fighter.shield = Math.min(20, fighter.shield + amount);
  events.push({ type: 'shield', target: fighter.name, amount });
}

function heal(fighter, amount, events) {
  const before = fighter.hp;
  fighter.hp = Math.min(MAX_HP, fighter.hp + amount);
  events.push({ type: 'heal', target: fighter.name, amount: fighter.hp - before });
}

// Plays one card for `fighter` against `opponent`. Returns events for the UI.
export function playCard(state, fighter, opponent, card) {
  const events = [];
  if (state.over || !canAfford(fighter, card)) return events;
  const idx = fighter.hand.findIndex((c) => c.uid === card.uid);
  if (idx < 0) return events;
  fighter.hand.splice(idx, 1);
  fighter.discard.push(card);
  fighter.energy -= card.cost;
  const combo = comboApplies(fighter, card);
  const bonus = combo ? COMBO_BONUS : 0;
  fighter.suitsPlayedThisTurn.push(card.suit);
  state.lastPlayed = [{ card, by: fighter.name, combo }];

  switch (card.kind) {
    case 'damage':
      dealDamage(state, opponent, card.power + bonus, events);
      break;
    case 'damage-draw':
      dealDamage(state, opponent, card.power + bonus, events);
      drawCards(fighter, 1, state.rng);
      break;
    case 'shield':
      gainShield(fighter, card.power + bonus, events);
      break;
    case 'heal':
      heal(fighter, card.power + bonus, events);
      break;
    case 'heal-shield':
      heal(fighter, card.power + bonus, events);
      gainShield(fighter, 5, events);
      break;
    case 'shield-damage':
      gainShield(fighter, card.power + bonus, events);
      dealDamage(state, opponent, card.id === 'quake' ? 8 : 5, events);
      break;
    default:
      break;
  }
  events.push({ type: 'played', card, by: fighter.name, combo });
  return events;
}

export function endPlayerTurn(state) {
  if (state.over) return;
  state.turn = 'keeper';
  beginTurn(state, state.keeper);
}

export function endKeeperTurn(state) {
  if (state.over) return;
  state.round += 1;
  state.turn = 'player';
  beginTurn(state, state.player);
}

// Scores a card for the AI: lethal first, then survival, then value per energy.
export function scoreCardForAi(state, card) {
  const me = state.keeper;
  const foe = state.player;
  const combo = comboApplies(me, card) ? COMBO_BONUS : 0;
  let score = 0;
  const dmg = (card.kind.includes('damage')) ? card.power + combo : 0;
  if (dmg > 0) {
    const through = Math.max(0, dmg - foe.shield);
    score += through * 3;
    if (through >= foe.hp) score += 500; // lethal
    if (card.kind === 'damage-draw') score += 4;
  }
  if (card.kind.includes('shield')) {
    const need = me.hp <= 12 ? 2.2 : 1.1;
    score += (card.power + combo) * need;
    if (card.kind === 'shield-damage') score += (card.id === 'quake' ? 8 : 5) * 2;
  }
  if (card.kind.includes('heal')) {
    const missing = MAX_HP - me.hp;
    score += Math.min(card.power + combo, missing) * (me.hp <= 12 ? 3 : 1.4);
    if (card.kind === 'heal-shield') score += 5;
  }
  if (combo) score += 3;
  score -= card.cost * 1.2;
  // Hold expensive finishers until they matter.
  if (card.cost >= 4 && foe.hp > 16 && me.hp > 14) score -= 6;
  if (card.rarity === 'epic' && foe.hp > 20 && me.hp > 18) score -= 4;
  // Prefer spending energy fully: small nudge for cheap combo pieces.
  if (card.cost === 1 && me.energy >= 3) score += 1.5;
  return score;
}

export function chooseAiMove(state) {
  const me = state.keeper;
  const playable = me.hand.filter((c) => canAfford(me, c));
  if (playable.length === 0) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const card of playable) {
    const s = scoreCardForAi(state, card);
    if (s > bestScore) { bestScore = s; best = card; }
  }
  return bestScore > 0.5 ? best : null;
}

export function pushLog(state, text, tone = '') {
  state.log.push({ text, tone });
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

export function describeEvents(state, events, actorName) {
  for (const e of events) {
    if (e.type === 'played') {
      const verb = e.by === 'You' ? 'play' : 'plays';
      pushLog(state, `${e.by} ${verb} ${e.card.name}${e.combo ? ' — suit combo +2!' : ''}`, e.by === 'You' ? 'good' : 'bad');
    } else if (e.type === 'damage' && e.amount > 0) {
      const verb = e.target === 'You' ? 'take' : 'takes';
      pushLog(state, `${e.target} ${verb} ${e.amount} damage${e.absorbed ? ` (${e.absorbed} blocked)` : ''}.`, e.target === 'You' ? 'bad' : 'good');
    } else if (e.type === 'shield') {
      pushLog(state, `${e.target} gains ${e.amount} shield.`, '');
    } else if (e.type === 'heal' && e.amount > 0) {
      pushLog(state, `${e.target} restores ${e.amount} health.`, '');
    }
  }
  void actorName;
}
