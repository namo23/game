/* ==========================================================================
   gift — 音效（WebAudio 实时合成，零音频文件）
   ========================================================================== */
(function (root) {
  'use strict';

  var Audio = {
    ctx: null,
    enabled: true,

    ensure: function () {
      if (!this.enabled) return null;
      if (!this.ctx) {
        var C = root.AudioContext || root.webkitAudioContext;
        if (!C) return null;
        try { this.ctx = new C(); } catch (e) { return null; }
      }
      if (this.ctx.state === 'suspended') {
        try { this.ctx.resume(); } catch (e) { /* 忽略 */ }
      }
      return this.ctx;
    },

    tone: function (o) {
      var ctx = this.ensure();
      if (!ctx) return;
      var t0 = ctx.currentTime + (o.at || 0);
      var dur = o.dur || 0.18;

      var osc = ctx.createOscillator();
      var gain = ctx.createGain();

      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t0);
      if (o.to && o.to !== o.freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
      }

      var peak = (typeof o.gain === 'number' ? o.gain : 0.12);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.02, dur * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    },

    noise: function (o) {
      var ctx = this.ensure();
      if (!ctx) return;
      var dur = o.dur || 0.3;
      var t0 = ctx.currentTime + (o.at || 0);

      var len = Math.floor(ctx.sampleRate * dur);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }

      var src = ctx.createBufferSource();
      src.buffer = buf;

      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(o.from || 700, t0);
      filter.frequency.exponentialRampToValueAtTime(o.to || 2600, t0 + dur);
      filter.Q.value = 1.1;

      var gain = ctx.createGain();
      gain.gain.setValueAtTime(o.gain || 0.16, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t0);
      src.stop(t0 + dur);
    },

    play: function (name) {
      if (!this.enabled) return;
      switch (name) {
        case 'purr':
          this.tone({ freq: 108, to: 92, dur: 0.26, type: 'triangle', gain: 0.085 });
          this.tone({ freq: 54, to: 46, dur: 0.26, type: 'sine', gain: 0.07 });
          break;

        case 'tap':
          this.tone({ freq: 760, to: 620, dur: 0.06, type: 'sine', gain: 0.05 });
          break;

        case 'heart':
          this.tone({ freq: 523.25, dur: 0.16, type: 'triangle', gain: 0.1, at: 0 });
          this.tone({ freq: 659.25, dur: 0.16, type: 'triangle', gain: 0.1, at: 0.075 });
          this.tone({ freq: 783.99, dur: 0.3, type: 'triangle', gain: 0.11, at: 0.15 });
          break;

        case 'open':
          this.noise({ dur: 0.34, from: 500, to: 3200, gain: 0.14 });
          this.tone({ freq: 380, to: 940, dur: 0.32, type: 'sine', gain: 0.09, at: 0.04 });
          break;

        case 'rare':
          var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
          for (var i = 0; i < notes.length; i++) {
            this.tone({
              freq: notes[i], dur: 0.42, type: 'sine',
              gain: 0.085, at: i * 0.082
            });
          }
          this.noise({ dur: 0.5, from: 900, to: 5000, gain: 0.08, at: 0.1 });
          break;

        case 'noheart':
          this.tone({ freq: 320, to: 240, dur: 0.16, type: 'sine', gain: 0.07 });
          break;
      }
    },

    // 必须在用户手势里调用一次，iOS / 部分 WebView 才会解锁
    unlock: function () {
      var ctx = this.ensure();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (e) { /* 忽略 */ }
      }
    }
  };

  root.GiftAudio = Audio;
})(typeof window !== 'undefined' ? window : globalThis);
