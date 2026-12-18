import stayCopy from '../public/assets/stay-copy.js';
import pricing from '../public/assets/pricing.js';
const c = { paper: '#121812', panel: '#1a221a', ink: '#eeebe3', soft: '#bdbfb2', rule: '#2c362c', gold: '#d2b78f' };
const sans = 'Arial, Helvetica, sans-serif', serif = "Georgia, 'Times New Roman', serif";
const escape = value => String(value ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const paragraph = value => `<p style="margin:0 0 16px;font:15px/25px ${sans};color:${c.soft};">${escape(value)}</p>`;
const heading = value => `<h2 style="margin:28px 0 15px;font:normal 27px/34px ${serif};color:${c.ink};">${escape(value)}</h2>`;
const link = (url, text) => `<a href="${escape(url)}" style="color:${c.gold};text-decoration:underline;overflow-wrap:anywhere;">${escape(text)}</a>`;
export function guestConfirmationEmail(booking, context = {}) {
  const copy = stayCopy.summary(booking), progress = stayCopy.progress(booking), q = booking.quote;
  const test = booking.data.paymentMode === 'test', policy = booking.data.policySnapshot;
  const subject = (test ? '[TEST] ' : '') + 'You’re booked in at Summit Club, ' + copy.shortRange;
  const preview = copy.nights[0].toUpperCase() + copy.nights.slice(1) + ' ' + copy.nightLabel + ' in South Down. Here’s what happens next.';
  const greeting = 'Hi ' + copy.firstName + ',';
  const introduction = 'That’s you booked. ' + copy.lodge + ' is yours for ' + copy.nights + ' ' + copy.nightLabel + '. When you arrive, the beds will be made up' + (copy.hasBreakfast ? ' and the chilled breakfast ingredients will be in the fridge' : '') + ', so all you have to do is put the kettle on.';
  const contents = booking.data.hamperInformation?.items?.map(i => (i.quantity + ' ' + i.name).trim()).join('; ');
  const breakfast = copy.hasBreakfast ? copy.breakfast + (contents ? ': ' + contents + '.' : '.') + ' Ingredients for one generous breakfast per hamper, ready to cook in your lodge. Chilled items stocked before arrival. That’s the first morning sorted.' : copy.breakfast + '.';
  const rows = [['Check in', copy.checkIn], ['Check out', copy.checkOut], ['Guests', copy.guests], ['Bedrooms', copy.bedrooms], ['Sofa bed', copy.sofa], ['Breakfast', breakfast]];
  if (copy.hasBreakfast && booking.data.hamperInformation?.notice) rows.push(['Advance notice', booking.data.hamperInformation.notice]);
  if (copy.hasBreakfast && booking.data.hamperInformation?.allergens) rows.push(['Allergen information', booking.data.hamperInformation.allergens]);
  if (booking.data.details?.requests) rows.push(['Request · not yet agreed', booking.data.details.requests]);
  if (q.discountPence) rows.push(['Discount', q.promotion.label + ' · ' + q.promotion.percent + '% accommodation · −' + pricing.money(q.discountPence)]);
  if (q.cleaningFeePence) rows.push(['Cleaning and laundry contribution', pricing.money(q.cleaningFeePence)]);
  rows.push([q.totalPence === 0 ? 'Payment' : 'Paid', q.totalPence === 0 ? 'Complimentary accommodation · no payment required' : pricing.money(q.totalPence) + (test ? ' · test payment' : '')], ['Booking reference', booking.id]);
  const registration = stayCopy.registrationText(progress, false);
  const registrationUrl = context.registrationUrl && /^https?:\/\//.test(context.registrationUrl) ? context.registrationUrl : '';
  const registrationAction = !progress.complete && progress.childAgesKnown && registrationUrl;
  const groupUrl = context.groupRegistrationUrl && /^https?:\/\//.test(context.groupRegistrationUrl) ? context.groupRegistrationUrl : '';
  const sharingNote = 'Keep your lead-guest registration link private. Only share the group-registration link with the people staying.';
  const gettingHere = 'It’s self check-in. We’ll send directions to the gate and your door code 2 days before you arrive.';
  const policyText = policy ? 'Small print: ' + policy.cancellationSummary + ' Your booking terms are attached.' : '';
  const text = [
    'SUMMIT CLUB', 'A proper base for proper adventures.', test ? 'Test booking. No real payment was taken.' : '', '', greeting, introduction, '', 'Your stay', ...rows.map(([label, value]) => label + ': ' + value), '', progress.complete ? 'Guest registration' : 'One thing before you come', registration,
    registrationAction ? 'FINISH REGISTRATION: ' + registrationUrl : '', !progress.complete ? sharingNote : '', !progress.complete && groupUrl ? 'Group-registration link: ' + groupUrl : '',
    '', 'Getting here', stayCopy.address, gettingHere, '', 'Change of plan?', 'Just reply to this email and we’ll help.', policyText, '', 'Enjoy your stay,', 'Catrióna and Jonny', '', stayCopy.about, 'https://summitclub.co'
  ].filter(Boolean).join('\n');
  const detailRows = rows.map(([label, value]) => `<tr><td width="30%" valign="top" style="padding:12px 10px 12px 0;border-bottom:1px solid ${c.rule};font:13px/22px ${sans};color:${c.soft};">${escape(label)}</td><td valign="top" style="padding:12px 0;border-bottom:1px solid ${c.rule};font:14px/22px ${sans};color:${c.ink};overflow-wrap:anywhere;word-break:break-word;">${escape(value)}</td></tr>`).join('');
  const action = registrationAction ? `<p style="margin:20px 0;"><a href="${escape(registrationUrl)}" style="display:inline-block;background:${c.gold};padding:15px 20px;color:${c.paper};font:600 11px/18px ${sans};letter-spacing:1px;text-decoration:none;">FINISH REGISTRATION</a></p>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(subject)}</title><style>table{border-collapse:collapse}a[x-apple-data-detectors]{color:inherit!important}@media(max-width:480px){.pad{padding:26px 22px!important}.title{font-size:32px!important;line-height:38px!important}}</style></head>
<body style="margin:0;background:#0c110c;color:${c.ink};"><div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escape(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0c110c"><tr><td align="center" style="padding:28px 12px;">
<!--[if mso]><table role="presentation" width="640"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${c.paper}" style="max-width:640px;border:1px solid ${c.rule};border-top:3px solid ${c.gold};"><tr><td class="pad" style="padding:38px 40px;">
<p style="margin:0 0 8px;font:600 12px/18px ${sans};letter-spacing:4px;color:${c.gold};">SUMMIT CLUB</p>${paragraph('A proper base for proper adventures.')}
${test ? `<p style="margin:22px 0;padding:12px 14px;border:1px solid ${c.gold};font:italic 13px/21px ${sans};color:${c.gold};">Test booking. No real payment was taken.</p>` : ''}
${paragraph(greeting)}<h1 class="title" style="margin:24px 0 20px;font:normal 40px/46px ${serif};color:${c.ink};">That’s you booked.</h1>${paragraph(introduction)}
${heading('Your stay')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${detailRows}</table>
${heading(progress.complete ? 'Guest registration' : 'One thing before you come')}<div style="padding:20px;background:${c.panel};border:1px solid ${c.rule};">${paragraph(registration)}${action}${!progress.complete ? paragraph(sharingNote) : ''}${!progress.complete && groupUrl ? '<p style="font:13px/21px ' + sans + ';">' + link(groupUrl, 'Group-registration link · send this to your group') + '</p>' : ''}</div>
${heading('Getting here')}${paragraph(stayCopy.address)}${paragraph(gettingHere)}
${heading('Change of plan?')}${paragraph('Just reply to this email and we’ll help.')}${policyText ? `<p style="font:12px/20px ${sans};color:${c.soft};">${escape(policyText)}</p>` : ''}
${paragraph('Enjoy your stay,')}${paragraph('Catrióna and Jonny')}
<div style="margin-top:30px;padding-top:24px;border-top:1px solid ${c.rule};">${paragraph(stayCopy.about)}<p style="font:12px/20px ${sans};">${link('https://summitclub.co', 'summitclub.co')}</p></div>
</td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  return { isOwner: false, subject, text, html, replyTo: 'hello@summitclub.co' };
}
