'use client';

import { useEffect } from 'react';
import { motionConfig } from './config';

/** Glides mouse and trackpad scrolling with Lenis. Touch screens keep their own scrolling and never download it. */
export default function SmoothScroll() {
  useEffect(() => {
    if (!motionConfig.smoothScroll.enabled) return;
    const allowed = window.matchMedia('(min-width: 768px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let lenis: { destroy: () => void } | undefined;
    let run = 0;
    const start = async () => {
      const current = ++run;
      lenis?.destroy();
      lenis = undefined;
      if (!allowed.matches) return;
      const { default: Lenis } = await import('lenis').catch(() => ({ default: null }));
      if (!Lenis || current !== run) return;
      lenis = new Lenis({
        autoRaf: true,
        lerp: motionConfig.smoothScroll.lerp,
        allowNestedScroll: true,
        // Leave scrolling to the browser while a menu or dialog is open.
        prevent: () => document.body.style.overflow === 'hidden' || !!document.querySelector('dialog[open]'),
      });
    };
    void start();
    allowed.addEventListener('change', start);
    return () => {
      run++;
      allowed.removeEventListener('change', start);
      lenis?.destroy();
    };
  }, []);
  return null;
}
