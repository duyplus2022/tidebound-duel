# Tidebound Duel

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/duyplus2022/tidebound-duel/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/duyplus2022/tidebound-duel/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

An original card duel for the make.fun "best card game" bounty. You face the
Keeper, an AI opponent, across a felt table. Both duelists start at 30 health
with a 30-card deck across four suits:

- 🔥 **Ember** — heavy direct damage
- 🌊 **Tide** — damage plus card draw
- 🍃 **Leaf** — healing and shield
- 🪨 **Stone** — shield and counter-strikes

Spend energy to play cards, chain two cards of the same suit in one turn for a
+2 combo bonus, and use shield (which fades by half each turn) to survive the
Keeper's turns. Energy grows every two rounds, decks reshuffle from the
discard pile, and the Keeper plays for lethal, defends when hurt, and holds
its finishers until they matter.

## Play

Serve the `game/` folder with any static HTTP server and open `index.html`:

```
python3 -m http.server 8080 --directory game
```

Controls: click a card or press 1–7 to play it, Enter (or Space) ends your
turn, arrow keys move the selection, R starts a new duel.

## Layout

- `game/` — the static game (HTML, CSS, ES modules; no build step, no network)
  - `game/src/cards.js` — card catalogue, suits, deck building, seeded RNG
  - `game/src/engine.js` — duel state, turn rules, damage/shield/heal, AI
  - `game/src/ui.js` — rendering, input, Keeper turn runner, screenshot staging
  - `game/src/style.css` — table, card and overlay styling
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` with `vendor/makefun-game.ts`
- `screenshots/` — four real renders of the game (cover: mid-duel table)

Hand in locally with:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed; see `LICENSE`.
