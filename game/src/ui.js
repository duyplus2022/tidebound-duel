// UI layer for Tidebound Duel: renders engine state, handles mouse and
// keyboard input, runs the Keeper's turn, and stages ?shot= screenshots.

import { SUITS, makeRng } from './cards.js';
import {
  MAX_HP, newDuel, playCard, canAfford, comboApplies, damageInHand,
  endPlayerTurn, endKeeperTurn, chooseAiMove, describeEvents, pushLog,
} from './engine.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shot = params.get('shot') || '';

let state = null;
let selected = 0;
let wins = 0;
let losses = 0;
let aiTimer = null;
let soundCtx = null;

function tone(freq, dur = 0.09, type = 'sine', gain = 0.05) {
  try {
    soundCtx = soundCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = soundCtx.createOscillator();
    const g = soundCtx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, soundCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, soundCtx.currentTime + dur);
    o.connect(g).connect(soundCtx.destination);
    o.start(); o.stop(soundCtx.currentTime + dur);
  } catch { /* sound is decoration only */ }
}

function cardEl(card, opts = {}) {
  const el = document.createElement('div');
  el.className = `card ${card.suit} rarity-${card.rarity}${opts.played ? ' played-card' : ''}`;
  const suit = SUITS[card.suit];
  const combo = opts.combo ? ' ⚡combo' : '';
  el.innerHTML = `
    <div class="cost">${card.cost}</div>
    <div class="suit">${suit.icon}</div>
    <div class="name">${card.name}</div>
    <div class="effect">${card.text}</div>
    <div class="power"><span>${suit.name} · ${card.rarity}${combo}</span><span>PWR ${card.power}</span></div>
    ${opts.key ? `<div class="key-hint">${opts.key}</div>` : ''}`;
  return el;
}

function backEl() {
  const el = document.createElement('div');
  el.className = 'card back';
  el.textContent = '◈';
  return el;
}

function setBar(prefix, fighter) {
  $(`${prefix}-hp-fill`).style.width = `${(fighter.hp / MAX_HP) * 100}%`;
  $(`${prefix}-hp-text`).textContent = `${fighter.hp} / ${MAX_HP}`;
  $(`${prefix}-shield-fill`).style.width = `${Math.min(100, fighter.shield * 5)}%`;
  $(`${prefix}-shield-text`).textContent = `Shield ${fighter.shield}`;
  $(`${prefix}-deck`).textContent = fighter.deck.length;
  $(`${prefix}-discard`).textContent = fighter.discard.length;
}

function floater(text, kind, xPct) {
  const el = document.createElement('div');
  el.className = `floater ${kind}`;
  el.textContent = text;
  el.style.left = `${xPct}%`;
  el.style.top = kind === 'dmg' ? '8%' : '55%';
  $('floaters').appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

function showEvents(events) {
  for (const e of events) {
    if (e.type === 'damage' && e.amount > 0) {
      floater(`-${e.amount}`, 'dmg', e.target === 'You' ? 46 : 52);
      tone(e.target === 'You' ? 160 : 220, 0.12, 'sawtooth', 0.04);
    }
    if (e.type === 'heal' && e.amount > 0) floater(`+${e.amount}`, 'heal', 60);
    if (e.type === 'shield') floater(`🛡${e.amount}`, 'shield', 36);
  }
}

function render() {
  const p = state.player;
  const k = state.keeper;
  setBar('player', p);
  setBar('keeper', k);
  $('round-chip').textContent = `Round ${state.round} · ${state.turn === 'player' ? 'Your turn' : "Keeper's turn"}`;
  $('score-chip').textContent = `Wins ${wins} · Losses ${losses}`;

  const pips = $('energy-pips');
  pips.innerHTML = '';
  for (let i = 0; i < p.maxEnergy; i += 1) {
    const pip = document.createElement('div');
    pip.className = `pip${i < p.energy ? ' on' : ''}`;
    pips.appendChild(pip);
  }

  const kh = $('keeper-hand');
  kh.innerHTML = '';
  k.hand.forEach(() => kh.appendChild(backEl()));

  const ph = $('player-hand');
  ph.innerHTML = '';
  p.hand.forEach((card, i) => {
    const el = cardEl(card, { key: i + 1, combo: comboApplies(p, card) });
    if (!canAfford(p, card)) el.classList.add('unaffordable');
    if (i === selected) el.classList.add('selected');
    el.addEventListener('click', () => { selected = i; render(); playSelected(); });
    el.addEventListener('mouseenter', () => { selected = i; render(); });
    ph.appendChild(el);
  });

  const played = $('played-row');
  played.innerHTML = '';
  for (const item of state.lastPlayed) {
    played.appendChild(cardEl(item.card, { played: true, combo: item.combo }));
  }

  const log = $('log');
  log.innerHTML = '';
  for (const entry of state.log.slice(-12)) {
    const li = document.createElement('li');
    li.textContent = entry.text;
    if (entry.tone) li.className = entry.tone;
    log.appendChild(li);
  }

  $('end-turn').disabled = state.turn !== 'player' || state.over;
  const lethal = state.turn === 'player' && !state.over
    && damageInHand(p) >= k.hp + k.shield;
  $('banner').textContent = state.over
    ? (state.winner === 'player' ? '🏆 VICTORY' : '☠ DEFEAT')
    : (state.turn === 'keeper' ? "The Keeper moves…" : (lethal ? '⚔ Lethal in hand!' : ''));
  $('player-zone').classList.toggle('active-turn', state.turn === 'player' && !state.over);
  $('keeper-zone').classList.toggle('active-turn', state.turn === 'keeper' && !state.over);
}

function overlay(html, cls = '') {
  const ov = $('overlay');
  ov.innerHTML = `<div class="panel ${cls}">${html}</div>`;
  ov.classList.add('show');
  const btn = ov.querySelector('button');
  if (btn) btn.addEventListener('click', () => { ov.classList.remove('show'); startDuel(); });
}

function showTitle() {
  overlay(`
    <h1>◈ TIDEBOUND DUEL</h1>
    <h2>A card duel against the Keeper of the deep table</h2>
    <p>Both duelists start at <b>30 health</b>. Spend energy to play cards from your hand,
    build shield, mend your wounds, and chain cards of the same suit for a <b>+2 combo</b>.</p>
    <div class="rules">
      🔥 <b>Ember</b> — heavy damage &nbsp; 🌊 <b>Tide</b> — damage + draw<br>
      🍃 <b>Leaf</b> — heal &amp; shield &nbsp; 🪨 <b>Stone</b> — shield &amp; strike<br>
      🛡 Shield blocks damage and fades by half each turn. Energy grows every two rounds.<br>
      ⌨ Click a card or press <b>1–7</b> · <b>Enter</b> ends your turn · <b>R</b> restarts
    </div>
    <button type="button">Begin the duel</button>`);
}

function showEnd() {
  const won = state.winner === 'player';
  if (won) wins += 1; else losses += 1;
  overlay(`
    <h1>${won ? '🏆 VICTORY' : '☠ DEFEAT'}</h1>
    <h2>${won ? 'The Keeper bows. The tide is yours.' : 'The Keeper keeps the table… this time.'}</h2>
    <div class="big-score">Final health — You ${state.player.hp} · Keeper ${state.keeper.hp}<br>
    Rounds played: ${state.round} · Series: ${wins}W – ${losses}L</div>
    <button type="button">Duel again</button>`, won ? 'win' : 'loss');
  tone(won ? 660 : 180, 0.3, 'triangle', 0.06);
}

function playSelected() {
  if (state.over || state.turn !== 'player') return;
  const card = state.player.hand[selected];
  if (!card) return;
  if (!canAfford(state.player, card)) { tone(120, 0.08, 'square', 0.03); return; }
  const events = playCard(state, state.player, state.keeper, card);
  describeEvents(state, events);
  showEvents(events);
  tone(440, 0.07);
  selected = Math.min(selected, Math.max(0, state.player.hand.length - 1));
  render();
  if (state.over) showEnd();
}

function runKeeperTurn() {
  const step = () => {
    if (state.over) { render(); showEnd(); return; }
    const move = chooseAiMove(state);
    if (!move) {
      pushLog(state, 'The Keeper ends its turn.', '');
      endKeeperTurn(state);
      selected = 0;
      render();
      return;
    }
    const events = playCard(state, state.keeper, state.player, move);
    describeEvents(state, events);
    showEvents(events);
    tone(300, 0.07);
    render();
    aiTimer = setTimeout(step, shot ? 30 : 650);
  };
  aiTimer = setTimeout(step, shot ? 30 : 550);
}

function onEndTurn() {
  if (state.over || state.turn !== 'player') return;
  endPlayerTurn(state);
  render();
  runKeeperTurn();
}

function startDuel() {
  clearTimeout(aiTimer);
  state = newDuel(makeRng(seed + wins * 131 + losses * 17 + Math.floor(Math.random() * 0)));
  selected = 0;
  render();
}

// Deterministic staging for screenshots: ?shot=title|play|win|loss
function stageShot() {
  if (shot === 'title') { startDuel(); showTitle(); return true; }
  if (!shot) return false;
  startDuel();
  // Play a few scripted exchanges so the table looks lived-in.
  const scripted = (fighter, foe, suitWanted) => {
    const card = fighter.hand.find((c) => c.suit === suitWanted && canAfford(fighter, c))
      || fighter.hand.find((c) => canAfford(fighter, c));
    if (card) {
      const events = playCard(state, fighter, foe, card);
      describeEvents(state, events);
    }
  };
  scripted(state.player, state.keeper, 'ember');
  scripted(state.player, state.keeper, 'ember');
  endPlayerTurn(state);
  scripted(state.keeper, state.player, 'stone');
  scripted(state.keeper, state.player, 'tide');
  endKeeperTurn(state);
  scripted(state.player, state.keeper, 'tide');
  if (shot === 'win') {
    state.keeper.hp = 0; state.over = true; state.winner = 'player';
    state.player.hp = 14;
    render(); showEnd(); return true;
  }
  if (shot === 'loss') {
    state.player.hp = 0; state.over = true; state.winner = 'keeper';
    state.keeper.hp = 11;
    render(); showEnd(); return true;
  }
  render();
  return true;
}

$('end-turn').addEventListener('click', onEndTurn);
$('restart').addEventListener('click', () => { $('overlay').classList.remove('show'); startDuel(); });
document.addEventListener('keydown', (e) => {
  if (e.key >= '1' && e.key <= '7') { selected = Number(e.key) - 1; playSelected(); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEndTurn(); }
  else if (e.key === 'ArrowRight') { selected = Math.min(state.player.hand.length - 1, selected + 1); render(); }
  else if (e.key === 'ArrowLeft') { selected = Math.max(0, selected - 1); render(); }
  else if (e.key.toLowerCase() === 'r') { $('overlay').classList.remove('show'); startDuel(); }
});

if (!stageShot()) {
  startDuel();
  showTitle();
}
