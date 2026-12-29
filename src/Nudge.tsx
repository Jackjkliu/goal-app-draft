import { useState, useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { NudgeStar, duration } from './NudgeStar';
import { Artwork } from './Artwork';
import { Photo } from './Forms';
import { Label, Page, Field, Button, ui } from './ui';
import type { Picture } from './data';
import { usePalette } from './theme';

export type Note = { message: string; quote: string; image?: Picture };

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
  back,
  send,
  footnote = 'Preview only. This stays on your phone and won’t send a message.',
  notice,
}: {
  face: ReactNode;
  name: string;
  previous?: Note;
  back: () => void;
  // Resolve to false to stay here, for example when sending failed.
  send: (note: Note) => void | Promise<boolean>;
  footnote?: string;
  notice?: ReactNode;
}) {
  const c = usePalette();
  const [note, set] = useState<Note>(
    previous ?? { message: 'I’m rooting for you, ' + name.split(' ')[0] + '!', quote: '' },
  );
  const [review, preview] = useState(!!previous);
  const [quote, attach] = useState(!!previous?.quote);
  const [sending, start] = useState(false);
  const reduced = useNudgeMotion();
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
  }, [sending, note, reduced]);
  return (
    <Page
      key={review ? 'preview' : 'edit'}
      scrollKey={sending ? 'sending' : 'compose'}
      title={review ? 'Nudge preview' : 'Nudge'}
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
      {review ? (
        <Animated.View entering={FadeIn.duration(200)} style={ui.block}>
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            {note.image && (
              <View style={ui.picture}>
                <Artwork picture={note.image} />
              </View>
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
            label={sending ? 'Sending…' : 'Send nudge'}
            onPress={() => start(true)}
          />
          <Button disabled={sending} label="Edit nudge" onPress={() => preview(false)} />
        </Animated.View>
      ) : (
        <>
          <Field
            label="Message"
            placeholder="Write a few words of encouragement"
            value={note.message}
            set={(message) => set({ ...note, message })}
          />
          {quote ? (
            <View style={ui.tight}>
              <Field
                label="Quote"
                placeholder="Add a favorite line"
                value={note.quote}
                set={(text) => set({ ...note, quote: text })}
              />
              <Button
                label="Remove quote"
                onPress={() => {
                  attach(false);
                  set({ ...note, quote: '' });
                }}
              />
            </View>
          ) : (
            <Button
              label="Add quote"
              icon="add"
              onPress={() => {
                attach(true);
                set({ ...note, quote: 'A small step still counts.' });
              }}
            />
          )}
          <Photo image={note.image} set={(image) => set({ ...note, image })} />
          <Button
            primary
            label="Preview nudge"
            disabled={!note.image && !note.message.trim() && !note.quote.trim()}
            onPress={() => {
              set({ ...note, message: note.message.trim(), quote: note.quote.trim() });
              preview(true);
            }}
          />
        </>
      )}
    </Page>
  );
}
