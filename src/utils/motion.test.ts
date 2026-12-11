import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySystemAnimationScales,
  DEFAULT_SYSTEM_ANIMATION_SCALES,
  parseSystemAnimationScales,
} from './motion';

test('parseSystemAnimationScales reads all three Android settings without changing their values', () => {
  assert.deepEqual(
    parseSystemAnimationScales('{"animator":0.5,"window":2,"transition":1.5}'),
    { animator: 0.5, window: 2, transition: 1.5 },
  );
});

test('parseSystemAnimationScales preserves zero as the Android animations-off setting', () => {
  assert.deepEqual(
    parseSystemAnimationScales({ animator: 0, window: 0, transition: 0 }),
    { animator: 0, window: 0, transition: 0 },
  );
});

test('parseSystemAnimationScales safely defaults malformed or missing values to 1x', () => {
  assert.deepEqual(parseSystemAnimationScales('{invalid'), DEFAULT_SYSTEM_ANIMATION_SCALES);
  assert.deepEqual(parseSystemAnimationScales(null), DEFAULT_SYSTEM_ANIMATION_SCALES);
  assert.deepEqual(
    parseSystemAnimationScales({ animator: 0.5 }),
    { animator: 0.5, window: 1, transition: 1 },
  );
});

test('parseSystemAnimationScales rejects non-finite and negative values and caps extreme scales', () => {
  assert.deepEqual(
    parseSystemAnimationScales({ animator: Number.NaN, window: -1, transition: 99 }),
    { animator: 1, window: 0, transition: 10 },
  );
});

test('applySystemAnimationScales writes the native values to CSS custom properties', () => {
  const values = new Map<string, string>();
  const result = applySystemAnimationScales(
    { animator: 0.5, window: 0, transition: 2 },
    { setProperty: (name, value) => values.set(name, value) },
  );

  assert.deepEqual(result, { animator: 0.5, window: 0, transition: 2 });
  assert.equal(values.get('--cs-motion-animator-scale'), '0.5');
  assert.equal(values.get('--cs-motion-window-scale'), '0');
  assert.equal(values.get('--cs-motion-transition-scale'), '2');
});
