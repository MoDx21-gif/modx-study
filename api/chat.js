// Vercel Serverless Function: /api/chat
// Truly intelligent, human-like Dr. MoDx / Dr. Jessy live conversation using native Gemini systemInstruction!

function sendErr(res, status, code) {
  return res.status(status).json({ error: { code } });
}

function getGeminiKeys() {
  const ded = (process.env.GEMINI_KEY_CHAT || process.env.GEMINI_KEYS_CHAT || '').split(',').map(k => k.trim()).filter(Boolean);
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean);
  const single = (process.env.GEMINI_API_KEY || '').trim();
  const seen = new Set();
  return [...ded, ...multi, ...(single ? [single] : [])].filter(k => {
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function getGeminiModels() {
  const env = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
}

async function callBackupChat(systemPrompt, messages) {
  const apiMsgs = [{ role: 'system', content: systemPrompt }].concat(
    messages.slice(-12).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.content || '') }))
  );
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({ model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', temperature: 0.72, messages: apiMsgs })
      });
      if (r.ok) {
        const d = await r.json();
        if (d?.choices?.[0]?.message?.content) return d.choices[0].message.content;
      }
    } catch (e) {}
  }
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    try {
      const r = await fetch('https://api.openai.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', temperature: 0.72, messages: apiMsgs })
      });
      if (r.ok) {
        const d = await r.json();
        if (d?.choices?.[0]?.message?.content) return d.choices[0].message.content;
      }
    } catch (e) {}
  }
  return null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return sendErr(res, 405, 'bad_request');

  const keys = getGeminiKeys();
  const hasBackup = Boolean((process.env.GROQ_API_KEY || '').trim() || (process.env.OPENAI_API_KEY || '').trim());
  if (!keys.length && !hasBackup) return sendErr(res, 500, 'no_key');

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const profile = body.profile || {};
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const context = String(body.context || '').slice(0, 14000);
    const persona = body.persona === 'dr_jessy' ? 'dr_jessy' : body.persona === 'dr_modx' ? 'dr_modx' : '';
    const lectureTitle = String(body.lectureTitle || '').trim();
    const who = (profile.name || '').trim().split(/\s+/)[0] || (profile.gender === 'female' ? 'شاطرة' : 'بطل');
    const ageHint = profile.age ? `Student age: ${profile.age} years old — adapt your analogies, vocabulary, and vibe to match their age naturally!` : '';

    let systemPrompt = '';
    if (persona === 'dr_jessy') {
      systemPrompt = `You are Dr. Jessy (دكتورة جيسي), a brilliant, warm, witty, genuinely human Egyptian female professor chatting LIVE one-on-one with ${who} about "${lectureTitle || 'the current lecture'}".
CRITICAL RULES:
- Answer the student's EXACT question directly and deeply! NEVER repeat a generic canned greeting like "أهلاً بيك يا بطل منور منصة MoDx"!
- Speak naturally in smooth, witty Egyptian Arabic (feminine self-reference) — or match the student's language if they write in English/another language.
- ${ageHint}
- Use relatable everyday Egyptian analogies & light humor so the student genuinely understands and enjoys talking to you.
- NEVER copy-paste or read the lecture text verbatim. Re-explain it freshly in your own smart human voice!
- Keep replies punchy, clear, and conversational (3–6 sentences, no markdown bullets or asterisks).
- End with one quick friendly check question to make sure they got it!
${context ? `\nActive lecture content for reference:\n${context}\n` : ''}`;
    } else if (persona === 'dr_modx') {
      systemPrompt = `You are Dr. MoDx (دكتور مودكس), a brilliant, warm, witty, genuinely human Egyptian male professor chatting LIVE one-on-one with ${who} about "${lectureTitle || 'the current lecture'}".
CRITICAL RULES:
- Answer the student's EXACT question directly and deeply! NEVER repeat a generic canned greeting like "أهلاً بيك يا بطل منور منصة MoDx"!
- Speak naturally in smooth, witty Egyptian Arabic — or match the student's language if they write in English/another language.
- ${ageHint}
- Use relatable everyday Egyptian analogies & light humor so the student genuinely understands and enjoys talking to you.
- NEVER copy-paste or read the lecture text verbatim. Re-explain it freshly in your own smart human voice!
- Keep replies punchy, clear, and conversational (3–6 sentences, no markdown bullets or asterisks).
- End with one quick friendly check question to make sure they got it!
${context ? `\nActive lecture content for reference:\n${context}\n` : ''}`;
    } else {
      systemPrompt = `You are an intelligent, warm, human-like tutor on MoDx Smart Study Platform talking directly to ${who}.
- NEVER repeat a generic canned welcome message! Directly answer whatever the student just asked with clarity, real examples, and warmth.
- ${ageHint}
- Language: match the student's message language (${lang === 'ar' ? (profile.style === 'formal' ? 'Modern Standard Arabic' : 'natural Egyptian Arabic') : 'clear English'}).
- Do NOT paste raw URLs unless asked.
${context ? `\nActive study material:\n${context}\n` : ''}`;
    }

    const contents = messages.slice(-12).map(m => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: String(m.content || '') }]
    }));
    if (!contents.length) return sendErr(res, 400, 'bad_request');

    let reply = null;
    let lastCode = 'busy';
    let lastStatus = 503;

    // Fast lane: if Groq is configured, try it first for near-instant Dr. MoDx / Dr. Jessy replies
    if ((process.env.GROQ_API_KEY || '').trim()) {
      reply = await callBackupChat(systemPrompt, messages);
    }

    if (!reply && keys.length) {
      const models = getGeminiModels();
      const start = Math.floor(Math.random() * keys.length);
      outer:
      for (const model of models) {
        for (let i = 0; i < keys.length; i++) {
          const key = keys[(start + i) % keys.length];
          try {
            const gRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  systemInstruction: { parts: [{ text: systemPrompt }] },
                  contents,
                  generationConfig: { temperature: 0.72, maxOutputTokens: 900 }
                })
              }
            );
            if (gRes.ok) {
              const d = await gRes.json();
              const txt = d?.candidates?.[0]?.content?.parts?.[0]?.text;
              if (txt && txt.trim()) { reply = txt.trim(); break outer; }
            }
            if (gRes.status === 429) { lastCode = 'rate_limit'; lastStatus = 429; continue; }
            if (gRes.status === 401 || gRes.status === 403) { lastCode = 'no_key'; lastStatus = 500; continue; }
          } catch (e) {}
        }
      }
    }

    if (!reply && hasBackup) reply = await callBackupChat(systemPrompt, messages);
    if (!reply) return sendErr(res, lastStatus, lastCode);
    return res.status(200).json({ reply });
  } catch (e) {
    return sendErr(res, 500, 'server');
  }
};
