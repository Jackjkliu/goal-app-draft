import { frames, type Crop, type Frame } from './crop';

// Redraws a chosen photo as a smaller JPEG. A redrawn picture carries none of the
// original's hidden details, such as where it was taken.
export async function toJpeg(uri: string, crop?: Crop, frame: Frame = 'avatar'): Promise<Blob> {
  const image = new Image();
  // A saved photo comes from the server. Drawing it directly could lock the canvas.
  const saved = uri.startsWith('http') && (await fetch(uri, { cache: 'reload' }));
  if (saved && !saved.ok) throw new Error('Could not load this photo');
  const local = saved ? URL.createObjectURL(await saved.blob()) : uri;
  image.src = local;
  await image.decode();
  if (saved) URL.revokeObjectURL(local);
  const { naturalWidth: w, naturalHeight: h } = image;
  const from = crop
    ? { x: (-crop.x / crop.width) * w, y: (-crop.y / crop.height) * h, w: w / crop.width, h: h / crop.height }
    : { x: 0, y: 0, w, h };
  const longest = crop ? frames[frame].size : 1600;
  const scale = Math.min(1, longest / Math.max(from.w, from.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(from.w * scale));
  canvas.height = Math.max(1, Math.round(crop ? canvas.width / frames[frame].ratio : from.h * scale));
  const ctx = canvas.getContext('2d')!;
  // JPEG has no see-through pixels. Without this they turn black.
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, from.x, from.y, from.w, from.h, 0, 0, canvas.width, canvas.height);
  return new Promise((done, fail) =>
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('Could not read this photo'))), 'image/jpeg', 0.82),
  );
}
