// Beat maths, beat finding, the click and the count-in.
// A dance stores bpm and beatOffset: the time (in the video) of a count 1.
import { settings } from './settings.js';

export const hasBeat = (d) => !!(d && d.bpm > 0 && Number.isFinite(d.beatOffset));
export const beatLen = (d) => 60 / d.bpm;
export const beatIndex = (d, t) => (t - d.beatOffset) / beatLen(d);
export const beatTime = (d, b) => d.beatOffset + b * beatLen(d);

// Beat index of the first count 1 at or after the trim start.
export function firstOne(d) {
  return Math.ceil(beatIndex(d, d.trimIn) / 8 - 1e-6) * 8;
}

export function countAt(d, t) {
  if (!hasBeat(d)) return null;
  const bf = beatIndex(d, t + 0.0005);
  const b = Math.floor(bf);
  const count = (((b % 8) + 8) % 8) + 1;
  const b1 = firstOne(d);
  const eight = b >= b1 ? Math.floor((b - b1) / 8) + 1 : 0;
  return { beat: b, count, eight, frac: bf - b };
}

export function fmtTime(sec) {
  if (!Number.isFinite(sec)) return '0:00';
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}

// "Eight 3, count 5" style label for a moment in the video.
export function countLabel(d, t) {
  const c = countAt(d, t);
  if (!c) return fmtTime(t - (d ? d.trimIn : 0));
  if (c.eight === 0) return `Intro, ${c.count}`;
  return `Eight ${c.eight}, ${c.count}`;
}

export function shortCount(d, t) {
  const c = countAt(d, t);
  if (!c) return fmtTime(t - (d ? d.trimIn : 0));
  return c.eight === 0 ? `Intro·${c.count}` : `${c.eight}·${c.count}`;
}

// A short name for a stretch of the dance, such as "Eights 3 to 4".
export function rangeLabel(d, a, b) {
  if (!hasBeat(d)) return `${fmtTime(a - d.trimIn)} to ${fmtTime(b - d.trimIn)}`;
  const onOne = (t) => { const bi = beatIndex(d, t); return Math.abs(bi / 8 - Math.round(bi / 8)) * 8 < 0.1; };
  const name = (e) => (e === 0 ? 'Intro' : String(e));
  const atEnd = (t) => t >= d.trimOut - 0.05;
  if (onOne(a) && (onOne(b) || atEnd(b))) {
    const ea = countAt(d, a).eight;
    const eb = countAt(d, b - 0.01).eight;
    return ea === eb ? (ea === 0 ? 'Intro' : `Eight ${ea}`) : `Eights ${name(ea)} to ${name(eb)}`;
  }
  return `${shortCount(d, a)} to ${shortCount(d, b)}`;
}

export function snapToOne(d, t) {
  if (!hasBeat(d)) return t;
  const b = Math.floor(beatIndex(d, t + 0.05) / 8) * 8;
  return Math.max(d.trimIn, beatTime(d, b));
}

export function snapToBeat(d, t) {
  if (!hasBeat(d)) return t;
  return beatTime(d, Math.round(beatIndex(d, t)));
}

export function skipSeconds(d) {
  const by = settings.get('skipBy');
  if (!hasBeat(d) || by === 's5') return 5;
  const beats = by === 'beat' ? 1 : by === 'two' ? 16 : 8;
  return beats * beatLen(d);
}

export function skipLabel(d) {
  const by = settings.get('skipBy');
  if (!hasBeat(d) || by === 's5') return '5 seconds';
  return by === 'beat' ? 'one beat' : by === 'two' ? 'two eights' : 'one eight';
}

// Short text under the skip buttons: counts when there is a beat, else seconds.
export function skipShort(d) {
  const by = settings.get('skipBy');
  if (!hasBeat(d) || by === 's5') return '5 s';
  return by === 'beat' ? '1' : by === 'two' ? '16' : '8';
}

// Learn-mode sections: groups of eights from the first count 1.
export function sections(d, eightsPer) {
  const out = [];
  const end = d.trimOut;
  if (hasBeat(d)) {
    const len = eightsPer * 8 * beatLen(d);
    let s = beatTime(d, firstOne(d));
    let i = 0;
    while (s < end - beatLen(d) * 2) {
      let e = Math.min(s + len, end);
      if (end - e < beatLen(d) * 4) e = end; // fold a tiny tail into this section
      const e0 = i * eightsPer + 1;
      const e1 = e0 + Math.max(0, Math.round((e - s) / (8 * beatLen(d)) - 0.25)) - 1;
      out.push({ i, start: s, end: e, label: `Section ${i + 1}`, sub: e1 > e0 ? `Eights ${e0} to ${e1}` : `Eight ${e0}` });
      s = e;
      i++;
    }
  } else {
    const len = eightsPer * 4;
    let s = d.trimIn;
    let i = 0;
    while (s < end - 1) {
      let e = Math.min(s + len, end);
      if (end - e < 2) e = end;
      out.push({ i, start: s, end: e, label: `Section ${i + 1}`, sub: `${fmtTime(s - d.trimIn)} to ${fmtTime(e - d.trimIn)}` });
      s = e;
      i++;
    }
  }
  return out;
}

/* ---------- Audio ---------- */

let actx = null;
export function audioCtx() {
  if (!actx) {
    const A = window.AudioContext || window.webkitAudioContext;
    actx = new A({ latencyHint: 'interactive' });
  }
  return actx;
}

export function unlockAudio() {
  try {
    const c = audioCtx();
    if (c.state === 'suspended') c.resume();
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch { /* no audio available */ }
}

export function playClick(when, accent = false, volume = settings.get('clickVolume')) {
  const c = audioCtx();
  const g = c.createGain();
  g.connect(c.destination);
  const peak = Math.max(0.0001, volume) * (accent ? 1 : 0.7);
  if (settings.get('clickSound') === 'beep') {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = accent ? 1760 : 1320;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
    o.connect(g);
    o.start(when);
    o.stop(when + 0.1);
  } else {
    // Woodblock: a short pitched knock plus a filtered tick.
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(accent ? 1250 : 900, when);
    o.frequency.exponentialRampToValueAtTime(accent ? 700 : 520, when + 0.05);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.07);
    o.connect(g);
    o.start(when);
    o.stop(when + 0.08);
    const n = c.createBufferSource();
    const nb = c.createBuffer(1, Math.floor(c.sampleRate * 0.012), c.sampleRate);
    const ch = nb.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
    n.buffer = nb;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = accent ? 3200 : 2400;
    bp.Q.value = 1.2;
    const ng = c.createGain();
    ng.gain.value = peak * 0.5;
    n.connect(bp).connect(ng).connect(c.destination);
    n.start(when);
  }
}

// Schedules a click (and a buzz, if set) on every beat of a playing video.
export class BeatClock {
  constructor(video, getDance) {
    this.v = video;
    this.getDance = getDance;
    this.done = new Set();
    this.timers = new Set();
    const reset = () => this.reset();
    video.addEventListener('seeking', reset);
    video.addEventListener('pause', reset);
    video.addEventListener('ratechange', reset);
  }
  reset() {
    this.done.clear();
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }
  tick() {
    const d = this.getDance();
    const v = this.v;
    const wantClick = settings.get('click');
    const wantBuzz = settings.get('vibrate') && 'vibrate' in navigator;
    if ((!wantClick && !wantBuzz) || v.paused || v.seeking || !hasBeat(d)) return;
    const c = audioCtx();
    if (wantClick && c.state !== 'running') c.resume();
    const rate = v.playbackRate || 1;
    const t = v.currentTime;
    const ahead = 0.18 * rate;
    for (let b = Math.ceil(beatIndex(d, t) - 1e-4); beatTime(d, b) < t + ahead; b++) {
      if (this.done.has(b)) continue;
      this.done.add(b);
      const bt = beatTime(d, b);
      if (bt < d.trimIn - 0.01 || bt > d.trimOut) continue;
      const dt = Math.max(0, (bt - t) / rate);
      const isOne = (((b % 8) + 8) % 8) === 0;
      if (wantClick && c.state === 'running') playClick(c.currentTime + dt, isOne && settings.get('clickAccent'));
      if (wantBuzz) {
        const id = setTimeout(() => { this.timers.delete(id); navigator.vibrate(isOne ? 40 : 20); }, dt * 1000);
        this.timers.add(id);
      }
    }
    if (this.done.size > 128) {
      const keep = [...this.done].slice(-32);
      this.done = new Set(keep);
    }
  }
}

// Counts in before a take or a loop. Resolves on the "1".
export function countIn({ dance, rate = 1, onCount, signal }) {
  const len = settings.get('countInLength');
  let labels;
  let interval;
  if (hasBeat(dance)) {
    labels = len === 8 ? [1, 2, 3, 4, 5, 6, 7, 8] : [5, 6, 7, 8];
    interval = 60 / Math.max(30, dance.bpm * rate);
  } else {
    labels = [3, 2, 1];
    interval = 0.8;
  }
  return new Promise((resolve, reject) => {
    const timers = [];
    let c = null;
    try { c = audioCtx(); if (c.state === 'suspended') c.resume(); } catch { c = null; }
    const lead = 0.12;
    const t0 = performance.now() + lead * 1000;
    labels.forEach((lab, i) => {
      if (c && c.state === 'running') playClick(c.currentTime + lead + i * interval, i === 0, Math.max(0.35, settings.get('clickVolume')));
      timers.push(setTimeout(() => onCount && onCount(lab, i, labels.length), Math.max(0, t0 + i * interval * 1000 - performance.now())));
    });
    timers.push(setTimeout(() => { onCount && onCount(null); resolve(); }, Math.max(0, t0 + labels.length * interval * 1000 - performance.now())));
    if (signal) {
      signal.addEventListener('abort', () => {
        timers.forEach(clearTimeout);
        onCount && onCount(null);
        reject(new DOMException('Cancelled', 'AbortError'));
      }, { once: true });
    }
  });
}

/* ---------- Finding the beat ---------- */

// Best effort: decodes the soundtrack and looks for a steady pulse.
// Returns { bpm, offset, confidence } or null when it can't decode.
export async function detectBeat(blob, trimIn = 0, trimOut = Infinity) {
  if (!blob || blob.size > 600 * 1024 * 1024) return null;
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Off) return null;
  let audio;
  try {
    const buf = await blob.arrayBuffer();
    const ctx = new Off(1, 22050, 22050);
    audio = await new Promise((res, rej) => {
      const p = ctx.decodeAudioData(buf, res, rej);
      if (p && p.then) p.then(res, rej);
    });
  } catch {
    return null;
  }
  const sr = audio.sampleRate;
  const startS = Math.max(0, Math.floor(trimIn * sr));
  const endS = Math.min(audio.length, Math.floor(Math.min(trimOut, trimIn + 240) * sr));
  if (endS - startS < sr * 4) return null;
  const chans = [];
  for (let c = 0; c < audio.numberOfChannels; c++) chans.push(audio.getChannelData(c));
  const hop = Math.round(sr * 0.0116);
  const n = Math.floor((endS - startS) / hop);
  const fps = sr / hop;
  const eL = new Float32Array(n);
  const eH = new Float32Array(n);
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sr);
  let lp = 0;
  let prev = 0;
  let k = startS;
  for (let i = 0; i < n; i++) {
    let sL = 0;
    let sH = 0;
    for (let j = 0; j < hop; j++, k++) {
      let s = 0;
      for (const ch of chans) s += ch[k];
      s /= chans.length;
      lp += a * (s - lp);
      const hp = s - prev;
      prev = s;
      sL += lp * lp;
      sH += hp * hp;
    }
    eL[i] = Math.log(1e-9 + sL);
    eH[i] = Math.log(1e-9 + sH);
    if ((i & 4095) === 0) await new Promise((r) => setTimeout(r, 0));
  }
  const onset = (e) => {
    const o = new Float32Array(n);
    for (let i = 1; i < n; i++) o[i] = Math.max(0, e[i] - e[i - 1]);
    const w = Math.max(2, Math.round(0.2 * fps));
    const out = new Float32Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += o[i];
      if (i >= w) sum -= o[i - w];
      out[i] = Math.max(0, o[i] - sum / Math.min(i + 1, w));
    }
    return out;
  };
  const oL = onset(eL);
  const oH = onset(eH);
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = oL[i] + 0.7 * oH[i];

  const at = (arr, x) => {
    const i = Math.floor(x);
    if (i < 0 || i >= n - 1) return 0;
    const f = x - i;
    return arr[i] * (1 - f) + arr[i + 1] * f;
  };
  const ac = (lag) => {
    const l0 = Math.floor(lag);
    const f = lag - l0;
    const m = n - l0 - 1;
    if (m <= 0) return 0;
    let s = 0;
    for (let i = 0; i < m; i++) s += o[i] * (o[i + l0] * (1 - f) + o[i + l0 + 1] * f);
    return s / m;
  };
  const prior = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.55) ** 2);
  let bestBpm = 0;
  let bestScore = -1;
  let total = 0;
  let count = 0;
  for (let bpm = 70; bpm <= 180; bpm += 0.5) {
    const lag = (fps * 60) / bpm;
    const s = (ac(lag) + 0.5 * ac(lag * 2) + 0.25 * ac(lag * 4)) * prior(bpm);
    total += s;
    count++;
    if (s > bestScore) { bestScore = s; bestBpm = bpm; }
  }
  await new Promise((r) => setTimeout(r, 0));
  const comb = (bpm) => {
    const P = (fps * 60) / bpm;
    let best = -1;
    let bestPh = 0;
    for (let ph = 0; ph < P; ph += 0.5) {
      let s = 0;
      let c = 0;
      for (let t = ph; t < n - 1; t += P) { s += at(o, t); c++; }
      s /= c || 1;
      if (s > best) { best = s; bestPh = ph; }
    }
    return { score: best, ph: bestPh };
  };
  let fit = { bpm: bestBpm, ...comb(bestBpm) };
  for (let bpm = bestBpm - 1.5; bpm <= bestBpm + 1.5; bpm += 0.05) {
    const r = comb(bpm);
    if (r.score > fit.score) fit = { bpm, ...r };
  }
  let bpm = Math.round(fit.bpm * 10) / 10;
  if (Math.abs(bpm - Math.round(bpm)) < 0.2) {
    bpm = Math.round(bpm);
    fit = { bpm, ...comb(bpm) };
  }
  const P = (fps * 60) / bpm;
  // Which beat is the "1": the one with the heaviest low end every eight beats.
  let bestR = 0;
  let bestRS = -1;
  for (let r = 0; r < 8; r++) {
    let s = 0;
    for (let kb = r, t = fit.ph + r * P; t < n - 1; kb += 8, t += 8 * P) {
      s += at(oL, t) + 0.5 * at(oL, t + 4 * P);
    }
    if (s > bestRS) { bestRS = s; bestR = r; }
  }
  const offset = trimIn + (fit.ph + bestR * P) / fps;
  const confidence = count ? Math.min(1, (bestScore / (total / count) - 1) / 3) : 0;
  return { bpm, offset, confidence };
}

// Tap along to set the tempo. Taps are moments in the video.
export class Tapper {
  constructor() { this.taps = []; this.lastWall = 0; }
  tap(videoTime) {
    const now = performance.now();
    if (now - this.lastWall > 2500) this.taps = [];
    this.lastWall = now;
    this.taps.push(videoTime);
    if (this.taps.length > 16) this.taps.shift();
    if (this.taps.length < 4) return null;
    const n = this.taps.length;
    let sx = 0; let sy = 0; let sxx = 0; let sxy = 0;
    this.taps.forEach((t, i) => { sx += i; sy += t; sxx += i * i; sxy += i * t; });
    const P = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    if (!(P > 0.25 && P < 1.2)) return null;
    return { bpm: Math.round((600 / P)) / 10, first: (sy - P * sx) / n, count: n };
  }
}
