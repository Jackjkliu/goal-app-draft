import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { type Draft, type ProfileDetails } from './data';
import { choosePhoto } from './Forms';
import { Avatar } from './NetworkUI';
import { Artwork, Icon } from './Artwork';
import { Button, Field, Label, Page, Pressable, ui } from './ui';
import { PhotoCrop, type Selection } from './PhotoCrop';
import { bannerRatio } from './crop';
import { usePalette, radius, space as s } from './theme';

export function Identity({
  data,
  face,
  word = 'friend',
  edit,
  friends,
}: {
  data: Pick<Draft, 'username' | 'avatar' | 'cover'> & { goals: unknown[]; friends: unknown[] };
  face: ReactNode;
  word?: string;
  edit?: () => void;
  friends?: () => void;
}) {
  const c = usePalette();
  const count = data.friends.length + ' ' + (data.friends.length === 1 ? word : word + 's');
  return (
    <View>
      {data.cover && (
        <View
          style={{
            width: '100%',
            aspectRatio: bannerRatio,
            borderRadius: radius.card,
            overflow: 'hidden',
          }}
        >
          <Artwork picture={data.cover} />
        </View>
      )}
      <View style={[ui.row, { gap: s.md, paddingLeft: data.cover ? s.md : 0 }]}>
        <View
          style={{
            borderWidth: 4,
            borderColor: c.bg,
            borderRadius: radius.pill,
            backgroundColor: c.bg,
            marginTop: data.cover ? -s.xxl : 0,
          }}
        >
          {face}
          {edit && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change profile picture"
              onPress={edit}
              hitSlop={6}
              style={{
                position: 'absolute',
                bottom: -4,
                left: -4,
                width: 34,
                height: 34,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 3,
                borderColor: c.bg,
                backgroundColor: c.text,
                borderRadius: radius.pill,
              }}
            >
              <Icon name={data.avatar ? 'edit' : 'add'} color={c.bg} n={17} />
            </Pressable>
          )}
        </View>
        <View style={[ui.fill, { paddingVertical: s.sm }]}>
          <Label kind="title">{data.username}</Label>
          <View style={ui.wrap}>
            <Label kind="label" color={c.muted}>
              {data.goals.length} {data.goals.length === 1 ? 'goal' : 'goals'} ·
            </Label>
            {friends ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'View ' + count}
                onPress={friends}
                hitSlop={8}
                style={[ui.row, { gap: 2, minHeight: 28 }]}
              >
                <Label kind="label">{count}</Label>
                <Icon name="right" color={c.muted} n={14} />
              </Pressable>
            ) : (
              <Label kind="label" color={c.muted}>
                {count}
              </Label>
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

export function ProfileEditor({
  data,
  save,
  back,
}: {
  data: Draft;
  save: (details: ProfileDetails) => void;
  back: () => void;
}) {
  const [username, setUsername] = useState(data.username);
  const [avatar, setAvatar] = useState(data.avatar);
  const [cover, setCover] = useState(data.cover);
  const [photo, setPhoto] = useState<Selection>();
  function pick(banner: boolean) {
    choosePhoto((image, ratio) => setPhoto({ ...image, ratio, frame: banner ? 'banner' : 'avatar' }));
  }
  function adjust(banner: boolean) {
    const image = banner ? cover : avatar;
    if (!image || !('uri' in image) || !image.crop) return pick(banner);
    const { crop } = image;
    setPhoto({ ...image, frame: banner ? 'banner' : 'avatar', ratio: (crop.width / crop.height) * (banner ? bannerRatio : 1) });
  }
  if (photo)
    return (
      <PhotoCrop
        key={photo.uri}
        photo={photo}
        back={() => setPhoto(undefined)}
        replace={() => pick(photo.frame === 'banner')}
        apply={(crop) => {
          const update = photo.frame === 'banner' ? setCover : setAvatar;
          update({ uri: photo.uri, file: photo.file, crop });
          setPhoto(undefined);
        }}
      />
    );
  return (
    <Page title="Edit profile" back={back}>
      <Identity
        edit={() => adjust(false)}
        face={<Avatar data={{ ...data, avatar }} name="me" n={76} />}
        data={{ ...data, avatar, cover, username: username.trim() || data.username }}
      />
      <Field
        label="Username"
        placeholder="Your name"
        multi={false}
        value={username}
        set={setUsername}
        max={32}
      />
      {avatar && (
        <View style={ui.wrap}>
          <Button label="Reset picture" onPress={() => setAvatar(undefined)} />
        </View>
      )}
      <View style={ui.wrap}>
        <Button
          label={cover ? 'Adjust background' : 'Add background photo'}
          icon="photo"
          onPress={() => adjust(true)}
        />
        {cover && <Button label="Remove background" onPress={() => setCover(undefined)} />}
      </View>
      <Button
        primary
        label="Save profile"
        disabled={!username.trim()}
        onPress={() => save({ username: username.trim(), avatar, cover })}
      />
    </Page>
  );
}
