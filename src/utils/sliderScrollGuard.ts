/**
 * Universal touch/pen scroll-protection guard for all <input type="range"> controls.
 *
 * Android WebView (Chromium) fires an eager native `input` event right on `pointerdown`
 * before deciding ~8–12 px later whether a touch gesture is a vertical panel scroll.
 * This guard intercepts touch/pen gestures in capture phase, classifies direction once
 * movement exceeds `SLIDER_GESTURE_THRESHOLD_PX` (10 CSS px):
 *   - Vertical movement (or ancestor scroll) -> reverts & suppresses slider change so
 *     the panel scrolls cleanly with zero accidental value jumps or focus flashing.
 *   - Horizontal movement -> locks axis (`cs-slider-locked-x`), announces focus start
 *     via `cs-slider-focus-start`, and drives the controlled React range input smoothly.
 *   - Deliberate quick tap (<= 6 px, < 320 ms, no scroll) -> commits tapped value.
 * Desktop mouse and keyboard interactions are completely untouched and instant.
 */

export const SLIDER_GESTURE_THRESHOLD_PX = 10;
export const SLIDER_TAP_MAX_DIST_PX = 6;
export const SLIDER_TAP_MAX_DURATION_MS = 320;
export const SLIDER_SCROLL_DELTA_TOLERANCE_PX = 2;
export const SLIDER_FOCUS_START_EVENT = 'cs-slider-focus-start';
export const SLIDER_FOCUS_END_EVENT = 'cs-slider-focus-end';
export const SLIDER_LOCKED_CLASS = 'cs-slider-locked-x';

export type SliderGestureMode = 'pending' | 'scroll' | 'slide';

export interface RangeBounds {
  min: number;
  max: number;
  step: number | 'any';
  left: number;
  width: number;
  rtl?: boolean;
}

interface ScrollSnapshot {
  node: Element | Window;
  top: number;
  left: number;
}

interface ActiveTouchSlider {
  input: HTMLInputElement;
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  startValue: string;
  lastCommittedValue: string;
  maxDist: number;
  mode: SliderGestureMode;
  dispatching: boolean;
  focusAnnounced: boolean;
  scrollSnapshots: ScrollSnapshot[];
}

/**
 * Pure directional classifier for touch/pen slider gestures.
 * Slight vertical bias (`1.1`) ensures natural diagonal-vertical thumb scrolling
 * is treated as scroll rather than accidental slider dragging.
 */
export function classifySliderGesture(
  dx: number,
  dy: number,
  thresholdPx: number = SLIDER_GESTURE_THRESHOLD_PX,
): SliderGestureMode {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < thresholdPx && ay < thresholdPx) {
    return 'pending';
  }
  if (ay > ax * 1.1) {
    return 'scroll';
  }
  if (ax >= thresholdPx) {
    return 'slide';
  }
  return 'scroll';
}

function countDecimals(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const str = String(value);
  const expIdx = str.indexOf('e-');
  if (expIdx !== -1) {
    const exp = Number.parseInt(str.slice(expIdx + 2), 10);
    const mantissa = str.slice(0, expIdx);
    const dot = mantissa.indexOf('.');
    return exp + (dot === -1 ? 0 : mantissa.length - dot - 1);
  }
  const dot = str.indexOf('.');
  return dot === -1 ? 0 : str.length - dot - 1;
}

function formatNumberClean(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return '0';
  if (decimals <= 0) {
    const rounded = Math.round(value);
    return String(Object.is(rounded, -0) ? 0 : rounded);
  }
  const fixed = value.toFixed(Math.min(decimals, 8));
  const trimmed = fixed.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  return trimmed === '-0' ? '0' : trimmed;
}

/**
 * Clamp a manually entered slider value to its range and snap it to the
 * configured step without retaining floating-point artefacts.
 */
export function normalizeRangeValue(
  value: number,
  min: number,
  max: number,
  step: number | 'any' = 1,
): number {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? max : safeMin;
  if (safeMax <= safeMin) return safeMin;

  const finiteValue = Number.isFinite(value) ? value : safeMin;
  const clamped = Math.max(safeMin, Math.min(safeMax, finiteValue));
  if (step === 'any' || !Number.isFinite(step) || step <= 0) {
    return Number(formatNumberClean(clamped, 4));
  }

  const steps = Math.round((clamped - safeMin) / step);
  let snapped = safeMin + steps * step;
  if (snapped > safeMax) {
    snapped = safeMin + Math.floor((safeMax - safeMin) / step) * step;
  }
  snapped = Math.max(safeMin, Math.min(safeMax, snapped));
  const decimals = Math.max(countDecimals(step), countDecimals(safeMin));
  return Number(formatNumberClean(snapped, decimals));
}

/**
 * Pure range value calculation from a horizontal pointer coordinate and track bounds.
 */
export function computeRangeValueForBounds(bounds: RangeBounds, clientX: number): string {
  const min = Number.isFinite(bounds.min) ? bounds.min : 0;
  const max = Number.isFinite(bounds.max) ? bounds.max : 100;
  if (max <= min || bounds.width <= 0) {
    return formatNumberClean(min, countDecimals(min));
  }

  const rawRatio = (clientX - bounds.left) / bounds.width;
  const clamped = Math.max(0, Math.min(1, rawRatio));
  const ratio = bounds.rtl ? 1 - clamped : clamped;
  let value = min + ratio * (max - min);

  if (bounds.step !== 'any' && Number.isFinite(bounds.step) && bounds.step > 0) {
    const steps = Math.round((value - min) / bounds.step);
    value = min + steps * bounds.step;
    if (value > max) {
      value = min + Math.floor((max - min) / bounds.step) * bounds.step;
    }
    value = Math.max(min, Math.min(max, value));
    const decimals = Math.max(countDecimals(bounds.step), countDecimals(min));
    return formatNumberClean(value, decimals);
  }

  value = Math.max(min, Math.min(max, value));
  return formatNumberClean(value, 4);
}

/**
 * Computes the clamped, step-snapped range string value for a DOM `<input type="range">`
 * at the given viewport `clientX` coordinate.
 */
export function computeRangeValueFromClientX(
  input: HTMLInputElement,
  clientX: number,
): string {
  const rect = input.getBoundingClientRect();
  const min = input.min !== '' ? Number(input.min) : 0;
  const max = input.max !== '' ? Number(input.max) : 100;
  const stepAttr = input.step;
  const step: number | 'any' =
    stepAttr === 'any'
      ? 'any'
      : stepAttr !== '' && Number.isFinite(Number(stepAttr)) && Number(stepAttr) > 0
        ? Number(stepAttr)
        : 1;
  const rtl =
    typeof window !== 'undefined' &&
    typeof window.getComputedStyle === 'function' &&
    window.getComputedStyle(input).direction === 'rtl';

  return computeRangeValueForBounds(
    {
      min: Number.isFinite(min) ? min : 0,
      max: Number.isFinite(max) ? max : 100,
      step,
      left: rect.left,
      width: rect.width,
      rtl,
    },
    clientX,
  );
}

function isRangeInput(target: EventTarget | null): target is HTMLInputElement {
  return (
    typeof HTMLInputElement !== 'undefined' &&
    target instanceof HTMLInputElement &&
    target.type === 'range'
  );
}

function isTouchOrPen(event: PointerEvent): boolean {
  return event.pointerType === 'touch' || event.pointerType === 'pen';
}

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (descriptor?.set) {
    descriptor.set.call(input, value);
  } else {
    input.value = value;
  }
}

function setReactTrackedValue(
  input: HTMLInputElement,
  prevValue: string,
  nextValue: string,
): void {
  setNativeInputValue(input, nextValue);
  const tracker = (input as HTMLInputElement & { _valueTracker?: { setValue: (v: string) => void } })
    ._valueTracker;
  if (tracker) {
    tracker.setValue(prevValue);
  }
}

function captureScrollSnapshots(input: HTMLInputElement): ScrollSnapshot[] {
  const snapshots: ScrollSnapshot[] = [];
  if (typeof window !== 'undefined') {
    snapshots.push({
      node: window,
      top: window.scrollY || window.pageYOffset || 0,
      left: window.scrollX || window.pageXOffset || 0,
    });
  }
  let el: Element | null = input.parentElement;
  while (el) {
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
      snapshots.push({
        node: el,
        top: el.scrollTop,
        left: el.scrollLeft,
      });
    }
    el = el.parentElement;
  }
  return snapshots;
}

function hasAncestorScrolled(snapshots: ScrollSnapshot[]): boolean {
  for (const snap of snapshots) {
    const curTop =
      snap.node === window
        ? window.scrollY || window.pageYOffset || 0
        : (snap.node as Element).scrollTop;
    const curLeft =
      snap.node === window
        ? window.scrollX || window.pageXOffset || 0
        : (snap.node as Element).scrollLeft;
    if (
      Math.abs(curTop - snap.top) >= SLIDER_SCROLL_DELTA_TOLERANCE_PX ||
      Math.abs(curLeft - snap.left) >= SLIDER_SCROLL_DELTA_TOLERANCE_PX
    ) {
      return true;
    }
  }
  return false;
}

let guardInstalled = false;

/**
 * Installs the global capture-phase scroll guard once per document lifecycle.
 * Returns a cleanup function (primarily useful for testing).
 */
export function installSliderScrollGuard(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }
  if (guardInstalled) {
    return () => {};
  }
  guardInstalled = true;

  let active: ActiveTouchSlider | null = null;

  const announceFocusStart = (state: ActiveTouchSlider) => {
    if (state.focusAnnounced) return;
    state.focusAnnounced = true;
    document.dispatchEvent(
      new CustomEvent(SLIDER_FOCUS_START_EVENT, {
        detail: { target: state.input },
      }),
    );
  };

  const announceFocusEnd = (state: ActiveTouchSlider) => {
    if (!state.focusAnnounced) return;
    state.focusAnnounced = false;
    document.dispatchEvent(
      new CustomEvent(SLIDER_FOCUS_END_EVENT, {
        detail: { target: state.input },
      }),
    );
  };

  const revertToStart = (state: ActiveTouchSlider) => {
    if (state.input.value !== state.startValue) {
      setNativeInputValue(state.input, state.startValue);
    }
  };

  const commitValue = (
    state: ActiveTouchSlider,
    nextValue: string,
    emitChange: boolean,
  ) => {
    const prevValue = state.lastCommittedValue;
    const changed = nextValue !== prevValue;
    if (!changed && !emitChange) {
      setNativeInputValue(state.input, nextValue);
      return;
    }
    state.dispatching = true;
    try {
      setReactTrackedValue(state.input, prevValue, nextValue);
      state.lastCommittedValue = nextValue;
      if (changed) {
        state.input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (emitChange) {
        state.input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } finally {
      state.dispatching = false;
    }
  };

  const finishActive = () => {
    if (!active) return;
    const prev = active;
    active = null;
    prev.input.classList.remove(SLIDER_LOCKED_CLASS);
    try {
      if (prev.input.hasPointerCapture?.(prev.pointerId)) {
        prev.input.releasePointerCapture(prev.pointerId);
      }
    } catch {
      // Ignore release errors on detached or synthetic pointers
    }
    announceFocusEnd(prev);
  };

  const transitionToScroll = (state: ActiveTouchSlider) => {
    if (state.mode === 'scroll') return;
    state.mode = 'scroll';
    state.input.classList.remove(SLIDER_LOCKED_CLASS);
    revertToStart(state);
    announceFocusEnd(state);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!isTouchOrPen(event)) return;
    if (!isRangeInput(event.target) || event.target.disabled) return;

    // Clean up any stale touch gesture so thumbs can never remain stuck.
    if (active) {
      if (active.mode !== 'slide') revertToStart(active);
      finishActive();
    }

    const input = event.target;
    const startValue = input.value;
    active = {
      input,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: event.timeStamp || performance.now(),
      startValue,
      lastCommittedValue: startValue,
      maxDist: 0,
      mode: 'pending',
      dispatching: false,
      focusAnnounced: false,
      scrollSnapshots: captureScrollSnapshots(input),
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.pointerId) return;

    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    const dist = Math.hypot(dx, dy);
    if (dist > active.maxDist) active.maxDist = dist;

    if (active.mode === 'pending') {
      if (hasAncestorScrolled(active.scrollSnapshots)) {
        transitionToScroll(active);
        return;
      }
      const decision = classifySliderGesture(dx, dy, SLIDER_GESTURE_THRESHOLD_PX);
      if (decision === 'scroll') {
        transitionToScroll(active);
        return;
      }
      if (decision === 'slide') {
        active.mode = 'slide';
        active.input.classList.add(SLIDER_LOCKED_CLASS);
        try {
          active.input.setPointerCapture?.(event.pointerId);
        } catch {
          // Synthetic pointers or detached inputs may reject capture
        }
        announceFocusStart(active);
        if (event.cancelable) event.preventDefault();
        const nextVal = computeRangeValueFromClientX(active.input, event.clientX);
        commitValue(active, nextVal, false);
      }
      return;
    }

    if (active.mode === 'slide') {
      if (event.cancelable) event.preventDefault();
      const nextVal = computeRangeValueFromClientX(active.input, event.clientX);
      commitValue(active, nextVal, false);
      return;
    }

    // mode === 'scroll'
    revertToStart(active);
  };

  const onTouchMove = (event: TouchEvent) => {
    // Only block default touch scrolling AFTER horizontal slider drag is locked.
    if (active?.mode === 'slide' && event.cancelable) {
      event.preventDefault();
    }
  };

  const onInputOrChange = (event: Event) => {
    if (!active || event.target !== active.input || active.dispatching) return;
    if (active.mode === 'pending' || active.mode === 'scroll') {
      event.stopImmediatePropagation();
      revertToStart(active);
      return;
    }
    // While actively sliding, our pointermove handler owns commits so native
    // Chromium jump events cannot fight the thumb position.
    event.stopImmediatePropagation();
    if (active.input.value !== active.lastCommittedValue) {
      setNativeInputValue(active.input, active.lastCommittedValue);
    }
  };

  const onScroll = () => {
    if (!active || active.mode !== 'pending') return;
    if (hasAncestorScrolled(active.scrollSnapshots)) {
      transitionToScroll(active);
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.pointerId) return;
    const state = active;
    const now = event.timeStamp || performance.now();
    const duration = Math.max(0, now - state.startTime);

    if (state.mode === 'pending') {
      const isDeliberateTap =
        state.maxDist <= SLIDER_TAP_MAX_DIST_PX &&
        duration < SLIDER_TAP_MAX_DURATION_MS &&
        !hasAncestorScrolled(state.scrollSnapshots);
      if (isDeliberateTap) {
        const tappedVal = computeRangeValueFromClientX(state.input, event.clientX);
        commitValue(state, tappedVal, tappedVal !== state.startValue);
      } else {
        revertToStart(state);
      }
    } else if (state.mode === 'slide') {
      const finalVal = computeRangeValueFromClientX(state.input, event.clientX);
      commitValue(state, finalVal, finalVal !== state.startValue);
    } else {
      revertToStart(state);
    }

    finishActive();
  };

  const onPointerAbort = (event: Event) => {
    if (!active) return;
    if (event instanceof PointerEvent && event.pointerId !== active.pointerId) return;
    const state = active;
    if (state.mode === 'slide') {
      if (state.lastCommittedValue !== state.startValue) {
        commitValue(state, state.lastCommittedValue, true);
      }
    } else {
      revertToStart(state);
    }
    finishActive();
  };

  const onWindowBlur = () => {
    if (!active) return;
    if (active.mode !== 'slide') {
      revertToStart(active);
    }
    finishActive();
  };

  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('pointermove', onPointerMove, true);
  document.addEventListener('pointerup', onPointerUp, true);
  document.addEventListener('pointercancel', onPointerAbort, true);
  document.addEventListener('input', onInputOrChange, true);
  document.addEventListener('change', onInputOrChange, true);
  document.addEventListener('scroll', onScroll, true);
  document.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
  window.addEventListener('blur', onWindowBlur);

  return () => {
    finishActive();
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('pointermove', onPointerMove, true);
    document.removeEventListener('pointerup', onPointerUp, true);
    document.removeEventListener('pointercancel', onPointerAbort, true);
    document.removeEventListener('input', onInputOrChange, true);
    document.removeEventListener('change', onInputOrChange, true);
    document.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('touchmove', onTouchMove, true);
    window.removeEventListener('blur', onWindowBlur);
    guardInstalled = false;
  };
}
