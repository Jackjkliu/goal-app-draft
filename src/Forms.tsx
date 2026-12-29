import { Pressable } from './ui';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useState } from 'react';
import { View, Alert, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Picker from 'expo-image-picker';
import { Artwork, Icon } from './Artwork';
import { Label, Button, Field, Page, ui } from './ui';
import { cardColor, goals, goalText, inkOn, radius, space as s, usePalette } from './theme';
import { ColorInput, hasPickers } from './PhonePickers';
import type { Goal, Picture, getDraftData, Entry } from './data';
import { groupConflict, privateGoal, toggle, saveEntry } from './goalRules';

type FormProps = { goal: Goal; save: (g: Goal) => void; back: () => void };
type Options = { data: ReturnType<typeof getDraftData>; cards: Goal[] };
export async function choosePhoto(set: (image: import('./data').PhotoSource, ratio: number) => void) {
  try {
    const result = await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (!result.canceled) {
      const { uri, width, height } = result.assets[0];
      if (!width || !height) {
        Alert.alert('Could not read this photo', 'Try a different image.');
        return;
      }
      // WebKit can reject File objects in private IndexedDB sessions.
      const source = result.assets[0].file;
      const file = source ? { bytes: await source.arrayBuffer(), type: source.type } : undefined;
      set({ uri, file }, width / height);
    }
  } catch {
    Alert.alert('Could not open photos', 'Check your photo permissions and try again.');
  }
}
export function Photo({ image, set }: { image?: Picture; set: (image?: Picture) => void }) {
  return (
    <View style={ui.block}>
      {image && (
        <View style={ui.picture}>
          <Artwork picture={image} />
        </View>
      )}
      <View style={ui.wrap}>
        <Button
          icon="photo"
          label={image ? 'Change photo' : 'Add photo'}
          onPress={() => choosePhoto(set)}
        />
        {image && <Button label="Remove" onPress={() => set()} />}
      </View>
    </View>
  );
}
export function Sharing({
  goal: g,
  save,
  cards,
  data,
}: { goal: Goal; save: (g: Goal) => void } & Options) {
  const c = usePalette();
  return (
    <View style={ui.block}>
      <Label kind="heading">Who can see this goal?</Label>
      <Label color={c.muted}>Your choices apply to past and future check-ins.</Label>
      <Button
        icon="lock"
        label="Only me"
        primary={privateGoal(g)}
        selected={privateGoal(g)}
        onPress={() => save({ ...g, pals: [], groups: [] })}
      />
      <Label>Pals</Label>
      <View style={ui.wrap}>
        {data.pals.map((name) => {
          const selected = g.pals.includes(name);
          return (
            <Button
              key={name}
              label={name}
              selected={selected}
              icon={selected ? 'check' : undefined}
              primary={selected}
              onPress={() => save({ ...g, pals: toggle(g.pals, name) })}
            />
          );
        })}
      </View>
      <Label>Groups</Label>
      {data.groups.map(({ id, name }) => {
        const selected = g.groups.includes(id);
        const conflict = groupConflict(cards, g, id);
        return (
          <View key={id} style={ui.tight}>
            <Button
              label={name}
              selected={selected}
              icon={selected ? 'check' : undefined}
              primary={selected}
              disabled={!!conflict}
              onPress={() => save({ ...g, groups: toggle(g.groups, id) })}
            />
            {conflict && (
              <Label kind="label" color={c.muted}>
                To switch goals, remove {name} from “{conflict.title}” first.
              </Label>
            )}
          </View>
        );
      })}
    </View>
  );
}
export function GoalForm({ goal, save, back, cards, data }: FormProps & Options) {
  const [g, set] = useState(goal);
  const c = usePalette();
  const exists = cards.some((item) => item.id === g.id);
  return (
    <Page title={exists ? 'Edit goal' : 'Add goal'} back={back}>
      <Field
        label="My goal"
        placeholder="What do you want to achieve?"
        value={g.title}
        set={(title) => set({ ...g, title })}
      />
      <Field
        label="This week’s target"
        placeholder="What would progress look like?"
        value={g.target}
        set={(target) => set({ ...g, target })}
      />
      <View style={ui.tight}>
        <Label>Card color</Label>
        <ColorPicker value={g.color} set={(color) => set({ ...g, color, image: undefined })} />
        <Photo image={g.image} set={(image) => set({ ...g, image })} />
      </View>
      <Sharing goal={g} save={set} cards={cards} data={data} />
      <Button
        primary
        label={exists ? 'Save changes' : 'Create goal'}
        disabled={!g.title.trim()}
        onPress={() => save({ ...g, title: g.title.trim(), target: g.target.trim() })}
      />
    </Page>
  );
}
export function ColorPicker({
  value,
  set,
}: {
  value: Goal['color'];
  set: (color: Goal['color']) => void;
}) {
  const c = usePalette();
  const custom = value.startsWith('#');
  return (
    <View style={[ui.wrap, { gap: s.xs }]}>
      {(Object.keys(goals) as (keyof typeof goals)[]).map((color) => (
        <Pressable
          key={color}
          accessibilityRole="button"
          accessibilityLabel={color}
          accessibilityState={{ selected: value === color }}
          onPress={() => set(color)}
          style={[
            ui.button,
            { backgroundColor: goals[color], borderWidth: 1, borderColor: c.muted },
          ]}
        >
          {color === value && (
            <Animated.View entering={FadeIn.duration(180)}>
              <Icon name="check" color={goalText} />
            </Animated.View>
          )}
        </Pressable>
      ))}
      {hasPickers && (
        <View style={[ui.button, { width: 44, height: 44 }]}>
          <Svg width={44} height={44} style={StyleSheet.absoluteFill}>
            {Array.from({ length: 36 }, (_, i) => (
              <Path
                key={i}
                d="M22 2.5A19.5 19.5 0 0 1 25.8 2.9"
                transform={`rotate(${i * 10} 22 22)`}
                stroke={`hsl(${i * 10}, 80%, 60%)`}
                strokeWidth={5}
              />
            ))}
          </Svg>
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: radius.pill,
              backgroundColor: custom ? cardColor(value) : c.raised,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon
              name={custom ? 'check' : 'add'}
              n={16}
              color={custom ? inkOn(cardColor(value)) : c.text}
            />
          </View>
          <ColorInput label="Any color" value={cardColor(value)} set={(color) => set(color as Goal['color'])} />
        </View>
      )}
    </View>
  );
}
export function CheckIn({ goal, save, back }: FormProps) {
  const old = goal.entries.find((e) => e.week === 0);
  const [draft, set] = useState<Entry>(old ?? { text: '', week: 0, met: false, next: '' });
  const [answered, answer] = useState(!!old);
  const c = usePalette();
  const [target, setTarget] = useState(goal.target);
  return (
    <Page title={old ? 'Edit check-in' : 'Check in'} back={back}>
      <Label kind="title">{goal.title}</Label>
      {goal.target ? (
        <View style={ui.tight}>
          <Label color={c.muted}>This week’s target</Label>
          <Label>{target}</Label>
        </View>
      ) : (
        <Field
          label="This week’s target"
          placeholder="What did you aim to do?"
          value={target}
          set={setTarget}
        />
      )}
      <Field
        label="What I did"
        placeholder="How did it go?"
        max={1000}
        value={draft.text}
        set={(text) => set({ ...draft, text })}
      />
      <View style={ui.tight}>
        <Label>Did you hit your target?</Label>
        <View style={ui.wrap}>
          {[true, false].map((met) => (
            <Button
              key={String(met)}
              label={met ? 'Yes' : 'Not yet'}
              primary={answered && draft.met === met}
              selected={answered && draft.met === met}
              onPress={() => {
                answer(true);
                set({ ...draft, met });
              }}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: s.sm }}>
        <Label>Photo (optional)</Label>
        <Photo image={draft.image} set={(image) => set({ ...draft, image })} />
      </View>
      <Field
        label="Next week’s target"
        placeholder="One specific step"
        value={draft.next}
        set={(next) => set({ ...draft, next })}
      />
      <Button
        primary
        label="Save check-in"
        disabled={!answered || !draft.text.trim() || !draft.next.trim() || !target.trim()}
        onPress={() =>
          save(
            saveEntry(
              { ...goal, target: target.trim() },
              { ...draft, text: draft.text.trim(), next: draft.next.trim() },
            ),
          )
        }
      />
    </Page>
  );
}
