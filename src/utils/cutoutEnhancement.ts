/**
 * Applies a restrained unsharp mask to fully opaque RGBA pixels.
 *
 * The alpha channel is never written, and pixels on/near transparent edges are
 * left untouched to avoid halos and preserve the original cutout silhouette.
 * The input buffer is modified in place.
 */
export function sharpenOpaqueRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number
): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    data.length !== width * height * 4
  ) {
    throw new Error('Недопустимый буфер RGBA');
  }

  const strength = Math.max(0, Math.min(1.25, Number(amount) / 100));
  if (strength <= 0 || width < 3 || height < 3) return;

  const source = new Uint8ClampedArray(data);
  const alphaThreshold = 248;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const offset = (y * width + x) * 4;
      if (source[offset + 3] < alphaThreshold) continue;

      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        let count = 0;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const neighbor = ((y + dy) * width + (x + dx)) * 4;
            if (source[neighbor + 3] < alphaThreshold) continue;
            sum += source[neighbor + channel];
            count++;
          }
        }

        if (count < 4) continue;
        const blurred = sum / count;
        const sharpened = source[offset + channel] +
          (source[offset + channel] - blurred) * strength;
        data[offset + channel] = Math.max(0, Math.min(255, Math.round(sharpened)));
      }
    }
  }

  // Explicitly restore the original alpha channel for every pixel.
  for (let pixel = 0; pixel < width * height; pixel++) {
    data[pixel * 4 + 3] = source[pixel * 4 + 3];
  }
}


export interface CutoutDimensions {
  width: number;
  height: number;
}

/**
 * Calculate an output canvas size without ever shrinking the source.
 * Oversized requests fail instead of silently reducing image quality.
 */
export function getCutoutOutputDimensions(
  width: number,
  height: number,
  scale: 1 | 1.5 | 2,
  maxSide = 8192,
  maxPixels = 8_000_000
): CutoutDimensions {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    ![1, 1.5, 2].includes(scale)
  ) {
    throw new Error('Недопустимый размер или коэффициент увеличения');
  }

  const outputWidth = Math.round(width * scale);
  const outputHeight = Math.round(height * scale);
  if (
    outputWidth < width ||
    outputHeight < height ||
    outputWidth > maxSide ||
    outputHeight > maxSide ||
    outputWidth * outputHeight > maxPixels
  ) {
    throw new Error('Результат превышает безопасный лимит. Исходное изображение не будет уменьшено.');
  }

  return { width: outputWidth, height: outputHeight };
}


export type IconBackgroundMode = 'original' | 'remove' | 'replace';

/**
 * Removes or recolours the smooth background region connected to the image
 * perimeter. Transparent pixels are never used as seeds or modified.
 *
 * The neighbour-to-neighbour colour test follows gentle gradients while
 * stopping at strong colour edges, which helps preserve dark details enclosed
 * by a contrasting logo. The tolerance is an RGB Euclidean distance.
 *
 * Returns the number of pixels in the detected background region.
 */
export function applyEdgeConnectedIconBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
  mode: Exclude<IconBackgroundMode, 'original'>,
  replacementColor = '#FFFFFF'
): number {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    data.length !== width * height * 4
  ) {
    throw new Error('Недопустимый буфер RGBA');
  }

  if (mode !== 'remove' && mode !== 'replace') {
    throw new Error('Недопустимый режим обработки фона');
  }

  const colorMatch = /^#?([0-9a-f]{6})$/i.exec(replacementColor);
  if (mode === 'replace' && !colorMatch) {
    throw new Error('Некорректный цвет фона');
  }

  const pixelCount = width * height;
  const visited = new Uint8Array(pixelCount);
  const queue = new Uint32Array(pixelCount);
  let head = 0;
  let tail = 0;

  const addSeed = (x: number, y: number) => {
    const index = y * width + x;
    if (visited[index] || data[index * 4 + 3] === 0) return;
    visited[index] = 1;
    queue[tail++] = index;
  };

  // Only pixels touching the actual image perimeter can start a background
  // region. This avoids treating the transparent silhouette of a cutout
  // object as a background seed.
  for (let x = 0; x < width; x++) {
    addSeed(x, 0);
    if (height > 1) addSeed(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    addSeed(0, y);
    if (width > 1) addSeed(width - 1, y);
  }

  const step = Math.max(1, Math.min(60, Math.round(Number(tolerance) || 1)));
  const maxDistanceSquared = step * step;
  const offsets = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1];

  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    const y = Math.floor(index / width);
    const offset = index * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];

    for (let n = 0; n < offsets.length; n++) {
      const next = index + offsets[n];
      if (next < 0 || next >= pixelCount || visited[next]) continue;

      const nextX = next % width;
      const nextY = Math.floor(next / width);
      const dx = Math.abs(nextX - x);
      const dy = Math.abs(nextY - y);
      if (dx > 1 || dy > 1 || (dx === 0 && dy === 0)) continue;

      const nextOffset = next * 4;
      if (data[nextOffset + 3] === 0) continue;

      const dr = data[nextOffset] - red;
      const dg = data[nextOffset + 1] - green;
      const db = data[nextOffset + 2] - blue;
      const distanceSquared = dr * dr + dg * dg + db * db;
      if (distanceSquared > maxDistanceSquared) continue;

      visited[next] = 1;
      queue[tail++] = next;
    }
  }

  const replacement = colorMatch
    ? [
        parseInt(colorMatch[1].slice(0, 2), 16),
        parseInt(colorMatch[1].slice(2, 4), 16),
        parseInt(colorMatch[1].slice(4, 6), 16),
      ]
    : null;

  // Refine the one-pixel transition around the flood-filled background.
  // This estimates the foreground colour from nearby interior pixels and
  // removes the old background colour from antialiased edge pixels.
  // Work from an immutable copy so processing order cannot affect neighbours.
  const source = new Uint8ClampedArray(data);
  const edgeUpdates: Array<{
    offset: number;
    red: number;
    green: number;
    blue: number;
    alpha: number;
  }> = [];
  const minForegroundContrast = Math.max(12, step * 0.25);
  const minForegroundContrastSquared = minForegroundContrast * minForegroundContrast;
  const maxLineResidual = Math.max(18, step * 0.6);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = y * width + x;
      if (visited[index]) continue;

      const offset = index * 4;
      const originalAlpha = source[offset + 3];
      if (originalAlpha === 0) continue;

      let backgroundRed = 0;
      let backgroundGreen = 0;
      let backgroundBlue = 0;
      let backgroundCount = 0;

      // Estimate the old background from immediately adjacent selected pixels.
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const neighbour = (y + dy) * width + (x + dx);
          if (!visited[neighbour]) continue;
          const neighbourOffset = neighbour * 4;
          backgroundRed += source[neighbourOffset];
          backgroundGreen += source[neighbourOffset + 1];
          backgroundBlue += source[neighbourOffset + 2];
          backgroundCount++;
        }
      }
      if (!backgroundCount) continue;

      backgroundRed /= backgroundCount;
      backgroundGreen /= backgroundCount;
      backgroundBlue /= backgroundCount;

      const pixelRed = source[offset];
      const pixelGreen = source[offset + 1];
      const pixelBlue = source[offset + 2];

      // Find a nearby confident foreground sample two pixels inside the mask
      // boundary. Prefer the sample most similar to this edge pixel, while
      // rejecting colours that still look like the old background.
      let foregroundOffset = -1;
      let foregroundDistance = Number.POSITIVE_INFINITY;
      let foregroundContrast = 0;

      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
          const candidateX = x + dx;
          const candidateY = y + dy;
          if (
            candidateX < 0 ||
            candidateY < 0 ||
            candidateX >= width ||
            candidateY >= height
          ) continue;
          const candidate = candidateY * width + candidateX;
          if (visited[candidate]) continue;
          const candidateOffset = candidate * 4;
          if (source[candidateOffset + 3] === 0) continue;

          const red = source[candidateOffset] - backgroundRed;
          const green = source[candidateOffset + 1] - backgroundGreen;
          const blue = source[candidateOffset + 2] - backgroundBlue;
          const contrast = red * red + green * green + blue * blue;
          if (contrast < minForegroundContrastSquared) continue;

          const dr = source[candidateOffset] - pixelRed;
          const dg = source[candidateOffset + 1] - pixelGreen;
          const db = source[candidateOffset + 2] - pixelBlue;
          const distance = dr * dr + dg * dg + db * db;
          if (
            distance < foregroundDistance ||
            (distance === foregroundDistance && contrast > foregroundContrast)
          ) {
            foregroundDistance = distance;
            foregroundContrast = contrast;
            foregroundOffset = candidateOffset;
          }
        }
      }
      if (foregroundOffset < 0) continue;

      const foregroundRed = source[foregroundOffset];
      const foregroundGreen = source[foregroundOffset + 1];
      const foregroundBlue = source[foregroundOffset + 2];

      // Project the edge colour onto the old-background -> foreground colour
      // line. For a genuine antialiased edge, this estimates foreground coverage.
      const vectorRed = foregroundRed - backgroundRed;
      const vectorGreen = foregroundGreen - backgroundGreen;
      const vectorBlue = foregroundBlue - backgroundBlue;
      const vectorLengthSquared =
        vectorRed * vectorRed + vectorGreen * vectorGreen + vectorBlue * vectorBlue;
      if (vectorLengthSquared < minForegroundContrastSquared) continue;

      const pixelVectorRed = pixelRed - backgroundRed;
      const pixelVectorGreen = pixelGreen - backgroundGreen;
      const pixelVectorBlue = pixelBlue - backgroundBlue;
      const coverage = Math.max(
        0,
        Math.min(
          1,
          (
            pixelVectorRed * vectorRed +
            pixelVectorGreen * vectorGreen +
            pixelVectorBlue * vectorBlue
          ) / vectorLengthSquared
        )
      );

      // Do not touch pixels that are already clean foreground. The residual
      // guard avoids changing textured or unrelated pixels near the boundary.
      if (coverage >= 0.985) continue;
      const residualRed = pixelRed - (backgroundRed + coverage * vectorRed);
      const residualGreen = pixelGreen - (backgroundGreen + coverage * vectorGreen);
      const residualBlue = pixelBlue - (backgroundBlue + coverage * vectorBlue);
      const residual = Math.sqrt(
        residualRed * residualRed +
        residualGreen * residualGreen +
        residualBlue * residualBlue
      );
      if (residual > maxLineResidual) continue;

      if (mode === 'remove') {
        // Un-premultiply the foreground edge and fade only its estimated
        // background coverage. This prevents a dark/coloured fringe.
        edgeUpdates.push({
          offset,
          red: foregroundRed,
          green: foregroundGreen,
          blue: foregroundBlue,
          alpha: Math.round(originalAlpha * coverage),
        });
      } else if (replacement) {
        // Re-composite the clean foreground over the new background colour.
        edgeUpdates.push({
          offset,
          red: Math.round(foregroundRed * coverage + replacement[0] * (1 - coverage)),
          green: Math.round(foregroundGreen * coverage + replacement[1] * (1 - coverage)),
          blue: Math.round(foregroundBlue * coverage + replacement[2] * (1 - coverage)),
          alpha: originalAlpha,
        });
      }
    }
  }

  // Apply the confidently selected background first.
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    if (!visited[pixel]) continue;
    const offset = pixel * 4;
    if (mode === 'remove') {
      data[offset + 3] = 0;
    } else if (replacement) {
      // Preserve source alpha on antialiased rounded corners.
      data[offset] = replacement[0];
      data[offset + 1] = replacement[1];
      data[offset + 2] = replacement[2];
    }
  }

  // Then apply subpixel edge corrections to the original, unselected pixels.
  for (const update of edgeUpdates) {
    data[update.offset] = update.red;
    data[update.offset + 1] = update.green;
    data[update.offset + 2] = update.blue;
    data[update.offset + 3] = update.alpha;
  }

  return tail;
}
