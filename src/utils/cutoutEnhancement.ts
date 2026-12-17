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
