import { useContext, useState } from 'react';
import { View } from 'react-native';
import { Icon, OnPhoto } from './Artwork';
import type { SharedGoal } from './backend';
import { addDays, badges, bestRun, dayLabel, dayRun, type GoalDay } from './days';
import { cardColor, inkOn, photo, radius, space as s, usePalette } from './theme';
import { Button, Field, Label, ui } from './ui';
import { dayOf } from './weeks';

const inARow = (n: number) => n + (n === 1 ? ' day' : ' days') + ' in a row';

export function DailyTag({ ink, text = 'Daily' }: { ink?: string; text?: string }) {
  const c = usePalette();
  const onPhoto = useContext(OnPhoto);
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: ink ?? c.muted,
        backgroundColor: onPhoto ? photo.scrim : undefined,
        borderRadius: radius.pill,
        paddingHorizontal: s.sm,
        paddingVertical: 2,
        flexShrink: 0,
      }}
    >
      <Label kind="label" color={ink ?? c.text}>
        {text}
      </Label>
    </View>
  );
}

// A day someone is proud of, as their pals see it.
export function ProudDay({ entry }: { entry: GoalDay }) {
  const c = usePalette();
  return (
    <View style={{ gap: s.xs }}>
      <View style={ui.row}>
        <Icon name="flame" color={c.shared} n={18} />
        <View style={ui.fill}>
          <Label kind="label" color={c.success}>
            {dayLabel(entry.day, dayOf(new Date()))} · Did it
            {entry.run && entry.run > 1 ? ' · ' + inARow(entry.run) : ''}
          </Label>
        </View>
      </View>
      {!!entry.note && <Label>{entry.note}</Label>}
    </View>
  );
}

// What a weekly goal keeps from when it was daily.
export function PastDays({ goal }: { goal: SharedGoal }) {
  const c = usePalette();
  const days = goal.days ?? [];
  if (!goal.mine || goal.daily || !days.length) return null;
  const best = bestRun(days.map((d) => d.day));
  const earned = badges.filter((n) => n <= best).length;
  return (
    <View style={ui.tight}>
      <Label kind="heading">When it was daily</Label>
      <Label>
        {days.length === 1 ? '1 day done' : days.length + ' days done'} · Best streak {best === 1 ? '1 day' : best + ' days'}
        {earned ? ` · ${earned} ${earned === 1 ? 'badge' : 'badges'}` : ''}
      </Label>
      <Label kind="label" color={c.muted}>
        Saved for if you switch it back to daily.
      </Label>
    </View>
  );
}

type Actions = {
  tick: (day: string, yes: boolean) => void;
  // Null takes the day back.
  share: (day: string, note: string | null) => void;
};
export function DailyPanel({
  goal,
  busy,
  sharedWith,
  tick,
  share,
}: Actions & { goal: SharedGoal; busy: boolean; sharedWith: string[] }) {
  const c = usePalette();
  const today = dayOf(new Date());
  const yesterday = addDays(today, -1);
  const days = goal.days ?? [];
  const dates = days.map((d) => d.day);
  const now = days.find((d) => d.day === today);
  const run = dayRun(dates, today);
  const best = bestRun(dates);
  const earned = badges.filter((n) => n <= best);
  const next = badges.find((n) => n > Math.max(run, best)) ?? 0;
  const card = cardColor(goal.color);
  const [note, setNote] = useState('');
  if (!goal.mine)
    return (
      <View style={ui.block}>
        {!!goal.target && (
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label color={c.muted}>A good day means</Label>
            <Label kind="heading">{goal.target}</Label>
          </View>
        )}
        <Label kind="heading">Days {goal.owner} shared</Label>
        {!days.length && <Label color={c.muted}>Days they’re proud of will appear here.</Label>}
        {days.map((d) => (
          <View key={d.day} style={[ui.panel, { backgroundColor: c.surface }]}>
            <ProudDay entry={d} />
          </View>
        ))}
      </View>
    );
  return (
    <View style={ui.block}>
      <View style={[ui.panel, { backgroundColor: c.surface }]}>
        {!!goal.target && (
          <>
            <Label color={c.muted}>A good day means</Label>
            <Label kind="heading">{goal.target}</Label>
          </>
        )}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[6, 5, 4, 3, 2, 1, 0].map((ago) => {
            const day = addDays(today, -ago);
            const done = dates.includes(day);
            return (
              <View
                key={day}
                accessible
                accessibilityLabel={dayLabel(day, today) + (done ? ', done' : ', not done')}
                style={{ alignItems: 'center', gap: s.xs }}
              >
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: radius.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: done ? card : c.raised,
                    borderWidth: ago ? 0 : 2,
                    borderColor: c.text,
                  }}
                >
                  {done && <Icon name="check" n={16} color={inkOn(card)} />}
                </View>
                <Label kind="label" color={ago ? c.muted : c.text}>
                  {new Date(day).toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' })}
                </Label>
              </View>
            );
          })}
        </View>
        <Button
          primary={!now}
          icon={now ? 'check' : undefined}
          label={now ? 'Done today' : 'I did it today'}
          disabled={busy || !!now}
          onPress={() => tick(today, true)}
        />
        <View style={ui.wrap}>
          {now && <Button label="Undo today" disabled={busy} onPress={() => tick(today, false)} />}
          {!dates.includes(yesterday) && (
            <Button label="I did it yesterday too" disabled={busy} onPress={() => tick(yesterday, true)} />
          )}
        </View>
      </View>
      <View style={[ui.panel, { backgroundColor: c.surface }]}>
        <View style={ui.row}>
          <Icon name="flame" color={run ? c.personal : c.muted} n={30} />
          <View style={ui.fill}>
            <Label kind="heading">
              {now && badges.includes(run) ? `You earned the ${run}-day badge!` : run ? inARow(run) : 'Start a new run today'}
            </Label>
            {!!next && (
              <Label kind="label" color={c.muted}>
                {next - run} more to the {next}-day badge
              </Label>
            )}
          </View>
        </View>
        {earned.length > 0 && (
          <View style={ui.wrap}>
            {earned.map((n) => (
              <View
                key={n}
                accessible
                accessibilityLabel={n + '-day badge'}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: radius.pill,
                  backgroundColor: card,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Label kind="heading" color={inkOn(card)}>
                  {n}
                </Label>
              </View>
            ))}
          </View>
        )}
      </View>
      {now && (
        <View style={[ui.panel, { backgroundColor: c.surface }]}>
          <Label kind="heading">{now.shared ? 'You shared today' : 'Proud of today?'}</Label>
          {now.shared ? (
            <>
              <ProudDay entry={now} />
              <Button label="Stop sharing today" disabled={busy} onPress={() => share(today, null)} />
            </>
          ) : sharedWith.length ? (
            <>
              <Label color={c.muted}>
                {sharedWith.join(', ')} will see today, your note and how many days in a row you’ve done.
              </Label>
              <Field label="Note (optional)" placeholder="Ex. Said no to a second dessert" value={note} set={setNote} max={300} />
              <Button label="Share today" icon="people" disabled={busy} onPress={() => share(today, note.trim())} />
            </>
          ) : (
            <Label color={c.muted}>Share this goal with a pal below, then you can post the days you’re proud of.</Label>
          )}
        </View>
      )}
    </View>
  );
}
