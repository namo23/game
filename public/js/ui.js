/* ==========================================================================
   gift v2 — 渲染层
   只负责把状态画到 DOM 上，不改变状态。
   ========================================================================== */
(function (root) {
  'use strict';

  var Data = root.GiftData;
  var Logic = root.GiftLogic;
  var doc = root.document;

  function $(id) { return doc.getElementById(id); }

  function iconSvg(name) {
    var body = Data.ICONS[name] || '';
    return '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  }

  function orbStyle(r) {
    return 'background:radial-gradient(circle at 34% 26%, #FFFFFF 0%, ' +
      r.color + ' 46%, ' + r.edge + ' 100%);';
  }

  function orbTextColor(r) {
    return (r.id === 'white') ? r.deep : '#FFFFFF';
  }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function catSvgCopy() {
    var src = $('cat');
    if (!src) return '';
    var html = src.outerHTML || '';
    return html.replace(' id="cat"', '');
  }

  var UI = {
    el: {},
    _miniCat: '',

    init: function () {
      this.el = {
        heartBox: $('heartBox'),
        heartCount: $('heartCount'),
        starBox: $('starBox'),
        starCount: $('starCount'),
        netBadge: $('netBadge'),
        btnStar: $('btnStar'),
        attrs: $('attrs'),
        bondFill: $('bondFill'),
        bondShine: $('bondShine'),
        bondText: $('bondText'),
        bubbleSlot: $('bubbleSlot'),
        catWrap: $('catWrap'),
        boxWrap: $('boxWrap'),
        warehouseBody: $('warehouseBody'),
        whCount: $('whCount'),
        pityBody: $('pityBody'),
        roomGrid: $('roomGrid'),
        roomTitle: $('roomTitle'),
        roomStatus: $('roomStatus'),
        mailBody: $('mailBody'),
        mailCount: $('mailCount'),
        mailDot: $('mailDot'),
        roomList: $('roomList'),
        vrBox: $('vrBox'),
        vrOwner: $('vrOwner'),
        roomDot: $('roomDot'),
        toast: $('toast'),

        prizeOverlay: $('prizeOverlay'),
        prizeCard: $('prizeCard'),
        prizeRarity: $('prizeRarity'),
        prizeIcon: $('prizeIcon'),
        prizeName: $('prizeName'),
        prizeDesc: $('prizeDesc'),
        prizeMeta: $('prizeMeta'),
        prizeTime: $('prizeMeta'),
        prizeAccept: $('prizeAccept'),
        prizeUse: $('prizeUse'),

        itemOverlay: $('itemOverlay'),
        itemIcon: $('itemIcon'),
        itemName: $('itemName'),
        itemRarity: $('itemRarity'),
        itemEffect: $('itemEffect'),
        itemSource: $('itemSource'),
        itemTime: $('itemTime'),
        itemUse: $('itemUse'),
        itemBackdrop: $('itemBackdrop'),

        payOverlay: $('payOverlay'),
        payHeart: $('payHeart'),
        payStar: $('payStar'),
        payHeartHave: $('payHeartHave'),
        payStarHave: $('payStarHave'),

        eventOverlay: $('eventOverlay'),
        eventCard: $('eventCard'),
        eventTag: $('eventTag'),
        eventText: $('eventText'),
        eventEffects: $('eventEffects'),

        visitOverlay: $('visitOverlay'),
        visitHead: $('visitHead'),
        visitGrid: $('visitGrid'),
        visitFilters: $('visitFilters'),

        starOverlay: $('starOverlay'),
        starTime: $('starTime'),
        starCaught: $('starCaught'),
        starCombo: $('starCombo'),
        starResultNum: $('starResultNum'),
        starResultHint: $('starResultHint')
      };
    },

    /* ------------------------------------------------------ 顶部 */

    _bump: function (box) {
      if (!box) return;
      box.classList.remove('is-beat');
      void box.offsetWidth;
      box.classList.add('is-beat');
      root.setTimeout(function () { box.classList.remove('is-beat'); }, 540);
    },

    setHearts: function (n, animate) {
      var el = this.el.heartCount;
      if (el.textContent !== String(n)) el.textContent = String(n);
      if (animate) this._bump(this.el.heartBox);
    },

    setStars: function (n, animate) {
      var el = this.el.starCount;
      if (el.textContent !== String(n)) el.textContent = String(n);
      if (animate) this._bump(this.el.starBox);
    },

    setNet: function (online, text) {
      var b = this.el.netBadge;
      if (!b) return;
      b.textContent = text || (online ? '已连接' : '离线');
      b.classList.toggle('is-on', !!online);
    },

    setStarEntry: function (open) {
      var b = this.el.btnStar;
      if (!b) return;
      b.classList.toggle('is-off', !open);
    },

    /* ------------------------------------------------------ 属性 */

    renderAttrs: function (state) {
      var host = this.el.attrs;
      if (!host) return;
      // 串门时传进来的是主人家的猫
      var cat = (state && state.cat) ? state.cat : (state || {});
      var rows = host.querySelectorAll('.attr');
      for (var i = 0; i < rows.length; i++) {
        var key = rows[i].getAttribute('data-attr');
        var v = cat[key];
        if (typeof v !== 'number') v = 0;
        var fill = rows[i].querySelector('.attr-fill');
        var num = rows[i].querySelector('.attr-num');
        if (fill) fill.style.width = Math.max(0, Math.min(100, v)) + '%';
        if (num && num.textContent !== String(v)) num.textContent = String(v);
        var low = (key === 'mood' ? v < Logic.CONFIG.sadAt : v < 30);
        rows[i].classList.toggle('is-low', low);
      }
      if (state && state.cat) this.setCatMood(state);
    },

    setCatMood: function (state) {
      var w = this.el.catWrap;
      if (!w) return;
      var f = Logic.moodFlags(state);
      w.classList.toggle('is-dirty', f.dirty);
      w.classList.toggle('is-hungry', f.hungry);
      w.classList.toggle('is-tired', f.tired);
      w.classList.toggle('is-sad', f.sad);
    },

    /* ------------------------------------------------------ 好感度 */

    renderBond: function (state, sleeping) {
      var pet = state.pet;
      var pct = pet.need > 0 ? (pet.progress / pet.need) * 100 : 0;
      if (pct > 100) pct = 100;
      this.el.bondFill.style.width = pct + '%';

      var text;
      var hint = false;
      var f = Logic.moodFlags(state);

      if (sleeping) {
        text = '她睡着了，轻一点';
        hint = true;
      } else if (f.dirty) {
        text = '先去给她洗个澡吧';
        hint = true;
      } else {
        var left = Math.ceil(pet.need - pet.progress);
        if (left <= 0) left = 1;
        text = '还差 ' + left + ' 次，她会更开心';
      }

      if (this.el.bondText.textContent !== text) this.el.bondText.textContent = text;
      this.el.bondText.classList.toggle('is-hint', hint);
    },

    flashBond: function () {
      var shine = this.el.bondShine;
      shine.classList.remove('is-run');
      void shine.offsetWidth;
      shine.classList.add('is-run');
      var fill = this.el.bondFill;
      fill.classList.remove('is-full');
      void fill.offsetWidth;
      fill.classList.add('is-full');
      root.setTimeout(function () {
        shine.classList.remove('is-run');
        fill.classList.remove('is-full');
      }, 640);
    },

    /* ------------------------------------------------------ 气泡 */

    bubble: function (text, kind, ms) {
      var slot = this.el.bubbleSlot;
      slot.innerHTML = '';
      var b = doc.createElement('div');
      b.className = 'bubble';
      if (kind === 'sleep') b.style.background = '#FFF9F3';
      b.textContent = text;
      slot.appendChild(b);

      if (b.__timer) root.clearTimeout(b.__timer);
      b.__timer = root.setTimeout(function () {
        b.classList.add('is-out');
        root.setTimeout(function () {
          if (b.parentNode === slot) slot.removeChild(b);
        }, 260);
      }, ms || 5000);
    },

    clearBubble: function () {
      this.el.bubbleSlot.innerHTML = '';
    },

    /* ------------------------------------------------------ toast */

    toast: function (text, ms) {
      var t = this.el.toast;
      t.textContent = text;
      t.classList.add('is-show');
      if (this._toastTimer) root.clearTimeout(this._toastTimer);
      this._toastTimer = root.setTimeout(function () {
        t.classList.remove('is-show');
      }, ms || 2200);
    },

    /* ------------------------------------------------------ 猫动作 */

    setCatState: function (mode) {
      var w = this.el.catWrap;
      w.classList.remove('is-sleeping', 'is-blinking', 'is-tapped');
      if (mode === 'sleeping') w.classList.add('is-sleeping');
      if (mode === 'blinking') w.classList.add('is-blinking');
      if (mode === 'tapped') w.classList.add('is-tapped');
    },

    tapCat: function () {
      var w = this.el.catWrap;
      w.classList.remove('is-tapped');
      void w.offsetWidth;
      w.classList.add('is-tapped');
      root.setTimeout(function () { w.classList.remove('is-tapped'); }, 180);
    },

    blink: function () {
      var w = this.el.catWrap;
      if (w.classList.contains('is-sleeping')) return;
      w.classList.add('is-blinking');
      root.setTimeout(function () { w.classList.remove('is-blinking'); }, 140);
    },

    earTwitch: function () {
      var l = doc.querySelector('.cat-ear-l');
      var r = doc.querySelector('.cat-ear-r');
      if (!l || !r) return;
      var dur = 360;
      var t0 = Date.now();
      var frame = function () {
        var p = (Date.now() - t0) / dur;
        if (p > 1) {
          l.removeAttribute('transform');
          r.removeAttribute('transform');
          return;
        }
        var a = Math.sin(p * Math.PI * 3) * 8 * (1 - p);
        l.setAttribute('transform', 'rotate(' + (-a).toFixed(2) + ' 100 78)');
        r.setAttribute('transform', 'rotate(' + a.toFixed(2) + ' 140 78)');
        root.requestAnimationFrame(frame);
      };
      root.requestAnimationFrame(frame);
    },

    tailWhip: function () {
      var w = this.el.catWrap;
      w.classList.add('is-tailwhip');
      if (this._whipTimer) root.clearTimeout(this._whipTimer);
      this._whipTimer = root.setTimeout(function () {
        w.classList.remove('is-tailwhip');
      }, 700);
    },

    catReaction: function (anim) {
      if (anim === 'tail') this.tailWhip();
      else if (anim === 'ear') this.earTwitch();
      else if (anim === 'blink') this.blink();
    },

    // 某个访客头上的气泡（聊天用）
    visitorBubble: function (idx, text) {
      var slots = doc.querySelectorAll('#visitSlots .vs-item');
      var slot = slots[idx];
      if (!slot || slot.classList.contains('is-empty')) { this.bubble(text); return; }
      var b = slot.querySelector('.vs-bubble');
      if (!b) {
        b = doc.createElement('div');
        b.className = 'vs-bubble';
        slot.insertBefore(b, slot.firstChild);
      }
      b.textContent = text;
      b.classList.remove('is-out');
      if (b.__timer) root.clearTimeout(b.__timer);
      b.__timer = root.setTimeout(function () {
        b.classList.add('is-out');
        root.setTimeout(function () { b.classList.remove('is-out'); b.textContent = ''; }, 520);
      }, 5000);
    },
    /* ------------------------------------------------------ 礼盒 */

    shakeBox: function (done) {
      var w = this.el.boxWrap;
      w.classList.remove('is-shaking', 'is-open', 'is-glow');
      void w.offsetWidth;
      w.classList.add('is-shaking');
      root.setTimeout(function () {
        w.classList.remove('is-shaking');
        if (done) done();
      }, 520);
    },

    openBox: function () {
      var w = this.el.boxWrap;
      w.classList.add('is-open');
      var lid = doc.getElementById('boxLid');
      if (!lid) return;
      var dur = 430;
      var t0 = Date.now();
      var frame = function () {
        var p = (Date.now() - t0) / dur;
        if (p > 1) p = 1;
        var e = 1 - Math.pow(1 - p, 3);
        lid.setAttribute('transform',
          'translate(0,' + (-58 * e).toFixed(2) + ') rotate(' + (-13 * e).toFixed(2) + ' 100 60)');
        if (p < 1) root.requestAnimationFrame(frame);
      };
      root.requestAnimationFrame(frame);
    },

    glowBox: function (on) {
      this.el.boxWrap.classList.toggle('is-glow', !!on);
    },

    resetBox: function () {
      var w = this.el.boxWrap;
      w.classList.remove('is-shaking', 'is-open', 'is-glow');
      var lid = doc.getElementById('boxLid');
      if (lid) lid.removeAttribute('transform');
    },

    /* ------------------------------------------------------ 抽奖结果 */

    showPrize: function (res) {
      var r = Data.rarityById(res.rarity);
      var p = res.prize;
      var cat = Data.categoryById(p.category);

      this.el.prizeRarity.textContent = r.name + ' · ' + r.sub;
      this.el.prizeRarity.style.background = r.soft;
      this.el.prizeRarity.style.color = r.deep;

      this.el.prizeIcon.style.background = r.soft;
      this.el.prizeIcon.style.color = r.iconTint;
      this.el.prizeIcon.innerHTML = iconSvg(p.icon);

      this.el.prizeName.textContent = p.name;
      this.el.prizeDesc.textContent = p.desc;

      var src = Data.sourceText(res.item && res.item.from);
      this.el.prizeMeta.innerHTML =
        '<span class="source-tag">' + esc(cat.name) + '</span>' +
        '<span class="source-tag">' + esc(src) + '</span>' +
        '<span class="source-tag">' + Logic.formatDateTime(res.timeMs) + '</span>';

      this.el.prizeCard.classList.toggle('is-rare', res.rarity === 'purple');
      this.el.prizeOverlay.classList.add('is-open');
    },

    hidePrize: function () {
      this.el.prizeOverlay.classList.remove('is-open');
    },

    /* ------------------------------------------------------ 单件详情 */

    _effectText: function (prize) {
      var eff = Data.effectOf(prize.category, prize.rarity);
      var out = [];
      var names = { fullness: '饱食', clean: '清洁', energy: '精力', mood: '心情' };
      for (var k in eff) {
        if (eff.hasOwnProperty(k)) out.push(names[k] + ' +' + eff[k]);
      }
      return out.join(' · ');
    },

    showItem: function (item, readOnly) {
      var p = Data.prizeById(item.prizeId);
      if (!p) return;
      var r = Data.rarityById(p.rarity);
      var cat = Data.categoryById(p.category);

      this.el.itemIcon.style.background = r.soft;
      this.el.itemIcon.style.color = r.iconTint;
      this.el.itemIcon.innerHTML = iconSvg(p.icon);

      this.el.itemName.textContent = p.name;
      this.el.itemRarity.textContent = r.name + ' · ' + r.sub + ' · ' + cat.name;
      this.el.itemRarity.style.background = r.soft;
      this.el.itemRarity.style.color = r.deep;
      this.el.itemEffect.textContent = this._effectText(p);
      this.el.itemSource.textContent = '来源：' + Data.sourceText(item.from);
      this.el.itemTime.textContent = Logic.formatDateTime(item.timeMs);

      this.el.itemUse.textContent = item.used ? '它已经用过了' : cat.verb;
      this.el.itemUse.classList.toggle('is-disabled', !!item.used || !!readOnly);
      this.el.itemUse.style.display = readOnly ? 'none' : '';
      this.el.itemUse.setAttribute('data-uid', item.uid);

      this.el.itemOverlay.classList.add('is-open');
    },

    hideItem: function () {
      this.el.itemOverlay.classList.remove('is-open');
    },

    /* ------------------------------------------------------ 支付方式 */

    showPay: function (state) {
      this.el.payHeartHave.textContent = state.hearts + ' 枚';
      this.el.payStarHave.textContent = state.stars + ' 颗';
      this.el.payHeart.classList.toggle('is-disabled', state.hearts < 1);
      this.el.payStar.classList.toggle('is-disabled', state.stars < 10);
      this.el.payOverlay.classList.add('is-open');
    },

    hidePay: function () {
      this.el.payOverlay.classList.remove('is-open');
    },

    /* ------------------------------------------------------ 事件卡 */

    showEvent: function (ev, applied) {
      var bad = ev.kind === 'bad';
      this.el.eventCard.classList.toggle('is-bad', bad);
      this.el.eventTag.textContent = bad ? '她遇到一点小事' : '她今天遇到一件好事';
      this.el.eventText.textContent = ev.text;

      var names = { fullness: '饱食', clean: '清洁', energy: '精力', mood: '心情' };
      var parts = [];
      for (var k in applied) {
        if (!applied.hasOwnProperty(k) || !applied[k]) continue;
        if (k === 'hearts') {
          parts.push('爱心 ' + (applied.hearts > 0 ? '+' : '') + applied.hearts);
        } else {
          parts.push(names[k] + ' ' + (applied[k] > 0 ? '+' : '') + applied[k]);
        }
      }
      this.el.eventEffects.innerHTML = parts.length
        ? parts.map(function (s) { return '<b>' + esc(s) + '</b>'; }).join(' · ')
        : '';

      this.el.eventOverlay.classList.add('is-open');
    },

    hideEvent: function () {
      this.el.eventOverlay.classList.remove('is-open');
    },

    /* ------------------------------------------------------ 仓库 */

    renderWarehouse: function (state, mode, sortMode, catFilter, openRarity, openPrize) {
      var body = this.el.warehouseBody;
      var items = state.items;
      if (catFilter && catFilter !== 'all') {
        items = items.filter(function (it) {
          var p = Data.prizeById(it.prizeId);
          return p && p.category === catFilter;
        });
      }

      this.el.whCount.textContent = items.length ? ('共 ' + items.length + ' 件') : '';

      if (!items.length) {
        body.innerHTML = '<div class="empty-state">' + esc(Data.TEXTS.emptyWarehouse) + '</div>';
        return;
      }

      if (mode === 'flat') {
        body.innerHTML = this._flatHtml(items, sortMode);
        return;
      }

      body.innerHTML = this._stackHtml(items, openRarity, openPrize);
    },

    _stackHtml: function (items, openRarity, openPrize) {
      var groups = Logic.groupByRarity(items);
      var html = '<div class="stack-list">';

      for (var i = 0; i < Data.RARITIES.length; i++) {
        var r = Data.RARITIES[i];
        var g = groups[r.id];
        var total = g ? g.total : 0;
        var isOpen = openRarity === r.id;

        html += '<div class="rarity-row' + (isOpen ? ' is-open' : '') + '" data-rarity="' + r.id + '">';
        html += '<div class="rarity-head">';
        html += '<div class="rarity-orb' + (total ? '' : ' is-empty') + '" style="' +
          orbStyle(r) + 'color:' + orbTextColor(r) + '">' + total + '</div>';
        html += '<div class="rarity-meta">';
        html += '<div class="rarity-name" style="color:' + r.deep + '">' + r.name + ' · ' + r.sub + '</div>';
        html += '<div class="rarity-sub">' + (total ? (g.order.length + ' 种 · ' + total + ' 件') : '还没有') + '</div>';
        html += '</div>';
        html += '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
          'stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
        html += '</div>';

        html += '<div class="rarity-body">';
        if (!g) {
          html += '<div class="empty-state" style="padding:18px 0">' + esc(Data.TEXTS.emptyRarity) + '</div>';
        } else {
          html += '<div class="prize-grid">';
          for (var k = 0; k < g.order.length; k++) {
            var pid = g.order[k];
            var pk = g.prizes[pid];
            var sel = (openPrize === pid);
            html += '<div class="prize-cell">';
            html += '<div class="prize-tile' + (sel ? ' is-selected' : '') + '" data-prize="' + pid +
              '" style="color:' + r.iconTint + '">';
            html += iconSvg(pk.prize.icon);
            html += '<div class="tile-name">' + esc(pk.prize.name) + '</div>';
            if (pk.count > 1) html += '<div class="tile-badge">' + pk.count + '</div>';
            html += '</div></div>';
          }
          html += '</div>';

          html += '<div class="prize-times' + (openPrize ? ' is-open' : '') + '" data-times="1">';
          if (openPrize) html += this._timesHtml(g.prizes[openPrize], items);
          html += '</div>';
        }
        html += '</div>';
        html += '</div>';
      }

      html += '</div>';
      return html;
    },

    _timesHtml: function (entry, items) {
      if (!entry) return '';
      var html = '<div class="times-title">' + esc(entry.prize.name) + ' · 共 ' + entry.count + ' 次</div>';
      var picks = items.filter(function (it) { return it.prizeId === entry.prize.id; });
      picks.sort(function (a, b) { return b.timeMs - a.timeMs; });
      for (var i = 0; i < picks.length; i++) {
        var it = picks[i];
        html += '<div class="time-item" data-uid="' + esc(it.uid) + '">' +
          Logic.formatDateTime(it.timeMs) +
          ' <span class="' + (it.used ? 'used-tag' : 'source-tag') + '">' +
          (it.used ? '已用过' : esc(Data.sourceText(it.from))) + '</span>' +
          '</div>';
      }
      return html;
    },

    timesHtmlFor: function (state, prizeId) {
      return this._timesHtml({
        prize: Data.prizeById(prizeId),
        count: state.items.filter(function (x) { return x.prizeId === prizeId; }).length
      }, state.items);
    },

    _flatHtml: function (items, sortMode) {
      var arr = Logic.sortItems(items, sortMode);
      var modes = [
        { id: 'timeAsc', label: '时间正序' },
        { id: 'timeDesc', label: '时间逆序' },
        { id: 'rankAsc', label: '品质正序' },
        { id: 'rankDesc', label: '品质逆序' }
      ];

      var html = '<div class="sort-bar">';
      for (var i = 0; i < modes.length; i++) {
        html += '<button class="sort-btn' + (sortMode === modes[i].id ? ' is-active' : '') +
          '" data-sort="' + modes[i].id + '">' + modes[i].label + '</button>';
      }
      html += '</div>';

      html += '<div class="flat-grid">';
      for (var j = 0; j < arr.length; j++) {
        var it = arr[j];
        var p = Data.prizeById(it.prizeId);
        if (!p) continue;
        var r = Data.rarityById(p.rarity);
        html += '<div class="flat-cell">';
        html += '<div class="flat-item" data-item="' + esc(it.uid) + '" style="color:' + r.iconTint + '">';
        html += '<div class="flat-edge" style="background:' + r.bar + '"></div>';
        html += iconSvg(p.icon);
        html += '<div class="flat-name">' + esc(p.name) + '</div>';
        if (it.used) html += '<div class="tile-badge is-used">✓</div>';
        html += '</div></div>';
      }
      html += '</div>';

      return html;
    },

    /* ------------------------------------------------------ 保底页 */

    renderPity: function (state) {
      var pity = state.pity;
      var cfg = Logic.CONFIG.pity;
      var rows = [
        { key: 'green', need: cfg.green, name: '绿色及以上', r: Data.rarityById('green') },
        { key: 'blue', need: cfg.blue, name: '蓝色及以上', r: Data.rarityById('blue') },
        { key: 'purple', need: cfg.purple, name: '紫色', r: Data.rarityById('purple') }
      ];

      var html = '';

      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var cur = pity[row.key] || 0;
        var diff = row.need - cur;
        if (diff < 1) diff = 1;
        var pct = Math.min(100, (cur / row.need) * 100);

        html += '<div class="pity-card">';
        html += '<div class="pity-top">';
        html += '<div class="pity-label" style="color:' + row.r.deep + '">' + row.name +
          '<em>' + row.need + ' 抽内必出</em></div>';
        html += '<div class="pity-diff">还差 <b>' + diff + '</b> 次</div>';
        html += '</div>';
        html += '<div class="pity-track">';
        html += '<div class="pity-run" style="width:' + pct + '%;' +
          'background:linear-gradient(90deg,' + row.r.color + ',' + row.r.edge + ')"></div>';
        html += '<div class="pity-ticks">';
        for (var t = 0; t < row.need; t++) html += '<i></i>';
        html += '</div>';
        html += '</div>';
        html += '<div class="pity-foot">已连续 ' + cur + ' 抽未出</div>';
        html += '</div>';
      }

      var counts = Logic.countByRarity(state.items);
      var byCat = Logic.countByCategory(state.items);

      html += '<div class="stat-row">';
      html += '<div class="stat-cell"><div class="stat-num">' + state.totalDraws +
        '</div><div class="stat-cap">累计抽奖</div></div>';
      html += '<div class="stat-cell"><div class="stat-num">' + state.items.length +
        '</div><div class="stat-cap">收藏件数</div></div>';
      html += '<div class="stat-cell"><div class="stat-num">' + (counts.purple || 0) +
        '</div><div class="stat-cap">紫色收藏</div></div>';
      html += '</div>';

      html += '<div class="collect-row">';
      for (var q = 0; q < Data.RARITIES.length; q++) {
        var rr = Data.RARITIES[q];
        html += '<div class="collect-cell">';
        html += '<div class="collect-dot" style="' + orbStyle(rr) + '"></div>';
        html += '<div class="collect-name">' + rr.name + '</div>';
        html += '<div class="collect-num" style="color:' + rr.deep + '">' + (counts[rr.id] || 0) + '</div>';
        html += '</div>';
      }
      html += '</div>';

      html += '<div class="collect-row">';
      for (var c = 0; c < Data.CATEGORIES.length; c++) {
        var cc = Data.CATEGORIES[c];
        html += '<div class="collect-cell">';
        html += '<div class="collect-name">' + cc.name + '</div>';
        html += '<div class="collect-num">' + (byCat[cc.id] || 0) + '</div>';
        html += '</div>';
      }
      html += '</div>';

      this.el.pityBody.innerHTML = html;
    },

    /* ------------------------------------------------------ 房间 */

    // slots: [{name, status, attrs, me, empty}]
    renderRoom: function (slots) {
      var self = this;
      if (!self._miniCat) self._miniCat = catSvgCopy();
      var grid = this.el.roomGrid;
      var n = slots.length;

      var cellHtml = function (s, idx) {
        if (!s || s.empty) {
          return '<div class="room-cell is-empty">这里还空着<br>等她来串门</div>';
        }
        var html = '<div class="room-cell' + (s.me ? ' is-me' : '') + '" data-slot="' + idx + '">';
        html += '<div class="rc-head"><span class="rc-name">' + esc(s.name) + '</span>' +
          (s.me ? '<span class="rc-tag">你</span>' : '') + '</div>';
        html += '<div class="rc-status">' + esc(s.status || '') + '</div>';
        html += '<div class="rc-cat">' + self._miniCat + '</div>';
        html += '<div class="rc-bars">';
        var keys = [['fullness', '食'], ['clean', '净'], ['energy', '力'], ['mood', '心']];
        for (var i = 0; i < keys.length; i++) {
          var v = s.attrs ? (s.attrs[keys[i][0]] || 0) : 0;
          html += '<div class="rc-bar ' + keys[i][0] + '"><span>' + keys[i][1] + '</span>' +
            '<div><i style="width:' + Math.max(0, Math.min(100, v)) + '%"></i></div></div>';
        }
        html += '</div>';
        html += '</div>';
        return html;
      };

      var out = '';
      if (n <= 1) {
        out = cellHtml(slots[0], 0);
      } else if (n === 2) {
        out = cellHtml(slots[0], 0) + cellHtml(slots[1], 1);
      } else if (n === 3) {
        out = cellHtml(slots[0], 0) +
          '<div class="room-row">' + cellHtml(slots[1], 1) + cellHtml(slots[2], 2) + '</div>';
      } else {
        out = '<div class="room-row">' + cellHtml(slots[0], 0) + cellHtml(slots[1], 1) + '</div>' +
          '<div class="room-row">' + cellHtml(slots[2], 2) + cellHtml(slots[3], 3) + '</div>';
      }
      grid.innerHTML = out;
    },

    setRoomStatus: function (online, text) {
      if (!this.el.roomStatus) return;
      this.el.roomStatus.textContent = text || (online ? '正在同步' : '离线');
    },

    /* ------------------------------------------------------ 信箱 */

    renderMail: function (state, tab) {
      var body = this.el.mailBody;
      var unread = Logic.unreadCount(state);
      this.el.mailCount.textContent = unread ? (unread + ' 条未读') : '';

      if (tab === 'letters') {
        // 邮件 = 正经的信 + 串门时留的字条
        var letters = state.messages.filter(function (m) {
          if (m.kind === 'mail') return true;
          if (m.kind === 'visit' && m.text && m.text.indexOf('字条') >= 0) return true;
          return false;
        });
        if (!letters.length) {
          body.innerHTML = '<div class="mail-empty">' + esc(Data.TEXTS.emptyLetters) + '</div>';
          return;
        }
        var lh = '';
        for (var i = 0; i < letters.length; i++) {
          lh += this._mailItem(letters[i]);
        }
        body.innerHTML = lh;
        return;
      }

      if (!state.messages.length) {
        body.innerHTML = '<div class="mail-empty">' + esc(Data.TEXTS.emptyMail) +
          '<br>串门、赠礼和意外都会记在这里。</div>';
        return;
      }
      var html = '';
      for (var j = 0; j < state.messages.length; j++) {
        html += this._mailItem(state.messages[j]);
      }
      body.innerHTML = html;
    },

    _mailItem: function (m) {
      var p = m.prizeId ? Data.prizeById(m.prizeId) : null;
      var html = '<div class="mail-item' + (m.read ? '' : ' is-unread') + '" data-msg="' + esc(m.id) + '">';
      html += '<div class="mail-top"><span class="mail-from">' + esc(m.fromName || this._kindName(m.kind)) +
        '</span><span class="mail-time">' + Logic.formatShort(m.timeMs) + '</span></div>';
      html += '<div class="mail-text">' + esc(m.text) + '</div>';
      if (p) {
        html += '<div class="mail-prize">' + iconSvg(p.icon) + esc(p.name) + '<b class="mail-go">›</b></div>';
      } else if (m.kind === 'visit' && m.text && m.text.indexOf('字条') >= 0) {
        html += '<div class="mail-prize">看字条<b class="mail-go">›</b></div>';
      }
      html += '</div>';
      return html;
    },

    _kindName: function (kind) {
      if (kind === 'visit') return '有人来串门';
      if (kind === 'gift') return '收到礼物';
      if (kind === 'mail') return '来信';
      if (kind === 'event') return '她的小事';
      return '小屋';
    },

    /* ------------------------------------------------------ 串门 */

    // info: {name, remain: {visit, gift}, verbs: [...]}
    showVisit: function (info) {
      this.el.visitHead.textContent = '去 ' + info.name + ' 家坐坐';
      // 串门面板不显示筛选条，点了「送礼物」才出现
      if (this.el.visitFilters) {
        this.el.visitFilters.innerHTML = '';
        this.el.visitFilters.style.display = 'none';
      }
      var actions = [
        { id: 'pet', name: '摸摸她' },
        { id: 'feed', name: '喂一口' },
        { id: 'wash', name: '洗个澡' },
        { id: 'play', name: '陪她玩' },
        { id: 'note', name: '留张字条' },
        { id: 'gift', name: '送礼物' }
      ];
      var html = '';
      for (var i = 0; i < actions.length; i++) {
        var a = actions[i];
        var off = false;
        if (a.id === 'gift') off = info.remain.gift <= 0;
        else if (a.id !== 'note') off = info.remain.visit <= 0;
        html += '<div class="visit-btn' + (off ? ' is-off' : '') + '" data-act="' + a.id + '">' +
          '<div>' + a.name + '</div></div>';
      }
      this.el.visitGrid.innerHTML = html;
      this.el.visitOverlay.classList.add('is-open');
    },

    hideVisit: function () {
      this.el.visitOverlay.classList.remove('is-open');
      if (this.el.visitFilters) this.el.visitFilters.innerHTML = '';
    },

    /* ------------------------------------------------------ 选礼物 */

    showGiftPicker: function (items) {
      this._gift = items || [];
      this._gcat = 'all';
      this._gq = 'all';
      this.el.visitHead.textContent = '选一件送给她';
      this.renderGiftPicker();
      this.el.visitOverlay.classList.add('is-open');
    },

    // key: 'cat' | 'q'
    setGiftFilter: function (key, value) {
      if (key === 'cat') this._gcat = value;
      else this._gq = value;
      this.renderGiftPicker();
    },

    renderGiftPicker: function () {
      var items = this._gift || [];
      var cat = this._gcat || 'all';
      var q = this._gq || 'all';

      var cats = [['all', '全部'], ['food', '吃的'], ['care', '用的'], ['toy', '玩的']];
      var qs = [['all', '全部'], ['white', '白'], ['green', '绿'], ['blue', '蓝'], ['purple', '紫']];
      var i;

      var fh = '<div class="vf-row">';
      for (i = 0; i < cats.length; i++) {
        fh += '<button class="vf' + (cat === cats[i][0] ? ' on' : '') +
          '" data-gcat="' + cats[i][0] + '">' + cats[i][1] + '</button>';
      }
      fh += '</div><div class="vf-row">';
      for (i = 0; i < qs.length; i++) {
        fh += '<button class="vf q-' + qs[i][0] + (q === qs[i][0] ? ' on' : '') +
          '" data-gq="' + qs[i][0] + '">' + qs[i][1] + '</button>';
      }
      fh += '</div>';
      if (this.el.visitFilters) {
        this.el.visitFilters.style.display = '';
        this.el.visitFilters.innerHTML = fh;
      }

      var html = '';
      var shown = 0;
      for (i = 0; i < items.length; i++) {
        var p = Data.prizeById(items[i].prizeId);
        if (!p) continue;
        if (cat !== 'all' && p.category !== cat) continue;
        if (q !== 'all' && p.rarity !== q) continue;
        var r = Data.rarityById(p.rarity);
        html += '<div class="visit-btn" data-gift="' + esc(items[i].uid) + '">' +
          '<div style="color:' + r.deep + '">' + esc(p.name) + '</div></div>';
        shown++;
      }
      this.el.visitGrid.innerHTML = shown ? html : '<div class="visit-empty">这一类没有能送的东西</div>';
    },

    hideGiftPicker: function () {
      this.el.visitOverlay.classList.remove('is-open');
    },

    /* ------------------------------------------------------ 小屋里的访客 */

    // visitors: [{name}]
    renderVisitSlots: function (visitors) {
      var host = doc.getElementById('visitSlots');
      if (!host) return;
      if (!this._miniCat) this._miniCat = catSvgCopy();
      var slots = host.querySelectorAll('.vs-item');
      for (var i = 0; i < slots.length; i++) {
        var v = visitors ? visitors[i] : null;
        if (!v) {
          slots[i].innerHTML = '';
          slots[i].classList.add('is-empty');
          continue;
        }
        slots[i].classList.remove('is-empty');
        slots[i].innerHTML = this._miniCat + '<div class="vs-name">' + esc(v.name) + '</div>';
      }
    },
    /* ------------------------------------------------------ 房间列表 */

    // list: [{id, name, mine, sub}]
    renderRoomList: function (list) {
      var host = this.el.roomList;
      if (!host) return;
      if (!list.length) {
        host.innerHTML = '<div class="room-empty">还没有好友。先在设置里按 ID 加一个。</div>';
        return;
      }
      var html = '';
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        html += '<button class="room-item' + (r.mine ? ' is-mine' : '') + '" data-room="' + esc(r.id) + '">' +
          '<span class="ri-name">' + esc(r.name) + '</span>' +
          (r.mine ? '<span class="ri-badge">我家</span>' : '') +
          '<span class="ri-sub">' + esc(r.sub || '') + '</span></button>';
      }
      host.innerHTML = html;
    },

    /* ------------------------------------------------------ 别人的小屋 */

    // room: { ownerName, visitors: [{name}] }
    renderVisitRoom: function (room) {
      if (!this._miniCat) this._miniCat = catSvgCopy();

      var boxHost = this.el.vrBox;
      if (boxHost && boxHost.getAttribute('data-ready') !== '1') {
        var boxSrc = doc.getElementById('giftbox');
        if (boxSrc) {
          boxHost.innerHTML = boxSrc.outerHTML.replace(' id="giftbox"', '');
          boxHost.setAttribute('data-ready', '1');
        }
      }

      if (this.el.vrOwner) {
        this.el.vrOwner.innerHTML = this._miniCat +
          '<div class="vr-name">' + esc(room.ownerName || '') + '</div>';
      }

      var slots = doc.querySelectorAll('#vrStage .vr-slot');
      for (var i = 0; i < slots.length; i++) {
        var v = room.visitors ? room.visitors[i] : null;
        if (!v) {
          slots[i].innerHTML = '';
          slots[i].classList.add('is-empty');
          continue;
        }
        slots[i].classList.remove('is-empty');
        slots[i].innerHTML = this._miniCat + '<div class="vr-name">' + esc(v.name) + '</div>';
      }
    },
    /* ------------------------------------------------------ 读字条 */

    showNoteRead: function (note) {
      if (!this.el.noteReadText) {
        this.el.noteReadText = doc.getElementById('noteReadText');
        this.el.noteReadFrom = doc.getElementById('noteReadFrom');
        this.el.noteReadTime = doc.getElementById('noteReadTime');
        this.el.noteReadOverlay = doc.getElementById('noteReadOverlay');
      }
      this.el.noteReadFrom.textContent = note.from ? (note.from + ' 留下的') : '有人留下的';
      this.el.noteReadText.textContent = note.text || '';
      this.el.noteReadTime.textContent = note.timeMs ? Logic.formatDateTime(note.timeMs) : '';
      this.el.noteReadOverlay.classList.add('is-open');
    },

    hideNoteRead: function () {
      var o = doc.getElementById('noteReadOverlay');
      if (o) o.classList.remove('is-open');
    },
    /* ------------------------------------------------------ 小红点 */

    setDots: function (mailUnread, roomOn) {
      if (this.el.mailDot) this.el.mailDot.classList.toggle('is-on', !!mailUnread);
      if (this.el.roomDot) this.el.roomDot.classList.toggle('is-on', !!roomOn);
    }
  };

  root.GiftUI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
