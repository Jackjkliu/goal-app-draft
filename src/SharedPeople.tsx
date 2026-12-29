import { createContext, useContext, useState, type ReactNode } from 'react';
import { Modal, Platform, View, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import type { Home, Notice, Person, Photo, PhotoEdit, SharedGoal } from './backend';
import { Artwork, Icon } from './Artwork';
import { bannerRatio, type Crop } from './crop';
import { choosePhoto } from './Forms';
import { cleanName, nameProblem } from './joinRules';
import { PhotoCrop, type Selection } from './PhotoCrop';
import { Identity } from './ProfileEditor';
import type { Reaction } from './rules';
import { faceColor, goals, goalText, photo as shade, radius, usePalette } from './theme';
import { Button, Field, Label, Page, Pressable, ui } from './ui';

// What tapping a person or a reaction does, wherever they appear.
export const People = createContext<{
  view: (id: string) => void;
  react: (goal: SharedGoal, week: string, kind: Reaction | null) => void;
}>({ view: () => {}, react: () => {} });

export function Who({
  home,
  id,
  n,
  fill = true,
  children,
}: {
  home: Home;
  id: string;
  n?: number;
  fill?: boolean;
  children?: ReactNode;
}) {
  const { view } = useContext(People);
  const person = home.people[id] ?? { name: '?' };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={id === home.id ? 'My profile' : 'View ' + person.name + '’s profile'}
      onPress={() => view(id)}
      style={[ui.row, { minHeight: 44, minWidth: 44 }, fill && ui.fill]}
    >
      <Face person={person} n={n} />
      {children ?? (
        <View style={fill && ui.fill}>
          <Label lines={1}>{id === home.id ? 'You' : person.name}</Label>
        </View>
      )}
    </Pressable>
  );
}

// A photo, or the first letter of a name until there is one.
export function Face({ person, n = 44 }: { person: Person; n?: number }) {
  const letters = [...person.name];
  return (
    <View
      aria-hidden
      style={{
        width: n,
        height: n,
        borderRadius: n / 2,
        overflow: 'hidden',
        backgroundColor: goals[faceColor(person.name)],
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {person.avatar?.uri ? (
        <Artwork picture={person.avatar} />
      ) : (
        <View style={n > 120 && { transform: [{ scale: n / 90 }] }}>
          <Label kind={n > 60 ? 'title' : n < 30 ? 'label' : 'heading'} color={goalText}>
            {letters[0]?.toUpperCase()}
          </Label>
        </View>
      )}
    </View>
  );
}

// On a profile, pressing and holding the picture shows it large.
export function ZoomFace({ person, n }: { person: Person; n: number }) {
  const [open, setOpen] = useState(false);
  const { width } = useWindowDimensions();
  // Safari would offer to save the image or select text instead.
  const hold = Platform.OS === 'web' ? ({ WebkitTouchCallout: 'none', userSelect: 'none' } as unknown as ViewStyle) : undefined;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={person.name + '’s picture. Press and hold to enlarge'}
        delayLongPress={300}
        onLongPress={() => setOpen(true)}
        style={[{ borderRadius: radius.pill }, hold]}
      >
        <Face person={person} n={n} />
      </Pressable>
      {open && (
        <Modal transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close picture"
            onPress={() => setOpen(false)}
            style={[ui.fill, { backgroundColor: shade.veil, alignItems: 'center', justifyContent: 'center' }, hold]}
          >
            <Animated.View entering={ZoomIn.duration(210).withInitialValues({ transform: [{ scale: 0.4 }] })}>
              <Face person={person} n={Math.min(320, width * 0.8)} />
            </Animated.View>
          </Pressable>
        </Modal>
      )}
    </>
  );
}

// `path` is the saved picture. `original` is the full photo it was cropped from.
export type Shot = { uri: string; path?: string; crop?: Crop; original?: string };
export type ProfileFields = { name: string; avatar?: Shot; cover?: Shot };
// Starts from the full photo when there is one, so it can be adjusted again.
const startShot = (saved?: { uri: string; path?: string }, edit?: PhotoEdit & Photo): Shot | undefined =>
  saved && edit?.uri ? { uri: edit.uri, crop: edit.crop, original: edit.path, path: saved.path } : saved;

export function ProfileForm({
  home,
  busy,
  notice,
  back,
  save,
}: {
  home: Home;
  busy: boolean;
  notice: ReactNode;
  back: () => void;
  save: (fields: ProfileFields) => void;
}) {
  const person = home.people[home.id];
  const [text, setText] = useState(person.name);
  const [avatar, setAvatar] = useState(() => startShot(person.avatar, home.edits.avatar));
  const [cover, setCover] = useState(() => startShot(person.cover, home.edits.cover));
  const [photo, setPhoto] = useState<Selection & { original?: string }>();
  const name = cleanName(text);
  const problem = name ? nameProblem(name) : null;
  const pick = (banner: boolean) => choosePhoto((image, ratio) => setPhoto({ ...image, ratio, frame: banner ? 'banner' : 'avatar' }));
  function adjust(banner: boolean) {
    const image = banner ? cover : avatar;
    if (!image?.crop) return pick(banner);
    const { uri, crop, original } = image;
    setPhoto({ uri, crop, original, frame: banner ? 'banner' : 'avatar', ratio: (crop.width / crop.height) * (banner ? bannerRatio : 1) });
  }
  if (photo)
    return (
      <PhotoCrop
        key={photo.uri}
        photo={photo}
        back={() => setPhoto(undefined)}
        replace={() => pick(photo.frame === 'banner')}
        apply={(crop) => {
          (photo.frame === 'banner' ? setCover : setAvatar)({ uri: photo.uri, crop, original: photo.original });
          setPhoto(undefined);
        }}
      />
    );
  const draft = { name: name || person.name, avatar, cover };
  return (
    <Page title="Edit profile" back={back}>
      <Identity
        edit={() => adjust(false)}
        face={<Face person={draft} n={76} />}
        word="pal"
        data={{ avatar, cover, username: draft.name, goals: home.goals.filter((g) => g.mine), friends: home.pals }}
      />
      <Field label="Your name" placeholder="What friends call you" value={text} set={setText} max={40} multi={false} />
      {problem && (
        <View accessibilityRole="alert">
          <Label>{problem}</Label>
        </View>
      )}
      {avatar && (
        <View style={ui.wrap}>
          <Button label="Reset picture" onPress={() => setAvatar(undefined)} />
        </View>
      )}
      <View style={ui.wrap}>
        <Button
          icon="photo"
          label={cover ? 'Adjust background' : 'Add background photo'}
          onPress={() => adjust(true)}
        />
        {cover && <Button label="Remove background" onPress={() => setCover(undefined)} />}
      </View>
      {notice}
      <Button
        primary
        label="Save profile"
        disabled={busy || !name || !!problem}
        onPress={() => save({ name, avatar, cover })}
      />
    </Page>
  );
}

function when(at: string) {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days + ' days ago';
}
export function noticeText(n: Notice) {
  if (n.kind === 'nudge') return n.name + ' sent you a nudge';
  if (n.kind === 'pal') return 'You and ' + n.name + ' are pals now';
  if (n.kind === 'pal_request') return n.name + ' wants to be your pal';
  if (n.kind === 'shared') return n.name + ' shared “' + n.title + '” with you';
  if (n.kind === 'check_in') return n.name + ' checked in on “' + n.title + '”';
  if (n.kind === 'idea') return n.name + ' suggested an idea for “' + n.title + '”';
  if (n.kind === 'group_invite') return n.name + ' invited you to ' + n.groupName;
  return n.name + ' joined ' + n.groupName;
}
// Reminders the app works out by itself, from what's on screen already.
export type Prompt = { id: string; text: string; detail: string; read: boolean; open: () => void };
export function Notices({
  home,
  notices,
  prompts,
  back,
  readAll,
  clear,
  open,
}: {
  home: Home;
  notices: Notice[];
  prompts: Prompt[];
  back: () => void;
  readAll: () => void;
  clear: () => void;
  open: (notice: Notice) => void;
}) {
  const c = usePalette();
  const all = [...notices, ...prompts];
  return (
    <Page
      title="Notifications"
      back={back}
      controls={
        all.length > 0 && (
          <View style={[ui.wrap, { justifyContent: 'flex-end' }]}>
            {all.some((n) => !n.read) && <Button label="Mark all as read" onPress={readAll} />}
            <Button label="Clear all" onPress={clear} />
          </View>
        )
      }
    >
      {!all.length && (
        <Label color={c.muted}>Nudges, shared goals and check-ins from your pals will appear here.</Label>
      )}
      <View style={ui.block}>
        {prompts.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={p.text + (p.read ? '' : ', new')}
            onPress={p.open}
            style={[ui.panel, ui.row, { backgroundColor: c.surface }]}
          >
            <Icon name="flame" color={c.shared} n={30} />
            <View style={ui.fill}>
              <Label>{p.text}.</Label>
              <Label kind="label" color={c.muted}>
                {p.detail}
                {p.read ? '' : ' · New'}
              </Label>
            </View>
            <Icon name="right" color={c.muted} n={18} />
          </Pressable>
        ))}
        {notices.map((n) => (
          <Pressable
            key={n.id}
            accessibilityRole="button"
            accessibilityLabel={noticeText(n) + (n.read ? '' : ', new')}
            onPress={() => open(n)}
            style={[ui.panel, { backgroundColor: c.surface }]}
          >
            <View style={ui.row}>
              <Face person={home.people[n.actor] ?? { name: n.name }} />
              <View style={ui.fill}>
                <Label>{noticeText(n)}.</Label>
                <Label kind="label" color={c.muted}>
                  {when(n.at)}
                  {n.read ? '' : ' · New'}
                </Label>
              </View>
              <Icon name="right" color={c.muted} n={18} />
            </View>
            {n.photo?.uri && (
              <View style={ui.picture}>
                <Artwork picture={n.photo} />
              </View>
            )}
            {!!n.message && <Label>{n.message}</Label>}
            {!!n.quote && <Label kind="heading">“{n.quote}”</Label>}
          </Pressable>
        ))}
      </View>
    </Page>
  );
}

// One nudge you were sent, opened from its notification.
export function NudgeNote({
  home,
  nudge,
  back,
  reply,
}: {
  home: Home;
  nudge: Notice;
  back: () => void;
  // Missing when you aren't pals anymore.
  reply?: () => void;
}) {
  const c = usePalette();
  const name = home.people[nudge.actor]?.name ?? nudge.name;
  return (
    <Page title="Nudge" back={back}>
      <Who home={home} id={nudge.actor} n={48}>
        <View style={ui.fill}>
          <Label kind="heading">{name}</Label>
          <Label kind="label" color={c.muted}>
            {when(nudge.at)}
          </Label>
        </View>
      </Who>
      <View style={[ui.panel, { backgroundColor: c.surface }]}>
        {nudge.photo?.uri && (
          <View style={ui.picture}>
            <Artwork picture={nudge.photo} />
          </View>
        )}
        {!!nudge.message && <Label kind="title">{nudge.message}</Label>}
        {!!nudge.quote && <Label kind="heading">“{nudge.quote}”</Label>}
      </View>
      {reply && <Button primary label="Nudge back" onPress={reply} />}
    </Page>
  );
}

// Someone you can see: a pal, or a person in one of your groups.
export function Profile({
  home,
  id,
  busy,
  notice,
  back,
  goals,
  ask,
  answer,
  nudge,
  remove,
  block,
  report,
}: {
  home: Home;
  id: string;
  busy: boolean;
  notice: ReactNode;
  back: () => void;
  goals: ReactNode;
  ask: () => void;
  answer: (yes: boolean) => void;
  nudge: () => void;
  remove: () => void;
  block: () => void;
  report: () => void;
}) {
  const c = usePalette();
  const person = home.people[id];
  const pal = home.pals.some((p) => p.id === id);
  const groups = home.groups.filter((g) => g.members.some((m) => m.id === id && !m.left));
  return (
    <Page title="Profile" back={back}>
      <View>
        {person.cover?.uri && (
          <View style={{ width: '100%', aspectRatio: bannerRatio, borderRadius: radius.card, overflow: 'hidden' }}>
            <Artwork picture={person.cover} />
          </View>
        )}
        <View style={[ui.tight, { alignItems: 'center' }]}>
          <View
            style={{
              borderWidth: 4,
              borderColor: c.bg,
              backgroundColor: c.bg,
              borderRadius: radius.pill,
              marginTop: person.cover?.uri ? -48 : 0,
            }}
          >
            <ZoomFace person={person} n={96} />
          </View>
          <Label kind="title">{person.name}</Label>
          {groups.map((g) => (
            <Label key={g.id} color={c.muted}>
              {g.name}
            </Label>
          ))}
          {pal ? (
            <View style={ui.row}>
              <Icon name="check" color={c.success} n={18} />
              <Label>Pal</Label>
            </View>
          ) : home.requests.some((p) => p.id === id) ? (
            <>
              <Label>{person.name} wants to be your pal.</Label>
              <View style={ui.wrap}>
                <Button primary label="Accept" disabled={busy} onPress={() => answer(true)} />
                <Button label="No thanks" disabled={busy} onPress={() => answer(false)} />
              </View>
            </>
          ) : home.asked.includes(id) ? (
            <View
              accessibilityLiveRegion="polite"
              style={[ui.row, ui.button, { paddingHorizontal: 16, backgroundColor: c.raised }]}
            >
              <Icon name="check" color={c.text} n={18} />
              <Label>Request sent</Label>
            </View>
          ) : home.blocked.some((p) => p.id === id) ? (
            <Label color={c.muted}>Blocked. You can undo this in Settings, under Privacy.</Label>
          ) : (
            <Button label="Add as a pal" primary icon="add" disabled={busy} onPress={ask} />
          )}
          {pal && <Button label={'Nudge ' + person.name} onPress={nudge} />}
        </View>
      </View>
      {notice}
      <View style={ui.block}>
        <Label kind="heading">Shared goals</Label>
        {goals}
      </View>
      <View style={ui.wrap}>
        {pal && <Button label="Remove pal" onPress={remove} />}
        {!home.blocked.some((p) => p.id === id) && <Button label="Block" onPress={block} />}
        <Button label="Report" onPress={report} />
      </View>
    </Page>
  );
}

export function ReportForm({
  name,
  busy,
  notice,
  back,
  send,
}: {
  name: string;
  busy: boolean;
  notice: ReactNode;
  back: () => void;
  send: (reason: string) => void;
}) {
  const [text, setText] = useState('');
  const c = usePalette();
  return (
    <Page title="Report" back={back}>
      <Label kind="title">What’s wrong?</Label>
      <Label color={c.muted}>
        This goes to the person who runs this app, with your name. {name} won’t be told.
      </Label>
      <Field label="What happened" placeholder="Tell us in your own words" value={text} set={setText} max={1000} />
      {notice}
      <Button primary label="Send report" disabled={busy || !text.trim()} onPress={() => send(text.trim())} />
    </Page>
  );
}
