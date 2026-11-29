/* ==========================================================================
   gift v2 — 网络层
   两种跑法：
   - 网页版（部署在同域）：直接 XHR 相对路径
   - APK（file://）：走原生桥 httpPost，避开 CORS 和明文 HTTP 限制
   ========================================================================== */
(function (root) {
  'use strict';

  var Data = root.GiftData;
  var seq = 0;
  var pending = {};

  // Java 侧请求完成后调这个
  root.__giftHttpDone = function (id, code, text) {
    var fn = pending[id];
    if (!fn) return;
    delete pending[id];
    if (code <= 0) { fn('network', null); return; }
    var obj = null;
    try { obj = JSON.parse(text); } catch (e) { obj = null; }
    if (code >= 200 && code < 300) fn(null, obj);
    else fn('http-' + code, obj);
  };

  function bridge() {
    var b = root.NativeBridge;
    if (b && typeof b.httpPost === 'function') return b;
    return null;
  }

  function isFilePage() {
    var loc = root.location;
    return !loc || loc.protocol === 'file:';
  }

  var Net = {
    // 空字符串 = 同源相对路径
    base: function (state) {
      var u = state && state.net && state.net.serverUrl;
      if (u && u.length > 7) return u.replace(/\/+$/, '');
      var loc = root.location;
      if (loc && (loc.protocol === 'http:' || loc.protocol === 'https:')) return '';
      return (Data.SERVER_URL || '').replace(/\/+$/, '');
    },

    // cb(err, data)；err 为 null 表示成功
    request: function (state, path, body, cb) {
      var url = Net.base(state) + path;
      var json = JSON.stringify(body || {});
      var b = isFilePage() ? bridge() : null;

      if (b) {
        var id = 'h' + (++seq);
        var timer = root.setTimeout(function () {
          if (pending[id]) { delete pending[id]; cb('timeout', null); }
        }, 3500);
        pending[id] = function (err, data) {
          root.clearTimeout(timer);
          cb(err, data);
        };
        try {
          b.httpPost(id, url, '{"Content-Type":"application/json"}', json);
          return;
        } catch (e) {
          root.clearTimeout(timer);
          delete pending[id];
        }
      }

      try {
        var xhr = new root.XMLHttpRequest();
        xhr.open('POST', url, true);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.timeout = 3500;
        xhr.onload = function () {
          var obj = null;
          try { obj = JSON.parse(xhr.responseText); } catch (e) { obj = null; }
          if (xhr.status >= 200 && xhr.status < 300) cb(null, obj);
          else cb('http-' + xhr.status, obj);
        };
        xhr.onerror = function () { cb('network', null); };
        xhr.ontimeout = function () { cb('timeout', null); };
        xhr.send(json);
      } catch (e2) {
        cb('exception', null);
      }
    },

    api: function (state, path, body, cb) {
      var payload = body || {};
      if (state && state.net && state.net.token) payload.token = state.net.token;
      Net.request(state, path, payload, cb);
    }
  };

  root.GiftNet = Net;
})(typeof window !== 'undefined' ? window : globalThis);
