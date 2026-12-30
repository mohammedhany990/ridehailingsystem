export interface CodeText {
  en: string;
  ar: string;
}

export const API_CODES: Record<string, CodeText> = {
  AUTH_EMAIL_ALREADY_REGISTERED: { en: 'This email is already registered', ar: 'هذا البريد الإلكتروني مسجل بالفعل' },
  AUTH_EMAIL_ALREADY_VERIFIED: { en: 'This email is already verified', ar: 'تم تأكيد هذا البريد بالفعل' },
  AUTH_EMAIL_NOT_VERIFIED: { en: 'Verify your email first', ar: 'يرجى تأكيد بريدك الإلكتروني أولاً' },
  AUTH_BAD_CREDENTIALS: { en: 'Wrong email or password', ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' },
  AUTH_AUTHENTICATION_FAILED: { en: 'Sign in failed, try again', ar: 'فشل تسجيل الدخول، حاول مرة أخرى' },
  AUTH_AUTHENTICATION_REQUIRED: { en: 'Sign in to continue', ar: 'سجّل الدخول للمتابعة' },
  AUTH_UNAUTHORIZED: { en: 'Sign in to continue', ar: 'سجّل الدخول للمتابعة' },
  AUTH_USER_NOT_FOUND: { en: 'No account with this email', ar: 'لا يوجد حساب بهذا البريد الإلكتروني' },
  AUTH_OTP_INVALID: { en: 'The code is wrong', ar: 'الكود غير صحيح' },
  AUTH_OTP_EXPIRED: { en: 'The code has expired, request a new one', ar: 'انتهت صلاحية الكود، اطلب كوداً جديداً' },
  AUTH_OTP_TOO_MANY_ATTEMPTS: { en: 'Too many wrong attempts, request a new code', ar: 'محاولات خاطئة كثيرة، اطلب كوداً جديداً' },
  AUTH_TOO_MANY_REQUESTS: { en: 'Too many requests, wait a moment', ar: 'طلبات كثيرة، انتظر قليلاً' },
  AUTH_REFRESH_TOKEN_INVALID: { en: 'Your session ended, sign in again', ar: 'انتهت الجلسة، سجّل الدخول مرة أخرى' },
  AUTH_ROLE_INVALID: { en: 'Choose a valid account type', ar: 'اختر نوع حساب صحيح' },
  AUTH_GOOGLE_TOKEN_INVALID: { en: 'Google sign-in failed, try again', ar: 'فشل تسجيل الدخول بجوجل، حاول مرة أخرى' },
  AUTH_GOOGLE_LOGIN_UNAVAILABLE: { en: 'Google sign-in is unavailable right now', ar: 'تسجيل الدخول بجوجل غير متاح الآن' },
  AUTH_AVATAR_INVALID: { en: 'Use a JPG, PNG or WEBP image under 5 MB', ar: 'استخدم صورة JPG أو PNG أو WEBP أقل من 5 ميجابايت' },
  AUTH_EMAIL_SEND_FAILED: { en: 'The email could not be sent, try again', ar: 'تعذّر إرسال البريد، حاول مرة أخرى' },
  REQUEST_TIMEOUT: { en: 'The server did not answer in time. Check your connection and try again', ar: 'لم يستجب الخادم في الوقت المناسب. تحقق من الاتصال وحاول مرة أخرى' },
  REQUEST_REJECTED: { en: 'That request could not be completed, try again', ar: 'تعذّر تنفيذ الطلب، حاول مرة أخرى' },
  VALIDATION_FAILED: { en: 'Check the fields and try again', ar: 'راجع البيانات وحاول مرة أخرى' },
  SERVER_ERROR: { en: 'Something went wrong, try again', ar: 'حدث خطأ في الخادم، حاول مرة أخرى' },
  USER_DRIVER_PROFILE_ALREADY_EXISTS: { en: 'You already have a driver profile', ar: 'لديك ملف سائق بالفعل' },
  USER_DRIVER_PROFILE_NOT_FOUND: { en: 'Complete your driver profile first', ar: 'أكمل ملف السائق أولاً' },
  USER_DRIVER_ROLE_REQUIRED: { en: 'Only a driver account can do that', ar: 'هذا متاح لحسابات السائقين فقط' },
  USER_DRIVER_STATE_INVALID: { en: 'That action is not allowed in your current state', ar: 'هذا الإجراء غير متاح في حالتك الحالية' },
  USER_LICENSE_NUMBER_ALREADY_EXISTS: { en: 'This licence number is already registered', ar: 'رقم الرخصة مسجل بالفعل' },
  USER_PLATE_NUMBER_ALREADY_EXISTS: { en: 'This plate number is already registered', ar: 'رقم اللوحة مسجل بالفعل' },
  USER_REQUEST_BODY_INVALID: { en: 'Check the details and try again', ar: 'راجع البيانات وحاول مرة أخرى' },
  USER_PARAMETER_INVALID: { en: 'That value is not valid', ar: 'هذه القيمة غير صحيحة' },
  USER_RESOURCE_NOT_FOUND: { en: 'Not found', ar: 'غير موجود' },
  USER_CONSTRAINT_VIOLATION: { en: 'This conflicts with existing data', ar: 'هذا يتعارض مع بيانات موجودة' },
  RIDE_DRIVER_NOT_AVAILABLE: { en: 'The driver is not available right now', ar: 'السائق غير متاح الآن' },
  RIDE_ACCESS_FORBIDDEN: { en: 'This ride is not yours', ar: 'هذه الرحلة ليست لك' },
  RIDE_STATE_INVALID: { en: 'That action is not allowed for this ride now', ar: 'هذا الإجراء غير متاح لهذه الرحلة الآن' },
  RIDE_CANCEL_NOT_ALLOWED: { en: 'The trip has already started, so it cannot be cancelled', ar: 'الرحلة بدأت بالفعل، مش ممكن تتلغي' },
  RIDE_NO_DRIVER_AVAILABLE: { en: 'No driver is available nearby, try another type or wait a moment', ar: 'لا يوجد سائق متاح قريباً، جرّب نوعاً آخر أو انتظر قليلاً' },
  RIDE_NOT_FOUND: { en: 'This ride no longer exists', ar: 'هذه الرحلة غير موجودة' },
  RIDE_SERVICE_UNAVAILABLE: { en: 'The ride service is busy, try again', ar: 'خدمة الرحلات مشغولة، حاول مرة أخرى' },
  RIDE_REQUEST_BODY_INVALID: { en: 'Check the trip details and try again', ar: 'راجع تفاصيل الرحلة وحاول مرة أخرى' },
  RIDE_PARAMETER_INVALID: { en: 'That value is not valid', ar: 'هذه القيمة غير صحيحة' },
  RIDE_RESOURCE_NOT_FOUND: { en: 'Not found', ar: 'غير موجود' },
  RIDE_CONSTRAINT_VIOLATION: { en: 'This conflicts with an existing ride', ar: 'هذا يتعارض مع رحلة موجودة' },
  PRICING_FARE_NOT_FOUND: { en: 'No fare has been calculated for this ride yet', ar: 'لم يتم حساب أجرة هذه الرحلة بعد' },
  PRICING_PROMO_INVALID: { en: 'That promo code is not valid or has expired', ar: 'كود الخصم غير صحيح أو منتهي' },
  RATING_SELF_NOT_ALLOWED: { en: 'You cannot rate yourself', ar: 'لا يمكنك تقييم نفسك' },
  RATING_NOT_PARTICIPANT: { en: 'You were not part of this ride', ar: 'لم تكن طرفاً في هذه الرحلة' },
  RATING_ALREADY_SUBMITTED: { en: 'You already rated this ride', ar: 'لقد قيّمت هذه الرحلة بالفعل' },
  LOCATION_DRIVER_NOT_FOUND: { en: 'Your driver location is not known yet', ar: 'موقع السائق غير معروف بعد' },
  LOCATION_REQUEST_INVALID: { en: 'That location value is not valid', ar: 'قيمة الموقع غير صحيحة' },
  NOTIFICATION_NOT_FOUND: { en: 'This notification no longer exists', ar: 'هذا التنبيه غير موجود' },
  PAYMENT_NOT_FOUND: { en: 'This payment no longer exists', ar: 'هذه الدفعة غير موجودة' },
  PAYMENT_STATE_INVALID: { en: 'This payment cannot be changed now', ar: 'لا يمكن تغيير هذه الدفعة الآن' },
};

export function codeText(code: string | null | undefined, lang: 'ar' | 'en'): string | null {
  if (!code) return null;
  const entry = API_CODES[code];
  return entry ? entry[lang] : null;
}
