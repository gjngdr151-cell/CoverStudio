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


function createBackgroundTestImage(): Uint8ClampedArray {
  const width = 7;
  const height = 7;
  const data = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const shade = 12 + x * 2 + y;
      data[offset] = shade;
      data[offset + 1] = shade;
      data[offset + 2] = shade;
      data[offset + 3] = 255;
    }
  }

  // An opaque, contrasting logo region with a black detail enclosed inside.
  for (let y = 2; y <= 4; y++) {
    for (let x = 2; x <= 4; x++) {
      const offset = (y * width + x) * 4;
      data[offset] = 240;
      data[offset + 1] = 245;
      data[offset + 2] = 250;
    }
  }
  const innerDetail = (3 * width + 3) * 4;
  data[innerDetail] = 0;
  data[innerDetail + 1] = 0;
  data[innerDetail + 2] = 0;

  // Rounded transparent corner and a partially transparent outer edge.
  data[3] = 0;
  data[7] = 0;
  data[11] = 0;
  data[(0 * width + 3) * 4 + 3] = 128;

  return data;
}

test('removing edge-connected icon background preserves enclosed dark logo details and transparent corners', async () => {
  const { applyEdgeConnectedIconBackground } = await import('./cutoutEnhancement');
  const data = createBackgroundTestImage();
  const innerDetail = (3 * 7 + 3) * 4;
  const logoPixel = (2 * 7 + 2) * 4;

  const count = applyEdgeConnectedIconBackground(data, 7, 7, 8, 'remove');

  assert.ok(count > 0);
  assert.equal(data[innerDetail + 3], 255, 'enclosed black detail must remain opaque');
  assert.equal(data[logoPixel + 3], 255, 'logo foreground must remain opaque');
  assert.equal(data[(0 * 7 + 3) * 4 + 3], 0, 'transparent corner stays transparent');
  assert.equal(data[(0 * 7 + 4) * 4 + 3], 0, 'selected background becomes transparent');
});

test('replacing icon background changes only edge-connected background RGB and preserves alpha', async () => {
  const { applyEdgeConnectedIconBackground } = await import('./cutoutEnhancement');
  const data = createBackgroundTestImage();
  const innerDetail = (3 * 7 + 3) * 4;
  const logoPixel = (2 * 7 + 2) * 4;
  const antialiasedEdge = (0 * 7 + 3) * 4;
  const backgroundEdge = (0 * 7 + 4) * 4;

  applyEdgeConnectedIconBackground(data, 7, 7, 8, 'replace', '#123456');

  assert.deepEqual(Array.from(data.slice(backgroundEdge, backgroundEdge + 3)), [18, 52, 86]);
  assert.equal(data[antialiasedEdge + 3], 128, 'transparent/antialiased rounded mask is preserved');
  assert.equal(data[innerDetail + 3], 255, 'enclosed dark logo detail is not selected');
  assert.equal(data[logoPixel], 240, 'logo foreground colour is not recoloured');
});

test('invalid replacement colours are rejected', async () => {
  const { applyEdgeConnectedIconBackground } = await import('./cutoutEnhancement');
  assert.throws(
    () => applyEdgeConnectedIconBackground(new Uint8ClampedArray(16), 2, 2, 20, 'replace', 'red'),
    /цвет/
  );
});


function createAntialiasedBackgroundEdge(): Uint8ClampedArray {
  const size = 9;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      data[offset] = 20;
      data[offset + 1] = 30;
      data[offset + 2] = 40;
      data[offset + 3] = 255;
    }
  }

  // Solid foreground core.
  for (let y = 2; y <= 6; y++) {
    for (let x = 3; x <= 6; x++) {
      const offset = (y * size + x) * 4;
      data[offset] = 220;
      data[offset + 1] = 70;
      data[offset + 2] = 50;
    }
  }

  // One partially covered edge pixel: 50% old background + 50% foreground.
  const edge = (4 * size + 2) * 4;
  data[edge] = 120;
  data[edge + 1] = 50;
  data[edge + 2] = 45;
  return data;
}

test('removing the background decontaminates antialiased edge pixels instead of leaving an old-colour fringe', async () => {
  const { applyEdgeConnectedIconBackground } = await import('./cutoutEnhancement');
  const data = createAntialiasedBackgroundEdge();
  const edge = (4 * 9 + 2) * 4;

  applyEdgeConnectedIconBackground(data, 9, 9, 48, 'remove');

  assert.equal(data[edge + 3], 128, 'edge transparency follows estimated foreground coverage');
  assert.deepEqual(Array.from(data.slice(edge, edge + 3)), [220, 70, 50], 'edge RGB is restored to clean foreground colour');
});

test('replacing the background recomposites antialiased edges over the new colour', async () => {
  const { applyEdgeConnectedIconBackground } = await import('./cutoutEnhancement');
  const data = createAntialiasedBackgroundEdge();
  const edge = (4 * 9 + 2) * 4;

  applyEdgeConnectedIconBackground(data, 9, 9, 48, 'replace', '#0000FF');

  assert.deepEqual(Array.from(data.slice(edge, edge + 3)), [110, 35, 153]);
  assert.equal(data[edge + 3], 255, 'replacement keeps the original alpha channel');
});

test('edge refinement does not alter a fully covered foreground pixel', async () => {
  const { applyEdgeConnectedIconBackground } = await import('./cutoutEnhancement');
  const data = createAntialiasedBackgroundEdge();
  const core = (4 * 9 + 4) * 4;

  applyEdgeConnectedIconBackground(data, 9, 9, 48, 'replace', '#123456');

  assert.deepEqual(Array.from(data.slice(core, core + 4)), [220, 70, 50, 255]);
});
