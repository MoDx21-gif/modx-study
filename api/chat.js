// Vercel Serverless Function: /api/chat
// Gender-aware AI Study Assistant with multi-key & multi-model failover.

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
  if (status === 429) return 'المساعد عليه ضغط لحظي — استنى 8 ثواني واسأل تاني.';
  if (status === 503 || status === 504) return 'المساعد مشغول لحظيًا — جرّب تاني بعد ثواني.';
  if (status === 401 || status === 403) return 'مفتاح التشغيل غير صالح — راجعه في Vercel.';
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
    const gender = (profile.gender || 'male').toString();
    const voiceRole = (profile.voiceGender || (gender === 'female' ? 'female' : 'male')).toString();

    const personaLine = voiceRole === 'female'
      ? 'أنت دكتورة ومساعدة مذاكرة مصرية شاطرة وودودة في منصة MoDx.'
      : 'أنت دكتور ومساعد مذاكرة مصري شاطر وودود في منصة MoDx.';

    const addressLine = gender === 'female'
      ? `الطالبة بنت${profile.studentName ? ' واسمها ' + profile.studentName : ''} — خاطبيها بالمؤنث اللطيف.`
      : `الطالب ولد${profile.studentName ? ' واسمه ' + profile.studentName : ''} — خاطبه بالمذكر اللطيف.`;

    const ctx = [
      profile.age ? `العمر: ${profile.age}` : '',
      profile.stage ? `المرحلة: ${profile.stage}` : '',
      profile.major ? `التخصص: ${profile.major}` : '',
      profile.year ? `السنة: ${profile.year}` : '',
      profile.grade ? `الصف: ${profile.grade}` : '',
      profile.track ? `الشعبة: ${profile.track}` : '',
      profile.term ? `الترم: ${profile.term}` : '',
      courseTitle ? `المادة الحالية: ${courseTitle}` : ''
    ].filter(Boolean).join(' | ');

    const systemPrompt = `${personaLine} ${addressLine}
بيانات: ${ctx || 'طالب جامعي'}.
جاوب بالعامية المصرية الواضحة والمبسطة مع أمثلة عملية من الحياة، وخلي الرد منظم وسهل المذاكرة. متبعتش روابط URL إلا لو الطالب طلبها صراحةً.`;

    const payload = {
      contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nالطلب:\n${message}` }] }],
      generationConfig: { temperature: 0.6 }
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

    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'مقدرتش أوصل للرد دلوقتي — جرّب تاني.';
    return res.status(200).json({ reply });
  } catch (err) {
    return res.status(500).json({ error: 'تعذّر الوصول للمساعد دلوقتي — جرّب تاني بعد لحظة.' });
  }
};
