// Home: your dances.
import { db } from './db.js';
import { settings } from './settings.js';
import { icon } from './icons.js';
import { h, $, esc, when } from './ui.js';
import { fmtTime, hasBeat, sections } from './beat.js';

export async function mountLibrary(root) {
  const dances = await db.listDances();
  const urls = [];
  root.innerHTML = `
  <div class="screen library">
    <header class="lib-head">
      <span class="wordmark">DanceZen</span>
      <div class="lib-actions">
        <a class="icon-btn" href="#/settings" aria-label="Settings">${icon('settings')}</a>
        ${dances.length ? `<a class="btn btn-primary" href="#/import">${icon('plus')}<span>Add a dance</span></a>` : ''}
      </div>
    </header>
    <main class="lib-main"></main>
  </div>`;
  const main = $(root, '.lib-main');

  if (!dances.length) {
    main.innerHTML = `
    <section class="empty">
      <h1 class="empty-h">Learn any dance from a video.</h1>
      <div class="eight-demo" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8].map((n, i) => `<span style="animation-delay:${i * 0.5}s">${n}</span>`).join('')}</div>
      <ol class="steps-list">
        <li><span class="step-n">${icon('upload')}</span><span><strong>Add a dance video</strong> from your phone or computer.</span></li>
        <li><span class="step-n">${icon('repeat')}</span><span><strong>Slow it, loop it, mirror it</strong> and count it in eights.</span></li>
        <li><span class="step-n">${icon('camera')}</span><span><strong>Film yourself</strong> next to the original and flag what to fix.</span></li>
      </ol>
      <a class="btn btn-primary btn-lg" href="#/import">${icon('plus')}<span>Add a dance video</span></a>
      <p class="empty-note">${icon('hard-drive')}<span>Your videos stay on this device. Nothing is uploaded.</span></p>
    </section>`;
    return () => {};
  }

  main.innerHTML = `<h1 class="lib-title">Your dances</h1><div class="dance-grid"></div>`;
  const grid = $(main, '.dance-grid');
  for (const d of dances) {
    const takes = await db.listTakes(d.id);
    const thumb = d.thumb ? URL.createObjectURL(d.thumb) : '';
    if (thumb) urls.push(thumb);
    const secs = sections(d, settings.get('sectionEights'));
    const L = d.learn && d.learn.passed ? d.learn : { passed: [] };
    const passed = secs.filter((_, i) => L.passed.includes(i)).length;
    const meta = [fmtTime(d.trimOut - d.trimIn), hasBeat(d) ? `${Math.round(d.bpm)} BPM` : null, takes.length ? `${takes.length} take${takes.length > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ');
    const card = h(`<a class="dance-card" href="#/dance/${d.id}">
      <span class="card-thumb">${thumb ? `<img src="${thumb}" alt="">` : icon('film')}</span>
      <span class="card-body">
        <span class="card-title">${esc(d.title)}</span>
        <span class="card-meta">${esc(meta)}</span>
        ${secs.length ? `<span class="card-learn"><span class="mini-secs">${secs.map((_, i) => `<i class="${L.passed.includes(i) ? 'on' : ''}"></i>`).join('')}</span><span class="card-learn-text">${passed ? `${passed} of ${secs.length} sections learned` : `${secs.length} sections to learn`}</span></span>` : ''}
        <span class="card-when">${d.lastPracticedAt ? `Practised ${esc(when(d.lastPracticedAt).replace(/^Today, .*/, 'today').replace(/^Yesterday, .*/, 'yesterday'))}` : 'Not practised yet'}</span>
      </span></a>`);
    grid.append(card);
  }
  return () => urls.forEach((u) => URL.revokeObjectURL(u));
}
