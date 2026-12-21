// Add a dance: pick a video, trim it, name it. The beat is found meanwhile.
import { db, uid } from './db.js';
import { icon } from './icons.js';
import { h, $, $$, esc, toast, bytes } from './ui.js';
import { fmtTime, detectBeat } from './beat.js';
import { Stage, grabThumb, seekTo } from './stage.js';

export async function mountImport(root) {
  root.innerHTML = `
  <div class="screen import">
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Back to your dances">${icon('chevron-left')}</a>
      <h1 class="top-title">Add a dance</h1>
    </header>
    <label class="drop">
      <input type="file" accept="video/*,.mp4,.mov,.m4v,.webm" class="file-input">
      <span class="drop-icon">${icon('upload')}</span>
      <span class="drop-title">Choose a dance video</span>
      <span class="drop-sub">From your phone's videos or your computer. MP4 and MOV work best. You can also drop a file here.</span>
    </label>
    <div class="import-edit" hidden>
      <div class="stage-wrap"><div class="stage"><div class="stage-ref"><video playsinline preload="auto"></video></div></div></div>
      <div class="trimbar">
        <canvas class="trim-canvas" aria-hidden="true"></canvas>
        <div class="trim-shade trim-shade-l"></div><div class="trim-shade trim-shade-r"></div>
        <button class="trim-handle" data-h="in" aria-label="Trim start"></button>
        <button class="trim-handle" data-h="out" aria-label="Trim end"></button>
        <div class="trim-head"></div>
      </div>
      <form class="import-form">
        <div class="import-row">
          <button type="button" class="round" data-act="play" aria-label="Play">${icon('play', 'i-play')}${icon('pause', 'i-pause')}</button>
          <div class="import-trim">
            <span><span class="k">Start</span> <span class="v" data-k="in">0:00</span></span>
            <span><span class="k">End</span> <span class="v" data-k="out">0:00</span></span>
            <span><span class="k">Length</span> <span class="v" data-k="len">0:00</span></span>
          </div>
        </div>
        <div class="row-btns">
          <button type="button" class="btn btn-sm" data-act="in">Set start here</button>
          <button type="button" class="btn btn-sm" data-act="out">Set end here</button>
        </div>
        <label class="field"><span class="field-label">Name</span><input class="input" name="title" maxlength="80" required autocomplete="off"></label>
        <p class="beat-line" aria-live="polite"><span class="beat-dot"></span><span class="beat-text">Listening for the beat…</span></p>
        <p class="size-line"></p>
        <button class="btn btn-primary btn-lg btn-block" type="submit">Save dance</button>
      </form>
    </div>
  </div>`;

  const input = $(root, '.file-input');
  const drop = $(root, '.drop');
  const edit = $(root, '.import-edit');
  const v = $(root, 'video');
  const stage = new Stage($(root, '.stage-ref'), v);
  let file = null;
  let url = null;
  let dur = 0;
  let trimIn = 0;
  let trimOut = 0;
  let beat = null;
  let beatDone = false;
  let saving = false;
  let thumbs = [];
  let raf = 0;
  let gen = 0;

  async function take(f) {
    if (!f) return;
    if (!f.type.startsWith('video/') && !/\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name)) { toast('That file is not a video.'); return; }
    file = f;
    gen++;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(f);
    v.src = url;
    drop.hidden = true;
    edit.hidden = false;
    $(root, '[name=title]').value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 80) || 'New dance';
    $(root, '.size-line').textContent = f.size > 400 * 1024 * 1024 ? `This video is ${bytes(f.size)}. Big files fill your browser's storage fast.` : '';
  }

  input.addEventListener('change', () => take(input.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); });

  v.addEventListener('loadedmetadata', async () => {
    dur = v.duration;
    if (!Number.isFinite(dur) || dur <= 0) { toast('This video has no length the browser can read. Try an MP4.'); return; }
    trimIn = 0;
    trimOut = dur;
    paintTrim();
    const my = gen;
    makeThumbs(my);
    beatDone = false;
    beat = null;
    $(root, '.beat-text').textContent = 'Listening for the beat…';
    $(root, '.beat-line').dataset.state = 'busy';
    const r = await detectBeat(file);
    if (my !== gen) return;
    beat = r;
    beatDone = true;
    const line = $(root, '.beat-line');
    if (r) { line.dataset.state = 'ok'; $(root, '.beat-text').textContent = `Found the beat: ${r.bpm} BPM. You can adjust it after saving.`; }
    else { line.dataset.state = 'none'; $(root, '.beat-text').textContent = 'No clear beat found. You can tap it in after saving.'; }
  });
  v.addEventListener('error', () => {
    if (!file) return;
    toast('This browser cannot play that video. Try an MP4 file.', { timeout: 6000 });
    drop.hidden = false;
    edit.hidden = true;
  });

  /* ---------- Trim bar ---------- */

  const bar = $(root, '.trimbar');
  const canvas = $(root, '.trim-canvas');

  async function makeThumbs(my) {
    const probe = document.createElement('video');
    probe.muted = true;
    probe.playsInline = true;
    probe.preload = 'auto';
    probe.src = url;
    await new Promise((r) => { probe.onloadeddata = r; probe.onerror = r; setTimeout(r, 4000); });
    const rect = bar.getBoundingClientRect();
    const hgt = rect.height || 56;
    const aspect = (probe.videoWidth / probe.videoHeight) || 16 / 9;
    const n = Math.max(4, Math.min(16, Math.ceil(rect.width / (hgt * aspect))));
    thumbs = [];
    for (let i = 0; i < n; i++) {
      if (my !== gen) return;
      await seekTo(probe, ((i + 0.5) / n) * dur);
      const c = document.createElement('canvas');
      c.width = Math.round(hgt * aspect * 2);
      c.height = Math.round(hgt * 2);
      c.getContext('2d').drawImage(probe, 0, 0, c.width, c.height);
      thumbs.push(c);
      drawStrip();
    }
    probe.removeAttribute('src');
    probe.load();
  }

  function drawStrip() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1b1a1e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!thumbs.length) return;
    const w = canvas.width / thumbs.length;
    thumbs.forEach((t, i) => {
      const s = Math.max(w / t.width, canvas.height / t.height);
      const dw = t.width * s;
      const dh = t.height * s;
      ctx.save();
      ctx.beginPath();
      ctx.rect(i * w, 0, w + 1, canvas.height);
      ctx.clip();
      ctx.drawImage(t, i * w + (w - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      ctx.restore();
    });
  }

  function paintTrim() {
    if (!dur) return;
    const pIn = (trimIn / dur) * 100;
    const pOut = (trimOut / dur) * 100;
    $(root, '.trim-shade-l').style.width = `${pIn}%`;
    $(root, '.trim-shade-r').style.width = `${100 - pOut}%`;
    $(root, '[data-h=in]').style.left = `${pIn}%`;
    $(root, '[data-h=out]').style.left = `${pOut}%`;
    $(root, '[data-k=in]').textContent = fmtTime(trimIn);
    $(root, '[data-k=out]').textContent = fmtTime(trimOut);
    $(root, '[data-k=len]').textContent = fmtTime(trimOut - trimIn);
    $(root, '[data-h=in]').setAttribute('aria-valuetext', fmtTime(trimIn));
    $(root, '[data-h=out]').setAttribute('aria-valuetext', fmtTime(trimOut));
  }

  function paintHead() {
    if (!dur) return;
    $(root, '.trim-head').style.left = `${(v.currentTime / dur) * 100}%`;
    const p = $(root, '[data-act=play]');
    p.classList.toggle('is-playing', !v.paused);
  }

  const tAt = (x) => {
    const r = bar.getBoundingClientRect();
    return Math.min(dur, Math.max(0, ((x - r.left) / r.width) * dur));
  };
  let dragging = null;
  bar.addEventListener('pointerdown', (e) => {
    if (!dur) return;
    bar.setPointerCapture(e.pointerId);
    const handle = e.target.closest('.trim-handle');
    dragging = handle ? handle.dataset.h : 'seek';
    move(e);
  });
  const move = (e) => {
    if (!dragging) return;
    const t = tAt(e.clientX);
    if (dragging === 'in') { trimIn = Math.min(t, trimOut - 1); v.currentTime = trimIn; }
    else if (dragging === 'out') { trimOut = Math.max(t, trimIn + 1); v.currentTime = trimOut; }
    else v.currentTime = t;
    paintTrim();
    paintHead();
  };
  bar.addEventListener('pointermove', move);
  bar.addEventListener('pointerup', () => { dragging = null; });
  bar.addEventListener('pointercancel', () => { dragging = null; });
  $$(root, '.trim-handle').forEach((hd) => hd.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 1 : 0.1;
    const d = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    if (!d) return;
    e.preventDefault();
    if (hd.dataset.h === 'in') trimIn = Math.min(trimOut - 1, Math.max(0, trimIn + d));
    else trimOut = Math.max(trimIn + 1, Math.min(dur, trimOut + d));
    paintTrim();
  }));

  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'play') {
      if (v.paused) { if (v.currentTime >= trimOut - 0.05 || v.currentTime < trimIn) v.currentTime = trimIn; v.play().catch(() => {}); }
      else v.pause();
    }
    if (b.dataset.act === 'in') { if (v.currentTime < trimOut - 1) { trimIn = v.currentTime; paintTrim(); } else toast('The start must be at least a second before the end.'); }
    if (b.dataset.act === 'out') { if (v.currentTime > trimIn + 1) { trimOut = v.currentTime; paintTrim(); } else toast('The end must be at least a second after the start.'); }
  });

  const frame = () => {
    raf = requestAnimationFrame(frame);
    if (!v.paused && v.currentTime >= trimOut) { v.pause(); v.currentTime = trimOut; }
    paintHead();
  };
  raf = requestAnimationFrame(frame);
  const ro = new ResizeObserver(() => drawStrip());
  ro.observe(bar);

  $(root, '.import-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving || !file || !dur) return;
    saving = true;
    const btn = $(root, '[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      v.pause();
      await seekTo(v, Math.min(trimOut - 0.1, trimIn + Math.min(2, (trimOut - trimIn) / 3)));
      const thumb = await grabThumb(v).catch(() => null);
      const id = uid();
      await db.putVideo(id, file);
      const dance = {
        id, title: $(root, '[name=title]').value.trim() || 'New dance', createdAt: Date.now(), lastPracticedAt: 0,
        duration: dur, trimIn, trimOut, bpm: beat ? beat.bpm : 0, beatOffset: beat ? beat.offset : NaN,
        beatFound: !!beat, zoom: null, thumb, size: file.size, type: file.type, learn: null,
      };
      await db.putDance(dance);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      location.hash = `#/dance/${id}`;
      if (!beatDone) toast('Saved. The beat was still being found, so set it from the Beat button.', { timeout: 6000 });
    } catch (err) {
      saving = false;
      btn.disabled = false;
      btn.textContent = 'Save dance';
      toast(err && err.name === 'QuotaExceededError' ? 'Not enough space on this device for this video.' : 'The dance could not be saved.', { timeout: 6000 });
    }
  });

  return () => {
    gen++;
    cancelAnimationFrame(raf);
    ro.disconnect();
    stage.destroy();
    v.pause();
    v.removeAttribute('src');
    v.load();
    if (url) URL.revokeObjectURL(url);
  };
}
