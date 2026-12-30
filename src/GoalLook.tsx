import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Artwork, OnPhoto } from './Artwork';
import { frames, type Frame } from './crop';
import type { Goal, PhotoSource, Picture } from './data';
import { ColorPicker, choosePhoto } from './Forms';
import { PhotoCrop, type Selection } from './PhotoCrop';
import { DateInput, hasPickers } from './PhonePickers';
import { Toggle } from './Settings';
import { cardColor, inkOn, photo as shade, radius, space as s, usePalette } from './theme';
import { Button, Label, ui } from './ui';
import { dayOf, finishText, weekdays } from './weeks';

// A photo behind a card's text. Goal cards are tall enough to fade into the dark part.
// Without the fade, put the text in an OnPhoto provider so it stays readable.
export function Backdrop({ picture, even, fade = true }: { picture: Picture; even?: boolean; fade?: boolean }) {
  const dark = useSharedValue(fade ? 1 : 0);
  useEffect(() => {
    dark.value = withTiming(fade ? 1 : 0, { duration: 210, reduceMotion: ReduceMotion.Never });
  }, [fade, dark]);
  const shown = useAnimatedStyle(() => ({ opacity: dark.value }));
  return (
    <>
      <Artwork picture={picture} />
      <Animated.View style={[StyleSheet.absoluteFill, shown]}>
        <LinearGradient
          colors={even ? [shade.veil, shade.veil] : shade.shade}
          locations={even ? [0, 1] : [0, 0.18, 0.54]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </>
  );
}

// Moving and zooming a card's photo. It takes over the screen while it's open.
export function useBackground(initial?: PhotoSource, frame: Frame = 'card', faded = true) {
  const [photo, setPhoto] = useState(initial);
  const [fade, setFade] = useState(faded);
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
  return { photo, frame, fade, setFade, cropping, pick, adjust, remove: () => setPhoto(undefined) };
}

// The photo is a layer over the colored card, with its own copy of the title. Fading that
// layer blends photo, color and text together while the card changes height.
function Preview({
  title,
  card,
  photo,
  ratios,
  even,
  dark,
}: {
  title: string;
  card: string;
  photo?: PhotoSource;
  ratios: { plain: number; photo: number };
  even: boolean;
  dark: boolean;
}) {
  // A removed photo has to stay on screen until it has faded.
  const [last, setLast] = useState(photo);
  if (photo && photo !== last) setLast(photo);
  const shown = useSharedValue(photo ? 1 : 0);
  const tall = useSharedValue(photo ? 1 : 0);
  const on = !!photo;
  useEffect(() => {
    shown.value = withTiming(on ? 1 : 0, { duration: 320, reduceMotion: ReduceMotion.Never });
    tall.value = withTiming(on ? 1 : 0, { duration: 380 });
  }, [on, shown, tall]);
  const layer = useAnimatedStyle(() => ({ opacity: shown.value }));
  const shape = useAnimatedStyle(() => ({
    aspectRatio: 1 / (1 / ratios.plain + (1 / ratios.photo - 1 / ratios.plain) * tall.value),
  }));
  const text = (ink: string) => (
    <Label kind="title" lines={3} color={ink}>
      {title}
    </Label>
  );
  return (
    <Animated.View
      testID="card-preview"
      style={[
        {
          width: '100%',
          borderRadius: radius.card,
          overflow: 'hidden',
          backgroundColor: card,
          justifyContent: 'flex-end',
          padding: s.xl,
        },
        shape,
      ]}
    >
      {text(inkOn(card))}
      {last && (
        <Animated.View
          aria-hidden
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', padding: s.xl }, layer]}
        >
          <Backdrop picture={last} even={even} fade={dark} />
          <OnPhoto.Provider value={!dark}>{text(shade.ink)}</OnPhoto.Provider>
        </Animated.View>
      )}
    </Animated.View>
  );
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
          <Preview
            title={title.trim() || empty}
            card={card}
            photo={photo}
            ratios={{ plain: group ? frames.group.ratio : 2.4, photo: frames[background.frame].ratio }}
            even={group}
            dark={background.fade}
          />
          <View style={ui.wrap}>
            <Button
              icon="photo"
              label={photo ? 'Adjust photo' : 'Add background photo'}
              onPress={photo ? background.adjust : background.pick}
            />
            {photo && <Button label="Remove photo" onPress={background.remove} />}
          </View>
          {photo && (
            <Toggle
              title="Dark fade behind text"
              checked={background.fade}
              toggle={() => background.setFade(!background.fade)}
            />
          )}
        </View>
      )}
    </View>
  );
}

// When to be reminded about a weekly goal, and whether pals hear about a missed week.
export function CheckInDay({ value, set, nudgeMe, setNudgeMe }: {
  value?: number;
  set: (day?: number) => void;
  nudgeMe: boolean;
  setNudgeMe: (yes: boolean) => void;
}) {
  const c = usePalette();
  return (
    <View style={ui.block}>
      <View style={ui.tight}>
        <Label>Check-in day (optional)</Label>
        <View style={ui.wrap}>
          {['Any day', ...weekdays].map((name, i) => {
            const selected = (value ?? 0) === i;
            return (
              <Button
                key={name}
                label={i ? name.slice(0, 3) : name}
                selected={selected}
                primary={selected}
                onPress={() => set(i || undefined)}
              />
            );
          })}
        </View>
        <Label kind="label" color={c.muted}>
          {value
            ? `You’ll get a reminder in the app every ${weekdays[value - 1]}. You can still check in on any day.`
            : 'You’ll get a reminder in the app on Friday if you haven’t checked in.'}
        </Label>
      </View>
      <View style={ui.tight}>
        <Toggle title="Let pals know if I fall behind" checked={nudgeMe} toggle={() => setNudgeMe(!nudgeMe)} />
        <Label kind="label" color={c.muted}>
          {nudgeMe
            ? 'After more than a week without a check-in, pals you share this goal with see “Could use a nudge”.'
            : 'Only you will see when it’s been more than a week.'}
        </Label>
      </View>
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
