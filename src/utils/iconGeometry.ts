import type { IconPlateShape, IconShape } from '../types/studio';
import { clamp } from './color';

/**
 * Unified vector shape & mask geometry core for Cover Studio «Иконки».
 *
 * All contours share a single normalized [0, 1] parametric cubic Bézier definition
 * and an optical keyline grid (inspired by Samsung One UI Design Guidelines pp. 58–61):
 * - C1/G2-continuous cubic Bézier curves (no flat Lamé crown dead-zones, no quadratic fallbacks)
 * - Exact 8-fold symmetry (invariant under x<->1-x, y<->1-y, x<->y)
 * - Calibrated optical perimeter margins so N/S/E/W crowns never clip at [0, size]
 *   and visual mass remains balanced across Circle, Squircle, iOS, and Square.
 */

export const MAGICOS_REF_CANVAS_PX = 192;
export const MAGICOS_REF_SURFACE_PX = 184;
export const MAGICOS_REF_MARGIN_PX = 4;
export const MAGICOS_SURFACE_RATIO = MAGICOS_REF_SURFACE_PX / MAGICOS_REF_CANVAS_PX;
export const MAGICOS_INSET_RATIO = MAGICOS_REF_MARGIN_PX / MAGICOS_REF_CANVAS_PX;
export const MAGICOS_SUPERELLIPSE_EXP = 2.58;
export const MAGICOS_LAUNCHER_MASK_EXP = 2.92;
export const MAGICOS_SAFE_GLYPH_RATIO = 0.72;

/**
 * Optical perimeter inset ratio (per side) on a unit square canvas at padding = 0%.
 * Guarantees >= 2% perimeter breathing room so anti-aliasing & guide strokes never
 * clip against [0, fullSize], while balancing perceived area across shapes.
 */
export const ICON_SHAPE_OPTICAL_INSET: Record<IconShape, number> = {
  circle: 0.02, // 96.0% diameter
  squircle: 0.026, // 94.8% span
  ios: 0.04, // 92.0% span
  ios27: 0.04, // iOS 27 Apple-style continuous corner geometry
  square: 0.056, // 88.8% span
  magicos: MAGICOS_INSET_RATIO, // Preserved strictly for legacy/Dock compatibility
  samsung: 0, // Its exact 1px/192px inset is encoded in the supplied contour itself.
  oneuiClassic: 0, // The supplied One UI Classic Bézier contour reaches the exact 100x100 bounds.
};

export const ICON_SHAPE_SAFE_RATIOS: Record<IconShape, number> = {
  magicos: MAGICOS_SAFE_GLYPH_RATIO,
  squircle: 0.72,
  ios: 0.76,
  ios27: 0.76,
  circle: 0.7,
  square: 0.8,
  samsung: 0.72,
  oneuiClassic: 0.72,
};

export type VectorCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | {
      type: 'C';
      cp1x: number;
      cp1y: number;
      cp2x: number;
      cp2y: number;
      x: number;
      y: number;
    }
  | { type: 'Z' };

export type UnifiedGeometryKind = IconShape | 'rounded';

/** Exact 4-quadrant cubic Bézier circle constant k = 4/3 * (sqrt(2) - 1) */
const CIRCLE_KAPPA = (4 / 3) * (Math.SQRT2 - 1);

/**
 * Continuous One UI-inspired G2 cubic Bézier squircle handle ratio.
 * Produces smooth crown curvature (k > 0, no flat pinching) and 45° reach ~0.796 in [-1, 1].
 */
const SQUIRCLE_KAPPA = 0.79;

/**
 * Continuous Apple-HIG iOS corner constants in [0, 1] unit box:
 * Straight middle edge (~50% of side) transitions with G2 curvature continuity
 * (k = 0 at straight join -> 1/rArc at circular corner arc) around 45° diagonal.
 */
const IOS_ARC_RADIUS = 0.222;
const IOS_ARC_CENTER = 0.222;
const IOS_SHOULDER_DEG = 26;
const IOS_LEAD_LEN = 0.04;

function computeIosQuadrantParams(rArc = IOS_ARC_RADIUS, dCenter = IOS_ARC_CENTER) {
  const theta = (IOS_SHOULDER_DEG * Math.PI) / 180;

  // Start & end of the central circular corner arc in top-right quadrant (corner at (1, 0))
  const a1x = 1 - dCenter + rArc * Math.sin(theta);
  const a1y = dCenter - rArc * Math.cos(theta);
  const a2x = 1 - a1y; // exact x<->y mirror across y = 1 - x diagonal
  const a2y = 1 - a1x;

  // G2-exact shoulder cubic leaving horizontal top edge (y = 0) with k(0) = 0 and entering A1 with k(1) = 1/rArc
  const l2 = a1y / Math.sin(theta);
  const p2x = a1x - l2 * Math.cos(theta);
  const p2y = 0;
  const dtInt = (3 * l2 * l2) / (2 * rArc * Math.sin(theta));
  const p1x = p2x - dtInt;
  const p0x = p1x - IOS_LEAD_LEN;

  // Central circular arc cubic Bézier handle length
  const arcSpan = Math.PI / 2 - 2 * theta;
  const kArc = (4 / 3) * Math.tan(arcSpan / 4);
  const tx1 = Math.cos(theta);
  const ty1 = Math.sin(theta);
  const tx2 = Math.sin(theta);
  const ty2 = Math.cos(theta);

  return {
    p0: [p0x, 0] as const,
    segIn: {
      cp1: [p1x, 0] as const,
      cp2: [p2x, p2y] as const,
      end: [a1x, a1y] as const,
    },
    segArc: {
      cp1: [a1x + kArc * rArc * tx1, a1y + kArc * rArc * ty1] as const,
      cp2: [a2x - kArc * rArc * tx2, a2y - kArc * rArc * ty2] as const,
      end: [a2x, a2y] as const,
    },
    segOut: {
      // Exact reflection across diagonal x + y = 1: (x, y) -> (1 - y, 1 - x)
      cp1: [1 - p2y, 1 - p2x] as const,
      cp2: [1, 1 - p1x] as const,
      end: [1, 1 - p0x] as const,
    },
  };
}

const IOS_Q1 = computeIosQuadrantParams();

/** Rotate point (x, y) around (0.5, 0.5) by 90° * q clockwise in screen coords (Y down). */
function rot90(x: number, y: number, q: 0 | 1 | 2 | 3): [number, number] {
  const dx = x - 0.5;
  const dy = y - 0.5;
  switch (q) {
    case 0:
      return [0.5 + dx, 0.5 + dy];
    case 1:
      return [0.5 - dy, 0.5 + dx];
    case 2:
      return [0.5 - dx, 0.5 - dy];
    case 3:
      return [0.5 + dy, 0.5 - dx];
  }
}

function buildFourSegmentBezierLoop(kappa: number): VectorCommand[] {
  const h = 0.5 * kappa;
  const cmds: VectorCommand[] = [{ type: 'M', x: 0.5, y: 0 }];
  for (let q = 0 as 0 | 1 | 2 | 3; q < 4; q = (q + 1) as 0 | 1 | 2 | 3) {
    const [cp1x, cp1y] = rot90(0.5 + h, 0, q);
    const [cp2x, cp2y] = rot90(1, 0.5 - h, q);
    const [ex, ey] = rot90(1, 0.5, q);
    cmds.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x: ex, y: ey });
  }
  cmds.push({ type: 'Z' });
  return cmds;
}

function buildIosCommands(quadrant = IOS_Q1): VectorCommand[] {
  const [sx, sy] = rot90(quadrant.p0[0], quadrant.p0[1], 0);
  const cmds: VectorCommand[] = [{ type: 'M', x: sx, y: sy }];

  for (let q = 0 as 0 | 1 | 2 | 3; q < 4; q = (q + 1) as 0 | 1 | 2 | 3) {
    // 1. Lead-in shoulder curve
    const [i1x, i1y] = rot90(quadrant.segIn.cp1[0], quadrant.segIn.cp1[1], q);
    const [i2x, i2y] = rot90(quadrant.segIn.cp2[0], quadrant.segIn.cp2[1], q);
    const [i3x, i3y] = rot90(quadrant.segIn.end[0], quadrant.segIn.end[1], q);
    cmds.push({ type: 'C', cp1x: i1x, cp1y: i1y, cp2x: i2x, cp2y: i2y, x: i3x, y: i3y });

    // 2. Corner circular arc
    const [a1x, a1y] = rot90(quadrant.segArc.cp1[0], quadrant.segArc.cp1[1], q);
    const [a2x, a2y] = rot90(quadrant.segArc.cp2[0], quadrant.segArc.cp2[1], q);
    const [a3x, a3y] = rot90(quadrant.segArc.end[0], quadrant.segArc.end[1], q);
    cmds.push({ type: 'C', cp1x: a1x, cp1y: a1y, cp2x: a2x, cp2y: a2y, x: a3x, y: a3y });

    // 3. Lead-out shoulder curve
    const [o1x, o1y] = rot90(quadrant.segOut.cp1[0], quadrant.segOut.cp1[1], q);
    const [o2x, o2y] = rot90(quadrant.segOut.cp2[0], quadrant.segOut.cp2[1], q);
    const [o3x, o3y] = rot90(quadrant.segOut.end[0], quadrant.segOut.end[1], q);
    cmds.push({ type: 'C', cp1x: o1x, cp1y: o1y, cp2x: o2x, cp2y: o2y, x: o3x, y: o3y });

    // 4. Straight edge to next quadrant start
    const nextQ = ((q + 1) % 4) as 0 | 1 | 2 | 3;
    const [nx, ny] = rot90(quadrant.p0[0], quadrant.p0[1], nextQ);
    cmds.push({ type: 'L', x: nx, y: ny });
  }

  cmds.pop(); // final L returns to start M; Z closes cleanly
  cmds.push({ type: 'Z' });
  return cmds;
}

function buildRoundedCommands(radiusRatio: number): VectorCommand[] {
  const r = clamp(radiusRatio, 0, 0.5);
  if (r <= 0.0005) {
    return [
      { type: 'M', x: 0, y: 0 },
      { type: 'L', x: 1, y: 0 },
      { type: 'L', x: 1, y: 1 },
      { type: 'L', x: 0, y: 1 },
      { type: 'Z' },
    ];
  }
  if (r >= 0.4995) {
    return CIRCLE_COMMANDS;
  }
  const h = r * CIRCLE_KAPPA;
  const cmds: VectorCommand[] = [{ type: 'M', x: 1 - r, y: 0 }];
  for (let q = 0 as 0 | 1 | 2 | 3; q < 4; q = (q + 1) as 0 | 1 | 2 | 3) {
    const [cp1x, cp1y] = rot90(1 - r + h, 0, q);
    const [cp2x, cp2y] = rot90(1, r - h, q);
    const [ex, ey] = rot90(1, r, q);
    cmds.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x: ex, y: ey });

    if (q < 3) {
      const nextQ = (q + 1) as 0 | 1 | 2 | 3;
      const [lx, ly] = rot90(1 - r, 0, nextQ);
      cmds.push({ type: 'L', x: lx, y: ly });
    }
  }
  cmds.push({ type: 'Z' });
  return cmds;
}

const CIRCLE_COMMANDS: VectorCommand[] = buildFourSegmentBezierLoop(CIRCLE_KAPPA);
const SQUIRCLE_COMMANDS: VectorCommand[] = buildFourSegmentBezierLoop(SQUIRCLE_KAPPA);
const IOS_COMMANDS: VectorCommand[] = buildIosCommands();
/**
 * Exact iOS 27 App Icon Shape path extracted from Apple's official
 * iOS-27-Icon-Templates-Photoshop-Illustrator.dmg:
 * Illustrator/App Icon Template.ai, 1024x1024 artboard, OCG layer "App Icon Shape".
 *
 * Coordinates are normalized from the source PDF's original Bézier path after
 * applying its (1, 0, 0, 1, 1023.9999, 373.0001) transform and flipping PDF Y.
 * Keep the full cubic sequence: replacing this with a radius-based approximation
 * loses Apple's continuous corner transition.
 */
const IOS27_COMMANDS: VectorCommand[] = [
  { type: 'M', x: 0.999999902, y: 0.63574209 },
  { type: 'C', cp1x: 0.999999902, cp1y: 0.64965127, cp2x: 1.000005762, cp2y: 0.66355752, x: 0.999917871, y: 0.677466699 },
  { type: 'C', cp1x: 0.999850488, cp1y: 0.689181543, cp2x: 0.999715723, cp2y: 0.700894434, x: 0.99939834, y: 0.712606348 },
  { type: 'C', cp1x: 0.998705957, cp1y: 0.738127832, cp2x: 0.997204004, cp2y: 0.76387002, x: 0.992667871, y: 0.789108301 },
  { type: 'C', cp1x: 0.988065332, cp1y: 0.81471084, cp2x: 0.98055459, cp2y: 0.838538965, x: 0.96871377, y: 0.861800684 },
  { type: 'C', cp1x: 0.957076074, cp1y: 0.884664941, cp2x: 0.941869043, cp2y: 0.905586816, x: 0.923728418, y: 0.923728418 },
  { type: 'C', cp1x: 0.905586816, cp1y: 0.941869043, cp2x: 0.884664941, cp2y: 0.957076074, x: 0.861800684, y: 0.96871377 },
  { type: 'C', cp1x: 0.838538965, cp1y: 0.98055459, cp2x: 0.81471084, cp2y: 0.988065332, x: 0.789108301, y: 0.992667871 },
  { type: 'C', cp1x: 0.76387002, cp1y: 0.997204004, cp2x: 0.738127832, cp2y: 0.998705957, x: 0.712606348, y: 0.99939834 },
  { type: 'C', cp1x: 0.700894434, cp1y: 0.999715723, cp2x: 0.689181543, cp2y: 0.999850488, x: 0.677466699, y: 0.999917871 },
  { type: 'C', cp1x: 0.66355752, cp1y: 1.000005762, cp2x: 0.64965127, cp2y: 0.999999902, x: 0.63574209, y: 0.999999902 },
  { type: 'L', x: 0.364257715, y: 0.999999902 },
  { type: 'C', cp1x: 0.350348535, cp1y: 0.999999902, cp2x: 0.336442285, cp2y: 1.000005762, x: 0.322533105, y: 0.999917871 },
  { type: 'C', cp1x: 0.310818262, cp1y: 0.999850488, cp2x: 0.299105371, cp2y: 0.999715723, x: 0.287393457, y: 0.99939834 },
  { type: 'C', cp1x: 0.261872949, cp1y: 0.998705957, cp2x: 0.236129785, cp2y: 0.997204004, x: 0.21089248, y: 0.992667871 },
  { type: 'C', cp1x: 0.185288965, cp1y: 0.988065332, cp2x: 0.16146084, cp2y: 0.98055459, x: 0.138199121, y: 0.96871377 },
  { type: 'C', cp1x: 0.11533584, cp1y: 0.957076074, cp2x: 0.094412988, cp2y: 0.941869043, x: 0.076272363, y: 0.923728418 },
  { type: 'C', cp1x: 0.058130762, cp1y: 0.905586816, cp2x: 0.042924707, cp2y: 0.884664941, x: 0.031286035, y: 0.861800684 },
  { type: 'C', cp1x: 0.019446191, cp1y: 0.838538965, cp2x: 0.011934473, cp2y: 0.81471084, x: 0.00733291, y: 0.789108301 },
  { type: 'C', cp1x: 0.002795801, cp1y: 0.76387002, cp2x: 0.001293848, cp2y: 0.738127832, x: 0.000602441, y: 0.712606348 },
  { type: 'C', cp1x: 0.000284082, cp1y: 0.700894434, cp2x: 0.000149316, cp2y: 0.689181543, x: 0.000081934, y: 0.677466699 },
  { type: 'C', cp1x: -0.000005957, cp1y: 0.66355752, cp2x: -9.8e-8, cp2y: 0.64965127, x: -9.8e-8, y: 0.63574209 },
  { type: 'L', x: -9.8e-8, y: 0.364257715 },
  { type: 'C', cp1x: -9.8e-8, cp1y: 0.350348535, cp2x: -0.000005957, cp2y: 0.336442285, x: 0.000081934, y: 0.322533105 },
  { type: 'C', cp1x: 0.000149316, cp1y: 0.310818262, cp2x: 0.000284082, cp2y: 0.299105371, x: 0.000602441, y: 0.287393457 },
  { type: 'C', cp1x: 0.001293848, cp1y: 0.261872949, cp2x: 0.002795801, cp2y: 0.236129785, x: 0.00733291, y: 0.21089248 },
  { type: 'C', cp1x: 0.011934473, cp1y: 0.185288965, cp2x: 0.019446191, cp2y: 0.16146084, x: 0.031286035, y: 0.138199121 },
  { type: 'C', cp1x: 0.042924707, cp1y: 0.11533584, cp2x: 0.058130762, cp2y: 0.094412988, x: 0.076272363, y: 0.076272363 },
  { type: 'C', cp1x: 0.094412988, cp1y: 0.058130762, cp2x: 0.11533584, cp2y: 0.042924707, x: 0.138199121, y: 0.031286035 },
  { type: 'C', cp1x: 0.16146084, cp1y: 0.019446191, cp2x: 0.185288965, cp2y: 0.011934473, x: 0.21089248, y: 0.00733291 },
  { type: 'C', cp1x: 0.236129785, cp1y: 0.002795801, cp2x: 0.261872949, cp2y: 0.001293848, x: 0.287393457, y: 0.000601465 },
  { type: 'C', cp1x: 0.299105371, cp1y: 0.000284082, cp2x: 0.310818262, cp2y: 0.000149316, x: 0.322533105, y: 0.000081934 },
  { type: 'C', cp1x: 0.336442285, cp1y: -0.000005957, cp2x: 0.350348535, cp2y: -9.8e-8, x: 0.364257715, y: -9.8e-8 },
  { type: 'L', x: 0.63574209, y: -9.8e-8 },
  { type: 'C', cp1x: 0.64965127, cp1y: -9.8e-8, cp2x: 0.66355752, cp2y: -0.000005957, x: 0.677466699, y: 0.000081934 },
  { type: 'C', cp1x: 0.689181543, cp1y: 0.000149316, cp2x: 0.700894434, cp2y: 0.000284082, x: 0.712606348, y: 0.000601465 },
  { type: 'C', cp1x: 0.738127832, cp1y: 0.001293848, cp2x: 0.76387002, cp2y: 0.002795801, x: 0.789108301, y: 0.00733291 },
  { type: 'C', cp1x: 0.81471084, cp1y: 0.011934473, cp2x: 0.838538965, cp2y: 0.019446191, x: 0.861800684, y: 0.031286035 },
  { type: 'C', cp1x: 0.884664941, cp1y: 0.042924707, cp2x: 0.905586816, cp2y: 0.058130762, x: 0.923728418, y: 0.076272363 },
  { type: 'C', cp1x: 0.941869043, cp1y: 0.094412988, cp2x: 0.957076074, cp2y: 0.11533584, x: 0.96871377, y: 0.138199121 },
  { type: 'C', cp1x: 0.98055459, cp1y: 0.16146084, cp2x: 0.988065332, cp2y: 0.185288965, x: 0.992667871, y: 0.21089248 },
  { type: 'C', cp1x: 0.997204004, cp1y: 0.236129785, cp2x: 0.998705957, cp2y: 0.261872949, x: 0.99939834, y: 0.287393457 },
  { type: 'C', cp1x: 0.999715723, cp1y: 0.299105371, cp2x: 0.999850488, cp2y: 0.310818262, x: 0.999917871, y: 0.322533105 },
  { type: 'C', cp1x: 1.000005762, cp1y: 0.336442285, cp2x: 0.999999902, cp2y: 0.350348535, x: 0.999999902, y: 0.364257715 },
  { type: 'Z' },
];
const SQUARE_COMMANDS: VectorCommand[] = [
  { type: 'M', x: 0, y: 0 },
  { type: 'L', x: 1, y: 0 },
  { type: 'L', x: 1, y: 1 },
  { type: 'L', x: 0, y: 1 },
  { type: 'Z' },
];
const MAGICOS_COMPAT_COMMANDS: VectorCommand[] = buildFourSegmentBezierLoop(0.845);

/**
 * Samsung One UI squircle from the supplied reference algorithm:
 * 192px canvas, 1px inset, superellipse exponent n=2.9, 360 contour steps.
 * The normalized coordinates preserve those exact proportions at every render size.
 */
export const SAMSUNG_ICON_CANVAS_PX = 192;
export const SAMSUNG_ICON_PADDING_PX = 1;
export const SAMSUNG_ICON_EXPONENT = 2.9;
export const SAMSUNG_ICON_CONTOUR_STEPS = 360;

function buildSamsungCommands(): VectorCommand[] {
  const half = SAMSUNG_ICON_CANVAS_PX / 2;
  const radius = half - SAMSUNG_ICON_PADDING_PX;
  const commands: VectorCommand[] = [];
  for (let i = 0; i <= SAMSUNG_ICON_CONTOUR_STEPS; i++) {
    const theta = (i / SAMSUNG_ICON_CONTOUR_STEPS) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const x = (half + radius * Math.sign(cos) * Math.pow(Math.abs(cos), 2 / SAMSUNG_ICON_EXPONENT)) / SAMSUNG_ICON_CANVAS_PX;
    const y = (half + radius * Math.sign(sin) * Math.pow(Math.abs(sin), 2 / SAMSUNG_ICON_EXPONENT)) / SAMSUNG_ICON_CANVAS_PX;
    commands.push(i === 0 ? { type: 'M', x, y } : { type: 'L', x, y });
  }
  commands.push({ type: 'Z' });
  return commands;
}

const SAMSUNG_COMMANDS: VectorCommand[] = buildSamsungCommands();

/** Exact original Samsung One UI squircle from the user's 100x100 Canvas Bézier function. */
const ONE_UI_CLASSIC_COMMANDS: VectorCommand[] = [
  { type: 'M', x: 0.5, y: 0 },
  { type: 'C', cp1x: 0.1, cp1y: 0, cp2x: 0, cp2y: 0.1, x: 0, y: 0.5 },
  { type: 'C', cp1x: 0, cp1y: 0.9, cp2x: 0.1, cp2y: 1, x: 0.5, y: 1 },
  { type: 'C', cp1x: 0.9, cp1y: 1, cp2x: 1, cp2y: 0.9, x: 1, y: 0.5 },
  { type: 'C', cp1x: 1, cp1y: 0.1, cp2x: 0.9, cp2y: 0, x: 0.5, y: 0 },
  { type: 'Z' },
];

export function getNormalizedIconCommands(
  kind: UnifiedGeometryKind,
  radiusPct = 28
): VectorCommand[] {
  switch (kind) {
    case 'circle':
      return CIRCLE_COMMANDS;
    case 'squircle':
      return SQUIRCLE_COMMANDS;
    case 'ios':
      return IOS_COMMANDS;
    case 'ios27':
      return IOS27_COMMANDS;
    case 'square':
      return SQUARE_COMMANDS;
    case 'rounded':
      return buildRoundedCommands(clamp(radiusPct, 0, 50) / 100);
    case 'magicos':
      return MAGICOS_COMPAT_COMMANDS;
    case 'samsung':
      return SAMSUNG_COMMANDS;
    case 'oneuiClassic':
      return ONE_UI_CLASSIC_COMMANDS;
  }
}

export function getOpticalInsetForKind(kind: UnifiedGeometryKind, radiusPct = 28): number {
  if (kind === 'rounded') {
    const t = clamp(radiusPct, 0, 50) / 50;
    return ICON_SHAPE_OPTICAL_INSET.square * (1 - t) + ICON_SHAPE_OPTICAL_INSET.circle * t;
  }
  return ICON_SHAPE_OPTICAL_INSET[kind] ?? ICON_SHAPE_OPTICAL_INSET.squircle;
}

export function computeOpticalSurfaceBounds(
  pixelSize: number,
  shape: IconShape,
  paddingPct: number
): { fullSize: number; padPx: number; innerSize: number } {
  const fullSize = Number.isFinite(pixelSize) ? Math.max(20, Math.round(pixelSize)) : 500;
  const clampedPad = Number.isFinite(paddingPct) ? clamp(paddingPct, 0, 16) : 0;
  const baseInsetRatio = ICON_SHAPE_OPTICAL_INSET[shape] ?? ICON_SHAPE_OPTICAL_INSET.squircle;
  const totalInsetPx = fullSize * (baseInsetRatio + clampedPad / 100);
  const padPx = Math.round(totalInsetPx);
  const innerSize = Math.max(20, fullSize - padPx * 2);
  return { fullSize, padPx, innerSize };
}

/**
 * Traces unified normalized vector commands onto any Canvas2D context inside (x, y, w, h).
 * Falls back gracefully to cubic Bezier subdivision only if a headless mock ctx omits `bezierCurveTo`.
 */
export function traceVectorCommands(
  ctx: CanvasRenderingContext2D,
  commands: readonly VectorCommand[],
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.beginPath();
  let curX = 0;
  let curY = 0;
  const hasBezier = typeof ctx.bezierCurveTo === 'function';

  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i];
    if (cmd.type === 'M') {
      curX = cmd.x;
      curY = cmd.y;
      ctx.moveTo(x + curX * w, y + curY * h);
    } else if (cmd.type === 'L') {
      curX = cmd.x;
      curY = cmd.y;
      ctx.lineTo(x + curX * w, y + curY * h);
    } else if (cmd.type === 'C') {
      if (hasBezier) {
        ctx.bezierCurveTo(
          x + cmd.cp1x * w,
          y + cmd.cp1y * h,
          x + cmd.cp2x * w,
          y + cmd.cp2y * h,
          x + cmd.x * w,
          y + cmd.y * h
        );
      } else {
        const steps = 28;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const u = 1 - t;
          const px =
            u * u * u * curX +
            3 * u * u * t * cmd.cp1x +
            3 * u * t * t * cmd.cp2x +
            t * t * t * cmd.x;
          const py =
            u * u * u * curY +
            3 * u * u * t * cmd.cp1y +
            3 * u * t * t * cmd.cp2y +
            t * t * t * cmd.y;
          ctx.lineTo(x + px * w, y + py * h);
        }
      }
      curX = cmd.x;
      curY = cmd.y;
    } else if (cmd.type === 'Z') {
      ctx.closePath();
    }
  }
}

export function traceUnifiedShapePath(
  ctx: CanvasRenderingContext2D,
  shape: IconShape,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const cmds = getNormalizedIconCommands(shape);
  traceVectorCommands(ctx, cmds, x, y, w, h);
}

export function traceUnifiedRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radiusPx: number
): void {
  const minSide = Math.max(1, Math.min(w, h));
  const rPct = clamp((radiusPx / minSide) * 100, 0, 50);
  const cmds = getNormalizedIconCommands('rounded', rPct);
  traceVectorCommands(ctx, cmds, x, y, w, h);
}

export function traceUnifiedPlatePath(
  ctx: CanvasRenderingContext2D,
  plateShape: IconPlateShape | IconShape,
  iconShape: IconShape,
  radiusPct: number,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const kind: UnifiedGeometryKind = plateShape === 'match' ? iconShape : plateShape;
  const cmds = getNormalizedIconCommands(kind, radiusPct);
  traceVectorCommands(ctx, cmds, x, y, w, h);
}

function fmtSvgNum(v: number): string {
  const rounded = Math.round(v * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(3).replace(/\.?0+$/, '');
}

/**
 * Generates an SVG path `d` string from the exact same normalized cubic Bézier
 * commands used by Canvas rendering, on a unified square grid (default 100x100).
 */
export function buildIconGeometrySvgPath(
  kind: UnifiedGeometryKind,
  options?: {
    viewBoxSize?: number;
    radiusPct?: number;
    useOpticalBox?: boolean;
  }
): string {
  const viewBoxSize = options?.viewBoxSize ?? 100;
  const radiusPct = options?.radiusPct ?? 28;
  const useOpticalBox = options?.useOpticalBox ?? true;
  const insetRatio = useOpticalBox ? getOpticalInsetForKind(kind, radiusPct) : 0;
  const pad = viewBoxSize * insetRatio;
  const span = viewBoxSize - pad * 2;
  const cmds = getNormalizedIconCommands(kind, radiusPct);

  return cmds
    .map((cmd) => {
      if (cmd.type === 'M') {
        return `M${fmtSvgNum(pad + cmd.x * span)} ${fmtSvgNum(pad + cmd.y * span)}`;
      }
      if (cmd.type === 'L') {
        return `L${fmtSvgNum(pad + cmd.x * span)} ${fmtSvgNum(pad + cmd.y * span)}`;
      }
      if (cmd.type === 'C') {
        return `C${fmtSvgNum(pad + cmd.cp1x * span)} ${fmtSvgNum(pad + cmd.cp1y * span)} ${fmtSvgNum(pad + cmd.cp2x * span)} ${fmtSvgNum(pad + cmd.cp2y * span)} ${fmtSvgNum(pad + cmd.x * span)} ${fmtSvgNum(pad + cmd.y * span)}`;
      }
      return 'Z';
    })
    .join(' ');
}

export function buildIconPlateGeometrySvgPath(
  plateShape: IconPlateShape,
  iconShape: IconShape,
  radiusPct = 28,
  viewBoxSize = 100,
  useOpticalBox = true
): string {
  const kind: UnifiedGeometryKind = plateShape === 'match' ? iconShape : plateShape;
  return buildIconGeometrySvgPath(kind, { viewBoxSize, radiusPct, useOpticalBox });
}

function evalCubic1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

/**
 * Samples points along the unified vector contour in [0, scale]^2 centered at (scale/2, scale/2).
 * Used for CSS `clip-path: polygon(...)` compatibility and analytical contour checks.
 */
export function sampleIconGeometryContour(
  kind: UnifiedGeometryKind,
  options?: {
    samplesPerCurve?: number;
    radiusPct?: number;
    scale?: number;
    useOpticalBox?: boolean;
  }
): [number, number][] {
  const samplesPerCurve = Math.max(4, options?.samplesPerCurve ?? 24);
  const radiusPct = options?.radiusPct ?? 28;
  const scale = options?.scale ?? 100;
  const useOpticalBox = options?.useOpticalBox ?? false;
  const inset = useOpticalBox ? scale * getOpticalInsetForKind(kind, radiusPct) : 0;
  const span = scale - inset * 2;
  const cmds = getNormalizedIconCommands(kind, radiusPct);
  const pts: [number, number][] = [];
  let curX = 0;
  let curY = 0;

  for (const cmd of cmds) {
    if (cmd.type === 'M') {
      curX = cmd.x;
      curY = cmd.y;
      pts.push([inset + curX * span, inset + curY * span]);
    } else if (cmd.type === 'L') {
      curX = cmd.x;
      curY = cmd.y;
      pts.push([inset + curX * span, inset + curY * span]);
    } else if (cmd.type === 'C') {
      for (let i = 1; i <= samplesPerCurve; i++) {
        const t = i / samplesPerCurve;
        const px = evalCubic1D(curX, cmd.cp1x, cmd.cp2x, cmd.x, t);
        const py = evalCubic1D(curY, cmd.cp1y, cmd.cp2y, cmd.y, t);
        pts.push([inset + px * span, inset + py * span]);
      }
      curX = cmd.x;
      curY = cmd.y;
    }
  }
  return pts;
}

function buildPolarLookup(kind: UnifiedGeometryKind, tableSize = 512): Float64Array {
  // Samples quadrant 0 -> pi/2 from center (0.5, 0.5) in [-1, 1] radius units
  const pts = sampleIconGeometryContour(kind, {
    samplesPerCurve: 64,
    scale: 2,
    useOpticalBox: false,
  });
  const angles: { a: number; r: number }[] = [];
  for (const [px, py] of pts) {
    const ux = Math.abs(px - 1);
    const uy = Math.abs(py - 1);
    const r = Math.hypot(ux, uy);
    if (r > 1e-6) {
      angles.push({ a: Math.atan2(uy, ux), r });
    }
  }
  angles.sort((a, b) => a.a - b.a);

  const table = new Float64Array(tableSize + 1);
  let j = 0;
  for (let i = 0; i <= tableSize; i++) {
    const targetA = (i / tableSize) * (Math.PI * 0.5);
    while (j + 1 < angles.length && angles[j + 1].a < targetA) j++;
    const pA = angles[Math.max(0, j)];
    const pB = angles[Math.min(angles.length - 1, j + 1)];
    if (!pA || !pB || Math.abs(pB.a - pA.a) < 1e-8) {
      table[i] = pA ? pA.r : 1;
    } else {
      const t = clamp((targetA - pA.a) / (pB.a - pA.a), 0, 1);
      table[i] = pA.r * (1 - t) + pB.r * t;
    }
  }
  return table;
}

const POLAR_TABLES: Partial<Record<IconShape, Float64Array>> = {};

function getBoundaryRadiusInUnitSquare(nx: number, ny: number, shape: IconShape): number {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  if (shape === 'square') {
    const m = Math.max(ax, ay);
    return m < 1e-8 ? 1 : Math.hypot(ax, ay) / m;
  }
  if (shape === 'circle') return 1;
  let table = POLAR_TABLES[shape];
  if (!table) {
    table = buildPolarLookup(shape);
    POLAR_TABLES[shape] = table;
  }
  const n = table.length - 1;
  const angle = Math.atan2(ay, ax);
  const idxF = clamp((angle / (Math.PI * 0.5)) * n, 0, n);
  const i0 = Math.floor(idxF);
  const i1 = Math.min(n, i0 + 1);
  const frac = idxF - i0;
  return table[i0] * (1 - frac) + table[i1] * frac;
}

/**
 * Computes exact normalized radial distance from center (0 on center, 1.0 on the unified shape boundary)
 * for any (nx, ny) in [-1, 1]^2. Used by auto-fit (`computeIconFit` & `fallbackIconFitScale`).
 */
export function evaluateIconShapeRadialNorm(nx: number, ny: number, shape: IconShape): number {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  if (shape === 'square') return Math.max(ax, ay);
  if (shape === 'circle') return Math.hypot(ax, ay);
  const rPoint = Math.hypot(ax, ay);
  if (rPoint < 1e-8) return 0;
  const rBoundary = getBoundaryRadiusInUnitSquare(ax, ay, shape);
  return rPoint / Math.max(1e-6, rBoundary);
}
