// Vercel Serverless Function: /api/generate
// Supports: (a) Uploaded PDFs via base64 (up to 10), OR (b) Auto-research prompt.
// Optional: GEMINI_API_KEYS (comma-separated backup keys) with fallback to GEMINI_API_KEY.

function getApiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '')
    .split(',')
    .map(k => k.trim())
    .filter(Boolean);
  if (multi.length) return multi;
  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

function friendlyStatusError(status) {
  if (status === 429) return 'الموقع عليه ضغط لحظي من الطلبات — استنى 10 ثواني وجرّب تاني.';
  if (status === 413) return 'حجم الملف أكبر من المسموح على السيرفر (الحد 3 ميجا لكل PDF).';
  if (status === 503 || status === 504) return 'خادم الذكاء الاصطناعي مشغول لحظيًا — جرّب تاني بعد ثواني.';
  if (status === 401 || status === 403) return 'مفتاح التشغيل غير صالح أو منتهي الصلاحية.';
  return 'حصل خطأ مؤقت أثناء تجهيز المراجعة — جرّب تاني بعد لحظة.';
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKeys = getApiKeys();
  if (!apiKeys.length) {
    return res.status(500).json({ error: 'مفتاح GEMINI_API_KEY غير مضاف على السيرفر.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const studentName = (body.studentName || 'صديقي').toString().trim();
    const age = (body.age || '').toString().trim();
    const stage = (body.stage || 'طالب جامعي').toString().trim();
    const major = (body.major || '').toString().trim();
    const year = (body.year || '').toString().trim();
    const term = (body.term || '').toString().trim();
    const grade = (body.grade || '').toString().trim();
    const track = (body.track || '').toString().trim();
    const courseTitle = (body.courseTitle || '').toString().trim() || 'المادة الدراسية';
    const subjectsList = (body.subjectsList || courseTitle).toString().trim();
    const style = (body.style || 'eg').toString();
    const mode = (body.mode || 'pdf').toString();
    const pdfs = Array.isArray(body.pdfs) ? body.pdfs : [];

    const profileLine = [
      `اسم الطالب: ${studentName}`,
      age ? `العمر: ${age}` : '',
      `المرحلة الدراسية: ${stage}`,
      major ? `التخصص: ${major}` : '',
      year ? `السنة الدراسية: ${year}` : '',
      grade ? `الصف: ${grade}` : '',
      track ? `الشعبة/التخصص المدرسي: ${track}` : '',
      term ? `الترم: ${term}` : ''
    ].filter(Boolean).join(' | ');

    const styleDesc = style === 'formal'
      ? 'بالعربية الفصحى الواضحة والأكاديمية'
      : style === 'exam'
      ? 'بأسلوب تركيز شديد على أسئلة الامتحانات وتريكاتها بالعامية المصرية الواضحة'
      : 'بالعامية المصرية المبسطة والمرحة كأن دكتورة شاطرة بتشرح لطالب في محاضرة';

    const commonJsonSpec = `المطلوب ترجع JSON صافي فقط (بدون markdown أو أي نص بره الـ JSON) بالشكل ده:
{
  "courseTitle": "${courseTitle}",
  "studentName": "${studentName}",
  "lectures": [
    {
      "num": 1,
      "title": "عنوان المحاضرة أو الموضوع",
      "summary": "شرح مبسط ووافي يناسب مستوى الطالب (${profileLine}) وأسلوب ${styleDesc}",
      "keyPoints": ["نقطة مهمة 1", "نقطة مهمة 2", "نقطة مهمة 3"],
      "quiz": [
        { "q": "سؤال صح أو خطأ واضح", "ans": true, "exp": "توضيح بسيط ليه الإجابة صح أو خطأ" }
      ]
    }
  ],
  "flashcards": [
    { "term": "مصطلح أو قانون مهم", "def": "تعريف مختصر سهل الحفظ" }
  ],
  "sources": [
    { "title": "اسم المصدر الموثوق إن وجد", "url": "" }
  ]
}`;

    const useSearch = mode === 'auto' || pdfs.length === 0;
    const promptText = useSearch
      ? `أنت دكتورة جامعية خبيرة وبتساعدي الطالب (${profileLine}).
الطالب معندوش ملفات PDF وطلب منك تجهزي له مراجعة شاملة ومنظمة للمواد/الموضوعات دي:
"${subjectsList}"
اعملي له مراجعة شاملة ومتدرجة تناسب سنه ومرحلته الدراسية (${stage}${major ? ' - ' + major : ''}${year ? ' - ' + year : ''}) وبأسلوب ${styleDesc}.
${commonJsonSpec}
قواعد:
- حط من 3 إلى 5 محاضرات مرتبة تغطي أهم أساسيات وتريكات "${subjectsList}".
- لكل محاضرة حط 2 إلى 3 أسئلة صح/خطأ في quiz.
- حط من 4 إلى 6 بطاقات حفظ في flashcards.
- متكتبش روابط URL جوه الشرح أو الملخص؛ اذكر بس اسم المصدر لو احتجت.`
      : `أنت دكتورة جامعية خبيرة وبتساعدي الطالب (${profileLine}).
اقرئي ملف الـ PDF المرفق بالكامل واعملي له مراجعة شاملة ${styleDesc} تناسب مستواه.
${commonJsonSpec}
قواعد:
- غطي محتوى الملف في شكل محاضرة أو أكتر مرتبة وواضحة.
- لكل محاضرة حط 2 إلى 4 أسئلة صح/خطأ في quiz.
- حط من 4 إلى 6 بطاقات حفظ في flashcards.
- متكتبش روابط URL جوه الشرح أو الملخص؛ اذكر بس اسم المصدر لو احتجت.`;

    const parts = [{ text: promptText }];
    if (!useSearch) {
      for (const pdf of pdfs.slice(0, 10)) {
        if (pdf && pdf.base64) {
          const cleanB64 = String(pdf.base64).replace(/^data:application\/pdf;base64,/, '');
          parts.push({ inlineData: { mimeType: 'application/pdf', data: cleanB64 } });
        }
      }
    }

    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const payload = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json'
      }
    };

    let lastStatus = 500;
    let data = null;

    const startIdx = Math.floor(Math.random() * apiKeys.length);
    for (let i = 0; i < apiKeys.length; i++) {
      const apiKey = apiKeys[(startIdx + i) % apiKeys.length];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const gRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (gRes.ok) {
        data = await gRes.json();
        break;
      }
      lastStatus = gRes.status;
      if (lastStatus !== 429 && lastStatus !== 503) break;
    }

    if (!data) {
      return res.status(lastStatus).json({ error: friendlyStatusError(lastStatus) });
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return res.status(500).json({ error: 'لم يتم إرجاع JSON صالح من الذكاء الاصطناعي — جرّب تاني.' });
    }
    const parsed = JSON.parse(jsonMatch[0]);
    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(500).json({ error: 'حدث خطأ أثناء تجهيز المراجعة — جرّب تاني بعد لحظة.' });
  }
};
