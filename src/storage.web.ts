import { mapPhotos, type Snapshot } from './snapshot';
import type { Preferences } from './theme';

const key = 'goal-app.preferences.v1';
export function readPreferences(): Partial<Preferences> {
  return JSON.parse(localStorage.getItem(key) ?? '{}');
}
export function writePreferences(settings: Preferences) {
  localStorage.setItem(key, JSON.stringify(settings));
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('goal-app', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('profile');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function load(): Promise<Snapshot | null> {
  const db = await open();
  try {
    const data = await new Promise<Snapshot | undefined>((resolve, reject) => {
      const request = db.transaction('profile').objectStore('profile').get('me');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    // The picker URL expires on reload. IndexedDB keeps the actual file.
    return data
      ? mapPhotos(data, (uri, file) =>
          file ? URL.createObjectURL(new Blob([file.bytes], { type: file.type })) : uri,
        )
      : null;
  } finally {
    db.close();
  }
}

export async function store(data: Snapshot | null) {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('profile', 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      const records = transaction.objectStore('profile');
      if (data) records.put(data, 'me');
      else records.delete('me');
    });
    if (!data) localStorage.removeItem(key);
  } finally {
    db.close();
  }
}
