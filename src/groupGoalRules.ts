import type { Photo } from './backend';
import type { Marks } from './order';
import { dayRun } from './days.ts';
import { streak } from './weeks.ts';

// A goal a whole group does together. Days are dates, or Mondays for a weekly goal.
export type GroupGoal = Marks & {
  id: string;
  group: string;
  // Null once their account is gone.
  maker: string | null;
  title: string;
  target: string;
  color: string;
  photo?: Photo;
  fade: boolean;
  daily: boolean;
  finishBy: string | null;
  // People in the group, and the first day or week they count for. Null means from the start.
  roster: { person: string; starts: string | null }[];
  // The last two weeks of who did it.
  marks: { person: string; day: string }[];
  // Days or weeks when everyone did it.
  wins: string[];
};
export type GroupGoalFields = Pick<GroupGoal, 'title' | 'target' | 'color' | 'fade' | 'finishBy'> & { photo: string | null };

export const periodOf = (goal: GroupGoal, today: string, week: string) => (goal.daily ? today : week);
export const didIt = (goal: GroupGoal, person: string, day: string) =>
  goal.marks.some((m) => m.person === person && m.day === day);
// Who the group is waiting for, and who has done it.
export function progress(goal: GroupGoal, day: string) {
  const counting = goal.roster.filter((r) => !r.starts || r.starts <= day).map((r) => r.person);
  return { counting, done: counting.filter((person) => didIt(goal, person, day)) };
}
export const groupRun = (goal: GroupGoal, today: string, week: string) =>
  goal.daily ? dayRun(goal.wins, today) : streak(goal.wins, week);
export const runText = (goal: GroupGoal, run: number) =>
  run + (goal.daily ? ' day' : ' week') + (run === 1 ? '' : 's') + ' in a row together';
// Whoever made it looks after it, and anyone can once they've left.
export const mayChange = (goal: GroupGoal, me: string) =>
  goal.maker === me || !goal.roster.some((r) => r.person === goal.maker);
