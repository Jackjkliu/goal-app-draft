import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Artwork } from './Artwork';
import type { Backend, Home, Notice, SentNudge } from './backend';
import { nudgeCards, type NudgeCard } from './nudges';
import { Who, when } from './SharedPeople';
import { usePalette } from './theme';
import { useAction } from './useAction';
import { Button, Label, Page, ui } from './ui';

const pageSize = 50;

// Shown until the whole conversation arrives.
const fromNotice = (n: Notice): SentNudge => ({
  id: n.nudge ?? 'notice',
  thread: n.thread,
  sender: n.actor,
  at: n.at,
  message: n.message ?? '',
  quote: n.quote ?? '',
  photo: n.photo,
});

// Who said it, when, and what.
export function NudgeWords({ nudge: n, name, big }: { nudge: SentNudge; name: string; big?: boolean }) {
  const c = usePalette();
  return (
    <View style={ui.tight}>
      <Label kind="label" color={c.muted}>
        {name + ' · ' + when(n.at)}
      </Label>
      {n.photo?.uri && (
        <View style={ui.picture}>
          <Artwork picture={n.photo} />
        </View>
      )}
      {!!n.message && <Label kind={big ? 'title' : undefined}>{n.message}</Label>}
      {!!n.quote && <Label kind="heading">“{n.quote}”</Label>}
    </View>
  );
}

// Every nudge between you and one pal, whoever sent it.
export function NudgeHistory({
  home,
  pal,
  opened,
  backend,
  notice,
  back,
  nudge,
}: {
  home: Home;
  pal: string;
  // The notification that was tapped. Its nudge goes on top.
  opened?: Notice;
  backend: Backend;
  notice: ReactNode;
  back: () => void;
  // Missing when you aren't pals anymore.
  nudge?: (reply?: SentNudge) => void;
}) {
  const c = usePalette();
  const { run, busy, message } = useAction();
  const [nudges, setNudges] = useState<SentNudge[]>();
  const [count, setCount] = useState(pageSize);
  const asked = useRef(0);
  async function load(many: number) {
    const turn = ++asked.current;
    const next = await backend.nudges(pal, many);
    // A slow, older answer must not replace a newer one.
    if (turn === asked.current) setNudges(next);
  }
  useEffect(() => {
    void run(() => load(count));
  }, []);
  // The app checks for news every few seconds, so this follows along. Quiet on failure.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else load(count).catch(() => {});
  }, [home]);

  const name = home.people[pal]?.name ?? opened?.name ?? '';
  const cards = nudges && nudgeCards(nudges);
  const tapped = opened && fromNotice(opened);
  const top: NudgeCard | undefined = tapped
    ? (cards?.find((card) => card.words.some((n) => n.id === tapped.id)) ?? { id: tapped.thread ?? tapped.id, words: [tapped] })
    : cards?.[0];
  const rest = cards?.filter((card) => card !== top) ?? [];
  // Their turn or yours: the main button is a reply when they had the last word.
  const theirs = top?.words.at(-1)?.sender === pal;
  const show = ({ id, words }: NudgeCard, big: boolean) => {
    const answer = words.filter((n) => n.sender === pal).at(-1);
    return (
      <View key={id} style={[ui.panel, { backgroundColor: c.surface }]}>
        {words.map((n, i) => (
          <View key={n.id} style={i > 0 && { marginLeft: 8, paddingLeft: 14, borderLeftWidth: 2, borderLeftColor: c.muted }}>
            <NudgeWords nudge={n} name={n.sender === pal ? name : 'You'} big={big && !i} />
          </View>
        ))}
        {nudge && answer && <Button primary={big && theirs} label={'Reply to ' + name} onPress={() => nudge(answer)} />}
      </View>
    );
  };
  return (
    <Page title="Nudges" back={back}>
      <Who home={home} id={pal} n={48}>
        <View style={ui.fill}>
          <Label kind="heading">{name}</Label>
        </View>
      </Who>
      {notice}
      {message && (
        <View accessibilityRole="alert">
          <Label>{message}</Label>
        </View>
      )}
      {top && show(top, true)}
      {nudges?.length === 0 && !top && (
        <Label color={c.muted}>No nudges between you and {name} yet. They’ll be saved here.</Label>
      )}
      {/* Waits for the list, so it doesn't jump down as that arrives. */}
      {nudge && (top || nudges || message) && <Button primary={!theirs} label={'Nudge ' + name} onPress={() => nudge()} />}
      {rest.length > 0 && (
        <View style={ui.block}>
          <Label kind="heading">{opened ? 'Other nudges' : 'Earlier nudges'}</Label>
          {rest.map((card) => show(card, false))}
          {cards!.length === count && (
            <Button
              label="Show older nudges"
              disabled={busy}
              onPress={() =>
                run(async () => {
                  await load(count + pageSize);
                  setCount(count + pageSize);
                })
              }
            />
          )}
        </View>
      )}
    </Page>
  );
}
