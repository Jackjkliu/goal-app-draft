// Daily goals: which days were ticked, how many in a row, and the badges they earn.
export type GoalDay = { day: string; note: string; shared: boolean; run: number | null };

export const badges = [3, 7, 14, 30, 60, 100, 200, 365];

export const addDays = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

// Days in a row up to today. Today only adds to it, so the run stands until the day is over.
export function dayRun(days: string[], today: string) {
  const done = new Set(days);
  let count = done.has(today) ? 1 : 0;
  for (let day = addDays(today, -1); done.has(day); day = addDays(day, -1)) count++;
  return count;
}

// The longest run so far. Badges come from this, so missing a day never takes one away.
export function bestRun(days: string[]) {
  let best = 0;
  let run = 0;
  let before = '';
  for (const day of [...days].sort()) {
    run = before && day === addDays(before, 1) ? run + 1 : 1;
    before = day;
    best = Math.max(best, run);
  }
  return best;
}

export function dayLabel(day: string, today: string) {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  return new Date(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
