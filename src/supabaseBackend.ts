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
      return { email: who.email!, username: data?.username };
    },
    async sendCode(email, invite) {
      const { error } = await db.auth.signInWithOtp({
        email,
        // require_invite reads this before allowing a new account.
        options: { shouldCreateUser: !!invite, data: invite ? { invite } : undefined },
      });
      if (!error) return 'sent';
      if (error.status === 429) return 'wait';
      if (error.status === 403 || error.code === 'otp_disabled' || error.code === 'signup_disabled')
        return 'uninvited';
      throw error;
    },
    async verify(email, code) {
      const { error } = await db.auth.verifyOtp({ email, token: code, type: 'email' });
      if (!error) return true;
      if (error.code === 'otp_expired' || error.status === 403) return false;
      throw error;
    },
    async saveName(username) {
      const who = await user();
      if (!who) throw new Error('Not signed in');
      let { error } = await db.from('profiles').insert({ id: who.id, username });
      // Already saved, for example by a tap whose reply was lost.
      if (error?.code === '23505')
        ({ error } = await db.from('profiles').update({ username }).eq('id', who.id));
      if (error) throw error;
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
    async signOut() {
      const { error } = await db.auth.signOut({ scope: 'local' });
      if (error) throw error;
    },
    async home() {
      const who = await user();
      if (!who) throw new Error('Not signed in');
      // Row security decides what comes back: your own rows and what pals share.
      const [goals, people] = await Promise.all([
        db
          .from('goals')
          .select('id, title, target, owner, entries(week_start, text, met, next), goal_shares(pal)')
          .order('created_at'),
        db.from('profiles').select('id, username').order('username'),
      ]);
      if (goals.error) throw goals.error;
      if (people.error) throw people.error;
      const names = new Map(people.data.map((p) => [p.id, p.username as string]));
      return {
        pals: people.data.filter((p) => p.id !== who.id).map((p) => ({ id: p.id, name: p.username })),
        goals: goals.data.map((g) => ({
          id: g.id,
          title: g.title,
          target: g.target,
          mine: g.owner === who.id,
          owner: names.get(g.owner) ?? '',
          checkIns: g.entries
            .map((e) => ({ week: e.week_start, text: e.text, met: e.met, next: e.next }))
            .sort((a, b) => b.week.localeCompare(a.week)),
          sharedWith: g.owner === who.id ? g.goal_shares.map((share) => share.pal) : [],
        })),
      };
    },
    async addGoal(title, target) {
      const { error } = await db.from('goals').insert({ title, target });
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
  };
}
