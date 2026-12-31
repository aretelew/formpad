'use client';

// The list of a legal page's sections, with a bar beside the one being read
// that glides from one to the next.

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** Where a section jumped to lands: LegalPage's --legal-header and 2rem. */
const LANDS_AT = 96;

export default function SectionNav({ title, sections }: { title: string; sections: { id: string; title: string }[] }) {
  const [active, setActive] = useState(sections[0].id);
  const [bar, setBar] = useState<{ top: number; height: number } | null>(null);
  /** The section last jumped to, until the page scrolls away from its end. */
  const picked = useRef<string | null>(null);
  const activeLink = useRef<HTMLAnchorElement>(null);

  // The section being read: the last to have reached a line near the top, just
  // under where a jump lands at least. At the page's end some are too short to
  // reach it: then it's the one jumped to, or else the last.
  useEffect(() => {
    let frame = 0;
    function update() {
      const line = Math.max(LANDS_AT + 1, Math.min(window.innerHeight * 0.28, 240));
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const reached = sections.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line);
      if (!atEnd) picked.current = null;
      setActive(picked.current ?? (atEnd ? sections : reached).at(-1)?.id ?? sections[0].id);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [sections]);

  useEffect(() => {
    const link = activeLink.current;
    const list = link?.closest('ol');
    if (!link || !list) return;
    const observer = new ResizeObserver(() => {
      const { top, height } = link.getBoundingClientRect();
      setBar({ top: top - list.getBoundingClientRect().top, height });
    });
    observer.observe(list);
    observer.observe(link);
    return () => observer.disconnect();
  }, [active]);

  return (
    <nav aria-label={`${title} sections`}>
      <p className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">On this page</p>
      <ol className="relative mt-4 space-y-2 border-l border-border pl-4">
        {bar && (
          <span aria-hidden style={{ height: bar.height, transform: `translateY(${bar.top}px)` }}
            className="pointer-events-none absolute top-0 -left-px w-0.5 bg-primary transition-[transform,height] duration-300 ease-out motion-reduce:transition-none" />
        )}
        {sections.map(({ id, title: name }) => (
          <li key={id}>
            <a ref={id === active ? activeLink : undefined} href={`#${id}`} onClick={() => { picked.current = id; setActive(id); }} aria-current={id === active ? 'location' : undefined}
              className={cn('block rounded-sm text-sm leading-5 underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
                id === active ? 'text-foreground' : 'text-muted-foreground')}>
              {name}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
