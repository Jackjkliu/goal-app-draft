export type Me = { email: string; username?: string };

// Everything the sign-in and invite screens need from a server.
export type Backend = {
  me(): Promise<Me | null>;
  // 'uninvited' means there's no account and no working invite to make one.
  sendCode(email: string, invite?: string): Promise<'sent' | 'uninvited' | 'wait'>;
  verify(email: string, code: string): Promise<boolean>;
  saveName(username: string): Promise<void>;
  // Who sent an invite, or null once it's used, expired or revoked.
  inviter(token: string): Promise<string | null>;
  accept(token: string): Promise<boolean>;
  createInvite(): Promise<string>;
  signOut(): Promise<void>;
};

export type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const practice = { code: '246810', invite: 'practice', inviter: 'Mira Vale' };

// Stands in for the server until a real one exists. Stays in this browser tab.
export function practiceBackend(box: Box): Backend {
  const key = 'goal-app.practice.v1';
  type State = { me?: Me; used?: boolean };
  const read = (): State => JSON.parse(box.getItem(key) ?? '{}');
  const write = (patch: State) => box.setItem(key, JSON.stringify({ ...read(), ...patch }));
  const inviter = async (token: string) =>
    token === practice.invite && !read().used ? practice.inviter : null;
  return {
    inviter,
    me: async () => read().me ?? null,
    sendCode: async () => 'sent',
    async verify(email, code) {
      if (code !== practice.code) return false;
      write({ me: { email } });
      return true;
    },
    async saveName(username) {
      const { me } = read();
      if (!me) throw new Error('Not signed in');
      write({ me: { ...me, username } });
    },
    async accept(token) {
      if (!(await inviter(token))) return false;
      write({ used: true });
      return true;
    },
    createInvite: async () => 'sample-' + Math.random().toString(36).slice(2, 12),
    signOut: async () => box.removeItem(key),
  };
}
