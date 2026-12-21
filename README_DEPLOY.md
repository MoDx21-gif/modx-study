# منصة MoDx للمراجعة الذكية — النسخة الرابعة (v4)

## الملفات الموجودة في الباقة
- `index.html` — الواجهة الكاملة (12 ثيم نهاري وليلي + أبيض وأسود كلاسيكي + أنيميشن فخم + تجميع ذكي للـ PDF + بحث سريع + متتبع إنجاز).
- `api/generate.js` — سيرفر تجهيز المراجعة (يدعم البحث التلقائي عبر ويكيبيديا العربية المجانية + Multi-Key + Multi-Model Failover).
- `api/chat.js` — المساعد الدراسي (يتكيّف تلقائيًا مع اسم الطالب/الطالبة ونوع الصوت).
- `api/tts.js` — صوت نقي وواضح بالذكاء الاصطناعي (رجالي/نسائي) عبر Gemini TTS مع Fallback تلقائي لصوت المتصفح.
- `vercel.json` و `package.json` — إعدادات التشغيل على Vercel.

## طريقة الرفع على GitHub + Vercel
1. افتح الريبو `MoDx21-gif/modx-study` على GitHub.
2. ارفع `index.html` و `vercel.json` و `package.json` من `Add file -> Upload files`.
3. افتح فولدر `api` وبدّل `generate.js` و `chat.js` وضيف ملف جديد باسم `tts.js` (Create new file).
4. في Vercel -> `Deployments` اتأكد إن آخر تعديل عليه العلامة الزرقا **`Production`** (لو مش ظاهرة اضغط `••• -> Promote`).

## إزاي تقلل مشكلة الضغط لأقصى درجة (Multi-Key + Multi-Host)
1. **توزيع الضغط بمفاتيح متعددة (أهم خطوة مجانية):**
   في Vercel -> `Settings -> Environment Variables` ضيف متغير باسم `GEMINI_API_KEYS` وحط فيه أكتر من مفتاح من Google AI Studio بينهم فاصلة `,`. السيرفر هيوزّع الطلبات تلقائيًا ويبدّل لو واحد وصل حده!
2. **رابط احتياطي تاني (Backup Host):**
   تقدر تربط نفس ريبو GitHub على منصة تانية (زي Netlify أو Cloudflare Pages) بنفس المتغير `GEMINI_API_KEY` بحيث يبقى عندك رابطين شغالين في نفس الوقت لو واحد عليه ضغط.
