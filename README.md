# Summit Club — complete website source, 9 December 2026

Start with START_HERE_UPLOAD.txt. This full pack supersedes the earlier November
packs and adds promotional codes. See PROMO_CODES_GUIDE.md for the agreed LOCALS
rules and the owner controls for single-use complimentary stays.

Use Node 24. Run `npm test` and `npm run build:cloudflare`.
The build emits the public brochure in dist/public and the private booking
application in dist/test. The existing private Worker and booking storage are retained.

92 automated tests pass. Browser checks used synthetic bookings and simulated
Stripe/email providers. No hosted deployment or actual provider transaction was made.
The checked source baseline is bb74cd4c83af9fad7cc18fd66414a11b6ad294f9.
FULL_PACK_MANIFEST.json records the checksums for every upload file.
