const day = 86_400_000;

// The Monday of a date's week on this device's calendar, as YYYY-MM-DD.
export function mondayOf(date: Date) {
  const local = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const sinceMonday = (date.getDay() + 6) % 7;
  return new Date(local - sinceMonday * day).toISOString().slice(0, 10);
}

export function weekLabel(week: string, thisWeek: string) {
  const ago = Math.round((Date.parse(thisWeek) - Date.parse(week)) / (7 * day));
  // Someone in an earlier time zone can still be in the week before.
  if (ago <= 0) return 'This week';
  return ago === 1 ? 'Last week' : ago + ' weeks ago';
}

// The next step from the latest earlier check-in, or the goal's first target.
export function targetFor(goal: { target: string; checkIns: { week: string; next: string }[] }, week: string) {
  const earlier = goal.checkIns.filter((c) => c.week < week && c.next);
  return earlier.sort((a, b) => b.week.localeCompare(a.week))[0]?.next ?? goal.target;
}
