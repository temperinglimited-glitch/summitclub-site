import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { policyDocuments, readiness } from '../server/policies.mjs';
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const linkify = value => escape(value).replaceAll('bookings@summitclub.co', '<a href="mailto:bookings@summitclub.co">bookings@summitclub.co</a>').replaceAll('https://ico.org.uk/make-a-complaint/', '<a href="https://ico.org.uk/make-a-complaint/">https://ico.org.uk/make-a-complaint/</a>');
export function buildPolicies() {
  const docs = policyDocuments(), business = readiness().business;
  for (const [file, title, sections] of [['booking-terms.html', 'Booking terms', docs.terms], ['privacy.html', 'Privacy notice', docs.privacy]]) {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title} · Summit Club</title><link rel="stylesheet" href="assets/site.css?v=20261229-pricing"><link rel="stylesheet" href="assets/booking.css?v=20261112-3"></head><body><main class="policy-card"><a href="index.html" class="label">SUMMIT CLUB</a><h1>${title}</h1><p class="booking-help">Version ${escape(docs.version)}</p>${docs.draft ? '<p class="booking-notice">Private testing draft. Company details and legal/privacy review must be completed before live bookings open.</p>' : ''}${sections.map(([h, p]) => '<section><h2>' + escape(h) + '</h2><p>' + linkify(p) + '</p></section>').join('')}<p>Contact <a href="mailto:${escape(business.contactEmail)}">${escape(business.contactEmail)}</a>.</p><nav><a href="booking-terms.html">Booking terms</a> · <a href="privacy.html">Privacy notice</a> · <a href="index.html">Back to Summit Club</a></nav></main><p class="utility-footer">© Tempering NI Limited, trading as Summit Club. Registered in Northern Ireland, company number NI717654. Registered office: 10C Clontafleece Road, Warrenpoint, Newry, Co Down, BT34 3QS. VAT number 478976016.</p></body></html>`;
    writeFileSync(new URL('../public/' + file, import.meta.url), html + '\n');
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) buildPolicies();
