# تطبيق زكاة المساجد للهاتف

## النشر كـ PWA

ارفع محتويات هذا المجلد إلى جذر مستودع GitHub Pages أو إلى استضافة HTTPS. المسارات داخل التطبيق نسبية، والبيانات تتصل مباشرة بمشروع Supabase العام.

الرابط العام المعتمد:

`https://bureauelwassit-design.github.io/zakat-mosques-phone/`

## إنشاء APK عبر Capacitor

يتطلب البناء Android Studio وAndroid SDK وNode.js. أنشئ مشروع تغليف منفصلاً حتى لا تتغير ملفات نسخة PWA:

1. أنشئ مجلداً جديداً، ثم شغّل `npm init -y` داخله.
2. ثبّت الحزم: `npm install @capacitor/core @capacitor/cli @capacitor/android`.
3. أنشئ مجلد `www` وانسخ إليه محتويات هذا المجلد.
4. أنشئ `capacitor.config.json` بهذا المحتوى:

   ```json
   {
     "appId": "dz.mosques.zakat.phone",
     "appName": "زكاة المساجد",
     "webDir": "www"
   }
   ```
5. نفّذ `npx cap add android` ثم `npx cap sync android`.
6. افتح مشروع Android عبر `npx cap open android`، ثم أنشئ APK موقّعاً من Android Studio.

يحتاج التطبيق إلى الإنترنت للوصول إلى Supabase، وتُحفظ التسجيلات مؤقتاً على الهاتف عند انقطاعه ثم تُرسل عند عودة الاتصال.
