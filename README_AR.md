# دليل رفع منصة MoDx كموقع رسمي مجاني (24/7 بدون n8n)

## الروابط الرسمية:
1. **Google AI Studio (مفتاح Gemini API المجاني):** https://aistudio.google.com/apikey
2. **GitHub (رفع ملفات المشروع):** https://github.com
3. **Vercel (استضافة الموقع + السيرفر مجانًا):** https://vercel.com

## الخطوات بالترتيب (في 5 دقايق):
1. افتح **Google AI Studio** واعمل `Create API Key` وانسخ المفتاح (خليه سري معاك).
2. افتح **GitHub** واعمل Repository جديد (مثلاً باسم `modx-study`) وارفع جواه كل الملفات اللي في الفولدر ده بنفس الترتيب:
   - `index.html`
   - `api/generate.js`
   - `vercel.json`
   - `package.json`
3. افتح **Vercel** وسجّل دخول بحساب GitHub بتاعك -> اضغط **Add New... -> Project** -> اختار `modx-study`.
4. قبل ما تضغط **Deploy**، افتح قسم **Environment Variables** وضيف:
   - Name: `GEMINI_API_KEY`
   - Value: (المفتاح اللي نسخته من Google AI Studio)
5. اضغط **Deploy** واستنى 30 ثانية -> هيطلعلك رابط موقعك الرسمي (`https://modx-study.vercel.app`) شغال 24 ساعة مجانًا!

ملاحظة: لو الطالب فتح ملف `index.html` على جهازه أوفلاين هيشتغل في وضع المعاينة المحلية، ولما يفتحه من رابط **Vercel** الرسمي هيقرأ ملفات الـ PDF الحقيقية عبر `/api/generate` تلقائيًا.

---
شكرا لكم على حسن استماعكم و اتمنى لكم التوفيق و بالنجاح اخوكم مودكس MoDx
المصمم MoDx
