import { createClient, type SupabaseClientOptions } from '@supabase/supabase-js';
import type { Backend } from './backend.ts';

// This key ships inside the app, so it must be the one the database rules apply to.
export function isPublicKey(key: string) {
  if (key.startsWith('sb_publishable_')) return true;
  try {
    return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon';
  } catch {
    return false;
  }
}

export function supabaseBackend(
  url: string,
  key: string,
  options: SupabaseClientOptions<'public'> = {},
): Backend {
  if (!isPublicKey(key)) throw new Error('Use the publishable Supabase key in the app, never a secret one');
  const db = createClient(url, key, {
    ...options,
    // The part after # is an invite here, never a sign-in link.
    auth: { ...options.auth, detectSessionInUrl: false },
  });
  async function user() {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    return data.session?.user;
  }
  return {
    async me() {
      const who = await user();
      if (!who) return null;
      const { data, error } = await db.from('profiles').select('username').eq('id', who.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async join(token, username) {
      // A retry reuses the account an interrupted attempt already made.
      if (!(await user())) {
        // require_invite reads this before allowing a new account.
        const { error } = await db.auth.signInAnonymously({ options: { data: { invite: token } } });
        if (error?.status === 403) return false;
        if (error) throw error;
      }
      let { error } = await db.rpc('join_with_invite', { token, name: username });
      // This browser still held the sign-in of a deleted account, so start a new one.
      if (error?.code === '23503') {
        await db.auth.signOut({ scope: 'local' });
        const fresh = await db.auth.signInAnonymously({ options: { data: { invite: token } } });
        if (fresh.error) throw fresh.error;
        ({ error } = await db.rpc('join_with_invite', { token, name: username }));
      }
      // P0001 means the invite is used up. 23505 means this person already joined.
      if (error && error.code !== 'P0001' && error.code !== '23505') throw error;
      return !error;
    },
    async inviter(token) {
      const { data, error } = await db.rpc('peek_invite', { token });
      if (error) throw error;
      return data;
    },
    async accept(token) {
      const { error } = await db.rpc('accept_invite', { token });
      // P0001 is the function's own "no longer valid" answer.
      if (error && error.code !== 'P0001') throw error;
      return !error;
    },
    async createInvite() {
      const { data, error } = await db.rpc('create_invite');
      if (error) throw error;
      return data;
    },
    async endInvites() {
      // Row security limits this to your own. The filter is there because deletes need one.
      const { error } = await db.from('invites').delete().not('inviter', 'is', null);
      if (error) throw error;
    },
    async home() {
      const who = await user();
      if (!who) throw new Error('Not signed in');
      // Row security decides what comes back: your own rows and what pals share.
      const [goals, people, weeks] = await Promise.all([
        db
          .from('goals')
          .select('id, title, target, color, owner, entries(week_start, text, met, next), goal_shares(pal)')
          .order('created_at'),
        db.from('profiles').select('id, username').order('username'),
        db.from('active_weeks').select('week_start').order('week_start', { ascending: false }),
      ]);
      if (goals.error) throw goals.error;
      if (people.error) throw people.error;
      if (weeks.error) throw weeks.error;
      const names = new Map(people.data.map((p) => [p.id, p.username as string]));
      return {
        weeks: weeks.data.map((w) => w.week_start),
        pals: people.data.filter((p) => p.id !== who.id).map((p) => ({ id: p.id, name: p.username })),
        goals: goals.data.map((g) => ({
          id: g.id,
          title: g.title,
          target: g.target,
          color: g.color,
          mine: g.owner === who.id,
          owner: names.get(g.owner) ?? '',
          ownerId: g.owner,
          checkIns: g.entries
            .map((e) => ({ week: e.week_start, text: e.text, met: e.met, next: e.next }))
            .sort((a, b) => b.week.localeCompare(a.week)),
          sharedWith: g.owner === who.id ? g.goal_shares.map((share) => share.pal) : [],
        })),
      };
    },
    async addGoal(fields) {
      const { error } = await db.from('goals').insert(fields);
      if (error) throw error;
    },
    async editGoal(goal, fields) {
      const { error } = await db.from('goals').update(fields).eq('id', goal);
      if (error) throw error;
    },
    async checkIn(goal, { week, ...entry }) {
      let { error } = await db.from('entries').insert({ goal_id: goal, week_start: week, ...entry });
      // Already checked in this week, so change that one.
      if (error?.code === '23505')
        ({ error } = await db.from('entries').update(entry).eq('goal_id', goal).eq('week_start', week));
      if (error) throw error;
    },
    async share(goal, pal, fromWeek) {
      const { error } = await db.from('goal_shares').insert({ goal_id: goal, pal, from_week: fromWeek });
      if (error && error.code !== '23505') throw error;
    },
    async unshare(goal, pal) {
      const { error } = await db.from('goal_shares').delete().eq('goal_id', goal).eq('pal', pal);
      if (error) throw error;
    },
    async deleteGoal(goal) {
      const { error } = await db.from('goals').delete().eq('id', goal);
      if (error) throw error;
    },
    async deleteAccount() {
      const { error } = await db.rpc('delete_account');
      if (error) throw error;
      // The account is gone either way, so a failure here isn't worth reporting.
      await db.auth.signOut({ scope: 'local' });
    },
  };
}
