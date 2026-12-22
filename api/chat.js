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
      : `ط£ظ†طھ ط¯ظƒطھظˆط± ظ…طµط±ظٹ ط´ط§ط·ط± ظˆظ„ط·ظٹظپ ط§ط³ظ…ظƒ ط¯. ظ…ظˆط¯ظƒط³ ط¨طھطµط­ط­ ط­ظ„ ط§ظ„ط·ط§ظ„ط¨ ${studentName ? studentName : ''} ظپظٹ ظ…ط­ط§ط¶ط±ط© "${lectureTitle}".
ط§ظ„ط³ط¤ط§ظ„: ${question}
${formula ? `ط§ظ„ظ‚ط§ظ†ظˆظ† / ط§ظ„ظ‚ط§ط¹ط¯ط© ط§ظ„ظ…ط±طھط¨ط·ط©: ${formula}\n` : ''}
${studentAnswerText ? `ط¥ط¬ط§ط¨ط© ط§ظ„ط·ط§ظ„ط¨ ط§ظ„ظ…ظƒطھظˆط¨ط©: ${studentAnswerText}\n` : ''}
ط±ط§ط¬ط¹ ط§ظ„ط­ظ„ ط¨ط¯ظ‚ط© ط¬ط¯ط§ظ‹ (ظˆظ„ظˆ ظپظٹ طµظˆط±ط© ظƒط´ظƒظˆظ„ ظ…ط±ظپظ‚ط© ط§ظ‚ط±ط£ ط®ط· ط§ظ„ط·ط§ظ„ط¨ ظپظٹظ‡ط§ ط®ط·ظˆط© ط¨ط®ط·ظˆط©):
1. ط§ط¨ط¯ط£ ط¨ط§ظ„ط­ظƒظ… ط§ظ„ظˆط§ط¶ط­: (طµط­ ط¨ط§ظ„ظƒط§ظ…ظ„ âœ… / طµط­ ط¬ط²ط¦ظٹط§ظ‹ ًںں، / ظپظٹ ط؛ظ„ط·ط© ظ…ط­طھط§ط¬ط© طھطھط¹ط¯ظ„ â‌Œ).
2. ط§ظ…ط¯ط­ ط§ظ„ط¬ط²ط، ط§ظ„طµط­ ط§ظ„ظ„ظٹ ط§ظ„ط·ط§ظ„ط¨ ط¹ظ…ظ„ظ‡ ط¹ط´ط§ظ† ظٹطھط´ط¬ط¹.
3. ظ„ظˆ ظپظٹ ط£ظٹ ط؛ظ„ط·ط© â€” ط­طھظ‰ ظ„ظˆ ط¥ط´ط§ط±ط© ط£ظˆ ظˆط­ط¯ط© ظ‚ظٹط§ط³ ط£ظˆ طھط¹ظˆظٹط¶ â€” ط­ط¯ط¯ ظ„ظ‡ ظ…ظƒط§ظ†ظ‡ط§ ط¨ط§ظ„ط¸ط¨ط· ظˆظ‚ظˆظ„ظ‡ ط¥ط²ط§ظٹ ظٹطھط¬ظ†ط¨ظ‡ط§ ظپظٹ ط§ظ„ط§ظ…طھط­ط§ظ†.
4. ط§ط®طھظ… ط¨ط§ظ„ط­ظ„ ط§ظ„ظ†ظ…ظˆط°ط¬ظٹ ظ…ط±طھط¨ ظˆظˆط§ط¶ط­ ط®ط·ظˆط© ط¨ط®ط·ظˆط© ط¨ط§ظ„ظ„ظ‡ط¬ط© ط§ظ„ظ…طµط±ظٹط© ط§ظ„ط³ظ‡ظ„ط©.`;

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
