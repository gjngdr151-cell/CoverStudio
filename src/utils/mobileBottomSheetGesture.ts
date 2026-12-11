/** Minimum downward pointer travel (CSS px) required to dismiss a mobile sheet. */
export const MOBILE_SHEET_DISMISS_DISTANCE = 72;

/** A sheet is dismissed only by a deliberate downward drag from its handle. */
export const shouldDismissMobileSheet = (startY: number, endY: number): boolean =>
  Number.isFinite(startY) && Number.isFinite(endY) &&
  endY - startY >= MOBILE_SHEET_DISMISS_DISTANCE;
