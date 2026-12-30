// The dance screen: Practice, Learn and Takes tabs around one video stage.
import { db, uid } from './db.js';
import { settings, reducedMotion } from './settings.js';
import { icon } from './icons.js';
import { h, $, $$, esc, toast, sheet, menuSheet, confirmSheet, promptSheet, speedText, when, bytes, paintRange } from './ui.js';
import {
  hasBeat, beatLen, beatIndex, beatTime, countAt, countLabel, rangeLabel, fmtTime, snapToOne, skipSeconds, skipLabel, skipShort,
  sections, BeatClock, countIn, unlockAudio, detectBeat, Tapper,
} from './beat.js';
import { Stage, attachZoomGestures, clampZoom, seekTo, grabThumb } from './stage.js';
import { Timeline } from './timeline.js';
import { openCamera, closeCamera, shouldFlip, cameraSupported, recordingSupported, TakeRecorder, cameraError } from './camera.js';
import { tvLink } from './tv.js';

const TAB_LABEL = { practice: 'Practice', learn: 'Learn', takes: 'Takes' };

export function takeTitle(tk, secs) {
  if (tk.kind === 'section') return `Section ${tk.sectionIndex + 1}`;
  if (tk.kind === 'join') return `Sections 1 to ${tk.joinTo + 1}`;
  return 'Full take';
}

export async function mountDance(root, { id, tab = 'practice' }) {
  let dance = await db.getDance(id);
  if (!dance) {
    root.innerHTML = `<div class="screen center-msg"><p>This dance is not on this device.</p><a class="btn btn-primary" href="#/">Back to your dances</a></div>`;
    return () => {};
  }
  const blob = await db.getVideo(id);
  if (!blob) {
    root.innerHTML = `<div class="screen center-msg"><p>The video for this dance is missing. Your browser may have cleared its storage.</p><a class="btn btn-primary" href="#/">Back to your dances</a></div>`;
    return () => {};
  }
  const url = URL.createObjectURL(blob);
  const cleanups = [];
  const S = settings.all;

  const state = {
    tab: TAB_LABEL[tab] ? tab : 'practice',
    speed: S.defaultSpeed,
    mirror: S.mirrorDefault,
    loop: null,
    camOn: false,
    stream: null,
    rec: null, // { phase: 'countin' | 'rec', ... }
    abort: null,
    learnStep: 'watch',
    scrubbing: false,
    wasPlaying: false,
    loopWaiting: false,
    lastCount: null,
    tv: { last: 0, sent: 0 },
    takes: [],
  };

  // Handoff from Review ("Practise this part") or Learn ("Again").
  try {
    const hand = JSON.parse(sessionStorage.getItem('dancezen.handoff') || 'null');
    if (hand && hand.danceId === id) {
      sessionStorage.removeItem('dancezen.handoff');
      if (hand.loop) state.loop = { on: true, a: hand.loop.a, b: hand.loop.b };
      if (hand.speed) state.speed = hand.speed;
      if (hand.learnStep) state.learnStep = hand.learnStep;
    }
  } catch { /* ignore */ }

  root.innerHTML = `
  <div class="dance" data-tab="${state.tab}">
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Back to your dances">${icon('chevron-left')}</a>
      <h1 class="top-title">${esc(dance.title)}</h1>
      <button class="pill tv-pill" hidden>${icon('tv')}<span>On TV</span></button>
      <button class="icon-btn fs-btn" data-act="fullscreen" aria-label="Full screen">${icon('maximize')}</button>
      <button class="icon-btn" data-act="menu" aria-label="Dance options">${icon('ellipsis')}</button>
    </header>
    <div class="side">
      <nav class="tabs" role="tablist" aria-label="Dance">
        <button role="tab" class="tab" data-tab="practice">Practice</button>
        <button role="tab" class="tab" data-tab="learn">Learn</button>
        <button role="tab" class="tab" data-tab="takes">Takes<span class="tab-count"></span></button>
      </nav>
      <section class="pane pane-practice" aria-label="Practice"></section>
      <section class="pane pane-learn" aria-label="Learn">
        <div class="learn-head">
          <div class="learn-task"><strong class="learn-name"></strong><span class="learn-sub"></span></div>
          <div class="sec-strip" role="list" aria-label="Sections"></div>
        </div>
        <div class="seg steps" role="radiogroup" aria-label="Step">
          <button class="seg-btn" role="radio" data-step="watch">Watch</button>
          <button class="seg-btn" role="radio" data-step="mark">Mark</button>
          <button class="seg-btn" role="radio" data-step="dance">Dance</button>
        </div>
        <p class="learn-tip"></p>
        <div class="learn-done" hidden>
          <p class="learn-done-title">You've learned the whole dance.</p>
          <div class="row-btns"><button class="btn btn-primary" data-act="dance-all">Dance it all</button><button class="btn" data-act="learn-reset">Start over</button></div>
        </div>
        <div class="deck-slot"></div>
      </section>
      <section class="pane pane-takes" aria-label="Takes">
        <div class="takes-list"></div>
      </section>
      <p class="side-hint">Press ? for keyboard shortcuts.</p>
    </div>
    <div class="stage-wrap">
      <button class="icon-btn full-exit" data-act="fullscreen" aria-label="Leave full screen">${icon('minimize')}</button>
      <div class="stage" data-self="off">
        <div class="stage-ref"><video class="ref-video" playsinline preload="auto"></video>
          <div class="count-badge" hidden><span class="count-num"></span><span class="count-eight"></span></div></div>
        <div class="stage-self"><video class="self-video" playsinline muted autoplay></video></div>
        <div class="rec-pill" hidden><span class="rec-light"></span><span class="rec-time">0:00</span></div>
        <div class="countin" hidden><span class="countin-num"></span></div>
        <div class="zoom-edit" hidden>
          <div class="zoom-surface"></div>
          <div class="zoom-bar">
            <p class="zoom-hint">Drag to move. Pinch, scroll or use the slider to zoom.</p>
            <div class="zoom-controls">
              <input type="range" class="range zoom-range" min="1" max="6" step="0.01" aria-label="Zoom">
              <button class="btn btn-sm" data-act="zoom-reset">Reset</button>
              <button class="btn btn-sm btn-primary" data-act="zoom-done">Done</button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="track">
      <div class="loop-strip" hidden>
        <span class="loop-label">${icon('repeat')}<span class="loop-range"></span></span>
        <div class="loop-btns">
          <button class="chip" data-act="loop-a">A here</button>
          <button class="chip" data-act="loop-b">B here</button>
          <button class="chip" data-act="loop-clear" aria-label="Clear loop">${icon('x')}</button>
        </div>
      </div>
      <canvas class="timeline" tabindex="0" role="slider" aria-label="Position in the dance"></canvas>
      <div class="track-meta"><span class="pos"></span><span class="dur"></span></div>
    </div>
  </div>`;

  const el = $(root, '.dance');
  const v = $(el, '.ref-video');
  const selfV = $(el, '.self-video');
  const stageEl = $(el, '.stage');
  const stage = new Stage($(el, '.stage-ref'), v);
  v.src = url;
  v.playbackRate = state.speed;
  setPitch();
  stage.set({ mirror: state.mirror, zoom: dance.zoom || { s: 1, cx: 0.5, cy: 0.5 } });

  const clock = new BeatClock(v, () => dance);
  const timeline = new Timeline($(el, '.timeline'), {
    getDance: () => dance,
    getRange: () => [dance.trimIn, dance.trimOut],
    describe: (t) => countLabel(dance, t),
    onSeek: (t) => { seek(t); },
    onScrubStart: () => { state.scrubbing = true; state.wasPlaying = !v.paused; if (!v.paused) v.pause(); },
    onScrubEnd: () => { state.scrubbing = false; if (state.wasPlaying) v.play().catch(() => {}); },
    onLoop: (a, b) => { if (state.loop) { state.loop.a = a; state.loop.b = b; renderLoop(); } },
  });

  /* ---------- Deck ---------- */

  const deck = h(`<div class="deck">
    <div class="transport">
      <button class="lbl-btn rec-btn" data-act="record"><span class="disc rec-disc" aria-hidden="true"></span><span class="lbl">Record</span></button>
      <button class="lbl-btn" data-act="back"><span class="disc">${icon('rotate-ccw')}</span><span class="lbl skip-lbl"></span></button>
      <button class="play" data-act="play" aria-label="Play">${icon('play', 'i-play')}${icon('pause', 'i-pause')}</button>
      <button class="lbl-btn" data-act="fwd"><span class="disc">${icon('rotate-cw')}</span><span class="lbl skip-lbl"></span></button>
      <button class="lbl-btn" data-act="start" aria-label="Go to the start"><span class="disc">${icon('skip-back')}</span><span class="lbl">Start</span></button>
    </div>
    <div class="stop-row" hidden>
      <button class="stop-btn" data-act="stop"><span class="stop-sq" aria-hidden="true"></span><span class="stop-lbl">Stop</span></button>
    </div>
    <div class="tools">
      <button class="tool" data-act="speed">${icon('gauge')}<span class="lbl speed-lbl"></span></button>
      <button class="tool" data-act="mirror" aria-pressed="false">${icon('flip-horizontal-2')}<span class="lbl">Mirror</span></button>
      <button class="tool" data-act="loop" aria-pressed="false">${icon('repeat')}<span class="lbl">Loop</span></button>
      <button class="tool" data-act="beat" aria-pressed="false">${icon('music')}<span class="lbl">Beat</span></button>
      <button class="tool" data-act="camera" aria-pressed="false">${icon('camera')}<span class="lbl">Camera</span></button>
    </div>
  </div>`);

  function placeDeck() {
    const slot = state.tab === 'learn' ? $(el, '.pane-learn .deck-slot') : $(el, '.pane-practice');
    if (deck.parentElement !== slot) slot.append(deck);
  }

  /* ---------- Playback ---------- */

  function setPitch() {
    const keep = settings.get('keepPitch');
    v.preservesPitch = keep;
    v.webkitPreservesPitch = keep;
    v.mozPreservesPitch = keep;
  }

  function clampT(t) { return Math.min(dance.trimOut, Math.max(dance.trimIn, t)); }

  function seek(t) {
    v.currentTime = clampT(t);
    state.loopWaiting = false;
    paint();
    sendTv(true);
  }

  function onOne(t) {
    if (!hasBeat(dance)) return Math.abs(t - dance.trimIn) < 0.15 || (state.loop && Math.abs(t - state.loop.a) < 0.15);
    const b = beatIndex(dance, t);
    return Math.abs(b / 8 - Math.round(b / 8)) * 8 < 0.15;
  }

  async function play() {
    unlockAudio();
    if (state.rec) return;
    let t = v.currentTime;
    if (state.loop && state.loop.on && (t < state.loop.a - 0.05 || t >= state.loop.b - 0.05)) t = state.loop.a;
    if (t >= dance.trimOut - 0.05) t = state.loop && state.loop.on ? state.loop.a : dance.trimIn;
    if (Math.abs(t - v.currentTime) > 0.01) await seekTo(v, t);
    markPracticed();
    if (settings.get('countIn') && onOne(t)) {
      await runCountIn().catch(() => null);
      if (state.abort && state.abort.signal.aborted) return;
    }
    try { await v.play(); } catch (e) { toast('Playback was blocked. Tap Play again.'); }
  }

  function pause() {
    if (state.abort && !state.rec) state.abort.abort();
    v.pause();
    state.loopWaiting = false;
  }

  function togglePlay() {
    if (state.rec) return;
    if (v.paused && !state.counting) play();
    else pause();
  }

  async function runCountIn() {
    state.abort = new AbortController();
    state.counting = true;
    const box = $(el, '.countin');
    const num = $(el, '.countin-num');
    try {
      await countIn({
        dance,
        rate: state.speed,
        signal: state.abort.signal,
        onCount: (lab) => {
          if (lab === null) { box.hidden = true; return; }
          box.hidden = false;
          num.textContent = lab;
          if (!reducedMotion()) { num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop'); }
        },
      });
    } finally {
      state.counting = false;
      paintPlay();
    }
  }

  function skip(dir) {
    const t = v.currentTime;
    if (hasBeat(dance) && settings.get('skipBy') !== 's5' && settings.get('skipBy') !== 'beat') {
      const len = skipSeconds(dance);
      const one = snapToOne(dance, t);
      if (dir < 0) seek(t - one > beatLen(dance) * 0.75 ? one : one - len);
      else seek(one + len);
    } else {
      seek(t + dir * skipSeconds(dance));
    }
  }

  function goStart() {
    seek(state.loop && state.loop.on ? state.loop.a : dance.trimIn);
  }

  let practicedMarked = false;
  function markPracticed() {
    if (practicedMarked) return;
    practicedMarked = true;
    dance.lastPracticedAt = Date.now();
    db.putDance(dance);
  }

  /* ---------- Loop ---------- */

  function makeLoop(len) {
    const t = v.currentTime;
    const a = hasBeat(dance) ? snapToOne(dance, t) : t;
    const l = len || (hasBeat(dance) ? 8 * beatLen(dance) : 4);
    return { on: true, a, b: Math.min(dance.trimOut, a + l) };
  }

  function toggleLoop() {
    if (!state.loop) state.loop = makeLoop();
    else state.loop.on = !state.loop.on;
    if (state.loop.on && (v.currentTime < state.loop.a || v.currentTime > state.loop.b)) seek(state.loop.a);
    renderLoop();
  }

  function renderLoop() {
    const strip = $(el, '.loop-strip');
    const lp = state.loop;
    strip.hidden = !lp || state.tab === 'learn';
    if (lp) $(strip, '.loop-range').textContent = rangeLabel(dance, lp.a, lp.b);
    strip.classList.toggle('off', !!lp && !lp.on);
    timeline.set({ loop: lp ? { ...lp } : null });
    $(deck, '[data-act=loop]').setAttribute('aria-pressed', String(!!(lp && lp.on)));
  }

  function handleLoopEnd() {
    const lp = state.loop;
    const gap = settings.get('loopGap');
    const wantCount = settings.get('loopCountIn') && settings.get('countIn');
    if (!gap && !wantCount) { v.currentTime = lp.a; if (v.paused) v.play().catch(() => {}); return; }
    v.pause();
    v.currentTime = lp.a;
    state.loopWaiting = true;
    setTimeout(async () => {
      if (!state.loopWaiting) return;
      state.loopWaiting = false;
      if (wantCount) {
        await runCountIn().catch(() => null);
        if (state.abort && state.abort.signal.aborted) return;
      }
      v.play().catch(() => {});
    }, gap * 1000);
  }

  /* ---------- Camera and takes ---------- */

  async function setCamera(on) {
    if (on) {
      if (!cameraSupported()) { toast('This browser cannot use the camera.'); return false; }
      try {
        state.stream = await openCamera();
      } catch (e) {
        toast(cameraError(e), { timeout: 6000 });
        return false;
      }
      selfV.srcObject = state.stream;
      selfV.classList.toggle('flip', shouldFlip(state.stream));
      selfV.play().catch(() => {});
      state.camOn = true;
    } else {
      closeCamera();
      selfV.srcObject = null;
      state.stream = null;
      state.camOn = false;
    }
    layoutStage();
    $(deck, '[data-act=camera]').setAttribute('aria-pressed', String(state.camOn));
    return state.camOn;
  }

  function layoutStage() {
    if (!state.camOn) { stageEl.dataset.self = 'off'; return; }
    let mode = settings.get('selfViewLayout');
    if (mode === 'auto') {
      const r = $(el, '.stage-wrap').getBoundingClientRect();
      mode = r.width > r.height * 1.15 ? 'side' : 'corner';
    }
    stageEl.dataset.self = mode;
    stageEl.dataset.corner = settings.get('cornerSize');
    stage.apply();
  }

  async function startTake({ start, end, kind = 'full', sectionIndex = null, joinTo = null }) {
    unlockAudio();
    if (state.rec) return;
    if (!recordingSupported()) { toast('This browser cannot record video.'); return; }
    const live = state.stream && state.stream.getVideoTracks().some((t) => t.readyState === 'live');
    if (!live && !(await setCamera(true))) return;
    pause();
    state.rec = { phase: 'countin', start, end, kind, sectionIndex, joinTo };
    paintRec();
    await seekTo(v, start);
    if (settings.get('countIn')) {
      try { await runCountIn(); } catch { cancelTake(); return; }
    }
    if (!state.rec) return;
    let recorder;
    try {
      recorder = new TakeRecorder(state.stream);
      await recorder.start();
    } catch (e) {
      toast('Recording could not start on this browser.');
      cancelTake();
      return;
    }
    if (!state.rec) { recorder.stop(); return; }
    const playing = new Promise((res) => v.addEventListener('playing', () => res(performance.now()), { once: true }));
    v.play().catch(() => {});
    const playedAt = await playing;
    state.rec = { ...state.rec, phase: 'rec', recorder, refStart: v.currentTime, sync: (playedAt - recorder.startedAt) / 1000, rate: state.speed, flip: shouldFlip(state.stream) };
    markPracticed();
    paintRec();
  }

  function cancelTake() {
    if (state.abort) state.abort.abort();
    if (state.rec && state.rec.recorder) state.rec.recorder.stop();
    state.rec = null;
    v.pause();
    paintRec();
  }

  async function stopTake() {
    const r = state.rec;
    if (!r) return;
    if (r.phase !== 'rec') { cancelTake(); return; }
    state.rec = { ...r, phase: 'saving' };
    v.pause();
    const thumb = await grabThumb(selfV).catch(() => null);
    const vid = await r.recorder.stop();
    state.rec = null;
    paintRec();
    const seconds = r.recorder.seconds;
    if (!vid.size || seconds < 1) { toast('That take was too short to keep.'); return; }
    const take = {
      id: uid(), danceId: dance.id, createdAt: Date.now(), kind: r.kind, sectionIndex: r.sectionIndex, joinTo: r.joinTo,
      refStart: r.refStart, sync: r.sync, rate: r.rate, duration: seconds, flip: r.flip, range: [r.start, r.end],
      flags: [], result: null, size: vid.size, mime: vid.type, thumb, mic: !!settings.get('recordMic'),
    };
    try {
      await db.putVideo(take.id, vid);
      await db.putTake(take);
    } catch (e) {
      toast('Not enough space to save this take. Free some space in Settings, Storage.', { timeout: 7000 });
      return;
    }
    loadTakes();
    if (r.kind !== 'full' || settings.get('afterTake') === 'review') location.hash = `#/take/${take.id}`;
    else toast('Take saved.', { action: 'Review', onAction: () => { location.hash = `#/take/${take.id}`; } });
  }

  function recordRange() {
    const lp = state.loop;
    if (lp && lp.on) return { start: lp.a, end: lp.b };
    const t = v.currentTime >= dance.trimOut - 0.5 ? dance.trimIn : v.currentTime;
    const start = settings.get('startOnOne') ? snapToOne(dance, t) : t;
    return { start, end: dance.trimOut };
  }

  function paintRec() {
    const r = state.rec;
    el.classList.toggle('recording', !!r);
    $(deck, '.transport').hidden = !!r;
    $(deck, '.stop-row').hidden = !r;
    $(deck, '.stop-lbl').textContent = r && r.phase === 'countin' ? 'Cancel' : 'Stop';
    $(el, '.rec-pill').hidden = !(r && r.phase === 'rec');
    $$(deck, '.tool').forEach((b) => { b.disabled = !!r; });
    $$(el, '.tab').forEach((b) => { b.disabled = !!r; });
  }

  /* ---------- Painting ---------- */

  function paintPlay() {
    const playing = !v.paused || !!state.counting;
    const b = $(deck, '[data-act=play]');
    b.classList.toggle('is-playing', playing);
    b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  function paintTools() {
    $(deck, '.speed-lbl').textContent = speedText(state.speed);
    $(deck, '[data-act=mirror]').setAttribute('aria-pressed', String(state.mirror));
    $(deck, '[data-act=beat]').setAttribute('aria-pressed', String(settings.get('click')));
    const unit = skipLabel(dance);
    $(deck, '[data-act=back]').setAttribute('aria-label', `Back ${unit}`);
    $(deck, '[data-act=fwd]').setAttribute('aria-label', `Forward ${unit}`);
    const short = skipShort(dance);
    $(deck, '[data-act=back] .lbl').textContent = `\u2212${short}`;
    $(deck, '[data-act=fwd] .lbl').textContent = `+${short}`;
    $(deck, '[data-act=record]').setAttribute('aria-label', state.tab === 'learn' ? 'Dance it and record' : 'Record a take');
    $(deck, '.rec-btn .lbl').textContent = state.tab === 'learn' ? 'Dance it' : 'Record';
  }

  const badge = $(el, '.count-badge');
  const badgeNum = $(el, '.count-num');
  const badgeEight = $(el, '.count-eight');
  function paintCount(t) {
    const show = settings.get('showCounts') && hasBeat(dance);
    badge.hidden = !show;
    if (!show) return;
    badge.dataset.size = settings.get('countSize');
    const c = countAt(dance, t);
    if (!c) return;
    const key = c.beat;
    if (key === state.lastCount) return;
    state.lastCount = key;
    badgeNum.textContent = c.count;
    badge.classList.toggle('is-one', c.count === 1);
    badgeEight.hidden = !settings.get('showEight');
    badgeEight.textContent = c.eight === 0 ? 'Intro' : `Eight ${c.eight}`;
    if (!v.paused && settings.get('beatPulse') && !reducedMotion()) {
      badgeNum.classList.remove('beat');
      void badgeNum.offsetWidth;
      badgeNum.classList.add('beat');
    }
  }

  function paint() {
    const t = v.currentTime;
    timeline.set({ t });
    paintCount(t);
    $(el, '.pos').textContent = countLabel(dance, t);
    $(el, '.dur').textContent = `${fmtTime(t - dance.trimIn)} / ${fmtTime(dance.trimOut - dance.trimIn)}`;
    if (state.rec && state.rec.phase === 'rec') $(el, '.rec-time').textContent = fmtTime((performance.now() - state.rec.recorder.startedAt) / 1000);
  }

  // Loop back at B, or handle the end of the dance. B at the very end of the
  // video is checked a little early, before the browser stops the video.
  function checkEnds(t) {
    const lp = state.loop;
    if (lp && lp.on && t >= Math.min(lp.b, dance.trimOut - 0.04)) handleLoopEnd();
    else if (t >= dance.trimOut - 0.02) {
      if (settings.get('atEnd') === 'restart') v.currentTime = dance.trimIn;
      else { v.pause(); v.currentTime = dance.trimOut; }
    } else if (t < dance.trimIn - 0.1) v.currentTime = dance.trimIn;
  }

  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const t = v.currentTime;
    if (!v.paused && !v.seeking && !state.trimming) {
      const recording = state.rec && state.rec.phase === 'rec';
      if (recording) {
        if (t >= Math.min(state.rec.end, dance.trimOut) - 0.02) stopTake();
      } else if (!state.rec) checkEnds(t);
      clock.tick();
      paint();
    }
    sendTv(false);
  }

  v.addEventListener('play', paintPlay);
  v.addEventListener('timeupdate', () => {
    if (!v.paused && !v.seeking && !state.trimming && !state.rec) checkEnds(v.currentTime);
  });
  // If the video still reaches its natural end, carry on with the loop or the restart setting.
  v.addEventListener('ended', () => {
    if (state.rec || state.trimming) return;
    if (state.loop && state.loop.on) handleLoopEnd();
    else if (settings.get('atEnd') === 'restart') { v.currentTime = dance.trimIn; v.play().catch(() => {}); }
  });
  v.addEventListener('pause', () => { paintPlay(); sendTv(true); });
  v.addEventListener('playing', () => sendTv(true));
  v.addEventListener('seeked', () => { state.lastCount = null; paint(); });
  v.addEventListener('loadedmetadata', () => {
    const t = state.loop ? state.loop.a : dance.trimIn;
    v.currentTime = t;
    paint();
  });
  v.addEventListener('error', () => toast('This video could not be played in this browser.', { timeout: 6000 }));

  /* ---------- TV ---------- */

  const tv = tvLink({
    onHello: () => { state.tv.last = Date.now(); paintTv(); sendTv(true); },
    onPing: () => { const was = tvOn(); state.tv.last = Date.now(); if (!was) paintTv(); },
  });
  function tvOn() { return Date.now() - state.tv.last < 5000; }
  function paintTv() {
    const on = tvOn();
    $(el, '.tv-pill').hidden = !on;
    v.muted = on && !state.rec ? true : false;
  }
  const tvTimer = setInterval(() => paintTv(), 2000);
  function sendTv(now) {
    if (!tvOn()) return;
    const ms = performance.now();
    if (!now && ms - state.tv.sent < 300) return;
    state.tv.sent = ms;
    tv.send({ type: 'state', id: dance.id, t: v.currentTime, playing: !v.paused, rate: state.speed, mirror: state.mirror, zoom: dance.zoom || null, at: Date.now() });
  }

  /* ---------- Learn ---------- */

  function learnKey() { return `${dance.bpm}|${dance.beatOffset}|${settings.get('sectionEights')}|${dance.trimIn}|${dance.trimOut}`; }
  function learn() {
    if (!dance.learn || dance.learn.key !== learnKey()) {
      const had = dance.learn && dance.learn.passed && dance.learn.passed.length;
      dance.learn = { key: learnKey(), passed: [], joined: 0, task: null };
      if (had) toast('The sections changed, so Learn starts again.');
      db.putDance(dance);
    }
    return dance.learn;
  }
  function secs() { return sections(dance, settings.get('sectionEights')); }
  function nextTask() {
    const L = learn();
    const list = secs();
    if (!list.length) return { kind: 'none' };
    if (L.task) {
      if (L.task.kind === 'section' && L.task.i < list.length) return L.task;
      if (L.task.kind === 'join' && L.task.to < list.length) return L.task;
    }
    let k = 0;
    while (k < list.length && L.passed.includes(k)) k++;
    if (settings.get('learnJoin') && k >= 2 && L.joined < k) return { kind: 'join', to: k - 1 };
    const i = list.findIndex((_, j) => !L.passed.includes(j));
    if (i >= 0) return { kind: 'section', i };
    if (settings.get('learnJoin') && L.joined < list.length) return { kind: 'join', to: list.length - 1 };
    return { kind: 'done' };
  }
  function taskRange(task) {
    const list = secs();
    if (task.kind === 'section') return { a: list[task.i].start, b: list[task.i].end };
    if (task.kind === 'join') return { a: list[0].start, b: list[task.to].end };
    return null;
  }

  function enterTask() {
    const task = nextTask();
    state.task = task;
    const r = taskRange(task);
    if (r) {
      state.loop = { on: state.learnStep !== 'dance', a: r.a, b: r.b };
      state.speed = state.speed === S.defaultSpeed ? settings.get('learnSpeed') : state.speed;
      v.playbackRate = state.speed;
      if (v.currentTime < r.a || v.currentTime > r.b) seek(r.a);
    }
    renderLearn();
    renderLoop();
    paintTools();
  }

  function renderLearn() {
    const task = state.task || nextTask();
    const list = secs();
    const L = learn();
    const pane = $(el, '.pane-learn');
    const done = task.kind === 'done';
    $(pane, '.learn-done').hidden = !done;
    $(pane, '.steps').hidden = done || task.kind === 'none';
    if (!settings.get('learnMark') && state.learnStep === 'mark') state.learnStep = 'watch';
    $(pane, '[data-step=mark]').hidden = !settings.get('learnMark');
    $$(pane, '[data-step]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.step === state.learnStep)));
    const name = $(pane, '.learn-name');
    const sub = $(pane, '.learn-sub');
    if (task.kind === 'section') { name.textContent = list[task.i].label; sub.textContent = list[task.i].sub; }
    else if (task.kind === 'join') { name.textContent = `Join sections 1 to ${task.to + 1}`; sub.textContent = 'Put them together'; }
    else if (task.kind === 'done') { name.textContent = 'All sections learned'; sub.textContent = `${list.length} sections`; }
    else { name.textContent = 'Nothing to learn yet'; sub.textContent = 'Trim the dance so it is longer'; }
    const tips = {
      watch: 'Watch this part loop. Slow it down until you can see every move.',
      mark: 'Mark it along with the video, camera on. No recording.',
      dance: 'Dance it once from the count-in. Then say if you got it.',
    };
    let tip = done ? '' : tips[state.learnStep];
    if (!hasBeat(dance) && !done) tip += ' Set the beat to split sections by eights.';
    $(pane, '.learn-tip').textContent = tip;
    const strip = $(pane, '.sec-strip');
    strip.innerHTML = '';
    list.forEach((s, i) => {
      const inTask = task.kind === 'section' ? task.i === i : task.kind === 'join' ? i <= task.to : false;
      const passed = L.passed.includes(i);
      const b = h(`<button class="sec ${passed ? 'passed' : ''} ${inTask ? 'current' : ''}" role="listitem" aria-label="${esc(s.label)}${passed ? ', got it' : ''}">${i + 1}</button>`);
      b.addEventListener('click', () => {
        if (state.rec) return;
        L.task = { kind: 'section', i };
        db.putDance(dance);
        state.learnStep = 'watch';
        enterTask();
      });
      strip.append(b);
    });
    const joined = h(`<span class="sec-join" aria-hidden="true"></span>`);
    if (L.joined > 1 && list.length) {
      joined.style.setProperty('--n', L.joined);
      joined.style.setProperty('--total', list.length);
      strip.append(joined);
    }
    deck.hidden = done || task.kind === 'none';
    deck.classList.toggle('dance-step', state.learnStep === 'dance' && state.tab === 'learn');
    timeline.set({
      sections: state.tab === 'learn' ? list.map((s, i) => ({ start: s.start, end: s.end, state: L.passed.includes(i) ? 'passed' : (task.kind === 'section' && task.i === i) || (task.kind === 'join' && i <= task.to) ? 'current' : '' })) : [],
    });
  }

  async function setStep(step) {
    state.learnStep = step;
    if (state.loop) state.loop.on = step !== 'dance';
    if (step === 'mark' && !state.camOn) await setCamera(true);
    if (state.loop && !state.loop.on && state.task) {
      const r = taskRange(state.task);
      if (r) seek(r.a);
    }
    renderLearn();
    renderLoop();
  }

  /* ---------- Takes ---------- */

  async function loadTakes() {
    state.takes = await db.listTakes(dance.id);
    $(el, '.tab-count').textContent = state.takes.length ? ` ${state.takes.length}` : '';
    if (state.tab === 'takes') renderTakes();
  }

  const thumbUrls = [];
  function renderTakes() {
    const list = $(el, '.takes-list');
    thumbUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    if (!state.takes.length) {
      list.innerHTML = `<div class="empty-small"><p class="empty-title">No takes yet</p><p>Press Record on the Practice tab to film yourself dancing along. Your takes stay on this device.</p></div>`;
      return;
    }
    list.innerHTML = '';
    for (const tk of state.takes) {
      const thumb = tk.thumb ? URL.createObjectURL(tk.thumb) : '';
      if (thumb) thumbUrls.push(thumb);
      const flags = (tk.flags || []).length;
      const row = h(`<div class="take-row">
        <a class="take-link" href="#/take/${tk.id}">
          <span class="take-thumb ${tk.flip ? 'flip' : ''}">${thumb ? `<img src="${thumb}" alt="">` : icon('video')}</span>
          <span class="take-text"><span class="take-title">${esc(takeTitle(tk))}${tk.result ? `<span class="result result-${tk.result}">${tk.result === 'gotit' ? 'Got it' : 'Again'}</span>` : ''}</span>
          <span class="take-meta">${esc(when(tk.createdAt))} · ${fmtTime(tk.duration)} · ${speedText(tk.rate)}${flags ? ` · ${flags} flag${flags > 1 ? 's' : ''}` : ''}</span></span>
        </a>
        <button class="icon-btn" aria-label="Delete this take">${icon('trash-2')}</button></div>`);
      $(row, 'button').addEventListener('click', () => deleteTakeWithUndo(tk, row));
      list.append(row);
    }
  }

  function deleteTakeWithUndo(tk, row) {
    row.hidden = true;
    let undone = false;
    const timer = setTimeout(async () => {
      if (undone) return;
      await db.deleteTake(tk.id);
      loadTakes();
    }, 5000);
    toast('Take deleted.', { action: 'Undo', timeout: 5000, onAction: () => { undone = true; clearTimeout(timer); row.hidden = false; } });
  }

  /* ---------- Tabs ---------- */

  function setTab(tab) {
    if (state.rec) return;
    state.tab = tab;
    el.dataset.tab = tab;
    $$(el, '.tab').forEach((b) => { b.setAttribute('aria-selected', String(b.dataset.tab === tab)); b.tabIndex = b.dataset.tab === tab ? 0 : -1; });
    $$(el, '.pane').forEach((p) => { p.hidden = !p.classList.contains(`pane-${tab}`); });
    history.replaceState(null, '', `#/dance/${dance.id}${tab === 'practice' ? '' : '/' + tab}`);
    placeDeck();
    deck.hidden = false;
    deck.classList.remove('dance-step');
    if (tab === 'learn') enterTask();
    else timeline.set({ sections: [] });
    if (tab === 'takes') renderTakes();
    renderLoop();
    paintTools();
    requestAnimationFrame(() => { timeline.resize(); stage.apply(); layoutStage(); });
  }

  /* ---------- Sheets ---------- */

  function openSpeed() {
    const max = settings.get('maxSpeed');
    const step = settings.get('speedStep');
    const presets = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].filter((p) => p <= max + 1e-9);
    const body = h(`<div class="speed-sheet">
      <output class="speed-big">${speedText(state.speed)}</output>
      <input type="range" class="range" min="0.1" max="${max}" step="${step}" value="${state.speed}" aria-label="Speed">
      <div class="chips">${presets.map((p) => `<button class="chip ${Math.abs(p - state.speed) < 1e-6 ? 'on' : ''}" data-v="${p}">${speedText(p)}</button>`).join('')}</div>
    </div>`);
    const range = $(body, 'input');
    paintRange(range);
    const apply = (val) => {
      state.speed = Math.round(val * 100) / 100;
      v.playbackRate = state.speed;
      $(body, '.speed-big').textContent = speedText(state.speed);
      range.value = state.speed;
      paintRange(range);
      $$(body, '.chip').forEach((c) => c.classList.toggle('on', Math.abs(Number(c.dataset.v) - state.speed) < 1e-6));
      paintTools();
      sendTv(true);
    };
    range.addEventListener('input', () => apply(Number(range.value)));
    $$(body, '.chip').forEach((c) => c.addEventListener('click', () => apply(Number(c.dataset.v))));
    sheet({ title: 'Speed', body });
  }

  function openBeatQuick() {
    const body = h(`<div class="beat-quick"></div>`);
    const s = sheet({ title: 'Beat', body });
    const rows = [
      ['click', 'Click on the beat', 'A woodblock on every count'],
      ['countIn', 'Count in', 'Counts “5, 6, 7, 8” before takes and loops'],
      ['showCounts', 'Counts on screen', 'The count in the corner of the video'],
    ];
    if (!hasBeat(dance)) body.append(h(`<p class="note">No beat set yet, so there is nothing to click or count. Set it first.</p>`));
    for (const [key, label, hint] of rows) {
      const id = 'q' + key;
      const row = h(`<div class="set-row"><label class="set-label" for="${id}">${label}<span class="set-hint">${hint}</span></label><input type="checkbox" role="switch" class="switch" id="${id}" ${settings.get(key) ? 'checked' : ''}></div>`);
      $(row, 'input').addEventListener('change', (e) => { settings.set(key, e.target.checked); unlockAudio(); paintTools(); state.lastCount = null; paint(); });
      body.append(row);
    }
    const adj = h(`<button class="btn btn-block">${icon('music')}<span>${hasBeat(dance) ? `Adjust the beat (${dance.bpm} BPM)` : 'Set the beat'}</span></button>`);
    adj.addEventListener('click', () => { s.close(); setTimeout(openBeatSheet, 170); });
    body.append(adj);
  }

  function openBeatSheet() {
    const tapper = new Tapper();
    const body = h(`<div class="beat-sheet">
      <div class="beat-status"><span class="bpm-big"></span><span class="bpm-sub"></span></div>
      <div class="bpm-step">
        <button class="btn btn-sm" data-d="-1" aria-label="1 BPM slower">−1</button>
        <button class="btn btn-sm" data-d="-0.1" aria-label="0.1 BPM slower">−0.1</button>
        <button class="btn btn-sm" data-d="0.1" aria-label="0.1 BPM faster">+0.1</button>
        <button class="btn btn-sm" data-d="1" aria-label="1 BPM faster">+1</button>
        <button class="btn btn-sm" data-m="0.5" aria-label="Half the tempo">½</button>
        <button class="btn btn-sm" data-m="2" aria-label="Double the tempo">×2</button>
      </div>
      <div class="beat-play"><button class="btn" data-act="bplay">${icon('play')}<span>Play</span></button><span class="beat-pos"></span></div>
      <button class="tap-pad">Tap on every beat, starting on a 1</button>
      <div class="row-btns">
        <button class="btn" data-act="one">Set count 1 here</button>
      </div>
      <div class="nudge"><span class="nudge-label">Shift the counts</span>
        <button class="btn btn-sm" data-n="-beat">−1 count</button>
        <button class="btn btn-sm" data-n="-0.02">−20 ms</button>
        <button class="btn btn-sm" data-n="0.02">+20 ms</button>
        <button class="btn btn-sm" data-n="beat">+1 count</button>
      </div>
      <div class="row-btns">
        <button class="btn" data-act="detect">${icon('refresh-cw')}<span>Find the beat again</span></button>
        <button class="btn btn-quiet" data-act="clear">Clear beat</button>
      </div>
      <p class="note">Turn on the click (Beat button) to hear the counts while you check.</p>
    </div>`);
    const s = sheet({ title: 'Beat and counts', body, onClose: () => { clearInterval(posTimer); } });
    const paintB = () => {
      $(body, '.bpm-big').textContent = hasBeat(dance) ? `${dance.bpm} BPM` : 'No beat set';
      $(body, '.bpm-sub').textContent = hasBeat(dance) ? `Count 1 at ${fmtTime(dance.beatOffset - dance.trimIn)}.${String(Math.floor(((dance.beatOffset - dance.trimIn) % 1) * 100)).padStart(2, '0')}` : 'Tap along, or find it from the music';
      $$(body, '.bpm-step button, .nudge button, [data-act=one], [data-act=clear]').forEach((b) => { b.disabled = !hasBeat(dance) && !b.matches('[data-act=one]'); });
      const pb = $(body, '[data-act=bplay]');
      pb.innerHTML = `${icon(v.paused ? 'play' : 'pause')}<span>${v.paused ? 'Play' : 'Pause'}</span>`;
    };
    const posTimer = setInterval(() => { $(body, '.beat-pos').textContent = countLabel(dance, v.currentTime); paintB(); }, 200);
    const commit = () => { dance.lastBeatEdit = Date.now(); db.putDance(dance); state.lastCount = null; clock.reset(); paint(); renderLoop(); paintTools(); paintB(); };
    $$(body, '[data-d]').forEach((b) => b.addEventListener('click', () => { dance.bpm = Math.max(30, Math.round((dance.bpm + Number(b.dataset.d)) * 10) / 10); commit(); }));
    $$(body, '[data-m]').forEach((b) => b.addEventListener('click', () => { dance.bpm = Math.round(dance.bpm * Number(b.dataset.m) * 10) / 10; commit(); }));
    $$(body, '[data-n]').forEach((b) => b.addEventListener('click', () => {
      const n = b.dataset.n;
      dance.beatOffset += n === 'beat' ? beatLen(dance) : n === '-beat' ? -beatLen(dance) : Number(n);
      commit();
    }));
    $(body, '[data-act=bplay]').addEventListener('click', () => { togglePlay(); setTimeout(paintB, 50); });
    $(body, '[data-act=one]').addEventListener('click', () => {
      if (!hasBeat(dance)) { dance.bpm = 120; }
      dance.beatOffset = v.currentTime;
      commit();
      toast(`Count 1 set at ${fmtTime(v.currentTime - dance.trimIn)}.`);
    });
    $(body, '.tap-pad').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      unlockAudio();
      if (v.paused) { toast('Play the video, then tap along.'); return; }
      const r = tapper.tap(v.currentTime);
      const pad = $(body, '.tap-pad');
      pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit');
      if (r) {
        dance.bpm = r.bpm;
        dance.beatOffset = r.first;
        pad.textContent = `${r.bpm} BPM from ${r.count} taps. Keep tapping to refine.`;
        commit();
      } else {
        pad.textContent = `Keep tapping… ${tapper.taps.length}`;
      }
    });
    $(body, '[data-act=detect]').addEventListener('click', async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      b.lastElementChild.textContent = 'Listening to the music…';
      const r = await detectBeat(blob, dance.trimIn, dance.trimOut);
      b.disabled = false;
      b.lastElementChild.textContent = 'Find the beat again';
      if (!r) { toast('Could not hear a beat in this video. Tap along instead.'); return; }
      dance.bpm = r.bpm;
      dance.beatOffset = r.offset;
      commit();
      toast(`Found ${r.bpm} BPM. Check the counts and set count 1 if it is off.`);
    });
    $(body, '[data-act=clear]').addEventListener('click', () => { dance.bpm = 0; dance.beatOffset = NaN; commit(); });
    paintB();
    return s;
  }

  function openTrim() {
    const full = v.duration || dance.duration;
    pause();
    state.trimming = true;
    const body = h(`<div class="trim-sheet">
      <div class="trim-scrub">
        <input type="range" class="range trim-pos" min="0" max="${full}" step="0.01" value="${v.currentTime}" aria-label="Position in the whole video">
        <div class="trim-marks"><span class="trim-mark" data-k="in"></span><span class="trim-mark" data-k="out"></span></div>
      </div>
      <div class="trim-nudge">
        <button class="btn btn-sm" data-n="-1">−1 s</button><button class="btn btn-sm" data-n="-0.1">−0.1 s</button>
        <button class="btn btn-sm" data-act="tplay">${icon('play')}</button>
        <button class="btn btn-sm" data-n="0.1">+0.1 s</button><button class="btn btn-sm" data-n="1">+1 s</button>
      </div>
      <div class="trim-row"><span class="trim-k">Start</span><span class="trim-v" data-k="in"></span><button class="btn btn-sm" data-act="in">Set start here</button></div>
      <div class="trim-row"><span class="trim-k">End</span><span class="trim-v" data-k="out"></span><button class="btn btn-sm" data-act="out">Set end here</button></div>
      <div class="row-btns"><button class="btn btn-quiet" data-act="full">Use the whole video</button></div>
      <p class="note">The whole video stays saved, so you can change this any time.</p>
    </div>`);
    const posR = $(body, '.trim-pos');
    const paintT = () => {
      $(body, '.trim-v[data-k=in]').textContent = fmtTime(dance.trimIn);
      $(body, '.trim-v[data-k=out]').textContent = fmtTime(dance.trimOut);
      $(body, '.trim-mark[data-k=in]').style.left = `${(dance.trimIn / full) * 100}%`;
      $(body, '.trim-mark[data-k=out]').style.left = `${(dance.trimOut / full) * 100}%`;
      posR.value = v.currentTime;
      paintRange(posR);
      $(body, '[data-act=tplay]').innerHTML = icon(v.paused ? 'play' : 'pause');
    };
    const timer = setInterval(paintT, 150);
    posR.addEventListener('input', () => { v.currentTime = Number(posR.value); });
    $$(body, '[data-n]').forEach((b) => b.addEventListener('click', () => { v.currentTime = Math.min(full, Math.max(0, v.currentTime + Number(b.dataset.n))); }));
    $(body, '[data-act=tplay]').addEventListener('click', () => { if (v.paused) v.play().catch(() => {}); else v.pause(); });
    const save = () => { db.putDance(dance); state.loop = null; paintT(); };
    $(body, '[data-act=in]').addEventListener('click', () => { const t = v.currentTime; if (t < dance.trimOut - 1) { dance.trimIn = t; save(); } else toast('The start must be at least a second before the end.'); });
    $(body, '[data-act=out]').addEventListener('click', () => { const t = v.currentTime; if (t > dance.trimIn + 1) { dance.trimOut = t; save(); } else toast('The end must be at least a second after the start.'); });
    $(body, '[data-act=full]').addEventListener('click', () => { dance.trimIn = 0; dance.trimOut = full; save(); });
    paintT();
    sheet({ title: 'Trim', body, className: 'sheet-dock', onClose: () => {
      clearInterval(timer);
      state.trimming = false;
      v.pause();
      if (v.currentTime < dance.trimIn || v.currentTime > dance.trimOut) v.currentTime = dance.trimIn;
      renderLoop(); timeline.draw(); paint();
      if (state.tab === 'learn') enterTask();
    } });
  }

  let zoomOff = null;
  function openZoom() {
    const box = $(el, '.zoom-edit');
    box.hidden = false;
    el.classList.add('zooming');
    const range = $(box, '.zoom-range');
    range.value = stage.zoom.s;
    paintRange(range);
    const onZ = (z) => { range.value = z.s; paintRange(range); };
    zoomOff = attachZoomGestures($(box, '.zoom-surface'), stage, onZ);
    range.oninput = () => { stage.set({ zoom: { ...stage.zoom, s: Number(range.value) } }); paintRange(range); };
  }
  function closeZoom(save) {
    const box = $(el, '.zoom-edit');
    box.hidden = true;
    el.classList.remove('zooming');
    if (zoomOff) zoomOff();
    zoomOff = null;
    if (save) {
      dance.zoom = stage.zoom.s > 1.01 ? clampZoom(stage.zoom) : null;
      db.putDance(dance);
      sendTv(true);
      toast(dance.zoom ? 'Zoom saved for this dance.' : 'Showing the whole video.');
    }
  }

  function openTv() {
    const body = h(`<div class="tv-sheet">
      <p>Open a clean full-screen copy of this video in a new window. Drag it to your TV or second screen, or cast that tab. It follows this screen: play, pause, speed, loops and mirror.</p>
      <button class="btn btn-primary btn-block" data-act="tvwin">${icon('tv')}<span>Open the TV window</span></button>
      ${'WebKitPlaybackTargetAvailabilityEvent' in window ? `<button class="btn btn-block" data-act="airplay">${icon('tv')}<span>AirPlay the video</span></button>` : ''}
      <p class="note">On a phone you can also mirror your whole screen with AirPlay or Cast from your phone's settings. Your camera keeps filming you on the phone.</p>
    </div>`);
    const s = sheet({ title: 'Show on TV', body });
    $(body, '[data-act=tvwin]').addEventListener('click', () => {
      const w = window.open(`${location.pathname}#/tv/${dance.id}`, 'dancezen-tv', 'popup,width=1280,height=720');
      if (!w) toast('Your browser blocked the new window. Allow pop-ups for this site.');
      s.close();
    });
    const ap = $(body, '[data-act=airplay]');
    if (ap) ap.addEventListener('click', () => { try { v.webkitShowPlaybackTargetPicker(); } catch { toast('AirPlay is not available here.'); } s.close(); });
  }

  function openMenu() {
    menuSheet(dance.title, [
      { icon: 'music', label: 'Beat and counts', hint: hasBeat(dance) ? `${dance.bpm} BPM` : 'Not set', run: openBeatSheet },
      { icon: 'zoom-in', label: 'Pick a dancer', hint: dance.zoom ? 'Zoomed in' : 'Zoom in on one dancer', run: openZoom },
      { icon: 'scissors', label: 'Trim', hint: `${fmtTime(dance.trimOut - dance.trimIn)} used`, run: openTrim },
      { icon: 'tv', label: 'Show on TV', run: openTv },
      { icon: 'list', label: 'Rename', run: async () => {
        const name = await promptSheet({ title: 'Rename', label: 'Dance name', value: dance.title });
        if (name) { dance.title = name; db.putDance(dance); $(el, '.top-title').textContent = name; }
      } },
      { icon: 'trash-2', label: 'Delete dance', danger: true, run: async () => {
        const n = state.takes.length;
        const ok = await confirmSheet({ title: 'Delete this dance?', message: `“${dance.title}”${n ? ` and its ${n} take${n > 1 ? 's' : ''}` : ''} will be removed from this device. This cannot be undone.` });
        if (ok) { await db.deleteDance(dance.id); location.hash = '#/'; toast('Dance deleted.'); }
      } },
    ]);
  }

  /* ---------- Full screen ---------- */

  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  // Where the browser can't put the whole screen full (iPhone), the app fills
  // the window itself. Apple's video player would drop the zoom and mirror.
  function setFill(on) {
    if (on && state.tab === 'takes') setTab('practice');
    el.classList.toggle('fill', on);
    paintFullscreen();
  }
  function toggleFullscreen() {
    if (el.classList.contains('fill')) { setFill(false); return; }
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
      Promise.resolve(req.call(el, { navigationUI: 'hide' })).catch(() => toast('Full screen was blocked. Try again.'));
    } else setFill(true);
  }
  function paintFullscreen() {
    const on = !!fsEl() || el.classList.contains('fill');
    const b = $(el, '.fs-btn');
    b.innerHTML = icon(on ? 'minimize' : 'maximize');
    b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
    el.classList.toggle('is-full', on);
  }
  document.addEventListener('fullscreenchange', paintFullscreen);
  document.addEventListener('webkitfullscreenchange', paintFullscreen);
  cleanups.push(() => {
    document.removeEventListener('fullscreenchange', paintFullscreen);
    document.removeEventListener('webkitfullscreenchange', paintFullscreen);
    if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  });

  function openShortcuts() {
    const rows = [
      ['Space', 'Play or pause'], ['← →', 'Back or forward one beat'], ['Shift ← →', 'One eight'], ['Home', 'Go to the start'],
      ['[ ]', 'Set loop A or B here'], ['L', 'Loop on or off'], ['M', 'Mirror'], ['- =', 'Slower or faster'],
      ['F', 'Full screen'], ['C', 'Click on or off'], ['V', 'Camera on or off'], ['R', 'Record, or stop'], ['?', 'This list'],
    ];
    sheet({ title: 'Keyboard shortcuts', body: `<dl class="keys">${rows.map(([k, d]) => `<div><dt><kbd>${esc(k)}</kbd></dt><dd>${esc(d)}</dd></div>`).join('')}</dl>` });
  }

  /* ---------- Events ---------- */

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act], [data-tab], [data-step]');
    if (!b || b.disabled) return;
    if (b.matches('.tab')) { setTab(b.dataset.tab); return; }
    if (b.dataset.step) { setStep(b.dataset.step); return; }
    const act = b.dataset.act;
    switch (act) {
      case 'menu': openMenu(); break;
      case 'fullscreen': toggleFullscreen(); break;
      case 'play': togglePlay(); break;
      case 'back': skip(-1); break;
      case 'fwd': skip(1); break;
      case 'start': goStart(); break;
      case 'speed': openSpeed(); break;
      case 'mirror': state.mirror = !state.mirror; stage.set({ mirror: state.mirror }); paintTools(); sendTv(true); break;
      case 'loop': toggleLoop(); break;
      case 'beat': openBeatQuick(); break;
      case 'camera': setCamera(!state.camOn); break;
      case 'record':
        if (state.tab === 'learn' && state.task && taskRange(state.task)) {
          const r = taskRange(state.task);
          if (state.learnStep !== 'dance') await setStep('dance');
          startTake({ start: r.a, end: r.b, kind: state.task.kind, sectionIndex: state.task.i ?? null, joinTo: state.task.to ?? null });
        } else startTake(recordRange());
        break;
      case 'stop': stopTake(); break;
      case 'loop-a': if (state.loop) { state.loop.a = Math.min(v.currentTime, state.loop.b - 0.2); renderLoop(); } break;
      case 'loop-b': if (state.loop) { state.loop.b = Math.max(v.currentTime, state.loop.a + 0.2); renderLoop(); } break;
      case 'loop-clear': state.loop = null; renderLoop(); break;
      case 'zoom-reset': stage.set({ zoom: { s: 1, cx: 0.5, cy: 0.5 } }); $(el, '.zoom-range').value = 1; paintRange($(el, '.zoom-range')); break;
      case 'zoom-done': closeZoom(true); break;
      case 'dance-all': setTab('practice'); state.loop = null; renderLoop(); seek(dance.trimIn); break;
      case 'learn-reset': {
        const ok = await confirmSheet({ title: 'Start Learn again?', message: 'Your sections go back to not learned. Your takes are kept.', confirm: 'Start over', danger: false });
        if (ok) { dance.learn = null; learn(); state.learnStep = 'watch'; enterTask(); }
        break;
      }
      default: break;
    }
  });
  $(el, '.tv-pill').addEventListener('click', openTv);
  // With the controls hidden, a tap on the video plays, pauses or ends a take.
  stageEl.addEventListener('click', (e) => {
    if (!el.classList.contains('fill') || e.target.closest('.zoom-edit, .stage-self')) return;
    if (state.rec) stopTake(); else togglePlay();
  });

  // Self-view can be dragged to any corner on a phone.
  const selfBox = $(el, '.stage-self');
  selfBox.addEventListener('pointerdown', (e) => {
    if (stageEl.dataset.self !== 'corner') return;
    const r = stageEl.getBoundingClientRect();
    const move = (ev) => {
      const right = ev.clientX > r.left + r.width / 2;
      const bottom = ev.clientY > r.top + r.height / 2;
      selfBox.dataset.pos = `${bottom ? 'b' : 't'}${right ? 'r' : 'l'}`;
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });

  const onKey = (e) => {
    if (!settings.get('shortcuts')) return;
    if (e.target.closest('input, textarea, select, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const k = e.key;
    const d = dance;
    const beat = hasBeat(d) ? beatLen(d) : 1;
    let handled = true;
    if (k === ' ') togglePlay();
    else if (k === 'ArrowLeft') seek(v.currentTime - (e.shiftKey ? beat * 8 : beat));
    else if (k === 'ArrowRight') seek(v.currentTime + (e.shiftKey ? beat * 8 : beat));
    else if (k === 'Home') goStart();
    else if (k === '[') { if (!state.loop) state.loop = makeLoop(); state.loop.a = Math.min(v.currentTime, state.loop.b - 0.2); renderLoop(); }
    else if (k === ']') { if (!state.loop) state.loop = makeLoop(); state.loop.b = Math.max(v.currentTime, state.loop.a + 0.2); renderLoop(); }
    else if (k === 'l' || k === 'L') toggleLoop();
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if (k === 'Escape' && el.classList.contains('fill')) setFill(false);
    else if (k === 'm' || k === 'M') $(deck, '[data-act=mirror]').click();
    else if (k === 'c' || k === 'C') { settings.set('click', !settings.get('click')); unlockAudio(); paintTools(); toast(settings.get('click') ? 'Click on' : 'Click off', { timeout: 1200 }); }
    else if (k === 'v' || k === 'V') setCamera(!state.camOn);
    else if (k === 'r' || k === 'R') { if (state.rec) stopTake(); else $(deck, '[data-act=record]').click(); }
    else if (k === '-' || k === '=' || k === '+') {
      const step = settings.get('speedStep');
      state.speed = Math.min(settings.get('maxSpeed'), Math.max(0.1, Math.round((state.speed + (k === '-' ? -step : step)) * 100) / 100));
      v.playbackRate = state.speed;
      paintTools();
      toast(speedText(state.speed), { timeout: 900 });
    } else if (k === '?') openShortcuts();
    else handled = false;
    if (handled) e.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  const offSettings = settings.onChange((key) => {
    if (key === 'keepPitch' || key === '*') setPitch();
    state.lastCount = null;
    paintTools();
    paint();
    if (state.tab === 'learn') renderLearn();
  });

  const ro = new ResizeObserver(() => layoutStage());
  ro.observe($(el, '.stage-wrap'));

  // Go.
  setTab(state.tab);
  paintTools();
  renderLoop();
  paintPlay();
  loadTakes();
  raf = requestAnimationFrame(frame);

  cleanups.push(() => {
    cancelAnimationFrame(raf);
    clearInterval(tvTimer);
    if (state.abort) state.abort.abort();
    if (state.rec && state.rec.recorder) state.rec.recorder.stop();
    window.removeEventListener('keydown', onKey);
    offSettings();
    ro.disconnect();
    timeline.destroy();
    stage.destroy();
    clock.reset();
    tv.close();
    closeCamera();
    v.pause();
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
    thumbUrls.forEach((u) => URL.revokeObjectURL(u));
  });
  return () => cleanups.forEach((fn) => fn());
}
