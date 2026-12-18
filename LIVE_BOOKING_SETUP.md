# Summit Club live booking setup

Both Roscaire and Finn accept check-in from Monday 4 January 2027. The starting nightly prices for two guests are £250 winter, £360 standard and £420 peak. An additional guest costs £25 per night and the minimum stay is two nights. The owner confirmed certification and approved the booking terms and privacy notice on 18 December 2026.

This package adds production booking at `book.summitclub.co`. It includes the owner controls for one-use codes and a fixed cleaning and laundry contribution. The existing private booking Worker at `test.summitclub.co` remains the place for Stripe test cards. Its reservations, pricing overrides and promo codes are separate from production. The production database starts from the approved January settings. LOCALS gives 10% off accommodation and guest supplements for a stay checking out by 15 March 2027, matching the printed card.

## Deploy and check the production site

1. Unzip the package. Upload the included files and folders to the root of `temperinglimited-glitch/summitclub-site` on `main` in one commit. Keep the existing Cloudflare Pages project and test Worker. This package builds `dist/public`, `dist/test` and `dist/live`.
2. In Cloudflare Workers & Pages, create a separate Worker named `summitclub-booking-live` from the same GitHub repository. Use Node 24, the build command `npm run build:cloudflare` and deploy command `npx wrangler deploy --config wrangler.live.jsonc`. If using the authenticated Wrangler command line, run the same two commands from the repository root. Check that the custom domain is `book.summitclub.co`, the SQLite Durable Object was created and neither preview addresses nor the workers.dev address are enabled.
3. In Cloudflare Zero Trust, create one self-hosted application for the production owner paths on `book.summitclub.co`: `/admin`, `/admin.html`, `/api/access`, `/api/admin` and `/api/admin/*`. Use the one-time PIN and allow `summit.club.ni@gmail.com`. Set `ACCESS_TEAM_DOMAIN` and the new application's `ACCESS_AUD` on the production Worker. The guest pages and Stripe webhook are public paths. The Worker verifies the owner token itself on owner routes and verifies Stripe's signature on webhook requests.
4. Configure the production Worker secrets and variables below. Open the production dashboard with the owner email and review the rates, first check-in and calendar blocks. Approve any changes there. Record a recovery bookmark using the owner dashboard and verify access to Cloudflare recovery. Test database records and pending messages should be left in the test environment.
5. On the existing private test site, complete a Stripe test checkout and verify confirmation, email and availability. Test the £95 invitation, fully hosted stay and LOCALS on the matching code revision. Use your own email addresses for test invitations. A confirmed booking should remove the occupied lodge nights from availability.
6. On the production Worker set `BOOKINGS_OPEN=on` after the setup checks pass. Before promoting the site, confirm that a private browser can open the booking form without an Access PIN. Check a controlled paid booking with an authorised card, confirm the signed webhook and guest email, and verify the booking in the owner dashboard. Handle any refund in Stripe before cancelling the test booking in the owner dashboard.
7. For the existing Cloudflare Pages project, add the production build variable `SUMMIT_LINK_LIVE_BOOKING=on` and redeploy its `main` build. Open `summitclub.co` in a private window, click Check dates and confirm it opens the January calendar on `book.summitclub.co`. Test the QR code you are giving guests. Create real private invitations in the production owner dashboard.

## Production secrets and variables

| Name | Type | Value |
|---|---|---|
| `ADMIN_TOKEN` | Secret | Unique strong value for this Worker, generated locally using `npm run admin-token` |
| `RECEIPT_SECRET` | Secret | A second unique strong value. Keep it stable to preserve guest registration and receipt links |
| `STRIPE_SECRET_KEY` | Secret | Stripe live key with the permissions needed to create, retrieve and expire Checkout Sessions |
| `STRIPE_WEBHOOK_SECRET` | Secret | Signing secret for the new live endpoint at `https://book.summitclub.co/api/stripe/webhook` |
| `RESEND_API_KEY` | Secret | Resend key for the verified sending domain |
| `EMAIL_FROM` | Variable | Verified sender, for example `Summit Club <bookings@summitclub.co>` if verified in Resend |
| `EMAIL_DELIVERY` | Variable | `on` when sender and credentials are configured |
| `ACCESS_TEAM_DOMAIN` | Variable | Cloudflare Access team origin, e.g. `https://YOUR-TEAM.cloudflareaccess.com` |
| `ACCESS_AUD` | Variable | Audience for the production owner Access application |
| `BOOKINGS_OPEN` | Variable | `off` during setup, `on` to take new bookings |

In Stripe live mode, subscribe the new endpoint to `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed`. Enter credentials directly into the relevant provider dashboard. Keep secrets out of the repository and chat.

Unreviewed breakfast hampers are hidden on live checkout. Set the supplier-confirmed contents and allergen information in `config/business.json` and review each option before making it available for sale.

To pause new bookings, set `BOOKINGS_OPEN=off` on the live Worker. Keep payment and email credentials in place so existing bookings can be reconciled and confirmations delivered. To remove the homepage link, turn off `SUMMIT_LINK_LIVE_BOOKING` and redeploy Pages. Keep the live database, Worker name and recovery settings in place.

## References

- https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/
- https://developers.cloudflare.com/workers/best-practices/
- https://docs.stripe.com/get-started/checklist/go-live
- https://docs.stripe.com/keys
