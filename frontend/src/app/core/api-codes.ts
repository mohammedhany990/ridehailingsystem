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
  VALIDATION_FAILED: { en: 'Check the fields and try again', ar: 'راجع البيانات وحاول مرة أخرى' },
  SERVER_ERROR: { en: 'Something went wrong, try again', ar: 'حدث خطأ في الخادم، حاول مرة أخرى' },
};

export function codeText(code: string | null | undefined, lang: 'ar' | 'en'): string | null {
  if (!code) return null;
  const entry = API_CODES[code];
  return entry ? entry[lang] : null;
}
