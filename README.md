# Summit Club — complete website source

Consolidated 16 November 2026. Start with **START_HERE_UPLOAD.txt**.
This is a full source upload, not a patch: all website images, public pages,
booking and owner pages, server code, Cloudflare Worker, settings, build scripts
and tests are included.

The public brochure is built to `dist/public`. Private booking testing is built
to `dist/test` and served by the existing `summitclub-booking-test` Worker.
Existing private testing and public "Bookings opening soon" behaviour remain.
This pack does not open live booking or configure a new hosting service.

## Current contents

- Full street address and Google Maps link in the footer; the old
  "Directions sent when you book" line has been removed.

- The three public seasonal pricing cards have been removed. Date-specific
  booking prices still come from the existing pricing rules.

- Named identical lodges only; bedroom-count selector hidden and fixed to two,
  with the underlying one-bedroom implementation retained for later use.
- Two bedrooms in each lodge, each with its own en-suite shower room.
- Small breakfast hamper for two £30; large for four £45, charged per hamper.
  The short ingredient lists, selected quantity, quote, Stripe amount and
  confirmations use the same stored booking details. Minimum 48 hours' notice
  before the 3pm Northern Ireland check-in, accounting for UK clock changes.
- Tea, coffee, cooking oil, salt and pepper remain standard essentials.
  No named hamper supplier is promised; supplier/allergen live-readiness gates
  remain in place.
- Branded personalised confirmation page and guest email, with the supplied
  company story, stay address, dates, guests, beds and optional breakfast.
  Test bookings are identified; unconfirmed/review/cancelled states remain distinct.
- Exact accepted booking terms and privacy snapshot attached to confirmations.
- Guest register, real missing-entry count, a separate private submission link
  for group members, and the clean thank-you panel after successful submission.
  Registration data already saved by another guest is preserved.
- Corrected blue-sky living-room view in `public/images/living-room-hills.jpg`.
- Owner company details, terms/privacy pages and existing admin tools.
- Existing Stripe Checkout migration fix: payment methods are managed by Stripe
  Dashboard; the obsolete creation parameter is absent.

## Local commands

Use Node.js 24 (at least 24.13).

```
npm test
npm run build:cloudflare
```

The app has no third-party runtime dependencies. Builds regenerate `dist`.
The package contains 80 passing automated tests. Tests simulate payment/email
providers; no real payment, booking or email was made while assembling this pack.

## Still to do separately

- Upload and deploy this pack; preparation does not change the hosted website.
- Send arrival directions and door codes manually two days before arrival.
  Automatic pre-arrival messaging is not implemented. Send promptly for late bookings.
- Supply Catrióna and Jonny's own local recommendation for the optional "Our tip"
  email section; that section is omitted until then.
- Ensure hello@summitclub.co reaches a monitored inbox. Guest confirmation replies
  point there. This source upload cannot create mailboxes or change forwarding.
- Complete existing pricing, supplier/allergen and legal/privacy readiness checks
  before the separate live-booking launch. The private Worker still refuses live mode.

Sent emails show registration progress at sending time; their text cannot update
inside an existing email. Reopening/focusing the booking page retrieves current
progress. A booked name/address alone is not a completed guest-register entry.
Shared group links remain behind the existing Cloudflare Access test restrictions.

## Source provenance

- GitHub main: `c9700033b2e8124c1a63c0431826464b50790d0a`.
- Latest confirmation ZIP: `Summit_Club_Confirmation_Update.zip`, prepared 14 Nov.
- Revised living-room photo: the image generated in this conversation on 14 Nov.
- The earlier local source was compared against GitHub main; its other implemented
  booking/breakfast changes were already represented there. Five local regression
  tests were retained and updated for the new confirmation wording.
- `FULL_PACK_MANIFEST.json` records SHA-256 checksums for the upload files.

No API keys, private tokens, production data, databases, backups or account login
credentials are included. `.env.example` and `.dev.vars.example` are placeholders.
