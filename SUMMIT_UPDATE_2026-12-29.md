# Summit Club pricing and policy update

## Upload

1. Extract the ZIP. Upload the included folders and file to the root of
   https://github.com/temperinglimited-glitch/summitclub-site on main.
   Preserve paths such as public/assets/booking.js and server/app.mjs.
   Commit all files together. This is an incremental update to the existing
   repository. Keep all other files and images.
2. Check the Cloudflare Pages build and both booking Worker deployments
   (summitclub-booking-test and summitclub-booking-live). The build command
   is npm run build:cloudflare. The Worker deploy commands are
   npx wrangler deploy --config wrangler.test.jsonc and
   npx wrangler deploy --config wrangler.live.jsonc respectively.
   If connected builds do not deploy the Workers automatically, use the
   existing Worker build/deploy setup. Pages alone does not update booking
   prices or checkout.
3. Keep existing Worker names, Durable Objects, secrets, Access policies and
   environment variables. No new credentials or settings are required.
   Keep SUMMIT_LINK_LIVE_BOOKING and booking/email switches at their
   existing values. No images are included in this update.
4. After deployment, open the private test booking form. Compare quotes for
   two and four guests on the same dates. They should match. For two adults
   and three children, select the sofa bed and check that it adds £30 once
   per booking. Check the calendar note, FAQs, footer and policy links.
   Repeat the display and quote checks on the live site before accepting
   further bookings. Existing confirmed bookings retain their agreed totals.

## Policy and data protection

The terms and privacy notice are version 2026-12-29. The standard internal
policy links and known prior versions are migrated in the booking database.
Custom policy links or unknown versions are left for owner review. New
checkout requires the current managed policy links and version. Existing
booking snapshots are preserved.

The sentence about confirming provider contracts remains in the notice.
Published provider terms are available, but account acceptance, the Google
account type and the applicable transfer assessment have not been verified.
Before removing that sentence, record the applicable agreements and
transfer safeguards for the company, including any required assessment.

- Stripe: https://stripe.com/gb/legal/dpa and https://stripe.com/gb/legal/dta
- Cloudflare: https://www.cloudflare.com/cloudflare-customer-dpa/
- Resend: https://resend.com/legal/dpa
- Google Workspace: https://knowledge.workspace.google.com/admin/compliance/privacy-compliance-and-records-for-google-workspace-and-cloud-identity
- Google Fonts: https://fonts.googleblog.com/2022/11/your-privacy-and-google-fonts.html
- ICO transfer guidance: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/appropriate-safeguards/what-are-standard-data-protection-clauses-the-uk-idta-and-the-addendum/

Review the revised legal wording and actual provider arrangements before
publishing. Do not put keys or customer records in GitHub.
