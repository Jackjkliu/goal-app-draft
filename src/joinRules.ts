import { isOffensive } from './nameFilter.ts';

export type Step = 'email' | 'code' | 'name' | 'invite' | 'done';

// Which screen comes next. An invite is answered last, once there's a name to show.
export function nextStep(at: {
  signedIn: boolean;
  codeSent: boolean;
  username?: string;
  inviter?: string | null;
}): Step {
  if (!at.signedIn) return at.codeSent ? 'code' : 'email';
  if (!at.username) return 'name';
  return at.inviter ? 'invite' : 'done';
}

export function cleanEmail(text: string) {
  const email = text.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
export const cleanCode = (text: string) => text.replace(/\D/g, '').slice(0, 6);
export const cleanName = (text: string) => text.trim().replace(/\s+/g, ' ');

// The message to show when a name isn't allowed, or null when it's fine.
export function nameProblem(name: string): string | null {
  if (!/\p{L}/u.test(name)) return 'Add at least one letter. Any language works.';
  if (isOffensive(name)) return 'We can’t use that name. Try a different spelling or a nickname.';
  return null;
}

// The secret sits after # so browsers never send it to the web server.
export const inviteLink = (origin: string, token: string) => origin + '/join#' + token;
export const readInvite = (hash: string) => hash.replace(/^#/, '') || undefined;
