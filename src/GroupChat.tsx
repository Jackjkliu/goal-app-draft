import { Fragment, type ComponentRef, useContext, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import type { Backend, ChatMessage, Home } from './backend';
import { dayLabel } from './days';
import { useType } from './fonts';
import type { Group } from './groupRules';
import { Face, People } from './SharedPeople';
import { radius, size, space as s, usePalette } from './theme';
import { useAction } from './useAction';
import { Button, Label, Pressable, ui } from './ui';
import { dayOf } from './weeks';

// The server sends this many messages at a time.
const pageSize = 50;
const timeOf = (at: string) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function GroupChat({
  home,
  group,
  backend,
  back,
  seen,
}: {
  home: Home;
  group: Group;
  backend: Backend;
  back: () => void;
  // Called with the newest message on screen.
  seen: (newest: number) => void;
}) {
  const c = usePalette();
  const f = useType();
  const { view } = useContext(People);
  const { run, busy, message, setMessage } = useAction();
  const [messages, setMessages] = useState<ChatMessage[]>();
  const [more, setMore] = useState(false);
  const [text, setText] = useState('');
  // Your own message that was tapped, and whether deleting it was asked for.
  const [picked, pick] = useState<{ id: number; sure?: boolean }>();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const place = useRef({ y: 0, height: 0, atEnd: true, adding: false });
  const asked = useRef(0);
  const shown = useRef(0);

  async function load() {
    const turn = ++asked.current;
    const latest = await backend.groupChat(group.id);
    // A slow, older answer must not replace a newer one.
    if (turn < shown.current) return;
    if (!shown.current) setMore(latest.length === pageSize);
    shown.current = turn;
    // Earlier pages stay. The newest page is replaced, so deleted messages go.
    setMessages((old = []) => [...old.filter((m) => latest.length > 0 && m.id < latest[0].id), ...latest]);
    if (latest.length) seen(latest[latest.length - 1].id);
  }
  useEffect(() => {
    void run(load);
    const check = () => {
      if (!document.hidden) load().catch(() => {});
    };
    const timer = setInterval(check, 3000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  const earlier = () =>
    run(async () => {
      const page = await backend.groupChat(group.id, messages![0].id);
      place.current.adding = true;
      setMore(page.length === pageSize);
      setMessages((now = []) => [...page, ...now]);
    });
  function send() {
    const words = text.trim();
    if (!words || busy) return;
    // Keeps the keyboard open for the next message.
    input.current?.focus();
    void run(async () => {
      if (!(await backend.sendToGroup(group.id, words)))
        return setMessage('That’s a lot of messages at once. Wait a minute, then send this one.');
      setText('');
      place.current.atEnd = true;
      await load();
    });
  }
  const remove = (id: number) =>
    run(async () => {
      await backend.deleteMessage(id);
      pick(undefined);
      setMessages((now = []) => now.filter((m) => m.id !== id));
      await load();
    });

  const today = dayOf(new Date());
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[ui.fill, { backgroundColor: c.bg }]}
    >
      <View style={[ui.row, ui.header]}>
        <Button compact icon="back" label="Back" onPress={back} />
        <View style={ui.fill}>
          <Label kind="heading" lines={1}>
            {group.name}
          </Label>
          <Label kind="label" color={c.muted}>
            Group chat
          </Label>
        </View>
      </View>
      <ScrollView
        ref={list}
        style={ui.fill}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          place.current.y = contentOffset.y;
          place.current.atEnd = contentOffset.y + layoutMeasurement.height > contentSize.height - 80;
        }}
        onContentSizeChange={(_, height) => {
          const { y, height: before, atEnd, adding } = place.current;
          place.current = { ...place.current, height, adding: false };
          // Earlier messages push everything down, so follow what was being read.
          if (adding) list.current?.scrollTo({ y: y + height - before, animated: false });
          else if (atEnd) list.current?.scrollToEnd({ animated: false });
        }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'flex-end',
          paddingHorizontal: s.side,
          paddingVertical: s.md,
          gap: s.sm,
        }}
      >
        {more && <Button label="Earlier messages" disabled={busy} onPress={earlier} />}
        {messages?.length === 0 && (
          <Label color={c.muted}>
            Say hi to the group. Messages are saved here, and anyone who joins later can read them too.
          </Label>
        )}
        {messages?.map((m, i) => {
          const last = messages[i - 1];
          const day = dayOf(new Date(m.at));
          const newDay = !last || dayOf(new Date(last.at)) !== day;
          const mine = m.author === home.id;
          const first = newDay || last.author !== m.author;
          const person = home.people[m.author];
          const open = picked?.id === m.id;
          return (
            <Fragment key={m.id}>
              {newDay && (
                <View style={{ alignItems: 'center', paddingTop: s.md }}>
                  <Label kind="label" color={c.muted}>
                    {dayLabel(day, today)}
                  </Label>
                </View>
              )}
              <View
                style={{
                  flexDirection: 'row',
                  gap: s.sm,
                  alignSelf: mine ? 'flex-end' : 'flex-start',
                  maxWidth: '86%',
                  paddingTop: first ? s.sm : 0,
                }}
              >
                {!mine &&
                  (first && person ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={'View ' + person.name}
                      hitSlop={8}
                      onPress={() => view(m.author)}
                      style={{ alignSelf: 'flex-start' }}
                    >
                      <Face person={person} n={32} />
                    </Pressable>
                  ) : (
                    <View style={{ width: 32 }} />
                  ))}
                <View style={{ flexShrink: 1, gap: s.xs, alignItems: mine ? 'flex-end' : 'flex-start' }}>
                  {first && (
                    <Label kind="label" color={c.muted}>
                      {(mine ? '' : (person?.name ?? 'Someone who left') + ' · ') + timeOf(m.at)}
                    </Label>
                  )}
                  <Pressable
                    disabled={!mine}
                    accessibilityRole={mine ? 'button' : undefined}
                    accessibilityLabel={mine ? 'Your message: ' + m.text : undefined}
                    onPress={() => pick(open ? undefined : { id: m.id })}
                    style={{
                      backgroundColor: mine ? c.text : c.surface,
                      borderRadius: radius.input,
                      paddingHorizontal: s.lg,
                      paddingVertical: s.md,
                      maxWidth: '100%',
                    }}
                  >
                    <Label color={mine ? c.bg : c.text}>{m.text}</Label>
                  </Pressable>
                  {open && !picked.sure && (
                    <Button label="Delete message" disabled={busy} onPress={() => pick({ id: m.id, sure: true })} />
                  )}
                  {open && picked.sure && (
                    <>
                      <Label>Are you sure? It will be deleted for everyone.</Label>
                      <View style={ui.wrap}>
                        <Button primary label="Keep" disabled={busy} onPress={() => pick(undefined)} />
                        <Button label="Delete for everyone" disabled={busy} onPress={() => remove(m.id)} />
                      </View>
                    </>
                  )}
                </View>
              </View>
            </Fragment>
          );
        })}
      </ScrollView>
      <View style={{ paddingHorizontal: s.side, paddingVertical: s.md, gap: s.sm }}>
        {message && (
          <View accessibilityRole="alert">
            <Label>{message}</Label>
          </View>
        )}
        <View style={ui.row}>
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            accessibilityLabel="Message"
            placeholder={'Message ' + group.name}
            placeholderTextColor={c.muted}
            multiline
            numberOfLines={Math.min(4, text.split('\n').length + Math.floor(text.length / 34))}
            maxLength={1000}
            style={{
              flex: 1,
              color: c.text,
              fontFamily: f.sans,
              fontSize: size.body,
              paddingHorizontal: s.lg,
              paddingVertical: s.md,
              minHeight: 48,
              maxHeight: 120,
              borderRadius: radius.input,
              backgroundColor: c.raised,
            }}
          />
          <Button compact primary icon="send" label="Send" disabled={!text.trim()} onPress={send} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
