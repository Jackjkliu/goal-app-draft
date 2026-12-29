import { useRef, useState } from 'react';
import { View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import { Artwork } from './Artwork';
import { fitPhoto, frames, movePhoto, type Crop, type Frame, type Point } from './crop';
import { Button, Label, Page, ui } from './ui';
import { radius, usePalette } from './theme';

export type Selection = import('./data').PhotoSource & { ratio: number; frame: Frame };
type Gesture = { start: Crop; point: Point; span: number; count: number };

export function PhotoCrop({
  photo,
  back,
  apply,
  replace,
}: {
  photo: Selection;
  back: () => void;
  apply: (crop: Crop) => void;
  replace: () => void;
}) {
  const c = usePalette();
  const round = photo.frame === 'avatar';
  const aspectRatio = frames[photo.frame].ratio;
  const fit = fitPhoto(photo.ratio, aspectRatio);
  const [crop, setCrop] = useState(photo.crop ?? fit);
  const gesture = useRef<Gesture | null>(null);
  const box = useRef({ width: 1, height: 1 });
  function touch(e: GestureResponderEvent) {
    const { width, height } = box.current;
    const touches = e.nativeEvent.touches;
    const [a, b = a] = touches;
    if (!a) {
      gesture.current = null;
      return;
    }
    const point = {
      x: (a.locationX + b.locationX) / (2 * width),
      y: (a.locationY + b.locationY) / (2 * height),
    };
    const span = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
    const base = gesture.current;
    if (!base || base.count !== touches.length) {
      gesture.current = { start: crop, point, span, count: touches.length };
    } else {
      setCrop(movePhoto(base.start, base.span ? span / base.span : 1, base.point, point));
    }
  }
  const clear = () => {
    gesture.current = null;
  };
  return (
    <Page title={round ? 'Adjust picture' : 'Adjust background'} back={back}>
      <View style={{ alignItems: 'center' }}>
        <View
          testID="crop-frame"
          style={
            {
              width: '100%',
              maxWidth: round ? 310 : undefined,
              aspectRatio,
              backgroundColor: c.raised,
              overflow: 'hidden',
              borderRadius: round ? radius.pill : radius.card,
              touchAction: 'none',
            } as ViewStyle
          }
          onLayout={(e) => {
            box.current = e.nativeEvent.layout;
          }}
          onStartShouldSetResponder={() => true}
          onResponderGrant={touch}
          onResponderMove={touch}
          onResponderStart={touch}
          onResponderEnd={touch}
          onResponderTerminationRequest={() => false}
          onResponderRelease={clear}
          onResponderTerminate={clear}
        >
          <View pointerEvents="none" style={ui.fill}>
            <Artwork picture={{ uri: photo.uri, crop }} />
          </View>
        </View>
      </View>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <Label color={c.muted}>Drag to move · Pinch to zoom</Label>
        <View style={ui.row}>
          <Button label="−" disabled={crop.zoom <= 1} onPress={() => setCrop(movePhoto(crop, 0.8))} />
          <Button label="Reset" onPress={() => setCrop(fit)} />
          <Button label="+" disabled={crop.zoom >= 5} onPress={() => setCrop(movePhoto(crop, 1.25))} />
        </View>
      </View>
      <Button primary label="Use photo" onPress={() => apply(crop)} />
      <Button label="Choose another photo" onPress={replace} />
    </Page>
  );
}
