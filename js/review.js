// Review a take next to the original: side by side or overlaid, with flags.
import { db, uid } from './db.js';
import { settings, reducedMotion } from './settings.js';
import { icon } from './icons.js';
import { h, $, $$, esc, toast, sheet, menuSheet, confirmSheet, speedText, when, paintRange } from './ui.js';
import { hasBeat, beatLen, beatIndex, beatTime, countAt, countLabel, fmtTime, sections, skipLabel, skipShort } from './beat.js';
import { Stage, fixDuration } from './stage.js';
import { Timeline, TAPE } from './timeline.js';
import { takeTitle } from './dance.js';
import { openExport } from './export.js';

const TAGS = [['arms', 'Arms'], ['legs', 'Legs'], ['timing', 'Timing'], ['other', 'Other']];
const TAG_NAME = Object.fromEntries(TAGS);

export async function mountReview(root, { id }) {
  const take = await db.getTake(id);
  const dance = take && (await db.getDance(take.danceId));
  if (!take || !dance) {
    root.innerHTML = `<div class="screen center-msg"><p>This take is not on this device any more.</p><a class="btn btn-primary" href="#/">Back to your dances</a></div>`;
    return () => {};
  }
  const [refBlob, takeBlob] = await Promise.all([db.getVideo(dance.id), db.getVideo(take.id)]);
  if (!refBlob || !takeBlob) {
    root.innerHTML = `<div class="screen center-msg"><p>A video for this take is missing.</p><a class="btn btn-primary" href="#/dance/${esc(dance.id)}/takes">Back to the dance</a></div>`;
    return () => {};
  }
  const refUrl = URL.createObjectURL(refBlob);
  const takeUrl = URL.createObjectURL(takeBlob);
  take.flags = take.flags || [];

  const state = {
    speed: settings.get('reviewSpeed'),
    layout: settings.get('reviewLayout'),
    ghost: settings.get('ghostOpacity'),
    flip: !!take.flip,
    filter: 'all',
    lastTag: 'other',
    selected: null,
    lastT: 0,
    stopAtFlags: settings.get('stopAtFlags'),
    lastCount: null,
    takeSound: false,
  };
  const toSrc = (tau) => take.refStart + (tau - take.sync) * take.rate;
  const fromSrc = (s) => (s - take.refStart) / take.rate + take.sync;
  const learnTake = take.kind === 'section' || take.kind === 'join';

  root.innerHTML = `
  <div class="review" data-layout="${state.layout}">
    <header class="topbar">
      <a class="icon-btn" href="#/dance/${esc(dance.id)}/takes" aria-label="Back to ${esc(dance.title)}">${icon('chevron-left')}</a>
      <div class="top-stack"><h1 class="top-title">${esc(takeTitle(take))}</h1><span class="top-sub">${esc(dance.title)} · ${esc(when(take.createdAt))}</span></div>
      <button class="icon-btn" data-act="menu" aria-label="Take options">${icon('ellipsis')}</button>
    </header>
    <div class="result-bar" ${learnTake && !take.result ? '' : 'hidden'}>
      <p class="result-q">How did ${take.kind === 'join' ? `sections 1 to ${take.joinTo + 1}` : `section ${take.sectionIndex + 1}`} go?</p>
      <div class="row-btns"><button class="btn" data-act="again">Again</button><button class="btn btn-ok" data-act="gotit">${icon('check')}<span>Got it</span></button></div>
    </div>
    <div class="stage-wrap">
      <div class="cmp" data-dir="cols">
        <div class="cmp-pane cmp-ref"><div class="cmp-box"><video class="ref-video" playsinline preload="auto"></video></div><span class="cmp-tag">Original</span></div>
        <div class="cmp-pane cmp-take"><div class="cmp-box"><video class="take-video" playsinline preload="auto" muted></video></div><span class="cmp-tag">You</span></div>
        <div class="count-badge" hidden><span class="count-num"></span><span class="count-eight"></span></div>
        <div class="stop-note" hidden></div>
      </div>
    </div>
    <div class="track">
      <canvas class="timeline" tabindex="0" role="slider" aria-label="Position in your take"></canvas>
      <div class="track-meta"><span class="pos"></span><span class="dur"></span></div>
    </div>
    <div class="side">
      <div class="deck">
        <div class="transport">
          <button class="lbl-btn flag-btn" data-act="flag"><span class="disc flag-disc">${icon('flag')}</span><span class="lbl">Flag</span></button>
          <button class="lbl-btn" data-act="back"><span class="disc">${icon('rotate-ccw')}</span><span class="lbl skip-lbl"></span></button>
          <button class="play" data-act="play" aria-label="Play">${icon('play', 'i-play')}${icon('pause', 'i-pause')}</button>
          <button class="lbl-btn" data-act="fwd"><span class="disc">${icon('rotate-cw')}</span><span class="lbl skip-lbl"></span></button>
          <button class="lbl-btn" data-act="speed" aria-label="Speed"><span class="disc">${icon('gauge')}</span><span class="lbl speed-lbl"></span></button>
        </div>
        <div class="flag-edit" hidden>
          <div class="flag-edit-head"><span class="flag-edit-at"></span>
            <button class="chip" data-act="flag-practise">${icon('repeat')}<span>Practise this part</span></button>
            <button class="icon-btn" data-act="flag-delete" aria-label="Delete flag">${icon('trash-2')}</button></div>
          <div class="chips tag-chips" role="radiogroup" aria-label="What went wrong">${TAGS.map(([k, n]) => `<button class="chip tag-chip" role="radio" data-tag="${k}"><span class="tape tape-${k}"></span>${n}</button>`).join('')}</div>
          <input class="input flag-note" placeholder="Add a note (optional)" maxlength="120" aria-label="Note for this flag">
        </div>
        <div class="tools">
          <button class="tool" data-act="layout">${icon('columns-2')}<span class="lbl layout-lbl">Side by side</span></button>
          <button class="tool" data-act="flip" aria-pressed="false">${icon('flip-horizontal-2')}<span class="lbl">Flip me</span></button>
          <button class="tool" data-act="sync">${icon('timer')}<span class="lbl">Sync</span></button>
          <button class="tool" data-act="stops" aria-pressed="false">${icon('hand')}<span class="lbl">Flag stops</span></button>
          ${take.mic ? `<button class="tool" data-act="sound" aria-pressed="false">${icon('volume-2')}<span class="lbl">My sound</span></button>` : ''}
        </div>
        <div class="ghost-row" hidden><label class="set-label" for="ghost">See-through</label><input id="ghost" type="range" class="range" min="0.1" max="0.9" step="0.05" value="${state.ghost}"></div>
        <div class="sync-row" hidden>
          <span class="set-label">Line up</span>
          <button class="btn btn-sm" data-sync="-0.1">−0.1 s</button><button class="btn btn-sm" data-sync="-0.02">−20 ms</button>
          <output class="sync-val"></output>
          <button class="btn btn-sm" data-sync="0.02">+20 ms</button><button class="btn btn-sm" data-sync="0.1">+0.1 s</button>
        </div>
      </div>
      <div class="flags">
        <div class="flags-head"><h2 class="flags-title">Flags</h2><div class="chips filter-chips"></div></div>
        <div class="flags-list"></div>
      </div>
      <p class="side-hint">Keys: Space plays, F flags, arrows move by a beat.</p>
    </div>
  </div>`;

  const el = $(root, '.review');
  const rv = $(el, '.ref-video');
  const tv = $(el, '.take-video');
  rv.src = refUrl;
  tv.src = takeUrl;
  const refStage = new Stage($(el, '.cmp-ref .cmp-box'), rv);
  refStage.set({ mirror: settings.get('mirrorDefault'), zoom: dance.zoom || null });
  const dur = () => take.duration;

  const timeline = new Timeline($(el, '.timeline'), {
    getDance: () => dance,
    getRange: () => [0, dur()],
    toSrc, fromSrc,
    describe: (t) => countLabel(dance, toSrc(t)),
    onSeek: (t) => seek(t),
    onFlag: (fid) => selectFlag(fid, true),
  });

  /* ---------- Sync ---------- */

  function syncRef(force) {
    const target = toSrc(tv.currentTime);
    const rate = Math.max(0.0625, state.speed * take.rate);
    if (Math.abs(rv.playbackRate - rate) > 1e-3) rv.playbackRate = rate;
    const inRange = target >= 0 && target <= (rv.duration || Infinity);
    if (!inRange) { if (!rv.paused) rv.pause(); return; }
    if (force || Math.abs(rv.currentTime - target) > 0.12) rv.currentTime = target;
    if (!tv.paused && rv.paused) rv.play().catch(() => {});
    if (tv.paused && !rv.paused) rv.pause();
  }

  function seek(t) {
    tv.currentTime = Math.min(dur(), Math.max(0, t));
    state.lastT = tv.currentTime;
    syncRef(true);
    paint();
  }

  async function play() {
    if (tv.currentTime >= dur() - 0.05) seek(0);
    tv.playbackRate = state.speed;
    try { await tv.play(); } catch { toast('Playback was blocked. Tap Play again.'); }
    syncRef(true);
  }
  function pause() { tv.pause(); rv.pause(); }
  function togglePlay() { if (tv.paused) play(); else pause(); }

  // Jumps by the unit set in Settings, landing on a 1 (or a beat for "1 beat").
  function skip(dir) {
    const s = toSrc(tv.currentTime);
    const by = settings.get('skipBy');
    if (hasBeat(dance) && by !== 's5') {
      const grid = by === 'beat' ? 1 : 8;
      const len = (by === 'beat' ? 1 : by === 'two' ? 16 : 8) * beatLen(dance);
      const one = beatTime(dance, Math.floor(beatIndex(dance, s + 0.05) / grid) * grid);
      const ns = dir < 0 ? (s - one > beatLen(dance) * grid * 0.1 ? one : one - len) : one + len;
      seek(fromSrc(ns));
    } else seek(tv.currentTime + dir * 5);
  }
  function paintSkip() {
    const unit = skipLabel(dance);
    const short = skipShort(dance);
    $(el, '[data-act=back]').setAttribute('aria-label', `Back ${unit}`);
    $(el, '[data-act=fwd]').setAttribute('aria-label', `Forward ${unit}`);
    $(el, '[data-act=back] .lbl').textContent = `\u2212${short}`;
    $(el, '[data-act=fwd] .lbl').textContent = `+${short}`;
  }
  paintSkip();

  /* ---------- Painting ---------- */

  const badge = $(el, '.count-badge');
  function paint() {
    const tau = tv.currentTime;
    const s = toSrc(tau);
    timeline.set({ t: tau, flags: take.flags.map((f) => ({ id: f.id, t: fromSrc(f.t), tag: f.tag })) });
    $(el, '.pos').textContent = countLabel(dance, s);
    $(el, '.dur').textContent = `${fmtTime(tau)} / ${fmtTime(dur())}`;
    const show = settings.get('showCounts') && hasBeat(dance);
    badge.hidden = !show;
    if (show) {
      badge.dataset.size = settings.get('countSize');
      const c = countAt(dance, s);
      if (c && c.beat !== state.lastCount) {
        state.lastCount = c.beat;
        $(badge, '.count-num').textContent = c.count;
        badge.classList.toggle('is-one', c.count === 1);
        $(badge, '.count-eight').hidden = !settings.get('showEight');
        $(badge, '.count-eight').textContent = c.eight === 0 ? 'Intro' : `Eight ${c.eight}`;
      }
    }
  }

  function paintTools() {
    $(el, '.speed-lbl').textContent = speedText(state.speed);
    el.dataset.layout = state.layout;
    const lt = $(el, '[data-act=layout]');
    lt.innerHTML = `${icon(state.layout === 'side' ? 'columns-2' : 'layers')}<span class="lbl">${state.layout === 'side' ? 'Side by side' : 'Overlay'}</span>`;
    $(el, '.ghost-row').hidden = state.layout !== 'overlay';
    $(el, '.cmp-ref').style.opacity = state.layout === 'overlay' ? state.ghost : '';
    $(el, '[data-act=flip]').setAttribute('aria-pressed', String(state.flip));
    tv.classList.toggle('flip', state.flip);
    $(el, '[data-act=stops]').setAttribute('aria-pressed', String(state.stopAtFlags));
    $(el, '.sync-val').textContent = `${take.sync >= 0 ? '+' : ''}${take.sync.toFixed(2)} s`;
    const snd = $(el, '[data-act=sound]');
    if (snd) { snd.setAttribute('aria-pressed', String(state.takeSound)); tv.muted = !state.takeSound; }
    paintRange($(el, '#ghost'));
  }

  function paintPlay() {
    const b = $(el, '[data-act=play]');
    b.classList.toggle('is-playing', !tv.paused);
    b.setAttribute('aria-label', tv.paused ? 'Play' : 'Pause');
  }

  function layoutCmp() {
    const r = $(el, '.stage-wrap').getBoundingClientRect();
    $(el, '.cmp').dataset.dir = r.width >= r.height ? 'cols' : 'rows';
    refStage.apply();
  }

  /* ---------- Flags ---------- */

  function saveTake() { return db.putTake(take); }

  function addFlag() {
    const s = toSrc(tv.currentTime);
    const f = { id: uid(), t: s, tag: state.lastTag, note: '' };
    take.flags.push(f);
    take.flags.sort((a, b) => a.t - b.t);
    saveTake();
    selectFlag(f.id, false);
    renderFlags();
    paint();
    const btn = $(el, '[data-act=flag]');
    if (!reducedMotion()) { btn.classList.remove('hit'); void btn.offsetWidth; btn.classList.add('hit'); }
  }

  function selectFlag(fid, jump) {
    state.selected = fid;
    const f = take.flags.find((x) => x.id === fid);
    const ed = $(el, '.flag-edit');
    ed.hidden = !f;
    if (f) {
      if (jump) { pause(); seek(fromSrc(f.t)); }
      $(ed, '.flag-edit-at').textContent = countLabel(dance, f.t);
      $$(ed, '.tag-chip').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.tag === f.tag)));
      $(ed, '.flag-note').value = f.note || '';
    }
    $$(el, '.flag-row').forEach((r) => r.classList.toggle('selected', r.dataset.id === fid));
  }

  function renderFlags() {
    const counts = { all: take.flags.length };
    for (const [k] of TAGS) counts[k] = take.flags.filter((f) => f.tag === k).length;
    const fc = $(el, '.filter-chips');
    fc.innerHTML = [['all', 'All'], ...TAGS].filter(([k]) => k === 'all' || counts[k]).map(([k, n]) =>
      `<button class="chip ${state.filter === k ? 'on' : ''}" data-filter="${k}">${n} <span class="chip-n">${counts[k]}</span></button>`).join('');
    const list = $(el, '.flags-list');
    const shown = take.flags.filter((f) => state.filter === 'all' || f.tag === state.filter);
    if (!take.flags.length) {
      list.innerHTML = `<div class="empty-small"><p class="empty-title">No flags yet</p><p>Play your take. When something looks off, tap Flag. Each flag can become a slow practice loop.</p></div>`;
      return;
    }
    list.innerHTML = shown.map((f) => `<button class="flag-row ${state.selected === f.id ? 'selected' : ''}" data-id="${f.id}">
      <span class="tape tape-${f.tag}"></span><span class="flag-at">${esc(countLabel(dance, f.t))}</span>
      <span class="flag-tag">${TAG_NAME[f.tag]}</span><span class="flag-note-text">${esc(f.note || '')}</span></button>`).join('');
  }

  function practiseFlag(f) {
    let a; let b;
    if (hasBeat(dance)) {
      const pad = settings.get('flagPad') * beatLen(dance);
      a = beatTime(dance, Math.floor(beatIndex(dance, f.t - pad)));
      b = beatTime(dance, Math.ceil(beatIndex(dance, f.t + pad)));
    } else { a = f.t - 2; b = f.t + 2; }
    a = Math.max(dance.trimIn, a);
    b = Math.min(dance.trimOut, b);
    sessionStorage.setItem('dancezen.handoff', JSON.stringify({ danceId: dance.id, loop: { a, b }, speed: settings.get('flagSpeed') }));
    location.hash = `#/dance/${dance.id}`;
  }

  /* ---------- Learn result ---------- */

  async function setResult(result) {
    take.result = result;
    await saveTake();
    const L = dance.learn;
    if (L) {
      if (result === 'gotit') {
        if (take.kind === 'section' && !L.passed.includes(take.sectionIndex)) L.passed.push(take.sectionIndex);
        if (take.kind === 'join') L.joined = Math.max(L.joined || 0, take.joinTo + 1);
        L.task = null;
      } else {
        L.task = take.kind === 'section' ? { kind: 'section', i: take.sectionIndex } : { kind: 'join', to: take.joinTo };
      }
      await db.putDance(dance);
    }
    sessionStorage.setItem('dancezen.handoff', JSON.stringify({ danceId: dance.id, learnStep: result === 'gotit' ? 'watch' : 'dance' }));
    location.hash = `#/dance/${dance.id}/learn`;
  }

  /* ---------- Sheets ---------- */

  function openSpeed() {
    const presets = [0.25, 0.5, 0.75, 1];
    const body = h(`<div class="speed-sheet"><output class="speed-big">${speedText(state.speed)}</output>
      <input type="range" class="range" min="0.25" max="1" step="0.05" value="${state.speed}" aria-label="Review speed">
      <div class="chips">${presets.map((p) => `<button class="chip ${p === state.speed ? 'on' : ''}" data-v="${p}">${speedText(p)}</button>`).join('')}</div></div>`);
    const range = $(body, 'input');
    paintRange(range);
    const apply = (val) => {
      state.speed = Math.round(val * 100) / 100;
      tv.playbackRate = state.speed;
      syncRef(true);
      range.value = state.speed;
      paintRange(range);
      $(body, '.speed-big').textContent = speedText(state.speed);
      $$(body, '.chip').forEach((c) => c.classList.toggle('on', Number(c.dataset.v) === state.speed));
      paintTools();
    };
    range.addEventListener('input', () => apply(Number(range.value)));
    $$(body, '.chip').forEach((c) => c.addEventListener('click', () => apply(Number(c.dataset.v))));
    sheet({ title: 'Review speed', body });
  }

  function openMenu() {
    menuSheet(takeTitle(take), [
      { icon: 'download', label: 'Export video', hint: 'Side by side, to share', run: () => { pause(); openExport({ dance, take, refBlob, takeBlob }); } },
      { icon: 'repeat', label: 'Practise this dance', run: () => { location.hash = `#/dance/${dance.id}`; } },
      { icon: 'trash-2', label: 'Delete take', danger: true, run: async () => {
        const ok = await confirmSheet({ title: 'Delete this take?', message: 'The video and its flags will be removed from this device.' });
        if (ok) { await db.deleteTake(take.id); location.hash = `#/dance/${dance.id}/takes`; toast('Take deleted.'); }
      } },
    ]);
  }

  /* ---------- Loop ---------- */

  let raf = 0;
  const stopNote = $(el, '.stop-note');
  function frame() {
    raf = requestAnimationFrame(frame);
    if (tv.paused) return;
    const tau = tv.currentTime;
    if (state.stopAtFlags) {
      const hit = take.flags.find((f) => { const ft = fromSrc(f.t); return ft > state.lastT + 0.001 && ft <= tau; });
      if (hit) {
        pause();
        seek(fromSrc(hit.t));
        selectFlag(hit.id, false);
        stopNote.hidden = false;
        stopNote.textContent = `Stopped at a flag: ${TAG_NAME[hit.tag]}${hit.note ? `, “${hit.note}”` : ''}`;
        setTimeout(() => { stopNote.hidden = true; }, 2600);
        return;
      }
    }
    state.lastT = tau;
    if (tau >= dur() - 0.03) { pause(); seek(dur()); return; }
    syncRef(false);
    paint();
  }

  tv.addEventListener('play', paintPlay);
  tv.addEventListener('pause', () => { paintPlay(); rv.pause(); });
  tv.addEventListener('ended', () => { pause(); });
  tv.addEventListener('waiting', () => rv.pause());
  tv.addEventListener('playing', () => syncRef(true));
  tv.addEventListener('loadedmetadata', async () => {
    await fixDuration(tv, take.duration);
    seek(0);
  });
  rv.addEventListener('loadedmetadata', () => syncRef(true));
  tv.addEventListener('error', () => toast('Your take could not be played in this browser.', { timeout: 6000 }));

  /* ---------- Events ---------- */

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act], [data-filter], [data-tag], [data-sync], .flag-row');
    if (!b) return;
    if (b.classList.contains('flag-row')) { selectFlag(b.dataset.id, true); return; }
    if (b.dataset.filter) { state.filter = b.dataset.filter; renderFlags(); return; }
    if (b.dataset.tag) {
      const f = take.flags.find((x) => x.id === state.selected);
      if (f) { f.tag = b.dataset.tag; state.lastTag = f.tag; saveTake(); selectFlag(f.id, false); renderFlags(); paint(); }
      return;
    }
    if (b.dataset.sync) {
      take.sync = Math.round((take.sync + Number(b.dataset.sync)) * 100) / 100;
      saveTake();
      syncRef(true);
      paint();
      paintTools();
      return;
    }
    switch (b.dataset.act) {
      case 'menu': openMenu(); break;
      case 'play': togglePlay(); break;
      case 'back': skip(-1); break;
      case 'fwd': skip(1); break;
      case 'speed': openSpeed(); break;
      case 'flag': addFlag(); break;
      case 'layout': state.layout = state.layout === 'side' ? 'overlay' : 'side'; paintTools(); requestAnimationFrame(() => refStage.apply()); break;
      case 'flip': state.flip = !state.flip; take.flip = state.flip; saveTake(); paintTools(); break;
      case 'sync': { const r = $(el, '.sync-row'); r.hidden = !r.hidden; $(el, '[data-act=sync]').setAttribute('aria-pressed', String(!r.hidden)); break; }
      case 'stops': state.stopAtFlags = !state.stopAtFlags; paintTools(); break;
      case 'sound': state.takeSound = !state.takeSound; paintTools(); break;
      case 'flag-delete': {
        const i = take.flags.findIndex((x) => x.id === state.selected);
        if (i >= 0) {
          const [gone] = take.flags.splice(i, 1);
          saveTake();
          selectFlag(null);
          renderFlags();
          paint();
          toast('Flag deleted.', { action: 'Undo', onAction: () => { take.flags.push(gone); take.flags.sort((a, c) => a.t - c.t); saveTake(); renderFlags(); paint(); } });
        }
        break;
      }
      case 'flag-practise': { const f = take.flags.find((x) => x.id === state.selected); if (f) practiseFlag(f); break; }
      case 'gotit': setResult('gotit'); break;
      case 'again': setResult('again'); break;
      default: break;
    }
  });
  $(el, '.flag-note').addEventListener('input', (e) => {
    const f = take.flags.find((x) => x.id === state.selected);
    if (f) { f.note = e.target.value; clearTimeout(state.noteTimer); state.noteTimer = setTimeout(() => { saveTake(); renderFlags(); }, 400); }
  });
  $(el, '#ghost').addEventListener('input', (e) => { state.ghost = Number(e.target.value); paintTools(); });

  const onKey = (e) => {
    if (!settings.get('shortcuts')) return;
    if (e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const k = e.key;
    const beat = hasBeat(dance) ? fromSrc(beatTime(dance, 1)) - fromSrc(beatTime(dance, 0)) : 1;
    let handled = true;
    if (k === ' ') togglePlay();
    else if (k === 'ArrowLeft') seek(tv.currentTime - (e.shiftKey ? beat * 8 : beat));
    else if (k === 'ArrowRight') seek(tv.currentTime + (e.shiftKey ? beat * 8 : beat));
    else if (k === 'f' || k === 'F') addFlag();
    else if (k === 'Home') seek(0);
    else handled = false;
    if (handled) e.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  const ro = new ResizeObserver(layoutCmp);
  ro.observe($(el, '.stage-wrap'));

  paintTools();
  paintPlay();
  renderFlags();
  paint();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    ro.disconnect();
    timeline.destroy();
    refStage.destroy();
    pause();
    clearTimeout(state.noteTimer);
    if (state.noteTimer) saveTake();
    URL.revokeObjectURL(refUrl);
    URL.revokeObjectURL(takeUrl);
  };
}
