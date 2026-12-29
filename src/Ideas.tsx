import { useState } from 'react';
import { View } from 'react-native';
import type { Home, SharedGoal } from './backend';
import { Icon } from './Artwork';
import { Toggle } from './Settings';
import { usePalette } from './theme';
import { Button, Field, Label, ui } from './ui';

// Small steps friends suggest on a goal whose owner asked for them.
export function Ideas({
  home,
  goal,
  busy,
  aim,
  ask,
  suggest,
  like,
  back,
  use,
  remove,
}: {
  home: Home;
  goal: SharedGoal;
  busy: boolean;
  // Which target an idea would become, such as "this week’s target".
  aim: string;
  ask: (open: boolean) => void;
  // Resolves to false when the idea wasn't sent, to keep what was typed.
  suggest: (text: string) => Promise<boolean>;
  // The creator's own mark, for an idea on their goal.
  like: (idea: string, yes: boolean) => void;
  back: (idea: string, yes: boolean) => void;
  use: (text: string) => void;
  remove: (idea: string) => void;
}) {
  const c = usePalette();
  const [text, setText] = useState('');
  const ideas = goal.ideas ?? [];
  if (!goal.mine && !goal.ideasOpen) return null;
  return (
    <View style={ui.block}>
      {goal.mine ? (
        <View style={[ui.panel, { backgroundColor: c.surface }]}>
          <Toggle title="Ask for ideas" checked={!!goal.ideasOpen} toggle={() => ask(!goal.ideasOpen)} />
          <Label kind="label" color={c.muted}>
            {goal.ideasOpen
              ? 'Everyone who sees this goal can suggest small steps and back the ones they like.'
              : 'Let everyone who sees this goal suggest small steps toward it.'}
          </Label>
        </View>
      ) : (
        <>
          <Label kind="heading">{goal.owner} would love ideas</Label>
          <Label color={c.muted}>What’s one small step they could take this week?</Label>
        </>
      )}
      {ideas.map((idea) => {
        const mine = idea.person === home.id;
        const backed = idea.votes.includes(home.id);
        const count = idea.votes.length;
        return (
          <View key={idea.id} style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label kind="label" color={c.muted}>
              {mine ? 'You' : (home.people[idea.person]?.name ?? 'Another friend')}
              {count ? ' · ' + count + (count === 1 ? ' person likes this' : ' people like this') : ''}
            </Label>
            <Label>{idea.text}</Label>
            {idea.liked && !goal.mine && (
              <View style={ui.row}>
                <Icon name="liked" color={c.shared} n={18} />
                <Label kind="label">{goal.owner} likes this idea</Label>
              </View>
            )}
            <View style={ui.wrap}>
              {goal.mine && <Button label={'Use as ' + aim} disabled={busy} onPress={() => use(idea.text)} />}
              {goal.mine && (
                <Button
                  label={idea.liked ? 'Liked' : 'Like idea'}
                  icon={idea.liked ? 'liked' : 'like'}
                  selected={idea.liked}
                  disabled={busy}
                  onPress={() => like(idea.id, !idea.liked)}
                />
              )}
              {!goal.mine && !mine && (
                <Button
                  label={backed ? 'You like this' : 'Good idea'}
                  icon={backed ? 'check' : undefined}
                  selected={backed}
                  disabled={busy}
                  onPress={() => back(idea.id, !backed)}
                />
              )}
              {(goal.mine || mine) && <Button label="Remove idea" disabled={busy} onPress={() => remove(idea.id)} />}
            </View>
          </View>
        );
      })}
      {goal.mine && goal.ideasOpen && !ideas.length && <Label color={c.muted}>Ideas will appear here.</Label>}
      {!goal.mine && (
        <>
          <Field label="Your idea" placeholder="Ex. Walk for 10 minutes after lunch" value={text} set={setText} />
          <Button
            label="Suggest it"
            disabled={busy || !text.trim()}
            onPress={async () => {
              // Keep anything typed while this one was sending.
              if (await suggest(text.trim())) setText((now) => (now === text ? '' : now));
            }}
          />
        </>
      )}
    </View>
  );
}
