import type { CheckIn, SharedGoal } from './backend.ts';

// The newest check-in this person has opened, for each pal's goal.
export type Seen = Record<string, CheckIn>;

// A goal that switched between weekly and daily can show older news again.
const when = (entry: CheckIn) => entry.at?.slice(0, 10) ?? entry.week;

// Whether a pal's newest check-in should show the New badge.
export function isNewCheckIn(latest: CheckIn | undefined, lastSeen: CheckIn | undefined): boolean {
  if (!latest) return false;
  if (!lastSeen) return true;
  return latest.week !== lastSeen.week && when(latest) >= when(lastSeen);
}

// A goal's newest news. On a daily goal that's the latest day its owner shared.
export function latestNews(goal: SharedGoal): CheckIn | undefined {
  if (!goal.daily) return goal.checkIns[0];
  const day = goal.days?.find((d) => d.shared);
  return day && { week: day.day, text: day.note, met: true, next: '' };
}

// Marks the open goal as read, and forgets goals that are no longer shared.
export function updateSeen(seen: Seen, goals: SharedGoal[], openId?: string): Seen {
  const next: Seen = {};
  for (const goal of goals) {
    const { id, mine } = goal;
    const entry = id === openId ? latestNews(goal) : seen[id];
    if (!mine && entry) next[id] = entry;
  }
  return next;
}

// Unread check-ins first, then the latest week. A goal of yours that hasn't had a
// check-in yet counts as this week, so a brand new one isn't buried. Muted ones go last.
export function feed(goals: SharedGoal[], seen: Seen, thisWeek: string) {
  const rank = (g: SharedGoal) => {
    if (g.muted) return '';
    const unread = !g.mine && isNewCheckIn(latestNews(g), seen[g.id]);
    return (unread ? '1' : '0') + (latestNews(g)?.week ?? (g.mine ? thisWeek : ''));
  };
  return [...goals].sort((a, b) => rank(b).localeCompare(rank(a)));
}
