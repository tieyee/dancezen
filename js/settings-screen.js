// Settings: everything adjustable, grouped, plus storage.
import { db } from './db.js';
import { settings, DEFAULTS } from './settings.js';
import { icon } from './icons.js';
import { h, $, esc, toast, confirmSheet, switchRow, segRow, sliderRow, bytes } from './ui.js';
import { unlockAudio, audioCtx, playClick } from './beat.js';

const x = (n) => `${n}×`;
const pct = (v) => `${Math.round(v * 100)}%`;

const GROUPS = [
  ['Playback', [
    ['seg', 'defaultSpeed', 'Starting speed', [[0.5, '0.5×'], [0.75, '0.75×'], [1, '1×']]],
    ['seg', 'speedStep', 'Speed slider steps', [[0.05, '0.05'], [0.1, '0.1'], [0.25, '0.25']]],
    ['seg', 'maxSpeed', 'Fastest speed', [[1, '1×'], [1.25, '1.25×'], [1.5, '1.5×'], [2, '2×']]],
    ['sw', 'mirrorDefault', 'Mirror the video', 'Start every dance mirrored, like a studio mirror'],
    ['sw', 'keepPitch', 'Keep the pitch when slowed', 'Off makes slowed music sound deeper'],
    ['seg', 'skipBy', 'Back and forward jump', [['beat', '1 beat'], ['eight', '1 eight'], ['two', '2 eights'], ['s5', '5 s']]],
    ['seg', 'atEnd', 'At the end of the dance', [['stop', 'Stop'], ['restart', 'Start again']]],
  ]],
  ['Loops', [
    ['seg', 'loopGap', 'Pause between loops', [[0, 'None'], [0.5, '0.5 s'], [1, '1 s'], [2, '2 s']]],
    ['sw', 'loopCountIn', 'Count in before each loop', 'Needs Count in turned on'],
    ['seg', 'flagPad', '“Practise this part” covers', [[2, '2 counts each side'], [4, '4 counts'], [8, '8 counts']]],
    ['seg', 'flagSpeed', '“Practise this part” speed', [[0.5, '0.5×'], [0.75, '0.75×'], [1, '1×']]],
  ]],
  ['Beat and counts', [
    ['sw', 'click', 'Click on the beat'],
    ['slider', 'clickVolume', 'Click volume', 0, 1, 0.05, pct],
    ['sw', 'clickAccent', 'Louder click on count 1'],
    ['seg', 'clickSound', 'Click sound', [['wood', 'Woodblock'], ['beep', 'Beep']]],
    ['sw', 'countIn', 'Count in', 'Before takes, loops, and when you press Play on a 1'],
    ['seg', 'countInLength', 'Count-in length', [[4, '5, 6, 7, 8'], [8, 'A full eight']]],
    ['sw', 'startOnOne', 'Start takes on a 1', 'Goes back to the start of the eight you are in'],
    ['sw', 'showCounts', 'Counts on screen'],
    ['seg', 'countSize', 'Count size', [['small', 'Small'], ['large', 'Large']]],
    ['sw', 'showEight', 'Show which eight', 'The “Eight 3” under the count'],
    ['sw', 'beatPulse', 'Pulse the count on each beat'],
    ['sw', 'vibrate', 'Buzz on each beat', 'On phones that can vibrate'],
  ]],
  ['Camera and takes', [
    ['seg', 'selfViewLayout', 'Your camera view', [['auto', 'Auto'], ['side', 'Side by side'], ['corner', 'In a corner']]],
    ['seg', 'cornerSize', 'Corner view size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]],
    ['seg', 'flipMine', 'Flip my video', [['auto', 'Auto'], ['always', 'Always'], ['never', 'Never']], 'Auto flips the front camera so it looks like a mirror'],
    ['seg', 'camQuality', 'Camera quality', [['480', '480p'], ['720', '720p'], ['1080', '1080p']], 'Higher uses more storage'],
    ['sw', 'recordMic', 'Record sound from the mic', 'Off keeps takes smaller; the original music plays in review'],
    ['seg', 'afterTake', 'After a take', [['review', 'Open the review'], ['stay', 'Keep practising']]],
  ]],
  ['Review', [
    ['seg', 'reviewLayout', 'Open takes in', [['side', 'Side by side'], ['overlay', 'Overlay']]],
    ['slider', 'ghostOpacity', 'Overlay see-through', 0.1, 0.9, 0.05, pct],
    ['sw', 'stopAtFlags', 'Stop at each flag'],
    ['seg', 'reviewSpeed', 'Review speed', [[0.5, '0.5×'], [0.75, '0.75×'], [1, '1×']]],
  ]],
  ['Learn', [
    ['seg', 'sectionEights', 'Section length', [[1, '1 eight'], [2, '2 eights'], [4, '4 eights']], 'Changing this starts Learn again'],
    ['seg', 'learnSpeed', 'Starting speed', [[0.5, '0.5×'], [0.75, '0.75×'], [1, '1×']]],
    ['sw', 'learnMark', 'Mark step', 'Practise with your camera before recording'],
    ['sw', 'learnJoin', 'Join sections as you go', 'After each new section, dance it with the ones before'],
  ]],
  ['Export', [
    ['seg', 'exportLayout', 'Layout', [['side', 'Side by side'], ['take', 'Just you']]],
    ['seg', 'exportQuality', 'Quality', [['720', '720p'], ['1080', '1080p']]],
    ['sw', 'exportLabel', 'Show the dance name'],
  ]],
  ['Interface', [
    ['sw', 'shortcuts', 'Keyboard shortcuts', 'Space to play, arrows to move, R to record. Press ? on a dance to see them all'],
    ['seg', 'reduceMotion', 'Reduce motion', [['system', 'Like my device'], ['on', 'On'], ['off', 'Off']]],
  ]],
];

export async function mountSettings(root) {
  root.innerHTML = `
  <div class="screen settings-screen">
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Back to your dances">${icon('chevron-left')}</a>
      <h1 class="top-title">Settings</h1>
    </header>
    <main class="settings-main">
      <nav class="set-nav" aria-label="Settings sections"></nav>
      <div class="set-groups"></div>
    </main>
  </div>`;
  const groups = $(root, '.set-groups');
  const nav = $(root, '.set-nav');

  const build = () => {
    groups.innerHTML = '';
    nav.innerHTML = '';
    for (const [title, rows] of GROUPS) {
      const gid = 'g-' + title.toLowerCase().replace(/\W+/g, '-');
      const sec = h(`<section class="set-group" id="${gid}"><h2 class="set-title">${esc(title)}</h2><div class="set-card"></div></section>`);
      const card = $(sec, '.set-card');
      for (const r of rows) {
        const [type, key, label] = r;
        const val = settings.get(key);
        let row;
        if (type === 'sw') row = switchRow({ label, hint: r[3], checked: val, onChange: (on) => { settings.set(key, on); if (key === 'click' && on) { unlockAudio(); preview(); } } });
        else if (type === 'seg') row = segRow({ label, hint: r[4], options: r[3], value: val, onChange: (nv) => { settings.set(key, nv); if (key === 'clickSound') preview(); } });
        else row = sliderRow({ label, min: r[3], max: r[4], step: r[5], value: val, format: r[6], onChange: (nv) => { settings.set(key, nv); if (key === 'clickVolume') preview(); } });
        card.append(row);
      }
      groups.append(sec);
      const a = h(`<a class="set-nav-link" href="#${gid}">${esc(title)}</a>`);
      a.addEventListener('click', (e) => { e.preventDefault(); $(root, `#${gid}`).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      nav.append(a);
    }
    // Storage
    const store = h(`<section class="set-group" id="g-storage"><h2 class="set-title">Storage</h2><div class="set-card storage-card"><p class="note">Checking…</p></div></section>`);
    groups.append(store);
    const sa = h(`<a class="set-nav-link" href="#g-storage">Storage</a>`);
    sa.addEventListener('click', (e) => { e.preventDefault(); store.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    nav.append(sa);
    renderStorage($(store, '.storage-card'));

    const about = h(`<section class="set-group"><div class="set-card about">
      <p><strong>DanceZen</strong> · version 1.0</p>
      <p class="set-hint">Your videos and takes never leave this device. There is no account and nothing is uploaded.</p>
      <button class="btn btn-quiet" data-act="reset">Reset all settings</button></div></section>`);
    $(about, '[data-act=reset]').addEventListener('click', async () => {
      const ok = await confirmSheet({ title: 'Reset all settings?', message: 'Every setting goes back to how it started. Your dances and takes are kept.', confirm: 'Reset', danger: false });
      if (ok) { settings.reset(); build(); toast('Settings reset.'); }
    });
    groups.append(about);
  };

  function preview() {
    try {
      unlockAudio();
      const c = audioCtx();
      const t = c.currentTime + 0.05;
      playClick(t, settings.get('clickAccent'));
      playClick(t + 0.4, false);
    } catch { /* no audio */ }
  }

  async function renderStorage(card) {
    const dances = await db.listDances();
    let est = null;
    try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch { est = null; }
    let persisted = false;
    try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false; } catch { persisted = false; }
    card.innerHTML = '';
    if (est && est.quota) {
      const p = Math.min(100, (est.usage / est.quota) * 100);
      card.append(h(`<div class="set-row set-row-stack"><div class="set-line"><span class="set-label">Used by DanceZen</span><span class="set-value">${bytes(est.usage)} of about ${bytes(est.quota)}</span></div>
        <div class="usage"><span style="width:${Math.max(1, p).toFixed(1)}%"></span></div></div>`));
    }
    const keep = h(`<div class="set-row"><div class="set-label">Keep my videos safe<span class="set-hint">${persisted ? 'On. Your browser will not clear DanceZen to save space.' : 'Asks your browser not to clear DanceZen when space runs low. Adding DanceZen to your home screen helps too.'}</span></div>
      ${persisted ? `<span class="set-ok">${icon('check')}</span>` : `<button class="btn btn-sm">Turn on</button>`}</div>`);
    const kb = $(keep, 'button');
    if (kb) kb.addEventListener('click', async () => {
      const ok = navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false;
      toast(ok ? 'Done. Your videos are kept.' : 'Your browser said no for now. It often agrees once DanceZen is on your home screen.', { timeout: 6000 });
      renderStorage(card);
    });
    card.append(keep);
    if (!dances.length) { card.append(h(`<p class="note">No dances yet.</p>`)); return; }
    for (const d of dances) {
      const takes = await db.listTakes(d.id);
      const tSize = takes.reduce((s, t) => s + (t.size || 0), 0);
      const row = h(`<div class="set-row storage-row"><div class="set-label">${esc(d.title)}<span class="set-hint">Video ${bytes(d.size)}${takes.length ? ` · ${takes.length} take${takes.length > 1 ? 's' : ''} ${bytes(tSize)}` : ''}</span></div>
        <div class="storage-btns">${takes.length ? `<button class="btn btn-sm" data-a="takes">Delete takes</button>` : ''}<button class="icon-btn" data-a="dance" aria-label="Delete ${esc(d.title)}">${icon('trash-2')}</button></div></div>`);
      const bt = $(row, '[data-a=takes]');
      if (bt) bt.addEventListener('click', async () => {
        const ok = await confirmSheet({ title: 'Delete all takes?', message: `All ${takes.length} takes of “${d.title}” will be removed. The dance stays.` });
        if (ok) { await db.deleteTakesOf(d.id); toast('Takes deleted.'); renderStorage(card); }
      });
      $(row, '[data-a=dance]').addEventListener('click', async () => {
        const ok = await confirmSheet({ title: 'Delete this dance?', message: `“${d.title}”${takes.length ? ` and its ${takes.length} takes` : ''} will be removed from this device. This cannot be undone.` });
        if (ok) { await db.deleteDance(d.id); toast('Dance deleted.'); renderStorage(card); }
      });
      card.append(row);
    }
  }

  build();
  return () => {};
}

export { DEFAULTS };
