// Vercel Serverless Function: /api/generate
// Receives JSON: { courseTitle, studentName, style, pdfs: [{ name, base64 }] }
// Uses GEMINI_API_KEY from Vercel Environment Variables (never exposed to clients).

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'مفتاح GEMINI_API_KEY غير مضاف بعد في إعدادات Environment Variables على Vercel.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const courseTitle = (body.courseTitle || 'مادة دراسية').toString().trim();
    const studentName = (body.studentName || 'مودكس').toString().trim();
    const style = (body.style || 'eg').toString();
    const pdfs = Array.isArray(body.pdfs) ? body.pdfs : [];

    const styleDesc = style === 'formal'
      ? 'باللغة العربية الفصحى الواضحة والمنظمة'
      : style === 'exam'
      ? 'بأسلوب مركز جدًا على أسئلة الامتحانات وتريكاتها ونقاط الحفظ بالعامية المصرية الواضحة'
      : 'بالعامية المصرية المبسطة واللطيفة كأن دكتورة شاطرة بتشرح لطالب في محاضرة';

    const promptText = `أنت دكتورة جامعية مصرية شاطرة ومرحة بتساعدي الطالب "${studentName}" يراجع مادة "${courseTitle}".
اقرأ كل ملفات الـ PDF المرفقة كويس وطلّع مراجعة شاملة ${styleDesc}.

المطلوب ترجع JSON صافي فقط (بدون أي markdown أو شرح بره الـ JSON) بالشكل ده بالظبط:
{
  "courseTitle": "${courseTitle}",
  "studentName": "${studentName}",
  "lectures": [
    {
      "num": 1,
      "title": "عنوان المحاضرة أو الموضوع",
      "summary": "شرح مبسط ووافي جدًا بأسلوب ${styleDesc} يخاطب الطالب باسمه ${studentName}",
      "quiz": [
        {
          "q": "سؤال صح أو خطأ واضح من قلب المحاضرة",
          "ans": true,
          "exp": "توضيح بسيط ليه الإجابة صح أو خطأ"
        }
      ]
    }
  ]
}

قواعد مهمة:
- غطّي كل الملفات والموضوعات المرفقة في شكل محاضرات مرتبة.
- حط من 2 إلى 4 أسئلة صح أو خطأ لكل محاضرة في quiz.
- لو مفيش ملفات مرفقة، اعمل 3 محاضرات تأسيسية عامة عن "${courseTitle}".`;

    const parts = [{ text: promptText }];
    for (const pdf of pdfs.slice(0, 6)) {
      if (pdf && pdf.base64) {
        const cleanB64 = String(pdf.base64).replace(/^data:application\/pdf;base64,/, '');
        parts.push({
          inlineData: {
            mimeType: 'application/pdf',
            data: cleanB64
          }
        });
      }
    }

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const gRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!gRes.ok) {
      const errTxt = await gRes.text();
      return res.status(gRes.status).json({ error: 'Gemini API error', details: errTxt.slice(0, 500) });
    }

    const data = await gRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned);

    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(500).json({ error: 'حدث خطأ أثناء توليد المراجعة', details: String(err.message || err) });
  }
};
