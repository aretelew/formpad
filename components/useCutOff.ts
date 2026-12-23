'use client';

import { useLayoutEffect, useState } from 'react';

/** Fades one line of text out at its right end. */
export const FADE_OUT = '[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]';

/** Whether an element's text goes on past its right end, so that only text
 *  that's cut off fades out: one that scrolls doesn't once scrolled to the
 *  end. Give `ref` to the element; `content` is what it shows. */
export function useCutOff<T extends HTMLElement>(content: unknown) {
  // State, not a ref object: measured again if another element takes its place.
  const [el, ref] = useState<T | null>(null);
  const [cutOff, setCutOff] = useState(false);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setCutOff(el.scrollWidth - el.scrollLeft - el.clientWidth >= 1);
    measure();
    // Its place narrowing or widening can cut it off too.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, [el, content]);
  return { ref, cutOff };
}
