(function() {
  'use strict';
  var id = new URLSearchParams(location.search).get('id');
  var token = new URLSearchParams(location.hash.slice(1)).get('token');
  var storageKey = 'summit-receipt-' + id;
  try { if (token) sessionStorage.setItem(storageKey, token); else token = sessionStorage.getItem(storageKey); } catch (_) {}
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  var attempts = 0, get = function(key) { return document.getElementById(key); }, S = window.SummitStay;
  function node(tag, text) { var element = document.createElement(tag); if (text != null) element.textContent = text; return element; }
  function section(title) { var area = node('section'); area.className = 'stay-section'; area.appendChild(node('h2', title)); get('stay-details').appendChild(area); return area; }
  function row(list, label, text) { var item = node('li'); item.appendChild(node('strong', label + ': ')); item.appendChild(document.createTextNode(text)); list.appendChild(item); }
  function privateLink(value) { try { var url = new URL(value); return url.origin === location.origin && url.pathname === '/guest-registration.html' ? url.href : ''; } catch (_) { return ''; } }
  function confirmedStay(data) {
    var booking = { id: data.id, quote: data.quote, data: { contact: { name: data.guestName } } }, copy = S.summary(booking), q = data.quote;
    get('stay-heading').textContent = 'That’s you booked, ' + copy.firstName + '.';
    get('test-notice').hidden = data.mode !== 'test';
    get('stay-message').textContent = copy.lodge + ' is yours from ' + copy.range + '. ' + (data.emailStatus === 'sent' ? 'We’ve sent the details to your email too.' : 'We’ll email the details to you too.');
    var stay = section('Your stay'), list = node('ul'); list.className = 'stay-list'; stay.appendChild(list);
    row(list, 'Check in', copy.checkIn); row(list, 'Check out', copy.checkOut); row(list, 'Guests', copy.guests); row(list, 'Bedrooms', copy.bedrooms);
    if (copy.sofa === 'Reserved for children') row(list, 'Sofa bed', copy.sofa);
    row(list, 'Breakfast', copy.breakfast + (copy.hasBreakfast ? ', with chilled items in the fridge when you arrive. Ingredients for one generous breakfast per hamper, ready to cook in your lodge.' : '.'));
    if (q.discountPence) row(list, 'Discount', q.promotion.label + ' · ' + q.promotion.percent + '% accommodation · −' + window.SummitPricing.money(q.discountPence));
    if (q.cleaningFeePence) row(list, 'Cleaning and laundry contribution', window.SummitPricing.money(q.cleaningFeePence));
    row(list, q.totalPence === 0 ? 'Payment' : 'Paid', q.totalPence === 0 ? 'Complimentary accommodation · no payment required' : window.SummitPricing.money(q.totalPence) + (data.mode === 'test' ? ' · test payment' : ''));
    row(list, 'Booking reference', data.id); row(list, 'Address', S.address);
    var progress = data.registrationProgress, registration = section(progress.complete ? 'Guest registration' : 'One thing before you come');
    registration.classList.add('stay-register'); registration.appendChild(node('p', S.registrationText(progress, true)));
    if (!progress.complete && progress.childAgesKnown) {
      var registrationUrl = privateLink(data.registrationUrl), shareUrl = privateLink(data.groupRegistrationUrl);
      if (registrationUrl) { var finish = node('a', 'Finish registration'); finish.className = 'btn dark'; finish.href = registrationUrl; registration.appendChild(finish); }
      if (shareUrl) {
        var share = node('button', 'Send the link to your group'); share.type = 'button'; share.className = 'btn'; registration.appendChild(share);
        var shareStatus = node('p'); shareStatus.className = 'booking-help'; shareStatus.setAttribute('role', 'status'); registration.appendChild(shareStatus);
        share.addEventListener('click', async function() {
          try {
            if (navigator.share) await navigator.share({ title: 'Summit Club guest registration', text: 'Please complete your own guest registration. Only share this link with the people staying.', url: shareUrl });
            else { await navigator.clipboard.writeText(shareUrl); shareStatus.textContent = 'Link copied. Paste it into a message to your group.'; }
          } catch (error) {
            if (error.name === 'AbortError') return;
            shareStatus.replaceChildren(document.createTextNode('Copy this private link into a message to your group: '));
            var input = node('input'); input.type = 'text'; input.readOnly = true; input.value = shareUrl; input.setAttribute('aria-label', 'Private group registration link'); shareStatus.appendChild(input); input.select();
          }
        });
      }
      registration.appendChild(node('p', 'Only share this link with the people staying.'));
    }
    section('Getting here').appendChild(node('p', 'It’s self check-in. We’ll send directions to the gate and your door code 2 days before you arrive.'));
    var questions = section('Questions or a change of plan?'), p = node('p', 'Email '), email = node('a', 'hello@summitclub.co'); email.href = 'mailto:hello@summitclub.co'; p.appendChild(email); p.appendChild(document.createTextNode(' and we’ll help.')); questions.appendChild(p);
    get('stay-about').hidden = false;
  }
  async function check() {
    try {
      if (!id || !token) throw new Error('Open the private booking-status link from your checkout.');
      var response = await fetch('/api/booking-status?id=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000) });
      var data = await response.json(); if (!response.ok) throw new Error(data.error || 'Please try again.');
      var confirmed = data.status === 'confirmed', cancelled = data.status === 'cancelled', expired = data.status === 'expired', review = data.status === 'review';
      get('stay-details').replaceChildren(); get('test-notice').hidden = true; get('stay-about').hidden = true;
      if (confirmed) { confirmedStay(data); return; }
      get('stay-heading').textContent = cancelled ? 'Booking cancelled.' : expired ? 'Your checkout has expired.' : review ? 'Your payment needs a quick check.' : 'Your booking is not confirmed yet.';
      get('stay-message').textContent = review ? 'Please contact us with the reference below. Please do not make another payment while we check.' : cancelled ? 'The dates have been released. Any applicable refund is handled separately.' : expired ? 'No booking was confirmed. Return to the website to choose your dates again.' : 'If you have paid, we are waiting for confirmation from Stripe. Otherwise you can resume your checkout while the dates remain reserved.';
      get('stay-details').appendChild(node('p', data.quote.lodge.name + ' · ' + data.quote.selection.checkIn + ' to ' + data.quote.selection.checkOut));
      get('stay-details').appendChild(node('p', 'Reference: ' + data.id));
      if (data.checkoutUrl) { var destination = new URL(data.checkoutUrl); if (destination.origin === 'https://checkout.stripe.com') { var link = node('a', 'Resume secure checkout'); link.className = 'btn dark'; link.href = destination.href; get('stay-details').appendChild(link); } }
      if (!cancelled && !expired && !review && ++attempts < 20) setTimeout(check, 3000);
    } catch (error) { get('stay-heading').textContent = 'We couldn’t check your booking yet.'; get('stay-message').textContent = error.message + ' If you have paid, please contact us before paying again.'; }
  }
  window.addEventListener('focus', check);
  check();
})();
