// Counting up ends in one place, so nothing can write to a number afterwards.
export const isCounted = (element: HTMLElement) =>
  'countupDone' in element.dataset;
export function finishCountUp(element: HTMLElement) {
  if (isCounted(element)) return;
  element.textContent = Number(element.dataset.countup).toFixed(1);
  element.dataset.countupDone = '';
  element.dispatchEvent(new Event('countup-done', { bubbles: true }));
}
