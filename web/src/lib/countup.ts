export const COUNT_MS = 1400;
// The number to show part of the way (0 to 1) through a count from zero.
export const countAt = (target: number, progress: number, decimals = 1) =>
  (target * (1 - Math.pow(1 - progress, 3))).toFixed(decimals);

// Counting up ends in one place, so nothing can write to a number afterwards.
export const isCounted = (element: HTMLElement) =>
  'countupDone' in element.dataset;
export function finishCountUp(element: HTMLElement) {
  if (isCounted(element)) return;
  element.textContent = Number(element.dataset.countup).toFixed(1);
  element.dataset.countupDone = '';
  element.dispatchEvent(new Event('countup-done', { bubbles: true }));
}
