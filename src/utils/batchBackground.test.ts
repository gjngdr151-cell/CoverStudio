import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdgeBackgroundMask } from './batchBackground';

function image(width: number, height: number, color: [number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = color[0];
    data[i * 4 + 1] = color[1];
    data[i * 4 + 2] = color[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

test('removes a uniform background from the outer connected region', () => {
  const width = 5;
  const height = 5;
  const data = image(width, height, [240, 20, 20]);

  for (let y = 1; y <= 3; y++) {
    for (let x = 1; x <= 3; x++) {
      const p = (y * width + x) * 4;
      data[p] = 20;
      data[p + 1] = 40;
      data[p + 2] = 230;
    }
  }

  const result = applyEdgeBackgroundMask(data, width, height, 0, 0);
  assert.equal(result.selectedPixels, 16);
  assert.equal(data[3], 0);
  assert.equal(data[(2 * width + 2) * 4 + 3], 255);
});

test('does not remove a same-colour area enclosed by the foreground', () => {
  const width = 5;
  const height = 5;
  const data = image(width, height, [240, 20, 20]);

  for (let y = 1; y <= 3; y++) {
    for (let x = 1; x <= 3; x++) {
      const p = (y * width + x) * 4;
      data[p] = 20;
      data[p + 1] = 40;
      data[p + 2] = 230;
    }
  }

  const enclosed = (2 * width + 2) * 4;
  data[enclosed] = 240;
  data[enclosed + 1] = 20;
  data[enclosed + 2] = 20;

  applyEdgeBackgroundMask(data, width, height, 0, 0);
  assert.equal(data[enclosed + 3], 255);
});

test('feathering keeps a partially transparent transition pixel', () => {
  const width = 3;
  const height = 3;
  const data = image(width, height, [0, 0, 0]);
  const edge = (1 * width + 1) * 4;
  data[edge] = 20;
  data[edge + 1] = 20;
  data[edge + 2] = 20;

  applyEdgeBackgroundMask(data, width, height, 0, 60);
  assert.ok(data[edge + 3] > 0);
  assert.ok(data[edge + 3] < 255);
});

test('preserves existing transparent pixels and rejects unsafe dimensions', () => {
  const data = image(2, 2, [10, 10, 10]);
  data[3] = 0;
  applyEdgeBackgroundMask(data, 2, 2, 0, 0);
  assert.equal(data[3], 0);
  assert.throws(() => applyEdgeBackgroundMask(new Uint8ClampedArray(4), 5000, 5000, 10, 10));
});
