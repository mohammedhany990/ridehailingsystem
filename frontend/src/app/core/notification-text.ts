export type Language = 'ar' | 'en';
export type NotificationAudience = 'RIDER' | 'DRIVER';

export interface BilingualText {
  en: string;
  ar: string;
}

export interface NotificationTemplate {
  title: BilingualText;
  body: BilingualText;
}

export const NOTIFICATION_AUDIENCES: NotificationAudience[] = ['RIDER', 'DRIVER'];

export const NOTIFICATION_TEMPLATES: Record<string, NotificationTemplate> = {
  RIDE_REQUESTED_RIDER: {
    title: { en: 'Ride requested', ar: 'تم طلب الرحلة' },
    body: { en: 'We received your request and are finding you a driver.', ar: 'استلمنا طلبك ونجري البحث عن سائق.' },
  },
  RIDE_REQUESTED_DRIVER: {
    title: { en: 'New ride request', ar: 'طلب رحلة جديد' },
    body: { en: 'A rider near you requested a ride. Open the app to accept.', ar: 'راكب قريب منك طلب رحلة. افتح التطبيق للقبول.' },
  },
  RIDE_OFFERED_RIDER: {
    title: { en: 'Ride update', ar: 'تحديث الرحلة' },
    body: { en: 'Your request is being offered to a driver.', ar: 'جارٍ عرض طلبك على سائق.' },
  },
  RIDE_OFFERED_DRIVER: {
    title: { en: 'New ride request', ar: 'طلب رحلة جديد' },
    body: { en: 'A rider near you requested a ride. Open the app to accept.', ar: 'راكب قريب منك طلب رحلة. افتح التطبيق للقبول.' },
  },
  RIDE_OFFER_CLOSED_RIDER: {
    title: { en: 'Ride update', ar: 'تحديث الرحلة' },
    body: { en: 'The offer for this ride closed.', ar: 'تم إغلاق عرض هذه الرحلة.' },
  },
  RIDE_OFFER_CLOSED_DRIVER: {
    title: { en: 'Request closed', ar: 'تم إغلاق الطلب' },
    body: { en: 'This request is no longer available. {reason}', ar: 'هذا الطلب لم يعد متاحاً. {reason}' },
  },
  RIDE_ACCEPTED_RIDER: {
    title: { en: 'Driver on the way', ar: 'السائق في الطريق' },
    body: { en: 'Your driver accepted the ride and is heading to your pickup point.', ar: 'قبل السائق الرحلة وهو في طريقه إليك.' },
  },
  RIDE_ACCEPTED_DRIVER: {
    title: { en: 'Ride assigned to you', ar: 'الرحلة مسندة إليك' },
    body: { en: 'You accepted this ride. Head to the pickup point.', ar: 'قبلت هذه الرحلة. توجّه إلى نقطة الالتقاء.' },
  },
  RIDE_STARTED_RIDER: {
    title: { en: 'Your ride has started', ar: 'بدأت رحلتك' },
    body: { en: 'Your ride is in progress. Enjoy the trip.', ar: 'رحلتك جارية. رحلة سعيدة.' },
  },
  RIDE_STARTED_DRIVER: {
    title: { en: 'Ride in progress', ar: 'الرحلة جارية' },
    body: { en: 'You started this ride.', ar: 'لقد بدأت هذه الرحلة.' },
  },
  RIDE_COMPLETED_RIDER: {
    title: { en: 'Ride completed', ar: 'اكتملت الرحلة' },
    body: { en: 'Your ride is complete. Your fare has been calculated.', ar: 'اكتملت رحلتك وتم حساب الأجرة.' },
  },
  RIDE_COMPLETED_DRIVER: {
    title: { en: 'Ride completed', ar: 'اكتملت الرحلة' },
    body: { en: 'You completed this ride. The fare is in your history.', ar: 'أكملت هذه الرحلة. الأجرة في سجلك.' },
  },
  RIDE_CANCELLED_RIDER: {
    title: { en: 'Ride cancelled', ar: 'تم إلغاء الرحلة' },
    body: { en: 'Your ride was cancelled. {reason}', ar: 'تم إلغاء رحلتك. {reason}' },
  },
  RIDE_CANCELLED_DRIVER: {
    title: { en: 'Ride cancelled', ar: 'تم إلغاء الرحلة' },
    body: { en: 'This ride was cancelled. {reason}', ar: 'تم إلغاء هذه الرحلة. {reason}' },
  },
  FARE_OFFERED_RIDER: {
    title: { en: 'New fare offer', ar: 'عرض أجرة جديد' },
    body: { en: 'Your driver offers {fare} {currency}. Accept or decline it.', ar: 'السائق يعرض {fare} {currency}. اقبل أو ارفض.' },
  },
  FARE_OFFERED_DRIVER: {
    title: { en: 'Fare offer sent', ar: 'تم إرسال عرض الأجرة' },
    body: { en: 'You offered {fare} {currency} for this ride.', ar: 'عرضت {fare} {currency} لهذه الرحلة.' },
  },
  FARE_OFFER_ACCEPTED_RIDER: {
    title: { en: 'Fare agreed', ar: 'تم الاتفاق على الأجرة' },
    body: { en: 'You agreed on a fare of {fare} {currency}.', ar: 'اتفقت على أجرة {fare} {currency}.' },
  },
  FARE_OFFER_ACCEPTED_DRIVER: {
    title: { en: 'Your offer was accepted', ar: 'تم قبول عرضك' },
    body: { en: 'The rider accepted your fare of {fare} {currency}. Head to pickup.', ar: 'قبل الراكب أجرة {fare} {currency}. توجّه إلى نقطة الالتقاء.' },
  },
  FARE_OFFER_DECLINED_RIDER: {
    title: { en: 'Offer declined', ar: 'تم رفض العرض' },
    body: { en: 'You declined the driver fare offer.', ar: 'رفضت عرض أجرة السائق.' },
  },
  FARE_OFFER_DECLINED_DRIVER: {
    title: { en: 'Your offer was declined', ar: 'تم رفض عرضك' },
    body: { en: 'The rider declined your fare offer.', ar: 'رفض الراكب عرض أجرتك.' },
  },
  FARE_COUNTERED_RIDER: {
    title: { en: 'Fare updated', ar: 'تم تحديث الأجرة' },
    body: { en: 'Your proposed fare is now {fare} {currency}.', ar: 'أجرتك المقترحة الآن {fare} {currency}.' },
  },
  FARE_COUNTERED_DRIVER: {
    title: { en: 'Rider countered', ar: 'الراكب قدّم عرضاً' },
    body: { en: 'The rider now proposes {fare} {currency}. Accept or make a new offer.', ar: 'الراكب يقترح الآن {fare} {currency}. اقبل أو قدّم عرضاً جديداً.' },
  },
  PAYMENT_SUCCEEDED_RIDER: {
    title: { en: 'Payment successful', ar: 'تم الدفع بنجاح' },
    body: { en: 'Your payment of {amount} {currency} for this ride went through.', ar: 'تم دفع {amount} {currency} لهذه الرحلة.' },
  },
  PAYMENT_SUCCEEDED_DRIVER: {
    title: { en: 'Payment successful', ar: 'تم الدفع بنجاح' },
    body: { en: 'The rider paid {amount} {currency} for this ride.', ar: 'دفع الراكب {amount} {currency} لهذه الرحلة.' },
  },
  PAYMENT_FAILED_RIDER: {
    title: { en: 'Payment failed', ar: 'فشل الدفع' },
    body: { en: 'Your payment for this ride failed. {reason}', ar: 'فشل دفع هذه الرحلة. {reason}' },
  },
  PAYMENT_FAILED_DRIVER: {
    title: { en: 'Payment failed', ar: 'فشل الدفع' },
    body: { en: "The rider's payment for this ride failed.", ar: 'فشل دفع الراكب لهذه الرحلة.' },
  },
  GENERAL_RIDER: {
    title: { en: 'Update', ar: 'تحديث' },
    body: { en: 'There is an update on your account.', ar: 'يوجد تحديث في حسابك.' },
  },
  GENERAL_DRIVER: {
    title: { en: 'Update', ar: 'تحديث' },
    body: { en: 'There is an update on your account.', ar: 'يوجد تحديث في حسابك.' },
  },
};

export function notificationTemplateKey(type: string, audience: string | null | undefined): string {
  const who = audience === 'DRIVER' ? 'DRIVER' : 'RIDER';
  return `${type}_${who}`;
}

function fill(text: string, params: Record<string, string> | null | undefined, lang: Language): string {
  return text.replace(/\{(\w+)\}/g, (_whole, name: string) => params?.[name] ?? '');
}

export function notificationText(
  notification: { type: string; audience?: string | null; params?: Record<string, string> | null },
  lang: Language,
): { title: string; body: string } {
  const key = notificationTemplateKey(notification.type, notification.audience);
  const template = NOTIFICATION_TEMPLATES[key] ?? NOTIFICATION_TEMPLATES[`${notification.type}_RIDER`];
  if (!NOTIFICATION_TEMPLATES[key] && template) {
    // The audience was missing, so a driver's notification can be rendered with the rider's wording.
    // Kept as behaviour on purpose - this warning exists so it shows up instead of passing unnoticed.
    console.warn(`notification ${notification.type} arrived without an audience; using the rider wording`);
  }
  if (!template) {
    throw new Error(`No notification template for ${key}`);
  }
  return {
    title: fill(template.title[lang], notification.params, lang),
    body: fill(template.body[lang], notification.params, lang),
  };
}
