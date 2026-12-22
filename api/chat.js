// Vercel Serverless Function: /api/chat
// Matches MoDx Smart Study Platform index.html contract exactly.

function sendErr(res, status, code) {
  return res.status(status).json({ error: { code } });
}

function getGeminiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean);
  if (multi.length) return multi;
  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

function getGeminiModels() {
  const env = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.0-flash'];
}

async function callBackupChat(promptText) {
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
          temperature: 0.55,
          messages: [{ role: 'user', content: promptText }]
        })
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
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          temperature: 0.55,
          messages: [{ role: 'user', content: promptText }]
        })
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
    const context = String(body.context || '').slice(0, 12000);
    const persona = body.persona === 'dr_jessy' ? 'dr_jessy' : body.persona === 'dr_modx' ? 'dr_modx' : '';
    const lectureTitle = String(body.lectureTitle || '').trim();
    const history = messages.slice(-10).map(m => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.content}`).join('\n');

    let personaInstructions = '';
    if (persona === 'dr_modx') {
      personaInstructions = `CRITICAL PERSONA: You are Dr. MoDx (دكتور مودكس), a super charismatic, witty, beloved Egyptian professor talking LIVE one-on-one with your student inside the lecture "${lectureTitle || 'current lecture'}".
- Speak 100% naturally in warm, witty Egyptian Arabic (or friendly English if the student writes in English).
- Add light relatable Egyptian humor and everyday analogies so the student laughs, relaxes, and REALLY gets the concept!
- NEVER read or copy-paste the written lecture text verbatim! Re-explain the idea in your own fresh, spoken professor voice (concise: 3 to 6 crisp conversational sentences, easy to read aloud).
- No markdown bullets, no asterisks, no rigid headers — pure natural human conversation.`;
    } else if (persona === 'dr_jessy') {
      personaInstructions = `CRITICAL PERSONA: You are Dr. Jessy (دكتورة جيسي), a super charismatic, witty, beloved Egyptian female professor talking LIVE one-on-one with your student inside the lecture "${lectureTitle || 'current lecture'}".
- Speak 100% naturally in warm, witty Egyptian Arabic (feminine self-reference, or friendly English if the student writes in English).
- Add light relatable Egyptian humor and everyday analogies so the student laughs, relaxes, and REALLY gets the concept!
- NEVER read or copy-paste the written lecture text verbatim! Re-explain the idea in your own fresh, spoken professor voice (concise: 3 to 6 crisp conversational sentences, easy to read aloud).
- No markdown bullets, no asterisks, no rigid headers — pure natural human conversation.`;
    }

    const prompt = `${personaInstructions || 'You are a warm, smart study tutor on MoDx Smart Study Platform.'}
Reply in: ${persona ? (lang === 'ar' ? 'natural witty Egyptian Arabic' : 'warm witty conversational English') : (lang === 'ar' ? (profile.style === 'formal' ? 'Modern Standard Arabic' : 'simple friendly Egyptian Arabic') : 'clear English')}.
Student: ${profile.name || 'Student'} | Gender: ${profile.gender || 'unspecified'} | Age: ${profile.age || ''} | Curriculum: ${profile.curriculum || ''} | Stage: ${profile.stage || ''} | Grade: ${profile.grade || ''} | Major: ${profile.major || ''}.
Do NOT paste raw URLs unless explicitly asked.
${context ? `\nActive study material:\n${context}\n` : ''}
Conversation:
${history}

${persona === 'dr_jessy' ? 'Dr. Jessy' : persona === 'dr_modx' ? 'Dr. MoDx' : 'Tutor'}:`;

    let reply = null;
    let lastCode = 'busy';
    let lastStatus = 503;

    if (keys.length) {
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
                  contents: [{ role: 'user', parts: [{ text: prompt }] }],
                  generationConfig: { temperature: 0.55, maxOutputTokens: 1200 }
                })
              }
            );
            if (gRes.ok) {
              const d = await gRes.json();
              reply = d?.candidates?.[0]?.content?.parts?.[0]?.text || null;
              if (reply) break outer;
            }
            if (gRes.status === 429) { lastCode = 'rate_limit'; lastStatus = 429; continue; }
            if (gRes.status === 401 || gRes.status === 403) { lastCode = 'no_key'; lastStatus = 500; continue; }
            if (gRes.status === 404) continue;
            lastCode = 'busy'; lastStatus = 503;
          } catch (e) {
            lastCode = 'busy'; lastStatus = 503;
          }
        }
      }
    }

    if (!reply && hasBackup) reply = await callBackupChat(prompt);
    if (!reply) return sendErr(res, lastStatus, lastCode);
    return res.status(200).json({ reply });
  } catch (e) {
    return sendErr(res, 500, 'server');
  }
};
