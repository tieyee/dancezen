// The camera: self-view while practising, and recording takes.
import { settings } from './settings.js';

let shared = null; // { stream, key }

const SIZES = { 480: [640, 480], 720: [1280, 720], 1080: [1920, 1080] };

export function cameraSupported() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export function recordingSupported() {
  return typeof MediaRecorder !== 'undefined';
}

export async function openCamera() {
  const q = settings.get('camQuality');
  const mic = settings.get('recordMic');
  const key = `${q}|${mic}`;
  if (shared && shared.key === key && shared.stream.getVideoTracks().some((t) => t.readyState === 'live')) return shared.stream;
  closeCamera();
  const [w, hgt] = SIZES[q] || SIZES[720];
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: w }, height: { ideal: hgt }, frameRate: { ideal: 30 } },
    audio: mic ? { echoCancellation: false, noiseSuppression: false } : false,
  });
  shared = { stream, key };
  return stream;
}

export function closeCamera() {
  if (shared) {
    shared.stream.getTracks().forEach((t) => t.stop());
    shared = null;
  }
}

export function cameraIsFront(stream) {
  const t = stream && stream.getVideoTracks()[0];
  if (!t) return true;
  const fm = t.getSettings ? t.getSettings().facingMode : undefined;
  return fm ? fm === 'user' : true; // laptops report nothing: they face you
}

export function shouldFlip(stream) {
  const pref = settings.get('flipMine');
  if (pref === 'always') return true;
  if (pref === 'never') return false;
  return cameraIsFront(stream);
}

export function pickMime() {
  const list = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of list) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch { /* ignore */ }
  }
  return '';
}

export function cameraError(err) {
  const name = err && err.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera blocked. Allow camera access for this site in your browser settings, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found on this device.';
  if (name === 'NotReadableError') return 'The camera is busy in another app. Close it and try again.';
  return 'The camera could not start.';
}

// Records a stream. start() resolves once recording has really begun.
export class TakeRecorder {
  constructor(stream) {
    this.stream = stream;
    this.mime = pickMime();
    const q = settings.get('camQuality');
    const bits = q === '1080' ? 8e6 : q === '480' ? 1.5e6 : 4e6;
    this.rec = new MediaRecorder(stream, { ...(this.mime ? { mimeType: this.mime } : {}), videoBitsPerSecond: bits });
    this.chunks = [];
    this.rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
  }
  start() {
    return new Promise((resolve, reject) => {
      this.rec.onstart = () => { this.startedAt = performance.now(); resolve(); };
      this.rec.onerror = (e) => reject(e.error || new Error('Recording failed.'));
      this.rec.start(1000);
    });
  }
  stop() {
    return new Promise((resolve) => {
      if (this.rec.state === 'inactive') { resolve(this.blob()); return; }
      this.rec.onstop = () => resolve(this.blob());
      this.rec.stop();
    });
  }
  blob() {
    this.seconds = (performance.now() - (this.startedAt || performance.now())) / 1000;
    return new Blob(this.chunks, { type: (this.rec.mimeType || this.mime || 'video/webm').split(';')[0] });
  }
}
