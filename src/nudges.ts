import type { SentNudge } from './backend.ts';

// A nudge and everything said back about it, oldest first.
export type NudgeCard = { id: string; words: SentNudge[] };

// The list comes newest first, so the card someone last wrote in leads.
export function nudgeCards(list: SentNudge[]): NudgeCard[] {
  const cards = new Map<string, SentNudge[]>();
  for (const n of list) {
    const id = n.thread ?? n.id;
    cards.set(id, [n, ...(cards.get(id) ?? [])]);
  }
  return [...cards].map(([id, words]) => ({ id, words }));
}

export type NudgeLimit = { left: number; next: string | null };
export function limitText({ left, next }: NudgeLimit, name: string, now = new Date()) {
  if (left > 0) return `You can send each friend 5 nudges a day, replies included. ${left} left for ${name}.`;
  const sent = `You’ve sent ${name} 5 nudges in the last day, which is the most you can.`;
  if (!next) return sent;
  const open = new Date(next);
  const time = open.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${sent} You can send another ${open.toDateString() === now.toDateString() ? '' : 'tomorrow '}at ${time}.`;
}
