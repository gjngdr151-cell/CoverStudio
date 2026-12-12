import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SLIDER_GESTURE_THRESHOLD_PX,
  classifySliderGesture,
  computeRangeValueForBounds,
  normalizeRangeValue,
} from './sliderScrollGuard.ts';

describe('classifySliderGesture', () => {
  it('stays pending below threshold in both axes', () => {
    assert.equal(SLIDER_GESTURE_THRESHOLD_PX, 10);
    assert.equal(classifySliderGesture(0, 0), 'pending');
    assert.equal(classifySliderGesture(9, 4), 'pending');
    assert.equal(classifySliderGesture(-4, -9), 'pending');
    assert.equal(classifySliderGesture(9.9, 9.9), 'pending');
  });

  it('classifies vertical movement as scroll', () => {
    assert.equal(classifySliderGesture(0, 10), 'scroll');
    assert.equal(classifySliderGesture(2, -12), 'scroll');
    assert.equal(classifySliderGesture(-3, 45), 'scroll');
  });

  it('applies vertical scroll bias on near-diagonal gestures', () => {
    // dy = 12, dx = 10 -> 12 > 10 * 1.1 (11) -> scroll
    assert.equal(classifySliderGesture(10, 12), 'scroll');
    assert.equal(classifySliderGesture(-10, -11.5), 'scroll');
    // dy = 10, dx = 10 -> 10 <= 11 and ax >= 10 -> slide
    assert.equal(classifySliderGesture(10, 10), 'slide');
  });

  it('classifies horizontal movement past threshold as slide', () => {
    assert.equal(classifySliderGesture(10, 0), 'slide');
    assert.equal(classifySliderGesture(-15, 3), 'slide');
    assert.equal(classifySliderGesture(40, -12), 'slide');
  });

  it('supports custom thresholds within 8-12 px range', () => {
    assert.equal(classifySliderGesture(8, 1, 8), 'slide');
    assert.equal(classifySliderGesture(8, 1, 12), 'pending');
    assert.equal(classifySliderGesture(1, 12, 12), 'scroll');
  });
});

describe('computeRangeValueForBounds', () => {
  it('clamps below left and above right edges', () => {
    const bounds = { min: 0, max: 100, step: 1, left: 50, width: 200 };
    assert.equal(computeRangeValueForBounds(bounds, 0), '0');
    assert.equal(computeRangeValueForBounds(bounds, 50), '0');
    assert.equal(computeRangeValueForBounds(bounds, 250), '100');
    assert.equal(computeRangeValueForBounds(bounds, 400), '100');
  });

  it('snaps to integer and fractional steps without floating-point artifacts', () => {
    const intBounds = { min: -180, max: 180, step: 5, left: 0, width: 360 };
    assert.equal(computeRangeValueForBounds(intBounds, 180), '0');
    assert.equal(computeRangeValueForBounds(intBounds, 183), '5');
    assert.equal(computeRangeValueForBounds(intBounds, 0), '-180');

    const floatBounds = { min: 0, max: 1, step: 0.1, left: 100, width: 100 };
    assert.equal(computeRangeValueForBounds(floatBounds, 130), '0.3');
    assert.equal(computeRangeValueForBounds(floatBounds, 170), '0.7');
    assert.equal(computeRangeValueForBounds(floatBounds, 100), '0');
    assert.equal(computeRangeValueForBounds(floatBounds, 200), '1');

    const fineBounds = { min: 0.2, max: 2.5, step: 0.05, left: 0, width: 230 };
    assert.equal(computeRangeValueForBounds(fineBounds, 10), '0.3');
  });

  it('supports step="any" and RTL direction', () => {
    const anyBounds = { min: 0, max: 10, step: 'any' as const, left: 0, width: 100 };
    assert.equal(computeRangeValueForBounds(anyBounds, 25), '2.5');

    const rtlBounds = { min: 0, max: 100, step: 1, left: 0, width: 100, rtl: true };
    assert.equal(computeRangeValueForBounds(rtlBounds, 20), '80');
    assert.equal(computeRangeValueForBounds(rtlBounds, 100), '0');
  });

  it('handles degenerate bounds safely', () => {
    assert.equal(
      computeRangeValueForBounds({ min: 5, max: 5, step: 1, left: 0, width: 100 }, 50),
      '5',
    );
    assert.equal(
      computeRangeValueForBounds({ min: 10, max: 20, step: 1, left: 0, width: 0 }, 50),
      '10',
    );
  });
});


describe('normalizeRangeValue', () => {
  it('clamps manually entered values to the slider bounds', () => {
    assert.equal(normalizeRangeValue(-12, 0, 100, 1), 0);
    assert.equal(normalizeRangeValue(140, 0, 100, 1), 100);
    assert.equal(normalizeRangeValue(17.4, 0, 100, 1), 17);
  });

  it('snaps fractional and negative ranges to the configured step', () => {
    assert.equal(normalizeRangeValue(3.26, 0, 8, 0.5), 3.5);
    assert.equal(normalizeRangeValue(7.9, 0, 8, 0.5), 8);
    assert.equal(normalizeRangeValue(-177, -180, 180, 5), -175);
  });

  it('handles invalid and degenerate input safely', () => {
    assert.equal(normalizeRangeValue(Number.NaN, 10, 20, 1), 10);
    assert.equal(normalizeRangeValue(15, 5, 5, 1), 5);
    assert.equal(normalizeRangeValue(1.23456, 0, 2, 'any'), 1.2346);
  });
});
