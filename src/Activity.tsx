import { viewerText } from './goalRules';
import { useContext } from 'react';
import { Modal, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { activity, sharedUpdates, canAdd } from './activityRules';
import type { Draft, Goal } from './data';
import { CheckInPost } from './Groups';
import { Avatar, Person, Social, Bell } from './NetworkUI';
import { Label, Button, Page, TabTitle, Pressable, ui, fadeIn } from './ui';
import { Icon } from './Artwork';
import type { Actions } from './Deck';
import { space as s, usePalette, cardColor } from './theme';

export function Activity({
  data,
  cards,
  settings,
  add,
  actions,
}: {
  data: Draft;
  cards: Goal[];
  settings: () => void;
  add: () => void;
  actions: Actions;
}) {
  const c = usePalette();
  const { profile } = useContext(Social);
  return (
    <Animated.View style={ui.fill} entering={fadeIn()}>
      <View style={[ui.header, ui.row]}>
        <View style={ui.fill}>
          <TabTitle>Goals</TabTitle>
        </View>
        <Bell />
        <Button icon="settings" label="Settings" compact onPress={settings} />
        <Button icon="add" label="Add goal" compact primary onPress={add} />
      </View>
      <Animated.ScrollView contentContainerStyle={[ui.content, { gap: s.lg }]}>
        <View style={ui.row}>
          <View style={ui.fill}>
            <Label kind="heading">Latest updates</Label>
          </View>
          <Button label="My goals" icon="me" onPress={() => profile('me')} />
        </View>
        {activity(data, cards).map((item) => {
          if (!('mine' in item))
            return (
              <CheckInPost
                key={item.id}
                post={item.post}
                group={item.group}
                data={data}
                source={item.group?.name ?? 'Shared with you'}
              />
            );
          const g = item.mine,
            entry = g.entries[0];
          return (
            <View key={item.id} style={[ui.panel, { backgroundColor: c.surface }]}>
              <View style={ui.row}>
                <Person name="me" wide>
                  <Avatar name="me" data={data} n={40} />
                  <View style={ui.fill}>
                    <Label>You</Label>
                    <Label kind="label" color={c.muted}>
                      {viewerText(actions.audience(g))}
                    </Label>
                  </View>
                </Person>
                <Label kind="label" color={c.muted}>
                  {g.updated ? 'Just updated' : entry?.week === 1 ? 'Last week' : 'This week'}
                </Label>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={g.title}
                onPress={() => actions.open(g)}
                style={[
                  ui.row,
                  { minHeight: 44, borderLeftWidth: 4, borderColor: cardColor(g.color), paddingLeft: s.md },
                ]}
              >
                <View style={ui.fill}>
                  <Label kind="heading" lines={3}>
                    {g.title}
                  </Label>
                </View>
                <Icon name="right" color={c.muted} n={18} />
              </Pressable>
              {entry && <Label lines={3}>{entry.text}</Label>}
              {!!g.target && (
                <Label color={c.muted} lines={2}>
                  This week · {g.target}
                </Label>
              )}
              <Button
                label={entry?.week === 0 ? 'Edit check-in' : 'Check in'}
                onPress={() => actions.check(g)}
              />
            </View>
          );
        })}
      </Animated.ScrollView>
    </Animated.View>
  );
}

export function Profile({
  data,
  name,
  close,
  add,
}: {
  data: Draft;
  name: string;
  close: () => void;
  add: () => void;
}) {
  const c = usePalette();
  const groups = data.groups.filter((g) => g.members.includes('me') && g.members.includes(name));
  const posts = sharedUpdates(data).filter((item) => item.post.owner === name);
  const latest = posts.filter(
    (item, i) => posts.findIndex((other) => other.post.title === item.post.title) === i,
  );
  return (
    <Modal animationType="fade" onRequestClose={close}>
      <SafeAreaView style={[ui.fill, { backgroundColor: c.bg }]}>
        <View style={{ flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' }}>
          <Page title="Profile" back={close}>
            <View style={[ui.tight, { alignItems: 'center' }]}>
              <Avatar data={data} name={name} n={96} />
              <Label kind="title">{name}</Label>
              {groups.map((g) => (
                <Label key={g.id} color={c.muted}>
                  {g.name}
                </Label>
              ))}
              {data.pending.includes(name) ? (
                <Animated.View
                  key="pending"
                  entering={fadeIn()}
                  accessibilityLiveRegion="polite"
                  style={[ui.row, ui.button, { paddingHorizontal: s.lg, backgroundColor: c.raised }]}
                >
                  <Icon name="check" color={c.text} n={18} />
                  <Label>Request sent</Label>
                </Animated.View>
              ) : canAdd(data, name) ? (
                <Button label="Add friend" primary icon="add" onPress={add} />
              ) : (
                <Animated.View entering={fadeIn()} style={ui.row}>
                  <Icon name="check" color={c.success} n={18} />
                  <Label>{data.pals.includes(name) ? 'Pal' : 'Friends'}</Label>
                </Animated.View>
              )}
            </View>
            <Label kind="heading">Shared goals</Label>
            {latest.map(({ post, group }) => (
              <CheckInPost
                onProfile
                key={post.title}
                group={group}
                post={post}
                data={data}
                source={group?.name ?? 'Shared with you'}
              />
            ))}
            {!latest.length && <Label color={c.muted}>No goals shared with you yet.</Label>}
          </Page>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
