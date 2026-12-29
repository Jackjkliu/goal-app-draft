const day = 86_400_000;

// The Monday of a date's week on this device's calendar, as YYYY-MM-DD.
export function mondayOf(date: Date) {
  const local = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const sinceMonday = (date.getDay() + 6) % 7;
  return new Date(local - sinceMonday * day).toISOString().slice(0, 10);
}

// Today's date on this device's calendar, as YYYY-MM-DD.
export const dayOf = (date: Date) =>
  new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())).toISOString().slice(0, 10);

export function finishText(finishBy: string, today: string) {
  const left = Math.round((Date.parse(finishBy) - Date.parse(today)) / day);
  const when = new Date(finishBy).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: finishBy.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  });
  if (left < 0) return 'Finish date was ' + when;
  if (!left) return 'Finish by today';
  const weeks = Math.round(left / 7);
  return `Finish by ${when} · ${left < 14 ? left + (left === 1 ? ' day' : ' days') : weeks + ' weeks'} left`;
}

// Someone in an earlier time zone can still be in the week before.
export const weeksAgo = (week: string, thisWeek: string) =>
  Math.max(0, Math.round((Date.parse(thisWeek) - Date.parse(week)) / (7 * day)));

export function weekLabel(week: string, thisWeek: string) {
  const ago = weeksAgo(week, thisWeek);
  if (!ago) return 'This week';
  return ago === 1 ? 'Last week' : ago + ' weeks ago';
}

export const shiftWeek = (week: string, by: number) =>
  new Date(Date.parse(week) + by * 7 * day).toISOString().slice(0, 10);
// Such as "Dec 21 – Dec 27".
export function weekRange(week: string) {
  const show = (time: number) =>
    new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return show(Date.parse(week)) + ' – ' + show(Date.parse(week) + 6 * day);
}

// The next step from the latest earlier check-in, or the goal's first target.
export function targetFor(goal: { target: string; checkIns: { week: string; next: string }[] }, week: string) {
  const earlier = goal.checkIns.filter((c) => c.week < week && c.next);
  return earlier.sort((a, b) => b.week.localeCompare(a.week))[0]?.next ?? goal.target;
}

// Where a new target belongs: the check-in whose next step it replaces, or the goal
// itself. After this week's check-in, that's next week's target.
export function aimFor<T extends { week: string; next: string }>(goal: { checkIns: T[] }, week: string) {
  const done = goal.checkIns.find((c) => c.week === week);
  const earlier = goal.checkIns.filter((c) => c.week < week && c.next);
  return {
    entry: done ?? earlier.sort((a, b) => b.week.localeCompare(a.week))[0],
    label: done ? 'next week’s target' : 'this week’s target',
  };
}

const weekBefore = (week: string) => new Date(Date.parse(week) - 7 * day).toISOString().slice(0, 10);

// Weeks in a row with a check-in on any goal. This week only adds to it, so a
// streak still stands until the week is over.
export function streak(weeks: string[], thisWeek: string) {
  const active = new Set(weeks);
  let count = active.has(thisWeek) ? 1 : 0;
  for (let week = weekBefore(thisWeek); active.has(week); week = weekBefore(week)) count++;
  return count;
}

// What to say when someone has a streak but no goal left to check in on.
export function streakRisk(weeks: string[], thisWeek: string) {
  const count = streak(weeks, thisWeek);
  if (!count) return null;
  const deadline = weeks.includes(thisWeek) ? 'by the end of next week' : 'before this week ends';
  return `Your ${count}-week streak is at risk. You need a goal to check in, so add one and check in ${deadline}.`;
}
