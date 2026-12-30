import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Artwork } from './Artwork';
import type { Backend, Home, Notice, SentNudge } from './backend';
import { Who, when } from './SharedPeople';
import { usePalette } from './theme';
import { useAction } from './useAction';
import { Button, Label, Page, ui } from './ui';

const pageSize = 50;

// A nudge and its notification are saved together, so their times match.
// They can be written differently, so compare the moment and not the text.
const fromNotice = (n: Notice): SentNudge => ({
  id: 'notice',
  sender: n.actor,
  at: n.at,
  message: n.message ?? '',
  quote: n.quote ?? '',
  photo: n.photo,
});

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
  nudge?: () => void;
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
  const tapped = opened && fromNotice(opened);
  const top = tapped ? (nudges?.find((n) => n.sender === pal && +new Date(n.at) === +new Date(tapped.at)) ?? tapped) : nudges?.[0];
  const rest = nudges?.filter((n) => n !== top) ?? [];
  const words = (n: SentNudge, big: boolean) => (
    <>
      {n.photo?.uri && (
        <View style={ui.picture}>
          <Artwork picture={n.photo} />
        </View>
      )}
      {!!n.message && <Label kind={big ? 'title' : undefined}>{n.message}</Label>}
      {!!n.quote && <Label kind="heading">“{n.quote}”</Label>}
    </>
  );
  const from = (n: SentNudge) => (n.sender === pal ? name : 'You') + ' · ' + when(n.at);
  return (
    <Page title="Nudges" back={back}>
      <Who home={home} id={pal} n={48}>
        <View style={ui.fill}>
          <Label kind="heading">{name}</Label>
          {top && (
            <Label kind="label" color={c.muted}>
              {top.sender === pal ? when(top.at) : from(top)}
            </Label>
          )}
        </View>
      </Who>
      {notice}
      {message && (
        <View accessibilityRole="alert">
          <Label>{message}</Label>
        </View>
      )}
      {top && <View style={[ui.panel, { backgroundColor: c.surface }]}>{words(top, true)}</View>}
      {nudges?.length === 0 && !top && (
        <Label color={c.muted}>No nudges between you and {name} yet. They’ll be saved here.</Label>
      )}
      {/* Waits for the list, so it doesn't jump down as that arrives. */}
      {nudge && (top || nudges || message) && <Button primary label={top?.sender === pal ? 'Reply to ' + name : 'Nudge ' + name} onPress={nudge} />}
      {rest.length > 0 && (
        <View style={ui.block}>
          <Label kind="heading">{opened ? 'Other nudges' : 'Earlier nudges'}</Label>
          {rest.map((n) => (
            <View key={n.id} style={[ui.panel, { backgroundColor: c.surface }]}>
              <Label kind="label" color={c.muted}>
                {from(n)}
              </Label>
              {words(n, false)}
            </View>
          ))}
          {nudges!.length === count && (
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
