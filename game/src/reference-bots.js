// BotArena reference bots: six deterministic strategies shipped with the
// app. A bot is one function: bid(visibleState) -> integer bid or null to
// pass. Each bot also carries a v1 and a v2 parameter set, so the version
// comparison screen can run "my bot before vs after" on identical seeds.
(function (global) {
  'use strict';

  function clampBid(state, margin) {
    var bid = state.cost + Math.max(1, Math.round(margin));
    if (state.order.size > state.capacityLeft) return null;
    if (bid > state.order.ceiling) return null; // never bid over the ceiling
    return bid;
  }

  // Sprint: bids cost+1 to win volume, spends capacity fast.
  function makeSprint(params) {
    return function sprintBid(state) { return clampBid(state, params.margin); };
  }

  // Marge: bids at (or near) the ceiling, margin first, wins rarely, big.
  function makeMarge(params) {
    return function margeBid(state) {
      if (state.order.size > state.capacityLeft) return null;
      var bid = state.order.ceiling - params.shave;
      return bid > state.cost ? bid : null;
    };
  }

  // Taktik: margin follows scarcity. Capacity per remaining order decides:
  // plenty of capacity -> bid low and take work; scarce -> charge for it.
  function makeTaktik(params) {
    return function taktikBid(state) {
      var roomPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
      var margin = roomPerOrder >= params.roomy
        ? params.lowMargin
        : roomPerOrder >= params.tight ? params.midMargin : params.highMargin;
      if (state.ordersLeft <= params.endgameOrders && state.capacityLeft >= state.order.size) {
        margin = Math.min(margin, params.endgameMargin); // unused capacity scores nothing
      }
      return clampBid(state, margin);
    };
  }

  // Zufall-fix: seeded pseudo-random margin. "Fix" because the engine hands
  // it a seeded random stream: same seed, same bids, every replay.
  function makeZufallFix(params) {
    return function zufallFixBid(state) {
      var headroom = state.order.ceiling - state.cost;
      if (headroom < 1 || state.order.size > state.capacityLeft) return null;
      var margin = 1 + Math.floor(state.random() * Math.max(1, Math.floor(headroom * params.spread)));
      return clampBid(state, margin);
    };
  }

  // Sniper: passes thin orders, pounces only where the ceiling leaves real
  // margin, loosens late so capacity is not left on the table.
  function makeSniper(params) {
    return function sniperBid(state) {
      var headroom = state.order.ceiling - state.cost;
      var bar = state.ordersLeft <= params.endgameOrders ? params.lateBar : params.bar;
      if (headroom < bar) return null;
      return clampBid(state, params.margin);
    };
  }

  // Ledger: reads the revealed past. It bids just under the margin the
  // opponent has actually been winning with, and falls back to a plain
  // margin while the ledger is still empty.
  function makeLedger(params) {
    return function ledgerBid(state) {
      var rivalMargins = [];
      for (var i = 0; i < state.history.length; i++) {
        var round = state.history[i];
        var rivalWon = (state.seat === 'A' && round.winner === 'B') ||
                       (state.seat === 'B' && round.winner === 'A');
        if (rivalWon) rivalMargins.push(round.profit);
      }
      if (!rivalMargins.length) return clampBid(state, params.openingMargin);
      rivalMargins.sort(function (a, b) { return a - b; });
      var typical = rivalMargins[Math.floor(rivalMargins.length / 2)];
      return clampBid(state, Math.max(1, typical - params.undercut));
    };
  }

  var BOT_FACTORIES = {
    sprint: makeSprint, marge: makeMarge, taktik: makeTaktik,
    'zufall-fix': makeZufallFix, sniper: makeSniper, ledger: makeLedger
  };

  // id, display name, one-line strategy, and the two shipped versions.
  var REFERENCE_BOTS = [
    { id: 'sprint', name: 'Sprint', tagline: 'cost+1, win the volume, spend capacity fast',
      versions: { v1: { margin: 1 }, v2: { margin: 2 } } },
    { id: 'marge', name: 'Marge', tagline: 'bids the ceiling, margin over volume',
      versions: { v1: { shave: 3 }, v2: { shave: 0 } } },
    { id: 'taktik', name: 'Taktik', tagline: 'margin follows capacity per order left',
      versions: {
        v1: { roomy: 1.6, tight: 0.9, lowMargin: 1, midMargin: 4, highMargin: 8, endgameOrders: 5, endgameMargin: 2 },
        v2: { roomy: 1.6, tight: 0.9, lowMargin: 2, midMargin: 5, highMargin: 9, endgameOrders: 5, endgameMargin: 2 }
      } },
    { id: 'zufall-fix', name: 'Zufall-fix', tagline: 'seeded pseudo-random margin, replayable',
      versions: { v1: { spread: 0.55 }, v2: { spread: 1.0 } } },
    { id: 'sniper', name: 'Sniper', tagline: 'passes thin orders, pounces on fat ceilings',
      versions: {
        v1: { bar: 9, lateBar: 3, margin: 3, endgameOrders: 6 },
        v2: { bar: 9, lateBar: 3, margin: 5, endgameOrders: 6 }
      } },
    { id: 'ledger', name: 'Ledger', tagline: 'undercuts the margin the rival keeps winning with',
      versions: { v1: { openingMargin: 4, undercut: 1 }, v2: { openingMargin: 8, undercut: 0 } } }
  ];

  function botById(id) {
    for (var i = 0; i < REFERENCE_BOTS.length; i++) {
      if (REFERENCE_BOTS[i].id === id) return REFERENCE_BOTS[i];
    }
    return null;
  }

  // Build a runnable bot {id, name, bid} from a reference bot + version.
  // The id carries the version ("taktik@v2") so logs name exactly what ran.
  function buildBot(id, version) {
    var spec = botById(id);
    if (!spec) throw new Error('unknown bot: ' + id);
    var v = version || 'v1';
    return {
      id: id + '@' + v,
      baseId: id,
      version: v,
      name: spec.name + ' ' + v,
      tagline: spec.tagline,
      bid: BOT_FACTORIES[id](spec.versions[v])
    };
  }

  // A developer's own bot from three knobs, no code pasting needed: base
  // margin, a capacity guard (keep this many units in reserve until the
  // endgame), and the thinnest headroom worth bidding on.
  function buildCustomBot(name, knobs) {
    return {
      id: 'custom:' + name,
      baseId: 'custom',
      version: 'custom',
      name: name,
      tagline: 'your bot: margin ' + knobs.margin + ', reserve ' + knobs.reserve +
               ', min headroom ' + knobs.minHeadroom,
      bid: function customBid(state) {
        if (state.order.ceiling - state.cost < knobs.minHeadroom) return null;
        if (state.ordersLeft > 5 && state.capacityLeft - state.order.size < knobs.reserve) return null;
        return clampBid(state, knobs.margin);
      }
    };
  }

  global.BotArenaBots = {
    REFERENCE_BOTS: REFERENCE_BOTS,
    botById: botById,
    buildBot: buildBot,
    buildCustomBot: buildCustomBot
  };
})(typeof window !== 'undefined' ? window : globalThis);
