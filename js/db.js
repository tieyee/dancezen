// IndexedDB storage. Dances and takes are small records; their video files
// live in a separate store so listing the library never loads a video.
const DB_NAME = 'dancezen';
const VERSION = 1;
let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('dances')) db.createObjectStore('dances', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('takes')) {
          const s = db.createObjectStore('takes', { keyPath: 'id' });
          s.createIndex('danceId', 'danceId');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('DanceZen is open in another tab that needs closing first.'));
    });
  }
  return dbPromise;
}

async function run(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let result;
    const out = fn(t);
    if (out && 'onsuccess' in out) out.onsuccess = () => { result = out.result; };
    else if (out instanceof Promise) out.then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage was interrupted.'));
  });
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export const db = {
  listDances: () => run('dances', 'readonly', (t) => t.objectStore('dances').getAll())
    .then((list) => list.sort((a, b) => (b.lastPracticedAt || b.createdAt) - (a.lastPracticedAt || a.createdAt))),
  getDance: (id) => run('dances', 'readonly', (t) => t.objectStore('dances').get(id)),
  putDance: (d) => run('dances', 'readwrite', (t) => { d.updatedAt = Date.now(); return t.objectStore('dances').put(d); }),

  async deleteDance(id) {
    const takes = await db.listTakes(id);
    await run(['dances', 'videos', 'takes'], 'readwrite', (t) => {
      t.objectStore('dances').delete(id);
      t.objectStore('videos').delete(id);
      for (const tk of takes) {
        t.objectStore('takes').delete(tk.id);
        t.objectStore('videos').delete(tk.id);
      }
    });
  },

  putVideo: (id, blob) => run('videos', 'readwrite', (t) => t.objectStore('videos').put({ id, blob })),
  getVideo: (id) => run('videos', 'readonly', (t) => t.objectStore('videos').get(id)).then((r) => (r ? r.blob : null)),

  listTakes: (danceId) => run('takes', 'readonly', (t) => t.objectStore('takes').index('danceId').getAll(danceId))
    .then((list) => list.sort((a, b) => b.createdAt - a.createdAt)),
  getTake: (id) => run('takes', 'readonly', (t) => t.objectStore('takes').get(id)),
  putTake: (tk) => run('takes', 'readwrite', (t) => t.objectStore('takes').put(tk)),

  async deleteTake(id) {
    await run(['takes', 'videos'], 'readwrite', (t) => {
      t.objectStore('takes').delete(id);
      t.objectStore('videos').delete(id);
    });
  },

  async deleteTakesOf(danceId) {
    const takes = await db.listTakes(danceId);
    await run(['takes', 'videos'], 'readwrite', (t) => {
      for (const tk of takes) {
        t.objectStore('takes').delete(tk.id);
        t.objectStore('videos').delete(tk.id);
      }
    });
  },
};
