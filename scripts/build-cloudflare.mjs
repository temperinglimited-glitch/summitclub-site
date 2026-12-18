import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pricing from '../public/assets/pricing.js';
import launch from '../config/live-booking.json' with { type: 'json' };
import { buildPolicies } from './build-policies.mjs';

buildPolicies();
const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const source = readFileSync(resolve(root, 'public/index.html'), 'utf8');
const testSettings = pricing.validateSettings(JSON.parse(readFileSync(resolve(root, 'config/pricing.json'), 'utf8')));
const liveSettings = pricing.validateSettings({ ...testSettings, openingDate: launch.openingDate, pricesApproved: launch.pricesApproved });
const linkOpen = process.env.SUMMIT_LINK_LIVE_BOOKING === 'on';

function applicationHtml(html, settings) {
  const serialized = JSON.stringify(settings).replaceAll('<', '\\u003c');
  return html.replace(/<script>window\.SUMMIT_BOOKING_DEFAULTS=[\s\S]*?;<\/script>/, () => '<script>window.SUMMIT_BOOKING_DEFAULTS=' + serialized + ';</script>');
}
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const [target, settings] of [['test', testSettings], ['live', liveSettings]]) {
  cpSync(resolve(root, 'public'), resolve(dist, target), { recursive: true });
  writeFileSync(resolve(dist, target, 'index.html'), applicationHtml(source, settings));
}

let brochure = source
  .replace(/<dialog id="booking-dialog"[\s\S]*?<\/dialog>/, '')
  .replace(/<script>window\.SUMMIT_BOOKING_DEFAULTS=[\s\S]*?;<\/script>/, '')
  .replace(/<script src="assets\/(?:booking|pricing|booking-details)\.js(?:\?[^"]*)?" defer><\/script>/g, '');

if (linkOpen) {
  brochure = brochure.replace(/<button type="button" class="([^"]*)" data-open-dates="">Check dates<\/button>/g,
    (_, css) => '<a class="' + css + '" href="' + launch.origin + '/#check-dates">Check dates</a>');
} else {
  brochure = brochure.replace(/<button([^>]*data-open-dates[^>]*)>([\s\S]*?)<\/button>/g, '<button$1 disabled aria-disabled="true">$2</button>');
}

mkdirSync(resolve(dist, 'public/assets'), { recursive: true });
writeFileSync(resolve(dist, 'public/index.html'), brochure);
cpSync(resolve(root, 'public/images'), resolve(dist, 'public/images'), { recursive: true });
for (const file of ['site.css','booking.css']) cpSync(resolve(root, 'public/assets', file), resolve(dist, 'public/assets', file));
for (const file of ['booking-terms.html', 'privacy.html']) cpSync(resolve(root, 'public', file), resolve(dist, 'public', file));
writeFileSync(resolve(dist, 'public/_headers'), '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n');
console.log('Cloudflare Pages: dist/public (' + (linkOpen ? 'links to live booking' : 'bookings opening soon') + ').');
console.log('Booking Worker assets: dist/test (private testing) and dist/live (production).');
