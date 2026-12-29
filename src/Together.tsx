import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import type { Backend, CheckIn, GoalFields, Home, SharedGoal } from './backend';
import { practicing } from './connect';
import { FirstGoal } from './FirstGoal';
import { ColorPicker } from './Forms';
import { InviteLink } from './InviteLink';
import { inviteLink, inviteMessage } from './joinRules';
import { Tabs, type Tab } from './Network';
import { updateSeen, type Seen } from './news';
import { Look } from './Settings';
import { Audience, GoalsTab, MeTab, NetworkTab, StreakRisk, colorOf, palNames } from './SharedTabs';
import { goals as colors, space as s, usePalette } from './theme';
import { useAction } from './useAction';
import { Button, Field, Label, Page, ui } from './ui';
import { mondayOf, streakRisk, targetFor, weekLabel } from './weeks';

const seenKey = 'goal-app.seen.v1';
const introKey = 'goal-app.intro.v1';
const box = () => (practicing ? sessionStorage : localStorage);

type Screen = 'list' | 'new' | 'edit' | 'settings' | 'detail' | 'check' | 'invite' | 'deleteGoal' | 'deleteAccount';

// Goals stored on the server, for people who have signed in.
export function Together({
  backend,
  username,
  joined,
  note,
  deleted,
}: {
  backend: Backend;
  username: string;
  joined?: string;
  // Something the joining screens still need to say.
  note?: string;
  deleted: () => void;
}) {
  const c = usePalette();
  const { run, busy, message, setMessage } = useAction();
  const [home, setHome] = useState<Home>();
  const [screen, show] = useState<Screen>('list');
  const [tab, setTab] = useState<Tab>('Goals');
  const [asList, setAsList] = useState(false);
  // The intro plays once on each device. Only people starting out get its question.
  const [intro, setIntro] = useState<'wait' | 'ask' | 'words' | 'none'>(() =>
    box().getItem(introKey) ? 'none' : 'wait',
  );
  const [firstTitle, setFirstTitle] = useState('');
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
    if (screen === 'new' || screen === 'edit' || screen === 'check') return;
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

  useEffect(() => {
    if (!home || intro !== 'wait') return;
    setIntro(home.weeks.length || home.goals.some((g) => g.mine) ? 'words' : 'ask');
  }, [home, intro]);
  function introDone(title?: string) {
    box().setItem(introKey, '1');
    if (!title) return;
    void run(async () => {
      // If this can't be saved, the form opens with their words still in it.
      setFirstTitle(title);
      show('new');
      await backend.addGoal({ title, target: '', color: 'moss' });
      show('list');
      setFirstTitle('');
      await refresh();
    });
  }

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

  function page() {
    if (screen === 'new')
      return (
        <GoalForm
          title={firstTitle}
          color={palette[home!.goals.filter((g) => g.mine).length % palette.length]}
          busy={busy}
          notice={notice}
          back={() => {
            setFirstTitle('');
            go('list');
          }}
          save={(fields) =>
            save(async () => {
              await backend.addGoal(fields);
              setFirstTitle('');
            }, 'list')
          }
        />
      );
    if (screen === 'edit' && goal)
      return (
        <GoalForm
          exists
          title={goal.title}
          target={goal.target}
          color={colorOf(goal)}
          // After a check-in, the weekly target comes from its next step instead.
          started={goal.checkIns.some((e) => e.week < week)}
          busy={busy}
          notice={notice}
          back={() => go('detail')}
          save={(fields) => save(() => backend.editGoal(goal.id, fields), 'detail')}
        />
      );
    if (screen === 'settings')
      return (
        <Page title="Settings" back={() => go('list')}>
          <Look labels={{ shared: 'With pals', personal: 'Yours' }} />
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label kind="heading">Account</Label>
            <Label>You’re {username}</Label>
            <Label color={c.muted}>
              {practicing
                ? 'Practice mode, saved only in this browser tab.'
                : 'Your account is kept in this browser. Clearing its website data removes your access.'}
            </Label>
            <Button label="Delete account" onPress={() => go('deleteAccount')} />
          </View>
        </Page>
      );
    if (screen === 'invite')
      return (
        <Page title="Invite friends" back={() => go('list')}>
          {link && (
            <>
              <Label color={c.muted}>
                Send this to a friend or a whole group chat. Everyone who joins with it becomes your pal. It
                works for up to 50 people and expires in 7 days.
              </Label>
              <InviteLink link={link} message={inviteMessage(username, link)} />
              {notice}
              <View style={ui.tight}>
                <Label color={c.muted}>
                  Sent it to the wrong place? You can turn off every link you’ve sent. Pals who already joined
                  stay.
                </Label>
                <Button
                  label="Turn off my links"
                  disabled={busy}
                  onPress={() =>
                    run(async () => {
                      await backend.endInvites();
                      setLink(undefined);
                    })
                  }
                />
              </View>
            </>
          )}
          {!link && <Label>Your links are off. Go back and tap Invite friends to make a new one.</Label>}
          {practicing && link && (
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
    if (screen === 'deleteGoal' && goal) {
      const count = goal.checkIns.length;
      const names = palNames(goal, home!);
      const risk = home!.goals.filter((g) => g.mine).length === 1 && streakRisk(home!.weeks, week);
      return (
        <Page title="Delete goal" back={() => go('detail')}>
          <Label kind="title">Are you sure?</Label>
          <Label>
            “{goal.title}”
            {count ? ` and ${count === 1 ? 'its check-in' : `all ${count} of its check-ins`}` : ''} will be
            deleted for good. You can’t undo this.
          </Label>
          {names.length > 0 && <Label>It will also disappear for {names.join(', ')}.</Label>}
          {risk && <StreakRisk text={'This is your only goal. Without it, y' + risk.slice(1)} />}
          {notice}
          <Button primary label="Keep goal" disabled={busy} onPress={() => go('detail')} />
          <Button
            label="Delete goal"
            disabled={busy}
            onPress={() => save(() => backend.deleteGoal(goal.id), 'list')}
          />
        </Page>
      );
    }
    if (screen === 'deleteAccount')
      return (
        <Page title="Delete account" back={() => go('settings')}>
          <Label kind="title">Are you sure?</Label>
          <Label>
            Your name, goals, check-ins, streak and pals will be deleted for good. Goals you share will
            disappear for your pals too.
          </Label>
          <Label>You can’t undo this. To come back, you’d need an invite and would start from scratch.</Label>
          {notice}
          <Button primary label="Keep my account" disabled={busy} onPress={() => go('settings')} />
          <Button
            label="Delete my account"
            disabled={busy}
            onPress={() =>
              run(async () => {
                await backend.deleteAccount();
                box().removeItem(seenKey);
                box().removeItem(introKey);
                deleted();
              })
            }
          />
        </Page>
      );
    if (screen === 'detail' && goal)
      return (
        <Page
          title="Goal"
          back={() => go('list')}
          action={goal.mine && <Button compact icon="edit" label="Edit goal" onPress={() => go('edit')} />}
        >
          <View style={ui.tight}>
            <View style={[ui.row, { borderLeftWidth: 4, borderLeftColor: colors[colorOf(goal)], paddingLeft: s.md }]}>
              <Label kind="title">{goal.title}</Label>
            </View>
            <Audience goal={goal} home={home!} />
          </View>
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label color={c.muted}>This week’s target</Label>
            {targetFor(goal, week) ? (
              <Label kind="heading">{targetFor(goal, week)}</Label>
            ) : goal.mine ? (
              <Button label="Set weekly target" onPress={() => go('edit')} />
            ) : (
              <Label>Not set yet</Label>
            )}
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
                  : 'Invite friends first. Once someone joins, you can share this goal with them.'}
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
          {goal.mine && <Button label="Delete goal" disabled={busy} onPress={() => go('deleteGoal')} />}
        </Page>
      );

    if (!home)
      return (
        <View style={[ui.content, { paddingTop: s.xl }]}>
          {notice}
          {message && <Button label="Try again" onPress={() => run(refresh)} />}
        </View>
      );
    const visit = (id: string, next: Screen) => {
      select(id);
      go(next);
    };
    const props = {
      home,
      week,
      username,
      open: (id: string) => visit(id, 'detail'),
      check: (id: string) => visit(id, 'check'),
      add: () => go('new'),
      settings: () => go('settings'),
    };
    return (
      <>
        {tab === 'Goals' && (
          <GoalsTab
            {...props}
            seen={seen}
            me={() => setTab('Me')}
            top={
              <>
                {home.pals.some((pal) => pal.name === joined) && (
                  <Label color={c.success}>You and {joined} are pals</Label>
                )}
                {note && (
                  <View accessibilityRole="alert">
                    <Label>{note}</Label>
                  </View>
                )}
                {notice}
              </>
            }
          />
        )}
        {tab === 'Me' && (
          <MeTab
            {...props}
            list={asList}
            change={() => setAsList(!asList)}
            edit={(id) => visit(id, 'edit')}
            network={() => setTab('Network')}
          />
        )}
        {tab === 'Network' && (
          <NetworkTab
            {...props}
            busy={busy}
            notice={notice}
            invite={() =>
              run(async () => {
                setLink(inviteLink(location.origin + location.pathname, await backend.createInvite()));
                show('invite');
              })
            }
          />
        )}
        <Tabs
          tab={tab}
          change={(next) => {
            setMessage(undefined);
            setTab(next);
          }}
        />
      </>
    );
  }
  if (intro === 'wait' && !message) return null;
  const content = () => (
    <View style={{ flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' }}>{page()}</View>
  );
  if (intro === 'none' || intro === 'wait') return content();
  return (
    <FirstGoal ask={intro === 'ask'} done={introDone}>
      {content}
    </FirstGoal>
  );
}

type FormProps = { busy: boolean; notice: ReactNode; back: () => void };

const palette = Object.keys(colors) as (keyof typeof colors)[];

function GoalForm({
  exists,
  started,
  busy,
  notice,
  back,
  save,
  ...initial
}: FormProps & {
  exists?: boolean;
  started?: boolean;
  title: string;
  target?: string;
  color: keyof typeof colors;
  save: (fields: GoalFields) => void;
}) {
  const [title, setTitle] = useState(initial.title);
  const [target, setTarget] = useState(initial.target ?? '');
  const [color, setColor] = useState(initial.color);
  const c = usePalette();
  return (
    <Page title={exists ? 'Edit goal' : 'Add goal'} back={back}>
      <Field label="My goal" placeholder="What do you want to achieve?" value={title} set={setTitle} />
      {!started && (
        <Field
          label="This week’s target"
          placeholder="What would progress look like?"
          value={target}
          set={setTarget}
        />
      )}
      <View style={ui.tight}>
        <Label>Card color</Label>
        <ColorPicker value={color} set={setColor} />
      </View>
      {!exists && <Label color={c.muted}>Only you can see it until you choose to share.</Label>}
      {notice}
      <Button
        primary
        label={exists ? 'Save changes' : 'Create goal'}
        disabled={busy || !title.trim()}
        onPress={() => save({ title: title.trim(), target: target.trim(), color })}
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
  const target = targetFor(goal, opened);
  const c = usePalette();
  return (
    <Page title={old ? 'Edit check-in' : 'Check in'} back={back}>
      <Label kind="title">{goal.title}</Label>
      {!!target && (
        <View style={ui.tight}>
          <Label color={c.muted}>This week’s target</Label>
          <Label>{target}</Label>
        </View>
      )}
      <Field label="What I did" placeholder="How did it go?" max={1000} value={text} set={setText} />
      <View style={ui.tight}>
        <Label>{target ? 'Did you hit your target?' : 'Did you make progress?'}</Label>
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
