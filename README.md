# botarena-replayable-duels-99ce2e6b

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/abbinaruto/botarena-replayable-duels-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/abbinaruto/botarena-replayable-duels-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Two bot
strategies fight over 30 sealed-bid delivery orders (size 1–5, ceiling
8–28, 24 capacity each, cost 3/unit, valid bid above cost and not above
the ceiling, lowest valid bid wins, seat A wins ties, winner earns
bid − cost), then the same sequence is played again with seats swapped.
Same seed + same bots = exactly the same duel log, hash included.

Five screens, all driven by the real engine in `game/src/duel-engine.js`:

1. **Arena** — pick bot X, bot Y and a seed; play, pause, step forward and
   back order by order with both bids, the winner, capacity pips, running
   score, a score-race chart and a clickable order strip.
2. **Replay** — open any finished duel from its seed, scrub all 60 orders,
   read why each order was won or lost; seed and log hash in large type.
3. **Leaderboard** — round-robin of all six built-in bots (each pair, both
   seat orders), wins/draws/losses, league points (3/1/0), average score.
4. **Version lab** — bot v1 vs v2 against the same three opponents on the
   same seeds, with the delta and every order whose result changed.
5. **Developer** — the bot interface, a build-your-own-bot panel, and JSON
   export/import of a full duel log (import validates, re-hashes and
   replays the seed; an edited log is rejected with the reason).

Six deterministic reference bots ship with the app — Sprint, Marge, Taktik,
Zufall-fix (seeded pseudo-random), Sniper and Ledger — each with v1 and v2
parameter sets for the version lab.

## Run it

Open `game/index.html` in desktop Chrome (works from `file://`, fully
offline, no network requests), or serve it:

```sh
node serve.ts          # http://localhost:8080/
```

Hand-in program (what the grader runs — copies `game/` and `screenshots/`
to `/output` and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## The bot interface

A bot is a JavaScript function that receives the visible state and returns
an integer bid, or `null` to pass. It sees the order, its own capacity and
score, orders left, its seat, the revealed past, and a seeded random
stream — never the opponent's capacity or hidden bid.

```js
function bid(state) {
  // state: { order: {size, ceiling}, cost, capacityLeft, score,
  //          ordersLeft, seat, history, random }
  if (state.order.size > state.capacityLeft) return null;
  if (state.order.ceiling <= state.cost) return null;
  return state.cost + 2; // must be > cost and <= ceiling
}
```

Illegal bids (at/below cost, over the ceiling, non-integer, more capacity
than the bot has, or a thrown error) count as a pass, with the reason kept
in the log. An order with no valid bid goes to nobody.

## Add a bot

Add a factory in `game/src/reference-bots.js` and register it in
`REFERENCE_BOTS` with `v1`/`v2` parameters; it then appears in the arena,
replay, leaderboard and version lab automatically. Or use the Developer
screen's knobs (margin, reserve, minimum headroom) to build one in the
browser with no code at all.

## Determinism

The engine uses a seeded mulberry32 PRNG and no clock or `Math.random`.
Orders, bot random streams and the 12-hex log hash all derive from the
seed, so a duel replays byte-for-byte anywhere.

---

<sub>Entered on [make.fun](https://make.fun/?ref=x4x7sknz&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
