export type Me = { email: string; username?: string };
// A week is the Monday it starts on, as YYYY-MM-DD.
export type CheckIn = { week: string; text: string; met: boolean; next: string };
export type SharedGoal = {
  id: string;
  title: string;
  target: string;
  mine: boolean;
  owner: string;
  // Newest first, and only the ones this person may see.
  checkIns: CheckIn[];
  // Pal ids. Only filled in for your own goals.
  sharedWith: string[];
};
export type Home = { goals: SharedGoal[]; pals: { id: string; name: string }[] };

// Everything the signed-in screens need from a server.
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
  home(): Promise<Home>;
  addGoal(title: string, target: string): Promise<void>;
  // Replaces an earlier check-in for the same week.
  checkIn(goal: string, entry: CheckIn): Promise<void>;
  share(goal: string, pal: string, fromWeek: string): Promise<void>;
  unshare(goal: string, pal: string): Promise<void>;
};

export type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const practice = { code: '246810', invite: 'practice', inviter: 'Mira Vale' };

// Stands in for the server until a real one exists. Stays in this browser tab.
export function practiceBackend(box: Box): Backend {
  const key = 'goal-app.practice.v1';
  type State = { me?: Me; used?: boolean; goals?: SharedGoal[] };
  const read = (): State => JSON.parse(box.getItem(key) ?? '{}');
  const write = (patch: State) => box.setItem(key, JSON.stringify({ ...read(), ...patch }));
  const inviter = async (token: string) =>
    token === practice.invite && !read().used ? practice.inviter : null;
  function change(id: string, update: (goal: SharedGoal) => Partial<SharedGoal>) {
    const { goals = [] } = read();
    write({ goals: goals.map((g) => (g.id === id ? { ...g, ...update(g) } : g)) });
  }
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
    async home() {
      const { goals = [], used } = read();
      if (!used) return { goals, pals: [] };
      const theirs: SharedGoal = {
        id: 'mira',
        title: 'Grow a balcony garden',
        target: 'Repot the herbs',
        mine: false,
        owner: practice.inviter,
        checkIns: [],
        sharedWith: [],
      };
      return { goals: [...goals, theirs], pals: [{ id: 'mira', name: practice.inviter }] };
    },
    async addGoal(title, target) {
      const { goals = [] } = read();
      const goal = { id: 'goal-' + goals.length, title, target, mine: true, owner: '', checkIns: [], sharedWith: [] };
      write({ goals: [...goals, goal] });
    },
    checkIn: async (id, entry) =>
      change(id, (g) => ({ checkIns: [entry, ...g.checkIns.filter((c) => c.week !== entry.week)] })),
    share: async (id, pal) => change(id, (g) => ({ sharedWith: [...g.sharedWith, pal] })),
    unshare: async (id, pal) => change(id, (g) => ({ sharedWith: g.sharedWith.filter((p) => p !== pal) })),
  };
}
