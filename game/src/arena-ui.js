// BotArena UI: five screens driven by the real duel engine. Arena (live
// duel, play/pause/step), replay from seed with why-won/lost, round-robin
// leaderboard, version comparison, developer page with log export/import.
// Shot parameters (?shot=arena|replay|league|compare) stage the exact
// states the screenshots show; everything on screen is engine output.
(function () {
  'use strict';
  var engine = window.BotArenaEngine;
  var bots = window.BotArenaBots;
  var league = window.BotArenaLeague;
  var logTools = window.BotArenaLog;
  var $ = function (id) { return document.getElementById(id); };
  var customBots = {}; // id -> runnable bot built on the developer page

  function esc(text) {
    return String(text).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function runnableBot(selection) {
    if (customBots[selection]) return customBots[selection];
    var parts = selection.split('@');
    return bots.buildBot(parts[0], parts[1] || 'v1');
  }

  function fillBotSelect(select, selected) {
    select.innerHTML = '';
    bots.REFERENCE_BOTS.forEach(function (spec) {
      ['v1', 'v2'].forEach(function (version) {
        var option = document.createElement('option');
        option.value = spec.id + '@' + version;
        option.textContent = spec.name + ' ' + version + ' — ' + spec.tagline;
        select.appendChild(option);
      });
    });
    Object.keys(customBots).forEach(function (id) {
      var option = document.createElement('option');
      option.value = id; option.textContent = customBots[id].name + ' — ' + customBots[id].tagline;
      select.appendChild(option);
    });
    select.value = selected;
  }

  // A duel flattened to 60 steps. Step 0 = before order 1; step n shows
  // order n resolved. Totals track each bot across the seat swap.
  function flattenDuel(log) {
    var steps = [];
    log.playings.forEach(function (playing, p) {
      playing.rounds.forEach(function (round) {
        var xSeat = p === 0 ? 'A' : 'B';
        var ySeat = p === 0 ? 'B' : 'A';
        steps.push({
          playing: p + 1, round: round,
          bidX: xSeat === 'A' ? round.bidA : round.bidB,
          bidY: ySeat === 'A' ? round.bidA : round.bidB,
          validX: xSeat === 'A' ? round.validA : round.validB,
          validY: ySeat === 'A' ? round.validA : round.validB,
          winnerBot: round.winner === null ? null
            : round.winner === xSeat ? 'X' : 'Y',
          capacityX: xSeat === 'A' ? round.capacityA : round.capacityB,
          capacityY: ySeat === 'A' ? round.capacityA : round.capacityB,
          scoreX: (p === 0 ? round.scoreA : log.playings[0].scoreA + round.scoreB),
          scoreY: (p === 0 ? round.scoreB : log.playings[0].scoreB + round.scoreA)
        });
      });
    });
    return steps;
  }

  function pips(capacity) {
    var html = '<div class="pips">';
    for (var i = 0; i < engine.START_CAPACITY; i++) {
      html += '<span class="pip' + (i < capacity ? ' full' : '') + '"></span>';
    }
    return html + '</div>';
  }

  function bidChip(bid, valid, won, revealed) {
    if (!revealed) return '<span class="bid-chip">sealed bid</span>';
    if (bid === null || bid === undefined) return '<span class="bid-chip lost">pass</span>';
    var cls = !valid ? 'invalid' : won ? 'won' : 'lost';
    return '<span class="bid-chip ' + cls + '">bid ' + esc(bid) + (won ? ' ✓' : '') + '</span>';
  }

  function botPanel(bot, seatLabel, score, capacity, bid, valid, won, revealed) {
    return '<div class="seat-tag">' + esc(seatLabel) + '</div>' +
      '<h2>' + esc(bot.name) + '</h2><div class="tagline">' + esc(bot.tagline) + '</div>' +
      '<div class="big-score">' + score + '</div><div class="score-label">POINTS</div>' +
      bidChip(bid, valid, won, revealed) +
      '<div class="capacity">' + pips(capacity) +
      '<div class="capacity-num">capacity ' + capacity + ' / ' + engine.START_CAPACITY + '</div></div>';
  }

  function orderCard(log, step, stepIndex) {
    var total = engine.ORDERS_PER_PLAYING * 2;
    if (!step) {
      var first = log.orders[0];
      return '<div class="playing-tag">PLAYING 1 OF 2 · SEATS SWAP FOR PLAYING 2</div>' +
        '<h2>Order 1 of ' + total + '</h2><div class="boxes">' + '📦'.repeat(first.size) + '</div>' +
        '<div class="order-facts"><div><b>' + first.size + '</b><span>SIZE</span></div>' +
        '<div><b>' + first.ceiling + '</b><span>CEILING</span></div>' +
        '<div><b>' + engine.orderCost(first) + '</b><span>COST</span></div></div>' +
        '<div class="winner-banner">bids are sealed — press play</div>' +
        '<div class="progress"><i style="width:0%"></i></div>';
    }
    var round = step.round;
    var banner = step.winnerBot === null
      ? 'nobody wins this order'
      : '<span class="w' + step.winnerBot.toLowerCase() + '">' +
        esc(step.winnerBot === 'X' ? log.bots[0] : log.bots[1]) + ' wins +' + round.profit + '</span>';
    return '<div class="playing-tag">PLAYING ' + step.playing + ' OF 2' +
      (step.playing === 2 ? ' · SEATS SWAPPED' : '') + ' · SEAT A WINS TIES</div>' +
      '<h2>Order ' + stepIndex + ' of ' + total + '</h2>' +
      '<div class="boxes">' + '📦'.repeat(round.size) + '</div>' +
      '<div class="order-facts"><div><b>' + round.size + '</b><span>SIZE</span></div>' +
      '<div><b>' + round.ceiling + '</b><span>CEILING</span></div>' +
      '<div><b>' + round.cost + '</b><span>COST</span></div></div>' +
      '<div class="winner-banner">' + banner + '</div>' +
      '<div class="progress"><i style="width:' + (stepIndex / total * 100) + '%"></i></div>';
  }

  function renderDuelState(prefix, view) {
    var log = view.log, steps = view.steps, at = view.at;
    var step = at > 0 ? steps[at - 1] : null;
    var botX = view.botX, botY = view.botY;
    $(prefix + 'panel-x').innerHTML = botPanel(botX,
      'BOT X · SEAT ' + (step && step.playing === 2 ? 'B' : 'A'),
      step ? step.scoreX : 0, step ? step.capacityX : engine.START_CAPACITY,
      step ? step.bidX : null, step ? step.validX : false,
      !!step && step.winnerBot === 'X', !!step);
    $(prefix + 'panel-y').innerHTML = botPanel(botY,
      'BOT Y · SEAT ' + (step && step.playing === 2 ? 'A' : 'B'),
      step ? step.scoreY : 0, step ? step.capacityY : engine.START_CAPACITY,
      step ? step.bidY : null, step ? step.validY : false,
      !!step && step.winnerBot === 'Y', !!step);
    $(prefix + 'order-card').innerHTML = orderCard(log, step, at);
    var reason = $(prefix + 'reason');
    if (!step) {
      reason.innerHTML = 'Seed <b>' + esc(log.seed) + '</b> · log hash <b>' + log.hash +
        '</b> · ' + esc(botX.name) + ' vs ' + esc(botY.name) +
        ' — the same seed always replays this exact duel.';
    } else if (at === steps.length) {
      var verdict = log.winner === 'draw'
        ? 'Draw ' + log.totalX + '–' + log.totalY
        : esc(log.winner) + ' wins ' + log.totalX + '–' + log.totalY;
      reason.innerHTML = '🏆 <b>' + verdict + '</b> · seed <b>' + esc(log.seed) +
        '</b> · log hash <b>' + log.hash + '</b> · last order: ' + esc(step.round.reason);
    } else {
      reason.innerHTML = 'Order ' + at + ': ' + esc(step.round.reason) +
        ' · running score ' + step.scoreX + '–' + step.scoreY;
    }
  }

  function drawScoreChart(view) {
    var canvas = $('score-chart');
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height, pad = 26;
    ctx.clearRect(0, 0, W, H);
    var maxScore = 10;
    view.steps.forEach(function (s) { maxScore = Math.max(maxScore, s.scoreX, s.scoreY); });
    function x(i) { return pad + (W - pad - 8) * i / view.steps.length; }
    function y(v) { return H - 18 - (H - 36) * v / maxScore; }
    ctx.strokeStyle = '#2b3a4d'; ctx.beginPath();
    ctx.moveTo(pad, y(0)); ctx.lineTo(W - 8, y(0)); ctx.stroke();
    ctx.strokeStyle = '#93a5ba'; ctx.setLineDash([4, 4]); ctx.beginPath();
    ctx.moveTo(x(30), 8); ctx.lineTo(x(30), H - 18); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#93a5ba'; ctx.font = '11px system-ui';
    ctx.fillText('seats swap', x(30) + 4, 16);
    ctx.fillText(String(maxScore), 2, y(maxScore) + 4);
    [['scoreX', '#ffb02e'], ['scoreY', '#2dd4bf']].forEach(function (series) {
      ctx.strokeStyle = series[1]; ctx.lineWidth = 2.5; ctx.beginPath();
      ctx.moveTo(x(0), y(0));
      view.steps.forEach(function (s, i) { ctx.lineTo(x(i + 1), y(s[series[0]])); });
      ctx.stroke();
      var at = Math.max(0, view.at - 1);
      ctx.fillStyle = series[1];
      ctx.beginPath(); ctx.arc(x(view.at), y(view.at ? view.steps[at][series[0]] : 0), 4, 0, 7); ctx.fill();
    });
    ctx.lineWidth = 1;
  }

  function renderOrderStrip(view) {
    var html = '';
    view.steps.forEach(function (step, i) {
      var cls = 'order-cell' + (i === 30 ? ' swap' : '') +
        (step.winnerBot === 'X' ? ' won-x' : step.winnerBot === 'Y' ? ' won-y' : ' nobody') +
        (view.at === i + 1 ? ' now' : '');
      html += '<button class="' + cls + '" data-step="' + (i + 1) + '" title="Order ' + (i + 1) +
        ': ' + esc(step.round.reason) + '"><b>' + step.round.size + '📦</b>≤' +
        step.round.ceiling + '</button>';
    });
    $('order-strip').innerHTML = html;
    Array.prototype.forEach.call($('order-strip').children, function (cell) {
      cell.addEventListener('click', function () {
        arena.at = Number(cell.dataset.step); stopArena(); renderArena();
      });
    });
  }

  // ---- Arena screen state ----
  var arena = { log: null, steps: [], at: 0, timer: null, botX: null, botY: null };
  function newArenaDuel(atStep) {
    arena.botX = runnableBot($('arena-bot-x').value);
    arena.botY = runnableBot($('arena-bot-y').value);
    arena.log = engine.runDuel($('arena-seed').value || '42', arena.botX, arena.botY);
    arena.steps = flattenDuel(arena.log);
    arena.at = atStep || 0;
    $('badge-seed').textContent = arena.log.seed;
    $('badge-hash').textContent = arena.log.hash;
    renderArena();
  }
  function renderArena() {
    renderDuelState('arena-', arena);
    drawScoreChart(arena);
    renderOrderStrip(arena);
  }
  function stopArena() {
    if (arena.timer) { clearInterval(arena.timer); arena.timer = null; }
    $('arena-play').textContent = '▶ Play';
  }
  function toggleArenaPlay() {
    if (arena.timer) { stopArena(); return; }
    if (arena.at >= arena.steps.length) arena.at = 0;
    $('arena-play').textContent = '⏸ Pause';
    arena.timer = setInterval(function () {
      arena.at++;
      renderArena();
      if (arena.at >= arena.steps.length) stopArena();
    }, Number($('arena-speed').value));
  }

  // ---- Replay screen state ----
  var replay = { log: null, steps: [], at: 0, botX: null, botY: null };
  function openReplay(atStep) {
    replay.botX = runnableBot($('replay-bot-x').value);
    replay.botY = runnableBot($('replay-bot-y').value);
    replay.log = engine.runDuel($('replay-seed').value || '42', replay.botX, replay.botY);
    replay.steps = flattenDuel(replay.log);
    replay.at = atStep || 0;
    $('replay-seed-big').textContent = replay.log.seed;
    $('replay-hash-big').textContent = replay.log.hash;
    var log = replay.log;
    $('replay-verdict').textContent = log.winner === 'draw'
      ? 'Draw ' + log.totalX + '–' + log.totalY
      : log.winner + ' wins ' + log.totalX + '–' + log.totalY;
    renderReplay();
  }
  function renderReplay() {
    renderDuelState('replay-', replay);
    $('replay-scrub').value = replay.at;
    var rows = replay.steps.map(function (step, i) {
      var r = step.round;
      return '<tr class="' + (replay.at === i + 1 ? 'now' : '') + '">' +
        '<td>' + (i + 1) + '</td><td>P' + step.playing + '</td>' +
        '<td>' + r.size + '📦 ≤' + r.ceiling + ' (cost ' + r.cost + ')</td>' +
        '<td>' + (step.bidX === null ? 'pass' : step.bidX) + '</td>' +
        '<td>' + (step.bidY === null ? 'pass' : step.bidY) + '</td>' +
        '<td class="' + (step.winnerBot === 'X' ? 'wx' : step.winnerBot === 'Y' ? 'wy' : '') + '">' +
        (step.winnerBot ? step.winnerBot + ' +' + r.profit : 'nobody') + '</td>' +
        '<td>' + esc(r.reason) + '</td><td>' + step.scoreX + '–' + step.scoreY + '</td></tr>';
    }).join('');
    $('replay-table').innerHTML = '<table><tr><th>#</th><th>PLAYING</th><th>ORDER</th>' +
      '<th>BID X</th><th>BID Y</th><th>WINNER</th><th>WHY</th><th>SCORE</th></tr>' + rows + '</table>';
  }

  // ---- Leaderboard screen ----
  function parseSeeds(text) {
    return text.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function runLeague() {
    var seeds = parseSeeds($('league-seeds').value);
    var ids = bots.REFERENCE_BOTS.map(function (b) { return b.id; });
    var result = league.roundRobinLeague(ids, seeds.length ? seeds : ['42']);
    var medals = ['🥇', '🥈', '🥉'];
    $('league-table').innerHTML = '<table><tr><th>#</th><th>BOT</th><th>PLAYED</th>' +
      '<th>W</th><th>D</th><th>L</th><th>LEAGUE PTS</th><th>AVG SCORE / DUEL</th><th>STRATEGY</th></tr>' +
      result.rows.map(function (row, i) {
        var spec = bots.botById(row.id);
        return '<tr><td class="medal">' + (medals[i] || (i + 1)) + '</td><td><b>' + spec.name +
          '</b></td><td>' + row.played + '</td><td>' + row.wins + '</td><td>' + row.draws +
          '</td><td>' + row.losses + '</td><td><b>' + row.leaguePoints + '</b></td><td>' +
          row.averageScore.toFixed(1) + '</td><td class="muted">' + spec.tagline + '</td></tr>';
      }).join('') + '</table>';
    $('league-fixtures').innerHTML = '<table><tr><th>SEED</th><th>DUEL (BOTH SEAT ORDERS)</th>' +
      '<th>SCORE</th><th>LOG HASH</th></tr>' + result.fixtures.map(function (f) {
        return '<tr><td>' + esc(f.seed) + '</td><td>' + bots.botById(f.a).name + ' vs ' +
          bots.botById(f.b).name + '</td><td>' + f.scoreA + '–' + f.scoreB +
          '</td><td>' + f.hash + '</td></tr>';
      }).join('') + '</table>';
  }

  // ---- Version comparison screen ----
  function runCompare() {
    var botId = $('compare-bot').value;
    var opponents = bots.REFERENCE_BOTS.map(function (b) { return b.id; })
      .filter(function (id) { return id !== botId; }).slice(0, 3);
    var seeds = parseSeeds($('compare-seeds').value);
    var result = league.compareBotVersions(botId, opponents, seeds.length ? seeds : ['42']);
    var spec = bots.botById(botId);
    $('compare-summary').innerHTML =
      '<div class="card" style="margin-bottom:14px"><h3>' + spec.name +
      ' v1 → v2 · same 3 opponents · seeds ' + result.seeds.join(', ') + '</h3>' +
      '<p class="totals" style="font-size:26px;margin:0">v1 total <b>' + result.grandTotalX +
      '</b> → v2 total <b>' + result.grandTotalY + '</b> · <span class="' +
      (result.grandDelta >= 0 ? 'delta-up' : 'delta-down') + '">' +
      (result.grandDelta >= 0 ? '+' : '') + result.grandDelta + '</span></p></div>' +
      '<div class="compare-cards">' + result.perOpponent.map(function (row) {
        return '<div class="card compare-card"><h3>vs ' + bots.botById(row.opponent).name + '</h3>' +
          '<div class="totals">' + row.totalX + ' → ' + row.totalY + '</div>' +
          '<p class="muted">duels won v1 ' + row.winsX + ' · v2 ' + row.winsY +
          ' · delta <span class="' + (row.delta >= 0 ? 'delta-up' : 'delta-down') + '">' +
          (row.delta >= 0 ? '+' : '') + row.delta + '</span> · ' +
          row.changed.length + ' orders changed</p></div>';
      }).join('') + '</div>';
    var changed = [];
    result.perOpponent.forEach(function (row) { changed = changed.concat(row.changed); });
    $('compare-changed').innerHTML = changed.length
      ? '<table><tr><th>SEED</th><th>OPPONENT</th><th>PLAYING</th><th>ORDER</th>' +
        '<th>v1 BID → RESULT</th><th>v2 BID → RESULT</th></tr>' + changed.slice(0, 40).map(function (c) {
          return '<tr><td>' + esc(c.seed) + '</td><td>' + bots.botById(c.opponent).name +
            '</td><td>P' + c.playing + '</td><td>#' + c.order + ' · ' + c.size + '📦 ≤' + c.ceiling +
            '</td><td>' + (c.bidX === null ? 'pass' : c.bidX) + ' → ' + c.versionX +
            '</td><td>' + (c.bidY === null ? 'pass' : c.bidY) + ' → ' + c.versionY + '</td></tr>';
        }).join('') + '</table>'
      : '<p class="muted">No order changed hands between versions on these seeds.</p>';
  }

  // ---- Developer screen: custom bot + log export/import ----
  function addCustomBot() {
    var name = $('custom-name').value.trim() || 'MyBot';
    var bot = bots.buildCustomBot(name, {
      margin: Number($('custom-margin').value) || 3,
      reserve: Number($('custom-reserve').value) || 0,
      minHeadroom: Number($('custom-headroom').value) || 1
    });
    customBots[bot.id] = bot;
    fillBotSelect($('arena-bot-x'), bot.id);
    fillBotSelect($('arena-bot-y'), $('arena-bot-y').value || 'taktik@v1');
    $('custom-note').textContent = bot.name + ' added — it is now Bot X in the arena.';
    newArenaDuel(0);
  }
  function exportLog() {
    $('log-text').value = logTools.exportDuelLogJson(arena.log);
    $('log-status').textContent = 'Exported seed ' + arena.log.seed + ' · hash ' + arena.log.hash;
  }
  function downloadLog() {
    if (!$('log-text').value) exportLog();
    var blob = new Blob([$('log-text').value], { type: 'application/json' });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'botarena-seed-' + arena.log.seed + '-' + arena.log.hash + '.json';
    link.click();
    URL.revokeObjectURL(link.href);
  }
  function importLog() {
    var result = logTools.importDuelLogJson($('log-text').value);
    if (!result.ok) {
      $('log-status').innerHTML = '❌ Import rejected: ' + esc(result.errors.join('; '));
      return;
    }
    $('log-status').innerHTML = '✅ Import verified' +
      (result.replayVerified ? ' — replaying seed + bots reproduced hash ' + result.log.hash : '') +
      '. Opening it in Replay.';
    $('replay-seed').value = result.log.seed;
    if (bots.botById(result.log.bots[0].split('@')[0])) {
      $('replay-bot-x').value = result.log.bots[0];
      $('replay-bot-y').value = result.log.bots[1];
    }
    openReplay(60);
    showScreen('replay');
  }

  // ---- Tabs, wiring, shot staging ----
  function showScreen(name) {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
      tab.classList.toggle('active', tab.dataset.screen === name);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (screen) {
      screen.classList.toggle('active', screen.id === 'screen-' + name);
    });
  }

  function init() {
    fillBotSelect($('arena-bot-x'), 'taktik@v2');
    fillBotSelect($('arena-bot-y'), 'sniper@v2');
    fillBotSelect($('replay-bot-x'), 'taktik@v2');
    fillBotSelect($('replay-bot-y'), 'sniper@v2');
    var compareSelect = $('compare-bot');
    bots.REFERENCE_BOTS.forEach(function (spec) {
      var option = document.createElement('option');
      option.value = spec.id; option.textContent = spec.name + ' — ' + spec.tagline;
      compareSelect.appendChild(option);
    });
    compareSelect.value = 'taktik';

    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
      tab.addEventListener('click', function () { showScreen(tab.dataset.screen); });
    });
    $('arena-new').addEventListener('click', function () { stopArena(); newArenaDuel(0); });
    $('arena-play').addEventListener('click', toggleArenaPlay);
    $('arena-step').addEventListener('click', function () {
      stopArena(); arena.at = Math.min(arena.steps.length, arena.at + 1); renderArena();
    });
    $('arena-back').addEventListener('click', function () {
      stopArena(); arena.at = Math.max(0, arena.at - 1); renderArena();
    });
    $('replay-open').addEventListener('click', function () { openReplay(0); });
    $('replay-step').addEventListener('click', function () {
      replay.at = Math.min(replay.steps.length, replay.at + 1); renderReplay();
    });
    $('replay-back').addEventListener('click', function () {
      replay.at = Math.max(0, replay.at - 1); renderReplay();
    });
    $('replay-scrub').addEventListener('input', function () {
      replay.at = Number($('replay-scrub').value); renderReplay();
    });
    $('league-run').addEventListener('click', runLeague);
    $('compare-run').addEventListener('click', runCompare);
    $('custom-add').addEventListener('click', addCustomBot);
    $('log-export').addEventListener('click', exportLog);
    $('log-download').addEventListener('click', downloadLog);
    $('log-import').addEventListener('click', importLog);

    newArenaDuel(0);
    openReplay(0);
    runLeague();
    runCompare();

    // Screenshot staging: ?shot=arena|replay|league|compare&seed=42
    var params = new URLSearchParams(location.search);
    var shot = params.get('shot');
    if (params.get('seed')) {
      $('arena-seed').value = params.get('seed');
      $('replay-seed').value = params.get('seed');
    }
    if (shot === 'arena') { showScreen('arena'); newArenaDuel(23); }
    else if (shot === 'replay') { showScreen('replay'); openReplay(37); }
    else if (shot === 'league') { showScreen('leaderboard'); runLeague(); }
    else if (shot === 'compare') { showScreen('compare'); runCompare(); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
