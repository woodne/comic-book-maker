'use strict';
// Comics are saved in the browser's IndexedDB so they survive closing the tab.
// "comics" holds the full comic, "meta" holds a small summary + cover thumbnail
// so the library screen loads quickly.
const DB_NAME = 'comic-book-maker';
let dbPromise = null;

function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('comics')) db.createObjectStore('comics', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function dbRequest(stores, mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(stores, mode);
        let result;
        const out = fn(tx);
        if (out && 'onsuccess' in out) out.onsuccess = () => (result = out.result);
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

const Store = {
  getComic: (id) => dbRequest(['comics'], 'readonly', (tx) => tx.objectStore('comics').get(id)),
  listMeta: () => dbRequest(['meta'], 'readonly', (tx) => tx.objectStore('meta').getAll()),
  saveComic: (comic, meta) =>
    dbRequest(['comics', 'meta'], 'readwrite', (tx) => {
      tx.objectStore('comics').put(comic);
      tx.objectStore('meta').put(meta);
    }),
  deleteComic: (id) =>
    dbRequest(['comics', 'meta'], 'readwrite', (tx) => {
      tx.objectStore('comics').delete(id);
      tx.objectStore('meta').delete(id);
    }),
};
