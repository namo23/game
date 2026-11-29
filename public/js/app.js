/* ==========================================================================
   gift v2 — 应用主逻辑
   这里是唯一改 state 的地方：改完 save() + 渲染。
   ========================================================================== */
(function (root) {
  'use strict';

  var Data = root.GiftData;
  var Logic = root.GiftLogic;
  var UI = root.GiftUI;
  var Store = root.GiftStore;
  var Audio = root.GiftAudio;
  var Net = root.GiftNet || null;
  var Game = root.GiftGame || null;
  var doc = root.document;

  var state = null;
  var view = 'home';
  var whMode = 'stack';
  var whSort = 'timeDesc';
  var whCat = 'all';
  var openRarity = null;
  var openPrize = null;
  var mailTab = 'messages';
  var busy = false;
  var lastDay = '';
  var clockTimer = null;
  var syncTimer = null;
  var roomTimer = null;
  var online = false;
  var roomSlots = [];
  var visitTarget = null;
  var lastPrize = null;
  var eventQueue = [];
  var eventShowing = false;
  var starPlaying = false;
  var currentRoom = null;
  var roomPollTimer = null;
  var watchTimer = null;
  var roomChat = [];
  var roomChatSeen = 0;
  var lastBubbleId = '';
  var lastVisitorsSig = '';

  /* ---------------------------------------------------------- 小工具 */

  function $(id) { return doc.getElementById(id); }

  function closest(el, sel) {
    while (el && el.nodeType === 1) {
      if (el.matches && el.matches(sel)) return el;
      el = el.parentNode;
    }
    return null;
  }

  function clip(s) {
    var v = String(s == null ? '' : s);
    return v.length > 24 ? v.slice(0, 24) + '…' : v;
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function save() { Store.write(state); }

  function vibrate(p) {
    if (!state || !state.settings.haptics) return;
    var ms = (typeof p === 'number') ? p : 30;
    var b = root.NativeBridge;
    if (b && typeof b.vibrate === 'function') {
      try { b.vibrate(ms); return; } catch (e) { /* 落到下面 */ }
    }
    if (root.navigator && root.navigator.vibrate) {
      try { root.navigator.vibrate(p); } catch (e) { /* 忽略 */ }
    }
  }

  function getItem(uid) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].uid === uid) return state.items[i];
    }
    return null;
  }

  function unusedItems() {
    return state.items.filter(function (it) { return !it.used; });
  }

  /* ---------------------------------------------------------- 渲染 */

  function updateTop(animate) {
    UI.setHearts(state.hearts, !!animate);
    UI.setStars(state.stars, !!animate);
  }

  function updateSleepState() {
    var sleeping = Logic.isSleeping(Date.now());
    var w = UI.el.catWrap;
    if (!w) return;
    w.classList.toggle('is-sleeping', sleeping);
    if (currentRoom && !currentRoom.isOwner) {
      UI.renderAttrs({ cat: currentRoom.ownerCat || state.cat });
    } else {
      UI.renderAttrs(state);
      UI.renderBond(state, sleeping);
    }
  }

  function renderAll() {
    updateTop(false);
    updateSleepState();
    UI.setStarEntry(Logic.inStarWindow(Date.now()));
    UI.setDots(Logic.unreadCount(state) > 0, roomSlots.length > 1);
    // 校正聊天按钮、木牌这些「只在房间里才出现」的东西
    if (typeof renderHomeMode === 'function') renderHomeMode();
    if (view === 'warehouse') {
      UI.renderWarehouse(state, whMode, whSort, whCat, openRarity, openPrize);
    } else if (view === 'pity') {
      UI.renderPity(state);
    } else if (view === 'mail') {
      UI.renderMail(state, mailTab);
    }
  }

  /* ---------------------------------------------------------- 页面切换 */

  function switchView(v) {
    view = v;

    var tabs = doc.querySelectorAll('#tabbar .tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('is-active', tabs[i].getAttribute('data-view') === v);
    }

    var views = doc.querySelectorAll('.view');
    for (var j = 0; j < views.length; j++) {
      views[j].classList.toggle('is-active', views[j].id === 'view-' + v);
    }

    if (v === 'warehouse') {
      UI.renderWarehouse(state, whMode, whSort, whCat, openRarity, openPrize);
    } else if (v === 'pity') {
      UI.renderPity(state);
    } else if (v === 'mail') {
      UI.renderMail(state, mailTab);
      Logic.markAllRead(state);
      save();
      UI.setDots(false, roomSlots.length > 1);
    } else if (v === 'room') {
      enterRoom();
      return;
    }
    leaveRoom();
  }

  /* ---------------------------------------------------------- 抽奖 */

  function tapBox() {
    if (busy) return;
    Audio.unlock();

    var canHeart = state.hearts >= Logic.CONFIG.drawCost;
    var canStar = state.stars >= Logic.CONFIG.starCost;

    if (canHeart && canStar) {
      UI.showPay(state);
      return;
    }
    if (canHeart) { drawNow('heart'); return; }
    if (canStar) { drawNow('star'); return; }

    Audio.play('noheart');
    vibrate(24);
    UI.toast(Data.TEXTS.noHeart);
  }

  function drawNow(payWith) {
    if (busy) return;
    UI.hidePay();
    busy = true;
    Audio.unlock();

    var now = Date.now();
    var res = Logic.draw(state, now, Math.random, payWith);
    if (!res.ok) {
      busy = false;
      UI.toast(res.reason === 'no-star' ? '星星还不够 10 颗' : Data.TEXTS.noHeart);
      return;
    }

    lastPrize = res.item;
    save();
    syncNow(true);
    updateTop(true);

    // 在别人家抽到的东西，直接留在主人家
    if (currentRoom && !currentRoom.isOwner) {
      var dropped = state.items.pop();
      if (dropped) {
        Net.api(state, '/api/room/drop', {
          ownerId: currentRoom.ownerId,
          prizeId: dropped.prizeId
        }, function () { });
        save();
        root.setTimeout(function () {
          UI.toast('这件留在 ' + currentRoom.ownerName + ' 家了', 1800);
        }, 1600);
      }
    }
    if (view === 'pity') UI.renderPity(state);

    UI.shakeBox(function () {
      UI.openBox();
      UI.glowBox(true);
      Audio.play('open');
      vibrate(10);

      root.setTimeout(function () {
        UI.glowBox(false);
        UI.showPrize(res);

        if (res.rarity === 'purple') {
          Audio.play('rare');
          vibrate([0, 26, 55, 26]);
        } else {
          Audio.play('heart');
        }

        busy = false;
      }, 380);
    });
  }

  function acceptPrize() {
    UI.hidePrize();
    root.setTimeout(function () { UI.resetBox(); }, 120);
    renderAll();
  }

  function usePrizeNow() {
    if (!lastPrize) return;
    UI.hidePrize();
    root.setTimeout(function () { UI.resetBox(); }, 120);
    applyUse(lastPrize.uid);
  }

  function applyUse(uid) {
    var res = Logic.useItem(state, uid, Date.now());
    if (!res.ok) {
      UI.toast(res.reason === 'used' ? '她已经用过了' : '这件用不了');
      return;
    }
    Audio.play('heart');
    vibrate(12);
    save();

    var cat = Data.categoryById(res.category);
    var line = pick(Data.TEXTS.use[res.category] || Data.TEXTS.use.food);
    UI.bubble(line);
    UI.toast('她' + (res.category === 'food' ? '吃掉了' : res.category === 'care' ? '变干净了' : '玩得很开心') +
      ' · ' + cat.name);
    updateSleepState();
    UI.renderAttrs(state);
    if (view === 'warehouse') {
      UI.renderWarehouse(state, whMode, whSort, whCat, openRarity, openPrize);
    }
  }

  /* ---------------------------------------------------------- 摸猫 */

  function tapCat() {
    if (!state) return;
    // 在别人家：点中间那只猫 = 和主人家的猫互动
    if (currentRoom && !currentRoom.isOwner) {
      visitTarget = { id: currentRoom.ownerId, name: currentRoom.ownerName };
      UI.showVisit({
        name: currentRoom.ownerName,
        remain: {
          visit: 6 - (state.daily.visits | 0),
          gift: 5 - (state.daily.giftsSent | 0)
        }
      });
      return;
    }
    Audio.unlock();

    var now = Date.now();
    var res = Logic.petTick(state, now);

    if (!res.ok) {
      if (res.reason === 'sleeping') {
        UI.bubble(Data.TEXTS.sleep, 'sleep');
      } else if (res.reason === 'dirty') {
        UI.bubble(pick(Data.TEXTS.dirty));
      }
      // cooldown：完全静默
      return;
    }

    UI.tapCat();
    vibrate(7);
    save();

    var flags = res.flags || {};
    if (res.gained) {
      Audio.play('heart');
      UI.bubble(pick(Data.TEXTS.heartFullRandom));
      UI.flashBond();
      updateTop(true);
    } else if (flags.tired) {
      UI.bubble(pick(Data.TEXTS.tired));
    } else if (flags.sad) {
      UI.bubble(pick(Data.TEXTS.sad));
    } else if (flags.hungry) {
      UI.bubble(pick(Data.TEXTS.hungry));
    } else {
      Audio.play('purr');
      var line = pick(Data.TEXTS.pet);
      UI.bubble(line.t);
      UI.catReaction(line.anim);
    }

    UI.renderAttrs(state);
    UI.renderBond(state, Logic.isSleeping(now));
  }

  /* ---------------------------------------------------------- 时钟 */

  function tick() {
    if (!state || starPlaying) return;
    var now = Date.now();

    Logic.decayCat(state, now);
    var day = Logic.rollDay(state, now);
    if (day.granted) {
      UI.toast(Data.TEXTS.dailyGrant);
    }

    var bonus = Logic.checkMoodBonus(state);
    if (bonus && state.catName) {
      UI.toast('她心情很好，多给了你 ' + bonus + ' 枚爱心。', 1800);
    }

    var fired = Logic.rollEvents(state, now, Math.random);
    if (fired.length) {
      for (var i = 0; i < fired.length; i++) {
        eventQueue.push(fired[i]);
      }
      pumpEvents();
    }

    if (fired.length || day.granted) save();

    updateTop(day.granted || bonus > 0);
    updateSleepState();
    UI.setStarEntry(Logic.inStarWindow(now));
    if (view === 'pity') UI.renderPity(state);
  }

  function clockTick() {
    tick();
    lastDay = state.lastDailyGrantDate;
  }

  /* ---------------------------------------------------------- 事件卡 */

  function pumpEvents() {
    if (eventShowing || !eventQueue.length) return;
    eventShowing = true;
    var e = eventQueue.shift();
    UI.showEvent(e.event, e.applied || {});
    Audio.play(e.event.kind === 'bad' ? 'tap' : 'heart');
  }

  function closeEvent() {
    UI.hideEvent();
    eventShowing = false;
    save();
    if (eventQueue.length) {
      root.setTimeout(pumpEvents, 260);
    } else {
      updateSleepState();
    }
  }

  /* ---------------------------------------------------------- 接星星 */

  function openStar() {
    if (!Logic.inStarWindow(Date.now())) {
      UI.toast(Data.TEXTS.starOpen);
      return;
    }
    starPlaying = true;
    var overlay = $('starOverlay');
    overlay.classList.remove('is-done');
    overlay.classList.add('is-open');

    var canvas = $('starCanvas');
    var total = Game.config.stars;

    root.setTimeout(function () {
      Game.start(canvas, {
        onTick: function (caught, combo, leftMs) {
          $('starTime').textContent = (leftMs / 1000).toFixed(1);
          $('starCaught').textContent = String(caught);
          $('starCombo').textContent = String(combo);
        },
        onEnd: function (res) {
          finishStar(res.caught);
        }
      });
    }, 60);
  }

  function finishStar(caught) {
    var r = Logic.settleStars(state, caught, Date.now());
    save();
    updateTop(true);
    Audio.play('rare');
    vibrate([0, 20, 40, 20]);

    $('starResultNum').textContent = String(r.caught);
    var extra = Math.floor(state.stars / 10);
    $('starResultHint').textContent = r.caught >= 20
      ? '她的手很快。' + (state.stars >= 10 ? '已经有 ' + extra + ' 次抽奖的星星了。' : '')
      : (r.caught >= 10 ? '接得不错。' : '下次会更好。') +
        (state.stars >= 10 ? ' 够 ' + extra + ' 次抽奖。' : '');
    $('starOverlay').classList.add('is-done');
  }

  function closeStar() {
    Game.stop();
    starPlaying = false;
    $('starOverlay').classList.remove('is-open', 'is-done');
    renderAll();
  }

  /* ---------------------------------------------------------- 联网 */

  function setNet(ok, errText) {
    online = !!ok;
    UI.setNet(ok, ok ? '已连接' : '离线');
    if (ok) {
      state.net.lastError = '';
      state.net.lastErrorMs = 0;
    } else if (errText) {
      state.net.lastError = errText;
      state.net.lastErrorMs = Date.now();
    }
    refreshSyncLabel();
  }

  function refreshSyncLabel() {
    var el = $('syncState');
    if (!el) return;
    if (!state.net.playerId) {
      // 没拿到 ID 时也要把错误露出来，不然真机上完全看不出原因
      el.textContent = state.net.lastError ? ('错误：' + state.net.lastError) : '还没连上';
      return;
    }
    if (state.net.lastError) {
      var mins = Math.round((Date.now() - state.net.lastErrorMs) / 60000);
      el.textContent = '错误：' + state.net.lastError + '（' + mins + ' 分钟前）';
      return;
    }
    if (!state.net.lastSyncMs) { el.textContent = '上次：还没同步'; return; }
    var m = Math.round((Date.now() - state.net.lastSyncMs) / 60000);
    el.textContent = '上次：' + (m <= 0 ? '刚刚' : m + ' 分钟前');
  }

  function registerThen(cb) {
    Net.request(state, '/api/register', {
      nick: state.net.nick || '',
      catName: state.catName || ''
    }, function (err, data) {
      if (err || !data || !data.id) { cb(err || 'register'); return; }
      state.net.playerId = data.id;
      state.net.token = data.token;
      save();
      cb(null);
    });
  }

  var lastSyncAt = 0;

  function syncNow(silent, cb) {
    if (!Net) { if (cb) cb('no-net'); return; }
    var nowTs = Date.now();
    if (silent && nowTs - lastSyncAt < 7000) { if (cb) cb('throttled'); return; }
    lastSyncAt = nowTs;

    var go = function () {
      Net.api(state, '/api/sync', {
        snapshot: publicSnapshot(),
        dailyDate: Logic.localDateKey(Date.now()),
        cursor: state.inboxCursor
      }, function (err, data) {
        if (err || !data) {
          setNet(false, err || 'sync');
          if (cb) cb(err);
          return;
        }
        setNet(true);
        state.net.lastSyncMs = Date.now();
        state.net.lastError = '';
        applySyncPayload(data);
        save();
        renderAll();
        if (!silent) UI.toast(Data.TEXTS.syncOk);
        if (cb) cb(null, data);
      });
    };

    if (!state.net.token) {
      registerThen(function (err) {
        if (err) { setNet(false, err); if (cb) cb(err); return; }
        go();
      });
    } else {
      go();
    }
  }

  // 给好友看的公开快照：不含仓库明细和消息
  function publicSnapshot() {
    return {
      catName: state.catName,
      nick: state.net.nick,
      cat: state.cat,
      hearts: state.hearts,
      stars: state.stars,
      totalDraws: state.totalDraws,
      pity: state.pity,
      items: state.items,
      commands: state.commands,
      updatedMs: Date.now()
    };
  }

  function applySyncPayload(data) {
    // 好友列表
    if (data.friends && data.friends.length) {
      state.friends = data.friends.map(function (f) {
        return {
          id: f.id,
          nick: f.nick || '',
          catName: f.catName || '',
          status: f.status || 'friend',
          lastSeenMs: f.seenMs || 0,
          snapshot: f.snapshot || null
        };
      });
    }

    // 别人发的、等我同意的请求。
    // 注意：这段原来写在「有好友才执行」的 if 里，导致还没有好友的人永远看不到请求。
    state.friendRequests = (data.pending || []).map(function (p) {
      return { id: p.id, nick: p.nick || '', createdMs: p.createdMs || 0 };
    });
    for (var rq = 0; rq < state.friendRequests.length; rq++) {
      var r = state.friendRequests[rq];
      if (!Logic.seenEvent(state, 'req-' + r.id)) {
        Logic.addMessage(state, {
          kind: 'system',
          fromName: '新朋友',
          text: (r.nick || '有人') + ' 想加你好友，打开设置就能同意。',
          timeMs: Date.now()
        });
      }
    }

    // 收件箱
    if (data.inbox && data.inbox.length) {
      for (var k = 0; k < data.inbox.length; k++) {
        applyInbox(data.inbox[k]);
      }
      var last = data.inbox[data.inbox.length - 1];
      if (last && last.cursor) state.inboxCursor = last.cursor;
      if (data.cursor) state.inboxCursor = data.cursor;
      Net.api(state, '/api/inbox/ack', { cursor: state.inboxCursor }, function () {});
    }

    // 控制端指令
    if (data.commands && data.commands.length) {
      for (var c = 0; c < data.commands.length; c++) {
        var cmd = data.commands[c];
        if (!Logic.seenEvent(state, 'cmd-' + cmd.id)) {
          state.commands.push({
            id: cmd.id,
            kind: cmd.kind,
            rarity: cmd.rarity,
            left: Math.max(1, cmd.left | 0)
          });
        }
      }
    }
  }

  function applyInbox(it) {
    if (!it || !it.id) return;
    if (Logic.seenEvent(state, it.id)) return;
    var p = it.payload || {};
    var name = it.fromName || 'Mn';
    var prizeId = '';

    if (it.kind === 'hearts') {
      state.hearts += Math.max(0, p.amount | 0);
      Logic.addMessage(state, {
        kind: 'system', fromName: name,
        text: name + ' 往你口袋里放了几枚爱心（+' + (p.amount | 0) + '）。',
        timeMs: Date.now()
      });
    } else if (it.kind === 'stars') {
      state.stars += Math.max(0, p.amount | 0);
      Logic.addMessage(state, {
        kind: 'system', fromName: name,
        text: name + ' 给你攒了一些星星（+' + (p.amount | 0) + ' 颗）。',
        timeMs: Date.now()
      });
    } else if (it.kind === 'item') {
      var prize = Data.prizeById(p.prizeId);
      if (prize) {
        state.items.push({
          uid: p.uid || Logic.newUid(Date.now(), Math.random),
          prizeId: prize.id,
          timeMs: Date.now(),
          used: false,
          from: { kind: p.fromVisit ? 'visitdraw' : 'admin', id: it.fromId || '', name: name }
        });
        Logic.addMessage(state, {
          kind: 'gift', fromName: name,
          text: name + ' 往你的收藏里放了一件东西。',
          prizeId: prize.id,
          timeMs: Date.now()
        });
      }
    } else if (it.kind === 'event') {
      var ev = p.event || p;
      var rank = Logic.applyServerEvent(state, ev, Date.now(), Math.random);
      Logic.addMessage(state, {
        kind: 'event', fromName: '',
        text: ev.text || '她今天遇到一件事。',
        timeMs: Date.now()
      });
      eventQueue.push(rank);
      pumpEvents();
    } else if (it.kind === 'visit') {
      var eff = p.effects || {};
      for (var kk in eff) {
        if (eff.hasOwnProperty(kk) && (kk === 'fullness' || kk === 'clean' || kk === 'energy' || kk === 'mood')) {
          Logic.addAttr(state, kk, eff[kk]);
        }
      }
      var verb = p.action === 'pet' ? '来你家摸了摸你的猫'
        : p.action === 'feed' ? '来你家喂了你的猫一口'
        : p.action === 'wash' ? '来你家给你的猫洗了个澡'
        : p.action === 'play' ? '来你家陪你的猫玩了一会儿'
        : '来你家坐了坐';
      Logic.addMessage(state, {
        kind: 'visit', fromName: name,
        text: name + ' ' + verb + (p.text ? '，还留了张字条：「' + p.text + '」' : '，她的心情好了一点。'),
        timeMs: Date.now()
      });
    } else if (it.kind === 'gift') {
      var gp = Data.prizeById(p.prizeId);
      if (gp) {
        state.items.push({
          uid: p.uid || Logic.newUid(Date.now(), Math.random),
          prizeId: gp.id,
          timeMs: Date.now(),
          used: false,
          from: { kind: 'gift', id: it.fromId || '', name: name }
        });
        Logic.addMessage(state, {
          kind: 'gift', fromName: name,
          text: name + ' 送了你一件「' + gp.name + '」。',
          prizeId: gp.id,
          timeMs: Date.now()
        });
      }
    } else if (it.kind === 'mail') {
      var ap = p.attachPrizeId ? Data.prizeById(p.attachPrizeId) : null;
      if (ap) {
        state.items.push({
          uid: p.attachUid || Logic.newUid(Date.now(), Math.random),
          prizeId: ap.id,
          timeMs: Date.now(),
          used: false,
          from: { kind: 'mail', id: it.fromId || '', name: name }
        });
      }
      Logic.addMessage(state, {
        kind: 'mail', fromName: name,
        text: p.text || '（信里什么也没写）',
        prizeId: ap ? ap.id : '',
        timeMs: Date.now()
      });
    }

    UI.toast('有新的消息', 1400);
  }

  /* ---------------------------------------------------------- 房间 */

  function enterRoom() {
    renderRoomLocal();
    if (roomTimer) root.clearInterval(roomTimer);
    roomTimer = root.setInterval(roomPoll, 5000);
    roomPoll();
  }

  function leaveRoom() {
    if (roomTimer) {
      root.clearInterval(roomTimer);
      roomTimer = null;
    }
  }

  function renderRoomLocal() {
    var slots = [{
      name: state.catName || '你的猫',
      status: roomStatusText(),
      attrs: state.cat,
      me: true
    }];
    for (var i = 0; i < state.friends.length && slots.length < 4; i++) {
      var f = state.friends[i];
      if (!f.snapshot) continue;
      slots.push({
        name: f.catName || f.nick || '她',
        status: f.nick || '',
        attrs: f.snapshot.cat || null,
        me: false,
        id: f.id,
        nick: f.nick
      });
    }
    roomSlots = slots;
    UI.renderRoom(slots);
    if (slots.length < 4) {
      var empty = { empty: true };
      roomSlots.push(empty);
      UI.renderRoom(roomSlots);
      roomSlots.pop();
    }
    UI.setDots(Logic.unreadCount(state) > 0, roomSlots.length > 1);
  }

  function roomStatusText() {
    var f = Logic.topMoodFlag(state);
    if (f === 'dirty') return '有点脏了';
    if (f === 'hungry') return '肚子空了';
    if (f === 'tired') return '困得睁不开眼';
    if (f === 'sad') return '心情不太好';
    if (Logic.isSleeping(Date.now())) return '睡着了';
    return '在等你摸她';
  }

  function roomPoll() {
    if (!state.net.token) {
      UI.setRoomStatus(false, '离线');
      return;
    }
    var ids = [state.net.playerId];
    for (var i = 0; i < state.friends.length && ids.length < 4; i++) {
      ids.push(state.friends[i].id);
    }
    Net.api(state, '/api/room', { ids: ids }, function (err, data) {
      if (err || !data || !data.players) {
        UI.setRoomStatus(false, '连不上，先自己玩');
        return;
      }
      UI.setRoomStatus(true, data.players.length + ' 只猫在屋里');
      var byId = {};
      for (var j = 0; j < data.players.length; j++) {
        byId[data.players[j].id] = data.players[j];
      }
      // 用服务器数据刷新好友快照
      for (var k = 0; k < state.friends.length; k++) {
        var f = state.friends[k];
        var p = byId[f.id];
        if (p) {
          f.snapshot = p.snapshot || f.snapshot;
          f.lastSeenMs = p.seenMs || f.lastSeenMs;
          f.catName = p.catName || f.catName;
          f.nick = p.nick || f.nick;
        }
      }
      // 组装房间：自己 + 在线好友
      var slots = [{
        name: state.catName || '你的猫',
        status: roomStatusText(),
        attrs: state.cat,
        me: true
      }];
      for (var m = 0; m < state.friends.length && slots.length < 4; m++) {
        var ff = state.friends[m];
        if (!ff.snapshot) continue;
        var online2 = (Date.now() - (ff.lastSeenMs || 0)) < 60000;
        slots.push({
          name: ff.catName || ff.nick || '她',
          status: online2 ? (ff.nick || '在线') : '不在',
          attrs: ff.snapshot.cat || null,
          me: false,
          id: ff.id,
          nick: ff.nick,
          online: online2
        });
      }
      while (slots.length < 4) slots.push({ empty: true });
      roomSlots = slots;
      UI.renderRoom(slots);
      UI.setDots(Logic.unreadCount(state) > 0, slots.length > 1);
      save();
    });
  }

  /* ---------------------------------------------------------- 串门（别人的小屋） */

  function openRoomList() {
    if (!state.net.token) { UI.toast(Data.TEXTS.needNet); return; }
    buildRoomList();
    $('roomListOverlay').classList.add('is-open');
    syncNow(true, function () { buildRoomList(); });
  }

  function buildRoomList() {
    var list = [{
      id: state.net.playerId || '',
      name: state.catName || '我的猫',
      mine: true,
      sub: '回家'
    }];
    for (var i = 0; i < state.friends.length; i++) {
      var f = state.friends[i];
      if (f.status !== 'friend') continue;
      var online = (Date.now() - (f.lastSeenMs || 0)) < 60000;
      list.push({
        id: f.id,
        name: f.catName || f.nick || '她',
        mine: false,
        sub: online ? '在线' : '不在'
      });
    }
    UI.renderRoomList(list);
  }

  function enterRoomAt(ownerId, viaSign) {
    $('roomListOverlay').classList.remove('is-open');
    if (!ownerId) return;
    if (ownerId === state.net.playerId) { leaveRoomToHome(); return; }

    Net.api(state, '/api/room/enter', { ownerId: ownerId, viaSign: !!viaSign }, function (err, data) {
      if (err || !data || data.error) {
        UI.toast(data && data.error === 'room-full' ? '这家已经挤满了' : '进不去，等会儿再试');
        return;
      }
      startVisitRoom(ownerId);
    });
  }

  function startVisitRoom(ownerId) {
    currentRoom = {
      ownerId: ownerId, isOwner: false, ownerName: '', visitors: [],
      ownerCat: null, outAt: null
    };
    switchView('home');
    // 先拉数据、拿到主人的属性再渲染，避免属性条先显示自己的再跳变
    watchRoom();
  }

  function leaveRoomToHome() {
    if (roomPollTimer) { root.clearInterval(roomPollTimer); roomPollTimer = null; }
    var had = !!currentRoom;
    currentRoom = null;
    if (had) Net.api(state, '/api/room/leave', {}, function () { });
    syncNow(true);
    renderHomeMode();
  }

  // 小屋页定期问一次：我在谁家、谁在我家、房间里聊了什么
  function watchRoom() {
    // 先排下一次：这样回调中途出任何问题，轮询都不会断
    scheduleWatch();
    if (!state.net.token) return;
    Net.api(state, '/api/room/state', { chatLimit: 15 }, function (err, data) {
      // 失败也要继续排下一次：启动时 token 还没到手，第一次必然失败
      if (err || !data || data.error) { scheduleWatch(); return; }

      roomChat = data.chat || [];
      roomChatSeen = roomChat.length;
      // 按消息 id 判断「有没有新的一句」，比按条数可靠
      // 找最新的一句「人说的话」（进出提示不算）
      var newestTalk = null;
      for (var ci = roomChat.length - 1; ci >= 0; ci--) {
        if (roomChat[ci].kind === 'talk') { newestTalk = roomChat[ci]; break; }
      }
      var newMsg = false;
      if (newestTalk && newestTalk.id !== lastBubbleId) {
        lastBubbleId = newestTalk.id;
        newMsg = true;
        if (newestTalk.fromId !== state.net.playerId) {
          bubbleFor(newestTalk.fromId, (newestTalk.name || '有人') + '：' + clip(newestTalk.text));
        }
      }
      var chatOpen = $('chatOverlay') && $('chatOverlay').classList.contains('is-open');
      if (chatOpen) renderChat();
      else if (newMsg && $('chatDot')) $('chatDot').classList.add('is-on');

      var ownerId = data.owner ? data.owner.id : '';
      var isMine = ownerId === state.net.playerId;
      var visitors = (data.visitors || []).map(function (v) {
        return { id: v.id, name: v.catName || v.nick || '来客' };
      });

      if (isMine) {
        var wasRoom = !!currentRoom;
        currentRoom = visitors.length
          ? { ownerId: ownerId, isOwner: true, ownerName: state.catName || '它', visitors: visitors, ownerCat: null, outAt: null }
          : null;
        if (wasRoom || visitors.length) renderHomeMode();
        else UI.renderVisitSlots(visitors);
      } else {
        var snap = (data.owner && data.owner.snapshot) || {};
        currentRoom = {
          ownerId: ownerId,
          isOwner: false,
          ownerName: (data.owner && (data.owner.catName || data.owner.nick)) || '它',
          visitors: visitors,
          ownerCat: snap.cat || null,
          outAt: (data.owner && data.owner.outAt) || null
        };
        renderHomeMode();
      }

    });
  }

  // 串门时 1 秒刷，平时 5 秒
  function scheduleWatch() {
    if (watchTimer) root.clearTimeout(watchTimer);
    var inRoom = !!(currentRoom || roomChat.length);
    watchTimer = root.setTimeout(watchRoom, inRoom ? 1000 : 5000);
  }

  // 按 currentRoom 重画小屋：猫、属性、访客、门的开合
  function renderHomeMode() {
    var visiting = currentRoom && !currentRoom.isOwner;
    var hostOwn = currentRoom && currentRoom.isOwner;

    // 门：在别人家显示「开着的门」
    var door = $('btnDoor');
    if (door) door.classList.toggle('is-open', !!visiting);

    // 猫下面的说明
    var bondText = $('bondText');
    var tag = doc.getElementById('visitingTag');
    if (visiting) {
      if (!tag) {
        tag = doc.createElement('div');
        tag.id = 'visitingTag';
        tag.className = 'visiting-tag';
        UI.el.bondText.parentNode.appendChild(tag);
      }
      tag.textContent = '在 ' + currentRoom.ownerName + ' 家';
      tag.style.display = '';
      UI.el.bondText.style.display = 'none';
    } else {
      if (tag) tag.style.display = 'none';
      UI.el.bondText.style.display = '';
    }

    // 属性：串门时显示主人家的
    if (visiting && currentRoom.ownerCat) {
      UI.renderAttrs({ cat: currentRoom.ownerCat });
    } else {
      UI.renderAttrs(state);
      UI.renderBond(state, Logic.isSleeping(Date.now()));
    }

    // 只在访客名单变化时重建格子，否则会把头上的气泡冲掉
    var sig = JSON.stringify(currentRoom ? currentRoom.visitors : []);
    if (sig !== lastVisitorsSig) {
      UI.renderVisitSlots(currentRoom ? currentRoom.visitors : []);
      lastVisitorsSig = sig;
    }

    // 主人不在家：猫的位置立一块木牌
    var sign = catSign;
    var catWrap = UI.el.catWrap;
    var outAt = currentRoom && currentRoom.outAt;
    if (sign) {
      if (outAt) {
        sign.classList.remove('is-hidden');
        signLine1.textContent = '在 ' + outAt.name + ' 家串门中';
        sign.setAttribute('data-out', outAt.id);
        if (catWrap) catWrap.style.visibility = 'hidden';
      } else {
        sign.classList.add('is-hidden');
        if (catWrap) catWrap.style.visibility = '';
      }
    }

    // 聊天区常驻：没人时也能留言，等人来了再看
    var chatBtn = btnChat;
    if (chatBtn) chatBtn.classList.remove('is-hidden');
  }


  function renderVisitActions() {
    var acts = [
      { id: 'pet', name: '摸摸它' },
      { id: 'feed', name: '喂一口' },
      { id: 'wash', name: '洗个澡' },
      { id: 'play', name: '陪它玩' },
      { id: 'note', name: '留字条' }
    ];
    var html = '';
    for (var i = 0; i < acts.length; i++) {
      html += '<button class="vr-act" data-vact="' + acts[i].id + '">' + acts[i].name + '</button>';
    }
    $('vrActions').innerHTML = html;
  }

  function visitActInRoom(act) {
    if (!currentRoom) return;
    if (act === 'note') {
      visitTarget = { id: currentRoom.ownerId, name: currentRoom.ownerName };
      openNote();
      return;
    }
    if ((state.daily.visits | 0) >= 6) { UI.toast('今天串门够多了，改天吧'); return; }

    var effects = {};
    if (act === 'pet') effects.mood = 4;
    else if (act === 'feed') effects.fullness = 8;
    else if (act === 'wash') effects.clean = 10;
    else if (act === 'play') { effects.energy = 6; effects.mood = 3; }
    else return;

    Net.api(state, '/api/visit', {
      toId: currentRoom.ownerId,
      action: act,
      effects: effects,
      text: '',
      dailyDate: Logic.localDateKey(Date.now())
    }, function (err, data) {
      if (err || !data || data.error) {
        UI.toast(data && data.error === 'quota' ? '今天串门够多了' : '没送出去，等会儿再试');
        return;
      }
      state.daily.visits = (state.daily.visits | 0) + 1;
      save();
      syncNow(true);
      UI.toast('它好像挺开心');
      vibrate(8);
    });
  }
  /* ---------------------------------------------------------- 串门 */

  function openVisit(el) {
    var idx = parseInt(el.getAttribute('data-slot'), 10);
    var slot = roomSlots[idx];
    if (!slot || slot.empty || slot.me) return;
    if (!state.net.token) { UI.toast(Data.TEXTS.needNet); return; }
    visitTarget = slot;
    UI.showVisit({
      name: slot.name,
      remain: {
        visit: 6 - (state.daily.visits | 0),
        gift: 5 - (state.daily.giftsSent | 0)
      }
    });
  }

  function doVisit(act) {
    if (!visitTarget) return;
    if (act === 'gift') {
      UI.hideVisit();
      openGiftPicker();
      return;
    }

    if (act === 'note') {
      UI.hideVisit();
      openNote();
      return;
    }

    var effects = {};
    var verb = '';
    if (act === 'pet') { effects.mood = 4; verb = '摸了摸你的猫'; }
    else if (act === 'feed') { effects.fullness = 8; verb = '喂了你的猫一口'; }
    else if (act === 'wash') { effects.clean = 10; verb = '给你的猫洗了个澡'; }
    else if (act === 'play') { effects.energy = 6; effects.mood = 3; verb = '陪你的猫玩了一会儿'; }
    else if (act === 'note') { verb = '来你家坐了坐'; }
    else return;

    if (act !== 'note') {
      if ((state.daily.visits | 0) >= 6) { UI.toast('今天串门够多了，改天吧'); return; }
    }

    UI.hideVisit();
    Net.api(state, '/api/visit', {
      toId: visitTarget.id,
      action: act,
      effects: effects,
      text: ''
    }, function (err) {
      if (err) { UI.toast('没送出去，等会儿再试'); return; }
      state.daily.visits = (state.daily.visits | 0) + 1;
      save();
      syncNow(true);
      UI.toast('她下次上线会看到');
      vibrate(10);
    });
  }

  function openNote() {
    if (!visitTarget) return;
    if (!state.net.token) { UI.toast(Data.TEXTS.needNet); return; }
    $('noteInput').value = '';
    $('noteCount').textContent = '0';
    $('noteOverlay').classList.add('is-open');
  }

  function closeNote() {
    $('noteOverlay').classList.remove('is-open');
  }

  function sendNote() {
    if (!visitTarget) return;
    var text = $('noteInput').value.replace(/^\s+|\s+$/g, '');
    if (!text) { UI.toast('写点什么吧'); return; }

    Net.api(state, '/api/visit', {
      toId: visitTarget.id,
      action: 'note',
      effects: {},
      text: text,
      dailyDate: Logic.localDateKey(Date.now())
    }, function (err, data) {
      if (err || !data || data.error) {
        UI.toast(data && data.error === 'quota' ? '今天串门够多了' : '没送出去，等会儿再试');
        return;
      }
      save();
      syncNow(true);
      closeNote();
      UI.toast('字条留在她家了');
      Audio.play('tap');
      vibrate(10);
    });
  }
  // 消息/邮件里附带的东西，点开看详情（只读，不能直接使用）
  function openMailPrize(msg) {
    if (!msg || !msg.prizeId) return;
    var p = Data.prizeById(msg.prizeId);
    if (!p) return;
    var kindMap = { gift: 'gift', mail: 'mail', visit: 'gift', event: 'event', system: 'event' };
    UI.showItem({
      uid: '',
      prizeId: msg.prizeId,
      timeMs: msg.timeMs,
      used: false,
      from: { kind: kindMap[msg.kind] || 'event', id: msg.fromId || '', name: msg.fromName || '' }
    }, true);
  }
  // 打开一张收到的字条
  function openNoteRead(msg) {
    var m = /「([\s\S]*?)」/.exec(msg.text || '');
    UI.showNoteRead({
      from: msg.fromName || '',
      text: m ? m[1] : (msg.text || ''),
      timeMs: msg.timeMs
    });
  }
  function openGiftPicker() {
    if (!visitTarget) return;
    if ((state.daily.giftsSent | 0) >= 5) { UI.toast('今天送得够多了'); return; }
    if (state.hearts < 1) { UI.toast('送礼要花一枚爱心'); return; }
    var pool = unusedItems();
    if (!pool.length) { UI.toast('仓库里没有能送的东西'); return; }
    UI.showGiftPicker(pool);
  }

  function sendGift(uid) {
    var item = getItem(uid);
    if (!item || item.used) { UI.toast('这件送不了'); return; }
    if (!visitTarget) return;
    if (state.hearts < 1) { UI.toast('送礼要花一枚爱心'); return; }

    Net.api(state, '/api/gift', {
      toId: visitTarget.id,
      uid: item.uid,
      prizeId: item.prizeId
    }, function (err) {
      if (err) { UI.toast('没送出去，等会儿再试'); return; }
      var idx = state.items.indexOf(item);
      if (idx >= 0) state.items.splice(idx, 1);
      state.hearts -= 1;
      state.daily.giftsSent = (state.daily.giftsSent | 0) + 1;
      save();
      syncNow(true);
      updateTop(true);
      UI.hideGiftPicker();
      UI.toast('送出去了');
      Audio.play('heart');
    });
  }

  /* ---------------------------------------------------------- 房间聊天 */

  // 谁说的就冒在谁的猫旁边
  function bubbleFor(fromId, text) {
    var body = text;
    if (!currentRoom) { UI.bubble(body); return; }

    if (currentRoom.isOwner) {
      // 在自己家：主人在中间，访客在四角
      if (fromId === state.net.playerId) { UI.bubble(body); return; }
    } else {
      // 在别人家：主人在中间
      if (fromId === currentRoom.ownerId) { UI.bubble(body); return; }
    }

    var list = currentRoom.visitors || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === fromId) { UI.visitorBubble(i, body); return; }
    }
    UI.bubble(body);
  }


  function renderChat() {
    var body = $('chatBody');
    if (!body) return;
    var head = $('chatHead');
    if (head) {
      head.innerHTML = '聊天<span>' + (currentRoom && !currentRoom.isOwner ? '在 ' + currentRoom.ownerName + ' 家' : '我家客厅') + '</span>';
    }
    if (!roomChat.length) {
      body.innerHTML = '<div class="chat-empty">还没人说话。有人来串门时这里会有提示。</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < roomChat.length; i++) {
      var m = roomChat[i];
      var cls = 'chat-row';
      if (m.kind === 'join' || m.kind === 'leave') cls += ' is-sys';
      else if (m.fromId === state.net.playerId) cls += ' is-me';
      html += '<div class="' + cls + '">';
      if (m.kind === 'talk') html += '<div class="who">' + (m.fromId === state.net.playerId ? '我' : esc(m.name)) + '</div>';
      html += '<div class="what">' + esc(m.text) + '</div></div>';
    }
    body.innerHTML = html;
    body.scrollTop = body.scrollHeight;
  }

  function openChat() {
    renderChat();
    $('chatOverlay').classList.add('is-open');
    if ($('chatDot')) $('chatDot').classList.remove('is-on');
    root.setTimeout(function () {
      var b = $('chatBody');
      if (b) b.scrollTop = b.scrollHeight;
    }, 60);
  }

  function closeChat() {
    $('chatOverlay').classList.remove('is-open');
  }

  function sendChat() {
    var input = $('chatInput');
    var text = input.value.replace(/^\s+|\s+$/g, '');
    if (!text) return;
    Net.api(state, '/api/room/chat', { text: text }, function (err, data) {
      if (err || !data || data.error) { UI.toast('没发出去'); return; }
      input.value = '';
      roomChat = data.chat || roomChat;
      roomChatSeen = roomChat.length;
      renderChat();
      // 发完把面板收起来，让猫旁边的气泡露出来
      closeChat();
      bubbleFor(state.net.playerId, '「' + clip(text) + '」');
    });
  }
  /* ---------------------------------------------------------- 设置 */

  function openSettings() {
    $('nameInput').value = state.catName || '';
    $('playerId').value = state.net.playerId || '';
    $('serverInput').value = state.net.serverUrl || Data.SERVER_URL;
    $('swSound').classList.toggle('is-on', !!state.settings.sound);
    $('swSound').setAttribute('aria-checked', state.settings.sound ? 'true' : 'false');
    $('swHaptics').classList.toggle('is-on', !!state.settings.haptics);
    $('swHaptics').setAttribute('aria-checked', state.settings.haptics ? 'true' : 'false');
    $('sheetFoot').textContent = 'gift · v2\n记录存在这台手机上，联网只是让它能被看见';
    refreshSyncLabel();
    renderFriendRequests();
    $('settingsOverlay').classList.add('is-open');
  }

  function closeSettings() {
    var name = $('nameInput').value.replace(/^\s+|\s+$/g, '');
    if (name && name !== state.catName) {
      state.catName = name;
      save();
    }

    var srv = $('serverInput').value.replace(/^\s+|\s+$/g, '');
    if (srv && srv !== state.net.serverUrl) {
      state.net.serverUrl = srv;
      save();
      syncNow(true);
    }
    $('settingsOverlay').classList.remove('is-open');
  }

  function renderFriendRequests() {
    var host = $('friendRequests');
    if (!host) return;
    var list = state.friendRequests || [];
    if (!list.length) { host.innerHTML = ''; return; }
    var html = '<div class="field-label">想加你好友（点一下就同意）</div>';
    for (var i = 0; i < list.length; i++) {
      var f = list[i];
      html += '<button class="row-btn" data-accept="' + f.id + '">' +
        (f.nick || '有人') + ' 想加你好友 <span>' + f.id + '</span></button>';
    }
    host.innerHTML = html;
  }
  function doExport() {
    var ok = Store.exportFile(state);
    UI.toast(ok ? '存档已导出到「下载」目录' : '导出失败了');
  }

  function doImport(file) {
    if (!file) return;
    var reader = new root.FileReader();
    reader.onload = function () {
      var obj = null;
      try { obj = JSON.parse(String(reader.result)); } catch (e) {
        UI.toast('这个文件读不出来');
        return;
      }
      if (!obj || typeof obj !== 'object' || !obj.hasOwnProperty('items')) {
        UI.toast('这好像不是 gift 的存档');
        return;
      }
      var now = Date.now();
      state = Logic.migrate(obj, now);
      Logic.rollDay(state, now);
      lastDay = state.lastDailyGrantDate;
      save();
      openPrize = null;
      openRarity = null;
      renderAll();
      $('settingsOverlay').classList.remove('is-open');
      UI.toast('存档已导入');
    };
    reader.readAsText(file);
  }

  function resetAll() {
    Store.clear();
    var now = Date.now();
    state = Logic.migrate(Logic.defaultState(now), now);
    Logic.rollDay(state, now);
    lastDay = state.lastDailyGrantDate;
    save();
    openPrize = null;
    openRarity = null;
    $('settingsOverlay').classList.remove('is-open');
    switchView('home');
    renderAll();
    showWelcome();
  }

  /* ---------------------------------------------------------- 欢迎 */

  function showWelcome() {
    prepareWelcomeCat();
    var overlay = $('welcomeOverlay');
    $('welcomeTitle').textContent = Data.TEXTS.welcomeTitle;
    $('welcomeBody').textContent = Data.TEXTS.welcomeBody;
    $('welcomeInput').placeholder = Data.TEXTS.welcomePlaceholder;
    $('welcomeBtn').textContent = Data.TEXTS.welcomeButton;
    $('welcomeTip').textContent = '';
    $('welcomeInput').value = '';
    overlay.classList.add('is-open');
  }

  function prepareWelcomeCat() {
    var host = $('welcomeCat');
    var src = $('cat');
    if (!host || !src || host.getAttribute('data-ready') === '1') return;
    var clone = src.cloneNode(true);
    clone.removeAttribute('id');
    clone.setAttribute('class', 'cat welcome-cat-svg');
    host.innerHTML = '';
    host.appendChild(clone);
    host.setAttribute('data-ready', '1');
  }

  function finishWelcome() {
    var input = $('welcomeInput');
    var name = input.value.replace(/^\s+|\s+$/g, '');
    if (!name) {
      $('welcomeTip').textContent = Data.TEXTS.welcomeEmpty;
      return;
    }
    state.catName = name;
    save();
    $('welcomeOverlay').classList.remove('is-open');
    UI.toast(Data.TEXTS.dailyGrant);
    renderAll();

    if (!state.net.nick) state.net.nick = name;
    // 有网就顺手注册/同步一次
    syncNow(true);
  }

  /* ---------------------------------------------------------- 猫的动画 */

  function startCatAnimation() {
    var tails = doc.getElementsByClassName('cat-tail-path');
    if (tails.length) {
      var t0 = Date.now();
      var frame = function () {
        var t = (Date.now() - t0) / 1000;
        var sleeping = Logic.isSleeping(Date.now());
        var whip = UI.el.catWrap.classList.contains('is-tailwhip');
        var amp = sleeping ? 2.6 : (whip ? 15 : 8.5);
        var spd = sleeping ? 1.05 : (whip ? 4.4 : 1.9);
        var a = Math.sin(t * spd) * amp;
        var tr = 'rotate(' + a.toFixed(2) + ' 158 244)';
        for (var i = 0; i < tails.length; i++) {
          tails[i].setAttribute('transform', tr);
        }
        root.requestAnimationFrame(frame);
      };
      root.requestAnimationFrame(frame);
    }

    var blinkLoop = function () {
      var delay = 3200 + Math.random() * 5200;
      root.setTimeout(function () {
        if (state && !Logic.isSleeping(Date.now())) UI.blink();
        blinkLoop();
      }, delay);
    };
    blinkLoop();
  }

  /* ---------------------------------------------------------- 事件绑定 */

  function bindEvents() {
    var tabs = doc.querySelectorAll('#tabbar .tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        switchView(this.getAttribute('data-view'));
      });
    }

    $('boxWrap').addEventListener('click', function (e) {
      e.preventDefault();
      tapBox();
    });

    UI.el.catWrap.addEventListener('click', function (e) {
      e.preventDefault();
      tapCat();
    });

    $('btnStar').addEventListener('click', function (e) {
      e.preventDefault();
      openStar();
    });

    /* 支付选择 */
    $('payHeart').addEventListener('click', function () { drawNow('heart'); });
    $('payStar').addEventListener('click', function () { drawNow('star'); });
    $('payCancel').addEventListener('click', function () { UI.hidePay(); });
    $('payOverlay').addEventListener('click', function (e) {
      if (e.target === this) UI.hidePay();
    });

    noteReadOk.addEventListener('click', function () { UI.hideNoteRead(); });
    noteReadOverlay.addEventListener('click', function (e) { if (e.target === this) UI.hideNoteRead(); });

    /* ---- 木牌 / 聊天 ---- */
    if ($('catSign')) {
      $('catSign').addEventListener('click', function () {
        var outId = this.getAttribute('data-out');
        if (outId) enterRoomAt(outId, true);
      });
    }
    $('btnChat').addEventListener('click', openChat);
    $('chatClose').addEventListener('click', closeChat);
    $('chatOverlay').addEventListener('click', function (e) {
      if (e.target === this) closeChat();
    });
    $('chatSend').addEventListener('click', sendChat);
    $('chatInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.keyCode === 13) sendChat();
    });
    /* ---- 串门 ---- */
    $('btnDoor').addEventListener('click', function (e) {
      e.preventDefault();
      openRoomList();
    });
    $('btnDoorInRoom').addEventListener('click', function (e) {
      e.preventDefault();
      openRoomList();
    });
    $('vrHome').addEventListener('click', function (e) {
      e.preventDefault();
      leaveRoomToHome();
    });
    $('roomListClose').addEventListener('click', function () {
      $('roomListOverlay').classList.remove('is-open');
    });
    $('roomListOverlay').addEventListener('click', function (e) {
      if (e.target === this) this.classList.remove('is-open');
    });
    $('roomList').addEventListener('click', function (e) {
      var btn = closest(e.target, '.room-item');
      if (!btn) return;
      enterRoomAt(btn.getAttribute('data-room'));
    });
    $('vrActions').addEventListener('click', function (e) {
      var btn = closest(e.target, '[data-vact]');
      if (!btn) return;
      visitActInRoom(btn.getAttribute('data-vact'));
    });
    $('vrBox').addEventListener('click', function (e) {
      e.preventDefault();
      tapBox();
    });
    renderVisitActions();
    /* 奖品 */
    UI.el.prizeAccept.addEventListener('click', acceptPrize);
    UI.el.prizeUse.addEventListener('click', usePrizeNow);

    /* 单件详情 */
    UI.el.itemBackdrop.addEventListener('click', function () { UI.hideItem(); });
    UI.el.itemOverlay.addEventListener('click', function (e) {
      if (e.target === this) UI.hideItem();
    });
    UI.el.itemUse.addEventListener('click', function () {
      var uid = this.getAttribute('data-uid');
      if (uid) { applyUse(uid); UI.hideItem(); }
    });

    /* 事件卡 */
    $('eventOk').addEventListener('click', closeEvent);

    /* 串门 */
    $('visitClose').addEventListener('click', function () { UI.hideVisit(); });
    $('visitOverlay').addEventListener('click', function (e) {
      if (e.target === this) UI.hideVisit();
    });
    if (UI.el.visitFilters) {
      UI.el.visitFilters.addEventListener('click', function (e) {
        var c = closest(e.target, '[data-gcat]');
        if (c) { UI.setGiftFilter('cat', c.getAttribute('data-gcat')); return; }
        var q = closest(e.target, '[data-gq]');
        if (q) { UI.setGiftFilter('q', q.getAttribute('data-gq')); }
      });
    }

    $('noteOk').addEventListener('click', sendNote);
    $('noteCancel').addEventListener('click', closeNote);
    $('noteOverlay').addEventListener('click', function (e) {
      if (e.target === this) closeNote();
    });
    $('noteInput').addEventListener('input', function () {
      $('noteCount').textContent = String(this.value.length);
    });

    UI.el.visitGrid.addEventListener('click', function (e) {
      var giftBtn = closest(e.target, '[data-gift]');
      if (giftBtn) { sendGift(giftBtn.getAttribute('data-gift')); return; }
      var btn = closest(e.target, '.visit-btn');
      if (!btn) return;
      if (btn.classList.contains('is-off')) return;
      doVisit(btn.getAttribute('data-act'));
    });

    /* 小游戏 */
    $('starDone').addEventListener('click', closeStar);
    $('starQuit').addEventListener('click', function () {
      if (starPlaying) { Game.stop(); finishStar(0); }
    });

    /* 仓库 */
    $('whModeSeg').addEventListener('click', function (e) {
      var btn = closest(e.target, '.seg-btn');
      if (!btn) return;
      var mode = btn.getAttribute('data-mode');
      if (mode === whMode) return;
      whMode = mode;
      openPrize = null;
      openRarity = null;
      var btns = this.querySelectorAll('.seg-btn');
      for (var k = 0; k < btns.length; k++) {
        btns[k].classList.toggle('is-active', btns[k].getAttribute('data-mode') === mode);
      }
      UI.renderWarehouse(state, whMode, whSort, whCat, openRarity, openPrize);
    });

    $('catBar').addEventListener('click', function (e) {
      var btn = closest(e.target, '.cat-btn');
      if (!btn) return;
      whCat = btn.getAttribute('data-cat');
      openPrize = null;
      openRarity = null;
      var btns = this.querySelectorAll('.cat-btn');
      for (var k = 0; k < btns.length; k++) {
        btns[k].classList.toggle('is-active', btns[k].getAttribute('data-cat') === whCat);
      }
      UI.renderWarehouse(state, whMode, whSort, whCat, openRarity, openPrize);
    });

    UI.el.warehouseBody.addEventListener('click', function (e) {
      var sortBtn = closest(e.target, '.sort-btn');
      if (sortBtn) {
        whSort = sortBtn.getAttribute('data-sort');
        openPrize = null;
        UI.renderWarehouse(state, whMode, whSort, whCat, openRarity, openPrize);
        return;
      }

      var timeItem = closest(e.target, '.time-item');
      if (timeItem) {
        var tuid = timeItem.getAttribute('data-uid');
        var titem = tuid ? getItem(tuid) : null;
        if (titem) UI.showItem(titem);
        return;
      }

      var head = closest(e.target, '.rarity-head');
      if (head) {
        var row = closest(head, '.rarity-row');
        var rid = row.getAttribute('data-rarity');
        openRarity = (openRarity === rid) ? null : rid;
        openPrize = null;
        UI.renderWarehouse(state, whMode, whSort, whCat, openRarity, openPrize);
        return;
      }

      var tile = closest(e.target, '.prize-tile');
      if (tile) {
        var pid = tile.getAttribute('data-prize');
        openPrize = (openPrize === pid) ? null : pid;
        UI.renderWarehouse(state, whMode, whSort, whCat, openRarity, openPrize);
        return;
      }

      var flat = closest(e.target, '.flat-item');
      if (flat) {
        var uid = flat.getAttribute('data-item');
        var item = uid ? getItem(uid) : null;
        if (item) UI.showItem(item);
        return;
      }
    });

    /* 信箱 */
    $('mailSeg').addEventListener('click', function (e) {
      var btn = closest(e.target, '.seg-btn');
      if (!btn) return;
      mailTab = btn.getAttribute('data-mode');
      var btns = this.querySelectorAll('.seg-btn');
      for (var k = 0; k < btns.length; k++) {
        btns[k].classList.toggle('is-active', btns[k].getAttribute('data-mode') === mailTab);
      }
      UI.renderMail(state, mailTab);
    });

    UI.el.mailBody.addEventListener('click', function (e) {
      var row = closest(e.target, '.mail-item');
      if (!row) return;
      var mid = row.getAttribute('data-msg');
      if (!mid) return;
      for (var i = 0; i < state.messages.length; i++) {
        if (state.messages[i].id === mid) {
          var msg = state.messages[i];
          if (msg.prizeId) openMailPrize(msg);
          else if (msg.kind === 'visit' && msg.text && msg.text.indexOf('字条') >= 0) openNoteRead(msg);
          break;
        }
      }
    });
    /* 房间 */
    UI.el.roomGrid.addEventListener('click', function (e) {
      var cell = closest(e.target, '.room-cell');
      if (!cell) return;
      if (cell.classList.contains('is-empty')) return;
      openVisit(cell);
    });

    /* 设置 */
    $('btnSettings').addEventListener('click', openSettings);
    $('btnCloseSettings').addEventListener('click', closeSettings);
    $('settingsOverlay').addEventListener('click', function (e) {
      if (e.target === this) closeSettings();
    });

    $('swSound').addEventListener('click', function () {
      state.settings.sound = !state.settings.sound;
      Audio.enabled = !!state.settings.sound;
      this.classList.toggle('is-on', !!state.settings.sound);
      this.setAttribute('aria-checked', state.settings.sound ? 'true' : 'false');
      save();
      if (state.settings.sound) Audio.play('tap');
    });

    $('swHaptics').addEventListener('click', function () {
      state.settings.haptics = !state.settings.haptics;
      this.classList.toggle('is-on', !!state.settings.haptics);
      this.setAttribute('aria-checked', state.settings.haptics ? 'true' : 'false');
      save();
      vibrate(12);
    });

    $('btnSync').addEventListener('click', function () { syncNow(false); });

    $('friendRequests').addEventListener('click', function (e) {
      var btn = closest(e.target, '[data-accept]');
      if (!btn) return;
      var fid = btn.getAttribute('data-accept');
      Net.api(state, '/api/friend/accept', { fromId: fid }, function (err, data) {
        if (err || !data || data.error) { UI.toast('没同意成功，等会儿再试'); return; }
        UI.toast('你们现在是好友了');
        syncNow(false);
        closeSettings();
      });
    });

    $('btnAddFriend').addEventListener('click', function () {
      if (!state.net.token) { UI.toast('先同步一次，拿到你的 ID'); return; }
      $('friendOverlay').classList.add('is-open');
      $('friendInput').value = '';
    });

    $('friendOk').addEventListener('click', function () {
      var id = $('friendInput').value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (id.length < 8) { UI.toast('ID 是 8 位'); return; }
      Net.api(state, '/api/friend/request', { toId: id }, function (err, data) {
        if (err || !data) { UI.toast('没发出去，稍后再试'); return; }
        if (data.error === 'no-player') { UI.toast('没找到这个 ID'); return; }
        if (data.error === 'self') { UI.toast('那是你自己的 ID'); return; }
        if (data.accepted) {
          UI.toast('你们已经是好友了');
        } else {
          UI.toast('请求已发出，等她同意');
        }
        $('friendOverlay').classList.remove('is-open');
        // 本地也存成 XXXX-XXXX，和服务器返回的 ID 对上
        var fid = id.length === 8 ? (id.slice(0, 4) + '-' + id.slice(4)) : id;
        var already = false;
        for (var q = 0; q < state.friends.length; q++) {
          if (state.friends[q].id === fid) { already = true; break; }
        }
        if (!already) {
          state.friends.push({ id: fid, nick: '', catName: '', status: 'pending', lastSeenMs: 0, snapshot: null });
        }
        save();
        syncNow(true);
      });
    });

    $('friendCancel').addEventListener('click', function () {
      $('friendOverlay').classList.remove('is-open');
    });

    $('btnExport').addEventListener('click', doExport);
    $('btnImport').addEventListener('click', function () { $('fileInput').click(); });
    $('fileInput').addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (f) doImport(f);
      this.value = '';
    });

    var resetArmed = false;
    var resetTimer = null;
    $('btnReset').addEventListener('click', function () {
      var btn = this;
      if (!resetArmed) {
        resetArmed = true;
        btn.textContent = '再点一次，清空所有记录';
        if (resetTimer) root.clearTimeout(resetTimer);
        resetTimer = root.setTimeout(function () {
          resetArmed = false;
          btn.textContent = '清除数据';
        }, 3200);
        return;
      }
      resetArmed = false;
      if (resetTimer) root.clearTimeout(resetTimer);
      btn.textContent = '清除数据';
      resetAll();
    });

    /* 欢迎 */
    $('welcomeBtn').addEventListener('click', finishWelcome);
    $('welcomeInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.keyCode === 13) finishWelcome();
    });

    /* 回前台 */
    doc.addEventListener('visibilitychange', function () {
      if (!doc.hidden) {
        tick();
        syncNow(true);
      }
    });
    root.addEventListener('focus', function () { tick(); });
  }

  /* ---------------------------------------------------------- 启动 */

  function boot() {
    var now = Date.now();

    var raw = Store.read();
    var fresh = !raw;

    state = Logic.migrate(raw || Logic.defaultState(now), now);
    Logic.decayCat(state, now);
    Logic.rollDay(state, now);
    Logic.checkMoodBonus(state);
    lastDay = state.lastDailyGrantDate;

    Audio.enabled = !!state.settings.sound;

    UI.init();
    bindEvents();

    save();
    renderAll();
    startCatAnimation();

    if (fresh && !state.catName) showWelcome();

    tick();
    clockTimer = root.setInterval(clockTick, 20000);

    // 联网：静默进行，失败就当单机
    if (Net) {
      setNet(false, '');
      root.setTimeout(function () { syncNow(true); }, 1200);
      syncTimer = root.setInterval(function () { syncNow(true); }, 10000);
      scheduleWatch();
      root.setTimeout(watchRoom, 2500);
    } else {
      UI.setNet(false, '离线');
    }
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})(typeof window !== 'undefined' ? window : globalThis);
