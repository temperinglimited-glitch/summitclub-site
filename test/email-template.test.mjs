import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.mjs';
import { bookingEmailContent, EmailGateway } from '../server/providers.mjs';

test('guest confirmations include the booked choices in HTML and plain text without owner-only contact details', async t => {
  const f = fixture(t); await f.start({ children: 2, sofaBed: true, hamperId: 'breakfast-family', hamperQuantity: 1 });
  const booking = f.repo.list()[0];
  booking.data.contact.phone = '+440000000000';
  const content = bookingEmailContent({ kind: 'guest' }, booking, 'owner@example.com');
  for (const output of [content.html, content.text]) {
    assert.ok(output.includes(booking.id));
    assert.ok(output.includes(booking.quote.lodge.name.replace(/^Lodge\s+\d+\s*[—–-]\s*/i, '')));
    assert.ok(output.includes('2 adults, 2 children'));
    assert.match(output, /reserved for children/i);
    assert.ok(output.includes(booking.quote.hamperName));
    assert.ok(output.includes('3pm'));
    assert.ok(output.includes('11am'));
    assert.ok(!output.includes(booking.data.contact.phone));
    assert.ok(!output.includes('Guest:'));
  }
  assert.ok(content.html.includes('That’s you booked.'));
  assert.ok(content.html.includes('Test booking.'));
  assert.ok(content.html.includes('no real payment was taken') || content.html.includes('No real payment was taken'));
  assert.ok(Buffer.byteLength(content.html) < 102_000);
});

test('owner emails keep guest contacts private to the owner and retain transport routing and idempotency', async t => {
  const f = fixture(t); await f.start(); const booking = f.repo.list()[0];
  booking.data.contact.phone = '+440000000001';
  const requests = [];
  const gateway = new EmailGateway({ apiKey: 'fake', from: 'Summit Club <bookings@example.com>', ownerEmail: 'owner@example.com' }, async (url, options) => {
    requests.push({ url, options, body: JSON.parse(options.body) }); return new Response('{"id":"test_email"}');
  });
  for (const kind of ['guest', 'owner', 'owner_cancelled', 'guest_cancelled', 'review']) {
    await gateway.send({ id: 'mail-' + kind, kind }, booking);
    const request = requests.at(-1), owner = kind.startsWith('owner') || kind === 'review';
    assert.deepEqual(request.body.to, [owner ? 'owner@example.com' : booking.data.contact.email]);
    assert.equal(request.body.reply_to, kind === 'guest' ? 'hello@summitclub.co' : 'owner@example.com');
    assert.equal(request.body.from, 'Summit Club <bookings@example.com>');
    assert.equal(request.options.headers['Idempotency-Key'], 'summit-mail-' + kind);
    assert.ok(request.body.subject.startsWith(kind === 'guest' ? '[TEST] You’re booked in at Summit Club, ' : '[TEST] Summit Club · '));
    assert.ok(request.body.html.includes('GUEST DETAILS') === owner);
    assert.ok(request.body.html.includes(booking.data.contact.phone) === owner);
    assert.ok(request.body.text.includes('Guest:') === owner);
  }
});

test('cancelled and review messages avoid confirmation promises and active arrival instructions', async t => {
  const f = fixture(t); await f.start(); const booking = f.repo.list()[0];
  for (const kind of ['guest_cancelled', 'owner_cancelled', 'review']) {
    const content = bookingEmailContent({ kind }, booking, 'owner@example.com');
    assert.ok(!content.html.includes('Your stay is booked.'));
    assert.ok(!content.html.includes('look forward to welcoming'));
    assert.ok(!content.text.includes('booking is confirmed'));
    assert.ok(!content.html.includes('Check-in from 3pm'));
    assert.ok(!content.text.includes('Check-in from 3pm'));
    assert.ok(!content.html.includes('refund has'));
    assert.ok(content.subject.includes(kind === 'review' ? 'needs review' : 'cancelled'));
  }
});

test('one-bedroom live confirmations describe the closed second bedroom and omit sandbox wording', async t => {
  const f = fixture(t); await f.start(); const booking = f.repo.list()[0];
  booking.data.paymentMode = 'live';
  Object.assign(booking.quote.selection, { bedrooms: 1, bedroomOne: 'twin', bedroomTwo: 'closed' });
  const content = bookingEmailContent({ kind: 'guest' }, booking, 'owner@example.com');
  assert.ok(!content.subject.includes('[TEST]'));
  for (const output of [content.html, content.text]) {
    assert.ok(!output.includes('TEST BOOKING'));
    assert.ok(!output.includes('test payment'));
    assert.ok(output.includes('One bedroom, with twin beds · second bedroom is closed'));
    assert.ok(output.includes('twin beds'));
    assert.ok(!output.includes('bedroom two:'));
    assert.ok(output.includes('No breakfast hamper selected'));
  }
});

test('booking and guest text cannot inject HTML or extra links into branded emails', async t => {
  const f = fixture(t); await f.start(); const booking = f.repo.list()[0];
  booking.data.contact.name = '<img src=x onerror="bad()"> & Guest';
  booking.data.contact.phone = '<script>bad()</script>';
  booking.data.contact.email = 'guest+"<svg>@example.com';
  booking.quote.lodge.name = 'Finn <script>bad()</script>';
  booking.quote.hamperName = '<a href="https://evil.example">Hamper</a>';
  const { html } = bookingEmailContent({ kind: 'owner' }, booking, 'owner@example.com');
  assert.ok(!/<script|<img|<svg|href="https:\/\/evil/i.test(html));
  assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('&amp; Guest'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('mailto:guest%2B%22%3Csvg%3E%40example.com'));
});
