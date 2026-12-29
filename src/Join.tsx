import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { practice, type Me } from './backend';
import { connect, practicing } from './connect';
import { FontContext, useAppFonts } from './fonts';
import { InviteLink } from './InviteLink';
import {
  cleanCode,
  cleanEmail,
  cleanName,
  inviteLink,
  nameProblem,
  nextStep,
  readInvite,
  type Step,
} from './joinRules';
import { space as s, usePalette } from './theme';
import { Button, Field, Label, fadeIn, ui } from './ui';

// Safari may reload this tab while someone reads the code in their email app.
type Progress = { invite?: string; email?: string };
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
      <Label>Sign-in only works in the browser for now.</Label>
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
  const [progress, setProgress] = useState<Progress>(() => {
    const invite = readInvite(location.hash);
    const saved: Progress = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    return invite ? { ...saved, invite } : saved;
  });
  const [me, setMe] = useState<Me | null>();
  const [inviter, setInviter] = useState<string | null>();
  const [text, setText] = useState('');
  const [link, setLink] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [joined, setJoined] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  function keep(next: Progress) {
    sessionStorage.setItem(key, JSON.stringify(next));
    setProgress(next);
  }
  // Every server call goes through here: one at a time, with one error message.
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
    } catch {
      setMessage('That didn’t work. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  const load = () =>
    run(async () => {
      const [who, from] = await Promise.all([
        backend.me(),
        progress.invite ? backend.inviter(progress.invite) : null,
      ]);
      setInviter(from);
      setMe(who);
    });

  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify(progress));
    // Keep the secret out of the address bar, history and screenshots.
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
    void load();
  }, []);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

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

  const step: Step = nextStep({
    signedIn: !!me,
    codeSent: !!progress.email,
    username: me?.username,
    inviter,
  });
  const email = cleanEmail(text);
  const name = cleanName(text);
  const problem = name ? nameProblem(name) : null;

  const send = (to: string) =>
    run(async () => {
      // A dead invite can't create an account, so only pass on one that works.
      const result = await backend.sendCode(to, inviter ? progress.invite : undefined);
      if (result === 'uninvited') {
        setMessage('We couldn’t find an account for that email. Joining needs a working invite link.');
        return;
      }
      if (result === 'wait') {
        setMessage('Too many codes were requested. Wait a minute, then try again.');
        return;
      }
      keep({ ...progress, email: to });
      setText('');
      setWait(60);
    });
  const verify = () =>
    run(async () => {
      if (!(await backend.verify(progress.email!, text))) {
        setMessage('That code didn’t work. Check it, or send a new one.');
        return;
      }
      setText('');
      setMe(await backend.me());
    });
  const saveName = () =>
    run(async () => {
      await backend.saveName(name);
      setText('');
      setMe(await backend.me());
    });
  function finishInvite() {
    setInviter(null);
    keep({ email: progress.email });
  }
  const accept = () =>
    run(async () => {
      if (await backend.accept(progress.invite!)) setJoined(inviter!);
      else setMessage('This invite is no longer valid. Ask your friend for a new link.');
      finishInvite();
    });

  const practiceNote = practicing && (
    <Label kind="label" color={c.muted}>
      Practice mode. No email is sent, and nothing leaves this browser tab.
    </Label>
  );

  if (step === 'email')
    return (
      <Screen id={step} title={inviter ? inviter + ' invited you' : 'Sign in'}>
        <Label color={c.muted}>
          {inviter
            ? 'Keep each other going on the goals you choose to share.'
            : progress.invite
              ? 'This invite link has expired or was already used. Ask your friend for a new one. If you already have an account, you can still sign in.'
              : 'New here? Open the invite link a friend sent you.'}
        </Label>
        <Field
          label="Email"
          value={text}
          set={setText}
          placeholder="you@example.com"
          max={254}
          multi={false}
          input={{
            keyboardType: 'email-address',
            autoComplete: 'email',
            autoCapitalize: 'none',
            autoCorrect: false,
            onSubmitEditing: () => email && send(email),
          }}
        />
        <Button primary label="Send code" disabled={!email || busy} onPress={() => email && send(email)} />
        {notice}
        {practiceNote}
      </Screen>
    );
  if (step === 'code')
    return (
      <Screen id={step} title="Enter your code">
        <Label color={c.muted}>We sent a 6-digit code to {progress.email}.</Label>
        <Field
          label="Code"
          value={text}
          set={(value) => setText(cleanCode(value))}
          placeholder="6 digits"
          max={12}
          multi={false}
          input={{
            inputMode: 'numeric',
            autoComplete: 'one-time-code',
            onSubmitEditing: () => text.length === 6 && verify(),
          }}
        />
        <Button primary label="Continue" disabled={text.length !== 6 || busy} onPress={verify} />
        {notice}
        <View style={ui.wrap}>
          <Button
            label={wait ? 'New code in ' + wait + 's' : 'Send a new code'}
            disabled={!!wait || busy}
            onPress={() => send(progress.email!)}
          />
          <Button
            label="Change email"
            disabled={busy}
            onPress={() => {
              setText('');
              setMessage(undefined);
              keep({ invite: progress.invite });
            }}
          />
        </View>
        {practiceNote}
        {practicing && (
          <Label kind="label" color={c.muted}>
            Use {practice.code} as the code.
          </Label>
        )}
      </Screen>
    );
  if (step === 'name')
    return (
      <Screen id={step} title="What should friends call you?">
        <Field
          label="Name"
          value={text}
          set={setText}
          placeholder="Your name"
          max={40}
          multi={false}
          input={{
            autoComplete: 'nickname',
            onSubmitEditing: () => name && !problem && saveName(),
          }}
        />
        {problem && (
          <View accessibilityRole="alert">
            <Label>{problem}</Label>
          </View>
        )}
        <Label color={c.muted}>Pals you connect with will see this name.</Label>
        <Button primary label="Continue" disabled={!name || !!problem || busy} onPress={saveName} />
        {notice}
      </Screen>
    );
  if (step === 'invite')
    return (
      <Screen id={step} title={'Become pals with ' + inviter + '?'}>
        <Label>You’ll see each other’s names. Your goals stay private until you share one.</Label>
        <Button primary label="Accept" disabled={busy} onPress={accept} />
        <Button label="Not now" disabled={busy} onPress={finishInvite} />
        {notice}
      </Screen>
    );
  return (
    <Screen id={step} title={joined ? 'You and ' + joined + ' are pals' : 'You’re in, ' + me!.username}>
      {notice}
      {link ? (
        <>
          <Label color={c.muted}>
            Send this to one person. It works once and expires in 7 days.
          </Label>
          <InviteLink link={link} />
          {practicing && (
            <Label kind="label" color={c.muted}>
              Practice mode. This link won’t work for anyone yet.
            </Label>
          )}
        </>
      ) : (
        <Button
          primary
          label="Invite a friend"
          disabled={busy}
          onPress={() =>
            run(async () => setLink(inviteLink(location.origin, await backend.createInvite())))
          }
        />
      )}
      <Button
        label="Sign out"
        disabled={busy}
        onPress={() =>
          run(async () => {
            await backend.signOut();
            keep({});
            setLink(undefined);
            setJoined(undefined);
            setMe(null);
          })
        }
      />
    </Screen>
  );
}
