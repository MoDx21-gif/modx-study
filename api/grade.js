// Vercel Serverless Function: /api/grade
// Checks handwritten notebook photos or typed essay/formula solutions in warm Egyptian Arabic.

function sendErr(res, status, code) {
  return res.status(status).json({ error: { code } });
}

function getGeminiKeys() {
  const ded = (process.env.GEMINI_KEY_GRADE || process.env.GEMINI_KEYS_GRADE || '').split(',').map(k => k.trim()).filter(Boolean);
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean);
  const single = (process.env.GEMINI_API_KEY || '').trim();
  const seen = new Set();
  return [...ded, ...multi, ...(single ? [single] : [])].filter(k => {
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function callGradeBackup(prompt, imageData, imageMime) {
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    try {
      const content = [{ type: 'text', text: prompt }];
      if (imageData) {
        const clean = imageData.replace(/^data:[^;]+;base64,/, '');
        content.push({ type: 'image_url', image_url: { url: `data:${imageMime || 'image/jpeg'};base64,${clean}` } });
      }
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', temperature: 0.3, messages: [{ role: 'user', content }] })
      });
      if (r.ok) {
        const d = await r.json();
        const txt = d?.choices?.[0]?.message?.content;
        if (txt && txt.trim()) return txt.trim();
      }
    } catch (e) {}
  }
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey && !imageData) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({ model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', temperature: 0.3, messages: [{ role: 'user', content: prompt }] })
      });
      if (r.ok) {
        const d = await r.json();
        const txt = d?.choices?.[0]?.message?.content;
        if (txt && txt.trim()) return txt.trim();
      }
    } catch (e) {}
  }
  return null;
}

function getGeminiModels() {
  const env = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return sendErr(res, 405, 'bad_request');

  const keys = getGeminiKeys();
  const hasBackup = Boolean((process.env.OPENAI_API_KEY || '').trim() || (process.env.GROQ_API_KEY || '').trim());
  if (!keys.length && !hasBackup) return sendErr(res, 500, 'no_key');

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const question = String(body.question || '').trim();
    const formula = String(body.formula || '').trim();
    const lectureTitle = String(body.lectureTitle || '').trim();
    const studentAnswerText = String(body.answerText || '').trim();
    const imageData = String(body.imageData || '').trim();
    const imageMime = String(body.imageMime || 'image/jpeg').trim();
    const studentName = String(body.studentName || '').trim();

    if (!studentAnswerText && !imageData) return sendErr(res, 400, 'bad_request');

    const prompt = lang === 'en'
      ? `You are a kind, sharp professor grading a student's solution for the lecture "${lectureTitle}".
Question: ${question}
${formula ? `Related formula/rule: ${formula}\n` : ''}
${studentAnswerText ? `Student typed answer: ${studentAnswerText}\n` : ''}
Check the student's work carefully (including handwritten image if attached):
1. Tell them clearly if the answer is CORRECT, PARTIALLY CORRECT, or INCORRECT.
2. Praise what they did right.
3. If there is ANY mistake, point out the EXACT step where they went wrong and explain why simply.
4. Show the clean step-by-step model solution.`
      : `أنت دكتور مصري شاطر ولطيف اسمك د. مودكس بتصحح حل الطالب ${studentName ? studentName : ''} في محاضرة "${lectureTitle}".
السؤال: ${question}
${formula ? `القانون / القاعدة المرتبطة: ${formula}\n` : ''}
${studentAnswerText ? `إجابة الطالب المكتوبة: ${studentAnswerText}\n` : ''}
راجع الحل بدقة جداً (ولو في صورة كشكول مرفقة اقرأ خط الطالب فيها خطوة بخطوة):
1. ابدأ بالحكم الواضح: (صح بالكامل ✅ / صح جزئياً 🟡 / في غلطة محتاجة تتعدل ❌).
2. امدح الجزء الصح اللي الطالب عمله عشان يتشجع.
3. لو في أي غلطة — حتى لو إشارة أو وحدة قياس أو تعويض — حدد له مكانها بالظبط وقوله إزاي يتجنبها في الامتحان.
4. اختم بالحل النموذجي مرتب وواضح خطوة بخطوة باللهجة المصرية السهلة.`;

    const parts = [{ text: prompt }];
    if (imageData) {
      parts.push({
        inlineData: {
          mimeType: imageMime || 'image/jpeg',
          data: imageData.replace(/^data:[^;]+;base64,/, '')
        }
      });
    }

    const models = getGeminiModels();
    const start = Math.floor(Math.random() * keys.length);
    for (const model of models) {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[(start + i) % keys.length];
        try {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts }],
                generationConfig: { temperature: 0.3, maxOutputTokens: 1200 }
              })
            }
          );
          if (!r.ok) continue;
          const d = await r.json();
          const feedback = d?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (feedback && feedback.trim()) {
            return res.status(200).json({ feedback: feedback.trim() });
          }
        } catch (e) {}
      }
    }
    const backupFeedback = await callGradeBackup(prompt, imageData, imageMime);
    if (backupFeedback) return res.status(200).json({ feedback: backupFeedback });
    return sendErr(res, 503, 'busy');
  } catch (e) {
    return sendErr(res, 500, 'server');
  }
};
