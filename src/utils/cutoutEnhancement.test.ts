import assert from 'node:assert/strict';
import test from 'node:test';
import { sharpenOpaqueRgba } from './cutoutEnhancement';

test('sharpness never changes any alpha value, including partial transparency', () => {
  const data = new Uint8ClampedArray([
    0, 0, 0, 0,  20, 20, 20, 64,  0, 0, 0, 0,
    20, 20, 20, 128, 120, 120, 120, 255, 20, 20, 20, 128,
    0, 0, 0, 0,  20, 20, 20, 64,  0, 0, 0, 0,
  ]);
  const alphaBefore = Array.from({ length: 9 }, (_, i) => data[i * 4 + 3]);

  sharpenOpaqueRgba(data, 3, 3, 100);

  assert.deepEqual(
    Array.from({ length: 9 }, (_, i) => data[i * 4 + 3]),
    alphaBefore
  );
});

test('zero sharpness leaves the complete RGBA buffer unchanged', () => {
  const data = new Uint8ClampedArray([
    0, 0, 0, 255, 20, 20, 20, 255, 0, 0, 0, 255,
    20, 20, 20, 255, 120, 120, 120, 255, 20, 20, 20, 255,
    0, 0, 0, 255, 20, 20, 20, 255, 0, 0, 0, 255,
  ]);
  const before = new Uint8ClampedArray(data);

  sharpenOpaqueRgba(data, 3, 3, 0);

  assert.deepEqual(data, before);
});

test('sharpness affects opaque pixel colours but leaves transparent edge RGB untouched', () => {
  const data = new Uint8ClampedArray([
    0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255,
    0, 0, 0, 255, 240, 240, 240, 255, 0, 0, 0, 255,
    0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255,
  ]);
  data[3] = 0; // transparent corner
  const cornerRgb = Array.from(data.slice(0, 3));

  sharpenOpaqueRgba(data, 3, 3, 100);

  assert.ok(data[16] > 240);
  assert.deepEqual(Array.from(data.slice(0, 3)), cornerRgb);
  assert.equal(data[3], 0);
});

test('invalid RGBA buffers are rejected', () => {
  assert.throws(() => sharpenOpaqueRgba(new Uint8ClampedArray(4), 2, 2, 50));
});


test('1× keeps the exact source pixel dimensions', async () => {
  const { getCutoutOutputDimensions } = await import('./cutoutEnhancement');
  assert.deepEqual(getCutoutOutputDimensions(1800, 1200, 1), { width: 1800, height: 1200 });
});

test('upscale factors only increase image dimensions', async () => {
  const { getCutoutOutputDimensions } = await import('./cutoutEnhancement');
  assert.deepEqual(getCutoutOutputDimensions(1000, 600, 1.5), { width: 1500, height: 900 });
  assert.deepEqual(getCutoutOutputDimensions(1000, 600, 2), { width: 2000, height: 1200 });
});

test('an oversized upscale is rejected instead of silently shrinking the source', async () => {
  const { getCutoutOutputDimensions } = await import('./cutoutEnhancement');
  assert.throws(() => getCutoutOutputDimensions(3000, 2000, 2));
});
