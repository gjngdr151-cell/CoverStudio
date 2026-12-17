export interface EdgeBackgroundMaskResult {
  /** Number of pixels whose alpha was reduced. */
  changedPixels: number;
  /** Number of pixels connected to the outer image boundary and selected as background. */
  selectedPixels: number;
}

/**
 * Removes a mostly uniform background connected to the image boundary.
 *
 * A median RGB colour is sampled along all four edges. The flood fill is
 * 4-connected: matching colours enclosed by the foreground are not removed.
 * Median sampling avoids letting a few foreground pixels touching the edge
 * shift the background estimate.
 *
 * The input ImageData buffer is modified in place.
 */
export function applyEdgeBackgroundMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
  feather: number
): EdgeBackgroundMaskResult {
  const pixelCount = width * height;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    pixelCount > 8_000_000 ||
    data.length !== pixelCount * 4
  ) {
    throw new Error('Недопустимый размер изображения для пакетной обработки');
  }

  const safeTolerance = Math.max(0, Math.min(220, Math.round(tolerance)));
  const safeFeather = Math.max(0, Math.min(80, Math.round(feather)));
  const maxDistance = safeTolerance + safeFeather;
  const maxDistanceSquared = maxDistance * maxDistance;

  const samples: Array<[number, number, number]> = [];
  const sampleCount = 10;
  const addSample = (x: number, y: number) => {
    const offset = (y * width + x) * 4;
    if (data[offset + 3] < 16) return;
    samples.push([data[offset], data[offset + 1], data[offset + 2]]);
  };

  for (let i = 0; i < sampleCount; i++) {
    const x = Math.min(width - 1, Math.floor(((i + 0.5) * width) / sampleCount));
    const y = Math.min(height - 1, Math.floor(((i + 0.5) * height) / sampleCount));
    addSample(x, 0);
    addSample(x, height - 1);
    addSample(0, y);
    addSample(width - 1, y);
  }

  if (samples.length === 0) {
    return { changedPixels: 0, selectedPixels: 0 };
  }

  const medianChannel = (channel: 0 | 1 | 2): number => {
    const values = samples.map((sample) => sample[channel]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  };
  const backgroundColor: [number, number, number] = [
    medianChannel(0),
    medianChannel(1),
    medianChannel(2),
  ];

  const backgroundDistanceSquared = (pixelOffset: number): number => {
    const dr = data[pixelOffset] - backgroundColor[0];
    const dg = data[pixelOffset + 1] - backgroundColor[1];
    const db = data[pixelOffset + 2] - backgroundColor[2];
    return dr * dr + dg * dg + db * db;
  };

  const visited = new Uint8Array(pixelCount);
  const queue = new Uint32Array(pixelCount);
  let head = 0;
  let tail = 0;

  const enqueueIfBackground = (pixelIndex: number) => {
    if (visited[pixelIndex]) return;
    visited[pixelIndex] = 1;

    const offset = pixelIndex * 4;
    const alpha = data[offset + 3];
    if (alpha === 0 || backgroundDistanceSquared(offset) <= maxDistanceSquared) {
      queue[tail++] = pixelIndex;
    } else {
      visited[pixelIndex] = 0;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueueIfBackground(x);
    if (height > 1) enqueueIfBackground((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueueIfBackground(y * width);
    if (width > 1) enqueueIfBackground(y * width + width - 1);
  }

  while (head < tail) {
    const pixelIndex = queue[head++];
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);

    if (x > 0) enqueueIfBackground(pixelIndex - 1);
    if (x + 1 < width) enqueueIfBackground(pixelIndex + 1);
    if (y > 0) enqueueIfBackground(pixelIndex - width);
    if (y + 1 < height) enqueueIfBackground(pixelIndex + width);
  }

  let changedPixels = 0;
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex++) {
    if (!visited[pixelIndex]) continue;
    const offset = pixelIndex * 4;
    const originalAlpha = data[offset + 3];
    if (originalAlpha === 0) continue;

    const distance = Math.sqrt(backgroundDistanceSquared(offset));
    const keepFactor =
      safeFeather > 0 && distance > safeTolerance
        ? Math.max(0, Math.min(1, (distance - safeTolerance) / safeFeather))
        : 0;

    const nextAlpha = Math.round(originalAlpha * keepFactor);
    if (nextAlpha !== originalAlpha) changedPixels++;

    // Remove the old background colour from anti-aliased edge pixels before
    // putting them over the replacement background (basic colour decontamination).
    if (keepFactor > 0.02 && keepFactor < 0.999) {
      const inverse = 1 / keepFactor;
      data[offset] = Math.max(
        0,
        Math.min(255, Math.round((data[offset] - (1 - keepFactor) * backgroundColor[0]) * inverse))
      );
      data[offset + 1] = Math.max(
        0,
        Math.min(255, Math.round((data[offset + 1] - (1 - keepFactor) * backgroundColor[1]) * inverse))
      );
      data[offset + 2] = Math.max(
        0,
        Math.min(255, Math.round((data[offset + 2] - (1 - keepFactor) * backgroundColor[2]) * inverse))
      );
    }

    data[offset + 3] = nextAlpha;
  }

  return { changedPixels, selectedPixels: tail };
}
