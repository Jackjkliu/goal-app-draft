import type { Goal, Picture, ProfileDetails, PhotoBytes } from './data';

export type Snapshot = ProfileDetails & { goals: Goal[] };

// Visit all user photos, including old check-ins, without changing live UI state.
export function mapPhotos(data: Snapshot, map: (uri: string, file?: PhotoBytes) => string): Snapshot {
  function photo(p?: Picture) {
    return p && 'uri' in p ? { ...p, uri: map(p.uri, p.file) } : p;
  }
  return {
    ...data,
    avatar: photo(data.avatar),
    cover: photo(data.cover),
    goals: data.goals.map((goal) => ({
      ...goal,
      image: photo(goal.image),
      entries: goal.entries.map((entry) => ({ ...entry, image: photo(entry.image) })),
    })),
  };
}
