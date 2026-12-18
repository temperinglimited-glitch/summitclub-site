import { createHash } from 'node:crypto';
import { BookingError } from './repository-core.mjs';

export const LOCALS_LAST_CHECKOUT = '2027-03-26';
export function promoCode(value) {
  if (value == null || value === '') return '';
  if (typeof value !== 'string') throw new BookingError('Enter a valid promotional code.');
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9-]{1,48}$/.test(code)) throw new BookingError('Enter a valid promotional code.');
  return code;
}
export const promoHash = code => createHash('sha256').update(code).digest('hex');
export function applyPromotion(quote, input, repo, today) {
  const code = promoCode(input.promoCode);
  if (!code) return quote;
  let promotion;
  let cleaningFeePence = 0;
  if (code === 'LOCALS') {
    if (quote.selection.checkOut > LOCALS_LAST_CHECKOUT) throw new BookingError('LOCALS is for stays checking out on or before 26 March 2027, before Easter weekend.');
    promotion = { id: 'locals-2027', label: 'LOCALS', percent: 10, type: 'public' };
  } else {
    const found = repo.promotionByHash(promoHash(code));
    const email = String(input.promoEmail || input.contact?.email || '').trim().toLowerCase();
    if (!found || !found.active || today > found.book_by || quote.selection.checkOut > found.checkout_by || quote.nights > found.max_nights || found.booking_id) throw new BookingError('That private code is unavailable for this stay. Check your invitation or contact us.');
    if (!email || email !== found.guest_email) throw new BookingError('Enter the email address on your invitation in Your details, then apply the private code.');
    promotion = { id: found.id, label: found.label, percent: 100, type: 'private' };
    if (found.include_sofa_bed === 1) promotion.includeSofaBed = true;
    cleaningFeePence = found.cleaning_fee_pence ?? 0;
  }
  // Round the accommodation and guest discounts separately in whole pennies.
  const accommodationDiscountPence = Math.round(quote.accommodationPence * promotion.percent / 100);
  const guestDiscountPence = Math.round(quote.guestSupplementPence * promotion.percent / 100);
  const discountPence = accommodationDiscountPence + guestDiscountPence;
  const sofaBedDiscountPence = promotion.includeSofaBed ? quote.sofaBedPence : 0;
  return { ...quote, promotion, subtotalPence: quote.totalPence - sofaBedDiscountPence + cleaningFeePence, discountPence, accommodationDiscountPence, guestDiscountPence,
    accommodationNetPence: quote.accommodationPence - accommodationDiscountPence,
    guestSupplementNetPence: quote.guestSupplementPence - guestDiscountPence,
    ...(cleaningFeePence ? { cleaningFeePence } : {}),
    sofaBedPence: quote.sofaBedPence - sofaBedDiscountPence,
    totalPence: quote.totalPence - discountPence - sofaBedDiscountPence + cleaningFeePence };
}
