import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPhoto, movePhoto, bannerRatio } from '../src/crop.ts';

test('portrait and wide photos cover both frames at all drag limits', () => {
  for (const frame of [1, bannerRatio]) {
    for (const image of [0.5, 1, 4]) {
      const start = fitPhoto(image, frame);
      const zoomed = movePhoto(start, 8);
      assert.equal(zoomed.zoom, 5);
      for (const edge of [-100, 100]) {
        const crop = movePhoto(zoomed, 1, undefined, { x: edge, y: edge });
        assert.ok(crop.x <= 0 && crop.y <= 0);
        assert.ok(crop.x + crop.width >= 1 && crop.y + crop.height >= 1);
        assert.equal((crop.width / crop.height) * frame, image);
        assert.equal(movePhoto(crop, 0.01).zoom, 1);
      }
    }
  }
});

test('the image under the pinch midpoint follows the fingers', () => {
  const crop = movePhoto(fitPhoto(1, 1), 2, { x: 0.25, y: 0.5 }, { x: 0.4, y: 0.6 });
  assert.equal(crop.x + crop.width * 0.25, 0.4);
  assert.equal(crop.y + crop.height * 0.5, 0.6);
});
