import { Directory, File, Paths } from 'expo-file-system';
import { mapPhotos, type Snapshot } from './snapshot';
import type { Preferences } from './theme';

const folder = new Directory(Paths.document, 'profile-v1');
const record = new File(folder, 'profile.json');
const preferences = new File(folder, 'preferences.json');
export function readPreferences(): Partial<Preferences> {
  return preferences.exists ? JSON.parse(preferences.textSync()) : {};
}
export function writePreferences(settings: Preferences) {
  folder.create({ idempotent: true });
  const temp = new File(folder, 'preferences.tmp');
  temp.writeSync(JSON.stringify(settings));
  temp.moveSync(preferences, { overwrite: true });
}
const copies = new Map<string, string>();

export async function load(): Promise<Snapshot | null> {
  if (!record.exists) return null;
  return mapPhotos(JSON.parse(await record.text()), (name) => new File(folder, name).uri);
}

export async function store(data: Snapshot | null) {
  if (!data) {
    if (folder.exists) folder.delete();
    copies.clear();
    return;
  }
  folder.create({ idempotent: true });
  const keep = new Set([record.name, preferences.name]);
  const pending: Promise<void>[] = [];
  const snapshot = mapPhotos(data, (uri) => {
    const source = new File(uri);
    let name = source.parentDirectory.uri === folder.uri ? source.name : copies.get(uri);
    if (!name || !new File(folder, name).exists) {
      name = Date.now() + '-' + keep.size + source.extension;
      copies.set(uri, name);
      pending.push(source.copy(new File(folder, name)));
    }
    keep.add(name);
    return name;
  });
  await Promise.all(pending);
  const temp = new File(folder, 'pending.json');
  await temp.write(JSON.stringify(snapshot));
  await temp.move(record, { overwrite: true });
  for (const file of folder.list()) {
    if (file instanceof File && !keep.has(file.name)) file.delete();
  }
}
