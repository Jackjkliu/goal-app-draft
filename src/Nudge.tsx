import { useState, useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { NudgeStar, duration } from './NudgeStar';
import { Artwork } from './Artwork';
import { Photo } from './Forms';
import { Label, Page, Field, Button, ui } from './ui';
import type { Picture } from './data';
import { limitText, type NudgeLimit } from './nudges';
import { usePalette } from './theme';

export type Note = { message: string; quote: string; image?: Picture };

// What to send. An empty box sends its example, unless the nudge already says something.
export function readyNote(note: Note, name: string, quoting: boolean): Note {
  const quote = quoting ? note.quote.trim() || exampleQuote : '';
  const blank = quote || note.image ? '' : exampleFor(name);
  return { ...note, message: note.message.trim() || blank, quote };
}
export const exampleQuote = 'A small step still counts.';
export const exampleFor = (name: string) => 'I’m rooting for you, ' + name.split(' ')[0] + '!';

function useNudgeMotion() {
  const initial = useReducedMotion();
  const [reduced, set] = useState(initial);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      const sync = () => set(query.matches);
      sync();
      query.addEventListener('change', sync);
      return () => query.removeEventListener('change', sync);
    }
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', set);
    void AccessibilityInfo.isReduceMotionEnabled().then(set);
    return () => listener.remove();
  }, []);
  return reduced;
}

export function Nudge({
  face,
  name,
  previous,
  opener = '',
  back,
  send,
  answering,
  limit,
  footnote = 'Preview only. This stays on your phone and won’t send a message.',
  notice,
}: {
  face: ReactNode;
  name: string;
  previous?: Note;
  // A message to start from, which can be changed before sending.
  opener?: string;
  back: () => void;
  // Resolve to false to stay here, for example when sending failed.
  send: (note: Note) => void | Promise<boolean>;
  // What this replies to, shown above it.
  answering?: ReactNode;
  // Looks up how many more this person can get today.
  limit?: () => Promise<NudgeLimit>;
  footnote?: string;
  notice?: ReactNode;
}) {
  const c = usePalette();
  const [draft, set] = useState<Note>(previous ?? { message: opener, quote: '' });
  const [review, preview] = useState(!!previous);
  const [quote, attach] = useState(!!previous?.quote);
  const [sending, start] = useState(false);
  const [rule, setRule] = useState<NudgeLimit>();
  useEffect(() => {
    // Quiet: the server checks the limit again when it's sent.
    limit?.().then(setRule, () => {});
  }, []);
  const word = answering ? 'reply' : 'nudge';
  const reduced = useNudgeMotion();
  const note = readyNote(draft, name, quote);
  const example = !draft.message.trim() && !!note.message;
  // The latest send, without a new one restarting the timer and sending twice.
  const latest = useRef(send);
  latest.current = send;
  useEffect(() => {
    if (!sending) return;
    const timer = setTimeout(
      async () => {
        if ((await latest.current(note)) === false) start(false);
      },
      reduced ? 580 : duration + 20,
    );
    return () => clearTimeout(timer);
  }, [sending, draft, reduced]);
  return (
    <Page
      key={review ? 'preview' : 'edit'}
      scrollKey={sending ? 'sending' : 'compose'}
      title={answering ? (review ? 'Reply preview' : 'Reply') : review ? 'Nudge preview' : 'Nudge'}
      back={back}
    >
      <View style={ui.row}>
        {face}
        <View style={ui.fill}>
          <Label color={c.muted} kind="label">
            To
          </Label>
          <Label kind="heading">{name}</Label>
        </View>
      </View>
      {answering}
      {review ? (
        <Animated.View entering={FadeIn.duration(200)} style={ui.block}>
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            {note.image && (
              <View style={ui.picture}>
                <Artwork picture={note.image} />
              </View>
            )}
            {example && (
              <Label kind="label" color={c.muted}>
                Example message
              </Label>
            )}
            {!!note.message && <Label>{note.message}</Label>}
            {!!note.quote && <Label kind="heading">“{note.quote}”</Label>}
            {sending && <NudgeStar reduced={reduced} />}
          </View>
          <Label color={c.muted} kind="label">
            {footnote}
          </Label>
          {notice}
          <Button
            primary
            disabled={sending}
            label={sending ? 'Sending…' : 'Send ' + word}
            onPress={() => start(true)}
          />
          <Button disabled={sending} label={'Edit ' + word} onPress={() => preview(false)} />
        </Animated.View>
      ) : (
        <>
          {/* On top, so it's seen before writing something that can't be sent. */}
          {rule?.left === 0 && <Label>{limitText(rule, name)}</Label>}
          <Field
            label="Message"
            placeholder={'Ex. ' + exampleFor(name)}
            value={draft.message}
            set={(message) => set({ ...draft, message })}
          />
          {!draft.message.trim() && (
            <Label kind="label" color={c.muted}>
              {example ? 'Write your own, or leave it empty to send the example.' : 'Add a few words of your own if you like.'}
            </Label>
          )}
          {quote ? (
            <View style={ui.tight}>
              <Field
                label="Quote"
                placeholder={'Ex. ' + exampleQuote}
                value={draft.quote}
                set={(text) => set({ ...draft, quote: text })}
              />
              {!draft.quote.trim() && (
                <Label kind="label" color={c.muted}>
                  Add a favorite line, or leave it empty to send the example.
                </Label>
              )}
              <Button
                label="Remove quote"
                onPress={() => {
                  attach(false);
                  set({ ...draft, quote: '' });
                }}
              />
            </View>
          ) : (
            <Button
              label="Add quote"
              icon="add"
              onPress={() => attach(true)}
            />
          )}
          <Photo image={draft.image} set={(image) => set({ ...draft, image })} />
          <Button
            primary
            disabled={rule?.left === 0}
            label={'Preview ' + word}
            onPress={() => preview(true)}
          />
          {/* Below the button, so it doesn't move as this arrives. */}
          {!!rule?.left && (
            <Label kind="label" color={c.muted}>
              {limitText(rule, name)}
            </Label>
          )}
        </>
      )}
    </Page>
  );
}
