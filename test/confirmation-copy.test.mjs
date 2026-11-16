import test from 'node:test';
import assert from 'node:assert/strict';
import stay from '../public/assets/stay-copy.js';
import { bookingEmailContent, EmailGateway } from '../server/providers.mjs';
import { fixture } from './helpers.mjs';
async function confirmed(t, extra = {}) {
  const f = fixture(t); await f.start(extra); let b = f.repo.list()[0];
  f.stripe.paid(b.stripe_session_id); await f.webhook(b.stripe_session_id); b = f.repo.get(b.id);
  return { f, b };
}
const guest = name => ({ name, nationality: 'Irish', address: { line1: '1 Example Street', city: 'Example Town', country: 'IE', postcode: '' }, travelDetailsRequired: false });
test('confirmation copy uses real dates, bed plan, quantity and snapshot amount without promising unselected breakfast', async t => {
  const { f, b } = await confirmed(t);
  const copy = stay.summary(b); assert.equal(copy.firstName, 'Test'); assert.match(copy.checkIn, /Thursday.*10 December 2026/); assert.match(copy.bedrooms, /bedroom one: king bed; bedroom two: twin beds/);
  const email = bookingEmailContent({ kind: 'guest' }, b, 'owner@example.com');
  assert.match(email.subject, /^\[TEST\] You’re booked in at Summit Club, 10 to 12 December$/);
  assert.match(email.text, /No breakfast hamper selected/); assert.ok(!email.text.includes('breakfast ingredients will be in the fridge'));
  const live = structuredClone(b); live.data.paymentMode = 'live';
  const liveEmail = bookingEmailContent({ kind: 'guest' }, live, 'owner@example.com');
  assert.ok(!liveEmail.subject.includes('[TEST]')); assert.ok(!liveEmail.text.includes('No real payment')); assert.ok(!liveEmail.text.includes('test payment'));
  Object.assign(b.quote.selection, { bedroomOne: 'twin', bedroomTwo: 'twin' }); assert.equal(stay.summary(b).bedrooms, 'Two bedrooms, both with twin beds');
  assert.equal(stay.progress(b).missing, 2); assert.equal((await f.call('/api/booking-status?id=' + b.id, { auth: f.app.token(b.id) })).body.emailStatus, 'pending');
});
test('shared registration is write-only, booking-specific, slot-limited and separate from the lead guest credential', async t => {
  const { f, b } = await confirmed(t), path = '/api/group-registration?id=' + b.id, auth = f.app.groupToken(b.id);
  assert.equal((await f.call(path, { auth: f.app.registrationToken(b.id) })).status, 401);
  assert.equal((await f.call('/api/guest-registration?id=' + b.id, { auth })).status, 401);
  assert.deepEqual((await f.call(path, { auth })).body.slots, [0, 1]);
  const value = { slot: 1, guest: guest('PRIVATE SHARED GUEST'), accuracyConfirmed: true };
  assert.equal((await f.call(path, { method: 'POST', auth, value, origin: 'https://wrong.example' })).status, 403);
  assert.equal((await f.call(path, { method: 'POST', auth, value: { ...value, slot: 2 } })).status, 400);
  assert.equal((await f.call(path, { method: 'POST', auth, value: { ...value, guest: { ...value.guest, nationality: '' } } })).status, 400);
  assert.equal((await f.call(path, { method: 'POST', auth, value })).status, 200);
  assert.equal((await f.call(path, { method: 'POST', auth, value })).status, 409);
  const safe = await f.call(path, { auth }); assert.deepEqual(safe.body.slots, [0]);
  assert.ok(!JSON.stringify(safe.body).includes('PRIVATE SHARED GUEST')); assert.ok(!JSON.stringify(safe.body).includes('Example Street')); assert.equal(safe.headers.get('cache-control'), 'no-store');
  const status = (await f.call('/api/booking-status?id=' + b.id, { auth: f.app.token(b.id) })).body;
  assert.equal(status.registrationProgress.missing, 1); assert.ok(!JSON.stringify(status).includes('PRIVATE SHARED GUEST'));
  assert.match(status.groupRegistrationUrl, /group=1#token=/);
  f.advance(40 * 86400); assert.equal((await f.call(path, { auth })).status, 410);
});
test('partial registration is preserved by lead submission and stale submissions cannot erase a group entry', async t => {
  const { f, b } = await confirmed(t), path = '/api/guest-registration?id=' + b.id, auth = f.app.registrationToken(b.id);
  const initial = (await f.call(path, { auth })).body;
  await f.call('/api/group-registration?id=' + b.id, { method: 'POST', auth: f.app.groupToken(b.id), value: { slot: 1, guest: guest('Second Guest'), accuracyConfirmed: true } });
  const value = { guests: [guest('Lead Guest'), guest('Second Guest')], accuracyConfirmed: true, version: initial.version };
  assert.equal((await f.call(path, { method: 'PUT', auth, value })).status, 409);
  const partial = (await f.call(path, { auth })).body; assert.equal(partial.complete, false); assert.equal(partial.registration.guests[1].name, 'Second Guest');
  value.version = partial.version; assert.equal((await f.call(path, { method: 'PUT', auth, value })).status, 200);
  const after = (await f.call('/api/booking-status?id=' + b.id, { auth: f.app.token(b.id) })).body;
  assert.equal(after.registrationProgress.complete, true); assert.equal(after.registrationProgress.missing, 0);
  const email = bookingEmailContent({ kind: 'guest' }, f.repo.get(b.id), 'owner@example.com', { registrationUrl: f.runtime.baseUrl + '/guest-registration.html' });
  assert.match(email.text, /Everyone’s registered, thanks/); assert.ok(!email.html.includes('FINISH REGISTRATION'));
  f.repo.cancel(b.id, f.now(), true); assert.equal((await f.call('/api/group-registration?id=' + b.id, { auth: f.app.groupToken(b.id) })).status, 409);
});
test('confirmation escapes HTML, reflects multiple hampers, preserves accepted policy and routes replies to hello', async t => {
  const { f, b } = await confirmed(t, { hamperId: 'breakfast-family', hamperQuantity: 2 });
  b.data.contact.name = '<img onerror=alert(1)>';
  b.data.policySnapshot.cancellationSummary = 'ORIGINAL ACCEPTED CANCELLATION TEXT';
  let payload;
  const mailer = new EmailGateway({ from: 'test@example.com', ownerEmail: 'owner@example.com', apiKey: 'fake' }, async (_, options) => { payload = JSON.parse(options.body); return new Response('{"id":"fake"}'); });
  await mailer.send({ kind: 'guest', id: 'unique-test' }, b, { registrationUrl: f.runtime.baseUrl + '/guest-registration.html?id=' + b.id + '#token=fake' });
  assert.ok(!payload.html.includes('<img onerror=')); assert.ok(payload.html.includes('&lt;img'));
  assert.match(payload.text, /Large breakfast hamper · for four × 2/); assert.match(payload.text, /Tomatoes; Mushrooms/);
  assert.match(payload.text, /ORIGINAL ACCEPTED CANCELLATION TEXT/); assert.equal(payload.reply_to, 'hello@summitclub.co');
  assert.ok(Buffer.from(payload.attachments[0].content, 'base64').toString().endsWith(b.data.policySnapshot.text));
});
