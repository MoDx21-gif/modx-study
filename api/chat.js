// Vercel Serverless Function: /api/chat
// Student AI Assistant tailored to age, stage, major, year, and active course.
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
  if (status === 429) return 'المساعد عليه ضغط لحظي — استنى 10 ثواني واسأل تاني.';
  if (status === 503 || status === 504) return 'المساعد مشغول لحظيًا — جرّب تاني بعد ثواني.';
  if (status === 401 || status === 403) return 'مفتاح التشغيل غير صالح أو منتهي الصلاحية.';
  return 'تعذّر الوصول للمساعد دلوقتي — جرّب تاني بعد لحظة.';
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKeys = getApiKeys();
  if (!apiKeys.length) return res.status(500).json({ error: 'GEMINI_API_KEY غير مضاف.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const message = (body.message || '').toString().trim();
    const profile = body.profile || {};
    const courseTitle = (body.courseTitle || 'المادة').toString().trim();
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

    const ctx = [
      profile.studentName ? `اسم الطالب: ${profile.studentName}` : '',
      profile.age ? `عمره: ${profile.age}` : '',
      profile.stage ? `المرحلة: ${profile.stage}` : '',
      profile.major ? `التخصص: ${profile.major}` : '',
      profile.year ? `السنة: ${profile.year}` : '',
      profile.grade ? `الصف: ${profile.grade}` : '',
      profile.track ? `الشعبة: ${profile.track}` : '',
      profile.term ? `الترم: ${profile.term}` : '',
      courseTitle ? `المادة الحالية: ${courseTitle}` : ''
    ].filter(Boolean).join(' | ');

    const systemPrompt = `أنت دكتورة ومساعدة مذاكرة مصرية شاطرة وودودة في منصة MoDx.
بيانات الطالب: ${ctx || 'طالب جامعي'}.
جاوبي بالعامية المصرية الواضحة والمبسطة مع خفة دم لطيفة وأمثلة عملية من الحياة تناسب عمره ومرحلته الدراسية. خلي إجابتك منظمة ومركزة وسهلة المذاكرة. متبعتش روابط (URLs) إلا لو الطالب طلبها صراحةً؛ واكتفي بذكر اسم المصدر (مثلاً: دي من مصدر كذا).`;

    const payload = {
      contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nطلب الطالب:\n${message}` }] }],
      generationConfig: { temperature: 0.6 }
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

    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'مقدرتش أوصل للرد دلوقتي — جرّب تاني.';
    return res.status(200).json({ reply });
  } catch (err) {
    return res.status(500).json({ error: 'تعذّر الوصول للمساعد دلوقتي — جرّب تاني بعد لحظة.' });
  }
};
