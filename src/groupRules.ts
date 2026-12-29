import type { Photo } from './backend';
import { mayVote, scoreWeek, validated, type Reaction } from './rules.ts';

// A mark says someone checked in that week. It outlives the goal it came from.
export type Mark = { person: string; week: string; met: boolean; goal: string | null };
export type Member = { id: string; goal: string | null; joined: string; left: string | null };
export type Group = {
  id: string;
  name: string;
  // Empty when nobody has written one.
  description: string;
  color: string;
  photo?: Photo;
  // False when the photo isn't darkened behind the text.
  fade?: boolean;
  // The newest chat message from someone else.
  chat?: number | null;
  prize: string;
  admin: string | null;
  // Whether members besides the admin can change the details above.
  membersEdit: boolean;
  // Whether each member picks a daily goal of their own, and what they picked.
  daily: boolean;
  dailies: { person: string; goal: string; title: string; days: string[] }[];
  members: Member[];
  marks: Mark[];
  reactions: { owner: string; week: string; person: string; kind: Reaction }[];
  votes: { week: string; person: string; votes: number }[];
  myVotes: { week: string; person: string }[];
  // Pals who were asked and haven't answered.
  invited: string[];
};
export type GroupInvite = { id: string; name: string; from: string; members: number } & Pick<
  Group,
  'description' | 'color' | 'photo' | 'fade'
>;

export const mayEdit = (group: Group, me: string) => group.membersEdit || group.admin === me;
export const active = (group: Group) => group.members.filter((m) => !m.left);
// Members who have checked in that week.
export const checkedIn = (group: Group, week: string) =>
  active(group).map((m) => m.id).filter((id) => group.marks.some((k) => k.week === week && k.person === id));
// Who was in the group that week. Later joiners don't change old results.
const roster = (group: Group, week: string) =>
  group.members.filter((m) => m.joined <= week && (!m.left || m.left >= week)).map((m) => m.id);

export function responses(group: Group, owner: string, week: string): Record<string, Reaction> {
  return Object.fromEntries(
    group.reactions.filter((r) => r.owner === owner && r.week === week).map((r) => [r.person, r.kind]),
  );
}
export const isValidated = (group: Group, mark: Mark) =>
  mark.met && validated(roster(group, mark.week), mark.person, responses(group, mark.person, mark.week));

export function leaders(group: Group, week: string) {
  const totals = group.votes.filter((v) => v.week === week);
  const high = Math.max(0, ...totals.map((v) => v.votes));
  return totals.filter((v) => v.votes === high).map((v) => v.person);
}
export const candidates = (group: Group, me: string, week: string) => {
  const ids = active(group).map((m) => m.id);
  return group.marks.filter((k) => k.week === week && mayVote(ids, me, k.person)).map((k) => k.person);
};

export type Row = { id: string; rank: number; points: number; segments: [number, number, number] };
// Points for one week, or for all time without one. Vote points land once the week is over,
// because votes can still change until then.
export function standings(group: Group, thisWeek: string, only?: string): Row[] {
  const people = active(group).filter((m) => !only || m.joined <= only);
  const rows = people.map(({ id }) => {
    const segments: Row['segments'] = [0, 0, 0];
    for (const mark of group.marks.filter((k) => k.person === id && (!only || k.week === only))) {
      const base = {
        member: id,
        groupSize: roster(group, mark.week).length,
        checkedIn: true,
        targetValidated: false,
        reactions: Object.values(responses(group, id, mark.week)),
        winners: [] as string[],
      };
      const checkIn = scoreWeek(base);
      segments[0] += checkIn;
      segments[1] += scoreWeek({ ...base, targetValidated: isValidated(group, mark) }) - checkIn;
      if (mark.week < thisWeek)
        segments[2] += scoreWeek({ ...base, winners: leaders(group, mark.week) }) - checkIn;
    }
    return { id, segments, points: segments[0] + segments[1] + segments[2] };
  });
  rows.sort((a, b) => b.points - a.points);
  // Equal points share a rank.
  return rows.map((row) => ({ ...row, rank: 1 + rows.filter((other) => other.points > row.points).length }));
}
// The first week there's a board for.
export const firstWeek = (group: Group, thisWeek: string) =>
  [thisWeek, ...active(group).map((m) => m.joined), ...group.marks.map((k) => k.week)].sort()[0];
// The card shows only the people next to you.
export function nearby(rows: Row[], me: string) {
  const at = rows.findIndex((row) => row.id === me);
  return rows.filter((_, i) => Math.abs(i - at) <= 1);
}
