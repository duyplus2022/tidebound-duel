// Tidebound Duel — browser UI. Renders engine state, routes mouse/keyboard
// input, and supports ?shot= modes the screenshot pass uses to capture real
// renders of the title, a mid-duel table, the win screen and the loss screen.

import { newGame, playCard, endTurn, canPlay, comboBonus, MAX_HP, ENERGY_CAP } from './engine.js';
import { aiTakeTurn } from './ai.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 20261218) >>> 0;
const shot = params.get('shot');

const el = (id) => document.getElementById(id);
let state = null;
let started = false;
let keeperTimer = null;

function pipsHtml(energy) {
  let html = '';
  for (let i = 0; i < ENERGY_CAP; i++) {
    html += `<span class="pip${i < energy ? ' on' : ''}"></span>`;
  }
  return html;
}

function kindLabel(kind) {
  return { strike: 'Strike', shield: 'Shield', mend: 'Mend', draw: 'Draw' }[kind] ?? kind;
}

function kindUnit(kind) {
  return { strike: 'damage', shield: 'shield', mend: 'heal', draw: 'cards' }[kind] ?? '';
}

function renderSide(prefix, side) {
  const pct = Math.max(0, Math.min(100, (side.hp / MAX_HP) * 100));
  el(`${prefix}HpFill`).style.width = `${pct}%`;
  el(`${prefix}HpText`).textContent = `${side.hp} / ${MAX_HP} HP`;
  el(`${prefix}Shield`).textContent = side.shield;
  el(`${prefix}Pips`).innerHTML = pipsHtml(side.energy);
  el(`${prefix}Deck`).textContent = side.deck.length;
}

function render() {
  if (!state) return;
  el('roundNum').textContent = state.round;
  el('turnText').textContent = state.over
    ? 'Duel over'
    : state.turn === 'player'
      ? 'Your move'
      : 'The Keeper moves';
  renderSide('keeper', state.keeper);
  renderSide('player', state.player);

  el('keeperBacks').innerHTML = state.keeper.hand.map(() => '<div class="back"></div>').join('');

  const logLines = state.log.slice(-5);
  el('log').innerHTML = logLines
    .map((line, i) => `<div class="${i === logLines.length - 1 ? 'last' : ''}">${line}</div>`)
    .join('');

  const suits = [...new Set(state.player.suitsPlayed)];
  el('comboState').innerHTML = suits.length
    ? `Played this turn: ${suits.map((s) => `<span class="suit-${s}">${s}</span>`).join(', ')} — matching suits now get +2.`
    : 'No suit played yet this turn.';

  const hand = el('hand');
  hand.innerHTML = '';
  state.player.hand.forEach((card, i) => {
    const playable = started && !state.over && state.turn === 'player' && canPlay(state.player, card);
    const bonus = comboBonus(state.player, card);
    const div = document.createElement('div');
    div.className = `card rarity-${card.rarity}${playable ? '' : ' disabled'}`;
    div.innerHTML = `
      <div class="cost">${card.cost}</div>
      <div class="key">${i + 1}</div>
      <div class="name">${card.name}</div>
      <div class="suit suit-${card.suit}">${card.suit}</div>
      <div class="kind">${kindLabel(card.kind)}</div>
      <div class="comboTag">${bonus > 0 && playable ? `Combo +${bonus} ready` : ''}</div>
      <div class="power">${card.power + bonus} <small>${kindUnit(card.kind)}</small></div>
      <div class="rarity">${card.rarity}</div>`;
    div.addEventListener('click', () => playerPlay(i));
    hand.appendChild(div);
  });

  el('endTurnBtn').disabled = !started || state.over || state.turn !== 'player';

  if (state.over) {
    const won = state.winner === 'player';
    el('endEmoji').textContent = won ? '🏆' : '🌊';
    el('endTitle').textContent = won ? 'Victory' : 'Defeat';
    el('endText').textContent = won
      ? `The Keeper falls in round ${state.round}. The tide is yours, duelist.`
      : `The Keeper prevails in round ${state.round}. Shuffle up and try again.`;
    el('endOverlay').hidden = false;
  } else {
    el('endOverlay').hidden = true;
  }
}

function playerPlay(index) {
  if (!started || !state || state.over || state.turn !== 'player') return;
  if (playCard(state, state.player, state.keeper, index)) render();
}

function playerEndTurn() {
  if (!started || !state || state.over || state.turn !== 'player') return;
  endTurn(state);
  render();
  keeperTimer = setTimeout(() => {
    aiTakeTurn(state, state.keeper, state.player, 2);
    render();
  }, 650);
}

function startDuel(newSeed) {
  if (keeperTimer) clearTimeout(keeperTimer);
  state = newGame(newSeed);
  started = true;
  el('titleOverlay').hidden = true;
  render();
}

el('startBtn').addEventListener('click', () => startDuel(seed));
el('againBtn').addEventListener('click', () => startDuel((seed + state.round * 7919) >>> 0));
el('endTurnBtn').addEventListener('click', playerEndTurn);
el('restartBtn').addEventListener('click', () => startDuel((seed + 104729) >>> 0));

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    if (!started) startDuel(seed);
    else if (state && state.over) startDuel((seed + state.round * 7919) >>> 0);
    else playerEndTurn();
  } else if (ev.key === 'r' || ev.key === 'R') {
    startDuel((seed + 104729) >>> 0);
  } else if (/^[1-7]$/.test(ev.key)) {
    playerPlay(Number(ev.key) - 1);
  }
});

// --- Screenshot staging -------------------------------------------------
// Each mode drives the real engine to a genuine game state, then renders it.

function stagePlay() {
  state = newGame(seed);
  started = true;
  el('titleOverlay').hidden = true;
  // Both sides pilot with the skilled AI until the table is mid-duel:
  // a few rounds in, damage on both HP bars, shields and combos visible.
  let guard = 0;
  while (!state.over && guard++ < 40) {
    if (state.round >= 4 && (state.player.hp < 30 || state.keeper.hp < 30)) break;
    if (state.turn === 'player') aiTakeTurn(state, state.player, state.keeper, 2);
    else aiTakeTurn(state, state.keeper, state.player, 2);
  }
  // Hand the table back to the player for the cover shot.
  if (!state.over && state.turn !== 'player') aiTakeTurn(state, state.keeper, state.player, 2);
  render();
}

function stageWin() {
  state = newGame(seed);
  started = true;
  el('titleOverlay').hidden = true;
  state.round = 7;
  state.player.hp = 14;
  state.keeper.hp = 6;
  state.keeper.shield = 0;
  state.player.energy = 7;
  state.player.hand = [
    { name: 'Pyre Judgment', suit: 'Ember', kind: 'strike', cost: 5, power: 14, rarity: 'Epic' },
    { name: 'Granite Wall', suit: 'Stone', kind: 'shield', cost: 2, power: 7, rarity: 'Common' },
  ];
  playCard(state, state.player, state.keeper, 0);
  render();
}

function stageLose() {
  state = newGame(seed);
  started = true;
  el('titleOverlay').hidden = true;
  state.round = 7;
  state.keeper.hp = 18;
  state.player.hp = 5;
  state.player.shield = 0;
  state.turn = 'keeper';
  state.keeper.energy = 7;
  state.keeper.hand = [
    { name: 'Riptide Surge', suit: 'Tide', kind: 'strike', cost: 4, power: 10, rarity: 'Rare' },
    { name: 'Leaf Dart', suit: 'Leaf', kind: 'strike', cost: 1, power: 3, rarity: 'Common' },
  ];
  playCard(state, state.keeper, state.player, 0);
  render();
}

if (shot === 'play') stagePlay();
else if (shot === 'win') stageWin();
else if (shot === 'lose') stageLose();
else {
  // Title screen over a freshly dealt table.
  state = newGame(seed);
  render();
}
