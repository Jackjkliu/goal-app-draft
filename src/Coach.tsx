import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { View } from 'react-native';
import type { ChatTurn } from './backend';
import { space as s, usePalette } from './theme';
import { Button, Field, Label, Page, ui } from './ui';

// Set once the coach function and its key are ready, so nobody meets a dead button.
export const coaching = process.env.EXPO_PUBLIC_COACH === '1';
const key = 'goal-app.coach.v1';

export function Coach({
  title,
  aim,
  busy,
  back,
  send,
  save,
}: {
  // The goal being talked about, if there is one yet.
  title?: string;
  aim: string;
  busy: boolean;
  back: () => void;
  // Null means today's messages are used up.
  send: (turns: ChatTurn[]) => Promise<string | null>;
  save: (text: string) => void;
}) {
  const c = usePalette();
  const [agreed, agree] = useState(() => localStorage.getItem(key) === '1');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [text, setText] = useState('');
  const [step, setStep] = useState('');
  const [waiting, wait] = useState(false);
  const [problem, setProblem] = useState('');
  const end = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (turns.length) (end.current as unknown as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
  }, [turns, waiting]);

  async function talk() {
    const next: ChatTurn[] = [...turns, { role: 'user', content: text.trim() }];
    setProblem('');
    wait(true);
    try {
      const reply = await send(next);
      if (reply === null) return setProblem('That’s all the coach can do today. Come back tomorrow, or save your step below.');
      setTurns([...next, { role: 'assistant', content: reply }]);
      setText('');
    } catch {
      setProblem('The coach couldn’t answer. Check your connection and try again.');
    } finally {
      wait(false);
    }
  }

  if (!agreed)
    return (
      <Page title="Goal coach" back={back}>
        <Label kind="title">Think it through</Label>
        <Label>The coach asks questions to help you find your own next small step.</Label>
        <Label color={c.muted}>
          It’s Claude, an AI made by Anthropic, and it can get things wrong. Your messages
          {title ? ', this goal and its last three check-ins' : ''} are sent to Anthropic to write each reply, and may be kept there for 30 days.
          This app doesn’t save the chat, and your friends can’t see it.
        </Label>
        <Button
          primary
          label="Start"
          onPress={() => {
            localStorage.setItem(key, '1');
            agree(true);
          }}
        />
      </Page>
    );
  const full = turns.length >= 40;
  const said = (turn: ChatTurn, i: number | string) => {
    const mine = turn.role === 'user';
    return (
      <View
        key={i}
        style={[
          ui.panel,
          { backgroundColor: mine ? c.raised : c.surface, alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '88%' },
        ]}
      >
        <Label kind="label" color={c.muted}>
          {mine ? 'You' : 'Coach'}
        </Label>
        <Label>{turn.content}</Label>
      </View>
    );
  };
  return (
    <Page title="Goal coach" back={back}>
      {title && <Label kind="heading">{title}</Label>}
      <View accessibilityLiveRegion="polite" style={{ gap: s.md }}>
        {said({ role: 'assistant', content: 'What are you hoping to make progress on?' }, 'hello')}
        {turns.map(said)}
        {waiting && said({ role: 'user', content: text.trim() }, 'sending')}
        {waiting && <Label color={c.muted}>Thinking…</Label>}
        <View ref={end} />
      </View>
      {full ? (
        <Label color={c.muted}>This chat is full. Save your step below, or go back and start a new one.</Label>
      ) : (
        !waiting && (
          <>
            <Field label="Your message" placeholder="Say it however you like" max={1000} value={text} set={setText} />
            {!!problem && (
              <View accessibilityRole="alert">
                <Label>{problem}</Label>
              </View>
            )}
            <Button primary label="Send" disabled={!text.trim()} onPress={talk} />
          </>
        )
      )}
      <View style={[ui.panel, { backgroundColor: c.surface }]}>
        <Field
          label={title ? 'My step, in my own words' : 'My goal, in my own words'}
          placeholder={title ? 'Fill this in when you’ve found it' : 'Fill this in when it’s clear'}
          value={step}
          set={setStep}
        />
        <Button
          label={title ? 'Save as ' + aim : 'Make this a goal'}
          disabled={busy || waiting || !step.trim()}
          onPress={() => save(step.trim())}
        />
      </View>
    </Page>
  );
}
