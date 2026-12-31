import { useState } from 'react';
import { View } from 'react-native';
import { cleanTag, sorts, starterTags, type Marks, type Sort } from './order';
import { Reveal } from './Reveal';
import { Toggle } from './Settings';
import { space as s, usePalette } from './theme';
import { Button, Field, Label, ui } from './ui';

export function TagPicker({ value, set, tags }: { value: string; set: (tag: string) => void; tags: string[] }) {
  const c = usePalette();
  const known = [...tags, ...starterTags.filter((t) => cleanTag(t, tags) === t && !tags.includes(t))];
  const [typing, setTyping] = useState(!!value && !known.includes(value));
  return (
    <View>
      <Label>Tag (optional)</Label>
      <View style={[ui.wrap, { paddingVertical: s.sm }]}>
        {['', ...known].map((tag) => {
          const selected = !typing && value === tag;
          return (
            <Button
              key={tag}
              label={tag || 'No tag'}
              selected={selected}
              primary={selected}
              onPress={() => {
                setTyping(false);
                set(tag);
              }}
            />
          );
        })}
        <Button
          label="New tag"
          icon="add"
          selected={typing}
          primary={typing}
          onPress={() => {
            setTyping(true);
            set('');
          }}
        />
      </View>
      <Reveal on={typing}>
        <View style={{ paddingBottom: s.sm }}>
          <Field label="Tag name" placeholder="Ex. Music" value={value} set={set} max={20} multi={false} />
        </View>
      </Reveal>
      <Label kind="label" color={c.muted}>
        Tags sort the goals on your Me tab. Only you can see them.
      </Label>
    </View>
  );
}

export function PinToggle({ pinned, busy, mark }: { pinned?: boolean; busy: boolean; mark: (marks: Marks) => void }) {
  return <Toggle title="Pin to the top of Me" checked={!!pinned} toggle={() => !busy && mark({ pinned: !pinned })} />;
}

// For a group goal, where each person has their own tag and pin.
export function MyMarks({ goal, tags, busy, mark }: {
  goal: Marks;
  tags: string[];
  busy: boolean;
  mark: (marks: Marks) => void;
}) {
  const [tag, setTag] = useState(goal.tag ?? '');
  const clean = cleanTag(tag, tags);
  return (
    <View style={ui.block}>
      <PinToggle pinned={goal.pinned} busy={busy} mark={mark} />
      <View>
        <TagPicker value={tag} set={setTag} tags={tags} />
        <Reveal on={clean !== (goal.tag ?? '')}>
          <View style={{ paddingTop: s.lg }}>
            <Button label="Save tag" disabled={busy} onPress={() => mark({ tag: clean })} />
          </View>
        </Reveal>
      </View>
    </View>
  );
}

export function SortBar({ sort, set, tagged }: { sort: Sort; set: (sort: Sort) => void; tagged: boolean }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <View style={ui.wrap}>
        <Button label={'Sort: ' + sort} icon="sort" selected={open} onPress={() => setOpen(!open)} />
      </View>
      <Reveal on={open}>
        <View style={[ui.wrap, { paddingTop: s.sm }]}>
          {sorts.map((name) => (
            <Button
              key={name}
              label={name}
              selected={name === sort}
              primary={name === sort}
              onPress={() => {
                set(name);
                setOpen(false);
              }}
            />
          ))}
        </View>
      </Reveal>
      <Reveal on={sort === 'Tag' && !tagged}>
        <View style={{ paddingTop: s.sm }}>
          <Label kind="label" color={c.muted}>
            None of your goals have a tag yet. Open a goal and tap the pencil to add one.
          </Label>
        </View>
      </Reveal>
    </View>
  );
}
