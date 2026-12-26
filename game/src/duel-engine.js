// BotArena duel engine: deterministic sealed-bid delivery duels.
// Rules, exactly as briefed: 30 orders (size 1-5, ceiling 8-28), each bot
// starts each playing with 24 capacity, cost is 3 points per capacity unit,
// a valid bid is an integer above cost and not above the ceiling from a bot
// with enough capacity, the lowest valid bid wins (seat A wins ties), the
// winner spends the capacity and earns bid minus cost, the same order
// sequence is played twice with seats swapped, higher total wins, equal
// totals draw. No Math.random, no clock: seed in, identical log out.
(function (global) {
  'use strict';

  var ORDERS_PER_PLAYING = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;
  var TIE_SEAT = 'A'; // fixed seat priority on equal bids, shown in the UI

  // mulberry32: small deterministic PRNG, same stream on every machine.
  function seededRandom(seedNumber) {
    var state = seedNumber >>> 0;
    return function nextRandom() {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Any seed text ("42", "finals-night") folds to one stable 32-bit number.
  function seedToNumber(seed) {
    var text = String(seed);
    var hash = 2166136261;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  // The 30 delivery orders a seed deals: size 1-5, ceiling 8-28 points.
  // Some orders (size 5, ceiling 8) admit no bid above cost at all; those
  // go to nobody, which the log says out loud.
  function seededOrders(seed) {
    var random = seededRandom(seedToNumber('orders:' + seed));
    var orders = [];
    for (var i = 0; i < ORDERS_PER_PLAYING; i++) {
      orders.push({
        size: 1 + Math.floor(random() * 5),
        ceiling: 8 + Math.floor(random() * 21)
      });
    }
    return orders;
  }

  function orderCost(order) { return COST_PER_UNIT * order.size; }

  // Why a bid counts or not. Illegal bids (at/below cost, over the ceiling,
  // not an integer, more capacity than the bot has) are treated as a pass
  // and the reason is kept in the log, never silently dropped.
  function validateBid(bid, order, capacityLeft) {
    if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
    if (typeof bid !== 'number' || !isFinite(bid) || Math.floor(bid) !== bid) {
      return { valid: false, reason: 'not an integer bid, counted as a pass' };
    }
    if (order.size > capacityLeft) {
      return { valid: false, reason: 'needs ' + order.size + ' capacity, only ' + capacityLeft + ' left' };
    }
    if (bid <= orderCost(order)) {
      return { valid: false, reason: 'bid ' + bid + ' is not above cost ' + orderCost(order) };
    }
    if (bid > order.ceiling) {
      return { valid: false, reason: 'bid ' + bid + ' is over the ceiling ' + order.ceiling };
    }
    return { valid: true, reason: 'valid' };
  }

  // One order, both sealed bids in, winner and the plain-words reason out.
  function resolveOrder(order, bidA, bidB, capacityA, capacityB) {
    var checkA = validateBid(bidA, order, capacityA);
    var checkB = validateBid(bidB, order, capacityB);
    var winner = null;
    var reason;
    if (checkA.valid && checkB.valid) {
      if (bidA < bidB) { winner = 'A'; reason = 'A bid lower (' + bidA + ' < ' + bidB + ')'; }
      else if (bidB < bidA) { winner = 'B'; reason = 'B bid lower (' + bidB + ' < ' + bidA + ')'; }
      else { winner = TIE_SEAT; reason = 'equal bids ' + bidA + ', seat ' + TIE_SEAT + ' priority decides'; }
    } else if (checkA.valid) {
      winner = 'A'; reason = 'only A bid validly (B: ' + checkB.reason + ')';
    } else if (checkB.valid) {
      winner = 'B'; reason = 'only B bid validly (A: ' + checkA.reason + ')';
    } else {
      reason = 'no valid bid (A: ' + checkA.reason + '; B: ' + checkB.reason + '), order goes to nobody';
    }
    var winningBid = winner === 'A' ? bidA : winner === 'B' ? bidB : null;
    return {
      winner: winner,
      reason: reason,
      validA: checkA.valid,
      validB: checkB.valid,
      profit: winner ? winningBid - orderCost(order) : 0
    };
  }

  // The visible state a bot receives: this order, its own capacity and
  // score, orders left, its seat, and the revealed past of this playing.
  // It never sees the opponent's capacity or the hidden bid.
  function visibleState(order, index, seat, capacityLeft, score, history, random) {
    return {
      orderIndex: index,
      ordersLeft: ORDERS_PER_PLAYING - index,
      order: { size: order.size, ceiling: order.ceiling },
      cost: orderCost(order),
      capacityLeft: capacityLeft,
      score: score,
      seat: seat,
      history: history,
      random: random
    };
  }

  function safeBid(bot, state) {
    try {
      var bid = bot.bid(state);
      return bid === undefined ? null : bid;
    } catch (err) {
      return null; // a crashing bot passes; the duel never crashes with it
    }
  }

  // One playing of the sequence: seatBotA in seat A, seatBotB in seat B,
  // both reset to 24 capacity. Returns every round, fully explained.
  function runPlaying(seed, orders, playingNumber, seatBotA, seatBotB) {
    var capacity = { A: START_CAPACITY, B: START_CAPACITY };
    var score = { A: 0, B: 0 };
    var history = [];
    var rounds = [];
    var randomA = seededRandom(seedToNumber('bot:' + seed + ':' + playingNumber + ':' + seatBotA.id));
    var randomB = seededRandom(seedToNumber('bot:' + seed + ':' + playingNumber + ':' + seatBotB.id));
    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var bidA = safeBid(seatBotA, visibleState(order, i, 'A', capacity.A, score.A, history.slice(), randomA));
      var bidB = safeBid(seatBotB, visibleState(order, i, 'B', capacity.B, score.B, history.slice(), randomB));
      var outcome = resolveOrder(order, bidA, bidB, capacity.A, capacity.B);
      if (outcome.winner) {
        capacity[outcome.winner] -= order.size;
        score[outcome.winner] += outcome.profit;
      }
      var round = {
        order: i + 1,
        size: order.size,
        ceiling: order.ceiling,
        cost: orderCost(order),
        bidA: bidA, bidB: bidB,
        validA: outcome.validA, validB: outcome.validB,
        winner: outcome.winner,
        profit: outcome.profit,
        reason: outcome.reason,
        capacityA: capacity.A, capacityB: capacity.B,
        scoreA: score.A, scoreB: score.B
      };
      rounds.push(round);
      history.push(round);
    }
    return {
      playing: playingNumber,
      seatA: seatBotA.id,
      seatB: seatBotB.id,
      rounds: rounds,
      scoreA: score.A,
      scoreB: score.B
    };
  }

  // Short stable hash of the canonical log text (cyrb53, hex). Shown big on
  // the arena and replay screens so two runs can be compared at a glance.
  function duelLogHash(logWithoutHash) {
    var text = JSON.stringify(logWithoutHash);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var hex = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
    return hex.slice(0, 12);
  }

  // A full duel: same 30 orders twice, seats swapped, capacity reset.
  // botX starts in seat A; totals add both playings per bot, not per seat.
  function runDuel(seed, botX, botY) {
    var orders = seededOrders(seed);
    var first = runPlaying(seed, orders, 1, botX, botY);
    var second = runPlaying(seed, orders, 2, botY, botX);
    var totalX = first.scoreA + second.scoreB;
    var totalY = first.scoreB + second.scoreA;
    var log = {
      app: 'BotArena',
      logVersion: 1,
      seed: String(seed),
      rules: {
        ordersPerPlaying: ORDERS_PER_PLAYING,
        startCapacity: START_CAPACITY,
        costPerUnit: COST_PER_UNIT,
        tieSeat: TIE_SEAT
      },
      bots: [botX.id, botY.id],
      orders: orders,
      playings: [first, second],
      totalX: totalX,
      totalY: totalY,
      totals: {},
      winner: totalX > totalY ? botX.id : totalY > totalX ? botY.id : 'draw'
    };
    log.totals[botX.id] = totalX;
    log.totals[botY.id] = totalY;
    log.hash = duelLogHash(log);
    return log;
  }

  global.BotArenaEngine = {
    ORDERS_PER_PLAYING: ORDERS_PER_PLAYING,
    START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT,
    TIE_SEAT: TIE_SEAT,
    seededRandom: seededRandom,
    seedToNumber: seedToNumber,
    seededOrders: seededOrders,
    orderCost: orderCost,
    validateBid: validateBid,
    resolveOrder: resolveOrder,
    runPlaying: runPlaying,
    runDuel: runDuel,
    duelLogHash: duelLogHash
  };
})(typeof window !== 'undefined' ? window : globalThis);
