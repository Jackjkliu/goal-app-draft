import { createClient, type SupabaseClientOptions } from '@supabase/supabase-js';
import type { Backend, Home, Notice, Photo, PhotoEdit, PhotoEdits, SentNudge } from './backend.ts';
import type { NudgeLimit } from './nudges.ts';

// This key ships inside the app, so it must be the one the database rules apply to.
// The database keeps a photo's file name. The app needs a link to it.
type Saved<T> = Omit<T, 'photo'> & { photo: string | null };

export function isPublicKey(key: string) {
  if (key.startsWith('sb_publishable_')) return true;
  try {
    return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon';
  } catch {
    return false;
  }
}

// Like crypto.randomUUID, which is missing when a phone opens the preview over plain http.
const later = (a?: string, b?: string | null) => (a && b && Date.parse(b) > Date.parse(a) ? b : a);

function randomId() {
  const hex = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0'));
  return hex.join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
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
  // Photo links last an hour. Reusing them keeps pictures from reloading on every check.
  const links = new Map<string, { uri: string; until: number }>();
  async function photoLinks(paths: (string | null)[]) {
    const now = Date.now();
    const missing = [...new Set(paths)].filter((p): p is string => !!p && !((links.get(p)?.until ?? 0) > now));
    if (missing.length) {
      const { data } = await db.storage.from('photos').createSignedUrls(missing, 3600);
      for (const { path, signedUrl } of data ?? [])
        if (path && signedUrl) links.set(path, { uri: signedUrl, until: now + 50 * 60_000 });
    }
    // A photo that can't be opened right now still keeps its place.
    return (path: string | null): Photo | undefined =>
      path ? { path, uri: links.get(path)?.uri ?? '' } : undefined;
  }
  async function call(name: string, args?: object) {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  }
  return {
    async me() {
      const who = await user();
      if (!who) return null;
      const { data, error } = await db.from('profiles').select('username').eq('id', who.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async join(token, username, week) {
      // A retry reuses the account an interrupted attempt already made.
      if (!(await user())) {
        // require_invite reads this before allowing a new account.
        const { error } = await db.auth.signInAnonymously({ options: { data: { invite: token } } });
        if (error?.status === 403) return false;
        if (error) throw error;
      }
      let { error } = await db.rpc('join_with_invite', { token, name: username, week });
      // This browser still held the sign-in of a deleted account, so start a new one.
      if (error?.code === '23503') {
        await db.auth.signOut({ scope: 'local' });
        const fresh = await db.auth.signInAnonymously({ options: { data: { invite: token } } });
        if (fresh.error) throw fresh.error;
        ({ error } = await db.rpc('join_with_invite', { token, name: username, week }));
      }
      // P0001 means the invite is used up. 23505 means this person already joined.
      if (error && error.code !== 'P0001' && error.code !== '23505') throw error;
      return !error;
    },
    recoveryCode: () => call('create_recovery_code'),
    async recover(code) {
      const { data, error } = await db.functions.invoke('recover', { body: { code } });
      if (error?.context?.status === 404) return false;
      if (error) throw error;
      const { error: failed } = await db.auth.verifyOtp({ token_hash: data.token, type: 'magiclink' });
      if (failed) throw failed;
      return true;
    },
    peek: (token) => call('peek_link', { token }),
    async accept(token, week) {
      const { error } = await db.rpc('accept_invite', { token, week });
      // P0001 is the function's own "no longer valid" answer.
      if (error && error.code !== 'P0001') throw error;
      return !error;
    },
    async createInvite() {
      const { data, error } = await db.rpc('create_invite');
      if (error) throw error;
      return data;
    },
    addGroupGoal: (target, daily, { target: aim, finishBy, ...fields }) =>
      call('create_group_goal', { target, daily, aim, finish_by: finishBy, ...fields }),
    editGroupGoal: (goal, { target: aim, finishBy, ...fields }) =>
      call('edit_group_goal', { goal, aim, finish_by: finishBy, ...fields }),
    deleteGroupGoal: (goal) => call('delete_group_goal', { goal }),
    markGroupGoal: (goal, day, yes) => call('mark_group_goal', { goal, day, yes }),
    createGroupLink: (target) => call('create_group_link', { target }),
    async endInvites(group) {
      // Row security limits this to your own. The filter is there because deletes need one.
      const gone = db.from('invites').delete();
      const { error } = await (group ? gone.eq('group_id', group) : gone.not('inviter', 'is', null));
      if (error) throw error;
    },
    groupChat: (target, before) => call('group_chat', { target, ...(before && { before }) }),
    async sendToGroup(target, message) {
      const { error } = await db.rpc('send_group_message', { target, message });
      if (error && error.code !== 'P0002') throw error;
      return !error;
    },
    async deleteMessage(id) {
      const { error } = await db.from('group_messages').delete().eq('id', id);
      if (error) throw error;
    },
    async home() {
      const who = await user();
      if (!who) throw new Error('Not signed in');
      // Row security decides what comes back: your own rows and what pals share.
      const [goals, people, weeks, pals, social, notices, kept, known, codes, together, mutes, organized] = await Promise.all([
        db
          .from('goals')
          .select('id, title, target, color, photo, owner, entries(week_start, created_at, text, met, next, photo, entry_reactions(person, kind)), goal_shares(pal, shared_at), created_at, check_in_day, nudge_me, finish_by, photo_fade, daily, switched_at, other_target, goal_days(day, note, shared, run), ideas_open, all_pals, goal_ideas(id, person, text, liked, created_at, idea_votes(person))')
          .order('created_at'),
        db.from('profiles').select('id, username, avatar, cover').order('username'),
        db.from('active_weeks').select('week_start, was_shared, was_private, reached').order('week_start', { ascending: false }),
        db.from('pals').select('a, b'),
        call('my_groups') as Promise<{
          groups: Saved<Home['groups'][number]>[];
          invites: Saved<Home['groupInvites'][number]>[];
        }>,
        call('my_notices') as Promise<(Omit<Notice, 'photo'> & { photo: string | null })[]>,
        db.from('photo_edits').select('edits'),
        call('my_people') as Promise<Pick<Home, 'requests' | 'asked' | 'blocked'>>,
        db.from('recovery_codes').select('created_at'),
        call('my_group_goals') as Promise<Saved<Home['groupGoals'][number]>[]>,
        db.from('goal_mutes').select('goal_id'),
        db.from('goal_marks').select('goal_id, group_goal_id, tag, pinned'),
      ]);
      if (goals.error) throw goals.error;
      if (people.error) throw people.error;
      if (weeks.error) throw weeks.error;
      if (pals.error) throw pals.error;
      if (kept.error) throw kept.error;
      if (codes.error) throw codes.error;
      if (mutes.error) throw mutes.error;
      if (organized.error) throw organized.error;
      const marks = new Map(
        organized.data.map((m) => [m.goal_id ?? m.group_goal_id, { tag: m.tag as string, pinned: m.pinned as boolean }]),
      );
      const muted = new Set(mutes.data.map((m) => m.goal_id));
      const edits: PhotoEdits = kept.data[0]?.edits ?? {};
      const palIds = new Set(pals.data.map((p) => (p.a === who.id ? p.b : p.a)));
      const photo = await photoLinks([
        ...goals.data.flatMap((g) => [g.photo, ...g.entries.map((e) => e.photo)]),
        ...people.data.flatMap((p) => [p.avatar, p.cover]),
        ...notices.map((n) => n.photo),
        ...[...social.groups, ...social.invites, ...together].map((g) => g.photo),
        edits.avatar?.path ?? null,
        edits.cover?.path ?? null,
      ]);
      const full = (edit?: PhotoEdit) => edit && { ...edit, ...photo(edit.path)! };
      const names = new Map(people.data.map((p) => [p.id, p.username as string]));
      // A goal counts as shared once a pal or a group can see it.
      const inGroup = new Set(
        social.groups.flatMap((g) => g.members.filter((m) => m.id === who.id).map((m) => m.goal)),
      );
      const own = goals.data.filter((g) => g.owner === who.id);
      const weeksOf = (shared: boolean) => [
        ...own
          .filter((g) => shared === (g.goal_shares.length > 0 || inGroup.has(g.id)))
          .flatMap((g) => g.entries.map((e) => e.week_start as string)),
        // Weeks from goals that have been deleted.
        ...weeks.data.filter((w) => (shared ? w.was_shared : w.was_private)).map((w) => w.week_start as string),
      ];
      return {
        ...known,
        recovery: codes.data.length > 0,
        streaks: { shared: weeksOf(true), private: weeksOf(false) },
        weeks: weeks.data.map((w) => w.week_start),
        reached:
          own.flatMap((g) => g.entries).filter((e) => e.met).length +
          weeks.data.reduce((sum, w) => sum + (w.reached ?? 0), 0),
        id: who.id,
        people: Object.fromEntries(
          people.data.map((p) => [p.id, { name: p.username, avatar: photo(p.avatar), cover: photo(p.cover) }]),
        ),
        edits: { avatar: full(edits.avatar), cover: full(edits.cover) },
        groups: social.groups.map((g) => ({ ...g, photo: photo(g.photo) })),
        groupInvites: social.invites.map((g) => ({ ...g, photo: photo(g.photo) })),
        groupGoals: together.map((g) => ({ ...g, ...marks.get(g.id), photo: photo(g.photo) })),
        notices: notices.map((n) => ({ ...n, photo: photo(n.photo) })),
        pals: people.data.filter((p) => palIds.has(p.id)).map((p) => ({ id: p.id, name: p.username })),
        goals: goals.data.map((g) => ({
          id: g.id,
          title: g.title,
          target: g.target,
          color: g.color,
          photo: photo(g.photo),
          fade: g.photo_fade,
          mine: g.owner === who.id,
          direct: g.owner !== who.id && g.goal_shares.some((share) => share.pal === who.id),
          owner: names.get(g.owner) ?? '',
          ownerId: g.owner,
          checkIns: g.entries
            .map((e) => ({
              week: e.week_start,
              at: e.created_at,
              text: e.text,
              met: e.met,
              next: e.next,
              photo: photo(e.photo),
              reactions: Object.fromEntries(e.entry_reactions.map((r) => [r.person, r.kind])),
            }))
            .sort((a, b) => b.week.localeCompare(a.week)),
          sharedWith: g.owner === who.id ? g.goal_shares.map((share) => share.pal) : [],
          finishBy: g.finish_by,
          checkInDay: g.check_in_day,
          nudgeMe: g.nudge_me,
          muted: muted.has(g.id),
          ...marks.get(g.id),
          // A pal can't see earlier check-ins, so for them it starts at the sharing.
          since: later(g.owner === who.id ? g.created_at : g.goal_shares.find((share) => share.pal === who.id)?.shared_at, g.switched_at),
          daily: g.daily,
          otherTarget: g.other_target,
          days: [...g.goal_days].sort((a, b) => b.day.localeCompare(a.day)),
          ideasOpen: g.ideas_open,
          allPals: g.all_pals,
          ideas: [...g.goal_ideas]
            .sort((a, b) => a.created_at.localeCompare(b.created_at))
            .map(({ id, person, text, liked, idea_votes }) => ({ id, person, text, liked, votes: idea_votes.map((v) => v.person) })),
        })),
      };
    },
    async addGoal({ finishBy, fade, checkInDay, nudgeMe, ...fields }) {
      const id = randomId();
      const { error } = await db.from('goals').insert({
        id,
        ...fields,
        finish_by: finishBy,
        photo_fade: fade,
        check_in_day: checkInDay,
        nudge_me: nudgeMe,
      });
      if (error) throw error;
      return id;
    },
    // Anything undefined stays as it was.
    async editGoal(goal, { finishBy, fade, checkInDay, nudgeMe, ...fields }) {
      const { error } = await db
        .from('goals')
        .update({ ...fields, finish_by: finishBy, photo_fade: fade, check_in_day: checkInDay, nudge_me: nudgeMe })
        .eq('id', goal);
      if (error) throw error;
    },
    switchGoal: (goal, daily, target) => call('switch_goal', { goal, to_daily: daily, aim: target }),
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
    shareWithAll: (goal, yes, week) => call('share_with_all', { goal, yes, week }),
    async unshare(goal, pal) {
      const { error } = await db.from('goal_shares').delete().eq('goal_id', goal).eq('pal', pal);
      if (error) throw error;
    },
    async deleteGoal(goal) {
      const { error } = await db.from('goals').delete().eq('id', goal);
      if (error) throw error;
    },
    async deleteAccount() {
      const who = await user();
      // Files aren't part of the database, so they don't go with the account.
      for (let more = !!who; more && who; ) {
        const { data, error } = await db.storage.from('photos').list(who.id, { limit: 100 });
        if (error) throw error;
        more = data.length > 0;
        if (!more) break;
        const gone = await db.storage.from('photos').remove(data.map((f) => who.id + '/' + f.name));
        if (gone.error) throw gone.error;
        // Nothing removed means trying again would never end.
        if (!gone.data.length) throw new Error('Photos could not be deleted');
      }
      const { error } = await db.rpc('delete_account');
      if (error) throw error;
      // The account is gone either way, so a failure here isn't worth reporting.
      await db.auth.signOut({ scope: 'local' });
    },
    async muteGoal(goal, yes) {
      const { error } = yes
        ? await db.from('goal_mutes').insert({ goal_id: goal })
        : await db.from('goal_mutes').delete().eq('goal_id', goal);
      if (error && error.code !== '23505') throw error;
    },
    markGoal: (goal, { tag, pinned }) => call('mark_goal', { goal, words: tag, pin: pinned }),
    async askForIdeas(goal, open) {
      const { error } = await db.from('goals').update({ ideas_open: open }).eq('id', goal);
      if (error) throw error;
    },
    async suggestIdea(goal, words) {
      const { error } = await db.rpc('suggest_idea', { goal, words });
      if (error && error.code !== 'P0002') throw error;
      return !error;
    },
    likeIdea: (idea, yes) => call('like_idea', { idea, yes }),
    backIdea: (idea, yes) => call('back_idea', { idea, yes }),
    async removeIdea(idea) {
      const { error } = await db.from('goal_ideas').delete().eq('id', idea);
      if (error) throw error;
    },
    async coach(goal, messages) {
      const { data, error } = await db.functions.invoke('coach', { body: { goal, messages } });
      if (error?.context?.status === 429) return null;
      if (error) throw error;
      return data.text;
    },
    askPal: (other) => call('ask_pal', { other }),
    answerPal: (other, yes) => call('answer_pal_request', { other, yes }),
    block: (other) => call('block_person', { other }),
    unblock: (other) => call('unblock_person', { other }),
    report: (about, reason) => call('report_person', { about, reason }),
    reactToPal: (goal, week, kind) => call('react_to_check_in', { goal, week, kind }),
    async removePal(pal) {
      const { error } = await db.from('pals').delete().or(`a.eq.${pal},b.eq.${pal}`);
      if (error) throw error;
    },
    async addPhoto(photo) {
      const who = await user();
      if (!who) throw new Error('Not signed in');
      const path = who.id + '/' + randomId() + '.jpg';
      const { error } = await db.storage.from('photos').upload(path, photo, { contentType: 'image/jpeg' });
      if (error) throw error;
      return path;
    },
    async dropPhotos(paths) {
      // Best effort: a leftover file is private, and goes with the account.
      if (paths.length) await db.storage.from('photos').remove(paths).catch(() => {});
    },
    editProfile: ({ username, avatar, cover, edits }) =>
      call('save_profile', { name: username, avatar, cover, edits }),
    async nudge(pal, note) {
      const { error } = await db.rpc('send_nudge', { pal, ...note });
      if (error?.code === 'P0002') return false;
      if (error) throw error;
      return true;
    },
    nudgesLeft: (pal) => call('nudges_left', { pal }) as Promise<NudgeLimit>,
    async nudges(pal, count) {
      const list = (await call('nudge_history', { pal, many: count })) as (Omit<SentNudge, 'photo'> & { photo: string | null })[];
      const photo = await photoLinks(list.map((n) => n.photo));
      return list.map((n) => ({ ...n, photo: photo(n.photo) }));
    },
    async tickDay(goal, day, yes) {
      const days = db.from('goal_days');
      const { error } = await (yes
        ? days.insert({ goal_id: goal, day })
        : days.delete().eq('goal_id', goal).eq('day', day));
      // Already ticked, perhaps on another phone.
      if (error && error.code !== '23505') throw error;
    },
    async shareDay(goal, day, note) {
      const { error } = await db
        .from('goal_days')
        .update({ shared: note !== null, note: note ?? '' })
        .eq('goal_id', goal)
        .eq('day', day);
      if (error) throw error;
    },
    async readNotices(id) {
      const change = db.from('notices').update({ read: true });
      const { error } = await (id === undefined ? change.eq('read', false) : change.eq('id', id));
      if (error) throw error;
    },
    clearNotices: (newest, keep_nudges) => call('clear_notices', { newest, keep_nudges }),
    createGroup: ({ membersEdit, ...fields }, week) =>
      call('create_group', { ...fields, members_edit: membersEdit, week }),
    letGroupDaily: (target, yes) => call('let_group_daily', { target, yes }),
    setGroupDaily: (target, goal, week) => call('set_group_daily', { target, goal, week }),
    letMembersEdit: (target, yes) => call('let_members_edit', { target, yes }),
    editGroup: (target, { photo, ...fields }) => call('edit_group', { target, ...fields, photo: photo ?? '' }),
    inviteToGroup: (target, pal) => call('invite_to_group', { target, pal }),
    answerGroup: (target, yes, week) => call('answer_group_invite', { target, yes, week }),
    leaveGroup: (target) => call('leave_group', { target }),
    setGroupGoal: (target, goal, week) => call('set_group_goal', { target, goal, week }),
    react: (target, owner, week, kind) => call('react_in_group', { target, owner, week, kind }),
    vote: (target, candidate, week) => call('vote_in_group', { target, candidate, week }),
  };
}
