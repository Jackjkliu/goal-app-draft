import { addDays } from './days.ts';
import { active, type Group } from './groupRules.ts';
import type { SharedGoal } from './backend';

// From a pot of soil to a plant in full bloom.
export type Stage = 0 | 1 | 2 | 3 | 4;
export const kinds = ['leafy', 'round', 'cactus'] as const;
export type Kind = (typeof kinds)[number];
// One goal on your own shelf, or one person on a group's.
export type Plant = { id: string; name: string; color: string; kind: Kind; stage: Stage; tended: boolean };

// What someone has done so far. Every number is in weeks.
export type Growth = {
  // Weeks with a check-in, ever.
  checkIns: number;
  // The ones that also met the target.
  met: number;
  // Weeks since the last check-in. 0 is this week, and null means there hasn't been one.
  quiet: number | null;
};

// How big a plant is.
export function stageFor({ checkIns }: Growth): Stage {
  // TODO(human): decide what makes a plant grow, and what a quiet spell does to it.
  // This stand-in grows one stage per check-in and ignores the rest.
  return Math.min(4, checkIns) as Stage;
}

const week = 7 * 86_400_000;
export function growthOf(marks: { week: string; met: boolean }[], thisWeek: string): Growth {
  const weeks = new Map<string, boolean>();
  for (const mark of marks) weeks.set(mark.week, mark.met || !!weeks.get(mark.week));
  const last = [...weeks.keys()].sort().at(-1);
  return {
    checkIns: weeks.size,
    met: [...weeks.values()].filter(Boolean).length,
    // Someone in a later time zone can already be in the next week.
    quiet: last ? Math.max(0, Math.round((Date.parse(thisWeek) - Date.parse(last)) / week)) : null,
  };
}

// The same goal or person always gets the same kind of plant, on every phone.
export const kindOf = (id: string): Kind =>
  kinds[[...id].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 9973, 7) % kinds.length];

const mondayBefore = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

function plant(id: string, name: string, color: string, marks: { week: string; met: boolean }[], thisWeek: string): Plant {
  const growth = growthOf(marks, thisWeek);
  return { id, name, color, kind: kindOf(id), stage: stageFor(growth), tended: growth.quiet === 0 };
}

// A daily goal has no check-ins, so any week with a tick counts as one.
export const myPlants = (goals: SharedGoal[], thisWeek: string): Plant[] =>
  goals
    .filter((g) => g.mine)
    .map((g) =>
      plant(
        g.id,
        g.title,
        g.color,
        g.daily ? (g.days ?? []).map(({ day }) => ({ week: mondayBefore(day), met: true })) : g.checkIns,
        thisWeek,
      ),
    );

// One plant for each member, grown from the marks their group can already see.
export const housePlants = (
  group: Group,
  person: (id: string) => { name: string; color: string },
  thisWeek: string,
): Plant[] =>
  active(group).map(({ id }) => {
    const { name, color } = person(id);
    return plant(id, name, color, group.marks.filter((m) => m.person === id), thisWeek);
  });

export function roomText(plants: Plant[]) {
  const tended = plants.filter((p) => p.tended).length;
  if (!plants.length) return 'Your shelf is ready for its first plant';
  if (tended === plants.length) return 'Everything’s been watered this week';
  return `${tended} of ${plants.length} watered this week`;
}

export const stageNames = ['just planted', 'sprouting', 'growing', 'nearly grown', 'in bloom'] as const;
