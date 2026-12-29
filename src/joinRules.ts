import { isOffensive } from './nameFilter.ts';

export type Step = 'closed' | 'join' | 'invite' | 'home';

// Which screen to show. New people need an invite; members can still answer one.
export function nextStep(at: { username?: string; inviter?: string | null }): Step {
  if (!at.username) return at.inviter ? 'join' : 'closed';
  return at.inviter ? 'invite' : 'home';
}

export const cleanName = (text: string) => text.trim().replace(/\s+/g, ' ');

// The message to show when a name isn't allowed, or null when it's fine.
export function nameProblem(name: string): string | null {
  if (!/\p{L}/u.test(name)) return 'Add at least one letter. Any language works.';
  if (isOffensive(name)) return 'We can’t use that name. Try a different spelling or a nickname.';
  return null;
}

// The secret sits after # so browsers never send it to the web server.
// page is the address of the joining screen, wherever the app is hosted.
export const inviteLink = (page: string, token: string) => page + '#' + token;
export const readInvite = (hash: string) => hash.replace(/^#/, '') || undefined;

// What a friend receives. Change the wording here.
export const inviteMessage = (from: string, link: string) =>
  from + ' invited you to be goal pals. Tap to join: ' + link;
