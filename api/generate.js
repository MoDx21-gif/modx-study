// Vercel Serverless Function: /api/generate
// Features:
// - Smart PDF batching support (up to 10 PDFs per request)
// - Free Arabic/English Wikipedia auto-research (NO Gemini grounding 429 quota!)
// - Multi-key load balancing (GEMINI_API_KEYS comma-separated, fallback GEMINI_API_KEY)
// - Multi-model failover (gemini-3.5-flash-lite -> gemini-2.0-flash)

function getApiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '')
    .split(',')
    .map(k => k.trim())
    .filter(Boolean);
  if (multi.length) return multi;
  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

function getModels() {
  const custom = (process.env.GEMINI_MODEL || '').trim();
  const base = ['gemini-3.5-flash-lite', 'gemini-2.0-flash'];
  return custom ? [custom, ...base.filter(m => m !== custom)] : base;
}

function friendlyStatusError(status) {
  if (status === 429) return 'الموقع عليه ضغط لحظي — استنى 8 ثواني وجرّب تاني.';
  if (status === 413) return 'حجم الدفعة أكبر من المسموح على السيرفر — قلّل عدد الملفات.';
  if (status === 503 || status === 504) return 'سيرفر الذكاء الاصطناعي مشغول لحظيًا — جرّب تاني بعد ثواني.';
  if (status === 401 || status === 403) return 'مفتاح التشغيل غير صالح — راجعه في إعدادات Vercel.';
  return 'حصل خطأ مؤقت أثناء تجهيز المراجعة — جرّب تاني بعد لحظة.';
}

async function fetchWikipediaSources(query) {
  const q = String(query || '').trim();
  if (!q) return { context: '', sources: [] };
  const results = [];
  const tryWiki = async (lang) => {
    try {
      const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=3&namespace=0&format=json`;
      const sRes = await fetch(searchUrl, { headers: { 'User-Agent': 'MoDxStudy/4.0' } });
      if (!sRes.ok) return;
      const arr = await sRes.json();
      const titles = Array.isArray(arr[1]) ? arr[1] : [];
      const urls = Array.isArray(arr[3]) ? arr[3] : [];
      for (let i = 0; i < Math.min(titles.length, 2); i++) {
        const title = titles[i];
        const sumUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
        const sumRes = await fetch(sumUrl, { headers: { 'User-Agent': 'MoDxStudy/4.0' } });
        if (!sumRes.ok) continue;
        const data = await sumRes.json();
        if (data && data.extract) {
          results.push({
            title: `${title} (${lang === 'ar' ? 'ويكيبيديا عربي' : 'Wikipedia'})`,
            url: (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) || urls[i] || '',
            extract: String(data.extract).slice(0, 700)
          });
        }
      }
    } catch (e) {}
  };
  await Promise.all([tryWiki('ar'), tryWiki('en')]);
  return {
    context: results.map(r => `- ${r.title}: ${r.extract}`).join('\n'),
    sources: results.map(r => ({ title: r.title, url: r.url }))
  };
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
    const gender = (body.gender || 'male').toString(); // 'male' | 'female'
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

    const addressNote = gender === 'female'
      ? `الطالبة بنت واسمها "${studentName}" — خاطبيها بصيغة المؤنث اللطيفة (يا ${studentName} / شاطرة / برافو عليكي / ركّزي).`
      : `الطالب ولد واسمه "${studentName}" — خاطبه بصيغة المذكر اللطيفة (يا ${studentName} / يا بطل / برافو عليك / ركّز).`;

    const profileLine = [
      `الاسم: ${studentName}`,
      age ? `العمر: ${age}` : '',
      `المرحلة: ${stage}`,
      major ? `التخصص: ${major}` : '',
      year ? `السنة: ${year}` : '',
      grade ? `الصف: ${grade}` : '',
      track ? `الشعبة: ${track}` : '',
      term ? `الترم: ${term}` : ''
    ].filter(Boolean).join(' | ');

    const styleDesc = style === 'formal'
      ? 'بالعربية الفصحى السلسة والأكاديمية'
      : style === 'exam'
      ? 'بأسلوب مركز جدًا على أسئلة الامتحانات وتريكاتها بالعامية المصرية الواضحة'
      : 'بالعامية المصرية المبسطة والشيقة';

    const commonJsonSpec = `ارجع JSON صافي فقط (بدون markdown أو نص إضافي) بالشكل التالي:
{
  "courseTitle": "${courseTitle}",
  "studentName": "${studentName}",
  "lectures": [
    {
      "num": 1,
      "title": "عنوان المحاضرة",
      "summary": "شرح مبسط ومركز ${styleDesc}",
      "keyPoints": ["نقطة 1", "نقطة 2", "نقطة 3"],
      "quiz": [
        { "q": "سؤال صح أو خطأ", "ans": true, "exp": "توضيح مختصر" }
      ]
    }
  ],
  "flashcards": [
    { "term": "مصطلح", "def": "تعريف مختصر" }
  ],
  "sources": [
    { "title": "اسم المصدر", "url": "" }
  ]
}`;

    const isAuto = mode === 'auto' || pdfs.length === 0;
    let wikiData = { context: '', sources: [] };
    if (isAuto) {
      wikiData = await fetchWikipediaSources(subjectsList || courseTitle);
    }

    const promptText = isAuto
      ? `أنت معلم/دكتور خبير في منصة MoDx. ${addressNote}
بيانات: ${profileLine}.
جهّز مراجعة شاملة ومرتبة للمادة/الموضوعات: "${subjectsList}".
${wikiData.context ? `معلومات مرجعية موثقة من ويكيبيديا:\n${wikiData.context}\n` : ''}
${commonJsonSpec}
قواعد سريعة:
- 3 إلى 4 محاضرات مركزة تغطي أهم الأساسيات والتريكات.
- لكل محاضرة 2 أسئلة صح/خطأ في quiz.
- 4 إلى 6 بطاقات حفظ في flashcards.
- ممنوع وضع أي روابط URL داخل الشرح أو الملخص؛ اذكر اسم المصدر فقط.`
      : `أنت معلم/دكتور خبير في منصة MoDx. ${addressNote}
بيانات: ${profileLine}.
اقرأ ملفات الـ PDF المرفقة ولخّصها في مراجعة منظمة ${styleDesc}.
${commonJsonSpec}
قواعد سريعة:
- لكل ملف محاضرة مركزة واضحة بعناوين دقيقة.
- لكل محاضرة 2 أسئلة صح/خطأ في quiz.
- 3 إلى 5 بطاقات حفظ في flashcards.
- ممنوع وضع أي روابط URL داخل الشرح.`;

    const parts = [{ text: promptText }];
    if (!isAuto) {
      for (const pdf of pdfs.slice(0, 10)) {
        if (pdf && pdf.base64) {
          const cleanB64 = String(pdf.base64).replace(/^data:application\/pdf;base64,/, '');
          parts.push({ inlineData: { mimeType: 'application/pdf', data: cleanB64 } });
        }
      }
    }

    const payload = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.35,
        responseMimeType: 'application/json'
      }
    };

    const models = getModels();
    let lastStatus = 500;
    let data = null;
    const startIdx = Math.floor(Math.random() * apiKeys.length);

    outer:
    for (const model of models) {
      for (let i = 0; i < apiKeys.length; i++) {
        const apiKey = apiKeys[(startIdx + i) % apiKeys.length];
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
        try {
          const gRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (gRes.ok) {
            data = await gRes.json();
            break outer;
          }
          lastStatus = gRes.status;
          if (lastStatus === 401 || lastStatus === 403) continue;
          if (lastStatus !== 429 && lastStatus !== 503 && lastStatus !== 404) break;
        } catch (e) {
          lastStatus = 503;
        }
      }
    }

    if (!data) {
      return res.status(lastStatus).json({ error: friendlyStatusError(lastStatus) });
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return res.status(500).json({ error: 'لم يتم إرجاع JSON صالح — جرّب تاني.' });
    }
    const parsed = JSON.parse(jsonMatch[0]);
    if (isAuto && wikiData.sources.length) {
      parsed.sources = wikiData.sources;
    }
    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(500).json({ error: 'حدث خطأ أثناء تجهيز المراجعة — جرّب تاني بعد لحظة.' });
  }
};
