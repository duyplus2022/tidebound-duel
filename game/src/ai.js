// Tidebound Duel — the Keeper's brain, also used to pilot both sides in the
// balance simulator. Two skill levels:
//   skill 1 (basic):  greedy scoring, plays the first affordable card it
//                     likes and sometimes wastes a finisher early.
//   skill 2 (skilled): exact turn planner — searches every play sequence,
//                     prices the foe's counter, and replans after each draw.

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

// ---- Exact turn planner (skill 2) -------------------------------------
// Receding-horizon search over every play sequence from the current hand.
// Leaf value prices damage, shield, mending, drawn cards and survival
// against the foe's best counter next turn. Drawn cards are valued in
// expectation; after a real draw the planner simply runs again. This
// replaces greedy one-card scoring for skilled play: lethal lines that
// need a same-suit opener, draw-into-lethal turns and survival blocks
// all fall out of the search instead of hand-tuned thresholds.
const SUIT_IDX = { Ember: 0, Tide: 1, Leaf: 2, Stone: 3 };

function foeBestDamage(foe, energy) {
  const strikes = foe.hand.filter((c) => c.kind === 'strike');
  let best = 0;
  const n = strikes.length;
  for (let mask = 0; mask < (1 << n); mask++) {
    let cost = 0;
    const suits = new Set();
    let dmg = 0;
    const chosen = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) chosen.push(strikes[i]);
    chosen.sort((a, b) => a.cost - b.cost);
    let ok = true;
    for (const c of chosen) {
      cost += c.cost;
      if (cost > energy) { ok = false; break; }
      dmg += c.power + (suits.has(c.suit) ? 2 : 0);
      suits.add(c.suit);
    }
    if (ok && dmg > best) best = dmg;
  }
  return best;
}

function planTurn(state, side, foe) {
  const foeGuard0 = foe.hp + foe.shield;
  const nextRound = state.turn === 'keeper' ? state.round + 1 : state.round;
  const foeEnergy = Math.min(nextRound, 7);
  const foeThreat = foeBestDamage(foe, foeEnergy) + 5; // foe draws 1 before countering
  const hand = side.hand;
  const n = hand.length;
  const startSuits = side.suitsPlayed.reduce((m, s) => m | (1 << SUIT_IDX[s]), 0);
  const memo = new Map();

  function leafValue(dmg, shieldGain, healGain, drawn) {
    if (dmg >= foeGuard0) return 10000 + dmg;
    let v = dmg * 2.3;
    const guardAfter = side.hp + side.shield + shieldGain + healGain;
    // Shield points count fully up to the incoming threat, then fade value.
    const shieldUseful = Math.min(shieldGain, Math.max(0, foeThreat - side.shield));
    v += shieldUseful * 1.25 + (shieldGain - shieldUseful) * 0.35;
    v += healGain * (side.hp <= 14 ? 1.5 : 0.6);
    v += drawn * 4.2;
    if (guardAfter <= foeThreat) v -= 60 + (foeThreat - guardAfter) * 3; // counter kills us
    else if (guardAfter <= foeThreat + 4) v -= 12; // counter leaves us critical
    return v;
  }

  function search(mask, energy, suits, dmg, shieldGain, healGain, drawn) {
    const key = `${mask}|${suits}|${dmg}|${shieldGain}|${healGain}|${drawn}`;
    if (memo.has(key)) return memo.get(key);
    let best = { value: leafValue(dmg, shieldGain, healGain, drawn), first: -1 };
    if (dmg < foeGuard0) {
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i)) continue;
        const card = hand[i];
        if (card.cost > energy) continue;
        const power = card.power + (suits & (1 << SUIT_IDX[card.suit]) ? 2 : 0);
        const ns = suits | (1 << SUIT_IDX[card.suit]);
        let sub;
        if (card.kind === 'strike') sub = search(mask | (1 << i), energy - card.cost, ns, dmg + power, shieldGain, healGain, drawn);
        else if (card.kind === 'shield') sub = search(mask | (1 << i), energy - card.cost, ns, dmg, shieldGain + power, healGain, drawn);
        else if (card.kind === 'mend') {
          const heal = Math.min(power, MAX_HP - side.hp - healGain);
          sub = search(mask | (1 << i), energy - card.cost, ns, dmg, shieldGain, healGain + Math.max(0, heal), drawn);
        } else sub = search(mask | (1 << i), energy - card.cost, ns, dmg, shieldGain, healGain, drawn + power);
        if (sub.value > best.value) best = { value: sub.value, first: i };
      }
    }
    memo.set(key, best);
    return best;
  }

  return search(0, side.energy, startSuits, 0, 0, 0, 0);
}

export function aiTakeTurn(state, side, foe, skill = 2) {
  let guard = 0;
  if (skill === 2) {
    while (!state.over && guard++ < 30) {
      const plan = planTurn(state, side, foe);
      if (plan.first < 0) break;
      playCard(state, side, foe, plan.first);
    }
    if (!state.over) endTurn(state);
    return;
  }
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
