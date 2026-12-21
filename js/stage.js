// The reference video on screen: mirror and "pick a dancer" zoom.
// Zoom is stored as { s, cx, cy }: scale, and the point of the frame
// (0 to 1 across and down) that sits in the middle of the stage.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function clampZoom(z) {
  const s = clamp(z && z.s ? z.s : 1, 1, 6);
  const half = 0.5 / s;
  return { s, cx: clamp(z && Number.isFinite(z.cx) ? z.cx : 0.5, half, 1 - half), cy: clamp(z && Number.isFinite(z.cy) ? z.cy : 0.5, half, 1 - half) };
}

export class Stage {
  constructor(box, video) {
    this.box = box;
    this.v = video;
    this.mirror = false;
    this.zoom = { s: 1, cx: 0.5, cy: 0.5 };
    this.ro = new ResizeObserver(() => this.apply());
    this.ro.observe(box);
    this.onMeta = () => this.apply();
    video.addEventListener('loadedmetadata', this.onMeta);
  }
  set({ mirror, zoom }) {
    if (mirror !== undefined) this.mirror = mirror;
    if (zoom !== undefined) this.zoom = clampZoom(zoom);
    this.apply();
  }
  frame() {
    const vw = this.v.videoWidth || 16;
    const vh = this.v.videoHeight || 9;
    const cw = this.box.clientWidth || 1;
    const ch = this.box.clientHeight || 1;
    const fit = Math.min(cw / vw, ch / vh);
    return { fw: vw * fit, fh: vh * fit, cw, ch };
  }
  apply() {
    const { s, cx, cy } = clampZoom(this.zoom);
    const { fw, fh } = this.frame();
    const m = this.mirror ? -1 : 1;
    const ox = (cx - 0.5) * fw;
    const oy = (cy - 0.5) * fh;
    this.v.style.transform = `translate(${(-s * ox * m).toFixed(2)}px, ${(-s * oy).toFixed(2)}px) scale(${(s * m).toFixed(4)}, ${s.toFixed(4)})`;
  }
  destroy() {
    this.ro.disconnect();
    this.v.removeEventListener('loadedmetadata', this.onMeta);
  }
}

// Drag to move, pinch or scroll to zoom. Calls onChange with a new zoom.
export function attachZoomGestures(el, stage, onChange) {
  const pts = new Map();
  let startDist = 0;
  let startZoom = null;
  const dist = () => {
    const [a, b] = [...pts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const down = (e) => {
    el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startZoom = { ...stage.zoom };
    if (pts.size === 2) startDist = dist();
  };
  const move = (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    const { fw, fh } = stage.frame();
    const z = { ...stage.zoom };
    if (pts.size === 1) {
      const m = stage.mirror ? -1 : 1;
      z.cx -= (dx / (fw * z.s)) * m;
      z.cy -= dy / (fh * z.s);
    } else if (pts.size === 2 && startDist > 0) {
      z.s = startZoom.s * (dist() / startDist);
    }
    stage.set({ zoom: z });
    onChange(stage.zoom);
  };
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) startDist = 0;
  };
  const wheel = (e) => {
    e.preventDefault();
    const z = { ...stage.zoom, s: stage.zoom.s * Math.exp(-e.deltaY * 0.0015) };
    stage.set({ zoom: z });
    onChange(stage.zoom);
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', wheel, { passive: false });
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    el.removeEventListener('wheel', wheel);
  };
}

// Draw a video frame into a canvas rect with zoom and mirror (used by export).
export function drawVideo(ctx, video, rect, { zoom, mirror = false } = {}) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const z = clampZoom(zoom);
  const sw = vw / z.s;
  const sh = vh / z.s;
  const sx = z.cx * vw - sw / 2;
  const sy = z.cy * vh - sh / 2;
  const fit = Math.min(rect.w / sw, rect.h / sh);
  const dw = sw * fit;
  const dh = sh * fit;
  const dx = rect.x + (rect.w - dw) / 2;
  const dy = rect.y + (rect.h - dh) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  if (mirror) {
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
  } else {
    ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}

// A still from a video as a small JPEG, for library cards and take lists.
export async function grabThumb(video, maxW = 480) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const scale = Math.min(1, maxW / vw);
  const c = document.createElement('canvas');
  c.width = Math.round(vw * scale);
  c.height = Math.round(vh * scale);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.78));
}

export function seekTo(video, t) {
  return new Promise((res) => {
    if (Math.abs(video.currentTime - t) < 0.001 && video.readyState >= 2) { res(); return; }
    const done = () => { video.removeEventListener('seeked', done); res(); };
    video.addEventListener('seeked', done);
    video.currentTime = t;
    setTimeout(done, 1500);
  });
}

// Chrome's recorder writes WebM files with no length; this finds it.
export function fixDuration(video, known) {
  return new Promise((res) => {
    if (Number.isFinite(video.duration) && video.duration > 0) { res(video.duration); return; }
    const onTime = () => {
      if (Number.isFinite(video.duration)) {
        video.removeEventListener('durationchange', onTime);
        video.currentTime = 0;
        res(video.duration);
      }
    };
    video.addEventListener('durationchange', onTime);
    video.currentTime = 1e7;
    setTimeout(() => { video.removeEventListener('durationchange', onTime); res(known || 0); }, 2500);
  });
}
