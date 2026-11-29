# EV Grid interface refresh

The public site, onboarding and all four account portals use a shared forest-green and mint visual system with the existing EV Grid logo and locally hosted Manrope font. `frontend/app/experience.css` owns the common spacing, typography, surfaces, controls, tables, feedback and responsive refinements.

`PortalFrame` supplies the consistent desktop sidebar, account controls, breadcrumbs, footer and native mobile navigation dialog. Its navigation comes from `portal-navigation.ts`, with separate destinations for drivers, hosts, station operators and administrators. Profile and notifications adapt to the signed-in account. Existing Supabase role checks and database permissions remain authoritative.

The interface pass covers:

- Public home, discovery, details, informational sections, sign-in, collaborator registration and policy pages.
- Driver overview, saved locations, garage, bookings and charging history.
- Host and station overview, locations, chargers, availability, reservations, analytics, earnings and reviews.
- Existing business station, detail, editing, booking and earnings screens.
- Admin application queue and reviews, application detail, review moderation and marketplace settings.
- Shared profile, notifications, loading, error, not-found and password recovery screens.

Bookings and history use semantic styles instead of unconfigured utility classes. Booking cancellation uses a focused native dialog. Vehicle forms and deletion confirmation trap keyboard focus, close on Escape when idle, lock background scrolling and restore focus. The mobile portal drawer uses the browser's modal focus management and returns focus to its trigger when closed.

Public navigation and sign-in actions now use shareable URLs. Password recovery requests a real Supabase reset link and returns to `/reset-password`; recovery email submission and password changes remain user actions. Missing charger measurements display an unavailable state rather than a fabricated zero.

Validation completed for this revision:

- Production build, including all 44 generated static pages and the dynamic routes.
- 69 real-account production-build checks across each portal and its related screens, including cross-portal rejection and driver booking retrieval.
- 22 additional checks for public pages, station detail/edit, partner onboarding, application review and the branded 404.
- 59 route/API/session boundary checks, 20 navigation/rendering checks, eight discovery checks and eight OAuth/recovery callback cases.
- Browser review at 1366px laptop and 390px mobile widths. Local-only fixtures exercised each portal's navigation and representative tables/forms; they were removed before the production build. The mobile drawer's Escape behavior, focus return and scroll restoration were checked.

Real-account route checks are read-only HTTP checks; they do not represent submission testing of payments, deletion, password changes or every legacy backend operation. Existing business API dependencies remain unchanged.

The local production preview uses this command sequence from the repository root:

```powershell
$env:NEXT_DIST_DIR = 'node_modules/.cache/ui-experience-build'
npm run build
npm --prefix frontend run start -- --port 3009
```

The refreshed interface has not been committed, pushed or deployed.
