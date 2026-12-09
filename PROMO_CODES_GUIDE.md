# Promotional codes — 9 December 2026

## LOCALS: the Burren Walk offer

Guests enter **LOCALS** in the booking form and press **Apply code**.

- 10% off the nightly accommodation price and additional-guest supplements.
- The **stay** must finish by **Good Friday, 26 March 2027**. Departure on 26 March
  is allowed; an Easter-weekend night is not discounted. This is a stay-date offer,
  not an offer to book a summer stay before Easter.
- Breakfast hampers and the children's sofa-bed extra remain at their normal prices.
- Existing minimum stays, occupancy, availability and hamper notice still apply.
- Codes are case-insensitive; they cannot be combined. An invalid or ineligible
  code must be removed or corrected before checkout can continue.
- The displayed saving, final total, Stripe charge, booking page and emails use
  the server's saved quote. No changes to existing reservations or past charges.

Suggested factual wording for the handout: "10% off accommodation with LOCALS.
For stays checking out by 26 March 2027. Extras excluded. Subject to availability
and minimum stay. Book direct at summitclub.co."

LOCALS is built into the website server. You do not need to create a Stripe
coupon, change API permissions, or add a promotion in Stripe Dashboard.

## Private complimentary stays

Open your existing **owner screen → Promotional codes & complimentary stays**.

1. Enter the invited guest's email address.
2. Choose the maximum number of nights (defaults to two; existing minimum stays apply).
3. Choose the last date they can book and the last date they can check out.
   The displayed starting dates are 25/26 March 2027; change them for each invitation.
4. Click **Create single-use code**.
5. Copy the new code and privately give it to that guest. It is shown only once.
   The guest must enter the same email in Your details, enter the code and press Apply.

A private code gives **100% off accommodation and guest supplements** within its
limits. It does not cover breakfast or sofa-bed extras. If those are selected,
Stripe takes the remaining balance. If there is no remaining balance, the button
says **Confirm complimentary stay**: it reserves the dates, confirms the booking,
queues the usual guest/owner confirmations and provides the guest-register link,
without collecting card details or creating a Stripe payment.

Each invitation can reserve only one booking. A pending paid checkout holds the
code while Stripe may still collect payment. A definitively expired unpaid
checkout releases it. A confirmed booking uses it even if later cancelled;
create a new invitation if you want to offer another stay. An unused code can
be disabled from the owner screen. Never print a free-stay code on the public cards.

Private codes are generated securely by the server and only a hash is stored.
Owner listings show the email, deadlines, maximum nights, availability and a
masked reference. No working free-stay codes are included in this download.

## Upload and test

This is a full source pack. See START_HERE_UPLOAD.txt. Deploy the code together;
server, form and confirmation files must use the same revision. The new database
tables are created automatically in the existing booking database; existing
records are retained. Worker identity, storage key, migrations and secrets stay
unchanged. Do not delete/recreate the Worker or change accounts.

After deploying in your existing private test environment:

- Apply LOCALS to two nights before Easter; accommodation should reduce by 10%.
- Add a hamper; its charge should stay unchanged.
- Try a stay crossing into Easter weekend; LOCALS should be rejected.
- Create a two-night private code for your tester's email.
- Confirm a stay without extras; it should require no card or payment.
- Check the confirmation, owner booking, date availability and guest register.
- Try the same private code again; it should be unavailable.
- Test another private invitation with a hamper; only the extras should be payable.

The private site still requires authorised Cloudflare Access tester emails.
This update does not open live booking or change the existing live-readiness gates.
Directions/door-code emails remain manual, and the optional personal tip is still pending.

## Validation and scope

92 automated tests pass, including date boundaries, integer rounding, server
recalculation, tampered totals, email restrictions, single-use races, free-stay
confirmation, extra-only Stripe charges, retries, expiry, cancellation and revocation.
The Cloudflare public/private asset build and syntax checks pass.
Local browser checks used an in-memory database and simulated providers: LOCALS
changed £500 to £450; an owner-generated private invitation changed £500 to £0;
submitting it opened the confirmed complimentary booking and guest-register links.
No real payment, hosted booking, email or live private code was created. No
GitHub push or hosted deployment was performed.

Source baseline: GitHub main bb74cd4c83af9fad7cc18fd66414a11b6ad294f9.
Existing Stripe API version and working payment-method configuration are retained;
the code box is owned by the booking service and does not enable Stripe's own
additional Checkout promotion-code box.

Technical references:
https://docs.stripe.com/currencies#minimum-and-maximum-charge-amounts
https://docs.stripe.com/payments/checkout/fulfillment
https://www.gov.uk/bank-holidays
