/* ==========================================================================
   gift v2 — 纯逻辑层
   全部是纯函数（随机数由外部注入），浏览器和 node 测试共用。
   规则全部集中在 CONFIG，改数值只改这里。
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.GiftLogic = factory(root.GiftData);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Data) {
  'use strict';

  var SCHEMA_VERSION = 2;

  var CONFIG = {
    dailyHearts: 3,           // 每天自动领的爱心
    drawCost: 1,              // 抽一次：爱心
    starCost: 10,             // 抽一次：星星
    cooldownMs: 500,          // 两次有效抚摸的最小间隔
    tiredCooldownMs: 1000,    // 精力 < 20 时的冷却
    petStartNeed: 4,          // 当天第一枚爱心需要的点击数
    petMaxNeed: 20,           // 门槛上限：之后每一枚都要 20 次
    petMoodPerTap: 1.2,       // 每次有效点击加的心情

    sleepStartHour: 0,
    sleepEndHour: 7,

    pity: { green: 4, blue: 8, purple: 30 },

    init: { fullness: 72, clean: 78, energy: 66, mood: 60 },
    decay: { fullness: 2.4, clean: 1.2, energy: 1.8, mood: 1.6 },
    minCat: { fullness: 10, clean: 10, energy: 10, mood: 12 },
    decayCapHours: 168,

    dirtyAt: 30,              // 清洁低于此值，摸她会躲
    hungryAt: 25,             // 饱食低于此值，亲密度收益减半
    tiredAt: 20,              // 精力低于此值，冷却加倍
    sadAt: 25,                // 心情低于此值，表情变伤心

    moodBonusAt: 85,          // 心情达到这个值时，当天额外给爱心
    moodBonusHearts: 2,

    eventIntervalMs: 2 * 3600 * 1000,
    eventMaxCatchup: 3
  };

  /* ------------------------------------------------------------ 时间工具 */

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function localDateKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  // 2026年11月29日 14:05
  function formatDateTime(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  // 11月29日 14:05
  function formatShort(ms) {
    var d = new Date(ms);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function hourOf(ms) { return new Date(ms).getHours(); }

  function isSleeping(nowMs) {
    var h = hourOf(nowMs);
    return h >= CONFIG.sleepStartHour && h < CONFIG.sleepEndHour;
  }

  // 接星星只在 18:00 – 次日 05:59
  function inStarWindow(nowMs) {
    var h = hourOf(nowMs);
    return h >= 18 || h < 6;
  }

  function num(v, fallback) {
    return (typeof v === 'number' && isFinite(v)) ? v : fallback;
  }
  function int(v, fallback) {
    return Math.max(0, Math.floor(num(v, fallback)));
  }
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }
  function round1(v) { return Math.round(v * 10) / 10; }

  /* ------------------------------------------------------------ 初始状态 */

  function defaultDaily(key) {
    return {
      date: key || '',
      games: 0,
      eventsFired: 0,
      petMoodGain: 0,
      moodBonus: false,
      visits: 0,
      giftsSent: 0,
      mailAttachments: 0
    };
  }

  function defaultState(nowMs) {
    return {
      schemaVersion: SCHEMA_VERSION,
      catName: '',
      createdAtMs: nowMs,
      hearts: 0,
      stars: 0,
      lastDailyGrantDate: '',
      pet: { progress: 0, need: CONFIG.petStartNeed, lastEffectiveClickMs: 0 },
      cat: {
        fullness: CONFIG.init.fullness,
        clean: CONFIG.init.clean,
        energy: CONFIG.init.energy,
        mood: CONFIG.init.mood,
        lastDecayMs: nowMs
      },
      pity: { green: 0, blue: 0, purple: 0 },
      totalDraws: 0,
      items: [],
      commands: [],
      daily: defaultDaily(''),
      event: { lastRollMs: nowMs },
      net: { playerId: '', token: '', nick: '', serverUrl: '', lastSyncMs: 0, lastError: '', lastErrorMs: 0 },
      friends: [],
      friendRequests: [],
      messages: [],
      inboxCursor: 0,
      seenEventIds: [],
      settings: { sound: true, haptics: true, appearance: 'default' }
    };
  }

  /* ------------------------------------------------------------ 存档迁移 */
  // v2 起不再兼容旧档：schemaVersion < 2 一律重置。字段仍然逐个兜底。

  function migrate(raw, nowMs) {
    var s = raw && typeof raw === 'object' ? raw : null;
    if (!s || num(s.schemaVersion, 0) < 2) {
      return defaultState(nowMs);
    }
    var base = defaultState(nowMs);

    s.schemaVersion = SCHEMA_VERSION;
    s.catName = typeof s.catName === 'string' ? s.catName : '';
    s.createdAtMs = num(s.createdAtMs, nowMs);
    s.hearts = int(s.hearts, 0);
    s.stars = int(s.stars, 0);
    s.lastDailyGrantDate = typeof s.lastDailyGrantDate === 'string' ? s.lastDailyGrantDate : '';
    s.totalDraws = int(s.totalDraws, 0);

    var p = s.pet && typeof s.pet === 'object' ? s.pet : {};
    s.pet = {
      progress: Math.max(0, round1(num(p.progress, 0))),
      need: clamp(int(p.need, CONFIG.petStartNeed), 1, CONFIG.petMaxNeed),
      lastEffectiveClickMs: num(p.lastEffectiveClickMs, 0)
    };

    var c = s.cat && typeof s.cat === 'object' ? s.cat : {};
    s.cat = {
      fullness: clamp(Math.round(num(c.fullness, CONFIG.init.fullness)), 0, 100),
      clean: clamp(Math.round(num(c.clean, CONFIG.init.clean)), 0, 100),
      energy: clamp(Math.round(num(c.energy, CONFIG.init.energy)), 0, 100),
      mood: clamp(Math.round(num(c.mood, CONFIG.init.mood)), 0, 100),
      lastDecayMs: num(c.lastDecayMs, nowMs)
    };

    var pit = s.pity && typeof s.pity === 'object' ? s.pity : {};
    s.pity = {
      green: int(pit.green, 0),
      blue: int(pit.blue, 0),
      purple: int(pit.purple, 0)
    };

    var st = s.settings && typeof s.settings === 'object' ? s.settings : {};
    s.settings = {
      sound: st.sound !== false,
      haptics: st.haptics !== false,
      appearance: typeof st.appearance === 'string' ? st.appearance : 'default'
    };

    var items = Array.isArray(s.items) ? s.items : [];
    var kept = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || typeof it !== 'object' || !Data.prizeById(it.prizeId)) continue;
      var from = it.from && typeof it.from === 'object' ? it.from : { kind: 'draw', id: '', name: '' };
      kept.push({
        uid: typeof it.uid === 'string' ? it.uid : ('legacy-' + i),
        prizeId: it.prizeId,
        timeMs: num(it.timeMs, nowMs),
        used: it.used === true,
        from: {
          kind: typeof from.kind === 'string' ? from.kind : 'draw',
          id: typeof from.id === 'string' ? from.id : '',
          name: typeof from.name === 'string' ? from.name : ''
        }
      });
    }
    s.items = kept;

    var cmds = Array.isArray(s.commands) ? s.commands : [];
    var keptCmds = [];
    for (var k = 0; k < cmds.length; k++) {
      var cm = cmds[k];
      if (!cm || typeof cm !== 'object') continue;
      var rk = ['white', 'green', 'blue', 'purple'][Data.rarityById(cm.rarity).rank];
      if (cm.kind !== 'force' && cm.kind !== 'delay') continue;
      var left = int(cm.left, 0);
      if (left <= 0) continue;
      keptCmds.push({
        id: typeof cm.id === 'string' ? cm.id : ('c' + k),
        kind: cm.kind,
        rarity: rk,
        left: Math.min(left, 200)
      });
    }
    s.commands = keptCmds;

    var d = s.daily && typeof s.daily === 'object' ? s.daily : {};
    var dd = defaultDaily(typeof d.date === 'string' ? d.date : '');
    dd.games = int(d.games, 0);
    dd.eventsFired = int(d.eventsFired, 0);
    dd.petMoodGain = int(d.petMoodGain, 0);
    dd.moodBonus = d.moodBonus === true;
    dd.visits = int(d.visits, 0);
    dd.giftsSent = int(d.giftsSent, 0);
    dd.mailAttachments = int(d.mailAttachments, 0);
    s.daily = dd;

    var ev = s.event && typeof s.event === 'object' ? s.event : {};
    s.event = { lastRollMs: num(ev.lastRollMs, nowMs) };

    var net = s.net && typeof s.net === 'object' ? s.net : {};
    s.net = {
      playerId: typeof net.playerId === 'string' ? net.playerId : '',
      token: typeof net.token === 'string' ? net.token : '',
      nick: typeof net.nick === 'string' ? net.nick : '',
      serverUrl: typeof net.serverUrl === 'string' ? net.serverUrl : '',
      lastSyncMs: num(net.lastSyncMs, 0),
      lastError: typeof net.lastError === 'string' ? net.lastError : '',
      lastErrorMs: num(net.lastErrorMs, 0)
    };

    s.friends = Array.isArray(s.friends) ? s.friends.filter(function (f) {
      return f && typeof f === 'object' && typeof f.id === 'string' && f.id;
    }).slice(0, 99) : [];

    s.friendRequests = Array.isArray(s.friendRequests) ? s.friendRequests.filter(function (f) {
      return f && typeof f === 'object' && typeof f.id === 'string' && f.id;
    }).slice(0, 20) : [];
    s.messages = Array.isArray(s.messages) ? s.messages.filter(function (m) {
      return m && typeof m === 'object' && typeof m.text === 'string';
    }).slice(0, 100) : [];

    s.inboxCursor = int(s.inboxCursor, 0);
    s.seenEventIds = Array.isArray(s.seenEventIds) ? s.seenEventIds.filter(function (x) {
      return typeof x === 'string';
    }).slice(0, 200) : [];

    if (!s.cat || typeof s.cat.lastDecayMs !== 'number') s.cat = base.cat;
    return s;
  }

  /* ------------------------------------------------------------ 属性 */

  var ATTRS = ['fullness', 'clean', 'energy', 'mood'];

  // 按真实时间衰减。离线也衰减，单次最多算 7 天。
  function decayCat(state, nowMs, opts) {
    opts = opts || {};
    var capHours = num(opts.capHours, CONFIG.decayCapHours);
    var last = num(state.cat.lastDecayMs, nowMs);
    var hours = (nowMs - last) / 3600000;
    if (!(hours > 0)) {
      state.cat.lastDecayMs = nowMs;
      return { hours: 0, applied: false };
    }
    var applied = Math.min(hours, capHours);
    for (var i = 0; i < ATTRS.length; i++) {
      var k = ATTRS[i];
      var drop = CONFIG.decay[k] * applied;
      var next = state.cat[k] - drop;
      state.cat[k] = Math.max(CONFIG.minCat[k], Math.round(next));
    }
    state.cat.lastDecayMs = nowMs;
    return { hours: applied, applied: true };
  }

  function addAttr(state, key, amount) {
    if (ATTRS.indexOf(key) < 0) return 0;
    var before = state.cat[key];
    state.cat[key] = clamp(Math.round(before + amount), 0, 100);
    return state.cat[key] - before;
  }

  function moodFlags(state) {
    return {
      dirty: state.cat.clean < CONFIG.dirtyAt,
      hungry: state.cat.fullness < CONFIG.hungryAt,
      tired: state.cat.energy < CONFIG.tiredAt,
      sad: state.cat.mood < CONFIG.sadAt
    };
  }

  // 优先级：清洁 > 饱食 > 精力 > 心情
  function topMoodFlag(state) {
    var f = moodFlags(state);
    if (f.dirty) return 'dirty';
    if (f.hungry) return 'hungry';
    if (f.tired) return 'tired';
    if (f.sad) return 'sad';
    return '';
  }

  /* ------------------------------------------------------------ 每日结算 */

  function rollDay(state, nowMs) {
    var key = localDateKey(nowMs);
    if (state.lastDailyGrantDate === key) {
      return { granted: 0, newDay: false, key: key };
    }
    var first = state.lastDailyGrantDate === '';
    state.lastDailyGrantDate = key;
    state.hearts += CONFIG.dailyHearts;
    state.pet.progress = 0;
    state.pet.need = CONFIG.petStartNeed;
    state.pet.lastEffectiveClickMs = 0;
    state.daily = defaultDaily(key);
    return { granted: CONFIG.dailyHearts, newDay: !first, key: key };
  }

  /* ------------------------------------------------------------ 摸猫 */

  // 返回 reason: 'ok' | 'sleeping' | 'cooldown' | 'dirty'
  function petTick(state, nowMs, opts) {
    opts = opts || {};
    var flags = moodFlags(state);
    var cooldown = flags.tired ? CONFIG.tiredCooldownMs : CONFIG.cooldownMs;

    if (isSleeping(nowMs)) {
      return { ok: false, reason: 'sleeping' };
    }

    var last = state.pet.lastEffectiveClickMs || 0;
    var delta = nowMs - last;
    // 时间被往回拨（delta < 0）按「早就冷却完了」处理，别把玩家锁死
    if (delta >= 0 && delta < cooldown) {
      return { ok: false, reason: 'cooldown' };
    }

    // 太脏了不让摸：不涨进度、不加心情
    if (flags.dirty) {
      state.pet.lastEffectiveClickMs = nowMs;
      return { ok: false, reason: 'dirty' };
    }

    state.pet.lastEffectiveClickMs = nowMs;

    // 心情：每次有效点击都加，没有上限
    addAttr(state, 'mood', CONFIG.petMoodPerTap);
    state.daily.petMoodGain = round1(num(state.daily.petMoodGain, 0) + CONFIG.petMoodPerTap);

    // 亲密度进度：饿了只有一半效率
    var step = flags.hungry ? 0.5 : 1;
    state.pet.progress = round1(state.pet.progress + step);

    var gained = 0;
    if (state.pet.progress >= state.pet.need) {
      state.pet.progress = 0;
      state.pet.need = Math.min(CONFIG.petMaxNeed, state.pet.need + 1);
      state.hearts += 1;
      gained = 1;
    }

    return { ok: true, reason: 'ok', gained: gained, need: state.pet.need, flags: flags };
  }

  // 心情高的时候，当天额外给一次爱心
  function checkMoodBonus(state) {
    if (state.daily.moodBonus) return 0;
    if (state.cat.mood < CONFIG.moodBonusAt) return 0;
    state.daily.moodBonus = true;
    state.hearts += CONFIG.moodBonusHearts;
    return CONFIG.moodBonusHearts;
  }

  /* ------------------------------------------------------------ 抽奖 */

  var RANK = { white: 0, green: 1, blue: 2, purple: 3 };
  var BASE_WEIGHT = { white: 50, green: 30, blue: 15, purple: 5 };

  // 保底命中返回品质，否则 null。判定用「+1 之后」的值。
  function pityHit(pity) {
    if (pity.purple + 1 >= CONFIG.pity.purple) return 'purple';
    if (pity.blue + 1 >= CONFIG.pity.blue) return 'blue';
    if (pity.green + 1 >= CONFIG.pity.green) return 'green';
    return null;
  }

  // 控制端下发的「提前出某品质」：left === 1 的那一抽生效
  function forceReady(commands) {
    if (!commands || !commands.length) return null;
    for (var i = 0; i < commands.length; i++) {
      if (commands[i].kind === 'force' && commands[i].left === 1) return commands[i];
    }
    return null;
  }

  function delayedSet(commands) {
    var out = {};
    if (!commands) return out;
    for (var i = 0; i < commands.length; i++) {
      if (commands[i].kind === 'delay' && commands[i].left > 0) out[commands[i].rarity] = true;
    }
    return out;
  }

  // 判定顺序：保底 → 提前指令 → 正常概率（剔除延后指令的品质）
  function rollRarity(pity, rnd, commands) {
    var p = pity.purple + 1;
    var b = pity.blue + 1;
    var g = pity.green + 1;

    if (p >= CONFIG.pity.purple) return 'purple';

    if (b >= CONFIG.pity.blue) {
      return rnd() < 0.75 ? 'blue' : 'purple';
    }

    if (g >= CONFIG.pity.green) {
      var x = rnd();
      if (x < 0.60) return 'green';
      if (x < 0.90) return 'blue';
      return 'purple';
    }

    var forced = forceReady(commands);
    if (forced) return forced.rarity;

    var delayed = delayedSet(commands);
    var total = 0;
    var ids = ['white', 'green', 'blue', 'purple'];
    for (var i = 0; i < ids.length; i++) {
      if (!delayed[ids[i]]) total += BASE_WEIGHT[ids[i]];
    }
    if (total <= 0) total = 100;

    var y = rnd() * total;
    var acc = 0;
    for (var j = 0; j < ids.length; j++) {
      if (delayed[ids[j]]) continue;
      acc += BASE_WEIGHT[ids[j]];
      if (y < acc) return ids[j];
    }
    return 'white';
  }

  // 每抽一次都推进指令。
  // force：真正生效的那一条消失；排队的（left 已到 1 但这一抽被保底占了）保留；其余 left-1
  // delay：无论是否生效都 left-1，归零消失
  function advanceCommands(commands, usedForceId) {
    if (!commands || !commands.length) return [];
    var out = [];
    for (var i = 0; i < commands.length; i++) {
      var c = commands[i];
      if (c.kind === 'force') {
        if (usedForceId && c.id === usedForceId) continue;
        if (c.left <= 1) {
          out.push({ id: c.id, kind: c.kind, rarity: c.rarity, left: c.left });
          continue;
        }
        out.push({ id: c.id, kind: c.kind, rarity: c.rarity, left: c.left - 1 });
      } else {
        var l = c.left - 1;
        if (l > 0) out.push({ id: c.id, kind: c.kind, rarity: c.rarity, left: l });
      }
    }
    return out;
  }

  function advancePity(pity, rarity) {
    var r = RANK[rarity];
    pity.green = r >= 1 ? 0 : pity.green + 1;
    pity.blue = r >= 2 ? 0 : pity.blue + 1;
    pity.purple = r >= 3 ? 0 : pity.purple + 1;
    return pity;
  }

  function newUid(nowMs, rnd) {
    return 'p' + nowMs.toString(36) + '-' + Math.floor(rnd() * 1679616).toString(36);
  }

  function pickPrize(rarity, rnd) {
    var pool = Data.prizesOf(rarity);
    if (!pool.length) pool = Data.PRIZES;
    var idx = Math.floor(rnd() * pool.length);
    if (idx >= pool.length) idx = pool.length - 1;
    if (idx < 0) idx = 0;
    return pool[idx];
  }

  // payWith: 'heart'（默认）| 'star'
  function draw(state, nowMs, rnd, payWith) {
    var useStar = payWith === 'star';
    if (useStar) {
      if (state.stars < CONFIG.starCost) return { ok: false, reason: 'no-star' };
      state.stars -= CONFIG.starCost;
    } else {
      if (state.hearts < CONFIG.drawCost) return { ok: false, reason: 'no-heart' };
      state.hearts -= CONFIG.drawCost;
    }

    state.totalDraws += 1;

    var hit = pityHit(state.pity);
    var forced = hit ? null : forceReady(state.commands);
    var rarity = rollRarity(state.pity, rnd, state.commands);
    var usedForceId = (forced && forced.rarity === rarity) ? forced.id : '';
    state.commands = advanceCommands(state.commands, usedForceId);
    advancePity(state.pity, rarity);

    var prize = pickPrize(rarity, rnd);
    var item = {
      uid: newUid(nowMs, rnd),
      prizeId: prize.id,
      timeMs: nowMs,
      used: false,
      from: { kind: 'draw', id: '', name: '' }
    };
    state.items.push(item);

    return {
      ok: true,
      reason: 'ok',
      rarity: rarity,
      prize: prize,
      item: item,
      timeMs: nowMs,
      paidWith: useStar ? 'star' : 'heart'
    };
  }

  /* ------------------------------------------------------------ 使用奖品 */

  function useItem(state, uid, nowMs) {
    var idx = -1;
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].uid === uid) { idx = i; break; }
    }
    if (idx < 0) return { ok: false, reason: 'not-found' };
    var item = state.items[idx];
    if (item.used) return { ok: false, reason: 'used' };

    var prize = Data.prizeById(item.prizeId);
    if (!prize) return { ok: false, reason: 'unknown' };

    var eff = Data.effectOf(prize.category, prize.rarity);
    var applied = {};
    for (var key in eff) {
      if (eff.hasOwnProperty(key)) applied[key] = addAttr(state, key, eff[key]);
    }

    item.used = true;
    item.usedMs = nowMs;

    return { ok: true, prize: prize, category: prize.category, applied: applied };
  }

  /* ------------------------------------------------------------ 小游戏 */

  // caught: 这一场接住的星星数（0–25）
  function settleStars(state, caught, nowMs) {
    var n = Math.max(0, Math.min(25, Math.floor(num(caught, 0))));
    state.stars += n;
    state.daily.games = int(state.daily.games, 0) + 1;
    return { caught: n, stars: state.stars, games: state.daily.games };
  }

  /* ------------------------------------------------------------ 随机事件 */

  function applyEffect(state, effects, nowMs, rnd) {
    var applied = {};
    if (!effects) return applied;
    var keys = ['fullness', 'clean', 'energy', 'mood'];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (typeof effects[k] === 'number') {
        applied[k] = addAttr(state, k, effects[k]);
      }
    }
    if (typeof effects.hearts === 'number' && effects.hearts !== 0) {
      var before = state.hearts;
      state.hearts = Math.max(0, state.hearts + effects.hearts);
      applied.hearts = state.hearts - before;
    }
    return applied;
  }

  function grantEventItem(state, ev, nowMs, rnd) {
    if (!ev || !ev.item) return null;
    var rarity = ev.item.rarity || 'white';
    var prize = pickPrize(rarity, rnd);
    var item = {
      uid: newUid(nowMs, rnd),
      prizeId: prize.id,
      timeMs: nowMs,
      used: false,
      from: { kind: 'event', id: '', name: '' }
    };
    state.items.push(item);
    return item;
  }

  function pickEvent(state, night, rnd) {
    var pool = [];
    for (var i = 0; i < Data.EVENTS.length; i++) {
      var e = Data.EVENTS[i];
      if (night && !e.nightOk) continue;
      pool.push(e);
    }
    if (!pool.length) pool = Data.EVENTS.slice();
    var idx = Math.floor(rnd() * pool.length);
    if (idx >= pool.length) idx = pool.length - 1;
    return pool[idx];
  }

  // 按 2 小时节奏补事件，最多补 3 条。返回本次触发的 [{event, applied, item}]
  function rollEvents(state, nowMs, rnd, opts) {
    opts = opts || {};
    var interval = num(opts.intervalMs, CONFIG.eventIntervalMs);
    var maxCatch = num(opts.maxCatchup, CONFIG.eventMaxCatchup);

    var last = num(state.event.lastRollMs, 0);
    if (!last) {
      state.event.lastRollMs = nowMs;
      return [];
    }
    if (nowMs <= last) {
      // 时间被往回拨，不补事件，只把基准拉回来
      state.event.lastRollMs = nowMs;
      return [];
    }

    var due = Math.floor((nowMs - last) / interval);
    if (due <= 0) return [];

    var take = Math.min(due, maxCatch);
    state.event.lastRollMs = last + due * interval;

    var out = [];
    for (var i = 0; i < take; i++) {
      // 触发时刻：从最早的那一条开始算
      var at = last + (due - take + i + 1) * interval;
      var night = hourOf(at) >= 0 && hourOf(at) < 7;
      var ev = pickEvent(state, night, rnd);
      var applied = applyEffect(state, ev.effects, at, rnd);
      var item = grantEventItem(state, ev, at, rnd);
      state.daily.eventsFired = int(state.daily.eventsFired, 0) + 1;
      out.push({ event: ev, applied: applied, item: item, atMs: at });
    }
    return out;
  }

  // 服务端/控制端触发的单条事件。id 用于幂等。
  function applyServerEvent(state, ev, nowMs, rnd) {
    var applied = applyEffect(state, ev.effects, nowMs, rnd);
    var item = grantEventItem(state, ev, nowMs, rnd);
    return { event: ev, applied: applied, item: item };
  }

  /* ------------------------------------------------------------ 消息 */

  function addMessage(state, msg) {
    var m = {
      id: typeof msg.id === 'string' && msg.id ? msg.id : ('m' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36)),
      kind: msg.kind || 'system',
      fromId: msg.fromId || '',
      fromName: msg.fromName || '',
      text: msg.text || '',
      prizeId: msg.prizeId || '',
      timeMs: num(msg.timeMs, Date.now()),
      read: false
    };
    state.messages.unshift(m);
    if (state.messages.length > 100) state.messages.length = 100;
    return m;
  }

  function unreadCount(state) {
    var n = 0;
    for (var i = 0; i < state.messages.length; i++) {
      if (!state.messages[i].read) n++;
    }
    return n;
  }

  function markAllRead(state) {
    for (var i = 0; i < state.messages.length; i++) state.messages[i].read = true;
  }

  // 幂等：同一条收件箱事件只应用一次
  function seenEvent(state, id) {
    if (!id) return false;
    if (state.seenEventIds.indexOf(id) >= 0) return true;
    state.seenEventIds.push(id);
    if (state.seenEventIds.length > 200) state.seenEventIds.shift();
    return false;
  }

  /* ------------------------------------------------------------ 仓库统计 */

  function countByRarity(items) {
    var out = {};
    for (var i = 0; i < Data.RARITIES.length; i++) out[Data.RARITIES[i].id] = 0;
    for (var j = 0; j < items.length; j++) {
      var p = Data.prizeById(items[j].prizeId);
      if (p && out.hasOwnProperty(p.rarity)) out[p.rarity] += 1;
    }
    return out;
  }

  function countByCategory(items) {
    var out = {};
    for (var i = 0; i < Data.CATEGORIES.length; i++) out[Data.CATEGORIES[i].id] = 0;
    for (var j = 0; j < items.length; j++) {
      var p = Data.prizeById(items[j].prizeId);
      if (p && out.hasOwnProperty(p.category)) out[p.category] += 1;
    }
    return out;
  }

  // 按品质分组 → 每个奖品 id → 次数与时间
  function groupByRarity(items) {
    var map = {};
    var order = [];
    for (var i = 0; i < items.length; i++) {
      var p = Data.prizeById(items[i].prizeId);
      if (!p) continue;
      if (!map[p.rarity]) {
        map[p.rarity] = { rarity: p.rarity, total: 0, prizes: {}, order: [] };
        order.push(p.rarity);
      }
      var g = map[p.rarity];
      g.total += 1;
      if (!g.prizes[p.id]) {
        g.prizes[p.id] = { prize: p, count: 0, times: [], usable: 0 };
        g.order.push(p.id);
      }
      g.prizes[p.id].count += 1;
      g.prizes[p.id].times.push(items[i].timeMs);
      if (!items[i].used) g.prizes[p.id].usable += 1;
    }
    for (var k = 0; k < order.length; k++) {
      var gg = map[order[k]];
      for (var m = 0; m < gg.order.length; m++) {
        gg.prizes[gg.order[m]].times.sort(function (a, b) { return b - a; });
      }
    }
    return map;
  }

  // sortMode: 'timeAsc' | 'timeDesc' | 'rankAsc' | 'rankDesc'
  function sortItems(items, sortMode) {
    var arr = items.slice();
    if (sortMode === 'timeAsc') {
      arr.sort(function (a, b) { return a.timeMs - b.timeMs; });
    } else if (sortMode === 'timeDesc') {
      arr.sort(function (a, b) { return b.timeMs - a.timeMs; });
    } else if (sortMode === 'rankAsc') {
      arr.sort(function (a, b) {
        var ra = RANK[(Data.prizeById(a.prizeId) || { rarity: 'white' }).rarity];
        var rb = RANK[(Data.prizeById(b.prizeId) || { rarity: 'white' }).rarity];
        if (ra !== rb) return ra - rb;
        return b.timeMs - a.timeMs;
      });
    } else if (sortMode === 'rankDesc') {
      arr.sort(function (a, b) {
        var ra = RANK[(Data.prizeById(a.prizeId) || { rarity: 'white' }).rarity];
        var rb = RANK[(Data.prizeById(b.prizeId) || { rarity: 'white' }).rarity];
        if (ra !== rb) return rb - ra;
        return b.timeMs - a.timeMs;
      });
    }
    return arr;
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    CONFIG: CONFIG,
    RANK: RANK,
    BASE_WEIGHT: BASE_WEIGHT,
    ATTRS: ATTRS,

    localDateKey: localDateKey,
    formatDateTime: formatDateTime,
    formatShort: formatShort,
    hourOf: hourOf,
    isSleeping: isSleeping,
    inStarWindow: inStarWindow,

    defaultState: defaultState,
    migrate: migrate,

    decayCat: decayCat,
    addAttr: addAttr,
    moodFlags: moodFlags,
    topMoodFlag: topMoodFlag,

    rollDay: rollDay,
    petTick: petTick,
    checkMoodBonus: checkMoodBonus,

    pityHit: pityHit,
    rollRarity: rollRarity,
    advancePity: advancePity,
    advanceCommands: advanceCommands,
    forceReady: forceReady,
    delayedSet: delayedSet,
    draw: draw,
    useItem: useItem,

    settleStars: settleStars,
    rollEvents: rollEvents,
    applyServerEvent: applyServerEvent,

    addMessage: addMessage,
    unreadCount: unreadCount,
    markAllRead: markAllRead,
    seenEvent: seenEvent,

    countByRarity: countByRarity,
    countByCategory: countByCategory,
    groupByRarity: groupByRarity,
    sortItems: sortItems,
    newUid: newUid
  };
});
