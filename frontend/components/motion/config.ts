import type { CSSProperties } from 'react';

/* ════════════════════════════════════════════════════════════════
   MOTION CONFIG: tweak the home page animations here.
   Set any `enabled` to false to switch off just that animation;
   the section then falls back to its normal, static layout.
   Times are in milliseconds, distances in pixels.
   ════════════════════════════════════════════════════════════════ */
export const motionConfig = {
  /** 1. Headline and image fade in and scale up on load. */
  hero: { enabled: true, duration: 1200, stagger: 90, fromScale: 0.95, easing: 'cubic-bezier(.16, 1, .3, 1)' },
  /** 2. "How it works" stays pinned while its steps change. `screensPerStep` = how long each step lasts, in screen heights. */
  pinnedSteps: { enabled: true, screensPerStep: 0.8 },
  /** 3. Scroll-linked zoom and drift. `strength` 0 = still, 1 = default, 2 = double. */
  parallax: { enabled: true, strength: 1 },
  /** 4. Headings, paragraphs and cards fade up once. */
  reveal: { enabled: true, duration: 900, stagger: 100, distance: 40, easing: 'cubic-bezier(.16, 1, .3, 1)' },
  /** 5. Statement headings light up word by word. start/end = where the heading sits on screen (1 = bottom, 0 = top). */
  highlight: { enabled: true, dimOpacity: 0.22, start: 0.88, end: 0.48 },
  /** 6. Cards lift on hover, and the artwork inside grows slightly. */
  cardHover: { enabled: true, duration: 450, lift: 6, imageScale: 1.05 },
  /** 8. Lenis smooth scrolling (mouse and trackpad only). Lower `lerp` = softer, slower glide. */
  smoothScroll: { enabled: true, lerp: 0.12 },
};

/** Scroll-linked effects only run here; smaller screens keep the simple fade-ups. Keep in step with motion.module.css. */
export const SCRUB_QUERY = '(min-width: 768px) and (min-height: 420px) and (prefers-reduced-motion: no-preference) and (scripting: enabled)';
export const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

const { hero, cardHover, pinnedSteps } = motionConfig;

/** Hands the values above to motion.module.css. Spread onto the page's root element. */
export const motionRootProps = {
  'data-hero-motion': hero.enabled || undefined,
  'data-card-motion': cardHover.enabled || undefined,
  style: {
    '--hero-duration': `${hero.duration}ms`,
    '--hero-stagger': `${hero.stagger}ms`,
    '--hero-scale': hero.fromScale,
    '--hero-ease': hero.easing,
    '--card-duration': `${cardHover.duration}ms`,
    '--card-lift': `${-cardHover.lift}px`,
    '--card-image-scale': cardHover.imageScale,
    '--pin-screens': pinnedSteps.screensPerStep,
  } as CSSProperties,
};
