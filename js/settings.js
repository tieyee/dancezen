// Every adjustable thing in DanceZen, with its default. Saved in localStorage.
const KEY = 'dancezen.settings.v1';

export const DEFAULTS = {
  // Playback
  defaultSpeed: 1,
  speedStep: 0.05,
  maxSpeed: 1,
  mirrorDefault: true,
  keepPitch: true,
  skipBy: 'eight', // 'beat' | 'eight' | 'two' | 's5'
  atEnd: 'stop', // 'stop' | 'restart'

  // Loop
  loopGap: 0, // seconds of pause between loops
  loopCountIn: false,
  flagPad: 4, // counts either side of a flag for "Practise this part"
  flagSpeed: 0.75,

  // Beat and counts
  click: false,
  clickVolume: 0.6,
  clickAccent: true,
  clickSound: 'wood', // 'wood' | 'beep'
  countIn: true,
  countInLength: 4, // 4 = "5 6 7 8", 8 = full eight
  startOnOne: true,
  showCounts: true,
  countSize: 'large', // 'small' | 'large'
  showEight: true,
  beatPulse: true,
  vibrate: false,

  // Camera and takes
  selfViewLayout: 'auto', // 'auto' | 'side' | 'corner'
  cornerSize: 'm', // 's' | 'm' | 'l'
  flipMine: 'auto', // 'auto' | 'always' | 'never'
  camQuality: '720', // '480' | '720' | '1080'
  recordMic: false,
  afterTake: 'review', // 'review' | 'stay'

  // Review
  reviewLayout: 'side', // 'side' | 'overlay'
  ghostOpacity: 0.5,
  stopAtFlags: false,
  reviewSpeed: 1,

  // Learn
  sectionEights: 2,
  learnSpeed: 0.75,
  learnMark: true,
  learnJoin: true,

  // Export
  exportLayout: 'side', // 'side' | 'take'
  exportLabel: true,
  exportQuality: '720',

  // Interface
  shortcuts: true,
  reduceMotion: 'system', // 'system' | 'on' | 'off'
};

let current = load();
const listeners = new Set();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...raw };
  } catch {
    return { ...DEFAULTS };
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode: keep in memory */ }
}

export const settings = {
  get all() { return current; },
  get(key) { return current[key]; },
  set(key, value) {
    if (current[key] === value) return;
    current = { ...current, [key]: value };
    save();
    for (const fn of listeners) fn(key, value);
  },
  reset() {
    current = { ...DEFAULTS };
    save();
    for (const fn of listeners) fn('*', null);
  },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

export function reducedMotion() {
  const pref = current.reduceMotion;
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}
