import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { Backend, CheckIn, Home, SharedGoal } from './backend';
import { practicing } from './connect';
import { Icon } from './Artwork';
import { InviteLink } from './InviteLink';
import { inviteLink, inviteMessage } from './joinRules';
import { isNewCheckIn, updateSeen, type Seen } from './news';
import { goals as colors, radius, space as s, usePalette } from './theme';
import { useAction } from './useAction';
import { Button, Field, Label, Page, Pressable, TabTitle, fadeIn, ui } from './ui';
import { mondayOf, targetFor, weekLabel } from './weeks';

const seenKey = 'goal-app.seen.v1';
const box = () => (practicing ? sessionStorage : localStorage);

type Screen = 'list' | 'new' | 'detail' | 'check' | 'invite';

// Goals stored on the server, for people who have signed in.
export function Together({
  backend,
  username,
  joined,
  note,
}: {
  backend: Backend;
  username: string;
  joined?: string;
  // Something the joining screens still need to say.
  note?: string;
}) {
  const c = usePalette();
  const { run, busy, message, setMessage } = useAction();
  const [home, setHome] = useState<Home>();
  const [screen, show] = useState<Screen>('list');
  const [selected, select] = useState<string>();
  const [link, setLink] = useState<string>();
  const week = mondayOf(new Date());
  const goal = home?.goals.find((g) => g.id === selected);

  const asked = useRef(0);
  const shown = useRef(0);
  async function refresh() {
    const turn = ++asked.current;
    const next = await backend.home();
    // A slow, older answer must not replace a newer one.
    if (turn < shown.current) return;
    shown.current = turn;
    setHome(next);
  }
  useEffect(() => {
    void run(refresh);
  }, []);
  // Pals change things from their own phones, so keep checking while this is open.
  // Quiet on failure: what's on screen is still useful, and the next check may work.
  useEffect(() => {
    if (screen === 'new' || screen === 'check') return;
    const check = () => {
      if (shown.current && !document.hidden) refresh().catch(() => {});
    };
    check();
    const timer = setInterval(check, 10_000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [screen]);

  const [seen, setSeen] = useState<Seen>(() => JSON.parse(box().getItem(seenKey) ?? '{}'));
  useEffect(() => {
    if (!home) return;
    const next = updateSeen(seen, home.goals, screen === 'detail' ? selected : undefined);
    const text = JSON.stringify(next);
    if (text === JSON.stringify(seen)) return;
    box().setItem(seenKey, text);
    setSeen(next);
  }, [home, screen, selected, seen]);

  function go(next: Screen) {
    setMessage(undefined);
    show(next);
  }
  // Leave the form only once the server has the change.
  const save = (action: () => Promise<void>, next: Screen) =>
    run(async () => {
      await action();
      await refresh();
      show(next);
    });
  const notice = message && (
    <View accessibilityRole="alert">
      <Label>{message}</Label>
    </View>
  );

  if (screen === 'new')
    return (
      <NewGoal
        busy={busy}
        notice={notice}
        back={() => go('list')}
        create={(title, target) => save(() => backend.addGoal(title, target), 'list')}
      />
    );
  if (screen === 'invite')
    return (
      <Page title="Invite a friend" back={() => go('list')}>
        {link && (
          <>
            <Label color={c.muted}>Send this to one friend. They tap the link, pick a name and you’re pals. It works once and expires in 7 days.</Label>
            <InviteLink link={link} message={inviteMessage(username, link)} />
          </>
        )}
        {practicing && (
          <Label kind="label" color={c.muted}>
            Practice mode. This link won’t work for anyone yet.
          </Label>
        )}
      </Page>
    );
  if (screen === 'check' && goal)
    return (
      <CheckInForm
        goal={goal}
        week={week}
        busy={busy}
        notice={notice}
        back={() => go('detail')}
        save={(entry) => save(() => backend.checkIn(goal.id, entry), 'detail')}
      />
    );
  if (screen === 'detail' && goal)
    return (
      <Page title="Goal" back={() => go('list')}>
        <View style={ui.tight}>
          <View style={[ui.row, { borderLeftWidth: 4, borderLeftColor: colors.moss, paddingLeft: s.md }]}>
            <Label kind="title">{goal.title}</Label>
          </View>
          <Audience goal={goal} home={home!} />
        </View>
        <View style={[ui.panel, { backgroundColor: c.surface }]}>
          <Label color={c.muted}>This week’s target</Label>
          <Label kind="heading">{targetFor(goal, week)}</Label>
          {goal.mine && (
            <Button
              primary
              label={goal.checkIns.some((e) => e.week === week) ? 'Edit check-in' : 'Check in'}
              onPress={() => go('check')}
            />
          )}
        </View>
        {notice}
        {goal.mine && (
          <View style={ui.block}>
            <Label kind="heading">Share with a pal</Label>
            <Label color={c.muted}>
              {home!.pals.length
                ? 'They’ll see this goal, its target and your check-ins from this week onward. Earlier weeks stay private.'
                : 'Invite a friend first. Once they accept, you can share this goal with them.'}
            </Label>
            {home!.pals.map((pal) => {
              const shared = goal.sharedWith.includes(pal.id);
              return (
                <Button
                  key={pal.id}
                  disabled={busy}
                  icon={shared ? 'check' : undefined}
                  label={shared ? 'Stop sharing with ' + pal.name : 'Share with ' + pal.name}
                  onPress={() =>
                    save(
                      () =>
                        shared ? backend.unshare(goal.id, pal.id) : backend.share(goal.id, pal.id, week),
                      'detail',
                    )
                  }
                />
              );
            })}
          </View>
        )}
        <View style={ui.block}>
          <Label kind="heading">Check-ins</Label>
          {!goal.checkIns.length && (
            <Label color={c.muted}>
              {goal.mine ? 'Your first check-in will appear here.' : 'No check-ins to show yet.'}
            </Label>
          )}
          {goal.checkIns.map((entry) => (
            <View key={entry.week} style={[ui.panel, { backgroundColor: c.surface }]}>
              <Label kind="label" color={c.muted}>
                {weekLabel(entry.week, week)}
              </Label>
              <Label kind="label" color={entry.met ? c.success : c.muted}>
                {entry.met ? 'Target met' : 'Target still in progress'}
              </Label>
              <Label>{entry.text}</Label>
              <Label color={c.muted}>Next target · {entry.next}</Label>
            </View>
          ))}
        </View>
      </Page>
    );

  const mine = home?.goals.filter((g) => g.mine) ?? [];
  const theirs = home?.goals.filter((g) => !g.mine) ?? [];
  const card = (g: SharedGoal) => {
    const latest = g.checkIns[0];
    const isNew = !g.mine && isNewCheckIn(latest, seen[g.id]);
    return (
      <Pressable
        key={g.id}
        accessibilityRole="button"
        accessibilityLabel={'Open ' + g.title + (isNew ? ', new check-in' : '')}
        onPress={() => {
          select(g.id);
          go('detail');
        }}
        style={{ padding: s.lg, gap: s.md, borderRadius: radius.card, backgroundColor: c.surface }}
      >
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Label kind="heading">{g.title}</Label>
          {isNew && (
            <View
              style={{
                backgroundColor: c.text,
                borderRadius: radius.pill,
                paddingHorizontal: s.md,
                paddingVertical: s.xs,
                flexShrink: 0,
              }}
            >
              <Label kind="label" color={c.bg}>
                New
              </Label>
            </View>
          )}
        </View>
        <Label color={c.muted}>{targetFor(g, week)}</Label>
        {latest && (
          <View style={{ gap: s.xs }}>
            <Label kind="label" color={latest.met ? c.success : c.muted}>
              {weekLabel(latest.week, week)} · {latest.met ? 'Target met' : 'Target still in progress'}
            </Label>
            <Label lines={2}>{latest.text}</Label>
          </View>
        )}
        <Audience goal={g} home={home!} hint />
      </Pressable>
    );
  };
  return (
    <Animated.View entering={fadeIn()} style={ui.fill}>
      <View style={[ui.header, ui.row]}>
        <View style={ui.fill}>
          <TabTitle>Goals</TabTitle>
        </View>
        {home && <Button compact primary icon="add" label="Add goal" onPress={() => go('new')} />}
      </View>
      <Animated.ScrollView contentContainerStyle={ui.content}>
        {home?.pals.some((pal) => pal.name === joined) && <Label color={c.success}>You and {joined} are pals</Label>}
        {note && (
          <View accessibilityRole="alert">
            <Label>{note}</Label>
          </View>
        )}
        {notice}
        {!home && message && <Button label="Try again" onPress={() => run(refresh)} />}
        {home && (
          <>
            {mine.length ? (
              mine.map(card)
            ) : (
              <View style={ui.block}>
                <Label color={c.muted}>Add a goal you want to keep going on. It stays private until you share it.</Label>
                <Button primary label="Add your first goal" onPress={() => go('new')} />
              </View>
            )}
            {!!home.pals.length && (
              <View style={ui.block}>
                <Label kind="title">From pals</Label>
                {theirs.length ? (
                  theirs.map(card)
                ) : (
                  <Label color={c.muted}>Goals your pals share with you will appear here.</Label>
                )}
              </View>
            )}
          </>
        )}
        <View style={ui.block}>
          <Button
            label="Invite a friend"
            disabled={busy}
            onPress={() =>
              run(async () => {
                setLink(inviteLink(location.origin + location.pathname, await backend.createInvite()));
                show('invite');
              })
            }
          />
          <Label kind="label" color={c.muted}>
            {practicing
              ? 'You’re ' + username + '. Practice mode, saved only in this browser tab.'
              : 'You’re ' + username + '. Your account is kept in this browser. Clearing its website data removes your access.'}
          </Label>
        </View>
      </Animated.ScrollView>
    </Animated.View>
  );
}

function Audience({ goal, home, hint }: { goal: SharedGoal; home: Home; hint?: boolean }) {
  const c = usePalette();
  const names = home.pals.filter((p) => goal.sharedWith.includes(p.id)).map((p) => p.name);
  const open = !goal.mine || names.length > 0;
  const onlyYou = hint && home.pals.length ? 'Only you. Open to share' : 'Only you';
  return (
    <View style={ui.row}>
      <Icon name={open ? 'people' : 'lock'} color={c.muted} n={16} />
      <Label kind="label" color={c.muted}>
        {!goal.mine ? goal.owner + '’s goal' : names.length ? 'Shared with ' + names.join(', ') : onlyYou}
      </Label>
    </View>
  );
}

type FormProps = { busy: boolean; notice: ReactNode; back: () => void };

function NewGoal({
  busy,
  notice,
  back,
  create,
}: FormProps & { create: (title: string, target: string) => void }) {
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const c = usePalette();
  return (
    <Page title="Add goal" back={back}>
      <Field label="My goal" placeholder="What do you want to achieve?" value={title} set={setTitle} />
      <Field
        label="This week’s target"
        placeholder="What would progress look like?"
        value={target}
        set={setTarget}
      />
      <Label color={c.muted}>Only you can see it until you choose to share.</Label>
      {notice}
      <Button
        primary
        label="Create goal"
        disabled={busy || !title.trim() || !target.trim()}
        onPress={() => create(title.trim(), target.trim())}
      />
    </Page>
  );
}

function CheckInForm({
  goal,
  week,
  busy,
  notice,
  back,
  save,
}: FormProps & { goal: SharedGoal; week: string; save: (entry: CheckIn) => void }) {
  const old = goal.checkIns.find((e) => e.week === week);
  const [text, setText] = useState(old?.text ?? '');
  const [next, setNext] = useState(old?.next ?? '');
  const [met, setMet] = useState(old?.met);
  // Keep the week this form was opened in, even if midnight passes meanwhile.
  const [opened] = useState(week);
  const c = usePalette();
  return (
    <Page title={old ? 'Edit check-in' : 'Check in'} back={back}>
      <Label kind="title">{goal.title}</Label>
      <View style={ui.tight}>
        <Label color={c.muted}>This week’s target</Label>
        <Label>{targetFor(goal, opened)}</Label>
      </View>
      <Field label="What I did" placeholder="How did it go?" max={1000} value={text} set={setText} />
      <View style={ui.tight}>
        <Label>Did you hit your target?</Label>
        <View style={ui.wrap}>
          {[true, false].map((answer) => (
            <Button
              key={String(answer)}
              label={answer ? 'Yes' : 'Not yet'}
              primary={met === answer}
              selected={met === answer}
              onPress={() => setMet(answer)}
            />
          ))}
        </View>
      </View>
      <Field label="Next week’s target" placeholder="One specific step" value={next} set={setNext} />
      {goal.sharedWith.length > 0 && (
        <Label color={c.muted}>The pals you share this goal with will see this check-in.</Label>
      )}
      {notice}
      <Button
        primary
        label="Save check-in"
        disabled={busy || met === undefined || !text.trim() || !next.trim()}
        onPress={() => save({ week: opened, text: text.trim(), met: !!met, next: next.trim() })}
      />
    </Page>
  );
}
