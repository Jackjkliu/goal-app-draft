import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Artwork } from './Artwork';
import { frames, type Frame } from './crop';
import type { Goal, PhotoSource, Picture } from './data';
import { ColorPicker, choosePhoto } from './Forms';
import { PhotoCrop, type Selection } from './PhotoCrop';
import { DateInput, hasPickers } from './PhonePickers';
import { cardColor, inkOn, photo as shade, radius, space as s, usePalette } from './theme';
import { Button, Label, ui } from './ui';
import { dayOf, finishText } from './weeks';

// A photo behind a card's text. Goal cards are tall enough to fade into the dark part.
export function Backdrop({ picture, even }: { picture: Picture; even?: boolean }) {
  return (
    <>
      <Artwork picture={picture} />
      <LinearGradient
        colors={even ? [shade.veil, shade.veil] : shade.shade}
        locations={even ? [0, 1] : [0, 0.18, 0.54]}
        style={StyleSheet.absoluteFill}
      />
    </>
  );
}

// Moving and zooming a card's photo. It takes over the screen while it's open.
export function useBackground(initial?: PhotoSource, frame: Frame = 'card') {
  const [photo, setPhoto] = useState(initial);
  const [picked, setPicked] = useState<Selection>();
  const pick = () => choosePhoto((image, ratio) => setPicked({ ...image, ratio, frame }));
  function adjust() {
    if (!photo) return;
    const { uri, file, crop } = photo;
    const open = (ratio: number) => setPicked({ uri, file, crop, ratio, frame });
    if (crop) return open((crop.width / crop.height) * frames[frame].ratio);
    Image.getSize(uri, (w, h) => open(w / h), pick);
  }
  const cropping = picked && (
    <PhotoCrop
      key={picked.uri}
      photo={picked}
      back={() => setPicked(undefined)}
      replace={pick}
      apply={(crop) => {
        // No saved path, so it's stored again with the new crop.
        setPhoto({ uri: picked.uri, file: picked.file, crop });
        setPicked(undefined);
      }}
    />
  );
  return { photo, frame, cropping, pick, adjust, remove: () => setPhoto(undefined) };
}

export function CardLook({
  title,
  empty = 'Your goal',
  color,
  setColor,
  background,
}: {
  title: string;
  // Stands in for a title that isn't written yet.
  empty?: string;
  color: Goal['color'];
  setColor: (color: Goal['color']) => void;
  // Missing where photos can't be saved.
  background?: ReturnType<typeof useBackground>;
}) {
  const card = cardColor(color);
  const photo = background?.photo?.uri ? background.photo : undefined;
  const group = background?.frame === 'group';
  return (
    <View style={ui.block}>
      <View style={ui.tight}>
        <Label>Card color</Label>
        <ColorPicker value={color} set={setColor} />
      </View>
      {background && (
        <View style={ui.tight}>
          <Label>Card background</Label>
          <View
            testID="card-preview"
            style={{
              width: '100%',
              aspectRatio: photo || group ? frames[background.frame].ratio : 2.4,
              borderRadius: radius.card,
              overflow: 'hidden',
              backgroundColor: card,
              justifyContent: 'flex-end',
              padding: s.xl,
            }}
          >
            {photo && (
<Backdrop picture={photo} even={group} />)}
            <Label kind="title" lines={3} color={photo ? shade.ink : inkOn(card)}>
              {title.trim() || empty}
            </Label>
          </View>
          <View style={ui.wrap}>
            <Button
              icon="photo"
              label={photo ? 'Adjust background' : 'Add background photo'}
              onPress={photo ? background.adjust : background.pick}
            />
            {photo && <Button label="Remove background" onPress={background.remove} />}
          </View>
        </View>
      )}
    </View>
  );
}

export function FinishBy({ value, set }: { value?: string; set: (day?: string) => void }) {
  const c = usePalette();
  const today = dayOf(new Date());
  if (!hasPickers) return null;
  return (
    <View style={ui.tight}>
      <Label>Finish by (optional)</Label>
      <View style={ui.wrap}>
        <View>
          <Button label={value ? finishText(value, today) : 'Pick a date'} onPress={() => {}} />
          <DateInput label="Finish by" value={value} min={today} set={set} />
        </View>
        {value && <Button label="Remove date" onPress={() => set()} />}
      </View>
      <Label kind="label" color={c.muted}>
        Without a date, your goal keeps going for as long as you like.
      </Label>
    </View>
  );
}
