// Tidebound Duel — the Keeper's brain, also used to pilot both sides in the
// balance simulator. Two skill levels share one scoring core:
//   skill 1 (basic):  greedy, plays the first affordable card it likes and
//                     sometimes wastes a finisher early.
//   skill 2 (skilled): hunts lethal, chains same-suit combos, defends when
//                     hurt, and holds its biggest strike for the kill.

import { canPlay, comboBonus, playCard, endTurn, MAX_HP } from './engine.js';

function playableIndexes(side) {
  const out = [];
  side.hand.forEach((card, i) => {
    if (canPlay(side, card)) out.push(i);
  });
  return out;
}

// Total strike damage this side could deal right now if it spent all energy
// on strikes, best combo order first. Used for the lethal check.
export function maxStrikeDamage(side) {
  const strikes = side.hand
    .filter((c) => c.kind === 'strike')
    .sort((a, b) => b.power - a.power);
  let energy = side.energy;
  let total = 0;
  const suits = new Set(side.suitsPlayed);
  // Cheap same-suit openers first so the big strikes collect the combo bonus.
  const ordered = [...strikes].sort((a, b) => a.cost - b.cost || b.power - a.power);
  for (const card of ordered) {
    if (card.cost > energy) continue;
    energy -= card.cost;
    total += card.power + (suits.has(card.suit) ? 2 : 0);
    suits.add(card.suit);
  }
  return total;
}

function scoreCard(state, side, foe, card, skill) {
  const bonus = comboBonus(side, card);
  const power = card.power + bonus;
  const foeGuard = foe.hp + foe.shield;
  const hurt = side.hp <= 12;
  const foeCanKillMe = maxStrikeDamage(foe) >= side.hp + side.shield;
  let score = 0;
  if (card.kind === 'strike') {
    score = power * 2;
    if (power >= foeGuard) score += 100; // this card alone ends it
    if (skill === 2) {
      if (bonus > 0) score += 4;
      // Hold the biggest strike while the foe is healthy and no lethal is near.
      const biggest = Math.max(...side.hand.filter((c) => c.kind === 'strike').map((c) => c.power), 0);
      if (card.power === biggest && card.power >= 10 && foeGuard > 16) score -= 25;
    }
  } else if (card.kind === 'shield') {
    score = power * (hurt || foeCanKillMe ? 1.6 : 0.5);
    if (side.shield >= 10) score -= 6; // shields fade; do not over-stack
  } else if (card.kind === 'mend') {
    const missing = MAX_HP - side.hp;
    score = Math.min(power, missing) * (hurt ? 1.8 : 0.7);
    if (missing === 0) score = -10;
    // A mend that lifts HP + shield back above the foe's reach is a save.
    if (foeCanKillMe && side.hp + side.shield + Math.min(power, missing) > maxStrikeDamage(foe)) score += 12;
  } else if (card.kind === 'draw') {
    score = power * 2.2;
    if (side.hand.length <= 2) score += 5;
  }
  // Prefer spending energy efficiently: cheap enablers before expensive ones
  // when they unlock a same-suit combo for a strike still in hand.
  if (skill === 2 && card.kind !== 'strike') {
    const unlocks = side.hand.some(
      (c) => c !== card && c.kind === 'strike' && c.suit === card.suit && c.cost <= side.energy - card.cost,
    );
    if (unlocks) score += 5;
  }
  return score;
}

export function aiTakeTurn(state, side, foe, skill = 2) {
  let guard = 0;
  while (!state.over && guard++ < 30) {
    const idxs = playableIndexes(side);
    if (idxs.length === 0) break;
    // Lethal first: if the strikes in hand finish the foe, play them all,
    // cheapest first so combos stack onto the big ones.
    if (skill === 2 && maxStrikeDamage(side) >= foe.hp + foe.shield) {
      const strikes = idxs
        .filter((i) => side.hand[i].kind === 'strike')
        .sort((a, b) => side.hand[a].cost - side.hand[b].cost);
      if (strikes.length > 0) {
        playCard(state, side, foe, strikes[0]);
        continue;
      }
    }
    let best = -1;
    let bestScore = -Infinity;
    for (const i of idxs) {
      const s = scoreCard(state, side, foe, side.hand[i], skill);
      // Basic play is noisier: it often grabs a merely-decent card.
      const jitter = skill === 1 ? state.rng() * 6 : 0;
      if (s + jitter > bestScore) {
        bestScore = s + jitter;
        best = i;
      }
    }
    if (best < 0 || bestScore <= 0) break;
    playCard(state, side, foe, best);
  }
  if (!state.over) endTurn(state);
}
