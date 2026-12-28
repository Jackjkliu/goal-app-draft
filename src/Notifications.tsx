import { View } from 'react-native';
import type { Draft } from './data';
import { Avatar, Person } from './NetworkUI';
import { Icon } from './Artwork';
import { Label, Page, ui } from './ui';
import { usePalette } from './theme';

export function Notifications({ data, back }: { data: Draft; back: () => void }) {
  const c = usePalette();
  return (
    <Page title="Notifications" back={back}>
      <View style={ui.block}>
        {data.notices.map(({ name, message, when, unread }) => (
          <View key={name + message} style={[ui.panel, { backgroundColor: c.surface }]}>
            <Person name={name}>
              <Avatar data={data} name={name} />
              <View style={ui.fill}>
                <Label>
                  {name} {message}.
                </Label>
                <Label kind="label" color={c.muted}>
                  {when}
                  {unread ? ' · New' : ''}
                </Label>
              </View>
              <Icon name="right" color={c.muted} n={18} />
            </Person>
          </View>
        ))}
      </View>
      {!!data.pending.length && (
        <View style={ui.block}>
          <Label kind="heading">Pending requests</Label>
          {data.pending.map((name) => (
            <Person key={name} name={name}>
              <Avatar data={data} name={name} />
              <View style={ui.fill}>
                <Label>{name}</Label>
              </View>
              <Label kind="label" color={c.muted}>
                Request sent
              </Label>
            </Person>
          ))}
        </View>
      )}
    </Page>
  );
}
