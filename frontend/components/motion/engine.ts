/** Small scroll helpers. They only ever write opacity, translate and scale, and every one returns its own cleanup. */

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
/** How far `value` is from `start` to `end`, as 0–1. */
export const progress = (value: number, start: number, end: number) => clamp((value - start) / (end - start));
export const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

export type Scrub = {
  /** The element whose position is measured. It must not be one of the moving elements. */
  track: Element;
  /** Elements that move; they get `will-change` only while the track is near the screen. */
  targets: (HTMLElement | SVGElement)[];
  update: (rect: DOMRect, viewport: number) => void;
};

/** Runs every scrub from one shared frame: all measuring first, then all writing, so the layout never thrashes. */
export function scrubOnScroll(scrubs: Scrub[]) {
  const active = new Set<Scrub>();
  let frame = 0;
  const render = () => {
    frame = 0;
    const viewport = window.innerHeight;
    const measured = [...active].map(scrub => [scrub, scrub.track.getBoundingClientRect()] as const);
    for (const [scrub, rect] of measured) scrub.update(rect, viewport);
  };
  const schedule = () => { frame ||= requestAnimationFrame(render); };
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting, boundingClientRect } of entries) {
      for (const scrub of scrubs) {
        if (scrub.track !== target) continue;
        if (isIntersecting) active.add(scrub); else active.delete(scrub);
        for (const element of scrub.targets) element.style.willChange = isIntersecting ? 'transform, opacity' : '';
        // Settles on the right end state when a section is skipped past in one jump.
        scrub.update(boundingClientRect, window.innerHeight);
      }
    }
  }, { rootMargin: '15% 0px' });
  new Set(scrubs.map(scrub => scrub.track)).forEach(track => observer.observe(track));
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    for (const element of scrubs.flatMap(scrub => scrub.targets)) {
      for (const property of ['translate', 'scale', 'opacity', 'will-change']) element.style.removeProperty(property);
    }
  };
}

type RevealOptions = { duration: number; stagger: number; distance: number; easing: string };

/**
 * Fades elements up once, the first time they enter the screen. Only elements still below the fold are hidden,
 * and only by this script, so nothing is missing without JavaScript. `seen` survives re-runs, so nothing plays twice.
 */
export function revealOnScroll(elements: Element[], seen: WeakSet<Element>, options: RevealOptions) {
  const waiting = elements.filter(element => {
    if (seen.has(element)) return false;
    if (element.getBoundingClientRect().top >= window.innerHeight) return true;
    seen.add(element);
    return false;
  });
  const observer = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach(({ target }, index) => {
      observer.unobserve(target);
      seen.add(target);
      target.removeAttribute('data-reveal-waiting');
      target.animate(
        [{ opacity: 0, transform: `translateY(${options.distance}px)` }, { opacity: 1, transform: 'none' }],
        { duration: options.duration, delay: Math.min(index, 6) * options.stagger, easing: options.easing, fill: 'backwards' },
      );
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  for (const element of waiting) { element.setAttribute('data-reveal-waiting', ''); observer.observe(element); }
  return () => {
    observer.disconnect();
    for (const element of waiting) element.removeAttribute('data-reveal-waiting');
  };
}
