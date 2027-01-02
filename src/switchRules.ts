import type { Home, SharedGoal } from './backend.ts';
import { dayRun } from './days.ts';
import { aimFor, streakRisk } from './weeks.ts';

// What someone should know before a goal changes between weekly and daily. Keep it true to
// switch_goal in the database: history stays, and each streak only counts its own kind.
export function switchText(goal: SharedGoal, home: Home, week: string, today: string) {
  const notes: string[] = [];
  const days = (goal.days ?? []).map((d) => d.day);
  const mine = (g: Home['groups'][number]) => g.members.some((m) => m.id === home.id && !m.left && m.goal === goal.id);
  if (goal.daily) {
    const run = dayRun(days, today);
    if (run) notes.push(`Your ${run}-day streak stops here.`);
    if (days.length) notes.push('The days you’ve done and your badges are saved. They come back if you switch to daily again.');
    notes.push('It counts toward your weekly streak from your first check-in on. Days you’ve already done don’t.');
    const groups = home.groups.filter((g) => g.dailies.some((d) => d.goal === goal.id)).map((g) => g.name);
    if (groups.length) notes.push(`You’ll need to pick another daily goal in ${groups.join(', ')}.`);
    return { notes, risk: null };
  }
  if (goal.checkIns.length) notes.push('Your check-ins are saved, and those weeks still count toward your weekly streak.');
  notes.push(
    days.length
      ? 'Your daily badges come back. Its daily streak counts days in a row, so days you were away from it end the old one.'
      : 'Its daily streak starts from the first day you do it.',
  );
  const groups = home.groups.filter(mine).map((g) => g.name);
  if (groups.length) notes.push(`You’ll need to pick another goal in ${groups.join(', ')}. Points you’ve earned there stay.`);
  // Daily goals don't keep the weekly streak going, so the last weekly one matters.
  const only = home.goals.filter((g) => g.mine && !g.daily).length === 1;
  const risk = only && streakRisk(home.weeks, week);
  return { notes, risk: risk ? 'This is your only weekly goal. Once it’s daily, y' + risk.slice(1) : null };
}

// The target to start from as the other kind, and which week a weekly one is for.
export function otherAim(goal: SharedGoal, week: string) {
  if (!goal.daily) return { text: goal.otherTarget ?? '', label: 'What makes a good day?' };
  const label = aimFor(goal, week).label;
  return { text: goal.checkIns[0]?.next || goal.otherTarget || '', label: label[0].toUpperCase() + label.slice(1) };
}
