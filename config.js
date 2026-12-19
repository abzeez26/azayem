// ===== إعدادات ربط رحابة مع Supabase =====
// انسخ القيمتين من: Supabase > Project Settings > API
window.RAHABA_CONFIG = {
  supabaseUrl: 'YOUR_SUPABASE_URL',          // مثال: https://abcdxyz.supabase.co
  supabaseAnonKey: 'YOUR_SUPABASE_ANON_KEY', // المفتاح العام anon / publishable (مو المفتاح السري)
  appName: 'رحابة',
  slogan: 'تنظيم المناسبات والحجوزات والمواجيب',
  phoneDomain: 'phone.rahaba.app',           // لا تغيّره بعد ما يبدأ الناس يسجّلون
  supportWhatsapp: ''                        // رقم واتساب الدعم يظهر في «نسيت كلمة المرور» مثل: '0551234567' (اختياري)
};
