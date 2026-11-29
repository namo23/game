/* ==========================================================================
   gift v2 — 存档读写
   双写：localStorage + 原生桥（若存在）。读取时优先原生桥。
   ========================================================================== */
(function (root) {
  'use strict';

  var KEY = 'gift.save.v2';

  var Store = {
    bridge: function () {
      return root.NativeBridge || null;
    },

    loadRaw: function () {
      var b = this.bridge();
      if (b && typeof b.loadData === 'function') {
        try {
          var s = b.loadData();
          if (s && s.length > 2) return s;
        } catch (e) { /* 忽略，退到 localStorage */ }
      }
      try {
        return root.localStorage.getItem(KEY);
      } catch (e) {
        return null;
      }
    },

    read: function () {
      var raw = this.loadRaw();
      if (!raw) return null;
      try {
        var obj = JSON.parse(raw);
        return (obj && typeof obj === 'object') ? obj : null;
      } catch (e) {
        return null;
      }
    },

    write: function (state) {
      var json;
      try {
        json = JSON.stringify(state);
      } catch (e) {
        return false;
      }
      try { root.localStorage.setItem(KEY, json); } catch (e) { /* 容量问题，忽略 */ }
      var b = this.bridge();
      if (b && typeof b.saveData === 'function') {
        try { b.saveData(json); } catch (e) { /* 忽略 */ }
      }
      return true;
    },

    clear: function () {
      try { root.localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ }
      var b = this.bridge();
      if (b && typeof b.clearData === 'function') {
        try { b.clearData(); } catch (e) { /* 忽略 */ }
      }
    },

    // 导出到系统「下载」目录（原生桥）或触发浏览器下载
    exportFile: function (state) {
      var json = JSON.stringify(state, null, 2);
      var b = this.bridge();
      if (b && typeof b.exportData === 'function') {
        try {
          b.exportData(json);
          return true;
        } catch (e) { /* 退到下面的浏览器下载 */ }
      }
      try {
        var blob = new root.Blob([json], { type: 'application/json' });
        var url = root.URL.createObjectURL(blob);
        var a = root.document.createElement('a');
        a.href = url;
        a.download = 'gift-save.json';
        root.document.body.appendChild(a);
        a.click();
        root.document.body.removeChild(a);
        root.setTimeout(function () { root.URL.revokeObjectURL(url); }, 4000);
        return true;
      } catch (e) {
        return false;
      }
    }
  };

  root.GiftStore = Store;
})(typeof window !== 'undefined' ? window : globalThis);
