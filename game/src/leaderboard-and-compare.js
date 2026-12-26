// BotArena league and version lab: round-robin leaderboard over all
// built-in bots, and version X vs version Y against the same opponents on
// the same seeds with every changed order listed. Pure functions over the
// duel engine, so the screens show computed results, never stored ones.
(function (global) {
  'use strict';
  var engine = global.BotArenaEngine;
  var bots = global.BotArenaBots;

  // Round-robin: every pair duels on each league seed. A duel already plays
  // the sequence in both seat orders, so each pair meets in both seats.
  // League points: 3 per duel win, 1 per draw, 0 per loss.
  function roundRobinLeague(botIds, leagueSeeds) {
    var table = {};
    botIds.forEach(function (id) {
      table[id] = { id: id, played: 0, wins: 0, draws: 0, losses: 0,
                    leaguePoints: 0, totalScore: 0, averageScore: 0 };
    });
    var fixtures = [];
    for (var i = 0; i < botIds.length; i++) {
      for (var j = i + 1; j < botIds.length; j++) {
        leagueSeeds.forEach(function (seed) {
          var log = engine.runDuel(seed, bots.buildBot(botIds[i]), bots.buildBot(botIds[j]));
          var a = table[botIds[i]], b = table[botIds[j]];
          var scoreA = log.totals[botIds[i] + '@v1'];
          var scoreB = log.totals[botIds[j] + '@v1'];
          a.played++; b.played++;
          a.totalScore += scoreA; b.totalScore += scoreB;
          if (scoreA > scoreB) { a.wins++; b.losses++; a.leaguePoints += 3; }
          else if (scoreB > scoreA) { b.wins++; a.losses++; b.leaguePoints += 3; }
          else { a.draws++; b.draws++; a.leaguePoints += 1; b.leaguePoints += 1; }
          fixtures.push({ seed: String(seed), a: botIds[i], b: botIds[j],
                          scoreA: scoreA, scoreB: scoreB, hash: log.hash });
        });
      }
    }
    var rows = botIds.map(function (id) {
      var row = table[id];
      row.averageScore = row.played ? row.totalScore / row.played : 0;
      return row;
    });
    rows.sort(function (x, y) {
      return y.leaguePoints - x.leaguePoints ||
             y.averageScore - x.averageScore ||
             (x.id < y.id ? -1 : 1);
    });
    return { rows: rows, fixtures: fixtures, seeds: leagueSeeds.map(String) };
  }

  function outcomeWord(log, botId) {
    if (log.winner === 'draw') return 'draw';
    return log.winner === botId ? 'won' : 'lost';
  }

  // Orders whose winner changed between two logs of the same seed: the
  // exact rounds a developer replays to see what the new version did.
  function changedOrders(logX, logY, versionXId, versionYId) {
    var changed = [];
    for (var p = 0; p < 2; p++) {
      for (var r = 0; r < logX.playings[p].rounds.length; r++) {
        var x = logX.playings[p].rounds[r];
        var y = logY.playings[p].rounds[r];
        var xWon = (p === 0 && x.winner === 'A') || (p === 1 && x.winner === 'B');
        var yWon = (p === 0 && y.winner === 'A') || (p === 1 && y.winner === 'B');
        if (xWon !== yWon) {
          changed.push({
            playing: p + 1, order: x.order, size: x.size, ceiling: x.ceiling,
            versionX: xWon ? 'won +' + x.profit : 'did not win',
            versionY: yWon ? 'won +' + y.profit : 'did not win',
            bidX: p === 0 ? x.bidA : x.bidB,
            bidY: p === 0 ? y.bidA : y.bidB
          });
        }
      }
    }
    return changed;
  }

  // Version comparison: bot@v1 (X) and bot@v2 (Y) each face the same three
  // opponents on the same seeds. Totals, the delta, and changed orders.
  function compareBotVersions(botId, opponentIds, seeds) {
    var versionX = bots.buildBot(botId, 'v1');
    var versionY = bots.buildBot(botId, 'v2');
    var perOpponent = opponentIds.map(function (opponentId) {
      var totalX = 0, totalY = 0, winsX = 0, winsY = 0, changed = [];
      seeds.forEach(function (seed) {
        var logX = engine.runDuel(seed, versionX, bots.buildBot(opponentId));
        var logY = engine.runDuel(seed, versionY, bots.buildBot(opponentId));
        totalX += logX.totals[versionX.id];
        totalY += logY.totals[versionY.id];
        if (outcomeWord(logX, versionX.id) === 'won') winsX++;
        if (outcomeWord(logY, versionY.id) === 'won') winsY++;
        changedOrders(logX, logY, versionX.id, versionY.id).forEach(function (c) {
          c.seed = String(seed); c.opponent = opponentId; changed.push(c);
        });
      });
      return { opponent: opponentId, totalX: totalX, totalY: totalY,
               delta: totalY - totalX, winsX: winsX, winsY: winsY, changed: changed };
    });
    var grandX = 0, grandY = 0;
    perOpponent.forEach(function (row) { grandX += row.totalX; grandY += row.totalY; });
    return {
      bot: botId, versionX: versionX.id, versionY: versionY.id,
      seeds: seeds.map(String), perOpponent: perOpponent,
      grandTotalX: grandX, grandTotalY: grandY, grandDelta: grandY - grandX
    };
  }

  global.BotArenaLeague = {
    roundRobinLeague: roundRobinLeague,
    compareBotVersions: compareBotVersions,
    changedOrders: changedOrders
  };
})(typeof window !== 'undefined' ? window : globalThis);
