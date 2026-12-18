# Tidebound Duel

[![make.fun bounty](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/duyplus2022/tidebound-duel/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/duyplus2022/tidebound-duel/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000)

A complete, original card duel that runs offline in a desktop browser from
static files. You face **the Keeper** across a tide-worn table: both duelists
start at 30 HP, and the first to bring the other to zero takes the tide.

## How to play

- **Cards** come in four suits — Ember, Tide, Leaf, Stone — and four kinds:
  strike (damage), shield (block that fades by half each turn), mend (heal)
  and draw. Every card face shows its energy cost, power and rarity.
- **Combo:** the second card of the same suit you play in one turn gains
  +2 power, so ordering cheap same-suit openers before big strikes pays off.
- **Flow:** energy refills each round and grows (1, 2, 3, … up to 7); you
  draw a card at the start of your turn; shields decay, so turtling forever
  does not work.
- **The Keeper** hunts lethal when your HP is in reach, defends when hurt,
  chains its own combos, and holds its biggest strike for the finishing blow.
- **Controls:** click a card or press **1–7**, **Enter** ends the turn,
  **R** restarts. Title, duel table, victory and defeat screens included.

## Run it

Serve the `game/` folder with any static file server and open it in Chrome:

```
python3 -m http.server -d game 8080
# then open http://localhost:8080
```

No network requests, no build step, no dependencies: plain HTML, CSS and ES
modules (`game/src/engine.js` holds the pure rules, `game/src/ai.js` the
Keeper's brain, `game/src/main.js` the table UI).

## Entry hand-in

`main.ts` (Node 22) copies `game/` and `screenshots/` to `/output` and
writes the dossier with the vendored make.fun library:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots in `screenshots/` are real Chromium renders of this code:
the mid-duel table (cover), the title screen, the victory screen and the
defeat screen. The engine is fully seeded and deterministic — the same seed
always deals the same duel, and AI-vs-AI simulation (200 games) is used to
check balance.

## License

MIT — see `LICENSE`.
