(function(root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SummitStay = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  var address = '10c Clontafleece Road, Warrenpoint, Newry BT34 3QS';
  var about = 'Summit Club is two cabins on an acre of open fields at Clontafleece, near Warrenpoint. Catrióna and Jonny built them for families, friends and groups who want room to spread out, with the Mournes on one side and the Cooleys across the lough.';
  function date(value, options) { return new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'UTC' }, options)).format(new Date(value + 'T12:00:00Z')); }
  function fullDate(value) { return date(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  function dateRange(start, end, weekdays) {
    var sameMonth = start.slice(0, 7) === end.slice(0, 7);
    return date(start, Object.assign({ day: 'numeric' }, weekdays ? { weekday: 'long' } : {}, sameMonth ? {} : { month: 'long' }, start.slice(0,4) === end.slice(0,4) ? {} : { year: 'numeric' })) + ' to ' + date(end, Object.assign({ day: 'numeric', month: 'long' }, weekdays ? { weekday: 'long' } : {}));
  }
  function count(n, singular, plural) { return n + ' ' + (n === 1 ? singular : plural); }
  function number(n) { return ['zero','one','two','three','four','five','six','seven','eight','nine','ten'][n] || String(n); }
  function progress(booking) {
    var s = booking.quote.selection, ages = booking.data.details && booking.data.details.childAges;
    var known = !s.children || Array.isArray(ages) && ages.length === s.children;
    var required = s.adults + (ages || []).filter(function(age) { return age >= 16; }).length;
    var slots = booking.data.registration && booking.data.registration.guests || [];
    var saved = slots.slice(0, required).filter(Boolean).length;
    return { required: required, saved: saved, missing: Math.max(0, required - saved), complete: known && saved === required, childAgesKnown: known };
  }
  function registrationText(p, page) {
    if (p.complete) return 'Everyone’s registered, thanks.' + (page ? ' Nothing else to do until you get here.' : '');
    var lead = 'Like all accommodation in Northern Ireland, we are required by law to keep a guest register. We need a name, address and nationality for everyone 16 and over';
    return lead + (p.childAgesKnown ? ', and we’re still missing ' + p.missing + ' of your group.' : '. Please contact us with the children’s ages so we can confirm who needs to register.');
  }
  function summary(booking) {
    var q = booking.quote, s = q.selection, data = booking.data, name = (data.contact.name || '').trim().split(/\s+/)[0] || 'there';
    var beds = s.bedrooms === 1 ? 'One bedroom, with ' + (s.bedroomOne === 'twin' ? 'twin beds' : 'a king bed') + ' · second bedroom is closed' : s.bedroomOne === s.bedroomTwo ? 'Two bedrooms, both with ' + (s.bedroomOne === 'twin' ? 'twin beds' : 'king beds') : 'Two bedrooms · bedroom one: ' + (s.bedroomOne === 'twin' ? 'twin beds' : 'king bed') + '; bedroom two: ' + (s.bedroomTwo === 'twin' ? 'twin beds' : 'king bed');
    return { firstName: name, lodge: q.lodge.name.replace(/^Lodge\s+\d+\s*[—–-]\s*/i, ''), range: dateRange(s.checkIn, s.checkOut, true), shortRange: dateRange(s.checkIn, s.checkOut, false), checkIn: fullDate(s.checkIn) + '. Let yourselves in from 3pm.', checkOut: fullDate(s.checkOut) + ', by 11am.', guests: count(s.adults, 'adult', 'adults') + (s.children ? ', ' + count(s.children, 'child', 'children') : ''), bedrooms: beds, sofa: s.sofaBed === true || q.sofaBedPence > 0 ? 'Reserved for children' : 'Not reserved', breakfast: q.hamperName ? q.hamperName + (s.hamperQuantity > 1 ? ' × ' + s.hamperQuantity : '') : 'No breakfast hamper selected', hasBreakfast: Boolean(q.hamperName && s.hamperQuantity), nights: number(q.nights), nightLabel: q.nights === 1 ? 'night' : 'nights' };
  }
  return { address: address, about: about, fullDate: fullDate, summary: summary, progress: progress, registrationText: registrationText };
});
