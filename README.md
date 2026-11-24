# محلل شبكة NanoLink (NanoLink Channel Analyzer)

لوحة تحكم عربية RTL لفحص أجهزة Ubiquiti NanoStation المرتبطة بشبكة MikroTik.
**الإصدار 0.1 يعمل بوضع المحاكاة فقط**: لا اتصال بأجهزة حقيقية، لا SSH ولا HTTP، ولا حفظ لكلمات المرور.

## التشغيل
```bash
npm install
npm run dev      # التطوير
npm run build    # بناء الإنتاج (يشغّل فحص TypeScript أولًا)
```

## الهيكل
- `src/services/simulator.ts` طبقة المحاكاة (الحالية).
- `src/services/real.ts` مكان التكامل الحقيقي (غير منفّذ).
- `src/pages` الصفحات، `src/components` المكونات، `src/mock` البيانات التجريبية.

## ملاحظة
تكامل NanoStation الحقيقي سيُضاف لاحقًا بعد معرفة الموديلات وإصدار airOS.
