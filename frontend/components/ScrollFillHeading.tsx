'use client';

import { useEffect, useRef, type CSSProperties } from 'react';

export default function ScrollFillHeading({ text }: { text: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const words = text.split(' ');

  useEffect(() => {
    const element = heading.current;
    if (!element) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;

    const update = () => {
      frame = 0;
      if (motion.matches) {
        element.style.removeProperty('--scroll-fill-progress');
        return;
      }

      const bounds = element.getBoundingClientRect();
      const start = window.innerHeight * 0.86;
      const end = window.innerHeight * 0.38 - bounds.height * 0.45;
      const progress = Math.max(0, Math.min(1, (start - bounds.top) / (start - end)));
      element.style.setProperty('--scroll-fill-progress', String(progress * words.length));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    motion.addEventListener('change', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      motion.removeEventListener('change', schedule);
    };
  }, [words.length]);

  return <h2 ref={heading} className="gs-scroll-fill">
    {words.map((word, index) => (
      <span key={index} style={{ '--scroll-fill-word': index } as CSSProperties}>
        {word}{index < words.length - 1 ? ' ' : ''}
      </span>
    ))}
  </h2>;
}
