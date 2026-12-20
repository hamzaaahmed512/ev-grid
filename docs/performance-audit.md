# EV Grid mobile performance audit

## Measurement scope

The deployed URL returned the maintenance page (`Coming back soon | EV Grid`) during this audit. Its timings are not app Core Web Vitals. Google PageSpeed Insights returned HTTP 429. Headless Lighthouse against the live URL returned `NO_FCP`; a local production run captured resources but returned `NO_NAVSTART`, so Lighthouse timing metrics and score are unavailable. The local run used a production build with maintenance mode disabled.

| Metric | Before | After | Scope |
| --- | ---: | ---: | --- |
| Lighthouse mobile Performance | unavailable | unavailable | Browser trace failed |
| LCP | unavailable | unavailable | Browser trace failed |
| INP | unavailable | unavailable | Requires interaction or field data |
| CLS | unavailable | unavailable | Browser trace failed |
| TBT | unavailable | unavailable | Browser trace failed |
| TTFB | 0.58–1.81 s | unavailable | Live maintenance page, four requests from this machine |
| Requests | 56 | unavailable | Local production mobile resource capture |
| Total transfer | 1,007,842 B | unavailable | Local production mobile resource capture |
| JavaScript | 277,247 B, 29 requests | unavailable | Local production mobile resource capture |
| CSS | 80,924 B, 7 requests | unavailable | Local production mobile resource capture |
| Images | 528,056 B, 7 requests | unavailable | Local production mobile resource capture |
| Fonts | 63,278 B, 2 requests | unavailable | Local production mobile resource capture |
| First-load JS, `/` | 207 kB | unavailable | Next.js production build output |
| First-load JS, workspace | 238 kB | unavailable | Next.js production build output |

The two offscreen video backgrounds alone transferred 479,604 B: `/ev-grid-charging.webp` (328,067 B) and `/ev-grid-forecourt.webp` (151,537 B). The optimized hero image transferred 38,775 B. The app had no third-party requests in the captured run.

## Ranked bottlenecks

1. Offscreen video background images consume almost half the captured transfer.
2. Initial JavaScript is 277 kB across 29 requests.
3. Seven CSS files transfer 81 kB, with many global styles loaded on every route.
4. The homepage is dynamically rendered, limiting static CDN delivery.
5. Two fonts transfer 63 kB and were both preloaded.
6. Public station data arrives after client hydration.
7. The shared `App` entry contains both public and driver portal code.
8. Homepage motion code runs after hydration.
9. Workspace routes report 238 kB first-load JavaScript.
10. Map code is already lazy, but all markers are rendered when the map opens; this matters as the catalog grows.

## Changes made

- Removed the two offscreen CSS background image requests. Video posters now load when their sections approach the viewport; video playback still waits until visible.
- Removed the second font preload. Both fonts remain self-hosted with `font-display: swap`.
- Deferred station details and map booking dialog code until opened.
- Limited the first discovery list render to 20 cards, with a control to reveal more. Map selection reveals a card beyond the first 20 when needed.
- Added a service worker cache for static assets and a network-first cache for the public station catalog. Offline cached availability is visibly labeled as potentially stale; booking remains server-validated.

Existing optimizations retained: responsive Next images for the hero, dynamic Leaflet loading when the map enters the viewport, a 30-second public catalog cache, and short-lived portal workspace query caching.

## Verification and limits

TypeScript checking, service-worker JavaScript syntax checking, and `git diff --check` pass. A production rebuild and repeat Lighthouse run are pending because automatic approval review for spawning Next.js build workers hit a usage limit. The deployed app is in maintenance mode, so live search, map, booking, authentication, marketplace, and Core Web Vitals cannot be verified from the public URL. No claim of a 90+ Lighthouse score or Core Web Vitals targets is made.
