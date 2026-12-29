import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon } from './Artwork';
import type { Home } from './backend';
import { addDays, dayLabel } from './days';
import { active, type Group } from './groupRules';
import { Toggle } from './Settings';
import { Who } from './SharedPeople';
import { radius, space as s, usePalette } from './theme';
import { Button, Label, Page, fadeIn, ui } from './ui';
import { dayOf } from './weeks';

export type GroupDailyActions = {
  choose: () => void;
  tick: (goal: string) => void;
  // Asks a pal to pick one.
  nudge: (pal: string) => void;
  // Says a nudge was just sent.
  note?: ReactNode;
};

// Monday to Sunday, filled in on the days it was done.
function Days({ days, week, today }: { days: string[]; week: string; today: string }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {[0, 1, 2, 3, 4, 5, 6].map((n) => {
        const day = addDays(week, n);
        const done = days.includes(day);
        return (
          <View
            key={day}
            accessible
            accessibilityLabel={dayLabel(day, today) + (done ? ', done' : day > today ? ', still to come' : ', not done')}
            style={{ alignItems: 'center', gap: s.xs }}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: radius.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: done ? c.success : c.raised,
                borderWidth: day === today ? 2 : 0,
                borderColor: c.text,
                opacity: day > today ? 0.5 : 1,
              }}
            >
              {done && <Icon name="check" n={14} color={c.bg} />}
            </View>
            <Label kind="label" color={day === today ? c.text : c.muted}>
              {new Date(day).toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' })}
            </Label>
          </View>
        );
      })}
    </View>
  );
}

// Everyone's own daily goal, for groups that turned this on.
export function GroupDailies({
  home,
  group,
  week,
  busy,
  choose,
  tick,
  nudge,
  note,
}: GroupDailyActions & { home: Home; group: Group; week: string; busy: boolean }) {
  const c = usePalette();
  const today = dayOf(new Date());
  const everyone = active(group).map((m) => m.id);
  // You first, then people who have picked one.
  const picks = everyone
    .map((id) => ({ id, pick: group.dailies.find((d) => d.person === id) }))
    .sort((a, b) => Number(b.id === home.id) - Number(a.id === home.id) || Number(!!b.pick) - Number(!!a.pick));
  const chosen = picks.filter((p) => p.pick).length;
  const all = chosen === everyone.length;
  const done = picks.filter((p) => p.pick?.days.includes(today)).length;
  return (
    <View style={ui.block}>
      <View style={ui.tight}>
        <Label kind="heading">Our daily goals</Label>
        <Label color={c.muted}>Everyone picks their own. These don’t earn points.</Label>
      </View>
      {everyone.length > 1 && (
        <Animated.View
          key={all ? 'all' : 'some'}
          entering={fadeIn()}
          accessibilityLiveRegion="polite"
          style={[ui.panel, { backgroundColor: c.surface }]}
        >
          <View style={ui.row}>
            <View style={ui.fill}>
              <Label kind="heading">{all ? 'Everyone’s in!' : `${chosen} of ${everyone.length} have picked`}</Label>
              <Label kind="label" color={c.muted}>
                {chosen ? `${done} of ${chosen} done today` : 'Be the first to pick one.'}
              </Label>
            </View>
            {all && <Icon name="check" color={c.success} n={28} />}
          </View>
          <View aria-hidden style={{ flexDirection: 'row', gap: 3 }}>
            {everyone.map((id, i) => (
              <View
                key={id}
                style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: c.success, opacity: i < chosen ? 1 : 0.25 }}
              />
            ))}
          </View>
        </Animated.View>
      )}
      {!all && note}
      {picks.map(({ id, pick }) => {
        const me = id === home.id;
        const now = pick?.days.includes(today);
        return (
          <View key={id} style={[ui.panel, { backgroundColor: c.surface }]}>
            <Who home={home} id={id} n={36}>
              <View style={ui.fill}>
                <Label kind="label" color={c.muted}>
                  {me ? 'You' : home.people[id]?.name}
                </Label>
                <Label kind={pick ? 'heading' : 'body'} color={pick ? c.text : c.muted}>
                  {pick ? pick.title : me ? 'Pick a daily goal to do with the group.' : 'Hasn’t picked one yet'}
                </Label>
              </View>
            </Who>
            {!me && !pick && home.pals.some((p) => p.id === id) && (
              <Button label={'Nudge ' + home.people[id]?.name} onPress={() => nudge(id)} />
            )}
            {pick && <Days days={pick.days} week={week} today={today} />}
            {me && (
              <View style={ui.wrap}>
                {pick && (
                  <Button
                    primary={!now}
                    icon={now ? 'check' : undefined}
                    label={now ? 'Done today' : 'I did it today'}
                    disabled={busy || now}
                    onPress={() => tick(pick.goal)}
                  />
                )}
                <Button primary={!pick} label={pick ? 'Change daily goal' : 'Pick a daily goal'} onPress={choose} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

export function PickDaily({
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
  const current = group.dailies.find((d) => d.person === home.id)?.goal;
  const mine = home.goals.filter((g) => g.mine && g.daily);
  return (
    <Page title="Your daily goal here" back={back}>
      <Label color={c.muted}>
        {group.name} will see this goal’s name and which days you did it, from this week on. Your notes and earlier
        weeks stay private.
      </Label>
      <Label color={c.muted}>You can switch to a different one whenever you like, such as each Monday.</Label>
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
        label={mine.length ? 'Add another daily goal' : 'Add your first daily goal'}
        onPress={add}
      />
      {current && (
        <>
          <Label color={c.muted}>Taking it out hides it from the group. You keep the goal and its streak.</Label>
          <Button label="Take my daily goal out" disabled={busy} onPress={() => pick(null)} />
        </>
      )}
    </Page>
  );
}

// The switch in a group's settings. Turning it off asks first once someone has picked.
export function DailySwitch({ group, may, busy, turn }: { group: Group; may: boolean; busy: boolean; turn: (yes: boolean) => void }) {
  const c = usePalette();
  const [sure, ask] = useState(false);
  return (
    <View style={ui.tight}>
      {may ? (
        <Toggle
          title="Everyone has a daily goal"
          checked={group.daily}
          toggle={() => {
            if (busy) return;
            if (group.daily && group.dailies.length) return ask(!sure);
            turn(!group.daily);
          }}
        />
      ) : (
        <Label>Everyone has a daily goal · {group.daily ? 'On' : 'Off'}</Label>
      )}
      <Label kind="label" color={c.muted}>
        {group.daily
          ? 'Each member picks one daily goal of their own, and the group sees which days they did it.'
          : 'Turn this on if you want each member to pick a daily goal of their own to do with the group.'}
      </Label>
      {sure && group.daily && (
        <View accessibilityLiveRegion="polite" style={ui.tight}>
          <Label>Are you sure? Everyone’s pick will be cleared from this group. They keep the goals and their streaks.</Label>
          <View style={ui.wrap}>
            <Button primary label="Keep it on" disabled={busy} onPress={() => ask(false)} />
            <Button
              label="Turn it off"
              disabled={busy}
              onPress={() => {
                ask(false);
                turn(false);
              }}
            />
          </View>
        </View>
      )}
    </View>
  );
}
