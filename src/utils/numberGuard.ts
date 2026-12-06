/**
 * Stops the browser's number boxes from changing a typed amount by themselves.
 *
 * In Chromium a focused <input type="number"> changes its value by 1 for every notch of the mouse wheel turned over it (so a typed
 * 2000 quietly becomes 1998 while the page is being scrolled), and by 1 for every ArrowUp / ArrowDown. In a fund ledger that is a way to
 * record a wrong amount without noticing. This guard, installed once for the whole app:
 *   - takes focus away from a number box when the wheel is turned over it, so the page scrolls and the value stays as typed;
 *   - ignores ArrowUp / ArrowDown inside money boxes (the "money-input" class used by MoneyInput).
 * Typing, pasting and the keyboard in every other way are untouched.
 */
export function installNumberGuard(doc: Document = document): () => void {
  const onWheel = (e: Event) => {
    const el = e.target;
    if (el instanceof HTMLInputElement && el.type === 'number' && doc.activeElement === el) el.blur();
  };
  const onKey = (e: KeyboardEvent) => {
    const el = e.target;
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && el instanceof HTMLInputElement && el.type === 'number' && el.classList.contains('money-input')) e.preventDefault();
  };
  doc.addEventListener('wheel', onWheel, { passive: true, capture: true });
  doc.addEventListener('keydown', onKey, true);
  return () => { doc.removeEventListener('wheel', onWheel, true); doc.removeEventListener('keydown', onKey, true); };
}
