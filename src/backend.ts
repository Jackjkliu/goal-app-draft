import type { NudgeLimit } from './nudges.ts';
import type { GoalDay } from './days';
import type { Group, GroupInvite } from './groupRules.ts';
import type { GroupGoal, GroupGoalFields } from './groupGoalRules.ts';
import type { Crop } from './crop.ts';
import type { Reaction } from './rules.ts';
import type { Marks } from './order.ts';
import { mondayOf } from './weeks.ts';

export type Me = { username: string };
// A week is the Monday it starts on, as YYYY-MM-DD.
export type CheckIn = { week: string; text: string; met: boolean; next: string; photo?: Photo; reactions?: Record<string, Reaction>; at?: string };
// Saved check-ins point at their photo by path. The uri is a link that expires.
export type CheckInFields = Omit<CheckIn, 'photo' | 'reactions' | 'at'> & { photo?: string | null };
export type Photo = { path: string; uri: string };
// The full photo behind a cropped one, so it can be adjusted again. Only its owner has this.
export type PhotoEdit = { path: string; crop: Crop };
export type PhotoEdits = { avatar?: PhotoEdit; cover?: PhotoEdit };
export type Person = { name: string; avatar?: { uri: string }; cover?: { uri: string } };
export type Notice = {
  id: number;
  kind: 'nudge' | 'pal' | 'pal_request' | 'shared' | 'check_in' | 'group_invite' | 'group_join' | 'idea';
  actor: string;
  name: string;
  at: string;
  read: boolean;
  goal: string | null;
  title: string | null;
  group: string | null;
  groupName: string | null;
  message: string | null;
  quote: string | null;
  photo?: Photo;
  // The nudge it's about, and the first nudge it belongs with when it's a reply.
  nudge: string | null;
  thread: string | null;
};
// A nudge between you and a pal. The sender is one of you. A reply has the first nudge as its thread.
export type SentNudge = { id: string; thread: string | null; sender: string; at: string; message: string; quote: string; photo?: Photo };
// The tag and pin are only filled in for your own goals.
export type SharedGoal = Marks & {
  id: string;
  title: string;
  target: string;
  color: string;
  photo?: Photo;
  // False when the photo isn't darkened behind the text.
  fade?: boolean;
  mine: boolean;
  // Someone else's goal, shared with you and not only seen through a group.
  direct?: boolean;
  owner: string;
  ownerId: string;
  // Newest first, and only the ones this person may see.
  checkIns: CheckIn[];
  // Pal ids. Only filled in for your own goals.
  sharedWith: string[];
  // The day its owner wants to reach it by, as YYYY-MM-DD.
  finishBy?: string | null;
  // The day its owner likes to check in, 1 for Monday to 7 for Sunday, or null for any day.
  checkInDay?: number | null;
  // Whether pals are told it could use a nudge after a missed week.
  nudgeMe?: boolean;
  // Someone else's goal that you don't want updates about. They aren't told.
  muted?: boolean;
  // When it was made, shared with you or last switched between weekly and daily.
  since?: string;
  // Ticked off day by day, instead of a weekly check-in. Newest day first.
  daily?: boolean;
  days?: GoalDay[];
  // What it aimed for as the other kind, if it has been switched.
  otherTarget?: string;
  // Whether the owner asked for ideas, and the ones so far, oldest first.
  ideasOpen?: boolean;
  // Pals added later will see it too.
  allPals?: boolean;
  ideas?: { id: string; person: string; text: string; votes: string[]; liked: boolean }[];
};
// Who a link is from, and the group it opens if it's a group's link.
export type Invite = { from: string; group: { id: string; name: string; members: number; full: boolean } | null };
export type ChatMessage = { id: number; author: string; text: string; at: string };
export type ChatTurn = { role: 'user' | 'assistant'; content: string };
export type GoalFields = { title: string; target: string; color: string; photo?: string | null; finishBy?: string | null; daily?: boolean; fade?: boolean; checkInDay?: number | null; nudgeMe?: boolean };
// The photo is a saved file, or null for none.
export type GroupFields = { name: string; description: string; prize: string; color: string; photo: string | null; fade: boolean };
export type Home = {
  goals: SharedGoal[];
  pals: { id: string; name: string }[];
  // The weeks you checked in, including on goals you've since deleted.
  weeks: string[];
  // The same weeks, split by whether anyone else can see the goal.
  streaks: { shared: string[]; private: string[] };
  // How many weekly targets you've met, including on goals you've since deleted.
  reached: number;
  id: string;
  // People asking to be your pal, people you've asked, and people you've blocked.
  requests: { id: string; name: string }[];
  // Whether you've made a recovery code.
  recovery: boolean;
  asked: string[];
  blocked: { id: string; name: string }[];
  // Everyone you may see, by id: you, your pals and people in your groups.
  people: Record<string, Person>;
  // Your own full photos.
  edits: { avatar?: PhotoEdit & Photo; cover?: PhotoEdit & Photo };
  groups: Group[];
  groupInvites: GroupInvite[];
  groupGoals: GroupGoal[];
  // Newest first.
  notices: Notice[];
};

// Everything the signed-in screens need from a server.
export type Backend = {
  // Null until this device has joined with an invite.
  me(): Promise<Me | null>;
  // What a link is for, or null once it's used up, expired or turned off, or when it would change nothing.
  peek(token: string): Promise<Invite | null>;
  // Makes a new code and retires the old one. It can't be shown again later.
  recoveryCode(): Promise<string>;
  // Signs this device in to the account the code belongs to. False when there isn't one.
  recover(code: string): Promise<boolean>;
  // Counts the use, saves the name, and makes the pair pals or enters the group. Or does none of it.
  join(token: string, username: string, week: string): Promise<boolean>;
  // For someone who already joined.
  accept(token: string, week: string): Promise<boolean>;
  // A link for a whole group: 50 people within 7 days.
  createInvite(): Promise<string>;
  // The same kind of link, but it opens one group.
  createGroupLink(group: string): Promise<string>;
  // Turns off every link you've sent, or only the ones for a group. People who already joined stay.
  endInvites(group?: string): Promise<void>;
  // Oldest first: the newest 50, or the 50 before a message.
  groupChat(group: string, before?: number): Promise<ChatMessage[]>;
  // False when too many were sent in the last minute.
  sendToGroup(group: string, message: string): Promise<boolean>;
  deleteMessage(id: number): Promise<void>;
  home(): Promise<Home>;
  // Resolves to the new goal's id.
  addGoal(fields: GoalFields): Promise<string>;
  // Anything left out stays as it was.
  editGoal(goal: string, fields: Omit<GoalFields, 'target' | 'daily'> & { target?: string }): Promise<void>;
  // Between weekly and daily. All history stays, and it leaves the groups it was picked for.
  switchGoal(goal: string, daily: boolean, target: string): Promise<void>;
  // Replaces an earlier check-in for the same week.
  checkIn(goal: string, entry: CheckInFields): Promise<void>;
  share(goal: string, pal: string, fromWeek: string): Promise<void>;
  unshare(goal: string, pal: string): Promise<void>;
  // On shares with every pal, now and later. Off keeps the pals who already see it.
  shareWithAll(goal: string, yes: boolean, week: string): Promise<void>;
  // Both are permanent. Deleting something already gone counts as done.
  deleteGoal(goal: string): Promise<void>;
  deleteAccount(): Promise<void>;
  removePal(pal: string): Promise<void>;
  // For someone you share a group with. Asking back makes you pals.
  askPal(person: string): Promise<void>;
  answerPal(person: string, yes: boolean): Promise<void>;
  block(person: string): Promise<void>;
  unblock(person: string): Promise<void>;
  report(person: string, reason: string): Promise<void>;
  // For a goal shared straight with you. Groups use react below.
  reactToPal(goal: string, week: string, kind: Reaction | null): Promise<void>;
  askForIdeas(goal: string, open: boolean): Promise<void>;
  // False when you already have three ideas on this goal.
  suggestIdea(goal: string, text: string): Promise<boolean>;
  backIdea(idea: string, yes: boolean): Promise<void>;
  // For the goal's creator.
  likeIdea(idea: string, yes: boolean): Promise<void>;
  removeIdea(idea: string): Promise<void>;
  // The coach's next reply, or null once today's messages are used up.
  coach(goal: string | null, turns: ChatTurn[]): Promise<string | null>;
  // Resolves to the photo's path.
  addPhoto(photo: Blob): Promise<string>;
  // Clears files nothing points at anymore.
  dropPhotos(paths: string[]): Promise<void>;
  editProfile(fields: {
    username: string;
    avatar: string | null;
    cover: string | null;
    edits: PhotoEdits;
  }): Promise<void>;
  // False once this pal has had five from you in a day.
  nudge(pal: string, note: { message: string; quote: string; photo: string | null; answering?: string }): Promise<boolean>;
  // How many more this pal can get from you, and when the next one opens up if that's none.
  nudgesLeft(pal: string): Promise<NudgeLimit>;
  // Between you and this pal, both ways, newest first: the latest few with all their replies.
  nudges(pal: string, count: number): Promise<SentNudge[]>;
  tickDay(goal: string, day: string, yes: boolean): Promise<void>;
  // Shows a day to the pals who can see the goal. A null note hides it again.
  shareDay(goal: string, day: string, note: string | null): Promise<void>;
  // Marks one as read, or all of them.
  readNotices(id?: Notice['id']): Promise<void>;
  clearNotices(newest: number, keepNudges: boolean): Promise<void>;
  muteGoal(goal: string, yes: boolean): Promise<void>;
  // Your own tag and pin, for your goals and your groups' goals. Anything left out stays as it was.
  markGoal(goal: string, marks: Marks): Promise<void>;
  // The person who creates a group is its admin.
  createGroup(fields: GroupFields & { membersEdit: boolean }, week: string): Promise<string>;
  editGroup(group: string, fields: GroupFields): Promise<void>;
  // For the admin: whether everyone can edit the details.
  letMembersEdit(group: string, yes: boolean): Promise<void>;
  // Whether each member picks a daily goal. Off clears what they picked.
  letGroupDaily(group: string, yes: boolean): Promise<void>;
  setGroupDaily(group: string, goal: string | null, week: string): Promise<void>;
  inviteToGroup(group: string, pal: string): Promise<void>;
  answerGroup(group: string, yes: boolean, week: string): Promise<void>;
  leaveGroup(group: string): Promise<void>;
  // A goal the whole group does. Resolves to its id.
  addGroupGoal(group: string, daily: boolean, fields: GroupGoalFields): Promise<string>;
  editGroupGoal(goal: string, fields: GroupGoalFields): Promise<void>;
  deleteGroupGoal(goal: string): Promise<void>;
  // A date, or the Monday for a weekly goal.
  markGroupGoal(goal: string, day: string, yes: boolean): Promise<void>;
  setGroupGoal(group: string, goal: string | null, week: string): Promise<void>;
  react(group: string, owner: string, week: string, kind: Reaction | null): Promise<void>;
  vote(group: string, person: string, week: string): Promise<void>;
};

export type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const practice = { invite: 'practice', inviter: 'Mira Vale' };

// Stands in for the server until a real one exists. Stays in this browser tab.
export function practiceBackend(box: Box): Backend {
  const key = 'goal-app.practice.v1';
  type State = { me?: Me; used?: boolean; goals?: SharedGoal[]; weeks?: string[] };
  const read = (): State => JSON.parse(box.getItem(key) ?? '{}');
  const write = (patch: State) => box.setItem(key, JSON.stringify({ ...read(), ...patch }));
  const peek = async (token: string) =>
    token === practice.invite && !read().used ? { from: practice.inviter, group: null } : null;
  function change(id: string, update: (goal: SharedGoal) => Partial<SharedGoal>) {
    const { goals = [] } = read();
    write({ goals: goals.map((g) => (g.id === id ? { ...g, ...update(g) } : g)) });
  }
  // Groups, nudges and photos need other people, so practice mode leaves them out.
  const needsServer = async (): Promise<never> => {
    throw new Error('Not in practice mode');
  };
  return {
    recoveryCode: needsServer,
    askForIdeas: needsServer,
    suggestIdea: needsServer,
    backIdea: needsServer,
    likeIdea: needsServer,
    removeIdea: needsServer,
    coach: needsServer,
    recover: needsServer,
    removePal: needsServer,
    askPal: needsServer,
    answerPal: needsServer,
    block: needsServer,
    unblock: needsServer,
    report: needsServer,
    reactToPal: needsServer,
    addPhoto: needsServer,
    dropPhotos: async () => {},
    editProfile: async ({ username }) => write({ me: { username } }),
    nudge: needsServer,
    nudges: needsServer,
    nudgesLeft: needsServer,
    tickDay: async () => {},
    shareDay: async () => {},
    readNotices: async () => {},
    clearNotices: async () => {},
    muteGoal: needsServer,
    switchGoal: needsServer,
    markGoal: async (id, marks) => change(id, () => marks),
    createGroup: needsServer,
    editGroup: needsServer,
    letMembersEdit: needsServer,
    letGroupDaily: needsServer,
    setGroupDaily: needsServer,
    inviteToGroup: needsServer,
    answerGroup: needsServer,
    leaveGroup: needsServer,
    setGroupGoal: needsServer,
    react: needsServer,
    vote: needsServer,
    shareWithAll: needsServer,
    createGroupLink: needsServer,
    addGroupGoal: needsServer,
    editGroupGoal: needsServer,
    deleteGroupGoal: needsServer,
    markGroupGoal: needsServer,
    groupChat: needsServer,
    sendToGroup: needsServer,
    deleteMessage: needsServer,
    peek,
    me: async () => read().me ?? null,
    async join(token, username) {
      if (!(await peek(token))) return false;
      write({ me: { username }, used: true });
      return true;
    },
    async accept(token) {
      if (!(await peek(token))) return false;
      write({ used: true });
      return true;
    },
    endInvites: async () => {},
    createInvite: async () => 'sample-' + Math.random().toString(36).slice(2, 12),
    async home() {
      const { goals = [], used, weeks = [], me } = read();
      const shared = goals.filter((g) => g.sharedWith.length).flatMap((g) => g.checkIns.map((e) => e.week));
      const alone = goals.filter((g) => !g.sharedWith.length).flatMap((g) => g.checkIns.map((e) => e.week));
      const gone = weeks.filter((w) => !shared.includes(w) && !alone.includes(w));
      const streaks = { shared, private: [...alone, ...gone] };
      const reached = goals.flatMap((g) => g.checkIns).filter((e) => e.met).length;
      const rest = { reached, recovery: true, requests: [], asked: [], blocked: [], streaks, edits: {}, weeks, id: 'me', groups: [], groupInvites: [], groupGoals: [], notices: [] };
      const people: Home['people'] = { me: { name: me?.username ?? '' } };
      if (!used) return { ...rest, goals, pals: [], people };
      people.mira = { name: practice.inviter };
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
      return { ...rest, people, goals: [...goals, theirs], pals: [{ id: 'mira', name: practice.inviter }] };
    },
    async addGoal({ title, target, color, finishBy, checkInDay, nudgeMe }) {
      const { goals = [] } = read();
      const id = 'goal-' + Math.random().toString(36).slice(2, 10);
      const goal = { id, title, target, color, finishBy, checkInDay, nudgeMe, since: new Date().toISOString(), mine: true, owner: '', ownerId: 'me', checkIns: [], sharedWith: [] };
      write({ goals: [...goals, goal] });
      return id;
    },
    editGoal: async (id, { title, target, color, finishBy, checkInDay, nudgeMe }) =>
      change(id, (g) => ({
        title,
        target: target ?? g.target,
        color,
        finishBy: finishBy === undefined ? g.finishBy : finishBy,
        checkInDay: checkInDay === undefined ? g.checkInDay : checkInDay,
        nudgeMe: nudgeMe ?? g.nudgeMe,
      })),
    async checkIn(id, { photo: _, ...entry }) {
      change(id, (g) => {
        const at = g.checkIns.find((c) => c.week === entry.week)?.at ?? new Date().toISOString();
        return { checkIns: [{ ...entry, at }, ...g.checkIns.filter((c) => c.week !== entry.week)] };
      });
      write({ weeks: [...new Set([entry.week, ...(read().weeks ?? [])])] });
    },
    share: async (id, pal) => change(id, (g) => ({ sharedWith: [...g.sharedWith, pal] })),
    unshare: async (id, pal) => change(id, (g) => ({ sharedWith: g.sharedWith.filter((p) => p !== pal) })),
    deleteGoal: async (id) => write({ goals: (read().goals ?? []).filter((g) => g.id !== id) }),
    deleteAccount: async () => box.removeItem(key),
  };
}
