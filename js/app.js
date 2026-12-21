// DanceZen: router and start-up.
import { settings, reducedMotion } from './settings.js';
import { unlockAudio } from './beat.js';
import { mountLibrary } from './library.js';
import { mountImport } from './import.js';
import { mountDance } from './dance.js';
import { mountReview } from './review.js';
import { mountSettings } from './settings-screen.js';
import { mountTv } from './tv.js';
import { toast } from './ui.js';

const root = document.getElementById('app');
let cleanup = null;
let seq = 0;

const routes = [
  [/^#?\/?$/, () => mountLibrary(root)],
  [/^#\/import$/, () => mountImport(root)],
  [/^#\/dance\/([\w-]+)(?:\/(learn|takes))?$/, (m) => mountDance(root, { id: m[1], tab: m[2] || 'practice' })],
  [/^#\/take\/([\w-]+)$/, (m) => mountReview(root, { id: m[1] })],
  [/^#\/settings$/, () => mountSettings(root)],
  [/^#\/tv\/([\w-]+)$/, (m) => mountTv(root, { id: m[1] })],
];

async function route() {
  const my = ++seq;
  const hash = location.hash || '#/';
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  document.querySelectorAll('dialog[open]').forEach((d) => { d.close(); d.remove(); });
  root.innerHTML = '';
  window.scrollTo(0, 0);
  document.title = 'DanceZen';
  for (const [re, mount] of routes) {
    const m = hash.match(re);
    if (m) {
      try {
        const c = await mount(m);
        if (my !== seq) { if (c) c(); return; }
        cleanup = c || null;
      } catch (e) {
        console.error(e);
        root.innerHTML = `<div class="screen center-msg"><p>Something went wrong opening this screen.</p><a class="btn btn-primary" href="#/">Back to your dances</a></div>`;
      }
      return;
    }
  }
  location.replace('#/');
}

function applyMotion() {
  document.documentElement.classList.toggle('reduce-motion', reducedMotion());
}

settings.onChange((key) => { if (key === 'reduceMotion' || key === '*') applyMotion(); });
applyMotion();
window.addEventListener('hashchange', route);
window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
window.addEventListener('keydown', unlockAudio, { once: true, capture: true });

if (!('indexedDB' in window)) {
  root.innerHTML = `<div class="screen center-msg"><p>This browser cannot store videos, so DanceZen cannot run here. Try Chrome, Safari, Edge or Firefox.</p></div>`;
} else {
  route();
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('A new version of DanceZen is ready.', { action: 'Reload', timeout: 10000, onAction: () => location.reload() });
        }
      });
    });
  }).catch(() => {});
}
