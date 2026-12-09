/**
 * Pure helpers for Covers mode history (COV-01), canvas pointer gesture
 * dead-zone / change detection (COV-02), and safe Blob URL reclamation (COV-03).
 */

export const CANVAS_GESTURE_DEADZONE_PX = 3;
export const TOUCH_TAP_MAX_DIST_PX = 8;
export const TOUCH_TAP_MAX_DURATION_MS = 380;
export const TOUCH_SCROLL_DELTA_TOLERANCE_PX = 2;

export interface ScrollOffsetSnapshot {
  node: Element | Window;
  top: number;
  left: number;
}

export function isTouchOrPenPointerType(pointerType: string | undefined | null): boolean {
  return pointerType === 'touch' || pointerType === 'pen';
}

export function shouldTreatCanvasTouchAsScrollBrowse(
  pointerType: string | undefined | null,
  touchCanvasEditActive: boolean
): boolean {
  return isTouchOrPenPointerType(pointerType) && !touchCanvasEditActive;
}

export function isDeliberateTouchTap(
  dxCssPx: number,
  dyCssPx: number,
  durationMs: number,
  scrolled: boolean
): boolean {
  if (scrolled) return false;
  if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > TOUCH_TAP_MAX_DURATION_MS) {
    return false;
  }
  return Math.hypot(dxCssPx, dyCssPx) <= TOUCH_TAP_MAX_DIST_PX;
}

export function shouldSuppressCardClickAfterScroll(
  dxCssPx: number,
  dyCssPx: number,
  scrolled: boolean
): boolean {
  return scrolled || Math.hypot(dxCssPx, dyCssPx) > TOUCH_TAP_MAX_DIST_PX;
}

export function captureElementScrollOffsets(el: Element | null): ScrollOffsetSnapshot[] {
  const snapshots: ScrollOffsetSnapshot[] = [];
  if (typeof window !== 'undefined') {
    snapshots.push({
      node: window,
      top: window.scrollY || window.pageYOffset || 0,
      left: window.scrollX || window.pageXOffset || 0,
    });
  }
  let cur: Element | null = el?.parentElement ?? null;
  while (cur) {
    if (cur.scrollHeight > cur.clientHeight + 1 || cur.scrollWidth > cur.clientWidth + 1) {
      snapshots.push({
        node: cur,
        top: cur.scrollTop,
        left: cur.scrollLeft,
      });
    }
    cur = cur.parentElement;
  }
  return snapshots;
}

export function hasScrollOffsetsMoved(
  snapshots: readonly ScrollOffsetSnapshot[],
  tolerancePx = TOUCH_SCROLL_DELTA_TOLERANCE_PX
): boolean {
  for (const snap of snapshots) {
    const curTop =
      typeof window !== 'undefined' && snap.node === window
        ? window.scrollY || window.pageYOffset || 0
        : (snap.node as Element).scrollTop;
    const curLeft =
      typeof window !== 'undefined' && snap.node === window
        ? window.scrollX || window.pageXOffset || 0
        : (snap.node as Element).scrollLeft;
    if (
      Math.abs(curTop - snap.top) >= tolerancePx ||
      Math.abs(curLeft - snap.left) >= tolerancePx
    ) {
      return true;
    }
  }
  return false;
}

export interface CoverTextRef {
  id: string;
  title: string;
  subtitle: string;
}

/**
 * Returns true if any matching cover item has a title or subtitle that differs
 * from the active history head snapshot.
 */
export function hasUncommittedCoverText(
  headItems: readonly CoverTextRef[] | null | undefined,
  currentItems: readonly CoverTextRef[],
  onlyId?: string
): boolean {
  if (!headItems || headItems.length === 0 || currentItems.length === 0) {
    return false;
  }
  const headById = new Map<string, CoverTextRef>();
  for (const h of headItems) {
    headById.set(h.id, h);
  }
  for (const cur of currentItems) {
    if (onlyId !== undefined && cur.id !== onlyId) continue;
    const head = headById.get(cur.id);
    if (!head) continue;
    if (cur.title !== head.title || cur.subtitle !== head.subtitle) {
      return true;
    }
  }
  return false;
}

export type CanvasGestureMode = 'none' | 'pan' | 'text' | 'liquid' | 'pinch' | 'pinch-liquid';

export interface CanvasGestureSnapshot {
  mode: CanvasGestureMode;
  origOffsetX: number;
  origOffsetY: number;
  origZoom: number;
  lastOffsetX: number;
  lastOffsetY: number;
  lastZoom: number;
  origTextX: number;
  origTextY: number;
  lastTextX: number;
  lastTextY: number;
  origLiquidX: number;
  origLiquidY: number;
  origLiquidScale: number;
  lastLiquidX: number;
  lastLiquidY: number;
  lastLiquidScale: number;
}

export function exceedsDragDeadzone(
  dxCssPx: number,
  dyCssPx: number,
  threshold = CANVAS_GESTURE_DEADZONE_PX
): boolean {
  return Math.hypot(dxCssPx, dyCssPx) >= threshold;
}

export function exceedsPinchDeadzone(
  currentDist: number,
  startDist: number,
  threshold = CANVAS_GESTURE_DEADZONE_PX
): boolean {
  return Math.abs(currentDist - startDist) >= threshold;
}

/**
 * Returns true only when the finalized gesture produced a net change compared
 * to the values captured at pointerdown (handles drag-and-return-to-origin and
 * combined 1-finger pan -> 2-finger pinch sequences).
 */
export function hasCanvasGestureChanged(g: CanvasGestureSnapshot): boolean {
  if (g.mode === 'text') {
    return g.lastTextX !== g.origTextX || g.lastTextY !== g.origTextY;
  }
  if (g.mode === 'liquid' || g.mode === 'pinch-liquid') {
    return (
      g.lastLiquidX !== g.origLiquidX ||
      g.lastLiquidY !== g.origLiquidY ||
      g.lastLiquidScale !== g.origLiquidScale
    );
  }
  if (g.mode === 'pan' || g.mode === 'pinch') {
    return (
      g.lastOffsetX !== g.origOffsetX ||
      g.lastOffsetY !== g.origOffsetY ||
      g.lastZoom !== g.origZoom
    );
  }
  return false;
}

export interface CoverBlobUrlItem {
  objectUrl?: string | null;
  liquidLayer?: { objectUrl?: string | null } | null;
}

function addItemBlobUrls(target: Set<string>, items: readonly CoverBlobUrlItem[]): void {
  for (const it of items) {
    if (it.objectUrl && it.objectUrl.startsWith('blob:')) {
      target.add(it.objectUrl);
    }
    const liquidUrl = it.liquidLayer?.objectUrl;
    if (liquidUrl && liquidUrl.startsWith('blob:')) {
      target.add(liquidUrl);
    }
  }
}

/**
 * Returns a deduplicated list of `blob:` URLs (both primary cover images and
 * 3D `liquidLayer` images) from dropped history snapshots that are no longer
 * referenced by `activeItems` or any remaining Undo/Redo history snapshot.
 */
export function collectRevocableBlobUrls(
  droppedItemsLists: readonly (readonly CoverBlobUrlItem[])[],
  remainingItemsLists: readonly (readonly CoverBlobUrlItem[])[],
  activeItems: readonly CoverBlobUrlItem[]
): string[] {
  if (!droppedItemsLists.length) return [];

  const candidates = new Set<string>();
  for (const list of droppedItemsLists) {
    addItemBlobUrls(candidates, list);
  }
  if (!candidates.size) return [];

  const inUse = new Set<string>();
  addItemBlobUrls(inUse, activeItems);
  for (const list of remainingItemsLists) {
    addItemBlobUrls(inUse, list);
  }

  const revocable: string[] = [];
  for (const url of candidates) {
    if (!inUse.has(url)) {
      revocable.push(url);
    }
  }
  return revocable;
}
