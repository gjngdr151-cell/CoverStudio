export interface EdgeBackgroundMaskResult {
  /** Number of pixels whose alpha was reduced. */
  changedPixels: number;
  /** Number of pixels connected to the outer image boundary and selected as background. */
  selectedPixels: number;
}

/**
 * Removes a mostly uniform background connected to the image boundary.
 *
 * The comparison palette is sampled around all four edges so flat and gently
 * varying backgrounds are supported. The flood fill is 4-connected: matching
 * colours enclosed by the foreground are not removed.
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

  const nearestSample = (pixelOffset: number): { distanceSquared: number; color: [number, number, number] } => {
    const r = data[pixelOffset];
    const g = data[pixelOffset + 1];
    const b = data[pixelOffset + 2];
    let bestDistance = Number.POSITIVE_INFINITY;
    let bestColor = samples[0];

    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i];
      const dr = r - sample[0];
      const dg = g - sample[1];
      const db = b - sample[2];
      const distance = dr * dr + dg * dg + db * db;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestColor = sample;
        if (distance === 0) break;
      }
    }

    return { distanceSquared: bestDistance, color: bestColor };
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
    if (alpha === 0 || nearestSample(offset).distanceSquared <= maxDistanceSquared) {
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

    const nearest = nearestSample(offset);
    const distance = Math.sqrt(nearest.distanceSquared);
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
        Math.min(255, Math.round((data[offset] - (1 - keepFactor) * nearest.color[0]) * inverse))
      );
      data[offset + 1] = Math.max(
        0,
        Math.min(255, Math.round((data[offset + 1] - (1 - keepFactor) * nearest.color[1]) * inverse))
      );
      data[offset + 2] = Math.max(
        0,
        Math.min(255, Math.round((data[offset + 2] - (1 - keepFactor) * nearest.color[2]) * inverse))
      );
    }

    data[offset + 3] = nextAlpha;
  }

  return { changedPixels, selectedPixels: tail };
}
