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
  };
}
