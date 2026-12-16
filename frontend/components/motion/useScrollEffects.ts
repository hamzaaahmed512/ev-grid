'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { motionConfig, REDUCED_QUERY, SCRUB_QUERY } from './config';
import { clamp, mix, progress, revealOnScroll, scrubOnScroll, type Scrub } from './engine';

type Movable = HTMLElement | SVGElement;
const all = (root: Element, selector: string) => Array.from(root.querySelectorAll<Movable>(selector));

/**
 * Brings a page to life from attributes in its markup:
 *   data-reveal             fade this element up
 *   data-reveal-group       fade each direct child up, one after another
 *   data-highlight          word-by-word heading (see HighlightText)
 *   data-parallax-hero      hero: data-layer="image | front | copy" inside it
 *   data-parallax-film      wrapper of a video banner: the banner grows in and its video drifts
 *   data-pin-steps          pinned section: data-step, data-step-screen, data-step-bar, data-step-fill inside it
 * `content` should change whenever the page swaps or loads content, so new elements are picked up.
 */
export function useScrollEffects(root: RefObject<HTMLElement | null>, content: string) {
  const seen = useRef(new WeakSet<Element>());

  useEffect(() => {
    const page = root.current;
    if (!page || !('IntersectionObserver' in window)) return;
    const reduced = window.matchMedia(REDUCED_QUERY);
    const wide = window.matchMedia(SCRUB_QUERY);
    let cleanups: (() => void)[] = [];
    const stop = () => { cleanups.forEach(cleanup => cleanup()); cleanups = []; };

    const start = () => {
      stop();
      if (reduced.matches) return;
      const scrub = wide.matches;
      if (motionConfig.reveal.enabled) {
        const targets = all(page, '[data-reveal], [data-reveal-group] > *').filter(element => !scrub
          // These are already driven by the scroll position on larger screens.
          || !(element.closest('[data-pin-steps]') || motionConfig.highlight.enabled && element.matches('[data-highlight]')));
        cleanups.push(revealOnScroll(targets, seen.current, motionConfig.reveal));
      }
      if (scrub) cleanups.push(scrubOnScroll([
        ...(motionConfig.parallax.enabled ? [...heroScrubs(page), ...filmScrubs(page)] : []),
        ...(motionConfig.highlight.enabled ? highlightScrubs(page) : []),
        ...stepScrubs(page),
      ]));
    };

    start();
    reduced.addEventListener('change', start);
    wide.addEventListener('change', start);
    return () => {
      stop();
      reduced.removeEventListener('change', start);
      wide.removeEventListener('change', start);
    };
  }, [root, content]);
}

/** As the hero leaves: the photo zooms slowly behind, the floating cards move ahead, the text drifts back and fades. */
function heroScrubs(page: Element): Scrub[] {
  const { strength } = motionConfig.parallax;
  return all(page, '[data-parallax-hero]').map(track => {
    const images = all(track, '[data-layer="image"] img'), fronts = all(track, '[data-layer="front"]'), copies = all(track, '[data-layer="copy"]');
    return {
      track,
      targets: [...images, ...fronts, ...copies],
      update: rect => {
        const gone = clamp(-rect.top / rect.height);
        for (const image of images) image.style.scale = String(1 + 0.16 * gone * strength);
        for (const front of fronts) front.style.translate = `0 ${-70 * gone * strength}px`;
        for (const copy of copies) {
          copy.style.translate = `0 ${60 * gone * strength}px`;
          copy.style.opacity = String(1 - 0.8 * progress(gone, 0.35, 0.9));
        }
      },
    };
  });
}

/** A video banner grows to full size as it arrives, while its video drifts more slowly than the page. */
function filmScrubs(page: Element): Scrub[] {
  const { strength } = motionConfig.parallax;
  return all(page, '[data-parallax-film]').flatMap(track => {
    const banner = track.firstElementChild as HTMLElement | null;
    if (!banner) return [];
    const videos = all(banner, 'video');
    return [{
      track,
      targets: [banner, ...videos],
      update: (rect, viewport) => {
        banner.style.scale = String(mix(1 - 0.08 * strength, 1, progress(viewport - rect.top, 0, viewport * 0.65)));
        const through = progress(viewport - rect.top, 0, viewport + rect.height);
        for (const video of videos) {
          video.style.scale = String(1 + 0.16 * strength);
          video.style.translate = `0 ${mix(-7, 7, through) * strength}%`;
        }
      },
    }];
  });
}

/** Words go from dim to full strength one after another. */
function highlightScrubs(page: Element): Scrub[] {
  const { dimOpacity, start, end } = motionConfig.highlight;
  return all(page, '[data-highlight]').map(track => {
    const words = all(track, '[data-word]');
    return {
      track,
      targets: words,
      update: (rect, viewport) => {
        const lit = progress(rect.top, viewport * start, viewport * end) * (words.length + 1);
        words.forEach((word, index) => { word.style.opacity = String(mix(dimOpacity, 1, clamp((lit - index) / 2))); });
      },
    };
  });
}

/** The section stays put while scrolling swaps the step text and the phone screen. */
function stepScrubs(page: Element): Scrub[] {
  return all(page, '[data-pin-steps]').map(track => {
    const steps = all(track, '[data-step]'), screens = all(track, '[data-step-screen]');
    const bars = all(track, '[data-step-bar]'), fills = all(track, '[data-step-fill]');
    const last = steps.length - 1;
    const show = (element: Movable | undefined, index: number, position: number, travel: number) => {
      if (!element) return;
      // One step is fully gone before the next arrives, so their words never overlap.
      const arrive = index === 0 ? 1 : progress(position, index, index + 0.22);
      const leave = index === last ? 0 : progress(position, index + 0.78, index + 1);
      element.style.opacity = String(arrive * (1 - leave));
      element.style.translate = `0 ${(1 - arrive) * travel - leave * travel}px`;
    };
    return {
      track,
      targets: [...steps, ...screens, ...bars, ...fills],
      update: (rect, viewport) => {
        const position = clamp(-rect.top / Math.max(1, rect.height - viewport)) * steps.length;
        steps.forEach((step, index) => show(step, index, position, 36));
        screens.forEach((screen, index) => show(screen, index, position, 60));
        bars.forEach((bar, index) => { bar.style.scale = `${clamp(position - index)} 1`; });
        fills.forEach((fill, index) => { fill.style.scale = `1 ${mix(0.12, 1, progress(position, index + 0.1, index + 0.75))}`; });
      },
    };
  });
}
