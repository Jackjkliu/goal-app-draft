import { Pressable } from './ui';
import { useEffect, useState, useContext } from 'react';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ReduceMotion,
} from 'react-native-reanimated';
import { BackHandler, View } from 'react-native';
import { Avatar, Switcher, Person, Social } from './NetworkUI';
import { Artwork, Icon } from './Artwork';
import { Button, Label, Page, ui } from './ui';
import { radius, space as s, usePalette } from './theme';
import type { Draft, Goal, Group, Post } from './data';
import { validated, type Reaction } from './rules';
import { feed, nearby, standings, candidates, tally, reactTo, splitFeed } from './networkRules';

type Base = { data: Draft; cards: Goal[] };
export type Ballots = Record<string, string>;
export type Reactions = Record<string, Reaction | undefined>;
const display = (name: string) => (name === 'me' ? 'You' : name);
function summary(group: Group, posts: Post[]) {
  return (
    posts.filter((p) => p.week === 0).length + ' of ' + group.members.length + ' checked in this week'
  );
}

function Board({ group, data, preview = false }: { group: Group; data: Draft; preview?: boolean }) {
  const c = usePalette();
  const rows = preview ? nearby(group) : standings(group);
  const max = standings(group)[0].points;
  const colors = [c.text, c.success, c.ember];
  return (
    <View style={ui.tight}>
      {!preview && (
        <View style={ui.wrap}>
          {['Check-in', 'Target met', 'Vote win'].map((label, i) => (
            <View key={label} style={ui.row}>
              <View style={{ width: 10, height: 6, borderRadius: 3, backgroundColor: colors[i] }} />
              <Label kind="label">{label}</Label>
            </View>
          ))}
        </View>
      )}
      {rows.map(({ name, points, segments, rank }) => (
        <View
          key={name}
          style={{
            gap: s.sm,
            padding: s.md,
            borderRadius: radius.input,
            backgroundColor: name === 'me' ? c.raised : c.surface,
          }}
        >
          <View style={ui.row}>
            <View style={{ minWidth: 20 }}>
              <Label color={c.muted}>{rank}</Label>
            </View>
            {preview ? (
              <>
                <Avatar data={data} name={name} n={32} />
                <View style={ui.fill}>
                  <Label>{display(name)}</Label>
                </View>
              </>
            ) : (
              <Person name={name} wide>
                <Avatar data={data} name={name} n={32} />
                <Label>{display(name)}</Label>
              </Person>
            )}
            <Label kind="heading">{points}</Label>
          </View>
          {!preview && (
            <View
              accessible
              accessibilityLabel={
                segments[0] +
                ' check-in points, ' +
                segments[1] +
                ' target points, ' +
                segments[2] +
                ' vote points'
              }
              style={{
                flexDirection: 'row',
                height: 5,
                borderRadius: 3,
                overflow: 'hidden',
                marginLeft: 28,
              }}
            >
              {segments.map((amount, i) => (
                <View
                  key={i}
                  style={{ width: `${(amount / max) * 100}%`, backgroundColor: colors[i] }}
                />
              ))}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}
export function GroupCards({ data, cards, open }: Base & { open: (g: Group) => void }) {
  const c = usePalette();
  return (
    <View style={ui.block}>
      {data.groups.map((g) => (
        <Pressable
          key={g.id}
          onPress={() => open(g)}
          accessibilityLabel={g.name}
          accessibilityRole="button"
          style={[ui.panel, { backgroundColor: c.surface }]}
        >
          <View style={ui.row}>
            <View style={ui.fill}>
              <Label kind="title">{g.name}</Label>
            </View>
            <Icon name="right" color={c.muted} />
          </View>
          <Label color={c.muted}>{summary(g, feed(g, data.posts[g.id], cards))}</Label>
          <Board group={g} data={data} preview />
        </Pressable>
      ))}
    </View>
  );
}

export function ReactionButton({
  label,
  active,
  press,
}: {
  label: string;
  active: boolean;
  press: () => void;
}) {
  const c = usePalette();
  const mix = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    mix.value = withTiming(active ? 1 : 0, { duration: 220, reduceMotion: ReduceMotion.Never });
  }, [active, mix]);
  const ring = useAnimatedStyle(() => ({ opacity: mix.value }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={press}
      style={[
        ui.button,
        {
          backgroundColor: active ? c.raised : c.surface,
          paddingHorizontal: s.md,
          borderWidth: 1,
          borderColor: c.raised,
        },
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            inset: 0,
            borderWidth: 1,
            borderRadius: radius.pill,
            borderColor: c.text,
          },
          ring,
        ]}
      />
      <Label kind="label">{label}</Label>
    </Pressable>
  );
}

export function CheckInPost({
  group,
  post,
  data,
  source,
  onProfile = false,
}: {
  group?: Group;
  post: Post;
  data: Draft;
  source?: string;
  onProfile?: boolean;
}) {
  const c = usePalette();
  const { reactions, react } = useContext(Social);
  const key = [group?.id ?? post.title, post.owner, post.week].join('/');
  const choice = reactions[key];
  const responses = group ? reactTo(group, post, choice) : choice ? { me: choice } : {};
  const votes = Object.values(responses);
  const ups = votes.filter((v) => v === 'upvote').length;
  const confirmed = post.met && group && validated(group.members, post.owner, responses);
  return (
    <View style={[ui.panel, { backgroundColor: c.surface }]}>
      <View style={ui.row}>
        {onProfile ? (
          <View style={ui.fill}>
            <Label kind="label" color={c.muted}>
              {source}
            </Label>
          </View>
        ) : (
          <Person name={post.owner} wide>
            <Avatar data={data} name={post.owner} n={40} />
            <View style={ui.fill}>
              <Label>{display(post.owner)}</Label>
              {source && (
                <Label color={c.muted} kind="label">
                  {source}
                </Label>
              )}
            </View>
          </Person>
        )}
        <Label color={c.muted} kind="label">
          {post.week === 0 ? 'This week' : post.week === 1 ? 'Last week' : post.week + ' weeks ago'}
        </Label>
      </View>
      <Label kind="heading">{post.title}</Label>
      {post.image && (
        <View style={ui.picture}>
          <Artwork picture={post.image} />
        </View>
      )}
      <Label>{post.text}</Label>
      <Label color={confirmed ? c.success : c.muted} kind="label">
        {confirmed
          ? 'Target validated'
          : post.met
            ? group
              ? 'Target met · awaiting validation'
              : 'Target met'
            : 'Target in progress'}
      </Label>
      {post.owner !== 'me' && (
        <View style={ui.wrap}>
          {(['upvote', 'needs more proof'] as const).map((r, i) => (
            <ReactionButton
              key={r}
              label={i === 0 ? 'Upvote · ' + ups : 'Needs more proof · ' + (votes.length - ups)}
              active={r === choice}
              press={() => react(key, choice === r ? undefined : r)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function Vote({
  group,
  posts,
  data,
  choice,
  cast,
}: {
  group: Group;
  posts: Post[];
  data: Draft;
  choice?: string;
  cast: (name: string) => void;
}) {
  const c = usePalette();
  const { votes, leaders } = tally(group, posts, choice);
  return (
    <View style={ui.block}>
      <Label kind="title">Weekly vote</Label>
      <Label color={c.muted}>
        Which check-in stood out? Pick one. You can change your vote this week.
      </Label>
      {candidates(group, posts).map((p) => (
        <View key={p.owner} style={[ui.panel, { backgroundColor: c.surface }]}>
          <View style={ui.row}>
            <Person name={p.owner} wide>
              <Avatar data={data} name={p.owner} n={36} />
              <Label>{p.owner}</Label>
            </Person>
            <Label kind="heading">{votes.get(p.owner) ?? 0}</Label>
          </View>
          <Label>{p.text}</Label>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Vote for ' + p.owner}
            accessibilityState={{ selected: p.owner === choice }}
            onPress={() => cast(p.owner)}
            style={[
              ui.button,
              {
                backgroundColor: c.raised,
                borderWidth: 1,
                borderColor: p.owner === choice ? c.text : c.raised,
              },
            ]}
          >
            {p.owner === choice && <Icon name="check" color={c.text} n={18} />}
            <Label>{p.owner === choice ? 'Your vote' : 'Vote'}</Label>
          </Pressable>
        </View>
      ))}
      {leaders.length > 0 && (
        <Label>
          {leaders.length > 1 ? 'Tied for first · ' : 'Leading · '}
          {leaders.map(display).join(', ')}
        </Label>
      )}
      <Label color={c.muted}>Each winner earns 5 points, including ties.</Label>
    </View>
  );
}

export function GroupPage({
  data,
  cards,
  group,
  back,
  ballots,
  cast,
}: Base & {
  group: Group;
  back: () => void;
  ballots: Ballots;
  cast: (name: string) => void;
}) {
  const [tab, select] = useState('Feed');
  const c = usePalette();
  const posts = feed(group, data.posts[group.id], cards);
  const { recent, archive } = splitFeed(posts);
  const current = posts.filter((post) => !post.week);
  const pair = group.members.length === 2;
  useEffect(() => {
    if (tab !== 'Archive') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      select('Feed');
      return true;
    });
    return () => sub.remove();
  }, [tab]);
  function renderPost(post: Post) {
    const key = [group.id, post.owner, post.week].join('/');
    return <CheckInPost key={key} post={post} group={group} data={data} />;
  }
  if (tab === 'Archive')
    return (
      <Page key="archive" title="Archive" back={() => select('Feed')}>
        <Label kind="title">{group.name}</Label>
        {archive.map(renderPost)}
      </Page>
    );
  return (
    <Page
      title={group.name}
      back={back}
      controls={
        <Switcher
          options={pair ? ['Feed', 'Leaderboard'] : ['Feed', 'Vote', 'Leaderboard']}
          value={tab}
          select={select}
        />
      }
      scrollKey={tab}
    >
      {tab === 'Feed' && (
        <View style={ui.tight}>
          <Label kind="heading">{summary(group, posts)}</Label>
          <View style={ui.wrap}>
            {current.map((p) => (
              <Person name={p.owner} key={p.owner}>
                <Avatar name={p.owner} data={data} n={26} />
                <Label kind="label">{display(p.owner)}</Label>
              </Person>
            ))}
          </View>
        </View>
      )}
      {tab === 'Feed' && (
        <View style={ui.block}>
          <Label color={c.muted} kind="label">
            {pair
              ? 'One upvote validates a target. Voting starts at three members.'
              : 'A target needs at least two responses and half must be upvotes.'}{' '}
            Asking for proof never costs points.
          </Label>
          {recent.map(renderPost)}
          {archive.length > 0 && <Button label="View archive" onPress={() => select('Archive')} />}
        </View>
      )}
      {tab === 'Vote' && (
        <Vote group={group} data={data} posts={posts} choice={ballots[group.id]} cast={cast} />
      )}
      {tab === 'Leaderboard' && (
        <View style={ui.block}>
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label color={c.muted} kind="label">
              Group prize
            </Label>
            <Label>{group.prize}</Label>
          </View>
          <Label kind="label" color={c.muted}>
            Sample points for the last three weeks
          </Label>
          <Board group={group} data={data} />
        </View>
      )}
    </Page>
  );
}
