import { useContext, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { GroupFields, Home } from './backend';
import { Artwork, Icon } from './Artwork';
import {
  active,
  candidates,
  checkedIn,
  firstWeek,
  isValidated,
  leaders,
  mayEdit,
  responses,
  standings,
  type Group,
} from './groupRules';
import type { Goal, PhotoSource } from './data';
import { OnPhoto } from './Artwork';
import { Backdrop, CardLook, useBackground } from './GoalLook';
import { ReactionButton } from './Groups';
import { GroupGoalList, type GroupGoalActions } from './GroupGoals';
import { cleanName, groupMessage, nameProblem } from './joinRules';
import { Switcher, NewTag } from './NetworkUI';
import { InviteLink } from './InviteLink';
import { DailyTag } from './DailyGoal';
import { DailySwitch, GroupDailies, type GroupDailyActions } from './GroupDailies';
import { Toggle } from './Settings';
import { Room } from './Room';
import { housePlants } from './roomRules';
import type { Reaction } from './rules';
import { Face, People, Who } from './SharedPeople';
import { cardColor, faceColor, inkOn, isGoalColor, photo as shade, radius, space as s, usePalette, usePreferences } from './theme';
import { Button, Field, Label, Page, Pressable, fadeIn, ui } from './ui';
import { shiftWeek, weekLabel, weekRange, weeksAgo } from './weeks';

type Base = { home: Home; week: string };
const nameOf = (home: Home, id: string) => (id === home.id ? 'You' : (home.people[id]?.name ?? 'Someone'));
const personOf = (home: Home, id: string) => home.people[id] ?? { name: '?' };
const summary = (group: Group, week: string) =>
  checkedIn(group, week).length + ' of ' + active(group).length + ' checked in this week';

function Board({ home, week, group }: Base & { group: Group }) {
  const c = usePalette();
  const [total, setTotal] = useState(false);
  // Counted back from now, so the board moves on when a new week starts.
  const [ago, setAgo] = useState(0);
  const oldest = weeksAgo(firstWeek(group, week), week);
  const back = Math.min(ago, oldest);
  const shown = shiftWeek(week, -back);
  const all = standings(group, week, total ? undefined : shown);
  const max = Math.max(1, all[0]?.points ?? 1);
  const inks = [c.text, c.success, c.ember];
  return (
    <View style={ui.block}>
      <Switcher options={['By week', 'All time']} value={total ? 'All time' : 'By week'} select={(name) => setTotal(name === 'All time')} />
      {!total && (
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Button compact icon="back" label="Earlier week" disabled={back >= oldest} onPress={() => setAgo(back + 1)} />
          <View accessibilityLiveRegion="polite" style={{ alignItems: 'center' }}>
            <Label>{back ? weekRange(shown) : 'This week'}</Label>
            <Label kind="label" color={c.muted}>
              {back ? weekLabel(shown, week) : weekRange(week)}
            </Label>
          </View>
          <Button compact icon="right" label="Later week" disabled={!back} onPress={() => setAgo(back - 1)} />
        </View>
      )}
      {/* The new key fades in each week. */}
      <Animated.View key={total ? 'total' : shown} entering={fadeIn()} style={ui.tight}>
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
      <Label kind="label" color={c.muted}>
        {total
          ? 'Everything earned since the group started.'
          : back
            ? all[0]?.points
              ? 'Final points for that week.'
              : 'Nobody earned points that week.'
            : 'Points start over every Monday. The vote’s winner gets their 5 points when the week ends.'}
      </Label>
      </Animated.View>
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
// Faces of people who checked in this week come first, with a check. The rest wait, faded.
// The ring keeps a letter visible when its color matches the card.
function Faces({ home, week, group, ring }: Base & { group: Group; ring: string }) {
  const done = checkedIn(group, week);
  const rest = active(group).map((m) => m.id).filter((id) => !done.includes(id));
  return (
    <View style={{ flexDirection: 'row' }}>
      {[...done, ...rest].slice(0, 5).map((id, i) => (
        <View key={id} style={{ marginLeft: i ? -6 : 0, zIndex: 5 - i }}>
          <View
            style={{ borderWidth: 1.5, borderColor: ring, borderRadius: radius.pill, opacity: done.includes(id) ? 1 : 0.5 }}
          >
            <OnPhoto.Provider value={false}>
              <Face person={personOf(home, id)} n={28} />
            </OnPhoto.Provider>
          </View>
          {done.includes(id) && (
            <View
              style={{
                position: 'absolute',
                right: -3,
                bottom: -3,
                padding: 3,
                borderRadius: radius.pill,
                backgroundColor: ring,
              }}
            >
              <OnPhoto.Provider value={false}>
                <Icon name="check" n={9} color={inkOn(ring)} />
              </OnPhoto.Provider>
            </View>
          )}
        </View>
      ))}
    </View>
  );
}
// One piece per member, filled in as they check in.
function WeekBar({ group, week, ink }: { group: Group; week: string; ink: string }) {
  const done = checkedIn(group, week).length;
  return (
    <View aria-hidden style={{ flexDirection: 'row', gap: 3 }}>
      {active(group).map((m, i) => (
        <View key={m.id} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: ink, opacity: i < done ? 1 : 0.25 }} />
      ))}
    </View>
  );
}
// Where you are this week, such as "You’re 2nd".
function place(group: Group, week: string, me: string) {
  const rows = standings(group, week, week);
  const row = rows.find((r) => r.id === me);
  // Nobody leads until someone has points this week.
  if (!row || !rows[0].points) return '';
  const { rank } = row;
  const teen = rank % 100 > 10 && rank % 100 < 14;
  return 'You’re ' + rank + ((!teen && ['th', 'st', 'nd', 'rd'][rank % 10]) || 'th');
}

export function GroupList({
  home,
  week,
  busy,
  unread,
  open,
  answer,
  create,
}: Base & {
  busy: boolean;
  // Whether a group has chat messages you haven't seen.
  unread: (group: Group) => boolean;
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
          accessibilityLabel={'Open ' + g.name + (unread(g) ? ', new messages' : '')}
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
                  {unread(g) && (
                    <OnPhoto.Provider value={false}>
                      <NewTag />
                    </OnPhoto.Provider>
                  )}
                  <Icon name="right" color={ink} />
                </View>
                {!!g.description && (
                  <Label lines={1} color={ink}>
                    {g.description}
                  </Label>
                )}
                <View style={ui.row}>
                  <Faces home={home} week={week} group={g} ring={ink} />
                  <View style={ui.fill}>
                    <Label kind="label" color={ink}>
                      {summary(g, week)}
                    </Label>
                    {active(g).length > 1 && !!place(g, week, home.id) && (
                      <Label kind="label" color={ink}>
                        {place(g, week, home.id)}
                      </Label>
                    )}
                  </View>
                </View>
                <WeekBar group={g} week={week} ink={ink} />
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
  save: (fields: Omit<GroupFields, 'photo'> & { membersEdit: boolean }, photo?: PhotoSource) => void;
}) {
  const [text, setText] = useState(group?.name ?? '');
  const [description, setDescription] = useState(group?.description ?? '');
  const [color, setColor] = useState<Goal['color']>(group && isGoalColor(group.color) ? group.color : first);
  const background = useBackground(group?.photo, 'group', group?.fade);
  const [prize, setPrize] = useState(group?.prize ?? '');
  const [membersEdit, setMembersEdit] = useState(true);
  const c = usePalette();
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
      {!group && (
        <View style={ui.tight}>
          <Toggle title="Members can edit the group" checked={membersEdit} toggle={() => setMembersEdit(!membersEdit)} />
          <Label kind="label" color={c.muted}>
            You’ll be the admin. {membersEdit ? 'Everyone in the group' : 'Only you'} can change its name,
            description, prize, color and photo. You can switch this later in the group’s settings.
          </Label>
        </View>
      )}
      {notice}
      <Button
        primary
        label={group ? 'Save group' : 'Create group'}
        disabled={busy || !name || !!problem}
        onPress={() => save({ name, description: description.trim(), prize: prize.trim(), color, fade: background.fade, membersEdit }, background.photo)}
      />
    </Page>
  );
}

export type GroupActions = {
  goals: GroupGoalActions & { add: () => void };
  daily: GroupDailyActions;
  chat: () => void;
  react: (owner: string, week: string, kind: Reaction | null) => void;
  vote: (person: string) => void;
  choose: () => void;
  // Opens this week's check-in on the goal used here.
  check: (goal: string) => void;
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
  check,
  settings,
  goals,
  daily,
  chat,
  unread,
  tab,
  select,
}: Base & GroupActions & {
  unread: boolean;
  tab: string;
  select: (tab: string) => void; group: Group; busy: boolean; notice: ReactNode; back: () => void }) {
  const [archive, showArchive] = useState(false);
  const c = usePalette();
  const { view } = useContext(People);
  const cozy = usePreferences().settings.view === 'Cozy';
  const people = active(group);
  const pair = people.length < 3;
  const mine = home.goals.find((g) => g.id === people.find((m) => m.id === home.id)?.goal);
  const checked = !!mine?.checkIns.some((e) => e.week === week);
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
            <Faces home={home} week={week} group={group} ring={ink} />
            <WeekBar group={group} week={week} ink={ink} />
          </>
        )}
      </Banner>
      <Button
        icon="chat"
        primary={unread}
        label={unread ? 'Group chat · New messages' : 'Group chat'}
        onPress={chat}
      />
      {tab === 'Feed' && (
        <>
          {cozy && (
            <Room
              plants={housePlants(
                group,
                (id) => ({ name: nameOf(home, id), color: faceColor(personOf(home, id).name) }),
                week,
              )}
              open={view}
            />
          )}
          {group.daily && <GroupDailies home={home} group={group} week={week} busy={busy} {...daily} />}
          <GroupGoalList home={home} group={group.id} {...goals} />
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label color={c.muted} kind="label">
              Your goal in this group
            </Label>
            <Label kind={mine ? 'heading' : 'body'}>
              {mine ? mine.title : 'Pick one of your weekly goals. When you check in on it, it counts here.'}
            </Label>
            <View style={ui.wrap}>
              {mine && (
                <Button
                  primary={!checked}
                  icon={checked ? 'check' : undefined}
                  label={checked ? 'Edit check-in' : 'Check in'}
                  onPress={() => check(mine.id)}
                />
              )}
              <Button primary={!mine} label={mine ? 'Change goal' : 'Pick a goal'} onPress={choose} />
            </View>
          </View>
          {people.length === 1 && (
            <Label color={c.muted}>It’s just you so far. Tap the settings icon at the top to send a link or add pals.</Label>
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
            <Label>{group.prize || 'No prize yet. ' + (mayEdit(group, home.id) ? 'You can add one in the group’s settings.' : 'The admin can add one.')}</Label>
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
  link,
  makeLink,
  endLinks,
  letEdit,
  letDaily,
  edit,
  leave,
}: {
  home: Home;
  group: Group;
  busy: boolean;
  notice: ReactNode;
  back: () => void;
  invite: (pal: string) => void;
  // The link just made, if any.
  link?: string;
  makeLink: () => void;
  endLinks: () => void;
  letEdit: (yes: boolean) => void;
  letDaily: (yes: boolean) => void;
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
            : 'You’ll drop off the leaderboard of “' + group.name + '”, and the group won’t see your goal anymore. Someone inside would need to invite you back.' +
              (group.admin === home.id ? ' Whoever has been here longest becomes the admin.' : '')}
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
          <View key={id} style={ui.row}>
            <Who home={home} id={id} />
            {id === group.admin && <DailyTag text="Admin" />}
          </View>
        ))}
      </View>
      <View style={ui.block}>
        <Label kind="heading">Invite with a link</Label>
        <Label color={c.muted}>
          Send one link to a group chat. Anyone who taps it can join {group.name}, even if they’re new to the app.
          It works for up to 50 people and expires in 7 days.
        </Label>
        {link ? (
          <>
            <InviteLink link={link} message={groupMessage(home.people[home.id]?.name ?? 'A friend', group.name, link)} />
            <Button label="Turn off my links to this group" disabled={busy} onPress={endLinks} />
          </>
        ) : (
          <Button primary={inside.length === 1} icon="people" label="Get a group link" disabled={busy} onPress={makeLink} />
        )}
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
      <DailySwitch group={group} may={mayEdit(group, home.id)} busy={busy} turn={letDaily} />
      <View style={ui.tight}>
        {group.admin === home.id && (
          <Toggle
            title="Members can edit the group"
            checked={group.membersEdit}
            toggle={() => !busy && letEdit(!group.membersEdit)}
          />
        )}
        <Label kind="label" color={c.muted}>
          {group.membersEdit ? 'Everyone here' : group.admin === home.id ? 'Only you' : 'Only the admin'} can change the
          name, description, prize, color and photo, and turn daily goals on or off.
        </Label>
        {mayEdit(group, home.id) && <Button label="Edit group details" icon="edit" onPress={edit} />}
      </View>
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
