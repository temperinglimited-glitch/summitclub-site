import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, selection, guestFields } from './helpers.mjs';
import { StripeGateway, bookingEmailContent } from '../server/providers.mjs';

async function invitation(f, extra = {}) {
  const result = await f.call('/api/admin/promotions', { method: 'POST', auth: f.runtime.adminToken, value: { email: 'guest@example.com', maxNights: 2, bookBy: '2027-03-25', checkoutBy: '2027-03-26', ...extra } });
  assert.equal(result.status, 201); return result.body.promotion;
}
async function offer(f, code, extra = {}, email = 'guest@example.com') {
  const input = selection(extra), response = await f.call('/api/quote', { method: 'POST', value: { ...input, promoCode: code, promoEmail: email } });
  return { input, response };
}
function checkout(quote, code, extra = {}) {
  return { ...quote.selection, ...guestFields(quote.selection), promoCode: code, requestKey: randomUUID(), quoteHash: quote.hash, expectedTotalPence: quote.totalPence, termsAccepted: true, ...extra };
}

test('LOCALS discounts accommodation and guest supplements only, once, in integer pennies', async t => {
  const f = fixture(t), { response } = await offer(f, ' locals ', { adults: 2, children: 3, sofaBed: true, hamperId: 'breakfast-family', hamperQuantity: 1 });
  assert.equal(response.status, 200); const q = response.body.quote;
  assert.equal(q.promotion.percent, 10); assert.equal(q.discountPence, 6500);
  assert.equal(q.totalPence, 66000); assert.equal(q.sofaBedPence, 3000); assert.equal(q.hamperPence, 4500);
  assert.equal(q.accommodationNetPence, 45000); assert.equal(q.guestSupplementNetPence, 13500);
  f.repo.setOverride('lodge-two', '2026-12-10', '2026-12-12', 101);
  const rounded = (await offer(f, 'LOCALS', { lodgeId: 'lodge-two' })).response.body.quote;
  assert.equal(rounded.discountPence, 20); assert.equal(rounded.totalPence, 182);
});

test('LOCALS permits checkout on 26 March and refuses any stay crossing Easter, invalid codes and stacking', async t => {
  const f = fixture(t);
  assert.equal((await offer(f, 'LOCALS', { checkIn: '2027-03-24', checkOut: '2027-03-26' })).response.status, 200);
  for (const dates of [{ checkIn: '2027-03-25', checkOut: '2027-03-27' }, { checkIn: '2027-03-26', checkOut: '2027-03-28' }]) assert.equal((await offer(f, 'LOCALS', dates)).response.status, 400);
  for (const code of ['UNKNOWN', 'LOCALS,FREE', ['LOCALS'], { code: 'LOCALS' }]) assert.equal((await offer(f, code)).response.status, 400);
});

test('public discount is recomputed at checkout; tampered totals and changed codes cannot reserve or undercharge', async t => {
  const f = fixture(t), q = (await offer(f, 'LOCALS')).response.body.quote;
  for (const value of [checkout(q, 'LOCALS', { expectedTotalPence: 0 }), checkout(q, 'LOCALS', { quoteHash: 'forged' }), checkout(q, ''), checkout(q, 'UNKNOWN')]) assert.notEqual((await f.call('/api/checkout', { method: 'POST', value })).status, 200);
  assert.equal(f.repo.list().length, 0); assert.equal(f.stripe.creates, 0);
  const value = checkout(q, 'locals'); assert.equal((await f.call('/api/checkout', { method: 'POST', value })).status, 200);
  const b = f.repo.list()[0]; assert.equal(f.stripe.sessions.get(b.stripe_session_id).amount_total, q.totalPence);
  assert.equal((await f.call('/api/checkout', { method: 'POST', value: { ...value, promoCode: '' } })).status, 409);
});

test('private invitations require owner access, email match, deadline and maximum nights; raw codes are never listed', async t => {
  const f = fixture(t);
  assert.equal((await f.call('/api/admin/promotions', { method: 'POST', value: {} })).status, 401);
  const p = await invitation(f);
  assert.match(p.code, /^SCG-[0-9A-F]{32}$/);
  assert.equal((await offer(f, p.code, {}, 'wrong@example.com')).response.status, 400);
  assert.equal((await offer(f, p.code, {}, '')).response.status, 400);
  assert.equal((await offer(f, p.code, { checkOut: '2026-12-13' })).response.status, 400);
  assert.equal((await offer(f, p.code, { checkIn: '2027-03-25', checkOut: '2027-03-27' })).response.status, 400);
  const list = (await f.call('/api/admin/promotions', { auth: f.runtime.adminToken })).body;
  assert.ok(!JSON.stringify(list).includes(p.code)); assert.ok(!JSON.stringify(list).includes('code_hash'));
  assert.ok(!JSON.stringify((await f.call('/api/config')).body).includes(p.code));
  const expiring = await invitation(f, { bookBy: '2026-11-09' }); f.advance(86400);
  assert.equal((await offer(f, expiring.code)).response.status, 400);
});

test('zero-balance private booking atomically reserves dates and queues confirmations without calling Stripe; retries are idempotent', async t => {
  const f = fixture(t), p = await invitation(f), q = (await offer(f, p.code)).response.body.quote;
  assert.equal(q.totalPence, 0); const value = checkout(q, p.code);
  const first = await f.call('/api/checkout', { method: 'POST', value }); assert.equal(first.status, 200); assert.match(first.body.url, /booking-status/);
  assert.equal((await f.call('/api/checkout', { method: 'POST', value })).status, 200);
  const b = f.repo.list()[0]; assert.equal(b.status, 'confirmed'); assert.equal(b.data.paymentMethod, 'complimentary'); assert.equal(b.stripe_session_id, null);
  assert.equal(f.stripe.creates, 0); assert.equal(f.repo.outbox().length, 2); assert.equal(f.repo.locked(b.check_in, b.check_out).length, 2);
  assert.equal((await offer(f, p.code, { lodgeId: 'lodge-two' })).response.status, 400);
  const content = bookingEmailContent({ kind: 'guest' }, b, 'owner@example.com');
  assert.match(content.text, /no payment required/); assert.match(content.text, /100% accommodation/); assert.ok(!content.text.includes(p.code));
  assert.equal((await f.call('/api/guest-registration?id=' + b.id, { auth: f.app.registrationToken(b.id) })).status, 200);
});

test('terms and assigned email remain mandatory even when the private quote is free', async t => {
  const f = fixture(t), p = await invitation(f), q = (await offer(f, p.code)).response.body.quote;
  const value = checkout(q, p.code);
  assert.equal((await f.call('/api/checkout', { method: 'POST', value: { ...value, termsAccepted: false } })).status, 400);
  assert.equal((await f.call('/api/checkout', { method: 'POST', value: { ...value, contact: { ...value.contact, email: 'other@example.com' } } })).status, 400);
  assert.equal(f.repo.list().length, 0);
});

test('two competing lodges cannot redeem one private invitation, and the losing reservation is rolled back', async t => {
  const f = fixture(t), p = await invitation(f), q1 = (await offer(f, p.code)).response.body.quote, q2 = (await offer(f, p.code, { lodgeId: 'lodge-two' })).response.body.quote;
  const results = await Promise.all([f.call('/api/checkout', { method: 'POST', value: checkout(q1, p.code) }), f.call('/api/checkout', { method: 'POST', value: checkout(q2, p.code) })]);
  assert.equal(results.filter(r => r.status === 200).length, 1); assert.equal(f.repo.list().length, 1); assert.equal(f.repo.locked('2026-12-10', '2026-12-12').length, 2);
  assert.equal(f.repo.promotions().filter(p => p.booking_id).length, 1);
});

test('extras remain payable with 100% accommodation discount and Stripe line items add up to that balance', async t => {
  const f = fixture(t), p = await invitation(f), q = (await offer(f, p.code, { hamperId: 'breakfast-family', hamperQuantity: 1 })).response.body.quote;
  assert.equal(q.totalPence, 4500);
  assert.equal((await f.call('/api/checkout', { method: 'POST', value: checkout(q, p.code) })).status, 200);
  const b = f.repo.list()[0]; assert.equal(b.status, 'checkout'); assert.equal(b.data.paymentMethod, 'stripe');
  let fields;
  await new StripeGateway('rk_test_fake', async (_, options) => { fields = options.body; return new Response('{"id":"fake"}'); }).create(b, f.runtime.baseUrl, 'fake-token');
  assert.equal([...fields].filter(([k]) => k.endsWith('[unit_amount]')).reduce((sum, [,v]) => sum + Number(v), 0), 4500);
  assert.match(fields.get('line_items[0][price_data][product_data][name]'), /breakfast/);
  f.stripe.paid(b.stripe_session_id); await f.webhook(b.stripe_session_id); assert.equal(f.repo.get(b.id).status, 'confirmed');
});

test('discounted paid sessions require the net amount; expired unpaid sessions return the invitation, confirmed cancellations do not', async t => {
  const f = fixture(t), p = await invitation(f), q = (await offer(f, p.code, { hamperId: 'breakfast-two', hamperQuantity: 1 })).response.body.quote;
  await f.call('/api/checkout', { method: 'POST', value: checkout(q, p.code) }); const b = f.repo.list()[0];
  f.advance(3700); await f.app.maintenance(); assert.equal(f.repo.get(b.id).status, 'expired');
  const retry = (await offer(f, p.code)).response; assert.equal(retry.status, 200);
  await f.call('/api/checkout', { method: 'POST', value: checkout(retry.body.quote, p.code) }); const free = f.repo.list().find(b => b.status === 'confirmed');
  assert.equal((await f.call('/api/admin/bookings/' + free.id + '/cancel', { method: 'POST', auth: f.runtime.adminToken, value: {} })).status, 200);
  assert.equal((await offer(f, p.code)).response.status, 400);
});

test('owner disabling a private invitation prevents a new reservation', async t => {
  const f = fixture(t), p = await invitation(f);
  assert.equal((await f.call('/api/admin/promotions/' + p.id + '/disable', { method: 'POST', auth: f.runtime.adminToken, value: {} })).status, 200);
  assert.equal((await offer(f, p.code)).response.status, 400); assert.equal(f.repo.list().length, 0);
});

test('a discounted booking is never confirmed against an undiscounted Stripe amount', async t => {
  const f = fixture(t), q = (await offer(f, 'LOCALS')).response.body.quote;
  await f.call('/api/checkout', { method: 'POST', value: checkout(q, 'LOCALS') }); const b = f.repo.list()[0];
  const session = f.stripe.sessions.get(b.stripe_session_id); Object.assign(session, { status: 'complete', payment_status: 'paid', amount_total: q.subtotalPence });
  await f.webhook(b.stripe_session_id); assert.equal(f.repo.get(b.id).status, 'review'); assert.equal(f.repo.outbox().filter(m => m.kind === 'guest').length, 0);
});

test('owner release of an unresolved unpaid reservation returns the held private code after provider expiry', async t => {
  const f = fixture(t), p = await invitation(f), q = (await offer(f, p.code, { hamperId: 'breakfast-two', hamperQuantity: 1 })).response.body.quote;
  f.stripe.failCreate = 1;
  const response = await f.call('/api/checkout', { method: 'POST', value: checkout(q, p.code) }); assert.equal(response.status, 502);
  const b = f.repo.list()[0]; await f.stripe.expire(f.stripe.ids.get(b.id)); f.advance(4000);
  const release = await f.call('/api/admin/bookings/' + b.id + '/release-unresolved', { method: 'POST', auth: f.runtime.adminToken, value: { noPaymentAcknowledged: true } });
  assert.equal(release.status, 200); assert.equal((await offer(f, p.code)).response.status, 200);
});

test('private stay with £95 cleaning and laundry charges that contribution once plus optional hampers', async t => {
  const f = fixture(t);
  const p = await invitation(f, { cleaningFeePence: 9500, includeSofaBed: true, bookBy: '2027-03-10', checkoutBy: '2027-03-12' });
  assert.equal(p.cleaningFeePence, 9500);
  const guestParty = { adults: 2, children: 3, sofaBed: true };
  const withoutHamper = (await offer(f, p.code, guestParty)).response.body.quote;
  assert.equal(withoutHamper.totalPence, 9500);
  assert.equal(withoutHamper.accommodationNetPence, 0);
  assert.equal(withoutHamper.guestSupplementNetPence, 0);
  assert.equal(withoutHamper.sofaBedPence, 0);
  const dates = { checkIn: '2027-03-10', checkOut: '2027-03-12' };
  const quote = (await offer(f, p.code, { ...dates, ...guestParty, hamperId: 'breakfast-family', hamperQuantity: 2 })).response.body.quote;
  assert.equal(quote.totalPence, 18500);
  assert.equal(quote.subtotalPence - quote.discountPence, quote.totalPence);
  assert.equal(quote.cleaningFeePence, 9500);
  assert.equal((await offer(f, p.code, { checkIn: '2027-03-11', checkOut: '2027-03-13' })).response.status, 400);
  const started = await f.call('/api/checkout', { method: 'POST', value: checkout(quote, p.code) });
  assert.equal(started.status, 200);
  const booking = f.repo.list()[0];
  let fields;
  await new StripeGateway('rk_test_fake', async (_, options) => {
    fields = options.body;
    return new Response('{"id":"fake"}');
  }).create(booking, f.runtime.baseUrl, 'fake-token');
  assert.equal(fields.get('line_items[0][price_data][product_data][name]'), 'Cleaning and laundry contribution');
  assert.equal(fields.get('line_items[0][price_data][unit_amount]'), '9500');
  assert.equal(fields.get('line_items[1][price_data][unit_amount]'), '9000');
  assert.equal(fields.get('line_items[2][price_data][unit_amount]'), null);
  f.stripe.paid(booking.stripe_session_id);
  await f.webhook(booking.stripe_session_id);
  assert.equal(f.repo.get(booking.id).status, 'confirmed');
  assert.match(bookingEmailContent({ kind: 'guest' }, booking, 'owner@example.com').text, /Cleaning and laundry contribution: £95/);
  assert.equal((await offer(f, p.code, { ...dates, lodgeId: 'lodge-two' })).response.status, 400);
});

test('fully hosted stay includes the optional sofa bed and leaves only a selected hamper payable', async t => {
  const f = fixture(t);
  const p = await invitation(f, { includeSofaBed: true });
  const guestParty = { adults: 2, children: 3, sofaBed: true };
  const quoteWithHamper = (await offer(f, p.code, { ...guestParty, hamperId: 'breakfast-two', hamperQuantity: 1 })).response.body.quote;
  assert.equal(quoteWithHamper.totalPence, 3000);
  const quote = (await offer(f, p.code, guestParty)).response.body.quote;
  assert.equal(quote.totalPence, 0);
  assert.equal(quote.selection.sofaBed, true);
  assert.equal((await f.call('/api/checkout', { method: 'POST', value: checkout(quote, p.code) })).status, 200);
  assert.equal(f.repo.list()[0].status, 'confirmed');
  assert.equal(f.stripe.creates, 0);
  assert.equal((await offer(f, p.code, { lodgeId: 'lodge-two' })).response.status, 400);
});
