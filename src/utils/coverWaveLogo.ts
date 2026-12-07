/**
 * Original Cover Studio soundwave emblem geometry ("Acoustic Crest").
 * Designed from scratch on a 114x52 canvas/SVG grid for crisp rendering at
 * favicon (16px), cover corner badge (40-114px), and high-DPI export (1000px+).
 */

export const COVER_STUDIO_WAVE_VIEWBOX = {
  width: 114,
  height: 52,
} as const;

export interface WaveCubicSegment {
  cp1x: number;
  cp1y: number;
  cp2x: number;
  cp2y: number;
  x: number;
  y: number;
}

interface WavePoint {
  x: number;
  y: number;
}

const UPPER_CREST_POINTS: readonly WavePoint[] = [
  { x: 2, y: 27.5 },
  { x: 12, y: 18.5 },
  { x: 22, y: 25.5 },
  { x: 33, y: 12.0 },
  { x: 44, y: 23.0 },
  { x: 56, y: 6.0 },
  { x: 67, y: 21.0 },
  { x: 81, y: 1.5 },
  { x: 93, y: 24.5 },
  { x: 103, y: 14.5 },
  { x: 112, y: 27.5 },
];

const LOWER_CREST_POINTS: readonly WavePoint[] = [
  { x: 112, y: 30.2 },
  { x: 103, y: 35.0 },
  { x: 93, y: 31.5 },
  { x: 80, y: 50.5 },
  { x: 67, y: 32.0 },
  { x: 56, y: 42.5 },
  { x: 44, y: 32.0 },
  { x: 33, y: 38.0 },
  { x: 22, y: 32.0 },
  { x: 12, y: 34.5 },
  { x: 2, y: 30.2 },
];

function buildSmoothWaveSegments(points: readonly WavePoint[], tension = 0.42): WaveCubicSegment[] {
  const segs: WaveCubicSegment[] = [];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const dx = (curr.x - prev.x) * tension;
    segs.push({
      cp1x: Math.round((prev.x + dx) * 100) / 100,
      cp1y: prev.y,
      cp2x: Math.round((curr.x - dx) * 100) / 100,
      cp2y: curr.y,
      x: curr.x,
      y: curr.y,
    });
  }
  return segs;
}

export const COVER_STUDIO_WAVE_START: WavePoint = UPPER_CREST_POINTS[0];
export const COVER_STUDIO_WAVE_UPPER_SEGMENTS: readonly WaveCubicSegment[] =
  buildSmoothWaveSegments(UPPER_CREST_POINTS);
export const COVER_STUDIO_WAVE_RIGHT_CAP: WavePoint = LOWER_CREST_POINTS[0];
export const COVER_STUDIO_WAVE_LOWER_SEGMENTS: readonly WaveCubicSegment[] =
  buildSmoothWaveSegments(LOWER_CREST_POINTS);

/** Original Cover Studio harmonic resonance pulse pill in bottom-right pocket */
export const COVER_STUDIO_WAVE_ACCENT_PILL = {
  x: 97,
  y: 42.5,
  width: 13.5,
  height: 5,
  radius: 2.5,
} as const;

export function buildCoverStudioWaveSvgPath(): string {
  const parts: string[] = [
    `M${COVER_STUDIO_WAVE_START.x} ${COVER_STUDIO_WAVE_START.y}`,
  ];
  for (const s of COVER_STUDIO_WAVE_UPPER_SEGMENTS) {
    parts.push(`C${s.cp1x} ${s.cp1y} ${s.cp2x} ${s.cp2y} ${s.x} ${s.y}`);
  }
  parts.push(`A1.35 1.35 0 0 1 ${COVER_STUDIO_WAVE_RIGHT_CAP.x} ${COVER_STUDIO_WAVE_RIGHT_CAP.y}`);
  for (const s of COVER_STUDIO_WAVE_LOWER_SEGMENTS) {
    parts.push(`C${s.cp1x} ${s.cp1y} ${s.cp2x} ${s.cp2y} ${s.x} ${s.y}`);
  }
  parts.push(`A1.35 1.35 0 0 1 ${COVER_STUDIO_WAVE_START.x} ${COVER_STUDIO_WAVE_START.y}Z`);
  return parts.join(' ');
}

export const COVER_STUDIO_WAVE_SVG_PATH: string = buildCoverStudioWaveSvgPath();

/**
 * Renders the original Cover Studio soundwave emblem inside the bounding box (x, y, w, h).
 */
export function drawCoverStudioWave(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / COVER_STUDIO_WAVE_VIEWBOX.width, h / COVER_STUDIO_WAVE_VIEWBOX.height);

  // Main harmonic soundwave ribbon
  ctx.beginPath();
  ctx.moveTo(COVER_STUDIO_WAVE_START.x, COVER_STUDIO_WAVE_START.y);
  for (const s of COVER_STUDIO_WAVE_UPPER_SEGMENTS) {
    ctx.bezierCurveTo(s.cp1x, s.cp1y, s.cp2x, s.cp2y, s.x, s.y);
  }
  ctx.lineTo(COVER_STUDIO_WAVE_RIGHT_CAP.x, COVER_STUDIO_WAVE_RIGHT_CAP.y);
  for (const s of COVER_STUDIO_WAVE_LOWER_SEGMENTS) {
    ctx.bezierCurveTo(s.cp1x, s.cp1y, s.cp2x, s.cp2y, s.x, s.y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  // Original studio resonance pill accent
  const pill = COVER_STUDIO_WAVE_ACCENT_PILL;
  const r = pill.radius;
  ctx.beginPath();
  ctx.moveTo(pill.x + r, pill.y);
  ctx.lineTo(pill.x + pill.width - r, pill.y);
  ctx.quadraticCurveTo(pill.x + pill.width, pill.y, pill.x + pill.width, pill.y + r);
  ctx.quadraticCurveTo(
    pill.x + pill.width,
    pill.y + pill.height,
    pill.x + pill.width - r,
    pill.y + pill.height
  );
  ctx.lineTo(pill.x + r, pill.y + pill.height);
  ctx.quadraticCurveTo(pill.x, pill.y + pill.height, pill.x, pill.y + r);
  ctx.quadraticCurveTo(pill.x, pill.y, pill.x + r, pill.y);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
