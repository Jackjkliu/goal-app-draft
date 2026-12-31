import type { Goal } from './data';

// Tags and pins are your own. Nobody else sees them, even on a goal you share.
export type Marks = { tag?: string; pinned?: boolean };
export const sorts = ['Date added', 'Tag', 'Dailies first', 'Weeklies first', 'Groups first'] as const;
export type Sort = (typeof sorts)[number];
export const asSort = (saved: string | null): Sort => sorts.find((s) => s === saved) ?? 'Date added';

export const starterTags = ['Health', 'School', 'Work'];
// The tags in use, in alphabetical order.
export const tagsOf = (goals: Marks[]) =>
  [...new Set(goals.flatMap((g) => g.tag || []))].sort((a, b) => a.localeCompare(b));
// "school" joins the "School" that's already there, instead of becoming a second tag.
// The same goes for the suggested ones.
export function cleanTag(text: string, known: string[]) {
  const tag = text.trim();
  return [...known, ...starterTags].find((k) => k.toLowerCase() === tag.toLowerCase()) ?? tag;
}

type Card = Pick<Goal, 'daily' | 'group'> & Marks;
const isDaily = (g: Card) => !!g.daily || !!g.group?.daily;

// Pinned goals stay on top in every order. Goals that tie keep the order they came in.
export function arrange<T extends Card>(goals: T[], sort: Sort): T[] {
  const first = (yes: boolean) => (yes ? 0 : 1);
  const compare: Record<Sort, (a: T, b: T) => number> = {
    'Date added': () => 0,
    // Goals without a tag go last.
    Tag: (a, b) => first(!!a.tag) - first(!!b.tag) || (a.tag ?? '').localeCompare(b.tag ?? ''),
    'Dailies first': (a, b) => first(isDaily(a)) - first(isDaily(b)),
    'Weeklies first': (a, b) => first(!isDaily(a)) - first(!isDaily(b)),
    'Groups first': (a, b) => first(!!a.group) - first(!!b.group),
  };
  return [...goals].sort((a, b) => first(!!a.pinned) - first(!!b.pinned) || compare[sort](a, b));
}
