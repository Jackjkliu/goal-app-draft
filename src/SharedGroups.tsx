import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import type { GroupFields, Home } from './backend';
import { Artwork, Icon } from './Artwork';
import {
  active,
  candidates,
  isValidated,
  leaders,
  responses,
  standings,
  type Group,
} from './groupRules';
import type { Goal, PhotoSource } from './data';
import { OnPhoto } from './Artwork';
import { Backdrop, CardLook, useBackground } from './GoalLook';
import { ReactionButton } from './Groups';
import { cleanName, nameProblem } from './joinRules';
import { Switcher } from './NetworkUI';
import type { Reaction } from './rules';
import { Face, Who } from './SharedPeople';
import { cardColor, inkOn, isGoalColor, photo as shade, radius, space as s, usePalette } from './theme';
import { Button, Field, Label, Page, Pressable, ui } from './ui';
import { weekLabel, weeksAgo } from './weeks';

type Base = { home: Home; week: string };
const nameOf = (home: Home, id: string) => (id === home.id ? 'You' : (home.people[id]?.name ?? 'Someone'));
const personOf = (home: Home, id: string) => home.people[id] ?? { name: '?' };
const summary = (group: Group, week: string) => {
  const ids = active(group).map((m) => m.id);
  const done = group.marks.filter((k) => k.week === week && ids.includes(k.person)).length;
  return done + ' of ' + ids.length + ' checked in this week';
};

function Board({ home, week, group }: Base & { group: Group }) {
  const c = usePalette();
  const all = standings(group, week);
  const max = Math.max(1, all[0]?.points ?? 1);
  const inks = [c.text, c.success, c.ember];
  return (
    <View style={ui.tight}>
      <View style={ui.wrap}>
        {['Check-in', 'Target validated', 'Vote win'].map((label, i) => (
          <View key={label} style={ui.row}>
            <View style={{ width: 10, height: 6, borderRadius: 3, backgroundColor: inks[i] }} />
            <Label kind="label">{label}</Label>
          </View>
        ))}
      </View>
      {all.map(({ id, rank, points, segments }) => (
        <View
          key={id}
          style={{
            gap: s.sm,
            padding: s.md,
            borderRadius: radius.input,
            backgroundColor: id === home.id ? c.raised : c.surface,
          }}
        >
          <View style={ui.row}>
            <View style={{ minWidth: 20 }}>
              <Label color={c.muted}>{rank}</Label>
            </View>
            <Who home={home} id={id} n={32} />
            <Label kind="heading">{points}</Label>
          </View>
          <View
              accessible
              accessibilityLabel={`${segments[0]} check-in points, ${segments[1]} target points, ${segments[2]} vote points`}
              style={{ flexDirection: 'row', height: 5, borderRadius: 3, overflow: 'hidden', marginLeft: 28 }}
            >
              {segments.map((amount, i) => (
                <View key={i} style={{ width: `${(amount / max) * 100}%`, backgroundColor: inks[i] }} />
              ))}
            </View>
        </View>
      ))}
    </View>
  );
}

// The colored or photo part of a group. Kept short so several fit on a screen.
function Banner({ group, children }: { group: Pick<Group, 'color' | 'photo' | 'fade'>; children: (ink: string) => ReactNode }) {
  const card = cardColor(group.color);
  const picture = group.photo?.uri ? group.photo : undefined;
  return (
    <View
      style={{
        borderRadius: radius.card,
        overflow: 'hidden',
        backgroundColor: card,
        padding: s.side,
        gap: s.sm,
        minHeight: 112,
        justifyContent: 'space-between',
      }}
    >
      {picture && <Backdrop picture={picture} even fade={group.fade} />}
      <OnPhoto.Provider value={!!picture && group.fade === false}>
        {children(picture ? shade.ink : inkOn(card))}
      </OnPhoto.Provider>
    </View>
  );
}
// The ring keeps a letter visible when its color matches the card.
function Faces({ home, group, ring }: { home: Home; group: Group; ring: string }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {active(group)
        .slice(0, 5)
        .map((m, i) => (
          <View
            key={m.id}
            style={{ marginLeft: i ? -8 : 0, borderWidth: 1.5, borderColor: ring, borderRadius: radius.pill }}
          >
            <OnPhoto.Provider value={false}>
              <Face person={personOf(home, m.id)} n={28} />
            </OnPhoto.Provider>
          </View>
        ))}
    </View>
  );
}
// Such as "You’re 2nd".
function place(group: Group, week: string, me: string) {
  const row = standings(group, week).find((r) => r.id === me);
  if (!row) return '';
  const { rank } = row;
  const teen = rank % 100 > 10 && rank % 100 < 14;
  return 'You’re ' + rank + ((!teen && ['th', 'st', 'nd', 'rd'][rank % 10]) || 'th');
}

export function GroupList({
  home,
  week,
  busy,
  open,
  answer,
  create,
}: Base & {
  busy: boolean;
  open: (id: string) => void;
  answer: (id: string, yes: boolean) => void;
  create: () => void;
}) {
  const c = usePalette();
  return (
    <View style={ui.block}>
      {home.groupInvites.map((g) => (
        <View key={g.id} style={[ui.panel, { backgroundColor: c.surface }]}>
          <Banner group={g}>
            {(ink) => (
              <>
                <Label kind="title" color={ink}>
                  {g.name}
                </Label>
                {!!g.description && <Label color={ink}>{g.description}</Label>}
              </>
            )}
          </Banner>
          <Label color={c.muted}>
            {g.from} invited you. {g.members} {g.members === 1 ? 'member' : 'members'} so far. Everyone in the
            group will see your name and picture.
          </Label>
          <View style={ui.wrap}>
            <Button primary label={'Join ' + g.name} disabled={busy} onPress={() => answer(g.id, true)} />
            <Button label="No thanks" disabled={busy} onPress={() => answer(g.id, false)} />
          </View>
        </View>
      ))}
      {!home.groups.length && !home.groupInvites.length && (
        <Label color={c.muted}>
          Start a group to compete with your pals. Everyone picks one goal, earns points for checking in, and
          votes for the week’s best.
        </Label>
      )}
      {home.groups.map((g) => (
        <Pressable
          key={g.id}
          accessibilityRole="button"
          accessibilityLabel={'Open ' + g.name}
          onPress={() => open(g.id)}
        >
          <Banner group={g}>
            {(ink) => (
              <>
                <View style={ui.row}>
                  <View style={ui.fill}>
                    <Label kind="title" lines={2} color={ink}>
                      {g.name}
                    </Label>
                  </View>
                  <Icon name="right" color={ink} />
                </View>
                {!!g.description && (
                  <Label lines={1} color={ink}>
                    {g.description}
                  </Label>
                )}
                <View style={ui.row}>
                  <Faces home={home} group={g} ring={ink} />
                  <View style={ui.fill}>
                    <Label kind="label" color={ink}>
                      {[summary(g, week), active(g).length > 1 && place(g, week, home.id)].filter(Boolean).join(' · ')}
                    </Label>
                  </View>
                </View>
              </>
            )}
          </Banner>
        </Pressable>
      ))}
      <Button primary={!home.groups.length} icon="add" label="New group" onPress={create} />
    </View>
  );
}

export function GroupForm({
  group,
  color: first,
  busy,
  notice,
  back,
  save,
}: {
  group?: Group;
  // The color a new group starts with.
  color: Goal['color'];
  busy: boolean;
  notice: ReactNode;
  back: () => void;
  save: (fields: Omit<GroupFields, 'photo'>, photo?: PhotoSource) => void;
}) {
  const [text, setText] = useState(group?.name ?? '');
  const [description, setDescription] = useState(group?.description ?? '');
  const [color, setColor] = useState<Goal['color']>(group && isGoalColor(group.color) ? group.color : first);
  const background = useBackground(group?.photo, 'group', group?.fade);
  const [prize, setPrize] = useState(group?.prize ?? '');
  const name = cleanName(text);
  const problem = name ? nameProblem(name) : null;
  if (background.cropping) return background.cropping;
  return (
    <Page title={group ? 'Edit group' : 'New group'} back={back}>
      <Field label="Group name" placeholder="Sunday Club" value={text} set={setText} max={60} multi={false} />
      {problem && (
        <View accessibilityRole="alert">
          <Label>{problem}</Label>
        </View>
      )}
      <Field
        label="Group description (optional)"
        placeholder="Ex. We keep each other moving every week"
        value={description}
        set={setDescription}
        max={300}
      />
      <Field
        label="Prize (optional)"
        placeholder="Ex. The winner picks our next brunch spot"
        value={prize}
        set={setPrize}
        max={300}
      />
      <CardLook title={name} empty="Your group" color={color} setColor={setColor} background={background} />
      {notice}
      <Button
        primary
        label={group ? 'Save group' : 'Create group'}
        disabled={busy || !name || !!problem}
        onPress={() => save({ name, description: description.trim(), prize: prize.trim(), color, fade: background.fade }, background.photo)}
      />
    </Page>
  );
}

export type GroupActions = {
  react: (owner: string, week: string, kind: Reaction | null) => void;
  vote: (person: string) => void;
  choose: () => void;
  settings: () => void;
};
export function GroupPage({
  home,
  week,
  group,
  busy,
  notice,
  back,
  react,
  vote,
  choose,
  settings,
  tab,
  select,
}: Base & GroupActions & {
  tab: string;
  select: (tab: string) => void; group: Group; busy: boolean; notice: ReactNode; back: () => void }) {
  const [archive, showArchive] = useState(false);
  const c = usePalette();
  const people = active(group);
  const pair = people.length < 3;
  const mine = home.goals.find((g) => g.id === people.find((m) => m.id === home.id)?.goal);
  // A mark without a matching check-in is one that's no longer shown to the group.
  const posts = group.marks
    .flatMap((mark) => {
      const goal = home.goals.find((g) => g.id === mark.goal);
      const shown = people.some((m) => m.id === mark.person && m.goal === mark.goal);
      const entry = shown && goal?.checkIns.find((e) => e.week === mark.week);
      return goal && entry ? [{ mark, goal, entry }] : [];
    })
    .sort((a, b) => b.mark.week.localeCompare(a.mark.week));
  const recent = posts.filter((p) => weeksAgo(p.mark.week, week) < 2);
  const older = posts.filter((p) => weeksAgo(p.mark.week, week) >= 2);

  function Post({ mark, goal, entry }: (typeof posts)[number]) {
    const all = responses(group, mark.person, mark.week);
    const ups = Object.values(all).filter((kind) => kind === 'upvote').length;
    const total = Object.keys(all).length;
    const own = all[home.id];
    const confirmed = isValidated(group, mark);
    return (
      <View style={[ui.panel, { backgroundColor: c.surface }]}>
        <View style={ui.row}>
          <Who home={home} id={mark.person} n={40} />
          <Label color={c.muted} kind="label">
            {weekLabel(mark.week, week)}
          </Label>
        </View>
        <Label kind="heading">{goal.title}</Label>
        {entry.photo?.uri && (
          <View style={ui.picture}>
            <Artwork picture={entry.photo} />
          </View>
        )}
        <Label>{entry.text}</Label>
        <Label color={confirmed ? c.success : c.muted} kind="label">
          {confirmed
            ? 'Target validated'
            : mark.met
              ? 'Target met · awaiting validation'
              : 'Target in progress'}
        </Label>
        {mark.person === home.id ? (
          total > 0 && (
            <Label kind="label" color={c.muted}>
              {ups} {ups === 1 ? 'upvote' : 'upvotes'} · {total - ups} asked for more proof
            </Label>
          )
        ) : weeksAgo(mark.week, week) < 2 ? (
          <View style={ui.wrap}>
            {(['upvote', 'needs more proof'] as const).map((kind) => (
              <ReactionButton
                key={kind}
                label={kind === 'upvote' ? 'Upvote · ' + ups : 'Needs more proof · ' + (total - ups)}
                active={own === kind}
                press={() => react(mark.person, mark.week, own === kind ? null : kind)}
              />
            ))}
          </View>
        ) : null}
      </View>
    );
  }
  const list = (items: typeof posts) =>
    items.map((p) => <Post key={p.mark.person + p.mark.week} {...p} />);

  if (archive)
    return (
      <Page key="archive" title="Archive" back={() => showArchive(false)}>
        <Label kind="title">{group.name}</Label>
        {list(older)}
      </Page>
    );
  const choices = candidates(group, home.id, week);
  const myVote = group.myVotes.find((v) => v.week === week)?.person;
  const ahead = leaders(group, week);
  return (
    <Page
      title={group.name}
      back={back}
      action={<Button compact icon="settings" label="Group settings" onPress={settings} />}
      controls={
        <Switcher
          options={pair ? ['Feed', 'Leaderboard'] : ['Feed', 'Vote', 'Leaderboard']}
          value={tab}
          select={select}
        />
      }
      scrollKey={tab}
    >
      {notice}
      <Banner group={group}>
        {(ink) => (
          <>
            <Label color={ink}>{group.description || summary(group, week)}</Label>
            <Faces home={home} group={group} ring={ink} />
          </>
        )}
      </Banner>
      {tab === 'Feed' && (
        <>
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label color={c.muted} kind="label">
              Your goal in this group
            </Label>
            <Label kind={mine ? 'heading' : 'body'}>
              {mine ? mine.title : 'Pick a goal so your check-ins count here.'}
            </Label>
            <Button primary={!mine} label={mine ? 'Change goal' : 'Pick a goal'} onPress={choose} />
          </View>
          {people.length === 1 && (
            <Label color={c.muted}>It’s just you so far. Add pals from the settings icon at the top.</Label>
          )}
          <View style={ui.block}>
            <View style={ui.tight}>
              <Label kind="heading">{summary(group, week)}</Label>
              <View style={ui.wrap}>
                {group.marks
                  .filter((k) => k.week === week && people.some((m) => m.id === k.person))
                  .map((k) => (
                    <Who key={k.person} home={home} id={k.person} n={26} fill={false} />
                  ))}
              </View>
            </View>
            <Label color={c.muted} kind="label">
              {pair
                ? 'One upvote validates a target. Voting starts at three members.'
                : 'A target needs at least two responses, and half must be upvotes.'}{' '}
              Asking for proof never costs points.
            </Label>
            {list(recent)}
            {older.length > 0 && <Button label="View archive" onPress={() => showArchive(true)} />}
          </View>
        </>
      )}
      {tab === 'Vote' && (
        <View style={ui.block}>
          <Label kind="title">Weekly vote</Label>
          <Label color={c.muted}>
            Which check-in stood out? Pick one. You can change your vote this week. Only totals are shown.
          </Label>
          {!choices.length && <Label>Nobody else has checked in yet this week.</Label>}
          {choices.map((person) => {
            const post = posts.find((p) => p.mark.person === person && p.mark.week === week);
            const count = group.votes.find((v) => v.week === week && v.person === person)?.votes ?? 0;
            const chosen = myVote === person;
            return (
              <View key={person} style={[ui.panel, { backgroundColor: c.surface }]}>
                <View style={ui.row}>
                  <Who home={home} id={person} n={36} />
                  <Label kind="heading">{count}</Label>
                </View>
                {post && <Label>{post.entry.text}</Label>}
                <Button
                  icon={chosen ? 'check' : undefined}
                  label={chosen ? 'Your vote' : 'Vote for ' + nameOf(home, person)}
                  selected={chosen}
                  disabled={busy}
                  onPress={() => vote(person)}
                />
              </View>
            );
          })}
          {ahead.length > 0 && (
            <Label>
              {ahead.length > 1 ? 'Tied for first · ' : 'Leading · '}
              {ahead.map((id) => nameOf(home, id)).join(', ')}
            </Label>
          )}
          <Label color={c.muted}>Each winner earns 5 points when the week ends, including ties.</Label>
        </View>
      )}
      {tab === 'Leaderboard' && (
        <View style={ui.block}>
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label color={c.muted} kind="label">
              Group prize
            </Label>
            <Label>{group.prize || 'No prize yet. Anyone in the group can add one in settings.'}</Label>
          </View>
          <Label kind="label" color={c.muted}>
            10 points for a check-in, 20 for a validated target, 5 for winning the vote.
          </Label>
          <Board home={home} week={week} group={group} />
        </View>
      )}
    </Page>
  );
}

export function GroupSettings({
  home,
  group,
  busy,
  notice,
  back,
  invite,
  edit,
  leave,
}: {
  home: Home;
  group: Group;
  busy: boolean;
  notice: ReactNode;
  back: () => void;
  invite: (pal: string) => void;
  edit: () => void;
  leave: () => void;
}) {
  const c = usePalette();
  const [leaving, ask] = useState(false);
  const inside = active(group).map((m) => m.id);
  const others = home.pals.filter((p) => !inside.includes(p.id));
  if (leaving)
    return (
      <Page key="leave" title="Leave group" back={() => ask(false)}>
        <Label kind="title">Are you sure?</Label>
        <Label>
          {inside.length === 1
            ? 'You’re the last member, so “' + group.name + '” and its points will be deleted for good.'
            : 'You’ll drop off the leaderboard of “' + group.name + '”, and the group won’t see your goal anymore. Someone inside would need to invite you back.'}
        </Label>
        {notice}
        <Button primary label="Stay" disabled={busy} onPress={() => ask(false)} />
        <Button label="Leave group" disabled={busy} onPress={leave} />
      </Page>
    );
  return (
    <Page key="settings" title={group.name} back={back}>
      {notice}
      <View style={ui.block}>
        <Label kind="heading">Members · {inside.length}</Label>
        {inside.map((id) => (
          <Who key={id} home={home} id={id} />
        ))}
      </View>
      <View style={ui.block}>
        <Label kind="heading">Add pals</Label>
        <Label color={c.muted}>
          {others.length
            ? 'They’ll get an invite in the app and can say no.'
            : home.pals.length
              ? 'All your pals are here already.'
              : 'Send your invite link from the Friends tab first.'}
        </Label>
        {others.map((pal) => {
          const asked = group.invited.includes(pal.id);
          return (
            <Button
              key={pal.id}
              icon={asked ? 'check' : 'add'}
              label={asked ? 'Invited ' + pal.name : 'Add ' + pal.name}
              disabled={busy || asked}
              onPress={() => invite(pal.id)}
            />
          );
        })}
      </View>
      <Button label="Edit group details" icon="edit" onPress={edit} />
      <Button label="Leave group" onPress={() => ask(true)} />
    </Page>
  );
}

export function GroupGoal({
  home,
  group,
  busy,
  notice,
  back,
  pick,
  add,
}: {
  home: Home;
  group: Group;
  busy: boolean;
  notice: ReactNode;
  back: () => void;
  pick: (goal: string | null) => void;
  add: () => void;
}) {
  const c = usePalette();
  const current = group.members.find((m) => m.id === home.id)?.goal;
  const mine = home.goals.filter((g) => g.mine && !g.daily);
  return (
    <Page title="Your goal here" back={back}>
      <Label color={c.muted}>
        {group.name} will see this goal, its target and your check-ins from this week on. Earlier weeks stay
        private.
      </Label>
      {mine.length > 0 && home.groups.length > 1 && (
        <Label color={c.muted}>
          You can use the same goal in several groups. One check-in counts in all of them.
        </Label>
      )}
      {home.goals.some((g) => g.mine && g.daily) && (
        <Label color={c.muted}>Daily goals stay out of group rankings, so they aren’t listed here.</Label>
      )}
      {notice}
      {mine.map((g) => (
        <Button
          key={g.id}
          icon={g.id === current ? 'check' : undefined}
          selected={g.id === current}
          label={g.title}
          disabled={busy}
          onPress={() => pick(g.id)}
        />
      ))}
      <Button
        primary={!mine.length}
        icon="add"
        label={mine.length ? 'Add another goal' : 'Add your first goal'}
        onPress={add}
      />
      {current && (
        <>
          <Label color={c.muted}>Taking your goal out hides its check-ins. Points you’ve earned stay.</Label>
          <Button label="Take my goal out" disabled={busy} onPress={() => pick(null)} />
        </>
      )}
    </Page>
  );
}
