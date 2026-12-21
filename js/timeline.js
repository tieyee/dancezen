// The count timeline: the scrubber laid out in eights, like spike tape on a
// studio floor. A and B are tape tabs; flags are coloured tape pins.
import { hasBeat, beatIndex, beatTime, firstOne, fmtTime } from './beat.js';

export const TAPE = { arms: '--tape-pink', legs: '--tape-yellow', timing: '--tape-cyan', other: '--tape-white' };

export class Timeline {
  constructor(canvas, opts) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.o = { toSrc: (t) => t, fromSrc: (s) => s, ...opts };
    this.t = 0;
    this.loop = null; // { on, a, b } in display time
    this.flags = []; // { id, t, tag }
    this.sections = []; // { start, end, state }
    this.drag = null;
    this.readColors();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.bind();
    this.resize();
  }

  readColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    this.col = {
      track: v('--panel-2'), tick: v('--text-3'), tickOne: v('--text-2'), text: v('--text-2'), textDim: v('--text-3'),
      head: v('--text'), maple: v('--maple'), onMaple: v('--on-maple'), ok: v('--ok'), panel: v('--panel'),
      tape: Object.fromEntries(Object.entries(TAPE).map(([k, n]) => [k, v(n)])),
    };
  }

  resize() {
    const r = this.c.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.w = Math.max(10, r.width);
    this.h = Math.max(10, r.height);
    this.c.width = Math.round(this.w * dpr);
    this.c.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  range() { return this.o.getRange(); }
  pad() { return 14; }
  toX(t) {
    const [a, b] = this.range();
    const p = this.pad();
    return p + ((t - a) / Math.max(0.001, b - a)) * (this.w - p * 2);
  }
  toT(x) {
    const [a, b] = this.range();
    const p = this.pad();
    return a + ((x - p) / Math.max(1, this.w - p * 2)) * (b - a);
  }

  set(patch) {
    Object.assign(this, patch);
    this.draw();
  }

  draw() {
    const { ctx, w, h, col } = this;
    if (!w) return;
    ctx.clearRect(0, 0, w, h);
    const [r0, r1] = this.range();
    const d = this.o.getDance();
    const p = this.pad();
    const top = 18;
    const bot = h - 20;
    const th = bot - top;

    // Track
    ctx.fillStyle = col.track;
    roundRect(ctx, p - 6, top, w - (p - 6) * 2, th, 8);
    ctx.fill();

    // Sections (Learn)
    for (const s of this.sections) {
      const x0 = this.toX(s.start);
      const x1 = this.toX(s.end);
      if (s.state === 'current') {
        ctx.fillStyle = withAlpha(col.maple, 0.16);
        ctx.fillRect(x0, top, x1 - x0, th);
      }
      if (s.state === 'passed') {
        ctx.fillStyle = col.ok;
        ctx.fillRect(x0 + 1, bot - 3, x1 - x0 - 2, 3);
      }
      ctx.fillStyle = col.panel;
      ctx.fillRect(x0 - 1, top, 2, th);
    }

    // Loop band
    if (this.loop) {
      const xa = this.toX(this.loop.a);
      const xb = this.toX(this.loop.b);
      if (this.loop.on) {
        ctx.fillStyle = withAlpha(col.maple, 0.24);
        ctx.fillRect(xa, top, xb - xa, th);
      }
    }

    // Played part
    const xt = this.toX(this.t);
    ctx.fillStyle = 'rgba(255,248,238,0.06)';
    ctx.fillRect(p - 6, top, Math.max(0, xt - (p - 6)), th);

    // Ticks: each eight's 1 is a strip of spike tape, labelled in the wide count cut.
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    if (hasBeat(d)) {
      const s0 = this.o.toSrc(r0);
      const s1 = this.o.toSrc(r1);
      const bStart = Math.ceil(beatIndex(d, Math.min(s0, s1)));
      const bEnd = Math.floor(beatIndex(d, Math.max(s0, s1)));
      const pxBeat = Math.abs(this.toX(this.o.fromSrc(beatTime(d, 1))) - this.toX(this.o.fromSrc(beatTime(d, 0))));
      const pxEight = pxBeat * 8;
      let every = 1;
      while (pxEight * every < 30 && every < 64) every *= 2;
      const b1 = firstOne(d);
      const cur = Math.floor(beatIndex(d, this.o.toSrc(this.t) + 0.0005));
      const curOne = cur - (((cur % 8) + 8) % 8);
      const sw = Math.max(2, Math.min(5, pxEight * 0.16));
      ctx.font = '700 13px Archivo, system-ui, sans-serif';
      if ('fontStretch' in ctx) ctx.fontStretch = 'expanded';
      for (let b = bStart; b <= bEnd; b++) {
        const isOne = (((b % 8) + 8) % 8) === 0;
        if (!isOne && pxBeat < 5) continue;
        const x = this.toX(this.o.fromSrc(beatTime(d, b)));
        const lit = b === cur;
        if (isOne) {
          const here = b === curOne && b <= cur;
          ctx.fillStyle = here ? col.maple : col.tickOne;
          ctx.globalAlpha = here ? 1 : 0.85;
          roundRect(ctx, x - sw / 2, top, sw, th, Math.min(2, sw / 2));
          ctx.fill();
          ctx.globalAlpha = 1;
          const eight = Math.floor((b - b1) / 8) + 1;
          if (eight >= 1 && (eight - 1) % every === 0) {
            ctx.fillStyle = here ? col.maple : col.text;
            ctx.textAlign = 'left';
            ctx.fillText(String(eight), x + sw / 2 + 3, 13);
            ctx.textAlign = 'center';
          }
        } else {
          ctx.fillStyle = lit ? col.maple : col.tick;
          ctx.globalAlpha = lit ? 1 : 0.7;
          ctx.fillRect(x - 0.5, bot - 9, 1, 6);
          ctx.globalAlpha = 1;
        }
      }
    } else {
      const span = r1 - r0;
      const pxSec = (this.w - p * 2) / Math.max(0.1, span);
      let step = 1;
      for (const s of [1, 2, 5, 10, 15, 30, 60]) { step = s; if (pxSec * s >= 36) break; }
      ctx.font = '600 11px Archivo, system-ui, sans-serif';
      if ('fontStretch' in ctx) ctx.fontStretch = 'normal';
      for (let s = Math.ceil(r0 / step) * step; s <= r1; s += step) {
        const x = this.toX(s);
        ctx.fillStyle = col.tick;
        ctx.fillRect(x - 0.5, bot - 10, 1, 7);
        ctx.fillStyle = col.textDim;
        ctx.fillText(fmtTime(s - r0), x, 12);
      }
    }

    // Flags
    for (const f of this.flags) {
      const x = this.toX(f.t);
      ctx.fillStyle = col.tape[f.tag] || col.tape.other;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(x - 1, top, 2, th);
      ctx.globalAlpha = 1;
      roundRect(ctx, x - 5, top - 8, 10, 12, 2);
      ctx.fill();
    }

    // A and B tabs
    if (this.loop) {
      for (const [key, tt] of [['A', this.loop.a], ['B', this.loop.b]]) {
        const x = this.toX(tt);
        ctx.fillStyle = this.loop.on ? col.maple : col.tick;
        ctx.fillRect(x - 1, top, 2, th);
        roundRect(ctx, x - 9, bot + 2, 18, 16, 3);
        ctx.fill();
        ctx.fillStyle = this.loop.on ? col.onMaple : col.panel;
        ctx.font = '700 11px Archivo, system-ui, sans-serif';
        if ('fontStretch' in ctx) ctx.fontStretch = 'normal';
        ctx.fillText(key, x, bot + 14);
      }
    }

    // Playhead
    ctx.fillStyle = col.head;
    ctx.fillRect(xt - 1, top - 4, 2, th + 8);
    ctx.beginPath();
    ctx.arc(xt, top - 4, 4, 0, Math.PI * 2);
    ctx.fill();

    this.c.setAttribute('aria-valuenow', String(Math.round(this.t * 10) / 10));
    this.c.setAttribute('aria-valuetext', this.o.describe ? this.o.describe(this.t) : fmtTime(this.t - r0));
  }

  hit(x, y) {
    const bot = this.h - 20;
    if (this.loop && y > bot - 4) {
      const da = Math.abs(x - this.toX(this.loop.a));
      const db = Math.abs(x - this.toX(this.loop.b));
      if (Math.min(da, db) < 18) return { kind: da <= db ? 'a' : 'b' };
    }
    if (y < 26 && this.flags.length) {
      let best = null;
      for (const f of this.flags) {
        const dx = Math.abs(x - this.toX(f.t));
        if (dx < 12 && (!best || dx < best.dx)) best = { kind: 'flag', id: f.id, dx };
      }
      if (best) return best;
    }
    return { kind: 'seek' };
  }

  snap(t) {
    const d = this.o.getDance();
    if (!hasBeat(d)) return t;
    const s = this.o.toSrc(t);
    return this.o.fromSrc(beatTime(d, Math.round(beatIndex(d, s))));
  }

  bind() {
    const c = this.c;
    const pos = (e) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const [clampT] = [(t) => { const [a, b] = this.range(); return Math.min(b, Math.max(a, t)); }];
    c.addEventListener('pointerdown', (e) => {
      const { x, y } = pos(e);
      const hit = this.hit(x, y);
      if (hit.kind === 'flag') { this.o.onFlag && this.o.onFlag(hit.id); return; }
      c.setPointerCapture(e.pointerId);
      this.drag = hit.kind;
      if (hit.kind === 'seek') { this.o.onScrubStart && this.o.onScrubStart(); this.o.onSeek(clampT(this.toT(x))); }
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const { x } = pos(e);
      const t = clampT(this.toT(x));
      if (this.drag === 'seek') this.o.onSeek(t);
      else if (this.loop) {
        const minGap = 0.2;
        const st = this.snap(t);
        if (this.drag === 'a') this.loop.a = Math.min(st, this.loop.b - minGap);
        else this.loop.b = Math.max(st, this.loop.a + minGap);
        this.o.onLoop && this.o.onLoop(this.loop.a, this.loop.b);
        this.draw();
      }
    });
    const end = () => {
      if (this.drag === 'seek') this.o.onScrubEnd && this.o.onScrubEnd();
      this.drag = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('keydown', (e) => {
      const d = this.o.getDance();
      const step = hasBeat(d) ? 60 / d.bpm : 1;
      let dt = 0;
      if (e.key === 'ArrowRight') dt = e.shiftKey ? step * 8 : step;
      else if (e.key === 'ArrowLeft') dt = -(e.shiftKey ? step * 8 : step);
      else if (e.key === 'Home') { e.preventDefault(); this.o.onSeek(this.range()[0]); return; }
      else if (e.key === 'End') { e.preventDefault(); this.o.onSeek(this.range()[1]); return; }
      if (dt) {
        e.preventDefault();
        e.stopPropagation();
        this.o.onSeek(clampT(this.t + dt));
      }
    });
  }

  destroy() { this.ro.disconnect(); }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function withAlpha(hex, a) {
  const m = hex.replace('#', '');
  const n = parseInt(m.length === 3 ? m.split('').map((c) => c + c).join('') : m, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
