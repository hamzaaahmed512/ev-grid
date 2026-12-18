# EV Grid driver demo — step list

Video: `ev-grid-driver-demo.webm` (1280×720, about 4 min 50 s). Each step also appears as an on-screen caption.

1. **Landing page**: the public EV Grid site, then a scroll through driver features, how it works and pricing.
2. **Public station discovery**: searching "Lahore" from the hero opens the public Find chargers page, with live availability, price and the map. No account is needed.
3. **Sign in**: the driver signs in with the seeded demo driver test account (`driver1`, from `scripts/lib/demo-config.mjs`).
4. **Driver portal overview**: upcoming bookings, shortcuts and top-rated locations.
5. **Find a station**: the connector filter is set to CCS2 to match the car, then a search for "DHA" narrows the list to EV Grid DHA Power Hub.
6. **Station details**: power, price, connectors and tariffs, and reviews.
7. **Book a slot**: in "Book this location", the car (BYD Atto 3 · CCS2) and a compatible port are picked automatically. The start is set to tomorrow at 3:00 pm and the duration to 60 min, with an estimated cost. Then the reservation is confirmed.
8. **My bookings**: the live charging session, upcoming and past tabs, and the new DHA Power Hub booking under Upcoming.
9. **My vehicles (My Car)**: the primary car with its battery, max charge rate, plug type and charge-time estimate, plus the other saved vehicles.
10. **Ratings & reviews**: completed sessions waiting for a review, and the driver's own reviews with Edit, Delete and station replies.
