// The TV window: a clean full-screen copy of the reference video that follows
// the practice screen in another window of the same browser.
import { db } from './db.js';
import { settings } from './settings.js';
import { icon } from './icons.js';
import { $ } from './ui.js';
import { hasBeat, countAt } from './beat.js';
import { Stage } from './stage.js';

const CH = 'dancezen-tv';

export function tvLink({ onHello, onPing, onState } = {}) {
  if (!('BroadcastChannel' in window)) return { send() {}, close() {} };
  const bc = new BroadcastChannel(CH);
  bc.onmessage = (e) => {
    const m = e.data || {};
    if (m.type === 'hello' && onHello) onHello(m);
    else if (m.type === 'ping' && onPing) onPing(m);
    else if (m.type === 'state' && onState) onState(m);
  };
  return { send: (m) => bc.postMessage(m), close: () => bc.close() };
}

export async function mountTv(root, { id }) {
  document.title = 'DanceZen on TV';
  root.innerHTML = `<div class="tv">
    <div class="tv-stage"><video playsinline preload="auto"></video></div>
    <div class="count-badge tv-count" hidden><span class="count-num"></span><span class="count-eight"></span></div>
    <div class="tv-wait"><p class="tv-wait-title">DanceZen TV</p><p class="tv-wait-sub">Waiting for the practice screen. Press Play there.</p>
      <button class="btn btn-primary tv-go">${icon('play')}<span>Turn on sound</span></button></div>
    <button class="icon-btn tv-full" aria-label="Full screen">${icon('maximize')}</button>
  </div>`;
  const v = $(root, 'video');
  const box = $(root, '.tv-stage');
  const stage = new Stage(box, v);
  let currentId = null;
  let url = null;
  let dance = null;
  let heard = false;

  async function load(did) {
    if (did === currentId) return;
    currentId = did;
    dance = await db.getDance(did);
    const blob = await db.getVideo(did);
    if (!blob) return;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    v.src = url;
    v.muted = !heard;
  }

  const link = tvLink({
    onState: async (m) => {
      await load(m.id);
      $(root, '.tv-wait').classList.toggle('connected', true);
      if (heard) $(root, '.tv-wait').hidden = true;
      v.playbackRate = m.rate || 1;
      stage.set({ mirror: !!m.mirror, zoom: m.zoom || { s: 1, cx: 0.5, cy: 0.5 } });
      const target = m.t + (m.playing ? ((Date.now() - m.at) / 1000) * (m.rate || 1) : 0);
      if (Math.abs(v.currentTime - target) > 0.25) v.currentTime = target;
      if (m.playing && v.paused) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
      if (!m.playing && !v.paused) v.pause();
    },
  });
  link.send({ type: 'hello' });
  const ping = setInterval(() => link.send({ type: 'ping' }), 2000);

  $(root, '.tv-go').addEventListener('click', () => {
    heard = true;
    v.muted = false;
    $(root, '.tv-wait').hidden = true;
    v.play().then(() => { if (!currentId) v.pause(); }).catch(() => {});
  });
  $(root, '.tv-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.firstElementChild.requestFullscreen && root.firstElementChild.requestFullscreen().catch(() => {});
  });

  const badge = $(root, '.tv-count');
  let raf = 0;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const show = dance && settings.get('showCounts') && hasBeat(dance);
    badge.hidden = !show;
    if (!show) return;
    const c = countAt(dance, v.currentTime);
    if (!c) return;
    $(badge, '.count-num').textContent = c.count;
    badge.classList.toggle('is-one', c.count === 1);
    $(badge, '.count-eight').textContent = c.eight === 0 ? 'Intro' : `Eight ${c.eight}`;
  };
  raf = requestAnimationFrame(frame);

  if (id) load(id);

  return () => {
    cancelAnimationFrame(raf);
    clearInterval(ping);
    link.close();
    stage.destroy();
    if (url) URL.revokeObjectURL(url);
  };
}
