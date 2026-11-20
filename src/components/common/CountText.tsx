import React, { useEffect, useRef, useState } from 'react';

const BN = '০১২৩৪৫৬৭৮৯';
const toAscii = (s: string) => s.replace(/[০-৯]/g, d => String(BN.indexOf(d)));
const toBn = (s: string) => s.replace(/\d/g, d => BN[Number(d)]);
const NUM = /[\d০-৯][\d০-৯,]*(?:\.[\d০-৯]+)?/;

/** Re-writes the first number of an already formatted text ("৳ 12,34,500", "৳ ১২,৩৪,৫০০.৫০") with another value, keeping its digits, grouping and decimals. */
function withValue(text: string, v: number): string {
  const m = NUM.exec(text);
  if (!m) return text;
  const raw = m[0], bn = /[০-৯]/.test(raw), ascii = toAscii(raw);
  const decimals = (ascii.split('.')[1] || '').length;
  const comma = ascii.indexOf(',') >= 0;
  const groups = ascii.split('.')[0].split(',');
  const indian = comma && groups.length > 2 && groups[groups.length - 2].length === 2;       // 12,34,500 rather than 1,234,500
  let [int, frac] = Math.abs(v).toFixed(decimals).split('.');
  if (comma) int = indian ? int.replace(/\B(?=(\d\d)+(\d)(?!\d))/g, ',') : int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const out = frac ? `${int}.${frac}` : int;
  return text.slice(0, m.index) + (bn ? toBn(out) : out) + text.slice(m.index + raw.length);
}
const valueOf = (text: string): number | null => { const m = NUM.exec(text); return m ? Number(toAscii(m[0]).replace(/,/g, '')) : null; };

/** When each figure was last counted up (ms). Coming back within 20 s shows it at once; after that it counts again, so opening the screen feels alive. */
const revealedAt = new Map<string, number>();
const REPLAY_AFTER = 20_000;

/**
 * A formatted amount that counts up to its value.
 *  - appears: counts from zero in about 0.95 s with a long ease-out (quick at first, then it slows down and lands softly),
 *    starting just after its card has risen into place (it reads the card's own stagger delay, so the cards count one after another);
 *  - the figure changes while you watch: a 0.6 s glide from the old figure to the new one.
 * Digits are tabular (the parent uses tabular-nums) so the width never jitters. The text always ends exactly as formatted, and with
 * "reduce motion" it simply appears.
 */
export const CountText: React.FC<{ text: string; id?: string; ms?: number }> = ({ text, id, ms = 950 }) => {
  const host = useRef<HTMLSpanElement>(null);
  const first = useRef(!id || Date.now() - (revealedAt.get(id) ?? 0) > REPLAY_AFTER);
  const reduceMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // the very first frame already shows the starting figure (never the final one for a moment)
  const [shown, setShown] = useState(() => (first.current && valueOf(text) && !reduceMotion() ? withValue(text, 0) : text));
  const from = useRef<number | null>(null);
  const raf = useRef(0);
  const timer = useRef(0);
  useEffect(() => {
    const target = valueOf(text);
    if (id) revealedAt.set(id, Date.now());
    if (target === null || reduceMotion() || !Number.isFinite(target)) { setShown(text); if (target !== null) from.current = target; return; }
    let start: number, dur: number, wait = 0;
    if (from.current === null) {
      if (!first.current || target === 0) { setShown(text); from.current = target; return; }       // seen a moment ago: no motion
      start = 0; dur = ms; first.current = false;
      const card = host.current?.closest('.card-base') as HTMLElement | null;                         // wait for this card's own entrance
      const d = card ? parseFloat(getComputedStyle(card).animationDelay || '0') * (/ms$/.test(getComputedStyle(card).animationDelay) ? 1 : 1000) : 0;
      wait = 140 + (Number.isFinite(d) ? d : 0);
    } else {
      if (from.current === target) { setShown(text); return; }
      start = from.current; dur = 600;
    }
    cancelAnimationFrame(raf.current); window.clearTimeout(timer.current);
    const run = () => {
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 4);                          // ease-out (quart): fast start, long soft landing
        if (p >= 1) { setShown(text); from.current = target; return; }
        setShown(withValue(text, start + (target - start) * e));
        raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    };
    if (wait > 0) timer.current = window.setTimeout(run, wait); else run();
    return () => { cancelAnimationFrame(raf.current); window.clearTimeout(timer.current); };
  }, [text, id, ms]);
  return <span ref={host} className="num-in">{shown}</span>;
};
