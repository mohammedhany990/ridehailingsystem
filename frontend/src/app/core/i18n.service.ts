import { Injectable, signal } from '@angular/core';

export type Lang = 'en' | 'ar';
const LANG_KEY = 'rh.lang';

const STRINGS: Record<Lang, Record<string, string>> = {
  en: {
    'app.name': 'Ryde',
    'auth.login': 'Sign in',
    'auth.register': 'Create account',
    'auth.email': 'Email',
    'auth.password': 'Password',
    'auth.name': 'Full name',
    'auth.roleRider': 'I want a ride',
    'auth.roleDriver': 'I want to drive',
    'auth.phone': 'Phone',
    'auth.otp': 'Verification code',
    'auth.verify': 'Verify email',
    'auth.resend': 'Resend code',
    'auth.noAccount': "Don't have an account?",
    'auth.hasAccount': 'Already have an account?',
    'auth.asDriver': 'Sign up as a driver',
    'home.whereTo': 'Where to?',
    'home.noDrivers': 'Still looking. No driver has accepted yet. Try again later or raise your offer.',
    'home.locate': 'Use my location',
    'home.locateDenied': 'Location permission denied. Allow it in the browser, or tap the map to choose a point.',
    'home.locateFailed': 'Could not get your position. Tap the map to choose a point.',
    'home.locateUnavailable': 'Location needs a secure (https or localhost) connection. Tap the map to choose a point.',
    'home.pickup': 'Pickup',
    'home.dropoff': 'Dropoff',
    'home.confirmPickup': 'Confirm pickup',
    'home.setDropoff': 'Set dropoff',
    'home.requestRide': 'Request ride',
    'home.findingDriver': 'Finding your driver',
    'home.offerYourFare': 'Offer your fare (optional)',
    'home.yourOffer': 'Your offer',
    'home.driverOffers': 'Driver offers',
    'home.acceptOffer': 'Accept',
    'home.declineOffer': 'Decline',
    'home.counterFare': 'Change your fare',
    'home.updateFare': 'Update',
    'home.agreedFare': 'Agreed fare',
    'driver.proposedFare': 'Rider proposes',
    'driver.counterPlaceholder': 'Your fare (EGP)',
    'driver.sendOffer': 'Send offer',
    'driver.offerSent': 'Offer sent to rider',
    'home.driverOnWay': 'Driver on the way',
    'home.onTrip': 'On trip',
    'home.cancelRide': 'Cancel ride',
    'home.promo': 'Promo code',
    'home.apply': 'Apply',
    'home.eta': 'min away',
    'trip.history': 'Trips',
    'trip.replay': 'Replay trip',
    'trip.receipt': 'Receipt',
    'trip.empty': 'No trips yet. Your rides will appear here.',
    'profile.title': 'Profile',
    'profile.save': 'Save changes',
    'profile.changePhoto': 'Change photo',
    'profile.rating': 'Rating',
    'profile.member': 'Member since',
    'nav.home': 'Home',
    'nav.trips': 'Trips',
    'nav.earnings': 'Earnings',
    'nav.admin': 'Admin',
    'nav.profile': 'Profile',
    'earnings.title': 'Earnings',
    'earnings.empty': 'No earnings yet. Completed trips will show up here.',
    'earnings.total': 'Total earned',
    'earnings.rides': 'Trips',
    'earnings.bestDay': 'Best day',
    'earnings.chartLabel': 'Daily earnings bar chart',
    'earnings.ridesUnit': 'trips',
    'admin.title': 'Admin dashboard',
    'admin.users': 'Users',
    'admin.totalUsers': 'Total users',
    'admin.riders': 'Riders',
    'admin.drivers': 'Drivers',
    'admin.activeUsers': 'Active users',
    'admin.rides': 'Rides',
    'admin.totalRides': 'Total rides',
    'admin.ridesToday': 'Rides today',
    'admin.activeRides': 'Active rides',
    'admin.revenue': 'Revenue',
    'admin.totalRevenue': 'Total revenue',
    'admin.revenueToday': 'Revenue today',
    'admin.succeededPayments': 'Succeeded payments',
    'admin.failedPayments': 'Failed payments',
    'nav.logout': 'Log out',
    'common.loading': 'Loading',
    'common.error': 'Something went wrong',
    'common.retry': 'Retry',
    'common.back': 'Back',
  },
  ar: {
    'app.name': 'رايد',
    'auth.login': 'تسجيل الدخول',
    'auth.register': 'إنشاء حساب',
    'auth.email': 'البريد الإلكتروني',
    'auth.password': 'كلمة المرور',
    'auth.name': 'الاسم الكامل',
    'auth.roleRider': 'أريد رحلة',
    'auth.roleDriver': 'أريد القيادة',
    'auth.phone': 'رقم الهاتف',
    'auth.otp': 'كود التحقق',
    'auth.verify': 'تأكيد البريد',
    'auth.resend': 'إعادة إرسال الكود',
    'auth.noAccount': 'ليس لديك حساب؟',
    'auth.hasAccount': 'لديك حساب بالفعل؟',
    'auth.asDriver': 'سجّل كسائق',
    'home.whereTo': 'إلى أين؟',
    'home.noDrivers': 'ما زلنا نبحث. لم يقبل أي سائق بعد. حاول لاحقاً أو ارفع عرضك.',
    'home.locate': 'استخدم موقعي',
    'home.locateDenied': 'تم رفض إذن الموقع. اسمح به من المتصفح أو اضغط على الخريطة لاختيار نقطة.',
    'home.locateFailed': 'تعذر تحديد موقعك. اضغط على الخريطة لاختيار نقطة.',
    'home.locateUnavailable': 'الموقع يحتاج اتصالاً آمناً (https أو localhost). اضغط على الخريطة لاختيار نقطة.',
    'home.pickup': 'نقطة الانطلاق',
    'home.dropoff': 'الوجهة',
    'home.confirmPickup': 'تأكيد الانطلاق',
    'home.setDropoff': 'حدد الوجهة',
    'home.requestRide': 'اطلب الرحلة',
    'home.findingDriver': 'جاري البحث عن سائق',
    'home.offerYourFare': 'اعرض سعرك (اختياري)',
    'home.yourOffer': 'عرضك',
    'home.driverOffers': 'عروض السائق',
    'home.acceptOffer': 'قبول',
    'home.declineOffer': 'رفض',
    'home.counterFare': 'غيّر سعرك',
    'home.updateFare': 'تحديث',
    'home.agreedFare': 'السعر المتفق عليه',
    'driver.proposedFare': 'الراكب يعرض',
    'driver.counterPlaceholder': 'سعرك (جنيه)',
    'driver.sendOffer': 'أرسل العرض',
    'driver.offerSent': 'تم إرسال العرض للراكب',
    'home.driverOnWay': 'السائق في الطريق',
    'home.onTrip': 'في الرحلة',
    'home.cancelRide': 'إلغاء الرحلة',
    'home.promo': 'كود الخصم',
    'home.apply': 'تطبيق',
    'home.eta': 'دقيقة',
    'trip.history': 'الرحلات',
    'trip.replay': 'إعادة الرحلة',
    'trip.receipt': 'الإيصال',
    'trip.empty': 'لا توجد رحلات بعد. ستظهر رحلاتك هنا.',
    'profile.title': 'الملف الشخصي',
    'profile.save': 'حفظ التعديلات',
    'profile.changePhoto': 'تغيير الصورة',
    'profile.rating': 'التقييم',
    'profile.member': 'عضو منذ',
    'nav.home': 'الرئيسية',
    'nav.trips': 'الرحلات',
    'nav.earnings': 'الأرباح',
    'nav.admin': 'الإدارة',
    'nav.profile': 'حسابي',
    'earnings.title': 'الأرباح',
    'earnings.empty': 'لا توجد أرباح بعد. الرحلات المكتملة ستظهر هنا.',
    'earnings.total': 'إجمالي الأرباح',
    'earnings.rides': 'الرحلات',
    'earnings.bestDay': 'أفضل يوم',
    'earnings.chartLabel': 'رسم بياني للأرباح اليومية',
    'earnings.ridesUnit': 'رحلة',
    'admin.title': 'لوحة الإدارة',
    'admin.users': 'المستخدمون',
    'admin.totalUsers': 'إجمالي المستخدمين',
    'admin.riders': 'الركاب',
    'admin.drivers': 'السائقون',
    'admin.activeUsers': 'المستخدمون النشطون',
    'admin.rides': 'الرحلات',
    'admin.totalRides': 'إجمالي الرحلات',
    'admin.ridesToday': 'رحلات اليوم',
    'admin.activeRides': 'الرحلات النشطة',
    'admin.revenue': 'الإيرادات',
    'admin.totalRevenue': 'إجمالي الإيرادات',
    'admin.revenueToday': 'إيرادات اليوم',
    'admin.succeededPayments': 'مدفوعات ناجحة',
    'admin.failedPayments': 'مدفوعات فاشلة',
    'nav.logout': 'تسجيل الخروج',
    'common.loading': 'جاري التحميل',
    'common.error': 'حدث خطأ ما',
    'common.retry': 'إعادة المحاولة',
    'common.back': 'رجوع',
  },
};

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<Lang>(this.initial());

  private initial(): Lang {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'ar' || saved === 'en') return saved;
    } catch {}
    return 'en';
  }

  t(key: string): string {
    return STRINGS[this.lang()][key] ?? key;
  }

  set(lang: Lang): void {
    this.lang.set(lang);
    document.documentElement.setAttribute('lang', lang);
    document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {}
  }

  toggle(): void {
    this.set(this.lang() === 'en' ? 'ar' : 'en');
  }

  apply(): void {
    this.set(this.lang());
  }
}
