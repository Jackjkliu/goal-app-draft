// Coordinates are fractions of the frame, so the same crop fits every avatar size.
export type Crop = { x: number; y: number; width: number; height: number; zoom: number };
export type Point = { x: number; y: number };
export const center = { x: 0.5, y: 0.5 };
export const bannerRatio = 3;
// The shapes a photo can be cropped to, and the longest side to save.
export const frames = {
  avatar: { ratio: 1, size: 512 },
  banner: { ratio: bannerRatio, size: 1600 },
  // About the shape of a photo card on a phone.
  card: { ratio: 0.85, size: 1600 },
  group: { ratio: 2.2, size: 1600 },
};
export type Frame = keyof typeof frames;
export function fitPhoto(imageRatio: number, frameRatio: number): Crop {
  const width = Math.max(1, imageRatio / frameRatio);
  const height = Math.max(1, frameRatio / imageRatio);
  return { width, height, x: (1 - width) / 2, y: (1 - height) / 2, zoom: 1 };
}
export function movePhoto(start: Crop, factor: number, from = center, to = center): Crop {
  const zoom = Math.max(1, Math.min(5, start.zoom * factor));
  const scale = zoom / start.zoom;
  const width = Math.max(1, start.width * scale),
    height = Math.max(1, start.height * scale);
  const bound = (offset: number, size: number) => Math.min(0, Math.max(1 - size, offset));
  return {
    zoom,
    width,
    height,
    x: bound(to.x - (from.x - start.x) * scale, width),
    y: bound(to.y - (from.y - start.y) * scale, height),
  };
}
