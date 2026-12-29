export type Audience = { pals: readonly string[], groups: readonly string[] };
export function visibleTo(audience: Audience, pal: string, memberships: readonly string[]) {
  return audience.pals.includes(pal) || audience.groups.some(id => memberships.includes(id));
}

export type Reaction = 'upvote' | 'needs more proof';
export function validated(members: string[], owner: string, responses: Record<string, Reaction>) {
  const votes = members.filter(id => id !== owner && Object.hasOwn(responses, id));
  return votes.length >= (members.length === 2 ? 1 : 2)
    && votes.filter(id => responses[id] === 'upvote').length * 2 >= votes.length;
}
export function mayVote(members: string[], voter: string, candidate: string) {
  return members.length >= 3 && voter !== candidate && members.includes(voter) && members.includes(candidate);
}
export function nextPalStreak(previous: number, checkedIn: boolean, palCheckedIn: boolean) {
  return checkedIn && palCheckedIn ? previous + 1 : 0;
}

// One member's chosen goal for one group week. Reactions describe proof.
// winners includes every tied winner. Pairs don't hold a weekly vote.
export function scoreWeek(input: {
  member: string, groupSize: number, checkedIn: boolean, targetValidated: boolean,
  reactions: Reaction[], winners: string[]
}): number {
  let points = 0;
  if(input.checkedIn) points += 10;
  if(input.winners.includes(input.member) && input.groupSize > 2) points += 5;
  if(input.targetValidated) points += 20;
  return points;
}
