import type { Goal, Entry } from './data';
import type { Audience } from './rules';

export function privateGoal(g: Audience) {
  return !g.groups.length && !g.pals.length;
}
export function toggle(items: readonly string[], id: string) {
  return items.includes(id) ? items.filter((x) => x !== id) : [...items, id];
}
export function saveEntry(g: Goal, entry: Entry): Goal {
  return { ...g, entries: [entry, ...g.entries.filter((e) => e.week !== entry.week)] };
}
// Weeks are relative to this preview session. A shared goal counts only once per week.
export function streak(cards: Goal[], personal: boolean) {
  const weeks = new Set(
    cards.filter((g) => privateGoal(g) === personal).flatMap((g) => g.entries.map((e) => e.week)),
  );
  let count = weeks.has(0) ? 1 : 0;
  for (let week = 1; weeks.has(week); week++) count++;
  return count;
}
export function groupConflict(cards: Goal[], goal: Goal, id: string) {
  return cards.find((g) => g.id !== goal.id && g.groups.includes(id));
}

// The names of the friends and groups who can see a goal.
export type Viewers = { pals: readonly string[]; groups: readonly string[] };
export const viewerText = ({ pals, groups }: Viewers) => [...pals, ...groups].join(', ') || 'Only me';

// Up to four names in full. A longer list ends in a count, such as "Ana, Bo, Cy, +2 others".
export function shortNames(names: readonly string[]) {
  if (names.length <= 4) return names.join(', ');
  return [...names.slice(0, 3), `+${names.length - 3} others`].join(', ');
}
