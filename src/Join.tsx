import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Invite, Me } from './backend';
import { connect, practicing } from './connect';
import { FontContext, useAppFonts } from './fonts';
import { cleanName, nameProblem, nextStep, readCode, readInvite } from './joinRules';
import { space as s, usePalette, usePreferences } from './theme';
import { Together } from './Together';
import { useAction } from './useAction';
import { mondayOf } from './weeks';
import { Button, Field, Label, fadeIn, ui } from './ui';

// Keeps the invite if Safari reloads this tab.
const key = 'goal-app.join.v1';

export function Join() {
  const c = usePalette();
  const fonts = useAppFonts();
  return (
    <FontContext.Provider value={fonts}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
        {fonts.loaded && (Platform.OS === 'web' ? <Flow /> : <Unavailable />)}
      </SafeAreaView>
    </FontContext.Provider>
  );
}

function Unavailable() {
  return (
    <Screen id="web" title="Open this in Safari">
      <Label>Joining only works in the browser for now.</Label>
    </Screen>
  );
}

function Screen({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={ui.fill}
    >
      <Animated.ScrollView
        key={id}
        entering={fadeIn()}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          paddingHorizontal: s.side,
          paddingVertical: s.xl,
        }}
      >
        <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: s.xl }}>
          <View accessibilityRole="header">
            <Label kind="title">{title}</Label>
          </View>
          {children}
        </View>
      </Animated.ScrollView>
    </KeyboardAvoidingView>
  );
}

function Flow() {
  const c = usePalette();
  const [backend] = useState(connect);
  const [invite] = useState(() => readInvite(location.hash) ?? sessionStorage.getItem(key) ?? undefined);
  const [me, setMe] = useState<Me | null>();
  const [offer, setOffer] = useState<Invite | null>();
  const group = offer?.group;
  const inviter = offer?.from;
  const [text, setText] = useState('');
  const [joined, setJoined] = useState<Invite>();
  // What's typed so far while getting an account back.
  const [code, setCode] = useState<string>();
  const { run, busy, message, setMessage } = useAction();
  const { update } = usePreferences();

  async function look() {
    const [who, from] = await Promise.all([backend.me(), invite ? backend.peek(invite) : null]);
    setOffer(from);
    setMe(who);
  }
  const load = () => run(look);

  useEffect(() => {
    if (invite) sessionStorage.setItem(key, invite);
    // Keep the secret out of the address bar, history and screenshots.
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
    void load();
  }, []);

  const notice = message && (
    <View accessibilityRole="alert">
      <Label>{message}</Label>
    </View>
  );
  if (me === undefined)
    return notice ? (
      <Screen id="retry" title="Couldn’t load this page">
        {notice}
        <Button primary label="Try again" onPress={load} />
      </Screen>
    ) : null;

  const about =
    group &&
    `${group.members} ${group.members === 1 ? 'member' : 'members'} so far. Everyone in it will see your name and picture. Your goals stay private until you share one.`;
  const step = nextStep({ username: me?.username, inviter });
  const name = cleanName(text);
  const problem = name ? nameProblem(name) : null;

  function finishInvite() {
    sessionStorage.removeItem(key);
    setOffer(null);
  }
  const join = () =>
    run(async () => {
      const worked = await backend.join(invite!, name, mondayOf(new Date()));
      // Also covers an earlier try that worked but whose reply was lost.
      const who = await backend.me();
      if (who) {
        setJoined(offer!);
        update({ view: 'Cozy' });
      } else if (!worked) setMessage('This invite isn’t active anymore. Ask your friend for a new one.');
      finishInvite();
      setMe(who);
    });
  const accept = () =>
    run(async () => {
      if (await backend.accept(invite!, mondayOf(new Date()))) setJoined(offer!);
      else setMessage('This invite is no longer valid. Ask your friend for a new link.');
      finishInvite();
    });

  const recover = () =>
    run(async () => {
      if (!(await backend.recover(readCode(code!))))
        return setMessage('No account has that code. Check each letter, and use the newest code you made.');
      // An invite that was just opened still gets its answer afterwards.
      await look();
      setCode(undefined);
    });
  const returning = !practicing && (
    <Button
      label="I have a recovery code"
      disabled={busy}
      onPress={() => {
        setMessage(undefined);
        setCode('');
      }}
    />
  );
  if (code !== undefined && !me?.username)
    return (
      <Screen id="recover" title="Welcome back">
        <Label color={c.muted}>Enter your recovery code to open your account on this device.</Label>
        <Field
          label="Recovery code"
          value={code}
          set={setCode}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          max={40}
          multi={false}
          input={{
            autoCapitalize: 'characters',
            autoComplete: 'off',
            autoCorrect: false,
            spellCheck: false,
            onSubmitEditing: () => code.trim() && recover(),
          }}
        />
        <Button primary label="Open my account" disabled={!code.trim() || busy} onPress={recover} />
        {notice}
        <Button
          label="Back"
          disabled={busy}
          onPress={() => {
            setMessage(undefined);
            setCode(undefined);
          }}
        />
      </Screen>
    );
  if (group?.full)
    return (
      <Screen id="full" title={group.name + ' is full'}>
        <Label>A group holds up to 30 people. Ask {inviter} to let you know when there’s room.</Label>
        {me?.username ? <Button primary label="Open the app" onPress={finishInvite} /> : returning}
      </Screen>
    );
  if (step === 'closed')
    return (
      <Screen id={step} title="You need an invite">
        {notice || (
          <Label color={c.muted}>
            {invite
              ? 'This invite isn’t active anymore. Ask your friend for a new one.'
              : 'Ask a friend for an invite, then tap the link in their message.'}
          </Label>
        )}
        {returning}
        {practicing && (
          <Label kind="label" color={c.muted}>
            Practice mode. Add #practice to the end of this address to try an invite.
          </Label>
        )}
      </Screen>
    );
  if (step === 'join')
    return (
      <Screen id={step} title={group ? 'Join ' + group.name : inviter + ' invited you'}>
        <Label color={c.muted}>
          {group
            ? inviter + ' invited you to this group. ' + about
            : 'Keep each other going on the goals you choose to share.'}
        </Label>
        <Field
          label="Your name"
          value={text}
          set={setText}
          placeholder="What friends call you"
          max={40}
          multi={false}
          input={{
            autoComplete: 'nickname',
            onSubmitEditing: () => name && !problem && join(),
          }}
        />
        {problem && (
          <View accessibilityRole="alert">
            <Label>{problem}</Label>
          </View>
        )}
        <Button primary label="Join" disabled={!name || !!problem || busy} onPress={join} />
        {notice}
        {returning}
        {practicing && (
          <Label kind="label" color={c.muted}>
            Practice mode. Nothing leaves this browser tab.
          </Label>
        )}
      </Screen>
    );
  if (step === 'invite')
    return (
      <Screen id={step} title={group ? 'Join ' + group.name + '?' : 'Become pals with ' + inviter + '?'}>
        <Label>
          {group
            ? inviter + ' invited you to this group. ' + about
            : 'You’ll see each other’s names. Your goals stay private until you share one.'}
        </Label>
        <Button primary label={group ? 'Join group' : 'Accept'} disabled={busy} onPress={accept} />
        <Button label="Not now" disabled={busy} onPress={finishInvite} />
        {notice}
      </Screen>
    );
  return (
    <Together
      backend={backend}
      username={me!.username!}
      joined={joined?.from}
      landing={joined?.group?.id}
      note={message}
      renamed={(username) => setMe({ username })}
      deleted={() => {
        setJoined(undefined);
        setMessage('Your account and everything in it were deleted.');
        setMe(null);
      }}
    />
  );
}
