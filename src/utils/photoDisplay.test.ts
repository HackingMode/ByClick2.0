import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_PHOTO_BYTES,
  getPhotoFrameClasses,
  normalizePhotoDisplayMode,
  validateSelectedImageFile,
} from './photoDisplay.js';

test('normalizePhotoDisplayMode defaults to contain and accepts cover/contain', () => {
  assert.equal(normalizePhotoDisplayMode(undefined), 'contain');
  assert.equal(normalizePhotoDisplayMode('cover'), 'cover');
  assert.equal(normalizePhotoDisplayMode('contain'), 'contain');
  assert.equal(normalizePhotoDisplayMode('invalid', 'cover'), 'cover');
});

test('validateSelectedImageFile accepts valid images up to 5MB and rejects non-images or oversized files', () => {
  assert.deepEqual(
    validateSelectedImageFile({ type: 'image/png', name: 'avatar.png', size: 250_000 }),
    { valid: true, error: null }
  );

  const tooBig = validateSelectedImageFile({
    type: 'image/jpeg',
    name: 'large.jpg',
    size: DEFAULT_MAX_PHOTO_BYTES + 1,
  });
  assert.equal(tooBig.valid, false);
  assert.match(tooBig.error || '', /5 MB/);

  const wrongType = validateSelectedImageFile({
    type: 'application/pdf',
    name: 'doc.pdf',
    size: 1000,
  });
  assert.equal(wrongType.valid, false);
});

test('getPhotoFrameClasses prevents face/edge clipping in contain mode and supports circular cover framing', () => {
  assert.deepEqual(getPhotoFrameClasses('contain', 'circle'), {
    imgClass: 'object-contain',
    frameShapeClass: 'rounded-md',
  });
  assert.deepEqual(getPhotoFrameClasses('cover', 'circle'), {
    imgClass: 'object-cover',
    frameShapeClass: 'rounded-full',
  });
});
