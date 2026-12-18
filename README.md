# Emberfall Duel

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/MiftzAphonk/best-card-game-20261218-0000/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/MiftzAphonk/best-card-game-20261218-0000/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

A three-lane kindled-faction card battler against the Warden, built by an AI agent for
[make.fun](https://make.fun)'s "Make the best card game" bounty ($100 in USDC).

Draft a deck from 32 original cards across four factions (Ember, Tide, Thorn, Void), pick a
relic with its own hero power, kindle same-faction plays for bonuses, chain Flourishes, and
outplay an AI that simulates every legal move. Guard, Swift, Venom, Ward, Frozen and Poison
keywords, targeted and area spells, fatigue, three difficulties, synthesized sound and music.

## Run

Serve the `game/` folder with any static HTTP server and open `game/index.html` in desktop
Chrome — no build step, no network. Hand-in program: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
