import { mondayOf } from './weeks.ts';

export type Me = { username: string };
// A week is the Monday it starts on, as YYYY-MM-DD.
export type CheckIn = { week: string; text: string; met: boolean; next: string };
export type SharedGoal = {
  id: string;
  title: string;
  target: string;
  color: string;
  mine: boolean;
  owner: string;
  ownerId: string;
  // Newest first, and only the ones this person may see.
  checkIns: CheckIn[];
  // Pal ids. Only filled in for your own goals.
  sharedWith: string[];
};
export type GoalFields = { title: string; target: string; color: string };
export type Home = {
  goals: SharedGoal[];
  pals: { id: string; name: string }[];
  // The weeks you checked in, including on goals you've since deleted.
  weeks: string[];
};

// Everything the signed-in screens need from a server.
export type Backend = {
  // Null until this device has joined with an invite.
  me(): Promise<Me | null>;
  // Who sent an invite, or null once it's full, expired or turned off, or for people you already know.
  inviter(token: string): Promise<string | null>;
  // Counts the use, saves the name and makes the pair pals, or does none of it.
  join(token: string, username: string): Promise<boolean>;
  // For someone who already joined.
  accept(token: string): Promise<boolean>;
  // A link for a whole group: 50 people within 7 days.
  createInvite(): Promise<string>;
  // Turns off every link you've sent. Pals who already joined stay.
  endInvites(): Promise<void>;
  home(): Promise<Home>;
  addGoal(fields: GoalFields): Promise<void>;
  editGoal(goal: string, fields: GoalFields): Promise<void>;
  // Replaces an earlier check-in for the same week.
  checkIn(goal: string, entry: CheckIn): Promise<void>;
  share(goal: string, pal: string, fromWeek: string): Promise<void>;
  unshare(goal: string, pal: string): Promise<void>;
  // Both are permanent. Deleting something already gone counts as done.
  deleteGoal(goal: string): Promise<void>;
  deleteAccount(): Promise<void>;
};

export type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const practice = { invite: 'practice', inviter: 'Mira Vale' };

// Stands in for the server until a real one exists. Stays in this browser tab.
export function practiceBackend(box: Box): Backend {
  const key = 'goal-app.practice.v1';
  type State = { me?: Me; used?: boolean; goals?: SharedGoal[]; weeks?: string[] };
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
    async join(token, username) {
      if (!(await inviter(token))) return false;
      write({ me: { username }, used: true });
      return true;
    },
    async accept(token) {
      if (!(await inviter(token))) return false;
      write({ used: true });
      return true;
    },
    endInvites: async () => {},
    createInvite: async () => 'sample-' + Math.random().toString(36).slice(2, 12),
    async home() {
      const { goals = [], used, weeks = [] } = read();
      if (!used) return { goals, pals: [], weeks };
      const theirs: SharedGoal = {
        id: 'mira',
        title: 'Grow a balcony garden',
        target: 'Repot the herbs',
        color: 'sky',
        mine: false,
        owner: practice.inviter,
        ownerId: 'mira',
        checkIns: [
          {
            week: mondayOf(new Date()),
            text: 'The basil has a bigger pot and is already perking up.',
            met: true,
            next: 'Plant the tomatoes',
          },
        ],
        sharedWith: [],
      };
      return { goals: [...goals, theirs], pals: [{ id: 'mira', name: practice.inviter }], weeks };
    },
    async addGoal(fields) {
      const { goals = [] } = read();
      const id = 'goal-' + Math.random().toString(36).slice(2, 10);
      const goal = { id, ...fields, mine: true, owner: '', ownerId: 'me', checkIns: [], sharedWith: [] };
      write({ goals: [...goals, goal] });
    },
    editGoal: async (id, fields) => change(id, () => fields),
    async checkIn(id, entry) {
      change(id, (g) => ({ checkIns: [entry, ...g.checkIns.filter((c) => c.week !== entry.week)] }));
      write({ weeks: [...new Set([entry.week, ...(read().weeks ?? [])])] });
    },
    share: async (id, pal) => change(id, (g) => ({ sharedWith: [...g.sharedWith, pal] })),
    unshare: async (id, pal) => change(id, (g) => ({ sharedWith: g.sharedWith.filter((p) => p !== pal) })),
    deleteGoal: async (id) => write({ goals: (read().goals ?? []).filter((g) => g.id !== id) }),
    deleteAccount: async () => box.removeItem(key),
  };
}
