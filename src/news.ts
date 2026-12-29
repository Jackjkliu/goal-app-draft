import type { CheckIn, SharedGoal } from './backend.ts';

// The newest check-in this person has opened, for each pal's goal.
export type Seen = Record<string, CheckIn>;

// Whether a pal's newest check-in should show the New badge.
export function isNewCheckIn(latest: CheckIn | undefined, lastSeen: CheckIn | undefined): boolean {
  if (!latest) return false;
  if (!lastSeen) return true;
  return latest.week !== lastSeen.week;
}

// Marks the open goal as read, and forgets goals that are no longer shared.
export function updateSeen(seen: Seen, goals: SharedGoal[], openId?: string): Seen {
  const next: Seen = {};
  for (const { id, mine, checkIns } of goals) {
    const entry = id === openId ? checkIns[0] : seen[id];
    if (!mine && entry) next[id] = entry;
  }
  return next;
}

// Unread check-ins first, then the latest week. A goal of yours that hasn't had a
// check-in yet counts as this week, so a brand new one isn't buried.
export function feed(goals: SharedGoal[], seen: Seen, thisWeek: string) {
  const rank = (g: SharedGoal) => {
    const unread = !g.mine && isNewCheckIn(g.checkIns[0], seen[g.id]);
    return (unread ? '1' : '0') + (g.checkIns[0]?.week ?? (g.mine ? thisWeek : ''));
  };
  return [...goals].sort((a, b) => rank(b).localeCompare(rank(a)));
}
