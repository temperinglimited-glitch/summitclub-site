import { applyPromotion, promoCode } from './promotions.mjs';
import { Buffer } from 'node:buffer';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import pricing from '../public/assets/pricing.js';
import bookingDetails from '../public/assets/booking-details.js';
import stayCopy from '../public/assets/stay-copy.js';
import { POLICY_VERSION, TERMS_URL, PRIVACY_URL, readiness, policySnapshot, hamperInfo, hamperReady, cancellationSummary } from './policies.mjs';
import { BookingError } from './repository-core.mjs';
import { verifyStripeSignature } from './providers.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const equal = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const uuid = value => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value);
export function quoteHash(quote) { return digest(JSON.stringify(quote)); }

export function createApp({ repo, stripe, mailer, runtime, recovery = null, clock = () => Date.now() }) {
  const now = () => Math.floor(clock() / 1000);
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(clock()));
  const rates = new Map();
  let maintenancePromise = null;
  function token(id) { return createHmac('sha256', runtime.receiptSecret).update('summit-receipt:' + id).digest('base64url'); }
  function statusUrl(id) { return runtime.baseUrl + '/booking-status.html?id=' + id + '#token=' + token(id); }
  function registrationToken(id) { return createHmac('sha256', runtime.receiptSecret).update('summit-register:' + id).digest('base64url'); }
  function registrationUrl(id) { return runtime.baseUrl + '/guest-registration.html?id=' + id + '#token=' + registrationToken(id); }
  function groupToken(id) { return createHmac('sha256', runtime.receiptSecret).update('summit-register-group:' + id).digest('base64url'); }
  function groupRegistrationUrl(id) { return runtime.baseUrl + '/guest-registration.html?id=' + id + '&group=1#token=' + groupToken(id); }
  function limit(ip, group, max) {
    const key = String(ip || 'unknown') + ':' + group;
    const point = rates.get(key);
    if (!point || point.reset < now()) rates.set(key, { count: 1, reset: now() + 300 });
    else if (++point.count > max) throw new BookingError('Please wait a few minutes before trying again.', 429);
    if (rates.size > 10000) for (const [key, value] of rates) if (value.reset < now()) rates.delete(key);
  }
  async function body(request) {
    const raw = Buffer.from(await request.arrayBuffer());
    if (raw.length > 16384) throw new BookingError('Request too large.', 413);
    if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new BookingError('Use a JSON request.', 415);
    let value;
    try { value = JSON.parse(raw.toString('utf8')); } catch { throw new BookingError('Invalid request.', 400); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BookingError('Use a JSON object.', 400);
    return value;
  }
  function authenticate(request, expected) {
    if (!expected) throw new BookingError('The owner access password has not been configured.', 503);
    if (!equal(request.headers.get('authorization') || '', 'Bearer ' + expected)) throw new BookingError('Please sign in with the owner password.', 401);
  }
  function origin(request) {
    if (request.headers.get('origin') !== new URL(runtime.baseUrl).origin) throw new BookingError('This request must come from the booking website.', 403);
  }
  function findQuote(input) {
    const settings = repo.settings(), normalized = pricing.selection(settings, input, today());
    if (runtime.mode === 'live' && normalized.hamperId && !hamperReady(normalized.hamperId)) throw new BookingError('That hamper is not yet available to purchase. Please remove it or contact us.', 409);
    if (normalized.hamperId && !pricing.hamperAvailable(normalized.checkIn, clock())) throw new BookingError(pricing.hamperNotice + ' Please remove the hamper or choose a later arrival date.');
    const oneBedroomRates = repo.oneBedroomRates(normalized.checkIn, normalized.checkOut);
    const nights = pricing.nights(normalized.checkIn, normalized.checkOut);
    const candidates = settings.lodges.filter(l => normalized.lodgeId === 'any' || l.id === normalized.lodgeId)
      .filter(l => repo.available(l.id, normalized.checkIn, normalized.checkOut))
      .filter(l => normalized.bedrooms === 2 || nights.every(night => oneBedroomRates.some(r => r.lodgeId === l.id && r.night === night)))
      .map(l => pricing.quote(settings, { ...normalized, lodgeId: l.id }, { today: today(), overrides: repo.overrides(normalized.checkIn, normalized.checkOut), oneBedroomRates }))
      .sort((a, b) => a.totalPence - b.totalPence || a.lodge.id.localeCompare(b.lodge.id));
    if (!candidates.length) throw new BookingError(normalized.bedrooms === 1 ? 'The one-bedroom option is not available for every night of this stay. Choose two bedrooms or different dates.' : 'No lodge is available for the whole of that stay. Try the other lodge or different dates.', 409);
    const discounted = applyPromotion(candidates[0], input, repo, today());
    return { ...discounted, hash: quoteHash(discounted) };
  }
  async function reconcileOne(booking) {
    if (!booking.stripe_session_id || ['confirmed', 'expired', 'cancelled', 'blocked'].includes(booking.status)) return;
    let session = await stripe.retrieve(booking.stripe_session_id);
    if (session.status === 'open' && booking.expires_at <= now()) {
      try { await stripe.expire(session.id); } catch { /* A concurrent payment can complete; retrieve its definitive state. */ }
      session = await stripe.retrieve(session.id);
    }
    repo.applySession(session, now());
  }
  async function maintenance() {
    if (maintenancePromise) return maintenancePromise;
    maintenancePromise = (async () => {
      if (runtime.paymentsEnabled) for (const booking of repo.pending()) {
        try {
          if (booking.status === 'creating' && !booking.stripe_session_id && booking.expires_at > now() + 1810) {
            const session = await stripe.create(booking, runtime.baseUrl, token(booking.id));
            repo.attachSession(booking.id, session, now());
            repo.applySession(session, now());
          } else if (booking.status === 'creating' && !booking.stripe_session_id) {
            repo.recordError(booking.id, 'Checkout creation needs owner review; dates remain protected.', now());
          } else await reconcileOne(booking);
        } catch { repo.recordError(booking.id, 'Could not check payment status; dates remain reserved and will be retried.', now()); }
      }
      if (runtime.emailEnabled && mailer) for (const message of repo.messages(now())) {
        const booking = repo.get(message.booking_id);
        try { repo.sent(message.id, await mailer.send(message, booking, { registrationUrl: registrationUrl(booking.id), groupRegistrationUrl: groupRegistrationUrl(booking.id) })); }
        catch (error) { repo.messageFailed(message.id, now(), message.attempts, error.deliveryCode); }
      }
    })().finally(() => { maintenancePromise = null; });
    return maintenancePromise;
  }
  function checkoutEnabled(settings) {
    return runtime.paymentsEnabled && runtime.acceptNewBookings !== false &&
      (runtime.mode !== 'live' || settings.pricesApproved && readiness().ready);
  }
  async function checkout(input) {
    const settings = repo.settings();
    if (!checkoutEnabled(settings)) throw new BookingError('Online booking is not open yet. You can explore dates and prices.', 503);
    if (settings.termsUrl !== TERMS_URL || settings.privacyUrl !== PRIVACY_URL || settings.termsVersion !== POLICY_VERSION) throw new BookingError('Booking policy links need an owner review before checkout can open.', 503);
    const selection = pricing.selection(settings, input, today());
    const contact = bookingDetails.contact(input.contact);
    const details = bookingDetails.details(input.details, selection);
    if (input.termsAccepted !== true) throw new BookingError('Please accept the booking terms and privacy notice.');
    if (input.termsVersion !== POLICY_VERSION) throw new BookingError('The booking terms have changed. Refresh the page and read them before continuing.', 409);
    const acceptedPolicy = policySnapshot();
    if (input.policyHash !== acceptedPolicy.sha256) throw new BookingError('The booking terms have changed. Refresh the page and read them before continuing.', 409);
    if (!uuid(input.requestKey)) throw new BookingError('Please refresh the booking form and try again.');
    const code = promoCode(input.promoCode);
    const requestHash = digest(JSON.stringify({ selection, contact, details, ...(code ? { promoCode: code } : {}), termsVersion: input.termsVersion, policyHash: input.policyHash, expectedTotalPence: input.expectedTotalPence, quoteHash: input.quoteHash }));
    let booking = repo.byRequest(input.requestKey);
    if (booking) {
      if (booking.request_hash !== requestHash) throw new BookingError('Your selection has changed. Please start a new checkout.', 409);
      if (booking.status === 'confirmed') return { url: statusUrl(booking.id) };
      if (booking.status === 'checkout') {
        await reconcileOne(booking); booking = repo.get(booking.id);
        if (booking.status === 'confirmed') return { url: statusUrl(booking.id) };
        if (booking.status === 'checkout' && booking.expires_at > now()) return { url: booking.checkout_url };
      }
      if (booking.status !== 'creating' || booking.expires_at <= now() + 1810) throw new BookingError('That checkout needs an owner check. Please contact us before starting another payment.', 409);
    } else {
      const quote = findQuote({ ...selection, promoCode: code, promoEmail: contact.email });
      if (quote.totalPence > 0 && quote.totalPence < 30) throw new BookingError("The remaining balance is below Stripe’s minimum charge. Please contact Summit Club.");
      if (input.expectedTotalPence !== quote.totalPence || input.quoteHash !== quote.hash) throw new BookingError('The price or availability has changed. Refresh your quote before paying.', 409);
      const { hash, ...storedQuote } = quote;
      booking = repo.reserve({
        requestKey: input.requestKey, requestHash, quote: storedQuote,
        data: { contact, details, selection, paymentMethod: quote.totalPence === 0 ? 'complimentary' : 'stripe', paymentMode: runtime.mode, termsVersion: POLICY_VERSION, termsAcceptedAt: now(), policySnapshot: acceptedPolicy, hamperInformation: selection.hamperId ? hamperInfo(selection.hamperId) : null },
        now: now(), complimentary: quote.totalPence === 0
      });
    }
    if (booking.status === 'confirmed') return { url: statusUrl(booking.id) };
    try {
      const session = await stripe.create(booking, runtime.baseUrl, token(booking.id));
      if (session.metadata?.booking_id !== booking.id || typeof session.url !== 'string' || !session.url.startsWith('https://checkout.stripe.com/')) throw new Error('Invalid checkout response');
      repo.attachSession(booking.id, session, now());
      repo.applySession(session, now());
      return { url: repo.get(booking.id).status === 'confirmed' ? statusUrl(booking.id) : session.url };
    } catch {
      repo.recordError(booking.id, 'Checkout creation was interrupted. Retrying the same request is safe; dates remain protected.', now());
      throw new BookingError('Payment checkout could not open. Please retry this same booking; your dates are temporarily reserved.', 502);
    }
  }
  async function handle(request, context = {}) {
    try {
      const url = new URL(request.url), path = url.pathname, method = request.method;
      if (path === '/api/stripe/webhook' && method === 'POST') {
        if (!runtime.paymentsEnabled) throw new BookingError('Payments are disabled.', 503);
        const raw = Buffer.from(await request.arrayBuffer());
        if (raw.length > 1024 * 1024) throw new BookingError('Webhook too large.', 413);
        verifyStripeSignature(raw, request.headers.get('stripe-signature'), runtime.webhookSecret, now());
        let event; try { event = JSON.parse(raw); } catch { throw new BookingError('Invalid webhook payload.'); }
        if (typeof event.id !== 'string' || event.livemode !== (runtime.mode === 'live')) throw new BookingError('Unexpected payment event.');
        const supported = ['checkout.session.completed', 'checkout.session.expired', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed'];
        if (!supported.includes(event.type)) return json({ received: true });
        const id = event.data?.object?.id;
        if (typeof id !== 'string' || !id.startsWith('cs_')) throw new BookingError('Invalid checkout event.');
        const session = await stripe.retrieve(id);
        repo.applySession(session, now(), event.id);
        return json({ received: true });
      }
      limit(context.ip, 'read', 300);
      if (method !== 'GET' && method !== 'HEAD') origin(request);
      if (path.startsWith('/api/admin/')) {
        authenticate(request, runtime.adminToken);
        if (path === '/api/admin/promotions' && method === 'GET') return json({ promotions: repo.promotions() });
        if (path === '/api/admin/promotions' && method === 'POST') return json({ promotion: repo.createPromotion(await body(request), now(), today()) }, 201);
        if (/^\/api\/admin\/promotions\/[0-9a-f-]+\/disable$/.test(path) && method === 'POST') { repo.disablePromotion(path.split('/')[4]); return json({ saved: true }); }
        if (path === '/api/admin/recovery' && method === 'GET') {
          if (!recovery) return json({ available: false, message: 'Cloudflare recovery bookmarks are available only on deployed SQLite Durable Objects.' });
          return json({ available: true, bookmark: await recovery(), recordedAt: new Date(clock()).toISOString(), retentionDays: 30 });
        }
        if (path === '/api/admin/settings' && method === 'GET') {
          const settings = repo.settings(); return json({ settings, version: digest(JSON.stringify(settings)) });
        }
        if (path === '/api/admin/settings' && method === 'PUT') {
          const value = await body(request);
          if (value.version !== digest(JSON.stringify(repo.settings()))) throw new BookingError('Settings changed in another window. Refresh before saving.', 409);
          return json({ settings: repo.saveSettings(value.settings) });
        }
        if (path === '/api/admin/bookings' && method === 'GET') return json({ bookings: repo.list(), outbox: repo.outbox(), emailHealth: repo.emailHealth(), readiness: readiness(), overrides: repo.overrides(today(), pricing.addDays(today(), 1096)), oneBedroomRates: repo.oneBedroomRates(today(), pricing.addDays(today(), 1096)) });
        if (path === '/api/admin/calendar' && method === 'GET') {
          const from = url.searchParams.get('from'), to = url.searchParams.get('to'), settings = repo.settings();
          const days = pricing.nights(from, to, 62), overrides = repo.overrides(from, to), one = repo.oneBedroomRates(from, to), locks = repo.locked(from, to);
          return json({ days: days.map(night => ({ date: night, lodges: settings.lodges.map(l => ({
            lodgeId: l.id,
            twoBedroomPence: pricing.nightlyRate(settings, night, l.id, overrides),
            oneBedroomPence: one.find(r => r.lodgeId === l.id && r.night === night)?.pricePence ?? null,
            reserved: locks.some(lock => lock.lodgeId === l.id && lock.night === night)
          })) })) });
        }
        if (path === '/api/admin/blocks' && method === 'POST') {
          const value = await body(request), settings = repo.settings();
          const lodge = settings.lodges.find(l => l.id === value.lodgeId);
          if (!lodge) throw new BookingError('Choose a lodge.');
          pricing.nights(value.checkIn, value.checkOut, 366);
          const booking = repo.reserve({ quote: { lodge, selection: { checkIn: value.checkIn, checkOut: value.checkOut } }, data: { note: pricing.text(value.note || 'Owner block', 1, 200, 'block note') }, now: now(), blocked: true });
          return json({ booking }, 201);
        }
        if (path === '/api/admin/rates' && method === 'PUT') {
          const value = await body(request);
          if (value.bedrooms != null && value.bedrooms !== 2) throw new BookingError('Only two-bedroom rates can be changed.');
          repo.setOverride(value.lodgeId, value.from, value.to, value.pricePence, 2);
          return json({ saved: true });
        }
        if (/^\/api\/admin\/bookings\/[0-9a-f-]+\/cancel$/.test(path) && method === 'POST') {
          const value = await body(request);
          return json({ booking: repo.cancel(path.split('/')[4], now(), value.refundAcknowledged) });
        }
        if (/^\/api\/admin\/bookings\/[0-9a-f-]+\/recover$/.test(path) && method === 'POST') {
          if (!runtime.paymentsEnabled) throw new BookingError('Configure Stripe test or live mode first.', 503);
          const value = await body(request), id = path.split('/')[4], booking = repo.get(id);
          if (!booking || !booking.quote) throw new BookingError('Booking not found.', 404);
          if (typeof value.sessionId !== 'string' || !/^cs_[a-zA-Z0-9_]+$/.test(value.sessionId)) throw new BookingError('Enter the Checkout Session ID from Stripe.');
          let session = await stripe.retrieve(value.sessionId);
          if (session.metadata?.booking_id !== id || session.metadata?.source !== 'summit-club' || (booking.stripe_session_id && booking.stripe_session_id !== session.id)) throw new BookingError('That Stripe checkout belongs to a different booking.', 409);
          if (session.status === 'open' && value.expire === true) { await stripe.expire(session.id); session = await stripe.retrieve(session.id); }
          repo.attachSession(id, session, now()); repo.applySession(session, now());
          return json({ booking: repo.get(id) });
        }
        if (/^\/api\/admin\/bookings\/[0-9a-f-]+\/release-unresolved$/.test(path) && method === 'POST') {
          const value = await body(request);
          return json({ booking: repo.releaseUnresolved(path.split('/')[4], now(), value.noPaymentAcknowledged) });
        }
        if (path === '/api/admin/reconcile' && method === 'POST') { await maintenance(); return json({ checked: true }); }
        throw new BookingError('Not found.', 404);
      }
      if (path === '/api/config' && method === 'GET') {
        const settings = repo.settings();
        return json({ settings, today: today(), mode: runtime.mode, paymentsEnabled: checkoutEnabled(settings), policyVersion: POLICY_VERSION, policyHash: policySnapshot().sha256, cancellationSummary, hamperInformation: readiness().business.hamperInformation });
      }
      if (path === '/api/group-registration' && ['GET', 'POST'].includes(method)) {
        const id = url.searchParams.get('id');
        if (!uuid(id) || !equal(request.headers.get('authorization') || '', 'Bearer ' + groupToken(id))) throw new BookingError('Use the registration link shared by your lead guest.', 401);
        const booking = repo.get(id);
        if (!booking || booking.status !== 'confirmed') throw new BookingError('Registration is available for confirmed bookings only.', 409);
        if (today() > pricing.addDays(booking.check_out, 1)) throw new BookingError('This registration link has expired. Contact Summit Club to make a correction.', 410);
        const progress = stayCopy.progress(booking);
        if (!progress.childAgesKnown) throw new BookingError('Please contact Summit Club to record the children’s ages before completing registration.', 409);
        if (method === 'POST') {
          limit(context.ip, 'registration', 20);
          const value = await body(request), slot = value.slot;
          if (!Number.isInteger(slot) || slot < 0 || slot >= progress.required) throw new BookingError('Choose an unfilled register entry.');
          // Validate a single entry with the same rules as the lead guest form.
          const single = { quote: { selection: { adults: 1, children: 0 } }, data: {} };
          const checked = bookingDetails.registration({ guests: [value.guest], accuracyConfirmed: value.accuracyConfirmed }, single);
          repo.saveGuestRegistration(id, slot, checked.guests[0], now());
          return json({ saved: true });
        }
        const slots = Array.from({ length: progress.required }, (_, i) => i).filter(i => !booking.data.registration?.guests[i]);
        // The shared link never returns names, addresses, or document details.
        return json({ id, lodge: booking.quote.lodge.name, checkIn: booking.check_in, checkOut: booking.check_out, count: progress.required, childAgesKnown: true, slots, complete: progress.complete });
      }
      if (path === '/api/guest-registration' && ['GET', 'PUT'].includes(method)) {
        const id = url.searchParams.get('id');
        if (!uuid(id) || !equal(request.headers.get('authorization') || '', 'Bearer ' + registrationToken(id))) throw new BookingError('Use the private registration link in your confirmation email.', 401);
        const booking = repo.get(id);
        if (!booking || booking.status !== 'confirmed') throw new BookingError('Registration is available for confirmed bookings only.', 409);
        if (today() > pricing.addDays(booking.check_out, 1)) throw new BookingError('This registration link has expired. Contact Summit Club to make a correction.', 410);
        if (method === 'PUT') {
          limit(context.ip, 'registration', 20);
          const input = await body(request);
          if ((input.version || booking.data.registration && !stayCopy.progress(booking).complete) && input.version !== digest(JSON.stringify(booking.data.registration || null))) throw new BookingError('The register has changed. Refresh before saving so everyone’s details are kept.', 409);
          const value = bookingDetails.registration(input, booking);
          repo.saveRegistration(id, value, now(), JSON.stringify(booking.data.registration || null));
          return json({ saved: true });
        }
        const ages = booking.data.details?.childAges;
        const count = booking.quote.selection.adults + (ages || []).filter(age => age >= 16).length;
        return json({ id, lodge: booking.quote.lodge.name, checkIn: booking.check_in, checkOut: booking.check_out, count, childAgesKnown: !booking.quote.selection.children || Array.isArray(ages) && ages.length === booking.quote.selection.children, leadGuest: { name: booking.data.contact.name, address: booking.data.contact.address || null }, registration: booking.data.registration || null, complete: stayCopy.progress(booking).complete, version: digest(JSON.stringify(booking.data.registration || null)) });
      }
      if (path === '/api/availability' && method === 'GET') {
        const settings = repo.settings(), from = url.searchParams.get('from'), to = url.searchParams.get('to');
        const days = pricing.nights(from, to, 62), locks = repo.locked(from, to), overrides = repo.overrides(from, to);
        const bedrooms = pricing.integer(Number(url.searchParams.get('bedrooms') || '2'), 2, 2, 'bedrooms');
        const one = repo.oneBedroomRates(from, to);
        const lodgeId = url.searchParams.get('lodgeId') || 'any';
        const lodges = settings.lodges.filter(l => lodgeId === 'any' || lodgeId === l.id);
        if (!lodges.length) throw new BookingError('Choose a lodge.');
        return json({ days: days.map(night => {
          const eligible = lodges.filter(l => bedrooms === 2 || one.some(r => r.lodgeId === l.id && r.night === night));
          const available = eligible.filter(l => !locks.some(lock => lock.lodgeId === l.id && lock.night === night));
          const closed = night < today() || night < settings.openingDate || night > pricing.addDays(today(), settings.horizonDays);
          const priced = available.length ? available : eligible;
          return { date: night, available: !closed && available.length > 0, availableLodges: closed ? [] : available.map(l => l.id), basePence: priced.length ? Math.min(...priced.map(l => pricing.nightlyRate(settings, night, l.id, overrides, bedrooms, one))) : null };
        }) });
      }
      if (path === '/api/quote' && method === 'POST') { limit(context.ip, 'quote', 60); return json({ quote: findQuote(await body(request)) }); }
      if (path === '/api/checkout' && method === 'POST') { limit(context.ip, 'checkout', 12); return json(await checkout(await body(request))); }
      if (path === '/api/booking-status' && method === 'GET') {
        const id = url.searchParams.get('id');
        if (!uuid(id)) throw new BookingError('Booking not found.', 404);
        authenticate(request, token(id));
        let booking = repo.get(id);
        if (!booking || !booking.quote) throw new BookingError('Booking not found.', 404);
        if (runtime.paymentsEnabled) { try { await reconcileOne(booking); booking = repo.get(id); } catch { /* The webhook/background reconciliation remains authoritative. */ } }
        return json({
          id: booking.id, status: booking.status, quote: booking.quote,
          guestName: booking.data.contact.name, expiresAt: booking.expires_at,
          registrationProgress: stayCopy.progress(booking),
          emailStatus: repo.guestEmailStatus(booking.id),
          groupRegistrationUrl: booking.status === 'confirmed' ? groupRegistrationUrl(booking.id) : null,
          checkoutUrl: booking.status === 'checkout' && booking.expires_at > now() ? booking.checkout_url : null,
          registrationUrl: booking.status === 'confirmed' ? registrationUrl(booking.id) : null,
          mode: booking.data.paymentMode || runtime.mode
        });
      }
      throw new BookingError('Not found.', 404);
    } catch (error) {
      const status = error.status || (String(error.code || '').includes('SQLITE_BUSY') ? 503 : 500);
      return json({ error: status === 500 ? 'This step could not be completed. Please try again.' : error.message }, status);
    }
  }
  return { handle, maintenance, token, registrationToken, groupToken, findQuote };
}
