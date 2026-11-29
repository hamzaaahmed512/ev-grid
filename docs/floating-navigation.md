# Floating navigation

The shared public header uses the existing EV Grid logo, local Manrope font and mint accents on a forest glass surface. Its outer 104px rail stays fixed in the document flow while the pill transitions from 72px to 64px after scrolling. The pill is capped at 1320px with a 16px top inset.

## Destinations and account state

- Home, Find Chargers and How It Works reuse the existing public sections. About and Contact remain in the footer.
- Partner options use `/collaborator/register?kind=host` and `/collaborator/register?kind=station`. My Applications appears for authenticated applicants and opens `/application-status`.
- Guest actions retain the existing login, signup and Google OAuth flow. Signed-in visitors can browse the public website without being automatically moved into a workspace.
- The profile menu derives dashboard links from granted roles and honors an authorized saved workspace preference. Profile and settings use the existing `/profile` form; bookings use `/dashboard/bookings`.
- `/api/navigation` verifies the Supabase user and explicitly scopes applications and recent events to that user, including administrators. Responses are private and uncached. A failed lookup is distinct from an empty notification history.
- Driver mobile shortcuts use existing Explore, Bookings and Profile destinations. Saved opens the existing Favorites view at `/dashboard/driver?view=saved`. Saved stations persist on the current device under an account-specific key; they do not sync across devices.

## Accessibility and responsive behavior

Disclosure buttons expose their expanded state. Hidden panels are inert; keyboard users can open desktop panels with arrow keys, move between their items and close with Escape. Focus returns to the trigger. Outside clicks dismiss panels.

The mobile drawer locks page scrolling, makes background content inert and traps focus until closed. Navigation closes the drawer. Touch controls are at least 44px. Layouts support safe-area insets and avoid horizontal overflow. Motion lasts 180–250ms and is disabled for reduced-motion preferences. The forest surface supports light and dark pages and has a solid-background fallback.

## Verification

Run `npm run test:navigation` and `npm run build`. Automated checks cover guest and role-based rendering, destination selection, mobile shortcuts, unsafe avatar URLs, saved station validation, authentication requirements, ownership filters and notification error states. Browser checks cover desktop dropdowns, guest auth entry points, partner destinations, scroll contraction, keyboard dismissal and mobile focus trapping at widths from 320px to 1440px.

Live signed-in interactions and the Google provider round trip require a real account and were not exercised by the automated checks. No new dependencies, credentials or database migration are required for this navbar.

## Phase 5 extension

Phase 5 replaces the application-only notification list with the account-scoped notification center, unread counts and read actions. See `phase-5-platform-integration.md` for its migration, privacy and provider requirements.
