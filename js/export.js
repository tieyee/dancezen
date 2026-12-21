// Export a take as a video file: side by side with the original, or just you.
// The browser plays both videos once in real time and records a canvas.
import { settings } from './settings.js';
import { icon } from './icons.js';
import { h, $, esc, toast, sheet, segRow, switchRow } from './ui.js';
import { hasBeat, countAt } from './beat.js';
import { drawVideo, fixDuration, seekTo } from './stage.js';
import { audioCtx } from './beat.js';

function exportMime() {
  const list = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  for (const m of list) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch { /* ignore */ } }
  return '';
}

export function exportSupported() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
}

export function openExport({ dance, take, refBlob, takeBlob }) {
  if (!exportSupported()) { toast('This browser cannot make videos. Try Chrome, Edge or Safari.', { timeout: 6000 }); return; }
  const opts = { layout: settings.get('exportLayout'), label: settings.get('exportLabel'), quality: settings.get('exportQuality') };
  const body = h(`<div class="export-sheet"><div class="export-opts"></div>
    <p class="note">The video is made by playing your take once, so it takes as long as the take (${Math.ceil(take.duration)} seconds). Keep this screen open.</p>
    <button class="btn btn-primary btn-block" data-act="go">${icon('film')}<span>Make the video</span></button>
    <div class="export-progress" hidden><div class="bar"><span></span></div><p class="export-status">Making your video…</p>
      <button class="btn btn-block" data-act="cancel">Cancel</button></div>
    <div class="export-done" hidden><video class="export-preview" playsinline controls></video>
      <div class="row-btns"><button class="btn btn-primary" data-act="share">${icon('share')}<span>Share</span></button>
      <button class="btn" data-act="save">${icon('download')}<span>Download</span></button></div></div>
  </div>`);
  const o = $(body, '.export-opts');
  o.append(segRow({ label: 'Layout', options: [['side', 'Side by side'], ['take', 'Just you']], value: opts.layout, onChange: (val) => { opts.layout = val; settings.set('exportLayout', val); } }));
  o.append(segRow({ label: 'Quality', options: [['720', '720p'], ['1080', '1080p']], value: opts.quality, onChange: (val) => { opts.quality = val; settings.set('exportQuality', val); } }));
  o.append(switchRow({ label: 'Show the dance name', checked: opts.label, onChange: (val) => { opts.label = val; settings.set('exportLabel', val); } }));
  let ctrl = null;
  let outUrl = null;
  let file = null;
  const s = sheet({ title: 'Export video', body, onClose: () => { if (ctrl) ctrl.abort(); if (outUrl) setTimeout(() => URL.revokeObjectURL(outUrl), 60000); } });

  $(body, '[data-act=go]').addEventListener('click', async () => {
    // Start both videos inside the tap so the browser allows sound.
    const media = prepare(refBlob, takeBlob);
    $(body, '.export-opts').hidden = true;
    $(body, '[data-act=go]').hidden = true;
    $(body, '.note').hidden = true;
    $(body, '.export-progress').hidden = false;
    ctrl = new AbortController();
    const bar = $(body, '.bar span');
    try {
      const blob = await render({ dance, take, media, ...opts, signal: ctrl.signal, onProgress: (p) => { bar.style.width = `${Math.round(p * 100)}%`; } });
      ctrl = null;
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      const day = new Date(take.createdAt).toISOString().slice(0, 10);
      file = new File([blob], `DanceZen ${dance.title.replace(/[\\/:*?"<>|]/g, '')} ${day}.${ext}`, { type: blob.type });
      outUrl = URL.createObjectURL(blob);
      $(body, '.export-progress').hidden = true;
      $(body, '.export-done').hidden = false;
      $(body, '.export-preview').src = outUrl;
      const canShare = navigator.canShare && navigator.canShare({ files: [file] });
      $(body, '[data-act=share]').hidden = !canShare;
    } catch (e) {
      media.cleanup();
      if (e.name === 'AbortError') return;
      $(body, '.export-status').textContent = 'The video could not be made on this browser.';
    }
  });
  $(body, '[data-act=cancel]').addEventListener('click', () => { if (ctrl) ctrl.abort(); s.close(); });
  $(body, '[data-act=share]').addEventListener('click', async () => {
    try { await navigator.share({ files: [file], title: dance.title }); } catch (e) { if (e.name !== 'AbortError') toast('Sharing did not work. Use Download instead.'); }
  });
  $(body, '[data-act=save]').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = outUrl;
    a.download = file.name;
    document.body.append(a);
    a.click();
    a.remove();
  });
}

function prepare(refBlob, takeBlob) {
  const host = h('<div class="offscreen" aria-hidden="true"></div>');
  document.body.append(host);
  const refUrl = URL.createObjectURL(refBlob);
  const takeUrl = URL.createObjectURL(takeBlob);
  const refV = document.createElement('video');
  const takeV = document.createElement('video');
  for (const v of [refV, takeV]) { v.playsInline = true; v.preload = 'auto'; host.append(v); }
  takeV.muted = true;
  refV.src = refUrl;
  takeV.src = takeUrl;
  // Bless both elements for playback while we are still inside the tap.
  refV.play().then(() => refV.pause()).catch(() => {});
  takeV.play().then(() => takeV.pause()).catch(() => {});
  let audio = null;
  try {
    const ac = audioCtx();
    if (ac.state === 'suspended') ac.resume();
    const src = ac.createMediaElementSource(refV);
    const dest = ac.createMediaStreamDestination();
    src.connect(dest);
    audio = dest.stream;
  } catch { audio = null; }
  return {
    refV, takeV, audio,
    cleanup() {
      refV.pause(); takeV.pause();
      host.remove();
      URL.revokeObjectURL(refUrl);
      URL.revokeObjectURL(takeUrl);
    },
  };
}

const loaded = (v) => new Promise((res, rej) => {
  if (v.readyState >= 2) { res(); return; }
  v.addEventListener('loadeddata', () => res(), { once: true });
  v.addEventListener('error', () => rej(new Error('load')), { once: true });
});

async function render({ dance, take, media, layout, label, quality, signal, onProgress }) {
  const { refV, takeV, audio } = media;
  await Promise.all([loaded(refV), loaded(takeV)]);
  await fixDuration(takeV, take.duration);
  const D = take.duration;
  const toSrc = (tau) => take.refStart + (tau - take.sync) * take.rate;
  const H = quality === '1080' ? 1080 : 720;
  const even = (n) => Math.round(n / 2) * 2;
  const aRef = (refV.videoWidth / refV.videoHeight) || 16 / 9;
  const aTake = (takeV.videoWidth / takeV.videoHeight) || 9 / 16;
  let W;
  if (layout === 'take') W = even(H * aTake);
  else {
    const half = Math.min(H * 1.34, Math.max(H * 0.5625, H * Math.max(aRef, aTake)));
    W = even(half * 2);
  }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);
  if (audio && layout !== 'take') audio.getAudioTracks().forEach((t) => stream.addTrack(t));
  else if (audio && layout === 'take') audio.getAudioTracks().forEach((t) => stream.addTrack(t));
  const mime = exportMime();
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: H === 1080 ? 8e6 : 5e6 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const zoom = dance.zoom || null;
  const mirror = settings.get('mirrorDefault');
  const scale = H / 720;

  await seekTo(takeV, 0);
  const start0 = toSrc(0);
  await seekTo(refV, Math.max(0, start0));
  refV.playbackRate = Math.max(0.0625, take.rate);

  const font = (w, px) => `${w} ${Math.round(px * scale)}px Archivo, system-ui, sans-serif`;
  const pill = (text, x, y) => {
    ctx.font = font(600, 18);
    const tw = ctx.measureText(text).width;
    const pw = tw + 24 * scale;
    const ph = 32 * scale;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, pw, ph, 8 * scale) : ctx.rect(x, y, pw, ph);
    ctx.fill();
    ctx.fillStyle = '#f4efe7';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 12 * scale, y + ph / 2 + 1);
  };

  const draw = () => {
    const tau = takeV.currentTime;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (layout === 'take') {
      drawVideo(ctx, takeV, { x: 0, y: 0, w: W, h: H }, { mirror: take.flip });
    } else {
      const half = W / 2;
      drawVideo(ctx, refV, { x: 0, y: 0, w: half, h: H }, { zoom, mirror });
      drawVideo(ctx, takeV, { x: half, y: 0, w: half, h: H }, { mirror: take.flip });
      ctx.fillStyle = '#121114';
      ctx.fillRect(half - 1 * scale, 0, 2 * scale, H);
      pill('Original', 16 * scale, 16 * scale);
      pill('You', half + 16 * scale, 16 * scale);
      if (hasBeat(dance)) {
        const c = countAt(dance, toSrc(tau));
        if (c) {
          ctx.font = `800 ${Math.round(64 * scale)}px Archivo, system-ui, sans-serif`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillStyle = c.count === 1 ? '#e0a458' : '#f4efe7';
          ctx.fillText(String(c.count), half - 20 * scale, 14 * scale);
          ctx.textAlign = 'left';
        }
      }
    }
    if (label) {
      const sh = 40 * scale;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, H - sh, W, sh);
      ctx.font = font(600, 17);
      ctx.fillStyle = '#f4efe7';
      ctx.textBaseline = 'middle';
      ctx.fillText(dance.title, 16 * scale, H - sh / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#e0a458';
      ctx.fillText('DanceZen', W - 16 * scale, H - sh / 2);
      ctx.textAlign = 'left';
    }
  };

  return new Promise((resolve, reject) => {
    let raf = 0;
    let done = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      takeV.pause();
      refV.pause();
      if (err) { try { rec.stop(); } catch { /* ignore */ } media.cleanup(); reject(err); return; }
      rec.onstop = () => { media.cleanup(); resolve(new Blob(chunks, { type: (rec.mimeType || mime || 'video/webm').split(';')[0] })); };
      rec.stop();
    };
    signal.addEventListener('abort', () => finish(new DOMException('Cancelled', 'AbortError')), { once: true });
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const tau = takeV.currentTime;
      const target = toSrc(tau);
      if (target >= 0) {
        if (refV.paused && !takeV.paused) refV.play().catch(() => {});
        if (Math.abs(refV.currentTime - target) > 0.15) refV.currentTime = target;
      }
      draw();
      onProgress(Math.min(1, tau / D));
      if (tau >= D - 0.04 || takeV.ended) finish();
    };
    draw();
    rec.start(500);
    takeV.play().then(() => { if (toSrc(0) >= 0) refV.play().catch(() => {}); loop(); }).catch(() => finish(new Error('play')));
  });
}
