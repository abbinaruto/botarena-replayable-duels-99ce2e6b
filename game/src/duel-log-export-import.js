// BotArena duel log export/import: a full duel as JSON, and an importer
// that validates the shape, recomputes the hash, and replays the seed
// through the engine to prove the log is the duel it claims to be.
(function (global) {
  'use strict';
  var engine = global.BotArenaEngine;
  var bots = global.BotArenaBots;

  function exportDuelLogJson(log) {
    return JSON.stringify(log, null, 2);
  }

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  // Shape checks with plain-words errors: a developer pasting a broken or
  // foreign log learns exactly which field is wrong, not just "invalid".
  function validateDuelLog(log) {
    var errors = [];
    if (!isPlainObject(log)) return ['the log is not a JSON object'];
    if (log.app !== 'BotArena') errors.push('app must be "BotArena"');
    if (log.logVersion !== 1) errors.push('logVersion must be 1');
    if (typeof log.seed !== 'string' || !log.seed) errors.push('seed must be a non-empty string');
    if (!Array.isArray(log.bots) || log.bots.length !== 2) errors.push('bots must list exactly two bot ids');
    if (!Array.isArray(log.orders) || log.orders.length !== engine.ORDERS_PER_PLAYING) {
      errors.push('orders must hold exactly ' + engine.ORDERS_PER_PLAYING + ' orders');
    } else {
      log.orders.forEach(function (order, i) {
        if (!isPlainObject(order) || order.size < 1 || order.size > 5 ||
            order.ceiling < 8 || order.ceiling > 28) {
          errors.push('order ' + (i + 1) + ' is outside size 1-5 / ceiling 8-28');
        }
      });
    }
    if (!Array.isArray(log.playings) || log.playings.length !== 2) {
      errors.push('playings must hold the two seat-swapped playings');
    } else {
      log.playings.forEach(function (playing, p) {
        if (!isPlainObject(playing) || !Array.isArray(playing.rounds) ||
            playing.rounds.length !== engine.ORDERS_PER_PLAYING) {
          errors.push('playing ' + (p + 1) + ' must hold ' + engine.ORDERS_PER_PLAYING + ' rounds');
        }
      });
    }
    if (typeof log.hash !== 'string' || !log.hash) errors.push('hash is missing');
    return errors;
  }

  function hashOfLog(log) {
    var copy = {};
    Object.keys(log).forEach(function (key) { if (key !== 'hash') copy[key] = log[key]; });
    return engine.duelLogHash(copy);
  }

  // Import: parse, validate, check the hash, then re-run the duel from its
  // seed and bots (when both are built-in) and demand the same hash back.
  function importDuelLogJson(text) {
    var log;
    try { log = JSON.parse(text); }
    catch (err) { return { ok: false, errors: ['not valid JSON: ' + err.message] }; }
    var errors = validateDuelLog(log);
    if (errors.length) return { ok: false, errors: errors };
    if (hashOfLog(log) !== log.hash) {
      return { ok: false, errors: ['hash mismatch: the log was edited after the duel'] };
    }
    var replayed = null;
    var parts = log.bots.map(function (id) { return String(id).split('@'); });
    if (parts.every(function (p) { return bots.botById(p[0]); })) {
      replayed = engine.runDuel(log.seed,
        bots.buildBot(parts[0][0], parts[0][1] || 'v1'),
        bots.buildBot(parts[1][0], parts[1][1] || 'v1'));
      if (replayed.hash !== log.hash) {
        return { ok: false, errors: ['replay mismatch: seed + bots do not reproduce this log'] };
      }
    }
    return { ok: true, log: log, replayVerified: !!replayed };
  }

  global.BotArenaLog = {
    exportDuelLogJson: exportDuelLogJson,
    validateDuelLog: validateDuelLog,
    importDuelLogJson: importDuelLogJson
  };
})(typeof window !== 'undefined' ? window : globalThis);
